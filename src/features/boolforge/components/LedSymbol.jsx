import React from "react";

// Lamp drawn in place of the OUTPUT symbol; same 80x60 box and input lead.
export function LedSymbol({ on, color }) {
  return (
    <svg
      viewBox="0 0 80 60"
      className={`gate-symbol led-symbol ${on ? "led-symbol--on" : ""}`}
      style={{ "--led-color": color }}
      role="img"
      aria-label={on ? "LED on" : "LED off"}
    >
      <line x1="2" y1="30" x2="22" y2="30" stroke="currentColor" strokeWidth="2" />
      <circle className="led-halo" cx="42" cy="30" r="27" />
      <circle className="led-bulb" cx="42" cy="30" r="19" />
      <ellipse className="led-shine" cx="36" cy="22" rx="6" ry="3.5" transform="rotate(-35 36 22)" />
    </svg>
  );
}
