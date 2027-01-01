import { render, screen } from "@testing-library/react";
import { getLedColor } from "./ledOutput";
import { LedSymbol } from "../components/LedSymbol";

const output = (label) => ({ type: "OUTPUT", label });

test.each(["LED", "led", "LED1", "LED_A", "My LED", "statusLED", "LEDs"])("%s is drawn as a lamp", (label) => {
  expect(getLedColor(output(label))).toBe("#ff3b30");
});

test.each([["Green LED", "#22c55e"], ["led_yellow", "#facc15"], ["blueLED", "#3b82f6"]])("%s uses its colour", (label, color) => {
  expect(getLedColor(output(label))).toBe(color);
});

test.each(["Y", "Green", "CALLED", "LEDGER", "", undefined])("%s stays a normal output", (label) => {
  expect(getLedColor(output(label))).toBeNull();
});

test("only OUTPUT gates become lamps", () => {
  expect(getLedColor({ type: "INPUT", label: "LED" })).toBeNull();
  expect(getLedColor({ type: "AND", label: "LED" })).toBeNull();
});

test("the lamp shows whether it is on", () => {
  const { rerender } = render(<LedSymbol on={false} color="#ff3b30" />);
  expect(screen.getByLabelText("LED off")).not.toHaveClass("led-symbol--on");
  rerender(<LedSymbol on color="#ff3b30" />);
  expect(screen.getByLabelText("LED on")).toHaveClass("led-symbol--on");
});
