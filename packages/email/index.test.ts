import { afterAll, expect, test } from 'bun:test'
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { config } from '@masthead/core'
import { loadPaper } from '@masthead/core/load'
import {
  pick,
  relay,
  render,
  resend,
  run,
  sentLog,
  smtp,
  type Message,
} from './index'

const sample = resolve(import.meta.dir, '../../examples/signal')
const paper = loadPaper(sample)
const issue = paper.editions[0]
const site = 'https://paper.example.test'

const temporary: string[] = []
afterAll(() =>
  Promise.all(temporary.map((d) => rm(d, { recursive: true, force: true }))),
)
const scratch = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'masthead-email-test-'))
  temporary.push(dir)
  return dir
}
// A copy of the sample paper, so the sent log never lands in examples/.
const copy = async (email = '') => {
  const dir = await scratch()
  await cp(sample, dir, { recursive: true })
  await writeFile(
    join(dir, 'newspaper.yaml'),
    (await readFile(join(sample, 'newspaper.yaml'), 'utf8')) + email,
  )
  return dir
}
// Records what would be sent. Nothing here ever reaches a mail host.
const outbox = (fail?: (m: Message) => boolean) => {
  const sent: Message[] = []
  const lines: string[] = []
  return {
    sent,
    lines,
    options: (env: Record<string, string> = {}) => ({
      env: { MASTHEAD_EMAIL_TRANSPORT: 'mock', ...env },
      print: (line: string) => void lines.push(line),
      transports: {
        mock: () => ({
          async send(message: Message) {
            if (fail?.(message)) throw Error('mailbox full')
            sent.push(message)
          },
        }),
      },
    }),
  }
}
const email = `
email:
  from: The Signal <paper@example.test>
  to: [ada@example.test, grace@example.test]
`

test('accepts an email block and rejects secrets in it', () => {
  expect(
    config.safeParse({ name: 'T', email: { site, to: ['a@example.test'] } })
      .success,
  ).toBe(true)
  expect(
    config.safeParse({ name: 'T', email: { password: 'x' } }).success,
  ).toBe(false)
  expect(
    config.safeParse({ name: 'T', email: { site: 'ftp://x' } }).success,
  ).toBe(false)
})

test('renders the lead first, then the rest', () => {
  const { subject, html } = render(paper.config, issue)
  expect(subject).toBe('The Signal: ' + issue.articles[0].title)
  const at = issue.articles.map((a) => html.indexOf(a.summary))
  expect(at.every((n) => n > 0)).toBe(true)
  expect(at).toEqual([...at].sort((a, b) => a - b))
  expect(html.match(/<h2/g)).toHaveLength(issue.articles.length)
  expect(html).toContain('font-size:30px')
  expect(html).toContain('Georgia')
  expect(html).toContain('role="presentation"')
  // The preheader is the first text in the body.
  expect(
    html.split('<body')[1].indexOf(issue.articles[0].summary),
  ).toBeLessThan(html.split('<body')[1].indexOf(paper.config.name))
})

test('carries nothing a mail client would strip or block', () => {
  const { html } = render(paper.config, issue, { site })
  expect(html).not.toMatch(/<script|<link|@import|@font-face|url\(|<iframe/i)
  expect(html).not.toMatch(/\son\w+=/i)
  expect(html).not.toContain('data:')
  expect(html.match(/<style/g)).toHaveLength(1)
})

test('without a site: no images, titles link to the first source', () => {
  const { html, text } = render(paper.config, issue)
  expect(html).not.toContain('<img')
  expect(html).not.toContain('Read on the web')
  for (const a of issue.articles)
    expect(html).toContain(
      `<a class="ink" href="${a.sources[0].url.replaceAll('&', '&amp;')}"`,
    )
  expect(text).not.toContain('Read on the web')
})

test('with a site: reader links, a public image and alt text', () => {
  const { html, text } = render(paper.config, issue, { site: site + '/' })
  const [lead] = issue.articles
  expect(html).toContain(`href="${site}/${issue.date}/${lead.id}/"`)
  expect(html).toContain(`src="${site}/images/${lead.image!.file}"`)
  expect(html).toContain(`alt="${lead.image!.alt}"`)
  expect(html.match(/<img/g)).toHaveLength(1)
  expect(html).toContain(`<a href="${site}/#/${issue.date}"`)
  expect(html).toContain('Read on the web')
  expect(text).toContain(`Read on the web: ${site}/#/${issue.date}`)
  // A site that is not an absolute web address counts as none.
  for (const bad of ['/paper', 'javascript:alert(1)', 'paper.example.test'])
    expect(render(paper.config, issue, { site: bad }).html).not.toContain(
      '<img',
    )
})

test('the text alternative carries the same stories', () => {
  const { text } = render(paper.config, issue, {
    unsubscribe: 'mailto:x@y.test',
  })
  expect(text).toStartWith('THE SIGNAL\nWednesday, December 16, 2026\n')
  for (const a of issue.articles) {
    expect(text).toContain(a.title)
    expect(text).toContain(a.summary)
    for (const s of a.sources) expect(text).toContain(`${s.name}: ${s.url}`)
  }
  expect(text).toContain('Unsubscribe: mailto:x@y.test')
  expect(text).not.toMatch(/<[a-z]/i)
})

test('escapes hostile strings everywhere', () => {
  const evil = '"><script>alert(1)</script><img src=x onerror=alert(1)>'
  const [lead] = issue.articles
  const hostile = {
    ...issue,
    articles: [
      {
        ...lead,
        section: evil,
        title: evil,
        summary: evil + ' & more',
        image: { ...lead.image!, alt: evil, credit: evil },
        sources: [
          { name: evil, url: 'https://example.test/?a="><script>&b=\'x' },
          { name: 'sneaky', url: 'javascript:alert(1)' },
        ],
      },
    ],
  }
  for (const options of [{}, { site, unsubscribe: 'javascript:alert(1)' }]) {
    const { html, subject } = render(
      { name: evil, brief: evil, accent: 'red;}</style>' },
      hostile,
      { ...options, subject: '{name}\r\nBcc: x@y.test {title}' },
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('red;}')
    expect(html).not.toContain('Unsubscribe')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&amp; more')
    expect(html).toContain(', sneaky</p>')
    // Every attribute value is still closed by its own quote.
    for (const [, href] of html.matchAll(/href="([^"]*)"/g))
      expect(href).toStartWith('https://')
    expect(subject).not.toMatch(/[\r\n]/)
  }
})

test('uses the accent and the subject template', () => {
  const { html, subject } = render(
    { ...paper.config, accent: '#00694b' },
    issue,
    {
      subject: '{name} for {date}',
    },
  )
  expect(html).toContain('color:#00694b')
  expect(subject).toBe('The Signal for Wednesday, December 16, 2026')
})

test('picks a transport from the environment or the config', () => {
  const made: unknown[] = []
  const available = {
    smtp: (env: object) => (made.push(['smtp', env]), { send: async () => {} }),
    resend: () => (made.push(['resend']), { send: async () => {} }),
  }
  expect(pick({ RESEND_API_KEY: 'k' }, undefined, available).name).toBe(
    'resend',
  )
  expect(pick({ SMTP_HOST: 'h' }, undefined, available).name).toBe('smtp')
  expect(pick({ SMTP_URL: 'smtp://h' }, undefined, available).name).toBe('smtp')
  expect(pick({ RESEND_API_KEY: 'k' }, 'smtp', available).name).toBe('smtp')
  expect(
    pick(
      { MASTHEAD_EMAIL_TRANSPORT: 'resend', SMTP_HOST: 'h' },
      'smtp',
      available,
    ).name,
  ).toBe('resend')
  expect(() => pick({}, undefined, available)).toThrow('No mail transport')
  expect(() => pick({}, 'pigeon', available)).toThrow('Unknown transport')
  expect(() => pick({}, 'constructor', available)).toThrow('Unknown transport')
  expect(() => pick({}, 'resend')).toThrow('RESEND_API_KEY')
  expect(() => pick({}, 'smtp')).toThrow('SMTP_URL')
})

const message: Message = {
  from: 'The Signal <paper@example.test>',
  to: 'ada@example.test',
  subject: 'Hello',
  html: '<p>Hello</p>',
  text: 'Hello',
  headers: { 'List-Unsubscribe': '<mailto:leave@example.test>' },
}

test('resend posts one message with the key from the environment', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const replies = [
    new Response('slow down', {
      status: 429,
      headers: { 'retry-after': '0.01' },
    }),
    new Response('{}'),
  ]
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return replies.shift()!
  }) as unknown as typeof fetch
  await resend({ RESEND_API_KEY: 'secret' }, request).send(message)
  expect(calls).toHaveLength(2)
  expect(calls[1].url).toBe('https://api.resend.com/emails')
  expect(new Headers(calls[1].init.headers).get('authorization')).toBe(
    'Bearer secret',
  )
  expect(JSON.parse(calls[1].init.body as string)).toEqual({
    ...message,
    to: ['ada@example.test'],
  })
  const refuse = (async () =>
    new Response('bad key', { status: 401 })) as unknown as typeof fetch
  expect(resend({ RESEND_API_KEY: 'x' }, refuse).send(message)).rejects.toThrow(
    'Resend 401: bad key',
  )
})

test('smtp configures the mailer from the environment', async () => {
  const made: unknown[] = []
  const mailed: unknown[] = []
  const create = ((options: unknown) => {
    made.push(options)
    return { sendMail: async (m: unknown) => void mailed.push(m) }
  }) as never
  await smtp(
    {
      SMTP_HOST: 'mail.example.test',
      SMTP_PORT: '465',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
    },
    create,
  ).send(message)
  smtp({ SMTP_URL: 'smtps://u:p@mail.example.test' }, create)
  smtp({ SMTP_HOST: 'mail.example.test' }, create)
  expect(made).toEqual([
    {
      host: 'mail.example.test',
      port: 465,
      secure: true,
      auth: { user: 'u', pass: 'p' },
    },
    'smtps://u:p@mail.example.test',
    { host: 'mail.example.test', port: 587, secure: false, auth: undefined },
  ])
  expect(mailed).toEqual([message])
})

test('a dry run writes both files and sends nothing', async () => {
  const dir = await copy(email)
  const out = await scratch()
  const box = outbox()
  expect(await run(dir, ['--dry-run', '--out', out], box.options())).toBe(0)
  expect(box.sent).toHaveLength(0)
  expect((await readdir(out)).sort()).toEqual([
    issue.date + '.html',
    issue.date + '.txt',
  ])
  const mail = render(paper.config, issue)
  expect(await readFile(join(out, issue.date + '.html'), 'utf8')).toBe(
    mail.html,
  )
  expect(await readFile(join(out, issue.date + '.txt'), 'utf8')).toBe(mail.text)
  expect(await Bun.file(join(dir, sentLog)).exists()).toBe(false)
  expect(box.lines.join('\n')).toContain('Nothing was sent')
  // It needs no sender, readers or credentials.
  expect(
    await run(await copy(), ['--dry-run', '--out', out], {
      env: {},
      print: () => {},
    }),
  ).toBe(0)
})

test('sends each reader their own copy, once', async () => {
  const dir = await copy(
    email + '  unsubscribe: https://paper.example.test/leave?e={email}\n',
  )
  const box = outbox()
  const env = {
    MASTHEAD_EMAIL_TO: 'Ada@example.test, linus@example.test',
    MASTHEAD_SITE_URL: site,
  }
  expect(await run(dir, [], box.options(env))).toBe(0)
  expect(box.sent.map((m) => m.to)).toEqual([
    'Ada@example.test',
    'grace@example.test',
    'linus@example.test',
  ])
  const [first] = box.sent
  expect(first.from).toBe('The Signal <paper@example.test>')
  expect(first.headers).toEqual({
    'List-Unsubscribe':
      '<https://paper.example.test/leave?e=Ada%40example.test>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  })
  expect(first.html).toContain('leave?e=Ada%40example.test')
  expect(first.html).toContain(site + '/images/')

  const file = join(dir, sentLog)
  const log = await readFile(file, 'utf8')
  expect(JSON.parse(log)[issue.date].recipients).toHaveLength(3)
  expect(log).not.toContain('example.test')
  expect(box.lines.at(-1)).toContain(file)

  // Again: nothing to do, which is not a failure, and it says where the log is.
  expect(await run(dir, [], box.options(env))).toBe(0)
  expect(box.sent).toHaveLength(3)
  expect(box.lines.at(-1)).toContain(file)
  expect(box.lines.at(-1)).toContain('--force')

  // A new reader gets it; the others are not sent a second copy.
  expect(
    await run(
      dir,
      [],
      box.options({ ...env, MASTHEAD_EMAIL_TO: 'new@example.test' }),
    ),
  ).toBe(0)
  expect(box.sent.map((m) => m.to).slice(3)).toEqual(['new@example.test'])

  // Another edition is a separate matter, and --force overrides the log.
  expect(await run(dir, ['--date', '2026-12-15'], box.options())).toBe(0)
  expect(box.sent).toHaveLength(6)
  expect(await run(dir, ['--force'], box.options())).toBe(0)
  expect(box.sent).toHaveLength(8)
})

test('--to is a test send that leaves no record', async () => {
  const dir = await copy(email)
  const box = outbox()
  expect(await run(dir, ['--to', 'me@example.test'], box.options())).toBe(0)
  expect(await run(dir, ['--to', 'me@example.test'], box.options())).toBe(0)
  expect(box.sent.map((m) => m.to)).toEqual([
    'me@example.test',
    'me@example.test',
  ])
  expect(await Bun.file(join(dir, sentLog)).exists()).toBe(false)
  expect(await run(dir, [], box.options())).toBe(0)
  expect(box.sent).toHaveLength(4)
})

test('a failed reader is retried next time, the others are not', async () => {
  const dir = await copy(email)
  let broken = true
  const box = outbox((m) => broken && m.to.startsWith('grace'))
  expect(await run(dir, [], box.options())).toBe(1)
  expect(box.sent.map((m) => m.to)).toEqual(['ada@example.test'])
  expect(box.lines.join('\n')).toContain('mailbox full')
  broken = false
  expect(await run(dir, [], box.options())).toBe(0)
  expect(box.sent.map((m) => m.to)).toEqual([
    'ada@example.test',
    'grace@example.test',
  ])
})

test('explains what is missing instead of sending', async () => {
  const box = outbox()
  const bare = await copy()
  expect(await run(bare, [], box.options())).toBe(1)
  expect(box.lines.at(-1)).toContain('MASTHEAD_EMAIL_FROM')
  expect(
    await run(bare, [], box.options({ MASTHEAD_EMAIL_FROM: 'a@example.test' })),
  ).toBe(1)
  expect(box.lines.at(-1)).toContain('MASTHEAD_EMAIL_TO')
  const dir = await copy(email)
  expect(await run(dir, ['--date', '2020-01-01'], box.options())).toBe(1)
  expect(box.lines.at(-1)).toContain('No edition dated 2020-01-01')
  expect(await run(dir, ['--to', 'not an address'], box.options())).toBe(1)
  expect(await run(dir, ['--bogus'], box.options())).toBe(1)
  expect(
    await run(dir, [], { env: {}, print: (l) => void box.lines.push(l) }),
  ).toBe(1)
  expect(box.lines.at(-1)).toContain('No mail transport')
  expect(await run(join(dir, 'missing'), [], box.options())).toBe(1)
  expect(box.sent).toHaveLength(0)
})

test('the email wears the paper’s design', () => {
  const plain = render(paper.config, issue).html
  expect(plain).toContain('background:#fdfcf9')
  expect(plain).toContain('prefers-color-scheme: dark')

  const { html } = render(
    {
      ...paper.config,
      accent: '#00694b',
      design: {
        colors: { page: '#0e1116', ink: '#e8e6e1', accent: '#ffb000' },
        type: { nameplate: 'inter', headline: 'inter', body: 'plex-mono' },
        layout: { nameplate: 'left', images: 'none' },
      },
    },
    issue,
    { site },
  )
  expect(html).toContain('background:#0e1116')
  expect(html).toContain('color:#e8e6e1')
  expect(html).toContain('color:#ffb000')
  expect(html).not.toContain('#00694b')
  expect(html).toContain("'IBM Plex Mono'")
  expect(html).toContain('content="dark only"')
  // Its own colours are kept: nothing swaps them in dark mode.
  expect(html).not.toContain('prefers-color-scheme')
  expect(html).not.toContain('<img')
  expect(html).toContain('<td align="left"')

  expect(render({ ...paper.config, theme: 'midnight' }, issue).html).toContain(
    'background:#111418',
  )
})

test('a relay token is all a reader needs to be sent their paper', async () => {
  const { issue } = await import('../../relay/api/send')
  const token = issue('friend@example.test', 'https://relay.test/api/send', 's')
  const calls: { url: string; headers: Record<string, string>; body: any }[] =
    []
  const request = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string),
    })
    return Response.json({ ok: true })
  }) as unknown as typeof fetch
  // No email block at all: the token supplies the relay and the reader.
  const dir = await copy()
  const lines: string[] = []
  const options = {
    env: { MASTHEAD_RELAY_TOKEN: token },
    print: (line: string) => void lines.push(line),
    transports: {
      relay: (env: Record<string, string | undefined>) => relay(env, request),
    },
  }
  expect(await run(dir, [], options)).toBe(0)
  expect(calls).toHaveLength(1)
  expect(calls[0].url).toBe('https://relay.test/api/send')
  expect(calls[0].headers.Authorization).toBe('Bearer ' + token)
  expect(calls[0].body.name).toBe('The Signal')
  expect(calls[0].body.html).toContain('<html')
  expect(calls[0].body.to).toBeUndefined()
  expect(lines.join('\n')).toContain('1 of 1 reader(s) by relay')
  // A refusal is reported with the relay's reason.
  const refuse = (async () =>
    Response.json(
      { error: 'already today' },
      { status: 429 },
    )) as unknown as typeof fetch
  expect(
    relay({ MASTHEAD_RELAY_TOKEN: token }, refuse).send(
      {} as Message & { from: string },
    ),
  ).rejects.toThrow()
  expect(() => relay({ MASTHEAD_RELAY_TOKEN: 'junk' })).toThrow(
    'MASTHEAD_RELAY_TOKEN',
  )
})
