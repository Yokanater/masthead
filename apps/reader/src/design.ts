import type { Design } from '@masthead/core'

// Turns the `design` block of newspaper.yaml into CSS variables and layout
// attributes on <html>. style.css reads nothing else.
const serif = ', Georgia, serif'
const families = {
  newsreader: "'Newsreader Variable'" + serif,
  'source-serif': "'Source Serif 4 Variable'" + serif,
  garamond: "'EB Garamond Variable'" + serif,
  instrument: "'Instrument Serif'" + serif,
  inter: "'Inter Variable', system-ui, sans-serif",
  'plex-mono': "'IBM Plex Mono', ui-monospace, monospace",
  blackletter: 'UnifrakturMaguntia, serif',
}
const weights = { light: [320, 300], regular: [450, 400], bold: [640, 600] }
const sizes = { small: 0.9, medium: 1, large: 1.14 }
const widths = { narrow: 760, regular: 1180, wide: 1400 }
const spaces = { tight: 0.62, regular: 1, airy: 1.4 }

const dark = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return r * 0.299 + g * 0.587 + b * 0.114 < 128
}

export function attributes({ colors = {}, type = {}, layout = {} }: Design) {
  const vars: Record<string, string | number | undefined> = {
    '--page': colors.page,
    '--ink': colors.ink,
    '--secondary': colors.muted,
    '--line': colors.line,
    '--accent': colors.accent,
    'color-scheme': colors.page && (dark(colors.page) ? 'dark' : 'light'),
    '--nameplate': type.nameplate && families[type.nameplate],
    '--nameplate-size':
      type.nameplate &&
      (type.nameplate === 'blackletter'
        ? 'clamp(48px, 6vw, 82px)'
        : 'clamp(34px, 3.6vw, 50px)'),
    '--headline': type.headline && families[type.headline],
    '--text': type.body && families[type.body],
    '--ui': type.labels && families[type.labels],
    '--weight': type.weight && weights[type.weight][0],
    '--weight-lead': type.weight && weights[type.weight][1],
    '--scale': type.size && sizes[type.size],
    '--cols': layout.columns,
    '--width': layout.width && widths[layout.width] + 'px',
    '--space': layout.density && spaces[layout.density],
    '--radius': layout.corners && (layout.corners === 'soft' ? '8px' : '0'),
  }
  return {
    style: Object.entries(vars)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => name + ':' + value)
      .join(';'),
    'data-front': layout.front,
    'data-images': layout.images,
    'data-summaries': layout.summaries === false ? 'off' : undefined,
    'data-nameplate': layout.nameplate,
  }
}
