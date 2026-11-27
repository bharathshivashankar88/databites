// Runs the real migration + seed in an in-memory Postgres (PGlite) with a
// minimal stand-in for Supabase's auth schema, then plays rounds as two players.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { LOCAL_QUESTIONS, SEED_PACKS } from "../lib/content.ts";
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
  await db.exec(readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8")); // idempotent
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
});

test("seed loads 20 live questions in 4 packs", async () => {
  const [{ n }] = await as<{ n: number }>(null, "select count(*)::int n from public.questions");
  assert.equal(n, 20);
  assert.equal((await as(null, "select * from public.packs")).length, 4);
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
