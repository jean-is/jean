// SPDX-License-Identifier: MIT
// Jean's inference gateway (D784): AI for whoever has no key of their own, run by Warehouse SAS under gateway.jean.is/inference/, or
// by an organisation for its people. Jean sends its requests here as to any OpenAI-compatible brain, a secret of its own
// (32 random bytes, made on the device) as the key; the gateway passes each to Vertex AI, Google Cloud's Model Garden, as
// the project's service account (`google`), and counts what it cost from what the answer says it used, at the prices
// configured for each version. It keeps no request, no answer and no log of either. On disk: for a secret that used its
// welcome credits within a month, its SHA-256 and what is left of them; for those who bought credits, their secrets'
// SHA-256, the credits left, what each member spent, the payments under way at Stancer and the invoices made. Today's free
// AI stays in memory.
//
// Each secret has free AI each day: so much for it, for its address and for everyone, and so many new secrets an address
// may bring a day. Past its day, welcome credits, once (`free.gift`), then credits bought on Stancer's own payment page
// (`stancer` in config), a hundred for a euro, from five euros to 250, the amount chosen in Jean: each request spends what
// it cost, `credit` US dollars of AI a credit. They last a year from the last bought, and a team shares them, each
// colleague's Jean joining with an invitation; a link in each invoice moves them to another device. The gateway makes the
// invoices, numbered in sequence, with the seller's details as they were then and French VAT included. Everyone is held
// to so many requests a minute from an address, a few at once for a secret, the versions allowed and the longest answer.
// Vertex's global endpoint answers at /v1 (`world`), and its European multi-region at /eu/v1 (`europe`), where Google
// processes requests in the EU alone: Gemini in OpenAI's chat completions, through Vertex's OpenAI-compatible address, or
// Claude in Anthropic's own Messages, once Google gives the project its quota. The versions are named as Vertex names them.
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
//   POST <gateway>/checkout   { token, back, amount, consent, company?, vat?, address? } → { url }: Stancer's page for so many euros,
//                             once the buyer asked to use the credits at once, knowing what a withdrawal then refunds
//                             of credits, a business's details for its invoice; back, the address Jean is at, comes back
//                             with ?included
//   POST <gateway>/claim      { token } → { state: 'live', owner } | { state: 'waiting' | 'unpaid' | 'unknown' }: credits
//                             bought or joined, the last payment asked of Stancer
//   POST <gateway>/balance    { token } → { credits, owner? }: the credits left to spend, welcome ones and bought ones
//   POST <gateway>/invite     { token } → { invite }: whoever bought, a new invitation in place of the last
//   POST <gateway>/join       { invite, token } → { state: 'joined' | 'full' }
//   POST <gateway>/recover    { code, token } → { state: 'recovered' }: an invoice's link, whoever bought moved to this secret
//   POST <gateway>/invoices   { token } → { invoices: [{ number, at, amount }], recover }: whoever bought, the invoices,
//                             newest first, and the code of the link in them
//   POST <gateway>/invoice    { token, back, number } → one of them, a page of HTML in French and English
//   POST <gateway>/webhook    Stancer's events, signed with the endpoint's secret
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
/**
 * How far from now Stancer's signature may be dated, as its docs advise; how long a checkout never paid, and welcome credits
 * unused, are kept; how long credits bought last; how long a payment not made is asked about, Stancer's authorization
 * lasting seven days.
 */
const TOLERANCE = 60_000
const MONTH = 30 * 86_400_000
const YEAR = 365 * 86_400_000
const WEEK = 8 * 86_400_000
/** Credits a euro buys, and the fewest and most euros a payment is. */
const UNIT = 100
const EUROS = { least: 5, most: 250 }
/** A payment intent's statuses at Stancer: paid once captured or being captured; never paid without another card, or at all. */
const PAID = ['processing', 'captured']
const UNPAID = ['require_payment_method', 'canceled', 'unpaid']
/** What an invoice may say of a business that buys, each part at most so long. */
const BUYER = { company: 120, vat: 20, address: 200 }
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
 * @typedef {{ id: string, created: number, credits: number, members: Member[], until?: number, invite?: string, recover?: string[],
 *   pending?: Pending[], invoices?: Invoice[] }} Account  credits: left to spend, a request's cost beyond them carried; members:
 *   whoever bought first; until: when the credits end, a year after the last bought; recover: the hashes of the codes invoices
 *   carry; pending: the payments asked of Stancer and not yet paid, the last the latest; invoices: one a payment, oldest first
 * @typedef {{ id: string, at: number, buyer?: Buyer }} Pending  id: Stancer's payment intent
 * @typedef {{ company?: string, vat?: string, address?: string }} Buyer  a business's name, VAT number and address, as given
 * @typedef {{ number: string, at: number, item: string, amount: number, payment: string, seller: Seller, buyer?: Buyer }} Invoice
 *   item: what was bought; amount: in cents, VAT included; payment: Stancer's payment intent; seller: as it was when it was paid
 * @typedef {{ left: number, seen: number }} Gift  welcome credits: what is left of them, and when they were last spent
 * @typedef {{ hash: string, account?: Account, member?: Member, at?: number }} Who  a secret: its hash, the account whose
 *   credits it spends, and where among its members, whoever bought first
 * @typedef {{ format: 1, accounts: Record<string, Account>, gifts: Record<string, Gift>, numbered?: number }} State  gifts: by
 *   secret's hash; numbered: the last invoice's number
 * @typedef {{ key: string, webhook: string, seller: Seller, item?: string, prefix?: string, api?: string }} Stancer  key: the
 *   account's secret key (sprod_…); webhook: the secret Stancer gave the endpoint; item: what the payment page and invoices
 *   call a purchase, {credits} in it; prefix: before each invoice's number, in sequence
 * @typedef {{ name: string, lines: string[], vat: string, rate?: number }} Seller  as invoices name it. lines: the rest, its
 *   form and capital, its address, its registration; vat: its VAT number; rate: the VAT its prices include (0.2)
 * @typedef {{ models: string[], day?: number, address?: number, everyone?: number, secrets?: number, gift?: number }} Free
 *   models: today's free AI's versions; day, address, everyone: US dollars a day for a secret, an address and all (0.05,
 *   0.5, 20), welcome credits counted in everyone's; secrets: the new ones an address may bring a day (5); gift: the welcome
 *   credits a secret has once, past its day (100)
 * @typedef {{ origins: string[], models: string[], free?: Free, credit?: number, longest?: number, unknown?: number,
 *   google: Google, stancer?: Stancer }} Config  models: the versions credits pay for; credit: the US dollars of AI a credit
 *   buys, at the prices below (0.0067: a hundred sold for €1, VAT and Stancer's fee paid); longest: the longest answer, in
 *   tokens (16,000); unknown: what a request is counted whose answer ended before saying what it used, a reader leaving
 *   early among them, in US dollars (0.02)
 * @typedef {{ account: Record<string, string>, world: Place, europe?: Place }} Google  Vertex AI. account: a service
 *   account's key, as Google gives it, allowed Vertex AI, or on a developer's computer gcloud's own sign-in
 *   (application_default_credentials.json, its token_uri added), its quota project paying; world: its global endpoint,
 *   for /v1; europe: its European multi-region, for /eu/v1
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

/**
 * Whether Stancer signed this body, lately: its Stancer-Signature header is `t=<seconds>,v1=<HMAC-SHA256 of "<t>.<body>">`,
 * the endpoint's secret read as hex as Stancer's own examples read it, and any other version a later one, passed over.
 * @param {string} body @param {string} header @param {string} secret @param {number} at
 */
export async function signed(body, header, secret, at) {
  const parts = header.split(',').map((part) => part.trim().split('='))
  const time = parts.find(([name]) => name === 't')?.[1] ?? ''
  if (!secret || !/^\d+$/.test(time) || Math.abs(at - Number(time) * 1000) > TOLERANCE) return false
  const raw = /^(?:[\da-f]{2})+$/i.test(secret) ? Uint8Array.from(secret.match(/../g) ?? [], (pair) => parseInt(pair, 16)) : new TextEncoder().encode(secret)
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${time}.${body}`)))
  return parts.some(([name, value]) => name === 'v1' && value?.length === expected.length && [...value].reduce((same, c, i) => same & Number(c === expected[i]), 1) === 1)
}

/** Text as HTML reads it, whatever a buyer typed. @param {string} text */
const escaped = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * An invoice, as a page of HTML in French, which French law asks for, and English: the seller's details and the buyer's as
 * they were, the amount without VAT, the VAT and the total, when and how it was paid, and the link that moves the credits to
 * another device. Nothing in it runs. @param {Invoice} invoice @param {string} link
 */
export function paper({ number, at, item, amount, payment, seller, buyer = {} }, link) {
  const rate = seller.rate ?? 0.2, net = Math.round(amount / (1 + rate))
  const say = (/** @type {string} */ fr, /** @type {string} */ en) => `${fr} <span lang="en">${en}</span>`
  const both = (/** @type {(lang: string) => string} */ format) => /** @type {[string, string]} */ (['fr-FR', 'en-GB'].map(format))
  const euros = (/** @type {number} */ cents) => say(...both((lang) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR' }).format(cents / 100)))
  const day = both((lang) => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'Europe/Paris' }).format(at))
  const percent = both((lang) => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 2 }).format(rate))
  const party = (/** @type {string[]} */ lines) => lines.filter(Boolean).map(escaped).join('<br>')
  const row = (/** @type {string} */ name, /** @type {string} */ value) => `<tr><th scope="row">${name}</th><td>${value}</td></tr>`
  return /* html */ `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width"><title>Facture ${escaped(number)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111}[lang=en]{color:#555}h1{font-size:1.5rem}
h2{font-size:1rem;margin:0}.parties{display:flex;flex-wrap:wrap;gap:1rem 3rem;margin:2rem 0}table{border-collapse:collapse;width:100%;margin:1.5rem 0}
th,td{padding:.4rem;border-block-end:1px solid #ccc;text-align:start;vertical-align:top}:is(th,td):last-child{text-align:end}a{overflow-wrap:anywhere}</style></head>
<body><h1>${say('Facture', 'Invoice')} ${escaped(number)}</h1><p>${say(...day)}</p>
<div class="parties"><div><h2>${say('Vendeur', 'Seller')}</h2><p>${party([seller.name, ...seller.lines])}<br>${say('N° de TVA', 'VAT number')} ${escaped(seller.vat)}</p></div>
${buyer.company || buyer.vat || buyer.address ? `<div><h2>${say('Client', 'Customer')}</h2><p>${party([buyer.company ?? '', buyer.address ?? ''])}${buyer.vat ? `<br>${say('N° de TVA', 'VAT number')} ${escaped(buyer.vat)}` : ''}</p></div>` : ''}</div>
<table><thead><tr><th>${say('Désignation', 'Description')}</th><th>${say('Quantité', 'Quantity')}</th><th>${say('Prix unitaire HT', 'Unit price excl. VAT')}</th></tr></thead>
<tbody><tr><td>${escaped(item)}</td><td>1</td><td>${euros(net)}</td></tr></tbody></table>
<table>${row(say('Total HT', 'Total excl. VAT'), euros(net))}${row(say(`TVA ${percent[0]}`, `VAT ${percent[1]}`), euros(amount - net))}${row(`<strong>${say('Total TTC', 'Total incl. VAT')}</strong>`, `<strong>${euros(amount)}</strong>`)}</table>
<p>${say(`Payée par carte le ${day[0]}, paiement ${escaped(payment)}.`, `Paid by card on ${day[1]}, payment ${escaped(payment)}.`)}</p>
<p>${say('Crédits utilisables dès l’achat, à votre demande expresse : en cas de rétractation dans les 14 jours, seuls les crédits non dépensés sont remboursés (code de la consommation, article L221-25), et une fois tous dépensés, il n’y a plus de droit de rétractation (article L221-28, 1°).',
    'Credits usable from purchase, at your express request: if you withdraw within 14 days, only the credits not yet spent are refunded (French consumer code, article L221-25), and once all are spent, there is no right of withdrawal (article L221-28, 1°).')}</p>
<p>${say('Pour utiliser ces crédits sur un autre appareil, ouvrez-y ce lien :', 'To use these credits on another device, open this link there:')}<br><a href="${escaped(link)}">${escaped(link)}</a></p>
</body></html>
`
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
  const stancerAPI = (config.stancer?.api ?? 'https://api.stancer.com').replace(/\/+$/, '')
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

  /** Stancer's API: JSON both ways, the secret key as Basic's user. @param {string} path @param {'GET' | 'POST'} [method] @param {Record<string, unknown>} [body] */
  const stancer = async (path, method = 'GET', body) => {
    const headers = { authorization: `Basic ${btoa(`${config.stancer?.key}:`)}`, ...(body && { 'content-type': 'application/json' }) }
    const response = await fetch(`${stancerAPI}/v2/${path}`, { method, headers, ...(body && { body: JSON.stringify(body) }) })
    if (!response.ok) throw new Error(`Stancer answered ${response.status} to ${path}: ${await response.text()}`)
    return response.json()
  }
  /** What the payment page and the invoice call a purchase of so many credits, the number as French writes it, as they are. @param {number} credits */
  const itemOf = (credits) => (config.stancer?.item ?? '{credits} credits').replace('{credits}', new Intl.NumberFormat('fr-FR').format(credits))
  /** The code an invoice's link carries for whoever bought: made from their secret, so only its device has it, and the gateway its hash. @param {string} token */
  const codeOf = async (token) => base64urlOf(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`recover.${token}`))))
  /** A business's details as an invoice will say them, each trimmed and cut to its length; none, nothing. @param {Record<string, unknown>} asked @returns {Buyer | undefined} */
  const buyerOf = (asked) => {
    const given = Object.entries(BUYER).map(([name, most]) => [name, typeof asked[name] === 'string' ? asked[name].replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, most) : ''])
    return given.some(([, value]) => value) ? Object.fromEntries(given.filter(([, value]) => value)) : undefined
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
  /** The service account's assertion, which its key signs. @param {Record<string, string>} account */
  async function assertionOf({ client_email: email, private_key: pem, private_key_id: kid, token_uri: uri }) {
    const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0))
    const signer = await crypto.subtle.importKey('pkcs8', der, SIGNING, false, ['sign'])
    const iat = Math.floor(now() / 1000), text = (/** @type {unknown} */ part) => new TextEncoder().encode(JSON.stringify(part))
    const signed = `${base64urlOf(text({ alg: 'RS256', typ: 'JWT', kid }))}.${base64urlOf(text({ iss: email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: uri, iat, exp: iat + 3600 }))}`
    return `${signed}.${base64urlOf(new Uint8Array(await crypto.subtle.sign(SIGNING, signer, new TextEncoder().encode(signed))))}`
  }
  function googleToken() {
    if (access.token && now() < access.until) return Promise.resolve(access.token)
    return (access.asking ??= (async () => {
      try {
        const { account } = config.google, { client_id, client_secret, refresh_token } = account
        // gcloud's own sign-in, on a developer's computer, by its refresh token; the service account by its assertion.
        /** @type {Record<string, string>} */
        const grant = account.type === 'authorized_user' ? { grant_type: 'refresh_token', client_id, client_secret, refresh_token } : { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await assertionOf(account) }
        const response = await fetch(account.token_uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(grant) })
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
    const bearer = await googleToken().catch((/** @type {Error} */ error) => (console.error(`Google refused the gateway's sign-in: ${error.message}`), null))
    if (!bearer) return (settle(0), refused(503, 'The brain is unavailable for a moment.', { 'retry-after': '60' }))
    const to = claude ? `${api}/publishers/anthropic/models/${encodeURIComponent(asked.model)}:${sent.stream ? 'streamRawPredict' : 'rawPredict'}` : `${api}/endpoints/openapi/chat/completions`
    const paying = config.google.account.quota_project_id, headers = { authorization: `Bearer ${bearer}`, 'content-type': 'application/json', ...(paying && { 'x-goog-user-project': paying }) }
    const answer = await fetch(to, { method: 'POST', headers, body: JSON.stringify(sent), signal: request.signal }).catch(() => null)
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

  /** Whether an account has bought anything yet, and has invoices. @param {Account | undefined} account */
  const bought = (account) => Boolean(account?.invoices?.length)

  /**
   * A payment asked of Stancer, as it stands there: authorized, it is captured, the money taken only now; captured or being
   * captured, its credits are added once to what is left, lasting a year from now, and its invoice is made, numbered in
   * sequence, the seller as it is today. Says whether it is paid, can't be without another card, or is still under way.
   * @param {Account} account @param {Pending} pending @returns {Promise<'paid' | 'unpaid' | 'waiting'>}
   */
  async function confirm(account, pending) {
    const path = `payment_intents/${encodeURIComponent(pending.id)}`
    let intent = await stancer(path)
    if (intent.status === 'authorized') intent = await stancer(`${path}/capture`, 'POST')
    if (UNPAID.includes(intent.status)) return 'unpaid'
    if (!PAID.includes(intent.status) || !Number.isInteger(intent.amount)) return 'waiting'
    if (!account.pending?.includes(pending)) return 'paid'
    account.pending = account.pending.filter((one) => one !== pending)
    state.numbered = (state.numbered ?? 0) + 1
    const invoice = { number: `${config.stancer?.prefix ?? ''}${String(state.numbered).padStart(6, '0')}`, at: now(), item: itemOf((intent.amount / 100) * UNIT), amount: intent.amount, payment: pending.id,
      seller: /** @type {Seller} */ (structuredClone(config.stancer?.seller)), ...(pending.buyer && { buyer: pending.buyer }) }
    Object.assign(account, { credits: left(account) + (intent.amount / 100) * UNIT, until: now() + YEAR, invoices: [...(account.invoices ?? []), invoice] })
    return 'paid'
  }

  /** @type {Record<string, (asked: Record<string, string>) => Promise<Response>>} */
  const actions = {
    async checkout({ token, back, amount, consent, ...asked }) {
      const euros = Number(amount)
      // Credits are spent from the moment they are bought: a consumer asks for that expressly, knowing that a withdrawal within
      // 14 days then refunds only those not yet spent, and none once all are (French consumer code, L221-25 and L221-28 1°).
      if (!Number.isInteger(euros) || euros < EUROS.least || euros > EUROS.most || /** @type {unknown} */ (consent) !== true) return Response.json({ state: 'refused' }, { status: 400 })
      const found = await find(token)
      // A team's credits are bought by whoever bought them first.
      if (found.account && found.at) return Response.json({ state: 'member' }, { status: 409 })
      const id = found.account?.id ?? random()
      const account = state.accounts[id] ??= { id, created: now(), credits: 0, members: [{ hash: found.hash }] }
      // The invoices carry the address that moves the credits to another device: its code works once something is paid.
      account.recover = [...new Set([...(account.recover ?? []), await hashOf(await codeOf(token))])]
      // Only a card, authorized first and captured once the gateway hears of it, so no money is taken for credits it never counted.
      const intent = await stancer('payment_intents/', 'POST', { amount: euros * 100, currency: 'eur', description: itemOf(euros * UNIT).slice(0, 64), methods_allowed: ['card'],
        capture: false, return_url: backWith(back, 'included') })
      const buyer = buyerOf(asked)
      account.pending = [...(account.pending ?? []).slice(-4), { id: intent.id, at: now(), ...(buyer && { buyer }) }]
      return Response.json({ url: intent.url })
    },

    async claim({ token }) {
      const { account, at } = await find(token)
      if (!account) return Response.json({ state: 'unknown' }, { status: 404 })
      // Whoever bought: each payment under way asked of Stancer, the last one's answer theirs. Whoever joined has the team's credits at once.
      const last = at ? undefined : account.pending?.at(-1)
      let said = 'paid'
      for (const pending of at ? [] : [...(account.pending ?? [])]) {
        const status = await confirm(account, pending).catch((/** @type {Error} */ error) => (console.error(`Stancer couldn’t be asked: ${error.message}`), 'waiting'))
        if (pending === last) said = status
      }
      if (said !== 'paid') return Response.json({ state: said }, { status: said === 'unpaid' ? 402 : 202 })
      return bought(account) ? Response.json({ state: 'live', owner: !at }) : Response.json({ state: 'unknown' }, { status: 404 })
    },

    async balance({ token }) {
      const who = await find(token)
      return Response.json({ credits: Math.floor(credits(who)), ...(bought(who.account) && { owner: !who.at }) })
    },

    async invite({ token }) {
      const who = await find(token)
      if (!who.account || !bought(who.account) || who.at) return Response.json({ state: 'refused' }, { status: 403 })
      const invite = base64url()
      who.account.invite = await hashOf(invite)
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
      const account = Object.values(state.accounts).find((one) => one.recover?.includes(hash) && bought(one))
      const found = await find(token)
      if (!account) return Response.json({ state: 'unknown' }, { status: 404 })
      if (found.account && found.account !== account) return Response.json({ state: 'held' }, { status: 409 })
      // Whoever bought is this secret now: the lost device's no longer spends the credits, nor pays what it left under way,
      // and the invoices this one downloads carry a code of its own, the old one still working.
      const [first, ...rest] = account.members
      account.members = [{ ...first, hash: found.hash }, ...rest.filter((member) => member.hash !== found.hash)]
      account.recover = [...new Set([...(account.recover ?? []), await hashOf(await codeOf(token))])]
      delete account.pending
      return Response.json({ state: 'recovered' })
    },

    async invoices({ token }) {
      const who = await find(token)
      if (!who.account || !bought(who.account) || who.at) return Response.json({ state: 'refused' }, { status: 403 })
      return Response.json({ invoices: (who.account.invoices ?? []).map(({ number, at, amount }) => ({ number, at, amount })).reverse(), recover: await codeOf(token) })
    },

    async invoice({ token, back, number }) {
      const { account, at } = await find(token)
      const invoice = at ? undefined : account?.invoices?.find((one) => one.number === number)
      if (!invoice) return Response.json({ state: 'unknown' }, { status: 404 })
      const page = paper(invoice, backWith(back, `recover=${await codeOf(token)}`))
      return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="${number.replace(/[^\w-]/g, '')}.html"` } })
    },
  }

  /** What one of Stancer's events says of a payment asked for here and not yet counted, asked of Stancer itself. @param {string} id */
  async function hear(id) {
    for (const account of Object.values(state.accounts)) {
      const pending = account.pending?.find((one) => one.id === id)
      if (pending) return confirm(account, pending)
    }
  }

  /** Checkouts never paid go after a month, and welcome credits unspent for a month; credits past their year end; payments never made, after a week. */
  async function sweep() {
    await serial(async () => {
      for (const [id, account] of Object.entries(state.accounts)) {
        if (!account.invoices?.length && now() - account.created > MONTH) delete state.accounts[id]
        else Object.assign(account, { credits: left(account), ...(account.pending && { pending: account.pending.filter((one) => now() - one.at < WEEK) }) })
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
    if (request.method === 'GET' || request.method === 'HEAD') return answer(Response.json({ format: 1, free: Boolean(free), credits: Boolean(config.stancer), europe: Boolean(places.europe) }))
    // What is left to spend is told without Stancer too: welcome credits.
    if (request.method !== 'POST' || (!config.stancer && action !== 'balance')) return answer(new Response(null, { status: request.method === 'POST' ? 404 : 405 }))
    const body = await bodyOf(request, 100_000)
    if (body === null) return answer(new Response(null, { status: 413 }))

    if (action === 'webhook') {
      if (!(await signed(body, request.headers.get('stancer-signature') ?? '', config.stancer?.webhook ?? '', now()))) return answer(new Response(null, { status: 400 }))
      /** @type {any} */
      let event
      try { event = JSON.parse(body) } catch { return answer(new Response(null, { status: 400 })) }
      const id = /^payment_intent\./.test(event?.type) ? event.data?.id : /^payment\./.test(event?.type) ? event.data?.payment_intent : undefined
      // Answered at once: Stancer waits for the answer before going on, and a capture sends more events.
      if (typeof id === 'string') void serial(async () => (await hear(id).catch((/** @type {Error} */ error) => console.error(`Stancer’s event wasn’t heard: ${error.message}`)), new Response(null)))
      return answer(new Response(null, { status: 204 }))
    }
    if (over(hourly, place, HOUR, ASKS)) return answer(Response.json({ state: 'again' }, { status: 429 }))
    if (!cors['access-control-allow-origin'] || !Object.hasOwn(actions, action)) return answer(new Response(null, { status: 404 }))
    /** @type {Record<string, string>} */
    let asked
    try { asked = JSON.parse(body) } catch { return answer(new Response(null, { status: 400 })) }
    if (!TOKEN.test(asked?.token ?? '')) return answer(new Response(null, { status: 400 }))
    // Stancer brings the person back, and invoices lead, only to an address Jean is served from.
    if ('back' in asked || action === 'checkout' || action === 'invoice') {
      try { if (new URL(asked.back).origin !== origin) throw new Error() } catch { return answer(new Response(null, { status: 400 })) }
    }
    return answer(await serial(() => actions[action](asked)))
  }
  return Object.assign(handle, { sweep, flush })
}
