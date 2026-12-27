import { createTransport } from 'nodemailer'

export type Message = {
  from: string
  to: string
  subject: string
  html: string
  text: string
  headers: Record<string, string>
}

/** One message to one reader. Throw to report a failure. */
export type Transport = { send(message: Message): Promise<void> }
export type Env = Record<string, string | undefined>

export function smtp(
  env: Env,
  create: typeof createTransport = createTransport,
) {
  if (!env.SMTP_URL && !env.SMTP_HOST) throw Error('Set SMTP_URL or SMTP_HOST')
  const port = Number(env.SMTP_PORT ?? 587)
  const mailer = env.SMTP_URL
    ? create(env.SMTP_URL)
    : create({
        host: env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: env.SMTP_USER
          ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
          : undefined,
      })
  return {
    async send(message: Message) {
      await mailer.sendMail(message)
    },
  } satisfies Transport
}

export function resend(env: Env, request: typeof fetch = fetch) {
  const key = env.RESEND_API_KEY
  if (!key) throw Error('Set RESEND_API_KEY')
  return {
    async send({ to, ...message }: Message) {
      for (let attempt = 0; ; attempt++) {
        const response = await request('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...message, to: [to] }),
        })
        if (response.ok) return
        // Resend allows a couple of requests a second; wait and try again.
        if (response.status === 429 && attempt < 3) {
          const wait = Number(response.headers.get('retry-after')) || 1
          await new Promise((done) => setTimeout(done, wait * 1000))
          continue
        }
        throw Error(`Resend ${response.status}: ${await response.text()}`)
      }
    },
  } satisfies Transport
}

/** Add a provider here: `transports.mine = (env) => ({ send })`. */
export const transports: Record<string, (env: Env) => Transport> = {
  smtp,
  resend,
}

/** MASTHEAD_EMAIL_TRANSPORT, then `email.transport`, then whichever has credentials. */
export function pick(env: Env, configured?: string, available = transports) {
  const name =
    env.MASTHEAD_EMAIL_TRANSPORT ||
    configured ||
    (env.RESEND_API_KEY
      ? 'resend'
      : env.SMTP_URL || env.SMTP_HOST
        ? 'smtp'
        : undefined)
  if (!name)
    throw Error(
      'No mail transport. Set RESEND_API_KEY, or SMTP_URL (or SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS).',
    )
  if (!Object.hasOwn(available, name))
    throw Error(
      `Unknown transport "${name}". Available: ${Object.keys(available).join(', ')}`,
    )
  return { name, transport: available[name](env) }
}
