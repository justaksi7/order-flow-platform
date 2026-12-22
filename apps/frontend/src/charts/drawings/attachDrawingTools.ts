import type { IChartApi, ISeriesApi } from "lightweight-charts";
import {
  clamp, hitTest, type Drawing, type DrawingHit, type DrawingPoint, type DrawingTool, type Point
} from "./ChartDrawing";
import { DrawingPrimitive } from "./DrawingPrimitive";

type Gesture = {
  pointerId: number;
  target: Element;
  origin: Point;
  hit: DrawingHit | null;
};

export function attachDrawingTools(
  container: HTMLElement, chart: IChartApi, series: ISeriesApi<"Candlestick">,
  deleteButton: HTMLButtonElement, onToolChange: (tool: DrawingTool) => void
) {
  const primitive = new DrawingPrimitive(chart, series, deleteButton);
  series.attachPrimitive(primitive);
  let drawings: Drawing[] = [];
  let nextId = 1;
  let tool: DrawingTool = "CURSOR";
  let selectedId: number | null = null;
  let firstCorner: DrawingPoint | null = null;
  let gesture: Gesture | null = null;

  function render(preview: Drawing | null = null) {
    primitive.setData(drawings, selectedId, preview);
  }

  function release() {
    const active = gesture;
    gesture = null;
    if (active?.target.hasPointerCapture(active.pointerId)) {
      active.target.releasePointerCapture(active.pointerId);
    }
    delete container.dataset.drawingCursor;
  }

  function selectTool(next: DrawingTool) {
    release();
    firstCorner = null;
    selectedId = null;
    tool = next;
    onToolChange(tool);
    render();
  }

  function removeSelected() {
    if (selectedId === null) return;
    drawings = drawings.filter(drawing => drawing.id !== selectedId);
    selectTool("CURSOR");
  }

  function pointer(event: PointerEvent) {
    const rect = container.getBoundingClientRect();
    const { width, height } = chart.paneSize(0);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (!gesture && (x < 0 || x >= width || y < 0 || y >= height)) return null;
    return { x: clamp(x, 0, width - 1), y: clamp(y, 0, height - 1) };
  }

  function draft(position: Point, from = position): Drawing | null {
    const projection = primitive.scale.projection();
    if (!projection) return null;
    if (tool === "LONG_POSITION" || tool === "SHORT_POSITION") {
      return projection.positionDraft(nextId, tool, from, position);
    }
    const point = projection.point(position);
    if (!point) return null;
    if (tool === "HORIZONTAL_LINE") return { id: nextId, type: tool, price: point.price };
    if (tool === "RECTANGLE" && firstCorner) {
      return { id: nextId, type: tool, start: firstCorner, end: point };
    }
    return null;
  }

  function onDown(event: PointerEvent) {
    if (gesture || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const position = pointer(event);
    if (!position || event.target.closest("a, button")) return;
    const hit = tool === "CURSOR"
      ? hitTest(primitive.shapes, position, event.pointerType === "touch" ? 12 : 6)
      : null;
    selectedId = hit?.shape.drawing.id ?? null;
    if (tool === "CURSOR" && !hit) {
      if (primitive.shapes.some(shape => shape.selected)) render();
      return; // Let Lightweight Charts handle panning on empty space.
    }
    const point = primitive.scale.projection()?.point(position);
    if (!point) return;
    event.target.setPointerCapture(event.pointerId);
    gesture = { pointerId: event.pointerId, target: event.target, origin: position, hit };
    if (tool === "RECTANGLE") firstCorner ??= point;
    render(draft(position));
  }

  function onMove(event: PointerEvent) {
    if (!event.isPrimary || (gesture && gesture.pointerId !== event.pointerId)) return;
    const position = pointer(event);
    if (!position) {
      onLeave();
      return;
    }
    if (tool !== "CURSOR") {
      container.dataset.drawingCursor = "crosshair";
      if (tool !== "RECTANGLE" || firstCorner) render(draft(position, gesture?.origin));
      return;
    }
    const hit = gesture?.hit ?? hitTest(primitive.shapes, position, 6);
    if (!hit) {
      delete container.dataset.drawingCursor;
      return;
    }
    const { corner, shape, handle } = hit;
    if (corner) {
      container.dataset.drawingCursor = (corner.x === "left") === (corner.y === "top") ? "nwse-resize" : "nesw-resize";
    } else if (handle === "left" || handle === "right") {
      container.dataset.drawingCursor = "ew-resize";
    } else {
      container.dataset.drawingCursor = handle || shape.drawing.type === "HORIZONTAL_LINE" ? "ns-resize" : "move";
    }
    if (gesture) {
      const changed = primitive.scale.projection()?.edit(hit, gesture.origin, position);
      if (changed) {
        primitive.setData(drawings.map(d => d.id === changed.id ? changed : d), selectedId, null);
      }
    }
  }

  function onUp(event: PointerEvent) {
    if (gesture?.pointerId !== event.pointerId) return;
    const position = pointer(event);
    const active = gesture;
    release();
    if (!position) return;
    if (active.hit) {
      const changed = primitive.scale.projection()?.edit(active.hit, active.origin, position);
      if (changed) drawings = drawings.map(d => d.id === changed.id ? changed : d);
      render();
      return;
    }
    const drawing = draft(position, active.origin);
    if (!drawing) return;
    if (drawing.type === "RECTANGLE") {
      const box = primitive.scale.projection()?.bounds(drawing);
      // A click places the first corner. A drag can finish in one gesture.
      if (!box || box.right - box.left < 3 || box.bottom - box.top < 3) {
        render(drawing);
        return;
      }
    }
    drawings.push(drawing);
    nextId++;
    selectedId = drawing.id;
    firstCorner = null;
    tool = "CURSOR";
    onToolChange(tool);
    render();
  }

  function onLeave() {
    if (gesture) return;
    delete container.dataset.drawingCursor;
    if (primitive.shapes.some(shape => shape.preview)) render();
  }

  function onCancel(event: PointerEvent) {
    if (gesture?.pointerId === event.pointerId) selectTool("CURSOR");
  }

  // Block the chart's pan gesture, but let mousemove update its crosshair.
  function onChartPress(event: MouseEvent | TouchEvent) {
    if (!gesture) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || (event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.closest("input, textarea, select, [role=dialog], [role=listbox]")))) return;
    if (event.key === "Escape") selectTool("CURSOR");
    if ((event.key === "Delete" || event.key === "Backspace") && selectedId !== null) {
      event.preventDefault();
      removeSelected();
    }
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  container.addEventListener("pointerdown", onDown, { capture: true, signal });
  container.addEventListener("mousedown", onChartPress, { capture: true, signal });
  container.addEventListener("touchstart", onChartPress, { capture: true, passive: false, signal });
  container.addEventListener("pointermove", onMove, { signal });
  container.addEventListener("pointerup", onUp, { signal });
  container.addEventListener("pointerleave", onLeave, { signal });
  container.addEventListener("pointercancel", onCancel, { signal });
  container.addEventListener("lostpointercapture", onCancel, { signal });
  window.addEventListener("keydown", onKey, { signal });

  return {
    selectTool, removeSelected, setBars: primitive.scale.setBars,
    dispose() {
      listeners.abort();
      release();
      series.detachPrimitive(primitive);
    }
  };
}
