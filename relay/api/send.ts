// The Gazette relay: one small function that sends papers through the
// host's mail account, so readers need a token instead of a mail provider.
// A token can only ever mail the one address it was issued for, once a day.
// Everything lives in this file so any serverless host can run it as is.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

type Env = Record<string, string | undefined>

const encode = (text: string) => Buffer.from(text).toString('base64url')
const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url')

/** A token names the relay and the one reader it may mail, signed by the host. */
export function issue(email: string, url: string, secret: string) {
  const payload = encode(JSON.stringify({ u: url, e: email.toLowerCase() }))
  return `${payload}.${sign(payload, secret)}`
}

/** The reader a token was issued for, or undefined if it is not ours. */
export function reader(token: string, secret: string) {
  const [payload, signature = ''] = token.split('.')
  const expected = Buffer.from(sign(payload, secret))
  const given = Buffer.from(signature)
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return
  try {
    const { e } = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return typeof e === 'string' ? e : undefined
  } catch {}
}

const reply = (status: number, message: string) =>
  Response.json(status < 300 ? { ok: true, message } : { error: message }, {
    status,
  })
const limit = 1_000_000

export async function handle(
  request: Request,
  env: Env,
  send: typeof fetch = fetch,
  now = new Date(),
) {
  // Preserve signed tokens issued before the Vercel project was renamed.
  const secret = env.GAZETTE_RELAY_SECRET ?? env.MASTHEAD_RELAY_SECRET
  const from = env.GAZETTE_RELAY_FROM ?? env.MASTHEAD_RELAY_FROM
  if (!secret || !from || !env.RESEND_API_KEY)
    return reply(500, 'The relay is not set up.')

  const token = request.headers.get('authorization')?.replace(/^Bearer /, '')
  const to = token && reader(token, secret)
  if (!to) return reply(401, 'This token is not valid for this relay.')
  const blocked = (env.GAZETTE_RELAY_BLOCKED ?? '').toLowerCase().split(',')
  if (blocked.map((address) => address.trim()).includes(to))
    return reply(403, 'This token has been switched off.')

  const raw = await request.text()
  if (raw.length > limit) return reply(413, 'The paper is too large to send.')
  let mail: Record<string, unknown>
  try {
    mail = JSON.parse(raw)
  } catch {
    return reply(400, 'Send JSON with name, subject, html and text.')
  }
  const { name, subject, html, text } = mail
  if (
    typeof subject !== 'string' ||
    typeof html !== 'string' ||
    typeof text !== 'string' ||
    !subject.trim() ||
    !html
  )
    return reply(400, 'Send JSON with name, subject, html and text.')

  // The paper chooses its display name; the address is always the host's.
  const title =
    String(name ?? '')
      .replace(/[^\p{L}\p{N} .,'&-]/gu, '')
      .trim()
      .slice(0, 80) || 'Gazette'
  // The mail provider refuses a second, different message under the same key
  // for a day, which is what limits each reader to one paper a day.
  const day = now.toISOString().slice(0, 10)
  const key = createHash('sha256').update(`${to} ${day}`).digest('hex')
  const response = await send('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'gazette-' + key.slice(0, 40),
    },
    body: JSON.stringify({
      from: `${title} <${from}>`,
      to: [to],
      subject: subject.replace(/\s+/g, ' ').trim().slice(0, 300),
      html,
      text,
    }),
  })
  if (response.ok) return reply(200, 'Sent.')
  if (response.status === 409)
    return reply(429, 'This reader has already been sent a paper today.')
  console.error('Mail provider', response.status, await response.text())
  return reply(502, 'The mail provider refused the message.')
}

export const POST = (request: Request) => handle(request, process.env)
