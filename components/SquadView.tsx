"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { siteOrigin, store } from "@/lib/local";
import { browserClient, ensurePlayer } from "@/lib/supabase";
import type { SquadInfo } from "@/lib/types";
import { WhatsAppIcon } from "./art";
import s from "./squad.module.css";

/** A squad's page: join from the WhatsApp link, today's round, and the squad brain. */
export function SquadView({ code }: { code: string }) {
  const [sq, setSq] = useState<SquadInfo | null | undefined>(undefined);
  const [nick, setNick] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const sb = browserClient();

  const load = useCallback(async () => {
    if (!sb) { setSq(null); return; }
    const { data } = await sb.rpc("squad_today", { p_code: code });
    setSq((data as SquadInfo) ?? null);
  }, [sb, code]);
  useEffect(() => { setNick(store.get("db_name") ?? ""); load(); }, [load]);

  async function join() {
    if (!sb) return;
    setBusy(true); setErr("");
    try {
      await ensurePlayer();
      const { data: u } = await sb.auth.getUser();
      if (u.user && nick.trim()) {
        store.set("db_name", nick.trim());
        await sb.from("players").upsert({ id: u.user.id, nickname: nick.trim() });
      }
      const { error } = await sb.rpc("join_squad", { p_code: code });
      if (error) throw error;
      await load();
    } catch (e: any) { setErr(e?.message ?? "Could not join"); }
    setBusy(false);
  }

  async function leave() {
    if (!sb) return;
    await sb.rpc("leave_squad", { p_code: code });
    await load();
  }

  if (sq === undefined) return <p className={s.muted}>Loading…</p>;
  if (sq === null) return (
    <div className={`paper ${s.card}`}>
      <h2>Squad not found</h2>
      <p>The link may be mistyped, or squads aren’t switched on yet.</p>
      <Link className="btn" href="/daily">Play today’s bite</Link>
    </div>
  );

  const me = sq.rows.find((r) => r.is_me);
  const invite = `https://wa.me/?text=${encodeURIComponent(`Join my Data Bites squad “${sq.name}”: same 5 questions every day, squad scores live.\n${siteOrigin()}/s/${sq.code}`)}`;

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <p className={s.kick}>Squad · {sq.members} {sq.members === 1 ? "member" : "members"}</p>
        <h1>{sq.name}</h1>
      </div>

      <div className={`paper ${s.card}`}>
        <div className={s.summary}>
          <span>Bite #{sq.bite_number ?? "–"} · {sq.played} of {sq.members} played</span>
          <b>{sq.avg ?? "–"}<small>{sq.avg != null ? " avg" : ""}</small></b>
        </div>
        <ol className={s.rows}>
          {sq.rows.slice(0, 8).map((r, k) => (
            <li key={k} className={r.is_me ? s.me : ""}>
              <span>{r.is_me ? "You" : r.nickname}</span>
              <b>{r.score ?? "not yet"}</b>
            </li>
          ))}
          {sq.rows.length > 8 && <li className={s.more}><span>+{sq.rows.length - 8} more</span></li>}
        </ol>
        {sq.brain && (
          <div className={s.brain} aria-label="Squad brain: average points per question">
            <span className={s.brainLabel}>Squad brain</span>
            {sq.brain.map((v, k) => (
              <span key={k} className={s.bar}><i style={{ height: `${Math.max(4, v)}%` }} /><small>Q{k + 1}</small></span>
            ))}
          </div>
        )}
      </div>

      {!sq.is_member ? (
        <div className={s.join}>
          <input type="text" maxLength={24} placeholder="Your nickname" aria-label="Your nickname" value={nick} onChange={(e) => setNick(e.target.value)} />
          <button className="btn mint" onClick={join} disabled={busy} aria-disabled={busy}>Join {sq.name}</button>
          {err && <p className={s.err}>{err}</p>}
        </div>
      ) : (
        <>
          {me && me.score == null && <Link className="btn mint" href="/daily">Play today’s bite →</Link>}
          <a className="btn cream spread" href={invite} target="_blank" rel="noopener noreferrer"><WhatsAppIcon width={26} height={26} /> Invite to the squad <span className="chev">›</span></a>
          <button className={s.leave} onClick={leave}>Leave squad</button>
        </>
      )}
    </div>
  );
}
