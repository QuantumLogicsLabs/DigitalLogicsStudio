import { IC_TYPES, IC_META } from "../../../shared/data/gates";
import { computeGateOutput } from "./gateLogic";

function IC_META_LENGTH(type) {
  return IC_META[type].outputs;
}

// ── evaluateGateWithGates ─────────────────────────────────────────────────
// Pure re-simulation of a specific gate's value given an arbitrary gates
// array (used by the truth table generator to test different input
// combinations without mutating the live circuit state).
export function evaluateGateWithGates(gate, gatesArray, wires, outputIndex = 0) {
  const localGateMap = new Map();
  gatesArray.forEach((g) => localGateMap.set(g.id, g));
  const incomingWires = new Map();
  gatesArray.forEach((g) => incomingWires.set(g.id, []));
  wires.forEach((w) => {
    if (incomingWires.has(w.toId)) incomingWires.get(w.toId).push(w);
  });

  let prev = new Map();
  gatesArray.forEach((g) => {
    if (g.type === "INPUT") prev.set(g.id, g.inputValues[0] || false);
    else if (IC_TYPES.has(g.type)) prev.set(g.id, Array(IC_META_LENGTH(g.type)).fill(false));
    else prev.set(g.id, false);
  });

  for (let iter = 0; iter < 100; iter++) {
    const next = new Map(prev);
    let changed = false;
    for (const g of gatesArray) {
      if (g.type === "INPUT") continue;
      const inputs = [];
      for (const w of incomingWires.get(g.id) || []) {
        const srcVal = prev.get(w.fromId);
        if (IC_TYPES.has(localGateMap.get(w.fromId)?.type) && Array.isArray(srcVal))
          inputs[w.toIndex] = srcVal[w.fromOutputIndex ?? 0] ?? false;
        else inputs[w.toIndex] = srcVal ?? false;
      }
      if (IC_TYPES.has(g.type)) {
        const numOut = IC_META_LENGTH(g.type);
        const newVals = Array.from({ length: numOut }, (_, i) => computeGateOutput(g, inputs, i));
        const oldVals = prev.get(g.id);
        if (!Array.isArray(oldVals) || newVals.some((v, i) => v !== oldVals[i])) {
          next.set(g.id, newVals);
          changed = true;
        }
      } else {
        const newVal = computeGateOutput(g, inputs);
        next.set(g.id, newVal);
        if (prev.get(g.id) !== newVal) changed = true;
      }
    }
    prev = next;
    if (!changed) break;
  }
  const val = prev.get(gate.id);
  if (Array.isArray(val)) return val[outputIndex] ?? false;
  return val ?? false;
}

// True when one of the operators is used outside all brackets.
function hasOuter(expression, operators) {
  let depth = 0;
  for (const char of expression) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (depth === 0 && operators.includes(char)) return true;
  }
  return false;
}

// Joins terms, with brackets around those that would otherwise be misread.
function joinTerms(terms, operator, bracket) {
  if (terms.length === 1) return terms[0];
  return terms.map((t) => (hasOuter(t, bracket) ? `(${t})` : t)).join(operator);
}

function negate(expression) {
  return hasOuter(expression, ".+⊕") || expression.endsWith("'") ? `(${expression})'` : `${expression}'`;
}

// ── deriveExpression ───────────────────────────────────────────────────────
// Walks the wiring graph backward from a gate to build a boolean expression
// string (e.g. "A.B+C'"). Shared logic is expanded every time it is used, so
// the work can grow exponentially; budget.left caps the gates visited.
export function deriveExpression(gate, gatesArray, wires, depth = 0, visited = new Set(), budget = { left: Infinity }) {
  budget.left -= 1;
  if (budget.left < 0) return "?";
  if (!gate || depth > 20 || visited.has(gate.id)) return "?";
  const newVisited = new Set(visited);
  newVisited.add(gate.id);
  if (gate.type === "INPUT") {
    const incoming = wires.find((w) => w.toId === gate.id);
    if (incoming) {
      const src = gatesArray.find((g) => g.id === incoming.fromId);
      return deriveExpression(src, gatesArray, wires, depth + 1, newVisited, budget);
    }
    return gate.label;
  }

  const incomingForGate = wires.filter((w) => w.toId === gate.id);
  const slotExprs = {};
  incomingForGate.forEach((w) => {
    const src = gatesArray.find((g) => g.id === w.fromId);
    slotExprs[w.toIndex] = deriveExpression(src, gatesArray, wires, depth + 1, newVisited, budget);
  });
  const slots = Object.keys(slotExprs).sort((a, b) => Number(a) - Number(b)).map((k) => slotExprs[k]);
  if (slots.length === 0) return gate.label || gate.type;

  // NAND(A, A) is how a NAND works as a NOT gate; repeats add nothing.
  const unique = [...new Set(slots)];
  switch (gate.type) {
    case "OUTPUT":
    case "BUFFER": return slots[0];
    case "NOT": return negate(slots[0]);
    case "AND": return joinTerms(unique, ".", "+⊕");
    case "NAND": return negate(joinTerms(unique, ".", "+⊕"));
    case "OR": return joinTerms(unique, "+", "⊕");
    case "NOR": return negate(joinTerms(unique, "+", "⊕"));
    case "XOR": return joinTerms(slots, "⊕", "+");
    case "XNOR": return negate(joinTerms(slots, "⊕", "+"));
   default: return `${gate.label || gate.type}(${slots.join(",")})`;
  }
}
