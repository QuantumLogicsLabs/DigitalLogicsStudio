import { evaluateCircuitGraph } from "./gateLogic";

const MAX_INPUTS = 5; // 32 rows is as much as the hint service reads

function hasFeedback(gates, wires) {
  const next = new Map(gates.map((g) => [g.id, []]));
  const waiting = new Map(gates.map((g) => [g.id, 0]));
  wires.forEach((w) => {
    if (!next.has(w.fromId) || !next.has(w.toId)) return;
    next.get(w.fromId).push(w.toId);
    waiting.set(w.toId, waiting.get(w.toId) + 1);
  });
  const ready = gates.filter((g) => waiting.get(g.id) === 0).map((g) => g.id);
  for (let i = 0; i < ready.length; i++) {
    next.get(ready[i]).forEach((id) => {
      waiting.set(id, waiting.get(id) - 1);
      if (waiting.get(id) === 0) ready.push(id);
    });
  }
  return ready.length < gates.length;
}

/**
 * What the circuit on the canvas does now: [{ inputs: {A: 1}, outputs: {Y: 0} }].
 * Empty when a table can't describe it: no ports, too many inputs, repeated
 * names, or memory (the output then also depends on what happened before).
 */
export function simulateRows(gates, wires) {
  const inputs = gates.filter((g) => g.type === "INPUT");
  const outputs = gates.filter((g) => g.type === "OUTPUT");
  const labels = [...inputs, ...outputs].map((g) => g.label);
  if (!inputs.length || !outputs.length || inputs.length > MAX_INPUTS) return [];
  if (new Set(labels).size !== labels.length || hasFeedback(gates, wires)) return [];

  return Array.from({ length: 2 ** inputs.length }, (_, row) => {
    const bits = new Map(inputs.map((g, i) => [g.id, (row >> (inputs.length - 1 - i)) & 1]));
    const values = evaluateCircuitGraph(
      gates.map((g) => (bits.has(g.id) ? { ...g, inputValues: [Boolean(bits.get(g.id))] } : g)),
      wires,
    );
    return {
      inputs: Object.fromEntries(inputs.map((g) => [g.label, bits.get(g.id)])),
      outputs: Object.fromEntries(outputs.map((g) => [g.label, Number(Boolean(values.get(g.id)))])),
    };
  });
}
