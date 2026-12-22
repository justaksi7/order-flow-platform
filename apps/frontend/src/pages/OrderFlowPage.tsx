import { useEffect, useMemo, useState } from "react";
import { Layers3, SlidersHorizontal } from "lucide-react";
import {
  aggregateByTimeFrame,
  deserializeFootprintCandle,
  getCandleStartTime,
  serializeAnalyzedFootprintCandle
} from "@orderflow/domain";
import type { TimeFrame } from "@orderflow/domain";
import { createVolumeProfileData } from "../charts/volumeProfile/VolumeProfileData";
import { selectSessionCandles } from "../charts/volumeProfile/sessionProfile";
import type { ProfileDay, ProfileSession } from "../charts/volumeProfile/sessionProfile";
import { toSessionVwapData } from "../charts/vwap/toSessionVwapData";
import type { OrderFlowDisplayMode } from "../charts/OrderFlowDisplayMode";
import { useOrderFlowSocket } from "../hooks/useOrderFlowSocket";
import { ChartControls } from "../components/ChartControls";
import { ConnectionStatus } from "../components/ConnectionStatus";
import { IndicatorControls } from "../components/IndicatorControls";
import { MarketSelector } from "../components/MarketSelector";
import { PriceChart } from "../components/PriceChart";
import { SessionProfileControls } from "../components/SessionProfileControls";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import Layout from "../components/Layout";

function getWebSocketUrl(): string {
  const configuredUrl =
    import.meta.env.VITE_WEBSOCKET_URL;

  if (configuredUrl) {
    return configuredUrl;
  }

  const protocol =
    window.location.protocol === "https:"
      ? "wss:"
      : "ws:";

  return (
    `${protocol}//` +
    `${window.location.host}/ws`
  );
}

const WEB_SOCKET_URL =
  getWebSocketUrl();

const priceFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TIME_FRAMES: readonly TimeFrame[] = ["1m", "5m", "15m", "30m", "1h", "4h", "8h", "12h", "1d"];
const MARKETS = [
  { id: "bitget-btc-usdt", label: "Bitget BTC/USDT.P" },
  { id: "bitget-eth-usdt", label: "Bitget ETH/USDT.P" },
  { id: "bitget-xau-usdt", label: "Bitget XAU/USDT.P" }
] as const;

export function OrderFlowPage() {
  const [selectedMarketId, setSelectedMarketId] = useState("bitget-btc-usdt");
  const [displayMode, setDisplayMode] = useState<OrderFlowDisplayMode>("NORMAL");
  const [selectedTimeFrame, setSelectedTimeFrame] = useState<TimeFrame>("1m");
  const [showVwap, setShowVwap] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showCvd, setShowCvd] = useState(false);
  const [showDelta, setShowDelta] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [profileSession, setProfileSession] = useState<ProfileSession>("LONDON");
  const [profileDay, setProfileDay] = useState<ProfileDay>("TODAY");
  const [now, setNow] = useState(Date.now);

  const socketUrl = useMemo(() => {
    const url = new URL(WEB_SOCKET_URL);
    url.searchParams.set("marketId", selectedMarketId);
    return url.toString();
  }, [selectedMarketId]);
  const { connectionStatus, historyStatus, historyError, marketDataStatus, candles, currentCandle } = useOrderFlowSocket(socketUrl);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const sessionSelection = useMemo(() => selectSessionCandles(candles, currentCandle, profileSession, profileDay, now), [candles, currentCandle, profileSession, profileDay, now]);
  const sessionProfile = useMemo(() => showProfile ? createVolumeProfileData(sessionSelection.candles) : null, [showProfile, sessionSelection]);
  const vwapSessions = useMemo(() => showVwap ? toSessionVwapData(candles, currentCandle, selectedTimeFrame) : [], [candles, currentCandle, selectedTimeFrame, showVwap]);
  const displayedData = useMemo(() => {
    const sourceCandles = currentCandle ? [...candles.filter((candle) => candle.startTime !== currentCandle.startTime), currentCandle] : candles;
    if (sourceCandles.length === 0) return { candles: [], currentCandle: null };
    const serializedCandles = aggregateByTimeFrame(sourceCandles.map(deserializeFootprintCandle), selectedTimeFrame).map(serializeAnalyzedFootprintCandle);
    if (!currentCandle) return { candles: serializedCandles, currentCandle: null };
    const currentGroupStartTime = getCandleStartTime(currentCandle.startTime, selectedTimeFrame);
    return {
      candles: serializedCandles.filter((candle) => candle.startTime !== currentGroupStartTime),
      currentCandle: serializedCandles.find((candle) => candle.startTime === currentGroupStartTime) ?? null
    };
  }, [candles, currentCandle, selectedTimeFrame]);

  const latest = displayedData.currentCandle ?? displayedData.candles.at(-1);
  const historyReady = historyStatus === "ready" || historyStatus === "error";
  const feed = connectionStatus === "connected" ? marketDataStatus : connectionStatus;
  const indicatorCount = [showVwap, showVolume, showCvd, showDelta].filter(Boolean).length;

  return (
    <Layout>
      <div className="flow-page">
        <ConnectionStatus historyStatus={historyStatus} historyError={historyError} marketDataStatus={feed} />
        <section className="flow-workspace" aria-label="Order flow">
          <div className="flow-toolbar">
            <MarketSelector markets={MARKETS} selectedMarketId={selectedMarketId} onMarketChange={setSelectedMarketId} />
            <ChartControls timeFrames={TIME_FRAMES} selectedTimeFrame={selectedTimeFrame} onTimeFrameChange={setSelectedTimeFrame} displayMode={displayMode} onDisplayModeChange={setDisplayMode} />
            <div className="flow-overlays">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="sm">
                    <SlidersHorizontal aria-hidden="true" /> Indicators
                    {indicatorCount > 0 && <span className="indicator-count">{indicatorCount}</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="toolbar-popover">
                  <IndicatorControls showVwap={showVwap} showVolume={showVolume} showCvd={showCvd} showDelta={showDelta} onShowVwapChange={setShowVwap} onShowVolumeChange={setShowVolume} onShowCvdChange={setShowCvd} onShowDeltaChange={setShowDelta} />
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="sm" data-enabled={showProfile}>
                    <Layers3 aria-hidden="true" /> Session profile
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="toolbar-popover">
                  <SessionProfileControls showProfile={showProfile} profileSession={profileSession} profileDay={profileDay} onShowProfileChange={setShowProfile} onProfileSessionChange={setProfileSession} onProfileDayChange={setProfileDay} />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <div className="flow-quote">
            {latest && (
              <div className="flow-prices" aria-label="Latest candle">
                <strong data-direction={latest.close >= latest.open ? "up" : "down"}>
                  {priceFormat.format(latest.close)}
                </strong>
                <span>Open <b>{priceFormat.format(latest.open)}</b></span>
                <span>High <b>{priceFormat.format(latest.high)}</b></span>
                <span>Low <b>{priceFormat.format(latest.low)}</b></span>
              </div>
            )}
            <Badge className="flow-status" data-live={feed === "connected"} role="status">
              <span aria-hidden="true" />
              {feed === "connected" ? "Live" : feed}
            </Badge>
          </div>
          {(historyReady || latest) && (
            <PriceChart
              key={selectedMarketId}
              historyReady={historyReady}
              timeFrame={selectedTimeFrame}
              candles={displayedData.candles}
              currentCandle={displayedData.currentCandle}
              displayMode={displayMode}
              vwapSessions={vwapSessions}
              showVwap={showVwap}
              showVolume={showVolume}
              showCvd={showCvd}
              showDelta={showDelta}
              sessionProfile={sessionProfile}
            />
          )}
        </section>
      </div>
    </Layout>
  );
}
