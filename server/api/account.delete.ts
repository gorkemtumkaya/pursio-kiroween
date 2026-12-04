import { handleDeleteAccount } from '../utils/account-handlers'
import { accountDeleteDeps } from '../utils/account-runtime'
import { watchRequest } from '../utils/request-watch'

/** Delete_Route. Only the Authorization header is read; the URL and body are ignored. */
export default defineEventHandler(async (event) => {
  const authorization = getHeader(event, 'authorization')
  const watch = watchRequest({ route: '/api/account', name: 'account_delete', headers: getHeaders(event) })
  const deps = accountDeleteDeps()
  deps.verifyToken = watch.verifyToken(deps.verifyToken)
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handleDeleteAccount({ authorization }, deps))
  setResponseStatus(event, result.status)
  return result.body
})
