import type { IPrimitivePaneView } from "lightweight-charts";
import { DrawingPaneRenderer } from "./DrawingPaneRenderer";

export class DrawingPaneView implements IPrimitivePaneView {
  private readonly paneRenderer = new DrawingPaneRenderer();

  renderer() {
    return this.paneRenderer;
  }

  zOrder(): "top" {
    return "top";
  }
}
