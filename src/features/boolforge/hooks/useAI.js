import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { getCircuitHint } from "../../../shared/services/circuitMindService";
import { generateAiCircuit } from "../../../shared/services/aiService";
import { normalizeGeneratedCircuit } from "../utils/normalizeGeneratedCircuit";
import { suggestCircuits } from "../utils/circuitSuggestions";
import { simulateRows } from "../utils/hintContext";
import { circuitSignature, hasFeedback, logicFromCanvas, outputEquations } from "../utils/circuitLogic";
import { compareCircuits, findWiringProblems } from "../utils/checkCircuit";

const portNames = (gates, type) => gates.filter((g) => g.type === type).map((g) => g.label);

// "Adds RESET. Removes B." for the ports of a changed circuit.
function describePorts(before, after) {
  const names = (gates) => [...portNames(gates, "INPUT"), ...portNames(gates, "OUTPUT")];
  const [old, now] = [names(before), names(after)];
  const added = now.filter((n) => !old.includes(n));
  const removed = old.filter((n) => !now.includes(n));
  return [added.length && `Adds ${added.join(", ")}.`, removed.length && `Removes ${removed.join(", ")}.`].filter(Boolean).join(" ");
}

/**
 * The assistant: build, change, explain, check, fix and hint. One thing runs at
 * a time (busy), and one answer is shown at a time:
 *   { type: "text", title, text }       hint or explanation
 *   { type: "check", ... }              result of a check
 *   { type: "error", message, ... }
 *   { type: "placed", title, text }     a circuit was put on the canvas
 *   { type: "preview", ... }            a circuit waiting for a decision
 * Text and check answers describe one exact circuit, so they disappear when it
 * is edited.
 */
export function useAI({ gates, wires, activeSheetId, applyCircuit, onPlaced }) {
  const [aiPrompt, setAiPrompt] = useState("");
  const [busy, setBusy] = useState(null);
  const [answer, setAnswer] = useState(null);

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

  // ── Build ────────────────────────────────────────────────────────────────
  const build = useCallback(
    (text) => run("build", async () => {
      const prompt = text.trim();
      try {
        if (!prompt) throw new Error("Describe the circuit you want first.");
        const result = await request({ prompt });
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
    [run, request, place]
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
    const placed = placedRef.current.get(canvasRef.current.sheetId);
    const typed = aiPrompt.trim();
    if (placed && (!typed || typed === placed.prompt || typed === failedPromptRef.current)) return { placed, title: placed.title };
    return typed && typed !== failedPromptRef.current ? { prompt: typed, title: typed } : null;
  }, [aiPrompt]);

  // ── Explain and hint ─────────────────────────────────────────────────────
  const describe = useCallback(
    (requestType, title) => run(requestType, async () => {
      const canvas = canvasRef.current;
      const data = await getCircuitHint({
        requestType,
        problem: {
          title: findGoal()?.title || "",
          inputs: portNames(canvas.gates, "INPUT"),
          outputs: portNames(canvas.gates, "OUTPUT"),
        },
        gates: canvas.gates,
        wires: canvas.wires,
        result: null,
        currentTable: simulateRows(canvas.gates, canvas.wires),
        equations: outputEquations(canvas.gates, canvas.wires).map((e) => `${e.name} = ${e.expression}`),
        hasMemory: canvas.memory,
      });
      return { type: "text", title, text: data.hint, signature: canvas.signature };
    }),
    [run, findGoal]
  );
  const handleExplain = useCallback(() => describe("explain", "How it works"), [describe]);
  const handleHint = useCallback(() => describe("hint", "Hint"), [describe]);

  // ── Check and fix ────────────────────────────────────────────────────────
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

  const handleCheck = useCallback(
    () => run("check", async () => {
      const canvas = canvasRef.current;
      const problems = findWiringProblems(canvas.gates, canvas.wires);
      const goal = findGoal();
      const base = { type: "check", signature: canvas.signature, problems, canFix: Boolean(goal) };
      if (problems.length) return { ...base, kind: "wiring" };
      if (!goal) return { ...base, kind: "no-goal" };
      const reference = await getReference(goal);
      return { ...base, ...compareCircuits(canvas, reference.circuit), goal: reference.title, unsure: Boolean(reference.warning) };
    }),
    [run, findGoal, getReference]
  );

  const handleFix = useCallback(
    () => run("fix", async () => {
      const canvas = canvasRef.current;
      const goal = findGoal();
      if (!goal) throw new Error("Describe what the circuit should do in the box above, then choose Fix.");
      const reference = await getReference(goal);
      const found = compareCircuits(canvas, reference.circuit);
      if (found.kind === "match") {
        return { type: "check", signature: canvas.signature, problems: [], ...found, goal: reference.title, unsure: Boolean(reference.warning) };
      }
      return { type: "preview", kind: "fix", result: reference, prompt: aiPrompt.trim() };
    }),
    [run, findGoal, getReference, aiPrompt]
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

  const isCurrent = !answer?.signature || answer.signature === signature;
  return {
    aiPrompt, setAiPrompt,
    busy,
    answer: isCurrent ? answer : null,
    hasMemory: memory,
    handleBuild, trySuggestion, openExample,
    handleExplain, handleHint, handleCheck, handleFix, handleChange,
    placePreview, dismiss,
  };
}
