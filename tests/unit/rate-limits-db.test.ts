/**
 * Contract of the rate limits migration (bug APP-SEC-01).
 *
 * Two parts:
 *
 * 1. The migration text, always checked: server-only access, and a cleanup that never
 *    deletes a row a window still reads.
 * 2. The live database, checked only against a LOCAL Supabase stack with every migration
 *    applied (`supabase db reset`), through PostgREST. Set:
 *
 *      SUPABASE_TEST_URL               local API URL, e.g. http://127.0.0.1:54321
 *      SUPABASE_TEST_ANON_KEY          the local anon key (`supabase status`)
 *      SUPABASE_TEST_SERVICE_ROLE_KEY  the local service_role key (`supabase status`)
 *
 *    The live suite is skipped when any of them is missing or the host is not local, so it
 *    can never reach a remote or production database.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { createSpendLimiter } from '../../server/utils/spend-limiter'
import { createPostgresLimitStore } from '../../server/utils/spend-limiter-pg'

const sql = readFileSync(
  fileURLToPath(new URL('../../supabase/migrations/20261204000000_rate_limits.sql', import.meta.url)),
  'utf8',
)
/** The statements, without comment lines. */
const code = sql
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n')

describe('rate limits migration: text', () => {
  it('keeps the table server-only: RLS on, no policy, no Client role privilege', () => {
    expect(code).toMatch(/alter table public\.rate_limit_hits enable row level security;/)
    expect(code).not.toMatch(/create policy/i)
    expect(code).toMatch(/revoke all on public\.rate_limit_hits from public, anon, authenticated;/)
    expect(code).not.toMatch(/grant[^;]*on public\.rate_limit_hits[^;]*to[^;]*(anon|authenticated|public)/i)
  })

  it('lets only service_role execute the function', () => {
    expect(code).toMatch(/revoke execute on function public\.rate_limit_consume\(jsonb\) from public, anon, authenticated;/)
    const grants = code.match(/grant execute on function[^;]*;/g) ?? []
    expect(grants).toEqual(['grant execute on function public.rate_limit_consume(jsonb) to service_role;'])
  })

  it('accepts no window longer than the cleanup keeps rows', () => {
    const maxWindowS = Number(/\(t\.c->>'window_s'\)::integer > (\d+)/.exec(code)?.[1])
    const keptHours = Number(/hit_at < now\(\) - interval '(\d+) hours'/.exec(code)?.[1])
    expect(maxWindowS).toBe(86_400)
    expect(keptHours * 3_600).toBeGreaterThan(maxWindowS)
  })
})

// ---------------------------------------------------------------------------------------
// Live database: local only
// ---------------------------------------------------------------------------------------

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1', 'host.docker.internal', 'kong'])

function testDbConfig(): { url: string; anonKey: string; serviceKey: string } | null {
  const url = process.env.SUPABASE_TEST_URL?.trim() ?? ''
  const anonKey = process.env.SUPABASE_TEST_ANON_KEY?.trim() ?? ''
  const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY?.trim() ?? ''
  if (url === '' || anonKey === '' || serviceKey === '') return null
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname) ? { url, anonKey, serviceKey } : null
  } catch {
    return null
  }
}

const config = testDbConfig()
const AUTH = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const

describe.skipIf(config === null)('rate limits migration: live database', () => {
  let service: SupabaseClient
  let anon: SupabaseClient
  /** Fresh keys per run, so earlier runs never count. */
  const run = randomUUID()

  beforeAll(() => {
    if (!config) return
    service = createClient(config.url, config.serviceKey, { auth: AUTH })
    anon = createClient(config.url, config.anonKey, { auth: AUTH })
  })

  it('counts until a key is at its limit, then names the first check at its limit and counts nothing', async () => {
    const store = createPostgresLimitStore(service)
    const user = { key: `test:${run}:user`, limit: 2, windowS: 3_600 }
    const ip = { key: `test:${run}:ip`, limit: 3, windowS: 3_600 }
    expect(await store.consume([user, ip])).toBe(-1)
    expect(await store.consume([user, ip])).toBe(-1)
    // The user key is at 2 of 2. Refused calls must not use up the address key.
    expect(await store.consume([user, ip])).toBe(0)
    expect(await store.consume([user, ip])).toBe(0)
    const other = { key: `test:${run}:user-2`, limit: 2, windowS: 3_600 }
    expect(await store.consume([other, ip])).toBe(-1)
    expect(await store.consume([other, ip])).toBe(1)
  })

  it('never lets concurrent calls pass a limit', async () => {
    const limiter = createSpendLimiter(createPostgresLimitStore(service), {
      name: `test:${run}:concurrent`,
      perUser: 5,
      perIp: 100,
      windowS: 3_600,
      dailyCap: 100,
    })
    const results = await Promise.all(
      Array.from({ length: 20 }, () => limiter.tryConsume({ userId: 'user-1', clientIp: '203.0.113.7' })),
    )
    expect(results.filter((stopped) => stopped === null)).toHaveLength(5)
    expect(results.filter((stopped) => stopped === 'user')).toHaveLength(15)
  })

  it('refuses bad arguments', async () => {
    const store = createPostgresLimitStore(service)
    await expect(store.consume([])).rejects.toThrow('limit_store_failed')
    await expect(store.consume([{ key: '', limit: 1, windowS: 60 }])).rejects.toThrow('limit_store_failed')
    await expect(store.consume([{ key: `test:${run}:bad`, limit: 1, windowS: 86_401 }])).rejects.toThrow('limit_store_failed')
  })

  it('is closed to anon: neither the function nor the table', async () => {
    const call = await anon.rpc('rate_limit_consume', { p_checks: [{ key: `test:${run}:anon`, limit: 1, window_s: 60 }] })
    expect(call.error).not.toBeNull()
    const read = await anon.from('rate_limit_hits').select('limit_key').limit(1)
    expect(read.error !== null || (read.data ?? []).length === 0).toBe(true)
  })
})
