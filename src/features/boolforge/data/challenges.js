import examples from "./exampleCircuits.json";
import { normalizeGeneratedCircuit } from "../utils/normalizeGeneratedCircuit";

// Circuits with one mistake to find, opened with /boolforge?try=<id>.
const CHALLENGES = {
  "half-adder": {
    example: "Half adder",
    breakGates: (gates) => gates.map((g) => (g.type === "XOR" ? { ...g, type: "OR", label: "OR" } : g)),
    title: "Can you fix this half adder?",
    text: "It should add A and B, but one part is wrong. Find it yourself, or ask for a hint. Every hint here is tested in the simulator.",
  },
};

/** Returns { title, text, goal, goalTitle, logic, circuit } or null for an unknown id. */
export function getChallenge(id) {
  if (!id || !Object.hasOwn(CHALLENGES, id)) return null;
  const { example: label, breakGates, title, text } = CHALLENGES[id];
  const example = examples.find((e) => e.label === label);
  return {
    title,
    text,
    goalTitle: example.title,
    logic: example.logic,
    goal: normalizeGeneratedCircuit(example),
    circuit: normalizeGeneratedCircuit({ ...example, gates: breakGates(example.gates) }),
  };
}
