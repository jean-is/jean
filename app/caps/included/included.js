// SPDX-License-Identifier: MIT
// AI included (D784): Jean's inference gateway, which the policy names (`urls.inference`), as a brain for whoever has no
// key of their own. Its key is a secret Jean makes, 32 random bytes: with no account it is free AI, so much a day, at
// once; paid for on Stripe's page, which the gateway opens, it is a month's AI, and whoever paid finds invoices and invites
// colleagues in Settings › Brains. The gateway passes each request to providers that keep nothing (zero data retention)
// and keeps none itself; refused at a cap, this asks what to do. From Europe alone, at its /eu/, where the device's time
// zone is in Europe, the person able to change it and policy's `region` to hold it. Loaded from the first brain's dialog, back from paying
// or from an invitation, and at each start once connected, for its hook.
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
import { base64url } from '../../core/oauth.js'
import { ulid } from '../../core/ulid.js'
import { LLMError } from '../../core/llm.js'
import { t, intlLocales, useStrings } from '../../core/i18n.js'

/** @typedef {import('../../core/types.js').BrainConfig} BrainConfig */

await useStrings('included')

const price = () => new Intl.NumberFormat(intlLocales(), { style: 'currency', currency: INCLUDED.currency, maximumFractionDigits: 0 }).format(INCLUDED.month)
const failed = () => notify(t('included.failed'), { alert: true })
const gateway = () => serviceURL('inference', app.settings.peek(), app.policy)?.replace(/\/?$/, '/')
/** The gateway's brain here, if any, and its secret, which it holds as its key. */
const mine = () => app.settings.peek().brains.find((brain) => brain.included)
const tokenOf = async () => { const brain = mine(); return brain ? /** @type {string | null} */ (await getSecret(app.fs, brain.id)) : null }
/** The gateway's brain as free, or as a plan's. @param {BrainConfig['included']} included */
const become = (included) => updateSettings({ brains: app.settings.peek().brains.map((brain) => (brain.included ? { ...brain, included } : brain)) })
/** Where the gateway's brain answers from as policy holds it, `europe` or `world`, or nothing where the person chooses. */
const held = () => /** @type {'europe' | 'world' | undefined} */ (app.policy.region)
/** What the gateway offers, Europe alone among it, asked once. @type {import('@preact/signals-core').Signal<{ europe?: boolean } | null>} */
const offers = signal(null)
const offered = async () => offers.peek() ?? (offers.value = await fetch(/** @type {string} */ (gateway())).then((response) => response.json()).catch(() => ({})))
/** The gateway's brain at its address, the world's or Europe's, at its everyday version. @param {boolean} europe @returns {Pick<BrainConfig, 'baseURL' | 'api' | 'model'>} */
const at = (europe) => ({ baseURL: `${gateway()}${europe ? 'eu/' : ''}v1`, api: 'openai', model: TIERS[europe ? 'includedEurope' : 'included'][1] })
/** Its versions listed again, as a plan or a place changes them. @param {BrainConfig} brain */
const relist = (brain) => { app.models.value = Object.fromEntries(Object.entries(app.models.peek()).filter(([id]) => id !== brain.id)); void loadModels(brain) }
/** Where the conversation whose request a cap stopped is kept while the person pays, to ask it again once the plan is live. */
const AGAIN = 'app.included.again'

/** One of the gateway's actions for plans, its answer, or null when it can't be had. @param {string} action @param {Record<string, unknown>} body */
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

/** To Stripe's page for the plan, or for another month's AI this month; already paid for, the plan is claimed. @param {'plan' | 'month'} [kind] @returns {Promise<void>} */
export async function start(kind = 'plan') {
  await connect()
  const out = await call('checkout', { token: await tokenOf(), back: location.origin + location.pathname, ...(kind === 'month' && { kind }) })
  if (out?.url) return leave(out.url)
  return out?.state === 'held' ? claim(true) : out?.state === 'ended' ? start() : failed()
}

/**
 * Back from Stripe's page (?included) or the pricing page's button (?included=buy), or opening an invitation (?join=…).
 * @param {URLSearchParams} params
 */
export async function back(params) {
  comeBack()
  if (params.get('included') === 'buy') return start()
  const invite = params.get('join')
  if (invite) {
    await connect()
    const out = await call('join', { invite, token: await tokenOf() })
    if (out?.state !== 'joined') return out?.state === 'full' ? notify(t('included.full'), { alert: true }) : failed()
  }
  return claim(!invite)
}

/** The plan the secret holds; patient, while a payment comes through, said on screen until it has. Live, the request a cap stopped is asked again. */
async function claim(patient = false) {
  const token = await tokenOf(), again = sessionStorage.getItem(AGAIN)
  sessionStorage.removeItem(AGAIN)
  if (!token) return
  if (patient) notify(t('included.waiting'), undefined, 40 * 3000)
  for (let tries = patient ? 40 : 1; tries > 0; tries--) {
    const out = await call('claim', { token })
    if (out?.state === 'live') {
      await become(out.owner ? 'owner' : 'member')
      // The plan's versions, listed again.
      relist(/** @type {BrainConfig} */ (mine()))
      notify(t('included.ready'))
      continueWithBrain()
      if (again && app.current.peek()?.path !== again) await openConversation(again)
      if (again && app.current.peek()?.path === again) (await import('../../ui/send.js')).retry()
      return
    }
    if (out?.state !== 'waiting') return out?.state === 'full' ? notify(t('included.full'), { alert: true }) : failed()
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
  notify(t('included.late'), { alert: true })
}

/** Stripe's page for invoices, payment and cancelling, for whoever paid. */
async function invoices() {
  const out = await call('portal', { token: await tokenOf(), back: location.origin + location.pathname })
  return out?.url ? leave(out.url) : failed()
}

/** An invitation for a colleague, copied: their Jean joins the plan with a secret of its own. */
async function invite() {
  const out = await call('invite', { token: await tokenOf() })
  if (!out?.invite) return failed()
  await navigator.clipboard.writeText(`${location.origin}${location.pathname}?join=${out.invite}`)
  notify(t('included.invited'))
}

/**
 * The gateway refusing at a cap (402, its message opening with which): today's free AI (day), everyone's today (busy), the
 * plan's month (month), or no free AI there (plan). The person chooses, and the turn stops as if stopped.
 * @param {any} e the step @param {(e: any) => any} next
 */
async function* guarded(e, next) {
  try {
    yield* await next(e)
  } catch (error) {
    const why = error instanceof LLMError && error.status === 402 ? /^HTTP 402: (day|busy|month|plan):/.exec(error.message)?.[1] : undefined
    if (!why) throw error
    // Refused as free, the plan has ended.
    if (why !== 'month' && e.brain.included !== 'free') await become('free')
    const now = new Date(), reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 12))
    // Paid for from here, the conversation is kept, to ask its request again once the plan is live.
    const paid = (/** @type {'plan' | 'month'} */ kind) => () => { sessionStorage.setItem(AGAIN, app.current.peek()?.path ?? ''); return start(kind) }
    const other = () => openSettings('brains'), subscribe = paid('plan')
    // The first, recommended: subscribing where there is no free AI, else waiting.
    const choices = /** @type {[string, (() => unknown) | null][]} */ (why === 'month' ? [['approval.rejectOnce', null], ['included.more', paid('month')], ['included.other', other]]
      : why === 'plan' ? [['included.subscribe', subscribe], ['included.other', other], ['approval.rejectOnce', null]] : [['approval.rejectOnce', null], ['included.subscribe', subscribe], ['included.other', other]])
    const question = why === 'month' ? t('included.limit', { date: new Intl.DateTimeFormat(intlLocales(), { month: 'long', day: 'numeric' }).format(reset) }) : t(`included.${why}`, { price: price() })
    const [answer] = await (await import('../../ui/send.js')).askUser([{ multiple: false, question, options: choices.map(([label], at) => ({ label: t(label, { price: price() }), description: '', recommended: !at })) }], undefined, e.signal) ?? []
    void choices[answer?.chosen[0] ?? -1]?.[1]?.()
    throw new LLMError('AI included refused this request at a cap, and the user chose what to do.', { code: 'aborted' })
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

/** In Settings › Brains, under who answers: what AI included is, where it answers from; free, the plan; for whoever paid, invoices and invitations. */
function settings() {
  const brain = app.settings.value.brains.find((one) => one.included)
  return brain ? html`<section class="included"><h3>${t('included.name')}</h3><p class="muted">${t('included.text')}</p>${europe(brain)}${brain.included === 'member' ? nothing : html`<div class="row">${brain.included === 'free'
    ? html`<button class="button" @click=${() => start()}>${t('included.subscribe', { price: price() })} ${icons.external}</button>`
    : html`<button class="button" @click=${invoices}>${t('included.manage')} ${icons.external}</button><button class="button" @click=${invite}>${t('included.invite')}</button>`}</div>`}</section>` : nothing
}

// Policy holds where it answers from: a brain made before it moves there.
if (held()) void answerFrom(held() === 'europe')

register({ id: 'included', hooks: [{ on: 'turn.step', run: (e, next) => (e.brain?.included ? guarded(e, next) : next(e)) }], slots: { brains: { id: 'included', at: 4, draw: settings } } })
