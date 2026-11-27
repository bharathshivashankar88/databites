"use client";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase";
import s from "./ticker.module.css";

type Row = { id: number; topic_id: string; nickname: string | null; city: string | null; score: number; created_at: string };
type TopicLite = { id: string; name: string; colour: string | null };

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** "Just played" strip: last plays, with new ones pushed live over Supabase Realtime. */
export function Ticker({ topics, topicId }: { topics: TopicLite[]; topicId?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [fresh, setFresh] = useState<number | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const sb = browserClient();
    if (!sb) return;
    let q = sb.from("feed").select("id, topic_id, nickname, city, score, created_at").order("id", { ascending: false }).limit(12);
    if (topicId) q = q.eq("topic_id", topicId);
    q.then(({ data }) => data && setRows(data as Row[]));
    const ch = sb
      .channel(`feed-${topicId ?? "all"}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "feed", ...(topicId ? { filter: `topic_id=eq.${topicId}` } : {}) }, (p) => {
        const r = p.new as Row;
        setRows((prev) => [r, ...prev].slice(0, 12));
        setFresh(r.id);
      })
      .subscribe();
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => { sb.removeChannel(ch); clearInterval(t); };
  }, [topicId]);

  const name = (id: string) => topics.find((t) => t.id === id);
  const items = rows.length
    ? rows.map((r) => (
        <span key={r.id} className={`${s.item} ${r.id === fresh ? s.new : ""}`}>
          <i className={s.dot} style={{ background: name(r.topic_id)?.colour ?? "var(--tc)" }} />
          <b>{r.nickname || "Someone"}</b>{r.city ? ` (${r.city})` : ""} scored <b>{r.score}</b> on {name(r.topic_id)?.name ?? r.topic_id} · {ago(r.created_at)}
        </span>
      ))
    : [<span key="empty" className={s.item}>Be the first to play today. Your score shows up here for everyone.</span>];

  return (
    <div className={s.ticker} aria-label="Just played">
      <span className={s.live}>LIVE</span>
      <div className={s.lane}>
        {/* Rendered twice so the loop scrolls seamlessly. */}
        <div className={s.track} style={{ ["--dur" as string]: `${Math.max(18, rows.length * 6)}s` }}>
          {items}
          <span aria-hidden="true" className={s.dup}>{items.map((el, k) => <span key={`d${k}`}>{el}</span>)}</span>
        </div>
      </div>
    </div>
  );
}
