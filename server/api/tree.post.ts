import { KEY_HEADER } from '../../shared/utils/llm'
import { DISTINCT_ID_HEADER, SESSION_ID_HEADER } from '../../shared/utils/analytics-identity'
import { readAnalyticsIdentity } from '../utils/analytics-events'
import { handleTreeRequest, type TreeLogEntry } from '../utils/llm-handlers'
import { logSkillPathRequest } from '../utils/posthog-logs'
import { llmTreeDeps } from '../utils/llm-runtime'

export default defineEventHandler(async (event) => {
  const body: unknown = await readBody(event).catch(() => null)
  const headerKey = getHeader(event, KEY_HEADER)
  const authorization = getHeader(event, 'authorization')
  // Analytics only (spec: sample-path, Req 12.2, 12.5).
  const analytics = readAnalyticsIdentity({
    distinctId: getHeader(event, DISTINCT_ID_HEADER),
    sessionId: getHeader(event, SESSION_ID_HEADER),
  })

  // The user and the failure's stage and reason, kept for the PostHog log line only.
  const deps = llmTreeDeps()
  let userId: string | undefined
  let entry: TreeLogEntry | undefined
  const { verifyToken, log } = deps
  deps.verifyToken = async (token, signal) => {
    const id = await verifyToken(token, signal)
    if (typeof id === 'string' && id !== '') userId = id
    return id
  }
  deps.log = (logEntry) => {
    entry = logEntry
    log?.(logEntry)
  }

  const result = await handleTreeRequest({ body, headerKey, authorization, analytics }, deps)
  const errorCode = 'error' in result.body && typeof result.body.error === 'string' ? result.body.error : undefined
  await logSkillPathRequest({ status: result.status, errorCode, entry, userId, analytics })
  setResponseStatus(event, result.status)
  return result.body
})
