import { resolve, join } from 'node:path'
import { loadPaper } from '@masthead/core/load'
import { mkdir, cp } from 'node:fs/promises'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
// This file runs from packages/cli in a checkout and from bin/ when bundled.
const root = [
  resolve(import.meta.dir, '..'),
  resolve(import.meta.dir, '../..'),
].find((dir) => existsSync(join(dir, 'apps/reader')))!

/**
 * The site builder (Astro) is large, so only a checkout installs it up front.
 * Anywhere else it is installed once, on first use, into a cache folder.
 */
const astro = (home: string) =>
  ['apps/reader/node_modules/.bin/astro', 'node_modules/.bin/astro']
    .map((bin) => join(home, bin))
    .find((bin) => existsSync(bin))

async function site() {
  if (astro(root)) return root
  const cache = join(
    process.env.MASTHEAD_CACHE ?? join(homedir(), '.cache/masthead'),
    'site',
  )
  const wanted = readFileSync(join(root, 'apps/reader/package.json'), 'utf8')
  const stamp = join(cache, 'installed.json')
  const fresh = existsSync(stamp) && readFileSync(stamp, 'utf8') === wanted
  for (const part of ['apps/reader', 'packages/core', 'packages/themes'])
    await cp(join(root, part), join(cache, part), {
      recursive: true,
      filter: (source) => !/\/(node_modules|dist|\.astro)$/.test(source),
    })
  if (!fresh) {
    console.log(
      `Installing the site builder into ${cache}. This happens once and takes about 220 MB.`,
    )
    writeFileSync(
      join(cache, 'package.json'),
      JSON.stringify({ private: true, workspaces: ['apps/*', 'packages/*'] }),
    )
    const install = Bun.spawn([process.execPath, 'install'], {
      cwd: cache,
      stdout: 'inherit',
      stderr: 'inherit',
    })
    if (await install.exited) throw Error('Could not install the site builder.')
    writeFileSync(stamp, wanted)
  }
  return cache
}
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
  // A new paper has no editions yet; its settings can still be checked.
  const { load } = await import('@masthead/editor')
  const paper = command === 'validate' ? load(dir) : loadPaper(dir)
  console.log(
    command === 'validate'
      ? `${paper.config.name}: newspaper.yaml and ${paper.editions.length} edition(s) are valid.`
      : `${paper.config.name}, ${paper.editions.length} edition(s)`,
  )
  if (command !== 'validate') {
    const home = await site()
    const reader = join(home, 'apps/reader')
    const executable = astro(home)!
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
} else if (command === 'assignment') {
  // What an outside agent needs to write the next edition itself.
  const { assignment } = await import('@masthead/editor')
  process.exitCode = assignment(dir, args)
} else if (command === 'schema') {
  // The file formats as JSON Schema, for agents and editors.
  const { schema } = await import('@masthead/core')
  console.log(
    JSON.stringify(
      schema(folder === 'edition' ? 'edition' : 'config'),
      null,
      2,
    ),
  )
} else if (command === 'edit' || command === 'send') {
  // Each lives in its own package and exports run(directory, args).
  // Two literal imports, so the bundler can see both.
  const { run } =
    command === 'edit'
      ? await import('@masthead/editor')
      : await import('@masthead/email')
  process.exitCode = (await run(dir, args)) ?? 0
} else {
  console.log(`masthead <command> [directory]

  init <directory> ["what you want to read"]   start a paper, by hand or from a sentence
  assignment   print what the next edition should cover, for your own agent to write
  edit         have the built-in editor research and write the next edition
  validate     check newspaper.yaml and every edition
  dev | build  preview the site, or build it as static files
  send         email the latest edition
  schema [config|edition]   print the file formats as JSON Schema`)
  process.exitCode = 1
}
