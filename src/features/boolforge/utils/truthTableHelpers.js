import { deriveExpression } from "./circuitHelpers";
import { evaluateCircuitGraph } from "./gateLogic";

// Each extra input doubles the rows, and the table is rebuilt on every edit.
export const MAX_TRUTH_TABLE_INPUTS = 12;
// Longer formulas are unreadable as a column heading; the output name is shown.
const MAX_HEADING_GATES = 300;

// Pure function: given the current gates & wires, compute the full truth
// table { headers, rows }. No React state involved.
export function generateTruthTable(gates, wires) {
  const inputs = gates.filter((g) => g.type === "INPUT");
  const outputs = gates.filter((g) => g.type === "OUTPUT");
  if (inputs.length === 0 || outputs.length === 0) return { headers: [], rows: [] };
  if (inputs.length > MAX_TRUTH_TABLE_INPUTS) return { headers: [], rows: [], tooManyInputs: inputs.length };

  const intermediates = gates.filter((g) => g.type !== "INPUT" && g.type !== "OUTPUT").sort((a, b) => a.x - b.x);
  const visibleIntermediates = intermediates.filter((g) => {
    const outgoingWires = wires.filter((w) => w.fromId === g.id);
    return outgoingWires.length > 0 && outgoingWires.some((w) => !outputs.some((o) => o.id === w.toId));
  });

  const rawLabels = visibleIntermediates.map((g) => g.label || g.type);
  const labelCount = {};
  rawLabels.forEach((l) => { labelCount[l] = (labelCount[l] || 0) + 1; });
  const labelSeen = {};
  const getIntermediateLabel = (gate) => {
    const base = gate.label || gate.type;
    if (labelCount[base] > 1) {
      labelSeen[base] = (labelSeen[base] || 0) + 1;
      return `${base}${labelSeen[base]}`;
    }
    return base;
  };

  const numCombinations = 1 << inputs.length;
  const rows = [];
  for (let i = 0; i < numCombinations; i++) {
    const inputValues = inputs.map((_, idx) => Boolean((i >> (inputs.length - 1 - idx)) & 1));
    const tempGates = gates.map((g) => {
      if (g.type === "INPUT") {
        const index = inputs.findIndex((inp) => inp.id === g.id);
        return { ...g, inputValues: [inputValues[index]] };
      }
      return g;
    });

    const values = evaluateCircuitGraph(tempGates, wires);
    const intermediateValues = visibleIntermediates.map((gate) => {
      const value = values.get(gate.id);
      return Array.isArray(value) ? value.map(Number).join("/") : Number(Boolean(value));
    });
    const outputValues = outputs.map((gate) => Number(Boolean(values.get(gate.id))));

    rows.push([...inputValues.map((v) => (v ? 1 : 0)), ...intermediateValues, ...outputValues]);
  }

  return {
    headers: [
      ...inputs.map((g) => g.label),
      ...visibleIntermediates.map(getIntermediateLabel),
      ...outputs.map((g) => {
        const budget = { left: MAX_HEADING_GATES };
        const expr = deriveExpression(g, gates, wires, 0, new Set(), budget);
        return budget.left >= 0 && expr && expr !== g.label ? `${g.label}=${expr}` : g.label;
      }),
    ],
    rows,
  };
}
