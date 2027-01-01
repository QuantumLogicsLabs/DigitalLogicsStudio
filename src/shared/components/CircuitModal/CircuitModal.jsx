import React, { useState, useCallback, useEffect, useMemo } from "react";
import {
  Shuffle,
  Zap,
  X,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Plug,
  Lightbulb,
  Bot,
} from "lucide-react";
import Boolforge from "../../../features/boolforge/Boolforge";
import { useAuth } from "../../../auth/context/AuthContext";
import { circuitSignature, hasFeedback, outputEquations } from "../../../features/boolforge/utils/circuitLogic";
import { simulateRows } from "../../../features/boolforge/utils/hintContext";
import { loadLevel, saveLevel } from "../../../features/boolforge/utils/gateFacts";
import { makeProblemHints } from "../../../features/boolforge/utils/problemHints";
import { resolvePorts, validateCircuit } from "../../utils/circuitProblemValidator";
import { trackPracticeEngagement } from "../../utils/analytics";
import { getCircuitHint } from "../../services/circuitMindService";
import ProblemAssistant from "./ProblemAssistant";
import "./CircuitModal.css";

// ─── Gate Assignment Modal ────────────────────────────────────────────────────
function AssignmentPanel({
  problem,
  gates,
  assignment,
  setAssignment,
  onClose,
}) {
  const inputGates = gates.filter((g) => g.type === "INPUT");
  const outputGates = gates.filter((g) => g.type === "OUTPUT");

  const update = (kind, name, id) => {
    setAssignment((prev) => {
      const nextMap = { ...prev[kind] };
      if (id === "") {
        delete nextMap[name];
      } else {
        nextMap[name] = Number(id);
      }
      return { ...prev, [kind]: nextMap };
    });
  };

  return (
    <div
      className="circuit-modal-assignment-overlay"
      onClick={onClose}
    >
      <div
        className="circuit-modal-assignment-card"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="circuit-modal-assignment-title">
          <Shuffle size={18} style={{ display: "inline", marginRight: 6 }} />
          Assign Gates to Ports
        </h3>
        <p className="circuit-modal-assignment-desc">
          Map each problem port to the circuit gate that represents it. Leave on
          auto to use positional order.
        </p>

        <div className="circuit-modal-assign-panel">
          <strong className="circuit-modal-assignment-section inputs">
            Inputs
          </strong>
          {(problem?.inputs || []).map((name) => (
            <div key={name} className="circuit-modal-assign-row">
              <span className="circuit-modal-assign-label">{name}</span>
              <select
                className="circuit-modal-assign-select"
                value={assignment.inputMap[name] ?? ""}
                onChange={(e) => update("inputMap", name, e.target.value)}
              >
                <option value="">Auto</option>
                {inputGates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label} (gate #{g.id})
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="circuit-modal-assign-panel no-border">
          <strong className="circuit-modal-assignment-section outputs">
            Outputs
          </strong>
          {(problem?.outputs || []).map((name) => (
            <div key={name} className="circuit-modal-assign-row">
              <span className="circuit-modal-assign-label output">
                {name}
              </span>
              <select
                className="circuit-modal-assign-select"
                value={assignment.outputMap[name] ?? ""}
                onChange={(e) => update("outputMap", name, e.target.value)}
              >
                <option value="">Auto</option>
                {outputGates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label} (gate #{g.id})
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="circuit-modal-assign-actions">
          <button
            className="circuit-modal-btn-reset"
            onClick={() => {
              setAssignment({ inputMap: {}, outputMap: {} });
              onClose();
            }}
          >
            Reset to Auto
          </button>
          <button
            className="circuit-modal-btn-done"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main CircuitModal ────────────────────────────────────────────────────────
// Three ways to open it:
//   problem                 — graded task, validated against a truth table
//   expression + variables  — experiment; gates auto-built from the expression
//   circuit                 — experiment with a ready-built circuit:
//                             { title, description?, inputs, outputs, gates, wires }
//                             Pass a stable object (e.g. a module constant): the
//                             canvas reloads it whenever the object changes.
const CircuitModal = ({
  open,
  onClose,
  problem: problemProp,
  expression,
  variables,
  circuit = null,
  onSolved,
}) => {
  const isExperimentMode = useMemo(
    () => !problemProp && (Boolean(circuit) || Boolean(expression && variables)),
    [problemProp, circuit, expression, variables],
  );

  const problem = useMemo(() => {
    if (problemProp) return problemProp;
    if (!isExperimentMode) return null;
    if (circuit) {
      return {
        id: null,
        title: circuit.title,
        description: circuit.description,
        inputs: circuit.inputs,
        outputs: circuit.outputs,
      };
    }
    return {
      id: null,
      title: expression,
      inputs: variables,
      outputs: ["F"],
    };
  }, [problemProp, isExperimentMode, circuit, expression, variables]);

  const boolforgeExpression = useMemo(() => {
    if (!isExperimentMode || !expression) return null;
    return expression.replace(/^[A-Za-z]\s*=\s*/, "").trim();
  }, [isExperimentMode, expression]);

  const boolforgePortNames = useMemo(
    () => ({ inputs: problem?.inputs || [], outputs: problem?.outputs || [] }),
    [problem?.inputs, problem?.outputs],
  );
  const emptyVariables = useMemo(() => [], []);

  const [gates, setGates] = useState(() => circuit?.gates ?? []);
  const [wires, setWires] = useState(() => circuit?.wires ?? []);

  // Load a new ready-built circuit as soon as the prop changes. Done during
  // render (not in an effect) so the canvas never flashes the previous one.
  const [loadedCircuit, setLoadedCircuit] = useState(circuit);
  if (circuit !== loadedCircuit) {
    setLoadedCircuit(circuit);
    if (circuit) {
      setGates(circuit.gates);
      setWires(circuit.wires);
    }
  }
  const [result, setResult] = useState(null);
  // On small screens the assistant would cover the canvas, so it starts closed.
  const [assistantOpen, setAssistantOpen] = useState(() => window.innerWidth > 900);
  const [answer, setAnswer] = useState(null); // see ProblemAssistant
  const [explaining, setExplaining] = useState(false);
  const [level, setLevel] = useState(loadLevel);
  const [highlightGateIds, setHighlightGateIds] = useState(null);
  const signatureRef = React.useRef("");
  const autoCheckedRef = React.useRef("");
  const [showAssign, setShowAssign] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const [isSavingCompletion, setIsSavingCompletion] = useState(false);
  const isSavingRef = React.useRef(false);
  const [assignment, setAssignment] = useState({ inputMap: {}, outputMap: {} });
  const solvedNotifiedRef = React.useRef(false);
  const [validationPage, setValidationPage] = useState(1);

  const {
    isAuthenticated = false,
    user = null,
    markProblemSolved = async () => {},
    hasSolvedProblem = () => false,
  } = useAuth() || {};

  const problemId = problem?.id ?? null;
  const isAssigned =
    Object.keys(assignment.inputMap).length > 0 ||
    Object.keys(assignment.outputMap).length > 0;

  useEffect(() => {
    solvedNotifiedRef.current = false;
    setValidationPage(1);
  }, [open, problemId]);

  const isSolvedForUser =
    !isExperimentMode && problemId !== null
      ? hasSolvedProblem(problemId)
      : false;

  const handleCircuitChange = useCallback((g, w) => {
    setGates(g);
    setWires(w);
    // Moving a gate or switching an input doesn't change what the circuit does,
    // so its result and hint stay.
    const signature = circuitSignature(g, w);
    if (signature === signatureRef.current) return;
    signatureRef.current = signature;
    setResult(null);
    setAnswer(null);
    setValidationPage(1);
    solvedNotifiedRef.current = false;
  }, []);

  const handleSolvedLocally = useCallback(() => {
    if (isExperimentMode || !problem) return;
    if (solvedNotifiedRef.current) return;
    solvedNotifiedRef.current = true;
    onSolved?.(problem);
  }, [isExperimentMode, onSolved, problem]);

  const persistSolvedState = useCallback(async () => {
    if (
      !problemId ||
      !isAuthenticated ||
      isSolvedForUser ||
      isSavingRef.current
    ) {
      return;
    }
    isSavingRef.current = true;
    setIsSavingCompletion(true);
    setCompletionError("");
    try {
      await markProblemSolved(problemId);
    } catch (error) {
      setCompletionError(
        error.response?.data?.message ||
          "Circuit is correct, but progress could not be saved.",
      );
    } finally {
      isSavingRef.current = false;
      setIsSavingCompletion(false);
    }
  }, [isAuthenticated, isSolvedForUser, markProblemSolved, problemId]);

  const handleSubmit = () => {
    if (!problem) return;
    const useAssignment = isAssigned ? assignment : null;
    const res = validateCircuit(gates, wires, problem, useAssignment);
    setResult(res);
    setAnswer(null);
    setValidationPage(1);
    if (res.pass) {
      handleSolvedLocally();
      persistSolvedState();
    }
  };

  const track = (action, params) =>
    trackPracticeEngagement(action, { problem_id: problem.id, problem_title: problem.title, ...params });

  const handleHint = () => {
    const useAssignment = isAssigned ? assignment : null;
    const hints = makeProblemHints({ gates, wires }, problem, useAssignment, level);
    if (hints.solved) {
      handleSubmit();
      return;
    }
    setResult(null);
    setAssistantOpen(true);
    setAnswer({ type: "hint", ...hints, shown: 1 });
    track("request_hint", { hint_level: 1 });
  };

  const askAssistant = (requestType, { finding = "", title = "" } = {}) =>
    getCircuitHint({
      requestType,
      level,
      finding,
      problem: { title, inputs: inputGates.map((g) => g.label), outputs: outputGates.map((g) => g.label) },
      gates,
      wires,
      currentTable: simulateRows(gates, wires),
      equations: outputEquations(gates, wires).map((e) => `${e.name} = ${e.expression}`),
      hasMemory: hasFeedback(gates, wires),
    });

  // With the last hint, the AI adds why the fix works.
  const handleMoreHint = async () => {
    const next = { ...answer, shown: answer.shown + 1 };
    next.explaining = next.shown === next.levels.length && Boolean(next.finding);
    setAnswer(next);
    track("request_hint", { hint_level: next.shown });
    if (!next.explaining) return;
    let why = "";
    try {
      const data = await askAssistant("fix", { finding: next.finding });
      if (data.source === "llm") why = data.hint;
    } catch {
      // The fix itself is already on screen.
    }
    setAnswer((a) => (a === next ? { ...a, why, explaining: false } : a));
  };

  const handleExplain = async () => {
    const signature = circuitSignature(gates, wires);
    setExplaining(true);
    setAnswer(null);
    track("request_explanation");
    let next;
    try {
      // The AI only hears the goal when the circuit meets it, so it describes
      // what is there and not what should be.
      const met = validateCircuit(gates, wires, problem, isAssigned ? assignment : null, { stopEarly: true }).pass;
      const data = await askAssistant("explain", { title: met ? problem.title : "" });
      next = { type: "text", text: data.hint };
    } catch (error) {
      next = { type: "error", text: error.message || "Something went wrong. Please try again." };
    }
    setExplaining(false);
    // An explanation of a circuit that has changed since is no use.
    if (signatureRef.current === signature) setAnswer(next);
  };

  // Hints use the problem's names, which a gate on the canvas may not have.
  const handleShowInputs = (values) => {
    const ports = resolvePorts(gates, problem, isAssigned ? assignment : null);
    if (ports.error) return;
    const byId = new Map(ports.inputs.map((g, i) => [g.id, values[problem.inputs[i]]]));
    setGates((prev) => prev.map((g) => (byId.get(g.id) === undefined ? g : { ...g, inputValues: [Boolean(byId.get(g.id))] })));
  };

  const inputGates = gates.filter((g) => g.type === "INPUT");
  const outputGates = gates.filter((g) => g.type === "OUTPUT");
  const needInputs = problem?.inputs?.length ?? 0;
  const needOutputs = problem?.outputs?.length ?? 0;
  const hasRight =
    inputGates.length === needInputs && outputGates.length === needOutputs;

  // Auto-validate only for graded problems
  useEffect(() => {
    if (!open || !problem || isExperimentMode || !hasRight || isSolvedForUser) {
      return;
    }
    // Checking a big problem takes a while, so don't repeat it while a gate is
    // being moved.
    const checkKey = JSON.stringify([problemId, isAuthenticated, assignment, circuitSignature(gates, wires)]);
    if (autoCheckedRef.current === checkKey) return;
    autoCheckedRef.current = checkKey;
    const validationResult = validateCircuit(
      gates,
      wires,
      problem,
      isAssigned ? assignment : null,
      { stopEarly: true },
    );
    if (!validationResult.pass) return;
    setResult((prev) => {
      if (prev?.pass) return prev;
      return validationResult;
    });
    handleSolvedLocally();
    persistSolvedState();
  }, [
    assignment,
    gates,
    handleSolvedLocally,
    hasRight,
    isAssigned,
    isAuthenticated,
    isExperimentMode,
    isSolvedForUser,
    open,
    persistSolvedState,
    problem,
    problemId,
    wires,
  ]);

  const completionTone = !isAuthenticated
    ? "warning"
    : completionError
      ? "error"
      : isSolvedForUser
        ? "complete"
        : "default";

  const completionLabel = !isAuthenticated
    ? "Guest mode"
    : completionError
      ? "Save issue"
      : isSolvedForUser
        ? "Completed"
        : isSavingCompletion
          ? "Saving..."
          : "In progress";

  const completionSubtext = !isAuthenticated
    ? "Log in to save problem progress"
    : completionError
      ? completionError
      : isSolvedForUser
        ? `Saved for ${user?.name || "current user"}`
        : "Build a correct circuit to complete this task";

  if (!open || !problem) return null;

  return (
    <div className="circuit-modal-overlay">
      {showAssign && (
        <AssignmentPanel
          problem={problem}
          gates={gates}
          assignment={assignment}
          setAssignment={setAssignment}
          onClose={() => setShowAssign(false)}
        />
      )}

      {/* ── Top bar ── */}
      <div className="circuit-modal-topbar">
        <span className="circuit-modal-title">
          {isExperimentMode ? (
            <>
              <Plug size={16} style={{ display: "inline", marginRight: 6 }} />
              Experiment: {problem.title}
            </>
          ) : (
            `#${problem.id} ${problem.title}`
          )}
        </span>

        {/* I/O pills */}
        <div className="circuit-modal-iobar">
          <span className="circuit-modal-need-label">Need:</span>
          <span className="circuit-modal-pill circuit-modal-pill-inputs">
            {needInputs} INPUT{needInputs !== 1 ? "S" : ""} (
            {(problem?.inputs || []).join(", ")})
          </span>
          <span className="circuit-modal-pill circuit-modal-pill-outputs">
            {needOutputs} OUTPUT{needOutputs !== 1 ? "S" : ""} (
            {(problem?.outputs || []).join(", ")})
          </span>
          <span
            className={`circuit-modal-gate-match-status ${
              hasRight ? "valid" : "invalid"
            }`}
          >
            {hasRight ? (
              <>
                <CheckCircle2 size={14} style={{ display: "inline", marginRight: 4 }} />
                Gate count matches
              </>
            ) : (
              `Circuit has ${inputGates.length} input(s) / ${outputGates.length} output(s)`
            )}
          </span>
        </div>

        {/* Map gates — graded problems only */}
        {!isExperimentMode && (
          <button
            className={`circuit-modal-map-btn ${isAssigned ? "assigned" : ""}`}
            title="Manually assign which circuit gate maps to which problem port."
            onClick={() => setShowAssign(true)}
          >
            <Shuffle size={14} style={{ display: "inline", marginRight: 6 }} />
            Map Gates {isAssigned ? "(custom)" : "(auto)"}
          </button>
        )}

        {/* Assistant — graded problems only */}
        {!isExperimentMode && (
          <button
            className={`circuit-modal-ai-btn ${assistantOpen && !result ? "active" : ""}`}
            aria-pressed={assistantOpen && !result}
            onClick={() => {
              // The result takes the assistant's place while it is shown.
              setAssistantOpen(result ? true : !assistantOpen);
              setResult(null);
            }}
            title="Get hints and explanations for your circuit"
          >
            <Bot size={16} style={{ display: "inline", marginRight: 6 }} />
            AI Assistant
          </button>
        )}

        {/* Submit — graded problems only */}
        {!isExperimentMode && (
          <button
            className="circuit-modal-submit-btn"
            disabled={!hasRight}
            onClick={handleSubmit}
            title={
              !hasRight
                ? `Add exactly ${needInputs} INPUT and ${needOutputs} OUTPUT gate(s)`
                : "Validate circuit against truth table"
            }
          >
            <Zap size={14} style={{ display: "inline", marginRight: 6 }} />
            Submit Circuit
          </button>
        )}

        {/* Progress card — graded problems only */}
        {!isExperimentMode && (
          <div className={`circuit-modal-status-card ${completionTone}`}>
            <span className="circuit-modal-status-title">Progress</span>
            <span className="circuit-modal-status-label">
              {completionLabel}
            </span>
            <span className="circuit-modal-status-subtext">
              {completionSubtext}
            </span>
          </div>
        )}

        <button className="circuit-modal-close-btn" onClick={onClose}>
          <X size={16} style={{ display: "inline", marginRight: 4 }} /> Close
        </button>
      </div>

      {/* ── Problem description bar ── */}
      {problem?.description && (
        <div className="circuit-modal-descbar">
          <span className="circuit-modal-descbar-indicator" />
          <span className="circuit-modal-descbar-text">
            <b>{isExperimentMode ? "TRY IT :" : "PROBLEM :"}</b>{" "}
            {problem.description}
          </span>

          {problem?.equations?.length > 0 && (
            <div className="circuit-modal-equations-wrap">
              {(problem.equations || []).map((eq, i) => (
                <code key={i} className="circuit-modal-equation-code">
                  {eq}
                </code>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Body ── */}
      <div className="circuit-modal-body">
        <div className="circuit-modal-canvas">
          <Boolforge
            embedded={true}
            initialGates={gates}
            initialWires={wires}
            onCircuitChange={handleCircuitChange}
            portNames={boolforgePortNames}
            simplifiedExpression={isExperimentMode ? boolforgeExpression : null}
            variables={isExperimentMode && !circuit ? variables : emptyVariables}
            fitOnLoad={Boolean(circuit)}
            highlightGateIds={highlightGateIds}
          />
        </div>

        {!isExperimentMode && assistantOpen && !result && (
          <ProblemAssistant
            answer={answer}
            busy={explaining}
            level={level}
            onLevelChange={(value) => {
              saveLevel(value);
              setLevel(value);
            }}
            canExplain={wires.length > 0}
            onHint={handleHint}
            onMoreHint={handleMoreHint}
            onExplain={handleExplain}
            onDismiss={() => setAnswer(null)}
            onClose={() => setAssistantOpen(false)}
            onSelectGates={setHighlightGateIds}
            onShowInputs={handleShowInputs}
          />
        )}

        {/* Result panel — graded problems only */}
        {!isExperimentMode && result && (
          <div className="circuit-modal-result-panel">
            <div
              className={`circuit-modal-result-header ${
                result.pass ? "pass" : "fail"
              }`}
            >
              {result.pass ? (
                <CheckCircle2 size={24} color="#16a34a" />
              ) : (
                <XCircle size={24} color="#dc2626" />
              )}
              <h3
                className={`circuit-modal-result-title ${
                  result.pass ? "pass" : "fail"
                }`}
              >
                {result.pass ? "Circuit Correct!" : "Circuit Incorrect"}
              </h3>
              {result.pass && (
                <span className="circuit-modal-result-pass-sub">
                  All {result.rows.length} rows pass
                </span>
              )}
              <button
                onClick={() => setResult(null)}
                className={`circuit-modal-result-close-btn ${
                  result.pass ? "pass" : "fail"
                }`}
                title="Close result panel"
                aria-label="Close result panel"
              >
                <X size={16} />
              </button>
            </div>

            {!result.pass && (
              <button className="circuit-modal-hint-btn" onClick={handleHint}>
                <Lightbulb size={14} style={{ display: "inline", marginRight: 6 }} />
                Give me a hint
              </button>
            )}

            {result.error && (
              <div className="circuit-modal-error-box">
                <AlertTriangle size={16} style={{ display: "inline", marginRight: 6 }} />
                {result.error}
              </div>
            )}

            {!result.error &&
              result.rows.length > 0 &&
              (() => {
                const inputKeys = problem?.inputs || [];
                const outputKeys = problem?.outputs || [];
                const failCount = result.rows.filter((r) => !r.pass).length;

                const rowsPerPage = 16;
                const totalPages = Math.ceil(result.rows.length / rowsPerPage);
                const effectivePage = Math.min(
                  validationPage,
                  Math.max(1, totalPages),
                );
                const startIndex = (effectivePage - 1) * rowsPerPage;
                const paginatedRows = result.rows.slice(
                  startIndex,
                  startIndex + rowsPerPage,
                );

                return (
                  <div className="circuit-modal-table-wrap">
                    {!result.pass && (
                      <div className="circuit-modal-fail-banner">
                        {failCount} of {result.rows.length} rows failed
                      </div>
                    )}
                    <table className="circuit-modal-table">
                      <thead>
                        <tr>
                          {inputKeys.map((k) => (
                            <th key={k} className="circuit-modal-th">
                              {k}
                            </th>
                          ))}
                          {outputKeys.map((k) => (
                            <React.Fragment key={k}>
                              <th className="circuit-modal-th expected">
                                {k} <CheckCircle2 size={12} style={{ display: "inline" }} />
                              </th>
                              <th className="circuit-modal-th got">Got</th>
                            </React.Fragment>
                          ))}
                          <th className="circuit-modal-th">
                            <CheckCircle2 size={12} style={{ display: "inline" }} />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedRows.map((row, i) => (
                          <tr
                            key={i}
                            className={`circuit-modal-tr ${
                              row.pass ? "pass" : "fail"
                            }`}
                          >
                            {inputKeys.map((k) => (
                              <td key={k} className="circuit-modal-td">
                                {row.inputs[k]}
                              </td>
                            ))}
                            {outputKeys.map((k) => {
                              const exp = row.expected[k];
                              const got = row.got[k];
                              const match = exp === got;
                              return (
                                <React.Fragment key={k}>
                                  <td className="circuit-modal-td output match">
                                    {exp}
                                  </td>
                                  <td
                                    className={`circuit-modal-td output ${
                                      match ? "match" : "mismatch"
                                    }`}
                                  >
                                    {got}
                                  </td>
                                </React.Fragment>
                              );
                            })}
                            <td
                              className={`circuit-modal-td status ${
                                row.pass ? "pass" : "fail"
                              }`}
                            >
                              {row.pass ? (
                                <CheckCircle2 size={14} color="#16a34a" />
                              ) : (
                                <XCircle size={14} color="#dc2626" />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {totalPages > 1 && (
                      <div className="circuit-modal-pagination">
                        <button
                          type="button"
                          onClick={() =>
                            setValidationPage((p) => Math.max(1, p - 1))
                          }
                          disabled={effectivePage === 1}
                          className="circuit-modal-page-btn"
                        >
                          <ChevronLeft size={14} style={{ display: "inline", marginRight: 2 }} /> Prev
                        </button>
                        <span className="circuit-modal-page-info">
                          Page <strong>{effectivePage}</strong> of {totalPages}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setValidationPage((p) =>
                              Math.min(totalPages, p + 1),
                            )
                          }
                          disabled={effectivePage === totalPages}
                          className="circuit-modal-page-btn"
                        >
                          Next <ChevronRight size={14} style={{ display: "inline", marginLeft: 2 }} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        )}
      </div>
    </div>
  );
};

export default CircuitModal;
