import { buildPushPayload, type PushSubscription, type VapidKeys } from '@block65/webcrypto-web-push'
import { z } from 'zod'

export type PushEnvironment = {
  GRADEMY_PUSH_ENABLED?: string
  VAPID_SUBJECT?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
}
export type PushConfig = {
  vapid: VapidKeys
  // Injection is only for a trusted server runtime or an isolated transport test.
  request?: (url: string, init: RequestInit) => Promise<Response>
}
export function pushConfig(env: PushEnvironment): PushConfig | undefined {
  const {
    GRADEMY_PUSH_ENABLED,
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = env
  if (
    GRADEMY_PUSH_ENABLED !== 'on' ||
    !publicKey ||
    !privateKey ||
    !subject ||
    !/^B[A-Za-z0-9_-]{86}$/.test(publicKey) ||
    !/^[A-Za-z0-9_-]{43}$/.test(privateKey) ||
    !/^(?:mailto:[^@\s]+@[^@\s]+|https:\/\/[^/\s]+(?:\/[^\s]*)?)$/.test(subject)
  )
    return undefined
  return { vapid: { publicKey, privateKey, subject } }
}

// A subscription supplied by a client is not permission to contact arbitrary URLs.
// Use only supported browser brokers. Never follow redirects or include cookies.
export function supportedBroker(endpoint: string) {
  try {
    const u = new URL(endpoint)
    if (
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      u.hash ||
      u.pathname === '/' ||
      u.href !== endpoint
    )
      return false
    return (
      u.hostname === 'fcm.googleapis.com' ||
      u.hostname === 'updates.push.services.mozilla.com' ||
      u.hostname === 'web.push.apple.com' ||
      /^([a-z0-9-]+\.)+notify\.windows\.com$/.test(u.hostname)
    )
  } catch {
    return false
  }
}
export const subscriptionSchema = z.strictObject({
  endpoint: z
    .string()
    .max(3072)
    .refine(supportedBroker, 'This browser’s push provider is unsupported. Use the calendar option.'),
  expirationTime: z.number().int().positive().nullable().default(null),
  keys: z.strictObject({
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
})
export const reminderText = 'Your study check-in is ready.'
export async function preparePush(subscription: PushSubscription, config: PushConfig, ttlSeconds = 120) {
  subscriptionSchema.parse(subscription)
  const payload = await buildPushPayload(
    { data: reminderText, options: { ttl: ttlSeconds, urgency: 'normal' } },
    subscription,
    config.vapid,
  )
  return async () => {
    const send = config.request ?? fetch
    const response = await send(subscription.endpoint, {
      ...payload,
      redirect: 'manual',
      credentials: 'omit',
      signal: AbortSignal.timeout(12_000),
    })
    await response.body?.cancel().catch(() => {})
    if (response.ok) return 'accepted'
    if (response.status === 404 || response.status === 410) return 'gone'
    return 'failed'
  }
}
