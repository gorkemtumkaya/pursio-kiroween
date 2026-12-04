import { KEY_HEADER } from '../../shared/utils/llm'
import { handleTestRequest } from '../utils/llm-handlers'
import { llmTestDeps } from '../utils/llm-runtime'
import { watchRequest } from '../utils/request-watch'

export default defineEventHandler(async (event) => {
  const body: unknown = await readBody(event).catch(() => null)
  const headerKey = getHeader(event, KEY_HEADER)
  const watch = watchRequest({ route: '/api/llm-test', name: 'llm_test', headers: getHeaders(event) })
  const result = await watch.run(() => handleTestRequest({ body, headerKey }, llmTestDeps()))
  setResponseStatus(event, result.status)
  return result.body
})
