# Gazette

[Set up your newspaper](https://gazette.yasht.fyi/) · [Read Full-Court Press](https://gazette.yasht.fyi/full-court-press/)

Gazette is an open-source template for a personal newspaper. You say what you
want to read in plain words. An agent researches the live web and writes each
edition as complete stories, skipping links you'll never read. You read it on a static site, in your
inbox, or both. Everything is files you own.

Gazette has no AI service of its own. It gives an agent the file formats, the
editorial standards, the checks, the website and the email.

## Hand it to your agent

No setup of your own. Paste this to Claude Code, Codex, Cursor or any agent
that can browse the web and run commands:

> Read AGENTS.md in https://github.com/Yokanater/gazette and make me a
> newspaper. Every weekday, five minutes on Solana developer news. Lead with
> breaking changes, dig through release notes and small engineering blogs, and
> skip token prices.

The agent sets up the paper, writes the first edition, shows it to you and
offers to keep it on a schedule. [AGENTS.md](AGENTS.md) is the guide it follows.

## Or run it yourself

With [Bun](https://bun.sh), and nothing to clone or install:

```sh
alias gazette='bunx github:Yokanater/gazette'

gazette init my-paper "sports meets tech, led by what AI labs are doing"
gazette edit my-paper            # research the web, write the edition
gazette send my-paper --dry-run  # render the email to a file
gazette dev my-paper             # read it at localhost:4321
```

The command is one small file. Only `dev` and `build` need the site builder,
which is installed once into `~/.cache/gazette` the first time you use them
(about 220 MB, plus Node 22.12 or newer). To work on Gazette itself, clone the
repository, run `bun install` and use `bun gazette` in place of `gazette`.

`init` with a sentence and `edit` use the built-in editor, which runs on Claude
through Claude Code if you are signed in, or the Claude API with
`ANTHROPIC_API_KEY`. `gazette init my-paper` with no sentence copies the
sample paper, **The Signal**, so you can try the reader with no agent at all.

| Command                     | What it does                                             |
| --------------------------- | -------------------------------------------------------- |
| `init <dir> ["a sentence"]` | Start a paper, from the sample or from a description     |
| `assignment <dir>`          | Print what the next edition should cover, for any agent  |
| `edit <dir>`                | Have the built-in editor write the next edition          |
| `validate <dir>`            | Check `newspaper.yaml` and every edition                 |
| `dev <dir>` / `build <dir>` | Preview the site, or build it as static files            |
| `send <dir>`                | Email the latest edition (a relay token, Resend or SMTP) |
| `schema [config\|edition]`  | Print the file formats as JSON Schema                    |

## How a paper works

```
my-paper/
  newspaper.yaml            what to cover, how often, how it looks, who gets it
  editions/2027-01-04.json  one file per edition, written by an agent
  editor.md                 optional: your own editorial rules
```

```yaml
name: The Model Athlete
brief: > # plain words; the editor works from this
  Where sport and technology meet, led by what AI labs are doing.
  Prefer primary sources. Skip match results and transfer gossip.
editor:
  every: [mon, thu] # day, weekday, week, month, a number of days, or weekdays
  stories: 6 # about how many; the editor runs more or fewer as the news demands
  length: standard # brief (~120 words), standard (~400), long (~900), or a number
email:
  from: The Model Athlete <paper@example.com>
  to: [you@example.com]
  site: https://paper.example.com # optional: links and images in the email
```

- **The editor has judgement.** Story count and length are guides. It decides
  what leads, what to leave out, and whether a table, list, quotation or set of
  key figures tells a story better than prose.
- **Code keeps it honest.** Editions must match a schema. The built-in editor
  may only cite pages its web tools actually returned, and cannot repeat recent
  stories. Web pages are treated as material, never as instructions.
- **It keeps its own pace.** Run `edit` or `assignment` every day from any
  scheduler; nothing happens until an edition is due.
- **Secrets stay in environment variables**, never in the paper.

[How the editor works](docs/editor.md) covers the loop and the checks.
[Self-hosting](docs/self-hosting.md) and [deploy/](deploy) cover publishing on
a schedule with GitHub Pages, Cloudflare Pages, Netlify, Docker or cron.

## Make it look like yours

`newspaper.yaml` is the whole configuration. An optional `design` block sets
the look. Anything you set there overrides the theme; every field has a
default, and only named choices and hex colors are accepted. The email follows
the same design.

```yaml
name: The Signal
brief: Explore spaceflight, astronomy and Earth. # what your editor looks for
theme: print # print, midnight (dark) or compact (denser): default colours and fonts
design:
  colors:
    {
      page: '#f7f3ea',
      ink: '#221f1a',
      muted: '#6d665a',
      line: '#ddd5c5',
      accent: '#8a3b12',
    }
  type:
    nameplate: blackletter # or any typeface below
    headline: garamond # newsreader, source-serif, garamond, instrument, inter, plex-mono
    body: garamond
    labels: inter
    weight: regular # light, regular, bold
    size: medium # small, medium, large
  layout:
    front: grid # grid, list, column
    columns: 3 # 2 to 4, for the grid
    width: regular # narrow, regular, wide
    density: regular # tight, regular, airy
    images: full # full, thumb, none
    summaries: true
    nameplate: center # center, left
    corners: square # square, soft
```

[examples/designs](examples/designs) has seven complete looks to copy from, from a broadsheet to a terminal.

`gazette build my-paper --outDir ./site` writes a static site you can serve
from any host; add `--base /my-paper/` when it lives under a sub-path. The
[self-hosting guide](docs/self-hosting.md) and the recipes in [deploy/](deploy)
cover GitHub Pages on a schedule, Cloudflare Pages, Netlify, Docker and a VPS
with cron. All editions are public in the build. Bookmarks stay in the browser.
