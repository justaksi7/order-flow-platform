import type { IChartApi, ISeriesApi, Logical } from "lightweight-charts";

export type DrawingPoint = { time: number; price: number };
export type Drawing =
  | { id: number; type: "HORIZONTAL_LINE"; price: number }
  | { id: number; type: "RECTANGLE"; start: DrawingPoint; end: DrawingPoint };
export type DrawingTool = "CURSOR" | Drawing["type"];
export type Point = { x: number; y: number };
export type Bounds = { left: number; top: number; right: number; bottom: number };
export type Shape = Bounds & { drawing: Drawing; selected: boolean; preview: boolean };
type Corner = { x: "left" | "right"; y: "top" | "bottom" };
export type DrawingHit = { shape: Shape; corner: Corner | null };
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

    function bounds(drawing: Drawing): Bounds | null {
      if (drawing.type === "HORIZONTAL_LINE") {
        const y = series.priceToCoordinate(drawing.price);
        return y === null ? null : { left: 0, right: scale.width(), top: y, bottom: y };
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

    return { point, bounds, edit };
  }

  return { setBars, projection };
}

export function hitTest(shapes: readonly Shape[], point: Point, tolerance: number): DrawingHit | null {
  // A selected corner takes precedence over lines crossing the rectangle.
  for (const shape of shapes) {
    if (!shape.selected || shape.drawing.type !== "RECTANGLE") continue;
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
