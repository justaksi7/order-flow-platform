import { useEffect, useRef, useState } from "react";
import type { CandlestickData, IChartApi, ISeriesApi, TickMarkType, Time, UTCTimestamp, WhitespaceData } from "lightweight-charts";
import { CandlestickSeries, ColorType, createChart, CrosshairMode, HistogramSeries, LineSeries } from "lightweight-charts";
import type { TimeFrame } from "@orderflow/domain";
import type { ServerMessage } from "@orderflow/protocol";
import { toDeltaHistogramSeriesData } from "../charts/cumulativeDelta/toDeltaHistogramSeriesData";
import { FootprintSeries } from "../charts/footprint/FootprintSeries";
import { toFootprintSeriesData } from "../charts/footprint/FootprintSeriesData";
import type { FootprintSeriesData } from "../charts/footprint/FootprintSeriesData";
import { toCumulativeDeltaSeriesData } from "../charts/cumulativeDelta/toCumulativeDeltaSeriesData";
import { toVolumeSeriesData } from "../charts/volume/toVolumeSeriesData";
import type { VolumeProfileData } from "../charts/volumeProfile/VolumeProfileData";
import { VolumeProfilePrimitive } from "../charts/volumeProfile/VolumeProfilePrimitive";
import { CandleVolumeProfileSeries } from "../charts/candleVolumeProfile/CandleVolumeProfileSeries";
import type { OrderFlowDisplayMode } from "../charts/OrderFlowDisplayMode";
import { getCandleEndTime } from "@orderflow/domain";
import { Minus, MousePointer2, RectangleHorizontal, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import type { DrawingTool } from "../charts/drawings/ChartDrawing";
import { attachDrawingTools } from "../charts/drawings/attachDrawingTools";
import type { SessionVwapData } from "../charts/vwap/toSessionVwapData";
import { Button } from "./ui/button";
import { useTheme } from "./ThemeProvider";
type SnapshotMessage = Extract<ServerMessage, {
  type: "SNAPSHOT";
}>;
type SerializedCandle = SnapshotMessage["candles"][number];
const DRAWING_TOOLS = [
  { tool: "CURSOR", label: "Select and move", icon: MousePointer2 },
  { tool: "HORIZONTAL_LINE", label: "Horizontal line", icon: Minus },
  { tool: "RECTANGLE", label: "Rectangle", icon: RectangleHorizontal },
  { tool: "LONG_POSITION", label: "Long position", icon: TrendingUp },
  { tool: "SHORT_POSITION", label: "Short position", icon: TrendingDown }
] as const;

type PriceChartProps = {
  readonly historyReady: boolean;
  readonly timeFrame: TimeFrame;
  readonly candles: readonly SerializedCandle[];
  readonly currentCandle: SerializedCandle | null;
  readonly displayMode: OrderFlowDisplayMode;
  readonly vwapSessions: readonly SessionVwapData[];
  readonly showVwap: boolean;
  readonly showVolume: boolean;
  readonly showCvd: boolean;
  readonly showDelta: boolean;
  readonly sessionProfile: VolumeProfileData | null;
};
function toCandlestickData(candle: SerializedCandle): CandlestickData<Time> {
  return {
    time: Math.floor(candle.startTime / 1000) as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close
  };
}

function toDate(time: Time): Date {
  if (typeof time === "number") {
    return new Date(time * 1_000);
  }

  if (typeof time === "string") {
    return new Date(time);
  }

  return new Date(Date.UTC(
    time.year,
    time.month - 1,
    time.day
  ));
}

function formatBrowserTime(time: Time, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(toDate(time));
}

function formatBrowserTick(time: Time, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(toDate(time));
}

export function PriceChart({ historyReady, timeFrame, candles, currentCandle, displayMode, vwapSessions, showVwap, showVolume, showCvd, showDelta, sessionProfile }: PriceChartProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const vwapSeriesRef = useRef(new Map<number, ISeriesApi<"Line">>());
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const cumulativeDeltaSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const footprintSeriesRef = useRef<ISeriesApi<"Custom", Time, FootprintSeriesData | WhitespaceData<Time>> | null>(null);
  const candleVolumeProfileSeriesRef = useRef<ISeriesApi<"Custom", Time, FootprintSeriesData | WhitespaceData<Time>> | null>(null);
  const deltaHistogramSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const fittedTimeFrameRef = useRef<TimeFrame | null>(null);
  const volumeProfilePrimitiveRef = useRef<VolumeProfilePrimitive | null>(null);
  const [drawingTool, setDrawingTool] = useState<DrawingTool>("CURSOR");
  const drawingTools = useRef<ReturnType<typeof attachDrawingTools> | null>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const deleteButton = deleteButtonRef.current;
    const vwapSeries = vwapSeriesRef.current;
    if (!container || !deleteButton) {
      return;
    }
    const chart = createChart(container, {
      autoSize: true,
      rightPriceScale: { borderVisible: false },
      crosshair: {
        mode: CrosshairMode.Normal
      },
      localization: {
        timeFormatter: (time: Time) => formatBrowserTime(time),
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        shiftVisibleRangeOnNewBar: true,
        tickMarkFormatter: (time: Time, _tickMarkType: TickMarkType, locale: string) =>
          formatBrowserTick(time, locale)
      }
    });
    const series = chart.addSeries(CandlestickSeries, {
      borderVisible: false,
      priceLineVisible: true,
      lastValueVisible: true
    });
    const volumeProfilePrimitive = new VolumeProfilePrimitive(series);
    series.attachPrimitive(volumeProfilePrimitive);
    const tools = attachDrawingTools(container, chart, series, deleteButton, setDrawingTool);
    drawingTools.current = tools;
    const footprintSeries = chart.addCustomSeries(new FootprintSeries(), {
      visible: false
    });
    const candleVolumeProfileSeries = chart.addCustomSeries(new CandleVolumeProfileSeries(), {
      visible: false
    });
    chartRef.current = chart;
    seriesRef.current = series;
    footprintSeriesRef.current = footprintSeries;
    candleVolumeProfileSeriesRef.current =
      candleVolumeProfileSeries;
    volumeProfilePrimitiveRef.current =
      volumeProfilePrimitive;
    return () => {
      series.detachPrimitive(volumeProfilePrimitive);
      tools.dispose();
      drawingTools.current = null;
      chart.remove();
      vwapSeries.clear();
      chartRef.current = null;
      seriesRef.current = null;
      footprintSeriesRef.current = null;
      candleVolumeProfileSeriesRef.current =
        null;
      fittedTimeFrameRef.current = null;
      cumulativeDeltaSeriesRef.current = null;
      deltaHistogramSeriesRef.current = null;
      volumeSeriesRef.current = null;
      volumeProfilePrimitiveRef.current =
        null;
    };
  }, []);
  useEffect(() => {
    chartRef.current?.applyOptions({
      layout: {
        background: {
          type: ColorType.Solid,
          color: theme === "light" ? "#ffffff" : "#0a1320"
        },
        panes: { separatorColor: theme === "light" ? "#d9dce1" : "#263749" },
        textColor: theme === "light" ? "#58677b" : "#92a4bc"
      },
      grid: {
        vertLines: {
          color: theme === "light" ? "#edf0f5" : "#162333"
        },
        horzLines: {
          color: theme === "light" ? "#edf0f5" : "#162333"
        }
      }
    });
  }, [theme]);
  // Rebuild only optional lower panes when their selection changes.
  // Removing their series also removes empty panes; the price chart stays intact.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (volumeSeriesRef.current) chart.removeSeries(volumeSeriesRef.current);
    if (deltaHistogramSeriesRef.current) chart.removeSeries(deltaHistogramSeriesRef.current);
    if (cumulativeDeltaSeriesRef.current) chart.removeSeries(cumulativeDeltaSeriesRef.current);
    volumeSeriesRef.current = null;
    deltaHistogramSeriesRef.current = null;
    cumulativeDeltaSeriesRef.current = null;
    let pane = 1;
    if (showCvd || showDelta) {
      if (showDelta) {
        const delta = chart.addSeries(HistogramSeries, {
          priceScaleId: "delta", priceLineVisible: false, lastValueVisible: false,
          base: 0, title: "Delta"
        }, pane);
        delta.priceScale().applyOptions({scaleMargins: {top: showCvd ? 0.65 : 0.1, bottom: 0.05}});
        deltaHistogramSeriesRef.current = delta;
      }
      if (showCvd) cumulativeDeltaSeriesRef.current = chart.addSeries(LineSeries, {
        color: "#38bdf8", lineWidth: 2, priceLineVisible: false,
        lastValueVisible: true, crosshairMarkerVisible: true, title: "CVD"
      }, pane);
      chart.panes()[pane]?.setHeight(160);
      pane += 1;
    }
    if (showVolume) {
      volumeSeriesRef.current = chart.addSeries(HistogramSeries, {
        priceFormat: {type: "volume"}, priceLineVisible: false,
        lastValueVisible: true, title: "Volume"
      }, pane);
      chart.panes()[pane]?.setHeight(110);
    }
  }, [showCvd, showDelta, showVolume]);
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const footprintSeries = footprintSeriesRef.current;
    const candleVolumeProfileSeries = candleVolumeProfileSeriesRef.current;
    if (!chart ||
      !series ||
      !footprintSeries ||
      !candleVolumeProfileSeries) {
      return;
    }
    const isNormal = displayMode === "NORMAL";
    const isFootprint = displayMode === "FOOTPRINT";
    const isCandleVolumeProfile = displayMode ===
      "CANDLE_VOLUME_PROFILE";
    const transparent = "rgba(0, 0, 0, 0)";
    series.applyOptions({
      visible: true,
      priceLineVisible: true,
      priceLineColor: theme === "light" ? "#2962ff" : "#93a8c1",
      lastValueVisible: true,
      upColor: isNormal
        ? theme === "light" ? "#089981" : "#20b8a2"
        : transparent,
      downColor: isNormal
        ? theme === "light" ? "#f23645" : "#f06475"
        : transparent,
      wickUpColor: isNormal
        ? theme === "light" ? "#089981" : "#20b8a2"
        : transparent,
      wickDownColor: isNormal
        ? theme === "light" ? "#f23645" : "#f06475"
        : transparent
    });
    footprintSeries.applyOptions({
      visible: isFootprint
    });
    candleVolumeProfileSeries.applyOptions({
      visible: isCandleVolumeProfile
    });
    if (!isNormal) {
      const timeScale = chart.timeScale();
      const currentBarSpacing = timeScale.options().barSpacing;
      if (currentBarSpacing < 70) {
        timeScale.applyOptions({
          barSpacing: 70
        });
      }
    }
  }, [displayMode, theme]);
  useEffect(() => {
    const series = seriesRef.current;
    const footprintSeries = footprintSeriesRef.current;
    const candleVolumeProfileSeries = candleVolumeProfileSeriesRef.current;
    if (!series || !footprintSeries || !candleVolumeProfileSeries) {
      return;
    }
    // Keep the live bar in the series during history updates so the time scale
    // sees a single change instead of a removal followed by an insertion.
    const sourceCandles = currentCandle ? [...candles, currentCandle] : candles;
    const footprintData = sourceCandles.map(toFootprintSeriesData);
    drawingTools.current?.setBars(footprintData, getCandleEndTime(0, timeFrame) / 1000);
    series.setData(sourceCandles.map(toCandlestickData));
    footprintSeries.setData(footprintData);
    candleVolumeProfileSeries.setData(footprintData);
  }, [candles, currentCandle, timeFrame]);
  useEffect(() => {
    const cumulativeDeltaSeries = cumulativeDeltaSeriesRef.current;
    const deltaHistogramSeries = deltaHistogramSeriesRef.current;
    const sourceCandles = currentCandle
      ? [...candles, currentCandle]
      : candles;
    cumulativeDeltaSeries?.setData(toCumulativeDeltaSeriesData(sourceCandles));
    deltaHistogramSeries?.setData(toDeltaHistogramSeriesData(sourceCandles));
  }, [
    candles,
    currentCandle,
    showCvd, showDelta, showVolume
  ]);
  useEffect(() => {
    const volumeSeries = volumeSeriesRef.current;
    if (!volumeSeries) {
      return;
    }
    const sourceCandles = currentCandle
      ? [...candles, currentCandle]
      : candles;
    volumeSeries.setData(toVolumeSeriesData(sourceCandles));
  }, [
    candles,
    currentCandle,
    showCvd, showDelta, showVolume
  ]);
  useEffect(() => {
    volumeProfilePrimitiveRef.current?.setData(sessionProfile);
  }, [sessionProfile]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const activeSessions = new Set(vwapSessions.map((session) => session.sessionStart));
    for (const [sessionStart, series] of vwapSeriesRef.current) {
      if (!activeSessions.has(sessionStart)) {
        chart.removeSeries(series);
        vwapSeriesRef.current.delete(sessionStart);
      }
    }
    const latestSession = vwapSessions[vwapSessions.length - 1]?.sessionStart;
    for (const session of vwapSessions) {
      let series = vwapSeriesRef.current.get(session.sessionStart);
      if (!series) {
        series = chart.addSeries(LineSeries, {
          color: "#fbbf24",
          lineWidth: 2,
          priceScaleId: "right",
          priceLineVisible: false,
          crosshairMarkerVisible: true,
          pointMarkersVisible: true,
          pointMarkersRadius: 2,
          visible: showVwap,
          title: "VWAP"
        }, 0);
        vwapSeriesRef.current.set(session.sessionStart, series);
      }
      series.setData([...session.points]);
      series.applyOptions({
        visible: showVwap,
        lastValueVisible: session.sessionStart === latestSession
      });
    }
  }, [vwapSessions, showVwap]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !historyReady || fittedTimeFrameRef.current === timeFrame || (candles.length === 0 && !currentCandle)) {
      return;
    }
    // Logical indices belong to the current aggregation, not the previous one.
    // Fit only after the price data and all indicator series are in place.
    chart.timeScale().fitContent();
    fittedTimeFrameRef.current = timeFrame;
  }, [historyReady, timeFrame, candles, currentCandle]);
  return (
    <section className="price-chart-section" aria-label="Price chart">
      <div className="drawing-toolbar" role="group" aria-label="Drawing tools">
        {DRAWING_TOOLS.map(({ tool, label, icon: Icon }) => (
          <Button
            key={tool}
            size="icon-lg"
            variant="ghost"
            data-tool={tool}
            aria-label={label}
            aria-pressed={tool === drawingTool}
            title={label}
            onClick={() => drawingTools.current?.selectTool(tool === drawingTool ? "CURSOR" : tool)}
          >
            <Icon className="size-[19px]" aria-hidden="true" />
          </Button>
        ))}
      </div>
      <div className="chart-stage">
        <div ref={containerRef} className="price-chart" />
        <Button
          ref={deleteButtonRef}
          hidden
          size="icon-lg"
          variant="outline"
          className="drawing-delete"
          title="Delete drawing (Del)"
          aria-label="Delete drawing"
          onClick={() => drawingTools.current?.removeSelected()}
        >
          <Trash2 aria-hidden="true" />
        </Button>
        {drawingTool !== "CURSOR" && (
          <div className="drawing-hint" role="status">
            {drawingTool === "RECTANGLE" ? "Drag or pick two corners"
              : drawingTool === "HORIZONTAL_LINE" ? "Choose a price"
              : drawingTool === "LONG_POSITION" ? "Long · Pick entry or drag" : "Short · Pick entry or drag"}
            <kbd>Esc</kbd>
          </div>
        )}
      </div>
    </section>
  );
}
