import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { loadPaper } from '@masthead/core/load'
import { render } from './render'
import {
  pick,
  ticket,
  transports,
  type Env,
  type Transport,
} from './transports'

export { render, type RenderOptions, type Rendered } from './render'
export {
  pick,
  relay,
  resend,
  smtp,
  ticket,
  transports,
  type Env,
  type Message,
  type Transport,
} from './transports'

const usage = `masthead send [directory] [flags]

  --date YYYY-MM-DD  edition to send (default: the latest)
  --dry-run          write the .html and .txt and send nothing
  --out <directory>  where --dry-run writes (default: a folder per paper in the system temp directory)
  --to <address>     send a test to this address only; not recorded
  --force            send again to readers who already have this edition

Environment: MASTHEAD_EMAIL_FROM, MASTHEAD_EMAIL_TO (comma separated), MASTHEAD_SITE_URL,
MASTHEAD_EMAIL_UNSUBSCRIBE, MASTHEAD_EMAIL_TRANSPORT (smtp, resend or relay), RESEND_API_KEY,
MASTHEAD_RELAY_TOKEN (a token from someone who hosts a Masthead relay),
SMTP_URL or SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS.`

/** Readers who have each edition, by hashed address so the file can be public. */
export const sentLog = 'sent.json'
type Log = Record<string, { sentAt: string; recipients: string[] }>

const hash = (address: string) =>
  createHash('sha256')
    .update(address.trim().toLowerCase())
    .digest('hex')
    .slice(0, 16)
const list = (value?: string) =>
  (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

type Options = {
  env?: Env
  transports?: Record<string, (env: Env) => Transport>
  print?: (line: string) => void
}

export async function run(
  directory: string,
  args: string[],
  { env = process.env, print = console.log, ...options }: Options = {},
): Promise<number> {
  try {
    const { values: flags } = parseArgs({
      args,
      options: {
        date: { type: 'string' },
        'dry-run': { type: 'boolean' },
        out: { type: 'string' },
        to: { type: 'string', multiple: true },
        force: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    })
    if (flags.help) return (print(usage), 0)

    const paper = loadPaper(directory)
    const settings = paper.config.email ?? {}
    const edition = flags.date
      ? paper.editions.find((e) => e.date === flags.date)
      : paper.editions[0]
    if (!edition) throw Error(`No edition dated ${flags.date}`)

    const site = env.MASTHEAD_SITE_URL || settings.site
    const unsubscribe = env.MASTHEAD_EMAIL_UNSUBSCRIBE || settings.unsubscribe
    const compose = (to: string) => {
      // {email} lets one address serve every reader.
      const leave = unsubscribe?.replaceAll('{email}', encodeURIComponent(to))
      const headers: Record<string, string> = {}
      if (leave) headers['List-Unsubscribe'] = `<${leave}>`
      if (leave?.startsWith('https:'))
        headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
      const mail = render(paper.config, edition, {
        site,
        subject: settings.subject,
        unsubscribe: leave,
      })
      return { ...mail, to, headers }
    }

    // Through a relay, the token decides who is mailed and from what address.
    const { name, transport } = flags['dry-run']
      ? { name: '', transport: undefined }
      : pick(env, settings.transport, options.transports ?? transports)
    const relayed =
      name === 'relay' ? ticket(env.MASTHEAD_RELAY_TOKEN) : undefined
    const test = flags.to?.flatMap(list)
    const readers = [
      ...new Map(
        (
          test ?? [
            ...(relayed ? [relayed.to] : (settings.to ?? [])),
            ...(relayed ? [] : list(env.MASTHEAD_EMAIL_TO)),
          ]
        ).map((address) => [address.toLowerCase(), address]),
      ).values(),
    ]
    const invalid = readers.find((a) => !/^[^\s@<>,]+@[^\s@<>,]+$/.test(a))
    if (invalid) throw Error(`Not an email address: ${invalid}`)

    if (flags['dry-run']) {
      // One folder per paper, so two papers' previews never overwrite each other.
      const out = resolve(
        flags.out ??
          join(tmpdir(), 'masthead-email', basename(resolve(directory))),
      )
      const mail = compose(readers[0] ?? 'reader@example.com')
      await mkdir(out, { recursive: true })
      for (const [extension, content] of [
        ['html', mail.html],
        ['txt', mail.text],
      ])
        await writeFile(join(out, `${edition.date}.${extension}`), content)
      print(`Subject: ${mail.subject}`)
      print(`Would send to ${readers.length} reader(s). Nothing was sent.`)
      print(`Wrote ${join(out, edition.date)}.html and .txt`)
      if (!site)
        print('No site URL (email.site or MASTHEAD_SITE_URL), so no images.')
      return 0
    }

    const from =
      env.MASTHEAD_EMAIL_FROM || settings.from || (relayed && paper.config.name)
    if (!from) throw Error('Set email.from or MASTHEAD_EMAIL_FROM')
    if (!readers.length)
      throw Error('No readers. Set email.to, MASTHEAD_EMAIL_TO or --to')

    const file = join(directory, sentLog)
    const log: Log = await readFile(file, 'utf8').then(JSON.parse, (error) => {
      if (error.code === 'ENOENT') return {}
      throw Error(`Cannot read ${file}: ${error.message}`)
    })
    const had = new Set(
      test || flags.force ? [] : log[edition.date]?.recipients,
    )
    const pending = readers.filter((a) => !had.has(hash(a)))
    if (!pending.length) {
      print(
        `${edition.date} was already sent to every reader (see ${file}). Pass --force to send it again.`,
      )
      return 0
    }

    let failed = 0
    for (const to of pending) {
      try {
        await transport!.send({ from, ...compose(to) })
      } catch (error) {
        failed++
        print(
          `Failed for ${to}: ${error instanceof Error ? error.message : error}`,
        )
        continue
      }
      if (test) continue
      // Written after each reader so a crash never causes a second copy.
      const entry = (log[edition.date] ??= { sentAt: '', recipients: [] })
      entry.sentAt = new Date().toISOString()
      entry.recipients = [...new Set([...entry.recipients, hash(to)])]
      await writeFile(file, JSON.stringify(log, null, 2) + '\n')
    }
    const sent = pending.length - failed
    print(
      `Sent ${edition.date} to ${sent} of ${pending.length} reader(s) by ${name}.` +
        (test ? ' Test send, not recorded.' : ` Recorded in ${file}.`),
    )
    return failed ? 1 : 0
  } catch (error) {
    print(error instanceof Error ? error.message : String(error))
    return 1
  }
}
