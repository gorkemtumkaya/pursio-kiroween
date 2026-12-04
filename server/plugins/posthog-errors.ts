import { DISTINCT_ID_HEADER, SESSION_ID_HEADER } from '../../shared/utils/analytics-identity'
import { readAnalyticsIdentity } from '../utils/analytics-events'
import { reportServerError } from '../utils/posthog-logs'

/**
 * Sends every server error that no route handled (an answer of 500 or above) to PostHog error
 * tracking: a route that throws, or a page that fails to render.
 *
 * It wraps the app's `onError` instead of using Nitro's `error` hook, because nothing waits for
 * that hook: the error answer goes out at once, and a serverless function may stop before the
 * report is sent. Here the report is sent first, within the PostHog client's 2 s limit.
 */
export default defineNitroPlugin((nitroApp) => {
  const options = nitroApp.h3App.options
  const { onError } = options
  options.onError = async (error, event) => {
    try {
      await reportServerError(error.cause ?? error, {
        path: event.path.split('?')[0] ?? event.path,
        method: event.method,
        status: error.statusCode,
        analytics: readAnalyticsIdentity({
          distinctId: getHeader(event, DISTINCT_ID_HEADER),
          sessionId: getHeader(event, SESSION_ID_HEADER),
        }),
      })
    } catch {
      // Reporting must never change the error answer.
    }
    return onError?.(error, event)
  }
})
