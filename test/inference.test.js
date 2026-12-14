// SPDX-License-Identifier: MIT
// Jean's inference gateway (inference/, D784), against Google's sign-in, Vertex AI at its global endpoint and its European
// multi-region, and Stripe, as fakes that keep what they were asked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inference, formOf, placeOf, signed } from '../inference/inference.js'

const ORIGIN = 'https://jean.is'
const SECRET = 'whsec_test'
const FLASH = 'google/gemini-3.8-flash', HYDROGEN = 'google/gemini-4-hydrogen', CARBON = 'google/gemini-4-carbon', HAIKU = 'claude-haiku-5-5', SONNET = 'claude-sonnet-5-5'
const WORLD = 'https://aiplatform.googleapis.test/v1/projects/jean/locations/global', VERTEX = 'https://aiplatform.eu.rep.googleapis.test/v1/projects/jean/locations/eu'
const GOOGLE = 'https://oauth2.googleapis.test/token'
const token = (/** @type {string} */ c) => c.repeat(43)

/** Stripe's signature over a body, as its header carries it. @param {string} body @param {number} at */
async function signature(body, at, secret = SECRET) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const time = Math.floor(at / 1000)
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${time}.${body}`)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `t=${time},v1=${mac}`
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
  const fakes = { told: true, google: true, vertex: 200, units: 10 }
  /** Stripe's checkouts, by id, as it made them. @type {string[]} */
  const sessions = []
  /** @type {typeof fetch} */
  const fake = async (input, init = {}) => {
    const url = String(input), method = init.method ?? 'GET'
    const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body, headers: new Headers(init.headers) })
    if (url.includes('stripe') && url.endsWith('/checkout/sessions')) {
      sessions.push(`cs_${calls.length}`)
      return Response.json({ id: sessions.at(-1), url: `https://checkout.stripe.com/c/pay/${sessions.at(-1)}` })
    }
    // The units bought, as the person left them on Stripe's page.
    if (url.includes('stripe') && url.endsWith('/line_items')) return Response.json({ data: [{ quantity: fakes.units }] })
    if (url.includes('stripe') && url.endsWith('/billing_portal/sessions')) return Response.json({ url: 'https://billing.stripe.com/p/session/1' })
    // Google signs in a service account whose assertion its key signed, for an hour; Vertex answers whoever it signed in.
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
  const handle = inference({ origins: [ORIGIN], models: [FLASH, CARBON], free: { models: [FLASH], gift: 0 }, credit: 0.0001, google: { account: ACCOUNT, world: { api: WORLD, models: PRICES } },
    stripe: { key: 'sk_test', webhook: SECRET, price: 'price_credits', footer: 'Move these credits: {link}', api: 'https://api.stripe.test/v1' }, ...more },
  { state, save: async () => { saved++ }, fetch: fake, now: () => clock })
  /** @param {string} action @param {Record<string, string>} body */
  const post = async (action, body, origin = ORIGIN) => {
    const response = await handle(new Request(`https://inference.jean.is/${action}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }), { address: '203.0.113.9' })
    return { status: response.status, json: await response.json().catch(() => null), headers: response.headers }
  }
  /**
   * A request to the brain, read whole. @param {string} key @param {Record<string, any>} [body] @param {string} [address]
   * @param {Record<string, string>} [headers] @param {string} [at] where on the gateway: from Europe, /eu/v1/messages, the key as Anthropic's
   */
  const ask = async (key, body = { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }] }, address = '203.0.113.9', headers = { origin: ORIGIN }, at = '/v1/chat/completions') => {
    const keyed = at.endsWith('/messages') ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { authorization: `Bearer ${key}` }
    const response = await handle(new Request(`https://inference.jean.is${at}`, { method: 'POST', headers: { ...keyed, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), { address })
    const text = await response.text()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { status: response.status, text, error: /** @type {string | undefined} */ (JSON.parse(text.startsWith('{') ? text : '{}').error?.message), headers: response.headers }
  }
  /** One of Stripe's events, signed. @param {string} type @param {Record<string, any>} object */
  const event = async (type, object, sign = signature) => {
    const body = JSON.stringify({ id: 'evt_1', type, data: { object } })
    return (await handle(new Request('https://inference.jean.is/webhook', { method: 'POST', headers: { 'stripe-signature': await sign(body, clock) }, body }))).status
  }
  /** A checkout Stripe made, paid, as its event carries it: the first, or the nth. */
  const paid = (n = 1) => ({ id: sessions[n - 1], object: 'checkout.session', payment_status: 'paid', customer: 'cus_1', metadata: { account: Object.keys(state.accounts)[0] } })
  /** Buys credits with this secret, so many units of a hundred. @param {string} key */
  const buy = async (key, units = 10) => {
    await post('checkout', { token: key, back: `${ORIGIN}/` })
    fakes.units = units
    await event('checkout.session.completed', paid(sessions.length))
  }
  /** What a secret has left to spend. @param {string} key */
  const balance = async (key) => (await post('balance', { token: key })).json
  const sent = () => calls.filter((call) => call.url.endsWith('/chat/completions')).map((call) => call.body)
  return { handle, post, ask, event, paid, buy, balance, calls, sessions, sent, fakes, state, saved: () => saved, tick: (/** @type {number} */ ms) => { clock += ms }, now: () => clock }
}

test('Stripe reads parameters nested in brackets', () => {
  assert.equal(String(formOf({ mode: 'payment', line_items: [{ price: 'p', quantity: 1 }], metadata: { a: 'b' }, skip: undefined })),
    'mode=payment&line_items%5B0%5D%5Bprice%5D=p&line_items%5B0%5D%5Bquantity%5D=1&metadata%5Ba%5D=b')
})

test('only a body Stripe signed, lately, is heard', async () => {
  const at = Date.now()
  assert.ok(await signed('{}', await signature('{}', at), SECRET, at))
  assert.ok(!(await signed('{"x":1}', await signature('{}', at), SECRET, at)))
  assert.ok(!(await signed('{}', await signature('{}', at, 'other'), SECRET, at)))
  assert.ok(!(await signed('{}', await signature('{}', at), SECRET, at + 600_000)))
})

test('an address is counted as one machine holds it: IPv4 whole, IPv6 by its /64', () => {
  assert.equal(placeOf('203.0.113.9'), '203.0.113.9')
  assert.equal(placeOf('::ffff:203.0.113.9'), '203.0.113.9')
  assert.equal(placeOf('2001:db8:1:2:aaaa::1'), placeOf('2001:db8:1:2:bbbb::9'))
  assert.notEqual(placeOf('2001:db8:1:2::1'), placeOf('2001:db8:1:3::1'))
})

test('without an account, a secret gets free AI at once: passed to Vertex AI’s global endpoint as the service account, nothing kept, its cost counted', async () => {
  const s = setup()
  const models = await s.handle(new Request('https://inference.jean.is/v1/models', { headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN } }), { address: '203.0.113.9' })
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
  const response = await t.handle(new Request('https://inference.jean.is/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN }, body: JSON.stringify({ model: FLASH, stream: true, messages: [] }) }), { address: '1.1.1.1' })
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
  const open = await Promise.all([0, 1, 2].map(() => s.handle(new Request('https://inference.jean.is/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${token('b')}` }, body: JSON.stringify({ model: FLASH, stream: true, messages: [] }) }), { address: '1.1.1.1' })))
  const fourth = await s.ask(token('b'), undefined, '1.1.1.1')
  assert.equal(fourth.status, 429)
  assert.equal(fourth.headers.get('retry-after'), '5')
  await Promise.all(open.map((response) => response.text()))
  assert.equal((await s.ask(token('b'), undefined, '1.1.1.1')).status, 200)
  for (let at = 0; at < 60; at++) await s.handle(new Request('https://inference.jean.is/v1/models', { headers: { authorization: `Bearer ${token('c')}` } }), { address: '9.9.9.9' })
  assert.equal((await s.ask(token('c'), undefined, '9.9.9.9')).status, 429)
  const preflight = await s.handle(new Request('https://inference.jean.is/v1/chat/completions', { method: 'OPTIONS', headers: { origin: ORIGIN } }))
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
  const models = await s.handle(new Request('https://inference.jean.is/v1/models', { headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN } }), { address: '203.0.113.9' })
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

test('credits bought on Stripe’s page are the secret’s: counted once Stripe says it was paid, once, spent as it asks, more bought on top, gone after a year', async () => {
  const s = setup()
  const out = await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })
  assert.match(out.json.url, /^https:\/\/checkout\.stripe\.com\//)
  const session = s.calls[0].body
  assert.equal(session.mode, 'payment')
  assert.deepEqual([session['line_items[0][price]'], session['line_items[0][quantity]'], session['line_items[0][adjustable_quantity][enabled]'], session['line_items[0][adjustable_quantity][minimum]'], session['line_items[0][adjustable_quantity][maximum]']], ['price_credits', '10', 'true', '5', '250'])
  assert.equal(session.customer_creation, 'always')
  assert.equal(session['invoice_creation[enabled]'], 'true')
  // The invoice carries the address that moves the credits to another device.
  assert.match(session['invoice_creation[invoice_data][footer]'], /^Move these credits: https:\/\/jean\.is\/\?recover=[\w-]{43}$/)
  assert.equal(session.success_url, `${ORIGIN}/?included`)
  assert.ok(!JSON.stringify(s.state).includes(token('a')), 'only the secret’s hash is kept')
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' })
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /, 'nothing paid yet')

  // Three units, as the person left them on Stripe's page: 300 credits, counted once however often Stripe says it.
  s.fakes.units = 3
  assert.equal(await s.event('checkout.session.completed', { ...s.paid(), payment_status: 'unpaid' }), 200)
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' }, 'a slower means isn’t paid yet')
  assert.equal(await s.event('checkout.session.async_payment_succeeded', s.paid()), 200)
  assert.equal(await s.event('checkout.session.completed', s.paid()), 200)
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'live', owner: true })
  assert.deepEqual(await s.balance(token('a')), { credits: 300, owner: true })

  // Spent as it asks, Carbon 200 credits a request; past them, the last request's cost carried.
  assert.equal((await s.ask(token('a'), { model: CARBON, stream: false, messages: [] })).status, 200)
  assert.equal((await s.ask(token('a'), { model: CARBON, stream: true, messages: [] })).status, 200)
  const spent = await s.ask(token('a'), { model: CARBON, messages: [] })
  assert.equal(spent.status, 402)
  assert.match(String(spent.error), /^credits: /)
  assert.deepEqual(await s.balance(token('a')), { credits: 0, owner: true })
  await s.handle.flush()
  const account = Object.values(s.state.accounts)[0]
  assert.deepEqual([account.credits, account.members[0].used], [-100, 400])
  // Flash still answers, from today's free AI.
  assert.equal((await s.ask(token('a'))).status, 200)

  // More, bought as the same customer, adds to what is left, what was carried taken from it.
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })
  assert.equal(s.calls.filter((call) => call.url.endsWith('/checkout/sessions')).at(-1)?.body.customer, 'cus_1')
  s.fakes.units = 10
  await s.event('checkout.session.completed', s.paid(2))
  assert.deepEqual(await s.balance(token('a')), { credits: 900, owner: true })
  // A year after the last bought, what is left ends.
  s.tick(366 * 86_400_000)
  assert.deepEqual(await s.balance(token('a')), { credits: 0, owner: true })
  await s.handle.sweep()
  assert.equal(Object.values(s.state.accounts)[0].credits, 0)
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /)
})

test('a team: whoever bought invites, each colleague’s Jean joins and spends the same credits, and only the buyer buys more and sees invoices', async () => {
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
  assert.equal((await s.post('checkout', { token: token('b'), back: `${ORIGIN}/` })).status, 409)
  assert.equal((await s.post('invite', { token: token('b') })).status, 403)
  assert.equal((await s.post('portal', { token: token('b'), back: `${ORIGIN}/` })).status, 403)
  assert.equal((await s.post('portal', { token: token('a'), back: `${ORIGIN}/` })).json.url, 'https://billing.stripe.com/p/session/1')
  // Someone else's credits can't be joined; a new invitation, and the old one no longer works.
  const t = setup()
  await t.buy(token('c'))
  assert.equal((await s.post('join', { invite, token: token('a') })).status, 200, 'the buyer is in already')
  await s.post('invite', { token: token('a') })
  assert.equal((await s.post('join', { invite, token: token('d') })).status, 404)
})

test('the address on an invoice moves the credits to another device: whoever bought is the new secret, and the lost one spends nothing', async () => {
  const s = setup()
  await s.buy(token('a'))
  const footer = s.calls.find((call) => call.url.endsWith('/checkout/sessions'))?.body['invoice_creation[invoice_data][footer]']
  const code = new URL(String(footer).replace(/^Move these credits: /, '')).searchParams.get('recover') ?? ''
  assert.deepEqual((await s.post('recover', { code, token: token('n') })).json, { state: 'recovered' })
  assert.deepEqual((await s.post('claim', { token: token('n') })).json, { state: 'live', owner: true })
  assert.deepEqual(await s.balance(token('n')), { credits: 1000, owner: true })
  assert.match(String((await s.ask(token('a'), { model: CARBON, messages: [] })).error), /^credits: /)
  assert.equal((await s.post('invite', { token: token('n') })).status, 200)
  // A code no paid invoice carries: one made up, one from a checkout never paid.
  assert.equal((await s.post('recover', { code: 'x'.repeat(43), token: token('m') })).status, 404)
  await s.post('checkout', { token: token('n'), back: `${ORIGIN}/` })
  const unpaid = s.calls.filter((call) => call.url.endsWith('/checkout/sessions')).at(-1)?.body['invoice_creation[invoice_data][footer]']
  assert.equal((await s.post('recover', { code: new URL(String(unpaid).replace(/^Move these credits: /, '')).searchParams.get('recover') ?? '', token: token('m') })).status, 404)
  // Without words for the invoice, no address on it.
  const t = setup({ stripe: { key: 'sk_test', webhook: SECRET, price: 'price_credits', api: 'https://api.stripe.test/v1' } })
  await t.post('checkout', { token: token('a'), back: `${ORIGIN}/` })
  assert.equal(t.calls[0].body['invoice_creation[invoice_data][footer]'], undefined)
})

test('the actions for credits want Jean’s origin, an address back there, a signed event; a checkout never paid is forgotten after a month', async () => {
  const s = setup()
  assert.equal((await s.post('claim', { token: token('z') })).status, 404)
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` }, 'https://evil.example')).status, 403)
  assert.equal((await s.post('checkout', { token: token('a'), back: 'https://evil.example/' })).status, 400)
  assert.equal((await s.post('claim', { token: 'short' })).status, 400)
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })
  assert.equal(await s.event('checkout.session.completed', s.paid(), (body, at) => signature(body, at, 'wrong')), 400)
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' })
  s.tick(31 * 86_400_000)
  await s.handle.sweep()
  assert.deepEqual(s.state.accounts, {})
})

test('without credits to buy or free AI, the gateway says so', async () => {
  const s = setup({ stripe: undefined, free: undefined })
  const about = await s.handle(new Request('https://inference.jean.is/'))
  assert.deepEqual(await about.json(), { format: 1, free: false, credits: false, europe: false })
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })).status, 404)
  assert.deepEqual(await s.balance(token('a')), { credits: 0 })
  assert.match(String((await s.ask(token('a'))).error), /^credits: /)
})

test('from Europe: at /eu/v1, Gemini on Vertex AI’s European multi-region answers in OpenAI’s chat completions, through its OpenAI-compatible address, counted at its prices there, its thinking too; without it, none', async () => {
  // A free day just under what one request costs there: 100 read, 1,000 read from the cache, 4 written and 16 thought, at Hydrogen's prices.
  const europe = { api: VERTEX, models: { [HYDROGEN]: { input: 1.65, output: 8.25, window: 1_048_576 }, [CARBON]: { input: 4.4, output: 22 } } }
  const s = setup({ models: [FLASH, HYDROGEN, CARBON], free: { models: [FLASH, HYDROGEN], day: 0.00049, gift: 0 }, google: { account: ACCOUNT, world: { api: WORLD, models: PRICES }, europe } })
  // Listed in OpenAI's shape and Anthropic's at once, the versions there alone; the world's list has its own.
  const list = async (/** @type {string} */ at) => (await (await s.handle(new Request(`https://inference.jean.is${at}`, { headers: { origin: ORIGIN, authorization: `Bearer ${token('e')}` } }))).json()).data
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
  assert.equal((await (await s.handle(new Request('https://inference.jean.is/'))).json()).europe, true)
  // Listed as Anthropic lists them too, the versions there alone.
  const list = async (/** @type {string} */ at) => (await (await s.handle(new Request(`https://inference.jean.is${at}`, { headers: { origin: ORIGIN, 'x-api-key': token('e') } }))).json()).data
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
  const none = await world.handle(new Request('https://inference.jean.is/eu/v1/models', { headers: { origin: ORIGIN, authorization: `Bearer ${token('e')}` } }))
  assert.equal(none.status, 404)
  assert.match((await none.json()).error.message, /^europe: /)
  assert.equal((await world.ask(token('e'), { model: HAIKU, messages }, undefined, undefined, at)).status, 404)
  assert.equal(world.sent().length, 0)
})
