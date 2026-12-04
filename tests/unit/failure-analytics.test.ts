// The failure events the browser sends: `path_build_failed` and `cloud_request_failed`.
import { describe, expect, it } from 'vitest'
import { buildFailureProps, failureCode, sendCloudFailure, type AnalyticsClient } from '../../app/utils/analytics'
import { CloudError, cloudErrorCode } from '../../app/utils/cloud-api'
import { createSaveQueue } from '../../app/utils/save-queue'

/** An error shaped like the one `$fetch` throws for an error answer. */
function fetchError(status: number, data?: unknown): Error {
  return Object.assign(new Error(`[POST] "/api/x": ${status} secret detail`), { status, statusCode: status, data })
}

describe('failureCode', () => {
  it('uses the code of a failed Supabase call', () => {
    expect(failureCode(new CloudError('42501'))).toBe('42501')
    expect(failureCode(new CloudError())).toBe('unknown')
  })

  it("uses the route's error code, else the status", () => {
    expect(failureCode(fetchError(502, { error: 'delete_failed' }))).toBe('delete_failed')
    expect(failureCode(fetchError(500))).toBe('http_500')
    expect(failureCode(fetchError(500, { error: 'free text, not a code' }))).toBe('http_500')
  })

  it('names an aborted request and a missing session', () => {
    expect(failureCode(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }))).toBe('aborted')
    expect(failureCode(new Error('no_session'))).toBe('no_session')
  })

  it('never returns a message', () => {
    for (const error of [new Error('row for user a@b.co not found'), 'a string', null, undefined, 7, {}]) {
      expect(failureCode(error)).toBe('unknown')
    }
  })
})

describe('cloudErrorCode', () => {
  it('keeps a Postgres or PostgREST code and drops the message', () => {
    expect(cloudErrorCode({ code: '23505', message: 'duplicate key value violates "paths_pkey"' })).toBe('23505')
    expect(cloudErrorCode({ code: 'PGRST116', message: 'x' })).toBe('PGRST116')
  })

  it('tells a network failure from an unknown one', () => {
    expect(cloudErrorCode({ code: '', message: 'TypeError: Failed to fetch' })).toBe('network')
    expect(cloudErrorCode({ message: 'TypeError: Load failed' })).toBe('network')
    expect(cloudErrorCode({ code: 'not a code!', message: 'something else' })).toBe('unknown')
    expect(cloudErrorCode(null)).toBe('unknown')
  })

  it('keeps the message of a CloudError fixed', () => {
    const error = new CloudError('42501')
    expect(error.message).toBe('cloud_request_failed')
    expect(error.name).toBe('CloudError')
  })
})

describe('sendCloudFailure', () => {
  it('sends the action, the code and whether the browser is online', () => {
    const sent: unknown[][] = []
    const client: AnalyticsClient = { capture: (...args: unknown[]) => (sent.push(args), undefined) }
    sendCloudFailure(client, 'archive_hobby', 'no_row')
    expect(sent).toEqual([['cloud_request_failed', { action: 'archive_hobby', code: 'no_row', online: true }]])
  })

  it('does nothing without a client and never throws', () => {
    expect(() => sendCloudFailure(undefined, 'save_progress', 'network')).not.toThrow()
    const broken: AnalyticsClient = {
      capture: () => {
        throw new Error('blocked')
      },
    }
    expect(() => sendCloudFailure(broken, 'save_progress', 'network')).not.toThrow()
  })
})

describe('buildFailureProps', () => {
  const base = { usesOwnKey: false }

  it('marks an error answer of the route as server, with its status', () => {
    expect(buildFailureProps({ ...base, code: 'not_a_hobby', error: fetchError(422, { error: 'not_a_hobby' }) })).toEqual({
      code: 'not_a_hobby',
      source: 'server',
      http_status: 422,
      uses_own_key: false,
      online: true,
    })
  })

  it("marks the page's own time limit as timeout, even though the request then throws", () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' })
    expect(buildFailureProps({ ...base, code: 'timeout', timedOut: true, error: aborted })).toMatchObject({ code: 'timeout', source: 'timeout' })
  })

  it('marks a request with no answer as network', () => {
    const props = buildFailureProps({ ...base, code: 'generation_failed', error: new TypeError('Failed to fetch') })
    expect(props).toMatchObject({ source: 'network' })
    expect(props).not.toHaveProperty('http_status')
  })

  it('marks a good status with an unreadable tree as bad_response', () => {
    expect(buildFailureProps({ ...base, code: 'generation_failed' })).toMatchObject({ source: 'bad_response' })
  })

  it('marks a missing token as no_session, and passes the own-key flag on', () => {
    expect(buildFailureProps({ code: 'unauthorized', noSession: true, usesOwnKey: true })).toMatchObject({
      code: 'unauthorized',
      source: 'no_session',
      uses_own_key: true,
    })
  })
})

describe('createSaveQueue failure hook', () => {
  it('gets what the write threw', async () => {
    const failures: unknown[] = []
    const error = new CloudError('42501')
    const queue = createSaveQueue<number>(() => Promise.reject(error), { onFailure: (e) => failures.push(e) })
    queue.push(1)
    await queue.settled()
    expect(failures).toEqual([error])
  })
})
