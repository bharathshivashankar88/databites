"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CITIES } from "@/lib/content";
import { siteOrigin, store } from "@/lib/local";
import { TIERS, scoreEmoji, tierOf, totalScore } from "@/lib/scoring";
import { browserClient } from "@/lib/supabase";
import type { ChallengeInfo, Pack, Scored, Topic } from "@/lib/types";
import { Atom, Gauge, LinkIcon, Rocket, Swoosh, TopicArt, WhatsAppIcon } from "./art";
import { saveBite, type NextTopic, type SubmitState } from "./Play";
import s from "./result.module.css";

type Standing = { rank: number | null; players: number; city: string | null; city_rank: number | null; percentile: number | null };

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Result({ topic, pack, pts, submit, challenge, nextTopics = [] }: { topic: Topic; pack: Pack; pts: Scored[]; submit: SubmitState; challenge: ChallengeInfo | null; nextTopics?: NextTopic[] }) {
  const scores = pts.map((x) => x.p);
  const local = totalScore(scores);
  const result = submit.status === "done" ? submit.result : null;
  const total = result?.score ?? local;
  const ti = tierOf(total), tr = TIERS[ti];

  const [view, setView] = useState<"result" | "challenge">("result");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [prevRank, setPrevRank] = useState<number | null>(null);
  const [copyMsg, setCopyMsg] = useState("");
  const [shown, setShown] = useState(0);

  useEffect(() => { setName(store.get("db_name") ?? ""); setCity(store.get("db_city") ?? ""); }, []);
  useEffect(() => { saveBite(topic.id, 100, total); }, [topic.id, total]);

  // Suggest the next topic this browser hasn't finished yet.
  const [upNext, setUpNext] = useState<NextTopic | null>(null);
  useEffect(() => {
    const others = nextTopics.filter((t) => t.id !== topic.id);
    const unfinished = others.find((t) => { try { return JSON.parse(store.get(`db_bite_${t.id}`) ?? "null")?.pct !== 100; } catch { return true; } });
    setUpNext(unfinished ?? others[0] ?? null);
  }, [nextTopics, topic.id]);
  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  // Needle sweep and count-up.
  useEffect(() => {
    if (reducedMotion()) { setShown(total); return; }
    const t0 = performance.now();
    let live = true;
    const step = (n: number) => { const k = Math.min(1, (n - t0) / 1300); setShown(Math.round(total * (1 - Math.pow(1 - k, 3)))); if (k < 1 && live) requestAnimationFrame(step); };
    requestAnimationFrame(step);
    try { navigator.vibrate?.([30, 60, 30]); } catch { /* ignore */ }
    return () => { live = false; };
  }, [total]);

  // Once the server has scored the round: standing and the challenge link.
  useEffect(() => {
    if (!result) return;
    setStanding({ rank: result.rank_today, players: result.players_today, city: result.city, city_rank: result.city_rank_today, percentile: result.percentile });
    browserClient()?.rpc("create_challenge", { p_attempt_id: result.attempt_id, p_name: store.get("db_name") || null })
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

  // Confetti, scaled to the medal.
  useEffect(() => {
    if (reducedMotion()) return;
    const box = document.createElement("div");
    box.className = s.confetti;
    box.setAttribute("aria-hidden", "true");
    const cs = ["#E8673A", "#9FD8B2", "#F3E6C8", "#E9B44C"];
    const n = [20, 45, 80, 130][ti];
    const t = setTimeout(() => {
      box.innerHTML = Array.from({ length: n }, () =>
        `<i style="left:${Math.random() * 100}%;background:${cs[Math.floor(Math.random() * cs.length)]};animation-delay:${(Math.random() * 0.6).toFixed(2)}s;animation-duration:${(1.4 + Math.random()).toFixed(2)}s"></i>`).join("");
      document.body.appendChild(box);
    }, 900);
    const t2 = setTimeout(() => box.remove(), 4200);
    return () => { clearTimeout(t); clearTimeout(t2); box.remove(); };
  }, [ti]);

  const link = challengeId ? `${siteOrigin()}/c/${challengeId}` : `${siteOrigin()}/play/${topic.id}`;
  const shareText = useMemo(
    () => `Data Bites · ${topic.name}\n${scores.map(scoreEmoji).join("")} ${total}/100 · ${tr.note}\nCan you beat ${name.trim() || "me"}? Same five questions: ${link}`,
    [topic.name, scores, total, tr.note, name, link],
  );

  async function copy() {
    try { await navigator.clipboard.writeText(shareText); setCopyMsg("Copied. Paste it in any chat."); }
    catch { setCopyMsg(shareText); }
  }

  const move = prevRank && shownRank ? prevRank - shownRank : 0;
  const where = standing?.city && standing.city_rank ? `in ${standing.city} today` : "today";

  if (view === "challenge") {
    return (
      <div key="challenge" className="slideIn stack">
        <div className={s.cols}>
        <div className={s.colA}>
        <div className="titleBlock">
          <div><h1>Challenge<br />a friend</h1><Swoosh /></div>
          <Atom className="atom" />
        </div>
        <div className={s.fields}>
        <label className="f">
          <span className="sr">Nickname</span>
          <input type="text" maxLength={24} value={name} placeholder="Nickname" aria-label="Nickname (optional)"
            onChange={(e) => setName(e.target.value.replace(/\s+/g, " ").trimStart())} />
        </label>
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="City for city rankings (optional)">
          <option value="">City (optional)</option>
          {CITIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        </div>

        </div>
        <div className={s.colB}>
        <div className={s.card}>
          <TopicArt id={topic.id} className={s.cardArt} />
          <span className={s.cardTitle}>{topic.name}</span>
        </div>
        <div className={s.bigScore}>{total}<small>/100</small></div>
        <div className={`paper ${s.ticks}`}>
          <div className={s.tickRow}>
            {scores.map((p, k) => (
              <span key={k} className={`${s.tick} ${p >= 90 ? s.tGood : p >= 50 ? s.tMid : s.tBad}`} aria-label={`Question ${k + 1}: ${p}`}>
                {p >= 90 ? "✓" : p >= 50 ? "~" : "✗"}
              </span>
            ))}
          </div>
          <span>Same five questions{name.trim() ? `. Can you beat ${name.trim()}?` : ""}</span>
        </div>
        <a className="btn mint spread" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon width={30} height={30} /> Share on WhatsApp <span className="chev">›</span>
        </a>
        <div className={s.pair}>
          <button className="btn cream spread" onClick={copy}><LinkIcon width={28} height={28} /> {copyMsg.startsWith("Copied") ? "Copied ✓" : "Copy link"} <span className="chev">›</span></button>
          <button className="btn outline" onClick={() => setView("result")}>← My score</button>
        </div>
        <p className={`small ${copyMsg && !copyMsg.startsWith("Copied") ? "" : "sr"}`} role="status">{copyMsg}</p>
        <Link className={`btn cream ${s.deskBtn}`} href="/">Play another topic</Link>
        </div>
        </div>
      </div>
    );
  }

  return (
    <div key="result" className="slideIn stack">
      <div className={s.cols}>
      <div className={s.colA}>
      {result?.challenge && (
        <div className={s.vs}>
          {result.challenge.winner === "receiver" ? `You beat ${result.challenge.sender_name}! ${total} vs ${result.challenge.sender_score}`
            : result.challenge.winner === "draw" ? `Dead heat with ${result.challenge.sender_name}: ${total} each`
            : `${result.challenge.sender_name} wins this one, ${result.challenge.sender_score} vs ${total}`}
        </div>
      )}

      <div className={s.hero}>
        <h1 className={s.tier}>{tr.note}</h1>
        <Rocket className={s.rocket} />
        <div className={s.gaugeWrap}>
          <Gauge value={shown} className={s.gauge} />
          <div className={s.gaugeNum} aria-label={`${total} out of 100`}>{shown}<small>/100</small></div>
        </div>
      </div>

      <div className={s.rankPill} aria-live="polite">
        {submit.status === "saving" || (submit.status === "done" && !standing) ? <span className={s.skel}>Checking where you stand…</span>
          : submit.status === "offline" ? <span className={s.note}>Live rank switches on when the game is connected</span>
          : submit.status === "error" ? <span className={s.note}>Couldn’t save this round. Your score still stands.</span>
          : shownRank ? (
            <span>#{shownRank} {where}
              {move > 0 && <span className={s.up}> ▲{move}</span>}
              {move < 0 && <span className={s.down}> ▼{-move}</span>}
            </span>
          ) : <span className={s.note}>Your rank shows after your first round</span>}
      </div>
      {standing && (
        <p className={s.beat}>
          {!result?.is_first ? "Practice round: only your first try counts. " : ""}
          {standing.percentile != null ? <>You beat {standing.percentile}% of players</> : <>You’re the first to play this topic</>}
        </p>
      )}

      <div className={s.complete}>
        <div className={s.bar} role="progressbar" aria-label="Bite completed" aria-valuenow={100} aria-valuemin={0} aria-valuemax={100} />
        <span>100% complete · bite done</span>
      </div>

      </div>
      <div className={s.colB}>
      <div className={`paper ${s.qs}`}>
        {scores.map((p, k) => (
          <div key={k} className={p >= 90 ? s.qHot : s.qCool}><small>Q{k + 1}</small>{p}</div>
        ))}
      </div>

      <div className={s.pair}>
        <button className="btn mint spread" onClick={() => setView("challenge")}>Challenge a friend <span className="chev">›</span></button>
        {/* A full page load so the round starts fresh. */}
        <a className="btn cream spread" href={`/play/${topic.id}`}>Play again <span className="chev">›</span></a>
      </div>
      {upNext && (
        <Link className={s.next} href={`/play/${upNext.id}`}>
          <TopicArt id={upNext.id} />
          <span><small>Up next</small><b>{upNext.name}</b></span>
          <i aria-hidden="true">→</i>
        </Link>
      )}
      <div className="row">
        <Link className={s.textLink} href={`/leaderboard/${topic.id}`}>See the leaderboard</Link>
        <Link className={s.textLink} href="/">All topics</Link>
      </div>
      <p className={s.foot}>Your friend gets these exact {pack.questions.length} questions.</p>
      </div>
    </div>
    </div>
  );
}
