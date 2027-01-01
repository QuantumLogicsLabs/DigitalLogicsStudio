import { createRunner, gateNames, makeSteps, portsOf } from "./checkCircuit";
import { hasFeedback } from "./circuitLogic";

const SWAPS = ["AND", "OR", "NAND", "NOR", "XOR", "XNOR"];
const TIME_LIMIT = 400; // ms; a hint shouldn't freeze the page

const ordinal = (wire) => `input ${(wire.toIndex ?? 0) + 1}`;

/**
 * Looks for one single change that makes the circuit do exactly what the
 * expected one does. Every suggestion has been simulated, so it really works.
 * Returns { gateIds, where, fix, gateType } or null when one change isn't enough.
 * Both circuits must have the same port names (see compareCircuits).
 */
export function diagnoseCircuit(circuit, expected, now = () => performance.now()) {
  const { gates, wires } = circuit;
  const inputs = portsOf(gates, "INPUT");
  const ports = [...inputs.keys()];
  const memory = hasFeedback(gates, wires) || hasFeedback(expected.gates, expected.wires);
  const runGoal = createRunner(expected.gates, expected.wires, portsOf(expected.gates, "INPUT"), portsOf(expected.gates, "OUTPUT"), ports);
  const steps = makeSteps(ports, memory).map((values) => ({ values, want: runGoal(values) }));

  const agrees = (g, w, step, run) => {
    const got = run(step.values);
    return [...step.want].every(([name, value]) => got.get(name) === value);
  };
  const runnerFor = (g, w) => createRunner(g, w, portsOf(g, "INPUT"), portsOf(g, "OUTPUT"), ports);
  if (!memory) {
    // Rows that are wrong now rule out most candidates at once.
    const run = runnerFor(gates, wires);
    steps.forEach((s) => { s.ok = agrees(gates, wires, s, run); });
    steps.sort((a, b) => Number(a.ok) - Number(b.ok));
  }
  const works = (g, w) => {
    const run = runnerFor(g, w);
    return steps.every((s) => agrees(g, w, s, run));
  };

  const names = gateNames(gates);
  const byId = new Map(gates.map((g) => [g.id, g]));
  const deadline = now() + TIME_LIMIT;

  function* candidates() {
    for (const gate of gates) {
      const types = SWAPS.includes(gate.type) ? SWAPS : { NOT: ["BUFFER"], BUFFER: ["NOT"] }[gate.type] || [];
      for (const type of types) {
        if (type === gate.type) continue;
        yield {
          gates: gates.map((g) => (g === gate ? { ...g, type } : g)),
          wires,
          found: {
            gateIds: [gate.id],
            gateType: type,
            where: `Look at ${names.get(gate.id)}. Everything else can stay as it is.`,
            fix: type === "BUFFER" ? `Take out ${names.get(gate.id)} and connect its input straight through.` : `Change ${names.get(gate.id)} to ${type}.`,
          },
        };
      }
    }
    // A missing inverter.
    const extra = Math.max(...gates.map((g) => Number(g.id) || 0)) + 1;
    for (const wire of wires) {
      const target = byId.get(wire.toId);
      if (!target) continue;
      yield {
        gates: [...gates, { id: extra, type: "NOT", label: "NOT", inputs: 1, inputValues: [] }],
        wires: wires.flatMap((w) => (w === wire ? [{ ...w, toId: extra, toIndex: 0 }, { ...w, id: "extra", fromId: extra, fromOutputIndex: 0 }] : [w])),
        found: {
          gateIds: [wire.fromId, wire.toId],
          gateType: "NOT",
          where: `Look at the wire from ${names.get(wire.fromId)} to ${names.get(wire.toId)}.`,
          fix: `Put a NOT gate between ${names.get(wire.fromId)} and ${names.get(wire.toId)}.`,
        },
      };
    }
    // Two outputs the wrong way round.
    const toOutputs = wires.filter((w) => byId.get(w.toId)?.type === "OUTPUT");
    for (let i = 0; i < toOutputs.length; i++) {
      for (let j = i + 1; j < toOutputs.length; j++) {
        const [a, b] = [toOutputs[i], toOutputs[j]];
        const [x, y] = [names.get(a.toId), names.get(b.toId)];
        yield {
          gates,
          wires: wires.map((w) => (w === a ? { ...w, toId: b.toId } : w === b ? { ...w, toId: a.toId } : w)),
          found: { gateIds: [a.toId, b.toId], where: `Look at what ${x} and ${y} are connected to.`, fix: `Swap the wires going into ${x} and ${y}.` },
        };
      }
    }
    // A wire that starts at the wrong place.
    for (const wire of wires) {
      const target = byId.get(wire.toId);
      if (!target || target.type === "INPUT") continue;
      for (const source of gates) {
        if (source.type === "OUTPUT" || source.id === wire.fromId || source.id === wire.toId) continue;
        const changed = wires.map((w) => (w === wire ? { ...w, fromId: source.id, fromOutputIndex: 0 } : w));
        if (!memory && hasFeedback(gates, changed)) continue;
        const pin = target.inputs > 1 ? `${ordinal(wire)} of ${names.get(target.id)}` : names.get(target.id);
        yield {
          gates,
          wires: changed,
          found: {
            gateIds: [target.id],
            where: `Look at the wire going into ${pin}${target.inputs > 1 ? " (counted from the top)" : ""}.`,
            fix: `Connect ${pin} to ${names.get(source.id)} instead of ${names.get(wire.fromId)}.`,
          },
        };
      }
    }
  }

  for (const candidate of candidates()) {
    if (now() > deadline) return null;
    if (works(candidate.gates, candidate.wires)) return candidate.found;
  }
  return null;
}

/** The gates that can influence an output, for when there is more than one mistake. */
export function gatesBehind(outputLabel, gates, wires) {
  const output = gates.find((g) => g.type === "OUTPUT" && g.label === outputLabel);
  const found = new Set(output ? [output.id] : []);
  found.forEach((id) => wires.forEach((w) => { if (w.toId === id) found.add(w.fromId); }));
  return [...found];
}
