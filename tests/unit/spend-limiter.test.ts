// Limits on calls that spend the default LLM key (bug APP-SEC-01).
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import {
  createMemoryLimitStore,
  createSpendLimiter,
  dailyCap,
  ipLimitKey,
  type LimitCheck,
  type LimitScope,
  type LimitStore,
  type SpendLimiter,
} from '../../server/utils/spend-limiter'
import { createPostgresLimitStore } from '../../server/utils/spend-limiter-pg'

const HOUR_MS = 3_600_000
const LIMITS = { name: 'tree', perUser: 10, perIp: 30, windowS: 3_600, dailyCap: 500 }

function setup(limits = LIMITS) {
  const clock = { now: 1_000 }
  const store = createMemoryLimitStore(() => clock.now)
  return { clock, store, limiter: createSpendLimiter(store, limits) }
}

async function consume(limiter: SpendLimiter, times: number, userId: string, clientIp?: string): Promise<(LimitScope | null)[]> {
  const results: (LimitScope | null)[] = []
  for (let i = 0; i < times; i++) results.push(await limiter.tryConsume({ userId, clientIp }))
  return results
}

describe('createSpendLimiter', () => {
  it('stops a user at the user limit', async () => {
    const { limiter } = setup()
    const results = await consume(limiter, 11, 'user-1', '203.0.113.7')
    expect(results).toEqual([...Array<null>(10).fill(null), 'user'])
  })

  it('stops one address at the address limit, whatever the user', async () => {
    const { limiter } = setup()
    const results: (LimitScope | null)[] = []
    for (let i = 0; i < 31; i++) results.push(await limiter.tryConsume({ userId: `user-${i}`, clientIp: '203.0.113.7' }))
    expect(results).toEqual([...Array<null>(30).fill(null), 'ip'])
    expect(await limiter.tryConsume({ userId: 'user-99', clientIp: '198.51.100.9' })).toBeNull()
  })

  it('stops everyone at the daily cap, whatever the user and the address', async () => {
    const { limiter } = setup({ ...LIMITS, dailyCap: 4 })
    const results: (LimitScope | null)[] = []
    for (let i = 0; i < 5; i++) results.push(await limiter.tryConsume({ userId: `user-${i}`, clientIp: `198.51.100.${i}` }))
    expect(results).toEqual([null, null, null, null, 'global'])
  })

  it('counts two limiters over one store together, as two server instances do', async () => {
    const { store, limiter } = setup()
    const second = createSpendLimiter(store, LIMITS)
    expect(await consume(limiter, 6, 'user-1')).toEqual(Array<null>(6).fill(null))
    expect(await consume(second, 5, 'user-1')).toEqual([null, null, null, null, 'user'])
  })

  it('counts a refused call against no key', async () => {
    const { limiter } = setup({ ...LIMITS, perUser: 2, perIp: 5, dailyCap: 6 })
    // user-1 is refused 20 times at its own limit; none of them may use up the address or the cap.
    expect(await consume(limiter, 22, 'user-1', '203.0.113.7')).toEqual([null, null, ...Array<'user'>(20).fill('user')])
    expect(await consume(limiter, 2, 'user-2', '203.0.113.7')).toEqual([null, null])
    expect(await consume(limiter, 2, 'user-3', '203.0.113.7')).toEqual([null, 'ip'])
    // 5 calls were counted in all, so the cap of 6 leaves exactly one.
    expect(await consume(limiter, 2, 'user-4', '198.51.100.9')).toEqual([null, 'global'])
  })

  it('frees the user and the address after an hour, and the daily cap after 24 hours', async () => {
    const { clock, limiter } = setup({ ...LIMITS, perUser: 1, perIp: 1, dailyCap: 2 })
    expect(await consume(limiter, 2, 'user-1', '203.0.113.7')).toEqual([null, 'user'])
    clock.now += HOUR_MS - 1
    expect(await consume(limiter, 1, 'user-1', '203.0.113.7')).toEqual(['user'])
    clock.now += 1
    expect(await consume(limiter, 2, 'user-1', '203.0.113.7')).toEqual([null, 'user'])
    // The cap of 2 is used up for 24 hours from the first call.
    clock.now += HOUR_MS
    expect(await consume(limiter, 1, 'user-1', '203.0.113.7')).toEqual(['global'])
    clock.now = 1_000 + 24 * HOUR_MS
    expect(await consume(limiter, 1, 'user-1', '203.0.113.7')).toEqual([null])
  })

  it('reports the user limit first, then the address, then the cap', async () => {
    const { limiter } = setup({ ...LIMITS, perUser: 0, perIp: 0, dailyCap: 0 })
    expect(await limiter.tryConsume({ userId: 'user-1', clientIp: '203.0.113.7' })).toBe('user')
    const noUser = setup({ ...LIMITS, perIp: 0, dailyCap: 0 })
    expect(await noUser.limiter.tryConsume({ userId: 'user-1', clientIp: '203.0.113.7' })).toBe('ip')
  })

  it('keeps the routes apart: each name counts on its own keys', async () => {
    const { store, limiter } = setup({ ...LIMITS, perUser: 1 })
    const intake = createSpendLimiter(store, { ...LIMITS, name: 'intake', perUser: 1 })
    expect(await consume(limiter, 2, 'user-1')).toEqual([null, 'user'])
    expect(await consume(intake, 2, 'user-1')).toEqual([null, 'user'])
  })

  it('counts a call with the user\'s own key for the user only', async () => {
    const { limiter } = setup({ ...LIMITS, perUser: 3, perIp: 1, dailyCap: 1 })
    const own = { userId: 'user-1', clientIp: '203.0.113.7', ownKey: true }
    expect([await limiter.tryConsume(own), await limiter.tryConsume(own), await limiter.tryConsume(own)]).toEqual([null, null, null])
    expect(await limiter.tryConsume(own)).toBe('user')
    // None of them used the address limit or the cap of 1.
    expect(await limiter.tryConsume({ userId: 'user-2', clientIp: '203.0.113.7' })).toBeNull()
  })

  it('sends the three keys in order, with the daily cap over 24 hours', async () => {
    const seen: LimitCheck[][] = []
    const store: LimitStore = { consume: async (checks) => (seen.push([...checks]), -1) }
    await createSpendLimiter(store, LIMITS).tryConsume({ userId: 'user-1', clientIp: '2001:DB8:1:2:aaaa:bbbb:cccc:dddd' })
    expect(seen).toEqual([
      [
        { key: 'tree:user:user-1', limit: 10, windowS: 3_600 },
        { key: 'tree:ip:2001:db8:1:2::/64', limit: 30, windowS: 3_600 },
        { key: 'tree:global', limit: 500, windowS: 86_400 },
      ],
    ])
  })

  it('throws when the store fails or answers an index it did not send', async () => {
    const failing: LimitStore = {
      consume: async () => {
        throw new Error('limit_store_failed')
      },
    }
    await expect(createSpendLimiter(failing, LIMITS).tryConsume({ userId: 'user-1', clientIp: undefined })).rejects.toThrow()
    const odd: LimitStore = { consume: async () => 7 }
    await expect(createSpendLimiter(odd, LIMITS).tryConsume({ userId: 'user-1', clientIp: undefined })).rejects.toThrow()
  })
})

describe('ipLimitKey', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    [' 203.0.113.7 ', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:db8:1:2:3:4:5:6%eth0', '2001:db8:1:2::/64'],
    ['64:ff9b::192.0.2.1', '64:ff9b:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    [undefined, 'unknown'],
    ['', 'unknown'],
  ])('%s counts as %s', (input, key) => {
    expect(ipLimitKey(input)).toBe(key)
  })

  it('gives every address of one /64 network the same key, and another network another key', () => {
    expect(ipLimitKey('2001:db8:1:2::1')).toBe(ipLimitKey('2001:db8:1:2:ffff:ffff:ffff:ffff'))
    expect(ipLimitKey('2001:db8:1:3::1')).not.toBe(ipLimitKey('2001:db8:1:2::1'))
  })

  it('keeps text that is not an address as a short key, so it is still limited', () => {
    expect(ipLimitKey('not:an:address')).toBe('not:an:address')
    expect(ipLimitKey('x'.repeat(500))).toHaveLength(64)
    expect(ipLimitKey(`${'a:'.repeat(200)}b`)).toHaveLength(64)
  })
})

describe('dailyCap', () => {
  it.each([
    [500, 500],
    ['250', 250],
    [' 250 ', 250],
    [0, 0],
    ['0', 0],
    [-1, 500],
    [1.5, 500],
    ['abc', 500],
    ['', 500],
    [undefined, 500],
    [null, 500],
  ])('%s gives %s', (raw, cap) => {
    expect(dailyCap(raw, 500)).toBe(cap)
  })
})

describe('createPostgresLimitStore', () => {
  const checks: LimitCheck[] = [
    { key: 'tree:user:user-1', limit: 10, windowS: 3_600 },
    { key: 'tree:global', limit: 500, windowS: 86_400 },
  ]

  function fakeClient(answer: { data: unknown; error: unknown }) {
    const calls: { fn: string; args: unknown }[] = []
    const client = {
      rpc: (fn: string, args: unknown) => (calls.push({ fn, args }), Promise.resolve(answer)),
    } as unknown as SupabaseClient
    return { client, calls }
  }

  it('calls rate_limit_consume with the checks and returns its answer', async () => {
    const { client, calls } = fakeClient({ data: -1, error: null })
    expect(await createPostgresLimitStore(client).consume(checks)).toBe(-1)
    expect(calls).toEqual([
      {
        fn: 'rate_limit_consume',
        args: {
          p_checks: [
            { key: 'tree:user:user-1', limit: 10, window_s: 3_600 },
            { key: 'tree:global', limit: 500, window_s: 86_400 },
          ],
        },
      },
    ])
    expect(await createPostgresLimitStore(fakeClient({ data: 1, error: null }).client).consume(checks)).toBe(1)
  })

  it.each([
    ['an error', { data: null, error: { message: 'secret detail', code: '42883' } }],
    ['no answer', { data: null, error: null }],
    ['text', { data: '-1', error: null }],
    ['a fraction', { data: 0.5, error: null }],
    ['an index it did not send', { data: 2, error: null }],
    ['an index below -1', { data: -2, error: null }],
  ])('throws a fixed label on %s', async (_name, answer) => {
    const store = createPostgresLimitStore(fakeClient(answer).client)
    await expect(store.consume(checks)).rejects.toThrow(/^limit_store_failed$/)
  })
})
