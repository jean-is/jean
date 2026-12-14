// SPDX-License-Identifier: MIT
// Connecting, choosing and removing brains, and the OpenRouter and ChatGPT sign-ins. Loaded with the
// dialogs, or when the page comes back from signing in; Auto's loadModels() stays in state.js.
import { BRAND } from '../brand.js'
import { PROVIDERS, listModels, checkKey } from '../core/llm.js'
import { createVerifier, challengeS256, openRouterAuthURL, exchangeOpenRouterCode } from '../core/oauth.js'
import { t } from '../core/i18n.js'
import { ulid } from '../core/ulid.js'
import { isLocal } from '../core/settings.js'
import { setSecret, deleteSecret } from './secrets.js'
import { app, activeBrain, updateSettings, notify, send, showError } from './state.js'
import { loaded } from './caps.js'
import { plain } from './composer.js'

/** @typedef {import('../core/types.js').BrainConfig} BrainConfig */

/**
 * Connect a brain: validate by listing its models, store the key encrypted.
 * @param {{ provider: BrainConfig['provider'], apiKey?: string, baseURL?: string, model?: string }} input
 */
export async function connectBrain({ provider, apiKey, baseURL, model }) {
  const defaults = PROVIDERS[provider]
  /** @type {BrainConfig} */
  const brain = {
    id: ulid(),
    provider,
    api: /** @type {BrainConfig['api']} */ (defaults.api),
    baseURL: (baseURL || defaults.baseURL).replace(/\/+$/, ''),
    model: model ?? defaults.defaultModel ?? '',
    ...(provider === 'openrouter' && { headers: { 'HTTP-Referer': location.origin, 'X-Title': BRAND.name } }),
  }
  await checkKey({ brain, apiKey })
  // A provider counts its list of models against the key's limits, and answers 429 only once it has taken the key:
  // with a model to start on, the brain is connected, and the list is asked for again later.
  const models = await listModels({ brain, apiKey }).catch((error) => {
    if (error?.code === 'rate_limit' && brain.model) return undefined
    throw error
  })
  if (!brain.model) brain.model = models?.[0]?.id ?? ''
  if (apiKey) await setSecret(app.fs, brain.id, apiKey)
  if (models) app.models.value = { ...app.models.value, [brain.id]: models }
  await updateSettings({ brains: [...app.settings.value.brains, brain], activeBrain: brain.id })
  return brain
}

/** Adds a brain that needs no connection check (the on-device one) and makes it active. @param {BrainConfig} brain */
export async function addBrain(brain) {
  const others = app.settings.value.brains.filter((existing) => existing.provider !== brain.provider || brain.provider !== 'device')
  await updateSettings({ brains: [...others, brain], activeBrain: brain.id })
}

/** After connecting a brain: close the dialog and send what the user had typed. */
export function continueWithBrain() {
  app.dialog.value = null
  const pending = plain.of(app.draft.value).trim()
  if (pending && !app.current.value?.records.length) send(pending)
}

/** @param {string} id */
export async function removeBrain(id) {
  await deleteSecret(app.fs, id)
  const brains = app.settings.value.brains.filter((brain) => brain.id !== id)
  // The last ChatGPT brain gone, the bridge signs out of it (D262).
  const signOut = app.settings.value.brains.some((brain) => brain.id === id && brain.provider === 'chatgpt') && !brains.some((brain) => brain.provider === 'chatgpt')
  await updateSettings({ brains, activeBrain: brains[0]?.id ?? null })
  if (signOut && loaded.peek().has('machine')) (await import('../caps/machine/machine.js')).chatgptSignOut().catch(() => {})
}

/** Changes a brain's version, without choosing it. @param {string} id @param {string} model */
export async function setVersion(id, model) {
  if (model) await updateSettings({ brains: app.settings.value.brains.map((brain) => (brain.id === id ? { ...brain, model } : brain)) })
}

/** Sets how much a brain thinks, or, with none, lets Auto decide (D414). @param {string} id @param {string} effort */
export async function setEffort(id, effort) {
  await updateSettings({ brains: app.settings.value.brains.map((brain) => (brain.id === id ? { ...brain, effort: /** @type {BrainConfig['effort']} */ (effort || undefined) } : brain)) })
}

/**
 * Sets one of Auto's steps, 0 quick to 2 demanding: its brain and version, how much it thinks; with none of them left, the step
 * is Auto's to choose again (D773). @param {number} level @param {import('../core/types.js').Step} change
 */
export async function setStep(level, change) {
  const steps = [0, 1, 2].map((at) => app.settings.value.steps?.[at] ?? null)
  const step = Object.fromEntries(Object.entries({ ...steps[level], ...change }).filter(([, value]) => value))
  steps[level] = Object.keys(step).length ? step : null
  await updateSettings({ steps: steps.some(Boolean) ? steps : undefined })
}

/**
 * A kind of message of the person's own (D777): a new one, its words still to write, answered by the brain Auto leans on; one
 * changed; or, its change null, removed. @param {string | null} id null for a new one @param {Partial<import('../core/types.js').OwnKind> | null} change
 */
export async function setKind(id, change) {
  const kinds = app.settings.value.kinds ?? [], next = id === null ? [...kinds, /** @type {import('../core/types.js').OwnKind} */ ({ about: '', brain: '', model: '', ...change, id: ulid() })] : change === null ? kinds.filter((kind) => kind.id !== id) : kinds.map((kind) => (kind.id === id ? { ...kind, ...change } : kind))
  await updateSettings({ kinds: next.length ? next : undefined })
}

/** Keeps a brain to some projects, or, with none, uses it in every one (D194). @param {string} id @param {string[] | undefined} projects */
export async function keepBrain(id, projects) {
  await updateSettings({ brains: app.settings.value.brains.map((brain) => (brain.id === id ? { ...brain, projects } : brain)) })
}

/** @param {string} id @param {string} [model] */
export async function useBrain(id, model) {
  const brains = app.settings.value.brains.map((brain) => (brain.id === id && model ? { ...brain, model } : brain))
  await updateSettings({ brains, activeBrain: id })
}

/** Keeps messages on this device, or lets them go to the cloud; a brain there picked by hand gives way to Auto. @param {boolean} on */
export async function keepOnDevice(on) {
  const [brain, { auto, wasAuto }] = [activeBrain.value, app.settings.value]
  // Auto set for it, put back as it was after, so that nothing chosen while kept goes out then (caps/devices/).
  await updateSettings(on ? { cloud: false, ...(brain && !isLocal(brain) && { auto: true, wasAuto: auto }) } : { cloud: true, ...(wasAuto !== undefined && { auto: wasAuto, wasAuto: undefined }) })
}

/** Leaves to sign in somewhere that comes back to this page, with what the user had typed and shared, and where they were. @param {string} url */
export function leave(url) {
  sessionStorage.setItem('app.draft', app.draft.value)
  // The files shared are kept in the project; the box's note of them comes back too, so the request goes with them (D366).
  try { sessionStorage.setItem('app.files', JSON.stringify(app.attachments.value.filter((item) => item.status === 'ready').map(({ preview, ...item }) => item))) } catch {}
  sessionStorage.setItem('app.route', location.hash)
  location.assign(url)
}

/** Back from signing in: what the user had typed and shared comes back, where they were. */
export function comeBack() {
  app.draft.value = sessionStorage.getItem('app.draft') ?? ''
  app.attachments.value = JSON.parse(sessionStorage.getItem('app.files') ?? '[]')
  for (const key of ['app.draft', 'app.files']) sessionStorage.removeItem(key)
  history.replaceState(null, '', location.pathname + (sessionStorage.getItem('app.route') ?? ''))
  sessionStorage.removeItem('app.route')
  dispatchEvent(new HashChangeEvent('hashchange'))
}

export async function startOpenRouter() {
  const verifier = createVerifier()
  sessionStorage.setItem('app.pkce', verifier)
  const callbackURL = location.origin + location.pathname
  leave(openRouterAuthURL({ callbackURL, challenge: await challengeS256(verifier) }))
}

/**
 * Finish a sign-in when the page comes back: from OpenRouter with ?code=…, from ChatGPT with ?chatgpt=… (D262). Or open
 * where a comparison page leads: ?brain=<way>, Settings › Brains with that way open; ?restore, Settings › Your
 * data's Bring in, which takes another assistant's export; ?sample, the sample spreadsheet in the box with its request;
 * ?help=<article>, a help article's Show me. Or Jean Cloud's (D784): ?included, back from paying, ?included=buy, the pricing
 * page's button, ?join=…, a colleague's invitation, ?recover=…, an invoice's link to the credits.
 */
export async function finishSignIn() {
  const params = new URLSearchParams(location.search)
  if (['included', 'join', 'recover'].some((name) => params.has(name))) return (await import('../caps/included/included.js')).back(params)
  if (['brain', 'restore', 'sample', 'help'].some((name) => params.has(name))) {
    history.replaceState(null, '', location.pathname + location.hash)
    if (params.has('help')) return (await import('../caps/tour/live.js')).start(params.get('help') ?? '')
    return params.has('sample') ? (await import('./composer.js')).idea({ key: 'sample' }) : (await import('./brain-pages.js')).openAt(params.get('brain'))
  }
  // OpenRouter's comes back with no state: one with a state is another sign-in's.
  const code = params.has('state') ? null : params.get('code')
  const chatgpt = params.get('chatgpt')
  const verifier = sessionStorage.getItem('app.pkce')
  if (!(code && verifier) && !chatgpt) return
  sessionStorage.removeItem('app.pkce')
  comeBack()
  if (chatgpt) return (await import('./brain-pages.js')).chatgptBack(chatgpt)
  try {
    const apiKey = await exchangeOpenRouterCode({ code: String(code), verifier: String(verifier) })
    await connectBrain({ provider: 'openrouter', apiKey })
    notify(t('brain.connected'))
    continueWithBrain()
    // The device's brain, asked for with this one on the first brain's dialog, comes while it answers (D329).
    if (sessionStorage.getItem('app.private')) import('../caps/first/first.js').then((module) => module.alsoPrivate())
  } catch (error) {
    showError(error)
  }
}
