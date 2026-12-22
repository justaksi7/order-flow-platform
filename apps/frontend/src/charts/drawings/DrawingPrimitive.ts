import type {
  IChartApi, ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, SeriesAttachedParameter, Time
} from "lightweight-charts";
import { clamp, drawingScale, isPosition, type Drawing, type Shape } from "./ChartDrawing";
import { DrawingPaneView } from "./DrawingPaneView";
import { lineColor } from "./DrawingPaneRenderer";

export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  private readonly views = [new DrawingPaneView()];
  private readonly chart: IChartApi;
  private readonly series: ISeriesApi<"Candlestick">;
  private readonly deleteButton: HTMLButtonElement;
  readonly scale: ReturnType<typeof drawingScale>;
  private labels: ISeriesPrimitiveAxisView[] = [];
  private drawings: readonly Drawing[] = [];
  private preview: Drawing | null = null;
  private selectedId: number | null = null;
  private requestUpdate?: () => void;

  constructor(chart: IChartApi, series: ISeriesApi<"Candlestick">, deleteButton: HTMLButtonElement) {
    this.chart = chart;
    this.series = series;
    this.deleteButton = deleteButton;
    this.scale = drawingScale(chart, series);
  }

  attached({ requestUpdate }: SeriesAttachedParameter<Time>) {
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.requestUpdate = undefined;
  }

  paneViews() {
    return this.views;
  }

  priceAxisViews() {
    return this.labels;
  }

  get shapes() {
    return this.views[0].renderer().shapes;
  }

  setData(drawings: readonly Drawing[], selectedId: number | null, preview: Drawing | null) {
    this.drawings = drawings;
    this.selectedId = selectedId;
    this.preview = preview;
    this.updateAllViews();
    this.requestUpdate?.();
  }

  updateAllViews() {
    const shapes: Shape[] = [];
    const projection = this.drawings.length || this.preview ? this.scale.projection() : null;
    this.labels = [];
    if (projection) {
      const items = this.preview ? [...this.drawings, this.preview] : this.drawings;
      for (const drawing of items) {
        const bounds = projection.bounds(drawing);
        if (!bounds) continue;
        shapes.push({
          ...bounds, drawing, selected: drawing.id === this.selectedId, preview: drawing === this.preview
        });
        if (drawing.type === "HORIZONTAL_LINE") {
          this.labels.push({
            coordinate: () => bounds.top,
            text: () => this.series.priceFormatter().format(drawing.price),
            textColor: () => "#151b23",
            backColor: () => lineColor
          });
        }
      }
    }
    this.views[0].renderer().shapes = shapes;
    this.positionDeleteButton(shapes.find(shape => shape.selected));
  }

  // Follow the selection on chart pans, price scale changes and pane resizes.
  private positionDeleteButton(shape?: Shape) {
    const button = this.deleteButton;
    if (!shape) {
      button.hidden = true;
      return;
    }
    const { width, height } = this.chart.paneSize(0);
    if (shape.right < 0 || shape.left > width || shape.bottom < 0 || shape.top > height) {
      button.hidden = true;
      return;
    }
    button.hidden = false;
    const size = button.offsetWidth;
    let x = shape.drawing.type === "HORIZONTAL_LINE" ? width - size - 12 : shape.right - size;
    let y = shape.top > size + 12 ? shape.top - size - 9 : Math.max(0, shape.top) + 10;
    if (isPosition(shape)) {
      if (shape.right + size + 12 < width) {
        x = shape.right + 8;
        y = shape.top;
      } else if (shape.left > size + 12) {
        x = shape.left - size - 8;
        y = shape.top;
      } else if (shape.top <= size + 12) {
        y = shape.bottom + 8;
      }
    }
    button.style.left = clamp(x, 4, width - size - 4) + "px";
    button.style.top = clamp(y, 4, height - size - 4) + "px";
  }
}
