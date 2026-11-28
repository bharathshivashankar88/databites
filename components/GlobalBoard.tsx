"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { biteDay, seasonName, seasonOf } from "@/lib/daily";
import { browserClient } from "@/lib/supabase";
import type { BoardRow } from "@/lib/types";
import s from "./board.module.css";

type Tab = "today" | "season" | "all" | "squads";
type SquadRow = { rank: number; code: string; name: string; value: number; detail: string; is_mine: boolean };

const NOTES: Record<Tab, string> = {
  today: "Today’s bite, first tries only. Ties go to whoever played first.",
  season: "Rating for this month’s bites. Play 10 days to be eligible for season champion; the longer streak wins a tie.",
  all: "Rating out of 1,000: how you rank within each bite, recent bites count more. Rated after 3 bites.",
  squads: "Squad score: the average of members’ first tries on today’s bite. Needs 3 players to rank.",
};

/** The daily leaderboards: today's bite, this month's season, all-time rating, and squads. */
export function GlobalBoard({ topics }: { topics: { id: string; name: string }[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "today");
  const [rows, setRows] = useState<(BoardRow | SquadRow)[] | null>(null);
  const sb = browserClient();
  const tabs: [Tab, string][] = [["today", "Today"], ["season", seasonName(seasonOf(biteDay())).split(" ")[0]], ["all", "All time"], ["squads", "Squads"]];

  const load = useCallback(async () => {
    if (!sb) { setRows([]); return; }
    const { data } = tab === "squads"
      ? await sb.rpc("squad_board", { p_scope: "today", p_limit: 50 })
      : await sb.rpc("daily_board", { p_scope: tab, p_limit: 50 });
    setRows((data ?? []) as any);
  }, [sb, tab]);
  useEffect(() => { setRows(null); load(); }, [load]);

  // Refresh when someone finishes a bite.
  useEffect(() => {
    if (!sb) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ch = sb.channel("board-daily")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "feed", filter: "topic_id=eq.daily" }, () => { clearTimeout(t); t = setTimeout(load, 800); })
      .subscribe();
    return () => { clearTimeout(t); sb.removeChannel(ch); };
  }, [sb, load]);

  return (
    <>
      <div className={`${s.tabs} ${s.tabs4}`} role="tablist" aria-label="Leaderboard">
        {tabs.map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={s.tab} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>
      <div className={`paper ${s.table}`}>
        <div className={`${s.row} ${s.head}`} aria-hidden="true"><span>Rank</span><span>{tab === "squads" ? "Squad" : "Player"}</span><span>{tab === "today" || tab === "squads" ? "Score" : "Rating"}</span></div>
        {rows === null ? <p className={s.empty}>Loading…</p> : !sb ? (
          <div className={s.empty}><p>Leaderboards switch on when the game is connected to its database.</p><Link className="btn" href="/daily">Play today’s bite</Link></div>
        ) : rows.length === 0 ? (
          <div className={s.empty}>
            <p>{tab === "squads" ? "No squad has 3 players in today yet." : tab === "today" ? "Nobody has played today’s bite yet." : "Ratings appear after 3 bites."}</p>
            <Link className="btn" href="/daily">Play today’s bite</Link>
          </div>
        ) : (
          <ol className={s.list} aria-live="polite">
            {rows.map((r) => "code" in r ? (
              <li key={r.code} className={`${s.row} ${r.is_mine ? s.me : ""}`}>
                <span className={s.pos}>#{r.rank}</span>
                <Link href={`/s/${r.code}`} className={s.who}>{r.name} <small>· {r.detail}</small></Link>
                <span className={s.score}>{r.value}</span>
              </li>
            ) : (
              <li key={r.row_key} className={`${s.row} ${r.is_me ? s.me : ""}`}>
                <span className={s.pos}>#{r.rank}</span>
                <span className={s.who}>{r.is_me ? <b>You</b> : r.nickname}{r.city && <small> · {r.city}</small>}{r.detail && <small> · {r.detail}</small>}</span>
                <span className={s.score}>{r.value}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <p className={s.note}>{NOTES[tab]}</p>
      <label className={s.picker}>
        <span className="sr">Category leaderboards</span>
        <select value="" onChange={(e) => e.target.value && router.push(`/leaderboard/${e.target.value}`)}>
          <option value="">Category pack boards…</option>
          {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
    </>
  );
}
