import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { sources } from './bundle'

test('bin/masthead.js is built from the current code (run `bun run bundle`)', async () => {
  const bundle = Bun.file(join(import.meta.dir, '../bin/masthead.js'))
  const head = await bundle.slice(0, 200).text()
  expect(head).toContain(`// sources: ${await sources()}\n`)
})
