import React, { useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import {
  gateSymbols,
  IC_TYPES,
  IC_META,
} from "../../../shared/data/gates";
import { SheetTabs } from "./SheetTabs";
import {
  MULTI_INPUT_GATES,
  MAX_GATE_INPUTS,
  MIN_GATE_INPUTS,
  GATE_WIDTH,
  getICHeight,
  getOutputY,
  getCurvePoints,
  getOrthogonalPoints,
  wirePathD,
  getLedColor,
} from "../utils";

import { ZoomWidget } from "./ZoomWidget";
import { SimulatePanel } from "./SimulatePanel";
import { AIPanel } from "./AIPanel";
import { LedSymbol } from "./LedSymbol";

function GenericICSymbol({ name, inputCount, outputCount }) {
  const height = Math.max(
    100,
    Math.max(inputCount, outputCount) * 20 + 20
  );

  const pinY = (idx, n) => {
    if (n === 1) return height / 2;
    const span = (n - 1) * 20;
    const startY = (height - span) / 2;
    return startY + idx * 20;
  };

  return (
    <svg
      viewBox={`0 0 80 ${height}`}
      className="gate-symbol gate-symbol--ic"
    >
      <rect
        x="8"
        y="5"
        width="64"
        height={height - 10}
        rx="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />

      {Array.from({ length: inputCount }).map((_, i) => (
        <line
          key={`in-${i}`}
          x1="0"
          y1={pinY(i, inputCount)}
          x2="8"
          y2={pinY(i, inputCount)}
          stroke="currentColor"
          strokeWidth="2"
        />
      ))}

      {Array.from({ length: outputCount }).map((_, i) => (
        <line
          key={`out-${i}`}
          x1="72"
          y1={pinY(i, outputCount)}
          x2="80"
          y2={pinY(i, outputCount)}
          stroke="currentColor"
          strokeWidth="2"
        />
      ))}

      <text
        x="40"
        y={height / 2 + 4}
        textAnchor="middle"
        fontSize="8"
        fill="currentColor"
        fontFamily="monospace"
        fontWeight="700"
      >
        {name.length > 8 ? name.slice(0, 7) + "…" : name}
      </text>
    </svg>
  );
}

export const CircuitCanvas = ({
  gates,
  wires,
  gateMap,
  wireRoutes,
  customIcMeta = {},

  selectedGateIds,
  selectedWireIds,
  setSelectedGateIds,
  setSelectedWireIds,
  setSelectedGate,
  evaluateGate,

  zoom,
  panOffset,
  isPanning,
  spacePressed,

  selectionToolActive,
  setSelectionToolActive,

  isSelecting,
  selectionStart,
  selectionEnd,

  connectingFrom,
  setConnectCursor,
  connectCursor,
  clientToWorld,

  startDrag,
  onDrag,
  stopDrag,

  setIsPanning,
  setPanStart,

  handleOutputPortClick,
  handleCanvasContextMenu,
  handleCanvasMouseDown,
  handleMouseMove,
  handleMouseUp,
  stopPortEvent,

  fitToView,
  setZoom,

  addInputSlot,
  removeInputSlot,
  startRename,
  deleteGate,
  deleteWire,
  completeConnection,

  containerRef,
  canvasRef,

  sheets = [],
  activeSheetId = null,
  onSwitchSheet = () => {},
  onAddSheet = () => {},
  onRenameSheet = () => {},
  onDeleteSheet = () => {},

  embedded = false,
  snapEnabled = false,
  showGridOverlay = true,

  setPanOffset,

  inputGates = [],
  outputGates = [],
  toggleInput,
  truthTable,

  showSimulate,
  onCloseSimulate,

  showAIPanel,
  onCloseAIPanel,

  ai,
  setInputs,
  onOpenSimulate,
  emptyState = null,

  comments = [],
  commentMode = false,
  setCommentMode = () => {},
  onAddComment = () => null,
  
  updateComment,
  onUpdateComment,
  deleteComment,
  onDeleteComment,
  
  onMoveComment = () => {},
}) => {
  const reveal = ai?.reveal;
  const finalUpdateComment = updateComment || onUpdateComment || (() => {});
  const finalDeleteComment = deleteComment || onDeleteComment || (() => {});

  const [openCommentId, setOpenCommentId] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editText, setEditText] = useState("");
  const [draggingCommentPosition, setDraggingCommentPosition] = useState(null);

  const draggingCommentRef = useRef(null);
  const wasCommentDraggedRef = useRef(false);

  const handleCommentDragStart = (e, comment) => {
    e.preventDefault();
    e.stopPropagation();

    if (!clientToWorld || typeof clientToWorld !== "function") return;

    const startWorld = clientToWorld(e.clientX, e.clientY);
    if (!startWorld) return;

    wasCommentDraggedRef.current = false;
    setOpenCommentId(comment.id);

    draggingCommentRef.current = {
      id: comment.id,
      startWorldX: startWorld.x,
      startWorldY: startWorld.y,
      startX: Number(comment.x) || 0,
      startY: Number(comment.y) || 0,
      currentX: Number(comment.x) || 0,
      currentY: Number(comment.y) || 0,
      moved: false,
      pointerId: e.pointerId,
    };

    setDraggingCommentPosition({
      id: comment.id,
      x: Number(comment.x) || 0,
      y: Number(comment.y) || 0,
    });

    const handlePointerMove = (moveEvent) => {
      const drag = draggingCommentRef.current;
      if (!drag || drag.id !== comment.id) return;
      if (
        drag.pointerId !== undefined &&
        moveEvent.pointerId !== undefined &&
        moveEvent.pointerId !== drag.pointerId
      ) {
        return;
      }

      moveEvent.preventDefault();
      moveEvent.stopPropagation();

      const currentWorld = clientToWorld(moveEvent.clientX, moveEvent.clientY);
      if (!currentWorld) return;

      const dx = currentWorld.x - drag.startWorldX;
      const dy = currentWorld.y - drag.startWorldY;

      const newX = drag.startX + dx;
      const newY = drag.startY + dy;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        drag.moved = true;
        wasCommentDraggedRef.current = true;
      }

      drag.currentX = newX;
      drag.currentY = newY;

      setDraggingCommentPosition({
        id: comment.id,
        x: newX,
        y: newY,
      });
    };

    const handlePointerUp = (upEvent) => {
      const drag = draggingCommentRef.current;
      if (!drag || drag.id !== comment.id) return;
      if (
        drag.pointerId !== undefined &&
        upEvent.pointerId !== undefined &&
        upEvent.pointerId !== drag.pointerId
      ) {
        return;
      }

      upEvent.preventDefault();
      upEvent.stopPropagation();

      const finalWorld = clientToWorld(upEvent.clientX, upEvent.clientY);

      if (finalWorld) {
        const finalX = drag.startX + (finalWorld.x - drag.startWorldX);
        const finalY = drag.startY + (finalWorld.y - drag.startWorldY);

        drag.currentX = finalX;
        drag.currentY = finalY;

        if (
          Math.abs(finalWorld.x - drag.startWorldX) > 3 ||
          Math.abs(finalWorld.y - drag.startWorldY) > 3
        ) {
          drag.moved = true;
          wasCommentDraggedRef.current = true;
        }
      }

      if (drag.moved) {
        onMoveComment(comment.id, {
          x: drag.currentX,
          y: drag.currentY,
        });
        wasCommentDraggedRef.current = true;
      }

      draggingCommentRef.current = null;
      setDraggingCommentPosition(null);

      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };

    const handlePointerCancel = (cancelEvent) => {
      const drag = draggingCommentRef.current;
      if (!drag || drag.id !== comment.id) return;

      cancelEvent.preventDefault();
      cancelEvent.stopPropagation();

      draggingCommentRef.current = null;
      setDraggingCommentPosition(null);
      wasCommentDraggedRef.current = false;

      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp, { passive: false });
    window.addEventListener("pointercancel", handlePointerCancel, { passive: false });
  };

  const openCommentPopup = (id, text) => {
    setOpenCommentId(id);
    setEditingCommentId(id);
    setEditText(text ?? "");
  };

  const handleStartEdit = (comment) => {
    setEditingCommentId(comment.id);
    setEditText(comment.text || "");
  };

  const handleSaveEdit = (id, newWidth, newHeight) => {
    finalUpdateComment(id, { 
      text: editText, 
      width: newWidth, 
      height: newHeight, 
      isEditing: false 
    });
    setEditingCommentId(null);
  };

  const handleCancelEdit = () => {
    setEditingCommentId(null);
  };

  const handleDeleteComment = (id) => {
    finalDeleteComment(id);
    if (openCommentId === id) setOpenCommentId(null);
    if (editingCommentId === id) setEditingCommentId(null);
  };

  const handleCanvasBackgroundMouseDown = (e) => {
    if (commentMode) {
      e.preventDefault();
      e.stopPropagation();

      const world = clientToWorld(e.clientX, e.clientY);
      if (!world) return;

      const newComment = onAddComment({
        type: "canvas",
        x: world.x,
        y: world.y,
        text: "",
      });

      if (newComment?.id !== undefined) {
        openCommentPopup(newComment.id, "");
      }

      setCommentMode(false);
      return;
    }

    setOpenCommentId(null);
    handleCanvasMouseDown(e);
  };

  const handleGateMouseDown = (e, gate) => {
    if (commentMode) {
      e.stopPropagation();
      e.preventDefault();

      const world = clientToWorld(e.clientX, e.clientY);
      if (!world) return;

      const newComment = onAddComment({
        type: "component",
        targetId: gate.id,
        offsetX: world.x - gate.x,
        offsetY: world.y - gate.y,
        text: "",
      });

      if (newComment?.id !== undefined) {
        openCommentPopup(newComment.id, "");
      }

      setCommentMode(false);
      return;
    }

    if (connectingFrom && gate.type === "INPUT") {
      e.stopPropagation();
      completeConnection(gate, 0);
      return;
    }

    startDrag(e, gate);
  };

  const renderedComments = comments
    .map((c) => {
      if (c.type === "component") {
        const gate = gateMap.get(c.targetId);
        if (!gate) return null;
        return {
          ...c,
          x: gate.x + (Number(c.offsetX) || 0),
          y: gate.y + (Number(c.offsetY) || 0),
        };
      }
      return c;
    })
    .filter(Boolean);

  return (
    <div
      className={`canvas-container${connectingFrom ? " is-wiring" : ""}${
        showGridOverlay ? "" : " canvas-container--no-grid"
      }`}
      ref={containerRef}
    >
      {commentMode && (
        <div className="comment-mode-hint">
          <MessageSquare size={13} strokeWidth={2.25} />
          <span>Click the canvas or a component to add a note</span>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onContextMenu={handleCanvasContextMenu}
        onMouseDown={handleCanvasBackgroundMouseDown}
        onTouchStart={(e) => {
          if (e.touches.length === 1) {
            const t = e.touches[0];
            setIsPanning(true);
            setPanStart({
              x: t.clientX - panOffset.x,
              y: t.clientY - panOffset.y,
            });
          }
        }}
        style={{
          cursor: isPanning
            ? "grabbing"
            : spacePressed
            ? "grab"
            : selectionToolActive
            ? "crosshair"
            : commentMode
            ? "crosshair"
            : "grab",
        }}
      />

      <div
        className="gates-container"
        style={{
          transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom})`,
          transformOrigin: "0 0",
        }}
      >
        <svg className="wire-layer" aria-hidden="true">
          {wires.map((wire) => {
            const fromGate = gateMap.get(wire.fromId);
            const pts = wireRoutes.shapes.get(wire.id);
            if (!fromGate || !pts) return null;

            const isActive = evaluateGate(fromGate, wire.fromOutputIndex ?? 0);
            const isLater = reveal && !(reveal.shown.has(wire.fromId) && reveal.shown.has(wire.toId));
            if (isLater) return null;

            return (
              <g
                key={wire.id}
                className={`${isActive ? "wire-on" : "wire-off"}${
                  selectedWireIds.includes(wire.id) ? " wire-selected" : ""
                }`}
              >
                <path
                  className="wire-hit"
                  d={wirePathD(pts)}
                  fill="none"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setSelectedWireIds([wire.id]);
                    setSelectedGateIds([]);
                    setSelectedGate(null);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    deleteWire(wire.id);
                  }}
                />
                {isActive && (
                  <path
                    className="wire-glow"
                    d={wirePathD(pts)}
                    fill="none"
                  />
                )}
                <path className="wire-path" d={wirePathD(pts)} fill="none" />
              </g>
            );
          })}

          {wireRoutes.junctions.filter(() => !reveal).map((j) => (
            <g
              key={j.id}
              className={evaluateGate(gateMap.get(j.fromId), j.outputIndex) ? "wire-on" : "wire-off"}
            >
              <circle className="wire-junction" cx={j.x} cy={j.y} r="5" />
            </g>
          ))}

          {connectingFrom && connectCursor && (() => {
            const fromGate = gateMap.get(
              connectingFrom.gateId ?? connectingFrom.gate?.id
            );
            if (!fromGate) return null;

            const pts = snapEnabled
              ? getOrthogonalPoints(
                  fromGate.x + GATE_WIDTH,
                  getOutputY(fromGate, connectingFrom.outputIndex ?? 0, customIcMeta),
                  connectCursor.x,
                  connectCursor.y
                )
              : getCurvePoints(
                  fromGate.x + GATE_WIDTH,
                  getOutputY(fromGate, connectingFrom.outputIndex ?? 0, customIcMeta),
                  connectCursor.x,
                  connectCursor.y
                );

            return (
              <path className="wire-preview" d={wirePathD(pts)} fill="none" />
            );
          })()}
        </svg>

        {isSelecting && (
          <div
            className="selection-rectangle"
            style={{
              position: "absolute",
              left: Math.min(selectionStart.x, selectionEnd.x),
              top: Math.min(selectionStart.y, selectionEnd.y),
              width: Math.abs(selectionStart.x - selectionEnd.x),
              height: Math.abs(selectionStart.y - selectionEnd.y),
              border: "1.5px dashed var(--accent-secondary, #00d4ff)",
              background: "rgba(0, 212, 255, 0.12)",
              pointerEvents: "none",
              zIndex: 1000,
              borderRadius: "3px",
              boxShadow: "0 0 8px rgba(0, 212, 255, 0.2)",
            }}
          />
        )}

        {gates.map((gate) => {
          const canExpand = MULTI_INPUT_GATES.has(gate.type);
          const canAddInput = canExpand && gate.inputs < MAX_GATE_INPUTS;
          const canRemoveInput = canExpand && gate.inputs > MIN_GATE_INPUTS;
          
          const isCustom = gate.type.startsWith("CUSTOM_");
          const isIC = IC_TYPES.has(gate.type) || isCustom;
          
          const icMeta = isIC 
            ? (isCustom ? customIcMeta[gate.type] : IC_META[gate.type]) 
            : null;

          const icH = isIC
            ? isCustom && icMeta
              ? Math.max(100, Math.max(icMeta.inputs, icMeta.outputs) * 20 + 20)
              : getICHeight(gate.type)
            : 100;

          const cfGateId = connectingFrom?.gateId ?? connectingFrom?.gate?.id;
          const isOutputOn = gate.type === "OUTPUT" && Boolean(evaluateGate(gate));
          const ledColor = getLedColor(gate);

          return (
            <div
              key={gate.id}
              data-gate-id={gate.id}
              className={`gate ${gate.type === "OUTPUT" ? "output-gate" : ""} ${
                isIC ? "gate--ic" : ""
              } ${selectedGateIds.includes(gate.id) ? "selected" : ""} ${
                isOutputOn ? "active" : ""
              }${reveal && !reveal.shown.has(gate.id) ? " gate--later" : ""}${reveal?.current.has(gate.id) ? " gate--current" : ""}`}
              style={{
                left: gate.x,
                top: gate.y,
                height: isIC ? icH : undefined,
              }}
              onMouseDown={(e) => handleGateMouseDown(e, gate)}
              onTouchStart={(e) => {
                if (e.touches.length === 1) {
                  e.stopPropagation();
                  startDrag(e.touches[0], gate);
                }
              }}
              onDoubleClick={(e) => startRename(e, gate)}
              onContextMenu={(e) => {
                e.preventDefault();
                deleteGate(gate);
              }}
            >
              <div className="gate-content">
                {(ledColor && <LedSymbol on={isOutputOn} color={ledColor} />) ||
                  gateSymbols[gate.type] ||
                  (isCustom && icMeta && (
                    <GenericICSymbol
                      name={gate.label}
                      inputCount={icMeta.inputs}
                      outputCount={icMeta.outputs}
                    />
                  ))}

                {!isIC && (
                  <div className="gate-label">
                    {gate.label || gate.type}
                  </div>
                )}
              </div>

              {canExpand && (
                <div className="gate-input-controls">
                  <button
                    className="gate-input-btn"
                    title={
                      canRemoveInput
                        ? `Remove input (${gate.inputs - 1} inputs)`
                        : `Minimum ${MIN_GATE_INPUTS} inputs`
                    }
                    disabled={!canRemoveInput}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => removeInputSlot(e, gate)}
                  >
                    −
                  </button>
                  <span className="gate-input-count">{gate.inputs}</span>
                  <button
                    className="gate-input-btn"
                    title={
                      canAddInput
                        ? `Add input (${gate.inputs + 1} inputs)`
                        : `Maximum ${MAX_GATE_INPUTS} inputs`
                    }
                    disabled={!canAddInput}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => addInputSlot(e, gate)}
                  >
                    +
                  </button>
                </div>
              )}

              {isIC &&
                icMeta &&
                Array.from({ length: icMeta.outputs }).map((_, outIdx) => {
                  const n = icMeta.outputs;
                  const span = (n - 1) * 20;
                  const startY = (icH - span) / 2;
                  const topPx = startY + outIdx * 20;

                  const isConnecting =
                    cfGateId === gate.id &&
                    connectingFrom?.outputIndex === outIdx;

                  return (
                    <div
                      key={`out-${outIdx}`}
                      className={`connection-point output-point ic-output-point ${
                        isConnecting ? "active" : ""
                      } ${
                        evaluateGate(gate, outIdx)
                          ? "ic-output-point--high"
                          : ""
                      }`}
                      style={{ top: `${topPx}px` }}
                      title={icMeta.outputLabels?.[outIdx]}
                      onMouseDown={stopPortEvent}
                      onClick={() => handleOutputPortClick(gate, outIdx)}
                    >
                      <span className="ic-pin-label">
                        {icMeta.outputLabels?.[outIdx]}
                      </span>
                    </div>
                  );
                })}

              {!isIC && gate.hasOutput && (
                <div
                  className={`connection-point output-point ${
                    cfGateId === gate.id ? "active" : ""
                  }`}
                  style={{ top: "50%" }}
                  onMouseDown={stopPortEvent}
                  onClick={() => handleOutputPortClick(gate, 0)}
                />
              )}

              {isIC &&
                icMeta &&
                Array.from({ length: icMeta.inputs }).map((_, idx) => {
                  const n = icMeta.inputs;
                  const span = (n - 1) * 20;
                  const startY = (icH - span) / 2;
                  const topPx = startY + idx * 20;

                  return (
                    <div
                      key={`in-${idx}`}
                      className={`connection-point input-point ic-input-point ${
                        connectingFrom ? "active" : ""
                      }`}
                      style={{ top: `${topPx}px` }}
                      title={icMeta.inputLabels?.[idx]}
                      onMouseDown={stopPortEvent}
                      onClick={() => completeConnection(gate, idx)}
                    >
                      <span className="ic-pin-label ic-pin-label--left">
                        {icMeta.inputLabels?.[idx]}
                      </span>
                    </div>
                  );
                })}

              {!isIC &&
                gate.inputs >= 2 &&
                Array.from({ length: gate.inputs }).map((_, idx) => {
                  const n = gate.inputs;
                  let topPct;
                  if (n === 2) {
                    topPct = idx === 0 ? 30 : 70;
                  } else if (n === 3) {
                    topPct = idx === 0 ? 20 : idx === 1 ? 50 : 80;
                  } else if (n === 4) {
                    topPct = 20 + idx * 20;
                  } else if (n === 5) {
                    topPct = 10 + idx * 20;
                  } else {
                    topPct = 15 + (idx / (n - 1)) * 70;
                  }

                  return (
                    <div
                      key={idx}
                      className={`connection-point input-point ${
                        connectingFrom ? "active" : ""
                      }`}
                      style={{ top: `${topPct}%` }}
                      onMouseDown={stopPortEvent}
                      onClick={() => completeConnection(gate, idx)}
                    />
                  );
                })}

              {!isIC && gate.inputs === 1 && gate.type !== "INPUT" && (
                <div
                  className={`connection-point input-point ${
                    connectingFrom ? "active" : ""
                  }`}
                  style={{ top: "50%" }}
                  onMouseDown={stopPortEvent}
                  onClick={() => completeConnection(gate, 0)}
                />
              )}
            </div>
          );
        })}

        {renderedComments.map((comment) => {
          const isBeingDragged = draggingCommentPosition?.id === comment.id;
          const displayX = isBeingDragged ? draggingCommentPosition.x : comment.x;
          const displayY = isBeingDragged ? draggingCommentPosition.y : comment.y;
          const isEditing = editingCommentId === comment.id;
          const isSelected = openCommentId === comment.id;

          return (
            <div
              key={comment.id}
              data-comment-id={comment.id}
              className={`canvas-comment ${isSelected ? "selected" : ""}`}
              style={{
                position: "absolute",
                left: displayX,
                top: displayY,
                width: comment.width || "auto",
                height: comment.height || "auto",
                backgroundColor: "transparent",
                padding: "4px 8px",
                cursor: "grab",
                minWidth: "60px",
                minHeight: "24px",
                color: "#ffffff", 
                textShadow: "1px 1px 3px rgba(0,0,0,0.9)", 
                zIndex: isBeingDragged ? 1500 : 50,
                fontFamily: "monospace", 
                fontSize: "16px",
                fontWeight: "bold",
                overflow: "hidden", 
                wordBreak: "break-word",
                border: (isEditing || isSelected)
                  ? "1px dashed var(--accent-primary, #7c3aed)"
                  : "1px dashed transparent",
                userSelect: "none",
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                handleCommentDragStart(e, comment);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleDeleteComment(comment.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                handleStartEdit(comment);
              }}
            >
              {isEditing ? (
                <textarea
                  autoFocus
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  placeholder="Type note..."
                  onPointerDown={(e) => e.stopPropagation()} 
                  onMouseDown={(e) => e.stopPropagation()}
                  onBlur={(e) => handleSaveEdit(comment.id, e.target.style.width, e.target.style.height)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') handleCancelEdit();
                    // Let 'Enter' insert standard new lines
                  }}
                  style={{
                    width: "100%",
                    height: "100%",
                    minWidth: "120px",
                    minHeight: "40px",
                    resize: "both",
                    background: "rgba(0, 0, 0, 0.4)", 
                    border: "1px solid rgba(255,255,255,0.4)",
                    outline: "none",
                    color: "#ffffff",
                    fontFamily: "monospace",
                    fontSize: "16px",
                    fontWeight: "bold",
                    textShadow: "1px 1px 3px rgba(0,0,0,0.9)",
                    wordBreak: "break-word",
                    overflowWrap: "break-word",
                  }}
                />
              ) : (
                <div
                  style={{ 
                    width: "100%", 
                    height: "100%", 
                    whiteSpace: "pre-wrap", 
                    cursor: "text",
                    wordBreak: "break-word",
                    overflowWrap: "break-word",
                    overflow: "hidden"
                  }}
                >
                  {comment.text || ""}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="canvas-overlay-controls">
        <button
          className={`canvas-overlay-btn${
            selectionToolActive ? " canvas-overlay-btn--active" : ""
          }`}
          onClick={() => setSelectionToolActive((v) => !v)}
          style={
            selectionToolActive
              ? {
                  background: "var(--accent-primary, #7c3aed)",
                  color: "#fff",
                  borderColor: "var(--accent-primary, #7c3aed)",
                }
              : {}
          }
        >
          ⬚
        </button>

        <button className="canvas-overlay-btn" onClick={fitToView}>
          ⊡
        </button>

        <button
          className="canvas-overlay-btn"
          onClick={() => setZoom((z) => Math.min(3, z * 1.2))}
        >
          +
        </button>

        <button
          className="canvas-overlay-btn"
          onClick={() => setZoom((z) => Math.max(0.3, z * 0.8))}
        >
          −
        </button>
      </div>

      <ZoomWidget
        zoom={zoom}
        setZoom={setZoom}
        setPanOffset={setPanOffset}
        fitToView={fitToView}
      />

      {gates.length === 0 && !connectingFrom && emptyState}

      {showSimulate && (
        <SimulatePanel
          onClose={onCloseSimulate}
          inputGates={inputGates}
          outputGates={outputGates}
          wires={wires}
          toggleInput={toggleInput}
          setInputs={setInputs}
          gates={gates}
          evaluateGate={evaluateGate}
          truthTable={truthTable}
        />
      )}

      {showAIPanel && (
        <AIPanel
          ai={ai}
          onClose={onCloseAIPanel}
          hasCircuit={gates.length > 0}
          onOpenSimulate={onOpenSimulate}
          onSelectGates={(ids) => {
            setSelectedWireIds([]);
            setSelectedGateIds(ids);
          }}
          onShowInputs={(values) => setInputs(new Map(
            inputGates.filter((g) => g.label in values).map((g) => [g.id, values[g.label]])
          ))}
        />
      )}

      {!embedded && (
        <div className="canvas-sheet-tabs-wrapper">
          <SheetTabs
            sheets={sheets}
            activeSheetId={activeSheetId}
            onSwitchSheet={onSwitchSheet}
            onAddSheet={onAddSheet}
            onRenameSheet={onRenameSheet}
            onDeleteSheet={onDeleteSheet}
          />
        </div>
      )}
    </div>
  );
};