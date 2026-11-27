/**
 * Scoring rules, shared by the browser (instant reveal) and mirrored in SQL
 * (public.score_answer) so the database stores a score the player cannot fake.
 * Keep the two in step: tests/scoring.test.ts checks they agree.
 */
import type { ChoiceOptions, PlayerAnswer, Question, Scored, SliderOptions } from "./types.ts";

export function correctIndex(q: Question): number {
  if (q.format === "true_false") return q.answer.value ? 0 : 1;
  return q.answer.index ?? -1;
}

export function choicesOf(q: Question): string[] {
  if (q.format === "true_false") return ["True", "False"];
  return (q.options as ChoiceOptions).choices ?? [];
}

export function scoreAnswer(q: Question, a: PlayerAnswer): Scored {
  if (q.format === "slider") {
    const truth = Number(q.answer.value);
    const err = Math.abs(Number(a) - truth) / Math.max(Math.abs(truth), 1);
    const p = Math.max(0, Math.min(100, Math.round(100 * (1 - err))));
    const label = err <= 0.05 ? "Bullseye!" : err <= 0.15 ? "So close" : err <= 0.4 ? "In the ballpark" : "Way off";
    return { p, label };
  }
  if (q.format === "rank") {
    const order = q.answer.order ?? [];
    const picked = Array.isArray(a) ? a : [];
    const c = picked.filter((it, k) => order[k] === it).length;
    const p = Math.round((100 * c) / Math.max(1, order.length));
    return { p, label: c === order.length ? "Perfect order!" : `${c} of ${order.length} in place` };
  }
  if (q.format === "this_or_that") return { p: 100, label: "Noted" };
  const p = Number(a) === correctIndex(q) ? 100 : 0;
  return { p, label: p ? "Correct!" : "Not quite" };
}

export const totalScore = (pts: number[]) => Math.round(pts.reduce((s, x) => s + x, 0) / Math.max(1, pts.length));

export const TIERS = [
  { name: "Warming up", min: 0, stars: 1, c1: "#E7A673", c2: "#8A4F25", note: "Bronze" },
  { name: "Solid", min: 50, stars: 2, c1: "#F1F4F7", c2: "#7D8794", note: "Silver" },
  { name: "Sharp", min: 70, stars: 3, c1: "#FFE08A", c2: "#C77A00", note: "Gold" },
  { name: "Legend", min: 90, stars: 4, c1: "#FFFFFF", c2: "#8FE9FF", note: "Diamond" },
] as const;

export const tierOf = (s: number) => TIERS.reduce((t, x, i) => (s >= x.min ? i : t), 0);

export const scoreColour = (p: number) => (p >= 90 ? "var(--good)" : p >= 50 ? "var(--mid)" : "var(--bad)");
export const scoreClass = (p: number) => (p >= 90 ? "g" : p >= 50 ? "m" : "b");
export const scoreEmoji = (p: number) => (p >= 90 ? "\u{1F7E9}" : p >= 50 ? "\u{1F7E8}" : "\u{1F7E5}");

export function formatSlider(o: SliderOptions, v: number) {
  return `${o.prefix ?? ""}${v.toLocaleString("en-IN")}${o.suffix ?? ""}`;
}
