import { GATE_WIDTH, MULTI_INPUT_GATES } from "./constants";
import { getCurvePoints, getGateHeight, getInputY, getOutputY } from "./canvasUtils";

const STUB = 20; // wires leave and enter a gate at least this far out
const STEP = 10; // distance between neighbouring wires
const CLEARANCE = 8;
const PIN_BUTTONS = 22; // room for the − / + buttons under AND, OR, ...
const MAX_COLUMNS = 10;
const MAX_LANES = 16;
const KEEP_ABOVE = 30; // with more wires than this, untouched wires keep their path

const COST = { gate: 5000, overlap: 400, crossing: 15, bend: 12 };

function buildBoxes(gates, customIcMeta) {
  return gates.map((gate) => ({
    id: gate.id,
    x1: gate.x,
    y1: gate.y,
    x2: gate.x + GATE_WIDTH,
    y2: gate.y + getGateHeight(gate, customIcMeta),
    below: MULTI_INPUT_GATES.has(gate.type) ? PIN_BUTTONS : CLEARANCE,
  }));
}

// A wire may touch the edge of its own two gates, but keeps clear of the rest.
function hitsBox(ax, ay, bx, by, box, own) {
  const side = own ? 0 : CLEARANCE;
  const below = own ? 0 : box.below;
  return (
    Math.max(ax, bx) > box.x1 - side && Math.min(ax, bx) < box.x2 + side &&
    Math.max(ay, by) > box.y1 - side && Math.min(ay, by) < box.y2 + below
  );
}

// Placed segments, grouped by position so that a lookup only sees nearby ones.
function createTrack() {
  const groups = { true: new Map(), false: new Map() };
  return {
    add(segment) {
      const map = groups[segment.vertical];
      const key = Math.floor(segment.at / STEP);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(segment);
    },
    visit(vertical, from, to, callback) {
      const map = groups[vertical];
      const first = Math.floor(from / STEP);
      const last = Math.floor(to / STEP);
      if (last - first > map.size) {
        map.forEach((list, key) => { if (key >= first && key <= last) list.forEach(callback); });
        return;
      }
      for (let key = first; key <= last; key++) map.get(key)?.forEach(callback);
    },
  };
}

function routeWire(wire, ends, boxes, placed) {
  const { fx, fy, tx, ty, net } = ends;
  let best = { cost: Infinity, points: null };

  const segmentCost = (ax, ay, bx, by) => {
    const length = Math.abs(bx - ax) + Math.abs(by - ay);
    if (length === 0) return 0;
    let cost = length / 10;
    for (const box of boxes) {
      if (hitsBox(ax, ay, bx, by, box, box.id === wire.fromId || box.id === wire.toId)) cost += COST.gate;
    }
    const vertical = ax === bx;
    const [lo, hi] = vertical ? [Math.min(ay, by), Math.max(ay, by)] : [Math.min(ax, bx), Math.max(ax, bx)];
    const at = vertical ? ax : ay;
    if (cost >= best.cost) return cost;
    placed.visit(vertical, at - STEP, at + STEP, (s) => {
      const shared = Math.min(hi, s.hi) - Math.max(lo, s.lo);
      if (s.net === net) {
        // Branches of one signal share a trunk.
        if (s.at === at && shared > 0) cost -= shared / 10;
      } else if (Math.abs(s.at - at) < STEP && shared > -STEP / 2) {
        cost += COST.overlap;
      }
    });
    placed.visit(!vertical, lo, hi, (s) => {
      if (s.net !== net && s.at > lo && s.at < hi && at > s.lo && at < s.hi) cost += COST.crossing;
    });
    return cost;
  };

  const consider = (cost, points) => {
    if (cost < best.cost) best = { cost, points };
  };

  if (fy === ty && tx > fx) consider(segmentCost(fx, fy, tx, ty), [[fx, fy], [tx, ty]]);

  // One vertical run between the gates.
  const middle = Math.round((fx + tx) / 2 / STEP) * STEP;
  for (let i = 0; i < 40; i++) {
    const x = middle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * STEP;
    if (x < fx + STUB || x > tx - STUB) continue;
    consider(
      segmentCost(fx, fy, x, fy) + segmentCost(x, fy, x, ty) + segmentCost(x, ty, tx, ty) +
        2 * COST.bend + Math.abs(x - middle) / 100,
      [[fx, fy], [x, fy], [x, ty], [tx, ty]],
    );
  }
  if (best.cost < COST.overlap) return best.points;

  // Otherwise go through a free lane above or below the gates in the way.
  const lanes = [...new Set(boxes.flatMap((b) => [
    b.y1 - CLEARANCE - 2, b.y1 - CLEARANCE - 2 - STEP, b.y2 + b.below, b.y2 + b.below + STEP,
  ]))]
    .sort((a, b) => Math.abs(a - fy) + Math.abs(a - ty) - Math.abs(b - fy) - Math.abs(b - ty));
  const columns = Array.from({ length: MAX_COLUMNS }, (_, i) => STUB + i * STEP);

  for (let i = 0; i < lanes.length; i++) {
    const lane = lanes[i];
    // Lanes come nearest first: stop when more distance can't pay off any more,
    // and only look far away to avoid running through a gate.
    if ((Math.abs(lane - fy) + Math.abs(lane - ty)) / 10 >= best.cost) break;
    if (i >= MAX_LANES && best.cost < COST.gate) break;
    const leave = columns.map((d) => ({
      x: fx + d, cost: segmentCost(fx, fy, fx + d, fy) + segmentCost(fx + d, fy, fx + d, lane),
    }));
    const enter = columns.map((d) => ({
      x: tx - d, cost: segmentCost(tx - d, lane, tx - d, ty) + segmentCost(tx - d, ty, tx, ty),
    }));
    for (const a of leave) {
      for (const b of enter) {
        const known = a.cost + b.cost + 4 * COST.bend;
        if (known >= best.cost) continue;
        consider(known + segmentCost(a.x, lane, b.x, lane), [[fx, fy], [a.x, fy], [a.x, lane], [b.x, lane], [b.x, ty], [tx, ty]]);
      }
    }
  }
  return best.points;
}

// Drops repeated points and points in the middle of a straight run.
function tidy(points) {
  const unique = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  return unique.filter((p, i) => {
    const before = unique[i - 1];
    const after = unique[i + 1];
    if (!before || !after) return true;
    return !((before[0] === p[0] && p[0] === after[0]) || (before[1] === p[1] && p[1] === after[1]));
  });
}

function toSegments(points, net) {
  return points.slice(1).map(([bx, by], i) => {
    const [ax, ay] = points[i];
    const vertical = ax === bx;
    return vertical
      ? { net, vertical, at: ax, lo: Math.min(ay, by), hi: Math.max(ay, by) }
      : { net, vertical, at: ay, lo: Math.min(ax, bx), hi: Math.max(ax, bx) };
  });
}

// A dot marks where one signal splits, so that a plain crossing isn't read as
// a connection.
function findJunctions(paths, nets) {
  const byNet = new Map();
  paths.forEach((points, wireId) => {
    const net = nets.get(wireId);
    if (!byNet.has(net.key)) byNet.set(net.key, { ...net, points: [], segments: [] });
    const group = byNet.get(net.key);
    group.points.push(...points.slice(1, -1));
    group.segments.push(...toSegments(points, net.key));
  });

  const junctions = [];
  byNet.forEach(({ key, fromId, outputIndex, points, segments }) => {
    const seen = new Set();
    points.forEach(([x, y]) => {
      const id = `${key}@${x},${y}`;
      if (seen.has(id)) return;
      seen.add(id);
      const directions = new Set();
      segments.forEach((s) => {
        const [across, along] = s.vertical ? [x, y] : [y, x];
        if (s.at !== across || along < s.lo || along > s.hi) return;
        if (along > s.lo) directions.add(s.vertical ? "up" : "left");
        if (along < s.hi) directions.add(s.vertical ? "down" : "right");
      });
      if (directions.size >= 3) junctions.push({ id, x, y, fromId, outputIndex });
    });
  });
  return junctions;
}

function curveHitsGate(curve, wire, boxes) {
  for (let i = 1; i < 32; i++) {
    const t = i / 32;
    const mt = 1 - t;
    const mix = (a, b, c, d) => mt ** 3 * a + 3 * mt ** 2 * t * b + 3 * mt * t ** 2 * c + t ** 3 * d;
    const x = mix(curve.fromX, curve.cp1x, curve.cp2x, curve.toX);
    const y = mix(curve.fromY, curve.cp1y, curve.cp2y, curve.toY);
    if (boxes.some((b) => hitsBox(x, y, x, y, b, b.id === wire.fromId || b.id === wire.toId))) return true;
  }
  return false;
}

/**
 * Finds a path for every wire that goes around gates and doesn't run on top of
 * another signal. Returns { shapes: Map(wireId -> shape for wirePathD), junctions }.
 * previous: an earlier result. In big circuits, wires that a change doesn't touch
 * keep their path, which keeps dragging smooth.
 * straight=false keeps the curved style wherever a curve is clear of the gates.
 */
export function routeWires(gates, wires, { customIcMeta = {}, straight = true, previous = null } = {}) {
  const gateMap = new Map(gates.map((g) => [g.id, g]));
  const boxes = buildBoxes(gates, customIcMeta);
  const shapes = new Map();
  const paths = new Map();
  const nets = new Map();
  const placed = createTrack();
  const kept = wires.length > KEEP_ABOVE ? previous?.routed : null;
  const routed = new Map();

  const place = (wire, ends, points) => {
    paths.set(wire.id, points);
    shapes.set(wire.id, { points });
    routed.set(wire.id, { ends, points });
    toSegments(points, ends.net).forEach(placed.add);
  };
  const isClear = (wire, points) => points.slice(1).every(([bx, by], i) =>
    boxes.every((b) => !hitsBox(points[i][0], points[i][1], bx, by, b, b.id === wire.fromId || b.id === wire.toId)));

  const jobs = [];
  wires.forEach((wire) => {
    const from = gateMap.get(wire.fromId);
    const to = gateMap.get(wire.toId);
    if (!from || !to) return;
    const outputIndex = wire.fromOutputIndex ?? 0;
    const ends = {
      fx: from.x + GATE_WIDTH,
      fy: getOutputY(from, outputIndex, customIcMeta),
      tx: to.x,
      ty: getInputY(to, wire.toIndex ?? 0, customIcMeta),
      net: `${wire.fromId}:${outputIndex}`,
    };
    if (!straight) {
      const curve = getCurvePoints(ends.fx, ends.fy, ends.tx, ends.ty);
      if (!curveHitsGate(curve, wire, boxes)) {
        shapes.set(wire.id, curve);
        return;
      }
    }
    nets.set(wire.id, { key: ends.net, fromId: wire.fromId, outputIndex });
    const old = kept?.get(wire.id);
    if (old && ["fx", "fy", "tx", "ty", "net"].every((k) => old.ends[k] === ends[k]) && isClear(wire, old.points)) {
      place(wire, ends, old.points);
      return;
    }
    jobs.push({ wire, ends, size: Math.abs(ends.tx - ends.fx) + Math.abs(ends.ty - ends.fy) });
  });

  // Short wires have the least choice, so they go first.
  jobs.sort((a, b) => a.size - b.size);
  jobs.forEach(({ wire, ends }) => {
    place(wire, ends, tidy(routeWire(wire, ends, boxes, placed)));
  });

  return { shapes, junctions: findJunctions(paths, nets), routed };
}
