import { validateCircuit } from "./circuitProblemValidator";
import problemsData from "../../features/problems/data/ProblemsData";

// Builds a circuit from [id, type, label, sources]; a repeated source is fine.
export const build = (parts) => ({
  gates: parts.map(([id, type, label, from = []]) => ({ id, type, label: label || type, inputs: from.length, inputValues: type === "INPUT" ? [false] : [] })),
  wires: parts.flatMap(([id, , , from = []]) => from.map((fromId, toIndex) => ({ id: `${id}:${toIndex}`, fromId, toId: id, toIndex }))),
});
const grade = (id, parts) => {
  const { gates, wires } = build(parts);
  return validateCircuit(gates, wires, problemsData.find((p) => p.id === id));
};

const LATCHES = [
  [13, [[1, "INPUT", "S"], [2, "INPUT", "R"], [3, "NOR", "", [2, 4]], [4, "NOR", "", [1, 3]], [5, "OUTPUT", "Q", [3]], [6, "OUTPUT", "Qb", [4]]]],
  [14, [[1, "INPUT", "S_n"], [2, "INPUT", "R_n"], [3, "NAND", "", [1, 4]], [4, "NAND", "", [2, 3]], [5, "OUTPUT", "Q", [3]], [6, "OUTPUT", "Qb", [4]]]],
  [15, [[1, "INPUT", "En"], [2, "INPUT", "S"], [3, "INPUT", "R"], [4, "AND", "", [1, 2]], [5, "AND", "", [1, 3]], [6, "NOR", "", [5, 7]], [7, "NOR", "", [4, 6]], [8, "OUTPUT", "Q", [6]], [9, "OUTPUT", "Qb", [7]]]],
  [16, [[1, "INPUT", "En"], [2, "INPUT", "D"], [3, "NOT", "", [2]], [4, "AND", "", [1, 2]], [5, "AND", "", [1, 3]], [6, "NOR", "", [5, 7]], [7, "NOR", "", [4, 6]], [8, "OUTPUT", "Q", [6]], [9, "OUTPUT", "Qb", [7]]]],
];

test.each(LATCHES)("problem %i accepts a correct latch", (id, parts) => {
  const result = grade(id, parts);
  expect(result.error).toBeNull();
  expect(result.rows.filter((r) => !r.pass)).toEqual([]);
  expect(result.pass).toBe(true);
});

test("a circuit that can't remember fails the hold rows", () => {
  // Q follows S and ignores the past.
  const result = grade(13, [[1, "INPUT", "S"], [2, "INPUT", "R"], [3, "NOT", "", [1]], [5, "OUTPUT", "Q", [1]], [6, "OUTPUT", "Qb", [3]]]);
  expect(result.pass).toBe(false);
  expect(result.rows.filter((r) => !r.pass)).toHaveLength(1);
});
