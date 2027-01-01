import { deriveExpression } from "./circuitHelpers";

const OPERATORS = { AND: "&", OR: "|", XOR: "^" };
const INVERTED = { NAND: "AND", NOR: "OR", XNOR: "XOR" };
const RESERVED = new Set(["AND", "OR", "XOR", "XNOR", "NAND", "NOR", "NOT", "CLK"]);

// The same as long as no gate, label or wire changes. Moving gates and
// switching inputs don't count.
export function circuitSignature(gates, wires) {
  return JSON.stringify([
    gates.map((g) => [g.id, g.type, g.label, g.inputs]),
    wires.map((w) => [w.fromId, w.fromOutputIndex ?? 0, w.toId, w.toIndex ?? 0]),
  ]);
}

// True when a wire leads back to an earlier gate, as in latches and counters.
export function hasFeedback(gates, wires) {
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

// "Y = A.B+C'" for each output. Empty for circuits with memory; very long
// equations are left out.
export function outputEquations(gates, wires) {
  if (hasFeedback(gates, wires)) return [];
  return gates.filter((g) => g.type === "OUTPUT").flatMap((g) => {
    const budget = { left: 200 };
    const expression = deriveExpression(g, gates, wires, 0, new Set(), budget);
    return budget.left >= 0 && expression && !expression.includes("?") && expression !== g.label
      ? [{ name: g.label, expression }] : [];
  });
}

/**
 * Describes the canvas as the equations CircuitMind works with, so that it can
 * be changed. Returns { logic } or { error } with a message for the user.
 */
export function logicFromCanvas(gates, wires) {
  if (hasFeedback(gates, wires)) {
    return { error: "This circuit has memory and was edited by hand, so it can't be changed automatically. Build it again first, then ask for the change." };
  }
  const ports = gates.filter((g) => g.type === "INPUT" || g.type === "OUTPUT");
  const names = ports.map((g) => g.label);
  const bad = names.find((n) => !/^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(n || "") || RESERVED.has(n.toUpperCase()));
  if (bad !== undefined) return { error: `Rename "${bad}" first. Names need to start with a letter and use only letters, digits and _.` };
  const repeated = names.find((n, i) => names.indexOf(n) !== i);
  if (repeated) return { error: `Two inputs or outputs are called "${repeated}". Rename one of them first.` };

  // Longer than any run of underscores in a port name, so the two can't clash.
  const prefix = `g${"_".repeat(Math.max(...names.map((n) => (/^g(_*)\d+$/.exec(n) ? n.length : 0))))}`;
  const incoming = new Map(gates.map((g) => [g.id, []]));
  wires.forEach((w) => incoming.get(w.toId)?.push(w));
  const nameOf = new Map(gates.map((g) => [g.id, g.type === "INPUT" ? g.label : `${prefix}${g.id}`]));

  const logic = { inputs: [], signals: [], registers: [], outputs: [] };
  for (const gate of gates) {
    const pins = [];
    incoming.get(gate.id).forEach((w) => { pins[w.toIndex ?? 0] = nameOf.get(w.fromId); });
    if (gate.type === "INPUT") {
      if (pins.length) return { error: `The input "${gate.label}" is driven by a wire. Remove that wire first.` };
      logic.inputs.push(gate.label);
      continue;
    }
    const size = gate.type === "OUTPUT" || gate.type === "NOT" || gate.type === "BUFFER" ? 1 : gate.inputs;
    const isGate = size === 1 || OPERATORS[gate.type] || INVERTED[gate.type];
    if (!isGate) return { error: `Circuits with ready-made blocks such as ${gate.label || gate.type} can't be changed automatically yet.` };
    for (let pin = 0; pin < size; pin++) {
      if (!pins[pin]) return { error: `Connect every input first: ${gate.label || gate.type} has one without a wire.` };
    }
    if (gate.type === "OUTPUT") logic.outputs.push({ name: gate.label, expr: pins[0] });
    else if (gate.type === "BUFFER") logic.signals.push({ name: nameOf.get(gate.id), expr: pins[0] });
    else if (gate.type === "NOT") logic.signals.push({ name: nameOf.get(gate.id), expr: `!${pins[0]}` });
    else if (OPERATORS[gate.type]) logic.signals.push({ name: nameOf.get(gate.id), expr: pins.join(` ${OPERATORS[gate.type]} `) });
    else if (size === 2) logic.signals.push({ name: nameOf.get(gate.id), expr: pins.join(` ${gate.type} `) });
    else logic.signals.push({ name: nameOf.get(gate.id), expr: `!(${pins.join(` ${OPERATORS[INVERTED[gate.type]]} `)})` });
  }
  if (!logic.inputs.length || !logic.outputs.length) return { error: "Add at least one INPUT and one OUTPUT first." };
  return { logic };
}
