# Masthead

**Your agent is the editor. You’re the publisher.**

An open-source project for building a personal newspaper. You choose what’s worth following, how the paper looks, and where it lands.

## Give your editor a brief

> Every weekday, give me five minutes of Solana developer news. Lead with breaking changes, dig through release notes and small engineering blogs, and skip token prices. On Sundays, pick one project for a deep dive.

Bring your own agent or use the built-in one. It gathers stories from your sources, groups related coverage, and writes an edition with links to the originals.

## Make it yours

Read the same edition on a static site you can host anywhere, in your inbox, or both. Give it a classic front page with generous columns or a compact list you can skim over coffee.

Your sources, editorial brief, and theme live in files you own. Share a theme, fork someone else’s paper, or switch agents and keep your archive.

---

The reader, the built-in editor and email delivery all run from one command line.

## Write and send an edition

```sh
bun masthead init my-paper "sports meets tech, with a focus on what AI labs are doing"
bun masthead edit my-paper            # research the brief, write today's edition
bun masthead send my-paper --dry-run  # render the email to a file
bun masthead send my-paper            # send it (SMTP_URL or RESEND_API_KEY)
```

The editor is an agent with web search. It runs through Claude Code if you are
signed in, or the Claude API if `ANTHROPIC_API_KEY` is set, and writes complete
articles rather than links. [How the editor works](docs/editor.md) covers the
loop, the checks on its sources, and the `editor.md` file that sets its voice.

Describe the paper in a sentence and `init` writes its `newspaper.yaml`: a
name, a full brief, and how often it comes out. Stories are written with
tables, lists, key figures and quotations where they help. The editor decides
how many stories the news deserves; `stories` and `length` are guides.

Readers, sender and site address go under `email:` in `newspaper.yaml`; the
editor's agent, model, pace (`every: day`, `weekday`, `week`, `month` or a
number of days), rough story count, length and language go under `editor:`. Secrets
stay in environment variables.

## Try the reader

With Bun and Node 22.12+ installed, run `bun install` and `bun run dev`.
The sample paper, **The Signal**, uses archival NASA stories and photos.

```sh
bun masthead init my-paper
bun masthead dev my-paper
bun masthead validate my-paper
bun masthead build my-paper
```

Edit `my-paper/newspaper.yaml` and replace the sample issues in `editions/`.
Each dated JSON file puts the lead story first. Give your agent the
[edition skill](skills/edition/SKILL.md) to write one.

`newspaper.yaml` is the whole configuration. An optional `design` block sets
the look; every field has a default, and only named choices and hex colors are
accepted:

```yaml
name: The Signal
brief: Explore spaceflight, astronomy and Earth. # what your editor looks for
theme: print # print, midnight or compact: the starting point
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

[examples/designs](examples/designs) has five complete looks to copy from.

`bun masthead build my-paper --outDir ./site` writes a static site you can serve
from any host; add `--base /my-paper/` when it lives under a sub-path. The
[self-hosting guide](docs/self-hosting.md) and the recipes in [deploy/](deploy)
cover GitHub Pages on a schedule, Cloudflare Pages, Netlify, Docker and a VPS
with cron. All editions are public in the build. Bookmarks stay in the browser.
