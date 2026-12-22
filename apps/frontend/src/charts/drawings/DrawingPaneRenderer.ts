import type { IPrimitivePaneRenderer } from "lightweight-charts";
import { corners, type Shape } from "./ChartDrawing";

export const lineColor = "#e99b26";
const rectangleColor = "#448aff";

export class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  shapes: Shape[] = [];

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      ctx.save();
      for (const shape of this.shapes) {
        const { left, right, top, bottom, drawing, selected, preview } = shape;
        const line = drawing.type === "HORIZONTAL_LINE";
        ctx.strokeStyle = line ? lineColor : rectangleColor;
        ctx.lineWidth = selected ? 2.5 : 1.75;
        ctx.setLineDash(preview ? [6, 4] : []);
        if (line) {
          ctx.beginPath();
          ctx.moveTo(left, top);
          ctx.lineTo(right, top);
          ctx.stroke();
        } else {
          ctx.fillStyle = selected ? "rgba(68,138,255,.2)" : "rgba(68,138,255,.12)";
          ctx.fillRect(left, top, right - left, bottom - top);
          ctx.strokeRect(left, top, right - left, bottom - top);
        }
        if (selected || preview) {
          ctx.setLineDash([]);
          ctx.lineWidth = 2;
          ctx.fillStyle = "#fff";
          const handle = (x: number, y: number) => {
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          };
          if (line) handle(right / 2, top);
          else for (const { x, y } of corners) handle(shape[x], shape[y]);
        }
      }
      ctx.restore();
    });
  }
}
