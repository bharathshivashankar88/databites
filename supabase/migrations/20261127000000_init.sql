-- Data Bites: schema, Row Level Security and game functions.
-- Run once in the Supabase SQL editor (or `supabase db push`), then run seed.sql.
--
-- Identity: players use Supabase *anonymous* sign-in (no email, no password).
-- auth.uid() is the random player id the browser keeps. Enable it in
-- Authentication > Sign In / Providers > "Allow anonymous sign-ins".

-- ───────────────────────── Content (read-only to the public) ─────────────────────────

create table public.topics (
  id          text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  name        text not null,
  colour      text,
  dark_colour text,
  icon        text,
  hook        text,
  is_live     boolean not null default false,
  sort_order  int not null default 100
);

create table public.questions (
  id            text primary key,
  topic_id      text not null references public.topics(id),
  format        text not null check (format in ('slider','higher_lower','this_or_that','rank','true_false','pick_one','code')),
  question_text text not null,
  options       jsonb not null default '{}'::jsonb,
  answer        jsonb not null,
  explanation   text not null,
  difficulty    smallint not null default 2 check (difficulty between 1 and 5),
  is_live       boolean not null default true,
  created_at    timestamptz not null default now()
);
create index questions_topic_idx on public.questions(topic_id);

create table public.sources (
  id           bigint generated always as identity primary key,
  question_id  text not null references public.questions(id) on delete cascade,
  source_name  text not null,
  url          text,
  as_of_date   date,
  refresh_rule text,
  checked_by   text,
  checked_on   date,
  unique (question_id, source_name)
);

create table public.packs (
  id           text primary key,
  topic_id     text not null references public.topics(id),
  question_ids text[] not null check (cardinality(question_ids) between 1 and 10),
  date         date,
  is_daily     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- ───────────────────────── Players and play ─────────────────────────

create table public.players (
  id         uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nickname   text check (nickname is null or char_length(nickname) between 1 and 24),
  city       text check (city is null or city in ('Bengaluru','Mumbai','Delhi NCR','Hyderabad','Chennai','Pune','Kolkata','Ahmedabad','Kochi','Other city in India','Outside India')),
  created_at timestamptz not null default now()
);

create table public.attempts (
  id           uuid primary key default gen_random_uuid(),
  player_id    uuid not null references public.players(id) on delete cascade,
  pack_id      text not null references public.packs(id),
  topic_id     text not null references public.topics(id),
  score_total  smallint not null check (score_total between 0 and 100),
  per_question jsonb not null,
  answers      jsonb not null,
  is_first     boolean not null,          -- only a player's first try at a pack counts for rankings
  challenge_id text,
  created_at   timestamptz not null default now()
);
create index attempts_rank_idx on public.attempts(topic_id, created_at) where is_first;
create index attempts_player_idx on public.attempts(player_id, pack_id);

create table public.challenges (
  id                  text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  sender_player_id    uuid not null references public.players(id) on delete cascade,
  sender_attempt_id   uuid not null unique references public.attempts(id) on delete cascade,
  pack_id             text not null references public.packs(id),
  sender_name         text not null check (char_length(sender_name) between 1 and 24),
  sender_score        smallint not null,
  sender_per_question jsonb not null,
  accepted_by         uuid references public.players(id) on delete set null,
  receiver_score      smallint,
  winner              text check (winner in ('sender','receiver','draw')),
  created_at          timestamptz not null default now()
);

-- Public "just played" feed. Holds no player id, so it is safe to stream to everyone.
create table public.feed (
  id         bigint generated always as identity primary key,
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  topic_id   text not null references public.topics(id),
  nickname   text,
  city       text,
  score      smallint not null,
  created_at timestamptz not null default now()
);
create index feed_recent_idx on public.feed(created_at desc);

-- ───────────────────────── Row Level Security ─────────────────────────

alter table public.topics     enable row level security;
alter table public.questions  enable row level security;
alter table public.sources    enable row level security;
alter table public.packs      enable row level security;
alter table public.players    enable row level security;
alter table public.attempts   enable row level security;
alter table public.challenges enable row level security;
alter table public.feed       enable row level security;

-- Content: anyone can read; nobody can write through the API.
create policy "topics are public"    on public.topics    for select to anon, authenticated using (true);
create policy "live questions"       on public.questions for select to anon, authenticated using (is_live);
create policy "sources are public"   on public.sources   for select to anon, authenticated using (true);
create policy "packs are public"     on public.packs     for select to anon, authenticated using (true);
create policy "feed is public"       on public.feed      for select to anon, authenticated using (true);

-- Players: each browser sees and edits only its own row.
create policy "own player read"   on public.players for select to authenticated using (id = auth.uid());
create policy "own player insert" on public.players for insert to authenticated with check (id = auth.uid());
create policy "own player update" on public.players for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Attempts: a player can read only their own. Writes go through submit_attempt(),
-- which scores answers on the server, so nobody can post a made-up score.
create policy "own attempts read" on public.attempts for select to authenticated using (player_id = auth.uid());

-- Challenges: read through get_challenge(), which hides the sender's player id.
create policy "own challenges read" on public.challenges for select to authenticated using (sender_player_id = auth.uid());

-- Belt and braces: the API roles get no write rights on tables at all,
-- except a player's own nickname and city.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.topics, public.questions, public.sources, public.packs, public.feed to anon, authenticated;
grant select on public.players, public.attempts, public.challenges to authenticated;
grant insert (id, nickname, city), update (nickname, city) on public.players to authenticated;

-- ───────────────────────── Scoring (mirrors lib/scoring.ts) ─────────────────────────

create or replace function public.score_answer(p_format text, p_truth jsonb, p_given jsonb)
returns smallint language plpgsql immutable set search_path = '' as $$
declare
  truth numeric; guess numeric; err numeric; n int; c int := 0; correct int;
begin
  if p_given is null then return 0; end if;
  if p_format = 'slider' then
    if jsonb_typeof(p_given) <> 'number' then return 0; end if;
    truth := (p_truth->>'value')::numeric;
    guess := (p_given #>> '{}')::numeric;
    err := abs(guess - truth) / greatest(abs(truth), 1);
    return greatest(0, least(100, round(100 * (1 - err))));
  elsif p_format = 'rank' then
    if jsonb_typeof(p_given) <> 'array' then return 0; end if;
    n := jsonb_array_length(p_truth->'order');
    for k in 0 .. n - 1 loop
      if p_given->>k = p_truth->'order'->>k then c := c + 1; end if;
    end loop;
    return round(100.0 * c / greatest(n, 1));
  elsif p_format = 'this_or_that' then
    return 100; -- values dilemmas have no wrong answer
  else
    if jsonb_typeof(p_given) <> 'number' then return 0; end if;
    correct := case when p_format = 'true_false'
                    then case when (p_truth->>'value')::boolean then 0 else 1 end
                    else (p_truth->>'index')::int end;
    return case when (p_given #>> '{}')::numeric = correct then 100 else 0 end;
  end if;
end $$;

-- ───────────────────────── Rankings ─────────────────────────

-- Each player's best first-try score per topic within a window ('today' | 'week' | 'all'), India time.
create or replace function public._window_best(p_topic text, p_window text)
returns table (player_id uuid, score smallint, played_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (a.player_id) a.player_id, a.score_total, a.created_at
  from public.attempts a
  where a.topic_id = p_topic and a.is_first
    and case p_window
          when 'today' then (a.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date
          when 'week'  then a.created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
          else true
        end
  order by a.player_id, a.score_total desc, a.created_at asc
$$;

create or replace function public.leaderboard(p_topic text, p_window text default 'today', p_city text default null, p_limit int default 50)
returns table (rank bigint, row_key text, nickname text, city text, score smallint, played_at timestamptz, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select rank() over (order by b.score desc) as rank,
         left(md5(b.player_id::text), 12),  -- stable row key for animation, not reversible to the id
         coalesce(p.nickname, 'Anonymous'), p.city, b.score, b.played_at,
         b.player_id = auth.uid()
  from public._window_best(p_topic, p_window) b
  join public.players p on p.id = b.player_id
  where p_city is null or p.city = p_city
  order by b.score desc, b.played_at asc
  limit least(greatest(p_limit, 1), 100)
$$;

-- Where the current player stands: rank, field size, city rank and percentile.
create or replace function public.my_standing(p_topic text, p_window text default 'today')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); me_score smallint; me_city text; r bigint; n bigint; cr bigint; pct numeric; others bigint;
begin
  select city into me_city from public.players where id = uid;
  select b.score into me_score from public._window_best(p_topic, p_window) b where b.player_id = uid;
  select count(*) into n from public._window_best(p_topic, p_window);
  if me_score is not null then
    select count(*) + 1 into r from public._window_best(p_topic, p_window) b where b.score > me_score;
    if me_city is not null then
      select count(*) + 1 into cr from public._window_best(p_topic, p_window) b
        join public.players p on p.id = b.player_id where p.city = me_city and b.score > me_score;
    end if;
    -- Percentile: share of other players (all time, first tries) you beat.
    select count(*), count(*) filter (where b.score < me_score) into others, pct
      from public._window_best(p_topic, 'all') b where b.player_id <> uid;
    pct := case when others > 0 then round(100.0 * pct / others) end;
  end if;
  return jsonb_build_object('score', me_score, 'rank', r, 'players', n, 'city', me_city, 'city_rank', cr, 'percentile', pct);
end $$;

-- ───────────────────────── Play ─────────────────────────

create or replace function public.submit_attempt(p_pack_id text, p_answers jsonb, p_challenge_id text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pk public.packs;
  q record;
  per int[] := '{}';
  total int;
  first boolean;
  att uuid;
  pl public.players;
  ch public.challenges;
  standing jsonb;
  ch_out jsonb := null;
  pct numeric; others bigint;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into pk from public.packs where id = p_pack_id;
  if not found then raise exception 'Unknown pack'; end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> cardinality(pk.question_ids) then
    raise exception 'Expected % answers', cardinality(pk.question_ids);
  end if;

  insert into public.players (id) values (uid) on conflict (id) do nothing;

  -- A full round takes well over 20 seconds; anything faster is a script.
  if exists (select 1 from public.attempts where player_id = uid and created_at > now() - interval '20 seconds') then
    raise exception 'Slow down a little' using errcode = '53400';
  end if;

  for i in 1 .. cardinality(pk.question_ids) loop
    select format, answer into q from public.questions where id = pk.question_ids[i];
    per := per || public.score_answer(q.format, q.answer, p_answers -> (i - 1))::int;
  end loop;
  total := round((select sum(x) from unnest(per) x)::numeric / cardinality(per));
  first := not exists (select 1 from public.attempts where player_id = uid and pack_id = pk.id);

  insert into public.attempts (player_id, pack_id, topic_id, score_total, per_question, answers, is_first, challenge_id)
  values (uid, pk.id, pk.topic_id, total, to_jsonb(per), p_answers, first, p_challenge_id)
  returning id into att;

  select * into pl from public.players where id = uid;
  if first then
    insert into public.feed (attempt_id, topic_id, nickname, city, score) values (att, pk.topic_id, pl.nickname, pl.city, total);
  end if;

  if p_challenge_id is not null then
    select * into ch from public.challenges where id = p_challenge_id and pack_id = pk.id;
    if found and ch.sender_player_id <> uid then
      update public.challenges set
        accepted_by = coalesce(accepted_by, uid),
        receiver_score = coalesce(receiver_score, total),
        winner = coalesce(winner, case when total > ch.sender_score then 'receiver' when total < ch.sender_score then 'sender' else 'draw' end)
      where id = ch.id;
      ch_out := jsonb_build_object('sender_name', ch.sender_name, 'sender_score', ch.sender_score,
        'winner', case when total > ch.sender_score then 'receiver' when total < ch.sender_score then 'sender' else 'draw' end);
    end if;
  end if;

  standing := public.my_standing(pk.topic_id, 'today');
  -- Percentile for *this* round against everyone else's first tries.
  select count(*), count(*) filter (where b.score < total) into others, pct
    from public._window_best(pk.topic_id, 'all') b where b.player_id <> uid;

  return jsonb_build_object(
    'attempt_id', att, 'score', total, 'per_question', to_jsonb(per), 'is_first', first,
    'rank_today', standing->'rank', 'players_today', standing->'players',
    'city', pl.city, 'city_rank_today', standing->'city_rank',
    'percentile', case when others > 0 then round(100.0 * pct / others) end,
    'challenge', ch_out);
end $$;

create or replace function public.create_challenge(p_attempt_id uuid, p_name text default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid(); a public.attempts; nm text; cid text;
begin
  select * into a from public.attempts where id = p_attempt_id and player_id = uid;
  if not found then raise exception 'Not your attempt'; end if;
  nm := left(coalesce(nullif(btrim(p_name), ''), (select nickname from public.players where id = uid), 'A friend'), 24);
  insert into public.challenges (sender_player_id, sender_attempt_id, pack_id, sender_name, sender_score, sender_per_question)
  values (uid, a.id, a.pack_id, nm, a.score_total, a.per_question)
  on conflict (sender_attempt_id) do update set sender_name = excluded.sender_name
  returning id into cid;
  return cid;
end $$;

create or replace function public.get_challenge(p_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'pack_id', c.pack_id, 'topic_id', p.topic_id, 'sender_name', c.sender_name,
                            'sender_score', c.sender_score, 'sender_per_question', c.sender_per_question)
  from public.challenges c join public.packs p on p.id = c.pack_id where c.id = p_id
$$;

-- ───────────────────────── Privacy ─────────────────────────

-- "Delete my data": removes the anonymous user, which cascades to the player,
-- their attempts, challenges and feed entries.
create or replace function public.delete_my_data()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  delete from public.players where id = uid;
  delete from auth.users where id = uid;
end $$;

-- ───────────────────────── Function permissions ─────────────────────────

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.score_answer(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.leaderboard(text, text, text, int) to anon, authenticated;
grant execute on function public.get_challenge(text) to anon, authenticated;
grant execute on function public.my_standing(text, text) to authenticated;
grant execute on function public.submit_attempt(text, jsonb, text) to authenticated;
grant execute on function public.create_challenge(uuid, text) to authenticated;
grant execute on function public.delete_my_data() to authenticated;

-- ───────────────────────── Realtime ─────────────────────────

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.feed;
  end if;
end $$;
