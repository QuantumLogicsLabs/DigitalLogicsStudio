import { evaluateCircuitGraph } from "../../features/boolforge/utils/gateLogic";
import { IC_META, IC_TYPES } from "../data/gates";

const isBlock = (gate) => IC_TYPES.has(gate.type) || Boolean(gate.type?.startsWith("CUSTOM_"));
const fail = (error) => ({ pass: false, rows: [], error });

/**
 * Which gate stands for which port of the problem. Uses the assignment if there
 * is one, then matching labels, then the order the gates were added in.
 * Returns { inputs, outputs } in the problem's order, or { error }.
 */
function resolvePorts(gates, problem, assignment = null) {
  const inputGates = gates.filter((gate) => gate && gate.type === "INPUT");
  const outputGates = gates.filter((gate) => gate && gate.type === "OUTPUT");
  const inputNames = problem.inputs || [];
  const outputNames = problem.outputs || [];

  if (inputGates.length !== inputNames.length) {
    return { error: `Circuit has ${inputGates.length} INPUT gate(s) but problem needs ${inputNames.length}.` };
  }
  if (outputGates.length !== outputNames.length) {
    return { error: `Circuit has ${outputGates.length} OUTPUT gate(s) but problem needs ${outputNames.length}.` };
  }

  const hasEntries = (map) => Object.keys(map || {}).length > 0;
  if (assignment && assignment.inputMap && assignment.outputMap && (hasEntries(assignment.inputMap) || hasEntries(assignment.outputMap))) {
    const pick = (names, map) => names.map((name) => gates.find((gate) => gate && gate.id === map[name]));
    const inputs = pick(inputNames, assignment.inputMap);
    const outputs = pick(outputNames, assignment.outputMap);
    if (![...inputs, ...outputs].every(Boolean)) {
      return { error: "Assignment is incomplete. Please map all inputs and outputs." };
    }
    return { inputs, outputs };
  }

  const byLabel = (names, list) => {
    const matched = names.map((name) => list.find((gate) => gate.label === name));
    return matched.every(Boolean) ? matched : list;
  };
  return { inputs: byLabel(inputNames, inputGates), outputs: byLabel(outputNames, outputGates) };
}

const bitsOf = (row, names) => names.map((name) => (row[name] ? 1 : 0)).join("");

/**
 * True when the table lists the same inputs with different outputs. That is how
 * latch problems say "keep the last value".
 */
function needsMemory(problem) {
  const seen = new Map();
  return (problem.truthTable || []).some((row) => {
    if (!row) return false;
    const key = bitsOf(row, problem.inputs || []);
    const outputs = bitsOf(row, problem.outputs || []);
    if (seen.has(key)) return seen.get(key) !== outputs;
    seen.set(key, outputs);
    return false;
  });
}

/**
 * Grades a circuit against the problem's truth table, with the same simulator
 * the canvas uses. Returns { pass, rows, error }. With stopEarly, it stops at
 * the first wrong row, for when only pass matters.
 */
function validateCircuit(gates, wires, problem, assignment = null, { stopEarly = false } = {}) {
  gates = (gates || []).filter(Boolean);
  wires = (wires || []).filter(Boolean);
  if (!problem) return fail("No problem definition provided for validation.");

  const ports = resolvePorts(gates, problem, assignment);
  if (ports.error) return fail(ports.error);

  const table = (Array.isArray(problem.truthTable) ? problem.truthTable : []).filter(Boolean);
  if (!table.length) return fail("No truth table available for automatic validation on this problem.");

  // A ready-made block could be the whole answer.
  const block = gates.find(isBlock);
  if (block) {
    return fail(`Build this one from basic gates. Replace the ready-made block ${block.label || IC_META[block.type]?.label || block.type}.`);
  }

  const inputNames = problem.inputs || [];
  const outputNames = problem.outputs || [];
  const nameOfInput = new Map(ports.inputs.map((gate, i) => [gate.id, inputNames[i]]));
  const expectedOf = (row) => outputNames.map((name) => (row[name] !== undefined ? Number(row[name]) : 0));
  const settle = (row, state) => evaluateCircuitGraph(
    gates.map((gate) => (nameOfInput.has(gate.id) ? { ...gate, inputValues: [Boolean(row[nameOfInput.get(gate.id)])] } : gate)),
    wires,
    state,
  );
  const read = (state) => ports.outputs.map((gate) => (state.get(gate.id) ? 1 : 0));
  const same = (a, b) => a.every((value, i) => value === b[i]);

  // Rows that set the outputs, whatever they were before. Only a table with
  // "hold" rows has others.
  const memory = needsMemory(problem);
  const outcomes = new Map();
  table.forEach((row) => {
    const key = bitsOf(row, inputNames);
    outcomes.set(key, (outcomes.get(key) || new Set()).add(bitsOf(row, outputNames)));
  });
  const setters = memory ? table.filter((row) => outcomes.get(bitsOf(row, inputNames)).size === 1) : [];

  const check = (row) => {
    const expected = expectedOf(row);
    const holds = memory && !setters.includes(row);
    // A hold row is checked after every row that leaves the outputs as it
    // expects them; a setting row must work from every earlier state.
    const before = holds ? setters.filter((s) => same(expectedOf(s), expected)) : setters.filter((s) => s !== row);
    const tries = before.length
      ? before.map((s) => ({ after: s, got: read(settle(row, settle(s))) }))
      : [{ got: read(settle(row)) }];
    const shown = tries.find((t) => !same(t.got, expected)) || tries[0];
    return {
      inputs: row,
      expected: row,
      got: Object.fromEntries(outputNames.map((name, i) => [name, shown.got[i]])),
      pass: same(shown.got, expected),
      ...(memory && shown.after ? { after: shown.after, holds } : {}),
    };
  };

  const rows = [];
  for (const row of table) {
    rows.push(check(row));
    if (stopEarly && !rows[rows.length - 1].pass) break;
  }

  return { pass: rows.every((row) => row.pass), rows, error: null };
}

export { isBlock, needsMemory, resolvePorts, validateCircuit };
