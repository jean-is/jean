// SPDX-License-Identifier: MIT
// Jean's inference gateway (inference/, D784), against OpenRouter, Google's sign-in, Vertex AI and Stripe as fakes that
// keep what they were asked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inference, formOf, monthOf, placeOf, signed } from '../inference/inference.js'

const ORIGIN = 'https://jean.is'
const SECRET = 'whsec_test'
const FLASH = 'google/gemini-3.8-flash', SONNET = 'anthropic/claude-sonnet-5.5', HAIKU_EU = 'claude-haiku-5-5', SONNET_EU = 'claude-sonnet-5-5'
const HYDROGEN = 'google/gemini-4-hydrogen', CARBON = 'google/gemini-4-carbon'
const VERTEX = 'https://aiplatform.eu.rep.googleapis.test/v1/projects/jean/locations/eu', GOOGLE = 'https://oauth2.googleapis.test/token'
const token = (/** @type {string} */ c) => c.repeat(43)

/** Stripe's signature over a body, as its header carries it. @param {string} body @param {number} at */
async function signature(body, at, secret = SECRET) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const time = Math.floor(at / 1000)
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${time}.${body}`)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `t=${time},v1=${mac}`
}

/** An answer streamed as OpenRouter streams it, what it cost in its last chunk unless `cost` is null. @param {number | null} cost */
const streamed = (cost) => new Response([
  ': OPENROUTER PROCESSING\n\n',
  `data: ${JSON.stringify({ id: 'gen-1', choices: [{ delta: { content: 'Hel' } }] })}\n\n`,
  `data: ${JSON.stringify({ id: 'gen-1', choices: [{ delta: { content: 'lo' }, finish_reason: 'stop' }], ...(cost !== null && { usage: { prompt_tokens: 9, completion_tokens: 2, cost } }) })}\n\ndata: [DONE]\n\n`,
].join(''), { headers: { 'content-type': 'text/event-stream' } })

/** An answer streamed as Claude streams it on Vertex: what it read in its first event, what it wrote in its last. */
const claude = () => new Response([
  `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_1', usage: { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 1 } } })}\n\n`,
  `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } })}\n\n`,
  `event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } })}\n\n`,
  `event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`,
].join(''), { headers: { 'content-type': 'text/event-stream' } })

/** An answer streamed as Gemini streams it on Vertex's OpenAI-compatible address: what it used in its last chunk, its thinking apart. */
const gemini = () => new Response([
  `data: ${JSON.stringify({ id: 'g-1', choices: [{ index: 0, delta: { role: 'assistant', content: 'Hello' } }] })}\n\n`,
  `data: ${JSON.stringify({ id: 'g-1', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`,
  `data: ${JSON.stringify({ id: 'g-1', choices: [], usage: { prompt_tokens: 1100, prompt_tokens_details: { cached_tokens: 1000 }, completion_tokens: 4, completion_tokens_details: { reasoning_tokens: 16 } } })}\n\ndata: [DONE]\n\n`,
].join(''), { headers: { 'content-type': 'text/event-stream' } })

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
  const fakes = { cost: /** @type {number | null} */ (0.01), generation: /** @type {number | null} */ (0.03), status: 200, google: true, vertex: 200 }
  /** @type {typeof fetch} */
  const fake = async (input, init = {}) => {
    const url = String(input), method = init.method ?? 'GET'
    const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body, headers: new Headers(init.headers) })
    if (url.includes('stripe') && url.endsWith('/checkout/sessions')) return Response.json({ url: `https://checkout.stripe.com/c/pay/cs_${calls.length}` })
    if (url.includes('stripe') && url.endsWith('/billing_portal/sessions')) return Response.json({ url: 'https://billing.stripe.com/p/session/1' })
    // Google signs in a service account whose assertion its key signed, for an hour; Vertex answers whoever it signed in.
    if (url === GOOGLE) {
      const [head, claims, mac] = String(body.assertion).split('.')
      const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey, fromBase64url(mac), new TextEncoder().encode(`${head}.${claims}`))
      return good && fakes.google ? Response.json({ access_token: 'ya29.test', expires_in: 3599, token_type: 'Bearer' }) : Response.json({ error: 'invalid_grant' }, { status: 400 })
    }
    if (url.startsWith(VERTEX)) {
      // Claude's own refusals in Anthropic's shape, Google's in its own, in a list, as Vertex answers them.
      if (fakes.vertex === 529) return Response.json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, { status: 529 })
      if (fakes.vertex === 400) return Response.json([{ error: { code: 400, message: 'Function call is missing a thought_signature in functionCall parts.', status: 'INVALID_ARGUMENT' } }], { status: 400 })
      if (fakes.vertex !== 200) return Response.json([{ error: { code: fakes.vertex, message: 'Quota exceeded for aiplatform.googleapis.com/eu_multi_region_online_prediction_requests_per_base_model', status: 'RESOURCE_EXHAUSTED' } }], { status: fakes.vertex })
      if (url.endsWith('/endpoints/openapi/chat/completions')) {
        return body.stream ? gemini() : Response.json({ id: 'g-2', choices: [{ message: { role: 'assistant', content: 'Hi' } }], usage: { prompt_tokens: 100, completion_tokens: 2, completion_tokens_details: { reasoning_tokens: 18 } } })
      }
      return body.stream ? claude() : Response.json({ id: 'msg_2', type: 'message', content: [{ type: 'text', text: 'Hi' }], usage: { input_tokens: 100, output_tokens: 20 } })
    }
    if (url.endsWith('/models')) return Response.json({ data: [{ id: FLASH, name: 'Gemini 3.8 Flash', context_length: 1_000_000 }, { id: SONNET, name: 'Claude Sonnet 5.5' }, { id: 'x/other' }] })
    if (url.includes('/generation?id=')) return fakes.generation === null ? new Response(null, { status: 404 }) : Response.json({ data: { total_cost: fakes.generation } })
    if (url.endsWith('/chat/completions')) {
      if (fakes.status !== 200) return Response.json({ error: { code: fakes.status, message: 'Insufficient credits' } }, { status: fakes.status })
      return body.stream ? streamed(fakes.cost) : Response.json({ id: 'gen-2', choices: [{ message: { content: 'Hi' } }], usage: { cost: fakes.cost } })
    }
    return Response.json({})
  }
  const state = /** @type {import('../inference/inference.js').State} */ ({ format: 1, accounts: {} })
  let saved = 0
  const handle = inference({ origins: [ORIGIN], models: [FLASH, SONNET], free: { models: [FLASH] }, openrouter: { key: 'sk-or-gateway', api: 'https://openrouter.test/api/v1' },
    stripe: { key: 'sk_test', webhook: SECRET, price: 'price_plan', month: 'price_month', api: 'https://api.stripe.test/v1' }, ...more },
  { state, save: async () => { saved++ }, fetch: fake, now: () => clock, wait: async () => {} })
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
  const subscription = (/** @type {string} */ status, quantity = 1) => ({ id: 'sub_1', status, customer: 'cus_1', metadata: { account: Object.keys(state.accounts)[0] }, items: { data: [{ quantity }] } })
  /** Pays for the plan with this secret. @param {string} key */
  const pay = async (key, quantity = 1) => {
    await post('checkout', { token: key, back: `${ORIGIN}/` })
    await event('customer.subscription.created', subscription('active', quantity))
  }
  const sent = () => calls.filter((call) => call.url.endsWith('/chat/completions')).map((call) => call.body)
  return { handle, post, ask, event, pay, subscription, calls, sent, fakes, state, saved: () => saved, tick: (/** @type {number} */ ms) => { clock += ms }, now: () => clock }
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

test('without an account, a secret gets free AI at once: passed on asking for zero data retention, nothing kept, its cost counted', async () => {
  const s = setup()
  const models = await s.handle(new Request('https://inference.jean.is/v1/models', { headers: { authorization: `Bearer ${token('a')}`, origin: ORIGIN } }), { address: '203.0.113.9' })
  assert.deepEqual((await models.json()).data, [{ id: FLASH, name: 'Gemini 3.8 Flash', context_length: 1_000_000 }])
  const out = await s.ask(token('a'), { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 99_000, user: 'x', provider: { allow_fallbacks: true }, plugins: [{ id: 'web' }],
    tools: [{ type: 'function', function: { name: 'read' } }, { type: 'openrouter:web_search' }] })
  assert.equal(out.status, 200)
  assert.equal(out.headers.get('access-control-allow-origin'), ORIGIN)
  assert.match(out.text, /"Hel".*"lo"/s)
  const [sent] = s.sent()
  assert.deepEqual(sent.provider, { zdr: true, data_collection: 'deny' })
  assert.equal(sent.max_tokens, 16_000)
  assert.deepEqual(sent.tools, [{ type: 'function', function: { name: 'read' } }], 'OpenRouter’s own tools run outside zero data retention')
  assert.deepEqual([sent.user, sent.plugins, sent.usage, sent.stream_options], [undefined, undefined, { include: true }, { include_usage: true }])
  assert.equal(s.calls.find((call) => call.url.endsWith('/chat/completions'))?.headers.get('authorization'), 'Bearer sk-or-gateway')
  // The free AI is counted in memory alone: nothing written, nothing of the secret kept.
  assert.deepEqual(s.state.accounts, {})
  assert.equal(s.saved(), 0)
  // A version only plans have is refused.
  const sonnet = await s.ask(token('a'), { model: SONNET, messages: [] })
  assert.equal(sonnet.status, 400)
  assert.match(String(sonnet.error), /isn’t included/)
})

test('free AI has caps: a secret’s day, an address’s day, the secrets an address brings, everyone’s day; a new day starts over', async () => {
  const s = setup({ free: { models: [FLASH], day: 0.03, address: 0.05, everyone: 0.08, secrets: 3 } })
  s.fakes.cost = 0.01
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

test('a request whose cost the stream didn’t say is asked of OpenRouter, else counted at a guess; an aborted one too', async () => {
  const s = setup({ free: { models: [FLASH], day: 0.1 }, unknown: 0.05 })
  s.fakes.cost = null
  assert.equal((await s.ask(token('a'))).status, 200)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.ok(s.calls.some((call) => call.url === 'https://openrouter.test/api/v1/generation?id=gen-1'))
  assert.equal((await s.ask(token('a'))).status, 200, '0.03 of 0.1')
  s.fakes.generation = null
  assert.equal((await s.ask(token('a'))).status, 200)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.match(String((await s.ask(token('a'))).error), /^day: /, '0.06, and 0.05 for the one not told')
  // A reader that goes before the end: what the gateway read of the answer still counts.
  const t = setup({ free: { models: [FLASH], day: 0.02 } })
  t.fakes.cost = 0.02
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
  // OpenRouter refusing the gateway's own key is never the person's.
  s.fakes.status = 402
  const down = await s.ask(token('d'))
  assert.equal(down.status, 503)
})

test('paying on Stripe’s page ties the plan to the secret: its versions, its month’s cap, another month bought, and free again once it ends', async () => {
  const s = setup({ allowance: 0.05 })
  const out = await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })
  assert.match(out.json.url, /^https:\/\/checkout\.stripe\.com\//)
  const session = s.calls[0].body
  assert.equal(session.mode, 'subscription')
  assert.equal(session['line_items[0][price]'], 'price_plan')
  assert.equal(session['subscription_data[trial_period_days]'], '14')
  assert.equal(session.success_url, `${ORIGIN}/?included`)
  assert.ok(!JSON.stringify(s.state).includes(token('a')), 'only the secret’s hash is kept')
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' })
  assert.equal(await s.event('customer.subscription.created', s.subscription('trialing')), 200)
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'live', owner: true, seats: 1 })
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })).status, 409, 'paid, it isn’t sold again')

  s.fakes.cost = 0.02
  assert.equal((await s.ask(token('a'), { model: SONNET, stream: false, messages: [] })).status, 200)
  for (let at = 0; at < 2; at++) assert.equal((await s.ask(token('a'))).status, 200)
  const month = await s.ask(token('a'))
  assert.equal(month.status, 402)
  assert.match(String(month.error), /^month: /)
  await s.handle.flush()
  assert.equal(s.state.accounts[Object.keys(s.state.accounts)[0]].members[0].used, 0.06)

  // Another month's AI, paid on its own page, doubles this month's.
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/`, kind: 'month' })
  const bought = s.calls.at(-1)?.body
  assert.equal(bought.mode, 'payment')
  assert.equal(bought['line_items[0][price]'], 'price_month')
  await s.event('checkout.session.completed', { payment_status: 'paid', metadata: { kind: 'month', account: bought['metadata[account]'], member: bought['metadata[member]'] } })
  assert.equal((await s.ask(token('a'))).status, 200)
  // A new month starts from nothing, with the plan's alone.
  s.tick(25 * 86_400_000)
  assert.notEqual(monthOf(s.now()), '2027-03')
  await s.handle.sweep()
  assert.deepEqual(s.state.accounts[Object.keys(s.state.accounts)[0]].members[0], { hash: s.state.accounts[Object.keys(s.state.accounts)[0]].members[0].hash })
  assert.equal((await s.ask(token('a'), { model: SONNET, messages: [] })).status, 200)
  assert.equal((await s.post('checkout', { token: token('q'), back: `${ORIGIN}/`, kind: 'month' })).status, 409, 'only a live plan buys a month')

  // Unpaid, it's free AI again: Sonnet refused, Flash answered.
  await s.event('customer.subscription.updated', s.subscription('unpaid'))
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'ended' })
  assert.equal((await s.ask(token('a'), { model: SONNET, messages: [] })).status, 400)
  assert.equal((await s.ask(token('a'))).status, 200)
  await s.event('customer.subscription.updated', s.subscription('past_due'))
  assert.equal((await s.ask(token('a'), { model: SONNET, messages: [] })).status, 200, 'a payment tried again still answers')
  await s.event('customer.subscription.deleted', s.subscription('canceled'))
  assert.equal((await s.ask(token('a'), { model: SONNET, messages: [] })).status, 400)
})

test('a team: whoever paid invites, each colleague’s Jean joins while seats are left, and only the payer sees invoices', async () => {
  const s = setup()
  await s.pay(token('a'), 2)
  const { invite } = (await s.post('invite', { token: token('a') })).json
  assert.match(invite, /^[\w-]{43}$/)
  assert.deepEqual((await s.post('join', { invite, token: token('b') })).json, { state: 'joined' })
  assert.deepEqual((await s.post('claim', { token: token('b') })).json, { state: 'live', owner: false, seats: 2 })
  assert.equal((await s.ask(token('b'), { model: SONNET, messages: [] })).status, 200)
  assert.deepEqual((await s.post('join', { invite, token: token('c') })).json, { state: 'full' })
  assert.equal((await s.post('invite', { token: token('b') })).status, 403)
  assert.equal((await s.post('portal', { token: token('b'), back: `${ORIGIN}/` })).status, 403)
  assert.equal((await s.post('portal', { token: token('a'), back: `${ORIGIN}/` })).json.url, 'https://billing.stripe.com/p/session/1')
  // A seat fewer: the last to join has the free AI; a new invitation, and the old one no longer works.
  await s.event('customer.subscription.updated', s.subscription('active', 1))
  assert.deepEqual((await s.post('claim', { token: token('b') })).json, { state: 'full' })
  assert.equal((await s.ask(token('b'), { model: SONNET, messages: [] })).status, 400)
  await s.post('invite', { token: token('a') })
  assert.equal((await s.post('join', { invite, token: token('d') })).status, 404)
})

test('the plans’ actions want Jean’s origin, an address back there, a signed event; a checkout never paid is forgotten after a month', async () => {
  const s = setup()
  assert.equal((await s.post('claim', { token: token('z') })).status, 404)
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` }, 'https://evil.example')).status, 403)
  assert.equal((await s.post('checkout', { token: token('a'), back: 'https://evil.example/' })).status, 400)
  assert.equal((await s.post('claim', { token: 'short' })).status, 400)
  await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })
  assert.equal(await s.event('customer.subscription.created', s.subscription('active'), (body, at) => signature(body, at, 'wrong')), 400)
  assert.deepEqual((await s.post('claim', { token: token('a') })).json, { state: 'waiting' })
  s.tick(31 * 86_400_000)
  await s.handle.sweep()
  assert.deepEqual(s.state.accounts, {})
})

test('without plans or free AI, the gateway says so', async () => {
  const s = setup({ stripe: undefined, free: undefined })
  const about = await s.handle(new Request('https://inference.jean.is/'))
  assert.deepEqual(await about.json(), { format: 1, free: false, plans: false, europe: false })
  assert.equal((await s.post('checkout', { token: token('a'), back: `${ORIGIN}/` })).status, 404)
  assert.match(String((await s.ask(token('a'))).error), /^plan: /)
})

test('from Europe: at /eu/v1, Gemini on Vertex AI’s European multi-region answers in OpenAI’s chat completions, through its OpenAI-compatible address, counted at its prices there, its thinking too; without it, none', async () => {
  // A free day just under what one request costs there: 100 read, 1,000 read from the cache, 4 written and 16 thought, at Hydrogen's prices.
  const europe = { api: VERTEX, account: ACCOUNT, models: { [HYDROGEN]: { input: 1.65, output: 8.25, window: 1_048_576 }, [CARBON]: { input: 4.4, output: 22 } } }
  const s = setup({ models: [FLASH, SONNET, HYDROGEN, CARBON], free: { models: [FLASH, HYDROGEN], day: 0.00049 }, europe })
  // Listed in OpenAI's shape and Anthropic's at once, the versions there alone; the world's list has its own, those answered there too.
  const list = async (/** @type {string} */ at) => (await (await s.handle(new Request(`https://inference.jean.is${at}`, { headers: { origin: ORIGIN, authorization: `Bearer ${token('e')}` } }))).json()).data
  assert.deepEqual(await list('/eu/v1/models'), [{ type: 'model', id: HYDROGEN, name: HYDROGEN, display_name: HYDROGEN, context_length: 1_048_576, max_input_tokens: 1_048_576 }])
  assert.deepEqual((await list('/v1/models')).map((/** @type {{ id: string }} */ model) => model.id), [FLASH, HYDROGEN])

  const at = '/eu/v1/chat/completions', messages = [{ role: 'user', content: 'Hi' }]
  // A version allowed but not answered from Europe is refused there, a plan's is refused without one.
  assert.match(String((await s.ask(token('e'), { model: FLASH, stream: true, messages }, undefined, undefined, at)).error), /isn’t answered from Europe/)
  assert.match(String((await s.ask(token('e'), { model: CARBON, stream: true, messages }, undefined, undefined, at)).error), /isn’t included/)

  // As Jean sends it to OpenRouter: its routing, its thinking, its search, a function, and two calls another version made,
  // without Gemini's signature.
  const tools = [{ type: 'openrouter:web_search', parameters: { max_uses: 3 } }, { type: 'function', function: { name: 'read', parameters: { type: 'object' } } }]
  const calls = ['c1', 'c2'].map((id) => ({ id, type: 'function', function: { name: 'read', arguments: '{}' } }))
  const turn = [...messages, { role: 'assistant', content: '', tool_calls: calls }, { role: 'tool', tool_call_id: 'c1', content: 'x' }, { role: 'tool', tool_call_id: 'c2', content: 'y' }]
  const answered = await s.ask(token('e'), { model: HYDROGEN, stream: true, max_tokens: 64_000, provider: { zdr: true }, reasoning: { effort: 'low' }, usage: { include: true }, tools, messages: turn }, undefined, undefined, at)
  assert.equal(answered.status, 200)
  assert.match(answered.text, /"content":"Hello"/)
  const [vertex] = s.calls.filter((call) => call.url.startsWith(VERTEX))
  assert.equal(vertex.url, `${VERTEX}/endpoints/openapi/chat/completions`)
  assert.equal(vertex.headers.get('authorization'), 'Bearer ya29.test')
  // Only what Vertex reads: OpenAI's thinking, the longest answer, the request's functions alone, what it used told, and
  // Google's word for the turn's first call's signature.
  const skip = { google: { thought_signature: 'skip_thought_signature_validator' } }
  assert.deepEqual(vertex.body, { model: HYDROGEN, stream: true, max_tokens: 16_000, reasoning_effort: 'low', stream_options: { include_usage: true }, tools: [tools[1]],
    messages: [messages[0], { role: 'assistant', content: '', tool_calls: [{ ...calls[0], extra_content: skip }, calls[1]] }, turn[2], turn[3]] })
  // What it read, from the cache too, wrote and thought is counted: today's free AI is used up, nothing asked of OpenRouter.
  assert.match(String((await s.ask(token('e'), { model: HYDROGEN, stream: true, messages }, undefined, undefined, at)).error), /^day: /)
  assert.ok(!s.calls.some((call) => call.url.startsWith('https://openrouter.test') && call.method === 'POST'))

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
  const europe = { api: `${VERTEX}/`, account: ACCOUNT, models: { [HAIKU_EU]: { input: 0.11, output: 0.55, window: 1_000_000 }, [SONNET_EU]: { input: 2.2, output: 11 } } }
  const s = setup({ models: [FLASH, SONNET, HAIKU_EU, SONNET_EU], free: { models: [FLASH, HAIKU_EU], day: 0.00003 }, europe })
  assert.equal((await (await s.handle(new Request('https://inference.jean.is/'))).json()).europe, true)
  // Listed as Anthropic lists them too, the versions there alone.
  const list = async (/** @type {string} */ at) => (await (await s.handle(new Request(`https://inference.jean.is${at}`, { headers: { origin: ORIGIN, 'x-api-key': token('e') } }))).json()).data
  assert.deepEqual(await list('/eu/v1/models?limit=100'), [{ type: 'model', id: HAIKU_EU, name: HAIKU_EU, display_name: HAIKU_EU, context_length: 1_000_000, max_input_tokens: 1_000_000 }])

  const at = '/eu/v1/messages', messages = [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }]
  // A version allowed but not answered from Europe is refused there, a plan's is refused without one; Anthropic's shape isn't the world's.
  assert.match(String((await s.ask(token('e'), { model: FLASH, stream: true, messages }, undefined, undefined, at)).error), /isn’t answered from Europe/)
  assert.match(String((await s.ask(token('e'), { model: SONNET_EU, stream: true, messages }, undefined, undefined, at)).error), /isn’t included/)
  assert.equal((await s.ask(token('e'), { model: FLASH, stream: true, messages }, undefined, undefined, '/v1/messages')).status, 404)

  // As Jean sends it: automatic caching, Anthropic's own search, a tool streamed eagerly, refusal fallbacks and a beta's field.
  const tools = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }, { name: 'read', description: 'Read a file.', input_schema: { type: 'object' }, eager_input_streaming: true }]
  const answered = await s.ask(token('e'), { model: HAIKU_EU, max_tokens: 64_000, stream: true, system: [{ type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral' } }],
    cache_control: { type: 'ephemeral' }, fallbacks: 'default', metadata: { user_id: 'x' }, tools, messages }, undefined, undefined, at)
  assert.equal(answered.status, 200)
  assert.match(answered.text, /"text":"Hello"/)
  const [signIn] = s.calls.filter((call) => call.url === GOOGLE)
  assert.equal(signIn.body.grant_type, 'urn:ietf:params:oauth:grant-type:jwt-bearer')
  const claims = JSON.parse(new TextDecoder().decode(fromBase64url(signIn.body.assertion.split('.')[1])))
  assert.deepEqual([claims.iss, claims.aud, claims.scope, claims.exp - claims.iat], [ACCOUNT.client_email, GOOGLE, 'https://www.googleapis.com/auth/cloud-platform', 3600])
  const [vertex] = s.calls.filter((call) => call.url.startsWith(VERTEX))
  assert.equal(vertex.url, `${VERTEX}/publishers/anthropic/models/${HAIKU_EU}:streamRawPredict`)
  assert.equal(vertex.headers.get('authorization'), 'Bearer ya29.test')
  // Only what Vertex takes: the version in the address, the longest answer, its own tools alone, the cache's breakpoint on the last block.
  assert.deepEqual(vertex.body, { anthropic_version: 'vertex-2023-10-16', max_tokens: 16_000, stream: true, system: [{ type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral' } }],
    tools: [{ name: 'read', description: 'Read a file.', input_schema: { type: 'object' } }], messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi', cache_control: { type: 'ephemeral' } }] }] })
  // What it read, from the cache too, and wrote is counted: today's free AI is used up, nothing asked of OpenRouter.
  assert.match(String((await s.ask(token('e'), { model: HAIKU_EU, stream: true, messages }, undefined, undefined, at)).error), /^day: /)
  assert.ok(!s.calls.some((call) => call.url.includes('/generation')))

  // Unstreamed, the same, as Vertex answers it, none written when Jean warms the cache; Google's sign-in serves the hour, then is asked again.
  const plain = await s.ask(token('f'), { model: HAIKU_EU, messages }, '198.51.100.7', undefined, at)
  assert.deepEqual(JSON.parse(plain.text).content, [{ type: 'text', text: 'Hi' }])
  assert.equal(s.calls.filter((call) => call.url.startsWith(VERTEX)).at(-1)?.url, `${VERTEX}/publishers/anthropic/models/${HAIKU_EU}:rawPredict`)
  await s.ask(token('f'), { model: HAIKU_EU, max_tokens: 0, messages }, '198.51.100.7', undefined, at)
  assert.equal(s.calls.filter((call) => call.url.startsWith(VERTEX)).at(-1)?.body.max_tokens, 0)
  assert.equal(s.calls.filter((call) => call.url === GOOGLE).length, 1)
  s.tick(3_600_000)
  assert.equal((await s.ask(token('g'), { model: HAIKU_EU, messages }, '198.51.100.8', undefined, at)).status, 200)
  assert.equal(s.calls.filter((call) => call.url === GOOGLE).length, 2)
  // Vertex refusing the gateway, or Google its service account, is the gateway's matter, never the person's key.
  s.fakes.vertex = 403
  assert.equal((await s.ask(token('h'), { model: HAIKU_EU, messages }, '198.51.100.9', undefined, at)).status, 503)
  // So are Google's own refusals, a quota or a version not enabled, said in the gateway's words; Claude's own pass as they are.
  s.fakes.vertex = 429
  const busy = await s.ask(token('h'), { model: HAIKU_EU, messages }, '198.51.100.9', undefined, at)
  assert.deepEqual([busy.status, busy.error], [429, 'The brain is busy; try again in a moment.'])
  s.fakes.vertex = 404
  assert.deepEqual((await s.ask(token('h'), { model: HAIKU_EU, messages }, '198.51.100.9', undefined, at)).status, 503)
  s.fakes.vertex = 529
  const overloaded = await s.ask(token('h'), { model: HAIKU_EU, messages }, '198.51.100.9', undefined, at)
  assert.deepEqual([overloaded.status, JSON.parse(overloaded.text).error.type], [529, 'overloaded_error'])
  s.tick(3_600_000)
  s.fakes.google = false
  const sent = s.calls.filter((call) => call.url.startsWith(VERTEX)).length
  assert.equal((await s.ask(token('i'), { model: HAIKU_EU, messages }, '198.51.100.10', undefined, at)).status, 503)
  assert.equal(s.calls.filter((call) => call.url.startsWith(VERTEX)).length, sent)
  // The world's address answers as before.
  assert.equal((await s.ask(token('j'), { model: FLASH, stream: true, messages: [{ role: 'user', content: 'Hi' }] }, '198.51.100.11')).status, 200)
  assert.equal(s.calls.filter((call) => call.url.endsWith('/chat/completions')).at(-1)?.url, 'https://openrouter.test/api/v1/chat/completions')

  const world = setup()
  const none = await world.handle(new Request('https://inference.jean.is/eu/v1/models', { headers: { origin: ORIGIN, authorization: `Bearer ${token('e')}` } }))
  assert.equal(none.status, 404)
  assert.match((await none.json()).error.message, /^europe: /)
  assert.equal((await world.ask(token('e'), { model: HAIKU_EU, messages }, undefined, undefined, at)).status, 404)
  assert.equal(world.sent().length, 0)
})
