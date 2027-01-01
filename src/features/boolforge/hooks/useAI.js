import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { getCircuitHint } from "../../../shared/services/circuitMindService";
import { generateAiCircuit } from "../../../shared/services/aiService";
import { normalizeGeneratedCircuit } from "../utils/normalizeGeneratedCircuit";
import { suggestCircuits } from "../utils/circuitSuggestions";
import { simulateRows } from "../utils/hintContext";
import { circuitSignature, hasFeedback, logicFromCanvas, outputEquations } from "../utils/circuitLogic";
import { compareCircuits, findWiringProblems } from "../utils/checkCircuit";
import { buildSteps } from "../utils/buildSteps";
import { loadLevel, saveLevel } from "../utils/gateFacts";
import { makeHints } from "../utils/hintLevels";
import { checkProblem, makeProblemHints } from "../utils/problemHints";
import { solutionFromEquations, solves } from "../utils/problemSolution";
import { trackPracticeEngagement } from "../../../shared/utils/analytics";

const portNames = (gates, type) => gates.filter((g) => g.type === type).map((g) => g.label);

// "Adds RESET. Removes B." for the ports of a changed circuit.
function describePorts(before, after) {
  const names = (gates) => [...portNames(gates, "INPUT"), ...portNames(gates, "OUTPUT")];
  const [old, now] = [names(before), names(after)];
  const added = now.filter((n) => !old.includes(n));
  const removed = old.filter((n) => !now.includes(n));
  return [added.length && `Adds ${added.join(", ")}.`, removed.length && `Removes ${removed.join(", ")}.`].filter(Boolean).join(" ");
}

// What Build starts with in a practice problem.
const problemPrompt = ({ title, inputs, outputs }) => `${title.trim()} with inputs ${inputs.join(", ")} and outputs ${outputs.join(", ")}`;

/**
 * The assistant: build, change, explain, check, fix and hint. One thing runs at
 * a time (busy), and one answer is shown at a time:
 *   { type: "text", title, text }       explanation, or a hint without a goal
 *   { type: "hint", levels, shown }     hints that give away more each time
 *   { type: "steps", steps, index }     the circuit replayed part by part
 *   { type: "check", ... }              result of a check
 *   { type: "error", message, ... }
 *   { type: "placed", title, text }     a circuit was put on the canvas
 *   { type: "preview", ... }            a circuit waiting for a decision
 *   { type: "challenge", title, text }  a circuit with a mistake to find
 * Answers about the circuit describe one exact circuit, so they disappear when it
 * is edited.
 *
 * In a practice problem, the problem is the goal: its own grader checks the
 * circuit, with the learner's port assignment if there is one.
 */
export function useAI({ gates, wires, activeSheetId, applyCircuit, onPlaced, problem = null, assignment = null }) {
  const [aiPrompt, setAiPrompt] = useState(() => (problem ? problemPrompt(problem) : ""));
  const [busy, setBusy] = useState(null);
  const [answer, setAnswer] = useState(null);

  const [level, setLevelState] = useState(loadLevel);
  const setLevel = useCallback((value) => {
    saveLevel(value);
    setLevelState(value);
    setAnswer((a) => (a?.type === "steps" ? null : a)); // its texts are for the old level
  }, []);

  const signature = useMemo(() => circuitSignature(gates, wires), [gates, wires]);
  const memory = useMemo(() => hasFeedback(gates, wires), [gates, wires]);

  // The canvas can change while a request is running.
  const canvasRef = useRef(null);
  canvasRef.current = { gates, wires, signature, memory, sheetId: activeSheetId };

  // Sheet ID -> the circuit last put there, which is what Check compares with.
  const placedRef = useRef(new Map());
  const failedPromptRef = useRef(null);
  const referenceRef = useRef(null); // the last circuit generated for a check
  const busyRef = useRef(false);

  // An emptied sheet no longer has anything to do with the old circuit.
  useEffect(() => {
    if (gates.length === 0) placedRef.current.delete(activeSheetId);
  }, [gates.length, activeSheetId]);

  const run = useCallback(async (name, task) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(name);
    setAnswer(null);
    try {
      setAnswer(await task());
    } catch (error) {
      setAnswer({
        type: "error",
        message: error.message || "Something went wrong. Please try again.",
        suggestions: error.suggestions,
        canvasKept: canvasRef.current.gates.length > 0,
      });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }, []);

  const place = useCallback(
    (result, newSheet, prompt) => {
      const sheetId = applyCircuit(result.circuit, { newSheetName: newSheet ? result.title : null });
      placedRef.current.set(sheetId, {
        circuit: result.circuit,
        logic: result.logic,
        title: result.title,
        warning: result.warning,
        prompt,
        signature: circuitSignature(result.circuit.gates, result.circuit.wires),
      });
      onPlaced?.();
      return { type: "placed", title: result.title, text: [result.description, result.warning].filter(Boolean).join(" ") };
    },
    [applyCircuit, onPlaced]
  );

  // Returns { circuit, logic, title, description, warning } or throws an error
  // whose message can be shown.
  const request = useCallback(async (payload) => {
    let data;
    try {
      const res = await generateAiCircuit(payload);
      data = res?.data || res;
    } catch (error) {
      // Other prompts won't help when signed out or sending too fast.
      error.blocked = [401, 403, 429].includes(error.response?.status) || !error.response;
      throw error;
    }
    const circuit = normalizeGeneratedCircuit(data);
    if (!circuit) throw new Error("That circuit can't be shown on the canvas. Try describing it differently.");
    const title = data.circuit_name || payload.prompt;
    return {
      circuit,
      logic: data.logic || null,
      title,
      description: data.description !== title ? data.description || "" : "",
      warning: data.warning || "",
    };
  }, []);

  // ── Practice problem ─────────────────────────────────────────────────────
  const solutionRef = useRef(null);
  // A circuit that the problem's grader accepts, or an error.
  const getSolution = useCallback(async () => {
    if (solutionRef.current?.problem !== problem) {
      let circuit = solutionFromEquations(problem);
      if (!circuit) {
        const { inputs, outputs, truthTable } = problem;
        ({ circuit } = await request({ inputs, outputs, truthTable }));
      }
      if (!solves(circuit, problem)) throw new Error("I couldn't make a circuit that passes this problem's check. Try Hint instead.");
      solutionRef.current = { problem, circuit, logic: null, title: problem.title.trim(), description: "", warning: "" };
    }
    return solutionRef.current;
  }, [problem, request]);

  const track = useCallback((action, params) => {
    if (problem) trackPracticeEngagement(action, { problem_id: problem.id, problem_title: problem.title, ...params });
  }, [problem]);

  // ── Build ────────────────────────────────────────────────────────────────
  const build = useCallback(
    (text) => run("build", async () => {
      const prompt = text.trim();
      try {
        if (!prompt) throw new Error("Describe the circuit you want first.");
        const result = problem && prompt === problemPrompt(problem) ? await getSolution() : await request({ prompt });
        failedPromptRef.current = null;
        return canvasRef.current.gates.length === 0
          ? place(result, false, prompt)
          : { type: "preview", kind: "build", result, prompt };
      } catch (error) {
        failedPromptRef.current = prompt;
        if (!error.blocked) error.suggestions = suggestCircuits(prompt);
        throw error;
      }
    }),
    [run, request, place, problem, getSolution]
  );

  const handleBuild = useCallback(() => build(aiPrompt), [build, aiPrompt]);

  const trySuggestion = useCallback(
    (prompt) => {
      setAiPrompt(prompt);
      build(prompt);
    },
    [build]
  );

  const openExample = useCallback(
    (example) => {
      const circuit = normalizeGeneratedCircuit(example);
      setAiPrompt("");
      setAnswer(place({ ...example, circuit, warning: "" }, false, ""));
    },
    [place]
  );

  // Puts a circuit with a mistake on the canvas. Check and Hint compare it with
  // the correct one.
  const startChallenge = useCallback(
    ({ circuit, goal, goalTitle, logic, title, text }) => {
      const sheetId = applyCircuit(circuit);
      placedRef.current.set(sheetId, {
        circuit: goal,
        logic,
        title: goalTitle,
        warning: "",
        prompt: "",
        signature: circuitSignature(goal.gates, goal.wires),
      });
      onPlaced?.();
      setAnswer({ type: "challenge", title, text, signature: circuitSignature(circuit.gates, circuit.wires) });
    },
    [applyCircuit, onPlaced]
  );

  const placePreview = useCallback(
    ({ newSheet }) => {
      if (answer?.type === "preview") setAnswer(place(answer.result, newSheet, answer.prompt));
    },
    [answer, place]
  );

  const dismiss = useCallback(() => setAnswer(null), []);

  // ── What the circuit is meant to do ──────────────────────────────────────
  // What was typed counts, unless it couldn't be built or is what the circuit
  // on this sheet came from.
  const findGoal = useCallback(() => {
    if (problem) return { title: problem.title };
    const placed = placedRef.current.get(canvasRef.current.sheetId);
    const typed = aiPrompt.trim();
    if (placed && (!typed || typed === placed.prompt || typed === failedPromptRef.current)) return { placed, title: placed.title };
    return typed && typed !== failedPromptRef.current ? { prompt: typed, title: typed } : null;
  }, [aiPrompt, problem]);

  const getReference = useCallback(
    async (goal) => {
      if (goal.placed) return goal.placed;
      if (referenceRef.current?.prompt !== goal.prompt) {
        referenceRef.current = { prompt: goal.prompt, ...(await request({ prompt: goal.prompt })) };
      }
      return referenceRef.current;
    },
    [request]
  );

  // ── Explain and hint ─────────────────────────────────────────────────────
  const ask = useCallback(
    (requestType, canvas, { finding, goal = findGoal()?.title } = {}) => getCircuitHint({
      requestType,
      level,
      finding,
      problem: {
        title: goal || "",
        inputs: portNames(canvas.gates, "INPUT"),
        outputs: portNames(canvas.gates, "OUTPUT"),
      },
      gates: canvas.gates,
      wires: canvas.wires,
      result: null,
      currentTable: simulateRows(canvas.gates, canvas.wires),
      equations: outputEquations(canvas.gates, canvas.wires).map((e) => `${e.name} = ${e.expression}`),
      hasMemory: canvas.memory,
    }),
    [level, findGoal]
  );

  const handleExplain = useCallback(
    () => run("explain", async () => {
      const canvas = canvasRef.current;
      // The simulator, not the AI, decides whether this is what it should be.
      // The AI only hears the goal when it is met, so it can't bend the facts.
      track("request_explanation");
      const { placed, title } = findGoal() || {};
      const met = problem
        ? checkProblem(canvas, problem, assignment).kind === "match"
        : Boolean(placed) && compareCircuits(canvas, placed.circuit).kind === "match";
      const data = await ask("explain", canvas, { goal: met ? title : "" });
      let note = "";
      if (problem && !met) note = `This doesn't solve ${title} yet. Choose Hint to find out why.`;
      else if (placed && !met) note = `This no longer does the same as ${title}. If that isn't on purpose, choose Hint to find out why.`;
      return {
        type: "text",
        title: "How it works",
        text: data.hint,
        note,
        signature: canvas.signature,
      };
    }),
    [run, ask, findGoal, track, problem, assignment]
  );

  const handleHint = useCallback(
    () => run("hint", async () => {
      const canvas = canvasRef.current;
      if (problem) {
        track("request_hint", { hint_level: 1 });
        const found = makeProblemHints(canvas, problem, assignment, level);
        return found.solved
          ? { type: "check", ...checkProblem(canvas, problem, assignment), signature: canvas.signature }
          : { type: "hint", ...found, shown: 1, signature: canvas.signature };
      }
      const goal = findGoal();
      const connected = findWiringProblems(canvas.gates, canvas.wires).length === 0;
      // Without a login, or for a goal that can't be built, there is nothing to
      // compare with. The AI's hint is still useful then.
      const reference = goal && connected ? await getReference(goal).catch(() => null) : null;
      const hints = makeHints(canvas, reference, level);
      if (hints) return { type: "hint", ...hints, shown: 1, signature: canvas.signature, unsure: Boolean(reference?.warning) };
      if (reference) {
        return {
          type: "check", problems: [], ...compareCircuits(canvas, reference.circuit),
          goal: reference.title, unsure: Boolean(reference.warning), signature: canvas.signature,
        };
      }
      const data = await ask("hint", canvas);
      return { type: "text", title: "Hint", text: data.hint, note: "This hint comes from the AI alone and wasn't checked by the simulator.", signature: canvas.signature };
    }),
    [run, ask, findGoal, getReference, level, track, problem, assignment]
  );

  // Shows the next hint. With the last one, the AI adds why the fix works.
  const handleMoreHint = useCallback(async () => {
    if (answer?.type !== "hint" || answer.shown >= answer.levels.length) return;
    const next = { ...answer, shown: answer.shown + 1 };
    const last = next.shown === next.levels.length && Boolean(next.finding);
    next.explaining = last;
    setAnswer(next);
    track("request_hint", { hint_level: next.shown });
    if (!last) return;
    let why = "";
    try {
      const data = await ask("fix", canvasRef.current, { finding: next.finding });
      if (data.source === "llm") why = data.hint;
    } catch {
      // The fix itself is already on screen.
    }
    setAnswer((a) => (a === next ? { ...a, why, explaining: false } : a));
  }, [answer, ask, track]);

  // ── Step by step ─────────────────────────────────────────────────────────
  const handleSteps = useCallback(() => {
    if (busyRef.current) return;
    const canvas = canvasRef.current;
    setAnswer({ type: "steps", steps: buildSteps(canvas.gates, canvas.wires, level), index: 0, signature: canvas.signature });
  }, [level]);

  const goToStep = useCallback((index) => {
    setAnswer((a) => (a?.type === "steps" && index >= 0 && index < a.steps.length ? { ...a, index } : a));
  }, []);

  // ── Check and fix ────────────────────────────────────────────────────────
  const handleCheck = useCallback(
    () => run("check", async () => {
      const canvas = canvasRef.current;
      if (problem) return { type: "check", ...checkProblem(canvas, problem, assignment), signature: canvas.signature };
      const problems = findWiringProblems(canvas.gates, canvas.wires);
      const goal = findGoal();
      const base = { type: "check", signature: canvas.signature, problems, canFix: Boolean(goal) };
      if (problems.length) return { ...base, kind: "wiring" };
      if (!goal) return { ...base, kind: "no-goal" };
      const reference = await getReference(goal);
      return { ...base, ...compareCircuits(canvas, reference.circuit), goal: reference.title, unsure: Boolean(reference.warning) };
    }),
    [run, findGoal, getReference, problem, assignment]
  );

  const handleFix = useCallback(
    () => run("fix", async () => {
      const canvas = canvasRef.current;
      if (problem) {
        track("request_solution");
        const found = checkProblem(canvas, problem, assignment);
        if (found.kind === "match") return { type: "check", ...found, signature: canvas.signature };
        return { type: "preview", kind: "fix", result: await getSolution(), prompt: aiPrompt.trim() };
      }
      const goal = findGoal();
      if (!goal) throw new Error("Describe what the circuit should do in the box above, then choose Fix.");
      const reference = await getReference(goal);
      const found = compareCircuits(canvas, reference.circuit);
      if (found.kind === "match") {
        return { type: "check", signature: canvas.signature, problems: [], ...found, goal: reference.title, unsure: Boolean(reference.warning) };
      }
      return { type: "preview", kind: "fix", result: reference, prompt: aiPrompt.trim() };
    }),
    [run, findGoal, getReference, aiPrompt, track, problem, assignment, getSolution]
  );

  // ── Change ───────────────────────────────────────────────────────────────
  const handleChange = useCallback(
    (change) => run("change", async () => {
      const canvas = canvasRef.current;
      const placed = placedRef.current.get(canvas.sheetId);
      let logic = placed?.signature === canvas.signature ? placed.logic : null;
      if (!logic) {
        const read = logicFromCanvas(canvas.gates, canvas.wires);
        if (read.error) throw new Error(read.error);
        logic = read.logic;
      }
      const result = await request({ prompt: change.trim(), current: { title: findGoal()?.title || "My circuit", logic } });
      return {
        type: "preview",
        kind: "change",
        result,
        ports: describePorts(canvas.gates, result.circuit.gates),
        prompt: aiPrompt.trim(),
      };
    }),
    [run, request, findGoal, aiPrompt]
  );

  // While replaying, the canvas shows only the parts up to the current step.
  const reveal = useMemo(() => {
    if (answer?.type !== "steps" || answer.signature !== signature) return null;
    return {
      shown: new Set(answer.steps.slice(0, answer.index + 1).flatMap((s) => s.ids)),
      current: new Set(answer.steps[answer.index].ids),
    };
  }, [answer, signature]);

  const isCurrent = !answer?.signature || answer.signature === signature;
  return {
    aiPrompt, setAiPrompt,
    busy,
    answer: isCurrent ? answer : null,
    hasMemory: memory,
    inProblem: Boolean(problem),
    handleBuild, trySuggestion, openExample, startChallenge,
    level, setLevel, reveal,
    handleExplain, handleHint, handleMoreHint, handleSteps, goToStep, handleCheck, handleFix, handleChange,
    placePreview, dismiss,
  };
}
