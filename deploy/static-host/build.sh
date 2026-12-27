#!/usr/bin/env bash
# Build a paper on a host that builds from your repo (Cloudflare Pages, Netlify,
# or anything that can run a shell command).
#
# Copy this file to the root of YOUR PAPER REPO (next to newspaper.yaml) and set
# the host's build command to `bash build.sh` and its output directory to `dist`.
# Add `.masthead/` and `dist/` to the paper repo's .gitignore.
#
#   MASTHEAD_REPO  git URL of the Masthead repository to build with (required unless MASTHEAD_HOME)
#   MASTHEAD_REF   branch or tag to use (default: main)
#   MASTHEAD_HOME  an existing Masthead checkout to use instead of cloning
#   MASTHEAD_BASE  URL path the site is served under (default: /). Set /my-paper/
#              when the site is not at the root of its domain.
set -euo pipefail

paper="$(cd "$(dirname "$0")" && pwd)"
out="$paper/dist"
base="${MASTHEAD_BASE:-/}"

if ! command -v bun >/dev/null; then
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
fi

if [ -z "${MASTHEAD_HOME:-}" ]; then
  : "${MASTHEAD_REPO:?Set MASTHEAD_REPO to the git URL of the Masthead repository}"
  MASTHEAD_HOME="$paper/.news"
  rm -rf "$MASTHEAD_HOME"
  git clone --depth 1 --branch "${MASTHEAD_REF:-main}" "$MASTHEAD_REPO" "$MASTHEAD_HOME"
fi

cd "$MASTHEAD_HOME"
bun install --frozen-lockfile
bun masthead validate "$paper"
# --base and --outDir go straight to Astro. --outDir must be an absolute path.
bun masthead build "$paper" --base "${base%/}/" --outDir "$out"
echo "Built $out"
