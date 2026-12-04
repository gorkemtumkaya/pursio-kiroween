// The PostHog log line for each /api/tree answer: who, why and which release.
import { describe, expect, it } from 'vitest'
import { version } from '../../package.json'
import { appVersion, skillPathLogRecord } from '../../server/utils/posthog-logs'

describe('skillPathLogRecord', () => {
  it('logs a 422 as a rejection with its code, stage, reason, model and user', () => {
    const record = skillPathLogRecord({
      status: 422,
      errorCode: 'not_a_hobby',
      entry: { code: 'not_a_hobby', stage: 'tree_validation', reason: 'not_a_hobby', provider: 'anthropic', model: 'm-1' },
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
    expect(skillPathLogRecord({ status: 502, errorCode: 'save_failed' })).toMatchObject({
      level: 'error',
      body: 'skill_path_generation_failed',
      attributes: { outcome: 'failed', error_code: 'save_failed' },
    })
    const ok = skillPathLogRecord({ status: 200, userId: 'user-1' })
    expect(ok.level).toBe('info')
    expect(ok.body).toBe('skill_path_generation_completed')
    expect(Object.keys(ok.attributes).sort()).toEqual(['http_status', 'outcome', 'route', 'user_id'])
  })

  it('falls back to the user id as the person, and to none before the token is verified', () => {
    expect(skillPathLogRecord({ status: 403, errorCode: 'hobby_limit', userId: 'user-1', analytics: null }).identity).toEqual({
      distinctId: 'user-1',
    })
    const unauthorized = skillPathLogRecord({ status: 401, errorCode: 'unauthorized' })
    expect(unauthorized.identity).toBeNull()
    expect(unauthorized.attributes.user_id).toBeUndefined()
  })
})

describe('appVersion', () => {
  it('is the package version, with the short commit on Vercel', () => {
    expect(appVersion({})).toBe(version)
    expect(appVersion({ VERCEL_GIT_COMMIT_SHA: '007e583abcdef' })).toBe(`${version}+007e583`)
  })
})
