import { CHECK_SECRET_HEADER, handleCheckRequest } from '../../utils/fresh/handlers'
import { checkRouteDeps } from '../../utils/fresh/runtime'
import { watchRequest } from '../../utils/request-watch'

// POST /api/fresh/check (Check_Route), called by pg_cron + pg_net every 15 minutes.
// The work is awaited here: no background execution exists on Vercel.
export default defineEventHandler(async (event) => {
  const secretHeader = getHeader(event, CHECK_SECRET_HEADER)
  const watch = watchRequest({ route: '/api/fresh/check', name: 'fresh_check' })
  const deps = checkRouteDeps()
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleCheckRequest({ secretHeader }, deps))
  setResponseStatus(event, result.status)
  return result.body
})
