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

const serif = "Georgia, 'Times New Roman', Times, serif"
const ink = '#1a1a1a'
const muted = '#6b6b6b'
const rule = '#d9d9d9'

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

const mono = 'ui-monospace, Menlo, Consolas, monospace'
/** Escaped text with `backticks` set as code. */
const rich = (text: string) =>
  inline(text)
    .map((part, i) =>
      i % 2
        ? `<code style="font-family:${mono};font-size:0.88em;">${escape(part)}</code>`
        : escape(part),
    )
    .join('')
const body = `font-family:${serif};font-size:16px;line-height:26px;color:${ink};`

/** One body block as email-safe HTML: tables for layout, inline styles only. */
function blockHtml(block: Block): string {
  if (typeof block === 'string')
    return `<p class="ink" style="margin:14px 0 0;${body}">${rich(block)}</p>`
  switch (block.type) {
    case 'heading':
      return `<h3 class="ink" style="margin:26px 0 0;font-family:${serif};font-weight:bold;font-size:18px;line-height:24px;color:${ink};">${rich(block.text)}</h3>`
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul'
      return `<${tag} class="ink" style="margin:14px 0 0;padding:0 0 0 22px;${body}">${block.items.map((item) => `<li style="margin:0 0 6px;">${rich(item)}</li>`).join('')}</${tag}>`
    }
    case 'table': {
      const cell = `padding:8px 12px 8px 0;text-align:left;vertical-align:top;font-family:${serif};font-size:14px;line-height:20px;`
      return `<table cellpadding="0" cellspacing="0" width="100%" style="margin:18px 0 0;border-collapse:collapse;"><tr>${block.columns.map((c) => `<th class="ink" style="${cell}border-bottom:1px solid ${ink};color:${ink};">${rich(c)}</th>`).join('')}</tr>${block.rows.map((row) => `<tr>${row.map((c) => `<td class="ink rule" style="${cell}border-bottom:1px solid ${rule};color:${ink};">${rich(c)}</td>`).join('')}</tr>`).join('')}</table>`
    }
    case 'quote':
      return `<blockquote class="ink" style="margin:20px 0 0;padding:0 0 0 16px;border-left:2px solid ${ink};font-family:${serif};font-style:italic;font-size:18px;line-height:27px;color:${ink};">${rich(block.text)}${block.by ? `<div class="muted" style="margin-top:6px;font-style:normal;font-size:13px;line-height:20px;color:${muted};">${escape(block.by)}</div>` : ''}</blockquote>`
    case 'code':
      return `<pre class="ink rule" style="margin:18px 0 0;padding:12px 14px;border:1px solid ${rule};font-family:${mono};font-size:13px;line-height:20px;color:${ink};white-space:pre-wrap;">${escape(block.text)}</pre>`
    case 'figures':
      return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:20px 0 0;"><tr>${block.items.map((item) => `<td class="rule" style="padding:12px 12px 12px 0;vertical-align:top;border-top:1px solid ${rule};border-bottom:1px solid ${rule};"><div class="ink" style="font-family:${serif};font-size:26px;line-height:30px;color:${ink};">${escape(item.value)}</div><div class="muted" style="margin-top:4px;font-family:${serif};font-size:13px;line-height:18px;color:${muted};">${escape(item.label)}</div></td>`).join('')}</tr></table>`
  }
}

const link = (href: string | undefined, label: string, style: string) =>
  href
    ? `<a href="${escape(href)}" style="${style}">${escape(label)}</a>`
    : escape(label)

const hairline = `<tr><td class="rule" style="border-top:1px solid ${rule};font-size:0;line-height:0;" height="1">&nbsp;</td></tr>`

export function render(
  paper: Pick<Paper['config'], 'name' | 'brief' | 'accent'>,
  edition: Edition,
  options: RenderOptions = {},
): Rendered {
  const site = web(options.site)?.replace(/\/+$/, '')
  const accent = /^#[0-9a-f]{6}$/i.test(paper.accent ?? '')
    ? paper.accent!
    : '#9b2c1f'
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
      first && site && a.image
        ? `\n<div style="padding:20px 0 0;"><a href="${escape(address(a)!)}" style="text-decoration:none;"><img src="${escape(`${site}/images/${a.image.file}`)}" width="600" alt="${escape(a.image.alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none;font-family:${serif};font-size:14px;font-style:italic;color:${muted};"></a></div>
<div class="muted" style="padding:8px 0 6px;font-family:${serif};font-size:12px;line-height:16px;color:${muted};">${escape(a.image.credit)}</div>`
        : ''
    const sources = a.sources
      .map((s) =>
        link(
          web(s.url),
          s.name,
          `color:${muted};text-decoration:underline;`,
        ).replace('<a ', '<a class="muted" '),
      )
      .join(', ')
    return `<tr><td style="padding:0 0 ${first ? 36 : 30}px;">
<div style="font-family:${serif};font-size:11px;line-height:16px;letter-spacing:1.5px;text-transform:uppercase;color:${accent};">${escape(a.section)}</div>
<h2 class="${first ? 'lead ' : ''}ink" style="margin:8px 0 0;font-family:${serif};font-weight:normal;font-size:${first ? 30 : 21}px;line-height:${first ? 36 : 27}px;color:${ink};">${link(address(a), a.title, `color:${ink};text-decoration:none;`).replace('<a ', '<a class="ink" ')}</h2>${image}
<p class="ink" style="margin:${first ? 12 : 8}px 0 0;font-family:${serif};font-size:${first ? 18 : 16}px;line-height:${first ? 28 : 25}px;color:${ink};">${escape(a.summary)}</p>
${a.body.map(blockHtml).join('\n')}
<p class="muted" style="margin:10px 0 0;font-family:${serif};font-size:13px;line-height:20px;font-style:italic;color:${muted};">${a.sources.length > 1 ? 'Sources' : 'Source'}: ${sources}</p>
</td></tr>`
  }

  const quiet = `color:${accent};text-decoration:underline;`
  const footer = [
    home && link(home, 'Read on the web', quiet),
    unsubscribe && link(unsubscribe, 'Unsubscribe', quiet),
  ].filter(Boolean)

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(subject)}</title>
<style>
  @media (max-width: 480px) {
    .gutter { padding-left: 20px !important; padding-right: 20px !important; }
    .name { font-size: 30px !important; line-height: 36px !important; }
    .lead { font-size: 26px !important; line-height: 32px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .page { background: #161616 !important; }
    .ink { color: #ece9e2 !important; }
    .muted { color: #a29f97 !important; }
    .rule { border-top-color: #3a3a3a !important; }
  }
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#ffffff;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#ffffff;mso-hide:all;">${escape(lead.summary)}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;">
<tr><td class="gutter" align="center" style="padding:0 32px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;text-align:left;">
<tr><td align="center" style="padding:44px 0 30px;">
<div class="muted" style="font-family:${serif};font-size:11px;line-height:16px;letter-spacing:1.5px;text-transform:uppercase;color:${muted};">${escape(day(edition.date))}</div>
<h1 class="name ink" style="margin:10px 0 0;font-family:${serif};font-weight:normal;font-size:38px;line-height:44px;color:${ink};">${link(home, paper.name, `color:${ink};text-decoration:none;`).replace('<a ', '<a class="ink" ')}</h1>${
    tagline
      ? `\n<p class="muted" style="margin:10px 0 0;font-family:${serif};font-size:15px;line-height:22px;font-style:italic;color:${muted};">${escape(tagline)}</p>`
      : ''
  }
</td></tr>
${hairline}
<tr><td style="font-size:0;line-height:0;" height="32">&nbsp;</td></tr>
${edition.articles
  .map((a, i) =>
    i
      ? `${hairline}\n<tr><td style="font-size:0;line-height:0;" height="28">&nbsp;</td></tr>\n${story(a, false)}`
      : story(a, true),
  )
  .join('\n')}
${hairline}
<tr><td align="center" style="padding:26px 0 48px;">
<p class="muted" style="margin:0;font-family:${serif};font-size:13px;line-height:20px;color:${muted};">${escape(paper.name)}${footer.length ? '<br>' + footer.join(' &nbsp;&middot;&nbsp; ') : ''}</p>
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
