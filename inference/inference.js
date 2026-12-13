// SPDX-License-Identifier: MIT
// Jean's inference gateway (D784): AI for whoever has no key of their own, run by Warehouse SAS at inference.jean.is, or
// by an organisation for its people. Jean sends its requests here as to any OpenAI-compatible brain, a secret of its own
// (32 random bytes, made on the device) as the key; the gateway passes each to OpenRouter on its own key, asking only for
// providers that keep nothing and never train (zero data retention), and counts what it cost. It keeps no request, no
// answer and no log of either. On disk: only, for those who pay, their secret's SHA-256, what they used this month, and
// the subscription's and customer's ids at Stripe. Without an account, nothing: what was used today stays in memory.
//
// Without an account, a secret is free AI with a cap: so much a day for it, for its address and for everyone, and so many
// new secrets an address may bring a day. Paying on Stripe's own page (`stripe` in config) ties a subscription to the
// secret: so much a month, another month's AI bought at a time, and teams paying for several people on one invoice, each
// colleague's Jean joining with an invitation. A plan that ends leaves the free AI. Everyone is held to so many requests a
// minute from an address, a few at once for a secret, the versions allowed and the longest answer. From Europe, at /eu/v1,
// Vertex AI's European multi-region answers (`europe`), where Google processes requests in the EU alone: Gemini in OpenAI's
// chat completions, through Vertex's OpenAI-compatible address, or Claude in Anthropic's own Messages, once Google gives the
// project its quota. The versions configured there are named as Vertex names them, and counted at their prices there.
//
//   GET  <gateway>                       { format: 1, free, plans, europe }
//   GET  <gateway>/v1/models             the versions this secret may use, as OpenRouter describes them
//   POST <gateway>/v1/chat/completions   a request as OpenRouter takes it, streamed or not. Refused with 402 at a cap, its
//                                        message opening with which: day (today's free AI, from this secret or address),
//                                        busy (everyone's free AI today), month (the plan's), plan (no free AI here)
//   GET  <gateway>/eu/v1/models          the versions this secret may use from Europe, in OpenAI's shape and Anthropic's at
//                                        once; 404 where Europe isn't offered, its message opening with europe
//   POST <gateway>/eu/v1/chat/completions  the same as /v1's, answered from Europe alone
//   POST <gateway>/eu/v1/messages        a request in Anthropic's Messages, for Claude, answered from Europe alone, streamed
//                                        or not; the secret as x-api-key or bearer, capped and refused as above
//   POST <gateway>/checkout   { token, back, kind? } → { url }: Stripe's page for the plan, or, kind "month", for another
//                             month's AI this month; back, the address Jean is at, comes back with ?included once paid
//   POST <gateway>/claim      { token } → { state: 'live', owner, seats } | { state: 'waiting' | 'ended' | 'full' | 'unknown' }
//   POST <gateway>/invite     { token } → { invite }: whoever paid, a new invitation in place of the last
//   POST <gateway>/join       { invite, token } → { state: 'joined' | 'full' }
//   POST <gateway>/portal     { token, back } → { url }: whoever paid, Stripe's page for invoices, payment and cancelling
//   POST <gateway>/webhook    Stripe's events, signed with the endpoint's secret
//
// Web-standard (fetch, Request, Response, Web Crypto): where the state is kept is the runner's, a file on Node (serve.js).

export const LIMIT = 10_000_000
/** What an address may ask of the plans in an hour: Jean asks every few seconds for a minute while a payment comes through. */
const ASKS = 120
/** Requests an address may send a minute, and that a secret may have under way at once. */
const PER_MINUTE = 60
const AT_ONCE = 3
const HOUR = 3_600_000
/** Statuses of Stripe's in which a plan answers: a payment that failed is tried again for a while (past_due). */
const LIVE = new Set(['trialing', 'active', 'past_due'])
const TOKEN = /^[\w-]{43}$/
/** How long a Stripe signature stays good, and how long a checkout never paid is kept. */
const TOLERANCE = 300_000
const MONTH = 30 * 86_400_000
/** What a request may say, passed on as it is; anything else is dropped, OpenRouter's plugins and routing among it. */
const FIELDS = ['model', 'messages', 'stream', 'tools', 'tool_choice', 'parallel_tool_calls', 'max_tokens', 'temperature', 'top_p', 'stop', 'seed', 'reasoning', 'response_format', 'modalities', 'image_config']
/** The same for Gemini on Vertex's OpenAI-compatible address, which reads OpenRouter's thinking as OpenAI's `reasoning_effort`. */
const GEMINI = ['model', 'messages', 'stream', 'tools', 'tool_choice', 'max_tokens', 'temperature', 'top_p', 'stop', 'seed', 'response_format']
/** The same in Anthropic's Messages, for Claude on Vertex: the version goes in the address, betas never, Jean's refusal fallbacks among them. */
const MESSAGES = ['messages', 'system', 'stream', 'tools', 'tool_choice', 'max_tokens', 'temperature', 'top_p', 'top_k', 'stop_sequences', 'thinking', 'output_config']
const SIGNING = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }

/**
 * @typedef {{ hash: string, month?: string, extra?: number, used?: number }} Member  hash: its secret's; month: the month
 *   it last used or bought in, extra: how many more months' AI it bought then, used: US dollars it used then
 * @typedef {{ id: string, created: number, members: Member[], seats: number, status?: string, subscription?: string, customer?: string, invite?: string }} Account
 *   members: whoever paid first; status: Stripe's subscription's, none before it is paid
 * @typedef {{ format: 1, accounts: Record<string, Account> }} State
 * @typedef {{ key: string, webhook: string, price: string, month: string, session?: Record<string, unknown>, api?: string }} Stripe
 *   price: the plan's price at Stripe, month: another month's; session: more of Checkout's parameters for the plan (tax, the merchant of record)
 * @typedef {{ models: string[], day?: number, address?: number, everyone?: number, secrets?: number }} Free  models: the versions
 *   without an account; day, address, everyone: US dollars a day for a secret, an address and all (0.05, 0.5, 20); secrets:
 *   the new ones an address may bring a day (5)
 * @typedef {{ origins: string[], models: string[], free?: Free, allowance?: number, longest?: number, unknown?: number,
 *   openrouter: { key: string, api?: string }, europe?: Europe, stripe?: Stripe }} Config  models: the versions a plan may use; allowance: a
 *   month's AI in US dollars (6); longest: the longest answer, in tokens (16,000); unknown: what a request whose cost
 *   OpenRouter never told is counted (0.02)
 * @typedef {{ api: string, account: Record<string, string>, models: Record<string, Price> }} Europe  Vertex AI's European
 *   multi-region, for /eu/v1. api: the project there (https://aiplatform.eu.rep.googleapis.com/v1/projects/<project>/locations/eu);
 *   account: a service account's key, as Google gives it, allowed Vertex AI; models: the versions answered there, as Vertex
 *   names them (`google/gemini-3.5-flash` in OpenAI's shape, `claude-haiku-5-5` in Anthropic's), each also in `models` or
 *   `free.models` for who may use it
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
 * functions (OpenRouter's search runs outside zero data retention), the longest answer, and what it used told.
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
/** The month and the day a time is in, in UTC. @param {number} at */
export const monthOf = (at) => new Date(at).toISOString().slice(0, 7)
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
 * @param {{ state: State, save: () => Promise<void>, fetch?: typeof globalThis.fetch, now?: () => number, wait?: (ms: number) => Promise<void> }} kept
 *   wait: how the gateway waits before asking OpenRouter what a request cost, when the answer didn't say
 * @returns {((request: Request, client?: { address: string }) => Promise<Response>) & { sweep: () => Promise<void>, flush: () => Promise<void> }}
 */
export function inference(config, { state, save, fetch = globalThis.fetch, now = Date.now, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const allowance = config.allowance ?? 6, longest = config.longest ?? 16_000
  const free = config.free && { day: 0.05, address: 0.5, everyone: 20, secrets: 5, ...config.free }
  const router = config.openrouter.api ?? 'https://openrouter.ai/api/v1'
  const stripeAPI = config.stripe?.api ?? 'https://api.stripe.com/v1'
  const upstream = { authorization: `Bearer ${config.openrouter.key}`, 'content-type': 'application/json', 'http-referer': config.origins[0] ?? '', 'x-title': 'Jean' }
  const europe = config.europe && { ...config.europe, api: config.europe.api.replace(/\/+$/, '') }
  /** What each address asked of the plans this hour, and sent this minute. @type {Map<string, { from: number, asks: number }>[]} */
  const [hourly, minutely] = [new Map(), new Map()]
  /** Requests under way, by secret. @type {Map<string, number>} */
  const going = new Map()
  /** Today's free AI, in memory alone: what each secret, each address and everyone used, and the secrets each address brought. */
  let today = { day: '', secrets: new Map(), places: new Map(), brought: new Map(), everyone: 0 }
  const day = () => (today.day === dayOf(now()) ? today : (today = { day: dayOf(now()), secrets: new Map(), places: new Map(), brought: new Map(), everyone: 0 }))
  /** OpenRouter's catalogue, kept an hour. @type {{ at: number, models: any[] }} */
  let listing = { at: -Infinity, models: [] }

  // One change at a time, each saved before the next: a payment and a claim may come at once.
  let queue = Promise.resolve()
  const serial = (/** @type {() => Promise<Response>} */ change) => {
    const done = queue.then(change)
    queue = done.then(save, () => {}).catch((error) => console.error('The state was not saved:', error))
    return done
  }
  // What plans used is saved within ten seconds, not at each request.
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

  /** @param {string} path @param {Record<string, any>} params */
  const stripe = async (path, params) => {
    const response = await fetch(`${stripeAPI}/${path}`, { method: 'POST', headers: { authorization: `Bearer ${config.stripe?.key}`, 'content-type': 'application/x-www-form-urlencoded' }, body: formOf(params) })
    if (!response.ok) throw new Error(`Stripe answered ${response.status} to ${path}: ${await response.text()}`)
    return response.json()
  }
  const live = (/** @type {Account | undefined} */ account) => LIVE.has(account?.status ?? '')
  /** The member's month as it is now: what it used and bought, from nothing at a new month. @param {Member} member */
  const monthly = (member) => {
    if (member.month !== monthOf(now())) Object.assign(member, { month: monthOf(now()), extra: 0, used: 0 })
    return { used: member.used ?? 0, limit: allowance * (1 + (member.extra ?? 0)) }
  }

  /** The account and member a token is, if any. @param {string} token */
  const find = async (token) => {
    const hash = await hashOf(token)
    for (const account of Object.values(state.accounts)) {
      const at = account.members.findIndex((member) => member.hash === hash)
      if (at >= 0) return { account, member: account.members[at], at, hash }
    }
    return { hash }
  }
  /** Who a secret is to the brain: a plan's member, live and seated, or free. @param {string} token */
  const whoIs = async (token) => {
    const found = await find(token)
    return found.member && live(found.account) && found.at < (found.account?.seats ?? 0) ? { hash: found.hash, member: found.member } : { hash: found.hash }
  }

  /** What a request cost, counted against the plan's month or today's free AI. @param {{ hash: string, member?: Member }} who @param {string} place @param {number} cost */
  function charge(who, place, cost) {
    if (!(cost >= 0)) return
    if (who.member) {
      monthly(who.member)
      who.member.used = (who.member.used ?? 0) + cost
      return later()
    }
    const sums = day()
    sums.secrets.set(who.hash, (sums.secrets.get(who.hash) ?? 0) + cost)
    sums.places.set(place, (sums.places.get(place) ?? 0) + cost)
    sums.everyone += cost
  }
  /** What OpenRouter says a request cost, asked again a few times while it writes it down; else `unknown`. @param {string | undefined} id */
  async function costOf(id) {
    for (const ms of id ? [2_000, 5_000, 15_000] : []) {
      await wait(ms)
      const response = await fetch(`${router}/generation?id=${encodeURIComponent(String(id))}`, { headers: upstream }).catch(() => null)
      const cost = response?.ok ? (await response.json().catch(() => null))?.data?.total_cost : undefined
      if (typeof cost === 'number') return cost
    }
    return config.unknown ?? 0.02
  }

  /** Why this secret may not ask now, or nothing. @param {{ hash: string, member?: Member }} who @param {string} place */
  function capped(who, place) {
    if (who.member) {
      const { used, limit } = monthly(who.member)
      return used >= limit ? refused(402, 'month: this month’s AI is used up.') : null
    }
    if (!free) return refused(402, 'plan: there is no free AI here; a plan is needed.')
    const sums = day()
    if (!sums.secrets.has(who.hash)) {
      if ((sums.brought.get(place) ?? 0) >= free.secrets) return refused(402, 'day: today’s free AI from this address is used up.')
      sums.brought.set(place, (sums.brought.get(place) ?? 0) + 1)
      sums.secrets.set(who.hash, 0)
    }
    if (sums.everyone >= free.everyone) return refused(402, 'busy: today’s free AI is used up, for everyone.')
    return sums.secrets.get(who.hash) >= free.day || (sums.places.get(place) ?? 0) >= free.address ? refused(402, 'day: today’s free AI is used up.') : null
  }

  /** The versions a secret may use. @param {{ member?: Member }} who */
  const allowed = (who) => (who.member ? config.models : free?.models ?? [])

  /** OpenRouter's catalogue, read once an hour. */
  async function catalogue() {
    if (now() - listing.at > HOUR) {
      const response = await fetch(`${router}/models`, { headers: upstream }).catch(() => null)
      const read = response?.ok ? (await response.json().catch(() => null))?.data : null
      if (Array.isArray(read)) listing = { at: now(), models: read }
    }
    return listing.models
  }

  /**
   * What every request to the brain goes through: at most a few at once for a secret, under its cap, a body of JSON asking
   * for a version offered to it; then, once, whichever way it ends, what it cost counted and its place freed.
   * @param {Request} request @param {string} token @param {string} place @param {(who: { member?: Member }) => string[]} offer
   * @returns {Promise<Response | { asked: Record<string, any>, settle: (cost?: number, id?: string) => void }>}
   */
  async function admit(request, token, place, offer) {
    const who = await whoIs(token)
    if ((going.get(who.hash) ?? 0) >= AT_ONCE) return refused(429, 'Too many requests at once.', { 'retry-after': '5' })
    const stop = capped(who, place)
    if (stop) return stop
    const body = await bodyOf(request, LIMIT)
    if (body === null) return refused(413, 'The request is too long.')
    /** @type {Record<string, any>} */
    let asked
    try { asked = JSON.parse(body) } catch { return refused(400, 'The request isn’t JSON.') }
    const model = asked?.model
    if (!offer(who).includes(model)) return refused(400, `${String(model)} ${!allowed(who).includes(model) ? 'isn’t included' : 'isn’t answered from Europe'}.`)
    going.set(who.hash, (going.get(who.hash) ?? 0) + 1)
    let done = false
    return {
      asked,
      settle(cost, id) {
        if (done) return
        done = true
        going.set(who.hash, (going.get(who.hash) ?? 1) - 1)
        if (!going.get(who.hash)) going.delete(who.hash)
        if (typeof cost === 'number') return charge(who, place, cost)
        costOf(id).then((found) => charge(who, place, found), () => {})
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

  /** A request to the brain, passed to OpenRouter and counted. @param {Request} request @param {string} token @param {string} place */
  async function infer(request, token, place) {
    if (request.method === 'GET') {
      const listed = await catalogue()
      return Response.json({ data: allowed(await whoIs(token)).map((id) => listed.find((model) => model.id === id) ?? { id, name: id }) })
    }
    const admitted = await admit(request, token, place, allowed)
    if (admitted instanceof Response) return admitted
    const { asked, settle } = admitted
    const sent = Object.fromEntries(FIELDS.filter((name) => asked[name] !== undefined).map((name) => [name, asked[name]]))
    // OpenRouter's own tools, a web search's among them, run outside zero data retention: only the request's functions go.
    if (Array.isArray(sent.tools)) sent.tools = sent.tools.filter((tool) => tool?.type === 'function')
    if (!sent.tools?.length) delete sent.tools
    Object.assign(sent, { max_tokens: Math.min(Number(asked.max_tokens) || longest, longest), provider: { zdr: true, data_collection: 'deny' }, usage: { include: true },
      ...(sent.stream && { stream_options: { include_usage: true } }) })
    const answer = await fetch(`${router}/chat/completions`, { method: 'POST', headers: upstream, body: JSON.stringify(sent), signal: request.signal }).catch(() => null)
    if (!answer?.ok || !answer.body) return (settle(0), failed(answer, 'OpenRouter'))
    if (!sent.stream) {
      const json = await answer.json().catch(() => null)
      settle(json?.usage?.cost, json?.id)
      return Response.json(json)
    }
    // Its last chunk says what it cost; its id asks OpenRouter otherwise.
    let id = /** @type {string | undefined} */ (undefined), cost = /** @type {number | undefined} */ (undefined)
    return relay(answer.body, (chunk) => {
      id ??= chunk.id
      if (typeof chunk.usage?.cost === 'number') cost = chunk.usage.cost
    }, () => settle(cost, id))
  }

  /** Google's access token for the service account, asked for again a minute before its hour ends. @type {{ token: string, until: number, asking: Promise<string> | null }} */
  let access = { token: '', until: 0, asking: null }
  function googleToken() {
    if (access.token && now() < access.until) return Promise.resolve(access.token)
    return (access.asking ??= (async () => {
      try {
        const { client_email: email, private_key: pem, private_key_id: kid, token_uri: uri } = europe?.account ?? {}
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
   * A request from Europe alone, passed to Vertex AI's European multi-region and counted at its prices there: Gemini in
   * OpenAI's chat completions, through Vertex's OpenAI-compatible address, or Claude in Anthropic's Messages (`claude`).
   * @param {Request} request @param {string} token @param {string} place @param {boolean} claude
   */
  async function fromEurope(request, token, place, claude) {
    const models = europe?.models ?? {}
    const offer = (/** @type {{ member?: Member }} */ who) => allowed(who).filter((id) => Object.hasOwn(models, id))
    // Listed in both shapes at once, each with the most a request may read: Jean sums up a conversation before it.
    if (request.method === 'GET') {
      return Response.json({ data: offer(await whoIs(token)).map((id) => ({ type: 'model', id, name: id, display_name: id, ...(models[id].window && { context_length: models[id].window, max_input_tokens: models[id].window }) })) })
    }
    const admitted = await admit(request, token, place, offer)
    if (admitted instanceof Response) return admitted
    const { asked, settle } = admitted
    const sent = claude ? forClaude(asked, longest) : forGemini(asked, longest)
    const bearer = await googleToken().catch((/** @type {Error} */ error) => (console.error(`Google refused the gateway's service account: ${error.message}`), null))
    if (!bearer) return (settle(0), refused(503, 'The brain is unavailable for a moment.', { 'retry-after': '60' }))
    const at = claude ? `${europe?.api}/publishers/anthropic/models/${encodeURIComponent(asked.model)}:${sent.stream ? 'streamRawPredict' : 'rawPredict'}` : `${europe?.api}/endpoints/openapi/chat/completions`
    const answer = await fetch(at, { method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify(sent), signal: request.signal }).catch(() => null)
    // Claude's own refusals come in Anthropic's shape, Google's around it in its own; of Gemini's, the request's own are 400 and 413.
    const theirs = claude ? (/** @type {string} */ text) => { try { return JSON.parse(text)?.type === 'error' } catch { return false } } : (/** @type {string} */ _, /** @type {number} */ status) => status === 400 || status === 413
    if (!answer?.ok || !answer.body) return (settle(0), failed(answer, 'Vertex AI', theirs))
    // What it used, at Vertex's prices there: Claude's as its first and last events say it, Gemini's as its last chunk does, its thinking apart.
    const used = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 }
    const take = (/** @type {any} */ usage) => {
      if (claude) for (const name of /** @type {(keyof typeof used)[]} */ (Object.keys(used))) { if (typeof usage?.[name] === 'number') used[name] = usage[name] }
      else if (typeof usage?.prompt_tokens === 'number') {
        const cached = Number(usage.prompt_tokens_details?.cached_tokens) || 0
        Object.assign(used, { input_tokens: usage.prompt_tokens - cached, cache_read_input_tokens: cached, output_tokens: (Number(usage.completion_tokens) || 0) + (Number(usage.completion_tokens_details?.reasoning_tokens) || 0) })
      }
    }
    if (!sent.stream) {
      const json = await answer.json().catch(() => null)
      take(json?.usage)
      settle(priceOf(models[asked.model], used))
      return Response.json(json)
    }
    return relay(answer.body, (data) => take(claude ? data.message?.usage ?? data.usage : data.usage), () => settle(priceOf(models[asked.model], used)))
  }

  /** @type {Record<string, (asked: Record<string, string>) => Promise<Response>>} */
  const actions = {
    async checkout({ token, back, kind }) {
      const found = await find(token)
      if (kind === 'month') {
        if (!found.account || !live(found.account)) return Response.json({ state: 'ended' }, { status: 409 })
        const session = await stripe('checkout/sessions', { mode: 'payment', line_items: [{ price: config.stripe?.month, quantity: 1 }], success_url: back, cancel_url: back,
          metadata: { kind: 'month', account: found.account.id, member: found.hash }, locale: 'auto' })
        return Response.json({ url: session.url })
      }
      if (found.account && (found.at || live(found.account))) return Response.json({ state: 'held' }, { status: 409 })
      const id = found.account?.id ?? random()
      const account = state.accounts[id] ??= { id, created: now(), members: [{ hash: found.hash }], seats: 1 }
      const session = await stripe('checkout/sessions', { mode: 'subscription', line_items: [{ price: config.stripe?.price, quantity: 1, adjustable_quantity: { enabled: true, minimum: 1, maximum: 249 } }],
        subscription_data: { trial_period_days: 14, metadata: { account: account.id } }, client_reference_id: account.id, success_url: `${back}${back.includes('?') ? '&' : '?'}included`, cancel_url: back, locale: 'auto', ...config.stripe?.session })
      return Response.json({ url: session.url })
    },

    async claim({ token }) {
      const { account, member, at } = await find(token)
      if (!account || !member) return Response.json({ state: 'unknown' }, { status: 404 })
      if (!account.status) return Response.json({ state: 'waiting' }, { status: 202 })
      if (!live(account)) return Response.json({ state: 'ended' })
      if (at >= account.seats) return Response.json({ state: 'full' })
      return Response.json({ state: 'live', owner: at === 0, seats: account.seats })
    },

    async invite({ token }) {
      const { account, at } = await find(token)
      if (!account || at || !live(account)) return Response.json({ state: 'refused' }, { status: 403 })
      const invite = base64url()
      account.invite = await hashOf(invite)
      return Response.json({ invite })
    },

    async join({ invite, token }) {
      if (!TOKEN.test(invite ?? '')) return Response.json({ state: 'unknown' }, { status: 404 })
      const hash = await hashOf(invite)
      const account = Object.values(state.accounts).find((one) => one.invite === hash)
      const found = await find(token)
      if (!account || !live(account)) return Response.json({ state: 'unknown' }, { status: 404 })
      if (found.account) return found.account === account ? Response.json({ state: 'joined' }) : Response.json({ state: 'held' }, { status: 409 })
      if (account.members.length >= account.seats) return Response.json({ state: 'full' })
      account.members.push({ hash: found.hash })
      return Response.json({ state: 'joined' })
    },

    async portal({ token, back }) {
      const { account, at } = await find(token)
      if (!account?.customer || at) return Response.json({ state: 'refused' }, { status: 403 })
      return Response.json({ url: (await stripe('billing_portal/sessions', { customer: account.customer, return_url: back })).url })
    },
  }

  /** One of Stripe's events, signed. @param {any} event */
  async function hear(event) {
    const object = event.data?.object ?? {}
    if (event.type === 'checkout.session.completed' && object.metadata?.kind === 'month' && object.payment_status === 'paid') {
      const member = state.accounts[object.metadata.account]?.members.find((one) => one.hash === object.metadata.member)
      if (member) {
        monthly(member)
        member.extra = (member.extra ?? 0) + 1
      }
    } else if (/^customer\.subscription\.(created|updated|deleted)$/.test(event.type)) {
      const account = state.accounts[object.metadata?.account]
      if (account) Object.assign(account, { status: event.type.endsWith('deleted') ? 'canceled' : object.status, seats: object.items?.data?.[0]?.quantity ?? 1, subscription: object.id, customer: object.customer })
    }
  }

  /** Checkouts never paid go after a month; what members used and bought in months past goes too. */
  async function sweep() {
    await serial(async () => {
      for (const [id, account] of Object.entries(state.accounts)) {
        if (!account.status && now() - account.created > MONTH) delete state.accounts[id]
        for (const member of account.members) if (member.month && member.month !== monthOf(now())) for (const name of /** @type {const} */ (['month', 'extra', 'used'])) delete member[name]
      }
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

    // The world in OpenAI's chat completions; Europe in them too, or in Anthropic's Messages for Claude; the secret as either sends it.
    const brain = /(\/eu)?\/v1\/(models|chat\/completions|messages)$/.exec(path)
    if (brain && (request.method === 'GET') === (brain[2] === 'models') && (brain[2] !== 'messages' || Boolean(brain[1]))) {
      const token = /^Bearer ([\w-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? /^[\w-]{43}$/.exec(request.headers.get('x-api-key') ?? '')?.[0]
      if (!token) return answer(refused(401, 'A key of 43 letters is needed.'))
      if (over(minutely, place, 60_000, PER_MINUTE)) return answer(refused(429, 'Too many requests from this address.', { 'retry-after': '30' }))
      if (brain[1] && !europe) return answer(refused(404, 'europe: answers from Europe alone aren’t offered here.'))
      return answer(await (brain[1] ? fromEurope(request, token, place, brain[2] === 'messages') : infer(request, token, place)))
    }
    if (request.method === 'GET' || request.method === 'HEAD') return answer(Response.json({ format: 1, free: Boolean(free), plans: Boolean(config.stripe), europe: Boolean(europe) }))
    if (request.method !== 'POST' || !config.stripe) return answer(new Response(null, { status: request.method === 'POST' ? 404 : 405 }))
    const body = await bodyOf(request, 100_000)
    if (body === null) return answer(new Response(null, { status: 413 }))

    if (action === 'webhook') {
      if (!(await signed(body, request.headers.get('stripe-signature') ?? '', config.stripe.webhook, now()))) return answer(new Response(null, { status: 400 }))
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
