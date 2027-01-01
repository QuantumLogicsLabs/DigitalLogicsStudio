export const LEARNER_LEVELS = [
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

const KEY = "boolforge_learner_level";

export function loadLevel() {
  try {
    const saved = localStorage.getItem(KEY);
    return LEARNER_LEVELS.some((l) => l.id === saved) ? saved : "beginner";
  } catch {
    return "beginner";
  }
}

export function saveLevel(level) {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage is blocked; the choice lasts until the page is closed.
  }
}

const PLAIN = {
  AND: "turns on only when all its inputs are on",
  OR: "turns on when at least one input is on",
  NOT: "flips its input: on becomes off, and off becomes on",
  NAND: "is off only when all its inputs are on",
  NOR: "turns on only when all its inputs are off",
  XOR: "turns on when an odd number of inputs is on. With two inputs, that means they are different",
  XNOR: "turns on when an even number of inputs is on. With two inputs, that means they are the same",
  BUFFER: "passes its input on unchanged",
};

const TECHNICAL = {
  AND: "is 1 only if every input is 1",
  OR: "is 1 if any input is 1",
  NOT: "inverts its input",
  NAND: "is an AND with an inverted output",
  NOR: "is an OR with an inverted output",
  XOR: "is the odd parity of its inputs",
  XNOR: "is the even parity of its inputs",
  BUFFER: "repeats its input",
};

/** "An AND gate turns on only when all its inputs are on." */
export function gateFact(type, level) {
  const fact = (level === "beginner" ? PLAIN : TECHNICAL)[type];
  const article = /^[AOX]/.test(type) ? "An" : "A";
  return fact ? `${article} ${type} gate ${fact}.` : "";
}
