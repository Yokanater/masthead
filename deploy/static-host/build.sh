#!/usr/bin/env bash
# Build a paper on a host that builds from your repo (Cloudflare Pages, Netlify,
# or anything that can run a shell command).
#
# Copy this file to the root of YOUR PAPER REPO (next to newspaper.yaml) and set
# the host's build command to `bash build.sh` and its output directory to `dist`.
# Add `.gazette/` and `dist/` to the paper repo's .gitignore.
#
#   GAZETTE_REPO  git URL of the Gazette repository to build with (required unless GAZETTE_HOME)
#   GAZETTE_REF   branch or tag to use (default: main)
#   GAZETTE_HOME  an existing Gazette checkout to use instead of cloning
#   GAZETTE_BASE  URL path the site is served under (default: /). Set /my-paper/
#              when the site is not at the root of its domain.
set -euo pipefail

paper="$(cd "$(dirname "$0")" && pwd)"
out="$paper/dist"
base="${GAZETTE_BASE:-/}"

if ! command -v bun >/dev/null; then
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
fi

if [ -z "${GAZETTE_HOME:-}" ]; then
  : "${GAZETTE_REPO:?Set GAZETTE_REPO to the git URL of the Gazette repository}"
  GAZETTE_HOME="$paper/.news"
  rm -rf "$GAZETTE_HOME"
  git clone --depth 1 --branch "${GAZETTE_REF:-main}" "$GAZETTE_REPO" "$GAZETTE_HOME"
fi

cd "$GAZETTE_HOME"
bun install --frozen-lockfile
bun gazette validate "$paper"
# --base and --outDir go straight to Astro. --outDir must be an absolute path.
bun gazette build "$paper" --base "${base%/}/" --outDir "$out"
echo "Built $out"
