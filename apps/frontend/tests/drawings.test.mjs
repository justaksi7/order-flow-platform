import assert from "node:assert/strict";
import { test } from "node:test";
import { drawingScale, hitTest } from "../src/charts/drawings/ChartDrawing.ts";

function chartScale() {
  const scale = drawingScale({
    timeScale: () => ({
      logicalToCoordinate: () => 40,
      options: () => ({ barSpacing: 80 }),
      width: () => 600
    })
  }, {
    coordinateToPrice: y => 500 - y,
    priceToCoordinate: price => 500 - price
  });
  scale.setBars([{ time: 60 }, { time: 120 }, { time: 240 }], 60);
  return scale;
}

function rectangle(projection) {
  const drawing = {
    type: "RECTANGLE", id: 1,
    start: projection.point({ x: 160, y: 120 }),
    end: projection.point({ x: 80, y: 40 })
  };
  return { drawing, ...projection.bounds(drawing), selected: true, preview: false };
}

test("anchors use actual bar times, including gaps and space beyond the last bar", () => {
  const scale = chartScale();
  const projection = scale.projection();
  const { drawing } = rectangle(projection);
  assert.equal(drawing.start.time, 180);
  assert.equal(drawing.end.time, 90);
  assert.equal(projection.point({ x: 280, y: 50 }).time, 300);
  scale.setBars([{ time: 0 }], 300);
  assert.deepEqual(scale.projection().bounds(drawing), { left: 64, right: 88, top: 40, bottom: 120 });
  scale.setBars([], 60);
  assert.equal(scale.projection(), null);
});

test("dragging a reversed rectangle preserves its size and pointer offset across gaps", () => {
  const p = chartScale().projection();
  const shape = rectangle(p);
  const from = { x: 105, y: 65 };
  const hit = hitTest([shape], from, 6);
  assert.equal(p.edit(hit, from, { x: 106, y: 65 }), shape.drawing);
  const moved = p.edit(hit, from, { x: 25, y: 85 });
  assert.deepEqual(p.bounds(moved), { left: 0, right: 80, top: 60, bottom: 140 });
  assert.equal(shape.left, 80);
});

test("a corner takes priority over an overlapping line and fixes the opposite corner", () => {
  const p = chartScale().projection();
  const rect = rectangle(p);
  const drawing = { type: "HORIZONTAL_LINE", price: 460, id: 2 };
  const line = { drawing, ...p.bounds(drawing), selected: false, preview: false };
  const from = { x: 160, y: 40 };
  const hit = hitTest([rect, line], from, 6);
  const resized = p.edit(hit, from, { x: 200, y: 15 });
  assert.deepEqual(p.bounds(resized), { left: 80, right: 200, top: 15, bottom: 120 });
  assert.equal(hitTest([rect, line], { x: 120, y: 42 }, 6).shape, line);
  assert.equal(hitTest([rect, line], { x: 210, y: 55 }, 6), null);
});

test("a line moves only vertically without jumping to the pointer", () => {
  const p = chartScale().projection();
  const drawing = { type: "HORIZONTAL_LINE", price: 440, id: 1 };
  const shape = { drawing, ...p.bounds(drawing), selected: false, preview: false };
  const from = { x: 40, y: 65 };
  const moved = p.edit(hitTest([shape], from, 6), from, { x: 190, y: 85 });
  assert.deepEqual(moved, { ...drawing, price: 420 });
});
