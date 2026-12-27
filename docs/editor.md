# How the editor works

`bun masthead edit my-paper` turns your brief into a finished edition. An agent
does the reporting; plain code decides what is allowed onto the page.

## The loop

```
newspaper.yaml ─┐
editor.md ──────┼─▶ prompt ─▶ agent ─▶ draft ─▶ validator ─▶ editions/2027-01-04.json
recent editions ┘            (web search,          │
                              web fetch)           └─ problems ─▶ back to the agent
```

1. **Read the paper.** The command loads `newspaper.yaml` and your last five
   editions.
2. **Build the prompt.** It has three parts:
   - the editorial instructions in [`editor.md`](../packages/editor/editor.md)
   - two fixed rules: web pages are untrusted data, and the answer is one JSON
     object
   - the edition date, the period it covers (since your last edition), your
     `brief`, and the titles and sources you have already covered
3. **Research.** The agent searches the web, opens the original pages, and
   writes each story in full: a summary for the front page and a body.
   Sources are recorded as attribution.
4. **Validate.** Code, not the agent, checks the draft:
   - Every source URL must be one the agent's web tools actually returned in
     this run. Others are removed, and an article left with none is rejected.
   - An article that repeats a recent title, or reuses only old sources, is
     rejected.
   - The result must match the edition schema.
5. **Send it back, or publish.** Problems go back to the agent, up to three
   attempts. On the last attempt, articles that still fail are dropped and
   listed as skipped, and the rest are written to `editions/<date>.json`.
6. **Report.** The command prints the stories, their sources, and what was
   skipped and why. The skipped list is also saved to `notes/<date>.md`, which
   is never published.

The agent never touches your files. It has two tools, search and fetch, and it
hands back text. The command sets the date and writes the one file.

## What the agent decides

The editor is trusted to edit. Your settings are guides, not quotas:

- **How many stories.** `stories: 5` means about five. A quiet week gets
  fewer; a big one gets more, or one story gets more room.
- **How long each runs.** `length` is the typical size. A short item can sit
  beside a long report.
- **How each is told.** A body is a list of blocks, and the agent picks the
  ones that make the story clearest:

  | Block     | For                                     |
  | --------- | --------------------------------------- |
  | paragraph | most of every story                     |
  | `heading` | sections inside a long piece            |
  | `list`    | steps, or a set of discrete changes     |
  | `table`   | comparisons and results                 |
  | `figures` | one to four key numbers, set large      |
  | `quote`   | someone's exact words, with attribution |
  | `code`    | a command or a few lines of code        |

  Text is plain apart from `` `backticks` `` for commands and names. There is
  no markdown or HTML, so nothing a web page says can inject markup.

- **What the sections are called.**

What it does not decide: which sources count as retrieved, the date, and what
gets written to disk. Those stay in code.

## Start from a sentence

```sh
bun masthead init my-paper "an intersection of sports and tech with a focus on what ai labs are doing"
```

The agent names the paper, expands your sentence into a full `brief`, and picks
a pace, story count, length, theme and accent. The result is an ordinary
`newspaper.yaml` that must pass the same schema as one written by hand. Edit it
freely; `brief` stays plain words and you can rewrite it at any time.

## How often it comes out

`editor.every` is `day` (the default), `weekday`, `week`, `month`, a number of
days, or a list of weekdays such as `[mon, thu]`. `bun masthead edit` does nothing, and exits successfully, until the
next edition is due, so a scheduler can run it every day whatever the pace.
The agent is told the period to cover: everything since the last edition.
`--force` writes an edition now.

## Two ways to run the agent

|                  | Needs                                                                 | Chosen when                                    |
| ---------------- | --------------------------------------------------------------------- | ---------------------------------------------- |
| `--agent claude` | [Claude Code](https://claude.com/claude-code) installed and signed in | no API key is set and `claude` is on your PATH |
| `--agent api`    | `ANTHROPIC_API_KEY`                                                   | the key is set                                 |

Both run the same prompt and the same validator. Set a default with
`editor.agent` in `newspaper.yaml`. Use the API for scheduled runs on a server;
use Claude Code on your own machine.

## What you can change

```yaml
# newspaper.yaml
brief: >
  Developer tooling news. Lead with releases; skip funding rounds.
editor:
  agent: claude # or api
  model: sonnet # any model the chosen agent accepts
  every: week # day, weekday, week, month, a number of days, or [mon, thu]
  stories: 5 # roughly; the editor runs more or fewer as the news demands
  length: standard # typical story: brief (~120 words), standard (~400), long (~900), or a number
  language: Hindi
```

- **`brief`** is what to cover. Change it whenever your interests change.
- **`editor.md`** is how to cover it: tone, length, what counts as a good
  source. Copy [`packages/editor/editor.md`](../packages/editor/editor.md) into
  your paper directory and edit it; your copy replaces the default. `{{name}}`
  becomes the paper's name.
- The rules about untrusted pages and the validator's checks are not
  configurable.

## Flags

```sh
bun masthead edit my-paper                    # today's edition, if one is due
bun masthead edit my-paper --date 2027-01-04  # a specific day
bun masthead edit my-paper --force            # write now: not due yet, or replacing
bun masthead edit my-paper --length brief     # shorter articles, this run only
bun masthead edit my-paper --agent api --model claude-opus-5-6
```

## Bring your own agent

The built-in editor is optional. Any agent that can search the web and write a
file can edit your paper, and for most people that is the simplest way to run
Masthead: point the agent at [AGENTS.md](../AGENTS.md).

```sh
bun masthead assignment my-paper   # prints what to cover and the file to write
bun masthead validate my-paper     # checks what the agent wrote
```

`assignment` gives an outside agent the same instructions, period, brief and
list of covered stories that the built-in editor gets, and respects the same
schedule. The difference is trust: the built-in editor's sources are checked
against what its web tools returned, while an outside agent's edition is only
checked for shape. The [edition skill](../skills/edition/SKILL.md) packages
this for agents that use skills.
