# Docker

Two ways to use the [`Dockerfile`](Dockerfile). Both need Docker with BuildKit
(the default since Docker 23).

## 1. Bake the paper into an image

Good for platforms that run containers (Fly.io, Cloud Run, a Kubernetes
cluster). The image holds only Caddy and your static files.

```sh
# from the root of the Masthead checkout
docker build -f deploy/docker/Dockerfile --build-context paper=../my-paper -t my-paper .
docker run --rm -p 8080:80 my-paper
```

A new edition means a new image. Rebuild and redeploy on a schedule with
whatever runs your containers, or from cron:

```cron
30 6 * * * cd $HOME/masthead && docker build -f deploy/docker/Dockerfile --build-context paper=$HOME/my-paper -t my-paper . && docker rm -f my-paper; docker run -d --name my-paper -p 8080:80 my-paper
```

This path only builds. Write the edition first (by hand, with your own agent,
or `bun masthead edit`), and send email from wherever you run `bun masthead send`.

## 2. Compose: a server plus a daily job

[`compose.yaml`](compose.yaml) keeps Caddy running on a volume and adds a
one-shot `publish` job that runs the whole loop (edit → validate → build →
send) with [`../cron/publish.sh`](../cron/publish.sh) and refills the volume.
The host's cron starts the job; the instructions are at the top of the file.

Secrets live in `deploy/docker/.env` (git-ignored by this repo's `.env*`
rule), reach only the `publish` job, and are never in an image layer.

The job's container has no git, so `MASTHEAD_PUSH=1` does not work there. Your
paper directory is a bind mount: commit and push it from the host if you want
a backup.

## Sub-paths

Serving at `https://example.com/my-paper/`? Build with
`--build-arg MASTHEAD_BASE=/my-paper/` (image) or set `MASTHEAD_BASE=/my-paper/` and
`MASTHEAD_DEPLOY=/srv/my-paper/` (compose). The container then serves the paper at
`/my-paper/`; point your reverse proxy at it without rewriting the path.
