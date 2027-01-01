import { normalizeGeneratedCircuit } from "./normalizeGeneratedCircuit";
import { evaluateCircuitGraph } from "./gateLogic";

const gate = (id, type, label, inputs) => ({ id, type, label, inputs });
const wire = (fromId, toId, toIndex = 0) => ({ fromId, toId, toIndex });

const halfAdder = {
  gates: [
    gate(0, "INPUT", "A"), gate(1, "INPUT", "B"),
    gate(2, "XOR", "Sum XOR", 2), gate(3, "AND", "Carry input AND", 2),
    gate(4, "OUTPUT", "SUM"), gate(5, "OUTPUT", "CARRY"),
  ],
  wires: [wire(0, 2), wire(1, 2, 1), wire(0, 3), wire(1, 3, 1), wire(2, 4), wire(3, 5)],
};

test("labels such as sum, carry, input and output never change a gate's type", () => {
  const circuit = normalizeGeneratedCircuit(halfAdder);
  expect(circuit.gates.map((g) => g.type)).toEqual(["INPUT", "INPUT", "XOR", "AND", "OUTPUT", "OUTPUT"]);
  expect(circuit.gates[3].label).toBe("Carry input AND");
  expect(circuit).toMatchObject({ gateIdCounter: 6, wireIdCounter: 6, inputCounter: 2, outputCounter: 2 });
  for (const [a, b] of [[false, false], [false, true], [true, false], [true, true]]) {
    const gates = circuit.gates.map((g) => (g.type === "INPUT" ? { ...g, inputValues: [g.label === "A" ? a : b] } : g));
    const values = evaluateCircuitGraph(gates, circuit.wires);
    expect([values.get(4), values.get(5)]).toEqual([a !== b, a && b]);
  }
});

test("keeps every pin of a wide gate", () => {
  const circuit = normalizeGeneratedCircuit({
    gates: [gate(0, "INPUT", "A"), gate(1, "INPUT", "B"), gate(2, "INPUT", "C"), gate(3, "AND", "AND"), gate(4, "OUTPUT", "Y")],
    wires: [wire(0, 3), wire(1, 3, 1), wire(2, 3, 2), wire(3, 4)],
  });
  expect(circuit.gates[3].inputs).toBe(3);
});

test("refuses circuits that can't be shown faithfully", () => {
  const change = (patch) => normalizeGeneratedCircuit({ ...halfAdder, ...patch });
  expect(normalizeGeneratedCircuit(null)).toBeNull();
  expect(change({ gates: [] })).toBeNull();
  expect(change({ gates: [...halfAdder.gates, gate(6, "BATTERY", "BATTERY")] })).toBeNull();
  expect(change({ gates: [...halfAdder.gates, gate(0, "AND", "AND", 2)] })).toBeNull();
  expect(change({ gates: halfAdder.gates.filter((g) => g.type !== "OUTPUT"), wires: [] })).toBeNull();
  expect(change({ wires: [wire(0, 99)] })).toBeNull();
});

test("feedback circuits are spread over columns", () => {
  const { gates } = normalizeGeneratedCircuit({
    gates: [gate(0, "INPUT", "R"), gate(1, "INPUT", "S"), gate(2, "NOR", "NOR", 2), gate(3, "NOR", "NOR", 2), gate(4, "OUTPUT", "Q"), gate(5, "OUTPUT", "Qn")],
    wires: [wire(0, 2), wire(3, 2, 1), wire(1, 3), wire(2, 3, 1), wire(2, 4), wire(3, 5)],
  });
  expect(new Set(gates.map((g) => `${g.x},${g.y}`)).size).toBe(6);
  expect(gates[3].x).toBeGreaterThan(gates[2].x);
  expect(gates[4].x).toBeGreaterThan(gates[3].x);
});
