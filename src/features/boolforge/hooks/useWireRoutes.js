import { useMemo, useRef } from "react";
import { routeWires } from "../utils";

// Routes depend only on geometry, so toggling an input doesn't recompute them.
export function useWireRoutes({ gates, wires, customIcMeta, snapEnabled }) {
  const key = JSON.stringify([
    gates.map((g) => [g.id, g.type, g.x, g.y, g.inputs]),
    wires.map((w) => [w.id, w.fromId, w.fromOutputIndex, w.toId, w.toIndex]),
  ]);
  const previous = useRef(null);
  return useMemo(
    () => {
      previous.current = routeWires(gates, wires, { customIcMeta, straight: snapEnabled, previous: previous.current });
      return previous.current;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, customIcMeta, snapEnabled],
  );
}
