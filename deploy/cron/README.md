# Any static host or VPS, with cron

For a machine you control: a VPS, a home server, a laptop that is awake in the
morning. [`publish.sh`](publish.sh) runs the whole daily loop and rsyncs the
result wherever your web server reads from.

## Set up

```sh
git clone <masthead repo url> ~/masthead && cd ~/masthead && bun install
bun masthead init ~/my-paper            # or clone your existing paper repo

mkdir -p ~/.config/masthead
cp deploy/cron/env.example ~/.config/masthead/env
chmod 600 ~/.config/masthead/env        # then fill it in
```

Run it once by hand:

```sh
~/masthead/deploy/cron/publish.sh ~/my-paper
```

Then schedule it (`crontab -e`). Cron uses the machine's local time:

```cron
0 6 * * * $HOME/masthead/deploy/cron/publish.sh $HOME/my-paper >> $HOME/masthead-publish.log 2>&1
```

## Where the site goes

`MASTHEAD_DEPLOY` is an rsync destination. Some shapes it can take:

| Target                                 | `MASTHEAD_DEPLOY`                    |
| -------------------------------------- | ------------------------------------ |
| Web root on the same machine           | `/var/www/paper/`                    |
| Another server over SSH                | `deploy@example.com:/var/www/paper/` |
| Nothing: upload `dist/` some other way | leave empty                          |

For object storage or a host with its own CLI, leave `MASTHEAD_DEPLOY` empty and
add your upload command after the script in the crontab line, for example
`publish.sh ~/my-paper && aws s3 sync ~/my-paper/dist s3://my-bucket --delete`.

The site is a folder of static files. Any server works; a complete Caddy
config is:

```caddyfile
paper.example.com {
	root * /var/www/paper
	file_server
}
```

Serving under a path such as `https://example.com/my-paper/`? Set
`MASTHEAD_BASE=/my-paper/` and sync into the matching directory
(`/var/www/html/my-paper/`).

## Notes

- The script skips the editor when today's edition already exists, and `send`
  remembers who already has an edition in `<paper>/sent.json`. If every reader
  already has it, `send` exits 1 and says so; nobody gets a second copy.
- Keep the paper in git and set `MASTHEAD_PUSH=1` to commit and push each new
  edition and `sent.json`: a free off-machine backup.
- A failed step stops the run and leaves yesterday's site in place.
