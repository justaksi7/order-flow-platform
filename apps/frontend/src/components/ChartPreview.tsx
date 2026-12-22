import type { Candle } from "@orderflow/domain";

type PreviewBar = Pick<Candle, "open" | "high" | "low" | "close" | "volume">;

// Schematic candles for the guide and the muted loading illustration.
const example = [22, 32, 29, 42, 48, 36, 40, 31, 37, 45, 54, 51, 65, 75, 58, 52, 61, 58, 72, 81, 76, 90]
  .map((close, i, prices) => {
    const open = prices[i - 1] ?? 27;
    return {
      open, close,
      high: Math.max(open, close) + 3 + i % 6,
      low: Math.min(open, close) - 3 - i % 4,
      volume: Math.abs(close - open) + i % 5
    };
  });

export function ChartPreview({ bars, vwap = false }: {
  readonly bars?: readonly PreviewBar[];
  readonly vwap?: boolean;
}) {
  const candles = bars?.length ? bars : example;
  const high = Math.max(...candles.map(bar => bar.high));
  const low = Math.min(...candles.map(bar => bar.low));
  const maxVolume = Math.max(...candles.map(bar => bar.volume)) || 1;
  const y = (price: number) => high === low ? 75 : 12 + (high - price) / (high - low) * 126;
  const step = 480 / Math.max(candles.length, 22);
  const width = step * .64;
  const last = candles[candles.length - 1];

  return (
    <svg className="chart-preview" viewBox={vwap ? "0 0 500 150" : "0 0 500 200"} preserveAspectRatio="none" aria-hidden="true">
      {bars?.length ? (
        <line x2="500" y1={y(last.close)} y2={y(last.close)} stroke="currentColor"
          className={last.close >= last.open ? "up" : "down"} strokeDasharray="4 4" />
      ) : null}
      {candles.map((bar, i) => {
        const x = 490 - (candles.length - i - .5) * step;
        const volume = bar.volume / maxVolume * 40;
        return (
          <g key={i} className={bar.close >= bar.open ? "up" : "down"} fill="currentColor">
            <line x1={x} x2={x} y1={y(bar.high)} y2={y(bar.low)} stroke="currentColor" vectorEffect="non-scaling-stroke" />
            <rect x={x - width / 2} width={width} y={y(Math.max(bar.open, bar.close))} height={Math.max(1, Math.abs(y(bar.open) - y(bar.close)))} />
            {!vwap && <rect x={x - width / 2} width={width} y={200 - volume} height={volume} opacity=".45" />}
          </g>
        );
      })}
      {vwap && <path d="M0 126 Q100 84 165 106 T300 78 T500 55" stroke="var(--gold)" fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export function ProfileIllustration() {
  return (
    <div className="profile-illustration" aria-hidden="true">
      {[14, 26, 34, 30, 44, 58, 41, 52, 68, 87, 100, 79, 74, 54, 38, 48, 31, 19, 9].map((width, i) => (
        <i key={i} style={{ width: `${width}%` }} />
      ))}
    </div>
  );
}
