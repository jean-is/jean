// SPDX-License-Identifier: MIT
// The first brain (D329): what the first message, or the chip, opens while there is none, in place of Settings ›
// Brains, in the page under the box that keeps the request, where the ideas were (D366). One way first, free, and
// beside it the device's brain where it can run, downloaded while the cloud's answers; then two doors, to the plan or
// key the user already has and to a choice of what matters. Never offered: its strings and look come with it, once,
// before any brain (D97). Not precached: offline, what it offers can't be had but for a brain on this computer, which
// Settings › Brains has in its place (D667). Where the policy names Jean's inference gateway, its free AI is the one way
// first, at once, in OpenRouter's place, which What matters keeps with the line saying Jean has no tie to it (D784);
// credits to buy after it are promised only once the gateway says it sells them.
import { html, nothing } from 'lit-html'
import { signal } from '@preact/signals-core'
import { Element, define } from '../../ui/base.js'
import { unlock } from '../../ui/caps.js'
import { app, effective, updateSettings, notify } from '../../ui/state.js'
import { close, head, openSettings } from '../../ui/dialogs.js'
import { ways, fit, progressOf, checkDevice, useDevice, signUp } from '../../ui/brain-pages.js'
import { INCLUDED } from '../../ui/auto.js'
import { serviceURL } from '../../core/settings.js'
import { focusComposer } from '../../ui/composer.js'
import { ulid } from '../../core/ulid.js'
import { BRAND } from '../../brand.js'
import { t, formatBytes, intlLocales, useStrings } from '../../core/i18n.js'
import { icons } from '../../ui/menu-icons.js'
import { styleSheet } from '../../ui/sheet.js'

await Promise.all([useStrings('first'), styleSheet(new URL('first.css', import.meta.url))])

/** The screen shown: the first, the choice of what matters, or the plans and keys. */
const screen = signal(/** @type {'start' | 'choose' | 'plans'} */ ('start'))
/** Whether the device's brain comes too, and what matters, as chosen. */
const also = signal(false)
const choice = signal(/** @type {'private' | 'now' | 'best'} */ ('now'))

/** Before any brain, this; with brains kept to other projects, or set by policy or a parent (D228), Settings › Brains. */
export function open() {
  if (effective.value.settings.brains.length || effective.value.locked.has('brains') || app.policy.child) return openSettings('brains')
  screen.value = 'start'
  checkDevice()
  app.dialog.value = 'first'
  // Shown under the box, it has the keyboard, as a dialog would (D366).
  document.querySelector('app-first')?.querySelector('section')?.focus()
}

/** Back from OpenRouter's sign-in with the device's brain asked for: it comes while the cloud's answers, and Auto has both. */
export async function alsoPrivate() {
  sessionStorage.removeItem('app.private')
  const module = await unlock('brain-local') && await import('../brain-local/brain-local.js')
  if (!module || !(await module.checkDevice()).ok) return
  notify(t('first.downloading', { size: formatBytes(module.GEMMA.bytes) }))
  await module.prepare().then(() => updateSettings({ brains: [...app.settings.value.brains, { id: ulid(), provider: 'device', api: 'device', baseURL: '', model: module.GEMMA.model }] }))
    .then(() => notify(t('brain.device.ready')), (error) => console.warn('On-device brain', error))
}

/** @param {'start' | 'choose' | 'plans'} to */
const go = (to) => () => { screen.value = to }
/** A door to another screen. @param {'choose' | 'plans'} to */
const door = (to) => html`<li><button class="item" @click=${go(to)}><span class="item-text"><strong>${t(`first.${to}`)}</strong><small>${t(`first.${to}Text`)}</small></span>${icons.arrow}</button></li>`
const back = () => html`<button class="button subtle first-back" @click=${go('start')}>${icons.back}${t('first.back')}</button>`
/** Jean has no tie to OpenRouter, said where it is offered. */
const neutral = () => html`<p class="hint">${t('first.neutral', { name: BRAND.name })}</p>`
const included = () => serviceURL('inference', app.settings.value, app.policy)
/** Whether Jean's inference gateway sells credits, asked of it once: until it says so, its free AI alone is promised. */
const sold = signal(false)
let asked = false
const sells = (/** @type {string} */ gateway) => {
  if (!asked) {
    asked = true
    void fetch(gateway).then((response) => response.json()).then((out) => { sold.value = Boolean(out?.credits) }, () => {})
  }
  return sold.value
}

function start() {
  const device = fit(), gateway = included()
  const price = new Intl.NumberFormat(intlLocales(), { style: 'currency', currency: INCLUDED.currency, maximumFractionDigits: 0 }).format(INCLUDED.least)
  return html`${head(t('first.title'))}<p class="lede">${t('first.text', { name: BRAND.name })}</p>
    <button class=${`button primary first-free${gateway ? ' first-included' : ''}`} @click=${() => { if (also.value) sessionStorage.setItem('app.private', '1'); return gateway ? import('../included/included.js').then((module) => module.begin()) : signUp() }}>
      ${t('first.free')} ${gateway ? nothing : icons.external}</button>
    <p class="hint first-where">${t(gateway ? (sells(gateway) ? 'first.includedText' : 'first.includedFree') : 'first.freeText', { price })}</p>
    ${device ? html`<label class="first-also" for="first-also"><input id="first-also" type="checkbox" .checked=${also.value} @change=${(/** @type {Event} */ e) => { also.value = /** @type {HTMLInputElement} */ (e.target).checked }}>
      <span class="item-text"><strong>${t('first.also')}</strong><small>${t('first.alsoText', { size: formatBytes(device.GEMMA.bytes) })}</small></span></label>` : nothing}
    <ul class="list first-doors">${door('plans')}${door('choose')}</ul>
    ${gateway ? nothing : neutral()}`
}

/** What matters: private, where the device can, at once, or the best; the button says what each does. */
function choose() {
  const device = fit(), size = device ? formatBytes(device.GEMMA.bytes) : ''
  const act = () => (choice.value === 'private' ? useDevice() : choice.value === 'now' ? signUp() : go('plans')())
  return html`${back()}${head(t('first.matters'))}
    <div class="list brains" role="radiogroup" aria-label=${t('first.matters')}>${(/** @type {const} */ (['private', 'now', 'best'])).map((id) => html`<div class=${choice.value === id ? 'is-selected' : ''}><label class="item" for=${`first-${id}`}>
      <input id=${`first-${id}`} type="radio" name="first" .checked=${choice.value === id} ?disabled=${id === 'private' && !device} @change=${() => { choice.value = id }}>
      <span class="item-text"><strong>${t(`first.${id}`)}</strong><small>${id === 'private' && !device ? t('first.privateNo') : t(`first.${id}Text`, { size })}</small></span></label></div>`)}</div>
    ${device?.download.value.state === 'failed' ? html`<p class="status is-error" role="alert">${t('brain.device.failed')}</p>` : nothing}
    ${(choice.value === 'private' && device && progressOf(device)) || html`<div class="row"><button class="button primary" @click=${act}>
      ${t(choice.value === 'private' ? 'brain.device.action' : choice.value === 'now' ? 'first.free' : 'first.next', { size })}</button></div>`}
    ${included() ? neutral() : nothing}`
}

/** The plans and keys the user already has, and a brain of their own computer's, as Settings › Brains offers them. */
const plans = () => html`${back()}${head(t('first.plansTitle'))}${ways()}<p class="hint">${t('first.names', { name: BRAND.name })}</p>`

define('app-first', class extends Element {
  render() {
    return html`<section class="sheet first" tabindex="-1" aria-label=${t('first.title')} @keydown=${(/** @type {KeyboardEvent} */ event) => { if (event.key === 'Escape') close() }}>
      ${screen.value === 'start' ? start() : screen.value === 'choose' ? choose() : plans()}</section>`
  }

  // The keyboard comes back to it when a screen takes away the button pressed; closed, the box has it back, where a
  // keyboard won't cover the page.
  updated() {
    if (document.activeElement === document.body) this.querySelector('section')?.focus()
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    if (document.activeElement === document.body && matchMedia('(pointer: fine)').matches) focusComposer()
  }
})
