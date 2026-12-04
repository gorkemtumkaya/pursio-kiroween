# Pursio

**Turn any hobby into a path you can actually follow.**

Type a hobby (bouldering, film photography, guitar...) and Pursio builds a personal skill tree for it. Each skill comes with small quests and videos picked for it from YouTube, so you always know what to learn next and can see how far you've come.

## Why
Getting better at a hobby is hard when content is scattered, you don't know what to learn next, and progress is invisible. Pursio gives you a clear path, a reason to come back every day, and a small companion, Wick, who lights the way.

## Features
- AI-generated skill tree for any hobby
- Small quests for every skill
- Fresh content matched to the skill you're on
- XP, levels and streaks
- Wick, a lantern spirit who dresses for your hobby

## Demo
[Live app](https://kiroween.pursio.fun) · [Demo video](https://youtu.be/0slk35r-H0g)

## Run locally

### What you need
- Node.js 22 and Yarn 1 (classic)
- A Supabase project (free tier is fine)
- An API key for Anthropic or OpenAI

### 1. Install
```sh
yarn install
```
This also points git at the project's hooks in `.githooks/` and generates Nuxt's types.

### 2. Set up Supabase
Follow sections 1 and 2 of [supabase/README.md](supabase/README.md):
- Apply the migrations in `supabase/migrations/` in file-name order.
- Turn on **anonymous sign-ins** and **manual linking**. Every visitor gets an anonymous session, and generated paths are saved to it.
- Add `http://localhost:3000/**` to the redirect URLs.

Google sign-in and custom SMTP are optional. You only need them for signing in with an account.

### 3. Add your keys
```sh
cp .env.example .env
```
Then fill in `.env`. Never commit it.

**Required**

| Variable | Value |
| --- | --- |
| `NUXT_PUBLIC_SUPABASE_URL` | Project URL (Supabase → Project Settings → API) |
| `NUXT_PUBLIC_SUPABASE_ANON_KEY` | The anon (public) key |
| `NUXT_SUPABASE_SERVICE_ROLE_KEY` | The service role key. Server only, never expose it. Used for videos, Fresh, account deletion, the waitlist and billing. |
| `NUXT_LLM_PROVIDER` | `anthropic` or `openai` |
| `NUXT_LLM_MODEL` | A model of that provider, e.g. `claude-haiku-5-5` (the default) or `gpt-5-mini` |
| `NUXT_LLM_API_KEY` | Your API key for that provider |

**Optional**

| Variable | What it turns on |
| --- | --- |
| `NUXT_YOUTUBE_API_KEY` | Skill videos and the Fresh page (YouTube Data API v3). Check it with `node --env-file=.env scripts/check-youtube-key.mjs`. |
| `NUXT_VIDEO_DRAIN_SECRET`, `NUXT_FRESH_CHECK_SECRET` | The video and Fresh background jobs. Choose any long random strings. See below. |
| `NUXT_PUBLIC_POSTHOG_KEY`, `NUXT_PUBLIC_POSTHOG_HOST` | Product analytics. Without them, dev prints a warning and sends no events. |
| `NUXT_PUBLIC_PADDLE_ENV`, `NUXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NUXT_PUBLIC_PADDLE_CHECKOUT_ENABLED`, `NUXT_PADDLE_API_KEY`, `NUXT_PADDLE_WEBHOOK_SECRET` | The `/pricing` page and billing. Use a Paddle **sandbox** account. Everything else works without them. |

### 4. Start
```sh
yarn dev
```
Open http://localhost:3000, type a hobby, and Pursio builds your path.

### Background jobs (optional)
In production, Supabase cron calls the app to fetch videos and Fresh content. It can't reach `localhost`, so run the jobs by hand while developing:
```sh
curl -X POST http://localhost:3000/api/videos/drain -H "x-video-drain-secret: <NUXT_VIDEO_DRAIN_SECRET>"
curl -X POST http://localhost:3000/api/fresh/check -H "x-fresh-check-secret: <NUXT_FRESH_CHECK_SECRET>"
```
To run them on a schedule against a deployed app, see "Video drain job" and "Fresh check job" in [supabase/README.md](supabase/README.md).

### Other commands
| Command | What it does |
| --- | --- |
| `yarn test` | Unit and property tests (Vitest) |
| `yarn typecheck` | Type check |
| `yarn build` | Production build (Vercel preset) |
| `yarn samples` | Rebuild the `/try/<hobby>` sample pages from `data/sample-paths.json` |

## Built with
Nuxt, Supabase and Kiro, and submitted to Kiroween 2026.

## License
Pursio is open source under [AGPL-3.0](LICENSE), so anyone can read, run and improve it, while hosted copies have to stay open too. The Pursio name, logo and Wick are not covered by this license; see [TRADEMARKS.md](TRADEMARKS.md).