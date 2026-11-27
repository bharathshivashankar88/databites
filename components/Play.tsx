"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { browserClient, ensurePlayer, hasSupabase } from "@/lib/supabase";
import { choicesOf, correctIndex, formatSlider, scoreAnswer, scoreClass, scoreColour } from "@/lib/scoring";
import type { ChallengeInfo, ChoiceOptions, Pack, PlayerAnswer, Question, RankOptions, Scored, SliderOptions, SubmitResult, Topic } from "@/lib/types";
import { Result } from "./Result";
import s from "./play.module.css";

export type SubmitState =
  | { status: "saving" }
  | { status: "done"; result: SubmitResult }
  | { status: "offline" }
  | { status: "error"; message: string };

const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
const startOf = (q?: Question) => (q?.format === "slider" ? (q.options as SliderOptions).start ?? 0 : 0);
const pct = (o: SliderOptions, v: number) => ((v - o.min) / (o.max - o.min)) * 100;

export function Play({ topic, pack, challenge }: { topic: Topic; pack: Pack; challenge?: ChallengeInfo | null }) {
  const router = useRouter();
  const qs = pack.questions;
  const [i, setI] = useState(0);
  const [pts, setPts] = useState<Scored[]>([]);
  const [answers, setAnswers] = useState<PlayerAnswer[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [guess, setGuess] = useState(() => startOf(qs[0]));
  const [rank, setRank] = useState<string[]>([]);
  const [answered, setAnswered] = useState(false);
  const [view, setView] = useState<"q" | "result">("q");
  const [submit, setSubmit] = useState<SubmitState>({ status: hasSupabase ? "saving" : "offline" });

  const q = qs[i];

  useEffect(() => { window.scrollTo(0, 0); }, [i, view]);

  async function save(all: PlayerAnswer[]) {
    const sb = browserClient();
    if (!sb) return setSubmit({ status: "offline" });
    try {
      await ensurePlayer();
      const { data, error } = await sb.rpc("submit_attempt", { p_pack_id: pack.id, p_answers: all, p_challenge_id: challenge?.id ?? null });
      if (error) throw error;
      setSubmit({ status: "done", result: data as SubmitResult });
    } catch (e: any) {
      setSubmit({ status: "error", message: e?.message ?? "Could not save your score" });
    }
  }

  function lock() {
    const given: PlayerAnswer = q.format === "slider" ? guess : q.format === "rank" ? rank : (pick as number);
    const sc = scoreAnswer(q, given);
    const nextAnswers = [...answers, given];
    setAnswers(nextAnswers);
    setPts((p) => [...p, sc]);
    setAnswered(true);
    buzz(sc.p >= 90 ? [20, 40, 20] : 30);
    if (nextAnswers.length === qs.length) save(nextAnswers);
  }

  function next() {
    if (i === qs.length - 1) setView("result");
    else {
      setPick(null); setRank([]); setAnswered(false); setGuess(startOf(qs[i + 1]));
      setI(i + 1);
    }
  }

  if (view === "result") {
    return <Result topic={topic} pack={pack} pts={pts} submit={submit} challenge={challenge ?? null} />;
  }

  const ready = q.format === "slider" || (q.format === "rank" ? rank.length === (q.options as RankOptions).items.length : pick !== null);
  const last = pts[pts.length - 1];

  return (
    <>
      <div className="top">
        <button className="x" aria-label="Leave quiz" onClick={() => router.push("/")}>✕</button>
        <div className={s.pills} aria-label={`Question ${i + 1} of ${qs.length}`}>
          {qs.map((_, k) => {
            const p = pts[k];
            return <i key={k} className={p ? s[scoreClass(p.p)] : k === i ? s.now : ""} />;
          })}
        </div>
        <span className="small">{i + 1}/{qs.length}</span>
      </div>

      {challenge && i === 0 && !answered && (
        <div className={s.banner}><b>{challenge.sender_name}</b> scored <b>{challenge.sender_score}/100</b> on these exact five questions. Your turn.</div>
      )}

      <div className={s.qcard}>
        <span className={s.qk}>{topic.name} · Q{i + 1}</span>
        <h2>{q.question_text}</h2>
        {q.format === "code" && (
          <>
            <span className={s.lang}>{(q.options as ChoiceOptions).lang}</span>
            <pre>{(q.options as ChoiceOptions).code}</pre>
          </>
        )}
      </div>

      <div className={s.answer}>
        {q.format === "slider" ? (
          <SliderAnswer q={q} guess={guess} setGuess={setGuess} done={answered} last={last} />
        ) : q.format === "rank" ? (
          <RankAnswer q={q} rank={rank} setRank={setRank} done={answered} />
        ) : (
          <ChoiceAnswer q={q} pick={pick} setPick={setPick} done={answered} />
        )}
      </div>

      {answered ? (
        <>
          <div className={s.sheet} role="status">
            <div className={s.hd} style={{ background: scoreColour(last.p) }}>
              <span className={s.vd}>{last.label}</span>
              <span className={s.sc}>{last.p}<small> / 100</small></span>
            </div>
            <div className={s.meterWrap} style={{ background: scoreColour(last.p) }}>
              <div className={s.meter}><i style={{ width: `${last.p}%` }} /></div>
            </div>
            <div className={s.bd}>
              <div>{q.explanation}</div>
              {q.source && (
                <div className="small">
                  Source: {q.source.url ? <a href={q.source.url} target="_blank" rel="noopener noreferrer">{q.source.source_name}</a> : q.source.source_name}
                </div>
              )}
            </div>
          </div>
          <button className="btn" onClick={next} autoFocus>{i === qs.length - 1 ? "See my medal" : "Next question"}</button>
        </>
      ) : (
        <button className="btn" onClick={lock} aria-disabled={!ready} disabled={!ready}>Lock it in</button>
      )}
    </>
  );
}

function SliderAnswer({ q, guess, setGuess, done, last }: { q: Question; guess: number; setGuess: (n: number) => void; done: boolean; last?: Scored }) {
  const o = q.options as SliderOptions;
  const fmt = (v: number) => formatSlider(o, v);
  if (done && last) {
    const truth = Number(q.answer.value);
    const g = pct(o, guess), a = pct(o, truth), lo = Math.min(g, a), hi = Math.max(g, a);
    const clampLabel = (x: number) => Math.min(82, Math.max(18, x));
    // When the two dots nearly overlap, lift the answer and drop your guess so both stay visible.
    const close = Math.abs(g - a) < 6;
    return (
      <div className={s.track} aria-label={`You guessed ${fmt(guess)}. The answer is ${fmt(truth)}.`} role="img">
        <div className={s.ln} />
        <div className={s.gap} style={{ left: `${lo}%`, width: `${hi - lo}%`, background: scoreColour(last.p) }} />
        <div className={s.dot} style={{ left: `${g}%`, background: "var(--card)", top: close ? 44 : undefined }} />
        <div className={s.dot} style={{ left: `${a}%`, background: "var(--tc)", top: close ? 18 : undefined }} />
        <div className={s.lb} style={{ top: close ? -6 : 0, left: `${clampLabel(a)}%` }}>Answer {fmt(truth)}</div>
        <div className={s.lb} style={{ top: close ? 70 : 62, left: `${clampLabel(g)}%`, color: "var(--mute)" }}>You {fmt(guess)}</div>
      </div>
    );
  }
  const p = pct(o, guess);
  return (
    <>
      <div className={s.sl}>
        <div className={s.bubble} style={{ left: `calc(${p}% + ${(0.5 - p / 100) * 40}px)` }}>{fmt(guess)}</div>
        <input
          className={s.range} type="range" aria-label="Your guess" aria-valuetext={fmt(guess)}
          min={o.min} max={o.max} step={o.step} value={guess}
          style={{ ["--p" as string]: `${p}%` }}
          onChange={(e) => setGuess(+e.target.value)}
        />
      </div>
      <div className={s.ends}><span>{fmt(o.min)}</span><span>Drag to guess</span><span>{fmt(o.max)}</span></div>
    </>
  );
}

function ChoiceAnswer({ q, pick, setPick, done }: { q: Question; pick: number | null; setPick: (n: number) => void; done: boolean }) {
  const opts = choicesOf(q);
  const right = correctIndex(q);
  return (
    <div className={`${s.opts} ${opts.length === 2 ? s.two : ""}`}>
      {opts.map((o, k) => {
        const cls = done ? (k === right ? s.right : k === pick ? s.wrong : "") : k === pick ? s.sel : "";
        return (
          <button key={k} className={`${s.opt} ${cls}`} disabled={done} aria-pressed={k === pick}
            onClick={() => { setPick(k); buzz(10); }}>
            {opts.length > 2 && <span className={s.n}>{"ABCD"[k]}</span>}
            {o}
          </button>
        );
      })}
    </div>
  );
}

function RankAnswer({ q, rank, setRank, done }: { q: Question; rank: string[]; setRank: (r: string[]) => void; done: boolean }) {
  const items = (q.options as RankOptions).items;
  const order = q.answer.order ?? [];
  return (
    <>
      <p className="small">Tap them in order, highest first. Tap again to undo.</p>
      <div className={s.opts}>
        {items.map((it) => {
          const pos = rank.indexOf(it);
          const cls = done ? (order.indexOf(it) === pos ? s.right : s.wrong) : pos > -1 ? s.sel : "";
          return (
            <button key={it} className={`${s.opt} ${cls}`} disabled={done} aria-pressed={pos > -1}
              onClick={() => { setRank(pos > -1 ? rank.filter((x) => x !== it) : [...rank, it]); buzz(10); }}>
              <span className={s.n}>{pos > -1 ? pos + 1 : ""}</span>
              {it}
              {done && <span className={`small ${s.actual}`}>actual #{order.indexOf(it) + 1}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
