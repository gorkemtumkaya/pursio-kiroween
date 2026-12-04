/**
 * Runtime wiring of the limits on default-key calls (bug APP-SEC-01): the Postgres store on
 * the service-role client, and one limiter per route with its own keys and numbers.
 */
import { createClient } from '@supabase/supabase-js'
import { createMemoryLimitStore, createSpendLimiter, dailyCap, type LimitStore, type SpendLimiter } from './spend-limiter'
import { createPostgresLimitStore } from './spend-limiter-pg'

const HOUR_S = 3_600

/** Path builds per user and per client address in an hour (owner decision, 2026-12-04). */
export const TREE_PER_USER = 10
export const TREE_PER_IP = 30
/** Intake calls per user per hour (spec: path-intake, decision 23), and per address: the same 3 to 1 as a user. */
export const INTAKE_PER_USER = 30
export const INTAKE_PER_IP = 90
/** Calls of all users together in 24 hours, unless NUXT_LLM_TREE_DAILY_CAP or NUXT_LLM_INTAKE_DAILY_CAP says otherwise. */
export const DEFAULT_TREE_DAILY_CAP = 500
export const DEFAULT_INTAKE_DAILY_CAP = 1500

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

const memoryStore = createMemoryLimitStore(Date.now)
let cached: { key: string; store: LimitStore } | null = null
let warned = false

/**
 * The shared store. Without the Supabase URL or the Service_Role_Key (local development) the
 * counts stay in this process, as before the fix; one console warning says so.
 */
function limitStore(): LimitStore {
  const config = useRuntimeConfig()
  const url = str(config.public.supabaseUrl)
  const serviceRoleKey = str(config.supabaseServiceRoleKey)
  if (url === '' || serviceRoleKey === '') {
    if (!warned) {
      warned = true
      console.warn('[limits]', { code: 'store_not_configured' })
    }
    return memoryStore
  }
  const key = `${url}\n${serviceRoleKey}`
  if (cached?.key !== key) {
    const client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    cached = { key, store: createPostgresLimitStore(client) }
  }
  return cached.store
}

/** Limits of a path build with the default key. */
export function treeSpendLimiter(): SpendLimiter {
  return createSpendLimiter(limitStore(), {
    name: 'tree',
    perUser: TREE_PER_USER,
    perIp: TREE_PER_IP,
    windowS: HOUR_S,
    dailyCap: dailyCap(useRuntimeConfig().llmTreeDailyCap, DEFAULT_TREE_DAILY_CAP),
  })
}

/** Limits of an intake call with the default key. Its own keys: it never uses up the path build limits (Req 2.16). */
export function intakeSpendLimiter(): SpendLimiter {
  return createSpendLimiter(limitStore(), {
    name: 'intake',
    perUser: INTAKE_PER_USER,
    perIp: INTAKE_PER_IP,
    windowS: HOUR_S,
    dailyCap: dailyCap(useRuntimeConfig().llmIntakeDailyCap, DEFAULT_INTAKE_DAILY_CAP),
  })
}
