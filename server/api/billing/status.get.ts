import { handleBillingStatus } from '../../utils/billing-handlers'
import { accountBillingDeps } from '../../utils/billing-runtime'
import { watchRequest } from '../../utils/request-watch'

/** The signed-in account's subscription and access. Only the Authorization header is read. */
export default defineEventHandler(async (event) => {
  const watch = watchRequest({ route: '/api/billing/status', name: 'billing_status', headers: getHeaders(event) })
  const deps = accountBillingDeps()
  const { verifyUser } = deps
  deps.verifyUser = async (token) => {
    const user = await verifyUser(token)
    watch.setUser(user?.id)
    return user
  }
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleBillingStatus({ authorization: getHeader(event, 'authorization') }, deps))
  setResponseStatus(event, result.status)
  setHeader(event, 'cache-control', 'no-store')
  return result.body
})
