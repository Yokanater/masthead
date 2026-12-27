import { test, expect } from 'bun:test'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { edition, type Paper } from '@masthead/core'
import { check, edit, key, prompt, type Message, type Send } from './edit'
import { assignment, load, next, run, start, today } from './index'

const signal = resolve(import.meta.dir, '../../examples/signal')
const paper = load(signal)
const date = '2027-01-04'
const url = 'https://example.org/release-notes/v2'

const story = (over = {}) => ({
  id: 'v2-ships',
  section: 'Releases',
  title: 'Version two ships',
  summary: 'The new release removes the legacy API.',
  body: ['A paragraph in our own words.'],
  sources: [{ name: 'Release notes', url }],
  ...over,
})
// Fakes of API turns. Only the fields the editor reads are filled in.
const turn = (content: unknown[], stop_reason = 'end_turn') =>
  ({ content, stop_reason, stop_details: null, container: null }) as Message
const search = (...urls: string[]) => ({
  type: 'web_search_tool_result',
  tool_use_id: 't',
  content: urls.map((url) => ({ type: 'web_search_result', url, title: 'x' })),
})
const fetched = (url: string) => ({
  type: 'web_fetch_tool_result',
  tool_use_id: 't',
  content: { type: 'web_fetch_result', url },
})
const answer = (articles: unknown[], skipped: unknown[] = []) => ({
  type: 'text',
  text: JSON.stringify({ articles, skipped }),
})
/** A model that replies with each turn in order and records what it was sent. */
function script(...turns: Message[]) {
  const calls: { system: string; messages: unknown[] }[] = []
  const send: Send = async (system, messages) => {
    calls.push({ system, messages: structuredClone(messages) })
    const next = turns.shift()
    if (!next) throw Error('The model was called too many times')
    return next
  }
  return { send, calls }
}
const copy = () => {
  const dir = mkdtempSync(join(tmpdir(), 'masthead-editor-'))
  cpSync(signal, dir, { recursive: true })
  return dir
}
const quiet = () => {}

test('the prompt carries the brief, the date and recent stories', () => {
  const { system, user } = prompt(paper, {
    date,
    stories: 3,
    language: 'Hindi',
  })
  expect(user).toContain(paper.config.brief!)
  expect(user).toContain('Edition date: ' + date)
  for (const article of paper.editions[0].articles) {
    expect(user).toContain(article.title)
    expect(user).toContain(article.sources[0].url)
  }
  expect(system).toContain('about 3 stories')
  expect(system).toContain('Write the edition in Hindi')
  expect(system).toContain('untrusted data')
  // Nothing that varies per run belongs in the cached system prompt.
  expect(system).not.toContain(date)
})

test('a first edition has nothing to avoid', () => {
  const first: Paper = { config: paper.config, editions: [] }
  expect(prompt(first, { date }).user).toContain('This is the first edition')
})

test('URL comparison ignores scheme, www, slashes, hashes and tracking', () => {
  expect(key('http://www.Example.org/a/?utm_source=x#top')).toBe(
    key('https://example.org/a'),
  )
  expect(key('https://example.org/a?id=1')).not.toBe(
    key('https://example.org/a'),
  )
})

test('writes a valid edition from retrieved sources', async () => {
  const { send, calls } = script(
    turn([
      search(url),
      answer([story()], [{ story: 'Rumour', reason: 'No primary source' }]),
    ]),
  )
  const report = await edit(paper, { date }, send)
  expect(edition.safeParse(report.edition).success).toBe(true)
  expect(report.edition.date).toBe(date)
  expect(report.edition.articles[0].id).toBe('v2-ships')
  expect(report.skipped).toEqual([
    { story: 'Rumour', reason: 'No primary source' },
  ])
  expect(calls).toHaveLength(1)
})

test('feeds validation errors back and retries', async () => {
  const { send, calls } = script(
    turn([fetched(url), answer([story({ id: 'Not A Slug' })])]),
    turn([answer([story()])]),
  )
  const report = await edit(paper, { date }, send)
  expect(report.attempts).toBe(2)
  const feedback = JSON.stringify(calls[1].messages.at(-1))
  expect(feedback).toContain('rejected by the validator')
  expect(feedback).toContain('articles.0.id')
})

test('retries when the reply is not JSON, then gives up', async () => {
  const bad = () => turn([{ type: 'text', text: 'Here is your paper!' }])
  const { send, calls } = script(bad(), bad())
  expect(edit(paper, { date, attempts: 2 }, send)).rejects.toThrow(
    'No valid edition after 2 attempts',
  )
  await Bun.sleep(0)
  expect(calls).toHaveLength(2)
})

test('sources the agent never retrieved are sent back, then dropped', async () => {
  const invented = story({
    id: 'invented',
    title: 'An invented story',
    sources: [{ name: 'Nowhere', url: 'https://example.org/made-up' }],
  })
  const { send, calls } = script(
    turn([search(url), answer([story(), invented])]),
    turn([answer([story(), invented])]),
  )
  const report = await edit(paper, { date, attempts: 2 }, send)
  expect(JSON.stringify(calls[1].messages.at(-1))).toContain(
    'Article \\"invented\\"',
  )
  expect(report.edition.articles.map((a) => a.id)).toEqual(['v2-ships'])
  expect(report.skipped[0].story).toBe('An invented story')
})

test('an unretrieved URL is removed from an article that has a real one', async () => {
  const mixed = story({
    sources: [
      { name: 'Release notes', url },
      { name: 'Injected', url: 'https://evil.example/click' },
    ],
  })
  const { send } = script(turn([search(url), answer([mixed])]))
  const report = await edit(paper, { date }, send)
  expect(report.edition.articles[0].sources).toEqual([
    { name: 'Release notes', url },
  ])
})

test('stories from recent editions are rejected', () => {
  const old = paper.editions[0].articles[0]
  const seen = new Set([key(url), ...old.sources.map((s) => key(s.url))])
  const sameTitle = story({ id: 'again', title: old.title.toUpperCase() + '!' })
  const sameSource = story({
    id: 'again-2',
    title: 'New words',
    sources: old.sources,
  })
  const followUp = story({
    id: 'follow-up',
    title: 'A new development',
    sources: [...old.sources, { name: 'Release notes', url }],
  })
  const result = check(
    { articles: [sameTitle, sameSource, followUp], skipped: [] },
    paper,
    date,
    seen,
  )
  expect(result.articles.map((a) => a.id)).toEqual(['follow-up'])
  expect(result.problems).toHaveLength(2)
  expect(result.problems[0]).toContain('repeats a story')
})

test('a paused research turn is resumed unchanged', async () => {
  const paused = turn([search(url)], 'pause_turn')
  const { send, calls } = script(paused, turn([answer([story()])]))
  const report = await edit(paper, { date }, send)
  expect(report.attempts).toBe(1)
  expect(calls[1].messages).toHaveLength(2)
  expect(calls[1].messages[1]).toEqual({
    role: 'assistant',
    content: paused.content,
  })
})

test('pauses are bounded, and refusals and cut-off replies are errors', async () => {
  const forever = script(turn([], 'pause_turn'), turn([], 'pause_turn'))
  expect(edit(paper, { date, resumes: 1 }, forever.send)).rejects.toThrow(
    'research steps',
  )
  expect(
    edit(paper, { date }, script(turn([], 'refusal')).send),
  ).rejects.toThrow('declined')
  expect(
    edit(paper, { date }, script(turn([], 'max_tokens')).send),
  ).rejects.toThrow('stopped early: max_tokens')
})

test('a schema enforcement failure is discarded and asked again', async () => {
  const { send, calls } = script(
    turn([search(url)], 'schema_enforcement_failed'),
    turn([answer([story()])]),
  )
  await edit(paper, { date }, send)
  expect(calls[1].messages).toHaveLength(1)
})

test('run writes the file and reports stories, sources and skips', async () => {
  const dir = copy()
  const lines: string[] = []
  const { send } = script(
    turn([
      search(url),
      answer([story()], [{ story: 'Rumour', reason: 'Unverified' }]),
    ]),
  )
  const code = await run(dir, ['--date', date], send, (line) =>
    lines.push(line),
  )
  expect(code).toBe(0)
  const written = JSON.parse(
    readFileSync(join(dir, 'editions', date + '.json'), 'utf8'),
  )
  expect(edition.parse(written).articles[0].image).toBeUndefined()
  expect(load(dir).editions[0].date).toBe(date)
  const report = lines.join('\n')
  expect(report).toContain('Lead: Version two ships')
  expect(report).toContain(url)
  expect(report).toContain('Rumour: Unverified')
})

test('run refuses to overwrite an edition unless forced', async () => {
  const dir = copy()
  const existing = join(dir, 'editions', paper.editions[0].date + '.json')
  const before = readFileSync(existing, 'utf8')
  const args = ['--date', paper.editions[0].date]
  const never = script()
  expect(await run(dir, args, never.send, quiet)).toBe(1)
  expect(never.calls).toHaveLength(0)
  expect(readFileSync(existing, 'utf8')).toBe(before)

  const { send } = script(turn([search(url), answer([story()])]))
  expect(await run(dir, [...args, '--force'], send, quiet)).toBe(0)
  expect(JSON.parse(readFileSync(existing, 'utf8')).articles[0].id).toBe(
    'v2-ships',
  )
})

test('run starts a brand-new paper and defaults to today', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'masthead-editor-'))
  writeFileSync(
    join(dir, 'newspaper.yaml'),
    'name: Fresh\nbrief: Rust news\neditor:\n  stories: 2\n',
  )
  const { send, calls } = script(turn([search(url), answer([story()])]))
  expect(await run(dir, [], send, quiet)).toBe(0)
  expect(calls[0].system).toContain('about 2 stories')
  expect(load(dir).editions[0].date).toBe(today())
})

test('the reader sets how long articles run', () => {
  const body = (length?: 'brief' | 'long' | number) =>
    prompt(paper, { date, length }).system
  expect(body()).toContain('about 400 words')
  expect(body('brief')).toContain('about 120 words')
  expect(body('long')).toContain('about 900 words')
  expect(body(250)).toContain('about 250 words')
})

test('run rejects bad options, a failed model and a missing key', async () => {
  const dir = copy()
  expect(await run(dir, ['--date', '2027-02-31'], script().send, quiet)).toBe(1)
  expect(await run(dir, ['--nope'], script().send, quiet)).toBe(1)
  expect(await run(dir, ['--date', date], script().send, quiet)).toBe(1)
  const saved = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  // Force the API so the test never starts a local agent.
  expect(
    await run(dir, ['--date', date, '--agent', 'api'], undefined, quiet),
  ).toBe(1)
  expect(await run(dir, ['--agent', 'gpt'], script().send, quiet)).toBe(1)
  expect(await run(dir, ['--length', 'epic'], script().send, quiet)).toBe(1)
  if (saved) process.env.ANTHROPIC_API_KEY = saved
  expect(load(dir).editions).toHaveLength(paper.editions.length)
})

test('a story body can carry lists, tables, quotes, code and figures', async () => {
  const body = [
    'An opening paragraph with `code` in it.',
    { type: 'heading', text: 'The numbers' },
    { type: 'figures', items: [{ value: '38%', label: 'faster builds' }] },
    { type: 'list', ordered: true, items: ['First', 'Second'] },
    { type: 'table', columns: ['Team', 'Points'], rows: [['A', '3']] },
    { type: 'quote', text: 'We shipped it.', by: 'The maintainer' },
    { type: 'code', text: 'bun add thing' },
  ]
  const good = script(turn([search(url), answer([story({ body })])]))
  const report = await edit(paper, { date }, good.send)
  expect<unknown>(report.edition.articles[0].body).toEqual(body)

  // A ragged table is sent back with the reason.
  const ragged = [{ type: 'table', columns: ['A', 'B'], rows: [['only one']] }]
  const bad = script(
    turn([search(url), answer([story({ body: ragged })])]),
    turn([answer([story({ body })])]),
  )
  expect((await edit(paper, { date }, bad.send)).attempts).toBe(2)
  expect(JSON.stringify(bad.calls[1].messages.at(-1))).toContain('body.0')
})

test('the paper comes out at the pace the reader chose', async () => {
  expect(next('day', '2027-01-04', '2027-01-04')).toBe('2027-01-05')
  expect(next('day', '2027-01-01', '2027-01-04')).toBe('2027-01-04')
  expect(next('week', '2027-01-04', '2027-01-06')).toBe('2027-01-11')
  expect(next('month', '2027-01-31', '2027-02-01')).toBe('2027-03-03')
  expect(next(3, '2027-01-04', '2027-01-05')).toBe('2027-01-07')
  // 2027-01-08 is a Friday.
  expect(next('weekday', '2027-01-08', '2027-01-08')).toBe('2027-01-11')
  expect(next('weekday', undefined, '2027-01-09')).toBe('2027-01-11')
  expect(next('week', undefined, '2027-01-06')).toBe('2027-01-06')
  // Twice a week, on Mondays and Thursdays. 2027-01-04 is a Monday.
  expect(next(['mon', 'thu'], '2027-01-04', '2027-01-04')).toBe('2027-01-07')
  expect(next(['mon', 'thu'], '2027-01-07', '2027-01-08')).toBe('2027-01-11')
  expect(next(['mon', 'thu'], undefined, '2027-01-05')).toBe('2027-01-07')

  const dir = mkdtempSync(join(tmpdir(), 'masthead-editor-'))
  writeFileSync(
    join(dir, 'newspaper.yaml'),
    'name: Weekly\nbrief: Rust news\neditor:\n  every: week\n',
  )
  const first = script(turn([search(url), answer([story()])]))
  expect(await run(dir, [], first.send, quiet)).toBe(0)
  expect(first.calls[0].messages[0]).toMatchObject({
    content: expect.stringContaining('roughly the past 7 days'),
  })
  // Run again the same day: not due, the model is never called, exit 0.
  const never = script()
  expect(await run(dir, [], never.send, quiet)).toBe(0)
  expect(never.calls).toHaveLength(0)
  expect(load(dir).editions).toHaveLength(1)
})

test('a paper can be started from one sentence', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'masthead-editor-')), 'paper')
  const reply = (over = {}) =>
    turn([
      {
        type: 'text',
        text: JSON.stringify({
          name: 'The Overlap',
          brief: 'Where sport meets technology, led by what AI labs do.',
          theme: 'compact',
          accent: '#1f6f4a',
          every: 'week',
          stories: 6,
          length: 'standard',
          ...over,
        }),
      },
    ])
  const wish = 'an intersection of sports and tech with a focus on ai labs'
  const { send, calls } = script(reply({ accent: 'green' }), reply())
  expect(await start(dir, wish, [], send, quiet)).toBe(0)
  expect(calls[0].messages[0]).toEqual({ role: 'user', content: wish })
  expect(calls).toHaveLength(2)
  const made = load(dir)
  expect(made.config.name).toBe('The Overlap')
  expect(made.config.editor).toEqual({
    every: 'week',
    stories: 6,
    length: 'standard',
  })
  // It never overwrites a paper that exists.
  expect(await start(dir, wish, [], script().send, quiet)).toBe(1)
})

test('any agent can ask for its assignment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'masthead-editor-'))
  writeFileSync(
    join(dir, 'newspaper.yaml'),
    'name: Weekly\nbrief: Rust news\neditor:\n  every: week\n  stories: 4\n',
  )
  const lines: string[] = []
  const say = (line: string) => lines.push(line)
  expect(assignment(dir, ['--date', date], say)).toBe(0)
  const file = join(dir, 'editions', date + '.json')
  expect(lines[0]).toContain(`Write the edition to ${file}`)
  expect(lines[0]).toContain(`File to write: ${file}`)
  expect(lines[0]).toContain(join(dir, 'notes', date + '.md'))
  expect(lines[0]).toContain('"version": 1')
  expect(lines[0]).toContain('about 4 stories')
  expect(lines[0]).toContain('Rust news')
  expect(lines[0]).toContain('roughly the past 7 days')
  expect(lines[0]).toContain('run the `validate` command')
  expect(lines[0]).not.toContain('Your final answer')

  // Once that edition exists, nothing is due for a week.
  mkdirSync(join(dir, 'editions'))
  writeFileSync(file, JSON.stringify({ version: 1, date, articles: [story()] }))
  lines.length = 0
  expect(assignment(dir, ['--date', '2027-01-06'], say)).toBe(0)
  expect(lines[0]).toContain('next is due 2027-01-11')
  expect(assignment(dir, ['--nope'], say)).toBe(1)
})
