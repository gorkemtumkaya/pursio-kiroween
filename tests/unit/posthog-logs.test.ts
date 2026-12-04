// The PostHog log line of a server route: who, why and which release.
import { describe, expect, it } from 'vitest'
import { version } from '../../package.json'
import { appVersion, requestLogRecord, safeLabel, serverErrorProperties } from '../../server/utils/posthog-logs'

const TREE = { route: '/api/tree', name: 'skill_path_generation' }

describe('requestLogRecord', () => {
  it('logs a 422 as a rejection with its code, stage, reason, model and user', () => {
    const record = requestLogRecord({
      ...TREE,
      status: 422,
      errorCode: 'not_a_hobby',
      entries: [{ code: 'not_a_hobby', stage: 'tree_validation', reason: 'not_a_hobby', provider: 'anthropic', model: 'm-1' }],
      userId: 'user-1',
      analytics: { distinctId: 'browser-1', sessionId: 'session-1' },
    })

    expect(record).toEqual({
      level: 'warn',
      body: 'skill_path_generation_rejected',
      attributes: {
        route: '/api/tree',
        http_status: 422,
        outcome: 'rejected',
        error_code: 'not_a_hobby',
        stage: 'tree_validation',
        reason: 'not_a_hobby',
        provider: 'anthropic',
        model: 'm-1',
        user_id: 'user-1',
      },
      identity: { distinctId: 'browser-1', sessionId: 'session-1' },
    })
  })

  it('logs a 5xx as an error and a 200 as info, with no error fields', () => {
    expect(requestLogRecord({ ...TREE, status: 502, errorCode: 'save_failed' })).toMatchObject({
      level: 'error',
      body: 'skill_path_generation_failed',
      attributes: { outcome: 'failed', error_code: 'save_failed' },
    })
    const ok = requestLogRecord({ ...TREE, status: 200, userId: 'user-1' })
    expect(ok.level).toBe('info')
    expect(ok.body).toBe('skill_path_generation_completed')
    expect(Object.keys(ok.attributes).sort()).toEqual(['http_status', 'outcome', 'route', 'user_id'])
  })

  it('falls back to the user id as the person, and to none before the token is verified', () => {
    expect(requestLogRecord({ ...TREE, status: 403, errorCode: 'hobby_limit', userId: 'user-1', analytics: null }).identity).toEqual({
      distinctId: 'user-1',
    })
    const unauthorized = requestLogRecord({ ...TREE, status: 401, errorCode: 'unauthorized' })
    expect(unauthorized.identity).toBeNull()
    expect(unauthorized.attributes.user_id).toBeUndefined()
  })

  it('logs a good status with a logged failure as degraded, at error level', () => {
    const record = requestLogRecord({
      route: '/api/videos',
      name: 'videos',
      status: 200,
      entries: [{ type: 'pool_read_failed' }, { type: 'drain_failed' }, { type: 'pool_read_failed' }],
    })
    expect(record).toMatchObject({
      level: 'error',
      body: 'videos_degraded',
      attributes: { outcome: 'degraded', events: 'pool_read_failed,drain_failed' },
    })
  })

  it('takes the Paddle event and the reason from the webhook entry', () => {
    const record = requestLogRecord({
      route: '/api/paddle/webhook',
      name: 'paddle_webhook',
      status: 500,
      errorCode: 'handler_failed',
      entries: [{ code: 'handler_failed', eventType: 'subscription.created', eventId: 'evt_01abc', reason: 'paddle_upsert_subscription:PGRST202' }],
    })
    expect(record.body).toBe('paddle_webhook_failed')
    expect(record.attributes).toMatchObject({
      error_code: 'handler_failed',
      event_type: 'subscription.created',
      event_id: 'evt_01abc',
      reason: 'paddle_upsert_subscription:PGRST202',
    })
    // The entry's code is the answer's code, so `events` would only repeat it.
    expect(record.attributes.events).toBeUndefined()
  })

  it('names the logged code when it differs from the answer, and lists at most 10', () => {
    const denied = requestLogRecord({ route: '/api/paddle/webhook', name: 'paddle_webhook', status: 403, errorCode: 'forbidden_source', entries: [{ code: 'source_denied' }] })
    expect(denied.attributes.events).toBe('source_denied')
    const many = requestLogRecord({ route: '/api/fresh/check', name: 'fresh_check', status: 202, entries: Array.from({ length: 12 }, (_, i) => ({ type: `failure_${i}` })) })
    expect(String(many.attributes.events).split(',')).toHaveLength(10)
  })

  it('never sends free text: a value that is not a short label is dropped', () => {
    const record = requestLogRecord({
      route: '/api/fresh/check',
      name: 'fresh_check',
      status: 202,
      errorCode: 'some text with spaces',
      entries: [{ type: 'feeds_failed', checkKey: '["rock climbing","en"]', reason: 'a secret message', model: 'x'.repeat(81) }],
    })
    expect(record.attributes).toEqual({ route: '/api/fresh/check', http_status: 202, outcome: 'degraded', events: 'feeds_failed' })
  })
})

describe('safeLabel', () => {
  it('keeps codes, model names and Paddle ids, and rejects anything else', () => {
    for (const label of ['not_a_hobby', 'claude-haiku-5-5', 'gpt-5.1', 'subscription.created', 'video_fields:title:too_long', 'http_502']) {
      expect(safeLabel(label)).toBe(label)
    }
    for (const value of ['', 'two words', 'a@b.co', '["x"]', 'x'.repeat(81), 7, null, undefined]) expect(safeLabel(value)).toBeUndefined()
  })
})

describe('serverErrorProperties', () => {
  it('describes an uncaught error by route, method, status and release', () => {
    expect(serverErrorProperties({ path: '/api/tree', method: 'POST', status: 500, analytics: { distinctId: 'b', sessionId: 's-1' } })).toMatchObject({
      route: '/api/tree',
      method: 'POST',
      http_status: 500,
      app_version: appVersion(),
      source: 'server',
      $session_id: 's-1',
    })
  })

  it('reports nothing below 500: a missing page or a refused request is not a crash', () => {
    for (const status of [400, 401, 404, 429]) expect(serverErrorProperties({ path: '/wp-admin', method: 'GET', status })).toBeNull()
  })
})

describe('appVersion', () => {
  it('is the package version, with the short commit on Vercel', () => {
    expect(appVersion({})).toBe(version)
    expect(appVersion({ VERCEL_GIT_COMMIT_SHA: '007e583abcdef' })).toBe(`${version}+007e583`)
  })
})
