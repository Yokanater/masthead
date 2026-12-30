// Issue a reader's token:
//   GAZETTE_RELAY_SECRET=... GAZETTE_RELAY_URL=https://host/api/send bun relay/token.ts reader@example.com
import { issue } from './api/send'

const [email] = process.argv.slice(2)
const { GAZETTE_RELAY_SECRET: secret, GAZETTE_RELAY_URL: url } = process.env
if (!email?.includes('@') || !secret || !url) {
  console.error(
    'Usage: GAZETTE_RELAY_SECRET=... GAZETTE_RELAY_URL=https://host/api/send bun relay/token.ts reader@example.com',
  )
  process.exit(1)
}
console.log(issue(email, url, secret))
