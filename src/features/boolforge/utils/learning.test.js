import examples from "../data/exampleCircuits.json";
import { normalizeGeneratedCircuit } from "./normalizeGeneratedCircuit";
import { diagnoseCircuit } from "./diagnoseCircuit";
import { buildSteps } from "./buildSteps";
import { makeHints } from "./hintLevels";

const load = (label) => normalizeGeneratedCircuit(examples.find((e) => e.label === label));
const retype = (c, from, to) => ({ ...c, gates: c.gates.map((g) => (g.type === from ? { ...g, type: to, label: to } : g)) });
const adder = load("Half adder");
const alarm = load("Seatbelt alarm");
const idOf = (c, label) => c.gates.find((g) => g.label === label).id;

test("finds a wrong gate", () => {
  const found = diagnoseCircuit(retype(adder, "XOR", "OR"), adder);
  expect(found).toMatchObject({ gateIds: [idOf(adder, "XOR")], gateType: "XOR", fix: "Change OR to XOR." });
});

test("finds a missing NOT, swapped outputs and a wrong wire", () => {
  const not = idOf(alarm, "NOT");
  const noNot = {
    gates: alarm.gates.filter((g) => g.id !== not),
    wires: alarm.wires.filter((w) => w.toId !== not).map((w) => (w.fromId === not ? { ...w, fromId: idOf(alarm, "BELT") } : w)),
  };
  expect(diagnoseCircuit(noNot, alarm).fix).toBe("Put a NOT gate between BELT and AND.");

  const [sum, carry] = [idOf(adder, "SUM"), idOf(adder, "CARRY")];
  const swapped = { ...adder, wires: adder.wires.map((w) => (w.toId === sum ? { ...w, toId: carry } : w.toId === carry ? { ...w, toId: sum } : w)) };
  expect(diagnoseCircuit(swapped, adder).fix).toMatch(/^Swap the wires going into (SUM and CARRY|CARRY and SUM)\.$/);

  const and = idOf(adder, "AND");
  const wrongWire = { ...adder, wires: adder.wires.map((w) => (w.toId === and && w.toIndex === 1 ? { ...w, fromId: idOf(adder, "A") } : w)) };
  expect(diagnoseCircuit(wrongWire, adder).fix).toMatch(/^Connect input [12] of AND to B instead of A\.$/);
});

test("finds a wrong gate in a counter, and gives up when one change isn't enough", () => {
  const counter = load("2-bit counter");
  expect(diagnoseCircuit(retype(counter, "XOR", "OR"), counter).fix).toMatch(/^Change OR.* to XOR\.$/);
  expect(diagnoseCircuit(retype(retype(adder, "XOR", "NOR"), "AND", "OR"), adder)).toBeNull();
});

test("hints go from a nudge to the place to the fix", () => {
  const broken = retype(adder, "XOR", "OR");
  const { levels, finding } = makeHints(broken, { circuit: adder }, "beginner");
  expect(levels.map((l) => l.title)).toEqual(["Nudge", "Where to look", "How to fix it"]);
  expect(levels[0]).toMatchObject({ inputs: { A: 1, B: 1 } });
  expect(levels[0].text).not.toMatch(/XOR|OR\b/);
  expect(levels[1].text).not.toMatch(/XOR/);
  expect(levels[2].text).toMatch(/Change OR to XOR/);
  expect(finding).toMatch(/Change OR to XOR/);
  expect(makeHints(adder, { circuit: adder }, "beginner")).toBeNull();
  expect(makeHints(adder, null, "beginner")).toBeNull();
  expect(makeHints({ ...adder, wires: adder.wires.slice(1) }, null, "beginner").levels[1].gateIds).toHaveLength(1);
  const twoWrong = makeHints(retype(retype(adder, "XOR", "NOR"), "AND", "OR"), { circuit: adder }, "beginner");
  expect(twoWrong.levels).toHaveLength(3);
});

test.each(examples.map((e) => [e.label]))("%s: steps show every part once, after its sources", (label) => {
  const { gates, wires } = load(label);
  const steps = buildSteps(gates, wires, "beginner");
  const ids = steps.flatMap((s) => s.ids);
  expect([...ids].sort((a, b) => a - b)).toEqual(gates.map((g) => g.id).sort((a, b) => a - b));
  if (label !== "2-bit counter") wires.forEach((w) => expect(ids.indexOf(w.fromId)).toBeLessThan(ids.indexOf(w.toId)));
});

test("steps are worded for the learner", () => {
  const text = (level) => buildSteps(alarm.gates, alarm.wires, level).find((s) => s.title === "Add NOT").text;
  expect(text("beginner")).toMatch(/on becomes off/);
  expect(text("intermediate")).toMatch(/So far: BELT'/);
});
