#!/usr/bin/env bash
# The daily loop for a machine you control: edit -> validate -> build -> deploy -> send.
# Run it from cron, a systemd timer, or by hand.
#
#   deploy/cron/publish.sh /path/to/my-paper
#
# Settings come from the environment, or from an env file (see env.example):
#
#   MASTHEAD_ENV_FILE  file of KEY=value lines to load first (default: ~/.config/masthead/env)
#   MASTHEAD_EDIT      1 to run the built-in editor when today has no edition (default 1)
#   MASTHEAD_SEND      1 to email the edition dated today (default 1)
#   MASTHEAD_BASE      URL path the site is served under (default /)
#   MASTHEAD_OUT       where to build (default: <paper>/dist)
#   MASTHEAD_DEPLOY    destination: an rsync target such as user@host:/var/www/paper/
#                  or a local directory your web server serves. Empty: build only.
#   MASTHEAD_PUSH      1 to git commit and push new editions and sent.json (default 0)
set -euo pipefail

paper="$(cd "${1:?Usage: publish.sh <paper directory>}" && pwd)"
masthead="$(cd "$(dirname "$0")/../.." && pwd)"

env_file="${MASTHEAD_ENV_FILE:-$HOME/.config/masthead/env}"
if [ -f "$env_file" ]; then set -a; . "$env_file"; set +a; fi
export PATH="$HOME/.bun/bin:$PATH" # cron starts with a bare PATH

out="${MASTHEAD_OUT:-$paper/dist}"
base="${MASTHEAD_BASE:-/}"
today="$(date +%F)" # local time; set TZ in the env file to change it
cd "$masthead"

save() { # commit paper changes, if the paper is a git repo and MASTHEAD_PUSH=1
  [ "${MASTHEAD_PUSH:-0}" = 1 ] || return 0
  git -C "$paper" add editions images
  [ ! -f "$paper/sent.json" ] || git -C "$paper" add sent.json
  git -C "$paper" diff --cached --quiet && return 0
  git -C "$paper" commit -q -m "$1"
  git -C "$paper" push -q
}

if [ "${MASTHEAD_EDIT:-1}" = 1 ] && [ ! -f "$paper/editions/$today.json" ]; then
  bun masthead edit "$paper" --date "$today"
fi

bun masthead validate "$paper"
save "Edition $today"

# Build somewhere private, then sync, so readers never see a half-written site.
# --base and --outDir go straight to Astro. --outDir must be an absolute path.
bun masthead build "$paper" --base "${base%/}/" --outDir "$out"

if [ -n "${MASTHEAD_DEPLOY:-}" ]; then
  rsync -az --delete "$out/" "$MASTHEAD_DEPLOY"
fi

if [ "${MASTHEAD_SEND:-1}" = 1 ] && [ -f "$paper/editions/$today.json" ]; then
  bun masthead send "$paper" --date "$today"
  save "Record sent editions"
fi
