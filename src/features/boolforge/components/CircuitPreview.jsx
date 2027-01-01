import React, { useMemo } from "react";
import { GATE_WIDTH, getGateHeight, routeWires, wirePathD } from "../utils";

// A small, static drawing of a circuit.
export const CircuitPreview = ({ gates, wires, label }) => {
  const shapes = useMemo(() => [...routeWires(gates, wires).shapes], [gates, wires]);
  const left = Math.min(...gates.map((g) => g.x)) - 30;
  const top = Math.min(...gates.map((g) => g.y)) - 30;
  const right = Math.max(...gates.map((g) => g.x + GATE_WIDTH)) + 30;
  const bottom = Math.max(...gates.map((g) => g.y + getGateHeight(g))) + 30;

  return (
    <svg className="circuit-preview" viewBox={`${left} ${top} ${right - left} ${bottom - top}`} role="img" aria-label={label}>
      {shapes.map(([id, shape]) => <path key={id} className="circuit-preview-wire" d={wirePathD(shape)} />)}
      {gates.map((g) => {
        const height = getGateHeight(g);
        const isPort = g.type === "INPUT" || g.type === "OUTPUT";
        return (
          <g key={g.id} className={isPort ? "circuit-preview-port" : "circuit-preview-gate"}>
            <rect x={g.x} y={g.y} width={GATE_WIDTH} height={height} rx="10" />
            <text x={g.x + GATE_WIDTH / 2} y={g.y + height / 2} textAnchor="middle" dominantBaseline="central">
              {isPort ? g.label : g.type}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
