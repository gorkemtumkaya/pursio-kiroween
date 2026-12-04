import { PostHog } from 'posthog-node'
import { version as packageVersion } from '../../package.json'
import type { AnalyticsIdentity } from './analytics-events'
import type { TreeLogEntry } from './llm-handlers'

type SkillPathOutcome = 'completed' | 'rejected' | 'failed'
type LogLevel = 'info' | 'warn' | 'error'

let client: PostHog | undefined
let warnedMissingConfig = false

/** The release from package.json, with the short commit when Vercel provides it, e.g. `0.13.3+007e583`. */
export function appVersion(env: Record<string, string | undefined> = process.env): string {
  const commit = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
  return commit ? `${packageVersion}+${commit}` : packageVersion
}

function posthogLogClient(): PostHog | undefined {
  if (client) return client

  const key = process.env.NUXT_PUBLIC_POSTHOG_KEY
  const host = process.env.NUXT_PUBLIC_POSTHOG_HOST
  if (!key || !host) {
    if (process.env.NODE_ENV !== 'production' && !warnedMissingConfig) {
      warnedMissingConfig = true
      const variable = !key ? 'NUXT_PUBLIC_POSTHOG_KEY' : 'NUXT_PUBLIC_POSTHOG_HOST'
      console.warn(`${variable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${variable} is configured`)
    }
    return undefined
  }

  client = new PostHog(key, {
    host,
    logs: {
      serviceName: 'pursio-nitro',
      serviceVersion: appVersion(),
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'development',
    },
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
  })
  return client
}

export interface SkillPathRequestLog {
  status: number
  /** The Error_Code in the answer's body; absent for a 200. */
  errorCode?: string
  /** The handler's log entry for this request, when it wrote one: stage, reason, provider, model. */
  entry?: TreeLogEntry
  /** The user id of the verified Access_Token; absent before the token was verified. */
  userId?: string
  /** The browser's PostHog ids, when the request sent usable ones. */
  analytics?: AnalyticsIdentity | null
}

export interface SkillPathLogRecord {
  level: LogLevel
  body: string
  attributes: Record<string, string | number>
  /** The PostHog person the log belongs to: the browser's id, else the user id, as the handler's events do. */
  identity: AnalyticsIdentity | null
}

/** The log line for one `/api/tree` answer. Short labels only: never the hobby, keys, tokens or bodies. */
export function skillPathLogRecord(input: SkillPathRequestLog): SkillPathLogRecord {
  const { status, errorCode, entry, userId } = input
  const outcome: SkillPathOutcome = status === 200 ? 'completed' : status >= 500 ? 'failed' : 'rejected'
  const attributes: Record<string, string | number> = { route: '/api/tree', http_status: status, outcome }
  if (errorCode) attributes.error_code = errorCode
  if (entry) {
    attributes.stage = entry.stage
    attributes.reason = entry.reason
    if (entry.provider) attributes.provider = entry.provider
    if (entry.model) attributes.model = entry.model
  }
  if (userId) attributes.user_id = userId

  const identity = input.analytics ?? (userId ? { distinctId: userId } : null)
  const level: LogLevel = outcome === 'completed' ? 'info' : outcome === 'failed' ? 'error' : 'warn'
  return { level, body: `skill_path_generation_${outcome}`, attributes, identity }
}

/** Emits only purpose-written server logs from this module; existing application logs stay local. */
export async function logSkillPathRequest(input: SkillPathRequestLog): Promise<void> {
  const posthog = posthogLogClient()
  if (!posthog) return

  try {
    const { level, body, attributes, identity } = skillPathLogRecord(input)
    const write = () => posthog.logger[level](body, attributes)
    // The context adds posthogDistinctId and sessionId, which link the log to the person and the replay.
    if (identity) posthog.withContext({ distinctId: identity.distinctId, sessionId: identity.sessionId }, write)
    else write()
    await posthog.flush().catch(() => {})
  } catch {
    // Logging must never change the API response.
  }
}
