import { generateTruthTable, MAX_TRUTH_TABLE_INPUTS } from "./truthTableHelpers";

const input = (id) => ({ id, type: "INPUT", label: `A${id}`, inputs: 0, inputValues: [false], x: 0 });
const output = (id) => ({ id, type: "OUTPUT", label: "Y", inputs: 1, inputValues: [], x: 500 });

test("lists every row, including gates with several outputs", () => {
  const gates = [input(0), input(1), { id: 2, type: "HALF_ADDER", label: "HA", inputs: 2, x: 100 }, output(3)];
  const wires = [
    { fromId: 0, toId: 2, toIndex: 0 }, { fromId: 1, toId: 2, toIndex: 1 },
    { fromId: 2, toId: 3, toIndex: 0, fromOutputIndex: 1 },
  ];
  expect(generateTruthTable(gates, wires).rows).toEqual([[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 1]]);
});

test("evaluates custom components", () => {
  const customDefinition = {
    inputs: ["A"], outputs: ["Y"],
    gates: [input(0), { id: 1, type: "NOT", inputs: 1 }, output(2)],
    wires: [{ fromId: 0, toId: 1, toIndex: 0 }, { fromId: 1, toId: 2, toIndex: 0 }],
  };
  const gates = [input(0), { id: 5, type: "CUSTOM_INV", label: "INV", customDefinition, x: 100 }, output(6)];
  const wires = [{ fromId: 0, toId: 5, toIndex: 0 }, { fromId: 5, toId: 6, toIndex: 0, fromOutputIndex: 0 }];
  expect(generateTruthTable(gates, wires).rows).toEqual([[0, 1], [1, 0]]);
});

test("does not build an enormous table", () => {
  const gates = [...Array.from({ length: MAX_TRUTH_TABLE_INPUTS + 1 }, (_, i) => input(i)), output(99)];
  expect(generateTruthTable(gates, [{ fromId: 0, toId: 99, toIndex: 0 }])).toEqual({ headers: [], rows: [], tooManyInputs: MAX_TRUTH_TABLE_INPUTS + 1 });
});
