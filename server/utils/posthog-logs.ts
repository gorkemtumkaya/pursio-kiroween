import { PostHog } from 'posthog-node'
import { version as packageVersion } from '../../package.json'
import { serverPosthogClient } from './ai-observability'
import type { AnalyticsIdentity } from './analytics-events'

type RequestOutcome = 'completed' | 'degraded' | 'rejected' | 'failed'
type LogLevel = 'info' | 'warn' | 'error'

let client: PostHog | undefined
let warnedMissingConfig = false

/** The release from package.json, with the short commit when Vercel provides it, e.g. `0.13.3+007e583`. */
export function appVersion(env: Record<string, string | undefined> = process.env): string {
  const commit = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
  return commit ? `${packageVersion}+${commit}` : packageVersion
}

function deploymentEnvironment(): string {
  return process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'development'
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
      environment: deploymentEnvironment(),
    },
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
  })
  return client
}

/** One entry a handler gave to its `log` dependency. Handlers only write short fixed labels there. */
export type HandlerLogEntry = Readonly<Record<string, unknown>>

/** The entry fields that are sent on, with their attribute names. `checkKey` holds hobby text and is left out. */
const ENTRY_ATTRIBUTES = [
  ['stage', 'stage'],
  ['reason', 'reason'],
  ['provider', 'provider'],
  ['model', 'model'],
  ['eventType', 'event_type'],
  ['eventId', 'event_id'],
] as const

/** Most entry labels listed in `events`. */
const EVENTS_MAX = 10

/** The value when it is a short label (letters, digits and `_ : . -`), else undefined. Free text never passes. */
export function safeLabel(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9_:.-]{1,80}$/.test(value) ? value : undefined
}

export interface RequestLogInput {
  /** The route path, e.g. `/api/tree`. */
  route: string
  /** The start of the log body, e.g. `skill_path_generation`. */
  name: string
  status: number
  /** The `error` in the answer's body; absent for a good answer. */
  errorCode?: string
  /** What the handler logged as a failure during this request, oldest first. */
  entries?: readonly HandlerLogEntry[]
  /** The user id of the verified Access_Token; absent before the token was verified. */
  userId?: string
  /** The browser's PostHog ids, when the request sent usable ones. */
  analytics?: AnalyticsIdentity | null
}

export interface RequestLogRecord {
  level: LogLevel
  body: string
  attributes: Record<string, string | number>
  /** The PostHog person the log belongs to: the browser's id, else the user id, as the server's events do. */
  identity: AnalyticsIdentity | null
}

/**
 * The log line for one answer of a route. Short labels only: never a hobby, an email, a key, a
 * token or a body. `degraded` is a good status with a logged failure, such as an empty page
 * after a failed read.
 */
export function requestLogRecord(input: RequestLogInput): RequestLogRecord {
  const { status, userId } = input
  const entries = input.entries ?? []
  const outcome: RequestOutcome =
    status >= 500 ? 'failed' : status >= 400 ? 'rejected' : entries.length > 0 ? 'degraded' : 'completed'
  const attributes: Record<string, string | number> = { route: input.route, http_status: status, outcome }
  const errorCode = safeLabel(input.errorCode)
  if (errorCode) attributes.error_code = errorCode

  // The details of the last failure; `events` names every failure when the code alone does not.
  const last = entries.at(-1)
  if (last) {
    for (const [field, attribute] of ENTRY_ATTRIBUTES) {
      const value = safeLabel(last[field])
      if (value) attributes[attribute] = value
    }
  }
  const labels = [...new Set(entries.flatMap((entry) => safeLabel(entry.code) ?? safeLabel(entry.type) ?? []))]
  if (labels.length > 0 && !(labels.length === 1 && labels[0] === errorCode)) {
    attributes.events = labels.slice(0, EVENTS_MAX).join(',')
  }
  if (userId) attributes.user_id = userId

  const identity = input.analytics ?? (userId ? { distinctId: userId } : null)
  const level: LogLevel = outcome === 'completed' ? 'info' : outcome === 'rejected' ? 'warn' : 'error'
  return { level, body: `${input.name}_${outcome}`, attributes, identity }
}

/** Sends one request's log line and waits for it, because a serverless function may stop after the answer. */
export async function logRequest(input: RequestLogInput): Promise<void> {
  const posthog = posthogLogClient()
  if (!posthog) return

  try {
    const { level, body, attributes, identity } = requestLogRecord(input)
    const write = () => posthog.logger[level](body, attributes)
    // The context adds posthogDistinctId and sessionId, which link the log to the person and the replay.
    if (identity) posthog.withContext({ distinctId: identity.distinctId, sessionId: identity.sessionId }, write)
    else write()
    await posthog.flush().catch(() => {})
  } catch {
    // Logging must never change the API response.
  }
}

export interface ServerErrorInput {
  /** The request path without the query string. */
  path: string
  method: string
  /** The status the error answers with; an error without one is a 500. */
  status: number
  analytics?: AnalyticsIdentity | null
}

/** What goes with an uncaught server error, or null for an answer below 500 (a 404 or a refused request is no crash). */
export function serverErrorProperties(input: ServerErrorInput): Record<string, string | number> | null {
  if (input.status < 500) return null
  const properties: Record<string, string | number> = {
    route: input.path,
    method: input.method,
    http_status: input.status,
    app_version: appVersion(),
    environment: deploymentEnvironment(),
    source: 'server',
  }
  if (input.analytics?.sessionId) properties.$session_id = input.analytics.sessionId
  return properties
}

/**
 * Sends an error no route handled to PostHog error tracking, and waits for it. Never throws.
 * Without a browser id PostHog files it under no person.
 */
export async function reportServerError(error: unknown, input: ServerErrorInput): Promise<void> {
  try {
    const properties = serverErrorProperties(input)
    if (!properties) return
    const posthog = serverPosthogClient()
    if (!posthog) return
    await posthog.captureExceptionImmediate(error, { distinctId: input.analytics?.distinctId, properties })
  } catch {
    // Reporting must never change the error answer.
  }
}
