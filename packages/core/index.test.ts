import { test, expect } from 'bun:test'
import { inline } from './text'
import { edition, config } from './index'
import { loadPaper } from './load'
import { resolve } from 'node:path'

const paper = loadPaper(resolve(import.meta.dir, '../../examples/signal'))
const issue = paper.editions[0]
const story = issue.articles[0]

test('loads the newest issue first', () =>
  expect(issue.date > paper.editions[1].date).toBe(true))
test('defaults to print', () =>
  expect(config.parse({ name: 'Test' }).theme).toBe('print'))
test('accepts only hex accents', () => {
  expect(config.safeParse({ name: 'Test', accent: '#c2261c' }).success).toBe(
    true,
  )
  expect(config.safeParse({ name: 'Test', accent: 'red;}' }).success).toBe(
    false,
  )
})
test('a design is named choices and hex colors, never code', () => {
  const ok = { layout: { front: 'column' }, colors: { page: '#f7f3ea' } }
  expect(config.safeParse({ name: 'Test', design: ok }).success).toBe(true)
  for (const design of [
    { colors: { page: 'url(x)' } },
    { type: { headline: 'Comic Sans' } },
    { layout: { columns: 9 } },
    { css: 'body{}' },
  ])
    expect(config.safeParse({ name: 'Test', design }).success).toBe(false)
})
test('accepts a minimal text edition', () => {
  const { image, body, ...text } = story
  expect(
    edition.parse({ ...issue, articles: [text] }).articles[0].body,
  ).toEqual([])
})

for (const [name, data] of Object.entries({
  empty: { articles: [] },
  date: { date: '2026-02-30' },
  duplicate: { articles: [story, story] },
  version: { version: 2 },
  unsourced: { articles: [{ ...story, sources: [] }] },
  script: {
    articles: [
      { ...story, sources: [{ name: 'bad', url: 'javascript:alert(1)' }] },
    ],
  },
  traversal: {
    articles: [{ ...story, image: { ...story.image, file: '../private.jpg' } }],
  },
}))
  test('rejects ' + name, () =>
    expect(edition.safeParse({ ...issue, ...data }).success).toBe(false),
  )

test('identifiers read as code with or without backticks', () => {
  const codes = (text: string) => inline(text).filter((_, i) => i % 2)
  expect(
    codes(
      'Set transfer.connectivityCheck. Run `git gc`, pass --no-verify, call render(), edit package.json and max_tokens.',
    ),
  ).toEqual([
    'transfer.connectivityCheck',
    'git gc',
    '--no-verify',
    'render()',
    'package.json',
    'max_tokens',
  ])
  // Ordinary prose is left alone.
  expect(
    codes(
      'OpenAI and DeepMind, e.g. the U.S. iPhone at example.com, cost $2.1B -- up 38% in v2.98.',
    ),
  ).toEqual([])
  expect(inline('a `b` c').join('|')).toBe('a |b| c')
})
