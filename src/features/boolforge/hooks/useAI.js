import { useState, useCallback, useRef } from "react";
import { getCircuitHint } from "../../../shared/services/circuitMindService";
import { generateAiCircuit } from "../../../shared/services/aiService";
import { normalizeGeneratedCircuit } from "../utils/normalizeGeneratedCircuit";
import { suggestCircuits } from "../utils/circuitSuggestions";
import { simulateRows } from "../utils/hintContext";

// Self-contained AI integration: prompt state, hint requests, and circuit
// generation. A generated circuit is shown as a preview first, unless the
// canvas is empty and there is nothing to lose.
export function useAI({ gates, wires, inputGates, outputGates, applyCircuit, onPlaced }) {
  const [aiPrompt, setAiPrompt] = useState("");
  const [hint, setHint] = useState(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState("");
  const [isGenLoading, setIsGenLoading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [genError, setGenError] = useState(null);
  const [placedNote, setPlacedNote] = useState(null);

  // The canvas can change while a request is running.
  const gatesRef = useRef(gates);
  gatesRef.current = gates;
  const placedRef = useRef(null); // the last circuit put on a canvas
  const failedPromptRef = useRef(null);

  const place = useCallback(
    (result, newSheet) => {
      applyCircuit(result.circuit, { newSheetName: newSheet ? result.title : null });
      placedRef.current = {
        title: result.title,
        outputs: result.circuit.gates.filter((g) => g.type === "OUTPUT").map((g) => g.label),
      };
      setPreview(null);
      setHint(null);
      setHintError("");
      setPlacedNote({ title: result.title, text: [result.description, result.warning].filter(Boolean).join(" ") });
      onPlaced?.();
    },
    [applyCircuit, onPlaced]
  );

  const runAiGenerate = useCallback(
    async (description) => {
      if (isGenLoading) return;
      const prompt = (description || "").trim();
      const fail = (message, suggestions = suggestCircuits(prompt)) => {
        failedPromptRef.current = prompt;
        setGenError({ message, suggestions, canvasKept: gatesRef.current.length > 0 });
      };
      setGenError(null);
      setPreview(null);
      setPlacedNote(null);
      setHint(null);
      setHintError("");
      if (!prompt) {
        fail("Describe the circuit you want first.");
        return;
      }
      setIsGenLoading(true);
      try {
        const res = await generateAiCircuit({ prompt });
        const data = res?.data || res;
        const circuit = normalizeGeneratedCircuit(data);
        if (!circuit) {
          fail("That circuit can't be shown on the canvas. Try describing it differently.");
          return;
        }
        failedPromptRef.current = null;
        const title = data.circuit_name || prompt;
        const result = {
          circuit,
          title,
          description: data.description !== title ? data.description : "",
          warning: data.warning || "",
        };
        if (gatesRef.current.length === 0) place(result, false);
        else setPreview(result);
      } catch (error) {
        // Other prompts won't help when signed out or sending too fast.
        const blocked = [401, 403, 429].includes(error.response?.status) || !error.response;
        fail(error.message || "The circuit couldn't be generated. Please try again.", blocked ? null : undefined);
      } finally {
        setIsGenLoading(false);
      }
    },
    [isGenLoading, place]
  );

  const handleGenerateCircuit = useCallback(() => runAiGenerate(aiPrompt), [aiPrompt, runAiGenerate]);

  const trySuggestion = useCallback(
    (prompt) => {
      setAiPrompt(prompt);
      runAiGenerate(prompt);
    },
    [runAiGenerate]
  );

  const placePreview = useCallback(
    ({ newSheet }) => {
      if (preview) place(preview, newSheet);
    },
    [preview, place]
  );

  const discardPreview = useCallback(() => setPreview(null), []);

  const handleRequestHint = useCallback(async () => {
    if (hintLoading) return;
    setHintLoading(true);
    setHintError("");
    try {
      const outputs = outputGates.map((g) => g.label);
      // A prompt that couldn't be built says nothing about this circuit.
      const typed = aiPrompt.trim() === failedPromptRef.current ? "" : aiPrompt.trim();
      const placed = placedRef.current;
      const stillThere = placed && placed.outputs.every((label) => outputs.includes(label));
      const data = await getCircuitHint({
        problem: { title: typed || (stillThere ? placed.title : ""), inputs: inputGates.map((g) => g.label), outputs },
        gates,
        wires,
        result: null,
        currentTable: simulateRows(gates, wires),
      });
      setHint(data.hint);
    } catch (error) {
      setHint(null);
      setHintError(error.message || "Couldn't get a hint right now.");
    } finally {
      setHintLoading(false);
    }
  }, [hintLoading, aiPrompt, inputGates, outputGates, gates, wires]);

  return {
    aiPrompt, setAiPrompt,
    hint, setHint,
    hintLoading, hintError, setHintError,
    isGenLoading,
    preview, placePreview, discardPreview,
    genError, trySuggestion,
    placedNote, setPlacedNote,
    handleGenerateCircuit,
    handleRequestHint,
  };
}
