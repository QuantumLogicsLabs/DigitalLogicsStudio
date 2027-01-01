import examples from "../data/exampleCircuits.json";
import { normalizeGeneratedCircuit } from "./normalizeGeneratedCircuit";
import { circuitSignature, logicFromCanvas, outputEquations } from "./circuitLogic";
import { compareCircuits, findWiringProblems } from "./checkCircuit";

const load = (label) => normalizeGeneratedCircuit(examples.find((e) => e.label === label));
const edit = (circuit, type, patch) => ({ ...circuit, gates: circuit.gates.map((g) => (g.type === type ? { ...g, ...patch } : g)) });

test("every example loads, is fully wired and matches itself", () => {
  examples.forEach((example) => {
    const circuit = normalizeGeneratedCircuit(example);
    expect(findWiringProblems(circuit.gates, circuit.wires)).toEqual([]);
    expect(compareCircuits(circuit, circuit).kind).toBe("match");
    expect(example.logic.outputs.length).toBeGreaterThan(0);
  });
});

test("a wrong gate is found, with the row that shows it", () => {
  const right = load("Half adder");
  const result = compareCircuits(edit(right, "XOR", { type: "OR" }), right);
  expect(result).toMatchObject({ kind: "differs", wrong: 1, total: 4 });
  expect(result.examples).toEqual([{ step: 4, inputs: { A: 1, B: 1 }, output: "SUM", got: 1, expected: 0 }]);
});

test("memory circuits are compared over time", () => {
  const counter = load("2-bit counter");
  const broken = edit(counter, "XOR", { type: "OR" });
  expect(compareCircuits(counter, counter)).toMatchObject({ kind: "match", memory: true });
  expect(compareCircuits(broken, counter).kind).toBe("differs");
  expect(logicFromCanvas(broken.gates, broken.wires).error).toMatch(/has memory/);
});

test("port names may differ in case only", () => {
  const right = load("Half adder");
  const rename = (from, to) => ({ ...right, gates: right.gates.map((g) => (g.label === from ? { ...g, label: to } : g)) });
  expect(compareCircuits(rename("SUM", "sum"), right).kind).toBe("match");
  expect(compareCircuits(rename("SUM", "S0"), right)).toEqual({ kind: "names", inputs: ["A", "B"], outputs: ["SUM", "CARRY"] });
  expect(compareCircuits(rename("B", "A"), right).kind).toBe("names");
});

test("loose ends are named", () => {
  const { gates, wires } = load("Half adder");
  const and = gates.find((g) => g.type === "AND");
  const texts = (w) => findWiringProblems(gates, w).map((p) => p.text);
  expect(texts(wires.filter((w) => !(w.toId === and.id && w.toIndex === 1)))).toEqual(["AND has no wire on input 2 (counted from the top)."]);
  expect(texts(wires.filter((w) => w.fromId !== and.id))).toEqual(["The output of AND doesn't go anywhere.", "CARRY isn't connected to anything."]);
});

test("the canvas is described as equations", () => {
  const { gates, wires } = load("Seatbelt alarm");
  const { logic } = logicFromCanvas(gates, wires);
  const not = gates.find((g) => g.type === "NOT").id;
  const and = gates.find((g) => g.type === "AND").id;
  expect(logic.inputs.sort()).toEqual(["BELT", "IGNITION", "SEATED"]);
  expect(logic.signals).toEqual([
    { name: `g${not}`, expr: "!BELT" },
    { name: `g${and}`, expr: `IGNITION & SEATED & g${not}` },
  ]);
  expect(logic.outputs).toEqual([{ name: "ALARM", expr: `g${and}` }]);
  expect(outputEquations(gates, wires)).toEqual([{ name: "ALARM", expression: "IGNITION.SEATED.BELT'" }]);
  const named = gates.map((g) => (g.type === "OUTPUT" ? { ...g, label: "my alarm" } : g));
  expect(logicFromCanvas(named, wires).error).toMatch(/Rename "my alarm"/);
});

test("equations keep their meaning and stay short", () => {
  const gate = (id, type, label = type, inputs = 2) => ({ id, type, label, inputs });
  const show = (middle, last, pins) => outputEquations(
    [gate(0, "INPUT", "A", 0), gate(1, "INPUT", "B", 0), gate(2, middle), gate(3, last, last, pins.length), gate(4, "OUTPUT", "Y", 1)],
    [[0, 2, 0], [1, 2, 1], ...pins.map((from, i) => [from, 3, i]), [3, 4, 0]].map(([fromId, toId, toIndex], id) => ({ id, fromId, toId, toIndex })),
  )[0].expression;
  expect(show("AND", "NOT", [2])).toBe("(A.B)'");
  expect(show("NAND", "NAND", [2, 2])).toBe("((A.B)')'");
  expect(show("OR", "XOR", [2, 0])).toBe("(A+B)⊕A");
  expect(show("NOR", "AND", [2, 0])).toBe("(A+B)'.A");
  expect(show("XOR", "OR", [2, 1])).toBe("(A⊕B)+B");
  expect(show("XOR", "NAND", [0, 0])).toBe("A'");
});

test("moving gates or switching inputs is not an edit", () => {
  const { gates, wires } = load("Half adder");
  const before = circuitSignature(gates, wires);
  expect(circuitSignature(gates.map((g) => ({ ...g, x: g.x + 20, inputValues: [true] })), wires)).toBe(before);
  expect(circuitSignature(gates, wires.slice(1))).not.toBe(before);
});
