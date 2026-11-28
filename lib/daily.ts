/**
 * Daily bite clock. A new bite drops at 7 AM India time, so the "bite day" is the
 * India date of (now − 7 hours). Mirrors public.bite_day() in SQL.
 */
const IST_MS = 5.5 * 3600 * 1000;
const DROP_MS = 7 * 3600 * 1000;

export function biteDay(now = Date.now()): string {
  return new Date(now + IST_MS - DROP_MS).toISOString().slice(0, 10);
}

/** Milliseconds until the next 7 AM India time. */
export function msToNextBite(now = Date.now()): number {
  const local = now + IST_MS - DROP_MS; // shifted so the drop is midnight
  const next = Math.floor(local / 86400000 + 1) * 86400000;
  return next - local;
}

export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

export const BAND_NAME = ["", "Easy", "Medium", "Hard"] as const;

/** Season = calendar month, India time, e.g. "2026-11". */
export const seasonOf = (isoDay: string) => isoDay.slice(0, 7);
export const seasonName = (season: string) =>
  new Date(`${season}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
