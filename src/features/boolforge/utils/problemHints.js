import { isBlock, needsMemory, resolvePorts, validateCircuit } from "../../../shared/utils/circuitProblemValidator";
import { gatesBehind } from "./diagnoseCircuit";
import { findWiringProblems } from "./checkCircuit";
import { makeHints, wiringHints } from "./hintLevels";

const list = (names) => names.join(", ");
const show = (row, names) => names.map((name) => `${name}=${Number(row[name])}`).join(", ");

// The right-hand side of "S = A ⊕ B" for the output S, if the problem has it.
function equationFor(problem, output) {
  const line = (problem.equations || []).find((e) => e.split("=")[0].trim() === output);
  return line ? line.slice(line.indexOf("=") + 1).replace(/\s*\[[^\]]*\]\s*$/, "").trim() : null;
}

// Inputs that make no difference, as often happens after simplifying. Leaving
// one unconnected is right.
function unusedInputs(problem) {
  const { inputs, outputs, truthTable } = problem;
  return inputs.filter((name) => {
    const seen = new Map();
    return truthTable.every((row) => {
      const rest = inputs.filter((n) => n !== name).map((n) => Number(row[n])).join("");
      const out = outputs.map((n) => Number(row[n])).join("");
      if (!seen.has(rest)) seen.set(rest, out);
      return seen.get(rest) === out;
    });
  });
}

function latchHints(result, circuit, problem) {
  const row = result.rows.find((r) => !r.pass);
  const output = problem.outputs.find((name) => row.got[name] !== Number(row.expected[name]));
  const gateIds = gatesBehind(output, circuit.gates, circuit.wires);
  const equation = equationFor(problem, output);
  const start = row.after ? `Set ${show(row.after, problem.inputs)}, then ` : "Set ";
  return [
    {
      title: "Nudge",
      text: `${start}${show(row.inputs, problem.inputs)}. ${output} is ${row.got[output]}, but should ${row.holds ? "stay" : "be"} ${Number(row.expected[output])}.`,
    },
    {
      title: "Where to look",
      text: row.holds
        ? `To remember a value, the circuit has to feed it back. Follow the path to ${output} and look for a loop.`
        : `Follow the path that leads to ${output}.`,
      gateIds,
    },
    { title: "How to fix it", text: equation ? `${output} should be ${equation}. Compare that with your gates.` : `Compare the path to ${output} with the truth table.`, gateIds },
  ];
}

/**
 * Hints for a practice problem. They follow the problem's grader: no hints are
 * given for a circuit it accepts.
 * Returns { solved: true } or { levels: [{ title, text, gateIds?, inputs? }] }.
 */
export function makeProblemHints({ gates, wires }, problem, assignment, learner) {
  const { inputs, outputs } = problem;
  if (!gates.some((g) => g.type !== "INPUT" && g.type !== "OUTPUT")) {
    const levels = [{ title: "Where to start", text: `Put the inputs (${list(inputs)}) on the left and the outputs (${list(outputs)}) on the right. Then ask which inputs should turn each output on.` }];
    if (problem.hint) levels.push({ title: "An idea", text: problem.hint });
    return { levels };
  }

  const blocks = gates.filter(isBlock);
  if (blocks.length) {
    return { levels: [{ title: "Basic gates only", text: "Ready-made blocks don't count here, because one could be the whole answer. Replace the marked part with basic gates.", gateIds: blocks.map((g) => g.id) }] };
  }

  const ports = resolvePorts(gates, problem, assignment);
  if (ports.error) {
    return { levels: [{ title: "Inputs and outputs first", text: `${ports.error} It needs the inputs ${list(inputs)} and the outputs ${list(outputs)}.` }] };
  }

  const result = validateCircuit(gates, wires, problem, assignment);
  if (result.pass) return { solved: true };
  if (result.error) return { levels: [{ title: "No check for this one", text: result.error }] };

  // From here on, use the problem's names, as the grader does.
  const names = new Map([...ports.inputs.map((g, i) => [g.id, inputs[i]]), ...ports.outputs.map((g, i) => [g.id, outputs[i]])]);
  const circuit = { gates: gates.map((g) => (names.has(g.id) ? { ...g, label: names.get(g.id) } : g)), wires };

  if (needsMemory(problem)) {
    const [loose] = findWiringProblems(circuit.gates, wires);
    return { levels: loose ? wiringHints(loose) : latchHints(result, circuit, problem) };
  }
  const hints = makeHints(
    circuit,
    { circuit: { table: { inputs, outputs, rows: problem.truthTable.filter(Boolean) } }, equationFor: (output) => equationFor(problem, output), unused: unusedInputs(problem) },
    learner,
  );
  // Only a loop in a circuit that shouldn't have one can pass here but not above.
  return hints || { levels: [{ title: "A loop", text: "A wire leads back to an earlier gate, so the result depends on what came before. This problem doesn't need that. Follow the signals from left to right and remove the wire that goes back." }] };
}
