import problemsData from "../../problems/data/ProblemsData";
import { checkProblem } from "./problemHints";
import { solutionFromEquations } from "./problemSolution";

const byId = (id) => problemsData.find((p) => p.id === id);
const halfAdder = byId(1);
const withType = (circuit, from, to) => ({ ...circuit, gates: circuit.gates.map((g) => (g.type === from ? { ...g, type: to } : g)) });

test("accepts a correct circuit, also when its ports have other names", () => {
  const circuit = solutionFromEquations(halfAdder);
  expect(checkProblem(circuit, halfAdder)).toMatchObject({ kind: "match", total: 4, goal: "Half Adder" });
  const renamed = { ...circuit, gates: circuit.gates.map((g) => ({ ...g, label: `x${g.id}` })) };
  expect(checkProblem(renamed, halfAdder).kind).toBe("match");
});

test("names the wrong rows with the problem's names", () => {
  const found = checkProblem(withType(solutionFromEquations(halfAdder), "XOR", "OR"), halfAdder);
  expect(found).toMatchObject({ kind: "differs", wrong: 1, total: 4 });
  expect(found.examples).toEqual([{ step: 4, inputs: { A: 1, B: 1 }, output: "S", got: 1, expected: 0 }]);
});

test("points at loose ends and missing ports", () => {
  const circuit = solutionFromEquations(halfAdder);
  expect(checkProblem({ ...circuit, wires: circuit.wires.slice(1) }, halfAdder).kind).toBe("wiring");
  const noOutput = { ...circuit, gates: circuit.gates.filter((g) => g.label !== "S") };
  expect(checkProblem(noOutput, halfAdder)).toMatchObject({ kind: "error", error: expect.stringContaining("1 OUTPUT") });
});

test("describes a latch's mistake in words", () => {
  const latch = byId(13);
  const found = checkProblem(withType(solutionFromEquations(latch), "NOR", "OR"), latch);
  expect(found).toMatchObject({ kind: "differs", memory: true });
  expect(found.examples[0].text).toMatch(/but should (be|stay)/);
});
