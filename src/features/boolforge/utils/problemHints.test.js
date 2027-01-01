import problemsData from "../../problems/data/ProblemsData";
import { validateCircuit } from "../../../shared/utils/circuitProblemValidator";
import { makeProblemHints } from "./problemHints";

// A correct circuit straight from the truth table: one AND per row that is 1.
function fromTable({ inputs, outputs, truthTable }) {
  const gates = [];
  const wires = [];
  const add = (type, label, sources = []) => {
    const id = gates.length + 1;
    gates.push({ id, type, label, inputs: sources.length, inputValues: type === "INPUT" ? [false] : [] });
    sources.forEach((fromId, toIndex) => wires.push({ id: wires.length + 1, fromId, toId: id, toIndex }));
    return id;
  };
  const on = inputs.map((name) => add("INPUT", name));
  const off = on.map((id) => add("NOT", "NOT", [id]));
  outputs.forEach((name) => {
    const terms = truthTable.filter((r) => r[name]).map((r) => add("AND", "AND", inputs.map((n, i) => (r[n] ? on[i] : off[i]))));
    add("OUTPUT", name, [terms.length === 1 ? terms[0] : add("OR", "OR", terms)]);
  });
  return { gates, wires };
}

const problem = (id) => problemsData.find((p) => p.id === id);
const LATCHES = [7, 13, 14, 15, 16];
const combinational = problemsData.filter((p) => !p.type && !LATCHES.includes(p.id) && p.inputs.length > 1 && p.inputs.length <= 6);
const retype = (c, from, to) => {
  const index = c.gates.findIndex((g) => g.type === from);
  return { ...c, gates: c.gates.map((g, i) => (i === index ? { ...g, type: to, label: to } : g)) };
};

test.each(combinational.map((p) => [p.id, p.title, p]))("problem %i, %s: accepts a correct circuit and explains a broken one", (_id, _title, p) => {
  const good = fromTable(p);
  expect(validateCircuit(good.gates, good.wires, p).pass).toBe(true);
  expect(makeProblemHints(good, p, null, "beginner")).toEqual({ solved: true });

  const { levels } = makeProblemHints(retype(good, "AND", "NAND"), p, null, "beginner");
  expect(levels.map((l) => l.title)).toEqual(["Nudge", "Where to look", "How to fix it"]);
  expect(levels[1].gateIds.length).toBeGreaterThan(0);
});

test("finds the one wrong gate, and uses the problem's names for it", () => {
  const p = problem(1);
  const broken = retype(fromTable(p), "OR", "NOR");
  broken.gates[0].label = "first"; // found by its position, like the grader does
  const { levels } = makeProblemHints(broken, p, null, "beginner");
  expect(Object.keys(levels[0].inputs)).toEqual(["A", "B"]);
  expect(levels[2].text).toMatch(/Change NOR to X?OR\./);
});

test("an input the answer doesn't need may stay unconnected", () => {
  const p = { ...problem(1), outputs: ["F"], equations: ["F = A"], truthTable: [[0, 0], [0, 1], [1, 0], [1, 1]].map(([A, B]) => ({ A, B, F: A })) };
  const gates = [[1, "INPUT", "A"], [2, "INPUT", "B"], [3, "NOT", "NOT"], [4, "OUTPUT", "F"]].map(([id, type, label]) => ({ id, type, label, inputs: type === "INPUT" ? 0 : 1, inputValues: [false] }));
  const wires = [{ id: 1, fromId: 1, toId: 3, toIndex: 0 }, { id: 2, fromId: 3, toId: 4, toIndex: 0 }];
  const { levels } = makeProblemHints({ gates, wires }, p, null, "beginner");
  expect(levels[0].inputs).toBeDefined();
  expect(JSON.stringify(levels)).not.toMatch(/B isn't connected/);
});

test("says what to do first on an empty canvas, with missing ports and with ready-made blocks", () => {
  const p = problem(2);
  expect(makeProblemHints({ gates: [], wires: [] }, p, null, "beginner").levels[0].title).toBe("Where to start");
  const good = fromTable(p);
  expect(makeProblemHints({ ...good, gates: good.gates.slice(1) }, p, null, "beginner").levels[0].text).toMatch(/needs the inputs A, B, Cin/);
  const block = { id: 999, type: "FULL_ADDER", label: "Full Adder", inputs: 3, inputValues: [] };
  expect(makeProblemHints({ ...good, gates: [...good.gates, block] }, p, null, "beginner").levels[0].gateIds).toEqual([999]);
  expect(validateCircuit([...good.gates, block], good.wires, p).error).toMatch(/basic gates/);
});

test("a latch that forgets gets a hint about remembering", () => {
  const gates = [[1, "INPUT", "S"], [2, "INPUT", "R"], [3, "NOT", "NOT"], [4, "AND", "AND"], [5, "OUTPUT", "Q"], [6, "NOT", "NOT"], [7, "OUTPUT", "Qb"]]
    .map(([id, type, label]) => ({ id, type, label, inputs: type === "AND" ? 2 : type === "INPUT" ? 0 : 1, inputValues: [false] }));
  const wires = [[2, 3, 0], [1, 4, 0], [3, 4, 1], [4, 5, 0], [4, 6, 0], [6, 7, 0]].map(([fromId, toId, toIndex], id) => ({ id, fromId, toId, toIndex }));
  const { levels } = makeProblemHints({ gates, wires }, problem(13), null, "beginner");
  expect(levels[0].text).toBe("Set S=1, R=0, then S=0, R=0. Q is 0, but should stay 1.");
  expect(levels[1].text).toMatch(/remember/);
  expect(levels[2].text).toBe("Q should be (R + Qb)'. Compare that with your gates.");
});

test("the largest problem is checked and explained quickly", () => {
  // The usual 8-to-1 multiplexer: one AND per data input, then one OR.
  const p = problem(9);
  const gates = [];
  const wires = [];
  const add = (type, label, sources = []) => {
    const id = gates.push({ id: gates.length + 1, type, label, inputs: sources.length, inputValues: [false] });
    sources.forEach((fromId, toIndex) => wires.push({ id: wires.length + 1, fromId, toId: id, toIndex }));
    return id;
  };
  const ids = Object.fromEntries(p.inputs.map((n) => [n, add("INPUT", n)]));
  const not = Object.fromEntries(["S2", "S1", "S0"].map((n) => [n, add("NOT", "NOT", [ids[n]])]));
  const ands = [...Array(8).keys()].map((i) => add("AND", "AND", [...["S2", "S1", "S0"].map((n, b) => ((i >> (2 - b)) & 1 ? ids[n] : not[n])), ids[`I${i}`]]));
  const or = add("OR", "OR", ands);
  add("OUTPUT", "Y", [or]);
  expect(validateCircuit(gates, wires, p).pass).toBe(true);
  const start = performance.now();
  const { levels } = makeProblemHints({ gates: gates.map((g) => (g.id === or ? { ...g, type: "NOR", label: "NOR" } : g)), wires }, p, null, "beginner");
  const ms = performance.now() - start;
  console.log(`8-to-1 multiplexer hint: ${Math.round(ms)} ms`);
  expect(levels[2].text).toMatch(/Change NOR to OR/);
  expect(ms).toBeLessThan(5000);
});
