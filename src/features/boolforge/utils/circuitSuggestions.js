// Prompts that always work, because CircuitMind builds them without AI.
const STANDARD = [
  { label: "Half adder", prompt: "half adder" },
  { label: "4-to-1 multiplexer", prompt: "4-to-1 multiplexer" },
  { label: "4-bit counter", prompt: "4-bit counter" },
];

// The control logic behind things the canvas can't draw.
const CONTROL_LOGIC = [
  [/motor|pump|engine/i, { label: "Motor start/stop control", prompt: "MOTOR = START AND NOT STOP AND NOT OVERLOAD" }],
  [/batter|charg|solar/i, { label: "Battery charging control", prompt: "CHARGE = PLUGGED AND NOT FULL" }],
  [/\bled|light|lamp|bulb/i, { label: "Light with two switches", prompt: "LIGHT = SWITCH_A XOR SWITCH_B" }],
  [/fan|temperature|heat|cool|thermo/i, { label: "Automatic fan", prompt: "FAN = POWER AND HOT" }],
  [/alarm|buzzer|door|sensor/i, { label: "Burglar alarm", prompt: "ALARM = ARMED AND (DOOR OR WINDOW)" }],
];

export function suggestCircuits(prompt = "") {
  const related = CONTROL_LOGIC.filter(([pattern]) => pattern.test(prompt)).map(([, item]) => item);
  return related.length
    ? { title: "You can build the logic that controls it:", items: related.slice(0, 3) }
    : { title: "These always work:", items: STANDARD };
}
