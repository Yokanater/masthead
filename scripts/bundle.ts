// Packs the command into bin/masthead.js, so `bunx github:Yokanater/masthead`
// runs without installing anything. Run `bun run bundle` after changing code.
import { Glob } from 'bun'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')

/** A fingerprint of every source file the bundle is made from. */
export async function sources() {
  const hash = new Bun.CryptoHasher('sha256')
  const files = [...new Glob('packages/*/*.{ts,md}').scanSync(root)]
    .filter((file) => !file.endsWith('.test.ts'))
    .sort()
  for (const file of files)
    hash.update(file + '\n' + (await Bun.file(join(root, file)).text()))
  return hash.digest('hex').slice(0, 16)
}

if (import.meta.main) {
  const result = await Bun.build({
    entrypoints: [join(root, 'packages/cli/index.ts')],
    target: 'bun',
    minify: true,
    banner: `#!/usr/bin/env bun\n// sources: ${await sources()}`,
  })
  if (!result.success) throw new AggregateError(result.logs)
  const out = join(root, 'bin/masthead.js')
  await Bun.write(out, await result.outputs[0].text())
  console.log(`Wrote ${out}, ${(Bun.file(out).size / 1e6).toFixed(1)} MB`)
}
