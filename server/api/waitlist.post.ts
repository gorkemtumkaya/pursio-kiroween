import { handleWaitlist } from '../utils/waitlist-handlers'
import { waitlistDeps } from '../utils/waitlist-runtime'
import { watchRequest } from '../utils/request-watch'

/** Joins the founding member waitlist or the updates list. Public route. */
export default defineEventHandler(async (event) => {
  const body: unknown = await readBody(event).catch(() => null)
  const ip = getRequestIP(event, { xForwardedFor: true })
  const watch = watchRequest({ route: '/api/waitlist', name: 'waitlist', headers: getHeaders(event) })
  const deps = waitlistDeps()
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleWaitlist({ body, ip }, deps))
  setResponseStatus(event, result.status)
  return result.body
})
