"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { store } from "@/lib/local";
import { browserClient, currentPlayerId } from "@/lib/supabase";
import s from "./board.module.css";

type Row = { rank: number; row_key: string; nickname: string; city: string | null; score: number; played_at: string; is_me: boolean };
type Win = "today" | "week" | "all";
const TABS: [Win, string][] = [["today", "Today"], ["week", "This week"], ["all", "All time"]];

export function Leaderboard({ topicId, topicName }: { topicId: string; topicName: string }) {
  const [win, setWin] = useState<Win>("today");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mine, setMine] = useState<{ rank: number | null; players: number } | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const sb = browserClient();

  const load = useCallback(async () => {
    if (!sb) { setRows([]); return; }
    const { data } = await sb.rpc("leaderboard", { p_topic: topicId, p_window: win, p_limit: 50 });
    setRows((prev) => {
      const next = (data ?? []) as Row[];
      if (prev) {
        const old = new Map(prev.map((r) => [r.row_key, r.score]));
        setFlash(new Set(next.filter((r) => old.get(r.row_key) !== r.score).map((r) => r.row_key)));
      }
      return next;
    });
    if (await currentPlayerId()) {
      const { data: st } = await sb.rpc("my_standing", { p_topic: topicId, p_window: win });
      setMine(st as any);
    }
  }, [sb, topicId, win]);

  useEffect(() => { setRows(null); load(); }, [load]);

  // New plays arrive over Realtime; refresh the board (debounced) when one lands for this topic.
  useEffect(() => {
    if (!sb) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ch = sb.channel(`board-${topicId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "feed", filter: `topic_id=eq.${topicId}` }, () => {
        clearTimeout(t); t = setTimeout(load, 700);
      })
      .subscribe();
    return () => { clearTimeout(t); sb.removeChannel(ch); };
  }, [sb, topicId, load]);

  // FLIP: rows glide to their new place when the order changes.
  const listRef = useRef<HTMLOListElement>(null);
  const lastPos = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, number>();
    el.querySelectorAll<HTMLElement>("[data-key]").forEach((li) => {
      const key = li.dataset.key!, top = li.offsetTop;
      now.set(key, top);
      const before = lastPos.current.get(key);
      if (!reduce && before !== undefined && before !== top) {
        li.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], { duration: 500, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    });
    lastPos.current = now;
  }, [rows]);

  // ▲/▼ since this browser last looked at this board.
  const key = `db_board_${topicId}_${win}`;
  const [prev, setPrev] = useState<number | null>(null);
  useEffect(() => {
    if (!mine?.rank) return;
    const p = Number(store.get(key));
    setPrev(p > 0 ? p : null);
    store.set(key, String(mine.rank));
  }, [mine?.rank, key]);
  const move = prev && mine?.rank ? prev - mine.rank : 0;

  return (
    <>
      <div className={s.tabs} role="tablist" aria-label="Time window">
        {TABS.map(([w, label]) => (
          <button key={w} role="tab" aria-selected={win === w} className={s.tab} onClick={() => setWin(w)}>{label}</button>
        ))}
      </div>

      {mine?.rank && (
        <div className={s.mine}>
          <span>You’re <b>#{mine.rank}</b> of {mine.players}{" "}
            {move > 0 && <span className={s.up}>▲{move}</span>}{move < 0 && <span className={s.down}>▼{-move}</span>}
          </span>
          <Link className="small" href={`/play/${topicId}`}>Play again</Link>
        </div>
      )}

      {rows === null ? (
        <p className="small">Loading…</p>
      ) : rows.length === 0 ? (
        <div className={s.empty}>
          {sb ? <>Nobody has played {topicName} {win === "today" ? "today" : win === "week" ? "this week" : "yet"}. Grab the top spot.</>
              : <>Leaderboards switch on when the game is connected to its database.</>}
          <Link className="btn" href={`/play/${topicId}`}>Play {topicName}</Link>
        </div>
      ) : (
        <ol className={s.list} ref={listRef} aria-live="polite">
          {rows.map((r) => (
            <li key={r.row_key} data-key={r.row_key} className={`${s.row} ${r.is_me ? s.me : ""} ${r.rank <= 3 ? s.top3 : ""} ${flash.has(r.row_key) ? s.flash : ""}`}>
              <span className={s.pos}>#{r.rank}</span>
              <span className={s.who}><b>{r.is_me ? `${r.nickname} (you)` : r.nickname}</b>{r.city && <span>{r.city}</span>}</span>
              <span className={s.score}>{r.score}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="small">Only each player’s first try at a pack counts. Days run on India time.</p>
    </>
  );
}
