"use client";
import { useEffect, useState } from "react";
import { store } from "@/lib/local";

/** On a home card: how much of this topic's bite this browser has done. */
export function BiteProgress({ topicId }: { topicId: string }) {
  const [bite, setBite] = useState<{ pct: number; score: number | null } | null>(null);
  useEffect(() => {
    try { setBite(JSON.parse(store.get(`db_bite_${topicId}`) ?? "null")); } catch { /* ignore */ }
  }, [topicId]);
  const pct = bite?.pct ?? 0;
  return (
    <span className="biteProg" aria-label={pct === 100 ? `Done, scored ${bite?.score}` : `${pct}% complete`}>
      <span className="biteBar"><i style={{ width: `${pct}%` }} /></span>
      <span className="biteTxt">{pct === 100 ? `✓ ${bite?.score ?? ""}/100` : pct > 0 ? `${pct}% done` : "0% · 5 Qs"}</span>
    </span>
  );
}
