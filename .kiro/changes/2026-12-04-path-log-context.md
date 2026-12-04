# Changes: who, why and which release in the path-build log

The PostHog log line for `/api/tree` gave only the route, the HTTP status and the outcome. For a rejected or failed build, the owner could not see which user it was, why it failed, or which release served it. The handler already works out the stage and reason, but until now only wrote them to the server console.

- **Repos and branches:** `pursio` (main)
- **State:** uncommitted
- **Size:** 2 files changed, 1 added, in 2 groups

## Review order

1. G1: what the log line now holds and who it belongs to.
2. G2: how the route collects the user and the reason without changing the handler.

## Groups

### G1. The log line: reason, user, release

| File | Why it changed |
|---|---|
| [server/utils/posthog-logs.ts:13](../../server/utils/posthog-logs.ts#L13) | `appVersion()`: the package version plus the short Vercel commit, such as `0.13.3+007e583`. Only `version` is imported from package.json, so the bundle holds just that string |
| [server/utils/posthog-logs.ts:36](../../server/utils/posthog-logs.ts#L36) | The log client sets `serviceVersion` (shown as `service.version`) and `environment` (`deployment.environment`, from `VERCEL_ENV`) on every log |
| [server/utils/posthog-logs.ts:68](../../server/utils/posthog-logs.ts#L68) | `skillPathLogRecord()`, a pure function: adds `error_code`, `stage`, `reason`, `provider`, `model` and `user_id` when they are known |
| [server/utils/posthog-logs.ts:95](../../server/utils/posthog-logs.ts#L95) | The line is written inside `withContext`, so PostHog adds `posthogDistinctId` and `sessionId` and links the log to the person and the replay. The person is the browser's PostHog id, else the user id, as for `skill_path_generated` |
| [tests/unit/posthog-logs.test.ts](../../tests/unit/posthog-logs.test.ts) | Covers a 422 with every field, a 5xx, a 200, the fallback to the user id, a 401 without a person, and `appVersion` |

- **Watch for:** `user_id` is the Supabase user id, a pseudonymous id that PostHog already receives as the distinct id when the browser sends no ids. The hobby text is not logged.

### G2. The route collects the user and the reason

| File | Why it changed |
|---|---|
| [server/api/tree.post.ts:23](../../server/api/tree.post.ts#L23) | Wraps `verifyToken` and `log` from `llmTreeDeps()`: they keep the verified user id and the last log entry, then call the originals unchanged. The error code comes from the answer's body |

- **Related, not changed:** [server/utils/llm-handlers.ts](../../server/utils/llm-handlers.ts) (`handleTreeRequest` writes the `TreeLogEntry`; its answers and order of calls are unchanged), [server/utils/llm-runtime.ts](../../server/utils/llm-runtime.ts) (`logLlmError` still writes to the console).
- **Watch for:** a 400, 403 or 503 answer has no log entry in the handler, so its line has `error_code` but no `stage` or `reason`. The code alone names the cause there.

## Not changed on purpose

- The handler and its tests: wrapping the deps in the route keeps all of this out of the build logic.
- `CHANGELOG.md`: learners see no change.
- Error capture for the other routes and for the browser's mutations (see the earlier analysis): a separate batch.

## Verification

- **Run:** `yarn typecheck`: clean. `npx vitest run`: 163 files passed, 1 skipped; 1582 tests passed, 16 skipped. `yarn build`: the `tree.post` chunk holds `version = "0.13.3"` and no other package.json fields.
- **Not run:** a real request against PostHog.

## Manual checks before release

- [ ] After deploying, build a path for a non-hobby such as `asdf`. In PostHog Logs, the `skill_path_generation_rejected` line shows `error_code: not_a_hobby`, `stage`, `reason`, `model`, `user_id`, `posthogDistinctId`, and `service.version` with the commit.
- [ ] From that log, the person link opens the right person.
- [ ] Check that `VERCEL_GIT_COMMIT_SHA` is set at runtime ("Automatically expose System Environment Variables" is on by default). Without it, the version is shown without the commit.
