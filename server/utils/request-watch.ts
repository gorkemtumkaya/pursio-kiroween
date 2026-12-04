import { AsyncLocalStorage } from 'node:async_hooks'
import { DISTINCT_ID_HEADER, SESSION_ID_HEADER } from '../../shared/utils/analytics-identity'
import { readAnalyticsIdentity } from './analytics-events'
import { logRequest, safeLabel, type HandlerLogEntry, type RequestLogInput } from './posthog-logs'

type VerifyToken = (token: string, signal: AbortSignal) => Promise<string | null>

/** Entries a handler logs on a good run. They are not failures, so they never cause a log line. */
const INFO_LABELS = new Set(['processed', 'ignored', 'fresh_timing'])

/** Most entries kept for one request. */
const ENTRIES_MAX = 50

/** The collector of the request that is running. */
const running = new AsyncLocalStorage<(entry: HandlerLogEntry) => void>()

/**
 * Adds a failure to the log line of the request that is running, if there is one. For code deep
 * in a job that has no `log` dependency. `type` is a short fixed label. A failure that happens
 * after the answer was sent is not included.
 */
export function noteRequestFailure(type: string): void {
  try {
    running.getStore()?.({ type })
  } catch {
    // Logging must never break the job.
  }
}

export interface RequestWatchOptions {
  /** The route path, e.g. `/api/account`. */
  route: string
  /** The start of the log body, e.g. `account_delete`. */
  name: string
  /** The request headers with lower-case names. Only the two PostHog id headers are read. */
  headers?: Readonly<Record<string, string | undefined>>
  /** True for a route that also logs its good answers. Default: only errors and logged failures. */
  always?: boolean
}

/**
 * Collects, for one request, what its PostHog log line needs: the verified user and the
 * failures the handler logged. It wraps a handler's dependencies and changes nothing they do.
 */
export interface RequestWatch {
  /** A `log` dependency that keeps each failure entry, then calls the original. */
  log<E extends object>(inner?: (entry: E) => void): (entry: E) => void
  /** A `verifyToken` dependency that keeps the verified user id. */
  verifyToken(inner: VerifyToken): VerifyToken
  /** For a route that verifies the user another way. */
  setUser(userId: string | null | undefined): void
  /**
   * Runs the handler and returns its answer unchanged. Before it returns, it sends the log line
   * when the answer is an error or a failure was logged. Logging never throws.
   */
  run<R extends { status: number; body: unknown }>(handler: () => Promise<R>): Promise<R>
}

export function watchRequest(
  options: RequestWatchOptions,
  send: (input: RequestLogInput) => Promise<void> = logRequest,
): RequestWatch {
  const entries: HandlerLogEntry[] = []
  let userId: string | undefined
  const analytics = readAnalyticsIdentity({
    distinctId: options.headers?.[DISTINCT_ID_HEADER],
    sessionId: options.headers?.[SESSION_ID_HEADER],
  })

  const setUser = (id: string | null | undefined): void => {
    if (typeof id === 'string' && id !== '') userId = id
  }

  const keep = (entry: HandlerLogEntry): void => {
    const label = safeLabel(entry.code) ?? safeLabel(entry.type)
    if (!(label && INFO_LABELS.has(label)) && entries.length < ENTRIES_MAX) entries.push(entry)
  }

  async function finish(result: { status: number; body: unknown }): Promise<void> {
    if (!options.always && result.status < 400 && entries.length === 0) return
    const body = typeof result.body === 'object' && result.body !== null ? (result.body as Record<string, unknown>) : {}
    try {
      await send({
        route: options.route,
        name: options.name,
        status: result.status,
        errorCode: typeof body.error === 'string' ? body.error : undefined,
        entries,
        userId,
        analytics,
      })
    } catch {
      // Logging must never change the API response.
    }
  }

  return {
    log(inner) {
      return (entry) => {
        keep(entry as HandlerLogEntry)
        inner?.(entry)
      }
    },
    verifyToken(inner) {
      return async (token, signal) => {
        const id = await inner(token, signal)
        setUser(id)
        return id
      }
    },
    setUser,
    async run(handler) {
      const result = await running.run(keep, handler)
      await finish(result)
      return result
    },
  }
}
