import { resolve, join } from 'node:path'
import { loadPaper } from '@masthead/core/load'
import { mkdir, cp, access } from 'node:fs/promises'
const root = resolve(import.meta.dir, '../..')
const [command, folder, ...args] = process.argv.slice(2)
const sample = join(root, 'examples/signal')
const dir = resolve(folder ?? sample)
if (command === 'init' && folder && args[0] && !args[0].startsWith('--')) {
  // A paper described in plain words: the agent writes newspaper.yaml.
  const { start } = await import('@masthead/editor')
  process.exitCode = await start(dir, args[0], args.slice(1))
} else if (command === 'init' && folder) {
  await mkdir(dir)
  await cp(sample, dir, { recursive: true })
  console.log('Created', dir)
} else if (['validate', 'dev', 'build'].includes(command)) {
  const paper = loadPaper(dir)
  console.log(paper.config.name, paper.editions.length, 'edition(s)')
  if (command !== 'validate') {
    const reader = join(root, 'apps/reader')
    const bin = join(reader, 'node_modules/.bin/astro')
    const executable = await access(bin).then(
      () => bin,
      () => join(root, 'node_modules/.bin/astro'),
    )
    // Astro resolves --outDir from apps/reader; resolve it from where the user is.
    const out = args.indexOf('--outDir')
    if (out >= 0 && args[out + 1]) args[out + 1] = resolve(args[out + 1])
    const child = Bun.spawn([executable, command, ...args], {
      cwd: reader,
      env: { ...process.env, PAPER_DIR: dir },
      stdout: 'inherit',
      stderr: 'inherit',
    })
    process.exit(await child.exited)
  }
} else if (command === 'edit' || command === 'send') {
  // Each lives in its own package and exports run(directory, args).
  const { run } = await import(
    command === 'edit' ? '@masthead/editor' : '@masthead/email'
  )
  process.exitCode = (await run(dir, args)) ?? 0
} else {
  console.log(
    'bun masthead init <directory> ["what you want to read"] | validate | dev | build | edit | send [directory]',
  )
  process.exitCode = 1
}
