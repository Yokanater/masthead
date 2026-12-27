import type { Block } from './index'

/** A block as plain text, for search, reading time and plain-text email. */
export function plain(block: Block): string {
  if (typeof block === 'string') return block
  switch (block.type) {
    case 'list':
      return block.items.join('\n')
    case 'table':
      return [block.columns, ...block.rows].map((r) => r.join(' | ')).join('\n')
    case 'figures':
      return block.items.map((i) => i.value + ' ' + i.label).join('\n')
    case 'quote':
      return block.text + (block.by ? ' — ' + block.by : '')
    default:
      return block.text
  }
}

/** Minutes to read a story at an easy pace. */
export const minutes = (story: { summary: string; body: Block[] }) =>
  Math.max(
    1,
    Math.round(
      [story.summary, ...story.body.map(plain)].join(' ').split(/\s+/).length /
        230,
    ),
  )

// Things that are unmistakably code even when the writer forgot the backticks:
// --flags, calls(), dotted.camelCase settings, snake_case names and file names.
const code =
  /((?<![\w.-])(?:--[a-z][\w-]*|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\(\)|[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)*\.[a-z]+[A-Z]\w*|[a-z0-9]+(?:_[a-z0-9]+)+|[\w-]+\.(?:json|toml|yaml|yml|tsx?|jsx?|rs|py|go|lock|sh|css))(?![\w-]))/

/**
 * Split text into alternating prose and code: odd parts are code. Code is
 * whatever sits in `backticks`, plus anything in the prose that is plainly an
 * identifier.
 */
export const inline = (text: string) =>
  text
    .split(/`([^`]+)`/)
    .flatMap((part, i) => (i % 2 ? [part] : part.split(code)))
