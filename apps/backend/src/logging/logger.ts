import { mkdirSync, appendFileSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";

export type BackendStartupStage =
  | "initialize_market_runtimes"
  | "restore_candle_buffers"
  | "validate_default_market"
  | "initialize_analytics"
  | "initialize_http_server"
  | "initialize_websocket_server"
  | "listen_http_server"
  | "connect_market_data"
  | "subscribe_market_data";

type ErrorLogEntry = {
  readonly level: "error";
  readonly time: string;
  readonly code: string;
  readonly requestId?: string;
  readonly stage?: BackendStartupStage;
  readonly errorType?: string;
  readonly errorCode?: string;
};

const SAFE_ERROR_TYPES = new Set([
  "Error",
  "AggregateError",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
  "SqliteError"
]);

function writeErrorEntry(entry: ErrorLogEntry): void {
  const serializedEntry = JSON.stringify(entry);
  const directory = process.env.ERROR_LOG_DIR;
  if (!directory) { console.error(serializedEntry); return; }
  try {
    mkdirSync(directory, { recursive: true });
    const now = Date.now();
    for (const name of readdirSync(directory)) {
      if (!/^errors-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name)) continue;
      // Delete at the start of day 8; files cover at most seven UTC calendar days.
      if (Date.parse(name.slice(7, 17)) < Date.parse(new Date(now).toISOString().slice(0, 10)) - 6 * 86400000) {
        unlinkSync(join(directory, name));
      }
    }
    appendFileSync(join(directory, `errors-${new Date(now).toISOString().slice(0, 10)}.jsonl`), serializedEntry + "\n", { mode: 0o600 });
  } catch { console.error(JSON.stringify({ level: "error", code: "ERROR_LOG_WRITE_FAILED" })); }
}

export function logError(code: string, requestId?: string): void {
  writeErrorEntry({
    level: "error",
    time: new Date().toISOString(),
    code,
    ...(requestId ? { requestId } : {})
  });
}

export function logStartupFailure(
  stage: BackendStartupStage,
  error: unknown
): void {
  const errorType = error instanceof Error && SAFE_ERROR_TYPES.has(error.name)
    ? error.name
    : "OtherError";
  const errorCode = error && typeof error === "object" && "code" in error
    ? error.code
    : undefined;

  writeErrorEntry({
    level: "error",
    time: new Date().toISOString(),
    code: "BACKEND_STARTUP_FAILED",
    stage,
    errorType,
    ...(typeof errorCode === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(errorCode)
      ? { errorCode }
      : {})
  });
}

// Expiry must also run when no new errors occur.
export function startLogCleanup(): void {
  const cleanup = () => {
    const directory = process.env.ERROR_LOG_DIR;
    if (!directory) return;
    try {
      const cutoff = Date.parse(new Date().toISOString().slice(0, 10)) - 6 * 86400000;
      for (const name of readdirSync(directory)) {
        if (/^errors-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name) && Date.parse(name.slice(7, 17)) < cutoff) unlinkSync(join(directory, name));
      }
    } catch { /* Missing directory contains no logs to expire. */ }
  };
  cleanup();
  const timer = setInterval(cleanup, 60 * 60 * 1000);
  timer.unref();
}
