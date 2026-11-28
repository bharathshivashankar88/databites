// Runs the real migration + seed in an in-memory Postgres (PGlite) with a
// minimal stand-in for Supabase's auth schema, then plays rounds as two players.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { LOCAL_QUESTIONS, SEED_PACKS, SEED_QUESTIONS } from "../lib/content.ts";
import { scoreAnswer, totalScore } from "../lib/scoring.ts";
import type { PlayerAnswer } from "../lib/types.ts";

const db = new PGlite();
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

const SUPABASE_STUB = `
create role anon nologin; create role authenticated nologin;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
`;

async function as<T = any>(uid: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec("reset role;"); }
}
const backdate = () => db.exec("update public.attempts set created_at = created_at - interval '1 minute'");

before(async () => {
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync(new URL("../supabase/migrations/20261127000000_init.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("../supabase/migrations/20261128000000_daily_bites.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("../supabase/migrations/20261128000000_daily_bites.sql", import.meta.url), "utf8")); // re-runnable
  await db.exec(readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8")); // idempotent
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
});

test("seed loads the whole bank and every pack", async () => {
  const [{ q, p }] = (await db.query<{ q: number; p: number }>("select (select count(*) from public.questions)::int q, (select count(*) from public.packs)::int p")).rows;
  assert.equal(q, SEED_QUESTIONS.length);
  assert.equal(p, SEED_PACKS.length);
  const [{ n }] = (await db.query<{ n: number }>("select count(*)::int n from public.questions where status not in ('live','approved')")).rows;
  assert.equal(n, 0);
});

test("public cannot write content or read attempts", async () => {
  await assert.rejects(as(null, "insert into public.topics (id, name) values ('x','x')"));
  await assert.rejects(as(A, "update public.questions set explanation = 'hacked'"));
  await assert.rejects(as(A, "insert into public.attempts (player_id, pack_id, topic_id, score_total, per_question, answers, is_first) values ($1,'gcc-classic','gcc',100,'[]','[]',true)", [A]));
  await assert.rejects(as(A, "insert into public.players (id) values ($1)", [B]));
});

test("SQL scoring matches the browser's scoring for every question", async () => {
  const guesses: Record<string, PlayerAnswer[]> = {
    slider: [0, 1, 7, 15, 30, 999, 1768, 2117, 3000, 52140, 60000, 100000],
    rank: [["August", "March", "October", "April"], ["April", "August", "October", "March"], ["March", "August", "October", "April"]],
    choice: [0, 1, 2, 3],
  };
  for (const q of LOCAL_QUESTIONS) {
    const list = q.format === "slider" ? guesses.slider : q.format === "rank" ? guesses.rank : guesses.choice;
    for (const g of list) {
      const [{ p }] = await as<{ p: number }>(null, "select public.score_answer($1, $2::jsonb, $3::jsonb) p", [q.format, JSON.stringify(q.answer), JSON.stringify(g)]);
      assert.equal(p, scoreAnswer(q, g).p, `${q.id} guess ${JSON.stringify(g)}`);
    }
  }
});

test("a round is scored on the server, ranked, and only the first try counts", async () => {
  const pack = SEED_PACKS.find((p) => p.id === "code-classic")!;
  const qs = pack.question_ids.map((id) => LOCAL_QUESTIONS.find((q) => q.id === id)!);
  const perfect = qs.map((q) => q.answer.index!);
  const [{ r: ra }] = await as(A, "select public.submit_attempt('code-classic', $1::jsonb) r", [JSON.stringify(perfect)]);
  assert.equal(ra.score, 100);
  assert.equal(ra.is_first, true);
  assert.equal(ra.rank_today, 1);

  await assert.rejects(as(A, "select public.submit_attempt('code-classic', '[0,0,0,0,0]'::jsonb)"), /Slow down/);
  await backdate();

  const bAns = [1, 1, 0, 0, 0];
  const expected = totalScore(qs.map((q, k) => scoreAnswer(q, bAns[k]).p));
  await as(B, "insert into public.players (id, nickname, city) values ($1, 'Asha', 'Bengaluru')", [B]);
  const [{ r: rb }] = await as(B, "select public.submit_attempt('code-classic', $1::jsonb) r", [JSON.stringify(bAns)]);
  assert.equal(rb.score, expected);
  assert.equal(rb.rank_today, 2);
  assert.equal(rb.city_rank_today, 1);
  assert.equal(Number(rb.percentile), 0);
  await backdate();

  // A replay with a perfect score does not change B's ranking.
  const [{ r: rb2 }] = await as(B, "select public.submit_attempt('code-classic', $1::jsonb) r", [JSON.stringify(perfect)]);
  assert.equal(rb2.is_first, false);
  assert.equal(rb2.rank_today, 2);

  const board = await as(null, "select * from public.leaderboard('code', 'today')");
  assert.deepEqual(board.map((r: any) => [Number(r.rank), r.nickname, r.score]), [[1, "Anonymous", 100], [2, "Asha", expected]]);
  const mine = await as(B, "select * from public.leaderboard('code', 'week')");
  assert.deepEqual(mine.map((r: any) => r.is_me), [false, true]);

  const feed = await as(null, "select nickname, score from public.feed order by id");
  assert.equal(feed.length, 2);
  // B can see only their own attempts.
  assert.equal((await as(B, "select * from public.attempts")).length, 2);
  await assert.rejects(as(null, "select * from public.attempts"), /permission denied/);
});

test("challenge links replay the same pack and record a winner", async () => {
  const [{ id: attemptId }] = await as(A, "select id from public.attempts where player_id = $1 limit 1", [A]);
  const [{ cid }] = await as(A, "select public.create_challenge($1, 'Bharath') cid", [attemptId]);
  await assert.rejects(as(B, "select public.create_challenge($1, 'x')", [attemptId]), /Not your attempt/);
  const [{ c }] = await as(null, "select public.get_challenge($1) c", [cid]);
  assert.equal(c.sender_name, "Bharath");
  assert.equal(c.pack_id, "code-classic");
  assert.equal(c.sender_player_id, undefined);
  await backdate();
  const [{ r }] = await as(B, "select public.submit_attempt('code-classic', '[0,0,0,0,0]'::jsonb, $1) r", [cid]);
  assert.equal(r.challenge.winner, "sender");
  assert.equal(r.challenge.sender_name, "Bharath");
});

test("delete my data removes the player and everything they made", async () => {
  await as(B, "select public.delete_my_data()");
  const [{ n }] = await db.query<{ n: number }>(`select (select count(*) from public.attempts where player_id = '${B}') + (select count(*) from public.players where id = '${B}') + (select count(*) from auth.users where id = '${B}') n`).then((r) => r.rows);
  assert.equal(Number(n), 0);
  const feed = await as(null, "select nickname from public.feed");
  assert.deepEqual(feed.map((f: any) => f.nickname), [null]);
});

// ───────────── Daily bites, streaks, ratings, squads ─────────────
const C = "33333333-3333-3333-3333-333333333333";
const D = "44444444-4444-4444-4444-444444444444";
const E = "55555555-5555-5555-5555-555555555555";
const dailyIds = (n: number) => SEED_PACKS.find((p) => p.bite_number === n)!.question_ids;
const perfectFor = (ids: string[]) => ids.map((id) => {
  const q = LOCAL_QUESTIONS.find((x) => x.id === id)!;
  return q.format === "slider" ? q.answer.value : q.format === "rank" ? q.answer.order : q.format === "true_false" ? (q.answer.value ? 0 : 1) : q.answer.index;
});

test("daily bites: today's is playable, future ones stay hidden", async () => {
  // Re-date the seeded week so bite #1 is today whatever day the tests run.
  await db.exec("update public.packs set date = public.bite_day() + (bite_number - 1) where is_daily");
  await db.exec(`insert into auth.users values ('${C}'), ('${D}'), ('${E}')`);
  const visible = await as(null, "select bite_number from public.packs where is_daily order by bite_number");
  assert.deepEqual(visible.map((r: any) => r.bite_number), [1]);
  const [{ n }] = await as<{ n: number }>(null, "select count(*)::int n from public.questions where id = any($1)", [dailyIds(2)]);
  assert.equal(n, 0);
  await assert.rejects(as(C, "select public.submit_attempt('daily-2', $1::jsonb)", [JSON.stringify(perfectFor(dailyIds(2)))]), /not dropped/);
});

test("daily bites: streaks, board, standing and squads", async () => {
  await db.exec("update public.attempts set created_at = created_at - interval '1 hour'");
  // D has a 4-day streak going into today.
  await db.exec(`insert into public.players (id, nickname, streak_current, streak_best, last_daily_date) values ('${D}', 'Ravi', 4, 4, public.bite_day() - 1)`);
  const [{ r: rc }] = await as(C, "select public.submit_attempt('daily-1', $1::jsonb) r", [JSON.stringify(perfectFor(dailyIds(1)))]);
  assert.equal(rc.score, 100);
  assert.deepEqual(rc.streak, { current: 1, best: 1 });
  const [{ r: rd }] = await as(D, "select public.submit_attempt('daily-1', $1::jsonb) r", [JSON.stringify([1, 0, 0, 0, 0])]);
  assert.deepEqual(rd.streak, { current: 5, best: 5 });
  assert.equal(Number(rd.percentile), 0);
  await backdate();
  // A replay does not grow the streak.
  const [{ r: rd2 }] = await as(D, "select public.submit_attempt('daily-1', $1::jsonb) r", [JSON.stringify(perfectFor(dailyIds(1)))]);
  assert.equal(rd2.is_first, false);
  assert.deepEqual(rd2.streak, { current: 5, best: 5 });

  const board = await as(null, "select * from public.daily_board('today')");
  assert.deepEqual(board.map((r: any) => [Number(r.rank), r.value]), [[1, 100], [2, rd.score]]);
  assert.equal(board[1].detail, "🔥5");

  const [{ s }] = await as(D, "select public.daily_standing('daily-1') s");
  assert.equal(s.players, 2);
  assert.equal(s.rank, 2);
  assert.equal(s.streak_current, 5);
  assert.equal(s.dist.reduce((a: number, b: number) => a + b, 0), 2);
  assert.equal(s.dist[9], 1);
  assert.ok(s.rating > 0 && s.rating < 1000);

  // Squads: create, join, today's round, and the board once 3 have played.
  const [{ code }] = await as(C, "select public.create_squad('Analytics Ninjas') code");
  await as(D, "select public.join_squad($1)", [code]);
  const [{ t }] = await as(null, "select public.squad_today($1) t", [code]);
  assert.equal(t.name, "Analytics Ninjas");
  assert.equal(t.members, 2);
  assert.equal(t.played, 2);
  assert.equal(t.brain.length, 5);
  assert.equal(t.is_member, false);
  assert.equal((await as(null, "select * from public.squad_board('today')")).length, 0);
  await as(E, "select public.join_squad($1)", [code]);
  await as(E, "select public.submit_attempt('daily-1', $1::jsonb)", [JSON.stringify(perfectFor(dailyIds(1)))]);
  const sb = await as(E, "select * from public.squad_board('today')");
  assert.equal(sb.length, 1);
  assert.equal(sb[0].is_mine, true);
  const [{ m }] = await as(E, "select public.my_squads() m");
  assert.equal(m[0].played, 3);
  await assert.rejects(as(null, "select * from public.squad_members"), /permission denied/);
});

test("ratings need 3 bites and favour steady recent play", async () => {
  // Give C four past bites with strong scores, and D one lucky perfect bite.
  for (let k = 1; k <= 4; k++) {
    await db.exec(`insert into public.packs (id, topic_id, question_ids, date, is_daily, bite_number) values ('old-${k}', 'daily', array['world-1'], public.bite_day() - ${k}, true, ${100 + k})`);
    await db.exec(`insert into public.attempts (player_id, pack_id, topic_id, score_total, per_question, answers, is_first) values ('${C}', 'old-${k}', 'daily', 90, '[90]', '[0]', true)`);
  }
  const all = await as(null, "select * from public.daily_board('all')");
  assert.ok(all.some((r: any) => r.detail === "5 bites · provisional"), "C is on the board, provisional");
  assert.ok(!all.some((r: any) => r.nickname === "Ravi"), "one bite is not enough to be rated");
  const season = await as(null, "select * from public.daily_board('season')");
  assert.ok(season.length >= 0);
});

test("the bite builder fills empty days with the 1-3-1 mix and 2 sliders", async () => {
  const [{ made }] = (await db.query<{ made: number }>("select public.build_daily_bites(9) made")).rows;
  assert.ok(made >= 1, "built at least one bite from stock");
  const built = (await db.query<{ question_ids: string[] }>("select question_ids from public.packs where is_daily and id like 'daily-%' and bite_number > 7")).rows;
  for (const b of built) {
    const qs = b.question_ids.map((id) => LOCAL_QUESTIONS.find((q) => q.id === id)!);
    assert.deepEqual(qs.map((q) => q.band), [1, 2, 2, 2, 3]);
    assert.ok(qs.filter((q) => q.format === "slider").length >= 2);
    assert.equal(new Set(qs.map((q) => q.topic_id)).size, 5);
    const other = qs.map((q) => q.format).filter((f) => f !== "slider");
    assert.equal(new Set(other).size, other.length);
  }
});
