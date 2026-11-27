"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CITIES } from "@/lib/content";
import { SITE_URL, store } from "@/lib/local";
import { TIERS, scoreColour, scoreEmoji, tierOf, totalScore } from "@/lib/scoring";
import { browserClient } from "@/lib/supabase";
import type { ChallengeInfo, Pack, Scored, Topic } from "@/lib/types";
import { Medal } from "./Medal";
import type { SubmitState } from "./Play";
import s from "./result.module.css";

type Standing = { rank: number | null; players: number; city: string | null; city_rank: number | null; percentile: number | null };

const R = 80, C = 2 * Math.PI * R, ARC = C * 0.75;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Result({ topic, pack, pts, submit, challenge }: { topic: Topic; pack: Pack; pts: Scored[]; submit: SubmitState; challenge: ChallengeInfo | null }) {
  const scores = pts.map((x) => x.p);
  const local = totalScore(scores);
  const result = submit.status === "done" ? submit.result : null;
  const total = result?.score ?? local;
  const ti = tierOf(total), tr = TIERS[ti], nx = TIERS[ti + 1];
  const perfect = scores.filter((p) => p >= 95).length;
  const best = scores.reduce((acc, p) => { const run = p >= 90 ? acc.run + 1 : 0; return { run, best: Math.max(acc.best, run) }; }, { run: 0, best: 0 }).best;

  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [prevRank, setPrevRank] = useState<number | null>(null);
  const [copyMsg, setCopyMsg] = useState("");
  const [shown, setShown] = useState(0);
  const arcRef = useRef<SVGCircleElement>(null);

  useEffect(() => { setName(store.get("db_name") ?? ""); setCity(store.get("db_city") ?? ""); }, []);

  // Dial sweep, count-up, confetti scaled to the medal.
  useEffect(() => {
    if (reducedMotion()) { setShown(total); if (arcRef.current) arcRef.current.style.strokeDasharray = `${(ARC * total) / 100} ${C}`; return; }
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => {
      if (arcRef.current) arcRef.current.style.strokeDasharray = `${(ARC * total) / 100} ${C}`;
    }));
    const t0 = performance.now();
    let live = true;
    const step = (n: number) => { const k = Math.min(1, (n - t0) / 1300); setShown(Math.round(total * (1 - Math.pow(1 - k, 3)))); if (k < 1 && live) requestAnimationFrame(step); };
    requestAnimationFrame(step);
    try { navigator.vibrate?.([30, 60, 30]); } catch { /* ignore */ }
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [total]);

  // Once the server has scored the round: standing, rank arrows, challenge link.
  useEffect(() => {
    if (!result) return;
    setStanding({ rank: result.rank_today, players: result.players_today, city: result.city, city_rank: result.city_rank_today, percentile: result.percentile });
    const sb = browserClient();
    sb?.rpc("create_challenge", { p_attempt_id: result.attempt_id, p_name: store.get("db_name") || null })
      .then(({ data }) => data && setChallengeId(data as string));
  }, [result]);

  // ▲/▼ compared with the rank this browser saw last time for this topic.
  const shownRank = standing ? (standing.city && standing.city_rank ? standing.city_rank : standing.rank) : null;
  const rankKey = `db_rank_${topic.id}_${standing?.city && standing.city_rank ? standing.city : "all"}`;
  useEffect(() => {
    if (shownRank == null) return;
    const prev = Number(store.get(rankKey));
    setPrevRank(Number.isFinite(prev) && prev > 0 ? prev : null);
    store.set(rankKey, String(shownRank));
  }, [shownRank, rankKey]);

  // Save nickname and city (debounced) and keep the challenge card's name in step.
  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) { firstSave.current = false; return; }
    const t = setTimeout(async () => {
      const nick = name.trim();
      store.set("db_name", nick || null);
      store.set("db_city", city || null);
      const sb = browserClient();
      if (!sb || !result) return;
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return;
      await sb.from("players").update({ nickname: nick || null, city: city || null }).eq("id", u.user.id);
      const [{ data: st }, { data: cid }] = await Promise.all([
        sb.rpc("my_standing", { p_topic: topic.id, p_window: "today" }),
        sb.rpc("create_challenge", { p_attempt_id: result.attempt_id, p_name: nick || null }),
      ]);
      if (st) setStanding((prev) => ({ ...(prev as Standing), ...(st as Standing) }));
      if (cid) setChallengeId(cid as string);
    }, 600);
    return () => clearTimeout(t);
  }, [name, city, result, topic.id]);

  useEffect(() => {
    if (reducedMotion()) return;
    const box = document.createElement("div");
    box.className = s.confetti;
    box.setAttribute("aria-hidden", "true");
    const cs = ["#1E4A4F", "#E8673A", "#E9B44C", "#9CC3AE", "#FBF3E0"];
    const n = [25, 50, 90, 140][ti];
    const t = setTimeout(() => {
      box.innerHTML = Array.from({ length: n }, () =>
        `<i style="left:${Math.random() * 100}%;background:${cs[Math.floor(Math.random() * cs.length)]};animation-delay:${(Math.random() * 0.6).toFixed(2)}s;animation-duration:${(1.4 + Math.random()).toFixed(2)}s"></i>`).join("");
      document.body.appendChild(box);
    }, 900);
    const t2 = setTimeout(() => box.remove(), 4200);
    return () => { clearTimeout(t); clearTimeout(t2); box.remove(); };
  }, [ti]);

  const link = challengeId ? `${SITE_URL}/c/${challengeId}` : `${SITE_URL}/play/${topic.id}`;
  const shareText = useMemo(
    () => `Data Bites · ${topic.name}\n${scores.map(scoreEmoji).join("")} ${total}/100 · ${tr.name}\nCan you beat ${name || "me"}? ${link}`,
    [topic.name, scores, total, tr.name, name, link],
  );

  async function copy() {
    try { await navigator.clipboard.writeText(shareText); setCopyMsg("Copied. Paste it in any chat."); }
    catch { setCopyMsg(shareText); }
  }

  const move = prevRank && shownRank ? prevRank - shownRank : 0;
  const where = standing?.city && standing.city_rank ? `in ${standing.city} today` : "today";

  return (
    <>
      <div className="top">
        <Link className="x" href="/" aria-label="Back to topics">←</Link>
        <span className="small">{topic.name}</span>
        <span style={{ width: 40 }} />
      </div>

      {result?.challenge && (
        <div className={s.vs} style={{ background: result.challenge.winner === "receiver" ? "var(--good)" : result.challenge.winner === "draw" ? "var(--mid)" : "var(--bad)" }}>
          {result.challenge.winner === "receiver" ? `You beat ${result.challenge.sender_name}! ${total} vs ${result.challenge.sender_score}`
            : result.challenge.winner === "draw" ? `Dead heat with ${result.challenge.sender_name}: ${total} each`
            : `${result.challenge.sender_name} wins this one, ${result.challenge.sender_score} vs ${total}`}
        </div>
      )}

      <div className={s.rb}>
        <div className={`${s.b} ${s.full} ${s.hero}`}>
          <div className={s.dwrap}>
            <svg className={s.dial} viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r={R} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${ARC} ${C}`} transform="rotate(135 100 100)" />
              <circle ref={arcRef} cx="100" cy="100" r={R} fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeDasharray={`0 ${C}`} transform="rotate(135 100 100)" style={{ transition: "stroke-dasharray 1.3s cubic-bezier(.2,.8,.2,1)" }} />
            </svg>
            <div className={s.dn}><b aria-label={`${total} out of 100`}>{shown}</b><span>out of 100</span></div>
          </div>
          <div className={s.tier}>{tr.name}</div>
        </div>

        <div className={`${s.b} ${s.center} ${s.medal}`}><Medal tier={ti} id="a" /><span className="k">{tr.note.toUpperCase()} MEDAL</span></div>
        <div className={s.b}><span className="k">NEXT MEDAL</span><span className="big">{nx ? nx.min - total : 0}</span><span className="small">{nx ? `points to ${nx.name}` : "You’re at the top"}</span></div>

        <div className={`${s.b} ${s.full} ${s.standing}`} aria-live="polite">
          <span className="k">LIVE RANK</span>
          {submit.status === "saving" || (submit.status === "done" && !standing) ? (
            <><div className={s.skel} /><span className="small">Checking where you stand…</span></>
          ) : submit.status === "offline" ? (
            <span className="small">Live rankings switch on when the game is connected to its database.</span>
          ) : submit.status === "error" ? (
            <span className="small">We couldn’t save this round ({submit.message}). Your score above still stands.</span>
          ) : standing && shownRank ? (
            <>
              <span className={s.rank}>
                #{shownRank} {where}
                {move > 0 && <span className={s.up}>▲{move}</span>}
                {move < 0 && <span className={s.down}>▼{-move}</span>}
              </span>
              {!result?.is_first && <span className="small">Practice round: only your first try at this pack counts for the rankings.</span>}
              {standing.percentile != null ? (
                <>
                  <span className="small">You beat <b style={{ color: "var(--ink)", fontWeight: 800 }}>{standing.percentile}%</b> of players on {topic.name}.</span>
                  <div className={s.pctBar}><i style={{ width: `${standing.percentile}%` }} /></div>
                </>
              ) : <span className="small">You’re the first to play this topic. Share it and see who beats you.</span>}
            </>
          ) : <span className="small">Your ranking will show once your first round is saved.</span>}
        </div>

        <div className={`${s.b} ${s.full}`}>
          <span className="k">WHERE YOU STAND</span>
          <div className={s.ladder}>{TIERS.map((x, k) => <i key={x.name} className={`${k <= ti ? s.on : ""} ${k === ti ? s.me : ""}`} style={{ height: 34 + k * 19 }}>{k === ti ? "YOU" : ""}</i>)}</div>
          <div className={s.lnames}>{TIERS.map((x) => <span key={x.name}>{x.name}<br />{x.min}+</span>)}</div>
        </div>

        <div className={`${s.b} ${s.full}`}>
          <span className="k">QUESTION BY QUESTION · OUT OF 100</span>
          <div className={s.qs}>{scores.map((p, k) => <div key={k} style={{ background: scoreColour(p) }}><small>Q{k + 1}</small>{p}</div>)}</div>
        </div>
        <div className={s.b}><span className="k">PERFECT ANSWERS</span><span className="big">{perfect}</span></div>
        <div className={s.b}><span className="k">BEST STREAK</span><span className="big">{best}</span></div>
      </div>

      <h2>Your challenge card</h2>
      <div className={s.poster}>
        <span className={s.posterK}>DATA BITES · {topic.name.toUpperCase()}</span>
        <div className={s.grid5}>{scores.map((p, k) => <i key={k} style={{ background: scoreColour(p) }} />)}</div>
        <div className={s.posterRow}><div className={s.ps}>{total}<small>/100</small></div><div><Medal tier={ti} id="b" /></div></div>
        <div className={s.pc}>Can you beat {name || "me"}?</div>
      </div>
      <label className="f">Your name on the card
        <input type="text" maxLength={24} value={name} placeholder="e.g. Bharath" onChange={(e) => setName(e.target.value.replace(/\s+/g, " ").trimStart())} />
      </label>
      <label className="f">Your city, for city rankings (optional)
        <select value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">Prefer not to say</option>
          {CITIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Challenge a friend on WhatsApp</a>
      <div className="row">
        <button className="btn ghost" onClick={copy}>Copy</button>
        <Link className="btn ghost" href={`/leaderboard/${topic.id}`}>Leaderboard</Link>
      </div>
      <Link className="btn ghost" href="/">New topic</Link>
      <p className="small" role="status">{copyMsg}</p>
      <p className="small">Your friend gets these exact {pack.questions.length} questions.</p>
    </>
  );
}
