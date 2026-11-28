// SPDX-License-Identifier: MIT
// The bridge (D198): commands on this computer, in the folder it runs in, for Jean only.
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { generateKeyPairSync, createHash, sign } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, writeFile, rm, realpath, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { bridge, jeans, modelsOf, snapshot, versionsOf } from '../app/bridge/bridge.js'
import { mcpClient } from '../app/caps/connections/mcp.js'
import { chromium } from '@playwright/test'

const JEAN = 'https://jean.example'
const KEY = 'k3y-for-the-test'

describe('the bridge (D198)', { skip: process.platform === 'win32' }, () => {
  /** @type {string} */
  let folder
  /** @type {Awaited<ReturnType<typeof bridge>>} */
  let work
  /** @type {import('node:http').Server} */
  let server
  let port = 0

  before(async () => {
    folder = await realpath(await mkdtemp(join(tmpdir(), 'bridge-test-')))
    await mkdir(join(folder, 'site'))
    await writeFile(join(folder, 'site', 'index.html'), '<h1>Hi</h1>')
    server = createServer((req, res) => work.handle(req, res))
    await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
    port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
    work = await bridge({ folder, origins: [JEAN], key: KEY, port })
  })
  after(async () => {
    server.close()
    await work.close()
    await rm(folder, { recursive: true, force: true })
  })

  test('a command runs in the folder, which is /workspace both ways, and its shell keeps its directory', async () => {
    const listed = await work.run('ls /workspace/site && pwd', { computer: 'a' })
    assert.equal(listed.exit, 0)
    assert.equal(listed.stdout, 'index.html\n/workspace\n')
    await work.run('cd site', { computer: 'a' })
    assert.equal((await work.run('pwd', { computer: 'a' })).stdout, '/workspace/site\n')
    // Another conversation's shell starts at the top.
    assert.equal((await work.run('pwd', { computer: 'b' })).stdout, '/workspace\n')
    assert.equal((await work.run(`echo ${folder}/x`)).stdout, '/workspace/x\n')
    const failed = await work.run('echo oops >&2; exit 3')
    assert.deepEqual([failed.exit, failed.stderr], [3, 'oops\n'])
  })

  test('a command that serves keeps running once it printed its address, until the bridge ends it', async () => {
    const script = "const s = require('http').createServer((q, r) => r.end('served')).listen(0, '0.0.0.0', () => console.log('ready at http://0.0.0.0:' + s.address().port + '/'))"
    const ran = await work.run(`node -e "${script}"`, { timeMs: 10_000 })
    assert.equal(ran.exit, 0)
    const address = ran.serving?.addresses[0] ?? ''
    // Listening on every address, it is reached at this computer's own.
    assert.match(address, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    assert.equal(await (await fetch(address)).text(), 'served')
    const group = ran.serving?.group ?? 0
    assert.doesNotThrow(() => process.kill(group, 0))
    await work.close()
    await new Promise((r) => setTimeout(r, 300))
    assert.throws(() => process.kill(group, 0))
    work = await bridge({ folder, origins: [JEAN], key: KEY, port })
  })

  test('a command stopped by Jean ends with what it started; one out of time ends too', async () => {
    const stop = new AbortController()
    setTimeout(() => stop.abort(), 300)
    const stopped = await work.run('sleep 30 & sleep 30', { signal: stop.signal })
    assert.notEqual(stopped.exit, 0)
    assert.match(stopped.stderr, /\^C/)
    const slow = await work.run('sleep 30', { timeMs: 300 })
    assert.equal(slow.exit, 124)
  })

  test("over HTTP: only this computer's names, only Jean's origin, only with the key; Jean's own client calls it", async () => {
    const at = `http://127.0.0.1:${port}/`
    const post = (/** @type {Record<string, string>} */ headers) => fetch(at, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
    assert.equal((await post({ authorization: `Bearer ${KEY}` })).status, 200)
    assert.equal((await post({})).status, 401)
    assert.equal((await post({ authorization: 'Bearer nope' })).status, 401)
    assert.equal((await post({ authorization: `Bearer ${KEY}`, origin: 'https://elsewhere.example' })).status, 403)
    // A name that leads here from elsewhere (DNS rebinding) is refused; fetch can't set Host, node:http can.
    const rebound = await new Promise((done) => request(at, { method: 'POST', headers: { host: `rebound.example:${port}`, authorization: `Bearer ${KEY}` } }, (res) => done(res.statusCode)).end('{}'))
    assert.equal(rebound, 403)
    const preflight = await fetch(at, { method: 'OPTIONS', headers: { origin: JEAN, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type,mcp-method', 'access-control-request-private-network': 'true' } })
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('access-control-allow-origin'), JEAN)
    assert.equal(preflight.headers.get('access-control-allow-private-network'), 'true')
    assert.equal(preflight.headers.get('access-control-allow-headers'), 'authorization,content-type,mcp-method')

    const client = mcpClient({ url: at, client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
    assert.deepEqual((await client.listTools()).map((tool) => tool.name), ['bash', 'about', 'cli', 'chatgpt', 'browser'])
    const about = await client.callTool({ name: 'about' }, {})
    assert.equal(about.structuredContent.path, folder)
    const ran = await client.callTool({ name: 'bash' }, { command: 'cat /workspace/site/index.html' })
    assert.equal(ran.structuredContent.stdout, '<h1>Hi</h1>')
  })
})

// Claude Code (D235): the user's own, with their Claude plan, answers Jean's Anthropic requests here.
describe('Claude Code through the bridge (D235)', { skip: process.platform === 'win32' }, () => {
  /** @type {typeof import('../app/core/llm.js')} */
  let llm
  /** @type {Awaited<ReturnType<typeof bridge>>} */
  let work
  /** @type {import('node:http').Server} */
  let server
  /** @type {import('../app/core/types.js').BrainConfig} */
  let brain
  /** @type {string} */
  let folder
  // Claude Code's own folder, which holds its settings: this test's, not the user's.
  const config = process.env.CLAUDE_CONFIG_DIR

  before(async () => {
    llm = await import('../app/core/llm.js')
    folder = await realpath(await mkdtemp(join(tmpdir(), 'bridge-claude-')))
    process.env.CLAUDE_CONFIG_DIR = folder
    server = createServer((req, res) => work.handle(req, res))
    await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
    const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
    work = await bridge({ folder, origins: [JEAN], key: KEY, port, claude: [process.execPath, new URL('./fixtures/claude.js', import.meta.url).pathname] })
    brain = { id: 'b', provider: 'claudecode', api: 'anthropic', baseURL: `http://127.0.0.1:${port}/v1`, model: 'opus' }
  })
  after(async () => {
    server.close()
    await work.close()
    await rm(folder, { recursive: true, force: true })
    if (config === undefined) delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR = config
  })

  /** One step, as Jean's loop reads it. @param {any[]} messages @param {any[]} [tools] */
  async function step(messages, tools = []) {
    let text = ''
    /** @type {any} */
    let done
    /** @type {any[]} */
    const calls = []
    for await (const event of llm.streamChat({ brain, apiKey: KEY, system: 'You are Jean, briefly.', messages, tools })) {
      if (event.type === 'text') text += event.delta
      if (event.type === 'tool_call') calls.push(event.call)
      if (event.type === 'done') done = event
    }
    return { text, calls, done }
  }

  test('it lists Claude Code’s versions, its default first, or its names when it is too old to, and says whether Claude Code is here and signed in', async () => {
    process.env.CLAUDE_OLD = '1'
    try {
      assert.deepEqual((await llm.listModels({ brain, apiKey: KEY })).map((model) => model.id), ['opus', 'sonnet', 'haiku'])
    } finally {
      delete process.env.CLAUDE_OLD
    }
    assert.deepEqual((await llm.listModels({ brain, apiKey: KEY })).map((model) => [model.id, model.name]),
      [['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-opus-4-8', 'Opus 4.8']])
    await assert.rejects(llm.listModels({ brain, apiKey: 'nope' }), { code: 'auth' })
    const client = mcpClient({ url: brain.baseURL.replace('/v1', '/'), client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
    const about = (await client.callTool({ name: 'about' }, { claude: true })).structuredContent
    assert.deepEqual([about.version, about.claude], ['7', true])
    // How it reaches Claude, for what may read Google's services' data (D440), with no address of the user's own in the way,
    // which whatever runs these tests may have.
    const own = { ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL, ANTHROPIC_AUTH_TOKEN: process.env.ANTHROPIC_AUTH_TOKEN }
    delete process.env.ANTHROPIC_BASE_URL
    delete process.env.ANTHROPIC_AUTH_TOKEN
    try {
      assert.deepEqual((await client.callTool({ name: 'about' }, { claude: true })).structuredContent.claudeTerms, { provider: 'firstParty', method: 'claude.ai', plan: 'max', gateway: false })
      process.env.CLAUDE_PLAN = 'team'
      assert.equal((await client.callTool({ name: 'about' }, { claude: true })).structuredContent.claudeTerms.plan, 'team')
    } finally {
      delete process.env.CLAUDE_PLAN
      for (const [name, value] of Object.entries(own)) if (value !== undefined) process.env[name] = value
    }
    process.env.CLAUDE_SIGNED_OUT = '1'
    try {
      assert.equal((await client.callTool({ name: 'about' }, { claude: true })).structuredContent.claude, false)
    } finally {
      delete process.env.CLAUDE_SIGNED_OUT
    }
    // Warming the cache ahead is Claude Code's own matter.
    assert.equal(await llm.warmCache({ brain, apiKey: KEY, system: 'x'.repeat(4000), messages: [{ role: 'user', content: 'hi' }] }), null)
  })

  test('a conversation goes on in one Claude Code; another history is told to a new one', async () => {
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'hello' }]
    const first = await step(messages)
    assert.equal(first.text, 'Heard (opus, You are Jean): hello')
    assert.equal(first.done.stopReason, 'end')
    messages.push(first.done.message, { role: 'user', content: 'and again' })
    // Only the new message reaches it: the rest it heard already.
    assert.equal((await step(messages)).text, 'Heard (opus, You are Jean): and again')
    // Gone back to the first request (D188), or another brain's turns: told in one.
    const other = await step([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello!' }, { role: 'system', content: 'A note' }, { role: 'user', content: 'what now?' }])
    assert.equal(other.text, 'Heard (opus, You are Jean): <earlier-conversation>\nUser: hi\n\nAssistant: Hello!\n</earlier-conversation>\n<system-note>\nA note\n</system-note>\nwhat now?')
  })

  test('Claude Code is asked for the words of what it thinks; one too old to know how answers all the same', async () => {
    const thoughts = async () => {
      let [text, thinking] = ['', '']
      for await (const event of llm.streamChat({ brain, apiKey: KEY, system: 'You are Jean, briefly.', messages: [{ role: 'user', content: 'think it over' }] })) {
        if (event.type === 'text') text += event.delta
        if (event.type === 'thinking') thinking += event.delta
      }
      return { text, thinking }
    }
    assert.deepEqual(await thoughts(), { text: 'Thought it over', thinking: 'Weighing it.' })
    process.env.CLAUDE_OLD = '1'
    try {
      assert.deepEqual(await thoughts(), { text: 'Thought it over', thinking: '' })
    } finally {
      delete process.env.CLAUDE_OLD
    }
  })

  test('Claude Code thinks as much as Jean asks (D414): another level starts it afresh, the earlier turns told; one too old to take it thinks as it likes', async () => {
    const versioned = { ...brain, model: 'claude-opus-5-5' }
    const ask = async (/** @type {any[]} */ messages, /** @type {import('../app/core/types.js').Effort} */ effort) => {
      let text = ''
      for await (const event of llm.streamChat({ brain: versioned, apiKey: KEY, system: 'You are Jean, briefly.', messages, effort })) if (event.type === 'text') text += event.delta
      return text
    }
    const first = [{ role: 'user', content: 'how hard?' }]
    assert.equal(await ask(first, 'low'), 'Thinking low, message 1')
    const again = [...first, { role: 'assistant', content: 'Thinking low, message 1' }, { role: 'user', content: 'how hard?' }]
    assert.equal(await ask(again, 'low'), 'Thinking low, message 2', 'the same level goes on in its process')
    assert.equal(await ask(again, 'high'), 'Thinking high, message 1', 'another starts one afresh')
    process.env.CLAUDE_OLD = '1'
    try {
      assert.equal(await ask([{ role: 'user', content: 'and now, how hard?' }], 'medium'), 'Thinking as it likes, message 1')
    } finally {
      delete process.env.CLAUDE_OLD
    }
  })

  test('Claude Code calls Jean’s tools: the step ends with the call, and the next request brings its result', async () => {
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    assert.deepEqual(asked.calls, [{ id: asked.calls[0]?.id, name: 'weather', args: { city: 'Lyon' } }])
    assert.equal(asked.done.stopReason, 'tool_use')
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'Sunny, 21°C' })
    assert.equal((await step(messages, [weather])).text, 'In Lyon: Sunny, 21°C')
  })

  test('what the user sent while a call ran (D365) is their next message, which Claude Code reads within its turn, apart from the result', async () => {
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'Sunny, 21°C' }, { role: 'user', content: 'In Celsius' })
    assert.equal((await step(messages, [weather])).text, 'In Lyon: Sunny, 21°C, then heard: In Celsius')
  })

  test('a plan’s limit is the brain’s limit', async () => {
    await assert.rejects(step([{ role: 'user', content: 'over the limit' }]), { code: 'rate_limit', message: /hit your limit/ })
  })

  test('beyond eight conversations, the least recently used idle one ends: the one used last and one in a step keep theirs', async () => {
    /** @type {any[]} */
    const first = [{ role: 'user', content: 'first' }]
    first.push((await step(first)).done.message, { role: 'user', content: 'first, again' })
    // A step under way until the file it made is gone.
    const held = join(folder, 'held')
    const holding = step([{ role: 'user', content: `hold ${held}` }])
    while (!existsSync(held)) await new Promise((wait) => setTimeout(wait, 10))
    /** @type {any[][]} */
    const others = []
    for (let i = 0; i < 8; i++) {
      if (i === 6) first.push((await step(first)).done.message, { role: 'user', content: 'and on' })
      others.push([{ role: 'user', content: `other ${i}` }])
      others[i].push((await step(others[i])).done.message, { role: 'user', content: 'again' })
    }
    assert.equal((await step(first)).text, 'Heard (opus, You are Jean): and on')
    await rm(held)
    assert.equal((await holding).text, 'Held')
    assert.match((await step(others[0])).text, /^Heard \(opus, You are Jean\): <earlier-conversation>/)
  })

  test('a gateway in Claude Code’s settings is reached, through their environment and key helpers, the rest left out', async () => {
    const settings = { env: { ANTHROPIC_BASE_URL: 'https://gateway.example', ANTHROPIC_AUTH_TOKEN: 't0ken' }, apiKeyHelper: '~/bin/key', hooks: { Stop: [] }, model: 'haiku' }
    await writeFile(join(folder, 'settings.json'), JSON.stringify(settings))
    // The bridge's own environment wins, as it does in Claude Code: the one these tests run in has none.
    const own = { ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL, ANTHROPIC_AUTH_TOKEN: process.env.ANTHROPIC_AUTH_TOKEN }
    delete process.env.ANTHROPIC_BASE_URL
    delete process.env.ANTHROPIC_AUTH_TOKEN
    try {
      assert.equal((await step([{ role: 'user', content: 'Which gateway?' }])).text, 'https://gateway.example {"apiKeyHelper":"~/bin/key"}')
      // Claude Code says it isn't signed in when a gateway's token is all it has, which it sends as it is.
      process.env.CLAUDE_SIGNED_OUT = '1'
      const client = mcpClient({ url: brain.baseURL.replace('/v1', '/'), client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
      const about = (await client.callTool({ name: 'about' }, { claude: true })).structuredContent
      assert.equal(about.claude, true)
      // Whatever plan it says, the gateway's service is nobody's here to vouch for (D440).
      assert.equal(about.claudeTerms.gateway, true)
    } finally {
      delete process.env.CLAUDE_SIGNED_OUT
      for (const [name, value] of Object.entries(own)) if (value !== undefined) process.env[name] = value
      await rm(join(folder, 'settings.json'))
    }
  })
})

// Copilot (D262): the user's own Copilot CLI, with their Copilot plan, answers Jean's Anthropic requests here, over ACP.
describe('Copilot through the bridge (D262)', { skip: process.platform === 'win32' }, () => {
  /** @type {typeof import('../app/core/llm.js')} */
  let llm
  /** @type {Awaited<ReturnType<typeof bridge>>} */
  let work
  /** @type {import('node:http').Server} */
  let server
  /** @type {import('../app/core/types.js').BrainConfig} */
  let brain
  /** @type {string} */
  let folder
  const copilot = [process.execPath, new URL('./fixtures/copilot.js', import.meta.url).pathname]

  before(async () => {
    llm = await import('../app/core/llm.js')
    folder = await realpath(await mkdtemp(join(tmpdir(), 'bridge-copilot-')))
    server = createServer((req, res) => work.handle(req, res))
    await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
    const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
    work = await bridge({ folder, origins: [JEAN], key: KEY, port, copilot })
    brain = { id: 'b', provider: 'copilot', api: 'anthropic', baseURL: `http://127.0.0.1:${port}/copilot/v1`, model: 'gpt-5-mini' }
  })
  after(async () => {
    server.close()
    await work.close()
    await rm(folder, { recursive: true, force: true })
  })

  /** One step, as Jean's loop reads it. @param {any[]} messages @param {any[]} [tools] */
  async function step(messages, tools = []) {
    let [text, thinking] = ['', '']
    /** @type {any} */
    let done
    /** @type {any[]} */
    const calls = []
    for await (const event of llm.streamChat({ brain, apiKey: KEY, system: 'You are Jean, briefly.', messages, tools })) {
      if (event.type === 'text') text += event.delta
      if (event.type === 'thinking') thinking += event.delta
      if (event.type === 'tool_call') calls.push(event.call)
      if (event.type === 'done') done = event
    }
    return { text, thinking, calls, done }
  }

  test('it says whether Copilot is here and signed in, and lists its models but its own Auto', async () => {
    const client = mcpClient({ url: brain.baseURL.replace('/copilot/v1', '/'), client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
    process.env.COPILOT_SIGNED_OUT = '1'
    try {
      assert.equal((await client.callTool({ name: 'about' }, { copilot: true })).structuredContent.copilot, false)
      await assert.rejects(llm.listModels({ brain, apiKey: KEY }), { code: 'auth' })
    } finally {
      delete process.env.COPILOT_SIGNED_OUT
    }
    assert.equal((await client.callTool({ name: 'about' }, { copilot: true })).structuredContent.copilot, true)
    assert.deepEqual((await llm.listModels({ brain, apiKey: KEY })).map((model) => model.id), ['gpt-5-mini', 'claude-sonnet-5.5'])
    // Not on this computer at all.
    /** @type {Awaited<ReturnType<typeof bridge>>} */
    let elsewhere
    const there = createServer((req, res) => elsewhere.handle(req, res))
    await new Promise((ready) => there.listen(0, '127.0.0.1', () => ready(undefined)))
    const port = /** @type {import('node:net').AddressInfo} */ (there.address()).port
    elsewhere = await bridge({ folder, origins: [JEAN], key: KEY, port, copilot: [join(folder, 'no-copilot')] })
    const asked = mcpClient({ url: `http://127.0.0.1:${port}/`, client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
    assert.equal((await asked.callTool({ name: 'about' }, { copilot: true })).structuredContent.copilot, null)
    there.close()
    await elsewhere.close()
  })

  test('a conversation goes on in one Copilot, with Jean’s prompt and only Jean’s tools; another history is told to a new one', async () => {
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'hello' }]
    const first = await step(messages, [weather])
    // Copilot's notice of the tools it left out is not an answer.
    assert.equal(first.text, 'Heard (gpt-5-mini, You are Jean, jean-weather): hello')
    assert.deepEqual([first.done.stopReason, first.done.usage], ['end', { inputTokens: 10, outputTokens: 5 }])
    messages.push(first.done.message, { role: 'user', content: '/usage, said again' })
    // Only the new message reaches it, never as one of Copilot's commands.
    assert.equal((await step(messages, [weather])).text, 'Heard (gpt-5-mini, You are Jean, jean-weather): ​/usage, said again')
    const other = await step([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello!' }, { role: 'user', content: 'what now?' }])
    assert.equal(other.text, 'Heard (gpt-5-mini, You are Jean, jean-): <earlier-conversation>\nUser: hi\n\nAssistant: Hello!\n</earlier-conversation>\nwhat now?')
  })

  test('Copilot calls Jean’s tools: the step ends with the call it announced, and the next request brings its result', async () => {
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    assert.deepEqual(asked.calls, [{ id: asked.calls[0]?.id, name: 'weather', args: { city: 'Lyon' } }])
    assert.match(asked.calls[0].id, /^call_/)
    assert.deepEqual([asked.thinking, asked.done.stopReason], ['Lyon, then.', 'tool_use'])
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'Sunny, 21°C' })
    const answered = await step(messages, [weather])
    assert.equal(answered.text, 'In Lyon: Sunny, 21°C')
    assert.deepEqual(answered.done.usage, { inputTokens: 30, outputTokens: 5, cacheReadTokens: 10 })
  })

  test('what the user sent while a call ran (D365) is their next message: once the call has its result, Copilot ends that turn and answers it', async () => {
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'The user declined this action.', isError: true },
      { role: 'user', content: 'Actually, leave out Training' })
    const answered = await step(messages, [weather])
    // The result reached the call alone; what the turn it ended said is gone.
    assert.equal(answered.text, 'Heard (gpt-5-mini, You are Jean, jean-weather), after The user declined this action. (an error): Actually, leave out Training')
    assert.equal(answered.done.stopReason, 'end')
  })

  test('a plan’s limit is the brain’s limit', async () => {
    await assert.rejects(step([{ role: 'user', content: 'over the limit' }]), { code: 'rate_limit', message: /premium request quota/ })
  })

  test('Copilot thinks as much as Jean asks, its session’s Reasoning Effort, whichever model it runs (D414)', async () => {
    const ask = async (/** @type {import('../app/core/types.js').Effort | undefined} */ effort) => {
      let text = ''
      for await (const event of llm.streamChat({ brain, apiKey: KEY, system: 'You are Jean, briefly.', messages: [{ role: 'user', content: 'how hard?' }], effort })) if (event.type === 'text') text += event.delta
      return text
    }
    assert.equal(await ask('high'), 'Thinking high', 'Copilot’s notice of the tools it left out, before, is no answer')
    assert.equal(await ask(undefined), 'Thinking medium', 'asked none, its own')
  })

  test('beyond eight conversations, one whose call waits for Jean’s result keeps its Copilot', async () => {
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    for (let i = 0; i < 8; i++) await step([{ role: 'user', content: `other ${i}` }])
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'Sunny, 21°C' })
    assert.equal((await step(messages, [weather])).text, 'In Lyon: Sunny, 21°C')
  })
})

// Antigravity (D756): the user's own Antigravity CLI, with their Gemini plan, answers Jean's Anthropic requests here, over ACP,
// as a custom agent of a folder of its own that has none of Antigravity's tools; any action of its own it asks to take is refused.
describe('a Gemini plan through Antigravity and the bridge (D756)', { skip: process.platform === 'win32' }, () => {
  /** @type {typeof import('../app/core/llm.js')} */
  let llm
  /** @type {Awaited<ReturnType<typeof bridge>>} */
  let work
  /** @type {import('node:http').Server} */
  let server
  /** @type {import('../app/core/types.js').BrainConfig} */
  let brain
  /** @type {string} */
  let folder
  const antigravity = [process.execPath, new URL('./fixtures/antigravity.js', import.meta.url).pathname]
  const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }

  before(async () => {
    llm = await import('../app/core/llm.js')
    folder = await realpath(await mkdtemp(join(tmpdir(), 'bridge-antigravity-')))
    server = createServer((req, res) => work.handle(req, res))
    await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
    const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
    work = await bridge({ folder, origins: [JEAN], key: KEY, port, antigravity })
    brain = { id: 'g', provider: 'antigravity', api: 'anthropic', baseURL: `http://127.0.0.1:${port}/antigravity/v1`, model: 'gemini-3.1-pro' }
  })
  after(async () => {
    server.close()
    await work.close()
    await rm(folder, { recursive: true, force: true })
  })

  /** One step, as Jean's loop reads it. @param {any[]} messages @param {any[]} [tools] @param {import('../app/core/types.js').BrainConfig} [asked] */
  async function step(messages, tools = [], asked = brain) {
    let [text, thinking] = ['', '']
    /** @type {any} */
    let done
    /** @type {any[]} */
    const calls = []
    for await (const event of llm.streamChat({ brain: asked, apiKey: KEY, system: 'You are Jean, briefly.', messages, tools })) {
      if (event.type === 'text') text += event.delta
      if (event.type === 'thinking') thinking += event.delta
      if (event.type === 'tool_call') calls.push(event.call)
      if (event.type === 'done') done = event
    }
    return { text, thinking, calls, done }
  }

  test('it says whether Antigravity is here and signed in, and lists its models, the one it has chosen first', async () => {
    const client = mcpClient({ url: brain.baseURL.replace('/antigravity/v1', '/'), client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
    process.env.ANTIGRAVITY_SIGNED_OUT = join(folder, 'signed-out')
    await writeFile(process.env.ANTIGRAVITY_SIGNED_OUT, '')
    try {
      assert.equal((await client.callTool({ name: 'about' }, { antigravity: true })).structuredContent.antigravity, false)
      await assert.rejects(llm.listModels({ brain, apiKey: KEY }), { code: 'auth' })
    } finally {
      delete process.env.ANTIGRAVITY_SIGNED_OUT
    }
    assert.equal((await client.callTool({ name: 'about' }, { antigravity: true })).structuredContent.antigravity, true)
    assert.deepEqual((await llm.listModels({ brain, apiKey: KEY })).map((model) => model.id), ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro'])
    // Not on this computer at all.
    /** @type {Awaited<ReturnType<typeof bridge>>} */
    let elsewhere
    const there = createServer((req, res) => elsewhere.handle(req, res))
    await new Promise((ready) => there.listen(0, '127.0.0.1', () => ready(undefined)))
    const port = /** @type {import('node:net').AddressInfo} */ (there.address()).port
    elsewhere = await bridge({ folder, origins: [JEAN], key: KEY, port, antigravity: [join(folder, 'no-agy')] })
    const asked = mcpClient({ url: `http://127.0.0.1:${port}/`, client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
    assert.equal((await asked.callTool({ name: 'about' }, { antigravity: true })).structuredContent.antigravity, null)
    there.close()
    await elsewhere.close()
  })

  test('a conversation goes on in one Antigravity, as an agent with Jean’s prompt, on the version chosen and no tools of its own; another history is told to a new one', async () => {
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'hello' }]
    const first = await step(messages, [weather])
    assert.equal(first.text, 'Heard (gemini-3.1-pro, You are Jean, jean, no tools): hello')
    assert.deepEqual([first.done.stopReason, first.done.usage], ['end', { inputTokens: 10, outputTokens: 5 }])
    messages.push(first.done.message, { role: 'user', content: '/usage, said again' })
    // Only the new message reaches it, never as one of Antigravity's commands.
    assert.equal((await step(messages, [weather])).text, 'Heard (gemini-3.1-pro, You are Jean, jean, no tools): ​/usage, said again')
    const other = await step([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello!' }, { role: 'user', content: 'what now?' }])
    assert.equal(other.text, 'Heard (gemini-3.1-pro, You are Jean, jean, no tools): <earlier-conversation>\nUser: hi\n\nAssistant: Hello!\n</earlier-conversation>\nwhat now?')
  })

  test('Antigravity calls Jean’s tools, never its own: the step ends with the call it announced, and the next request brings its result', async () => {
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    assert.deepEqual(asked.calls, [{ id: asked.calls[0]?.id, name: 'weather', args: { city: 'Lyon' } }])
    assert.match(asked.calls[0].id, /^call_/)
    assert.deepEqual([asked.thinking, asked.done.stopReason], ['Lyon, then.', 'tool_use'])
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'Sunny, 21°C' })
    const answered = await step(messages, [weather])
    assert.equal(answered.text, 'In Lyon: Sunny, 21°C, its own command refused')
    assert.deepEqual(answered.done.usage, { inputTokens: 30, outputTokens: 5, cacheReadTokens: 10 })
  })

  test('what the user sent while a call ran (D365) is their next message: once the call has its result, the turn is cancelled and Antigravity answers it, never taking it into that turn', async () => {
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather in Lyon?' }]
    const asked = await step(messages, [weather])
    messages.push(asked.done.message, { role: 'tool', toolCallId: asked.calls[0].id, name: 'weather', content: 'The user declined this action.', isError: true },
      { role: 'user', content: 'Actually, leave out Training' })
    const answered = await step(messages, [weather])
    assert.equal(answered.text, 'Heard (gemini-3.1-pro, You are Jean, jean, no tools), after The user declined this action. (an error): Actually, leave out Training')
    assert.equal(answered.done.stopReason, 'end')
  })

  test('a plan’s limit is the brain’s limit, and a version Antigravity doesn’t offer says so', async () => {
    await assert.rejects(step([{ role: 'user', content: 'over the limit' }]), { code: 'rate_limit', message: /weekly limit/ })
    // Said where the answer goes, as Antigravity 1.5.16 says it: a limit all the same, never the brain's words.
    await assert.rejects(step([{ role: 'user', content: 'past my quota' }]), { code: 'rate_limit', message: /Individual quota reached/ })
    await assert.rejects(step([{ role: 'user', content: 'hello' }], [], { ...brain, model: 'gemini-9' }), { message: /Unknown model: gemini-9/ })
  })

  test('Antigravity thinks as much as Jean asks, its session’s Thinking Level, whichever model; a level it doesn’t offer leaves it its own (D414)', async () => {
    const ask = async (/** @type {import('../app/core/types.js').Effort} */ effort, model = 'gemini-3.8-flash') => {
      let text = ''
      for await (const event of llm.streamChat({ brain: { ...brain, model }, apiKey: KEY, system: 'You are Jean, briefly.', messages: [{ role: 'user', content: 'how hard?' }], effort })) if (event.type === 'text') text += event.delta
      return text
    }
    assert.equal(await ask('low'), 'Thinking low')
    assert.equal(await ask('high', 'gemini-3.5-flash-lite'), 'Thinking medium', 'one it lacks: its own')
  })
})

// What Connect does for a plan's CLI that isn't ready (D767, D768): it is installed by its maker's installer, which Jean names, as a
// terminal would run it, then found where it went; signed out, it signs in by its maker's own sign-in in the person's browser,
// played by each fixture (Claude Code's `auth login`, Copilot's `login`, Antigravity's `authenticate` over ACP), which removes
// its signed-out mark as the browser's sign-in leaves the CLI's credentials.
describe('a plan’s CLI installed and signed in from Jean (D767, D768)', { skip: process.platform === 'win32' }, () => {
  for (const name of ['claude', 'copilot', 'antigravity']) {
    test(`${name}, not on this computer, is installed by the installer Jean names, then signs in by its maker’s own sign-in; one the person left says so`, async () => {
      const home = await realpath(await mkdtemp(join(tmpdir(), `bridge-${name}-`)))
      const program = join(home, '.local', 'bin', name)
      const [marker, out, declined] = [join(home, 'signed-out'), `${name.toUpperCase()}_SIGNED_OUT`, `${name.toUpperCase()}_DECLINED`]
      /** The maker's installer, played: the program where it puts it; and one that fails as it does on a computer it doesn't support. @type {Record<string, string>} */
      const scripts = {
        '/install.sh': `mkdir -p '${dirname(program)}' && printf '#!/bin/sh\\nexec "%s" "%s" "$@"\\n' '${process.execPath}' '${new URL(`./fixtures/${name}.js`, import.meta.url).pathname}' > '${program}' && chmod +x '${program}'\n`,
        '/unsupported.sh': 'echo "Fatal: Unsupported architecture: z80." >&2\nexit 1\n',
      }
      const site = createServer((req, res) => res.writeHead(scripts[req.url ?? ''] ? 200 : 404).end(scripts[req.url ?? ''] ?? ''))
      await new Promise((ready) => site.listen(0, '127.0.0.1', () => ready(undefined)))
      const from = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}`
      /** @type {Awaited<ReturnType<typeof bridge>>} */
      let work
      const server = createServer((req, res) => work.handle(req, res))
      await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
      const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
      work = await bridge({ folder: home, origins: [JEAN], key: KEY, port, [name]: [program] })
      const asked = mcpClient({ url: `http://127.0.0.1:${port}/`, client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
      const here = async () => (await asked.callTool({ name: 'about' }, { [name]: true })).structuredContent[name]
      try {
        assert.equal(await here(), null)
        assert.equal((await asked.callTool({ name: 'cli' }, { name: 'codex', install: true, url: `${from}/install.sh` })).isError, true)
        assert.equal((await asked.callTool({ name: 'cli' }, { name, install: true })).isError, true)
        const failed = await asked.callTool({ name: 'cli' }, { name, install: true, url: `${from}/unsupported.sh` })
        assert.equal(failed.isError, true)
        assert.match(failed.content[0].text, /Unsupported architecture: z80/)
        await writeFile(marker, '')
        process.env[out] = marker
        assert.deepEqual((await asked.callTool({ name: 'cli' }, { name, install: true, url: `${from}/install.sh` })).structuredContent, { installed: true })
        assert.equal(await here(), false)
        process.env[declined] = '1'
        const left = await asked.callTool({ name: 'cli' }, { name })
        assert.equal(left.isError, true)
        assert.match(left.content[0].text, /cancelled|denied/)
        assert.equal(await here(), false)
        delete process.env[declined]
        assert.deepEqual((await asked.callTool({ name: 'cli' }, { name })).structuredContent, { signedIn: true })
        assert.equal(existsSync(marker), false)
        assert.equal(await here(), true)
      } finally {
        delete process.env[out]
        delete process.env[declined]
        server.close()
        site.close()
        await work.close()
        await rm(home, { recursive: true, force: true })
      }
    })
  }
})

describe('what the bridge makes of an ACP CLI (D756)', () => {
  test('a call is Jean’s when its title names one of Jean’s tools and its kind is none of the CLI’s own work', () => {
    const tools = [{ name: 'weather' }, { name: 'find_tools' }]
    // Antigravity 1.5.16 titles a call to an MCP server's tool `Run mcp_<server>_<tool>`.
    for (const title of ['jean-weather', 'jean/weather', 'mcp(jean/weather)', 'weather', 'jean: find_tools', 'Run mcp_jean_weather', 'Run mcp_jean_find_tools']) assert.ok(jeans({ title, kind: 'other' }, tools), title)
    assert.ok(jeans({ title: 'jean/weather' }, tools))
    for (const call of [{ title: 'Run weather', kind: 'execute' }, { title: 'jean/weather', kind: 'fetch' }, { title: 'jean/weather_now', kind: 'other' }, { title: 'jean/find', kind: 'other' },
      { title: 'Run mcp_jean_weather_now', kind: 'other' }, { title: 'Run run_weather', kind: 'other' }, { title: 'Run mcp_other_weather', kind: 'other' }, { kind: 'other' }, null]) {
      assert.equal(jeans(call, tools), false, JSON.stringify(call))
    }
  })

  test('its models come from the configuration option for them, in groups or not, or its older list, never its own Auto', () => {
    const configOptions = [{ id: 'mode', category: 'mode', options: [{ value: 'plan', name: 'Plan' }] },
      { id: 'model', category: 'model', currentValue: 'b', options: [{ group: 'g', name: 'G', options: [{ value: 'a', name: 'A' }, { value: 'auto', name: 'Auto' }] }, { value: 'b', name: 'B' }] }]
    assert.deepEqual(modelsOf({ configOptions }), [{ id: 'a', display_name: 'A' }, { id: 'b', display_name: 'B' }])
    assert.deepEqual(modelsOf({ configOptions }, true).map((model) => model.id), ['b', 'a'])
    assert.deepEqual(modelsOf({ models: { currentModelId: 'y', availableModels: [{ modelId: 'x' }, { modelId: 'y', name: 'Y' }] } }, true), [{ id: 'y', display_name: 'Y' }, { id: 'x', display_name: 'x' }])
    assert.deepEqual(modelsOf({}), [])
    // Claude Code's initialize: each name at its version, once, its default's place kept; a default it can't resolve is no version.
    assert.deepEqual(versionsOf([{ value: 'default', resolvedModel: 'm-2', displayName: 'Default (recommended)' }, { value: 'big', resolvedModel: 'm-2', displayName: 'Big 2' }, { value: 'small' }, { value: 'm-1', resolvedModel: 'm-1' }]),
      [{ id: 'm-2', display_name: 'Big 2' }, { id: 'small', display_name: 'small' }, { id: 'm-1', display_name: 'm-1' }])
    assert.deepEqual(versionsOf([{ value: 'default', displayName: 'Default' }]), [])
    assert.deepEqual(versionsOf(undefined), [])
  })
})

// ChatGPT (D262): Jean signs in to ChatGPT as itself through the bridge, which keeps the tokens and turns
// Jean's Chat Completions into the Responses a plan answers; here against a stand-in for OpenAI.
describe('a ChatGPT plan through the bridge (D262)', { skip: process.platform === 'win32' }, () => {
  /** @type {typeof import('../app/core/llm.js')} */
  let llm
  /** @type {Awaited<ReturnType<typeof bridge>>} */
  let work
  /** @type {import('node:http').Server} */
  let server
  /** @type {import('node:http').Server} */
  let openai
  /** @type {import('../app/core/types.js').BrainConfig} */
  let brain
  /** @type {string} */
  let home
  let issuer = ''
  /** What the stand-in was asked. @type {{ authorize: URLSearchParams[], tokens: URLSearchParams[], revoked: URLSearchParams[], responses: { auth: string, body: any }[] }} */
  const seen = { authorize: [], tokens: [], revoked: [], responses: [] }
  let deny = false
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }
  /** @param {object} claims */
  const idToken = (claims) => {
    const encode = (/** @type {object} */ part) => Buffer.from(JSON.stringify(part)).toString('base64url')
    const signed = `${encode({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${encode(claims)}`
    return `${signed}.${sign('RSA-SHA256', Buffer.from(signed), keys.privateKey).toString('base64url')}`
  }
  /** Where the browser goes, followed as it would, to the address that isn't a redirect. @param {string} url */
  const follow = async (url) => {
    for (let at = url; ;) {
      const res = await fetch(at, { redirect: 'manual' })
      if (res.status !== 302) return { status: res.status, at }
      at = new URL(String(res.headers.get('location')), at).href
      if (at.startsWith(JEAN)) return { status: 302, at }
    }
  }

  before(async () => {
    llm = await import('../app/core/llm.js')
    home = await mkdtemp(join(tmpdir(), 'bridge-chatgpt-'))
    openai = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', issuer)
      let body = ''
      for await (const chunk of req) body += chunk
      const json = (/** @type {object} */ data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
      if (url.pathname === '/.well-known/openid-configuration') return json({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`, revocation_endpoint: `${issuer}/revoke` })
      if (url.pathname === '/jwks') return json({ keys: [jwk] })
      if (url.pathname === '/authorize') {
        const query = url.searchParams
        seen.authorize.push(query)
        const back = new URL(String(query.get('redirect_uri')))
        back.search = new URLSearchParams(deny ? { error: 'access_denied', state: String(query.get('state')) }
          : { code: 'c1', state: String(query.get('state')), scope: String(query.get('scope')), ...(query.get('client_id') === 'dynamic_agent_client' && { client_id: 'oaiapp_1' }) }).toString()
        return res.writeHead(302, { location: back.href }).end()
      }
      if (url.pathname === '/token') {
        const form = new URLSearchParams(body)
        seen.tokens.push(form)
        if (form.get('grant_type') === 'refresh_token') return json({ access_token: 'a2', refresh_token: 'r2', expires_in: 3600, scope: 'chatgpt.tokens.use.direct openid' })
        const asked = /** @type {URLSearchParams} */ (seen.authorize.at(-1))
        if (createHash('sha256').update(String(form.get('code_verifier'))).digest('base64url') !== asked.get('code_challenge')) return json({ error: 'invalid_grant' }, 400)
        return json({
          access_token: 'a1', refresh_token: 'r1', expires_in: 3600, token_type: 'Bearer', scope: String(asked.get('scope')),
          id_token: idToken({ iss: issuer, aud: form.get('client_id'), sub: 'user-1', email: 'user@example.com', nonce: asked.get('nonce'), exp: Math.floor(Date.now() / 1000) + 3600 }),
        })
      }
      if (url.pathname === '/revoke') {
        seen.revoked.push(new URLSearchParams(body))
        return res.writeHead(200).end()
      }
      if (url.pathname === '/v1/models') return json({ models: [{ slug: 'gpt-6-sol', display_name: 'GPT-6 Sol', visibility: 'list' }, { slug: 'gpt-old', display_name: 'Old', visibility: 'hide' }] })
      if (url.pathname === '/v1/responses') {
        const asked = JSON.parse(body)
        seen.responses.push({ auth: String(req.headers.authorization), body: asked })
        const said = JSON.stringify(asked.input)
        if (/unverified/.test(said) && asked.reasoning) return json({ error: { message: 'Your organization must be verified to generate reasoning summaries.' } }, 400)
        const events = /limit/.test(said) ? [{ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'Usage limit reached' } } }]
          : /weather/.test(said) && !/function_call_output/.test(said) ? [
            { type: 'response.output_item.added', output_index: 0, item: { type: 'function_call', call_id: 'call_1', namespace: 'jean', name: 'weather', arguments: '' } },
            { type: 'response.function_call_arguments.delta', output_index: 0, delta: '{"city":' },
            { type: 'response.function_call_arguments.delta', output_index: 0, delta: '"Lyon"}' },
            { type: 'response.completed', response: { usage: { input_tokens: 20, output_tokens: 4, input_tokens_details: { cached_tokens: 0 } } } },
          ] : [
            ...(asked.reasoning?.summary ? [
              { type: 'response.reasoning_summary_part.added', summary_index: 0 },
              { type: 'response.reasoning_summary_text.delta', delta: 'Easy.' },
              { type: 'response.reasoning_summary_part.added', summary_index: 1 },
              { type: 'response.reasoning_summary_text.delta', delta: 'Said.' },
            ] : []),
            { type: 'response.output_text.delta', delta: 'Hi from ' },
            { type: 'response.output_text.delta', delta: 'ChatGPT' },
            { type: 'response.completed', response: { usage: { input_tokens: 12, output_tokens: 3, input_tokens_details: { cached_tokens: 8 } } } },
          ]
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        for (const event of events) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
        return res.end()
      }
      res.writeHead(404).end()
    })
    await new Promise((ready) => openai.listen(0, '127.0.0.1', () => ready(undefined)))
    issuer = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (openai.address()).port}`
    server = createServer((req, res) => work.handle(req, res))
    await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
    const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
    work = await bridge({ folder: home, origins: [JEAN], key: KEY, port, home })
    brain = { id: 'b', provider: 'chatgpt', api: 'openai', baseURL: `http://127.0.0.1:${port}/chatgpt/v1`, model: 'gpt-6-sol' }
  })
  after(async () => {
    server.close()
    openai.close()
    await work.close()
    await rm(home, { recursive: true, force: true })
  })

  const client = () => mcpClient({ url: brain.baseURL.replace('/chatgpt/v1', '/'), client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
  const signIn = async () => String((await client().callTool({ name: 'chatgpt' }, { name: 'Jean', issuer, api: `${issuer}/v1`, back: `${JEAN}/` })).structuredContent.url)
  const planned = async () => (await client().callTool({ name: 'about' }, { chatgpt: true })).structuredContent.chatgpt

  test('Jean registers as itself the first time; the tokens stay on this computer, for the user’s eyes only; back to Jean only', async () => {
    assert.equal(await planned(), false)
    assert.deepEqual(await follow(await signIn()), { status: 302, at: `${JEAN}/?chatgpt=signed-in` })
    const asked = /** @type {URLSearchParams} */ (seen.authorize[0])
    assert.deepEqual([asked.get('client_id'), asked.get('agent_name_hint'), asked.get('resource'), asked.get('code_challenge_method')], ['dynamic_agent_client', 'Jean', `${issuer}/v1`, 'S256'])
    assert.match(String(asked.get('ext_agent_host_id')), /^urn:uuid:[\da-f-]{36}$/)
    assert.match(String(asked.get('scope')), /\bchatgpt\.tokens\.use\.direct\b/)
    assert.match(String(asked.get('redirect_uri')), /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
    assert.equal(await planned(), true)
    const kept = JSON.parse(await readFile(join(home, 'chatgpt.json'), 'utf8'))
    assert.deepEqual([kept.client, kept.sub, kept.email, kept.accessToken, kept.refreshToken], ['oaiapp_1', 'user-1', 'user@example.com', 'a1', 'r1'])
    assert.equal((await stat(join(home, 'chatgpt.json'))).mode & 0o777, 0o600)
    // A sign-in that would come back elsewhere isn't started; a callback with no sign-in under way goes nowhere.
    const elsewhere = await client().callTool({ name: 'chatgpt' }, { name: 'Jean', issuer, api: `${issuer}/v1`, back: 'https://elsewhere.example/' })
    assert.equal(elsewhere.isError, true)
    assert.equal((await fetch(`${brain.baseURL.replace('/chatgpt/v1', '/auth/callback')}?code=x&state=forged`, { redirect: 'manual' })).status, 400)
  })

  test('its models are the account’s; Jean’s Chat Completions become Responses, stored nowhere, Jean’s tools in a namespace', async () => {
    assert.deepEqual(await llm.listModels({ brain, apiKey: KEY }), [{ id: 'gpt-6-sol', name: 'GPT-6 Sol', contextLength: undefined, pricing: undefined, input: undefined, output: undefined }])
    const weather = { name: 'weather', description: 'The weather in a city', parameters: { type: 'object', properties: { city: { type: 'string' } } } }
    /** @param {any[]} messages @param {'low' | 'medium' | 'high'} [effort] */
    const step = async (messages, effort) => {
      let [text, thinking] = ['', '']
      /** @type {any} */
      let done
      for await (const event of llm.streamChat({ brain, apiKey: KEY, system: 'You are Jean.', messages, tools: [weather], maxTokens: 100, effort })) {
        if (event.type === 'text') text += event.delta
        if (event.type === 'thinking') thinking += event.delta
        if (event.type === 'done') done = event
      }
      return { text, thinking, done }
    }
    const hello = await step([{ role: 'user', content: 'hello' }])
    assert.deepEqual([hello.text, hello.thinking, hello.done.stopReason, hello.done.usage], ['Hi from ChatGPT', 'Easy.\n\nSaid.', 'end', { inputTokens: 12, outputTokens: 3, cacheReadTokens: 8 }])
    const { auth, body } = /** @type {{ auth: string, body: any }} */ (seen.responses.at(-1))
    assert.equal(auth, 'Bearer a1')
    assert.deepEqual([body.instructions, body.store, body.stream, body.max_output_tokens, body.max_tokens, body.reasoning], ['You are Jean.', false, true, undefined, undefined, { summary: 'auto' }])
    await step([{ role: 'user', content: 'quickly' }], 'low')
    assert.deepEqual(/** @type {any} */ (seen.responses.at(-1)).body.reasoning, { summary: 'auto', effort: 'low' })
    // A model or an account that refuses reasoning answers without it.
    const refused = await step([{ role: 'user', content: 'an unverified account' }], 'low')
    assert.deepEqual([refused.text, refused.thinking, /** @type {any} */ (seen.responses.at(-1)).body.reasoning], ['Hi from ChatGPT', '', undefined])
    assert.deepEqual(body.input, [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hello' }] }])
    assert.deepEqual(body.tools, [{ type: 'namespace', name: 'jean', description: 'Tools of the app the user talks to.', tools: [{ type: 'function', name: 'weather', description: weather.description, parameters: weather.parameters, strict: false }] }])
    /** @type {any[]} */
    const messages = [{ role: 'user', content: 'The weather?' }]
    const asked = await step(messages)
    assert.deepEqual([asked.done.stopReason, asked.done.message.toolCalls], ['tool_use', [{ id: 'call_1', name: 'weather', args: { city: 'Lyon' } }]])
    messages.push(asked.done.message, { role: 'tool', toolCallId: 'call_1', name: 'weather', content: 'Sunny' })
    assert.equal((await step(messages)).text, 'Hi from ChatGPT')
    assert.deepEqual(/** @type {any} */ (seen.responses.at(-1)).body.input.slice(1), [
      { type: 'function_call', call_id: 'call_1', namespace: 'jean', name: 'weather', arguments: '{"city":"Lyon"}' },
      { type: 'function_call_output', call_id: 'call_1', output: 'Sunny' },
    ])
    await assert.rejects(step([{ role: 'user', content: 'over the limit' }]), { code: 'rate_limit', message: /Usage limit reached/ })
  })

  test('its tokens are renewed shortly before they end; signing out revokes them and keeps the registration', async () => {
    const file = join(home, 'chatgpt.json')
    await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), expiresAt: Date.now() + 1000 }))
    for await (const event of llm.streamChat({ brain, apiKey: KEY, system: 'You are Jean.', messages: [{ role: 'user', content: 'hello' }] })) void event
    assert.deepEqual([seen.tokens.at(-1)?.get('grant_type'), seen.tokens.at(-1)?.get('client_id'), seen.tokens.at(-1)?.get('refresh_token')], ['refresh_token', 'oaiapp_1', 'r1'])
    assert.equal(/** @type {any} */ (seen.responses.at(-1)).auth, 'Bearer a2')
    await client().callTool({ name: 'chatgpt' }, { out: true })
    assert.deepEqual([seen.revoked[0]?.get('token'), seen.revoked[0]?.get('client_id')], ['r2', 'oaiapp_1'])
    assert.equal(await planned(), false)
    await assert.rejects(llm.listModels({ brain, apiKey: KEY }), { code: 'auth' })
    // Signing in again uses the registration, and the account it was, without asking again.
    deny = true
    assert.deepEqual(await follow(await signIn()), { status: 302, at: `${JEAN}/?chatgpt=declined` })
    const again = /** @type {URLSearchParams} */ (seen.authorize.at(-1))
    assert.deepEqual([again.get('client_id'), again.get('agent_name_hint'), again.get('login_hint'), again.get('prompt')], ['oaiapp_1', null, 'user@example.com', null])
    assert.equal(again.get('ext_agent_host_id'), seen.authorize[0]?.get('ext_agent_host_id'))
  })
})

// This computer's browser (D746): Chromium's, driven over a pipe; Playwright's own here, with no window, as on a Linux with no screen.
describe("this computer's browser through the bridge (D746)", { skip: process.platform === 'win32' || !existsSync(chromium.executablePath()) }, () => {
  /** @type {string} */
  let folder
  /** @type {Awaited<ReturnType<typeof bridge>>} */
  let work
  /** @type {import('node:http').Server} */
  let server
  /** @type {import('node:http').Server} */
  let site
  let [port, origin] = [0, '']
  /** @type {ReturnType<typeof mcpClient>} */
  let client
  const drive = async (/** @type {Record<string, unknown>} */ args) => client.callTool({ name: 'browser' }, args)

  before(async () => {
    folder = await realpath(await mkdtemp(join(tmpdir(), 'bridge-browser-')))
    site = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      if (req.url?.startsWith('/next')) return res.end(`<!doctype html><title>Next</title><h1>Sent ${new URL(req.url, 'http://x').searchParams.get('q')}</h1>`)
      res.end(`<!doctype html><title>Form</title><h1>Hello</h1><p>Some words</p>
        <form action="/next"><label for=q>Search</label><input id=q name=q value="old"><input type=password name=p aria-label="Password">
        <select aria-label="Size"><option>Small</option><option>Large</option></select><button>Go</button></form>
        <a href="/next?q=popped" target="_blank">Pop</a><button onclick="this.textContent = confirm('Sure?') ? 'Yes' : 'No'">Ask</button>`)
    })
    await new Promise((ready) => site.listen(0, '127.0.0.1', () => ready(undefined)))
    origin = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}`
    server = createServer((req, res) => work.handle(req, res))
    await new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(undefined)))
    port = /** @type {import('node:net').AddressInfo} */ (server.address()).port
    // A fresh profile waits for the system's keychain on a Mac, and Chromium in a container runs as root.
    const flags = ['--headless', '--use-mock-keychain', '--password-store=basic', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
    work = await bridge({ folder, origins: [JEAN], key: KEY, port, browser: [chromium.executablePath(), ...flags], home: join(folder, '.home') })
    client = mcpClient({ url: `http://127.0.0.1:${port}/`, client: { name: 'Jean', version: 'test' }, authorization: async () => `Bearer ${KEY}` })
  })
  after(async () => {
    server.close()
    site.close()
    await work.close()
    await rm(folder, { recursive: true, force: true })
  })

  test('a page reads as its parts: those it can act on numbered, what says nothing left out, text once', () => {
    const nodes = [
      { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Shop' }, childIds: ['2', '3', '6'] },
      { nodeId: '2', role: { value: 'heading' }, name: { value: 'Hello' }, childIds: ['7'] },
      { nodeId: '3', role: { value: 'generic' }, name: { value: '' }, childIds: ['4', '5'] },
      { nodeId: '4', role: { value: 'link' }, name: { value: 'Pricing  plans' }, backendDOMNodeId: 40, childIds: ['8'] },
      { nodeId: '5', role: { value: 'textbox' }, name: { value: 'Email' }, value: { value: 'a@b.c' }, backendDOMNodeId: 50, properties: [{ name: 'focused', value: { value: true } }, { name: 'disabled', value: { value: false } }] },
      { nodeId: '6', ignored: true, role: { value: 'none' }, childIds: ['9'] },
      { nodeId: '7', role: { value: 'StaticText' }, name: { value: 'Hello' }, childIds: ['10'] },
      { nodeId: '8', role: { value: 'StaticText' }, name: { value: 'Pricing plans' } },
      { nodeId: '9', role: { value: 'StaticText' }, name: { value: 'Made with care' } },
      { nodeId: '10', role: { value: 'InlineTextBox' }, name: { value: 'Hello' } },
    ]
    assert.deepEqual(snapshot(nodes), {
      text: 'heading "Hello"\n[40] link "Pricing plans"\n[50] textbox "Email" = "a@b.c" (focused)\nMade with care',
      parts: { 40: 'Pricing plans', 50: 'Email' },
    })
    assert.match(snapshot(nodes, 10).text, /^heading "Hello"\n… \(cut here\)$/)
  })

  test('it opens a page, reads it, types (in any script), chooses and clicks there; a field for a password is never typed in', async () => {
    assert.equal((await client.callTool({ name: 'about' }, {})).structuredContent.browser, true)
    const opened = await drive({ action: 'open', url: `${origin}/` })
    assert.deepEqual([opened.structuredContent.url, opened.structuredContent.title], [`${origin}/`, 'Form'])
    const read = (await drive({ action: 'read' })).structuredContent
    assert.match(read.text, /heading "Hello"\nSome words/)
    const ref = (/** @type {string} */ name) => Number(Object.entries(read.parts).find(([, said]) => said === name)?.[0])
    assert.match(read.text, new RegExp(`\\[${ref('Search')}\\] textbox "Search" = "old"`))
    assert.match((await drive({ action: 'type', ref: ref('Password'), name: 'Password', text: 'hunter2' })).content[0].text, /password/)
    assert.match((await drive({ action: 'click', ref: ref('Go'), name: 'Pricing' })).content[0].text, /now says "Go", not "Pricing"/)
    assert.equal((await drive({ action: 'choose', ref: ref('Size'), name: 'Size', text: 'Large' })).isError, undefined)
    assert.equal((await drive({ action: 'type', ref: ref('Search'), name: 'Search', text: 'café 東京' })).isError, undefined)
    assert.equal((await drive({ action: 'click', ref: ref('Go'), name: 'Go' })).isError, undefined)
    // Read once the page it sent to has loaded, however late it started.
    const sent = (await drive({ action: 'read' })).structuredContent
    assert.equal(sent.url, `${origin}/next?q=caf%C3%A9+%E6%9D%B1%E4%BA%AC&p=`)
    assert.match(sent.text, /heading "Sent café 東京"/)
    assert.match((await drive({ action: 'click', ref: ref('Go') })).content[0].text, /changed since it was read/)
    const back = await drive({ action: 'back' })
    assert.deepEqual([back.structuredContent.url, back.structuredContent.forward], [`${origin}/`, true])
  })

  test('a question the page asks is answered no and said; a tab it opens shows until it closes', async () => {
    await drive({ action: 'open', url: `${origin}/` })
    const read = (await drive({ action: 'read' })).structuredContent
    const ref = (/** @type {string} */ name) => Number(Object.entries(read.parts).find(([, said]) => said === name)?.[0])
    const asked = await drive({ action: 'click', ref: ref('Ask') })
    assert.deepEqual(asked.structuredContent.said, ['The page asked "Sure?", and Jean answered no.'])
    assert.match((await drive({ action: 'read' })).structuredContent.text, /button "No"/)
    await drive({ action: 'click', ref: ref('Pop') })
    // The tab shows once the browser has opened it.
    let popped = ''
    for (let tries = 0; tries < 50 && !/heading "Sent popped"/.test(popped); tries++) popped = await new Promise((r) => setTimeout(r, 200)).then(() => drive({ action: 'read' })).then((read) => read.structuredContent.text)
    assert.match(popped, /heading "Sent popped"/)
  })

  test("the pane watches it draw, with the key only, and sends it the person's own size, clicks and keys", async () => {
    assert.equal((await fetch(`http://127.0.0.1:${port}/browser/screen`)).status, 401)
    await drive({ action: 'size', width: 640, height: 480, scale: 2 })
    await drive({ action: 'open', url: `${origin}/` })
    const stop = new AbortController()
    const res = await fetch(`http://127.0.0.1:${port}/browser/screen`, { headers: { authorization: `Bearer ${KEY}` }, signal: stop.signal })
    assert.equal(res.headers.get('content-type'), 'text/event-stream')
    const reader = /** @type {ReadableStreamDefaultReader<Uint8Array>} */ (res.body?.getReader())
    let text = ''
    while (!/event: frame\ndata: [^\n]+\n\n/.test(text)) text += new TextDecoder().decode((await reader.read()).value)
    assert.match(text, new RegExp(`^event: page\ndata: \\{"url":"${origin}/","title":"Form"`))
    const frame = JSON.parse(/event: frame\ndata: ([^\n]+)/.exec(text)?.[1] ?? '{}')
    assert.deepEqual([frame.width, frame.height, Buffer.from(frame.data, 'base64').subarray(0, 2).toString('hex')], [640, 480, 'ffd8'])
    // The person tabs to the field, which selects what it holds, and types over it, a key, then what an input method made.
    await drive({ action: 'press', key: 'Tab', code: 'Tab', keyCode: 9 })
    await drive({ action: 'press', key: 'x', code: 'KeyX', keyCode: 88, text: 'x' })
    await drive({ action: 'text', text: 'ぶ' })
    assert.match((await drive({ action: 'read' })).structuredContent.text, /textbox "Search" = "xぶ" \(focused\)/)
    // A click where the person clicked: on the page's top-left corner, away from the field.
    for (const event of ['down', 'up']) await drive({ action: 'pointer', event, x: 5, y: 470 })
    assert.match((await drive({ action: 'read' })).structuredContent.text, /textbox "Search" = "xぶ"\n/)
    stop.abort()
  })
})
