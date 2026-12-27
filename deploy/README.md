# Deploy recipes

Ready-to-copy ways to run your own paper on a schedule. Start with
[docs/self-hosting.md](../docs/self-hosting.md) for the concepts; each recipe
here is small enough to read before you use it.

| You want                                       | Use                                                    |
| ---------------------------------------------- | ------------------------------------------------------ |
| No server at all, free, everything in one repo | [GitHub Actions + Pages](github-actions/newspaper.yml) |
| Cloudflare Pages or Netlify hosting            | [static-host/](static-host/)                           |
| A VPS or home server, any web server or bucket | [cron/](cron/)                                         |
| A container                                    | [docker/](docker/)                                     |

All recipes run the same commands: `bun masthead edit`, `validate`, `build` and
`send`. They pass two Astro flags through `bun masthead build`:

- `--base /my-paper/` when the site is served under a path instead of the root
  of a domain. Without it, a site under a path loads with no styles or scripts.
- `--outDir /absolute/path` to write the site somewhere other than
  `apps/reader/dist`. Use an absolute path: a relative one is resolved inside
  `apps/reader/`, not your current directory.
