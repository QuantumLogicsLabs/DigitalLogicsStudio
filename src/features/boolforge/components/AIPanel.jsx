import React from "react";
import { Bot, Lightbulb, Sparkles, X } from "lucide-react";
import { FloatingPanel } from "./FloatingPanel";
import { CircuitPreview } from "./CircuitPreview";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const GeneratedCircuit = ({ preview, onPlace, onDiscard }) => {
  const { gates, wires } = preview.circuit;
  const inputs = gates.filter((g) => g.type === "INPUT").length;
  const outputs = gates.filter((g) => g.type === "OUTPUT").length;
  return (
    <section className="ai-result" aria-label="Generated circuit">
      <h3 className="ai-result-title">{preview.title}</h3>
      <CircuitPreview gates={gates} wires={wires} label={`Preview of ${preview.title}`} />
      <p className="ai-result-meta">
        {count(inputs, "input")} · {count(gates.length - inputs - outputs, "gate")} · {count(outputs, "output")}
      </p>
      {preview.description && <p className="ai-result-text">{preview.description}</p>}
      {preview.warning && <p className="ai-result-text ai-result-text--warning">{preview.warning}</p>}
      <div className="ai-result-actions">
        <button type="button" className="ai-action ai-action--primary" onClick={() => onPlace({ newSheet: true })}>Open in new sheet</button>
        <button type="button" className="ai-action" onClick={() => onPlace({ newSheet: false })}>Replace canvas</button>
        <button type="button" className="ai-action ai-action--quiet" onClick={onDiscard}>Discard</button>
      </div>
    </section>
  );
};

export const AIPanel = ({
  onClose,
  aiPrompt,
  setAiPrompt,
  handleRequestHint,
  hintLoading,
  handleGenerateCircuit,
  isGenLoading,
  hint,
  hintError,
  setHint,
  setHintError,
  preview,
  placePreview,
  discardPreview,
  genError,
  trySuggestion,
  placedNote,
  setPlacedNote,
}) => (
  <FloatingPanel title="CircuitMind Assistant" icon={Bot} onClose={onClose} className="floating-panel--ai">
    <textarea
      className="ai-textarea"
      aria-label="Describe the circuit"
      value={aiPrompt}
      onChange={(e) => setAiPrompt(e.target.value)}
      placeholder="Describe the circuit (e.g. 'half adder', 'A AND B OR C')…"
      rows={3}
    />
    <div className="controls">
      <button className="btn hint-btn" onClick={handleRequestHint} disabled={hintLoading} style={{ cursor: hintLoading ? "wait" : "pointer" }}>
        <Lightbulb size={14} strokeWidth={2} style={{ marginRight: 4, verticalAlign: -2 }} />
        {hintLoading ? "Thinking…" : "Get Hint"}
      </button>
      <button className="btn generate-btn" onClick={handleGenerateCircuit} disabled={isGenLoading} style={{ cursor: isGenLoading ? "wait" : "pointer" }}>
        <Sparkles size={14} strokeWidth={2} style={{ marginRight: 4, verticalAlign: -2 }} />
        {isGenLoading ? "Generating…" : "AI Generate"}
      </button>
    </div>

    <div role="status">
      {genError && (
        <div className="ai-response error">
          {genError.message}
          {genError.canvasKept && <p className="ai-response-note">The circuit on your canvas hasn't changed.</p>}
          {genError.suggestions && (
            <>
              <p className="ai-response-note">{genError.suggestions.title}</p>
              <div className="ai-suggestions">
                {genError.suggestions.items.map((item) => (
                  <button key={item.prompt} type="button" className="ai-suggestion" disabled={isGenLoading} onClick={() => trySuggestion(item.prompt)}>
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {preview && <GeneratedCircuit preview={preview} onPlace={placePreview} onDiscard={discardPreview} />}

      {placedNote && (
        <div className="ai-response">
          <button className="dismiss-hint" aria-label="Dismiss" onClick={() => setPlacedNote(null)}>
            <X size={13} strokeWidth={2.5} />
          </button>
          <strong>{placedNote.title}</strong>
          {placedNote.text && <p className="ai-response-note">{placedNote.text}</p>}
        </div>
      )}

      {(hint || hintError) && (
        <div className={`ai-response ${hintError ? "error" : ""}`}>
          <button className="dismiss-hint" aria-label="Dismiss" onClick={() => { setHint(null); setHintError(""); }}>
            <X size={13} strokeWidth={2.5} />
          </button>
          {hintError || hint}
        </div>
      )}
    </div>
  </FloatingPanel>
);
