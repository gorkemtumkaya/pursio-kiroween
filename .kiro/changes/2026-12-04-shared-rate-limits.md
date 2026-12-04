# Changes: limits on default-key calls are shared and hold against new anonymous users (APP-SEC-01)

The limit on path builds with the default LLM key lived in the memory of each server instance and counted per user only. An anonymous user is free to create, so a script could pass it. The owner asked for the fix on 2026-12-04 and approved the plan in chat: count in Postgres, add a limit per client address and a daily cap for all users together.

- **Repos and branches:** `pursio-kiroween` `main`. The sibling repo `pursio` is not changed (see Follow-ups)
- **State:** uncommitted
- **Status:** 1 of 1 done in code; not live until the migration is applied and the code is deployed
- **Size:** 17 files changed, 7 added (with this file), in 1 group

## Scenarios

"Default key" means the request has no API key of the user. Limits count in a sliding window.

| ID | Starting state | Action | Expected result | Bug | Status |
|---|---|---|---|---|---|
| S1 | A user with 10 builds in the last hour | Builds an 11th path with the default key | 429 `rate_limited`, no model call. Same as before | (must stay) | Done |
| S2 | The same user's requests land on different server instances | Builds an 11th path | 429 `rate_limited`: every instance counts in one table | APP-SEC-01 | Done |
| S3 | A script makes a new anonymous user for every build, from one address; 30 builds in the last hour | Builds a 31st path | 429 `rate_limited`, no model call. Another address is not affected | APP-SEC-01 | Done |
| S4 | All users together made as many builds in 24 hours as the daily cap (default 500) | Anyone builds with the default key | 429 `daily_limit`, no model call. The page says "We've reached today's limit for building trees. Try again later, or add your own API key in Settings." | APP-SEC-01 | Done |
| S5 | The daily cap is reached, or the user is over a limit | Builds with their own API key | The build runs and counts against nothing. Same as before | (must stay) | Done |
| S6 | The user is over a limit, or the cap is reached | Asks for a plain path that is in the cache | The cached path is served and counts against nothing. Same as before | (must stay) | Done |
| S7 | Any | The limit store fails or does not answer within 8 s | 502 `generation_failed`, no model call. The log line has stage `limit_check` and reason `spend_limit_error` or `spend_limit_timeout` | APP-SEC-01 | Done |
| S8 | A user with 30 intake calls in the last hour | Sends another Note to intake, with any key | 429 `rate_limited`. The page builds without the profile, as for any intake failure. Same as before | (must stay) | Done |
| S9 | 90 intake calls from one address in the last hour, or the intake daily cap (default 1500) is reached | Sends a Note with the default key | 429 `rate_limited` (address) or 429 `daily_limit` (cap), no model call. The page builds without the profile | APP-SEC-01 | Done |
| S10 | The intake daily cap is reached | Sends a Note with their own API key | Intake runs. It counts for the user only (30 an hour), not for the address or the cap | (must stay) | Done |
| S11 | A user was refused 20 times at their own limit | Another user builds from the same address | The build runs: a refused call counts against no key | APP-SEC-01 | Done |
| S12 | A script takes a new IPv6 address of its /64 network for every build | Builds a 31st path in an hour | 429 `rate_limited`: an IPv6 address counts as its /64 network | APP-SEC-01 | Done |
| S13 | Local development without the Service_Role_Key | Builds a path | The limits count in the memory of the process, as before the fix. One console warning `[limits] store_not_configured` | (must stay) | Done |

## Review order

1. The migration: everything else trusts what `rate_limit_consume` answers, and it could not be run here.
2. `spend-limiter.ts`: the three keys and the address key.
3. The two handlers: where the limiter is asked and what each answer becomes.
4. Runtime wiring, the error code and its message.

## Groups

### G1. Default-key calls are counted in Postgres, for the user, the address and the whole app (APP-SEC-01, S2 to S4, S7, S9, S11, S12)

**Cause:** [server/utils/rate-limiter.ts:17](../../server/utils/rate-limiter.ts#L17) keeps its counts in a `Map` of the process, and the tree route gave it the user id only. Each Vercel instance had its own counts, and each new anonymous user started at zero. A shared counter alone would not have fixed it, because the key was still the user. So one call is now counted against three keys at once, in one SQL function, and only when all three are under their limit.

| File | Why it changed |
|---|---|
| [supabase/migrations/20261204000000_rate_limits.sql:34](../../supabase/migrations/20261204000000_rate_limits.sql#L34) | New. `rate_limit_consume(p_checks)` counts one call against every key or against none, and answers which check stopped it. An advisory lock per key, taken in key order, serializes instances. Table `rate_limit_hits`, server-only. Cron job `rate-limit-cleanup` deletes rows after 25 hours |
| [server/utils/spend-limiter.ts:110](../../server/utils/spend-limiter.ts#L110) | New. `createSpendLimiter` builds the three checks (`<route>:user:<id>`, `<route>:ip:<address>`, `<route>:global`) and names the limit that stopped a call. A call with the user's own key sends the user check only |
| [server/utils/spend-limiter.ts:91](../../server/utils/spend-limiter.ts#L91) | `ipLimitKey`: an IPv4 address as it is, an IPv6 address as its /64 network, `unknown` without one |
| [server/utils/spend-limiter.ts:132](../../server/utils/spend-limiter.ts#L132) | `createMemoryLimitStore`: the same rules in memory, for tests and for local development |
| [server/utils/spend-limiter-pg.ts](../../server/utils/spend-limiter-pg.ts) | New. Calls the SQL function with the service-role client. Any error or odd answer throws a fixed label |
| [server/utils/spend-runtime.ts:55](../../server/utils/spend-runtime.ts#L55) | New. The numbers per route (tree 10 per user, 30 per address; intake 30 and 90; caps from config) and the store. Falls back to memory when the Service_Role_Key is missing |
| [server/utils/llm-handlers.ts:272](../../server/utils/llm-handlers.ts#L272) | Step 4 asks the shared limiter with the user and the client address, under the 8 s limit of the hobby check. `global` gives `daily_limit`; an undecided check refuses the build |
| [server/utils/intake-handlers.ts:175](../../server/utils/intake-handlers.ts#L175) | The same for intake, inside its 5 s budget. `resolveIntakeConfig` now says whether the key is the user's, so an own-key call counts for the user only |
| [server/api/tree.post.ts](../../server/api/tree.post.ts), [server/api/intake.post.ts](../../server/api/intake.post.ts) | Read the client address as `videos.post.ts` does and pass it on |
| [server/utils/llm-runtime.ts](../../server/utils/llm-runtime.ts), [server/utils/intake-runtime.ts](../../server/utils/intake-runtime.ts) | Use `treeSpendLimiter()` and `intakeSpendLimiter()` instead of an in-memory limiter each |
| [shared/types/llm.ts:15](../../shared/types/llm.ts#L15), [shared/utils/llm.ts:13](../../shared/utils/llm.ts#L13), [app/utils/tree-client.ts:56](../../app/utils/tree-client.ts#L56) | New error code `daily_limit` (429) and its sentence. The existing `rate_limited` sentence says "You've built a lot of trees", which is wrong when the whole app is at its cap |
| [nuxt.config.ts:85](../../nuxt.config.ts#L85) | `llmTreeDailyCap` (500) and `llmIntakeDailyCap` (1500), set with `NUXT_LLM_TREE_DAILY_CAP` and `NUXT_LLM_INTAKE_DAILY_CAP` |
| [tests/unit/spend-limiter.test.ts](../../tests/unit/spend-limiter.test.ts) | New. Each limit, two instances over one store, refused calls count nothing, the windows, own key, the address key, the cap parser, the Postgres store's argument and error handling |
| [tests/unit/tree-route.test.ts:210](../../tests/unit/tree-route.test.ts#L210), [tests/unit/path-intake-route.test.ts:339](../../tests/unit/path-intake-route.test.ts#L339) | S2 to S5, S7, S9, S10 through the handlers. The intake test of 30 an hour now uses the shared limiter |
| [tests/unit/rate-limits-db.test.ts](../../tests/unit/rate-limits-db.test.ts) | New. The migration's grants and cleanup as text, always; the function's behaviour against a local Supabase stack, skipped without one |
| [tests/support/tree-deps.ts:121](../../tests/support/tree-deps.ts#L121) | The fake limiter has the new shape. The old `limiter` option (a limit per user id) still works, so the existing tree tests are unchanged; `spendLimiter` takes a full one |
| [tests/unit/conventions.test.ts:368](../../tests/unit/conventions.test.ts#L368) | `spend-runtime.ts` joins the files that may name the Service_Role_Key |
| [supabase/README.md](../../supabase/README.md) | Migration 16, the two new keys, and the note on the anonymous sign-in limit |
| [KNOWN_BUGS.md](../../KNOWN_BUGS.md), [CHANGELOG.md](../../CHANGELOG.md) | APP-SEC-01 moved to Fixed and APP-SEC-02 added; one line for users under Unreleased |

- **Must not change:**
  - S1: 10 builds per user per hour, and 429 `rate_limited` with the same sentence.
  - S5, S6: a build with the user's own key and a cache hit count against nothing.
  - S8: 30 intake calls per user per hour with any key, and intake never uses up the build limit (spec: path-intake, Req 2.3, 2.16).
  - The limiter is asked after the hobby limit and the cache, and before the prompt and the model call. The existing property tests pin this order.
  - A call counted before a model failure stays counted, as before.
- **Related, not changed:**
  - [server/utils/rate-limiter.ts](../../server/utils/rate-limiter.ts): still used by the videos, fresh and waitlist routes.
  - [server/utils/video/request-guards.ts:62](../../server/utils/video/request-guards.ts#L62): the other address key (`rateLimitKey`); it keeps a full IPv6 address.
  - [supabase/migrations/20261110000100_video_pipeline.sql:53](../../supabase/migrations/20261110000100_video_pipeline.sql#L53): `video_quota_reserve`, the pattern this follows.
  - [app/composables/useHobbyBuilder.ts](../../app/composables/useHobbyBuilder.ts): shows the sentence of any error code, so `daily_limit` needed no change there.
- **Watch for:**
  - **Rollout order.** Apply the migration before the deploy. With the Service_Role_Key set and no function, every default-key build answers 502 and every intake call fails (the page then builds without a profile, and that build fails too).
  - **The SQL was not run.** No Postgres, Supabase CLI or Docker daemon was available here. The function was checked by reading only. See Manual checks.
  - **The address comes from `x-forwarded-for`.** Vercel overwrites that header, so a client cannot choose its address there. Behind a host that passes the header through, the address limit could be skipped; the daily cap would still hold.
  - **Shared networks.** 30 builds an hour is for the whole address: an office, a school, or a mobile carrier's shared address.
  - **Personal data.** `rate_limit_hits` holds user ids and client addresses (an IPv6 address as its /64) for up to 25 hours, readable by the service role only.
  - **The cap is a sliding 24 hours**, not a calendar day, so "today's limit" frees up bit by bit.
  - **One more file names the Service_Role_Key.** The convention test allowed four; it now allows five.
  - A timed-out limiter call may still be counted in the database although the build was refused.

## Decisions

1. **Where the limit is counted.** Decided 2026-12-04 by the owner: in Postgres, shared by all instances. Affects S2.
2. **Limit per client address.** Decided 2026-12-04 by the owner: 30 path builds per address per hour. Affects S3, S12.
3. **A daily cap for all users together.** Decided 2026-12-04 by the owner: yes. The owner gave the cost (about $0.010 and $0.005 a call) and no number, so the defaults are the agent's: 500 builds and 1500 intake calls in 24 hours, which is at most about $12.50 a day if the first cost is a build and the second an intake call. Both are environment keys. Affects S4, S9.
4. **The message at the daily cap.** Decided 2026-12-04 by the owner (the plan's recommendation): a new code `daily_limit` with its own sentence that still points to the user's own key. Affects S4.
5. **When the limit store fails.** Decided 2026-12-04 by the owner (the plan's recommendation): refuse the call, as the hobby limit check does. Affects S7.
6. **CAPTCHA on anonymous sign-in.** Decided 2026-12-04 by the owner (the plan's recommendation): not now. The caps bound the cost; revisit on abuse.
7. **A spend limit on the provider key.** Dropped 2026-12-04: the owner could not find a limit per key in the provider console.
8. **Intake per address.** The agent's choice, not asked: 90 an hour, the same 3 to 1 as the limits per user (30 intake calls to 10 builds). Affects S9.
9. **Own-key intake calls.** The agent's choice, not asked: they keep the limit per user (Req 2.3) and skip the address limit and the cap, because they do not spend the default key. Affects S10.
10. **IPv6 counts as its /64 network.** The agent's choice, not asked. Affects S12.

## Not changed on purpose

- **The videos, fresh and waitlist limiters stay in memory.** They guard reads at 60 a minute and one insert, not model calls; a database round trip on each would cost more than it protects. Provider search is already capped per day in Postgres.
- **The goal classifier call.** A build request with a `goal` makes one small model call that no limit counts, also on a cache hit. It is a separate bug, now APP-SEC-02 in `KNOWN_BUGS.md`, and not fixed here.
- **`.env.example`.** The agent's permissions deny reading that file, so the two new keys are not in it. See Follow-ups.
- **The feature specs.** `ai-skill-tree-generation` and `path-intake` still describe a limit per user only.

## Verification

- **Run:** `yarn test`: 167 files passed, 1 skipped; 1671 tests passed, 20 skipped (the live database suites, which need a local Supabase stack). 2 of the test files are new.
- **Run:** `yarn typecheck`: no errors.
- **Not run:** the migration against any database; the live suite in `rate-limits-db.test.ts`; the app in a browser. The project has no lint script.

## Manual checks before release

- [ ] Apply `20261204000000_rate_limits.sql` to a local or branch database first. In the SQL editor: `select public.rate_limit_consume('[{"key":"check:a","limit":2,"window_s":60}]'::jsonb);` three times gives `-1`, `-1`, `0`. Then `delete from public.rate_limit_hits where limit_key like 'check:%';`.
- [ ] With a local stack, run `yarn test tests/unit/rate-limits-db.test.ts` with the three `SUPABASE_TEST_*` keys set: the 4 live tests pass, including the one with 20 concurrent calls.
- [ ] `select jobname, schedule from cron.job where jobname = 'rate-limit-cleanup';` shows one job.
- [ ] S1 after the deploy: build 11 new hobbies in an hour without an API key (archive as needed for the hobby limit). The 11th shows "You've built a lot of trees this hour".
- [ ] S4: set `NUXT_LLM_TREE_DAILY_CAP=0` on a preview deploy. A build shows the daily limit sentence; a build with an own key works.
- [ ] S2: `select limit_key, count(*) from public.rate_limit_hits group by 1;` after a build shows one row each for `tree:user:…`, `tree:ip:…` and `tree:global`, and the address is the visitor's, not Vercel's.

## Follow-ups

- Add `NUXT_LLM_TREE_DAILY_CAP=500` and `NUXT_LLM_INTAKE_DAILY_CAP=1500` to `.env.example`.
- Make the same change in the sibling repo `pursio`, if it should stay in step as in earlier batches.
- APP-SEC-02: count or skip the goal classifier call.
- Update the limit wording in the `ai-skill-tree-generation` and `path-intake` requirements.
- Watch the PostHog log lines of `/api/tree` for `rate_limited_ip` and `daily_limit` to see whether 30 per address or the caps are too tight.
