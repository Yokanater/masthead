# Self-hosting your paper

A paper is a folder of files you own. The site is static HTML, so "hosting"
means running four commands on a schedule and putting a folder somewhere
public. No database, no server process.

In a hurry: create a paper (below), push it to GitHub, copy
[`deploy/github-actions/newspaper.yml`](../deploy/github-actions/newspaper.yml)
into it, add your secrets. That is a daily paper with email and no machine to
look after.

## Prerequisites

- [Bun](https://bun.sh) and Node 22.12 or newer
- A checkout of this repository: `git clone <this repo> masthead && cd masthead && bun install`
- For the built-in editor: a Claude API key (`ANTHROPIC_API_KEY`)
- For email: a [Resend](https://resend.com) API key, or any SMTP account

Run every `bun masthead` command from the root of the Masthead checkout. Paths to
your paper can point anywhere.

## Create a paper

```sh
bun masthead init ../my-paper      # copies the sample paper; the folder must not exist yet
cd ../my-paper && git init     # keep it in its own repository
```

```
my-paper/
  newspaper.yaml         name, theme, accent, brief, and optional editor/email settings
  editions/2026-12-16.json   one file per day
  images/                pictures the editions refer to
  sent.json              appears after the first email: who has which edition (hashed)
```

Edit `newspaper.yaml`. The `brief` is what the editor works from. Delete the
sample editions and images when you have one of your own.

## The daily loop

```sh
bun masthead edit ../my-paper       # research the web and write editions/<today>.json
bun masthead validate ../my-paper   # check every edition and image
bun masthead build ../my-paper      # static site in apps/reader/dist
# deploy: copy the built folder to your host
bun masthead send ../my-paper       # email the latest edition
```

What to know about each step:

- **edit** needs `ANTHROPIC_API_KEY`. It refuses to overwrite an existing
  edition unless you pass `--force`, and takes `--date YYYY-MM-DD`. "Today" is
  the machine's local date, so set `TZ` on servers. Skip this step if you write
  editions by hand or with your own agent (see the
  [edition skill](../skills/edition/SKILL.md)).
- **validate** exits non-zero on a malformed edition or missing image. Run it
  before you publish anything.
- **build** takes two flags you will want when hosting, both passed through to
  Astro:
  - `--outDir /absolute/path` writes the site there instead of
    `apps/reader/dist`. Use an absolute path (`"$HOME/my-paper-site"`); a relative one
    lands inside `apps/reader/`.
  - `--base /my-paper/` is required when the site is not at the root of its
    domain. See [Sub-paths](#sub-paths).
- **send** emails the latest edition, or `--date`. `--dry-run` writes the
  `.html` and `.txt` to a temp folder and sends nothing; `--to you@example.com`
  sends a test. It records who has each edition in `sent.json` and will not
  send the same edition to the same reader twice: keep that file (commit it).
  If every reader already has the edition it exits 1 and says so.
  Send after you deploy: the email links to the site and loads its images
  from there.

All editions in the folder are public in the build.

## Sub-paths

At the root of a domain (`https://paper.example.com/`, Cloudflare Pages,
Netlify, a GitHub user site) the default build works as is.

Under a path (`https://user.github.io/my-paper/`, the GitHub Pages default for
a project repo), build with the path as base:

```sh
bun masthead build ../my-paper --base /my-paper/ --outDir "$HOME/my-paper-site"
```

Without `--base` the page loads but has no styles, scripts or fonts, because
they are requested from the domain root. Link to the paper with the trailing
slash (`.../my-paper/`). Set `MASTHEAD_SITE_URL` (below) to the full address,
path included.

The recipes handle this for you: the GitHub workflow reads the path from Pages,
the others take `MASTHEAD_BASE`.

## Secrets and settings

Secrets are environment variables, never files in the paper.

| Variable                                           | For                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                                | `edit`                                                                                |
| `RESEND_API_KEY`                                   | `send` through Resend                                                                 |
| `MASTHEAD_RELAY_TOKEN`                             | `send` through someone's [Masthead relay](../relay/README.md); no mail account needed |
| `SMTP_URL`                                         | `send` through SMTP, e.g. `smtps://user:pass@smtp.example.com:465`                    |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP, spelled out, instead of `SMTP_URL` (port defaults to 587)                       |
| `MASTHEAD_EMAIL_TRANSPORT`                         | `smtp` or `resend`, when both are configured                                          |
| `MASTHEAD_EMAIL_FROM`                              | sender, e.g. `The Signal <paper@example.com>`                                         |
| `MASTHEAD_EMAIL_TO`                                | readers, comma separated                                                              |
| `MASTHEAD_SITE_URL`                                | public address of the site, for links and images in the email                         |
| `MASTHEAD_EMAIL_UNSUBSCRIBE`                       | `mailto:` or `https://` unsubscribe address; `{email}` is replaced with the reader's  |

The non-secret ones can live in `newspaper.yaml` instead (the environment
wins when both are set):

```yaml
email:
  from: The Signal <paper@example.com>
  to: [you@example.com]
  site: https://user.github.io/my-paper/
```

Reader addresses in a public repo are public: use `MASTHEAD_EMAIL_TO` there.

Where the variables go:

| Running on                 | Put secrets in                                                              |
| -------------------------- | --------------------------------------------------------------------------- |
| Your laptop                | your shell, or `export` lines in a file you `source`                        |
| GitHub Actions             | repository Settings → Secrets and variables → Actions                       |
| A server with cron         | `~/.config/masthead/env`, mode 600 ([template](../deploy/cron/env.example)) |
| Docker Compose             | `deploy/docker/.env`, passed only to the publish job                        |
| Cloudflare Pages / Netlify | nowhere: these only build, and the build needs no secrets                   |

## Pick a recipe

Each is in [`deploy/`](../deploy/), commented, and short enough to read first.

| Recipe                                                   | Runs the schedule                | Hosts the site           | Good when                                   |
| -------------------------------------------------------- | -------------------------------- | ------------------------ | ------------------------------------------- |
| [GitHub Actions](../deploy/github-actions/newspaper.yml) | GitHub cron                      | GitHub Pages             | you want nothing to maintain                |
| [Cloudflare Pages / Netlify](../deploy/static-host/)     | the workflow above, or any cron  | the host, on every push  | you want their CDN or a custom domain there |
| [Cron + rsync](../deploy/cron/)                          | your machine                     | any web server or bucket | you already have a server                   |
| [Docker](../deploy/docker/)                              | host cron + a one-shot container | Caddy in a container     | you run everything in containers            |

### GitHub Actions in five steps

1. Push your paper folder to a GitHub repository (files at the repo root).
2. Copy `deploy/github-actions/newspaper.yml` to `.github/workflows/newspaper.yml`
   in that repo. Set `MASTHEAD_REPO` at the top to the Masthead repository you use.
3. Settings → Pages → Source: **GitHub Actions**.
4. Settings → Secrets and variables → Actions: add `ANTHROPIC_API_KEY`, a mail
   credential (`RESEND_API_KEY` or `SMTP_URL`), `MASTHEAD_EMAIL_FROM` and
   `MASTHEAD_EMAIL_TO`.
5. Actions → Newspaper → Run workflow, to test it now. After that it runs
   daily at 06:00 UTC; change the `cron:` line to move it.

Switches, as repository _variables_: `MASTHEAD_EDIT=false` if you write editions
yourself (pushing an edition rebuilds the site), `MASTHEAD_SEND=false` for no
email, `MASTHEAD_PAGES=false` to host elsewhere, `MASTHEAD_TZ=Europe/Paris` so "today"
is your today.

Two things GitHub does that you should expect: scheduled runs can start
several minutes late, and GitHub disables schedules in repositories with no
activity for 60 days. The daily edition commit counts as activity.

## When something goes wrong

- **Site loads unstyled, console shows 404s for `/_astro/...`**: it is served
  under a path and was built without `--base`.
- **Build output is not where you expected**: `--outDir` was relative. It is
  resolved from `apps/reader/`.
- **`editions/<date>.json already exists`**: the editor ran twice. The recipes
  skip it when today's file is there; pass `--force` to rewrite.
- **`<date> was already sent to every reader`**: that is `sent.json` doing its
  job. `--force` sends again.
- **Images missing in the email**: `MASTHEAD_SITE_URL` is unset or lacks the
  sub-path. Check with `bun masthead send ../my-paper --dry-run`.
