import { KEY_HEADER } from '../../shared/utils/llm'
import { DISTINCT_ID_HEADER, SESSION_ID_HEADER } from '../../shared/utils/analytics-identity'
import { readAnalyticsIdentity } from '../utils/analytics-events'
import { handleTreeRequest } from '../utils/llm-handlers'
import { llmTreeDeps } from '../utils/llm-runtime'
import { watchRequest } from '../utils/request-watch'

export default defineEventHandler(async (event) => {
  const body: unknown = await readBody(event).catch(() => null)
  const headerKey = getHeader(event, KEY_HEADER)
  const authorization = getHeader(event, 'authorization')
  const clientIp = getRequestIP(event, { xForwardedFor: true })
  // Analytics only (spec: sample-path, Req 12.2, 12.5).
  const analytics = readAnalyticsIdentity({
    distinctId: getHeader(event, DISTINCT_ID_HEADER),
    sessionId: getHeader(event, SESSION_ID_HEADER),
  })

  // The user and the failure's stage and reason, kept for the PostHog log line only.
  // This route logs every answer; the other routes log only errors.
  const watch = watchRequest({ route: '/api/tree', name: 'skill_path_generation', headers: getHeaders(event), always: true })
  const deps = llmTreeDeps()
  deps.verifyToken = watch.verifyToken(deps.verifyToken)
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleTreeRequest({ body, headerKey, authorization, clientIp, analytics }, deps))
  setResponseStatus(event, result.status)
  return result.body
})
