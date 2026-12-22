import type { IChartApi, ISeriesApi, Logical } from "lightweight-charts";

export type DrawingPoint = { time: number; price: number };
export type PositionDrawing = {
  id: number;
  type: "LONG_POSITION" | "SHORT_POSITION";
  startTime: number;
  endTime: number;
  entry: number;
  target: number;
  stop: number;
};
export type Drawing =
  | PositionDrawing
  | { id: number; type: "HORIZONTAL_LINE"; price: number }
  | { id: number; type: "RECTANGLE"; start: DrawingPoint; end: DrawingPoint };
export type DrawingTool = "CURSOR" | Drawing["type"];
export type Point = { x: number; y: number };
export type Bounds = { left: number; top: number; right: number; bottom: number; entryY?: number };
export type Shape = Bounds & { drawing: Drawing; selected: boolean; preview: boolean };
type Corner = { x: "left" | "right"; y: "top" | "bottom" };
type PositionHandle = "target" | "stop" | "entry" | "left" | "right";
export type DrawingHit = { shape: Shape; corner: Corner | null; handle?: PositionHandle };
export type PositionShape = Shape & { drawing: PositionDrawing; entryY: number };

export function isPosition(shape: Shape): shape is PositionShape {
  return shape.entryY !== undefined;
}

export function rewardRisk({ entry, stop, target }: PositionDrawing) {
  return Math.abs((target - entry) / (entry - stop));
}

export const corners: Corner[] = [
  { x: "left", y: "top" }, { x: "right", y: "top" },
  { x: "left", y: "bottom" }, { x: "right", y: "bottom" }
];

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

// The chart API snaps coordinates to whole bars. Interpolate between actual
// candle times to keep anchors under the pointer even in wide footprint bars.
export function drawingScale(chart: IChartApi, series: ISeriesApi<"Candlestick">) {
  const scale = chart.timeScale();
  let bars: readonly { time: number }[] = [];
  let interval = 0;

  function setBars(data: typeof bars, seconds: number) {
    bars = data;
    interval = seconds;
  }

  function projection() {
    const origin = scale.logicalToCoordinate(0 as Logical);
    if (!bars.length || origin === null) return null;
    const spacing = scale.options().barSpacing;
    const last = bars.length - 1;

    const timeAt = (x: number) => {
      const index = (x - origin) / spacing;
      const i = clamp(Math.floor(index), 0, last);
      const duration = index < 0 || i === last ? interval : bars[i + 1].time - bars[i].time;
      return bars[i].time + (index - i) * duration;
    };

    const xAt = (time: number) => {
      let low = 0;
      let high = last;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (bars[mid].time <= time) low = mid;
        else high = mid - 1;
      }
      const duration = time < bars[0].time || low === last ? interval : bars[low + 1].time - bars[low].time;
      return origin + (low + (time - bars[low].time) / duration) * spacing;
    };

    function point({ x, y }: Point): DrawingPoint | null {
      const price = series.coordinateToPrice(y);
      return price === null || !Number.isFinite(price) ? null : { time: timeAt(x), price };
    }

    // A click places a symmetric position. Dragging sets its time span
    // and the level on the side of the entry the pointer moved towards.
    function positionDraft(id: number, type: PositionDrawing["type"], from: Point, to: Point): PositionDrawing | null {
      const { width, height } = chart.paneSize(0);
      const span = Math.min(216, width * 0.8);
      const defaultEnd = width - from.x >= Math.min(150, width / 2)
        ? Math.min(width, from.x + span)
        : Math.max(0, from.x - span);
      const endX = Math.abs(to.x - from.x) >= 12 ? to.x : defaultEnd;
      const distance = clamp(Math.min(height * 0.17, from.y, height - from.y), 16, 80);
      const top = to.y < from.y - 6 ? to.y : from.y - distance;
      const bottom = to.y > from.y + 6 ? to.y : from.y + distance;
      const entry = series.coordinateToPrice(from.y);
      const high = series.coordinateToPrice(top);
      const low = series.coordinateToPrice(bottom);
      if (entry === null || high === null || low === null || !(high > entry && entry > low)) return null;
      return {
        id, type, startTime: timeAt(Math.min(from.x, endX)), endTime: timeAt(Math.max(from.x, endX)),
        entry, target: type === "LONG_POSITION" ? high : low, stop: type === "LONG_POSITION" ? low : high
      };
    }

    function bounds(drawing: Drawing): Bounds | null {
      if (drawing.type === "HORIZONTAL_LINE") {
        const y = series.priceToCoordinate(drawing.price);
        return y === null ? null : { left: 0, right: scale.width(), top: y, bottom: y };
      }
      if (drawing.type !== "RECTANGLE") {
        const entryY = series.priceToCoordinate(drawing.entry);
        const target = series.priceToCoordinate(drawing.target);
        const stop = series.priceToCoordinate(drawing.stop);
        if (entryY === null || target === null || stop === null) return null;
        return {
          left: xAt(drawing.startTime), right: xAt(drawing.endTime), entryY,
          top: Math.min(target, stop), bottom: Math.max(target, stop)
        };
      }
      const x1 = xAt(drawing.start.time);
      const x2 = xAt(drawing.end.time);
      const y1 = series.priceToCoordinate(drawing.start.price);
      const y2 = series.priceToCoordinate(drawing.end.price);
      if (y1 === null || y2 === null) return null;
      return {
        left: Math.min(x1, x2), right: Math.max(x1, x2),
        top: Math.min(y1, y2), bottom: Math.max(y1, y2)
      };
    }

    function edit(hit: DrawingHit, origin: Point, position: Point): Drawing | null {
      const { shape, corner } = hit;
      const { drawing } = shape;
      const dx = position.x - origin.x;
      const dy = position.y - origin.y;
      if (Math.hypot(dx, dy) < 3) return drawing;
      if (drawing.type === "HORIZONTAL_LINE") {
        const moved = point({ x: position.x, y: shape.top + dy });
        return moved ? { ...drawing, price: moved.price } : null;
      }
      if (drawing.type !== "RECTANGLE") {
        const { left, right, top, bottom, entryY } = shape;
        if (entryY === undefined) return null;
        const { handle } = hit;
        if (handle === "left") return { ...drawing, startTime: timeAt(Math.min(left + dx, right - 10)) };
        if (handle === "right") return { ...drawing, endTime: timeAt(Math.max(right + dx, left + 10)) };
        if (handle) {
          const upper = (handle === "target") === (drawing.type === "LONG_POSITION");
          const y = handle === "entry"
            ? clamp(entryY + dy, top + 3, bottom - 3)
            : upper ? Math.min(top + dy, entryY - 3) : Math.max(bottom + dy, entryY + 3);
          const price = series.coordinateToPrice(y);
          if (price === null || (handle === "entry" && bottom - top <= 6)) return drawing;
          return { ...drawing, [handle]: price };
        }
        const entry = series.coordinateToPrice(entryY + dy);
        if (entry === null) return null;
        const change = entry - drawing.entry;
        return {
          ...drawing, entry, stop: drawing.stop + change, target: drawing.target + change,
          startTime: timeAt(left + dx), endTime: timeAt(right + dx)
        };
      }
      const box = { ...shape };
      if (corner) {
        box[corner.x] += dx;
        box[corner.y] += dy;
        if (Math.abs(box.right - box.left) < 3 || Math.abs(box.bottom - box.top) < 3) return drawing;
      } else {
        box.left += dx;
        box.right += dx;
        box.top += dy;
        box.bottom += dy;
      }
      const start = point({ x: box.left, y: box.top });
      const end = point({ x: box.right, y: box.bottom });
      return start && end ? { ...drawing, start, end } : null;
    }

    return { point, positionDraft, bounds, edit };
  }

  return { setBars, projection };
}

export function hitTest(shapes: readonly Shape[], point: Point, tolerance: number): DrawingHit | null {
  // Handles on the active drawing take precedence over crossing lines.
  for (const shape of shapes) {
    if (!shape.selected) continue;
    if (isPosition(shape)) {
      const { left, right, top, bottom, entryY, drawing } = shape;
      if (point.x < left - tolerance || point.x > right + tolerance ||
          point.y < top - tolerance || point.y > bottom + tolerance) continue;
      // Give the width grips their full hit area even right on the entry line.
      const edge = Math.abs(point.x - left) < Math.abs(point.x - right) ? "left" : "right";
      if (Math.abs(point.x - shape[edge]) <= tolerance && Math.abs(point.y - entryY) <= tolerance) {
        return { shape, corner: null, handle: edge };
      }
      const long = drawing.type === "LONG_POSITION";
      const handles: [PositionHandle, number][] = [
        ["entry", Math.abs(point.y - entryY)],
        ["target", Math.abs(point.y - (long ? top : bottom))],
        ["stop", Math.abs(point.y - (long ? bottom : top))],
        ["left", Math.abs(point.x - left)], ["right", Math.abs(point.x - right)]
      ];
      const [handle, distance] = handles.reduce((a, b) => a[1] < b[1] ? a : b);
      if (distance <= tolerance) return { shape, corner: null, handle };
    }
    if (shape.drawing.type !== "RECTANGLE") continue;
    const corner = corners.find(({ x, y }) =>
      Math.hypot(shape[x] - point.x, shape[y] - point.y) <= tolerance + 2);
    if (corner) return { shape, corner };
  }
  let closest: Shape | undefined;
  let distance = tolerance;
  for (const shape of shapes) {
    if (shape.drawing.type !== "HORIZONTAL_LINE") continue;
    const delta = Math.abs(point.y - shape.top);
    if (delta <= distance) {
      closest = shape;
      distance = delta;
    }
  }
  const shape = closest ?? shapes.findLast(({ left, right, top, bottom }) =>
    point.x >= left - 3 && point.x <= right + 3 && point.y >= top - 3 && point.y <= bottom + 3);
  return shape ? { shape, corner: null } : null;
}
