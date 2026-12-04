# Known bugs

What is broken in Pursio right now, and the history of every bug fixed or accepted. Process: global steering `bug-fixes.md`.

IDs are `APP-<AREA>-NN` and are never reused. Severity: **Critical** can be exploited without an account; **High** hits users on the main path or exposes data; **Medium** is a wrong result or a dead end in a less common path; **Low** is minor or latent.

## Bugs with a test

Bug tests are named `BUG-<ID>: …` and marked `it.fails`; list them with `yarn test -t "BUG-"`.

None open.

## Bugs without a test yet

| ID | Severity | Where | What | Suggested fix |
|---|---|---|---|---|
| APP-FRESH-08 | Medium | [server/utils/fresh/check.ts](server/utils/fresh/check.ts) (`sources.length === 0` → `storeAll([], [])`), [schedule.ts](server/utils/fresh/schedule.ts) `isDue` | A check with no Channel_Sources counts as a success, so the hobby is not checked again for 24 h even when sources appear minutes later. Seen 2026-11-17: coffee brewing checked at 20:30 with 0 sources, 2 sources added afterwards, never read. | Don't record a success (or use a short retry, e.g. 1 h) when the key had no sources. Needs a spec change (Req 4.13, 3.5). |
| APP-SEC-02 | Low | [server/utils/llm-handlers.ts](server/utils/llm-handlers.ts) (step 7, `classifyGoal`) | A build request with a `goal` makes one goal classifier call with the default key, and no limit counts it. On a cache hit (a plain profile, and the hobby is cached on that instance) the whole request is uncounted, so one session can repeat it without end. Each call is small (at most 64 output tokens), and each request also saves the path again. Found 2026-12-04 while fixing APP-SEC-01. | Count the classifier call in the shared limiter under its own key, or skip it on a cache hit. |

## Accepted risks

None yet.

## Fixed

### APP-SEC-01 · Medium · Limits on default-key calls were per server instance and per user only
- **Introduced:** 44039d6 (2026-11-08), shipped in v0.2.0
- **Fixed in:** pending. It takes effect only after the migration `20261204000000_rate_limits.sql` is applied and the code is deployed
- **Impact while it existed:** none for users. A script could make a new anonymous user for every build and spread requests over Vercel instances, and so spend the default LLM key beyond 10 builds per user per hour. The only brake was Supabase's limit of 30 anonymous sign-ins per IP per hour. Whether anyone did this was not checked
- **Data / analytics impact:** none
- **Fix:** path builds and intake calls with the default key are counted in Postgres, shared by all instances, for the user, the client address and all users together (a daily cap). Details: `.kiro/changes/2026-12-04-shared-rate-limits.md`, G1
- **Tests:** [tests/unit/spend-limiter.test.ts](tests/unit/spend-limiter.test.ts), [tests/unit/tree-route.test.ts](tests/unit/tree-route.test.ts), [tests/unit/path-intake-route.test.ts](tests/unit/path-intake-route.test.ts), [tests/unit/rate-limits-db.test.ts](tests/unit/rate-limits-db.test.ts)

### APP-FRESH-06 · Medium · One hobby filled the top of the Best section on Fresh
- **Introduced:** 48cbf1a (2026-11-15), shipped in v0.4.0
- **Fixed in:** 1f91d19, v0.5.0
- **Impact while it existed:** under "All skills" the selected path's skills filled the first 8 Best cards; the other hobbies got the last 3 or 4.
- **Data / analytics impact:** none
- **Fix:** no fix of its own. The Fresh rebuild removed the Best_Section: each hobby has its own section and row. The owner confirmed on 2026-12-04 that it is fixed. Details: `.kiro/specs/fresh-v2/changes.md`, G4
- **Tests:** [tests/property/fresh-v2-sections.property.test.ts](tests/property/fresh-v2-sections.property.test.ts), [tests/unit/fresh-v2-view.test.ts](tests/unit/fresh-v2-view.test.ts)

### APP-FRESH-02 · Low · Fresh video card layout needed fixes
- **Introduced:** 48cbf1a (2026-11-15), shipped in v0.4.0
- **Fixed in:** 1f91d19, v0.5.0: the last change to [FreshVideoCard.vue](app/components/fresh/FreshVideoCard.vue). The owner confirmed on 2026-12-04 that it is fixed
- **Impact while it existed:** the card layout on Fresh did not match the mockups. Reported by the owner on 2026-11-17; the details were never written down.
- **Data / analytics impact:** none
- **Fix:** the card was rebuilt with the Fresh page. Details: `.kiro/specs/fresh-v2/changes.md`, G5
- **Tests:** none (layout)

### APP-FRESH-03 · Low · Fresh hero card layout needed fixes
- **Introduced:** 48cbf1a (2026-11-15), shipped in v0.4.0
- **Fixed in:** 1f91d19, v0.5.0: the last change to [FreshHeroCard.vue](app/components/fresh/FreshHeroCard.vue). The owner confirmed on 2026-12-04 that it is fixed
- **Impact while it existed:** the hero card layout on Fresh did not match the mockups. Reported by the owner on 2026-11-17; the details were never written down.
- **Data / analytics impact:** none
- **Fix:** the hero card was rebuilt with the Fresh page. Details: `.kiro/specs/fresh-v2/changes.md`, G7
- **Tests:** none (layout)

### APP-FRESH-07 · High · The Fresh check job never ran in production
- **Introduced:** 6b0f02f (2026-11-15), shipped in v0.4.0: the `fresh-check` cron was scheduled before its Vault secrets existed
- **Fixed in:** production setup, no commit; the date was not recorded. The owner confirmed on 2026-12-02 that Fresh works
- **Impact while it existed:** Fresh never showed "New for your path"; every day it said "No new videos today", and only pool videos from the skill pipeline appeared. Reported 2026-11-17. Every `fresh-check` cron run returned "0 rows", and the `video-drain` job sent no request either.
- **Data / analytics impact:** no Fresh check ran in that period, so no new videos were stored for it
- **Fix:** setup, not code. Cause found on 2026-11-17: Vault had no `video_drain_app_url`, `video_drain_secret` or `fresh_check_secret` (see `supabase/README.md`, "Fresh check job"). Follow-up kept from the open entry: make a silent skip visible, for example with a health check
- **Tests:** none (setup)

### APP-ANALYTICS-01 · Medium · Server analytics events did not join the visitor's funnel
- **Introduced:** 3b19d5c (2026-11-18), shipped in v0.6.0; copied to the intake route in 6338987 (2026-11-21)
- **Fixed in:** pending
- **Impact while it existed:** none for users. Reported as "`intake_shown`, `intake_answered` and `skill_path_generated` never arrive in production"; PostHog showed they did arrive (17, 16, 17 events since 2026-11-22), just not from ad traffic, which never reached `/new`. The real defects: server `$ai_generation` events used the Supabase user id while the browser used PostHog's own id, so for anonymous visitors no server event joined the funnel (0 of 24 server ids had a browser event); and `skill_path_generated` was sent only by the browser after a build of about 20 s, so a closed tab lost it.
- **Data / analytics impact:** server `$ai_generation` events from 2026-11-18 until the deploy sit on separate persons and cannot be joined to anonymous visitors. `skill_path_generated` undercounts builds whose tab closed before the answer. Not backfilled.
- **Fix:** the browser sends its PostHog ids with `/api/intake` and `/api/tree`; the server uses them for its events and sends `skill_path_generated` itself. Details: `.kiro/specs/sample-path/changes.md`, G1
- **Tests:** [tests/unit/analytics-identity.test.ts](tests/unit/analytics-identity.test.ts), [tests/unit/tree-route.test.ts](tests/unit/tree-route.test.ts), [tests/unit/path-intake-route.test.ts](tests/unit/path-intake-route.test.ts), [tests/property/sample-path-identity.property.test.ts](tests/property/sample-path-identity.property.test.ts)

### APP-FRESH-01 · Medium · One skill filled most of the Fresh page
- **Introduced:** 6b0f02f (2026-11-15), shipped in v0.4.0
- **Fixed in:** pending
- **Impact while it existed:** under "All skills" the Best_Section took every pool video of the first window skill before the next, so one skill could show the hero plus 4 or more cards.
- **Data / analytics impact:** none
- **Fix:** at most 3 cards per skill on the page, counted Hero, New, Best (decision D17); none under "For <current skill>". Details: `.kiro/changes/2026-11-17-fresh-layout-and-variety.md`, G2
- **Tests:** [tests/unit/fresh-view-examples.test.ts](tests/unit/fresh-view-examples.test.ts), [tests/property/fresh-sections.property.test.ts](tests/property/fresh-sections.property.test.ts)

### APP-FRESH-04 · Low · "All skills" was not the first Fresh chip
- **Introduced:** 6b0f02f (2026-11-15), shipped in v0.4.0
- **Fixed in:** pending
- **Impact while it existed:** "For <current skill>" sat left of the default chip "All skills".
- **Data / analytics impact:** none
- **Fix:** "All skills" comes first (Req 14.1). Details: `.kiro/changes/2026-11-17-fresh-layout-and-variety.md`, G1
- **Tests:** [tests/unit/fresh-page.test.ts](tests/unit/fresh-page.test.ts), [tests/unit/fresh-view-examples.test.ts](tests/unit/fresh-view-examples.test.ts)

### APP-FRESH-05 · Low · Fresh page was not centered on wide screens
- **Introduced:** 6b0f02f (2026-11-15), shipped in v0.4.0
- **Fixed in:** pending
- **Impact while it existed:** content hugged the left edge with the Sources panel far right, unlike Quests and Profile.
- **Data / analytics impact:** none
- **Fix:** same `mx-auto max-w-360` container as Quests and Profile. Details: `.kiro/changes/2026-11-17-fresh-layout-and-variety.md`, G3
- **Tests:** none (layout); manual check

### APP-PATH-02 · Medium · Side quests and labels overlapped on the path
- **Introduced:** 5e87939 (2026-11-08), shipped in v0.2.0
- **Fixed in:** e2b28c2, v0.6.1
- **Impact while it existed:** next to a side quest, the side quest's title covered the next skill's title, a second side quest sat on the first one's "Side quest" line, and trail dots sat on a skill's status line. Reported by the owner 2026-11-20 (desktop, 454 px column).
- **Data / analytics impact:** none
- **Fix:** a skill with side quests gets a taller gap below it, sized for the side quests and their labels; titles are clamped. Details: `.kiro/changes/2026-11-20-path-label-overlap.md`, G1
- **Tests:** [tests/unit/path-layout.test.ts](tests/unit/path-layout.test.ts), [tests/property/path-layout.property.test.ts](tests/property/path-layout.property.test.ts) (Properties 16, 17, 19, 21)

### APP-PATH-03 · High · A generated path could not be drawn
- **Introduced:** 5e87939 (2026-11-08), shipped in v0.2.0 (the layout rule); reachable since generated trees exist
- **Fixed in:** 3fb52f4, v0.6.2
- **Impact while it existed:** a generated path where a main skill needs a side quest, or where a side quest was listed before the skill it needs, showed only "This path could not be drawn." and could not be used. Seen by the owner 2026-11-20 on "Walking" (`route-planning` requires `first-30-minute-walk`).
- **Data / analytics impact:** none; the saved tree and progress were never changed
- **Fix:** the layout accepts a side quest that needs a later skill and a main skill that needs a side quest drawn above it; generation rejects trees with a bad main-skill order. Details: `.kiro/changes/2026-11-20-path-could-not-be-drawn.md`, G1
- **Tests:** [tests/unit/path-layout.test.ts](tests/unit/path-layout.test.ts), [tests/unit/skill-tree-load.test.ts](tests/unit/skill-tree-load.test.ts)

### APP-PATH-01 · High · Ticking a quest reloaded the skill's videos
- **Introduced:** 9731aae (2026-11-14), shipped in v0.3.0
- **Fixed in:** pending
- **Impact while it existed:** each quest tick or untick in the skill sheet or side panel hid the Watch section and the "Watch how" links, stopped a playing video, restarted the "Finding videos" polling, then showed the videos again.
- **Data / analytics impact:** one extra `/api/videos` request per quest tick; no stored data affected.
- **Fix:** `useSkillVideos` reloads only when the request values change. Details: `.kiro/changes/2026-11-17-videos-reload-on-quest-tick.md`, G1
- **Tests:** [tests/unit/use-skill-videos.test.ts](tests/unit/use-skill-videos.test.ts)
