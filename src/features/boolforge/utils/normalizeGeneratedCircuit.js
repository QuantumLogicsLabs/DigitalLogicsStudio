import { IC_META, IC_TYPES } from "../../../shared/data/gates";
import { MULTI_INPUT_GATES, MIN_GATE_INPUTS, MAX_GATE_INPUTS } from "./constants";
import { layoutGeneratedCircuit } from "./layoutGeneratedCircuit";

const SINGLE = new Set(["NOT", "BUFFER", "OUTPUT"]);

/**
 * Converts a generator response into canvas gates and wires.
 * A gate's role comes only from its type: a label such as "SUM" or "Carry AND"
 * is just text. Returns null if the response can't be shown faithfully.
 */
export function normalizeGeneratedCircuit(data) {
  const rawGates = Array.isArray(data?.gates) ? data.gates : [];
  const rawWires = Array.isArray(data?.wires) ? data.wires : [];
  const ids = new Set(rawGates.map((g) => g?.id));
  if (!rawGates.length || ids.size !== rawGates.length || ids.has(undefined) || ids.has(null)) return null;

  const counts = { INPUT: 0, OUTPUT: 0 };
  const gates = [];
  for (const g of rawGates) {
    const type = String(g.type || "").toUpperCase();
    const base = { id: g.id, type, x: g.x ?? 0, y: g.y ?? 0, label: g.label || type, hasOutput: true, inputValues: [] };
    if (type === "INPUT") {
      counts.INPUT += 1;
      gates.push({ ...base, label: g.label || `A${counts.INPUT}`, inputs: 0, inputValues: [false] });
    } else if (type === "OUTPUT") {
      counts.OUTPUT += 1;
      gates.push({ ...base, label: g.label || `Y${counts.OUTPUT}`, inputs: 1, hasOutput: false });
    } else if (SINGLE.has(type)) {
      gates.push({ ...base, inputs: 1 });
    } else if (IC_TYPES.has(type)) {
      gates.push({ ...base, inputs: IC_META[type].inputs });
    } else if (MULTI_INPUT_GATES.has(type)) {
      const wired = rawWires.filter((w) => w.toId === g.id).map((w) => (w.toIndex ?? 0) + 1);
      const inputs = Math.max(MIN_GATE_INPUTS, Number(g.inputs) || 0, ...wired);
      if (inputs > MAX_GATE_INPUTS) return null;
      gates.push({ ...base, inputs });
    } else {
      return null;
    }
  }
  if (!counts.INPUT || !counts.OUTPUT) return null;
  if (rawWires.some((w) => !ids.has(w.fromId) || !ids.has(w.toId))) return null;

  const wires = rawWires.map((w, i) => ({ ...w, id: w.id ?? i, toIndex: w.toIndex ?? 0 }));
  return {
    gates: layoutGeneratedCircuit(gates, wires),
    wires,
    gateIdCounter: Math.max(...gates.map((g) => Number(g.id) || 0)) + 1,
    wireIdCounter: Math.max(-1, ...wires.map((w) => Number(w.id) || 0)) + 1,
    inputCounter: counts.INPUT,
    outputCounter: counts.OUTPUT,
  };
}
