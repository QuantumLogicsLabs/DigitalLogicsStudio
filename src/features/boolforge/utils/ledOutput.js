const LED_COLORS = {
  red: "#ff3b30",
  green: "#22c55e",
  yellow: "#facc15",
  orange: "#fb923c",
  blue: "#3b82f6",
  white: "#f8fafc",
};

// An OUTPUT named like an LED ("LED", "LED1", "Green LED", "redLED") is drawn
// as a lamp. This only changes how it looks; it still works as an OUTPUT.
// Returns the lamp colour, or null for any other gate.
export function getLedColor(gate) {
  if (gate?.type !== "OUTPUT") return null;
  const words = String(gate.label || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z]+/g);
  if (!words?.some((word) => word === "led" || word === "leds")) return null;
  const color = words.find((word) => Object.hasOwn(LED_COLORS, word));
  return LED_COLORS[color || "red"];
}
