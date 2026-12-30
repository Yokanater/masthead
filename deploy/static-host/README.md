# Cloudflare Pages and Netlify

Both hosts build from a Git repository on every push. Your paper repo holds
only your files, so the build command first fetches Gazette, then builds your
paper with it. That is what [`build.sh`](build.sh) does.

Copy `build.sh` to the root of your paper repo, next to `newspaper.yaml`, and
add `.gazette/` and `dist/` to its `.gitignore`.

## Cloudflare Pages

Workers & Pages → Create → Pages → Connect to Git, pick your paper repo, then:

| Setting                | Value           |
| ---------------------- | --------------- |
| Framework preset       | None            |
| Build command          | `bash build.sh` |
| Build output directory | `dist`          |

Environment variables (Settings → Variables and secrets, for Production and Preview):

| Variable        | Value                                                  |
| --------------- | ------------------------------------------------------ |
| `GAZETTE_REPO` | `https://github.com/OWNER/gazette.git` (or your fork) |
| `GAZETTE_REF`  | `main`, or a tag to pin                                |
| `NODE_VERSION`  | `22`                                                   |

The site is served from the root of `<project>.pages.dev` or your custom
domain, so leave `GAZETTE_BASE` unset.

## Netlify

Copy [`netlify.toml`](netlify.toml) to the root of your paper repo too, set
`GAZETTE_REPO` in it, and import the repo in Netlify. Nothing else to configure.

## The daily edition

These hosts build; they do not run the editor or send mail. Two ways to get a
new edition every day:

- **Write it elsewhere and push.** Any push to the repo publishes. Use the
  [GitHub Actions workflow](../github-actions/newspaper.yml) with the
  repository variable `GAZETTE_PAGES=false`: it runs the editor on a schedule,
  commits the edition (which triggers the host's build) and sends the email.
  Set the variable `GAZETTE_SITE_URL` to your site's address so email links
  point at it. The email can go out a minute before the host finishes
  building.
- **Run [the cron recipe](../cron/) on any machine** with `GAZETTE_PUSH=1`, and let the
  push trigger the build.

Never put `ANTHROPIC_API_KEY` or mail credentials in these hosts unless a build
there actually needs them. With the setups above it does not.
