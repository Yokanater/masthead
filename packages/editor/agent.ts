import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { draft, type Message, type Send } from './edit'

/**
 * The editor run by a local agent instead of the API: Claude Code in headless
 * mode, signed in however the user already is. It gets two tools, web search
 * and web fetch, and nothing else — no files, no shell — so the worst a hostile
 * page can do is produce a draft that the validator then rejects.
 */
export function agent(
  model: string | undefined,
  log: (line: string) => void,
  answer: z.ZodType = draft,
): Send {
  // Claude Code rejects the $schema key that zod adds.
  const { $schema: _, ...shape } = z.toJSONSchema(answer)
  const schema = JSON.stringify(shape)
  const cwd = mkdtempSync(join(tmpdir(), 'masthead-editor-'))
  let session: string | undefined
  return async (system, messages) => {
    // The first turn starts a session; a rejected draft resumes it with only
    // the validator's complaint, since the agent remembers the rest.
    const last = messages.at(-1)!.content
    const id = session ?? crypto.randomUUID()
    const child = Bun.spawn(
      [
        'claude',
        '--print',
        ...(session ? ['--resume', id] : ['--session-id', id]),
        ...['--system-prompt', system],
        ...['--tools', 'WebSearch,WebFetch'],
        ...['--allowedTools', 'WebSearch,WebFetch'],
        ...['--json-schema', schema],
        ...['--output-format', 'stream-json', '--verbose'],
        ...['--strict-mcp-config', '--setting-sources', ''],
        ...(model ? ['--model', model] : []),
      ],
      {
        cwd,
        stdin: new Blob([typeof last === 'string' ? last : '']),
        stdout: 'pipe',
        stderr: 'pipe',
      },
    )
    session = id

    const urls = { searched: [] as string[], fetched: [] as string[] }
    const fetching = new Map<string, string>()
    let result: any
    let pending = ''
    const event = (e: any) => {
      if (e.type === 'result') result = e
      const blocks = e.message?.content
      if (!Array.isArray(blocks)) return
      for (const block of blocks) {
        if (block.type === 'tool_use' && block.name === 'WebSearch')
          log(`  search  ${block.input.query}`)
        if (block.type === 'tool_use' && block.name === 'WebFetch') {
          log(`  read    ${block.input.url}`)
          fetching.set(block.id, block.input.url)
        }
        if (block.type !== 'tool_result' || block.is_error) continue
        // A page counts as read only once its fetch came back.
        const fetched = fetching.get(block.tool_use_id)
        if (fetched) urls.fetched.push(fetched)
        const text =
          typeof block.content === 'string'
            ? block.content
            : JSON.stringify(block.content)
        if (!fetched)
          for (const [, url] of text.matchAll(/"url":\s*"(https?:[^"\\]+)"/g))
            urls.searched.push(url)
      }
    }
    for await (const chunk of child.stdout.pipeThrough(
      new TextDecoderStream(),
    )) {
      const lines = (pending + chunk).split('\n')
      pending = lines.pop()!
      for (const line of lines) if (line.trim()) event(JSON.parse(line))
    }
    if (pending.trim()) event(JSON.parse(pending))
    const code = await child.exited
    if (!result || result.is_error || code)
      throw Error(
        'The agent failed: ' +
          (result?.result ||
            (await new Response(child.stderr).text()).trim() ||
            `claude exited with code ${code}`),
      )
    // Same shape the API returns, so one validator serves both.
    return {
      stop_reason: 'end_turn',
      content: [
        {
          type: 'web_search_tool_result',
          content: urls.searched.map((url) => ({ url })),
        },
        ...urls.fetched.map((url) => ({
          type: 'web_fetch_tool_result',
          content: { type: 'web_fetch_result', url },
        })),
        {
          type: 'text',
          text: JSON.stringify(result.structured_output ?? null),
        },
      ],
    } as unknown as Message
  }
}
