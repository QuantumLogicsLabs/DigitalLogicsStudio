import React, { useMemo } from "react";
import { hasFeedback, outputEquations } from "../utils";

const MAX_ROWS = 256; // longer tables are only useful in the full-size window

// Equation and truth table next to the circuit. The row for the current inputs
// is marked, and picking a row switches the inputs to it.
export const LiveTruthTable = ({ gates, wires, inputGates, outputGates, truthTable, setInputs }) => {
  const memory = useMemo(() => hasFeedback(gates, wires), [gates, wires]);
  const equations = useMemo(() => outputEquations(gates, wires), [gates, wires]);
  const rows = truthTable?.rows || [];
  if (!inputGates.length || !outputGates.length) return null;

  if (memory) {
    return (
      <p className="live-note">
        This circuit has memory: its outputs also depend on what happened before, so one table can't describe it.
        {inputGates.some((g) => g.label === "CLK") && " Turn CLK on and off to step through it."}
      </p>
    );
  }

  const current = inputGates.reduce((n, g) => n * 2 + (g.inputValues?.[0] ? 1 : 0), 0);
  const driven = inputGates.some((g) => wires.some((w) => w.toId === g.id));
  const pick = (row) => setInputs(new Map(inputGates.map((g, i) => [g.id, row[i]])));

  return (
    <>
      {equations.length > 0 && (
        <div className="live-section">
          <h3 className="floating-panel-section-title">Equation{equations.length > 1 ? "s" : ""}</h3>
          {equations.map(({ name, expression }) => (
            <div key={name} className="live-equation"><strong>{name}</strong> = {expression}</div>
          ))}
        </div>
      )}
      {rows.length > 0 && rows.length <= MAX_ROWS && !driven && (
        <div className="live-section">
          <h3 className="floating-panel-section-title">Truth table</h3>
          <p className="live-hint">Pick a row to try it on the circuit.</p>
          <div className="live-table-scroll">
            <table className="live-table">
              <thead>
                <tr>
                  {inputGates.map((g) => <th key={g.id} scope="col">{g.label}</th>)}
                  {outputGates.map((g) => <th key={g.id} scope="col" className="live-table-output">{g.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr
                    key={i}
                    tabIndex={0}
                    aria-current={i === current || undefined}
                    className={i === current ? "is-current" : ""}
                    onClick={() => pick(row)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      e.stopPropagation();
                      pick(row);
                    }}
                  >
                    {inputGates.map((g, j) => <td key={g.id}>{row[j]}</td>)}
                    {outputGates.map((g, j) => {
                      const value = row[row.length - outputGates.length + j];
                      return <td key={g.id} className={`live-table-output${value ? " is-on" : ""}`}>{value}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
};
