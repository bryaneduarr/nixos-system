export const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
export const MILLISECONDS_PER_DAY = 86_400_000;
const DURATION_PART_WIDTH = 2;
const DECIMAL_SECONDS_LIMIT_MS = 10_000;
export const TOKENS_PER_THOUSAND = 1000;
const TOKENS_PER_MILLION = 1_000_000;
const DECIMAL_KILO_TOKENS_LIMIT = 10_000;
export const DECIMAL_PERCENT_LIMIT = 10;
export const SUMMARY_LABEL_WIDTH = 11;
export const ROW_NUMBER_WIDTH = 2;

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function padPart(part: number): string {
  return String(part).padStart(DURATION_PART_WIDTH, "0");
}

export function formatDuration(ms: number): string {
  if (ms < MILLISECONDS_PER_SECOND) return `${ms}ms`;

  const seconds = ms / MILLISECONDS_PER_SECOND;
  if (seconds < SECONDS_PER_MINUTE) {
    const precision = ms < DECIMAL_SECONDS_LIMIT_MS ? 1 : 0;
    return `${seconds.toFixed(precision)}s`;
  }

  const wholeSeconds = Math.floor(seconds);
  const hours = Math.floor(wholeSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((wholeSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const remainingSeconds = padPart(wholeSeconds % SECONDS_PER_MINUTE);
  if (hours === 0) return `${minutes}m ${remainingSeconds}s`;
  return `${hours}h ${padPart(minutes)}m ${remainingSeconds}s`;
}

export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString();
}

export function formatTokens(tokens: number): string {
  if (tokens < TOKENS_PER_THOUSAND) return `${tokens}`;
  if (tokens < TOKENS_PER_MILLION) {
    return `${(tokens / TOKENS_PER_THOUSAND).toFixed(tokens < DECIMAL_KILO_TOKENS_LIMIT ? 1 : 0)}k`;
  }
  return `${(tokens / TOKENS_PER_MILLION).toFixed(1)}m`;
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / MILLISECONDS_PER_SECOND));
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return [hours, minutes, seconds].map(padPart).join(":");
}
