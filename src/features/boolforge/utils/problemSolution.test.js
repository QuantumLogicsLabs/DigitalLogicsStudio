import problemsData from "../../problems/data/ProblemsData";
import { solutionFromEquations, solves } from "./problemSolution";

const circuitProblems = problemsData.filter((p) => !p.type);

test.each(circuitProblems.map((p) => [p.id, p.title, p]))("problem %i, %s: the equations give a correct circuit", (_id, _title, p) => {
  const circuit = solutionFromEquations(p);
  expect(circuit).not.toBeNull();
  expect(solves(circuit, p)).toBe(true);
});

test("gives the textbook half adder", () => {
  const { gates } = solutionFromEquations(problemsData.find((p) => p.id === 1));
  expect(gates.map((g) => g.label).sort()).toEqual(["A", "AND", "B", "C", "S", "XOR"]);
});

test("gives nothing for equations that are missing, unreadable or wrong", () => {
  const p = problemsData.find((x) => x.id === 1);
  expect(solutionFromEquations({ ...p, equations: [] })).toBeNull();
  expect(solutionFromEquations({ ...p, equations: ["S = A ? B", "C = AB"] })).toBeNull();
  expect(solutionFromEquations({ ...p, equations: ["S = A + B", "C = AB"] })).toBeNull();
  expect(solutionFromEquations({ ...p, equations: ["S = C", "C = S"] })).toBeNull();
});
