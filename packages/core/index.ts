import { z } from 'zod'

const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
export const fonts = [
  'newsreader',
  'source-serif',
  'garamond',
  'instrument',
  'inter',
  'plex-mono',
] as const

// How the paper looks. Every field is optional and falls back to the theme,
// so a design can be one line or a full specification. Only named choices and
// hex colors are accepted: a design is data, never code.
export const design = z.strictObject({
  colors: z
    .strictObject({ page: hex, ink: hex, muted: hex, line: hex, accent: hex })
    .partial()
    .optional(),
  type: z
    .strictObject({
      nameplate: z.enum(['blackletter', ...fonts]),
      headline: z.enum(fonts),
      body: z.enum(fonts),
      labels: z.enum(fonts),
      weight: z.enum(['light', 'regular', 'bold']),
      size: z.enum(['small', 'medium', 'large']),
    })
    .partial()
    .optional(),
  layout: z
    .strictObject({
      front: z.enum(['grid', 'list', 'column']),
      columns: z.number().int().min(2).max(4),
      width: z.enum(['narrow', 'regular', 'wide']),
      density: z.enum(['airy', 'regular', 'tight']),
      images: z.enum(['full', 'thumb', 'none']),
      summaries: z.boolean(),
      nameplate: z.enum(['center', 'left']),
      corners: z.enum(['square', 'soft']),
    })
    .partial()
    .optional(),
})
export type Design = z.infer<typeof design>

export const weekdays = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
] as const
export const config = z.strictObject({
  name: z.string().trim().min(1),
  theme: z.enum(['print', 'midnight', 'compact']).default('print'),
  brief: z.string().trim().optional(),
  accent: hex.optional(),
  design: design.optional(),
  // The built-in editor, `masthead edit`.
  editor: z
    .strictObject({
      agent: z.enum(['claude', 'api']).optional(),
      model: z.string().trim().min(1).optional(),
      // How often the paper comes out: a named rhythm, a number of days, or
      // the days of the week it appears, like [mon, thu].
      every: z
        .union([
          z.enum(['day', 'weekday', 'week', 'month']),
          z.number().int().min(1).max(90),
          z.array(z.enum(weekdays)).min(1).max(7),
        ])
        .optional(),
      // Roughly how many stories. The editor may run more or fewer.
      stories: z.number().int().min(1).max(12).optional(),
      // Words per article: a named size, or a number from 50 to 2000.
      length: z
        .union([
          z.enum(['brief', 'standard', 'long']),
          z.number().int().min(50).max(2000),
        ])
        .optional(),
      language: z.string().trim().min(1).optional(),
    })
    .optional(),
  // Delivery by `masthead send`. Secrets stay in the environment.
  email: z
    .strictObject({
      from: z.string().trim().min(1).optional(),
      to: z.array(z.email()).optional(),
      site: z.httpUrl().optional(),
      subject: z.string().trim().min(1).optional(),
      unsubscribe: z
        .string()
        .regex(/^(mailto:|https:\/\/)\S+$/)
        .optional(),
      transport: z
        .string()
        .regex(/^[a-z0-9-]+$/)
        .optional(),
    })
    .optional(),
})

const line = z.string().trim().min(1)

// A story's body is a sequence of blocks. A plain string is a paragraph; the
// rest let the editor show a comparison as a table, steps as a list, and so on.
// Text may mark `code` with backticks; nothing else is interpreted.
export const block = z.union([
  line,
  z.strictObject({ type: z.literal('heading'), text: line }),
  z.strictObject({
    type: z.literal('list'),
    ordered: z.boolean().optional(),
    items: z.array(line).min(1),
  }),
  z
    .strictObject({
      type: z.literal('table'),
      columns: z.array(line).min(2).max(6),
      rows: z.array(z.array(z.string())).min(1),
    })
    .refine(
      (t) => t.rows.every((row) => row.length === t.columns.length),
      'Every table row needs one cell per column',
    ),
  z.strictObject({ type: z.literal('quote'), text: line, by: line.optional() }),
  z.strictObject({ type: z.literal('code'), text: z.string().min(1) }),
  // Up to four headline numbers, e.g. { value: '8.6×', label: 'faster JSON generation' }
  z.strictObject({
    type: z.literal('figures'),
    items: z
      .array(z.strictObject({ value: line, label: line }))
      .min(1)
      .max(4),
  }),
])
export type Block = z.infer<typeof block>

export const article = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  section: line,
  title: line,
  summary: line,
  body: z.array(block).default([]),
  image: z
    .strictObject({
      file: z.string().regex(/^[\w-]+\.(jpg|jpeg|webp|png|avif)$/i),
      alt: line,
      credit: line,
    })
    .optional(),
  sources: z.array(z.strictObject({ name: line, url: z.httpUrl() })).min(1),
})

export const edition = z
  .strictObject({
    version: z.literal(1),
    date: z.iso.date(),
    articles: z.array(article).min(1),
  })
  .refine(
    (e) => new Set(e.articles.map((a) => a.id)).size === e.articles.length,
    'Duplicate article ID',
  )

export type Edition = z.infer<typeof edition>
export type Paper = { config: z.infer<typeof config>; editions: Edition[] }

/** The two file formats as JSON Schema, for agents and editors. */
export const schema = (which: 'config' | 'edition') =>
  z.toJSONSchema(which === 'edition' ? edition : config, { io: 'input' })
