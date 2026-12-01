// SPDX-License-Identifier: MIT
// Prices per token and windows of brains whose provider lists none with its models, from models.dev's catalogue:
// for the picker's "about 1¢ per answer" and what an answer cost (D252), and for how much a brain reads before
// its task is summed up (D359), which Gemini's and OpenAI's lists don't say. Read the first time one is wanted,
// never before, and kept a week in .cache/, only what they need of the providers Jean knows: about 40 KB of its
// 5 MB. Its address comes from settings or policy; none when ''.
import { signal } from '@preact/signals-core'
import { app } from './state.js'
import { readJSON, writeJSON } from '../core/fs.js'
import { serviceURL } from '../core/settings.js'

/** @typedef {import('../core/types.js').FS} FS */
/** @typedef {NonNullable<import('../core/types.js').ModelInfo['pricing']>} Pricing */
/** Dollars per million tokens read, written and read again from the cache, by provider and model. @typedef {Record<string, Record<string, number[]>>} Prices */
/** How many tokens each model reads at most, by provider and model. @typedef {Record<string, Record<string, number>>} Windows */
/** @typedef {Record<string, { models?: Record<string, { cost?: { input?: unknown, output?: unknown, cache_read?: unknown }, limit?: { context?: unknown, input?: unknown } }> } | undefined> | null} Catalogue */

/** models.dev's names for the providers Jean knows whose catalogue has no prices (OpenRouter's has). */
const NAMES = /** @type {Record<string, string>} */ ({ anthropic: 'anthropic', openai: 'openai', gemini: 'google', vertex: 'google-vertex', mistral: 'mistral', meta: 'meta', groq: 'groq', cerebras: 'cerebras', together: 'togetherai', fireworks: 'fireworks-ai', xai: 'xai', huggingface: 'huggingface', vercel: 'vercel' })
/** The brains that answer from a plan the user pays for, not by the token, by provider: its name (D235, D262). @type {Record<string, string>} */
export const PLANS = { claudecode: 'Claude', copilot: 'Copilot', antigravity: 'Gemini', chatgpt: 'ChatGPT' }
const FILE = '.cache/catalogue.json'
const FRESH_MS = 7 * 86_400_000
/** How long a request waits for the catalogue the first time, before it goes on without it. */
const WAIT_MS = 3000

/**
 * Each provider Jean knows, under Jean's name for it, with its models by id and what `pick` keeps of each, those it keeps
 * nothing of left out. @template T @param {Catalogue} catalogue @param {(model: NonNullable<NonNullable<NonNullable<Catalogue>[string]>['models']>[string]) => T | undefined} pick @returns {Record<string, Record<string, T>>}
 */
const slice = (catalogue, pick) => Object.fromEntries(Object.entries(NAMES).map(([provider, name]) => [provider, Object.fromEntries(
  Object.entries(catalogue?.[name]?.models ?? {}).flatMap(([id, model = {}]) => { const kept = pick(model); return kept === undefined ? [] : [[id, kept]] }))]))

/** What a price needs of models.dev's catalogue: what each model costs in dollars per million tokens. @param {Catalogue} catalogue @returns {Prices} */
export const pricesFrom = (catalogue) => slice(catalogue, ({ cost }) => (typeof cost?.input === 'number' && typeof cost.output === 'number'
  ? [cost.input, cost.output, ...(typeof cost.cache_read === 'number' ? [cost.cache_read] : [])] : undefined))

/** What a window needs of it: how many tokens each model reads, its input's limit where the answer's is apart. @param {Catalogue} catalogue @returns {Windows} */
export const windowsFrom = (catalogue) => slice(catalogue, ({ limit }) => /** @type {number | undefined} */ ([limit?.input, limit?.context].find((tokens) => typeof tokens === 'number' && tokens > 0)))

/**
 * A model's entry: by its id, or its name without its maker's, a variant or a date.
 * @template T @param {Record<string, Record<string, T>> | null | undefined} entries @param {string} provider @param {string} model @returns {T | undefined}
 */
function entryIn(entries, provider, model) {
  const models = entries?.[provider] ?? {}
  const name = model.slice(model.lastIndexOf('/') + 1).replace(/[:@].*$/, '')
  return models[model] ?? models[name] ?? models[name.replace(/-\d{8}$/, '')]
}

/** A model's prices per token. @param {Prices | null} prices @param {string} provider @param {string} model @returns {Pricing | undefined} */
export function priceIn(prices, provider, model) {
  const [input, output, again = input] = entryIn(prices, provider, model) ?? []
  return input === undefined ? undefined : { prompt: input / 1e6, completion: output / 1e6, cacheRead: again / 1e6 }
}

/**
 * The prices and windows as last read: from .cache/ when read from the same address less than a week ago, else
 * from it again; when it can't be, what was read before.
 * @param {FS} fs @param {string} url @param {{ fetch?: typeof globalThis.fetch, now?: Date }} [options] @returns {Promise<{ prices: Prices, windows: Windows }>}
 */
export async function readCatalogue(fs, url, { fetch = globalThis.fetch, now = new Date() } = {}) {
  const kept = url ? await readJSON(fs, FILE, null) : { prices: {}, windows: {} }
  if (!url || (kept?.url === url && now.getTime() < Date.parse(kept.at) + FRESH_MS)) return { prices: kept.prices, windows: kept.windows }
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`)
    const catalogue = await response.json(), read = { prices: pricesFrom(catalogue), windows: windowsFrom(catalogue) }
    await writeJSON(fs, FILE, { format: 1, url, at: now.toISOString(), ...read })
    return read
  } catch (error) {
    console.warn('Catalogue', error)
    return { prices: kept?.prices ?? {}, windows: kept?.windows ?? {} }
  }
}

const read = signal(/** @type {{ prices: Prices, windows: Windows } | null} */ (null))
/** @type {Promise<void> | null} */
let reading = null
/** Reads the catalogue once a session, the first time something of it is wanted. */
const catalogue = () => (reading ??= readCatalogue(app.fs, serviceURL('prices', app.settings.value, app.policy)).then((found) => { read.value = found }))

/**
 * A model's prices per token: nothing for a plan's, those its provider lists, or models.dev's, read once
 * a session the first time one is wanted; a render that asks draws again once they are in. @param {string} provider @param {string} model @param {Pricing} [listed]
 */
export function priceOf(provider, model, listed) {
  if (PLANS[provider]) return { prompt: 0, completion: 0 }
  if (listed && !Number.isNaN(Number(listed.prompt) + Number(listed.completion))) return listed
  catalogue()
  return priceIn(read.value?.prices ?? null, provider, model)
}

/**
 * How many tokens a model reads at most, when its provider's list doesn't say: models.dev's, waited for a moment the first time.
 * @param {string} provider @param {string} model @returns {Promise<number | undefined>}
 */
export async function windowOf(provider, model) {
  if (Object.hasOwn(NAMES, provider)) await Promise.race([catalogue(), new Promise((resolve) => setTimeout(resolve, WAIT_MS))])
  return entryIn(read.value?.windows, provider, model)
}
