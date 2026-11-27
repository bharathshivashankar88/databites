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
| `app/page.tsx` | Home: live ticker, topic tiles, coming-soon chips |
| `components/Play.tsx` | Question screens (slider, higher/lower, true/false, pick one, rank it, code output) and the reveal panel |
| `components/Result.tsx` | Score dial, medal, live rank and percentile, question tiles, confetti, challenge card, WhatsApp share |
| `components/Leaderboard.tsx` | Today / This week / All time, live updates, animated reordering |
| `app/c/[id]` | Challenge links: open the exact same five questions |
| `app/privacy` | Privacy page and the delete-my-data button |
| `lib/content.ts` | The 20 seed questions and topics (source for `supabase/seed.sql`) |
| `lib/scoring.ts` | Scoring rules (mirrored in SQL; tests check they agree) |
| `supabase/migrations/…_init.sql` | Tables, Row Level Security, scoring/ranking functions, Realtime |
| `supabase/seed.sql` | Generated seed. Rebuild with `npm run seed:build` after editing `lib/content.ts` |

## How the important parts work

- **Players** use Supabase anonymous sign-in: a random id kept in the browser, no email or password. It is created only when someone finishes a round.
- **Scores can't be faked.** The browser scores instantly for the reveal, but the database re-scores the answers in `submit_attempt()` and stores that. Players can't write to any table directly, apart from their own nickname and city.
- **Rankings count only a player's first try** at a pack, so replaying the same five questions doesn't climb the board. Replays are labelled "practice round". Days run on India time.
- **Live updates:** every first-try round adds a row to `feed` (nickname, city, score, no player id). The ticker and leaderboards subscribe to it over Realtime.
- **Delete my data** deletes the anonymous user, which cascades to the player, attempts, challenges and feed rows.

## Launch setup

1. **Supabase** (supabase.com, free plan): New project, region *South Asia (Mumbai)*. Then:
   - SQL Editor → paste and run `supabase/migrations/20261127000000_init.sql`, then `supabase/seed.sql`.
   - Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**.
   - Project Settings → API: copy the **Project URL** and **anon public** key.
2. **GitHub**: create an empty repo `databites-live` and push this folder.
3. **Vercel** (free Hobby plan): Add New → Project → import `databites-live`. Add env vars
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL=https://databites.live`, `NEXT_PUBLIC_CONTACT_EMAIL`. Deploy.
4. **Domain**: Vercel project → Settings → Domains → add `databites.live` and `www.databites.live`. At your registrar's DNS, add exactly the A and CNAME records Vercel shows.
5. **Test** on a phone via a WhatsApp link before sharing.

## Before launch

- Fill in source URLs and as-of dates in the `sources` table (only one has a date today).
- Add a contact email (`NEXT_PUBLIC_CONTACT_EMAIL`) for the privacy page.
- Optional: turn on Supabase's CAPTCHA for anonymous sign-ins if bots show up.
