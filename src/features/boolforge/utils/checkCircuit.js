import { IC_META, IC_TYPES } from "../../../shared/data/gates";
import { evaluateCircuitGraph } from "./gateLogic";
import { hasFeedback } from "./circuitLogic";

const MAX_PROBLEMS = 5;
const MAX_ROWS = 1024;
const CLOCK_STEPS = 128;

export function gateNames(gates) {
  const total = {};
  const seen = {};
  const label = (g) => g.label || g.type;
  gates.forEach((g) => { total[label(g)] = (total[label(g)] || 0) + 1; });
  return new Map(gates.map((g) => {
    const name = label(g);
    seen[name] = (seen[name] || 0) + 1;
    return [g.id, total[name] > 1 ? `${name} #${seen[name]}` : name];
  }));
}

/**
 * Loose ends, as [{ gateId, text }]. These are wrong whatever the goal is,
 * except for inputs the goal doesn't depend on: pass their names as unused.
 */
export function findWiringProblems(gates, wires, unused = []) {
  const names = gateNames(gates);
  const used = new Set(wires.map((w) => `${w.toId}:${w.toIndex ?? 0}`));
  const sources = new Set(wires.map((w) => w.fromId));
  const targets = new Set(wires.map((w) => w.toId));
  const problems = [];
  if (!gates.some((g) => g.type === "INPUT")) problems.push({ text: "There is no INPUT yet." });
  if (!gates.some((g) => g.type === "OUTPUT")) problems.push({ text: "There is no OUTPUT yet." });

  gates.forEach((g) => {
    const name = names.get(g.id);
    if (g.type === "INPUT" && unused.includes(g.label)) return;
    if (!sources.has(g.id) && !targets.has(g.id)) {
      problems.push({ gateId: g.id, text: `${name} isn't connected to anything.` });
      return;
    }
    if (g.type !== "INPUT") {
      const pins = IC_TYPES.has(g.type) ? IC_META[g.type].inputs : g.inputs || 0;
      const open = Array.from({ length: pins }, (_, i) => i).filter((i) => !used.has(`${g.id}:${i}`));
      if (open.length && pins === 1) problems.push({ gateId: g.id, text: `${name} has nothing connected to its input.` });
      else if (open.length) {
        problems.push({ gateId: g.id, text: `${name} has no wire on input ${open.map((i) => i + 1).join(", ")} (counted from the top).` });
      }
    }
    if (g.type !== "OUTPUT" && !sources.has(g.id)) {
      problems.push({ gateId: g.id, text: `The output of ${name} doesn't go anywhere.` });
    }
  });
  return problems.slice(0, MAX_PROBLEMS);
}

const key = (label) => String(label || "").trim().toUpperCase();
export const portsOf = (gates, type) => new Map(gates.filter((g) => g.type === type).map((g) => [key(g.label), g]));

function sameNames(a, b) {
  return a.size === b.size && [...a.keys()].every((k) => b.has(k));
}

// Repeatable test inputs. With a clock, it ticks on every other step and the
// other inputs only change while it is low.
export function makeSteps(names, memory) {
  if (!memory && 2 ** names.length <= MAX_ROWS) {
    return Array.from({ length: 2 ** names.length }, (_, row) => names.map((_n, i) => (row >> (names.length - 1 - i)) & 1));
  }
  let seed = 7;
  const bit = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed >> 16) & 1;
  };
  const clock = names.indexOf("CLK");
  let values = names.map(() => 0);
  return Array.from({ length: memory ? CLOCK_STEPS : MAX_ROWS }, (_, step) => {
    const high = clock >= 0 && step % 2 === 1;
    values = values.map((v, i) => (i === clock ? Number(high) : high ? v : bit()));
    return values;
  });
}

export function createRunner(gates, wires, inputs, outputs, names) {
  let state = new Map();
  return (values) => {
    const bits = new Map(names.map((n, i) => [inputs.get(n).id, Boolean(values[i])]));
    state = evaluateCircuitGraph(gates.map((g) => (bits.has(g.id) ? { ...g, inputValues: [bits.get(g.id)] } : g)), wires, state);
    return new Map([...outputs].map(([n, g]) => [n, Number(Boolean(state.get(g.id)))]));
  };
}

// What is expected is a circuit, or a truth table that is always the whole story:
// { table: { inputs, outputs, rows } }.
export function expectedPorts(expected) {
  if (!expected.table) return { in: portsOf(expected.gates, "INPUT"), out: portsOf(expected.gates, "OUTPUT") };
  const ports = (names) => new Map(names.map((name) => [key(name), { label: name }]));
  return { in: ports(expected.table.inputs), out: ports(expected.table.outputs) };
}

export const expectsMemory = (circuit, expected) =>
  !expected.table && (hasFeedback(circuit.gates, circuit.wires) || hasFeedback(expected.gates, expected.wires));

/** The test inputs with the outputs they should give: [{ values, want }]. */
export function makeCases(expected, names, memory) {
  const goal = expectedPorts(expected);
  if (expected.table) {
    return expected.table.rows.map((row) => ({
      values: names.map((n) => Number(row[goal.in.get(n).label])),
      want: new Map([...goal.out].map(([n, { label }]) => [n, Number(row[label])])),
    }));
  }
  const run = createRunner(expected.gates, expected.wires, goal.in, goal.out, names);
  return makeSteps(names, memory).map((values) => ({ values, want: run(values) }));
}

/**
 * Runs both circuits side by side. Returns one of
 *   { kind: "names", inputs, outputs }            ports differ; lists the expected ones
 *   { kind: "match", total, memory, sampled }
 *   { kind: "differs", total, wrong, memory, sampled, examples: [{ inputs, step, output, got, expected }] }
 */
export function compareCircuits(circuit, expected) {
  const mine = { in: portsOf(circuit.gates, "INPUT"), out: portsOf(circuit.gates, "OUTPUT") };
  const goal = expectedPorts(expected);
  const count = (type) => circuit.gates.filter((g) => g.type === type).length;
  const unique = mine.in.size === count("INPUT") && mine.out.size === count("OUTPUT");
  if (!unique || !sameNames(mine.in, goal.in) || !sameNames(mine.out, goal.out)) {
    const labels = (ports) => [...ports.values()].map((g) => g.label);
    return { kind: "names", inputs: labels(goal.in), outputs: labels(goal.out) };
  }

  const memory = expectsMemory(circuit, expected);
  const names = [...mine.in.keys()];
  const steps = makeCases(expected, names, memory);
  const sampled = !expected.table && !memory && 2 ** names.length > MAX_ROWS;
  const runMine = createRunner(circuit.gates, circuit.wires, mine.in, mine.out, names);

  let wrong = 0;
  const examples = [];
  steps.forEach(({ values, want }, step) => {
    const got = runMine(values);
    const output = [...want.keys()].find((n) => want.get(n) !== got.get(n));
    if (!output) return;
    wrong += 1;
    if (examples.length < 3) {
      examples.push({
        step: step + 1,
        inputs: Object.fromEntries(names.map((n, i) => [mine.in.get(n).label, values[i]])),
        output: mine.out.get(output).label,
        got: got.get(output),
        expected: want.get(output),
      });
    }
  });
  const shared = { total: steps.length, memory, sampled };
  return wrong ? { kind: "differs", wrong, examples, ...shared } : { kind: "match", ...shared };
}
