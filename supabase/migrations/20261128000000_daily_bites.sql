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
