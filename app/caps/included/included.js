// SPDX-License-Identifier: MIT
// Jean Cloud (D784): Jean's inference gateway, which the policy names (`urls.inference`), as a brain for whoever has no
// key of their own. Its key is a secret Jean makes, 32 random bytes: with no account it is free AI, so much a day, at
// once, and welcome credits past it; credits bought on Stripe's page, which the gateway opens, pay for the rest as it is
// used, and whoever bought finds what is left, invoices and an invitation for colleagues in Settings › Brains. The gateway
// passes each request to Vertex AI and keeps none itself; refused when nothing pays, this asks what to do. From Europe
// alone, at its /eu/, where the device's time zone is in Europe, the person able to change it and policy's `region` to
// hold it. Loaded from the first brain's dialog, back from paying, from an invitation or an invoice's link, and at each
// start once connected, for its hook.
import { html, nothing } from 'lit-html'
import { live } from 'lit-html/directives/live.js'
import { signal } from '@preact/signals-core'
import { register, unlock } from '../../ui/caps.js'
import { app, notify, updateSettings, loadModels, openConversation, showError } from '../../ui/state.js'
import { continueWithBrain, comeBack, leave } from '../../ui/brains.js'
import { getSecret, setSecret } from '../../ui/secrets.js'
import { openSettings, lockedBy } from '../../ui/dialogs.js'
import { INCLUDED, TIERS, inEurope, europeanZone } from '../../ui/auto.js'
import { icons } from '../../ui/menu-icons.js'
import { serviceURL } from '../../core/settings.js'
import { BRAND } from '../../brand.js'
import { base64url } from '../../core/oauth.js'
import { ulid } from '../../core/ulid.js'
import { LLMError } from '../../core/llm.js'
import { t, intlLocales, useStrings } from '../../core/i18n.js'

/** @typedef {import('../../core/types.js').BrainConfig} BrainConfig */

await useStrings('included')

/** The least credits are bought for, in this language's numbers. */
const price = () => new Intl.NumberFormat(intlLocales(), { style: 'currency', currency: INCLUDED.currency, maximumFractionDigits: 0 }).format(INCLUDED.least)
const failed = () => notify(t('included.failed'), { alert: true })
const gateway = () => serviceURL('inference', app.settings.peek(), app.policy)?.replace(/\/?$/, '/')
/** The gateway's brain here, if any, and its secret, which it holds as its key. */
const mine = () => app.settings.peek().brains.find((brain) => brain.included)
const tokenOf = async () => { const brain = mine(); return brain ? /** @type {string | null} */ (await getSecret(app.fs, brain.id)) : null }
/** The gateway's brain as free, as whoever bought its credits, or as a colleague who spends them. @param {BrainConfig['included']} included */
const become = (included) => updateSettings({ brains: app.settings.peek().brains.map((brain) => (brain.included ? { ...brain, included } : brain)) })
/** Where the gateway's brain answers from as policy holds it, `europe` or `world`, or nothing where the person chooses. */
const held = () => /** @type {'europe' | 'world' | undefined} */ (app.policy.region)
/** What the gateway offers, Europe alone among it, asked once. @type {import('@preact/signals-core').Signal<{ europe?: boolean } | null>} */
const offers = signal(null)
const offered = async () => offers.peek() ?? (offers.value = await fetch(/** @type {string} */ (gateway())).then((response) => response.json()).catch(() => ({})))
/** The gateway's brain at its address, the world's or Europe's, at its everyday version. @param {boolean} europe @returns {Pick<BrainConfig, 'baseURL' | 'api' | 'model'>} */
const at = (europe) => ({ baseURL: `${gateway()}${europe ? 'eu/' : ''}v1`, api: 'openai', model: TIERS.included[1] })
/** Its versions listed again, as credits or a place change them, and what is left to spend asked again. @param {BrainConfig} brain */
const relist = (brain) => { app.models.value = Object.fromEntries(Object.entries(app.models.peek()).filter(([id]) => id !== brain.id)); void loadModels(brain); left.value = undefined }
/** The credits left to spend, as the gateway last said, asked when Settings › Brains shows them: undefined until asked, null when it didn't say. @type {import('@preact/signals-core').Signal<number | null | undefined>} */
const left = signal(undefined)
/** Where the conversation whose request was refused is kept while the person pays, to ask it again once the credits come. */
const AGAIN = 'app.included.again'

/** One of the gateway's actions for credits, its answer, or null when it can't be had. @param {string} action @param {Record<string, unknown>} body */
async function call(action, body) {
  const service = gateway()
  const response = service ? await fetch(`${service}${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null) : null
  return response && response.status < 500 && response.status !== 429 && response.status !== 400 ? response.json().catch(() => null) : null
}

/** The gateway as a brain, free until paid for, with a secret of its own made here; one there already is kept. @returns {Promise<BrainConfig>} */
async function connect() {
  const kept = mine()
  if (kept) return kept
  /** @type {BrainConfig} */
  // From Europe alone as policy holds it, else where this device's time zone is in Europe and the gateway offers it.
  const brain = { id: ulid(), provider: 'openrouter', ...at(held() ? held() === 'europe' : europeanZone() && Boolean((await offered()).europe)), included: 'free' }
  await setSecret(app.fs, brain.id, base64url(crypto.getRandomValues(new Uint8Array(32))))
  await updateSettings({ brains: [...app.settings.peek().brains, brain], activeBrain: brain.id })
  await unlock('included')
  return brain
}

/** From the first brain's dialog: free AI at once, and the request kept answered. */
export async function begin() {
  await connect()
  continueWithBrain()
  // The device's brain, asked for with this one on the first brain's dialog, comes while it answers (D329).
  if (sessionStorage.getItem('app.private')) import('../first/first.js').then((module) => module.alsoPrivate())
}

/** To Stripe's page for credits, which brings the person back here. @returns {Promise<void>} */
export async function start() {
  await connect()
  const out = await call('checkout', { token: await tokenOf(), back: location.origin + location.pathname })
  return out?.url ? leave(out.url) : failed()
}

/**
 * Back from Stripe's page (?included) or the pricing page's button (?included=buy), or opening an invitation (?join=…) or
 * an invoice's link to the credits (?recover=…), which makes this secret whoever bought them.
 * @param {URLSearchParams} params
 */
export async function back(params) {
  comeBack()
  if (params.get('included') === 'buy') return start()
  const invite = params.get('join'), code = params.get('recover')
  if (invite || code) {
    await connect()
    const out = await call(invite ? 'join' : 'recover', { ...(invite ? { invite } : { code }), token: await tokenOf() })
    if (out?.state !== (invite ? 'joined' : 'recovered')) return notify(t(out?.state === 'full' ? 'included.full' : out?.state === 'unknown' ? 'included.gone' : 'included.failed'), { alert: true })
  }
  return claim(!invite && !code)
}

/** The credits the secret holds; patient, while a payment comes through, said on screen until it has. Come, the request refused is asked again. */
async function claim(patient = false) {
  const token = await tokenOf(), again = sessionStorage.getItem(AGAIN)
  sessionStorage.removeItem(AGAIN)
  if (!token) return
  if (patient) notify(t('included.waiting'), undefined, 40 * 3000)
  for (let tries = patient ? 40 : 1; tries > 0; tries--) {
    const out = await call('claim', { token })
    if (out?.state === 'live') {
      await become(out.owner ? 'owner' : 'member')
      // The versions credits pay for, listed again.
      relist(/** @type {BrainConfig} */ (mine()))
      notify(t('included.ready', { name: BRAND.name }))
      continueWithBrain()
      if (again && app.current.peek()?.path !== again) await openConversation(again)
      if (again && app.current.peek()?.path === again) (await import('../../ui/send.js')).retry()
      return
    }
    if (out?.state !== 'waiting') return failed()
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
  notify(t('included.late'), { alert: true })
}

/** Stripe's page for invoices, for whoever bought. */
async function invoices() {
  const out = await call('portal', { token: await tokenOf(), back: location.origin + location.pathname })
  return out?.url ? leave(out.url) : failed()
}

/** An invitation for a colleague, copied: their Jean spends the same credits with a secret of its own. */
async function invite() {
  const out = await call('invite', { token: await tokenOf() })
  if (!out?.invite) return failed()
  await navigator.clipboard.writeText(`${location.origin}${location.pathname}?join=${out.invite}`)
  notify(t('included.invited'))
}

/**
 * The gateway refusing when nothing pays (402, its message opening with why): today's free AI (day), everyone's today
 * (busy), or the credits (credits), which leaves the versions they pay for. The person chooses, and the turn stops as if
 * stopped; a colleague has no credits to buy, whoever bought them does.
 * @param {any} e the step @param {(e: any) => any} next
 */
async function* guarded(e, next) {
  try {
    yield* await next(e)
    // Credits were spent: what is left is asked again when Settings › Brains next shows it.
    if (left.peek() !== undefined) left.value = undefined
  } catch (error) {
    const why = error instanceof LLMError && error.status === 402 ? /^HTTP 402: (day|busy|credits):/.exec(error.message)?.[1] : undefined
    if (!why) throw error
    const brain = mine()
    if (why === 'credits' && brain) relist(brain)
    const member = e.brain.included === 'member'
    // Bought from here, the conversation is kept, to ask its request again once the credits come.
    const buy = () => { sessionStorage.setItem(AGAIN, app.current.peek()?.path ?? ''); return start() }
    const choices = /** @type {[string, (() => unknown) | null][]} */ ([['approval.rejectOnce', null], ...(member ? [] : [['included.buy', buy]]), ['included.other', () => openSettings('brains')]])
    const question = t(why === 'credits' && member ? 'included.team' : `included.${why}`)
    const [answer] = await (await import('../../ui/send.js')).askUser([{ multiple: false, question, options: choices.map(([label], at) => ({ label: t(label, { price: price() }), description: '', recommended: !at })) }], undefined, e.signal) ?? []
    void choices[answer?.chosen[0] ?? -1]?.[1]?.()
    throw new LLMError('Jean Cloud refused this request with nothing to pay for it, and the user chose what to do.', { code: 'aborted' })
  }
}

/** The gateway's brain from Europe alone, or from anywhere: its address, shape and version changed. @param {boolean} europe */
async function answerFrom(europe) {
  const brain = mine()
  if (!brain || inEurope(brain) === europe) return
  const moved = { ...brain, ...at(europe) }
  await updateSettings({ brains: app.settings.peek().brains.map((one) => (one.id === brain.id ? moved : one)) })
  relist(moved)
}

/** Whether it answers from Europe alone, where the gateway offers it or policy holds it: a switch, which policy locks. @param {BrainConfig} brain */
function europe(brain) {
  if (!held() && !offers.value) void offered()
  return held() || offers.value?.europe ? html`<ul class="list"><li><label class="item" for="included-europe"><span class="item-text"><strong>${t('included.europe')}</strong>
    <small>${t('included.europeText')}</small></span></label><input id="included-europe" type="checkbox" class="switch" role="switch" ?disabled=${Boolean(held())}
    .checked=${live(inEurope(brain))} @change=${(/** @type {Event} */ e) => answerFrom(/** @type {HTMLInputElement} */ (e.target).checked).catch(showError)}></li></ul>
    ${held() ? html`<p class="muted">${lockedBy()}</p>` : nothing}` : nothing
}

/** What is left to spend, asked once each time Settings › Brains shows it after a change. */
function balance() {
  if (left.value === undefined) {
    left.value = null
    void tokenOf().then((token) => (token ? call('balance', { token }) : null)).then((out) => { if (typeof out?.credits === 'number') left.value = out.credits })
  }
  return typeof left.value !== 'number' ? nothing : html`<p><strong>${t('included.left', { count: left.value })}</strong></p>`
}

/** In Settings › Brains, under who answers: what Jean Cloud is, where it answers from, the credits left; free, or for whoever bought them, more, invoices and invitations. */
function settings() {
  const brain = app.settings.value.brains.find((one) => one.included)
  const buy = html`<button class="button" @click=${() => start()}>${t('included.buy', { price: price() })} ${icons.external}</button>`
  return brain ? html`<section class="included"><h3>${t('included.name', { name: BRAND.name })}</h3><p class="muted">${t('included.text')}</p>${europe(brain)}${balance()}${brain.included === 'member' ? nothing : html`<div class="row">${buy}${brain.included === 'owner'
    ? html`<button class="button" @click=${invoices}>${t('included.manage')} ${icons.external}</button><button class="button" @click=${invite}>${t('included.invite')}</button>` : nothing}</div>`}</section>` : nothing
}

// Policy holds where it answers from: a brain made before it moves there.
if (held()) void answerFrom(held() === 'europe')

register({ id: 'included', hooks: [{ on: 'turn.step', run: (e, next) => (e.brain?.included ? guarded(e, next) : next(e)) }], slots: { brains: { id: 'included', at: 4, draw: settings } } })
