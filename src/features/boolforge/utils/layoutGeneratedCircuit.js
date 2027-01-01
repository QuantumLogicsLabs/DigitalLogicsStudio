import { GATE_WIDTH } from "./constants";
import { getGateHeight } from "./canvasUtils";

const GRID = 20;
const MIN_X_SPACE = 100; // between two columns of gates
const Y_SPACE = 60; // between two gates in a column
const ORIGIN_X = 80;
const ORIGIN_Y = 80;

const snap = (value) => Math.round(value / GRID) * GRID;

function heightOf(gate) {
  const outputs = gate.customDefinition?.outputs?.length;
  return getGateHeight(gate, outputs ? { [gate.type]: { inputs: gate.inputs, outputs } } : {});
}

/**
 * Spread AI-generated gates into left-to-right columns from the wire graph
 * so they are not dumped on a single horizontal line.
 */
export function layoutGeneratedCircuit(gates, wires) {
  if (!Array.isArray(gates) || gates.length === 0) return gates;

  const ids = gates.map((gate) => gate.id);
  const preds = new Map(ids.map((id) => [id, new Set()]));
  const succs = new Map(ids.map((id) => [id, new Set()]));

  (wires || []).forEach((wire) => {
    if (!succs.has(wire.fromId) || !preds.has(wire.toId)) return;
    succs.get(wire.fromId).add(wire.toId);
    preds.get(wire.toId).add(wire.fromId);
  });

  const indegree = new Map(ids.map((id) => [id, preds.get(id).size]));
  const layer = new Map();
  const queue = [];

  ids.forEach((id) => {
    if (indegree.get(id) === 0) {
      layer.set(id, 0);
      queue.push(id);
    }
  });

  const placed = new Set();
  while (placed.size < ids.length) {
    if (queue.length === 0) {
      // Feedback loop: continue from a gate that already has an input placed.
      const waiting = ids.filter((id) => !placed.has(id));
      queue.push(waiting.find((id) => layer.has(id)) ?? waiting[0]);
    }
    const u = queue.shift();
    if (placed.has(u)) continue;
    placed.add(u);
    if (!layer.has(u)) layer.set(u, 0);
    succs.get(u).forEach((v) => {
      if (placed.has(v)) return;
      layer.set(v, Math.max(layer.get(v) || 0, layer.get(u) + 1));
      indegree.set(v, indegree.get(v) - 1);
      if (indegree.get(v) === 0) queue.push(v);
    });
  }

  const maxLogic = Math.max(
    0,
    ...gates
      .filter((gate) => (gate.type || "").toUpperCase() !== "OUTPUT")
      .map((gate) => layer.get(gate.id) || 0),
  );
  const outCol = maxLogic + 1;

  gates.forEach((gate) => {
    const type = (gate.type || "").toUpperCase();
    if (type === "INPUT") layer.set(gate.id, 0);
    if (type === "OUTPUT") layer.set(gate.id, outCol);
  });

  const columns = new Map();
  gates.forEach((gate) => {
    const col = layer.get(gate.id) || 0;
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col).push(gate);
  });

  // Order each column by where its inputs come from, so fewer wires cross.
  // Input and output columns keep the order they were given.
  const order = [...columns.keys()].sort((a, b) => a - b);
  const centre = new Map();
  order.forEach((col) => {
    const column = columns.get(col);
    if (col !== 0 && col !== outCol) {
      const pull = new Map(column.map((gate) => {
        const sources = [...preds.get(gate.id)].filter((id) => centre.has(id)).map((id) => centre.get(id));
        return [gate.id, sources.length ? sources.reduce((a, b) => a + b, 0) / sources.length : 0];
      }));
      column.sort((a, b) => pull.get(a.id) - pull.get(b.id));
    }
    column.forEach((gate, i) => centre.set(gate.id, i - (column.length - 1) / 2));
  });

  const heights = new Map(order.map((col) => [
    col, columns.get(col).reduce((sum, gate) => sum + heightOf(gate) + Y_SPACE, -Y_SPACE),
  ]));
  const tallest = Math.max(...heights.values());

  const position = new Map();
  let x = ORIGIN_X;
  order.forEach((col) => {
    let y = ORIGIN_Y + snap((tallest - heights.get(col)) / 2);
    columns.get(col).forEach((gate) => {
      position.set(gate.id, { x, y });
      y += snap(heightOf(gate) + Y_SPACE);
    });
    // Leave a track for every signal that passes to the right of this column.
    const signals = new Set((wires || []).filter((w) => layer.get(w.fromId) <= col && layer.get(w.toId) > col).map((w) => `${w.fromId}:${w.fromOutputIndex ?? 0}`));
    x += GATE_WIDTH + Math.max(MIN_X_SPACE, snap(40 + signals.size * 15));
  });

  return gates.map((gate) => ({ ...gate, ...position.get(gate.id) }));
}
