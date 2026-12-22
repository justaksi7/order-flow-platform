import assert from "node:assert/strict";
import { test } from "node:test";
import { drawingScale, hitTest, rewardRisk } from "../src/charts/drawings/ChartDrawing.ts";

function chartScale() {
  const scale = drawingScale({
    paneSize: () => ({ width: 600, height: 500 }),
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

for (const type of ["LONG_POSITION", "SHORT_POSITION"]) {
  const long = type === "LONG_POSITION";
  const entry = { x: 100, y: 200 };
  const draft = (p) => p.positionDraft(2, type, entry, entry);
  const shape = (p, drawing) => ({ drawing, ...p.bounds(drawing), selected: true, preview: false });

  test(type + " places an equal-distance stop and target and supports dragging the target", () => {
    const p = chartScale().projection();
    const position = draft(p);
    assert.equal(position.entry, 300);
    assert.equal(position.target, long ? 380 : 220);
    assert.equal(position.stop, long ? 220 : 380);
    assert.equal(rewardRisk(position), 1);
    const dragged = p.positionDraft(3, type, entry, { x: 20, y: long ? 40 : 360 });
    assert.equal(rewardRisk(dragged), 2);
    assert.equal(p.bounds(dragged).left, 20);
    assert.equal(p.bounds(dragged).right, 100);
  });

  test(type + " adjusts each level independently without inverting the position", () => {
    const p = chartScale().projection();
    const drawing = draft(p);
    const selected = shape(p, drawing);
    for (const handle of ["target", "stop", "entry"]) {
      const start = { x: 180, y: 500 - drawing[handle] };
      const hit = hitTest([selected], start, 6);
      assert.equal(hit.handle, handle);
      const changed = p.edit(hit, start, { x: 185, y: start.y + 20 });
      assert.deepEqual(changed, { ...drawing, [handle]: drawing[handle] - 20 });
      const limit = p.edit(hit, start, { x: 180, y: start.y < 200 ? 490 : 10 });
      assert.ok(long ? limit.target > limit.entry && limit.entry > limit.stop
        : limit.target < limit.entry && limit.entry < limit.stop);
      assert.ok(Number.isFinite(rewardRisk(limit)));
    }
  });

  test(type + " moves the whole drawing and resizes its time span", () => {
    const p = chartScale().projection();
    const drawing = draft(p);
    const selected = shape(p, drawing);
    const from = { x: 140, y: 170 };
    const moved = p.edit(hitTest([selected], from, 6), from, { x: 180, y: 190 });
    assert.equal(rewardRisk(moved), 1);
    assert.equal(moved.entry, 280);
    assert.equal(p.bounds(moved).left, 140);
    for (const edge of ["left", "right"]) {
      const start = { x: selected[edge] + 2, y: 200 };
      const hit = hitTest([selected], start, 6);
      assert.equal(hit.handle, edge);
      const wider = p.edit(hit, start, { x: start.x + 40, y: 240 });
      assert.equal(p.bounds(wider)[edge], selected[edge] + 40);
      assert.equal(wider.entry, drawing.entry);
    }
  });
}
