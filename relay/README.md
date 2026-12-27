# Masthead relay

A relay lets people get their paper by email without a mail account of their
own. You host one small function with your mail provider's key; each reader
gets a token from you. Their `send` goes through your relay.

What a token can do is deliberately narrow:

- It mails only the one address it was issued for, whatever the request says.
- It sends at most one paper a day.
- The sender's address is always yours; the paper only chooses its name.

## Host one

The relay is [api/send.ts](api/send.ts), a single file with no dependencies,
written for Vercel and easy to move to any host that runs web functions. It
sends through [Resend](https://resend.com), from a domain you have verified
there.

```sh
cd relay
vercel link
vercel env add MASTHEAD_RELAY_SECRET production   # a long random string; it signs tokens
vercel env add RESEND_API_KEY production
vercel env add MASTHEAD_RELAY_FROM production     # e.g. paper@mail.example.com
vercel deploy --prod
```

## Give someone a token

```sh
MASTHEAD_RELAY_SECRET=... MASTHEAD_RELAY_URL=https://your-host/api/send \
  bun relay/token.ts reader@example.com
```

Send them the token privately. They set it as `MASTHEAD_RELAY_TOKEN` in the
environment where their paper is sent, and need no `email` block in
`newspaper.yaml`. A token is a secret: it belongs in an environment variable,
never in the paper's files.

## Switch a token off

Add the reader's address to `MASTHEAD_RELAY_BLOCKED` (comma separated) and
redeploy. Changing `MASTHEAD_RELAY_SECRET` switches off every token at once.
