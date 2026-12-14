// SPDX-License-Identifier: MIT
// Jean's inference gateway (D784): AI for whoever has no key of their own, run by Warehouse SAS at inference.jean.is, or
// by an organisation for its people. Jean sends its requests here as to any OpenAI-compatible brain, a secret of its own
// (32 random bytes, made on the device) as the key; the gateway passes each to Vertex AI, Google Cloud's Model Garden, as
// the project's service account (`google`), and counts what it cost from what the answer says it used, at the prices
// configured for each version. It keeps no request, no answer and no log of either. On disk: for a secret that used its
// welcome credits within a month, its SHA-256 and what is left of them; for those who bought credits, their secrets'
// SHA-256, the credits left, what each member spent, and the customer's id at Stripe. Today's free AI stays in memory.
//
// Each secret has free AI each day: so much for it, for its address and for everyone, and so many new secrets an address
// may bring a day. Past its day, welcome credits, once (`free.gift`), then credits bought on Stripe's own page (`stripe`
// in config), a hundred to a unit of its price, from five units: each request spends what it cost, `credit` US dollars
// of AI a credit. They last a year from the last bought, and a team shares them, each colleague's Jean joining with an
// invitation; a link on each invoice moves them to another device. Everyone is held to so many requests a minute from an
// address, a few at once for a secret, the versions allowed and the longest answer. Vertex's global endpoint answers at
// /v1 (`world`), and its European multi-region at /eu/v1 (`europe`), where Google processes requests in the EU alone:
// Gemini in OpenAI's chat completions, through Vertex's OpenAI-compatible address, or Claude in Anthropic's own Messages,
// once Google gives the project its quota. The versions are named as Vertex names them.
//
//   GET  <gateway>                       { format: 1, free, credits, europe }
//   GET  <gateway>/v1/models             the versions this secret may use, in OpenAI's shape and Anthropic's at once
//   POST <gateway>/v1/chat/completions   a request in OpenAI's chat completions, streamed or not. Refused with 402 when
//                                        nothing pays for it, its message opening with why: day (today's free AI, from
//                                        this secret or address), busy (everyone's free AI today), credits (none left)
//   POST <gateway>/v1/messages           a request in Anthropic's Messages, for Claude, streamed or not; the secret as
//                                        x-api-key or bearer, refused as above
//   GET  <gateway>/eu/v1/models, POST <gateway>/eu/v1/chat/completions, POST <gateway>/eu/v1/messages
//                                        the same, answered from Europe alone; 404 where Europe isn't offered, its message
//                                        opening with europe
//   POST <gateway>/checkout   { token, back } → { url }: Stripe's page for credits; back, the address Jean is at, comes
//                             back with ?included once paid
//   POST <gateway>/claim      { token } → { state: 'live', owner } | { state: 'waiting' | 'unknown' }: credits bought or joined
//   POST <gateway>/balance    { token } → { credits, owner? }: the credits left to spend, welcome ones and bought ones
//   POST <gateway>/invite     { token } → { invite }: whoever bought, a new invitation in place of the last
//   POST <gateway>/join       { invite, token } → { state: 'joined' | 'full' }
//   POST <gateway>/recover    { code, token } → { state: 'recovered' }: an invoice's link, whoever bought moved to this secret
//   POST <gateway>/portal     { token, back } → { url }: whoever bought, Stripe's page for invoices
//   POST <gateway>/webhook    Stripe's events, signed with the endpoint's secret
//
// Web-standard (fetch, Request, Response, Web Crypto): where the state is kept is the runner's, a file on Node (serve.js).

export const LIMIT = 10_000_000
/** What an address may ask of the actions for credits in an hour: Jean asks every few seconds for a minute while a payment comes through. */
const ASKS = 120
/** Requests an address may send a minute, and that a secret may have under way at once. */
const PER_MINUTE = 60
const AT_ONCE = 3
const HOUR = 3_600_000
const TOKEN = /^[\w-]{43}$/
/** How long a Stripe signature stays good; how long a checkout never paid, and welcome credits unused, are kept; how long credits bought last. */
const TOLERANCE = 300_000
const MONTH = 30 * 86_400_000
const YEAR = 365 * 86_400_000
/** Credits a unit of Stripe's price buys, the units Checkout starts at, and the fewest and most it takes. */
const UNIT = 100
const UNITS = { start: 10, least: 5, most: 250 }
/** The colleagues a team's credits may have, whoever bought among them. */
const TEAM = 250
/**
 * What a request may say to Gemini on Vertex's OpenAI-compatible address, passed on as it is; anything else is dropped, the
 * routing and plugins of OpenRouter's that Jean's brain sends among it. Its thinking goes as OpenAI's `reasoning_effort`.
 */
const GEMINI = ['model', 'messages', 'stream', 'tools', 'tool_choice', 'max_tokens', 'temperature', 'top_p', 'stop', 'seed', 'response_format']
/** The same in Anthropic's Messages, for Claude on Vertex: the version goes in the address, betas never, Jean's refusal fallbacks among them. */
const MESSAGES = ['messages', 'system', 'stream', 'tools', 'tool_choice', 'max_tokens', 'temperature', 'top_p', 'top_k', 'stop_sequences', 'thinking', 'output_config']
const SIGNING = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }

/**
 * @typedef {{ hash: string, used?: number }} Member  hash: its secret's; used: the credits it spent
 * @typedef {{ id: string, created: number, credits: number, members: Member[], until?: number, customer?: string, invite?: string,
 *   paid?: string[], recover?: string[], pending?: { session: string, recover?: string } }} Account  credits: left to spend, a
 *   request's cost beyond them carried; members: whoever bought first; until: when the credits end, a year after the last
 *   bought; paid: Stripe's checkouts counted; recover: the hashes of the codes invoices carry; pending: the checkout under way
 * @typedef {{ left: number, seen: number }} Gift  welcome credits: what is left of them, and when they were last spent
 * @typedef {{ hash: string, account?: Account, member?: Member, at?: number }} Who  a secret: its hash, the account whose
 *   credits it spends, and where among its members, whoever bought first
 * @typedef {{ format: 1, accounts: Record<string, Account>, gifts: Record<string, Gift> }} State  gifts: by secret's hash
 * @typedef {{ key: string, webhook: string, price: string, footer?: string, session?: Record<string, unknown>, api?: string }} Stripe
 *   price: a unit of a hundred credits at Stripe; footer: the invoice's words around {link}, the address that moves the
 *   credits to another device; session: more of Checkout's parameters (tax, the merchant of record)
 * @typedef {{ models: string[], day?: number, address?: number, everyone?: number, secrets?: number, gift?: number }} Free
 *   models: today's free AI's versions; day, address, everyone: US dollars a day for a secret, an address and all (0.05,
 *   0.5, 20), welcome credits counted in everyone's; secrets: the new ones an address may bring a day (5); gift: the welcome
 *   credits a secret has once, past its day (100)
 * @typedef {{ origins: string[], models: string[], free?: Free, credit?: number, longest?: number, unknown?: number,
 *   google: Google, stripe?: Stripe }} Config  models: the versions credits pay for; credit: the US dollars of AI a credit
 *   buys, at the prices below (0.0067: a hundred sold for €1, VAT and Stripe's fee paid); longest: the longest answer, in
 *   tokens (16,000); unknown: what a request is counted whose answer ended before saying what it used, a reader leaving
 *   early among them, in US dollars (0.02)
 * @typedef {{ account: Record<string, string>, world: Place, europe?: Place }} Google  Vertex AI. account: a service
 *   account's key, as Google gives it, allowed Vertex AI; world: its global endpoint, for /v1; europe: its European
 *   multi-region, for /eu/v1
 * @typedef {{ api: string, models: Record<string, Price> }} Place  api: the project there
 *   (https://aiplatform.googleapis.com/v1/projects/<project>/locations/global, or
 *   https://aiplatform.eu.rep.googleapis.com/v1/projects/<project>/locations/eu); models: the versions answered there, as
 *   Vertex names them (`google/gemini-3.8-flash` in OpenAI's shape, `claude-haiku-5-5` in Anthropic's), each also in
 *   `models` or `free.models` for who may use it
 * @typedef {{ input: number, output: number, window?: number }} Price  US dollars a million tokens read and written there, a
 *   cache written counting 1.25 times what's read, a cache read 0.1 times; window: the most a request may read, in tokens
 */

const hex = (/** @type {ArrayBuffer} */ bytes) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
/** @param {string} text */
export const hashOf = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
const base64urlOf = (/** @type {Uint8Array} */ bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const base64url = () => base64urlOf(crypto.getRandomValues(new Uint8Array(32)))
/** What a request cost on Vertex, from what it used. @param {Price} price @param {Record<string, number>} used */
const priceOf = (price, used) => (price.input * (used.input_tokens + 1.25 * used.cache_creation_input_tokens + 0.1 * used.cache_read_input_tokens) + price.output * used.output_tokens) / 1e6
/** Automatic caching, as the breakpoint it stands for: on the last block of the conversation's last turn. @param {unknown} messages @param {unknown} control */
function cacheLast(messages, control) {
  const last = Array.isArray(messages) ? messages.findLast((message) => message?.role === 'user' || message?.role === 'assistant') : null
  if (typeof last?.content === 'string' && last.content) last.content = [{ type: 'text', text: last.content }]
  const block = Array.isArray(last?.content) ? last.content.at(-1) : null
  if (block && typeof block === 'object' && !block.cache_control && !/thinking/.test(block.type) && !(block.type === 'text' && !block.text)) block.cache_control = control
}
/**
 * OpenAI's chat completions as Vertex takes them for Gemini: OpenRouter's thinking as OpenAI's field, only the request's
 * functions (none of OpenRouter's own tools, its search among them, which Vertex doesn't run), the longest answer, and what
 * it used told.
 * @param {Record<string, any>} asked @param {number} longest
 */
function forGemini(asked, longest) {
  const sent = Object.fromEntries(GEMINI.filter((name) => asked[name] !== undefined).map((name) => [name, asked[name]]))
  if (Array.isArray(sent.tools)) sent.tools = sent.tools.filter((tool) => tool?.type === 'function')
  if (!sent.tools?.length) delete sent.tools
  // Gemini refuses a turn under way whose steps' first calls lack its signature of what it thought, as one another version
  // made does: Google's word for one stands in for it.
  const messages = Array.isArray(sent.messages) ? sent.messages : []
  for (const message of messages.slice(messages.findLastIndex((one) => one?.role === 'user') + 1)) {
    const [first] = message?.role === 'assistant' && Array.isArray(message.tool_calls) ? message.tool_calls : []
    if (first && typeof first === 'object' && !first.extra_content) first.extra_content = { google: { thought_signature: 'skip_thought_signature_validator' } }
  }
  const effort = asked.reasoning?.effort ?? asked.reasoning_effort
  return Object.assign(sent, { max_tokens: Math.min(Number(asked.max_tokens) || longest, longest), ...(effort && { reasoning_effort: effort }), ...(sent.stream && { stream_options: { include_usage: true } }) })
}
/**
 * Anthropic's Messages as Vertex takes them for Claude: only the request's own tools (Anthropic's, its web search among them,
 * run outside zero data retention), automatic caching as the breakpoint it stands for, and none written warming the cache alone.
 * @param {Record<string, any>} asked @param {number} longest
 */
function forClaude(asked, longest) {
  const sent = Object.fromEntries(MESSAGES.filter((name) => asked[name] !== undefined).map((name) => [name, asked[name]]))
  if (Array.isArray(sent.tools)) sent.tools = sent.tools.filter((tool) => !tool?.type || tool.type === 'custom').map(({ eager_input_streaming, ...tool }) => tool)
  if (!sent.tools?.length) delete sent.tools
  if (asked.cache_control) cacheLast(sent.messages, asked.cache_control)
  return Object.assign(sent, { anthropic_version: 'vertex-2023-10-16', max_tokens: typeof asked.max_tokens === 'number' ? Math.max(0, Math.min(asked.max_tokens, longest)) : longest })
}
/** The day a time is in, in UTC. */
const dayOf = (/** @type {number} */ at) => new Date(at).toISOString().slice(0, 10)
/** An address as the limits count it: an IPv6 one by its /64, which one machine may hold whole. @param {string} address */
export const placeOf = (address) => (address.startsWith('::ffff:') ? address.slice(7) : address.includes(':') ? address.split(':').slice(0, 4).join(':') : address)
/** An answer in OpenAI's shape for errors, which Jean reads. @param {number} status @param {string} message @param {Record<string, string>} [headers] */
const refused = (status, message, headers) => Response.json({ error: { code: status, message } }, { status, headers })
/** A request's body, read only as far as `most`, whatever its length claims: null past it. @param {Request} request @param {number} most */
async function bodyOf(request, most) {
  if (!request.body) return ''
  const reader = request.body.getReader(), chunks = []
  for (let size = 0; ;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((size += value.length) > most) return (reader.cancel().catch(() => {}), null)
    chunks.push(value)
  }
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer())
}

/** Parameters as Stripe reads them, nested in brackets. @param {Record<string, any>} value @returns {URLSearchParams} */
export function formOf(value, prefix = '', out = new URLSearchParams()) {
  for (const [name, item] of Object.entries(value)) {
    const key = prefix ? `${prefix}[${name}]` : name
    if (item && typeof item === 'object') formOf(item, key, out)
    else if (item !== undefined) out.append(key, String(item))
  }
  return out
}

/** Whether Stripe signed this body (Stripe-Signature: t=…,v1=…). @param {string} body @param {string} header @param {string} secret @param {number} at */
export async function signed(body, header, secret, at) {
  const parts = header.split(',').map((part) => part.split('='))
  const time = Number(parts.find(([name]) => name === 't')?.[1])
  if (!Number.isFinite(time) || Math.abs(at - time * 1000) > TOLERANCE) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${time}.${body}`)))
  return parts.some(([name, value]) => name === 'v1' && value?.length === expected.length && [...value].every((c, i) => c === expected[i]))
}

/**
 * @param {Config} config
 * @param {{ state: State, save: () => Promise<void>, fetch?: typeof globalThis.fetch, now?: () => number }} kept
 * @returns {((request: Request, client?: { address: string }) => Promise<Response>) & { sweep: () => Promise<void>, flush: () => Promise<void> }}
 */
export function inference(config, { state, save, fetch = globalThis.fetch, now = Date.now }) {
  const credit = config.credit ?? 0.0067, longest = config.longest ?? 16_000
  const free = config.free && { day: 0.05, address: 0.5, everyone: 20, secrets: 5, gift: 100, ...config.free }
  /** Every version answered: credits' and today's free AI's. */
  const versions = [...new Set([...config.models, ...(free?.models ?? [])])]
  const stripeAPI = config.stripe?.api ?? 'https://api.stripe.com/v1'
  const trimmed = (/** @type {Place | undefined} */ place) => place && { ...place, api: place.api.replace(/\/+$/, '') }
  /** Where Vertex answers: the world, at /v1, and Europe alone, at /eu/v1, where offered. */
  const places = { world: /** @type {Place} */ (trimmed(config.google.world)), europe: trimmed(config.google.europe) }
  /** What each address asked of the actions for credits this hour, and sent this minute. @type {Map<string, { from: number, asks: number }>[]} */
  const [hourly, minutely] = [new Map(), new Map()]
  /** Requests under way, by secret. @type {Map<string, number>} */
  const going = new Map()
  /** Today's free AI, in memory alone: what each secret, each address and everyone used, and the secrets each address brought. */
  let today = { day: '', secrets: new Map(), places: new Map(), brought: new Map(), everyone: 0 }
  const day = () => (today.day === dayOf(now()) ? today : (today = { day: dayOf(now()), secrets: new Map(), places: new Map(), brought: new Map(), everyone: 0 }))

  // One change at a time, each saved before the next: a payment and a claim may come at once.
  let queue = Promise.resolve()
  const serial = (/** @type {() => Promise<Response>} */ change) => {
    const done = queue.then(change)
    queue = done.then(save, () => {}).catch((error) => console.error('The state was not saved:', error))
    return done
  }
  // What credits were spent is saved within ten seconds, not at each request.
  /** @type {ReturnType<typeof setTimeout> | null} */
  let soon = null
  const flush = async () => {
    if (soon) clearTimeout(soon)
    soon = null
    await serial(async () => new Response(null))
  }
  const later = () => { soon ??= setTimeout(flush, 10_000); /** @type {any} */ (soon).unref?.() }

  /** So many in a window for a key, true past `most`. @param {Map<string, { from: number, asks: number }>} seen @param {string} key @param {number} window @param {number} most */
  const over = (seen, key, window, most) => {
    const at = now(), by = seen.get(key)
    const mine = by && at - by.from < window ? by : { from: at, asks: 0 }
    seen.set(key, mine)
    if (seen.size > 100_000) seen.clear()
    return ++mine.asks > most
  }

  /** Stripe's API: a POST of its parameters, or a GET without. @param {string} path @param {Record<string, any>} [params] */
  const stripe = async (path, params) => {
    const authorization = `Bearer ${config.stripe?.key}`
    const response = await fetch(`${stripeAPI}/${path}`, params ? { method: 'POST', headers: { authorization, 'content-type': 'application/x-www-form-urlencoded' }, body: formOf(params) } : { headers: { authorization } })
    if (!response.ok) throw new Error(`Stripe answered ${response.status} to ${path}: ${await response.text()}`)
    return response.json()
  }
  /** An account's credits as they are now: none past the year they last. @param {Account} account */
  const left = (account) => (account.until && now() > account.until ? Math.min(0, account.credits) : account.credits)
  /** The welcome credits a secret has left: all of them before it spends any. @param {string} hash */
  const welcome = (hash) => (free ? state.gifts[hash]?.left ?? free.gift : 0)
  /** The credits a secret may spend: its welcome ones and its account's. @param {Who} who */
  const credits = (who) => Math.max(0, welcome(who.hash)) + Math.max(0, who.account ? left(who.account) : 0)

  /** Who a token is: its secret's hash, and the account it spends the credits of, if any, and where among its members. @param {string} token @returns {Promise<Who>} */
  const find = async (token) => {
    const hash = await hashOf(token)
    for (const account of Object.values(state.accounts)) {
      const at = account.members.findIndex((member) => member.hash === hash)
      if (at >= 0) return { account, member: account.members[at], at, hash }
    }
    return { hash }
  }

  /**
   * What pays for a request for this version, or why nothing does: today's free AI first, for its versions, then the
   * welcome credits, then the account's. A secret new here today counts against what its address may bring.
   * @param {Who} who @param {string} place @param {string} model @returns {'day' | 'gift' | 'account' | Response}
   */
  function payer(who, place, model) {
    const sums = day(), known = sums.secrets.has(who.hash)
    const room = Boolean(free) && (known || (sums.brought.get(place) ?? 0) < (free?.secrets ?? 0))
    const busy = Boolean(free) && sums.everyone >= (free?.everyone ?? 0)
    if (free && room && !busy) {
      if (!known) {
        sums.brought.set(place, (sums.brought.get(place) ?? 0) + 1)
        sums.secrets.set(who.hash, 0)
      }
      if (free.models.includes(model) && sums.secrets.get(who.hash) < free.day && (sums.places.get(place) ?? 0) < free.address) return 'day'
      // Its welcome credits, given the first time its day is used.
      if (welcome(who.hash) > 0) {
        state.gifts[who.hash] ??= { left: free.gift, seen: now() }
        return 'gift'
      }
    }
    if (who.account && left(who.account) > 0) return 'account'
    if (free && !room) return refused(402, 'day: today’s free AI from this address is used up.')
    if (busy) return refused(402, 'busy: today’s free AI is used up, for everyone.')
    return free?.models.includes(model) ? refused(402, 'day: today’s free AI is used up.') : refused(402, 'credits: no credits are left.')
  }

  /** What a request cost, counted where it was paid from: today's free AI, the welcome credits or the account's. @param {Who} who @param {string} place @param {'day' | 'gift' | 'account'} pays @param {number} cost */
  function charge(who, place, pays, cost) {
    if (!(cost >= 0)) return
    if (pays === 'account' && who.account) {
      who.account.credits -= cost / credit
      if (who.member) who.member.used = (who.member.used ?? 0) + cost / credit
      return later()
    }
    const sums = day()
    sums.everyone += cost
    const gift = state.gifts[who.hash]
    if (pays === 'gift' && gift) return (Object.assign(gift, { left: gift.left - cost / credit, seen: now() }), later())
    sums.secrets.set(who.hash, (sums.secrets.get(who.hash) ?? 0) + cost)
    sums.places.set(place, (sums.places.get(place) ?? 0) + cost)
  }

  /** The versions a secret may use: credits' too while it has some. @param {Who} who */
  const allowed = (who) => (credits(who) > 0 ? versions : free?.models ?? [])

  /**
   * What every request to the brain goes through: at most a few at once for a secret, a body of JSON asking for a version
   * answered there, something to pay for it; then, once, whichever way it ends, what it cost counted and its place freed.
   * @param {Request} request @param {string} token @param {string} place @param {string[]} answered the versions answered there, in this shape
   * @param {string} where what a version answered elsewhere isn't answered as
   * @returns {Promise<Response | { asked: Record<string, any>, settle: (cost: number) => void }>}
   */
  async function admit(request, token, place, answered, where) {
    const who = await find(token)
    if ((going.get(who.hash) ?? 0) >= AT_ONCE) return refused(429, 'Too many requests at once.', { 'retry-after': '5' })
    const body = await bodyOf(request, LIMIT)
    if (body === null) return refused(413, 'The request is too long.')
    /** @type {Record<string, any>} */
    let asked
    try { asked = JSON.parse(body) } catch { return refused(400, 'The request isn’t JSON.') }
    const model = asked?.model
    if (!answered.includes(model)) return refused(400, `${String(model)} ${!versions.includes(model) ? 'isn’t included' : `isn’t answered ${where}`}.`)
    const pays = payer(who, place, model)
    if (pays instanceof Response) return pays
    going.set(who.hash, (going.get(who.hash) ?? 0) + 1)
    let done = false
    return {
      asked,
      settle(cost) {
        if (done) return
        done = true
        going.set(who.hash, (going.get(who.hash) ?? 1) - 1)
        if (!going.get(who.hash)) going.delete(who.hash)
        charge(who, place, pays, cost)
      },
    }
  }

  /**
   * An answer that isn't one: the gateway's own key refused, or its credits gone, is the gateway's matter, never the person's key;
   * so is what `theirs` says the brain didn't answer itself (Google's quota around Claude, a version not enabled), in its words.
   * Google's own errors, in a list, are passed as the one they hold.
   * @param {Response | null} answer @param {string} service @param {(text: string, status: number) => boolean} [theirs]
   */
  async function failed(answer, service, theirs = () => true) {
    if (!answer) return refused(502, 'The brain couldn’t be reached.')
    let text = (await answer.text().catch(() => '')).slice(0, 2_000)
    if ([401, 402, 403].includes(answer.status) || !theirs(text, answer.status)) {
      console.error(`${service} refused the gateway: ${answer.status} ${text.slice(0, 300).replace(/\s+/g, ' ')}`)
      return answer.status === 429 ? refused(429, 'The brain is busy; try again in a moment.') : refused(503, 'The brain is unavailable for a moment.', { 'retry-after': '60' })
    }
    try { const json = JSON.parse(text); if (Array.isArray(json) && json[0]?.error) text = JSON.stringify(json[0]) } catch {}
    return new Response(text, { status: answer.status, headers: { 'content-type': answer.headers.get('content-type') ?? 'application/json' } })
  }

  /**
   * An answer streamed back as it comes, each event's data read on the way for what it cost, and `end` once it ends.
   * @param {ReadableStream<Uint8Array>} body @param {(data: any) => void} hear @param {() => void} end
   */
  function relay(body, hear, end) {
    const reader = body.getReader(), decoder = new TextDecoder()
    let rest = ''
    const read = (/** @type {string} */ text) => {
      const lines = (rest + text).split('\n')
      rest = lines.pop() ?? ''
      for (const line of lines) if (line.startsWith('data: {')) try { hear(JSON.parse(line.slice(6))) } catch {}
    }
    return new Response(new ReadableStream({
      async pull(controller) {
        try {
          const { done, value } = await reader.read()
          if (done) return (read('\n'), controller.close(), end())
          read(decoder.decode(value, { stream: true }))
          controller.enqueue(value)
        } catch (error) {
          controller.error(error)
          end()
        }
      },
      cancel(reason) {
        reader.cancel(reason).catch(() => {})
        end()
      },
    }), { headers: { 'content-type': 'text/event-stream' } })
  }

  /** Google's access token for the service account, asked for again a minute before its hour ends. @type {{ token: string, until: number, asking: Promise<string> | null }} */
  let access = { token: '', until: 0, asking: null }
  function googleToken() {
    if (access.token && now() < access.until) return Promise.resolve(access.token)
    return (access.asking ??= (async () => {
      try {
        const { client_email: email, private_key: pem, private_key_id: kid, token_uri: uri } = config.google.account
        const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0))
        const signer = await crypto.subtle.importKey('pkcs8', der, SIGNING, false, ['sign'])
        const iat = Math.floor(now() / 1000), text = (/** @type {unknown} */ part) => new TextEncoder().encode(JSON.stringify(part))
        const signed = `${base64urlOf(text({ alg: 'RS256', typ: 'JWT', kid }))}.${base64urlOf(text({ iss: email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: uri, iat, exp: iat + 3600 }))}`
        const assertion = `${signed}.${base64urlOf(new Uint8Array(await crypto.subtle.sign(SIGNING, signer, new TextEncoder().encode(signed))))}`
        const response = await fetch(uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) })
        const json = response.ok ? await response.json().catch(() => null) : null
        if (!json?.access_token) throw new Error(`Google answered ${response.status}`)
        access = { token: json.access_token, until: now() + (Number(json.expires_in) || 3600) * 1000 - 60_000, asking: null }
        return access.token
      } finally {
        access.asking = null
      }
    })())
  }

  /**
   * A request passed to Vertex AI, from the world or from Europe alone, and counted at its prices there: Gemini in OpenAI's
   * chat completions, through Vertex's OpenAI-compatible address, or Claude in Anthropic's Messages (`claude`).
   * @param {Request} request @param {string} token @param {string} place @param {Place} where @param {boolean} claude
   */
  async function vertex(request, token, place, where, claude) {
    const { api, models } = where
    const here = (/** @type {string[]} */ ids) => ids.filter((id) => Object.hasOwn(models, id))
    // Listed in both shapes at once, each with the most a request may read: Jean sums up a conversation before it.
    if (request.method === 'GET') {
      return Response.json({ data: here(allowed(await find(token))).map((id) => ({ type: 'model', id, name: id, display_name: id, ...(models[id].window && { context_length: models[id].window, max_input_tokens: models[id].window }) })) })
    }
    // Asked for in its own shape: Claude as Anthropic names it (claude-…), Gemini as Vertex's OpenAI-compatible address does (google/…).
    const admitted = await admit(request, token, place, here(versions).filter((id) => !id.includes('/') === claude), where === places.europe ? 'from Europe' : 'here')
    if (admitted instanceof Response) return admitted
    const { asked, settle } = admitted
    const sent = claude ? forClaude(asked, longest) : forGemini(asked, longest)
    const bearer = await googleToken().catch((/** @type {Error} */ error) => (console.error(`Google refused the gateway's service account: ${error.message}`), null))
    if (!bearer) return (settle(0), refused(503, 'The brain is unavailable for a moment.', { 'retry-after': '60' }))
    const to = claude ? `${api}/publishers/anthropic/models/${encodeURIComponent(asked.model)}:${sent.stream ? 'streamRawPredict' : 'rawPredict'}` : `${api}/endpoints/openapi/chat/completions`
    const answer = await fetch(to, { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify(sent), signal: request.signal }).catch(() => null)
    // Claude's own refusals come in Anthropic's shape, Google's around it in its own; of Gemini's, the request's own are 400 and 413.
    const theirs = claude ? (/** @type {string} */ text) => { try { return JSON.parse(text)?.type === 'error' } catch { return false } } : (/** @type {string} */ _, /** @type {number} */ status) => status === 400 || status === 413
    if (!answer?.ok || !answer.body) return (settle(0), failed(answer, 'Vertex AI', theirs))
    // What it used, at Vertex's prices there: Claude's as its first and last events say it, Gemini's as its last chunk does,
    // its thinking apart; an answer that ended before saying so, a reader leaving early among them, at a guess.
    const used = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 }
    let told = false
    /** @param {any} usage @param {boolean} last whether it is what the answer used in all */
    const take = (usage, last) => {
      if (claude) for (const name of /** @type {(keyof typeof used)[]} */ (Object.keys(used))) { if (typeof usage?.[name] === 'number') used[name] = usage[name] }
      else if (typeof usage?.prompt_tokens === 'number') {
        const cached = Number(usage.prompt_tokens_details?.cached_tokens) || 0
        Object.assign(used, { input_tokens: usage.prompt_tokens - cached, cache_read_input_tokens: cached, output_tokens: (Number(usage.completion_tokens) || 0) + (Number(usage.completion_tokens_details?.reasoning_tokens) || 0) })
      }
      told ||= last && Boolean(usage)
    }
    const cost = () => (told ? priceOf(models[asked.model], used) : config.unknown ?? 0.02)
    if (!sent.stream) {
      const json = await answer.json().catch(() => null)
      take(json?.usage, true)
      settle(cost())
      return Response.json(json)
    }
    // Claude says what it read as it starts and what it wrote as it ends; Gemini, all of it in its last chunk.
    return relay(answer.body, (data) => (claude ? take(data.message?.usage ?? data.usage, data.type === 'message_delta') : take(data.usage, true)), () => settle(cost()))
  }

  /** An address Jean is at, with a parameter of its own added. @param {string} back @param {string} param */
  const backWith = (back, param) => back + (back.includes('?') ? '&' : '?') + param

  /** @type {Record<string, (asked: Record<string, string>) => Promise<Response>>} */
  const actions = {
    async checkout({ token, back }) {
      const found = await find(token)
      // A team's credits are bought by whoever bought them first.
      if (found.account && found.at) return Response.json({ state: 'member' }, { status: 409 })
      const id = found.account?.id ?? random()
      const account = state.accounts[id] ??= { id, created: now(), credits: 0, members: [{ hash: found.hash }] }
      // The invoice carries the address that moves the credits to another device, its code's hash kept once paid.
      const code = config.stripe?.footer ? base64url() : ''
      const footer = code && config.stripe?.footer?.replace('{link}', () => backWith(back, `recover=${code}`))
      const session = await stripe('checkout/sessions', { mode: 'payment', line_items: [{ price: config.stripe?.price, quantity: UNITS.start, adjustable_quantity: { enabled: true, minimum: UNITS.least, maximum: UNITS.most } }],
        ...(account.customer ? { customer: account.customer } : { customer_creation: 'always' }), invoice_creation: { enabled: true, invoice_data: { metadata: { account: id }, ...(footer && { footer }) } },
        client_reference_id: id, metadata: { account: id }, success_url: backWith(back, 'included'), cancel_url: back, locale: 'auto', ...config.stripe?.session })
      account.pending = { session: session.id, ...(code && { recover: await hashOf(code) }) }
      return Response.json({ url: session.url })
    },

    async claim({ token }) {
      const { account, at } = await find(token)
      if (!account) return Response.json({ state: 'unknown' }, { status: 404 })
      // Whoever bought waits for Stripe's word that the payment came; whoever joined has the team's credits at once.
      if (!at && account.pending) return Response.json({ state: 'waiting' }, { status: 202 })
      return account.paid?.length ? Response.json({ state: 'live', owner: !at }) : Response.json({ state: 'unknown' }, { status: 404 })
    },

    async balance({ token }) {
      const who = await find(token)
      return Response.json({ credits: Math.floor(credits(who)), ...(who.account?.paid?.length && { owner: !who.at }) })
    },

    async invite({ token }) {
      const { account, at } = await find(token)
      if (!account?.paid?.length || at) return Response.json({ state: 'refused' }, { status: 403 })
      const invite = base64url()
      account.invite = await hashOf(invite)
      return Response.json({ invite })
    },

    async join({ invite, token }) {
      if (!TOKEN.test(invite ?? '')) return Response.json({ state: 'unknown' }, { status: 404 })
      const hash = await hashOf(invite)
      const account = Object.values(state.accounts).find((one) => one.invite === hash)
      const found = await find(token)
      if (!account) return Response.json({ state: 'unknown' }, { status: 404 })
      if (found.account) return found.account === account ? Response.json({ state: 'joined' }) : Response.json({ state: 'held' }, { status: 409 })
      if (account.members.length >= TEAM) return Response.json({ state: 'full' })
      account.members.push({ hash: found.hash })
      return Response.json({ state: 'joined' })
    },

    async recover({ code, token }) {
      if (!TOKEN.test(code ?? '')) return Response.json({ state: 'unknown' }, { status: 404 })
      const hash = await hashOf(code)
      const account = Object.values(state.accounts).find((one) => one.recover?.includes(hash))
      const found = await find(token)
      if (!account) return Response.json({ state: 'unknown' }, { status: 404 })
      if (found.account && found.account !== account) return Response.json({ state: 'held' }, { status: 409 })
      // Whoever bought is this secret now: the lost device's no longer spends the credits.
      const [first, ...rest] = account.members
      account.members = [{ ...first, hash: found.hash }, ...rest.filter((member) => member.hash !== found.hash)]
      return Response.json({ state: 'recovered' })
    },

    async portal({ token, back }) {
      const { account, at } = await find(token)
      if (!account?.customer || at) return Response.json({ state: 'refused' }, { status: 403 })
      return Response.json({ url: (await stripe('billing_portal/sessions', { customer: account.customer, return_url: back })).url })
    },
  }

  /**
   * One of Stripe's events, signed: a checkout paid, by card at once or by a slower means later, adds its credits, once,
   * to what is left, and they last a year from then.
   * @param {any} event
   */
  async function hear(event) {
    const object = event.data?.object ?? {}
    if (!/^checkout\.session\.(completed|async_payment_succeeded)$/.test(event.type) || object.payment_status !== 'paid') return
    const account = state.accounts[object.metadata?.account]
    if (!account || account.paid?.includes(object.id)) return
    // The units bought, as Stripe's page left them, which may have changed them.
    const items = await stripe(`checkout/sessions/${encodeURIComponent(object.id)}/line_items`)
    const units = (items?.data ?? []).reduce((/** @type {number} */ sum, /** @type {any} */ item) => sum + (Number(item.quantity) || 0), 0)
    Object.assign(account, { credits: left(account) + units * UNIT, until: now() + YEAR, paid: [...(account.paid ?? []), object.id], ...(object.customer && { customer: object.customer }) })
    const { pending } = account
    if (pending && pending.session === object.id) {
      if (pending.recover) account.recover = [...(account.recover ?? []), pending.recover]
      delete account.pending
    }
  }

  /** Checkouts never paid go after a month, and welcome credits unspent for a month; credits past their year end. */
  async function sweep() {
    await serial(async () => {
      for (const [id, account] of Object.entries(state.accounts)) {
        if (!account.paid?.length && now() - account.created > MONTH) delete state.accounts[id]
        else account.credits = left(account)
      }
      for (const [hash, gift] of Object.entries(state.gifts)) if (now() - gift.seen > MONTH) delete state.gifts[hash]
      return new Response(null)
    })
  }

  const handle = async (/** @type {Request} */ request, client = { address: '' }) => {
    const origin = request.headers.get('origin') ?? ''
    const cors = config.origins.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}
    const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...cors }
    const answer = (/** @type {Response} */ response) => {
      for (const [name, value] of Object.entries(headers)) response.headers.set(name, value)
      return response
    }
    const path = new URL(request.url).pathname, action = path.split('/').pop() ?? ''
    if (request.method === 'OPTIONS') return answer(new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access', 'access-control-max-age': '86400' } }))
    // A page elsewhere is refused at once; a program, which names no origin, is held to the same limits as Jean.
    if (origin && !cors['access-control-allow-origin'] && action !== 'webhook') return answer(new Response(null, { status: 403 }))
    const place = placeOf(client.address)

    // The world and Europe alike, in OpenAI's chat completions or in Anthropic's Messages for Claude; the secret as either sends it.
    const brain = /(\/eu)?\/v1\/(models|chat\/completions|messages)$/.exec(path)
    if (brain && (request.method === 'GET') === (brain[2] === 'models')) {
      const token = /^Bearer ([\w-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? /^[\w-]{43}$/.exec(request.headers.get('x-api-key') ?? '')?.[0]
      if (!token) return answer(refused(401, 'A key of 43 letters is needed.'))
      if (over(minutely, place, 60_000, PER_MINUTE)) return answer(refused(429, 'Too many requests from this address.', { 'retry-after': '30' }))
      const where = brain[1] ? places.europe : places.world
      if (!where) return answer(refused(404, 'europe: answers from Europe alone aren’t offered here.'))
      return answer(await vertex(request, token, place, where, brain[2] === 'messages'))
    }
    if (request.method === 'GET' || request.method === 'HEAD') return answer(Response.json({ format: 1, free: Boolean(free), credits: Boolean(config.stripe), europe: Boolean(places.europe) }))
    // What is left to spend is told without Stripe too: welcome credits.
    if (request.method !== 'POST' || (!config.stripe && action !== 'balance')) return answer(new Response(null, { status: request.method === 'POST' ? 404 : 405 }))
    const body = await bodyOf(request, 100_000)
    if (body === null) return answer(new Response(null, { status: 413 }))

    if (action === 'webhook') {
      if (!(await signed(body, request.headers.get('stripe-signature') ?? '', config.stripe?.webhook ?? '', now()))) return answer(new Response(null, { status: 400 }))
      return answer(await serial(async () => (await hear(JSON.parse(body)), new Response(null))))
    }
    if (over(hourly, place, HOUR, ASKS)) return answer(Response.json({ state: 'again' }, { status: 429 }))
    if (!cors['access-control-allow-origin'] || !Object.hasOwn(actions, action)) return answer(new Response(null, { status: 404 }))
    /** @type {Record<string, string>} */
    let asked
    try { asked = JSON.parse(body) } catch { return answer(new Response(null, { status: 400 })) }
    if (!TOKEN.test(asked?.token ?? '')) return answer(new Response(null, { status: 400 }))
    // Stripe brings the person back only to an address Jean is served from.
    if ('back' in asked || action === 'checkout' || action === 'portal') {
      try { if (new URL(asked.back).origin !== origin) throw new Error() } catch { return answer(new Response(null, { status: 400 })) }
    }
    return answer(await serial(() => actions[action](asked)))
  }
  return Object.assign(handle, { sweep, flush })
}
