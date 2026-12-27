import { expect, test } from 'bun:test'
import { handle, issue, reader } from './api/send'

const env = {
  MASTHEAD_RELAY_SECRET: 'secret',
  MASTHEAD_RELAY_FROM: 'paper@mail.example.com',
  RESEND_API_KEY: 're_test',
}
const url = 'https://relay.example.com/api/send'
const mail = {
  name: 'The <b>Ledger</b>',
  subject: 'Hi\nthere',
  html: '<p>x</p>',
  text: 'x',
}
const post = (token: string, body: unknown = mail) =>
  new Request(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

test('a token mails only the reader it was issued for', async () => {
  const token = issue('Friend@Example.com', url, 'secret')
  expect(reader(token, 'secret')).toBe('friend@example.com')
  const calls: { headers: Record<string, string>; body: any }[] = []
  const send = (async (_: unknown, init: RequestInit) => {
    calls.push({
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string),
    })
    return Response.json({ id: '1' })
  }) as unknown as typeof fetch
  const day = new Date('2027-01-04T07:00:00Z')
  const response = await handle(
    post(token, { ...mail, to: ['victim@example.com'], from: 'ceo@bank.com' }),
    env,
    send,
    day,
  )
  expect(response.status).toBe(200)
  expect(calls[0].body.to).toEqual(['friend@example.com'])
  expect(calls[0].body.from).toBe('The bLedgerb <paper@mail.example.com>')
  expect(calls[0].body.subject).toBe('Hi there')
  // The same reader on the same day reuses the key; the next day does not.
  await handle(post(token), env, send, day)
  await handle(post(token), env, send, new Date('2027-01-05T07:00:00Z'))
  const keys = calls.map((call) => call.headers['Idempotency-Key'])
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).not.toBe(keys[0])
})

test('the relay turns away what it should', async () => {
  const never = (() => {
    throw Error('must not send')
  }) as unknown as typeof fetch
  const token = issue('friend@example.com', url, 'secret')
  const status = async (request: Request, extra = {}) =>
    (await handle(request, { ...env, ...extra }, never)).status
  expect(await status(post(issue('friend@example.com', url, 'other')))).toBe(
    401,
  )
  expect(await status(post(token.slice(0, -2)))).toBe(401)
  expect(await status(post('nonsense'))).toBe(401)
  expect(await status(new Request(url, { method: 'POST' }))).toBe(401)
  expect(
    await status(post(token), {
      MASTHEAD_RELAY_BLOCKED: 'a@b.co, Friend@example.com',
    }),
  ).toBe(403)
  expect(await status(post(token, 'not json'))).toBe(400)
  expect(await status(post(token, { subject: 'x' }))).toBe(400)
  expect(
    await status(post(token, { ...mail, html: 'x'.repeat(1_000_001) })),
  ).toBe(413)
  expect(await status(post(token), { RESEND_API_KEY: undefined })).toBe(500)
})

test('a second paper on the same day is refused politely', async () => {
  const taken = (async () =>
    new Response('{}', { status: 409 })) as unknown as typeof fetch
  const token = issue('friend@example.com', url, 'secret')
  const response = await handle(post(token), env, taken)
  expect(response.status).toBe(429)
  expect((await response.json()).error).toContain('already')
})
