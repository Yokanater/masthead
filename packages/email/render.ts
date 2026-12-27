import type { Block, Edition, Paper } from '@masthead/core'
import { inline, plain } from '@masthead/core/text'

export type RenderOptions = {
  /** Public address of the reader. Without it, no images and no web links. */
  site?: string
  /** Subject template: {name}, {date} and {title} (the lead story). */
  subject?: string
  /** mailto: or https: link shown in the footer. */
  unsubscribe?: string
}
export type Rendered = { subject: string; html: string; text: string }

type Article = Edition['articles'][number]

// Mail clients do not load web fonts, so each of the paper's typefaces maps to
// the closest family a reader's device already has.
const serif = "Georgia, 'Times New Roman', Times, serif"
const sans =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
const mono = 'ui-monospace, Menlo, Consolas, monospace'
const families = {
  newsreader: serif,
  'source-serif': serif,
  garamond: "'EB Garamond', Garamond, 'Adobe Garamond Pro', " + serif,
  instrument: "'Instrument Serif', " + serif,
  inter: sans,
  'plex-mono': "'IBM Plex Mono', " + mono,
  blackletter: "UnifrakturMaguntia, 'Old English Text MT', " + serif,
}
// The same starting points as packages/themes/themes.css.
const themes = {
  print: ['#fdfcf9', '#1a1a18', '#63625d', '#e2e0d9', '#204ac4'],
  midnight: ['#111418', '#ecebe6', '#a3a5a8', '#2b3037', '#9cbcff'],
  compact: ['#ffffff', '#1a1a18', '#63625d', '#e8e8e5', '#006749'],
}
const hex = (value?: string) =>
  /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : undefined
const dark = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  return r * 0.299 + g * 0.587 + b * 0.114 < 128
}

type Config = Pick<Paper['config'], 'name'> &
  Partial<Pick<Paper['config'], 'brief' | 'accent' | 'theme' | 'design'>>

/** The paper's theme and `design` block, as colours and fonts for email. */
export function look(paper: Config) {
  const { colors = {}, type = {}, layout = {} } = paper.design ?? {}
  const theme = paper.theme ?? 'print'
  const base = themes[theme] ?? themes.print
  const family = (name: keyof typeof families | undefined, fallback: string) =>
    (name && families[name]) || fallback
  const page = hex(colors.page) ?? base[0]
  const headline = family(type.headline, serif)
  return {
    page,
    ink: hex(colors.ink) ?? base[1],
    muted: hex(colors.muted) ?? base[2],
    rule: hex(colors.line) ?? base[3],
    accent: hex(colors.accent) ?? hex(paper.accent) ?? base[4],
    nameplate:
      type.nameplate || theme !== 'compact'
        ? family(type.nameplate, families.blackletter)
        : headline,
    headline,
    text: family(type.body, serif),
    ui: family(type.labels, sans),
    bold: type.weight === 'bold',
    size: { small: 15, medium: 16, large: 18 }[type.size ?? 'medium'],
    left: layout.nameplate === 'left' || (!paper.design && theme === 'compact'),
    images: layout.images !== 'none',
    dark: dark(page),
    // A paper with its own colours keeps them; a stock light theme follows
    // the reader's dark mode, as the web reader does.
    fixed: Boolean(paper.design?.colors) || theme === 'midnight',
  }
}
type Look = ReturnType<typeof look>

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  )

// Only absolute http(s) addresses ever reach an href or src.
const web = (value?: string) => {
  try {
    const url = new URL(value ?? '')
    return /^https?:$/.test(url.protocol) ? url.href : undefined
  } catch {
    return undefined
  }
}

const day = (date: string) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'))

/** Escaped text with `backticks` set as code. */
const rich = (text: string): string =>
  inline(text)
    .map((part, i) =>
      i % 2
        ? `<code style="font-family:${mono};font-size:0.88em;">${escape(part)}</code>`
        : escape(part),
    )
    .join('')

/** One body block as email-safe HTML: tables for layout, inline styles only. */
function blockHtml(block: Block, L: Look): string {
  const body = `font-family:${L.text};font-size:${L.size}px;line-height:${L.size + 10}px;color:${L.ink};`
  const weight = L.bold ? 'bold' : 'normal'
  if (typeof block === 'string')
    return `<p class="ink" style="margin:14px 0 0;${body}">${rich(block)}</p>`
  switch (block.type) {
    case 'heading':
      return `<h3 class="ink" style="margin:26px 0 0;font-family:${L.headline};font-weight:bold;font-size:18px;line-height:24px;color:${L.ink};">${rich(block.text)}</h3>`
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul'
      return `<${tag} class="ink" style="margin:14px 0 0;padding:0 0 0 22px;${body}">${block.items.map((item) => `<li style="margin:0 0 6px;">${rich(item)}</li>`).join('')}</${tag}>`
    }
    case 'table': {
      const cell = `padding:8px 12px 8px 0;text-align:left;vertical-align:top;font-family:${L.ui};font-size:14px;line-height:20px;`
      return `<table cellpadding="0" cellspacing="0" width="100%" style="margin:18px 0 0;border-collapse:collapse;"><tr>${block.columns.map((c) => `<th class="ink" style="${cell}border-bottom:1px solid ${L.ink};color:${L.ink};">${rich(c)}</th>`).join('')}</tr>${block.rows.map((row) => `<tr>${row.map((c) => `<td class="ink rule" style="${cell}border-bottom:1px solid ${L.rule};color:${L.ink};">${rich(c)}</td>`).join('')}</tr>`).join('')}</table>`
    }
    case 'quote':
      return `<blockquote class="ink" style="margin:20px 0 0;padding:0 0 0 16px;border-left:2px solid ${L.ink};font-family:${L.text};font-style:italic;font-size:18px;line-height:27px;color:${L.ink};">${rich(block.text)}${block.by ? `<div class="muted" style="margin-top:6px;font-family:${L.ui};font-style:normal;font-size:13px;line-height:20px;color:${L.muted};">${escape(block.by)}</div>` : ''}</blockquote>`
    case 'code':
      return `<pre class="ink rule" style="margin:18px 0 0;padding:12px 14px;border:1px solid ${L.rule};font-family:${mono};font-size:13px;line-height:20px;color:${L.ink};white-space:pre-wrap;">${escape(block.text)}</pre>`
    case 'figures':
      return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:20px 0 0;"><tr>${block.items.map((item) => `<td class="rule" style="padding:12px 12px 12px 0;vertical-align:top;border-top:1px solid ${L.rule};border-bottom:1px solid ${L.rule};"><div class="ink" style="font-family:${L.headline};font-weight:${weight};font-size:26px;line-height:30px;color:${L.ink};">${escape(item.value)}</div><div class="muted" style="margin-top:4px;font-family:${L.ui};font-size:13px;line-height:18px;color:${L.muted};">${escape(item.label)}</div></td>`).join('')}</tr></table>`
  }
}

const link = (href: string | undefined, label: string, style: string) =>
  href
    ? `<a href="${escape(href)}" style="${style}">${escape(label)}</a>`
    : escape(label)

const hairline = (L: Look) =>
  `<tr><td class="rule" style="border-top:1px solid ${L.rule};font-size:0;line-height:0;" height="1">&nbsp;</td></tr>`

export function render(
  paper: Config,
  edition: Edition,
  options: RenderOptions = {},
): Rendered {
  const site = web(options.site)?.replace(/\/+$/, '')
  const L = look(paper)
  const weight = L.bold ? 'bold' : 'normal'
  // A one-line brief doubles as a tagline; a long one is the editor's business.
  const tagline =
    paper.brief && paper.brief.length <= 120 ? paper.brief : undefined
  const home = site && `${site}/#/${edition.date}`
  const address = (a: Article) =>
    site ? `${site}/${edition.date}/${a.id}/` : web(a.sources[0]?.url)
  const unsubscribe = /^mailto:[^\s<>"]+$/.test(options.unsubscribe ?? '')
    ? options.unsubscribe
    : web(options.unsubscribe)
  const [lead] = edition.articles
  const subject = (options.subject ?? '{name}: {title}')
    .replaceAll('{name}', paper.name)
    .replaceAll('{date}', day(edition.date))
    .replaceAll('{title}', lead.title)
    .replace(/\s+/g, ' ')
    .trim()

  const story = (a: Article, first: boolean) => {
    const image =
      first && site && L.images && a.image
        ? `\n<div style="padding:20px 0 0;"><a href="${escape(address(a)!)}" style="text-decoration:none;"><img src="${escape(`${site}/images/${a.image.file}`)}" width="600" alt="${escape(a.image.alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none;font-family:${L.text};font-size:14px;font-style:italic;color:${L.muted};"></a></div>
<div class="muted" style="padding:8px 0 6px;font-family:${L.ui};font-size:12px;line-height:16px;color:${L.muted};">${escape(a.image.credit)}</div>`
        : ''
    const sources = a.sources
      .map((s) =>
        link(
          web(s.url),
          s.name,
          `color:${L.muted};text-decoration:underline;`,
        ).replace('<a ', '<a class="muted" '),
      )
      .join(', ')
    return `<tr><td style="padding:0 0 ${first ? 36 : 30}px;">
<div style="font-family:${L.ui};font-size:11px;line-height:16px;letter-spacing:1.5px;text-transform:uppercase;color:${L.accent};">${escape(a.section)}</div>
<h2 class="${first ? 'lead ' : ''}ink" style="margin:8px 0 0;font-family:${L.headline};font-weight:${weight};font-size:${first ? 30 : 21}px;line-height:${first ? 36 : 27}px;color:${L.ink};">${link(address(a), a.title, `color:${L.ink};text-decoration:none;`).replace('<a ', '<a class="ink" ')}</h2>${image}
<p class="ink" style="margin:${first ? 12 : 8}px 0 0;font-family:${L.text};font-size:${first ? L.size + 2 : L.size}px;line-height:${first ? 28 : 25}px;color:${L.ink};">${rich(a.summary)}</p>
${a.body.map((block) => blockHtml(block, L)).join('\n')}
<p class="muted" style="margin:14px 0 0;font-family:${L.ui};font-size:12px;line-height:18px;color:${L.muted};">${a.sources.length > 1 ? 'Sources' : 'Source'}: ${sources}</p>
</td></tr>`
  }

  const quiet = `color:${L.accent};text-decoration:underline;`
  const footer = [
    home && link(home, 'Read on the web', quiet),
    unsubscribe && link(unsubscribe, 'Unsubscribe', quiet),
  ].filter(Boolean)

  // A fixed palette is declared as the only scheme so clients do not invert it.
  const scheme = L.fixed ? (L.dark ? 'dark only' : 'light only') : 'light dark'
  const adaptive = L.fixed
    ? ''
    : `  @media (prefers-color-scheme: dark) {
    .page { background: #111418 !important; }
    .ink { color: #ecebe6 !important; }
    .muted { color: #a3a5a8 !important; }
    .rule { border-color: #2b3037 !important; }
  }`
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${scheme}">
<meta name="supported-color-schemes" content="${scheme}">
<title>${escape(subject)}</title>
<style>
  @media (max-width: 480px) {
    .gutter { padding-left: 20px !important; padding-right: 20px !important; }
    .name { font-size: 30px !important; line-height: 36px !important; }
    .lead { font-size: 26px !important; line-height: 32px !important; }
  }
${adaptive}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:${L.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${L.page};mso-hide:all;">${escape(lead.summary.replaceAll('`', ''))}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${L.page};">
<tr><td class="gutter" align="center" style="padding:0 32px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;text-align:left;">
<tr><td align="${L.left ? 'left' : 'center'}" style="padding:44px 0 30px;">
<div class="muted" style="font-family:${L.ui};font-size:11px;line-height:16px;letter-spacing:1.5px;text-transform:uppercase;color:${L.muted};">${escape(day(edition.date))}</div>
<h1 class="name ink" style="margin:10px 0 0;font-family:${L.nameplate};font-weight:normal;font-size:38px;line-height:44px;color:${L.ink};">${link(home, paper.name, `color:${L.ink};text-decoration:none;`).replace('<a ', '<a class="ink" ')}</h1>${
    tagline
      ? `\n<p class="muted" style="margin:10px 0 0;font-family:${L.text};font-size:15px;line-height:22px;font-style:italic;color:${L.muted};">${escape(tagline)}</p>`
      : ''
  }
</td></tr>
${hairline(L)}
<tr><td style="font-size:0;line-height:0;" height="32">&nbsp;</td></tr>
${edition.articles
  .map((a, i) =>
    i
      ? `${hairline(L)}\n<tr><td style="font-size:0;line-height:0;" height="28">&nbsp;</td></tr>\n${story(a, false)}`
      : story(a, true),
  )
  .join('\n')}
${hairline(L)}
<tr><td align="center" style="padding:26px 0 48px;">
<p class="muted" style="margin:0;font-family:${L.ui};font-size:13px;line-height:20px;color:${L.muted};">${escape(paper.name)}${footer.length ? '<br>' + footer.join(' &nbsp;&middot;&nbsp; ') : ''}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>
`

  const bar = '-'.repeat(40)
  const text =
    [
      paper.name.toUpperCase(),
      day(edition.date),
      tagline,
      home && 'Read on the web: ' + home,
      ...edition.articles.map((a) =>
        [
          bar,
          '',
          a.section.toUpperCase(),
          a.title,
          site && address(a),
          '',
          a.summary,
          '',
          ...a.body.flatMap((block) => [plain(block), '']),
          ...a.sources.map((s) => `${s.name}: ${web(s.url) ?? ''}`.trim()),
          '',
        ]
          .filter((l) => l !== undefined)
          .join('\n'),
      ),
      bar,
      paper.name,
      unsubscribe && 'Unsubscribe: ' + unsubscribe,
    ]
      .filter(Boolean)
      .join('\n') + '\n'

  return { subject, html, text }
}
