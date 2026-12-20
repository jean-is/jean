// SPDX-License-Identifier: MIT
// Jean's inference gateway (inference/, D784), against Google's sign-in, Vertex AI at its global endpoint and its European
// multi-region, and Stancer, as fakes that keep what they were asked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inference, placeOf, signed } from '../inference/inference.js'

const ORIGIN = 'https://jean.is'
/** The secret Stancer gives a webhook's endpoint, in hex as its examples read it. */
const SECRET = 'a3f1c2d4e5b60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'
const FLASH = 'google/gemini-3.8-flash', HYDROGEN = 'google/gemini-4-hydrogen', CARBON = 'google/gemini-4-carbon', HAIKU = 'claude-haiku-5-5', SONNET = 'claude-sonnet-5-5'
const WORLD = 'https://aiplatform.googleapis.test/v1/projects/jean/locations/global', VERTEX = 'https://aiplatform.eu.rep.googleapis.test/v1/projects/jean/locations/eu'
const GOOGLE = 'https://oauth2.googleapis.test/token', STANCER = 'https://api.stancer.test'
const SELLER = { name: 'Warehouse SAS', lines: ['SAS au capital de 1 000 €', '66 avenue des Champs-Élysées, 75008 Paris, France', 'RCS Paris 949 551 618'], vat: 'FR00949551618' }
const token = (/** @type {string} */ c) => c.repeat(43)

/** Stancer's signature over a body, as its Stancer-Signature header carries it, with the versions that may come beside. @param {string} body @param {number} at */
async function signature(body, at, secret = SECRET, more = '') {
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(secret.match(/../g) ?? [], (pair) => parseInt(pair, 16)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const time = Math.floor(at / 1000)
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${time}.${body}`)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `t=${time},${more}v1=${mac}`
}

/** An answer streamed as Claude streams it on Vertex: what it read in its first event, what it wrote in its last. */
const claude = () => new Response([
  `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_1', usage: { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 1 } } })}\n\n`,
  `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } })}\n\n`,
  `event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } })}\n\n`,
  `event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`,
].join(''), { headers: { 'content-type': 'text/event-stream' } })

/**
 * An answer streamed as Gemini streams it on Vertex's OpenAI-compatible address: what it used in its last chunk, its
 * thinking apart, unless `told` is false. @param {boolean} told
 */
const gemini = (told) => new Response([
  `data: ${JSON.stringify({ id: 'g-1', choices: [{ index: 0, delta: { role: 'assistant', content: 'Hel' } }] })}\n\n`,
  `data: ${JSON.stringify({ id: 'g-1', choices: [{ index: 0, delta: { content: 'lo' }, finish_reason: 'stop' }] })}\n\n`,
  ...(told ? [`data: ${JSON.stringify({ id: 'g-1', choices: [], usage: { prompt_tokens: 1100, prompt_tokens_details: { cached_tokens: 1000 }, completion_tokens: 4, completion_tokens_details: { reasoning_tokens: 16 } } })}\n\n`] : []),
  'data: [DONE]\n\n',
].join(''), { headers: { 'content-type': 'text/event-stream' } })
/** The versions the world answers, at prices that make a request cost so much: Flash 0.01 and Carbon 0.02, its 20 written and thought; at 0.0001 a credit, 100 and 200 credits. */
const PRICES = { [FLASH]: { input: 0, output: 500, window: 1_048_576 }, [CARBON]: { input: 0, output: 1000 } }

/** A service account's key as Google gives it, and the public half that checks what it signed. */
const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const pem = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey))))
const [begin, end] = ['BEGIN', 'END'].map((word) => `-----${word} PRIVATE KEY-----`)
const ACCOUNT = { type: 'service_account', client_email: 'jean@jean.iam.gserviceaccount.test', private_key_id: 'k1', private_key: `${begin}\n${pem}\n${end}\n`, token_uri: GOOGLE }
const fromBase64url = (/** @type {string} */ text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/**
 * The gateway, the fakes behind it and what they were asked.
 * @param {Partial<import('../inference/inference.js').Config>} [more]
 */
function setup(more = {}) {
  let clock = Date.parse('2027-03-10T12:00:00Z')
  /** @type {{ method: string, url: string, body: any, headers: Headers }[]} */
  const calls = []
  const fakes = { told: true, google: true, vertex: 200, stancer: 200 }
  /** Stancer's payment intents, by id, as it made them and as the person left them on its page. @type {Map<string, Record<string, any>>} */
  const intents = new Map()
  /** @type {typeof fetch} */
  const fake = async (input, init = {}) => {
    const url = String(input), method = init.method ?? 'GET'
    const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body, headers: new Headers(init.headers) })
    // Stancer makes a payment intent, says how it stands, and captures one authorized.
    if (url.startsWith(STANCER)) {
      if (fakes.stancer !== 200) return Response.json({ detail: 'Unavailable' }, { status: fakes.stancer })
      const [, id, capture] = /^\/v2\/payment_intents\/(pi_\w+)?(\/capture)?$/.exec(new URL(url).pathname) ?? []
      if (!id && method === 'POST') {
        const made = { id: `pi_${intents.size + 1}`, status: 'require_payment_method', url: `https://payment.stancer.test/payment_intents/pi_${intents.size + 1}`, ...body }
        intents.set(made.id, made)
        return Response.json(made)
      }
      const intent = intents.get(id)
      if (!intent || (capture && intent.status !== 'authorized')) return Response.json({ detail: 'No' }, { status: intent ? 409 : 404 })
      if (capture) intent.status = 'processing'
      return Response.json(intent)
    }
    // Google signs in a service account whose assertion its key signed, or gcloud's own sign-in by its refresh token, for an hour; Vertex answers whoever it signed in.
    if (url === GOOGLE && body.grant_type === 'refresh_token') return body.refresh_token === 'r1' && fakes.google ? Response.json({ access_token: 'ya29.user', expires_in: 3599, token_type: 'Bearer' }) : Response.json({ error: 'invalid_grant' }, { status: 400 })
    if (url === GOOGLE) {
      const [head, claims, mac] = String(body.assertion).split('.')
      const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey, fromBase64url(mac), new TextEncoder().encode(`${head}.${claims}`))
      return good && fakes.google ? Response.json({ access_token: 'ya29.test', expires_in: 3599, token_type: 'Bearer' }) : Response.json({ error: 'invalid_grant' }, { status: 400 })
    }
    if (url.startsWith(WORLD) || url.startsWith(VERTEX)) {
      // Claude's own refusals in Anthropic's shape, Google's in its own, in a list, as Vertex answers them.
      if (fakes.vertex === 529) return Response.json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, { status: 529 })
      if (fakes.vertex === 400) return Response.json([{ error: { code: 400, message: 'Function call is missing a thought_signature in functionCall parts.', status: 'INVALID_ARGUMENT' } }], { status: 400 })
      if (fakes.vertex !== 200) return Response.json([{ error: { code: fakes.vertex, message: 'Quota exceeded for aiplatform.googleapis.com/eu_multi_region_online_prediction_requests_per_base_model', status: 'RESOURCE_EXHAUSTED' } }], { status: fakes.vertex })
      if (url.endsWith('/endpoints/openapi/chat/completions')) {
        return body.stream ? gemini(fakes.told) : Response.json({ id: 'g-2', choices: [{ message: { role: 'assistant', content: 'Hi' } }], usage: { prompt_tokens: 100, completion_tokens: 2, completion_tokens_details: { reasoning_tokens: 18 } } })
      }
      return body.stream ? claude() : Response.json({ id: 'msg_2', type: 'message', content: [{ type: 'text', text: 'Hi' }], usage: { input_tokens: 100, output_tokens: 20 } })
    }
    return Response.json({})
  }
  const state = /** @type {import('../inference/inference.js').State} */ ({ format: 1, accounts: {}, gifts: {} })
  let saved = 0
  const config = /** @type {import('../inference/inference.js').Config} */ ({ origins: [ORIGIN], models: [FLASH, CARBON], free: { models: [FLASH], gift: 0 }, credit: 0.0001,
    google: { account: ACCOUNT, world: { api: WORLD, models: PRICES } }, stancer: { key: 'stest_key', webhook: SECRET, seller: SELLER, item: 'Jean Cloud, {credits} credits', prefix: 'JC-', api: `${STANCER}/` }, ...more })
  const handle = inference(config, { state, save: async () => { saved++ }, fetch: fake, now: () => clock })
  /** @param {string} action @param {Record<string, unknown>} body */
  const post = async (action, body, origin = ORIGIN) => {
    // A checkout carries the buyer's consent, as Jean's form asks for it, unless a test says otherwise.
    const sent = action === 'checkout' ? { consent: true, ...body } : body
    const response = await handle(new Request(`https://gateway.jean.is/inference/${action}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(sent) }), { address: '203.0.113.9' })
    const text = await response.text()
    return { status: response.status, json: text.startsWith('{') ? JSON.parse(text) : null, text, headers: response.headers }
  }
  /**
   * A request to the brain, read whole. @param {string} key @param {Record<string, any>} [body] @param {string} [address]
   * @param {Record<string, string>} [headers] @param {string} [at] where on the gateway: from Europe, /eu/v1/messages, the key as Anthropic's
   */
  const ask = async (key, body = { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }] }, address = '203.0.113.9', headers = { origin: ORIGIN }, at = '/v1/chat/completions') => {
    const keyed = at.endsWith('/messages') ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { authorization: `Bearer ${key}` }
    const response = await handle(new Request(`https://gateway.jean.is/inference${at}`, { method: 'POST', headers: { ...keyed, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), { address })
    const text = await response.text()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { status: response.status, text, error: /** @type {string | undefined} */ (JSON.parse(text.startsWith('{') ? text : '{}').error?.message), headers: response.headers }
  }
  /** One of Stancer's events, signed, heard once the gateway has done what it does after answering. @param {string} type @param {Record<string, any>} data */
  const event = async (type, data, sign = signature) => {
    const body = JSON.stringify({ id: 'evt_1', type, data })
    const status = (await handle(new Request('https://gateway.jean.is/inference/webhook', { method: 'POST', headers: { 'stancer-signature': await sign(body, clock) }, body }))).status
    await handle.flush()
    return status
  }
  /** Buys credits with this secret, so many euros of them, a business's details perhaps: paid on Stancer's page, which says so. @param {string} key */
  const buy = async (key, amount = 10, buyer = {}) => {
    const { json } = await post('checkout', { token: key, back: `${ORIGIN}/`, amount, ...buyer })
    const id = String(json.url).split('/').pop() ?? ''
    Object.assign(/** @type {Record<string, any>} */ (intents.get(id)), { status: 'authorized' })
    await event('payment_intent.authorized', intents.get(id) ?? {})
    return id
  }
  /** What a secret has left to spend. @param {string} key */
  const balance = async (key) => (await post('balance', { token: key })).json
  const sent = () => calls.filter((call) => call.url.endsWith('/chat/completions')).map((call) => call.body)
  return { handle, config, post, ask, event, buy, balance, calls, intents, sent, fakes, state, saved: () => saved, tick: (/** @type {number} */ ms) => { clock += ms }, now: () => clock }
}

test('only a body Stancer signed, lately, is heard: its v1 among any other version, the secret read as hex', async () => {
  const at = Date.now()
  assert.ok(await signed('{}', await signature('{}', at), SECRET, at))
  assert.ok(await signed('{}', await signature('{}', at, SECRET, 'v0=00,v9=ff,v1=00,'), SECRET, at), 'another version, or another v1, passed over')
  assert.ok(!(await signed('{"x":1}', await signature('{}', at), SECRET, at)))
  assert.ok(!(await signed('{}', await signature('{}', at, SECRET.replace('a', 'b')), SECRET, at)))
  assert.ok(!(await signed('{}', await signature('{}', at), SECRET, at + 61_000)), 'more than a minute old')
  assert.ok(!(await signed('{}', (await signature('{}', at)).replace(/^t=\d+,/, ''), SECRET, at)), 'no time')
  assert.ok(!(await signed('{}', await signature('{}', at), '', at)), 'no secret')
})

test('an address is counted as one machine holds it: IPv4 whole, IPv6 by its /64', () => {
  assert.equal(placeOf('203.0.113.9'), '203.0.113.9')
  assert.equal(placeOf('::ffff:203.0.113.9'), '203.0.113.9')
  assert.equal(placeOf('2001:db8:1:2:aaaa::1'), placeOf('2001:db8:1:2:bbbb::9'))
  assert.notEqual(placeOf('2001:db8:1:2::1'), placeOf('2001:db8:1:3::1'))
})

test('without an account, a secret gets free AI at once: passed to Vertex AI’s global endpoint as the service account, nothing kept, its cost counted', async () => {
  const s = setup()
  const models = await s.handle(new Request('https://gateway.jean.is/inference/v1/models', { headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN } }), { address: '203.0.113.9' })
  assert.deepEqual((await models.json()).data, [{ type: 'model', id: FLASH, name: FLASH, display_name: FLASH, context_length: 1_048_576, max_input_tokens: 1_048_576 }])
  // As Jean sends it to an OpenRouter brain: its routing, plugins and search, and a function.
  const out = await s.ask(token('a'), { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 99_000, user: 'x', provider: { zdr: true }, plugins: [{ id: 'web' }],
    usage: { include: true }, tools: [{ type: 'function', function: { name: 'read' } }, { type: 'openrouter:web_search' }] })
  assert.equal(out.status, 200)
  assert.equal(out.headers.get('access-control-allow-origin'), ORIGIN)
  assert.match(out.text, /"Hel".*"lo"/s)
  const [vertex] = s.calls.filter((call) => call.url.startsWith(WORLD))
  assert.equal(vertex.url, `${WORLD}/endpoints/openapi/chat/completions`)
  assert.equal(vertex.headers.get('authorization'), 'Bearer ya29.test')
  // Only what Vertex reads: the longest answer, the request's functions alone, what it used told.
  assert.deepEqual(vertex.body, { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 16_000, tools: [{ type: 'function', function: { name: 'read' } }], stream_options: { include_usage: true } })
  // The free AI is counted in memory alone: nothing written, nothing of the secret kept.
  assert.deepEqual([s.state.accounts, s.state.gifts], [{}, {}])
  assert.equal(s.saved(), 0)
  // A version credits pay for, with none, is refused as such; one answered nowhere, one not answered here, or in the other shape, as theirs.
  const carbon = await s.ask(token('a'), { model: CARBON, messages: [] })
  assert.equal(carbon.status, 402)
  assert.match(String(carbon.error), /^credits: /)
  assert.match(String((await s.ask(token('a'), { model: 'google/gemini-0', messages: [] })).error), /isn’t included/)
  const t = setup({ free: { models: [FLASH, HYDROGEN], gift: 0 } })
  assert.match(String((await t.ask(token('a'), { model: HYDROGEN, messages: [] })).error), /isn’t answered here/)
  assert.match(String((await t.ask(token('a'), { model: FLASH, messages: [] }, undefined, undefined, '/v1/messages')).error), /isn’t answered here/)
  assert.equal(t.calls.filter((call) => call.url.startsWith(WORLD)).length, 0)
})

test('on a developer’s computer, gcloud’s own sign-in stands for the service account: its refresh token, its quota project paying', async () => {
  const s = setup({ google: { account: { type: 'authorized_user', client_id: 'c1', client_secret: 's1', refresh_token: 'r1', quota_project_id: 'jean-test', token_uri: GOOGLE }, world: { api: WORLD, models: PRICES } } })
  const out = await s.ask(token('a'), { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }] })
  assert.equal(out.status, 200)
  assert.deepEqual(s.calls.filter((call) => call.url === GOOGLE).map((call) => call.body), [{ grant_type: 'refresh_token', client_id: 'c1', client_secret: 's1', refresh_token: 'r1' }])
  const [vertex] = s.calls.filter((call) => call.url.startsWith(WORLD))
  assert.deepEqual([vertex.headers.get('authorization'), vertex.headers.get('x-goog-user-project')], ['Bearer ya29.user', 'jean-test'])
  // The service account names no quota project: what it asks is its own project's.
  const t = setup()
  await t.ask(token('a'), { model: FLASH, stream: true, messages: [] })
  assert.equal(t.calls.find((call) => call.url.startsWith(WORLD))?.headers.get('x-goog-user-project'), null)
})

test('free AI has caps: a secret’s day, an address’s day, the secrets an address brings, everyone’s day; a new day starts over', async () => {
  const s = setup({ free: { models: [FLASH], day: 0.03, address: 0.05, everyone: 0.08, secrets: 3, gift: 0 } })
  for (let at = 0; at < 3; at++) assert.equal((await s.ask(token('a'))).status, 200)
  const day = await s.ask(token('a'))
  assert.equal(day.status, 402)
  assert.match(String(day.error), /^day: /)
  // Another Jean at the address has what the address has left: 0.02 of 0.05.
  assert.equal((await s.ask(token('b'))).status, 200)
  assert.equal((await s.ask(token('b'))).status, 200)
  assert.match(String((await s.ask(token('b'))).error), /^day: /)
  // A third secret from it is refused at once, past the address’s; a fourth is one too many.
  assert.match(String((await s.ask(token('c'))).error), /^day: /)
  assert.match(String((await s.ask(token('d'))).error), /^day: today’s free AI from this address/)
  // From elsewhere: everyone’s day, 0.08, ends after three more.
  for (const c of 'efg') assert.equal((await s.ask(token(c), undefined, `198.51.100.${c.charCodeAt(0)}`)).status, 200)
  const busy = await s.ask(token('h'), undefined, '198.51.100.200')
  assert.equal(busy.status, 402)
  assert.match(String(busy.error), /^busy: /)
  s.tick(86_400_000)
  assert.equal((await s.ask(token('a'))).status, 200)
})

test('an answer that ends before saying what it used is counted at a guess; one whose reader goes before the end too', async () => {
  const s = setup({ free: { models: [FLASH], day: 0.1, gift: 0 }, unknown: 0.05 })
  s.fakes.told = false
  assert.equal((await s.ask(token('a'))).status, 200)
  assert.equal((await s.ask(token('a'))).status, 200, '0.05 of 0.1')
  assert.match(String((await s.ask(token('a'))).error), /^day: /, '0.05 for each not told')
  // A reader that goes before the end, before what it used was said: 0.02.
  const t = setup({ free: { models: [FLASH], day: 0.02, gift: 0 } })
  t.fakes.told = false
  const response = await t.handle(new Request('https://gateway.jean.is/inference/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN }, body: JSON.stringify({ model: FLASH, stream: true, messages: [] }) }), { address: '1.1.1.1' })
  await response.body?.cancel()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.match(String((await t.ask(token('a'), undefined, '1.1.1.1')).error), /^day: /)
})

test('every caller is held: a key of the right shape, Jean’s origins, a few at once, so many a minute from an address, a body of 10 MB', async () => {
  const s = setup()
  assert.equal((await s.ask('short')).status, 401)
  assert.equal((await s.ask(token('a'), undefined, undefined, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await s.ask(token('a'), { model: FLASH, messages: [{ role: 'user', content: 'x'.repeat(10_000_001) }] })).status, 413)
  // Three answers still being read: a fourth waits.
  const open = await Promise.all([0, 1, 2].map(() => s.handle(new Request('https://gateway.jean.is/inference/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${token('b')}` }, body: JSON.stringify({ model: FLASH, stream: true, messages: [] }) }), { address: '1.1.1.1' })))
  const fourth = await s.ask(token('b'), undefined, '1.1.1.1')
  assert.equal(fourth.status, 429)
  assert.equal(fourth.headers.get('retry-after'), '5')
  await Promise.all(open.map((response) => response.text()))
  assert.equal((await s.ask(token('b'), undefined, '1.1.1.1')).status, 200)
  for (let at = 0; at < 60; at++) await s.handle(new Request('https://gateway.jean.is/inference/v1/models', { headers: { authorization: `Bearer ${token('c')}` } }), { address: '9.9.9.9' })
  assert.equal((await s.ask(token('c'), undefined, '9.9.9.9')).status, 429)
  const preflight = await s.handle(new Request('https://gateway.jean.is/inference/v1/chat/completions', { method: 'OPTIONS', headers: { origin: ORIGIN } }))
  assert.equal(preflight.status, 204)
  // Anthropic's headers too, which Jean sends from Europe.
  assert.equal(preflight.headers.get('access-control-allow-headers'), 'authorization, content-type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access')
  // Vertex refusing the gateway's own service account is never the person's key.
  s.fakes.vertex = 403
  const down = await s.ask(token('d'))
  assert.equal(down.status, 503)
})

test('past its day, a secret has welcome credits once, for every version, kept only once it spends them; they count in everyone’s day, and go after a month unspent', async () => {
  const s = setup({ free: { models: [FLASH], day: 0.01, everyone: 0.05, gift: 300 } })
  // Before it spends any, its versions are every one, and what it has to spend its welcome credits.
  const models = await s.handle(new Request('https://gateway.jean.is/inference/v1/models', { headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN } }), { address: '203.0.113.9' })
  assert.deepEqual((await models.json()).data.map((/** @type {{ id: string }} */ model) => model.id), [FLASH, CARBON])
  assert.deepEqual(await s.balance(token('a')), { credits: 300 })
  assert.equal((await s.ask(token('a'))).status, 200)
  assert.deepEqual(s.state.gifts, {}, 'nothing kept while today’s free AI pays')
  // Its day used: Flash, then Carbon, from them, 100 and 200 credits.
  assert.equal((await s.ask(token('a'))).status, 200)
  assert.equal((await s.ask(token('a'), { model: CARBON, messages: [] })).status, 200)
  assert.match(String((await s.ask(token('a'))).error), /^day: /)
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /)
  assert.deepEqual(await s.balance(token('a')), { credits: 0 })
  await s.handle.flush()
  assert.deepEqual(Object.values(s.state.gifts), [{ left: 0, seen: s.now() }])
  assert.ok(!JSON.stringify(s.state).includes(token('a')), 'only the secret’s hash is kept')
  // Everyone's day, 0.05, has 0.04 spent: one more request from elsewhere, then it's busy, welcome credits too.
  assert.equal((await s.ask(token('b'), undefined, '198.51.100.1')).status, 200)
  assert.match(String((await s.ask(token('b'), { model: CARBON, messages: [] }, '198.51.100.1')).error), /^busy: /)
  // A month unspent, they're forgotten.
  s.tick(31 * 86_400_000)
  await s.handle.sweep()
  assert.deepEqual(s.state.gifts, {})
})

test('credits bought on Stancer’s page are the secret’s: so many euros chosen in Jean, captured and counted once the payment is authorized, heard of or asked, spent as it asks, more bought on top, gone after a year', async () => {
  const s = setup()
  // Whole euros, from five to 250, chosen before Stancer's page, whose amount is fixed.
  for (const amount of [4, 251, 10.5, 'ten', undefined]) assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount })).status, 400)
  // Only once the buyer asked to use the credits at once, knowing what a withdrawal then refunds.
  for (const consent of [false, 'on', undefined]) assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 5, consent })).status, 400)
  assert.equal(s.calls.filter((call) => call.url.startsWith(STANCER)).length, 0)
  const out = await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 5 })
  assert.equal(out.json.url, 'https://payment.stancer.test/payment_intents/pi_1')
  const [made] = s.calls.filter((call) => call.url.startsWith(STANCER))
  assert.deepEqual([made.method, made.url, made.headers.get('authorization')], ['POST', `${STANCER}/v2/payment_intents/`, `Basic ${btoa('stest_key:')}`])
  // A card alone, authorized and captured once the gateway counts it; back to Jean at ?included.
  assert.deepEqual(made.body, { amount: 500, currency: 'eur', description: 'Jean Cloud, 500 credits', methods_allowed: ['card'], capture: false, return_url: `${ORIGIN}/?included` })
  assert.ok(!JSON.stringify(s.state).includes(token('a')), 'only the secret’s hash is kept')
  // Back without paying, nothing to wait for; under way, waiting; nothing to spend meanwhile.
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'unpaid' })
  Object.assign(/** @type {any} */ (s.intents.get('pi_1')), { status: 'require_authentication' })
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' })
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /, 'nothing paid yet')

  // Authorized: Stancer's event is answered at once, then the payment captured and counted, once however often it's heard of.
  Object.assign(/** @type {any} */ (s.intents.get('pi_1')), { status: 'authorized' })
  assert.equal(await s.event('payment_intent.authorized', s.intents.get('pi_1') ?? {}), 204)
  assert.equal(s.intents.get('pi_1')?.status, 'processing')
  assert.equal(await s.event('payment.succeeded', { id: 'paym_1', payment_intent: 'pi_1', status: 'to_capture' }), 204)
  assert.equal(s.calls.filter((call) => call.url.endsWith('/capture')).length, 1)
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'live', owner: true })
  assert.deepEqual(await s.balance(token('a')), { credits: 500, owner: true })

  // Spent as it asks, Carbon 200 credits a request; past them, the last request's cost carried.
  for (const stream of [false, true, false]) assert.equal((await s.ask(token('a'), { model: CARBON, stream, messages: [] })).status, 200)
  const spent = await s.ask(token('a'), { model: CARBON, messages: [] })
  assert.equal(spent.status, 402)
  assert.match(String(spent.error), /^credits: /)
  assert.deepEqual(await s.balance(token('a')), { credits: 0, owner: true })
  await s.handle.flush()
  const account = Object.values(s.state.accounts)[0]
  assert.deepEqual([account.credits, account.members[0].used], [-100, 600])
  // Flash still answers, from today's free AI.
  assert.equal((await s.ask(token('a'))).status, 200)

  // More, its event never come: Jean, back, asks, and the gateway asks Stancer. It adds to what is left, what was carried taken from it.
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 10 })
  // The number as French writes it, on Stancer's page as on the invoice: a thousand with a narrow no-break space.
  const asked = s.calls.filter((call) => call.method === 'POST' && call.url === `${STANCER}/v2/payment_intents/`).at(-1)
  assert.equal(asked?.body.description, `Jean Cloud, 1${String.fromCharCode(0x202f)}000 credits`)
  Object.assign(/** @type {any} */ (s.intents.get('pi_2')), { status: 'authorized' })
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'live', owner: true })
  assert.deepEqual(await s.balance(token('a')), { credits: 900, owner: true })
  assert.deepEqual(account.invoices?.map(({ number, amount, payment }) => [number, amount, payment]), [['JC-000001', 500, 'pi_1'], ['JC-000002', 1000, 'pi_2']])
  // Stancer unavailable while Jean asks: still waiting, not lost.
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 5 })
  s.fakes.stancer = 503
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' })
  s.fakes.stancer = 200
  // A year after the last bought, what is left ends.
  s.tick(366 * 86_400_000)
  assert.deepEqual(await s.balance(token('a')), { credits: 0, owner: true })
  await s.handle.sweep()
  assert.equal(Object.values(s.state.accounts)[0].credits, 0)
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /)
})

test('the gateway makes the invoices: numbered in sequence across buyers, in French and English, VAT included, the seller as it was, a business’s details escaped, downloaded by whoever bought alone', async () => {
  const s = setup()
  await s.buy(token('a'), 10, { company: ' Acme <SAS>\n', vat: 'FR40123456789', address: '1 rue de la Paix,\n75002 Paris' })
  await s.buy(token('b'), 5)
  const { json } = await s.post('invoices', { token: token('a') })
  assert.deepEqual(json.invoices, [{ number: 'JC-000001', at: s.now(), amount: 1000 }])
  assert.match(json.recover, /^[\w-]{43}$/)
  assert.deepEqual((await s.post('invoices', { token: token('b') })).json.invoices.map((/** @type {{ number: string }} */ one) => one.number), ['JC-000002'])
  // The seller and its words changed later: the invoice keeps them as they were.
  s.config.stancer = { .../** @type {import('../inference/inference.js').Stancer} */ (s.config.stancer), seller: { ...SELLER, name: 'Someone else' }, item: 'Other words' }
  const page = await s.post('invoice', { token: token('a'), back: `${ORIGIN}/`, number: 'JC-000001' })
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.equal(page.headers.get('content-disposition'), 'attachment; filename="JC-000001.html"')
  const text = page.text
  assert.match(text, /<html lang="fr">/)
  assert.match(text, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"/)
  assert.match(text, /<h1>Facture <span lang="en">Invoice<\/span> JC-000001<\/h1>/)
  assert.match(text, /Warehouse SAS<br>SAS au capital de 1 000 €<br>66 avenue des Champs-Élysées, 75008 Paris, France<br>RCS Paris 949 551 618<br>N° de TVA <span lang="en">VAT number<\/span> FR00949551618/)
  assert.ok(!text.includes('Someone else') && !text.includes('Other words'))
  assert.match(text, /Acme &#60;SAS&#62;<br>1 rue de la Paix, 75002 Paris<br>N° de TVA <span lang="en">VAT number<\/span> FR40123456789/)
  assert.ok(text.includes(`Jean Cloud, 1${String.fromCharCode(0x202f)}000 credits`))
  // €10 paid: €8.33 without VAT and €1.67 of VAT at 20%.
  assert.match(text, /Total HT <span lang="en">Total excl. VAT<\/span><\/th><td>8,33\s€ <span lang="en">€8\.33<\/span>/)
  assert.match(text, /TVA 20\s% <span lang="en">VAT 20%<\/span><\/th><td>1,67\s€ <span lang="en">€1\.67<\/span>/)
  assert.match(text, /10,00\s€ <span lang="en">€10\.00<\/span>/)
  assert.match(text, /Payée par carte le 10 mars 2027, paiement pi_1\. <span lang="en">Paid by card on 10 March 2027, payment pi_1\./)
  // The confirmation of what the buyer asked for at checkout, on what they keep.
  assert.match(text, /à votre demande expresse : en cas de rétractation dans les 14 jours, seuls les crédits non dépensés sont remboursés \(code de la consommation, article L221-25\)/)
  assert.match(text, new RegExp(`<a href="https://jean\\.is/\\?recover=${json.recover}">`))
  // A buyer who gave nothing has no customer's part.
  assert.ok(!(await s.post('invoice', { token: token('b'), back: `${ORIGIN}/`, number: 'JC-000002' })).text.includes('Client'))
  // Someone else's, a colleague, or an invoice that isn't one: none.
  assert.equal((await s.post('invoice', { token: token('b'), back: `${ORIGIN}/`, number: 'JC-000001' })).status, 404)
  assert.equal((await s.post('invoice', { token: token('a'), back: `${ORIGIN}/`, number: 'JC-000009' })).status, 404)
  assert.equal((await s.post('invoice', { token: token('a'), back: 'https://evil.example/', number: 'JC-000001' })).status, 400)
  assert.equal((await s.post('invoices', { token: token('z') })).status, 403)
})

test('a team: whoever bought invites, each colleague’s Jean joins and spends the same credits, and only the buyer buys more and has the invoices', async () => {
  const s = setup()
  await s.buy(token('a'))
  const { invite } = (await s.post('invite', { token: token('a') })).json
  assert.match(invite, /^[\w-]{43}$/)
  assert.deepEqual((await s.post('join', { invite, token: token('b') })).json, { state: 'joined' })
  assert.deepEqual((await s.post('claim', { token: token('b') })).json, { state: 'live', owner: false })
  assert.equal((await s.ask(token('b'), { model: CARBON, messages: [] })).status, 200)
  assert.deepEqual(await s.balance(token('a')), { credits: 800, owner: true })
  assert.deepEqual(await s.balance(token('b')), { credits: 800, owner: false })
  await s.handle.flush()
  assert.deepEqual(Object.values(s.state.accounts)[0].members.map((member) => member.used ?? 0), [0, 200])
  assert.equal((await s.post('checkout', { token: token('b'), back: `${ORIGIN}/`, amount: 5 })).status, 409)
  assert.equal((await s.post('invite', { token: token('b') })).status, 403)
  assert.equal((await s.post('invoices', { token: token('b') })).status, 403)
  assert.equal((await s.post('invoice', { token: token('b'), back: `${ORIGIN}/`, number: 'JC-000001' })).status, 404)
  assert.equal((await s.post('invoices', { token: token('a') })).status, 200)
  // Someone else's credits can't be joined; a new invitation, and the old one no longer works.
  const t = setup()
  await t.buy(token('c'))
  assert.equal((await s.post('join', { invite, token: token('a') })).status, 200, 'the buyer is in already')
  await s.post('invite', { token: token('a') })
  assert.equal((await s.post('join', { invite, token: token('d') })).status, 404)
})

test('the link in an invoice moves the credits to another device: whoever bought is the new secret, the lost one spends nothing, and the old link still works', async () => {
  const s = setup()
  await s.buy(token('a'))
  const link = /<a href="([^"]+)">/.exec((await s.post('invoice', { token: token('a'), back: `${ORIGIN}/`, number: 'JC-000001' })).text)?.[1] ?? ''
  const code = new URL(link).searchParams.get('recover') ?? ''
  assert.deepEqual((await s.post('recover', { code, token: token('n') })).json, { state: 'recovered' })
  assert.deepEqual((await s.post('claim', { token: token('n') })).json, { state: 'live', owner: true })
  assert.deepEqual(await s.balance(token('n')), { credits: 1000, owner: true })
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /)
  assert.equal((await s.post('invite', { token: token('n') })).status, 200)
  // The new device's invoices carry a code of its own.
  const mine = (await s.post('invoices', { token: token('n') })).json.recover
  assert.notEqual(mine, code)
  assert.deepEqual((await s.post('recover', { code, token: token('m') })).json, { state: 'recovered' })
  assert.deepEqual((await s.post('recover', { code: mine, token: token('n') })).json, { state: 'recovered' })
  // A code no paid invoice carries: one made up, one whose secret never paid.
  assert.equal((await s.post('recover', { code: 'x'.repeat(43), token: token('k') })).status, 404)
  await s.post('checkout', { token: token('z'), back: `${ORIGIN}/`, amount: 5 })
  const never = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`recover.${token('z')}`))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  assert.equal((await s.post('recover', { code: never, token: token('k') })).status, 404)
})

test('the actions for credits want Jean’s origin, an address back there, a signed event; a checkout never paid is forgotten after a month, a payment never made after a week', async () => {
  const s = setup()
  assert.equal((await s.post('claim', { token: token('z') })).status, 404)
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 5 }, 'https://evil.example')).status, 403)
  assert.equal((await s.post('checkout', { token: token('a'), back: 'https://evil.example/', amount: 5 })).status, 400)
  assert.equal((await s.post('claim', { token: 'short' })).status, 400)
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 5 })
  // An event signed with another secret is refused, and asks nothing of Stancer.
  Object.assign(/** @type {any} */ (s.intents.get('pi_1')), { status: 'authorized' })
  const asked = s.calls.length
  assert.equal(await s.event('payment_intent.authorized', { id: 'pi_1' }, (body, at) => signature(body, at, SECRET.replace(/a/g, 'c'))), 400)
  assert.equal(s.calls.length, asked)
  // One of another payment, or of something else, is answered and changes nothing.
  assert.equal(await s.event('payment_intent.authorized', { id: 'pi_9' }), 204)
  assert.equal(await s.event('customer.created', { id: 'cust_1' }), 204)
  assert.equal(s.intents.get('pi_1')?.status, 'authorized')
  s.tick(31 * 86_400_000)
  await s.handle.sweep()
  assert.deepEqual(s.state.accounts, {})
  // Bought once, a later payment never made is no longer asked about after a week.
  await s.buy(token('b'))
  await s.post('checkout', { token: token('b'), back: `${ORIGIN}/`, amount: 5 })
  s.tick(9 * 86_400_000)
  await s.handle.sweep()
  assert.deepEqual(Object.values(s.state.accounts)[0].pending, [])
  assert.deepEqual((await s.post('claim', { token: token('b') })).json, { state: 'live', owner: true })
})

test('without credits to buy or free AI, the gateway says so', async () => {
  const s = setup({ stancer: undefined, free: undefined })
  const about = await s.handle(new Request('https://gateway.jean.is/inference/'))
  assert.deepEqual(await about.json(), { format: 1, free: false, credits: false, europe: false })
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, amount: 5 })).status, 404)
  assert.deepEqual(await s.balance(token('a')), { credits: 0 })
  assert.match(String((await s.ask(token('a'))).error), /^credits: /)
})

test('from Europe: at /eu/v1, Gemini on Vertex AI’s European multi-region answers in OpenAI’s chat completions, through its OpenAI-compatible address, counted at its prices there, its thinking too; without it, none', async () => {
  // A free day just under what one request costs there: 100 read, 1,000 read from the cache, 4 written and 16 thought, at Hydrogen's prices.
  const europe = { api: VERTEX, models: { [HYDROGEN]: { input: 1.65, output: 8.25, window: 1_048_576 }, [CARBON]: { input: 4.4, output: 22 } } }
  const s = setup({ models: [FLASH, HYDROGEN, CARBON], free: { models: [FLASH, HYDROGEN], day: 0.00049, gift: 0 }, google: { account: ACCOUNT, world: { api: WORLD, models: PRICES }, europe } })
  // Listed in OpenAI's shape and Anthropic's at once, the versions there alone; the world's list has its own.
  const list = async (/** @type {string} */ at) => (await (await s.handle(new Request(`https://gateway.jean.is/inference${at}`, { headers: { origin: ORIGIN, authorization: `Bearer ${token('e')}` } }))).json()).data
  assert.deepEqual(await list('/eu/v1/models'), [{ type: 'model', id: HYDROGEN, name: HYDROGEN, display_name: HYDROGEN, context_length: 1_048_576, max_input_tokens: 1_048_576 }])
  assert.deepEqual((await list('/v1/models')).map((/** @type {{ id: string }} */ model) => model.id), [FLASH])

  const at = '/eu/v1/chat/completions', messages = [{ role: 'user', content: 'Hi' }]
  // A version allowed but not answered from Europe is refused there, one credits pay for is refused without them.
  assert.match(String((await s.ask(token('e'), { model: FLASH, stream: true, messages }, undefined, undefined, at)).error), /isn’t answered from Europe/)
  assert.match(String((await s.ask(token('e'), { model: CARBON, stream: true, messages }, undefined, undefined, at)).error), /^credits: /)

  // As Jean's OpenRouter brain sends it: its routing, its thinking, its search, a function, and two calls another version made,
  // without Gemini's signature.
  const tools = [{ type: 'openrouter:web_search', parameters: { max_uses: 3 } }, { type: 'function', function: { name: 'read', parameters: { type: 'object' } } }]
  const calls = ['c1', 'c2'].map((id) => ({ id, type: 'function', function: { name: 'read', arguments: '{}' } }))
  const turn = [...messages, { role: 'assistant', content: '', tool_calls: calls }, { role: 'tool', tool_call_id: 'c1', content: 'x' }, { role: 'tool', tool_call_id: 'c2', content: 'y' }]
  const answered = await s.ask(token('e'), { model: HYDROGEN, stream: true, max_tokens: 64_000, provider: { zdr: true }, reasoning: { effort: 'low' }, usage: { include: true }, tools, messages: turn }, undefined, undefined, at)
  assert.equal(answered.status, 200)
  assert.match(answered.text, /"Hel".*"lo"/s)
  const [vertex] = s.calls.filter((call) => call.url.startsWith(VERTEX))
  assert.equal(vertex.url, `${VERTEX}/endpoints/openapi/chat/completions`)
  assert.equal(vertex.headers.get('authorization'), 'Bearer ya29.test')
  // Only what Vertex reads: OpenAI's thinking, the longest answer, the request's functions alone, what it used told, and
  // Google's word for the turn's first call's signature.
  const skip = { google: { thought_signature: 'skip_thought_signature_validator' } }
  assert.deepEqual(vertex.body, { model: HYDROGEN, stream: true, max_tokens: 16_000, reasoning_effort: 'low', stream_options: { include_usage: true }, tools: [tools[1]],
    messages: [messages[0], { role: 'assistant', content: '', tool_calls: [{ ...calls[0], extra_content: skip }, calls[1]] }, turn[2], turn[3]] })
  // What it read, from the cache too, wrote and thought is counted: today's free AI is used up, nothing asked of the world.
  assert.match(String((await s.ask(token('e'), { model: HYDROGEN, stream: true, messages }, undefined, undefined, at)).error), /^day: /)
  assert.ok(!s.calls.some((call) => call.url.startsWith(WORLD)))

  // Unstreamed, the same, as Vertex answers it.
  const plain = await s.ask(token('f'), { model: HYDROGEN, messages }, '198.51.100.7', undefined, at)
  assert.equal(JSON.parse(plain.text).choices[0].message.content, 'Hi')
  assert.equal(s.calls.at(-1)?.body.stream_options, undefined)
  // Gemini's refusal of the request itself reaches Jean as OpenAI's shape has it; Google's own, a quota or a version not
  // enabled, are the gateway's, in its words.
  s.fakes.vertex = 400
  const refusal = await s.ask(token('g'), { model: HYDROGEN, messages }, '198.51.100.8', undefined, at)
  assert.deepEqual([refusal.status, refusal.error], [400, 'Function call is missing a thought_signature in functionCall parts.'])
  s.fakes.vertex = 429
  const busy = await s.ask(token('g'), { model: HYDROGEN, messages }, '198.51.100.8', undefined, at)
  assert.deepEqual([busy.status, busy.error], [429, 'The brain is busy; try again in a moment.'])
  s.fakes.vertex = 404
  assert.equal((await s.ask(token('g'), { model: HYDROGEN, messages }, '198.51.100.8', undefined, at)).status, 503)

  const world = setup({ models: [FLASH, HYDROGEN] })
  assert.equal((await world.ask(token('e'), { model: HYDROGEN, messages }, undefined, undefined, at)).status, 404)
  assert.equal(world.sent().length, 0)
})

test('from Europe: at /eu/v1/messages, Claude on Vertex AI’s European multi-region answers in Anthropic’s Messages, signed in once an hour, counted at its prices there; without it, none', async () => {
  // A free day just under what one request costs there: 100 read, 1,000 read from the cache and 20 written, at Haiku's prices.
  const europe = { api: `${VERTEX}/`, models: { [HAIKU]: { input: 0.11, output: 0.55, window: 1_000_000 }, [SONNET]: { input: 2.2, output: 11 } } }
  const worldwide = { api: WORLD, models: { ...PRICES, [HAIKU]: { input: 0.1, output: 0.5 } } }
  const s = setup({ models: [FLASH, HAIKU, SONNET], free: { models: [FLASH, HAIKU], day: 0.00003, gift: 0 }, google: { account: ACCOUNT, world: worldwide, europe } })
  assert.equal((await (await s.handle(new Request('https://gateway.jean.is/inference/'))).json()).europe, true)
  // Listed as Anthropic lists them too, the versions there alone.
  const list = async (/** @type {string} */ at) => (await (await s.handle(new Request(`https://gateway.jean.is/inference${at}`, { headers: { origin: ORIGIN, 'x-api-key': token('e') } }))).json()).data
  assert.deepEqual(await list('/eu/v1/models?limit=100'), [{ type: 'model', id: HAIKU, name: HAIKU, display_name: HAIKU, context_length: 1_000_000, max_input_tokens: 1_000_000 }])

  const at = '/eu/v1/messages', messages = [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }]
  // A version allowed but not answered from Europe is refused there, one credits pay for is refused without them, and Gemini in Anthropic's shape.
  assert.match(String((await s.ask(token('e'), { model: FLASH, stream: true, messages }, undefined, undefined, at)).error), /isn’t answered from Europe/)
  assert.match(String((await s.ask(token('e'), { model: SONNET, stream: true, messages }, undefined, undefined, at)).error), /^credits: /)
  assert.match(String((await s.ask(token('e'), { model: FLASH, stream: true, messages }, undefined, undefined, '/v1/messages')).error), /isn’t answered here/)

  // As Jean sends it: automatic caching, Anthropic's own search, a tool streamed eagerly, refusal fallbacks and a beta's field.
  const tools = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }, { name: 'read', description: 'Read a file.', input_schema: { type: 'object' }, eager_input_streaming: true }]
  const answered = await s.ask(token('e'), { model: HAIKU, max_tokens: 64_000, stream: true, system: [{ type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral' } }],
    cache_control: { type: 'ephemeral' }, fallbacks: 'default', metadata: { user_id: 'x' }, tools, messages }, undefined, undefined, at)
  assert.equal(answered.status, 200)
  assert.match(answered.text, /"text":"Hello"/)
  const [signIn] = s.calls.filter((call) => call.url === GOOGLE)
  assert.equal(signIn.body.grant_type, 'urn:ietf:params:oauth:grant-type:jwt-bearer')
  const claims = JSON.parse(new TextDecoder().decode(fromBase64url(signIn.body.assertion.split('.')[1])))
  assert.deepEqual([claims.iss, claims.aud, claims.scope, claims.exp - claims.iat], [ACCOUNT.client_email, GOOGLE, 'https://www.googleapis.com/auth/cloud-platform', 3600])
  const [vertex] = s.calls.filter((call) => call.url.startsWith(VERTEX))
  assert.equal(vertex.url, `${VERTEX}/publishers/anthropic/models/${HAIKU}:streamRawPredict`)
  assert.equal(vertex.headers.get('authorization'), 'Bearer ya29.test')
  // Only what Vertex takes: the version in the address, the longest answer, its own tools alone, the cache's breakpoint on the last block.
  assert.deepEqual(vertex.body, { anthropic_version: 'vertex-2023-10-16', max_tokens: 16_000, stream: true, system: [{ type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral' } }],
    tools: [{ name: 'read', description: 'Read a file.', input_schema: { type: 'object' } }], messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi', cache_control: { type: 'ephemeral' } }] }] })
  // What it read, from the cache too, and wrote is counted: today's free AI is used up.
  assert.match(String((await s.ask(token('e'), { model: HAIKU, stream: true, messages }, undefined, undefined, at)).error), /^day: /)

  // Unstreamed, the same, as Vertex answers it, none written when Jean warms the cache; Google's sign-in serves the hour, then is asked again.
  const plain = await s.ask(token('f'), { model: HAIKU, messages }, '198.51.100.7', undefined, at)
  assert.deepEqual(JSON.parse(plain.text).content, [{ type: 'text', text: 'Hi' }])
  assert.equal(s.calls.filter((call) => call.url.startsWith(VERTEX)).at(-1)?.url, `${VERTEX}/publishers/anthropic/models/${HAIKU}:rawPredict`)
  await s.ask(token('f'), { model: HAIKU, max_tokens: 0, messages }, '198.51.100.7', undefined, at)
  assert.equal(s.calls.filter((call) => call.url.startsWith(VERTEX)).at(-1)?.body.max_tokens, 0)
  assert.equal(s.calls.filter((call) => call.url === GOOGLE).length, 1)
  s.tick(3_600_000)
  assert.equal((await s.ask(token('g'), { model: HAIKU, messages }, '198.51.100.8', undefined, at)).status, 200)
  assert.equal(s.calls.filter((call) => call.url === GOOGLE).length, 2)
  // Vertex refusing the gateway, or Google its service account, is the gateway's matter, never the person's key.
  s.fakes.vertex = 403
  assert.equal((await s.ask(token('h'), { model: HAIKU, messages }, '198.51.100.9', undefined, at)).status, 503)
  // So are Google's own refusals, a quota or a version not enabled, said in the gateway's words; Claude's own pass as they are.
  s.fakes.vertex = 429
  const busy = await s.ask(token('h'), { model: HAIKU, messages }, '198.51.100.9', undefined, at)
  assert.deepEqual([busy.status, busy.error], [429, 'The brain is busy; try again in a moment.'])
  s.fakes.vertex = 404
  assert.deepEqual((await s.ask(token('h'), { model: HAIKU, messages }, '198.51.100.9', undefined, at)).status, 503)
  s.fakes.vertex = 529
  const overloaded = await s.ask(token('h'), { model: HAIKU, messages }, '198.51.100.9', undefined, at)
  assert.deepEqual([overloaded.status, JSON.parse(overloaded.text).error.type], [529, 'overloaded_error'])
  s.tick(3_600_000)
  s.fakes.google = false
  const sent = s.calls.filter((call) => call.url.startsWith(VERTEX)).length
  assert.equal((await s.ask(token('i'), { model: HAIKU, messages }, '198.51.100.10', undefined, at)).status, 503)
  assert.equal(s.calls.filter((call) => call.url.startsWith(VERTEX)).length, sent)
  // The world's address answers at Vertex's global endpoint, Gemini and Claude alike.
  Object.assign(s.fakes, { google: true, vertex: 200 })
  assert.equal((await s.ask(token('j'), { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }] }, '198.51.100.11')).status, 200)
  assert.equal(s.calls.at(-1)?.url, `${WORLD}/endpoints/openapi/chat/completions`)
  assert.equal((await s.ask(token('k'), { model: HAIKU, stream: true, messages }, '198.51.100.12', undefined, '/v1/messages')).status, 200)
  assert.equal(s.calls.at(-1)?.url, `${WORLD}/publishers/anthropic/models/${HAIKU}:streamRawPredict`)

  const world = setup()
  const none = await world.handle(new Request('https://gateway.jean.is/inference/eu/v1/models', { headers: { origin: ORIGIN, authorization: `Bearer ${token('e')}` } }))
  assert.equal(none.status, 404)
  assert.match((await none.json()).error.message, /^europe: /)
  assert.equal((await world.ask(token('e'), { model: HAIKU, messages }, undefined, undefined, at)).status, 404)
  assert.equal(world.sent().length, 0)
})
