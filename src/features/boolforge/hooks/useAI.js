import { useState, useCallback } from "react";
import { getCircuitHint } from "../../../shared/services/circuitMindService";
import { generateAiCircuit } from "../../../shared/services/aiService";
import { useToast } from "../../../shared/context/ToastContext";
import { normalizeGeneratedCircuit } from "../utils/normalizeGeneratedCircuit";

// Self-contained AI integration: prompt state, hint requests, and circuit
// generation.
export function useAI({
  gates,
  wires,
  inputGates,
  outputGates,
  setGates,
  setWires,
  setGateIdCounter,
  setWireIdCounter,
  setInputCounter,
  setOutputCounter,
  saveToHistory,
}) {
  const toast = useToast();
  const [aiPrompt, setAiPrompt] = useState("");
  const [hint, setHint] = useState(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState("");
  const [isGenLoading, setIsGenLoading] = useState(false);

  const isCircuitComplete = gates.length > 0 && wires.length > 0 && inputGates.length > 0 && outputGates.length > 0;

  const applyGeneratedCircuit = useCallback(
    (data) => {
      const circuit = normalizeGeneratedCircuit(data);
      if (!circuit) {
        toast.warning("The generator returned a circuit that can't be shown. Try describing it differently.");
        return false;
      }
      setGates(circuit.gates);
      setWires(circuit.wires);
      setGateIdCounter(circuit.gateIdCounter);
      setWireIdCounter(circuit.wireIdCounter);
      setInputCounter(circuit.inputCounter);
      setOutputCounter(circuit.outputCounter);
      setTimeout(() => saveToHistory(), 0);
      return true;
    },
    [setGates, setWires, setGateIdCounter, setWireIdCounter, setInputCounter, setOutputCounter, saveToHistory, toast]
  );

  const runAiGenerate = useCallback(
    async (description) => {
      if (isGenLoading) return;
      const prompt = (description || "").trim();
      if (!prompt) {
        toast.info('Describe the circuit first, for example "4-bit adder" or "A AND B OR C".');
        return;
      }
      setIsGenLoading(true);
      try {
        const res = await generateAiCircuit({ prompt });
        const data = res?.data || res;
        if (applyGeneratedCircuit(data)) {
          const details = [data.description !== data.circuit_name && data.description, data.warning].filter(Boolean).join(" ");
          const show = data.warning ? toast.warning : toast.success;
          show(details || "Circuit generated.", { title: data.circuit_name, duration: data.warning ? 9000 : 6000 });
        }
      } catch (error) {
        toast.error(error.message || "Could not generate circuit. Make sure backend is running.");
      } finally {
        setIsGenLoading(false);
      }
    },
    [isGenLoading, applyGeneratedCircuit, toast]
  );

  const handleGenerateCircuit = useCallback(() => runAiGenerate(aiPrompt), [aiPrompt, runAiGenerate]);

  const handleRequestHint = useCallback(async () => {
    if (hintLoading) return;
    setHintLoading(true);
    setHintError("");
    try {
      const problemContext = {
        title: aiPrompt || "Custom circuit", description: aiPrompt || "",
        inputs: inputGates.map((g) => g.label), outputs: outputGates.map((g) => g.label), truthTable: [],
      };
      const data = await getCircuitHint({ problem: problemContext, gates, wires, result: null });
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
    isCircuitComplete,
    applyGeneratedCircuit,
    runAiGenerate,
    handleGenerateCircuit,
    handleRequestHint,
  };
}
