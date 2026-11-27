"use client";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase";
import s from "./ticker.module.css";

type Row = { id: number; topic_id: string; nickname: string | null; city: string | null; score: number; created_at: string };
type TopicLite = { id: string; name: string };

/** "Just played" strip: the latest plays, cycling one at a time, with new ones pushed live over Supabase Realtime. */
export function Ticker({ topics, topicId }: { topics: TopicLite[]; topicId?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [i, setI] = useState(0);

  useEffect(() => {
    const sb = browserClient();
    if (!sb) return;
    let q = sb.from("feed").select("id, topic_id, nickname, city, score, created_at").order("id", { ascending: false }).limit(12);
    if (topicId) q = q.eq("topic_id", topicId);
    q.then(({ data }) => data && setRows(data as Row[]));
    const ch = sb
      .channel(`feed-${topicId ?? "all"}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "feed", ...(topicId ? { filter: `topic_id=eq.${topicId}` } : {}) }, (p) => {
        setRows((prev) => [p.new as Row, ...prev].slice(0, 12));
        setI(0);
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [topicId]);

  useEffect(() => {
    if (rows.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % rows.length), 3500);
    return () => clearInterval(t);
  }, [rows.length]);

  const r = rows[i];
  const topic = r && (topics.find((t) => t.id === r.topic_id)?.name ?? r.topic_id);
  return (
    <div className={s.ticker} aria-label="Just played">
      <span className={s.dot} aria-hidden="true" />
      <span key={r?.id ?? "none"} className={`${s.text} ${s.in}`}>
        {r ? <>Just played · {r.nickname || "Someone"}{r.city ? ` (${r.city})` : ""} · {topic} · {r.score}/100</> : <>Just played · be the first today</>}
      </span>
    </div>
  );
}
