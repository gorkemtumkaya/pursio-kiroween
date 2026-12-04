import type { PostHog } from 'posthog-js'
import { DISTINCT_ID_HEADER, SESSION_ID_HEADER, usableAnalyticsId } from '#shared/utils/analytics-identity'

export type AnalyticsEvent =
  | 'landing_viewed'
  | 'hero_hobby_submitted'
  | 'example_hobby_clicked'
  | 'demo_clicked'
  | 'waitlist_joined'
  // Path intake (spec: path-intake, Requirement 14). Field names, counts and booleans only.
  | 'intake_shown'
  | 'intake_chip_removed'
  | 'intake_answered'
  | 'intake_skipped'
  | 'intake_failed'
  // Free plan hobby limit: the card on the new hobby page. No properties.
  | 'hobby_limit_shown'
  | 'hobby_limit_checkout_clicked'
  // Sample path pages (spec: sample-path, Requirement 11). Hobby, utm and flags only, never the note.
  | 'sample_viewed'
  | 'sample_skill_opened'
  | 'sample_mine_opened'
  | 'sample_build_clicked'
  // Failures the learner sees. Short labels only: an action, a code, a status. Never a message.
  | 'path_build_failed'
  | 'cloud_request_failed'

export type AnalyticsProps = Readonly<Record<string, string | number | boolean | readonly string[]>>
export type AnalyticsClient = Pick<PostHog, 'capture'>

/** Sends one event, or does nothing. Never logs, never throws (Req 15.2, 15.6, 15.7). */
export function sendEvent(
  client: AnalyticsClient | null | undefined,
  event: AnalyticsEvent,
  properties?: AnalyticsProps,
): void {
  if (!client) return
  try {
    client.capture(event, properties)
  } catch {
    // Analytics must never block the learner.
  }
}

/**
 * A short label for a failed request, for analytics only. The error's message is never used:
 * a failed Supabase call gives its own code, a route's error answer gives its `error` code or
 * `http_<status>`, an aborted request gives `aborted`.
 */
export function failureCode(error: unknown): string {
  const record = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {}
  const safe = (value: unknown): string | null =>
    typeof value === 'string' && /^[A-Za-z0-9_:]{1,40}$/.test(value) ? value : null
  if (record.name === 'CloudError') return safe(record.code) ?? 'unknown'
  if (record.name === 'AbortError') return 'aborted'
  if (record.message === 'no_session') return 'no_session'
  const data = typeof record.data === 'object' && record.data !== null ? (record.data as Record<string, unknown>) : {}
  const code = safe(data.error)
  if (code !== null) return code
  const status = record.status ?? record.statusCode
  if (typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599) return `http_${status}`
  return 'unknown'
}

/** What the learner was doing when a request to the account's data failed. */
export type CloudAction =
  | 'load_paths'
  | 'load_profile'
  | 'import_saved_paths'
  | 'archive_hobby'
  | 'restore_hobby'
  | 'delete_hobby'
  | 'undo_delete_hobby'
  | 'save_progress'
  | 'save_weekly_reward'
  | 'reset_progress'
  | 'undo_reset_progress'
  | 'save_profile'
  | 'delete_account'
  | 'log_out'

/** Whether the browser says it is online; true when it cannot tell. Separates a dropped connection from a bug. */
function isOnline(): boolean {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false
  } catch {
    return true
  }
}

/** Sends `cloud_request_failed` for one failed action. `code` is a label from `failureCode`, or a fixed one. */
export function sendCloudFailure(client: AnalyticsClient | null | undefined, action: CloudAction, code: string): void {
  sendEvent(client, 'cloud_request_failed', { action, code, online: isOnline() })
}

/** Where a path build failed, as the browser saw it. */
export type BuildFailureSource = 'no_session' | 'timeout' | 'bad_response' | 'server' | 'network'

/**
 * The properties of `path_build_failed`. `server`: the route answered with an error. `timeout`:
 * the page gave up waiting. `network`: no answer arrived. `bad_response`: a good status with a
 * tree the page could not read. `no_session`: no token to send.
 */
export function buildFailureProps(input: {
  code: string
  /** True when there was no token to send, so no request was made. */
  noSession?: boolean
  /** True when the page's own time limit ended the request. */
  timedOut?: boolean
  /** What `$fetch` threw; undefined when the route answered with a good status. */
  error?: unknown
  usesOwnKey: boolean
}): AnalyticsProps {
  const record = typeof input.error === 'object' && input.error !== null ? (input.error as Record<string, unknown>) : {}
  const rawStatus = record.status ?? record.statusCode
  const status = typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599 ? rawStatus : null
  let source: BuildFailureSource
  if (input.noSession) source = 'no_session'
  else if (input.timedOut) source = 'timeout'
  else if (input.error === undefined) source = 'bad_response'
  else source = status !== null ? 'server' : 'network'
  const props = { code: input.code, source, uses_own_key: input.usesOwnKey, online: isOnline() }
  return status !== null && source === 'server' ? { ...props, http_status: status } : props
}

export type AnalyticsIdSource = Pick<PostHog, 'get_distinct_id' | 'get_session_id'>

/**
 * The browser's PostHog ids as request headers, for the build requests, so the server sends its
 * events under the same person (spec: sample-path, Req 12.1). Empty without a client, for an id
 * that is not usable, or when the client throws. Never used for access or limits.
 */
export function analyticsHeaders(client: AnalyticsIdSource | null | undefined): Record<string, string> {
  if (!client) return {}
  try {
    const distinctId = usableAnalyticsId(client.get_distinct_id())
    if (distinctId === null) return {}
    const headers: Record<string, string> = { [DISTINCT_ID_HEADER]: distinctId }
    const sessionId = usableAnalyticsId(client.get_session_id())
    if (sessionId !== null) headers[SESSION_ID_HEADER] = sessionId
    return headers
  } catch {
    return {}
  }
}

/** Single entry point for Landing_Page analytics (spec: landing-page, Req 15.1). */
export function track(event: AnalyticsEvent, properties?: AnalyticsProps): void {
  try {
    const app = tryUseNuxtApp() as unknown as { $posthog?: AnalyticsClient } | null
    sendEvent(app?.$posthog, event, properties)
  } catch {
    // No Nuxt app (server, tests): nothing to send.
  }
}
