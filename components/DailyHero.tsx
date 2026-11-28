"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { scoreEmoji, totalScore } from "@/lib/scoring";
import { store } from "@/lib/local";
import { Atom } from "./art";
import { localStreak, useCountdown } from "./DailyResult";
import s from "@/app/home.module.css";

/** Home hero: today's numbered bite, or this browser's grid and the countdown once it's played. */
export function DailyHero({ number }: { number: number | null }) {
  const [scores, setScores] = useState<number[] | null>(null);
  const [streak, setStreak] = useState(0);
  const next = useCountdown();
  useEffect(() => {
    if (number) { try { setScores(JSON.parse(store.get(`db_daily_${number}`) ?? "null")?.scores ?? null); } catch { /* ignore */ } }
    setStreak(localStreak().current);
  }, [number]);

  return (
    <section className={s.hero} aria-labelledby="today">
      <div className={s.heroText}>
        <p className={s.heroKick}>{number ? `Data Bites #${number}` : "Daily bite"}{streak > 0 ? <span className={s.streak}>🔥 {streak}</span> : null}</p>
        <h1 id="today">{scores ? <>Done for<br />today.</> : <>Small bites.<br />Big brain energy.</>}</h1>
        {scores ? (
          <p className={s.heroSub}><span className={s.heroGrid}>{scores.map(scoreEmoji).join("")}</span> {totalScore(scores)}/100 · next in <b>{next}</b></p>
        ) : (
          <p className={s.heroSub}>5 questions · 90 seconds · same for all</p>
        )}
        <Link href="/daily" className={`btn ${scores ? "cream" : ""} ${s.heroBtn}`}>{scores ? "See my result →" : `Play today’s bite →`}</Link>
      </div>
      <Atom line="#12302F" className={s.atom} />
    </section>
  );
}

/** Small "done / in progress" mark on a pack card. */
export function PackMark({ topicId }: { topicId: string }) {
  const [b, setB] = useState<{ pct: number; score: number | null } | null>(null);
  useEffect(() => { try { setB(JSON.parse(store.get(`db_bite_${topicId}`) ?? "null")); } catch { /* ignore */ } }, [topicId]);
  if (!b || !b.pct) return null;
  return <span className={s.mark}>{b.pct === 100 ? `✓ ${b.score ?? ""}` : `${b.pct}%`}</span>;
}
