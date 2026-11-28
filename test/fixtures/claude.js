#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// A stand-in for Claude Code (D235), as the bridge runs it: `auth status --json`, and `-p` reading
// stream-json messages, answering each with Anthropic's stream events. A message that asks for the
// weather calls Jean's weather tool over the MCP server --mcp-config names, as Claude Code does, and
// answers with what it says, and with a message that came meanwhile, which Claude Code reads within the
// turn; "limit" ends as a plan's limit does; "gateway" tells where it would send its requests and the
// settings it was given; "hold <file>" makes the file and answers once it is gone; "how hard?" says the --effort it runs at
// and how many messages its process has heard; "think it over" thinks first,
// its thought in words only when --thinking-display asks for them; anything else is echoed with what came with it.
// CLAUDE_SIGNED_OUT=1 plays one not signed in, or, naming a file, while it is there: `auth login` removes it, as a sign-in in
// the browser leaves Claude Code's credentials, and CLAUDE_DECLINED plays one the person left; CLAUDE_OLD=1 one too old to know
// --thinking-display and --effort, which it refuses, and lists no versions; CLAUDE_PLAN its plan on claude.ai (max without it). Its initialize,
// as the Agent SDK sends it, lists its versions, each name at the one it stands for, as Claude Code does.
import { existsSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'

const argv = process.argv.slice(2)
const unknown = process.env.CLAUDE_OLD && ['--thinking-display', '--effort'].find((option) => argv.includes(option))
if (unknown) {
  console.error(`error: unknown option '${unknown}'`)
  process.exit(1)
}
const signedOut = process.env.CLAUDE_SIGNED_OUT
if (argv[1] === 'login') {
  if (process.env.CLAUDE_DECLINED) console.error("Couldn't log in: the sign-in was cancelled.")
  else if (signedOut && signedOut !== '1') rmSync(signedOut, { force: true })
  console.log('Login successful.')
  process.exit(process.env.CLAUDE_DECLINED ? 1 : 0)
}
if (argv.slice(0, 3).includes('auth')) {
  const out = signedOut === '1' || Boolean(signedOut) && existsSync(String(signedOut))
  console.log(JSON.stringify({ loggedIn: !out, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: process.env.CLAUDE_PLAN ?? 'max' }))
  process.exit(out ? 1 : 0)
}
const { values } = parseArgs({ args: argv, strict: false, options: { model: { type: 'string' }, 'system-prompt': { type: 'string' }, 'mcp-config': { type: 'string' }, tools: { type: 'string' }, settings: { type: 'string' }, 'thinking-display': { type: 'string' }, effort: { type: 'string' } } })
const server = values['mcp-config'] ? JSON.parse(String(values['mcp-config'])).mcpServers.jean : null
const out = (/** @type {object} */ line) => process.stdout.write(`${JSON.stringify(line)}\n`)
const event = (/** @type {object} */ e) => out({ type: 'stream_event', event: e })

/** One step: its blocks streamed, then how it stopped. @param {any[]} blocks @param {string} stop */
function step(blocks, stop) {
  event({ type: 'message_start', message: { id: `msg_${Date.now()}`, role: 'assistant', content: [], usage: { input_tokens: 10, output_tokens: 0 } } })
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      event({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      event({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } })
    } else if (block.type === 'thinking') {
      event({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } })
      event({ type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: values['thinking-display'] === 'summarized' ? block.thinking : '' } })
      event({ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'signed' } })
    } else {
      event({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } })
      event({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
    }
    event({ type: 'content_block_stop', index })
  })
  event({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 5 } })
  event({ type: 'message_stop' })
}

let calls = 0
/** @param {object} params */
async function call(params) {
  const res = await fetch(server.url, { method: 'POST', headers: { 'content-type': 'application/json', ...server.headers }, body: JSON.stringify({ jsonrpc: '2.0', id: ++calls, method: 'tools/call', params }) })
  return (await res.json()).result
}

/** Its messages, as they come, even while a turn works. @type {any[][]} */
const inbox = []
/** @type {(() => void) | null} */
let wake = null
/** Its versions, as Claude Code 2.1 lists them: its default, its names, then versions of their own. */
const VERSIONS = [
  { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' }, { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
  { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' }, { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5' },
  { value: 'claude-opus-4-8', resolvedModel: 'claude-opus-4-8', displayName: 'Opus 4.8' },
]
createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line)
  if (message.type === 'control_request') return out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { commands: [], ...!process.env.CLAUDE_OLD && { models: VERSIONS } } } })
  inbox.push(message.message.content)
  wake?.()
}).on('close', () => process.exit(0))
const textOf = (/** @type {any[]} */ content) => content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')

out({ type: 'system', subtype: 'init', model: values.model, tools: [] })
let heard = 0
for (;;) {
  if (!inbox.length) await new Promise((woken) => { wake = () => { wake = null; woken(undefined) } })
  const text = textOf(/** @type {any[]} */ (inbox.shift()))
  heard++
  if (/how hard\?$/i.test(text)) {
    step([{ type: 'text', text: `Thinking ${values.effort ?? 'as it likes'}, message ${heard}` }], 'end_turn')
  } else if (/weather/i.test(text)) {
    const id = `toolu_${++calls}`
    step([{ type: 'tool_use', id, name: 'mcp__jean__weather', input: { city: 'Lyon' } }], 'tool_use')
    const result = await call({ name: 'weather', arguments: { city: 'Lyon' }, _meta: { 'claudecode/toolUseId': id } })
    await new Promise((read) => setImmediate(read))
    const meanwhile = inbox.splice(0).map((content) => `, then heard: ${textOf(content)}`).join('')
    step([{ type: 'text', text: `In Lyon: ${result.content.map((/** @type {any} */ part) => part.text).join(' / ')}${result.isError ? ' (an error)' : ''}${meanwhile}` }], 'end_turn')
  } else if (/think it over/i.test(text)) {
    step([{ type: 'thinking', thinking: 'Weighing it.' }, { type: 'text', text: 'Thought it over' }], 'end_turn')
  } else if (/gateway/i.test(text)) {
    step([{ type: 'text', text: `${process.env.ANTHROPIC_BASE_URL} ${values.settings}` }], 'end_turn')
  } else if (/limit/i.test(text)) {
    out({ type: 'assistant', message: { content: [{ type: 'text', text: 'You’ve hit your limit' }] }, error: 'rate_limit' })
    out({ type: 'result', subtype: 'success', is_error: true, result: 'You’ve hit your limit · resets 3pm' })
    continue
  } else if (/^hold /.test(text)) {
    await writeFile(text.slice(5), '')
    while (existsSync(text.slice(5))) await new Promise((wait) => setTimeout(wait, 10))
    step([{ type: 'text', text: 'Held' }], 'end_turn')
  } else {
    step([{ type: 'text', text: `Heard (${values.model}, ${String(values['system-prompt']).slice(0, 12)}): ${text}` }], 'end_turn')
  }
  out({ type: 'result', subtype: 'success', is_error: false, result: '' })
}
