import { getChallenge } from "./challenges";
import { compareCircuits } from "../utils/checkCircuit";
import { makeHints } from "../utils/hintLevels";

test("the half adder challenge is wrong, and the hints find the one mistake", () => {
  const { circuit, goal } = getChallenge("half-adder");
  const result = compareCircuits(circuit, goal);
  expect(result).toMatchObject({ kind: "differs", wrong: 1, total: 4 });

  const { levels } = makeHints(circuit, { circuit: goal }, "beginner");
  expect(levels).toHaveLength(3);
  expect(levels[2].text).toMatch(/XOR/);
  expect(levels[2].text).toMatch(/I simulated this change/);
});

test("unknown challenges are ignored", () => {
  expect(getChallenge("nope")).toBeNull();
  expect(getChallenge("constructor")).toBeNull();
  expect(getChallenge(null)).toBeNull();
});
