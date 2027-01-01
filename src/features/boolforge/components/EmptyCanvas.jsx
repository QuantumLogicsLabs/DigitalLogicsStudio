import React from "react";
import examples from "../data/exampleCircuits.json";

// Shown while there is nothing on the canvas.
export const EmptyCanvas = ({ onPickExample, onDescribe }) => (
  <div className="empty-canvas">
    <h2>Open an example, or start your own</h2>
    <div className="empty-canvas-examples">
      {examples.map((example) => (
        <button key={example.label} type="button" onClick={() => onPickExample(example)}>
          <strong>{example.label}</strong>
          <span>{example.text}</span>
        </button>
      ))}
    </div>
    <p>
      To start your own, pick a part from the parts list or{" "}
      <button type="button" className="empty-canvas-link" onClick={onDescribe}>describe it in words</button>.
    </p>
  </div>
);
