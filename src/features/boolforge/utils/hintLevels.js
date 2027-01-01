import { compareCircuits, findWiringProblems } from "./checkCircuit";
import { diagnoseCircuit, gatesBehind } from "./diagnoseCircuit";
import { outputEquations } from "./circuitLogic";
import { gateFact } from "./gateFacts";

const listValues = (values) => Object.entries(values).map(([name, value]) => `${name}=${value}`).join(", ");

/** Hints for a loose end found by findWiringProblems. */
export function wiringHints(problem) {
  const gateIds = problem.gateId === undefined ? [] : [problem.gateId];
  return [
    { title: "Nudge", text: "Something isn't connected yet. Follow each signal from left to right and look for a dot without a wire." },
    { title: "Where to look", text: problem.text, gateIds },
    {
      title: "How to fix it",
      text: gateIds.length
        ? "Click a dot on the right of one part, then a dot on the left of the next. An input without a wire counts as 0. If you don't need the part, right-click it to remove it."
        : "Add the missing part from the parts list, then connect it.",
      gateIds,
    },
  ];
}

/**
 * Three hints that each give away more: a nudge, the place, the fix.
 * Returns { levels: [{ title, text, gateIds?, inputs? }], finding? } or null when
 * the circuit already does what it should. "finding" is what the AI may explain.
 * reference.circuit is what to compare with; it can also be a truth table (see
 * expectedPorts), and then equationFor(output) gives the equation, if known.
 */
export function makeHints(circuit, reference, learner) {
  const [problem] = findWiringProblems(circuit.gates, circuit.wires, reference?.unused);
  if (problem) return { levels: wiringHints(problem) };
  if (!reference) return null;

  const result = compareCircuits(circuit, reference.circuit);
  if (result.kind === "match") return null;
  if (result.kind === "names") {
    return {
      levels: [{
        title: "Names first",
        text: `To compare your circuit, its inputs need to be called ${result.inputs.join(", ")} and its outputs ${result.outputs.join(", ")}. Double-click a part to rename it.`,
      }],
    };
  }

  const [example] = result.examples;
  const wanted = `${example.output} is ${example.got}, but should be ${example.expected}`;
  const nudge = result.memory
    ? { title: "Nudge", text: `At first it behaves well, but after ${example.step} steps ${wanted}. Turn CLK on and off slowly and watch ${example.output}.` }
    : { title: "Nudge", text: `Try ${listValues(example.inputs)}. ${wanted}. Which gate decides that?`, inputs: example.inputs };

  const found = diagnoseCircuit(circuit, reference.circuit);
  if (found) {
    return {
      finding: `${found.fix} With that one change it works for every input.`,
      levels: [
        nudge,
        { title: "Where to look", text: found.where, gateIds: found.gateIds },
        { title: "How to fix it", text: [found.fix, found.gateType && gateFact(found.gateType, learner), "I simulated this change, and it works."].filter(Boolean).join(" "), gateIds: found.gateIds },
      ],
    };
  }

  const { table } = reference.circuit;
  const known = table && reference.equationFor?.(example.output);
  const goal = table
    ? known && { expression: known }
    : outputEquations(reference.circuit.gates, reference.circuit.wires).find((e) => e.name.toUpperCase() === example.output.toUpperCase());
  const mine = outputEquations(circuit.gates, circuit.wires).find((e) => e.name === example.output);
  const gateIds = gatesBehind(example.output, circuit.gates, circuit.wires);
  return {
    finding: goal && `${example.output} should be ${goal.expression}${mine ? `, but is ${mine.expression}` : ""}.`,
    levels: [
      nudge,
      { title: "Where to look", text: `More than one thing needs to change. Start with the path that leads to ${example.output}.`, gateIds },
      {
        title: "How to fix it",
        text: goal
          ? `${example.output} should be ${goal.expression}.${mine ? ` Yours is ${mine.expression}.` : ""} Compare them part by part.`
          : table
            ? `Go through the truth table rows where ${example.output} is wrong, and follow each one through your gates.`
            : "Choose Fix to see a working version, and compare it with yours.",
        gateIds,
      },
    ],
  };
}
