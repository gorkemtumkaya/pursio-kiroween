import { handleBillingPortal } from '../../utils/billing-handlers'
import { accountBillingDeps } from '../../utils/billing-runtime'
import { watchRequest } from '../../utils/request-watch'

/**
 * Mints a Paddle customer portal session for the signed-in account and returns
 * its URL only. Only the Authorization header is read; the body is ignored, so
 * a customer id sent by the client can never be used.
 */
export default defineEventHandler(async (event) => {
  const watch = watchRequest({ route: '/api/billing/portal', name: 'billing_portal', headers: getHeaders(event) })
  const deps = accountBillingDeps()
  const { verifyUser } = deps
  deps.verifyUser = async (token) => {
    const user = await verifyUser(token)
    watch.setUser(user?.id)
    return user
  }
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleBillingPortal({ authorization: getHeader(event, 'authorization') }, deps))
  setResponseStatus(event, result.status)
  setHeader(event, 'cache-control', 'no-store')
  return result.body
})
