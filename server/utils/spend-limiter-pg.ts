/**
 * Postgres LimitStore: the SQL function `rate_limit_consume` of the rate_limits migration,
 * called with the service-role client, so every server instance counts in one place.
 * Errors carry a fixed label only, never a Supabase message, detail or URL.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LimitStore } from './spend-limiter'

function storeError(): Error {
  return Object.assign(new Error('limit_store_failed'), { reason: 'limit_store_failed' })
}

export function createPostgresLimitStore(client: SupabaseClient): LimitStore {
  return {
    async consume(checks, signal) {
      const call = client.rpc('rate_limit_consume', {
        p_checks: checks.map((check) => ({ key: check.key, limit: check.limit, window_s: check.windowS })),
      })
      const { data, error } = await (signal ? call.abortSignal(signal) : call)
      const stopped: unknown = data
      if (error || typeof stopped !== 'number' || !Number.isInteger(stopped) || stopped < -1 || stopped >= checks.length) {
        throw storeError()
      }
      return stopped
    },
  }
}
