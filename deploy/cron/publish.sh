#!/usr/bin/env bash
# The daily loop for a machine you control: edit -> validate -> build -> deploy -> send.
# Run it from cron, a systemd timer, or by hand.
#
#   deploy/cron/publish.sh /path/to/my-paper
#
# Settings come from the environment, or from an env file (see env.example):
#
#   GAZETTE_ENV_FILE  file of KEY=value lines to load first (default: ~/.config/gazette/env)
#   GAZETTE_EDIT      1 to run the built-in editor when today has no edition (default 1)
#   GAZETTE_SEND      1 to email the edition dated today (default 1)
#   GAZETTE_BASE      URL path the site is served under (default /)
#   GAZETTE_OUT       where to build (default: <paper>/dist)
#   GAZETTE_DEPLOY    destination: an rsync target such as user@host:/var/www/paper/
#                  or a local directory your web server serves. Empty: build only.
#   GAZETTE_PUSH      1 to git commit and push new editions and sent.json (default 0)
set -euo pipefail

paper="$(cd "${1:?Usage: publish.sh <paper directory>}" && pwd)"
gazette="$(cd "$(dirname "$0")/../.." && pwd)"

env_file="${GAZETTE_ENV_FILE:-$HOME/.config/gazette/env}"
if [ -f "$env_file" ]; then set -a; . "$env_file"; set +a; fi
export PATH="$HOME/.bun/bin:$PATH" # cron starts with a bare PATH

out="${GAZETTE_OUT:-$paper/dist}"
base="${GAZETTE_BASE:-/}"
today="$(date +%F)" # local time; set TZ in the env file to change it
cd "$gazette"

save() { # commit paper changes, if the paper is a git repo and GAZETTE_PUSH=1
  [ "${GAZETTE_PUSH:-0}" = 1 ] || return 0
  git -C "$paper" add editions images
  [ ! -f "$paper/sent.json" ] || git -C "$paper" add sent.json
  git -C "$paper" diff --cached --quiet && return 0
  git -C "$paper" commit -q -m "$1"
  git -C "$paper" push -q
}

if [ "${GAZETTE_EDIT:-1}" = 1 ] && [ ! -f "$paper/editions/$today.json" ]; then
  bun gazette edit "$paper" --date "$today"
fi

bun gazette validate "$paper"
save "Edition $today"

# Build somewhere private, then sync, so readers never see a half-written site.
# --base and --outDir go straight to Astro. --outDir must be an absolute path.
bun gazette build "$paper" --base "${base%/}/" --outDir "$out"

if [ -n "${GAZETTE_DEPLOY:-}" ]; then
  rsync -az --delete "$out/" "$GAZETTE_DEPLOY"
fi

if [ "${GAZETTE_SEND:-1}" = 1 ] && [ -f "$paper/editions/$today.json" ]; then
  bun gazette send "$paper" --date "$today"
  save "Record sent editions"
fi
