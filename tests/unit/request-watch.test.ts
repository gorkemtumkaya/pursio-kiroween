// What a route collects for its PostHog log line, and when the line is sent.
import { describe, expect, it } from 'vitest'
import { DISTINCT_ID_HEADER, SESSION_ID_HEADER } from '../../shared/utils/analytics-identity'
import type { RequestLogInput } from '../../server/utils/posthog-logs'
import { noteRequestFailure, watchRequest } from '../../server/utils/request-watch'

const signal = new AbortController().signal

function setup(options: { always?: boolean; headers?: Record<string, string> } = {}) {
  const sent: RequestLogInput[] = []
  const watch = watchRequest({ route: '/api/account', name: 'account_delete', ...options }, async (input) => {
    sent.push(input)
  })
  return { watch, sent }
}

describe('watchRequest', () => {
  it('sends nothing for a good answer with no logged failure', async () => {
    const { watch, sent } = setup()
    const result = await watch.run(async () => ({ status: 200, body: { ok: true } }))
    expect(result).toEqual({ status: 200, body: { ok: true } })
    expect(sent).toEqual([])
  })

  it('sends a good answer too for a route that logs every answer', async () => {
    const { watch, sent } = setup({ always: true })
    await watch.run(async () => ({ status: 200, body: {} }))
    expect(sent).toHaveLength(1)
  })

  it('sends an error answer with the code, the logged entry, the user and the browser ids', async () => {
    const { watch, sent } = setup({ headers: { [DISTINCT_ID_HEADER]: 'browser-1', [SESSION_ID_HEADER]: 'session-1' } })
    const seen: unknown[] = []
    const log = watch.log((entry: { code: string }) => seen.push(entry))
    const verifyToken = watch.verifyToken(async () => 'user-1')

    const result = await watch.run(async () => {
      await verifyToken('token', signal)
      log({ code: 'delete_failed' })
      return { status: 502, body: { error: 'delete_failed' } }
    })

    expect(result.status).toBe(502)
    // The original log dependency still gets the entry.
    expect(seen).toEqual([{ code: 'delete_failed' }])
    expect(sent).toEqual([
      {
        route: '/api/account',
        name: 'account_delete',
        status: 502,
        errorCode: 'delete_failed',
        entries: [{ code: 'delete_failed' }],
        userId: 'user-1',
        analytics: { distinctId: 'browser-1', sessionId: 'session-1' },
      },
    ])
  })

  it('keeps no user for a rejected token, and passes the verifier answer on unchanged', async () => {
    const { watch, sent } = setup()
    const verifyToken = watch.verifyToken(async () => null)
    await watch.run(async () => {
      expect(await verifyToken('bad', signal)).toBeNull()
      return { status: 401, body: { error: 'unauthorized' } }
    })
    expect(sent[0]?.userId).toBeUndefined()
    expect(sent[0]?.analytics).toBeNull()
  })

  it('sends a good status when a failure was logged, and ignores the entries of a good run', async () => {
    const quiet = setup()
    const quietLog = quiet.watch.log<{ code?: string; type?: string }>()
    await quiet.watch.run(async () => {
      quietLog({ code: 'processed' })
      quietLog({ code: 'ignored' })
      quietLog({ type: 'fresh_timing' })
      return { status: 200, body: {} }
    })
    expect(quiet.sent).toEqual([])

    const degraded = setup()
    const log = degraded.watch.log<{ type: string }>()
    await degraded.watch.run(async () => {
      log({ type: 'pool_read_failed' })
      return { status: 200, body: { videos: [] } }
    })
    expect(degraded.sent[0]?.entries).toEqual([{ type: 'pool_read_failed' }])
  })

  it('collects a failure noted deep in the running request, and only there', async () => {
    const { watch, sent } = setup()
    noteRequestFailure('outside_any_request')
    await watch.run(async () => {
      await Promise.resolve()
      noteRequestFailure('lease_failed')
      return { status: 202, body: { accepted: true } }
    })
    expect(sent[0]?.entries).toEqual([{ type: 'lease_failed' }])
  })

  it('returns the answer when sending the log fails', async () => {
    const watch = watchRequest({ route: '/api/account', name: 'account_delete' }, async () => {
      throw new Error('posthog down')
    })
    await expect(watch.run(async () => ({ status: 500, body: { error: 'x' } }))).resolves.toEqual({ status: 500, body: { error: 'x' } })
  })

  it('lets a throwing handler throw, so the error answer stays the same', async () => {
    const { watch, sent } = setup()
    await expect(watch.run(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(sent).toEqual([])
  })
})
