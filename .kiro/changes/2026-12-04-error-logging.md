# Changes: failures of every route and of the browser's saves reach PostHog

After [2026-12-04-path-log-context.md](2026-12-04-path-log-context.md), only `/api/tree` sent a log line to PostHog. The other 13 routes wrote their failure codes to the server console only, a crash no route handled reached PostHog nowhere, and a failed save in the browser showed a toast and left no trace. The owner asked for all four gaps to be closed, in both repos.

- **Repos and branches:** `pursio-kiroween` (main), `pursio` (main), the same change in both
- **State:** uncommitted
- **Size:** 25 files changed, 5 added, in 4 groups

## Review order

1. G1: the shared log line and the collector. G2 and the routes build on it.
2. G2: uncaught server errors. Small, but it wraps a framework hook.
3. G3 and G4: two browser events. Mechanical once `failureCode` is read.

## Groups

### G1. Every route sends a log line for an error answer or a logged failure

A route's handler already gives short codes to its `log` dependency. A collector per request keeps those entries and the verified user, and the route sends one PostHog log line before it answers. `/api/tree` still logs every answer; the other routes log only when the status is 400 or above, or when the handler logged a failure with a good status (outcome `degraded`, such as an empty videos page after a failed read).

| File | Why it changed |
|---|---|
| [server/utils/posthog-logs.ts:101](../../server/utils/posthog-logs.ts#L101) | `requestLogRecord()` replaces `skillPathLogRecord()`: any route, the `degraded` outcome, `event_type` and `event_id` for Paddle, and `events` (the logged codes, at most 10) when the answer's code alone does not name the failure |
| [server/utils/posthog-logs.ts:68](../../server/utils/posthog-logs.ts#L68) | `safeLabel()`: only a short label (letters, digits, `_ : . -`, at most 80) is sent. Free text is dropped |
| [server/utils/request-watch.ts:59](../../server/utils/request-watch.ts#L59) | New. `watchRequest()` wraps a handler's `log` and `verifyToken`, runs the handler and sends the line. The handler's answer is returned unchanged; a failed send is ignored |
| [server/utils/request-watch.ts:22](../../server/utils/request-watch.ts#L22) | `noteRequestFailure()`: adds a failure from code that has no `log` dependency to the line of the request that is running (AsyncLocalStorage) |
| [server/utils/video/scheduler.ts:156](../../server/utils/video/scheduler.ts#L156), [server/utils/video/runtime.ts:147](../../server/utils/video/runtime.ts#L147) | The fill jobs' failures (`lease_failed`, `queue_failed`, `after_save_failed`, ...) call `noteRequestFailure`, so the drain route's line names them |
| [server/api/tree.post.ts](../../server/api/tree.post.ts) | Uses the collector instead of its own wrapping; `always: true` keeps the line for a good answer |
| [server/api/account.delete.ts](../../server/api/account.delete.ts), [intake.post.ts](../../server/api/intake.post.ts), [fresh.post.ts](../../server/api/fresh.post.ts), [videos.post.ts](../../server/api/videos.post.ts), [videos/fill.post.ts](../../server/api/videos/fill.post.ts) | Collector with the user and the handler's log |
| [server/api/billing/status.get.ts](../../server/api/billing/status.get.ts), [billing/portal.post.ts](../../server/api/billing/portal.post.ts) | The same; the user comes from `verifyUser`, and only the id is kept, never the email |
| [server/api/paddle/webhook.post.ts](../../server/api/paddle/webhook.post.ts), [fresh/check.post.ts](../../server/api/fresh/check.post.ts), [videos/drain.post.ts](../../server/api/videos/drain.post.ts), [waitlist.post.ts](../../server/api/waitlist.post.ts) | Collector with the handler's log; these routes have no user |
| [server/api/founding/availability.get.ts](../../server/api/founding/availability.get.ts), [llm-test.post.ts](../../server/api/llm-test.post.ts) | Collector only: the handler has no log, so the line holds the status and the code |
| [tests/unit/posthog-logs.test.ts](../../tests/unit/posthog-logs.test.ts), [tests/unit/request-watch.test.ts](../../tests/unit/request-watch.test.ts) | The line for each outcome, the dropped free text, when a line is sent, and that logging cannot change or break an answer |
| [tests/unit/fresh-endpoint.test.ts:385](../../tests/unit/fresh-endpoint.test.ts#L385) | The import-boundary test now allows the route to import `request-watch.ts`, checks that this file reaches no Fresh, video or provider code, and skips the `package.json` import when it walks the graph |

- **Log bodies:** `<name>_rejected` (4xx, warn), `<name>_failed` (5xx, error), `<name>_degraded` (good status with a logged failure, error). Names: `account_delete`, `intake`, `fresh`, `fresh_check`, `videos`, `videos_fill`, `videos_drain`, `billing_status`, `billing_portal`, `paddle_webhook`, `founding_availability`, `waitlist`, `llm_test`, and `skill_path_generation` as before.
- **Related, not changed:** every `*-handlers.ts` and `*-runtime.ts`. The handlers decide the codes; the runtimes still write the same lines to the console.
- **Watch for:**
  - An error answer now waits for one request to PostHog (2 s limit, no retry) before it is sent. A good answer of the 13 routes waits for nothing.
  - A 401 is logged as `rejected`. Expired sessions and scans of the webhook URL will show up at warn level.
  - `events` on `fresh_check` and `videos_drain` can name failures that are routine (`quota_refused`, `lease_lost`). If they are too many, add the label to `INFO_LABELS` in [request-watch.ts:9](../../server/utils/request-watch.ts#L9).
  - A webhook that answers 200 but logged `founding_over_limit` is sent as `paddle_webhook_degraded`: a founding sale beyond the limit needs a refund.

### G2. A server error no route handled goes to error tracking

| File | Why it changed |
|---|---|
| [server/plugins/posthog-errors.ts:16](../../server/plugins/posthog-errors.ts#L16) | New Nitro plugin. Wraps the app's `onError`: reports the error, then calls the original, which sends the error answer |
| [server/utils/posthog-logs.ts:174](../../server/utils/posthog-logs.ts#L174) | `reportServerError()` sends `$exception` with `captureExceptionImmediate` and waits for it. `serverErrorProperties()` gives route, method, status, `app_version`, `environment`, `source: server`, and returns null below 500 |

- **Why `onError` and not Nitro's `error` hook:** nothing waits for that hook, and this Vercel preset has no `waitUntil`. The error answer goes out at once, so the function may stop before the report is sent. h3 awaits `onError`.
- **Watch for:** only an answer of 500 or above is reported. A 404 for an unknown URL is not. The person is the browser's PostHog id when the request carries it; else PostHog files the error under no person.

### G3. The browser reports a failed path build

The server cannot log the page's own 90 s time limit or a dropped connection, because it never sees them.

| File | Why it changed |
|---|---|
| [app/utils/analytics.ts:104](../../app/utils/analytics.ts#L104) | `buildFailureProps()`: `code`, `source` (`server`, `timeout`, `network`, `bad_response`, `no_session`), `http_status` for a server answer, `uses_own_key`, `online` |
| [app/composables/useHobbyBuilder.ts:354](../../app/composables/useHobbyBuilder.ts#L354) | Sends `path_build_failed` when the error state is shown. Not for the hobby limit card, and not when the learner left the page |
| [app/composables/useHobbyBuilder.ts:290](../../app/composables/useHobbyBuilder.ts#L290) | The same event with `source: no_session` when there is no token to send |

- **Related, not changed:** [app/utils/tree-client.ts](../../app/utils/tree-client.ts) (`errorCodeFrom` still decides the code and the message the learner sees).

### G4. The browser reports a failed load or save of the account's data

| File | Why it changed |
|---|---|
| [app/utils/cloud-api.ts:51](../../app/utils/cloud-api.ts#L51) | `CloudError` gets a `code`: the Postgres or PostgREST code, `network`, `no_row` or `unknown`. Its message stays the fixed `cloud_request_failed` |
| [app/utils/analytics.ts:50](../../app/utils/analytics.ts#L50) | `failureCode()` turns any thrown value into a short label; `sendCloudFailure()` sends `cloud_request_failed` with `action`, `code`, `online` |
| [app/utils/save-queue.ts:14](../../app/utils/save-queue.ts#L14) | `onFailure` now receives what the write threw, so the progress queue can report the code |
| [app/composables/useCloudStore.ts:126](../../app/composables/useCloudStore.ts#L126) | Each catch reports its action: `load_paths`, `load_profile`, `import_saved_paths`, `archive_hobby`, `restore_hobby`, `delete_hobby`, `undo_delete_hobby`, `save_progress`, `save_weekly_reward`, `reset_progress`, `undo_reset_progress`, `save_profile` |
| [app/composables/useAccountActions.ts:80](../../app/composables/useAccountActions.ts#L80) | `delete_account` with the route's code, `timeout`, `no_session` or `bad_response`; `log_out` with `sign_out_failed` |
| [tests/unit/failure-analytics.test.ts](../../tests/unit/failure-analytics.test.ts) | The codes, the build sources, that no message is ever returned, and the queue's error |

- **Related, not changed:** [app/composables/useChannelMutes.ts](../../app/composables/useChannelMutes.ts), [app/composables/useVideoEvents.ts](../../app/composables/useVideoEvents.ts) (their `onFailure` takes no argument, which still fits the new hook type).
- **Watch for:** the toasts, return values and retry rules are the same. The events are sent after them and cannot throw.

## Not changed on purpose

- **Good answers of the 13 routes are not logged.** `/api/fresh`, `/api/videos` and `/api/billing/status` run on most page loads; a log line each would add a PostHog request to every one.
- **`checkKey` and `poolKey` are never sent.** Both hold the hobby as the learner typed it.
- **`empty_pool` in the video pipeline** stays console-only. It can be a normal result for a narrow skill.
- **Failed video-event and channel-mute saves, and sign-in errors,** send no event. They retry on their own or are the learner's input.
- **`CHANGELOG.md`:** learners see no change. The privacy text already names error reports to PostHog.
- **Source maps and the app version on browser events** (item 5 of the review) and **alerts** (item 6) were not asked for.

## Verification

- **Run:** `yarn typecheck`: clean. `npx vitest run`: 165 files passed, 1 skipped; 1612 tests passed, 16 skipped (before: 163 files, 1582 tests). `yarn build`: the plugin is in the server bundle.
- **Run, end to end:** the dev server with PostHog pointed at a local stand-in. `DELETE /api/account` without a token gave `account_delete_rejected` with the browser ids from the headers; `POST /api/waitlist` with a bad kind gave `waitlist_rejected`; `/api/tree` without a token gave `skill_path_generation_rejected` with `stage` and `reason`; a temporary throwing route gave `$exception` with route, method, status and version. Each arrived before its answer. An unknown URL (404) sent nothing. The temporary route was deleted.
- **Not run:** a request against the real PostHog project; a deploy on Vercel; the browser events in a browser (unit tests only).

## Manual checks before release

- [ ] After deploying, call `DELETE /api/account` without a token (or open Settings in a tab whose session expired). PostHog Logs shows `account_delete_rejected` with `service.version` and the commit.
- [ ] Turn the network off in the browser's dev tools and archive a hobby. PostHog shows `cloud_request_failed` with `action: archive_hobby`, `code: network`, once the network is back.
- [ ] Start a path build and turn the network off. PostHog shows `path_build_failed` with `source: network`.
- [ ] After a few days, look at the volume of `*_rejected` and `*_degraded` lines and move routine labels to `INFO_LABELS` if needed.

## Follow-ups

- Alerts in PostHog on `paddle_webhook_failed`, `paddle_webhook_degraded`, `skill_path_generation_failed` and new error-tracking issues.
- Source maps for the browser bundle, and the app version on browser events.
