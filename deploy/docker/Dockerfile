# syntax=docker/dockerfile:1
# A paper as a container: build the static site with Bun and Node, serve it with Caddy.
#
# Build from the root of the Masthead checkout, naming your paper as a second context:
#
#   docker build -f deploy/docker/Dockerfile --build-context paper=../my-paper -t my-paper .
#   docker run --rm -p 8080:80 my-paper        # http://localhost:8080
#
# Hosting under a sub-path (https://example.com/my-paper/)? Add
#   --build-arg MASTHEAD_BASE=/my-paper/
# and have your reverse proxy strip nothing: the files are served under that path.

# ---- engine: Masthead with its dependencies. Also used by compose.yaml to run the daily loop.
FROM node:22-slim AS engine
COPY --from=oven/bun:1 /usr/local/bin/bun /usr/local/bin/bun
# rsync is only for deploy/cron/publish.sh, which the compose job runs.
RUN apt-get update && apt-get install -y --no-install-recommends rsync \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /masthead
COPY . .
RUN bun install --frozen-lockfile

# ---- build: bake one paper into static files.
FROM engine AS build
ARG MASTHEAD_BASE=/
COPY --from=paper . /paper
# --base and --outDir go straight to Astro. --outDir must be an absolute path.
RUN bun masthead validate /paper \
 && bun masthead build /paper --base "${MASTHEAD_BASE%/}/" --outDir "/site${MASTHEAD_BASE%/}"

# ---- serve: about 50 MB, no Bun, no Node, no secrets.
FROM caddy:2-alpine
COPY deploy/docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /site /srv
EXPOSE 80
