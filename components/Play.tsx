"use client";
import { useEffect, useState } from "react";
import { browserClient, ensurePlayer, hasSupabase } from "@/lib/supabase";
import { choicesOf, correctIndex, formatSlider, scoreAnswer } from "@/lib/scoring";
import type { ChallengeInfo, ChoiceOptions, Pack, PlayerAnswer, Question, RankOptions, Scored, SliderOptions, SubmitResult, Topic } from "@/lib/types";
import { Swoosh, TopicBadgeArt } from "./art";
import { Crumbs } from "./Crumbs";
import { store } from "@/lib/local";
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

export function TopicBand({ topic }: { topic: Topic }) {
  return (
    <div className={s.band}>
      <span className={s.badge}><TopicBadgeArt id={topic.id} /></span>
      <div className={s.bandText}>
        <h2>{topic.name}</h2>
        <Swoosh />
      </div>
    </div>
  );
}

export type NextTopic = { id: string; name: string };

/** Per-topic completion shown on the home cards: % of the bite done, and the score once finished. */
export function saveBite(topicId: string, pct: number, score?: number) {
  store.set(`db_bite_${topicId}`, JSON.stringify({ pct, score: score ?? null, at: Date.now() }));
}

export function Play({ topic, pack, challenge, nextTopics = [] }: { topic: Topic; pack: Pack; challenge?: ChallengeInfo | null; nextTopics?: NextTopic[] }) {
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

  const [resumed, setResumed] = useState(false);
  const q = qs[i];
  const roundKey = `db_round_${challenge?.id ?? pack.id}`;
  const done = pts.length;
  const pct = Math.round((done / qs.length) * 100);

  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [i, view]);

  // Pick up a half-played bite where the player left it.
  useEffect(() => {
    try {
      const saved = JSON.parse(store.get(roundKey) ?? "null");
      if (saved && Array.isArray(saved.answers) && saved.answers.length > 0 && saved.answers.length < qs.length) {
        const n = saved.answers.length;
        setAnswers(saved.answers); setPts(saved.pts); setI(n); setGuess(startOf(qs[n])); setResumed(true);
      }
    } catch { /* ignore */ }
  }, [roundKey, qs]);

  // Remember progress as the player goes.
  useEffect(() => {
    if (view !== "q" || answers.length === 0) return;
    store.set(roundKey, JSON.stringify({ answers, pts }));
    saveBite(topic.id, pct);
  }, [answers, pts, view, roundKey, topic.id, pct]);

  function startOver() {
    store.set(roundKey, null);
    setAnswers([]); setPts([]); setI(0); setPick(null); setRank([]); setAnswered(false); setGuess(startOf(qs[0])); setResumed(false);
  }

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
    if (i === qs.length - 1) {
      store.set(roundKey, null);
      setView("result");
      return;
    }
    setPick(null); setRank([]); setAnswered(false); setGuess(startOf(qs[i + 1]));
    setI(i + 1);
  }

  if (view === "result") {
    return (
      <div className="slideIn stack fill">
        <Crumbs className="deskOnly" next={{ href: `/leaderboard/${topic.id}`, label: "Leaderboard" }} />
        <Result topic={topic} pack={pack} pts={pts} submit={submit} challenge={challenge ?? null} nextTopics={nextTopics} />
      </div>
    );
  }

  const ready = q.format === "slider" || (q.format === "rank" ? rank.length === (q.options as RankOptions).items.length : pick !== null);
  const last = pts[pts.length - 1];

  return (
    <>
      <Crumbs className="deskOnly" next={{ href: `/leaderboard/${topic.id}`, label: "Leaderboard" }} />
      <div className={`fill ${s.quiz}`}>
      <div className={s.colL}>
      <TopicBand topic={topic} />

      <div className={`paper ${s.progress}`}>
        <div className={s.progRow}>
          <span>Question {i + 1} of {qs.length}</span>
          <span className={s.pills} aria-hidden="true">
            {qs.map((_, k) => <i key={k} className={k < done ? s.done : k === i ? s.now : ""} />)}
          </span>
        </div>
        <div className={s.pctRow}>
          <div className={s.bar} role="progressbar" aria-label="Bite completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <i style={{ width: `${pct}%` }} data-zero={pct === 0 ? "" : undefined} />
          </div>
          <span>{pct}% complete</span>
        </div>
      </div>

      {resumed && !answered && (
        <div className={s.resume}>
          <span>Picked up where you left off.</span>
          <button onClick={startOver}>Start over</button>
        </div>
      )}

      {challenge && i === 0 && !answered && (
        <div className={s.banner}><b>{challenge.sender_name}</b> scored <b>{challenge.sender_score}/100</b> on these exact five questions. Your turn.</div>
      )}

      <div key={i} className={`slideIn ${s.qcard} ${answered ? s.qsmall : ""} ${answered && q.format === "slider" ? s.qover : ""} ${answered && q.format === "rank" ? s.qhideM : ""}`}>
        <h2>{q.question_text}</h2>
        {q.format === "code" && (
          <>
            <span className={s.lang}>{(q.options as ChoiceOptions).lang}</span>
            <pre>{(q.options as ChoiceOptions).code}</pre>
          </>
        )}
      </div>

      </div>
      <div className={s.colR}>
      {!(answered && q.format === "slider") && (
        <div className={`paper ${s.panel}`}>
          {q.format === "slider" ? (
            <SliderInput q={q} guess={guess} setGuess={setGuess} />
          ) : q.format === "rank" ? (
            <RankAnswer q={q} rank={rank} setRank={setRank} done={answered} />
          ) : (
            <ChoiceAnswer q={q} pick={pick} setPick={setPick} done={answered} />
          )}
          {!answered && <button className="btn" onClick={lock} aria-disabled={!ready} disabled={!ready}>Lock it in</button>}
        </div>
      )}

      {answered && last && (
        <div className={`paper ${s.sheet} ${q.format === "slider" ? s.overlap : ""}`} role="status">
          <span className={s.handle} aria-hidden="true" />
          <div className={s.verdict}>
            <span className={s.vd}>{last.label}</span>
            <span className={s.sc}>{last.p}/100</span>
          </div>
          <div className={s.meter}><i style={{ width: `${last.p}%` }} /></div>
          {q.format === "slider" && <SliderReveal q={q} guess={guess} />}
          <p className={s.why}>{q.explanation}</p>
          {q.source && (
            <p className={s.src}>
              Source · {q.source.url ? <a href={q.source.url} target="_blank" rel="noopener noreferrer">{q.source.source_name} ↗</a> : q.source.source_name}
            </p>
          )}
          <button className="btn" onClick={next} autoFocus>{i === qs.length - 1 ? "See my score →" : "Next bite →"}</button>
        </div>
      )}
      </div>
      </div>
    </>
  );
}

function SliderInput({ q, guess, setGuess }: { q: Question; guess: number; setGuess: (n: number) => void }) {
  const o = q.options as SliderOptions;
  const fmt = (v: number) => formatSlider(o, v);
  const p = pct(o, guess);
  return (
    <>
      <output className={s.value} aria-live="polite">{fmt(guess)}</output>
      <input
        className={s.range} type="range" aria-label="Your guess" aria-valuetext={fmt(guess)}
        min={o.min} max={o.max} step={o.step} value={guess}
        style={{ ["--p" as string]: `${p}%` }}
        onChange={(e) => setGuess(+e.target.value)}
      />
      <div className={s.ends}><span>{fmt(o.min)}</span><span>{fmt(o.max)}</span></div>
    </>
  );
}

function SliderReveal({ q, guess }: { q: Question; guess: number }) {
  const o = q.options as SliderOptions;
  const fmt = (v: number) => formatSlider(o, v);
  const truth = Number(q.answer.value);
  const g = pct(o, guess), a = pct(o, truth), lo = Math.min(g, a), hi = Math.max(g, a);
  // When the two dots nearly overlap, lift your guess and drop the answer so both stay visible.
  const close = Math.abs(g - a) < 6;
  const boxes = [
    { key: "g", label: "Your guess", v: guess, at: g, cls: s.youBox },
    { key: "a", label: "Answer", v: truth, at: a, cls: s.ansBox },
  ].sort((x, y) => x.at - y.at);
  return (
    <div role="img" aria-label={`You guessed ${fmt(guess)}. The answer is ${fmt(truth)}.`}>
      <div className={s.track}>
        <div className={s.ln} />
        <div className={s.gap} style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
        <div className={`${s.dot} ${s.youDot}`} style={{ left: `${g}%`, marginTop: close ? -10 : 0 }} />
        <div className={`${s.dot} ${s.ansDot}`} style={{ left: `${a}%`, marginTop: close ? 10 : 0 }} />
      </div>
      <div className={s.ends}><span>{fmt(o.min)}</span><span>{fmt(o.max)}</span></div>
      <div className={s.boxes}>
        {boxes.map((b) => (
          <div key={b.key} className={`${s.box} ${b.cls}`}><span>{b.label}</span><b>{fmt(b.v)}</b></div>
        ))}
      </div>
    </div>
  );
}

function ChoiceAnswer({ q, pick, setPick, done }: { q: Question; pick: number | null; setPick: (n: number) => void; done: boolean }) {
  const opts = choicesOf(q);
  const right = correctIndex(q);
  return (
    <div className={`${s.opts} ${opts.length === 2 ? s.two : ""}`}>
      {opts.map((o, k) => {
        const cls = done ? (k === right ? s.right : k === pick ? s.wrong : s.faded) : k === pick ? s.sel : "";
        return (
          <button key={k} className={`${s.opt} ${cls}`} disabled={done} aria-pressed={k === pick}
            onClick={() => { setPick(k); buzz(10); }}>
            {opts.length > 2 && <span className={s.n}>{"ABCD"[k]}</span>}
            <span>{o}</span>
            {done && k === right && <span className={s.mark} aria-label="correct">✓</span>}
            {done && k === pick && k !== right && <span className={s.mark} aria-label="your pick">✗</span>}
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
      {!done && <p className={s.hint}>Tap them in order, highest first. Tap again to undo.</p>}
      <div className={s.opts}>
        {items.map((it) => {
          const pos = rank.indexOf(it);
          const cls = done ? (order.indexOf(it) === pos ? s.right : s.wrong) : pos > -1 ? s.sel : "";
          return (
            <button key={it} className={`${s.opt} ${cls}`} disabled={done} aria-pressed={pos > -1}
              onClick={() => { setRank(pos > -1 ? rank.filter((x) => x !== it) : [...rank, it]); buzz(10); }}>
              <span className={s.n}>{pos > -1 ? pos + 1 : ""}</span>
              <span>{it}</span>
              {done && <span className={s.actual}>actual #{order.indexOf(it) + 1}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
