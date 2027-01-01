import { deriveExpression } from "./circuitHelpers";
import { gateNames } from "./checkCircuit";
import { hasFeedback } from "./circuitLogic";
import { gateFact } from "./gateFacts";

const MAX_SINGLE_STEPS = 16; // bigger circuits go column by column

const join = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

// Every gate after the gates it reads from. In a feedback loop that isn't
// possible, so there the position on the canvas decides.
function inSignalOrder(gates, wires) {
  const byPosition = [...gates].sort((a, b) => a.x - b.x || a.y - b.y);
  if (hasFeedback(gates, wires)) return byPosition;
  const done = new Set(gates.filter((g) => g.type === "INPUT").map((g) => g.id));
  const order = byPosition.filter((g) => done.has(g.id));
  while (order.length < gates.length) {
    const ready = byPosition.find((g) => !done.has(g.id) && wires.every((w) => w.toId !== g.id || done.has(w.fromId)));
    if (!ready) return byPosition;
    done.add(ready.id);
    order.push(ready);
  }
  return order;
}

/**
 * Replays a finished circuit part by part: [{ ids, title, text }]. Nothing is
 * changed; the canvas only hides what comes later.
 */
export function buildSteps(gates, wires, level) {
  const inputs = gates.filter((g) => g.type === "INPUT");
  const outputs = gates.filter((g) => g.type === "OUTPUT");
  const names = gateNames(gates);
  const logic = inSignalOrder(gates, wires).filter((g) => g.type !== "INPUT" && g.type !== "OUTPUT");
  const memory = hasFeedback(gates, wires);
  const steps = [];

  if (inputs.length) {
    steps.push({
      ids: inputs.map((g) => g.id),
      title: "Start with the inputs",
      text: `${join(inputs.map((g) => g.label))} ${inputs.length === 1 ? "is the switch" : "are the switches"} that control${inputs.length === 1 ? "s" : ""} everything else.`,
    });
  }

  const sourcesOf = (gate) => [...new Set(wires.filter((w) => w.toId === gate.id)
    .sort((a, b) => (a.toIndex ?? 0) - (b.toIndex ?? 0)).map((w) => names.get(w.fromId)).filter(Boolean))];

  if (logic.length > MAX_SINGLE_STEPS) {
    const columns = new Map();
    logic.forEach((g) => columns.set(g.x, [...(columns.get(g.x) || []), g]));
    [...columns.keys()].sort((a, b) => a - b).forEach((x, i) => {
      const column = columns.get(x);
      const types = [...new Set(column.map((g) => g.type))];
      steps.push({
        ids: column.map((g) => g.id),
        title: `Add column ${i + 1}`,
        text: [
          `${join(types.map((t) => `${column.filter((g) => g.type === t).length} ${t}`))}.`,
          ...types.map((t) => gateFact(t, level)),
        ].filter(Boolean).join(" "),
      });
    });
  } else {
    const placed = new Set(inputs.map((g) => g.id));
    logic.forEach((gate) => {
      const sources = sourcesOf(gate);
      const loops = wires.some((w) => w.toId === gate.id && !placed.has(w.fromId));
      placed.add(gate.id);
      const budget = { left: 40 };
      const equation = level !== "beginner" && !memory ? deriveExpression(gate, gates, wires, 0, new Set(), budget) : "";
      steps.push({
        ids: [gate.id],
        title: `Add ${names.get(gate.id)}`,
        text: [
          sources.length ? `It reads ${join(sources)}.` : "Nothing is connected to it yet.",
          gateFact(gate.type, level),
          loops && "One of its inputs comes from a later gate. That loop is how the circuit remembers.",
          equation && budget.left >= 0 && `So far: ${equation}`,
        ].filter(Boolean).join(" "),
      });
    });
  }

  if (outputs.length) {
    steps.push({
      ids: outputs.map((g) => g.id),
      title: "Read the result",
      text: outputs.slice(0, 8).map((g) => {
        const [source] = sourcesOf(g);
        return source ? `${g.label} shows what comes out of ${source}.` : `${g.label} isn't connected yet.`;
      }).join(" "),
    });
  }
  return steps;
}
