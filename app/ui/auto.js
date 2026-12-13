// SPDX-License-Identifier: MIT
// Auto: the cheapest brain that can do the job, chosen from reflex answers (docs/product.md,
// "Brains: picker and Auto"). Within a conversation it steps up, never down, so the
// provider's cache stays warm; a new conversation starts again from the bottom. Its three
// steps may each be any brain in the cloud, and a mix says how it climbs them (D773).
import { isLocal } from '../core/settings.js'
import { YES } from './questions.js'

/** @typedef {import('../core/types.js').BrainConfig} BrainConfig */
/** @typedef {import('../core/types.js').Effort} Effort */
/** @typedef {import('../core/types.js').Step} Step */
/** @typedef {import('../core/types.js').OwnKind} OwnKind */
/** @typedef {'less' | 'balanced' | 'best'} Mix */
/** @typedef {'only' | 'private' | 'offline' | 'personal' | 'demand' | 'unhappy' | 'default' | 'kind'} Reason */
/**
 * What the reflexes made of a message, when they're on (ui/discovery.js), and whether it shares a picture; in a child's profile, a danger (D228);
 * how sure they are it is of each kind of message the person named, by its id (D777).
 * @typedef {{ demand?: number, personal?: boolean, unhappy?: boolean, pictures?: boolean, danger?: string, kinds?: Record<string, number> }} Signals  demand: 0 (chat) to 3 (expert)
 */

/**
 * Fast, smart and best, per provider: provider identities (D33), replaceable by policy, and
 * used only when the provider's own list has them.
 */
export const TIERS = /** @type {Record<string, string[]>} */ ({
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
  openrouter: ['google/gemini-3.8-flash', 'anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.5'],
  // AI included's (D784): OpenRouter's cheapest that do the work, within its month's cap.
  included: ['anthropic/claude-haiku-5.5', 'google/gemini-3.8-flash', 'anthropic/claude-sonnet-5.5'],
  // From Europe, Gemini's on Vertex AI's European multi-region, as its OpenAI-compatible address names them.
  includedEurope: ['google/gemini-3.5-flash-lite', 'google/gemini-3.5-flash', 'google/gemini-4-carbon'],
  openai: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.2-astra'],
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-carbon'],
  vertex: ['google/gemini-3.5-flash-lite', 'google/gemini-3.8-flash', 'google/gemini-4-carbon'],
  // Mistral's Medium is retired and its Large costs less than it did: Best is the brain as it is, Large unless the person changed it.
  mistral: ['mistral-small-latest', 'mistral-large-latest'],
  vercel: ['anthropic/claude-haiku-5.5', 'anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.5'],
  claudecode: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
  // Copilot counts each version's requests at its own rate, none free: Haiku and Sonnet once, Opus fifteen times.
  copilot: ['claude-haiku-5.5', 'claude-sonnet-5.5', 'claude-opus-5.5'],
  // Antigravity offers Gemini 4's fast one and none deeper: Best is the brain as it is until it does.
  antigravity: ['gemini-3.8-flash', 'gemini-4-hydrogen'],
  chatgpt: ['gpt-6-luna', 'gpt-6-sol', 'gpt-6-astra'],
})

/** Whether AI included answers from Europe alone: its gateway's /eu/ (D784). @param {BrainConfig} brain */
export const inEurope = (brain) => Boolean(brain.included && brain.baseURL.endsWith('/eu/v1'))
/** Zones of the EU, the EEA, the UK and Switzerland outside Europe/…: islands, Ceuta, Cyprus and the EU's outermost regions. */
const EUROPEAN = new Set(['Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Reykjavik', 'Atlantic/Faroe', 'Arctic/Longyearbyen', 'Africa/Ceuta', 'Asia/Nicosia',
  'Asia/Famagusta', 'America/Guadeloupe', 'America/Martinique', 'America/Cayenne', 'America/Marigot', 'Indian/Reunion', 'Indian/Mayotte'])
/**
 * Whether this device's time zone is in Europe, where AI included answers from Europe alone unless the person or policy says
 * otherwise (D784): read on the device, never from an address. @param {string} [zone]
 */
export const europeanZone = (zone = new Intl.DateTimeFormat().resolvedOptions().timeZone ?? '') => zone.startsWith('Europe/') || EUROPEAN.has(zone)

/** What AI included costs a person a month (D784), as jean.is's pricing page says (test/pricing.test.js). */
export const INCLUDED = { month: 9, currency: 'EUR' }

// Whether a brain never leaves this computer is a setting's matter, known before Auto loads (D140).
export { isLocal }

/**
 * How each mix climbs the three steps (D773): the step each demand starts on, 0 chat → 3 expert, and without Intuition as
 * for an everyday request; and how much a step thinks when neither it nor its brain says.
 * @type {Record<Mix, { levels: number[], efforts: (Effort | undefined)[] }>}
 */
export const MIXES = {
  less: { levels: [0, 0, 0, 0], efforts: ['low'] },
  balanced: { levels: [0, 1, 1, 2], efforts: [] },
  best: { levels: [0, 2, 2, 2], efforts: [undefined, undefined, 'high'] },
}

/** Demand (0 chat → 3 expert) to a step, as a mix climbs them: fast, smart, smart, best. @param {number} demand */
export const tierFor = (demand, levels = MIXES.balanced.levels) => levels[Math.min(3, Math.max(0, Math.round(demand)))]

/**
 * Auto's three steps, quick, everyday and demanding (D773): each the brain and version the user set, while that brain is
 * among these, in the cloud, on this device or on this computer; else the version for that level of the brain in the cloud
 * Auto leans on, when its provider's list has one; else none.
 * @param {{ brains: BrainConfig[], preferred?: string | null, steps?: (Step | null)[], tiers?: Record<string, string[]>,
 *   has?: (brain: BrainConfig, model: string) => boolean }} input brains: those it may choose
 * @returns {(BrainConfig | null)[]}
 */
export function stepsOf({ brains, preferred, steps = [], tiers = TIERS, has = () => true }) {
  const clouds = brains.filter((brain) => !isLocal(brain))
  const lean = clouds.find((brain) => brain.id === preferred) ?? clouds[0]
  return [0, 1, 2].map((level) => {
    const set = steps[level]?.model && brains.find((brain) => brain.id === steps[level]?.brain)
    const model = lean && tiers[lean.included ? (inEurope(lean) ? 'includedEurope' : 'included') : lean.provider]?.[level]
    return set ? { ...set, model: /** @type {string} */ (steps[level]?.model) } : model && has(lean, model) ? { ...lean, model } : null
  })
}

/**
 * The kind of message of the person's own a task is of (D777): the one an earlier message of it was found of while it is still
 * theirs, so a task keeps its brain; else the one Intuition is surest this message is of, at YES. With the brain it gives, at
 * its version, while that brain is among those Auto may choose here and sees a picture the task shares; else none, and Auto's
 * steps answer. @param {{ kinds?: OwnKind[], kept?: string, found?: Record<string, number>, brains: BrainConfig[],
 *   sees?: (brain: BrainConfig) => boolean, pictures?: boolean }} input brains: those Auto may choose here
 * @returns {{ kind: OwnKind, brain: BrainConfig } | undefined}
 */
export function ownKind({ kinds = [], kept, found = {}, brains, sees = () => true, pictures = false }) {
  const given = (/** @type {OwnKind | undefined} */ kind, brain = kind && brains.find((one) => one.id === kind.brain)) => (kind && brain && (!pictures || sees(brain)) ? { kind, brain: { ...brain, model: kind.model || brain.model } } : undefined)
  return given(kinds.find((kind) => kind.id === kept) ?? kinds.filter((kind) => kind.about.trim() && (found[kind.id] ?? 0) >= YES).sort((a, b) => (found[b.id] ?? 0) - (found[a.id] ?? 0))[0])
}

/**
 * The skill among these a task started with (D773), named with / in its first message: the first that message named, read from
 * the note it came with once sent, else from the words about to be.
 * @param {string} text @param {import('../core/types.js').Envelope[]} records @param {string[]} names
 */
export function startedWith(text, records, names) {
  const first = records.findIndex(({ update }) => update?.sessionUpdate === 'user_message_chunk')
  if (first >= 0) return records.slice(0, first).flatMap(({ update }) => (update?.sessionUpdate === '_system_note' && update.data.kind === 'mentions' ? update.data.skills : [])).find((name) => names.includes(name))
  const at = (/** @type {string} */ name) => text.search(new RegExp(`(?:^|\\s)/${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'iu'))
  return names.filter((name) => at(name) >= 0).sort((a, b) => at(a) - at(b))[0]
}

/** Who makes a brain's model, as its name tells, else as its provider does. @param {BrainConfig} brain */
const makerOf = ({ provider, model }) => (/claude|sonnet|opus|haiku/i.test(model) ? 'anthropic' : /(^|\/)(gpt|o\d)/i.test(model) ? 'openai' : /gemini|gemma/i.test(model) ? 'google'
  : /** @type {Record<string, string>} */ ({ claudecode: 'anthropic', chatgpt: 'openai' })[provider] ?? provider)

/** A brain of another maker than the one that wrote an answer, to double-check it (D100): one in the cloud first. @param {BrainConfig} wrote @param {BrainConfig[]} brains those that may read it */
export const secondOpinion = (wrote, brains) => ((others) => others.find((one) => !isLocal(one)) ?? others[0])(brains.filter((one) => makerOf(one) !== makerOf(wrote)))

/** How much a brain thinks, from least to most (D414). @type {readonly Effort[]} */
export const EFFORTS = ['low', 'medium', 'high']

/**
 * How much the brain thinks for a message (D414): the brain's own setting, or as much as the request demands, read as
 * Auto's tiers are, a step more when the user seems unhappy, never less than before in the conversation; without
 * Intuition and before anything was asked, the brain's own default.
 * @param {{ setting?: Effort, signals?: Signals, floor?: number }} input floor: the most asked so far, by EFFORTS' index
 * @returns {Effort | undefined}
 */
export function chooseEffort({ setting, signals = {}, floor = -1 }) {
  const asked = signals.demand === undefined ? -1 : tierFor(signals.demand) + (signals.unhappy ? 1 : 0)
  return setting ?? EFFORTS[Math.min(2, Math.max(floor, asked))]
}

/**
 * @param {{ brains: BrainConfig[], preferred?: string | null, cloud?: boolean, online?: boolean, signals?: Signals,
 *   floor?: number, has?: (brain: BrainConfig, model: string) => boolean, sees?: (brain: BrainConfig) => boolean,
 *   tiers?: Record<string, string[]>, mix?: Mix, steps?: (Step | null)[] }} input
 *   floor: the level already used in this conversation; cloud false: "Keep on this device";
 *   online false: the browser is offline, so a brain on this device answers when there is one (D269);
 *   sees: whether a brain is shown pictures; mix and steps: the user's, which Auto climbs (D773)
 * @returns {{ brain: BrainConfig, level: number, reason: Reason, effort?: Effort } | null} effort: how much the step thinks, if anything says
 */
export function chooseBrain({ brains, preferred, cloud = true, online = true, signals = {}, floor = 0, has = () => true, sees = () => true, tiers = TIERS, mix = 'balanced', steps = [] }) {
  // The device's brain first, unless a picture needs a private brain that can see it.
  const local = (signals.pictures && brains.find((brain) => isLocal(brain) && sees(brain))) || brains.find((brain) => brain.api === 'device') || brains.find(isLocal)
  // In the cloud, the ones that can see when there is a picture, if any can (D645), leaning on the one preferred, or the first.
  const remotes = cloud && (online || !local) ? brains.filter((brain) => !isLocal(brain)) : []
  const seeing = remotes.filter((brain) => signals.pictures && sees(brain))
  const pool = seeing.length ? seeing : remotes
  const lean = pool.find((brain) => brain.id === preferred) ?? pool[0]
  if (!lean) return local ? { brain: local, level: floor, reason: !cloud ? 'private' : brains.every(isLocal) ? 'only' : 'offline' } : null
  if (local && signals.personal && (!signals.pictures || sees(local))) return { brain: local, level: floor, reason: 'personal' }
  const { levels, efforts } = MIXES[mix] ?? MIXES.balanced
  const level = Math.min(2, Math.max(floor, tierFor(signals.demand ?? 1, levels) + (signals.unhappy ? 1 : 0)))
  // A step may be a brain on this device or this computer, one that sees a picture when there is one.
  const near = brains.filter((one) => isLocal(one) && (!signals.pictures || sees(one)))
  const brain = stepsOf({ brains: [...pool, ...near], preferred, steps, tiers, has })[level] ?? lean
  const reason = signals.unhappy ? 'unhappy' : signals.demand !== undefined ? 'demand' : 'default'
  return { brain, level, reason, effort: steps[level]?.effort ?? brain.effort ?? efforts[level] }
}
