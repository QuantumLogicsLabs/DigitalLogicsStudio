import React, { useEffect, useRef } from "react";
import { BookOpen, Bot, Lightbulb, X } from "lucide-react";
import { Dismiss, Hints } from "../../../features/boolforge/components/AIPanel";
import { LEARNER_LEVELS } from "../../../features/boolforge/utils/gateFacts";

/**
 * The assistant for a practice problem. It explains and hints, but doesn't
 * build the circuit: that is the exercise.
 */
const ProblemAssistant = ({
  answer, // null | { type: "hint", levels, shown, why?, explaining? } | { type: "text" | "error", text }
  busy,
  level,
  onLevelChange,
  canExplain,
  onHint,
  onMoreHint,
  onExplain,
  onDismiss,
  onClose,
  onSelectGates,
  onShowInputs,
}) => {
  // On small screens an answer starts below the visible part. Each new hint
  // should be in view too, so go to the last one.
  const bodyRef = useRef(null);
  const answerRef = useRef(null);
  useEffect(() => {
    const body = bodyRef.current;
    const target = answer && ([...answerRef.current.querySelectorAll(".ai-hint")].pop() || answerRef.current);
    if (target && body.scrollHeight > body.clientHeight) {
      body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
    }
  }, [answer]);

  return (
  <aside className="circuit-modal-assistant" aria-label="AI assistant">
    <div className="circuit-modal-assistant-head">
      <Bot size={18} aria-hidden="true" />
      <h3>CircuitMind Assistant</h3>
      <button type="button" className="circuit-modal-assistant-close" aria-label="Close assistant" onClick={onClose}>
        <X size={16} />
      </button>
    </div>

    <div className="circuit-modal-assistant-body" ref={bodyRef}>
      <p className="ai-result-text">Stuck? I look at your own circuit and help you one step at a time.</p>
      <div className="ai-section-head">
        <label>
          Explain for
          <select value={level} onChange={(e) => onLevelChange(e.target.value)}>
            {LEARNER_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
      </div>
      <div className="ai-actions">
        <button type="button" className="ai-action ai-action--primary" disabled={busy} onClick={onHint}>
          <Lightbulb size={14} aria-hidden="true" /> Hint
        </button>
        <button
          type="button"
          className="ai-action"
          disabled={busy || !canExplain}
          title={canExplain ? undefined : "Add and connect some gates first"}
          onClick={onExplain}
        >
          <BookOpen size={14} aria-hidden="true" /> {busy ? "Explaining…" : "Explain my circuit"}
        </button>
      </div>

      <div role="status" ref={answerRef}>
        {answer?.type === "hint" && (
          <Hints answer={answer} onMore={onMoreHint} onDismiss={onDismiss} onSelectGates={onSelectGates} onShowInputs={onShowInputs} />
        )}
        {answer?.type === "text" && (
          <section className="ai-result">
            <Dismiss onClick={onDismiss} />
            <h3 className="ai-result-title">What your circuit does now</h3>
            <p className="ai-result-text ai-result-text--long">{answer.text}</p>
          </section>
        )}
        {answer?.type === "error" && (
          <div className="ai-response error">
            <Dismiss onClick={onDismiss} />
            {answer.text}
          </div>
        )}
      </div>
    </div>
  </aside>
  );
};

export default ProblemAssistant;
