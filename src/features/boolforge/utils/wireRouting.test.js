import { layoutGeneratedCircuit } from "./layoutGeneratedCircuit";
import { routeWires } from "./wireRouting";
import { hitWireAt } from "./canvasUtils";
import { simulateRows } from "./hintContext";
import { suggestCircuits } from "./circuitSuggestions";

const gate = (id, type, label = type, inputs = type === "INPUT" ? 0 : 1) => ({ id, type, label, inputs, x: 0, y: 0 });
const link = (pairs) => pairs.map(([fromId, toId, toIndex = 0], id) => ({ id, fromId, toId, toIndex }));

const seatbelt = {
  gates: [
    gate(0, "INPUT", "IGN"), gate(1, "INPUT", "SEAT"), gate(2, "INPUT", "BELT"),
    gate(3, "NOT"), gate(4, "AND", "AND", 3), gate(5, "OUTPUT", "ALARM"),
  ],
  wires: link([[2, 3], [0, 4, 0], [1, 4, 1], [3, 4, 2], [4, 5]]),
};

const fullAdder = {
  gates: [
    gate(0, "INPUT", "A"), gate(1, "INPUT", "B"), gate(2, "INPUT", "CIN"),
    gate(3, "XOR", "XOR", 2), gate(4, "XOR", "XOR", 2), gate(5, "AND", "AND", 2), gate(6, "AND", "AND", 2), gate(7, "OR", "OR", 2),
    gate(8, "OUTPUT", "SUM"), gate(9, "OUTPUT", "COUT"),
  ],
  wires: link([[0, 3], [1, 3, 1], [3, 4], [2, 4, 1], [0, 5], [1, 5, 1], [3, 6], [2, 6, 1], [5, 7], [6, 7, 1], [4, 8], [7, 9]]),
};

const latch = {
  gates: [gate(0, "INPUT", "R"), gate(1, "INPUT", "S"), gate(2, "NOR", "NOR", 2), gate(3, "NOR", "NOR", 2), gate(4, "OUTPUT", "Q"), gate(5, "OUTPUT", "QN")],
  wires: link([[0, 2], [3, 2, 1], [1, 3], [2, 3, 1], [2, 4], [3, 5]]),
};

function problems(gates, wires) {
  const { shapes } = routeWires(gates, wires);
  const found = [];
  const lines = [];
  wires.forEach((w) => {
    const { points } = shapes.get(w.id);
    points.slice(1).forEach(([bx, by], i) => {
      const [ax, ay] = points[i];
      gates.forEach((g) => {
        if (Math.max(ax, bx) > g.x && Math.min(ax, bx) < g.x + 120 && Math.max(ay, by) > g.y && Math.min(ay, by) < g.y + 100) {
          found.push(`wire ${w.id} runs through gate ${g.id}`);
        }
      });
      lines.push({ w, ax: Math.min(ax, bx), bx: Math.max(ax, bx), ay: Math.min(ay, by), by: Math.max(ay, by) });
    });
  });
  lines.forEach((p, i) => lines.slice(i + 1).forEach((q) => {
    if (p.w.fromId === q.w.fromId) return;
    const sameColumn = p.ax === p.bx && q.ax === q.bx && p.ax === q.ax && Math.min(p.by, q.by) > Math.max(p.ay, q.ay);
    const sameRow = p.ay === p.by && q.ay === q.by && p.ay === q.ay && Math.min(p.bx, q.bx) > Math.max(p.ax, q.ax);
    if (sameColumn || sameRow) found.push(`wires ${p.w.id} and ${q.w.id} overlap`);
  }));
  return found;
}

test.each([["seatbelt alarm", seatbelt], ["full adder", fullAdder], ["latch", latch]])(
  "%s: wires avoid gates and other signals", (_, { gates, wires }) => {
    expect(problems(layoutGeneratedCircuit(gates, wires), wires)).toEqual([]);
  });

test("a gate dropped onto a wire is routed around", () => {
  const gates = [{ ...gate(0, "INPUT"), x: 0, y: 0 }, { ...gate(1, "NOT"), x: 260, y: 0 }, { ...gate(2, "OUTPUT"), x: 520, y: 0 }];
  const wires = link([[0, 2]]);
  expect(problems(gates, wires)).toEqual([]);
  const curved = routeWires(gates, wires, { straight: false }).shapes.get(0);
  expect(curved.points).toBeDefined();
});

test("a split signal gets a dot and its wires stay clickable", () => {
  const gates = layoutGeneratedCircuit(fullAdder.gates, fullAdder.wires);
  const { shapes, junctions } = routeWires(gates, fullAdder.wires);
  expect(junctions.some((j) => j.fromId === 0)).toBe(true);
  expect(junctions.every((j) => fullAdder.wires.filter((w) => w.fromId === j.fromId).length > 1)).toBe(true);
  const [[ax, ay], [bx, by]] = shapes.get(10).points;
  expect(hitWireAt((ax + bx) / 2, (ay + by) / 2 + 5, fullAdder.wires, shapes)).toBe(fullAdder.wires[10]);
});

test("hints get the simulated behaviour, but not for memory circuits", () => {
  const rows = simulateRows(seatbelt.gates, seatbelt.wires);
  expect(rows).toHaveLength(8);
  expect(rows.filter((r) => r.outputs.ALARM)).toEqual([{ inputs: { IGN: 1, SEAT: 1, BELT: 0 }, outputs: { ALARM: 1 } }]);
  expect(simulateRows(latch.gates, latch.wires)).toEqual([]);
});

test("suggestions follow the request", () => {
  expect(suggestCircuits("battery and motor circuit").items.map((i) => i.label)).toEqual(["Motor start/stop control", "Battery charging control"]);
  expect(suggestCircuits("something else").items).toHaveLength(3);
});
