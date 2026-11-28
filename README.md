# Data Bites · databites.live

Free, live trivia on real data. Next.js (App Router) on Vercel, Supabase (Postgres + Realtime), free tiers only.

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the Supabase URL and anon key (optional: without them the game runs in demo mode, nothing is saved)
npm run dev                  # http://localhost:3000
npm test                     # runs the real schema + seed in an in-memory Postgres and plays rounds against it
```

## What's where

| Path | What it does |
| --- | --- |
| `app/page.tsx` | Home: today's numbered bite (or your grid and the countdown), 6 category packs, bonus packs |
| `app/daily` | The shared daily bite: same 5 questions for everyone, once a day, drops 7 AM India time |
| `components/DailyResult.tsx` | Emoji share grid, streak, rank, rating, today's spread, countdown, squads |
| `app/leaderboard` | Today's bite, this month's season, all-time rating, squads |
| `app/s/[code]` | Squad page: join from a WhatsApp link, today's round, squad brain |
| `lib/bank.ts` | Launch question bank (6 categories) and the first week of daily bites |
| `REVIEW.md` | Generated list of facts still to check against their sources |
| `components/Play.tsx` | Question screens (slider, higher/lower, true/false, pick one, rank it, code output) and the reveal panel |
| `components/Result.tsx` | Score dial, medal, live rank and percentile, question tiles, confetti, challenge card, WhatsApp share |
| `components/Leaderboard.tsx` | Today / This week / All time, live updates, animated reordering |
| `app/c/[id]` | Challenge links: open the exact same five questions |
| `app/privacy` | Privacy page and the delete-my-data button |
| `lib/content.ts` | Topics, the prototype questions and every pack (source for `supabase/seed.sql`) |
| `lib/scoring.ts` | Scoring rules (mirrored in SQL; tests check they agree) |
| `supabase/migrations/…_init.sql` | Tables, Row Level Security, scoring/ranking functions, Realtime |
| `supabase/migrations/…_daily_bites.sql` | Daily bites, streaks, ratings and seasons, squads, question bank fields, bite builder, nightly jobs |
| `supabase/seed.sql` | Generated seed. Rebuild with `npm run seed:build` after editing `lib/content.ts` |

## How the important parts work

- **Players** use Supabase anonymous sign-in: a random id kept in the browser, no email or password. It is created only when someone finishes a round.
- **Scores can't be faked.** The browser scores instantly for the reveal, but the database re-scores the answers in `submit_attempt()` and stores that. Players can't write to any table directly, apart from their own nickname and city.
- **Rankings count only a player's first try** at a pack, so replaying the same five questions doesn't climb the board. Replays are labelled "practice round". Days run on India time.
- **Live updates:** every first-try round adds a row to `feed` (nickname, city, score, no player id). The ticker and leaderboards subscribe to it over Realtime.
- **Daily bite:** one numbered 5-question bite a day (1 easy, 3 medium, 1 hard last, at least 2 sliders, 5 of the 6 categories). Future bites and their questions are hidden by the database until they drop. `build_daily_bites(7)` fills empty days from approved stock; with pg_cron it runs nightly.
- **Ratings:** each daily first try becomes a percentile within its bite (blended with the raw score until ~20 people have played), then a 30-day-decayed average shrunk toward average by 3 phantom bites, shown out of 1,000. Seasons are calendar months with no decay. Category packs only feed their own boards.
- **Squads:** average of members' first tries on today's bite, at least 3 to rank.
- **Delete my data** deletes the anonymous user, which cascades to the player, attempts, challenges and feed rows.

## Launch setup

1. **Supabase** (supabase.com, free plan): New project, region *South Asia (Mumbai)*. Then:
   - SQL Editor → paste and run `supabase/migrations/20261127000000_init.sql`, then `supabase/migrations/20261128000000_daily_bites.sql`, then `supabase/seed.sql`.
   - Optional, for the nightly bite builder: Database → Extensions → enable `pg_cron`, then run the daily_bites migration once more.
   - Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**.
   - Project Settings → API: copy the **Project URL** and **anon public** key.
2. **GitHub**: create an empty repo `databites-live` and push this folder.
3. **Vercel** (free Hobby plan): Add New → Project → import `databites-live`. Add env vars
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL=https://databites.live`, `NEXT_PUBLIC_CONTACT_EMAIL`. Deploy.
4. **Domain**: Vercel project → Settings → Domains → add `databites.live` and `www.databites.live`. At your registrar's DNS, add exactly the A and CNAME records Vercel shows.
5. **Test** on a phone via a WhatsApp link before sharing.

## Before launch

- Check the facts listed in `REVIEW.md` against their sources (none of the launch questions has been re-checked by a person yet), then set `checked: true` and rebuild the seed.
- Add a contact email (`NEXT_PUBLIC_CONTACT_EMAIL`) for the privacy page.
- Optional: turn on Supabase's CAPTCHA for anonymous sign-ins if bots show up.
