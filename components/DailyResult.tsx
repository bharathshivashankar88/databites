"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { biteDay, countdown, msToNextBite, seasonName, seasonOf } from "@/lib/daily";
import { siteOrigin, store } from "@/lib/local";
import { TIERS, scoreEmoji, tierOf, totalScore } from "@/lib/scoring";
import { browserClient, ensurePlayer, hasSupabase } from "@/lib/supabase";
import type { DailyStanding, Pack, SquadInfo } from "@/lib/types";
import { LinkIcon, WhatsAppIcon } from "./art";
import type { SubmitState } from "./Play";
import s from "./daily.module.css";

type LocalStreak = { current: number; best: number; last: string | null };

const readStreak = (): LocalStreak => {
  try { return { current: 0, best: 0, last: null, ...JSON.parse(store.get("db_streak") ?? "{}") }; } catch { return { current: 0, best: 0, last: null }; }
};
const yesterday = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/** This browser's streak, alive only if the last bite played was today's or yesterday's. */
export function localStreak(): LocalStreak {
  const st = readStreak();
  const today = biteDay();
  return st.last === today || st.last === yesterday(today) ? st : { ...st, current: 0 };
}

/** Called when the last question of a daily bite is answered: remember it and grow the streak. */
export function finishDaily(n: number, scores: number[]) {
  store.set(`db_daily_${n}`, JSON.stringify({ scores, at: Date.now() }));
  const today = biteDay();
  const st = readStreak();
  if (st.last === today) return;
  const current = st.last === yesterday(today) ? st.current + 1 : 1;
  store.set("db_streak", JSON.stringify({ current, best: Math.max(st.best, current), last: today }));
}

/** Scores if this player already played bite n (this browser first, then the server). */
export async function playedDaily(packId: string, n: number): Promise<number[] | null> {
  try {
    const local = JSON.parse(store.get(`db_daily_${n}`) ?? "null");
    if (local?.scores?.length) return local.scores;
  } catch { /* ignore */ }
  const sb = browserClient();
  if (!sb) return null;
  const { data: sess } = await sb.auth.getSession();
  if (!sess.session) return null;
  const { data } = await sb.from("attempts").select("per_question").eq("pack_id", packId).eq("is_first", true).limit(1);
  const per = data?.[0]?.per_question as number[] | undefined;
  if (per?.length) { store.set(`db_daily_${n}`, JSON.stringify({ scores: per, at: Date.now() })); return per; }
  return null;
}

export function useCountdown() {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(msToNextBite());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return ms === null ? "--:--:--" : countdown(ms);
}

export function shareGrid(n: number, scores: number[], total: number, beat: number | null, streak: number) {
  const bits = [`${total}/100`, beat != null ? `beat ${beat}%` : null, streak > 1 ? `🔥${streak}` : null].filter(Boolean).join(" · ");
  return `Data Bites #${n} ${scores.map(scoreEmoji).join("")}\n${bits}\n${siteOrigin()}/daily`;
}

export function DailyResult({ pack, daily, scores, submit }: { pack: Pack; daily: { number: number; date: string }; scores: number[]; submit: SubmitState }) {
  const result = submit.status === "done" ? submit.result : null;
  const total = result?.score ?? totalScore(scores);
  const tr = TIERS[tierOf(total)];
  const [standing, setStanding] = useState<DailyStanding | null>(null);
  const [view, setView] = useState<"result" | "squads">("result");
  const [copyMsg, setCopyMsg] = useState("");
  const next = useCountdown();
  const [streak, setStreak] = useState<{ current: number; best: number }>({ current: 0, best: 0 });

  useEffect(() => { const st = localStreak(); setStreak({ current: st.current, best: st.best }); }, []);
  useEffect(() => { if (result?.streak) setStreak(result.streak); }, [result]);

  // Standing, rating and today's spread, once the round is saved (or straight away on a return visit).
  useEffect(() => {
    if (!hasSupabase || submit.status === "saving") return;
    const sb = browserClient();
    let live = true;
    (async () => {
      const { data: sess } = await sb!.auth.getSession();
      if (!sess.session) return;
      const { data } = await sb!.rpc("daily_standing", { p_pack: pack.id });
      if (live && data) {
        const st = data as DailyStanding;
        setStanding(st);
        if (st.streak_current || st.streak_best) setStreak({ current: st.streak_current, best: st.streak_best });
      }
    })();
    return () => { live = false; };
  }, [submit.status, pack.id]);

  const beat = standing?.percentile ?? result?.percentile ?? null;
  const share = useMemo(() => shareGrid(daily.number, scores, total, beat, streak.current), [daily.number, scores, total, beat, streak.current]);
  const dateLabel = daily.date ? new Date(`${daily.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "";

  async function copy() {
    try { await navigator.clipboard.writeText(share); setCopyMsg("Copied"); }
    catch { setCopyMsg(share); }
  }

  if (view === "squads") return <Squads onBack={() => setView("result")} />;

  const dist = standing?.dist ?? null;
  const maxBar = dist ? Math.max(1, ...dist) : 1;
  const myBucket = Math.min(9, Math.floor(total / 10));

  return (
    <div className={s.wrap}>
      <div className={s.cols}>
        <div className={s.colA}>
          <p className={s.kicker}><span>Data Bites #{daily.number}{dateLabel ? ` · ${dateLabel}` : ""}</span><span className={s.done}>Done for today ✓</span></p>
          <div className={`paper ${s.gridCard}`}>
            <div className={s.grid} aria-label={`Your five answers: ${scores.join(", ")} points`}>
              {scores.map((p, k) => (
                <span key={k} className={`${s.sq} ${p >= 90 ? s.g : p >= 50 ? s.m : s.b}`}><small>Q{k + 1}</small>{p}</span>
              ))}
            </div>
            <div className={s.scoreRow}>
              <span className={s.big}>{total}<small>/100</small></span>
              <span className={s.tier}>{tr.note}{beat != null ? <><br /><b>Beat {beat}%</b> today</> : null}</span>
            </div>
          </div>
          <div className={s.stats}>
            <div className={s.stat}><b>🔥 {streak.current}</b><span>{streak.best > 1 ? `streak · best ${streak.best}` : "day streak"}</span></div>
            <div className={s.stat}>
              <b>{standing?.rank ? `#${standing.rank}` : "–"}</b>
              <span>{standing?.players ? `of ${standing.players} today` : hasSupabase ? "rank today" : "rank goes live online"}</span>
            </div>
            <div className={s.stat}>
              <b>{standing?.rating ?? "–"}</b>
              <span>{standing?.rating && standing.rating_bites >= 3 ? (standing.top_pct ? `rating · top ${standing.top_pct}%` : "rating") : "rated after 3 bites"}</span>
            </div>
          </div>
        </div>
        <div className={s.colB}>
          {dist && dist.some((x) => x > 0) && (
            <div className={s.hist} aria-label="How everyone scored today">
              {dist.map((c, k) => (
                <span key={k} className={k === myBucket ? s.me : ""} style={{ height: `${Math.max(6, (100 * c) / maxBar)}%` }} title={`${k * 10}-${k === 9 ? 100 : k * 10 + 9}: ${c}`} />
              ))}
              <em>0</em><em>100</em>
            </div>
          )}
          <p className={s.next}>Next bite in <b>{next}</b></p>
          <a className="btn mint spread" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon width={28} height={28} /> Share your grid <span className="chev">›</span>
          </a>
          <div className={s.pair}>
            <button className="btn cream" onClick={copy}><LinkIcon width={22} height={22} /> {copyMsg === "Copied" ? "Copied ✓" : "Copy grid"}</button>
            <button className="btn cream" onClick={() => setView("squads")}>👥 Squads</button>
          </div>
          {copyMsg && copyMsg !== "Copied" && <pre className={s.fallback}>{copyMsg}</pre>}
          <div className={s.links}>
            <Link href="/leaderboard">Leaderboards</Link>
            <Link href="/#packs">Category packs</Link>
          </div>
          {standing?.season_rank ? <p className={s.season}>{seasonName(seasonOf(biteDay()))} season: #{standing.season_rank}</p> : null}
        </div>
      </div>
    </div>
  );
}

/** Squads: start one, see today's round for each, and share the invite link. */
function Squads({ onBack }: { onBack: () => void }) {
  const [list, setList] = useState<SquadInfo[] | null>(null);
  const [name, setName] = useState("");
  const [nick, setNick] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function load() {
    const sb = browserClient();
    if (!sb) { setList([]); return; }
    const { data: sess } = await sb.auth.getSession();
    if (!sess.session) { setList([]); return; }
    const { data } = await sb.rpc("my_squads");
    setList((data as SquadInfo[]) ?? []);
  }
  useEffect(() => { setNick(store.get("db_name") ?? ""); load(); }, []);

  async function create() {
    const sb = browserClient();
    if (!sb || !name.trim()) return;
    setBusy(true); setErr("");
    try {
      await ensurePlayer();
      if (nick.trim()) {
        store.set("db_name", nick.trim());
        const { data: u } = await sb.auth.getUser();
        if (u.user) await sb.from("players").upsert({ id: u.user.id, nickname: nick.trim() });
      }
      const { error } = await sb.rpc("create_squad", { p_name: name.trim() });
      if (error) throw error;
      setName("");
      await load();
    } catch (e: any) { setErr(e?.message ?? "Could not start the squad"); }
    setBusy(false);
  }

  const invite = (sq: SquadInfo) =>
    `https://wa.me/?text=${encodeURIComponent(`Join my Data Bites squad “${sq.name}”: same 5 questions every day, squad scores live.\n${siteOrigin()}/s/${sq.code}`)}`;

  return (
    <div className={s.wrap}>
      <div className={s.squadHead}>
        <button className={s.back} onClick={onBack}>← My score</button>
        <h1>Squads</h1>
      </div>
      <p className={s.hint}>Play with your WhatsApp group. Today’s bite is the squad round; the squad score is everyone’s average.</p>
      {!hasSupabase ? <p className={`paper ${s.note}`}>Squads switch on when the game is connected to its database.</p> : (
        <>
          <div className={s.squadList}>
            {list === null ? <p className={s.hint}>Loading…</p> : list.length === 0 ? null : list.map((sq) => (
              <div key={sq.code} className={`paper ${s.squad}`}>
                <Link href={`/s/${sq.code}`} className={s.squadName}>{sq.name}</Link>
                <span className={s.squadMeta}>{sq.played} of {sq.members} played{sq.avg != null ? ` · avg ${sq.avg}` : ""}</span>
                <a className={s.invite} href={invite(sq)} target="_blank" rel="noopener noreferrer" aria-label={`Invite to ${sq.name} on WhatsApp`}><WhatsAppIcon width={22} height={22} /></a>
              </div>
            ))}
          </div>
          <div className={`paper ${s.create}`}>
            <input type="text" maxLength={24} placeholder="Your nickname" aria-label="Your nickname" value={nick} onChange={(e) => setNick(e.target.value)} />
            <input type="text" maxLength={32} placeholder="Squad name, e.g. Analytics Ninjas" aria-label="Squad name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn" onClick={create} disabled={busy || !name.trim()} aria-disabled={busy || !name.trim()}>Start a squad</button>
            {err && <p className={s.err}>{err}</p>}
          </div>
        </>
      )}
      <Link href="/leaderboard?tab=squads" className={s.linkOne}>Squad leaderboard →</Link>
    </div>
  );
}
