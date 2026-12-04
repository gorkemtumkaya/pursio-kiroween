import { handlePaddleWebhook } from '../../utils/billing-handlers'
import { paddleWebhookDeps } from '../../utils/billing-runtime'
import { sourceIp } from '../../utils/paddle-ips'
import { watchRequest } from '../../utils/request-watch'

/**
 * Paddle notification destination. Only Paddle's published source IPs are
 * accepted (see paddle-ips.ts). The body is read raw (never parsed before
 * verification) and checked against the `paddle-signature` header with the
 * destination's signing secret.
 */
export default defineEventHandler(async (event) => {
  const rawBody = await readRawBody(event, 'utf8')
  const signature = getHeader(event, 'paddle-signature')
  const source = sourceIp({
    realIp: getHeader(event, 'x-real-ip'),
    forwardedFor: getHeader(event, 'x-forwarded-for'),
    remote: event.node.req.socket.remoteAddress,
  })
  const watch = watchRequest({ route: '/api/paddle/webhook', name: 'paddle_webhook' })
  const deps = paddleWebhookDeps()
  deps.log = watch.log(deps.log)
  const result = await watch.run(() => handlePaddleWebhook({ rawBody: rawBody ?? undefined, signature, sourceIp: source }, deps))
  setResponseStatus(event, result.status)
  return result.body
})
