import type { IPrimitivePaneRenderer } from "lightweight-charts";
import { clamp, corners, isPosition, rewardRisk, type PositionShape, type Shape } from "./ChartDrawing";

export const lineColor = "#e99b26";
const rectangleColor = "#448aff";

const price = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function drawPosition(ctx: CanvasRenderingContext2D, shape: PositionShape, width: number, height: number) {
  const { drawing, entryY, left, right, top, bottom, selected, preview } = shape;
  if (right < 0 || left > width || bottom < 0 || top > height) return;
  const long = drawing.type === "LONG_POSITION";
  const active = selected || preview;
  const targetY = long ? top : bottom;
  const stopY = long ? bottom : top;
  const middle = (left + right) / 2;
  const gain = "#079c80";
  const loss = "#e24b61";
  const neutral = "#64748b";
  ctx.save();
  ctx.lineWidth = active ? 1.5 : 1;
  ctx.setLineDash(preview ? [5, 3] : []);

  function zone(y: number, color: string) {
    ctx.fillStyle = color + (active ? "42" : "2b");
    ctx.fillRect(left, entryY, right - left, y - entryY);
    ctx.strokeStyle = color;
    ctx.strokeRect(left, entryY, right - left, y - entryY);
  }
  zone(targetY, gain);
  zone(stopY, loss);
  ctx.strokeStyle = neutral;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, entryY);
  ctx.lineTo(right, entryY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  function label(text: string, y: number, color: string) {
    const half = Math.ceil(ctx.measureText(text).width / 2) + 8;
    const x = clamp(middle, half + 3, width - half - 3);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x - half, y - 10, 2 * half, 20, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(text, x, y);
  }

  const side = long ? "Long" : "Short";
  const ratio = "R/R " + rewardRisk(drawing).toFixed(2);
  if (active) {
    // Keep the text clear of the grips when the drawing is compressed.
    const compact = bottom - top < 80 || right - left < 174;
    const stackBelow = compact && bottom + 84 <= height;
    const stackAbove = compact && !stackBelow && top >= 84;
    const entryLabel = stackBelow ? bottom + 44 : stackAbove ? top - 44 : clamp(entryY, 36, height - 36);
    function level(name: string, value: number, y: number, background: string) {
      const percent = drawing.entry === 0 ? "" : "  ·  " + (100 * Math.abs((value - drawing.entry) / drawing.entry)).toFixed(2) + "%";
      const labelY = stackBelow || stackAbove
        ? entryLabel + (y < entryY ? -24 : 24)
        : y < entryY
          ? clamp(y + 17, 12, entryLabel - 24)
          : clamp(y - 17, entryLabel + 24, height - 12);
      label(name + "  " + price.format(value) + percent, labelY, background);
    }
    level("Target", drawing.target, targetY, "#067963");
    level("Stop", drawing.stop, stopY, "#b83248");
    label(side + "  " + price.format(drawing.entry) + "  ·  " + ratio, entryLabel, "#334155");
    for (const [x, y] of [[middle, targetY], [middle, stopY], [left, entryY], [right, entryY]]) {
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#387bf5";
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (right - left > 122 && bottom - top > 38) {
    label(side + "  ·  " + ratio, entryY, "#334155");
  }
  ctx.restore();
}

export class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  shapes: Shape[] = [];

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      ctx.save();
      for (const shape of this.shapes) {
        if (isPosition(shape)) {
          drawPosition(ctx, shape, mediaSize.width, mediaSize.height);
          continue;
        }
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
