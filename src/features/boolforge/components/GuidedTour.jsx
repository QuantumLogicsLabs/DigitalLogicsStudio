import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { markTourSeen } from "../utils/tourState";

const STEPS = [
  { target: ".sidebar--compact", title: "Pick your parts", text: "Click a part to put it on the canvas. Every circuit needs at least one INPUT and one OUTPUT." },
  { target: ".canvas-container", title: "Connect the dots", text: "Click the dot on the right of one part, then a dot on the left of another. Right-click a wire to delete it." },
  { target: '[data-tour="simulate"]', title: "Switch it on", text: "Simulate lets you flip the inputs and see the outputs, the equation and the truth table together." },
  { target: '[data-tour="ai"]', title: "Ask for help", text: "The assistant can build a circuit from your words, explain it, check it, fix it or change it." },
];
const CARD_WIDTH = 300;
const CARD_HEIGHT = 190;
const GAP = 14;

// The visible part of the target, or null when it is off screen (on phones the
// parts list is in a drawer).
function measure(selector) {
  const rect = document.querySelector(selector)?.getBoundingClientRect();
  if (!rect) return null;
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const width = Math.min(window.innerWidth, rect.right) - left;
  const height = Math.min(window.innerHeight, rect.bottom) - top;
  return width > 8 && height > 8 ? { left, top, width, height } : null;
}

function cardPosition(box) {
  const maxLeft = window.innerWidth - CARD_WIDTH - GAP;
  const maxTop = window.innerHeight - CARD_HEIGHT - GAP;
  const big = !box || (box.width > window.innerWidth / 2 && box.height > window.innerHeight / 3);
  if (big) return { left: Math.max(GAP, (window.innerWidth - CARD_WIDTH) / 2), top: Math.max(GAP, (window.innerHeight - CARD_HEIGHT) / 2) };
  const beside = box.height > window.innerHeight / 3;
  const left = beside ? box.left + box.width + GAP : box.left;
  const top = beside ? box.top + 40 : box.top + box.height + GAP;
  return { left: Math.max(GAP, Math.min(left, maxLeft)), top: Math.max(GAP, Math.min(top, maxTop)) };
}

export const GuidedTour = ({ onClose }) => {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState(null);
  const nextRef = useRef(null);
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  const close = () => {
    markTourSeen();
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useLayoutEffect(() => {
    const update = () => setBox(measure(step.target));
    update();
    nextRef.current?.focus({ preventScroll: true });
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="tour">
      <div className={`tour-spotlight${box ? "" : " tour-spotlight--none"}`} style={box || undefined} />
      <div className="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" style={{ width: CARD_WIDTH, ...cardPosition(box) }}>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-text">{step.text}</p>
        <div className="tour-actions">
          <span>{index + 1} of {STEPS.length}</span>
          {!isLast && <button type="button" className="ai-action ai-action--quiet" onClick={close}>Skip</button>}
          <button type="button" ref={nextRef} className="ai-action ai-action--primary" onClick={() => (isLast ? close() : setIndex(index + 1))}>
            {isLast ? "Start building" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
};
