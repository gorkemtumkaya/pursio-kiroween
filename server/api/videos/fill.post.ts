import { handleFillRequest } from '../../utils/video/handlers'
import { fillDeps } from '../../utils/video/runtime'
import { watchRequest } from '../../utils/request-watch'

export default defineEventHandler(async (event) => {
  const deps = fillDeps()
  if (!deps) {
    // The pipeline is not configured: accept and do nothing; videos are optional.
    setResponseStatus(event, 202)
    return { accepted: true }
  }
  const body: unknown = await readBody(event).catch(() => null)
  const authorization = getHeader(event, 'authorization')
  const watch = watchRequest({ route: '/api/videos/fill', name: 'videos_fill', headers: getHeaders(event) })
  deps.verifyToken = watch.verifyToken(deps.verifyToken)
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleFillRequest({ body, authorization }, deps))
  setResponseStatus(event, result.status)
  return result.body
})
