// Issue a reader's token:
//   MASTHEAD_RELAY_SECRET=... MASTHEAD_RELAY_URL=https://host/api/send bun relay/token.ts reader@example.com
import { issue } from './api/send'

const [email] = process.argv.slice(2)
const { MASTHEAD_RELAY_SECRET: secret, MASTHEAD_RELAY_URL: url } = process.env
if (!email?.includes('@') || !secret || !url) {
  console.error(
    'Usage: MASTHEAD_RELAY_SECRET=... MASTHEAD_RELAY_URL=https://host/api/send bun relay/token.ts reader@example.com',
  )
  process.exit(1)
}
console.log(issue(email, url, secret))
