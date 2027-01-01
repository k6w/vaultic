export const SMART_COPY_WINDOW_SECONDS = 3;

export function nextFreshCodeAt(period: number, now: number): number | undefined {
  if (!Number.isFinite(period) || period <= SMART_COPY_WINDOW_SECONDS) return undefined;
  const periodMs = period * 1000;
  const remaining = periodMs - (now % periodMs);
  return remaining <= SMART_COPY_WINDOW_SECONDS * 1000 ? now + remaining : undefined;
}
