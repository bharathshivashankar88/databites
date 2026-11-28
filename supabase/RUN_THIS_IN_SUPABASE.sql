-- Data Bites update, 28 Nov 2026: daily bites, streaks, ratings, seasons, squads and the new question bank.
-- Paste all of this into Supabase > SQL Editor and press Run. Safe to run more than once.
-- (It is supabase/migrations/20261128000000_daily_bites.sql followed by supabase/seed.sql.)

-- Data Bites, part 2: the shared daily bite, streaks, ratings and seasons, squads,
-- and the question bank fields from the pipeline design.
-- Run after 20261127000000_init.sql, then run seed.sql again.
-- Safe to run more than once.

-- ───────────────────────── Clock ─────────────────────────

-- A new bite drops at 7 AM India time, so the bite day is the India date of (now − 7 hours).
create or replace function public.bite_day(p_at timestamptz default now())
returns date language sql stable set search_path = '' as $$
  select ((p_at at time zone 'Asia/Kolkata') - interval '7 hours')::date
$$;

-- ───────────────────────── Topics and question bank ─────────────────────────

alter table public.topics add column if not exists kind text not null default 'soon'
  check (kind in ('daily','category','extra','retired','soon'));

alter table public.questions
  add column if not exists band           smallint not null default 2 check (band between 1 and 3),  -- authored: 1 easy, 2 medium, 3 hard
  add column if not exists status         text not null default 'approved'
                                          check (status in ('draft','checked','approved','live','retired','rejected')),
  add column if not exists subtopic       text,
  add column if not exists tags           text[] not null default '{}',
  add column if not exists entities       text[] not null default '{}',
  add column if not exists origin         text not null default 'human' check (origin in ('template','code','llm','human')),
  add column if not exists template_id    text,
  add column if not exists fact_ids       bigint[] not null default '{}',
  add column if not exists valid_until    date,
  add column if not exists times_used     int not null default 0,    -- times used in a daily bite
  add column if not exists last_used_on   date,
  add column if not exists reject_reason  text;

-- Facts: one row per sourced number. Templates and LLM drafts must point at one.
create table if not exists public.facts (
  id           bigint generated always as identity primary key,
  topic_id     text references public.topics(id),
  entity       text not null,
  metric       text not null,
  value        numeric,
  unit         text,
  period       text not null,
  source_name  text not null,
  url          text not null,
  retrieved_at date not null default current_date
);

create table if not exists public.templates (
  id              text primary key,
  topic_id        text references public.topics(id),
  format          text not null,
  pattern         text not null,
  status          text not null default 'draft' check (status in ('draft','approved','retired')),
  approved_on     date,
  spot_check_rate numeric not null default 0.2
);

-- Filled nightly by refresh_question_stats().
create table if not exists public.question_stats (
  question_id      text primary key references public.questions(id) on delete cascade,
  n                int not null,
  avg_points       numeric not null,
  correct_rate     numeric not null,
  band_calibrated  smallint not null,
  reports          int not null default 0,
  updated_at       timestamptz not null default now()
);

-- "Report a problem" on the reveal panel.
create table if not exists public.question_reports (
  id          bigint generated always as identity primary key,
  question_id text not null references public.questions(id) on delete cascade,
  player_id   uuid references public.players(id) on delete set null,
  reason      text not null check (reason in ('wrong','outdated','unclear','other')),
  note        text check (note is null or char_length(note) <= 280),
  created_at  timestamptz not null default now()
);

-- A question can only be approved or live with a source and an as-of date.
create or replace function public._check_question_sourced()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status in ('approved','live') and not exists (
    select 1 from public.sources s where s.question_id = new.id and s.as_of_date is not null and s.source_name <> ''
  ) and tg_op = 'UPDATE' then
    raise exception 'Question % needs a source with an as-of date before it can be %', new.id, new.status;
  end if;
  return new;
end $$;
drop trigger if exists question_sourced on public.questions;
create trigger question_sourced before update of status on public.questions
  for each row when (old.status is distinct from new.status) execute function public._check_question_sourced();

-- ───────────────────────── Packs: numbered daily bites ─────────────────────────

alter table public.packs add column if not exists bite_number int;
create unique index if not exists packs_one_daily_per_day on public.packs(date) where is_daily;
create unique index if not exists packs_bite_number on public.packs(bite_number) where bite_number is not null;

-- Spoiler guard: future bites and their questions stay hidden until they drop.
create or replace function public._is_future_question(p_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.packs p where p.is_daily and p.date > public.bite_day() and p_id = any(p.question_ids))
$$;

drop policy if exists "packs are public" on public.packs;
create policy "packs are public" on public.packs for select to anon, authenticated
  using (not is_daily or date <= public.bite_day());
drop policy if exists "live questions" on public.questions;
create policy "live questions" on public.questions for select to anon, authenticated
  using (is_live and not public._is_future_question(id));

-- ───────────────────────── Streaks ─────────────────────────

alter table public.players
  add column if not exists streak_current  int not null default 0,
  add column if not exists streak_best     int not null default 0,
  add column if not exists last_daily_date date;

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
  streak_out jsonb := null;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into pk from public.packs where id = p_pack_id;
  if not found then raise exception 'Unknown pack'; end if;
  if pk.is_daily and pk.date > public.bite_day() then raise exception 'This bite has not dropped yet'; end if;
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

  -- Streak: consecutive bite days with today's bite played.
  if pk.is_daily and first and pk.date = public.bite_day() then
    update public.players set
      streak_current = case when last_daily_date = pk.date then streak_current
                            when last_daily_date = pk.date - 1 then streak_current + 1 else 1 end,
      last_daily_date = pk.date
    where id = uid;
    update public.players set streak_best = greatest(streak_best, streak_current) where id = uid;
  end if;

  select * into pl from public.players where id = uid;
  if pk.is_daily then streak_out := jsonb_build_object('current', pl.streak_current, 'best', pl.streak_best); end if;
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
  if pk.is_daily then
    select count(*), count(*) filter (where a.score_total < total) into others, pct
      from public.attempts a where a.pack_id = pk.id and a.is_first and a.player_id <> uid;
  else
    select count(*), count(*) filter (where b.score < total) into others, pct
      from public._window_best(pk.topic_id, 'all') b where b.player_id <> uid;
  end if;

  return jsonb_build_object(
    'attempt_id', att, 'score', total, 'per_question', to_jsonb(per), 'is_first', first,
    'rank_today', standing->'rank', 'players_today', standing->'players',
    'city', pl.city, 'city_rank_today', standing->'city_rank',
    'percentile', case when others > 0 then round(100.0 * pct / others) end,
    'challenge', ch_out, 'streak', streak_out);
end $$;

-- ───────────────────────── Ratings ─────────────────────────
-- Each daily first try becomes a percentile within its bite, blended with the raw
-- score while the field is small (prior weight 20). A player's rating is a
-- recency-weighted (30-day half-life) average of those, shrunk toward 0.5 by
-- 3 phantom average bites, shown out of 1,000. Seasons: calendar months, no decay.

create or replace function public._bite_pcts()
returns table (player_id uuid, pack_id text, bite_date date, score smallint, p numeric, played_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with f as (
    select a.player_id, a.pack_id, pk.date as bite_date, a.score_total, a.created_at,
           count(*) over w as n,
           rank() over (partition by a.pack_id order by a.score_total) - 1 as below,
           count(*) over (partition by a.pack_id, a.score_total) - 1 as ties
    from public.attempts a join public.packs pk on pk.id = a.pack_id
    where a.is_first and pk.is_daily
    window w as (partition by a.pack_id)
  )
  select player_id, pack_id, bite_date, score_total,
         case when n > 1
              then (n * ((below + 0.5 * ties) / (n - 1)) + 20 * score_total / 100.0) / (n + 20)
              else score_total / 100.0 end,
         created_at
  from f
$$;

-- scope: 'all' (decayed, all time) or 'season' (this month, no decay).
create or replace function public._ratings(p_scope text)
returns table (player_id uuid, rating int, bites int, ok boolean)
language sql stable security definer set search_path = '' as $$
  select b.player_id,
         round(1000 * (1.5 + sum(w * b.p)) / (3 + sum(w)))::int,
         count(*)::int,
         count(*) >= 3
  from (
    select x.*, case when p_scope = 'season' then 1.0
                     else power(0.5, (public.bite_day() - x.bite_date) / 30.0) end as w
    from public._bite_pcts() x
    where p_scope <> 'season' or date_trunc('month', x.bite_date) = date_trunc('month', public.bite_day())
  ) b
  group by b.player_id
$$;

-- Boards. scope: 'today' (today's bite score), 'season' or 'all' (ratings).
create or replace function public.daily_board(p_scope text default 'today', p_limit int default 50)
returns table (rank bigint, row_key text, nickname text, city text, value int, detail text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with today as (
    select a.player_id, a.score_total::int as value, a.created_at as tie
    from public.attempts a join public.packs pk on pk.id = a.pack_id
    where pk.is_daily and pk.date = public.bite_day() and a.is_first
  ), rated as (
    select r.player_id, r.rating as value, r.bites, now() - make_interval(days => p.streak_current) as tie
    from public._ratings(case when p_scope = 'season' then 'season' else 'all' end) r
    join public.players p on p.id = r.player_id
    where r.ok
  ), rows as (
    select player_id, value, null::int as bites, tie from today where p_scope = 'today'
    union all
    select player_id, value, bites, tie from rated where p_scope <> 'today'
  )
  select rank() over (order by r.value desc) as rank,
         left(md5(r.player_id::text), 12),
         coalesce(p.nickname, 'Anonymous'), p.city, r.value,
         case when p_scope = 'today' then case when p.streak_current > 1 then '🔥' || p.streak_current end
              when r.bites < 10 then r.bites || ' bites · provisional'
              else r.bites || ' bites' end,
         r.player_id = auth.uid()
  from rows r join public.players p on p.id = r.player_id
  order by r.value desc, r.tie asc
  limit least(greatest(p_limit, 1), 100)
$$;

-- Everything the result screen needs about today's bite, in one call.
create or replace function public.daily_standing(p_pack text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); me smallint; n bigint; r bigint; pct numeric; dist int[];
  pl public.players; rt record; srt record; s_rank bigint; top numeric; rated bigint;
begin
  select a.score_total into me from public.attempts a where a.pack_id = p_pack and a.player_id = uid and a.is_first;
  select count(*) into n from public.attempts a where a.pack_id = p_pack and a.is_first;
  select array_agg(c order by b) into dist from (
    select b, count(a.score_total) c from generate_series(0, 9) b
    left join public.attempts a on a.pack_id = p_pack and a.is_first and least(a.score_total / 10, 9) = b
    group by b) d;
  if me is not null then
    select count(*) + 1 into r from public.attempts a where a.pack_id = p_pack and a.is_first and a.score_total > me;
    select case when count(*) > 0 then round(100.0 * count(*) filter (where a.score_total < me) / count(*)) end into pct
      from public.attempts a where a.pack_id = p_pack and a.is_first and a.player_id <> uid;
  end if;
  select * into pl from public.players where id = uid;
  select * into rt from public._ratings('all') x where x.player_id = uid;
  select * into srt from public._ratings('season') x where x.player_id = uid;
  if rt.rating is not null then
    select count(*), count(*) filter (where x.rating > rt.rating) into rated, top from public._ratings('all') x where x.ok;
    top := case when rated > 0 then greatest(1, ceil(100.0 * (top + 1) / rated)) end;
  end if;
  if srt.rating is not null and srt.ok then
    select count(*) + 1 into s_rank from public._ratings('season') x where x.ok and x.rating > srt.rating;
  end if;
  return jsonb_build_object(
    'score', me, 'rank', r, 'players', n, 'percentile', pct, 'dist', to_jsonb(dist),
    'streak_current', case when pl.last_daily_date >= public.bite_day() - 1 then coalesce(pl.streak_current, 0) else 0 end,
    'streak_best', coalesce(pl.streak_best, 0),
    'rating', rt.rating, 'rating_bites', coalesce(rt.bites, 0), 'top_pct', top,
    'season_rating', srt.rating, 'season_rank', s_rank);
end $$;

-- ───────────────────────── Squads ─────────────────────────
-- A persistent group joined from a WhatsApp link. Today's bite is the squad round;
-- the squad score is the average of members' first tries (at least 3 to rank).

create table if not exists public.squads (
  id         text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  name       text not null check (char_length(name) between 1 and 32),
  created_by uuid references public.players(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.squad_members (
  squad_id  text not null references public.squads(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (squad_id, player_id)
);
create index if not exists squad_members_player_idx on public.squad_members(player_id);
alter table public.squads enable row level security;
alter table public.squad_members enable row level security;
alter table public.facts enable row level security;
alter table public.templates enable row level security;
alter table public.question_stats enable row level security;
alter table public.question_reports enable row level security;

create or replace function public.create_squad(p_name text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sid text;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if (select count(*) from public.squads where created_by = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'That is plenty of squads for one day';
  end if;
  insert into public.players (id) values (uid) on conflict (id) do nothing;
  insert into public.squads (name, created_by) values (left(btrim(p_name), 32), uid) returning id into sid;
  insert into public.squad_members (squad_id, player_id) values (sid, uid);
  return sid;
end $$;

create or replace function public.join_squad(p_code text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not exists (select 1 from public.squads where id = p_code) then raise exception 'No such squad'; end if;
  if (select count(*) from public.squad_members where squad_id = p_code) >= 200 then raise exception 'This squad is full'; end if;
  insert into public.players (id) values (uid) on conflict (id) do nothing;
  insert into public.squad_members (squad_id, player_id) values (p_code, uid) on conflict do nothing;
end $$;

create or replace function public.leave_squad(p_code text)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.squad_members where squad_id = p_code and player_id = auth.uid()
$$;

-- Today's round for one squad: who played, their scores, and the "squad brain"
-- (share of points the squad got on each question).
create or replace function public.squad_today(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with sq as (select * from public.squads where id = p_code),
  pk as (select * from public.packs where is_daily and date = public.bite_day()),
  mem as (
    select m.player_id, coalesce(p.nickname, 'Anonymous') nickname, a.score_total, a.per_question, m.joined_at
    from public.squad_members m join public.players p on p.id = m.player_id
    left join public.attempts a on a.player_id = m.player_id and a.is_first and a.pack_id = (select id from pk)
    where m.squad_id = p_code
  )
  select case when not exists (select 1 from sq) then null else jsonb_build_object(
    'code', (select id from sq), 'name', (select name from sq),
    'members', (select count(*) from mem),
    'is_member', exists (select 1 from mem where player_id = auth.uid()),
    'bite_number', (select bite_number from pk),
    'played', (select count(score_total) from mem),
    'avg', (select round(avg(score_total)) from mem),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('nickname', nickname, 'score', score_total, 'is_me', player_id = auth.uid())
                       order by score_total desc nulls last, joined_at) from mem), '[]'::jsonb),
    'brain', (select jsonb_agg(v order by k) from (
                select k, round(avg((per_question->>k)::numeric)) v
                from mem, generate_series(0, 4) k where per_question is not null group by k) b)
  ) end
$$;

create or replace function public.my_squads()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.squad_today(m.squad_id) order by m.joined_at), '[]'::jsonb)
  from public.squad_members m where m.player_id = auth.uid()
$$;

-- Squad boards. today: average first-try score on today's bite.
-- season: average of the squad's daily averages this month, shrunk toward 50 by 3 days.
create or replace function public.squad_board(p_scope text default 'today', p_limit int default 50)
returns table (rank bigint, code text, name text, value int, detail text, is_mine boolean)
language sql stable security definer set search_path = '' as $$
  with daily as (
    select m.squad_id, pk.date, avg(a.score_total) as avg, count(*) as n
    from public.squad_members m
    join public.attempts a on a.player_id = m.player_id and a.is_first
    join public.packs pk on pk.id = a.pack_id and pk.is_daily
    where case when p_scope = 'today' then pk.date = public.bite_day()
               else date_trunc('month', pk.date) = date_trunc('month', public.bite_day()) end
    group by m.squad_id, pk.date
    having count(*) >= 3
  ), agg as (
    select squad_id,
           case when p_scope = 'today' then round(max(avg))
                else round((3 * 50 + sum(avg)) / (3 + count(*))) end::int as value,
           case when p_scope = 'today' then max(n) || ' played' else count(*) || ' days' end as detail
    from daily group by squad_id
  )
  select rank() over (order by agg.value desc), s.id, s.name, agg.value, agg.detail,
         exists (select 1 from public.squad_members m where m.squad_id = s.id and m.player_id = auth.uid())
  from agg join public.squads s on s.id = agg.squad_id
  order by agg.value desc, s.created_at
  limit least(greatest(p_limit, 1), 100)
$$;

-- ───────────────────────── Reports ─────────────────────────

create or replace function public.report_question(p_question text, p_reason text, p_note text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is not null and (select count(*) from public.question_reports where player_id = uid and created_at > now() - interval '1 day') >= 20 then
    return;
  end if;
  insert into public.question_reports (question_id, player_id, reason, note)
  values (p_question, case when exists (select 1 from public.players where id = uid) then uid end, p_reason, left(p_note, 280));
end $$;

-- ───────────────────────── Nightly jobs ─────────────────────────

-- Answer stats per question from first tries. Re-bands after 30 plays:
-- the observed average is blended with the authored band's prior (weight 20).
create or replace function public.refresh_question_stats()
returns int language plpgsql volatile security definer set search_path = '' as $$
declare k int;
begin
  insert into public.question_stats (question_id, n, avg_points, correct_rate, band_calibrated, reports, updated_at)
  select x.qid, count(*), avg(x.pts), avg((x.pts >= 90)::int),
         case when count(*) < 30 then max(q.band)
              else case when (20 * (array[85, 57, 30])[max(q.band)] + sum(x.pts)) / (20 + count(*)) >= 75 then 1
                        when (20 * (array[85, 57, 30])[max(q.band)] + sum(x.pts)) / (20 + count(*)) >= 40 then 2 else 3 end end,
         (select count(*) from public.question_reports r where r.question_id = x.qid),
         now()
  from (
    select pk.question_ids[o.k::int] as qid, (o.v)::numeric as pts
    from public.attempts a join public.packs pk on pk.id = a.pack_id,
         jsonb_array_elements_text(a.per_question) with ordinality as o(v, k)
    where a.is_first
  ) x join public.questions q on q.id = x.qid
  group by x.qid
  on conflict (question_id) do update set n = excluded.n, avg_points = excluded.avg_points, correct_rate = excluded.correct_rate,
    band_calibrated = excluded.band_calibrated, reports = excluded.reports, updated_at = excluded.updated_at;
  get diagnostics k = row_count;
  return k;
end $$;

-- Fills any empty day in the next p_days with a daily bite built from the bank:
-- 5 different categories (the one whose turn it is to sit out is avoided),
-- easy · medium ×3 · hard (hard last), at least 2 sliders, no other format twice,
-- least-used questions first; a question can return after 180 days.
-- Returns the number of bites created.
create or replace function public.build_daily_bites(p_days int default 7)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare
  d date; num int; cats text[]; bands int[] := array[1, 2, 2, 2, 3];
  picked text[]; topics text[]; fmts text[]; qid text; qfmt text; qtopic text;
  need_sliders int; made int := 0; sitout text;
begin
  select array_agg(id order by sort_order) into cats from public.topics where kind = 'category' and is_live;
  if cats is null or cardinality(cats) < 5 then return 0; end if;
  for off in 0 .. greatest(p_days, 1) - 1 loop
    d := public.bite_day() + off;
    continue when exists (select 1 from public.packs where is_daily and date = d);
    select coalesce(max(bite_number), 0) + 1 into num from public.packs where is_daily;
    sitout := cats[(num - 1) % cardinality(cats) + 1];
    picked := '{}'; topics := '{}'; fmts := '{}';
    for k in 1 .. 5 loop
      need_sliders := 2 - (select count(*) from unnest(fmts) f where f = 'slider')::int;
      qid := null;
      select q.id, q.format, q.topic_id into qid, qfmt, qtopic
      from public.questions q
      left join public.question_stats st on st.question_id = q.id
      where q.status in ('approved','live') and q.is_live
        and q.topic_id = any(cats) and not (q.topic_id = any(topics))
        and coalesce(st.band_calibrated, q.band) = bands[k]
        and q.format not in ('this_or_that','code')
        and (q.valid_until is null or q.valid_until > d)
        and (q.last_used_on is null or q.last_used_on < d - 180)
        and (case when need_sliders >= 6 - k then q.format = 'slider'
                  else q.format = 'slider' or not (q.format = any(fmts)) end)
      order by (q.format = 'slider' and need_sliders > 0) desc, (q.topic_id = sitout), q.times_used, random()
      limit 1;
      exit when qid is null;
      picked := picked || qid; topics := topics || qtopic; fmts := fmts || qfmt;
    end loop;
    if cardinality(picked) = 5 then
      insert into public.packs (id, topic_id, question_ids, date, is_daily, bite_number)
      values ('daily-' || num, 'daily', picked, d, true, num);
      update public.questions set times_used = times_used + 1, last_used_on = d, status = 'live' where id = any(picked);
      made := made + 1;
    else
      raise notice 'Not enough approved questions to build the bite for %', d;
    end if;
  end loop;
  return made;
end $$;

-- ───────────────────────── Privacy ─────────────────────────
-- delete_my_data() already removes the player; squad memberships and reports follow by cascade.

-- ───────────────────────── Permissions ─────────────────────────

revoke all on public.squads, public.squad_members, public.facts, public.templates, public.question_stats, public.question_reports from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.score_answer(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.bite_day(timestamptz) to anon, authenticated;
grant execute on function public.leaderboard(text, text, text, int) to anon, authenticated;
grant execute on function public.get_challenge(text) to anon, authenticated;
grant execute on function public.daily_board(text, int) to anon, authenticated;
grant execute on function public.squad_board(text, int) to anon, authenticated;
grant execute on function public.squad_today(text) to anon, authenticated;
grant execute on function public.my_standing(text, text) to authenticated;
grant execute on function public.daily_standing(text) to authenticated;
grant execute on function public.submit_attempt(text, jsonb, text) to authenticated;
grant execute on function public.create_challenge(uuid, text) to authenticated;
grant execute on function public.create_squad(text) to authenticated;
grant execute on function public.join_squad(text) to authenticated;
grant execute on function public.leave_squad(text) to authenticated;
grant execute on function public.my_squads() to authenticated;
grant execute on function public.report_question(text, text, text) to anon, authenticated;
grant execute on function public.delete_my_data() to authenticated;
-- Internal helpers stay callable inside the definer functions and policies.
grant execute on function public._is_future_question(text) to anon, authenticated;

-- ───────────────────────── Schedule (needs the pg_cron extension) ─────────────────────────
-- In Supabase: Database > Extensions > enable pg_cron, then run this block again.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('databites-build-bites', '0 21 * * *', 'select public.build_daily_bites(7)');      -- 2:30 AM India time
    perform cron.schedule('databites-question-stats', '15 21 * * *', 'select public.refresh_question_stats()');
  end if;
end $$;


-- ───────────── Content ─────────────
-- Generated by scripts/build-seed.ts from lib/content.ts. Safe to run more than once.
-- Run after both migrations.
begin;

insert into public.topics (id, name, kind, colour, dark_colour, icon, hook, is_live, sort_order) values
  ('daily', 'Daily bite', 'daily', '#9FD8B2', '#12302F', null, 'Same 5 questions for everyone, every day', true, 0),
  ('world', 'India vs the world', 'category', '#1D4A4C', '#12302F', null, 'Where India stands', true, 1),
  ('money', 'Money and prices', 'category', '#E8673A', '#A8401C', null, 'Then vs now', true, 2),
  ('cricket', 'Cricket by the numbers', 'category', '#E8673A', '#A8401C', null, 'Records and finals', true, 3),
  ('movies', 'Bollywood and box office', 'category', '#1D4A4C', '#12302F', null, 'Hits, records, crores', true, 4),
  ('food', 'Food', 'category', '#1D4A4C', '#12302F', null, 'What India eats and grows', true, 5),
  ('tech', 'Tech, apps and AI', 'category', '#E8673A', '#A8401C', null, 'Downloads, launches, AI', true, 6),
  ('gcc', 'GCCs and tech jobs', 'extra', '#1D4A4C', '#12302F', null, 'Where the jobs are moving', true, 20),
  ('code', 'Code puzzles', 'extra', '#E9B44C', '#A77A1F', null, 'What does it print?', true, 21),
  ('apps', 'Apps, games and the internet', 'retired', null, null, null, null, false, 90)
on conflict (id) do update set name = excluded.name, kind = excluded.kind, colour = excluded.colour, dark_colour = excluded.dark_colour,
  icon = excluded.icon, hook = excluded.hook, is_live = excluded.is_live, sort_order = excluded.sort_order;
-- Topics not in the launch lineup (the old coming-soon list) are hidden.
update public.topics set is_live = false, kind = 'soon' where id not in ('daily', 'world', 'money', 'cricket', 'movies', 'food', 'tech', 'gcc', 'code', 'apps');

insert into public.questions (id, topic_id, format, question_text, options, answer, explanation, difficulty, band, is_live) values
  ('gcc-1', 'gcc', 'slider', 'How many global capability centres (GCCs) does India have?', '{"min":0,"max":5000,"step":25,"start":1000}'::jsonb, '{"value":2117}'::jsonb, 'India has 2,117 GCCs, run by more than 500 Forbes Global 2000 companies.', 2, 2, true),
  ('gcc-2', 'gcc', 'slider', 'What share of all GCC hiring in India happens in Bengaluru?', '{"min":0,"max":80,"step":1,"start":15,"suffix":"%"}'::jsonb, '{"value":30}'::jsonb, 'Bengaluru takes 30% of GCC hiring. Tier 2 cities are growing fastest.', 2, 2, true),
  ('gcc-3', 'gcc', 'higher_lower', 'Who added more net jobs in India in FY26?', '{"choices":["GCCs","IT services firms"]}'::jsonb, '{"index":0}'::jsonb, 'GCCs added nearly 200,000 net jobs, almost twice the 110,000 added by IT services firms.', 2, 2, true),
  ('gcc-4', 'gcc', 'true_false', 'True or false: India’s GCCs earned more than $90 billion in revenue in FY26.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. GCC revenue reached $98.4 billion in FY26, up from $64.6 billion in FY24.', 2, 2, true),
  ('gcc-5', 'gcc', 'pick_one', 'Roughly how many people work in India’s GCCs?', '{"choices":["0.9 million","1.5 million","2.36 million","5 million"]}'::jsonb, '{"index":2}'::jsonb, 'About 2.36 million professionals worked in India’s GCCs in FY26.', 2, 2, true),
  ('movies-1', 'movies', 'slider', 'How much did India’s box office gross in August 2026, the best month of the year?', '{"min":0,"max":3000,"step":25,"start":900,"prefix":"₹","suffix":" Cr"}'::jsonb, '{"value":1768}'::jsonb, 'August 2026 grossed ₹1,768 Cr, driven by Hanuman Ansh, Toxic and Irumudi.', 2, 2, true),
  ('movies-2', 'movies', 'rank', 'Rank these 2026 months by box office, highest first.', '{"items":["April","August","October","March"]}'::jsonb, '{"order":["August","March","October","April"]}'::jsonb, 'August ₹1,768 Cr, March ₹1,690 Cr, October ₹1,550 Cr, April ₹787 Cr.', 2, 2, true),
  ('movies-3', 'movies', 'higher_lower', 'Which month earned more at India’s box office?', '{"choices":["July 2026","October 2026"]}'::jsonb, '{"index":0}'::jsonb, 'Close call: July grossed ₹1,582 Cr, October ₹1,550 Cr.', 2, 2, true),
  ('movies-4', 'movies', 'slider', 'What share of India’s first-half 2026 box office came from one film, Dhurandhar: The Revenge?', '{"min":0,"max":60,"step":1,"start":8,"suffix":"%"}'::jsonb, '{"value":20}'::jsonb, 'One film took 20% of the first half. The top 15 films took 58%.', 2, 2, true),
  ('movies-5', 'movies', 'true_false', 'True or false: February 2026 was the weakest month at the India box office since February 2023.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. February 2026 grossed only ₹427 Cr.', 2, 2, true),
  ('code-1', 'code', 'code', 'What does this print?', '{"code":"print(len(set([1, 2, 2, 3, 3, 3])))","lang":"Python","choices":["6","3","2","Error"]}'::jsonb, '{"index":1}'::jsonb, 'A set keeps only unique values: {1, 2, 3}, so the length is 3.', 2, 2, true),
  ('code-2', 'code', 'code', 'What does this print?', '{"code":"console.log(0.1 + 0.2 === 0.3)","lang":"JavaScript","choices":["true","false","undefined","NaN"]}'::jsonb, '{"index":1}'::jsonb, 'Floating-point maths makes 0.1 + 0.2 equal 0.30000000000000004, so the comparison is false.', 2, 2, true),
  ('code-3', 'code', 'code', 'What does this print?', '{"code":"print(\"5\" * 3)","lang":"Python","choices":["15","555","Error","\"5\"\"5\"\"5\""]}'::jsonb, '{"index":1}'::jsonb, 'Multiplying a string by a number repeats it: "555".', 2, 2, true),
  ('code-4', 'code', 'code', 'What does this print?', '{"code":"console.log(typeof null)","lang":"JavaScript","choices":["\"null\"","\"undefined\"","\"object\"","Error"]}'::jsonb, '{"index":2}'::jsonb, 'A famous early JavaScript bug kept for compatibility: typeof null is "object".', 2, 2, true),
  ('code-5', 'code', 'code', 'What does this print?', '{"code":"a = [1, 2, 3]\nb = a\nb.append(4)\nprint(len(a))","lang":"Python","choices":["3","4","Error","None"]}'::jsonb, '{"index":1}'::jsonb, 'b and a point to the same list, so appending to b changes a too.', 2, 2, true),
  ('apps-1', 'tech', 'slider', 'How many times had Ludo King been downloaded, all-time, by mid-2025 (in millions)?', '{"min":0,"max":3000,"step":25,"start":300,"suffix":"M"}'::jsonb, '{"value":1250}'::jsonb, 'Ludo King passed 1.25 billion downloads, India’s most downloaded mobile game since 2017.', 2, 2, true),
  ('apps-2', 'tech', 'higher_lower', 'Which was the bigger crowd?', '{"choices":["Wordle: average daily players in 2025","HQ Trivia: most players at one moment, ever"]}'::jsonb, '{"index":0}'::jsonb, 'Wordle averaged about 4.05 million daily players in 2025; HQ Trivia peaked at 2.3 million at once.', 2, 2, true),
  ('apps-3', 'tech', 'true_false', 'True or false: QuizUp, the social quiz app with tens of millions of users, is still running today.', '{}'::jsonb, '{"value":false}'::jsonb, 'False. QuizUp couldn’t make money and was shut down in 2021.', 2, 2, true),
  ('apps-4', 'tech', 'pick_one', 'In which year did India’s games market first pass $1 billion in revenue?', '{"choices":["2019","2022","2025","Not yet"]}'::jsonb, '{"index":2}'::jsonb, 'Revenue reached $1.04 billion in 2025, up 14.8% on the year.', 2, 2, true),
  ('apps-5', 'tech', 'slider', 'How many AI tools had the directory There’s An AI For That indexed by August 2026?', '{"min":0,"max":100000,"step":500,"start":10000}'::jsonb, '{"value":52140}'::jsonb, '52,140 tools, plus 1,463 language models mapped.', 2, 2, true),
  ('world-1', 'world', 'true_false', 'True or false: India passed China as the world’s most populous country in 2023.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. UN estimates put India ahead of China in April 2023, at about 1.43 billion people.', 1, 1, true),
  ('world-2', 'world', 'slider', 'What share of the world’s people lived in India in 2024?', '{"min":0,"max":40,"step":0.5,"start":8,"suffix":"%"}'::jsonb, '{"value":17.8}'::jsonb, 'About 17.8%: 1.45 billion of the world’s 8.16 billion people.', 2, 2, true),
  ('world-3', 'world', 'pick_one', 'By area, India is the world’s ___ largest country.', '{"choices":["2nd","5th","7th","10th"]}'::jsonb, '{"index":2}'::jsonb, '7th, after Russia, Canada, the US, China, Brazil and Australia.', 1, 1, true),
  ('world-4', 'world', 'pick_one', 'With Chandrayaan-3 in August 2023, India became the ___ country to soft-land on the Moon.', '{"choices":["2nd","3rd","4th","6th"]}'::jsonb, '{"index":2}'::jsonb, '4th, after the Soviet Union, the US and China, and the first near the lunar south pole.', 2, 2, true),
  ('world-5', 'world', 'slider', 'India’s coastline was re-measured with a new method in 2023-24. How long is it now, in km?', '{"min":4000,"max":16000,"step":50,"start":6000,"suffix":" km"}'::jsonb, '{"value":11098}'::jsonb, '11,098 km, up from the old figure of 7,516 km, because the new count follows the coast’s curves more finely.', 3, 3, true),
  ('world-6', 'world', 'higher_lower', 'Which country had more people in 2024?', '{"choices":["Pakistan","Brazil"]}'::jsonb, '{"index":0}'::jsonb, 'Pakistan, about 251 million, against Brazil’s 212 million.', 2, 2, true),
  ('world-7', 'world', 'slider', 'How big was India’s economy (GDP) in 2024, in US$ trillion?', '{"min":0,"max":10,"step":0.1,"start":2,"prefix":"$","suffix":" tn"}'::jsonb, '{"value":3.9}'::jsonb, 'About $3.9 trillion, the world’s fifth largest that year.', 2, 2, true),
  ('world-8', 'world', 'rank', 'Rank these countries by population in 2024, largest first.', '{"items":["Brazil","Indonesia","Nigeria","Pakistan"]}'::jsonb, '{"order":["Indonesia","Pakistan","Nigeria","Brazil"]}'::jsonb, 'Indonesia 283M, Pakistan 251M, Nigeria 233M, Brazil 212M.', 2, 2, true),
  ('world-9', 'world', 'true_false', 'True or false: Uttar Pradesh alone has more people than Brazil.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. UP was projected at about 240 million in 2024; Brazil had about 212 million.', 2, 2, true),
  ('world-10', 'world', 'higher_lower', 'Where did a baby born in 2023 have the longer life expectancy?', '{"choices":["India","Bangladesh"]}'::jsonb, '{"index":1}'::jsonb, 'Bangladesh, by roughly two years, despite a lower income per person.', 3, 3, true),
  ('world-11', 'world', 'higher_lower', 'Which country had more internet users in 2023?', '{"choices":["India","United States"]}'::jsonb, '{"index":0}'::jsonb, 'India, with more than twice as many users as the US, though a smaller share of its people are online.', 1, 1, true),
  ('money-1', 'money', 'true_false', 'True or false: 10 grams of 24-carat gold first crossed ₹1 lakh in India in April 2025.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. Prices crossed ₹1,00,000 per 10 g on 22 April 2025.', 2, 2, true),
  ('money-2', 'money', 'pick_one', 'After Budget 2025, income up to how much a year pays no tax under the new regime?', '{"choices":["₹7 lakh","₹10 lakh","₹12 lakh","₹15 lakh"]}'::jsonb, '{"index":2}'::jsonb, '₹12 lakh (₹12.75 lakh for salaried people, with the standard deduction).', 2, 2, true),
  ('money-3', 'money', 'slider', 'What did a litre of petrol cost in Delhi after the March 2024 price cut?', '{"min":50,"max":150,"step":0.5,"start":70,"prefix":"₹"}'::jsonb, '{"value":94.72}'::jsonb, '₹94.72, after a ₹2 cut on 15 March 2024.', 2, 2, true),
  ('money-4', 'money', 'pick_one', 'In June 2025 the RBI cut its repo rate by 0.5 points. To what?', '{"choices":["6.50%","6.00%","5.50%","5.00%"]}'::jsonb, '{"index":2}'::jsonb, '5.50%, a bigger cut than most economists expected.', 3, 3, true),
  ('money-5', 'money', 'slider', 'How many UPI payments were made in calendar year 2024, in billions?', '{"min":0,"max":400,"step":1,"start":40,"suffix":" bn"}'::jsonb, '{"value":172}'::jsonb, 'About 172 billion, up 46% on 2023.', 3, 3, true),
  ('money-6', 'money', 'true_false', 'True or false: in 2023 the RBI began withdrawing ₹2,000 notes from circulation.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. It was announced on 19 May 2023; the notes remain legal tender.', 1, 1, true),
  ('money-7', 'money', 'slider', 'What was India’s GDP per person in 2024, in US dollars?', '{"min":0,"max":10000,"step":50,"start":6000,"prefix":"$"}'::jsonb, '{"value":2700}'::jsonb, 'About $2,700, roughly a fifth of the world average.', 2, 2, true),
  ('money-8', 'money', 'higher_lower', 'Which company was worth more on the stock market at the end of 2024?', '{"choices":["Reliance Industries","Infosys"]}'::jsonb, '{"index":0}'::jsonb, 'Reliance, India’s most valuable listed company, at roughly twice Infosys’s value.', 1, 1, true),
  ('money-9', 'money', 'rank', 'Rank these currencies by their value in rupees in 2025, highest first.', '{"items":["US dollar","UAE dirham","British pound","Euro"]}'::jsonb, '{"order":["British pound","Euro","US dollar","UAE dirham"]}'::jsonb, 'Roughly: pound ₹113, euro ₹97, dollar ₹86, dirham ₹23.', 2, 2, true),
  ('money-10', 'money', 'pick_one', 'What is the biggest banknote the RBI has ever issued?', '{"choices":["₹2,000","₹5,000","₹10,000","₹50,000"]}'::jsonb, '{"index":2}'::jsonb, '₹10,000, printed in 1938 and again in 1954, and withdrawn in 1978.', 3, 3, true),
  ('money-11', 'money', 'true_false', 'True or false: the Sensex first closed above 80,000 in 2024.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. It first closed above 80,000 in early July 2024.', 2, 2, true),
  ('cricket-1', 'cricket', 'pick_one', 'How many international centuries did Sachin Tendulkar score?', '{"choices":["75","89","100","110"]}'::jsonb, '{"index":2}'::jsonb, '100: 51 in Tests and 49 in ODIs.', 1, 1, true),
  ('cricket-2', 'cricket', 'true_false', 'True or false: India beat South Africa in the final of the 2024 T20 World Cup.', '{}'::jsonb, '{"value":true}'::jsonb, 'True, by 7 runs in Barbados on 29 June 2024.', 1, 1, true),
  ('cricket-3', 'cricket', 'slider', 'Rohit Sharma holds the record for the highest score in a men’s ODI. How many runs?', '{"min":150,"max":350,"step":1,"start":200}'::jsonb, '{"value":264}'::jsonb, '264, against Sri Lanka in Kolkata in November 2014.', 2, 2, true),
  ('cricket-4', 'cricket', 'pick_one', 'In the 2023 World Cup semi-final, Virat Kohli broke Tendulkar’s record with his ___th ODI hundred.', '{"choices":["49th","50th","51st","52nd"]}'::jsonb, '{"index":1}'::jsonb, 'His 50th, against New Zealand in Mumbai, passing Tendulkar’s 49.', 2, 2, true),
  ('cricket-5', 'cricket', 'true_false', 'True or false: Royal Challengers Bengaluru won their first IPL title in 2025.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. They beat Punjab Kings in the final on 3 June 2025, in their 18th season.', 2, 2, true),
  ('cricket-6', 'cricket', 'slider', 'By how many runs did India beat the West Indies in the 1983 World Cup final?', '{"min":0,"max":150,"step":1,"start":10}'::jsonb, '{"value":43}'::jsonb, '43 runs, defending just 183 at Lord’s.', 3, 3, true),
  ('cricket-7', 'cricket', 'higher_lower', 'Who took more Test wickets?', '{"choices":["Anil Kumble","Kapil Dev"]}'::jsonb, '{"index":0}'::jsonb, 'Kumble, 619 to Kapil Dev’s 434.', 2, 2, true),
  ('cricket-8', 'cricket', 'pick_one', 'Who won the 2025 ICC Champions Trophy?', '{"choices":["Australia","India","New Zealand","Pakistan"]}'::jsonb, '{"index":1}'::jsonb, 'India, beating New Zealand in the final in Dubai on 9 March 2025.', 1, 1, true),
  ('cricket-9', 'cricket', 'rank', 'Rank these Indians by Test runs, most first.', '{"items":["Sunil Gavaskar","VVS Laxman","Sachin Tendulkar","Rahul Dravid"]}'::jsonb, '{"order":["Sachin Tendulkar","Rahul Dravid","Sunil Gavaskar","VVS Laxman"]}'::jsonb, 'Tendulkar 15,921, Dravid 13,288, Gavaskar 10,122, Laxman 8,781.', 3, 3, true),
  ('cricket-10', 'cricket', 'slider', 'India’s lowest Test total came in Adelaide in December 2020. How many runs?', '{"min":0,"max":150,"step":1,"start":80}'::jsonb, '{"value":36}'::jsonb, '36 all out, with no batter reaching double figures.', 2, 2, true),
  ('cricket-11', 'cricket', 'higher_lower', 'Which team had won more IPL titles by the end of 2025?', '{"choices":["Kolkata Knight Riders","Sunrisers Hyderabad"]}'::jsonb, '{"index":0}'::jsonb, 'KKR with 3 (2012, 2014, 2024). Sunrisers have 1 (2016).', 2, 2, true),
  ('bolly-1', 'movies', 'pick_one', 'Which Indian film has the highest worldwide box office gross?', '{"choices":["Baahubali 2","Dangal","RRR","KGF Chapter 2"]}'::jsonb, '{"index":1}'::jsonb, 'Dangal (2016), at about ₹2,000 crore, much of it from China.', 2, 2, true),
  ('bolly-2', 'movies', 'true_false', 'True or false: ‘Naatu Naatu’ from RRR won the Oscar for Best Original Song.', '{}'::jsonb, '{"value":true}'::jsonb, 'True, at the 95th Academy Awards in March 2023.', 1, 1, true),
  ('bolly-3', 'movies', 'pick_one', 'In which year was Sholay released?', '{"choices":["1970","1975","1980","1985"]}'::jsonb, '{"index":1}'::jsonb, '1975. It ran for more than five years at Mumbai’s Minerva theatre.', 1, 1, true),
  ('bolly-4', 'movies', 'slider', 'About how much did Jawan (2023) gross worldwide, in crore?', '{"min":0,"max":3000,"step":25,"start":500,"prefix":"₹","suffix":" Cr"}'::jsonb, '{"value":1150}'::jsonb, 'About ₹1,150 crore, Shah Rukh Khan’s biggest hit.', 2, 2, true),
  ('bolly-5', 'movies', 'higher_lower', 'Which 2023 film grossed more worldwide?', '{"choices":["Pathaan","Animal"]}'::jsonb, '{"index":0}'::jsonb, 'Pathaan, about ₹1,050 crore, against Animal’s roughly ₹915 crore.', 2, 2, true),
  ('bolly-6', 'movies', 'rank', 'Rank these films by worldwide gross, highest first.', '{"items":["RRR","Pathaan","Dangal","Baahubali 2"]}'::jsonb, '{"order":["Dangal","Baahubali 2","RRR","Pathaan"]}'::jsonb, 'Dangal ~₹2,000 Cr, Baahubali 2 ~₹1,790 Cr, RRR ~₹1,300 Cr, Pathaan ~₹1,050 Cr.', 2, 2, true),
  ('bolly-7', 'movies', 'slider', 'How many Filmfare Best Actor awards has Shah Rukh Khan won?', '{"min":0,"max":15,"step":1,"start":3}'::jsonb, '{"value":8}'::jsonb, '8, level with Dilip Kumar for the most ever.', 3, 3, true),
  ('food-1', 'food', 'true_false', 'True or false: India produces more milk than any other country.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. India makes about a quarter of the world’s milk.', 1, 1, true),
  ('food-2', 'food', 'pick_one', 'Which country grows the most tea?', '{"choices":["India","China","Kenya","Sri Lanka"]}'::jsonb, '{"index":1}'::jsonb, 'China, with India second.', 2, 2, true),
  ('food-3', 'food', 'slider', 'Roughly what share of the world’s rice exports came from India in 2022?', '{"min":0,"max":80,"step":1,"start":15,"suffix":"%"}'::jsonb, '{"value":40}'::jsonb, 'About 40%, more than the next three exporters combined.', 2, 2, true),
  ('food-4', 'food', 'slider', 'How many biryanis were ordered on Swiggy in 2024, in millions?', '{"min":0,"max":300,"step":1,"start":20,"suffix":"M"}'::jsonb, '{"value":83}'::jsonb, 'About 83 million, the most-ordered dish for the ninth year running.', 3, 3, true),
  ('food-5', 'food', 'higher_lower', 'Which fruit does India grow more of, by weight?', '{"choices":["Bananas","Mangoes"]}'::jsonb, '{"index":0}'::jsonb, 'Bananas, about 35 million tonnes a year against about 21 million for mangoes.', 2, 2, true),
  ('food-6', 'food', 'pick_one', 'Roughly what share of the world’s turmeric is grown in India?', '{"choices":["25%","45%","75%","95%"]}'::jsonb, '{"index":2}'::jsonb, 'About 75%. India also eats most of it.', 2, 2, true),
  ('food-7', 'food', 'true_false', 'True or false: India is the world’s largest producer of pulses.', '{}'::jsonb, '{"value":true}'::jsonb, 'True. India grows about a quarter of the world’s pulses, and still imports some.', 2, 2, true),
  ('food-8', 'food', 'rank', 'Rank these Indian crops by 2023-24 production in tonnes, largest first.', '{"items":["Wheat","Maize","Rice","Sugarcane"]}'::jsonb, '{"order":["Sugarcane","Rice","Wheat","Maize"]}'::jsonb, 'Sugarcane ~450M t, rice ~137M t, wheat ~113M t, maize ~38M t.', 2, 2, true),
  ('food-9', 'food', 'slider', 'How much milk was available per person per day in India in 2023-24, in grams?', '{"min":0,"max":1000,"step":5,"start":200,"suffix":" g"}'::jsonb, '{"value":471}'::jsonb, '471 grams a day, well above the world average.', 3, 3, true),
  ('food-10', 'food', 'pick_one', 'Which state grows the most tea in India?', '{"choices":["Assam","West Bengal","Kerala","Tamil Nadu"]}'::jsonb, '{"index":0}'::jsonb, 'Assam, about half of India’s tea.', 1, 1, true),
  ('food-11', 'food', 'higher_lower', 'Where do people drink more tea per person?', '{"choices":["India","United Kingdom"]}'::jsonb, '{"index":1}'::jsonb, 'The UK, at more than twice India’s tea per person.', 2, 2, true),
  ('tech-1', 'tech', 'pick_one', 'In which year did UPI launch?', '{"choices":["2012","2014","2016","2019"]}'::jsonb, '{"index":2}'::jsonb, '2016. NPCI launched it in April, months before demonetisation.', 1, 1, true),
  ('tech-2', 'tech', 'true_false', 'True or false: ChatGPT reached 100 million users about two months after launch.', '{}'::jsonb, '{"value":true}'::jsonb, 'True, by January 2023, then the fastest-growing consumer app on record.', 2, 2, true),
  ('tech-3', 'tech', 'slider', 'How many Aadhaar numbers had been issued by 2024, in crore?', '{"min":0,"max":200,"step":1,"start":60,"suffix":" Cr"}'::jsonb, '{"value":138}'::jsonb, 'About 138 crore, almost one for every person in India.', 2, 2, true),
  ('tech-4', 'tech', 'higher_lower', 'Which launched first in 2016?', '{"choices":["Jio 4G for the public","UPI"]}'::jsonb, '{"index":1}'::jsonb, 'UPI, in April 2016. Jio opened to the public in September.', 3, 3, true),
  ('tech-5', 'tech', 'slider', 'In February 2017, ISRO put a record number of satellites into orbit on one rocket. How many?', '{"min":0,"max":200,"step":1,"start":30}'::jsonb, '{"value":104}'::jsonb, '104, on PSLV-C37, a world record at the time.', 3, 3, true),
  ('tech-6', 'tech', 'rank', 'Rank these Indian companies by the year they were founded, earliest first.', '{"items":["Swiggy","CRED","Infosys","Flipkart"]}'::jsonb, '{"order":["Infosys","Flipkart","Swiggy","CRED"]}'::jsonb, 'Infosys 1981, Flipkart 2007, Swiggy 2014, CRED 2018.', 3, 3, true),
  ('tech-7', 'tech', 'true_false', 'True or false: India’s first 5G mobile services launched in 2022.', '{}'::jsonb, '{"value":true}'::jsonb, 'True, on 1 October 2022.', 2, 2, true)
on conflict (id) do update set topic_id = excluded.topic_id, format = excluded.format, question_text = excluded.question_text,
  options = excluded.options, answer = excluded.answer, explanation = excluded.explanation, difficulty = excluded.difficulty,
  band = excluded.band, is_live = excluded.is_live;

-- checked_on stays empty until a person has re-checked the fact against its source (see REVIEW.md).
insert into public.sources (question_id, source_name, url, as_of_date, checked_by, checked_on) values
  ('gcc-1', 'Nasscom–Zinnov, India GCC Landscape 2026 (FY26)', null, '2026-03-31', null, null),
  ('gcc-2', 'GCC hiring report via Business Today, Jul 2026', null, '2026-07-01', null, null),
  ('gcc-3', 'TeamLease Digital, via TechRepublic, Jun 2026', null, '2026-06-01', null, null),
  ('gcc-4', 'Nasscom–Zinnov, India GCC Landscape 2026', null, '2026-03-31', null, null),
  ('gcc-5', 'Nasscom–Zinnov, India GCC Landscape 2026', null, '2026-03-31', null, null),
  ('movies-1', 'Ormax Media, India Box Office Report, Aug 2026', null, '2026-08-31', null, null),
  ('movies-2', 'Ormax Media, monthly India Box Office Reports, 2026', null, '2026-10-31', null, null),
  ('movies-3', 'Ormax Media, India Box Office Reports', null, '2026-10-31', null, null),
  ('movies-4', 'Ormax Media, India Box Office Report, Jan–Jun 2026', null, '2026-06-30', null, null),
  ('movies-5', 'Ormax Media, India Box Office Report, Feb 2026', null, '2026-02-28', null, null),
  ('code-1', 'Run it yourself in Python 3', null, '2026-11-27', 'run on 2026-11-27', '2026-11-27'),
  ('code-2', 'Run it yourself in any browser console', null, '2026-11-27', 'run on 2026-11-27', '2026-11-27'),
  ('code-3', 'Run it yourself in Python 3', null, '2026-11-27', 'run on 2026-11-27', '2026-11-27'),
  ('code-4', 'Run it yourself in any browser console', null, '2026-11-27', 'run on 2026-11-27', '2026-11-27'),
  ('code-5', 'Run it yourself in Python 3', null, '2026-11-27', 'run on 2026-11-27', '2026-11-27'),
  ('apps-1', 'Sensor Tower, via Pocket Gamer.biz, 2025', null, '2025-06-30', null, null),
  ('apps-2', 'Udonis, 2026; TheWrap, 2020', null, '2026-01-01', null, null),
  ('apps-3', 'Buildd failure stories; Goodreads blog', null, '2021-12-31', null, null),
  ('apps-4', 'Niko Partners, via GameDev.net', null, '2025-12-31', null, null),
  ('apps-5', 'There’s An AI For That homepage, 10 Aug 2026', null, '2026-08-10', null, null),
  ('world-1', 'UN DESA, World Population Prospects', 'https://www.un.org/en/desa/india-overtake-china-world-most-populous-country-april-2023-united-nations', '2023-04-24', null, null),
  ('world-2', 'UN World Population Prospects 2024', 'https://population.un.org/wpp/', '2024-07-11', null, null),
  ('world-3', 'World Bank, land area (AG.LND.TOTL.K2)', 'https://data.worldbank.org/indicator/AG.SRF.TOTL.K2?locations=IN', '2023-12-31', null, null),
  ('world-4', 'ISRO, Chandrayaan-3 mission', 'https://www.isro.gov.in/Chandrayaan3_Details.html', '2023-08-23', null, null),
  ('world-5', 'Ministry of Home Affairs via PIB, coastline re-measurement', 'https://pib.gov.in/', '2025-03-01', null, null),
  ('world-6', 'UN World Population Prospects 2024', 'https://population.un.org/wpp/', '2024-07-11', null, null),
  ('world-7', 'IMF World Economic Outlook, April 2025', 'https://www.imf.org/external/datamapper/NGDPD@WEO/IND', '2025-04-22', null, null),
  ('world-8', 'UN World Population Prospects 2024', 'https://population.un.org/wpp/', '2024-07-11', null, null),
  ('world-9', 'National Commission on Population, projections 2011-2036; UN WPP 2024', 'https://main.mohfw.gov.in/', '2024-07-11', null, null),
  ('world-10', 'UN World Population Prospects 2024', 'https://population.un.org/wpp/', '2024-07-11', null, null),
  ('world-11', 'ITU via World Bank, internet users (IT.NET.USER.ZS)', 'https://data.worldbank.org/indicator/IT.NET.USER.ZS?locations=IN', '2023-12-31', null, null),
  ('money-1', 'India Bullion and Jewellers Association rates, Apr 2025', 'https://ibjarates.com/', '2025-04-22', null, null),
  ('money-2', 'Union Budget 2025-26, Budget speech', 'https://www.indiabudget.gov.in/', '2025-02-01', null, null),
  ('money-3', 'Indian Oil, retail selling prices', 'https://iocl.com/petrol-diesel-price', '2024-03-15', null, null),
  ('money-4', 'RBI Monetary Policy Statement, 6 June 2025', 'https://www.rbi.org.in/', '2025-06-06', null, null),
  ('money-5', 'NPCI statistics, via PIB, Jan 2025', 'https://www.npci.org.in/what-we-do/upi/product-statistics', '2024-12-31', null, null),
  ('money-6', 'RBI press release, 19 May 2023', 'https://www.rbi.org.in/', '2023-05-19', null, null),
  ('money-7', 'IMF World Economic Outlook, April 2025', 'https://www.imf.org/external/datamapper/NGDPDPC@WEO/IND', '2025-04-22', null, null),
  ('money-8', 'NSE market capitalisation, Dec 2024', 'https://www.nseindia.com/', '2024-12-31', null, null),
  ('money-9', 'RBI reference rates, 2025', 'https://www.rbi.org.in/scripts/ReferenceRateArchive.aspx', '2025-06-30', null, null),
  ('money-10', 'RBI, history of Indian banknotes', 'https://www.rbi.org.in/', '1978-01-16', null, null),
  ('money-11', 'BSE, Sensex history', 'https://www.bseindia.com/', '2024-07-04', null, null),
  ('cricket-1', 'ESPNcricinfo, Sachin Tendulkar profile', 'https://www.espncricinfo.com/cricketers/sachin-tendulkar-35320', '2013-11-16', null, null),
  ('cricket-2', 'ICC, T20 World Cup 2024 final', 'https://www.icc-cricket.com/', '2024-06-29', null, null),
  ('cricket-3', 'ESPNcricinfo records, highest ODI scores', 'https://www.espncricinfo.com/records', '2025-06-30', null, null),
  ('cricket-4', 'ICC, Cricket World Cup 2023', 'https://www.icc-cricket.com/', '2023-11-15', null, null),
  ('cricket-5', 'IPL, 2025 final', 'https://www.iplt20.com/', '2025-06-03', null, null),
  ('cricket-6', 'ESPNcricinfo, 1983 World Cup final scorecard', 'https://www.espncricinfo.com/', '1983-06-25', null, null),
  ('cricket-7', 'ESPNcricinfo records, most Test wickets', 'https://www.espncricinfo.com/records', '2025-06-30', null, null),
  ('cricket-8', 'ICC, Champions Trophy 2025', 'https://www.icc-cricket.com/', '2025-03-09', null, null),
  ('cricket-9', 'ESPNcricinfo records, most Test runs', 'https://www.espncricinfo.com/records', '2025-06-30', null, null),
  ('cricket-10', 'ESPNcricinfo, Australia v India, 1st Test 2020', 'https://www.espncricinfo.com/', '2020-12-19', null, null),
  ('cricket-11', 'IPL, past winners', 'https://www.iplt20.com/', '2025-06-03', null, null),
  ('bolly-1', 'Box office trade estimates, via Wikipedia list of highest-grossing Indian films', 'https://en.wikipedia.org/wiki/List_of_highest-grossing_Indian_films', '2025-06-30', null, null),
  ('bolly-2', 'Academy Awards, 95th ceremony', 'https://www.oscars.org/oscars/ceremonies/2023', '2023-03-12', null, null),
  ('bolly-3', 'Wikipedia, Sholay', 'https://en.wikipedia.org/wiki/Sholay', '1975-08-15', null, null),
  ('bolly-4', 'Red Chillies Entertainment, via trade reports', 'https://en.wikipedia.org/wiki/Jawan_(film)', '2023-11-30', null, null),
  ('bolly-5', 'Trade reports, via Wikipedia', 'https://en.wikipedia.org/wiki/List_of_highest-grossing_Indian_films', '2024-01-31', null, null),
  ('bolly-6', 'Trade estimates, via Wikipedia list of highest-grossing Indian films', 'https://en.wikipedia.org/wiki/List_of_highest-grossing_Indian_films', '2025-06-30', null, null),
  ('bolly-7', 'Filmfare Awards records', 'https://www.filmfare.com/', '2025-06-30', null, null),
  ('food-1', 'FAO; Department of Animal Husbandry and Dairying', 'https://dahd.gov.in/', '2024-11-26', null, null),
  ('food-2', 'FAO, via Our World in Data', 'https://ourworldindata.org/agricultural-production', '2023-12-31', null, null),
  ('food-3', 'USDA Foreign Agricultural Service, grain trade data', 'https://fas.usda.gov/data', '2022-12-31', null, null),
  ('food-4', 'Swiggy, How India Swiggy’d 2024', 'https://www.swiggy.com/', '2024-12-17', null, null),
  ('food-5', 'Ministry of Agriculture, horticulture statistics', 'https://agriwelfare.gov.in/', '2024-03-31', null, null),
  ('food-6', 'Spices Board of India', 'https://www.indianspices.com/', '2024-03-31', null, null),
  ('food-7', 'FAO, via Our World in Data', 'https://ourworldindata.org/agricultural-production', '2023-12-31', null, null),
  ('food-8', 'Ministry of Agriculture, final estimates 2023-24', 'https://agriwelfare.gov.in/', '2024-09-25', null, null),
  ('food-9', 'Basic Animal Husbandry Statistics 2024', 'https://dahd.gov.in/', '2024-11-26', null, null),
  ('food-10', 'Tea Board of India', 'https://www.teaboard.gov.in/', '2024-03-31', null, null),
  ('food-11', 'FAO, tea consumption estimates', 'https://www.fao.org/', '2022-12-31', null, null),
  ('tech-1', 'NPCI, UPI', 'https://www.npci.org.in/what-we-do/upi/product-overview', '2016-04-11', null, null),
  ('tech-2', 'UBS study, via Reuters, Feb 2023', 'https://www.reuters.com/', '2023-02-01', null, null),
  ('tech-3', 'UIDAI dashboard', 'https://uidai.gov.in/', '2024-06-30', null, null),
  ('tech-4', 'NPCI; Reliance Jio launch, Sep 2016', 'https://www.npci.org.in/', '2016-09-05', null, null),
  ('tech-5', 'ISRO, PSLV-C37', 'https://www.isro.gov.in/', '2017-02-15', null, null),
  ('tech-6', 'Company filings and histories', 'https://www.mca.gov.in/', '2025-06-30', null, null),
  ('tech-7', 'Department of Telecommunications, via PIB', 'https://pib.gov.in/', '2022-10-01', null, null)
on conflict (question_id, source_name) do update set url = excluded.url, as_of_date = excluded.as_of_date;

-- Bank status: questions in a pack are live; the rest are approved stock for the bite builder.
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'gcc-1';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'gcc-2';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'gcc-3';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'gcc-4';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'gcc-5';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'movies-1';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'movies-2';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'movies-3';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'movies-4';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'movies-5';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'code-1';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'code-2';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'code-3';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'code-4';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'code-5';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'apps-1';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'apps-2';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'apps-3';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'apps-4';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'apps-5';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'world-1';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-28') where id = 'world-2';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-30') where id = 'world-3';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'world-4';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-04') where id = 'world-5';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-29') where id = 'world-6';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-02') where id = 'world-7';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-01') where id = 'world-8';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'world-9';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'world-10';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'world-11';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-04') where id = 'money-1';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-28') where id = 'money-2';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-29') where id = 'money-3';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'money-4';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-30') where id = 'money-5';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-01') where id = 'money-6';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-03') where id = 'money-7';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'money-8';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'money-9';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'money-10';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'money-11';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-02') where id = 'cricket-1';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-28') where id = 'cricket-2';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-30') where id = 'cricket-3';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-29') where id = 'cricket-4';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'cricket-5';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-03') where id = 'cricket-6';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'cricket-7';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'cricket-8';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'cricket-9';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-04') where id = 'cricket-10';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'cricket-11';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-01') where id = 'bolly-1';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-29') where id = 'bolly-2';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-04') where id = 'bolly-3';
update public.questions set status = 'approved', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'bolly-4';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-28') where id = 'bolly-5';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-03') where id = 'bolly-6';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-02') where id = 'bolly-7';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'food-1';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'food-2';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'food-3';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-28') where id = 'food-4';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-30') where id = 'food-5';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'food-6';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-03') where id = 'food-7';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-04') where id = 'food-8';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-01') where id = 'food-9';
update public.questions set status = 'live', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'food-10';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-02') where id = 'food-11';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-03') where id = 'tech-1';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-30') where id = 'tech-2';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-01') where id = 'tech-3';
update public.questions set status = 'approved', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'tech-4';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-11-29') where id = 'tech-5';
update public.questions set status = 'approved', times_used = greatest(times_used, 0), last_used_on = coalesce(last_used_on, null) where id = 'tech-6';
update public.questions set status = 'live', times_used = greatest(times_used, 1), last_used_on = coalesce(last_used_on, '2026-12-02') where id = 'tech-7';

insert into public.packs (id, topic_id, question_ids, date, is_daily, bite_number) values
  ('daily-1', 'daily', array['cricket-2', 'world-2', 'money-2', 'bolly-5', 'food-4']::text[], '2026-11-28', true, 1),
  ('daily-2', 'daily', array['bolly-2', 'money-3', 'cricket-4', 'world-6', 'tech-5']::text[], '2026-11-29', true, 2),
  ('daily-3', 'daily', array['world-3', 'cricket-3', 'tech-2', 'food-5', 'money-5']::text[], '2026-11-30', true, 3),
  ('daily-4', 'daily', array['money-6', 'tech-3', 'bolly-1', 'world-8', 'food-9']::text[], '2026-12-01', true, 4),
  ('daily-5', 'daily', array['cricket-1', 'world-7', 'tech-7', 'food-11', 'bolly-7']::text[], '2026-12-02', true, 5),
  ('daily-6', 'daily', array['tech-1', 'money-7', 'food-7', 'bolly-6', 'cricket-6']::text[], '2026-12-03', true, 6),
  ('daily-7', 'daily', array['bolly-3', 'cricket-10', 'money-1', 'food-8', 'world-5']::text[], '2026-12-04', true, 7),
  ('world-classic', 'world', array['world-1', 'world-4', 'world-9', 'world-11', 'world-10']::text[], null, false, null),
  ('money-classic', 'money', array['money-8', 'money-11', 'money-9', 'money-4', 'money-10']::text[], null, false, null),
  ('cricket-classic', 'cricket', array['cricket-8', 'cricket-5', 'cricket-7', 'cricket-11', 'cricket-9']::text[], null, false, null),
  ('food-classic', 'food', array['food-1', 'food-10', 'food-2', 'food-3', 'food-6']::text[], null, false, null),
  ('gcc-classic', 'gcc', array['gcc-1', 'gcc-2', 'gcc-3', 'gcc-4', 'gcc-5']::text[], null, false, null),
  ('movies-classic', 'movies', array['movies-1', 'movies-2', 'movies-3', 'movies-4', 'movies-5']::text[], null, false, null),
  ('code-classic', 'code', array['code-1', 'code-2', 'code-3', 'code-4', 'code-5']::text[], null, false, null),
  ('tech-classic', 'tech', array['apps-1', 'apps-2', 'apps-3', 'apps-4', 'apps-5']::text[], null, false, null)
on conflict (id) do update set topic_id = excluded.topic_id, question_ids = excluded.question_ids, date = excluded.date,
  is_daily = excluded.is_daily, bite_number = excluded.bite_number;

commit;
