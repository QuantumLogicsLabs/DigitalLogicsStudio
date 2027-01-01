import { evaluateCircuitGraph } from "./gateLogic";
import { hasFeedback } from "./circuitLogic";

const MAX_INPUTS = 5; // 32 rows is as much as the hint service reads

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
