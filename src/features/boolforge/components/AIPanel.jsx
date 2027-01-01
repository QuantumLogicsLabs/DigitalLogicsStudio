import React, { useEffect, useRef, useState } from "react";
import { BookOpen, Bot, CircleCheck, Footprints, Lightbulb, Sparkles, Wrench, X } from "lucide-react";
import { FloatingPanel } from "./FloatingPanel";
import { CircuitPreview } from "./CircuitPreview";
import { LEARNER_LEVELS } from "../utils/gateFacts";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const listValues = (values) => Object.entries(values).map(([name, value]) => `${name}=${value}`).join(", ");

const PREVIEW_HEADING = { build: "", change: "Changed: ", fix: "Working version: " };

const Preview = ({ answer, oneSheet, onPlace, onDiscard }) => {
  const { result, kind, ports } = answer;
  const { gates, wires } = result.circuit;
  const inputs = gates.filter((g) => g.type === "INPUT").length;
  const outputs = gates.filter((g) => g.type === "OUTPUT").length;
  const replace = { label: "Replace canvas", newSheet: false };
  const open = { label: "Open in new sheet", newSheet: true };
  const [first, second] = kind === "build" ? [open, replace] : [replace, open];
  return (
    <section className="ai-result" aria-label="New circuit">
      <h3 className="ai-result-title">{PREVIEW_HEADING[kind]}{result.title}</h3>
      <CircuitPreview gates={gates} wires={wires} label={`Preview of ${result.title}`} />
      <p className="ai-result-meta">
        {count(inputs, "input")} · {count(gates.length - inputs - outputs, "gate")} · {count(outputs, "output")}
      </p>
      {ports && <p className="ai-result-text">{ports}</p>}
      {result.description && <p className="ai-result-text">{result.description}</p>}
      {result.warning && <p className="ai-result-text ai-result-text--warning">{result.warning}</p>}
      <div className="ai-result-actions">
        {(oneSheet ? [replace] : [first, second]).map((choice, i) => (
          <button key={choice.label} type="button" className={`ai-action${i === 0 ? " ai-action--primary" : ""}`} onClick={() => onPlace(choice)}>{choice.label}</button>
        ))}
        <button type="button" className="ai-action ai-action--quiet" onClick={onDiscard}>Discard</button>
      </div>
    </section>
  );
};

const CheckResult = ({ answer, onSelectGates, onShowInputs, onFix, onHint }) => {
  const { kind, problems, goal, total, wrong, memory, sampled, unsure, examples, canFix } = answer;
  const cases = memory ? "steps" : sampled ? "sampled input combinations" : "input combinations";
  const fix = canFix && (
    <div className="ai-result-actions">
      {kind !== "names" && <button type="button" className="ai-action ai-action--primary" onClick={onHint}>Give me a hint</button>}
      <button type="button" className="ai-action" onClick={onFix}>Show a working version</button>
    </div>
  );

  if (kind === "wiring") {
    return (
      <section className="ai-result ai-result--warn">
        <h3 className="ai-result-title">{problems.length === 1 ? "One thing to connect" : "A few things to connect"}</h3>
        <ul className="ai-problems">
          {problems.map((p) => (
            <li key={p.text}>
              {p.gateId === undefined ? p.text : (
                <button type="button" title="Select it on the canvas" onClick={() => onSelectGates([p.gateId])}>{p.text}</button>
              )}
            </li>
          ))}
        </ul>
        {fix}
      </section>
    );
  }
  if (kind === "error") {
    return (
      <section className="ai-result ai-result--warn">
        <h3 className="ai-result-title">Not ready to check yet</h3>
        <p className="ai-result-text">{answer.error}</p>
        {fix}
      </section>
    );
  }
  if (kind === "no-goal") {
    return (
      <section className="ai-result">
        <h3 className="ai-result-title">Everything is connected</h3>
        <p className="ai-result-text">To check that it does the right thing, describe what it should do in the box above, then choose Check again.</p>
      </section>
    );
  }
  if (kind === "names") {
    return (
      <section className="ai-result ai-result--warn">
        <h3 className="ai-result-title">The names don't match yet</h3>
        <p className="ai-result-text">To compare it with {goal}, it needs these names. Double-click a part to rename it.</p>
        <p className="ai-result-text"><strong>Inputs:</strong> {answer.inputs.join(", ")}<br /><strong>Outputs:</strong> {answer.outputs.join(", ")}</p>
        {fix}
      </section>
    );
  }
  const note = unsure && <p className="ai-result-text ai-result-text--warning">The expected circuit was designed by AI, so it could be wrong too.</p>;
  if (kind === "match") {
    return (
      <section className="ai-result ai-result--good">
        <h3 className="ai-result-title">It works</h3>
        <p className="ai-result-text">It does the same as {goal} in all {total} {cases}.</p>
        {note}
      </section>
    );
  }
  return (
    <section className="ai-result ai-result--warn">
      <h3 className="ai-result-title">Not right yet</h3>
      <p className="ai-result-text">{wrong} of {total} {cases} differ from {goal}.</p>
      <ul className="ai-problems">
        {examples.map((e) => (
          <li key={e.step}>
            {memory
              ? e.text || `Step ${e.step}: ${e.output} is ${e.got}, but should be ${e.expected}.`
              : (
                <button type="button" title="Set these inputs on the canvas" onClick={() => onShowInputs(e.inputs)}>
                  When {listValues(e.inputs)}: {e.output} is {e.got}, but should be {e.expected}.
                </button>
              )}
          </li>
        ))}
      </ul>
      {note}
      {fix}
    </section>
  );
};

const Dismiss = ({ onClick }) => (
  <button type="button" className="dismiss-hint" aria-label="Dismiss" onClick={onClick}>
    <X size={13} strokeWidth={2.5} />
  </button>
);

const MORE_HINT = ["", "Show me where", "Show me the fix"];

const Hints = ({ answer, onMore, onDismiss, onSelectGates, onShowInputs }) => {
  const { levels, shown, why, explaining, unsure } = answer;
  const { gateIds } = levels[shown - 1];

  // Point at the place on the canvas as soon as a hint names it.
  const selectRef = useRef(onSelectGates);
  selectRef.current = onSelectGates;
  useEffect(() => {
    if (gateIds?.length) selectRef.current(gateIds);
  }, [gateIds]);

  return (
    <section className="ai-result ai-result--warn">
      <Dismiss onClick={onDismiss} />
      {levels.slice(0, shown).map((hint) => (
        <div key={hint.title} className="ai-hint">
          <h3 className="ai-result-title">{hint.title}</h3>
          <p className="ai-result-text">{hint.text}</p>
          {hint.inputs && (
            <button type="button" className="ai-suggestion" onClick={() => onShowInputs(hint.inputs)}>Set these inputs</button>
          )}
        </div>
      ))}
      {explaining && <p className="ai-result-text">Writing down why…</p>}
      {why && <p className="ai-result-text ai-result-text--long">{why}</p>}
      {unsure && <p className="ai-result-text ai-result-text--warning">The expected circuit was designed by AI, so it could be wrong too.</p>}
      {shown < levels.length && (
        <div className="ai-result-actions">
          <button type="button" className="ai-action ai-action--primary" onClick={onMore}>{MORE_HINT[shown]}</button>
        </div>
      )}
    </section>
  );
};

const Steps = ({ answer, onGo, onDone }) => {
  const { steps, index } = answer;
  const isLast = index === steps.length - 1;
  return (
    <section className="ai-result" aria-label="Step by step">
      <p className="ai-result-meta">Step {index + 1} of {steps.length}</p>
      <h3 className="ai-result-title">{steps[index].title}</h3>
      <p className="ai-result-text">{steps[index].text}</p>
      <div className="ai-result-actions">
        <button type="button" className="ai-action ai-action--primary" onClick={() => (isLast ? onDone() : onGo(index + 1))}>{isLast ? "Done" : "Next"}</button>
        <button type="button" className="ai-action" disabled={index === 0} onClick={() => onGo(index - 1)}>Back</button>
        {!isLast && <button type="button" className="ai-action ai-action--quiet" onClick={onDone}>Show everything</button>}
      </div>
    </section>
  );
};

const ACTIONS = [
  { name: "explain", label: "Explain", busy: "Explaining…", icon: BookOpen, run: "handleExplain" },
  { name: "steps", label: "Step by step", icon: Footprints, run: "handleSteps" },
  { name: "check", label: "Check", busy: "Checking…", icon: CircleCheck, run: "handleCheck" },
  { name: "hint", label: "Hint", busy: "Thinking…", icon: Lightbulb, run: "handleHint" },
  { name: "fix", label: "Fix", busy: "Fixing…", icon: Wrench, run: "handleFix" },
];

export const AIPanel = ({ ai, onClose, hasCircuit, onOpenSimulate, onSelectGates, onShowInputs }) => {
  const { busy, answer } = ai;
  const [change, setChange] = useState("");
  const quickChanges = ai.hasMemory ? ["Add a reset", "Add an enable"] : ["Use only NAND gates", "Add an enable"];

  // On small screens the answer starts below the visible part of the panel.
  const answerRef = useRef(null);
  useEffect(() => {
    if (answer) answerRef.current?.scrollIntoView({ block: "nearest" });
  }, [answer]);

  const submitChange = (e) => {
    e.preventDefault();
    if (change.trim()) ai.handleChange(change);
  };

  return (
    <FloatingPanel title="CircuitMind Assistant" icon={Bot} onClose={onClose} className="floating-panel--ai">
      <label className="ai-label" htmlFor="ai-prompt">What do you want to build?</label>
      <textarea
        id="ai-prompt"
        className="ai-textarea"
        value={ai.aiPrompt}
        onChange={(e) => ai.setAiPrompt(e.target.value)}
        placeholder="half adder, or: an alarm that sounds when the door is open and the system is armed"
        maxLength={1000}
        rows={3}
      />
      <button type="button" className="ai-build" onClick={ai.handleBuild} disabled={Boolean(busy)}>
        <Sparkles size={14} strokeWidth={2} aria-hidden="true" />
        {busy === "build" ? "Building…" : "Build"}
      </button>

      {ai.inProblem && !hasCircuit && (
        <div className="ai-actions ai-actions--start">
          <button type="button" className="ai-action" disabled={Boolean(busy)} onClick={ai.handleHint}>
            <Lightbulb size={14} strokeWidth={2} aria-hidden="true" /> Where do I start?
          </button>
        </div>
      )}

      {hasCircuit && (
        <>
          <div className="ai-section-head">
            <h3 className="ai-label">This circuit</h3>
            <label>
              Explain for
              <select value={ai.level} onChange={(e) => ai.setLevel(e.target.value)}>
                {LEARNER_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </label>
          </div>
          <div className="ai-actions">
            {ACTIONS.map(({ name, label, busy: working, icon: Icon, run }) => (
              <button key={name} type="button" className="ai-action" disabled={Boolean(busy)} onClick={ai[run]}>
                <Icon size={14} strokeWidth={2} aria-hidden="true" />
                {busy === name ? working : label}
              </button>
            ))}
          </div>

          <form className="ai-change" onSubmit={submitChange}>
            <label className="ai-label" htmlFor="ai-change">Change it</label>
            <div className="ai-change-row">
              <input
                id="ai-change"
                value={change}
                onChange={(e) => setChange(e.target.value)}
                placeholder="add a second switch"
                maxLength={300}
              />
              <button type="submit" className="ai-action" disabled={Boolean(busy) || change.trim().length < 3}>
                {busy === "change" ? "Changing…" : "Change"}
              </button>
            </div>
            <div className="ai-suggestions">
              {quickChanges.map((text) => (
                <button key={text} type="button" className="ai-suggestion" disabled={Boolean(busy)} onClick={() => ai.handleChange(text)}>{text}</button>
              ))}
            </div>
          </form>
        </>
      )}

      <div role="status" ref={answerRef}>
        {answer?.type === "error" && (
          <div className="ai-response error">
            <Dismiss onClick={ai.dismiss} />
            {answer.message}
            {answer.canvasKept && <p className="ai-response-note">The circuit on your canvas hasn't changed.</p>}
            {answer.suggestions && (
              <>
                <p className="ai-response-note">{answer.suggestions.title}</p>
                <div className="ai-suggestions">
                  {answer.suggestions.items.map((item) => (
                    <button key={item.prompt} type="button" className="ai-suggestion" onClick={() => ai.trySuggestion(item.prompt)}>{item.label}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {answer?.type === "preview" && <Preview answer={answer} oneSheet={ai.inProblem} onPlace={ai.placePreview} onDiscard={ai.dismiss} />}
        {answer?.type === "check" && <CheckResult answer={answer} onSelectGates={onSelectGates} onShowInputs={onShowInputs} onFix={ai.handleFix} onHint={ai.handleHint} />}
        {answer?.type === "hint" && <Hints answer={answer} onMore={ai.handleMoreHint} onDismiss={ai.dismiss} onSelectGates={onSelectGates} onShowInputs={onShowInputs} />}
        {answer?.type === "steps" && <Steps answer={answer} onGo={ai.goToStep} onDone={ai.dismiss} />}
        {answer?.type === "text" && (
          <section className="ai-result">
            <Dismiss onClick={ai.dismiss} />
            <h3 className="ai-result-title">{answer.title}</h3>
            {answer.note && <p className="ai-result-text ai-result-text--warning">{answer.note}</p>}
            <p className="ai-result-text ai-result-text--long">{answer.text}</p>
          </section>
        )}
        {answer?.type === "challenge" && (
          <section className="ai-result">
            <Dismiss onClick={ai.dismiss} />
            <h3 className="ai-result-title">{answer.title}</h3>
            <p className="ai-result-text">{answer.text}</p>
            <div className="ai-result-actions">
              <button type="button" className="ai-action ai-action--primary" onClick={ai.handleHint}>Give me a hint</button>
              <button type="button" className="ai-action" onClick={onOpenSimulate}>Try it in Simulate</button>
            </div>
          </section>
        )}
        {answer?.type === "placed" && (
          <section className="ai-result ai-result--good">
            <Dismiss onClick={ai.dismiss} />
            <h3 className="ai-result-title">{answer.title}</h3>
            {answer.text && <p className="ai-result-text">{answer.text}</p>}
            <div className="ai-result-actions">
              <button type="button" className="ai-action" onClick={onOpenSimulate}>Try it in Simulate</button>
              <button type="button" className="ai-action" onClick={ai.handleSteps}>See it step by step</button>
            </div>
          </section>
        )}
      </div>
    </FloatingPanel>
  );
};
