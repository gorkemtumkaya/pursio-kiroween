/**
 * Limits on calls that spend the default LLM key (bug APP-SEC-01). One call counts against
 * three keys at once: the user, the client address and the whole app. The counts live in a
 * LimitStore, which every server instance shares in production (`spend-limiter-pg.ts`).
 *
 * A limit per user alone does not hold, because an anonymous user is free to create. The
 * address limit stops one machine that makes many users; the daily cap bounds the total spend.
 */

/** The limit that stopped a call. */
export type LimitScope = 'user' | 'ip' | 'global'

export interface LimitCheck {
  key: string
  /** Most hits in the window. 0 refuses every call. */
  limit: number
  /** Sliding window in seconds, 1 to 86400. */
  windowS: number
}

export interface LimitStore {
  /**
   * Counts one hit on every key when all of them are under their limit, and returns -1.
   * Otherwise counts nothing and returns the index of the first check at its limit.
   * Throws when it cannot decide.
   */
  consume(checks: readonly LimitCheck[], signal?: AbortSignal): Promise<number>
}

export interface SpendCaller {
  /** From the verified token only, never from the request. */
  userId: string
  clientIp: string | undefined
  /**
   * The call is paid by the user's own key. It counts against the user limit only: it does not
   * spend the default key, so it uses none of the address limit and none of the daily cap.
   */
  ownKey?: boolean
}

export interface SpendLimiter {
  /**
   * Counts one call for this user and address. Null when it was counted, else the limit
   * that stopped it. Throws when it cannot be decided; the caller then refuses the call.
   */
  tryConsume(caller: SpendCaller, signal?: AbortSignal): Promise<LimitScope | null>
}

export interface SpendLimits {
  /** Prefix of the keys, so each route counts on its own: `tree` or `intake`. */
  name: string
  perUser: number
  perIp: number
  /** Window of the user and address limits, in seconds. */
  windowS: number
  /** Calls of all users together in any 24 hours. */
  dailyCap: number
}

const DAY_S = 86_400
const IP_KEY_MAX = 64
/** The order of the checks: the first one at its limit is the one reported. */
const SCOPES: readonly LimitScope[] = ['user', 'ip', 'global']

/** 4 hex digits without leading zeros, or null. */
function hextet(group: string): string | null {
  return /^[0-9a-f]{1,4}$/.test(group) ? Number.parseInt(group, 16).toString(16) : null
}

/** The first four groups of an IPv6 address (its /64 network), or null when it does not parse. */
function ipv6Network(ip: string): string | null {
  const halves = ip.split('::')
  if (halves.length > 2) return null
  const parts = (text: string | undefined): string[] => (text === undefined || text === '' ? [] : text.split(':'))
  const head = parts(halves[0])
  const tail = parts(halves[1])
  // A dotted IPv4 tail (`64:ff9b::192.0.2.1`) fills two groups.
  const width = (list: string[]): number => list.length + (list.at(-1)?.includes('.') ? 1 : 0)
  const missing = 8 - width(head) - width(tail)
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const groups = [...head, ...Array<string>(halves.length === 1 ? 0 : missing).fill('0'), ...tail].slice(0, 4)
  const network = groups.map(hextet)
  return network.length === 4 && network.every((group) => group !== null) ? network.join(':') : null
}

/**
 * The address a limit counts. An IPv4 address counts as itself. An IPv6 address counts as its
 * /64 network, because one home or one server usually owns a whole /64 and could take a new
 * address for every call. `unknown` without an address.
 */
export function ipLimitKey(clientIp: string | undefined): string {
  const ip = (clientIp ?? '').trim().toLowerCase().split('%')[0] ?? ''
  if (ip === '') return 'unknown'
  if (!ip.includes(':')) return ip.slice(0, IP_KEY_MAX)
  const mapped = /^(?:::ffff:|0:0:0:0:0:ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip)
  if (mapped?.[1]) return mapped[1]
  const network = ipv6Network(ip)
  return network === null ? ip.slice(0, IP_KEY_MAX) : `${network}::/64`
}

/** A cap from configuration: a whole number of 0 or more, else the fallback. */
export function dailyCap(raw: unknown, fallback: number): number {
  let n: number
  if (typeof raw === 'number') n = raw
  else if (typeof raw === 'string' && /^\s*\d+\s*$/.test(raw)) n = Number(raw)
  else return fallback
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback
}

export function createSpendLimiter(store: LimitStore, limits: SpendLimits): SpendLimiter {
  return {
    async tryConsume({ userId, clientIp, ownKey }, signal) {
      const user: LimitCheck = { key: `${limits.name}:user:${userId}`, limit: limits.perUser, windowS: limits.windowS }
      const shared: LimitCheck[] = [
        { key: `${limits.name}:ip:${ipLimitKey(clientIp)}`, limit: limits.perIp, windowS: limits.windowS },
        { key: `${limits.name}:global`, limit: limits.dailyCap, windowS: DAY_S },
      ]
      const stopped = await store.consume(ownKey === true ? [user] : [user, ...shared], signal)
      if (stopped === -1) return null
      const scope = SCOPES[stopped]
      if (scope === undefined) throw new Error('limit_store_failed')
      return scope
    },
  }
}

/**
 * A LimitStore in the memory of one process, with the same rules as the Postgres function.
 * For tests and for local development without a Service_Role_Key. Not shared between
 * instances, so it does not fix APP-SEC-01 on its own.
 */
export function createMemoryLimitStore(now: () => number): LimitStore {
  const hits = new Map<string, number[]>()
  return {
    async consume(checks) {
      const t = now()
      const recent = checks.map((check) => (hits.get(check.key) ?? []).filter((stamp) => stamp > t - check.windowS * 1000))
      const stopped = checks.findIndex((check, index) => (recent[index]?.length ?? 0) >= check.limit)
      checks.forEach((check, index) => {
        const stamps = recent[index] ?? []
        if (stopped === -1) stamps.push(t)
        if (stamps.length === 0) hits.delete(check.key)
        else hits.set(check.key, stamps)
      })
      return stopped
    },
  }
}
