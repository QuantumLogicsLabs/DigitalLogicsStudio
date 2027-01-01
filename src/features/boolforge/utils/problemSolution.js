import { validateCircuit } from "../../../shared/utils/circuitProblemValidator";
import { MAX_GATE_INPUTS } from "./constants";
import { normalizeGeneratedCircuit } from "./normalizeGeneratedCircuit";

const INVERTED = { AND: "NAND", OR: "NOR", XOR: "XNOR", NAND: "AND", NOR: "OR", XNOR: "XOR" };
const SYMBOLS = { "+": "+", "·": ".", "•": ".", "*": ".", "⊕": "^", "^": "^", "⊙": "=", "(": "(", ")": ")", "'": "'" };

// "AB + S_int'" -> tokens. Names are matched longest first, so "Bin" isn't "B".
function tokenize(text, names) {
  const tokens = [];
  for (let i = 0; i < text.length;) {
    const name = names.find((n) => text.startsWith(n, i));
    if (/\s/.test(text[i])) i += 1;
    else if (name) {
      tokens.push({ name });
      i += name.length;
    } else if (SYMBOLS[text[i]]) {
      tokens.push(SYMBOLS[text[i]]);
      i += 1;
    } else throw new Error(`Can't read "${text.slice(i)}"`);
  }
  return tokens;
}

/** Reads the lines "S = A ⊕ B" as [name, text] pairs. Later lines win. */
function readEquations(lines) {
  const equations = new Map();
  let last = null;
  (lines || []).forEach((line) => {
    const clean = line.replace(/\[[^\]]*\]\s*$/, "").trim();
    const at = clean.indexOf("=");
    if (at > 0) {
      last = clean.slice(0, at).trim();
      equations.set(last, clean.slice(at + 1).trim());
    } else if (last) equations.set(last, `${equations.get(last)} ${clean}`);
  });
  return equations;
}

function buildFromEquations(problem) {
  const equations = readEquations(problem.equations);
  const names = [...new Set([...problem.inputs, ...equations.keys()])].sort((a, b) => b.length - a.length);
  const gates = [];
  const wires = [];
  const made = new Map(); // the same gate isn't built twice

  // A signal is a gate ID, or a name that is looked up at the end, because in a
  // latch the two outputs need each other.
  const gate = (type, sources) => {
    if (sources.length > MAX_GATE_INPUTS) throw new Error("Too many inputs for one gate");
    const key = JSON.stringify([type, sources]);
    if (!made.has(key)) {
      const id = gates.push({ id: gates.length, type, label: type, inputs: sources.length }) - 1;
      made.set(key, id);
      sources.forEach((from, toIndex) => wires.push({ from, toId: id, toIndex }));
    }
    return made.get(key);
  };

  const parse = (text) => {
    const tokens = tokenize(text, names);
    let at = 0;
    const chain = (next, symbol, type, implied = false) => () => {
      const parts = [next()];
      while (tokens[at] === symbol || (implied && (tokens[at]?.name || tokens[at] === "("))) {
        if (tokens[at] === symbol) at += 1;
        parts.push(next());
      }
      return parts.length === 1 ? parts[0] : { type, parts };
    };
    const atom = () => {
      const token = tokens[at];
      at += 1;
      let node;
      if (token?.name) node = token;
      else if (token === "(") {
        node = sum();
        if (tokens[at] !== ")") throw new Error("Missing )");
        at += 1;
      } else throw new Error("Unexpected end or symbol");
      for (; tokens[at] === "'"; at += 1) {
        if (node.type === "NOT") [node] = node.parts;
        else node = INVERTED[node.type] ? { ...node, type: INVERTED[node.type] } : { type: "NOT", parts: [node] };
      }
      return node;
    };
    const product = chain(atom, ".", "AND", true);
    const same = chain(product, "=", "XNOR");
    const exclusive = chain(same, "^", "XOR");
    const sum = chain(exclusive, "+", "OR");
    const node = sum();
    if (at !== tokens.length) throw new Error("Unexpected symbol");
    return node;
  };
  const place = (node) => (node.name ? node.name : gate(node.type, node.parts.map(place)));

  const signals = new Map(problem.inputs.map((name) => [name, gates.push({ id: gates.length, type: "INPUT", label: name }) - 1]));
  const needed = [...problem.outputs];
  for (const name of needed) {
    if (signals.has(name)) continue;
    const node = parse(equations.get(name) || "");
    signals.set(name, place(node));
    const visit = (n) => (n.name ? needed.push(n.name) : n.parts.forEach(visit));
    visit(node);
  }
  const resolve = (signal, depth = 0) => {
    if (typeof signal === "number") return signal;
    if (depth > signals.size) throw new Error("Goes in circles");
    return resolve(signals.get(signal), depth + 1);
  };
  problem.outputs.forEach((name) => {
    const id = gates.push({ id: gates.length, type: "OUTPUT", label: name, inputs: 1 }) - 1;
    wires.push({ from: name, toId: id, toIndex: 0 });
  });
  return { gates, wires: wires.map(({ from, ...wire }, id) => ({ id, fromId: resolve(from), ...wire })) };
}

/** True if the problem's own grader accepts the circuit. */
export const solves = (circuit, problem) => Boolean(circuit) && validateCircuit(circuit.gates, circuit.wires, problem).pass;

/** A correct circuit made from the problem's equations, or null. */
export function solutionFromEquations(problem) {
  try {
    const circuit = normalizeGeneratedCircuit(buildFromEquations(problem));
    return solves(circuit, problem) ? circuit : null;
  } catch {
    return null;
  }
}
