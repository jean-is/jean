// SPDX-License-Identifier: MIT
// Jean Cloud (D784): Jean's inference gateway, which the policy names (`urls.inference`), as a brain for whoever has no
// key of their own. Its key is a secret Jean makes, 32 random bytes: with no account it is free AI, so much a day, at
// once, and welcome credits past it; credits, where the gateway sells them, pay for the rest as it is used, so many euros
// of them chosen here, then paid on Stancer's page, which the gateway opens. Whoever bought finds what is left and an invitation for colleagues in
// Settings › Brains, and in Settings › Invoices the invoices the gateway made and the link that moves the credits to
// another device, opened there right after buying. The gateway passes each request to Vertex AI and keeps none itself;
// refused when nothing pays, this asks what to do. From Europe alone, at its /eu/, where the device's time zone is in
// Europe, the person able to change it and policy's `region` to hold it. Loaded from the first brain's dialog, back from
// paying, from an invitation or an invoice's link, and at each start once connected, for its hook.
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
import { save } from '../../ui/save.js'
import { serviceURL } from '../../core/settings.js'
import { BRAND } from '../../brand.js'
import { base64url } from '../../core/oauth.js'
import { ulid } from '../../core/ulid.js'
import { LLMError } from '../../core/llm.js'
import { t, intlLocales, useStrings } from '../../core/i18n.js'

/** @typedef {import('../../core/types.js').BrainConfig} BrainConfig */

await useStrings('included')

/** Euros in this language's numbers, whole or to the cent. */
const money = (/** @type {number} */ euros, cents = 0) => new Intl.NumberFormat(intlLocales(), { style: 'currency', currency: INCLUDED.currency, minimumFractionDigits: cents, maximumFractionDigits: cents }).format(euros)
/** The least credits are bought for. */
const price = () => money(INCLUDED.least)
/** What a payment may be, in euros, chosen here: Stancer's page takes a fixed amount. */
const AMOUNTS = [INCLUDED.least, 10, 20, 50, 100, 250]
/** Whether Settings › Brains asks how much to buy. */
const buying = signal(false)
/**
 * Whoever bought's invoices, newest first, and the code of the link in them, as the gateway last said: undefined until
 * asked, null when it didn't say. @type {import('@preact/signals-core').Signal<{ invoices: { number: string, at: number, amount: number }[], recover: string } | null | undefined>}
 */
const bills = signal(undefined)
const failed = () => notify(t('included.failed'), { alert: true })
const gateway = () => serviceURL('inference', app.settings.peek(), app.policy)?.replace(/\/?$/, '/')
/** The gateway's brain here, if any, and its secret, which it holds as its key. */
const mine = () => app.settings.peek().brains.find((brain) => brain.included)
const tokenOf = async () => { const brain = mine(); return brain ? /** @type {string | null} */ (await getSecret(app.fs, brain.id)) : null }
/** The gateway's brain as free, as whoever bought its credits, or as a colleague who spends them. @param {BrainConfig['included']} included */
const become = (included) => updateSettings({ brains: app.settings.peek().brains.map((brain) => (brain.included ? { ...brain, included } : brain)) })
/** Where the gateway's brain answers from as policy holds it, `europe` or `world`, or nothing where the person chooses. */
const held = () => /** @type {'europe' | 'world' | undefined} */ (app.policy.region)
/** What the gateway offers, credits and Europe alone among it, asked once. @type {import('@preact/signals-core').Signal<{ credits?: boolean, europe?: boolean } | null>} */
const offers = signal(null)
const offered = async () => offers.peek() ?? (offers.value = await fetch(/** @type {string} */ (gateway())).then((response) => response.json()).catch(() => ({})))
/** Whether the gateway sells credits, as it last said: without a payment service it gives free AI alone. */
const sells = () => { if (!offers.value) void offered(); return Boolean(offers.value?.credits) }
/** The gateway's brain at its address, the world's or Europe's, at its everyday version. @param {boolean} europe @returns {Pick<BrainConfig, 'baseURL' | 'api' | 'model'>} */
const at = (europe) => ({ baseURL: `${gateway()}${europe ? 'eu/' : ''}v1`, api: 'openai', model: TIERS.included[1] })
/** Its versions listed again, as credits or a place change them, and what is left to spend asked again. @param {BrainConfig} brain */
const relist = (brain) => { app.models.value = Object.fromEntries(Object.entries(app.models.peek()).filter(([id]) => id !== brain.id)); void loadModels(brain); left.value = undefined }
/** The credits left to spend, as the gateway last said, asked when Settings › Brains shows them: undefined until asked, null when it didn't say. @type {import('@preact/signals-core').Signal<number | null | undefined>} */
const left = signal(undefined)
/** Where the conversation whose request was refused is kept while the person pays, to ask it again once the credits come. */
const AGAIN = 'app.included.again'

/** One of the gateway's actions for credits, its response, or null when it can't be reached. @param {string} action @param {Record<string, unknown>} body */
const post = async (action, body) => { const service = gateway(); return service ? fetch(`${service}${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null) : null }
/** One of the gateway's actions for credits, its answer, or null when it can't be had. @param {string} action @param {Record<string, unknown>} body */
async function call(action, body) {
  const response = await post(action, body)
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

/** Credits, so many euros of them asked first in Settings › Brains, which leads to Stancer's page. */
export async function start() {
  await connect()
  buying.value = true
  openSettings('brains')
}

/** To Stancer's page for the amount chosen, a business's details for its invoice, which brings the person back here. @param {SubmitEvent} e */
async function pay(e) {
  e.preventDefault()
  const asked = Object.fromEntries(new FormData(/** @type {HTMLFormElement} */ (e.currentTarget)))
  // The box ticked is the buyer's express request to use the credits at once (L221-25), which the form can't send without.
  const out = await call('checkout', { ...asked, consent: asked.consent === 'on', amount: Number(asked.amount), token: await tokenOf(), back: location.origin + location.pathname })
  return out?.url ? leave(out.url) : failed()
}

/**
 * Back from Stancer's page (?included) or the pricing page's button (?included=buy), or opening an invitation (?join=…) or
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

/**
 * The credits the secret holds; patient, back from paying, said on screen while the payment comes through. Come, the
 * request refused is asked again; bought, Settings › Invoices opens on the invoice and the link that moves the credits,
 * which nothing else keeps for the person.
 */
async function claim(patient = false) {
  const token = await tokenOf(), again = sessionStorage.getItem(AGAIN)
  sessionStorage.removeItem(AGAIN)
  if (!token) return
  for (let tries = patient ? 40 : 1; tries > 0; tries--) {
    const out = await call('claim', { token })
    if (out?.state === 'live') {
      await become(out.owner ? 'owner' : 'member')
      // The versions credits pay for, listed again.
      relist(/** @type {BrainConfig} */ (mine()))
      bills.value = undefined
      notify(t('included.ready', { name: BRAND.name }))
      continueWithBrain()
      if (again && app.current.peek()?.path !== again) await openConversation(again)
      if (again && app.current.peek()?.path === again) (await import('../../ui/send.js')).retry()
      if (patient) openSettings('invoices')
      return
    }
    if (out?.state === 'unpaid') return notify(t('included.unpaid'), { alert: true })
    if (out?.state !== 'waiting') return failed()
    if (patient && tries === 40) notify(t('included.waiting'), undefined, 40 * 3000)
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
  notify(t('included.late'), { alert: true })
}

/** An invoice as the gateway makes it, a page of HTML, saved on this device, which alone holds the secret it asks for. @param {string} number */
async function download(number) {
  const response = await post('invoice', { token: await tokenOf(), back: location.origin + location.pathname, number })
  return response?.ok ? save(await response.blob(), `${number}.html`) : failed()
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
    const sold = Boolean((await offered()).credits)
    const choices = /** @type {[string, (() => unknown) | null][]} */ ([['approval.rejectOnce', null], ...(member || !sold ? [] : [['included.buy', buy]]), ['included.other', () => openSettings('brains')]])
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

/** How much to buy, from five euros, a business's details for its invoice, and the buyer's request to use the credits at once, before Stancer's page. */
const form = () => html`<form class="stack" @submit=${(/** @type {SubmitEvent} */ e) => pay(e).catch(showError)}>
  <label for="included-amount">${t('included.amount')}<select id="included-amount" name="amount">${AMOUNTS.map((euros) => html`<option value=${euros} ?selected=${euros === 10}>${t('included.pack', { count: euros * 100, price: money(euros) })}</option>`)}</select></label>
  ${['company', 'vat', 'address'].map((part) => html`<label for=${`included-${part}`}>${t(`included.${part}`)}<input id=${`included-${part}`} name=${part} maxlength=${part === 'vat' ? 20 : 200}
    autocomplete=${part === 'vat' ? 'off' : part === 'company' ? 'organization' : 'street-address'} dir=${part === 'vat' ? 'ltr' : 'auto'}></label>`)}
  <label class="check" for="included-consent"><input id="included-consent" name="consent" type="checkbox" required> ${t('included.consent')}</label>
  <div class="row"><button class="button primary">${t('included.pay')} ${icons.external}</button></div></form>`

/** In Settings › Brains, under who answers: what Jean Cloud is, where it answers from, the credits left; free, or for whoever bought them, more, invoices and invitations. */
function settings() {
  const brain = app.settings.value.brains.find((one) => one.included)
  const sold = sells(), buy = buying.value || !sold ? nothing : html`<button class="button" @click=${() => { buying.value = true }}>${t('included.buy', { price: price() })}</button>`
  return brain ? html`<section class="included"><h3>${t('included.name', { name: BRAND.name })}</h3><p class="muted">${t(sold ? 'included.text' : 'included.textFree')}</p>${europe(brain)}${balance()}${brain.included === 'member' ? nothing : html`${buying.value && sold ? form() : nothing}<div class="row">${buy}${brain.included === 'owner'
    ? html`<button class="button" @click=${() => openSettings('invoices')}>${t('included.manage')}</button><button class="button" @click=${invite}>${t('included.invite')}</button>` : nothing}</div>`}</section>` : nothing
}

/** Settings › Invoices, for whoever bought: the link that moves the credits to another device, then each invoice, newest first, to download. */
function invoices() {
  if (bills.value === undefined) {
    bills.value = null
    void tokenOf().then((token) => (token ? call('invoices', { token }) : null)).then((out) => { if (out?.invoices) bills.value = out })
  }
  const out = bills.value, link = out && `${location.origin}${location.pathname}?recover=${out.recover}`, day = new Intl.DateTimeFormat(intlLocales(), { dateStyle: 'long' })
  return html`<header class="general-head"><h2>${t('included.manage')}</h2></header>${out && link ? html`<section><p>${t('included.keep')}</p><div class="machine-line"><code dir="ltr">${link}</code>
    <button class="button subtle" @click=${() => navigator.clipboard.writeText(link).then(() => notify(t('toast.copied')))}>${icons.copy} ${t('action.copy')}</button></div></section>
    <section><ul class="list">${out.invoices.map(({ number, at, amount }) => html`<li><div class="item"><span class="item-text"><strong id=${`invoice-${number}`}>${number}</strong><small>${day.format(at)} · ${money(amount / 100, 2)}</small></span>
      <button class="button" aria-describedby=${`invoice-${number}`} @click=${() => download(number).catch(showError)}>${icons.download} ${t('included.download')}</button></div></li>`)}</ul></section>` : nothing}`
}

// Policy holds where it answers from: a brain made before it moves there.
if (held()) void answerFrom(held() === 'europe')

register({ id: 'included', hooks: [{ on: 'turn.step', run: (e, next) => (e.brain?.included ? guarded(e, next) : next(e)) }], slots: { brains: { id: 'included', at: 4, draw: settings },
  settings: { id: 'invoices', at: 25, label: 'included.manage', icon: icons.scroll, when: () => app.settings.value.brains.some((one) => one.included === 'owner'), draw: invoices } } })
