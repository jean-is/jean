// SPDX-License-Identifier: MIT
// Settings' Brains (D128, D134): who answers, as Auto truly does it, then the brains, each opening its page at its
// own address (D509): brains/<id>, brains/auto for how Auto chooses, brains/add for the ways to add one, grouped by what
// the user already has, each way a page of its own (brains/<way>), and brains/pictures for the pictures this device makes.
// A brain that can't answer says so atop the section, on its row and on its page. Loaded the first time Brains shows,
// or the first brain's ways (caps/first); its strings are a part of their own (locales/brains/).
import { html, nothing } from 'lit-html'
import { live } from 'lit-html/directives/live.js'
import { signal, effect, untracked } from '@preact/signals-core'
import { app, effective, activeBrain, brainsHere, updateSettings, cloudAllowed, showError, notify, sitePage, serviceName } from './state.js'
import { connectBrain, continueWithBrain, addBrain, removeBrain, useBrain, setVersion, setEffort, setStep, setKind, keepBrain, startOpenRouter, leave, keepOnDevice } from './brains.js'
import { isLocal, TIERS, MIXES, EFFORTS, stepsOf, secondOpinion } from './auto.js'
import { unlock, isDenied, loaded, slots } from './caps.js'
import { openSettings, sectionOpen, pageOpen, placeable, where, projectName, lockedBy, valueOf } from './dialogs.js'
import { choices, cost } from './picker.js'
import { priceOf, PLANS } from './prices.js'
import { getSecret, setSecret } from './secrets.js'
import { ulid } from '../core/ulid.js'
import { BRAND } from '../brand.js'
import { PROVIDERS, listModels, checkKey, checked } from '../core/llm.js'
import { t, intlLocales, formatBytes, useStrings } from '../core/i18n.js'
import { icons } from './menu-icons.js'
import { styleSheet } from './sheet.js'

/** @typedef {import('../core/types.js').BrainConfig} BrainConfig */
/** @typedef {import('../core/types.js').Effort} Effort */
/** @typedef {import('./auto.js').Mix} Mix */

await Promise.all([useStrings('brains'), styleSheet(new URL('brain-pages.css', import.meta.url))])

// The page open (pageOpen()): a brain's id, auto, add, a way, pictures, or '' for the list.

/** Opens the list ('') or a page, the keyboard on its title, or back on the list on the row it came from. @param {string} to */
function go(to) {
  const from = pageOpen()
  app.section.value = to ? `brains/${to}` : 'brains'
  requestAnimationFrame(() => /** @type {HTMLElement | null} */ (document.querySelector(to && to !== 'add' ? '.brain-head h2' : `[data-brain="${from}"]`) ?? document.querySelector('.brain-head h2'))?.focus())
}

// ─── Whether each brain can answer ───────────────────────────────────────────

/** What went wrong when each brain was last asked for its versions, by its id: an error's code, or '' once it answers. */
const troubles = signal(/** @type {Record<string, string>} */ ({}))

/** Asks a brain for its versions, its key first where the list is public, and keeps what went wrong. @param {BrainConfig} brain */
async function ask(brain) {
  try {
    const apiKey = (await getSecret(app.fs, brain.id)) ?? undefined
    await checkKey({ brain, apiKey })
    app.models.value = { ...app.models.value, [brain.id]: await listModels({ brain, apiKey }) }
    troubles.value = { ...troubles.value, [brain.id]: '' }
  } catch (error) {
    troubles.value = { ...troubles.value, [brain.id]: /** @type {{ code?: string } | null | undefined} */ (error)?.code ?? 'unknown' }
  }
}

/** What a way to add a brain says back: connecting, a step to take, with its button, or why it didn't. */
const status = signal(/** @type {{ way: string, kind: 'busy' | 'info' | 'error', message: string, act?: { label: string, run: () => void } } | null} */ (null))

/** What a brain that can't answer says, its service named, as a conversation would. @param {BrainConfig} brain */
const said = (brain) => t(`error.${troubles.value[brain.id]}`, { brain: describe(brain).name, origin: location.origin })
/** The help article that fixes what it says, a refused key or a brain out of reach, a plan's line stopped most often, where the site's pages are. @param {BrainConfig} brain */
const fix = (brain) => { const article = /** @type {Record<string, keyof typeof import('../brand.js').PAGES>} */ ({ auth: 'help/key-refused', cors_or_offline: PLANS[brain.provider] ? 'help/plan-stopped' : 'help/couldnt-reach' })[troubles.value[brain.id]], at = article && sitePage(article); return at ? outside(at, t('brain.howToFix')) : nothing }

// ─── Ways to add a brain ─────────────────────────────────────────────────────

/** The on-device brain's module, loaded when Brains first opens to check this device. */
const local = signal(/** @type {typeof import('../caps/brain-local/brain-local.js') | null} */ (null))
const deviceCheck = signal(/** @type {{ ok: boolean, reason?: string, freed?: number } | null} */ (null))
let checking = false

export async function checkDevice() {
  if (checking || isDenied('brain-local')) return
  checking = true
  try {
    deviceCheck.value = await (local.value = await import('../caps/brain-local/brain-local.js')).checkDevice()
  } catch (error) {
    console.warn('Device check', error)
    // Offline, it is asked again the next time, once the network is back.
    ;[deviceCheck.value, checking] = [{ ok: false }, false]
  }
}

/** OpenRouter's sign-in; offline, why not, rather than the browser's page of its own, which an installed app has no way back from (D667). */
export const signUp = () => (navigator.onLine ? startOpenRouter() : notify(t('brain.offline'), { alert: true }))

export async function useDevice() {
  const module = local.value
  if (!module || !(await unlock('brain-local'))) return
  try {
    await module.prepare()
    await addBrain({ id: ulid(), provider: 'device', api: 'device', baseURL: '', model: module.GEMMA.model })
    // Private from now on: the legend's card says what that means, once, in place of the toast.
    if (!module.onDevice.peek()) notify(t('brain.device.ready'))
    continueWithBrain()
    if (module.onDevice.peek()) module.reveal()
  } catch (error) {
    console.warn('On-device brain', error)
  }
}

/** The device's brain's module, where it can run and isn't added yet. */
export const fit = () => (local.value && deviceCheck.value?.ok && !effective.value.settings.brains.some((brain) => brain.provider === 'device') ? local.value : null)

/** The device's brain on its way: how much has come, then almost ready; nothing before or after. @param {NonNullable<typeof local.value>} device */
export function progressOf(device) {
  const progress = device.download.value
  return progress.state === 'downloading' ? html`
    <progress role="progressbar" max=${progress.total} value=${progress.loaded} aria-label=${t('brain.device.downloading')}></progress>
    <p class="hint">${t('brain.device.progress', { done: formatBytes(progress.loaded), total: formatBytes(progress.total) })}</p>`
    : progress.state === 'loading' ? html`<p class="status" role="status">${t('brain.device.loading')}</p>` : null
}

const localProvider = signal(/** @type {'ollama' | 'lmstudio' | 'custom'} */ ('ollama'))
// What the user typed survives re-renders; picking another app resets it to that app's default.
const localAddress = signal(PROVIDERS.ollama.baseURL)

/**
 * Connects a brain from one of the ways, which says how it went. Connected, the way closes and
 * Settings with it, and a toast says so; refused, the error names the service, or the address's host for another.
 * @param {string} way @param {string} name @param {() => Promise<unknown>} task
 */
async function attempt(way, name, task) {
  status.value = { way, kind: 'busy', message: t('brain.connecting') }
  try {
    await task()
    status.value = null
    document.querySelector('details.way[open]')?.removeAttribute('open')
    notify(t('brain.connected'))
    continueWithBrain()
  } catch (error) {
    const code = /** @type {{ code?: string } | null | undefined} */ (error)?.code ?? 'unknown'
    status.value = { way, kind: 'error', message: t(`error.${code}`, { brain: name, origin: location.origin }) }
  }
}

/** @param {SubmitEvent} event */
function connectKey(event) {
  event.preventDefault()
  const form = new FormData(/** @type {HTMLFormElement} */ (event.target))
  const provider = /** @type {BrainConfig['provider']} */ (form.get('provider'))
  const project = String(form.get('project') ?? '').trim()
  const baseURL = provider === 'vertex' ? PROVIDERS.vertex.baseURL.replace('{project}', encodeURIComponent(project)) : undefined
  attempt('key', t(`provider.${provider}`), () => connectBrain({ provider, apiKey: String(form.get('key')).trim(), baseURL }))
}

/** @param {SubmitEvent} event */
function connectLocal(event) {
  event.preventDefault()
  const form = new FormData(/** @type {HTMLFormElement} */ (event.target))
  const provider = /** @type {typeof localProvider.value} */ (form.get('app') ?? localProvider.value)
  const baseURL = String(form.get('baseURL')).trim()
  attempt('local', provider === 'custom' ? new URL(baseURL).host : t(`provider.${provider}`), () => connectBrain({ provider, baseURL }))
}

/** The plans' ways, by the brain each adds (D235, D262, D756). */
const PLANNED = /** @type {const} */ ({ claude: 'claudecode', copilot: 'copilot', gemini: 'antigravity', chatgpt: 'chatgpt' })

/** The plan whose Connect waits for This computer, which isn't running: its way shows how to start it, and connects by itself once it runs. */
const starting = signal(/** @type {{ id: keyof typeof PLANNED, machine: typeof import('../caps/machine/machine.js') } | null} */ (null))
effect(() => { const wait = starting.value; if (wait?.machine.bridge.value.on) untracked(() => connectPlan(wait.id)) })

/**
 * A plan's brain, through This computer (D235, D262, D756), started first from the plan's own way, which goes on by itself
 * once it runs. Claude Code, Copilot CLI and Antigravity CLI the bridge installs, once asked, and signs in with their maker,
 * after which it isn't asked again (D767, D768); ChatGPT is signed in to first, the page going there and back.
 * @param {keyof typeof PLANNED} id @param {boolean} [signed] its CLI was just signed in
 */
async function connectPlan(id, signed = false) {
  const provider = PLANNED[id]
  status.value = { way: id, kind: 'busy', message: t('brain.connecting') }
  const machine = await unlock('machine') && await import('../caps/machine/machine.js')
  const found = machine && await machine.plan(provider)
  starting.value = machine && !found ? { id, machine } : null
  if (machine && found && !found.ready && !found.old && id === 'chatgpt') return machine.chatgptSignIn().then(leave, () => { status.value = { way: id, kind: 'error', message: t('brain.chatgpt.failed') } })
  if (machine && found && !found.ready && !found.old) return void (found.here === false && !signed ? readyPlan(machine, id, false) : status.value = found.here === false ? { way: id, kind: 'error', message: t(`brain.${id}.signInFailed`) }
    : { way: id, kind: 'info', message: t(`brain.${id}.install`), act: machine.installs(provider) ? { label: t(`brain.${id}.installAction`), run: () => readyPlan(machine, id, true) } : undefined })
  status.value = found && found.old ? { way: id, kind: 'error', message: t('brain.claude.restart', { computer: t('cap.machine.name') }) } : null
  if (!machine) openSettings('computer')
  else if (found && found.ready && !found.old) attempt(id, t(`provider.${provider}`), () => connectBrain({ provider, baseURL: found.baseURL, apiKey: found.apiKey }))
}

/**
 * A plan's CLI installed with its maker's installer, or signed in with its maker in the person's browser, then the plan connected
 * (D767, D768); what another Connect started meanwhile says on. @param {typeof import('../caps/machine/machine.js')} machine @param {keyof typeof PLANNED} id @param {boolean} install
 */
async function readyPlan(machine, id, install) {
  const mine = status.value = { way: id, kind: install ? 'busy' : 'info', message: t(`brain.${id}.${install ? 'installing' : 'signIn'}`) }
  const done = await machine.setUp(PLANNED[id], install).then(() => true, (error) => void console.warn(PLANNED[id], error))
  if (status.peek() === mine) done ? connectPlan(id, !install) : status.value = { way: id, kind: 'error', message: t(`brain.${id}.${install ? 'installFailed' : 'signInFailed'}`) }
}

/** Back from ChatGPT's sign-in (D262): its way's page, connecting, or saying why it can't. @param {string} outcome signed-in, declined or failed */
export function chatgptBack(outcome) {
  openSettings('brains/chatgpt')
  if (outcome === 'signed-in') return connectPlan('chatgpt')
  status.value = { way: 'chatgpt', kind: 'error', message: t(outcome === 'declined' ? 'brain.chatgpt.declined' : 'brain.chatgpt.failed') }
}

/** Settings where a page of the site leads: a way's page, or Your data's Bring in. @param {string | null} way */
export const openAt = (way) => openSettings(way === null ? 'data/import' : `brains/${way}`)

/** The services whose key can be pasted: each takes requests from a browser, under its own published terms. */
const KEYED = ['openai', 'anthropic', 'gemini', 'vertex', 'mistral', 'meta', 'openrouter', 'vercel', 'huggingface', 'groq', 'cerebras', 'together', 'fireworks', 'xai']
/** One of their logos, its own file in logos/ (Lobe Icons', MIT): a mark in one colour on its brand's tile, to read in the dark too. @param {string} id */
const logo = (id) => html`<img src=${new URL(`logos/${id}.svg`, import.meta.url).href} alt="">`
/** The service picked in the key's form: Vertex AI also needs the Google Cloud project. */
const keyProvider = signal('openai')

/** Where each service makes keys, signing in first (provider identities, D33). Hugging Face's comes ready to call its providers. */
const KEY_PAGES = /** @type {Record<string, string>} */ ({
  openai: 'https://platform.openai.com/api-keys',
  anthropic: 'https://platform.claude.com/settings/keys',
  gemini: 'https://aistudio.google.com/apikey',
  mistral: 'https://console.mistral.ai/api-keys',
  meta: 'https://dev.meta.ai/api-keys',
  openrouter: 'https://openrouter.ai/settings/keys',
  vercel: 'https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys',
  huggingface: 'https://huggingface.co/settings/tokens/new?ownUserPermissions=inference.serverless.write&tokenType=fineGrained',
  groq: 'https://console.groq.com/keys',
  cerebras: 'https://cloud.cerebras.ai/platform',
  together: 'https://api.together.ai/settings/api-keys',
  fireworks: 'https://app.fireworks.ai/settings/users/api-keys',
  xai: 'https://console.x.ai',
})

/** @param {string} href @param {string} text */
const outside = (href, text) => html`<a href=${href} target="_blank" rel="noopener noreferrer">${text} ${icons.external}</a>`

/** A service account's file, pasted or chosen, names its project. @param {HTMLFormElement} form @param {string} file */
function fillProject(form, file) {
  const project = /** @type {HTMLInputElement | null} */ (form.elements.namedItem('project'))
  const named = /"project_id"\s*:\s*"([^"]+)"/.exec(file)?.[1]
  if (project && named) project.value = named
}

/** The file chosen becomes the key, which a password field shows as dots. @param {Event} event */
async function chooseAccount(event) {
  const { files, form } = /** @type {HTMLInputElement} */ (event.target)
  const file = await files?.[0]?.text()
  if (!form || !file) return
  /** @type {HTMLInputElement} */ (form.elements.namedItem('key')).value = file.trim()
  fillProject(form, file)
}

/** How to get a key for the service picked, for whoever has none yet. @param {string} id */
function keySteps(id) {
  if (id === 'vertex') {
    return html`<ol class="key-steps">
      <li>${outside('https://console.cloud.google.com/vertex-ai', t('brain.key.vertexOn'))}</li>
      <li>${outside('https://console.cloud.google.com/iam-admin/serviceaccounts', t('brain.key.account'))}</li>
      <li>${t('brain.key.accountKey')}</li>
      <li>${t('brain.key.accountFile')}</li>
    </ol>`
  }
  return html`<ol class="key-steps">
    <li>${outside(KEY_PAGES[id], t('brain.key.open', { service: t(`provider.${id}`) }))}</li>
    <li>${t('brain.key.create')}</li>
    <li>${t('brain.key.paste')}</li>
  </ol>`
}

/** "OpenAI, Anthropic, OpenRouter", in the user's language. @param {string[]} ids */
const providers = (ids) => new Intl.ListFormat(intlLocales(), { type: 'conjunction', style: 'narrow' }).format(ids.map((id) => t(`provider.${id}`)))

/**
 * The ways to add a brain, by what the user has: a plan they pay for, a key, or nothing yet, each with what it is,
 * what it needs in a line and the rest. The device's, where it can run, and OpenRouter's (never in a child's profile) only
 * with `all`: the first brain's step offers them on its own (D329).
 * @param {boolean} all @returns {{ id: string, group: string, icon: unknown, title: string, needs: string, body: unknown }[]}
 */
function waysOf(all) {
  const device = all ? fit() : null
  const progress = device?.download.value
  const busy = status.value?.kind === 'busy'
  // Beside policy's brains, only the ways to those of providers it leaves the person (`ownBrains`).
  const may = (/** @type {string} */ provider) => !app.policy.brains || !!app.policy.ownBrains?.some((/** @type {string} */ one) => one === '*' || one === provider), keyed = KEYED.filter(may), near = ['ollama', 'lmstudio', 'custom'].filter(may)
  return [
    ...(isDenied('machine') ? [] : /** @type {(keyof typeof PLANNED)[]} */ (['claude', 'chatgpt', 'gemini', 'copilot']).filter((id) => may(PLANNED[id])).map((id) => ({ id, group: 'paid', icon: icons.terminal, title: t(`brain.${id}.title`), needs: t(`provider.${PLANNED[id]}`), body: html`
      <p>${t(`brain.${id}.text`, { computer: t('cap.machine.name') })}</p>
      <div class="row"><button class="button primary" ?disabled=${busy} @click=${() => connectPlan(id)}>${t(id === 'chatgpt' ? 'brain.chatgpt.action' : 'brain.connect')}</button></div><div role="status">${starting.value?.id === id ? html`<p>${t('brain.plan.start', { computer: t('cap.machine.name') })}</p>` : nothing}</div>${starting.value?.id === id ? starting.value.machine.starter() : nothing}` }))),
    ...(keyed.length ? [{ id: 'key', group: 'keyed', icon: icons.key, title: t('brain.key.title'), needs: providers(keyed), body: html`
      <p>${t('brain.key.text')}</p>
      <form class="stack" @submit=${connectKey}><p class="muted small" id="brain-key-required">${t('brain.required')}</p>
        <label for="brain-provider">${t('brain.key.provider')}
          <select id="brain-provider" name="provider" class="key-provider" @change=${(/** @type {Event} */ e) => { keyProvider.value = valueOf(e) }}><button><selectedcontent></selectedcontent></button>
            ${keyed.map((id) => html`<option value=${id} ?selected=${id === keyProvider.value}>${logo(id)}${t(`provider.${id}`)}</option>`)}
          </select>
        </label>
        ${keySteps(keyed.includes(keyProvider.value) ? keyProvider.value : keyed[0])}
        <label for="brain-key">${t('brain.key.label')}<input id="brain-key" name="key" type="password" autocomplete="off" spellcheck="false" required dir="ltr" aria-describedby="brain-key-required"
          @input=${(/** @type {Event} */ e) => { const { form, value } = /** @type {HTMLInputElement} */ (e.target); if (form) fillProject(form, value) }}></label>
        ${keyProvider.value === 'vertex' ? html`
          <div class="row"><label class="button" for="brain-file">${t('brain.key.file')}<input id="brain-file" type="file" accept=".json,application/json" class="visually-hidden" @change=${chooseAccount}></label></div>
          <label for="brain-project">${t('brain.key.project')}<input id="brain-project" name="project" required autocomplete="off" spellcheck="false" dir="ltr" aria-describedby="brain-key-required"></label>` : nothing}
        <div class="row"><button class="button primary" ?disabled=${busy}>${t('brain.connect')}</button></div>
      </form>` }] : []),
    ...(device && progress && may('device') ? [{ id: 'device', group: 'free', icon: icons['brain-device'], title: t('brain.device.title'), needs: t('brain.device.private'), body: html`
      <p>${t('brain.device.text', { name: BRAND.name })}</p>
      ${progressOf(device) ?? html`
        ${progress.state === 'failed' ? html`<p class="status is-error" role="alert">${t('brain.device.failed')}</p>` : nothing}
        <div class="row"><button class="button primary" @click=${useDevice}>${icons.download} ${t('brain.device.action', { size: formatBytes(device.GEMMA.bytes) })}</button></div>`}` }] : []),
    ...(all && !app.policy.child && may('openrouter') ? [{ id: 'quick', group: 'free', icon: icons.cloud, title: t('brain.quick.title'), needs: t('provider.openrouter'), body: html`
      <p>${t('brain.quick.text')}</p>
      <div class="row"><button class="button primary" @click=${signUp}>${t('brain.quick.action')} ${icons.external}</button></div>` }] : []),
    ...(near.length ? [{ id: 'local', group: 'free', icon: icons['brain-device'], title: t('brain.local.title'), needs: providers(near.length > 1 ? near.filter((id) => id !== 'custom') : near), body: html`
      <p>${t('brain.local.text')}</p>
      <form class="stack" @submit=${connectLocal}><p class="muted small" id="brain-local-required">${t('brain.required')}</p>
        <label for="brain-app">${t('brain.local.app')}
          <select id="brain-app" name="app" @change=${(/** @type {Event} */ e) => {
            localProvider.value = /** @type {'ollama' | 'lmstudio' | 'custom'} */ (valueOf(e))
            localAddress.value = PROVIDERS[localProvider.value].baseURL
          }}>
            ${near.map((id) => html`<option value=${id} ?selected=${id === localProvider.value}>${t(`provider.${id}`)}</option>`)}
          </select>
        </label>
        <label for="brain-address">${t('brain.local.address')}<input id="brain-address" name="baseURL" type="url" required dir="ltr" aria-describedby="brain-local-required" placeholder="http://localhost:11434/v1"
          .value=${live(localAddress.value)} @input=${(/** @type {Event} */ e) => { localAddress.value = valueOf(e) }}></label>
        <p class="hint">${t('brain.local.hint', { origin: location.origin })}</p>
        <div class="row"><button class="button primary" ?disabled=${busy}>${t('brain.connect')}</button></div>
      </form>` }] : []),
  ]
}
const WAYS = ['claude', 'chatgpt', 'gemini', 'copilot', 'key', 'device', 'quick', 'local']

/** What a way said back, under it. @param {string} id */
const reply = (id) => (status.value?.way === id ? html`<p class="status is-${status.value.kind}" role=${status.value.kind === 'error' ? 'alert' : 'status'}>${status.value.message}</p>${status.value.act
  ? html`<div class="row"><button class="button primary" @click=${status.value.act.run}>${status.value.act.label}</button></div>` : nothing}` : nothing)

/** The ways the first brain's step offers to whoever already pays for a brain or has a key, one open at a time (caps/first). */
export const ways = () => html`<ul class="list ways">${waysOf(false).map(({ id, icon, title, needs, body }) => html`<li><details name="brain-way" class="way is-${id}" ?open=${status.value?.way === id || starting.value?.id === id}>
  <summary><span class="item-icon">${icon}</span><span class="item-text"><strong>${title}</strong><small>${needs}</small></span>${icons.chevron}</summary>
  <div class="item-body">${body}${reply(id)}</div>
</details></li>`)}</ul>`

// ─── The list and the pages ──────────────────────────────────────────────────

/** Settings' Brains: before any, the ways to add one; after, who answers and the brains, or the page open. */
export function section() {
  const { settings, locked } = effective.value
  const [open, closed] = [pageOpen(), locked.has('brains')]
  const brain = settings.brains.find((one) => one.id === open)
  if (brain) return page(brain, closed || theirs(brain))
  if (open === 'pictures') return html`${head(t('cap.pictures.name'))}${slots('pictures').map((part) => part.draw())}`
  // A capability's own page here, which its row opens: what Jean cost, Receipt's (D691).
  const own = slots('brains').find((part) => part.id === open && part.page)
  if (own) return html`${head(own.title())}${own.page()}`
  if (!closed && WAYS.includes(open)) return way(open)
  if (!closed && (open === 'add' || !settings.brains.length)) return adding(!settings.brains.length)
  return open === 'auto' ? auto() : listed(closed)
}

/** Whether a brain is policy's, which no one changes, beside the person's own (`ownBrains`). @param {BrainConfig} brain */
const theirs = (brain) => !!app.policy.brains?.some((/** @type {BrainConfig} */ one) => one.id === brain.id)

/** Back to the list, or to the ways from one of them, then the page's title and a line under it. @param {string} title @param {unknown} [line] @param {string} [back] */
const head = (title, line = nothing, back = '') => html`<button class="back button subtle" @click=${() => go(back)}>${icons.back} ${t(back ? 'brain.add' : 'settings.brains')}</button>
  <header class="brain-head"><div><h2 tabindex="-1">${title}</h2>${line === nothing ? nothing : html`<p class="lede">${line}</p>`}</div></header>`

/** A brain's icon, name and where it runs: this device, this computer, or the cloud, a service's with its logo, AI included's without OpenRouter's. @param {BrainConfig} brain */
function describe(brain) {
  if (brain.api === 'device') return { icon: icons['brain-device'], name: t('provider.device'), where: t('brain.device.private') }
  const name = brain.provider === 'custom' ? new URL(brain.baseURL).host : serviceName(brain)
  return isLocal(brain) ? { icon: icons['brain-device'], name, where: t('picker.local') } : { icon: KEYED.includes(brain.provider) && !brain.included ? logo(brain.provider) : icons.cloud, name, where: t('brain.cloud') }
}

/** Where a brain runs, and the projects it is kept to (D194). @param {BrainConfig} brain */
function line(brain) {
  const names = brain.projects ? app.projects.value.filter((project) => brain.projects?.includes(project.id)).map(projectName) : []
  return html`${describe(brain).where}${names.length ? html` · <bdi dir="ltr">${new Intl.ListFormat(intlLocales(), { type: 'unit', style: 'short' }).format(names)}</bdi>` : nothing}`
}

/** What Auto does, truly: the brains in the cloud its steps use as each message needs, and this device for anything personal, which Intuition tells. */
function autoLine() {
  const { lean, steps } = ladder()
  if (!lean) return t('auto.text')
  const names = [...new Set([...steps, lean].filter((brain) => brain && !isLocal(brain)).map((brain) => describe(/** @type {BrainConfig} */ (brain)).name))]
  return t(brainsHere.value.some(isLocal) && loaded.value.has('reflexes') ? 'auto.both' : 'auto.cloud', { brain: new Intl.ListFormat(intlLocales()).format(names) })
}

/**
 * One way of answering: its radio, what it means and, for Always the same, the brain it is; the one chosen tinted. In a
 * project kept on this device only Keep on this device can be chosen (D307). @param {string} id @param {string} mode
 * @param {unknown} icon @param {string} name @param {unknown} text @param {() => unknown} choose @param {unknown} [end] @param {boolean} [closed]
 */
const choice = (id, mode, icon, name, text, choose, end = nothing, closed = false) => html`<div class=${mode === id ? 'is-selected' : ''}><label class="item" for=${`answers-${id}`}>
  <input id=${`answers-${id}`} type="radio" name="answers" .checked=${live(mode === id)} ?disabled=${closed || (app.project.value.data.cloud === false && id !== 'device')} @change=${choose}>
  <span class="item-icon">${icon}</span><span class="item-text"><strong>${name}</strong><small>${text}</small></span></label>${end}</div>`

/**
 * The brain Always the same answers with: the picker's choices under their plan's or service's name, as Auto's steps have
 * them, each its tier and its version ("Fast · haiku"), short enough that a phone shows it whole; the one picked by hand
 * selected, at a version the picker no longer offers too.
 */
function same() {
  const [offered, active] = [choices(), activeBrain.value]
  const named = (/** @type {string} */ model, tier = '') => [tier, model.split('/').at(-1)].filter(Boolean).join(' · ')
  const at = offered.findIndex(({ brain, model }) => brain.id === active?.id && model === active.model)
  if (!offered.length && !active) return nothing
  const brains = [...new Map([...offered.map(({ brain }) => brain), ...active && at < 0 ? [active] : []].map((brain) => [brain.id, brain])).values()]
  return html`<select class="brain-same" title=${t('brain.same')} ?disabled=${app.project.value.data.cloud === false}
    @change=${(/** @type {Event} */ e) => { const { brain, model } = offered[Number(valueOf(e))]; updateSettings({ auto: false, cloud: true }).then(() => useBrain(brain.id, model)) }}>
    ${brains.map((one) => html`<optgroup label=${PLANS[one.provider] ?? describe(one).name}>
      ${offered.map(({ label, tier, brain, model }, i) => brain.id === one.id ? html`<option value=${i} ?selected=${i === at}>${named(model, tier ? label : '')}</option>` : nothing)}
      ${active && at < 0 && active.id === one.id ? html`<option selected>${named(active.model)}</option>` : nothing}</optgroup>`)}
  </select>`
}

/** Who answers, what needs the user, then every brain as a row that opens its page, and what capabilities add. @param {boolean} closed */
function listed(closed) {
  const { settings } = effective.value
  const cloud = brainsHere.value.some((brain) => !isLocal(brain))
  const troubled = settings.brains.find((brain) => troubles.value[brain.id])
  const mode = cloud && !cloudAllowed() ? 'device' : settings.auto ? 'auto' : 'same'
  const kept = app.project.value.data.cloud === false
  return html`<header class="brain-head"><h2>${t('settings.brains')}</h2>${closed ? nothing : html`<button class="button" @click=${() => go('add')}>${icons.plus} ${t('brain.add')}</button>`}</header>
    ${slots('brains').filter((part) => part.head).map((part) => part.draw())}
    ${troubled ? html`<div class="brain-wait" role="alert"><p>${said(troubled)} ${fix(troubled)}</p><button class="button" @click=${() => go(troubled.id)}>${t('brain.fix')}</button></div>` : nothing}
    <section><h3 id="brains-who">${t('brain.who')}</h3>
      <div class="list brains" role="radiogroup" aria-labelledby="brains-who">
        ${choice('auto', mode, icons.brain, t('auto.name'), autoLine(), () => updateSettings({ auto: true, cloud: true }), html`<button class="link-button brain-link" data-brain="auto" @click=${() => go('auto')}>${t('auto.adjust')} ${icons.chevron}</button>`)}
        ${choice('same', mode, icons.pin, t('brain.same'), t('brain.sameText'), () => updateSettings({ auto: false, cloud: true }), same())}
        ${cloud ? choice('device', mode, icons.lock, t('picker.keepOnDevice'), t(kept ? 'picker.projectKept' : brainsHere.value.some(isLocal) ? 'brain.onlyText' : 'auto.noPrivate'), () => keepOnDevice(true), nothing, !brainsHere.value.some(isLocal)) : nothing}
      </div>
    </section>
    <section><h3>${t('brain.connectedTitle')}</h3>
      <ul class="list brain-rows">${settings.brains.map((brain) => html`<li><button class="item" data-brain=${brain.id} @click=${() => go(brain.id)}>
        <span class="item-icon">${describe(brain).icon}</span><span class="item-text"><strong><bdi>${describe(brain).name}</bdi>${brain.model ? html` · <bdi>${brain.model.split('/').at(-1)}</bdi>` : nothing}</strong><small>${line(brain)}</small></span>
        ${troubles.value[brain.id] ? html`<span class="brain-trouble">${t('brain.trouble')}</span>` : nothing}${!closed && theirs(brain) ? html`${icons.lock}<span class="visually-hidden">${lockedBy()}</span>` : nothing}${icons.chevron}</button></li>`)}</ul>
      ${closed ? html`<p class="muted">${lockedBy()}</p>` : nothing}
    </section>
    ${slots('brains').filter((part) => !part.head).map((part) => part.draw())}`
}

/** The levels of Auto's tiers, by their names in the picker. */
const LEVELS = ['picker.fast', 'picker.smart', 'picker.best']

/**
 * How Auto chooses, as ui/auto.js does (D773): what matters most, which says how it climbs its steps; then, for each kind of
 * message, its step's brain and version, any in the cloud, which to change, with its price and how much it thinks; the device's
 * for anything personal or offline. Without Intuition there is no telling one message from another: every one gets the
 * everyday step of its mix. With it, the person's own kinds of message come first, as they win over the steps, each in their
 * words with a brain and how much it thinks, added under them and removed there (D777).
 */
function auto() {
  const { settings } = effective.value
  const { choosable, lean, usual, steps } = ladder()
  // What policy set stays as it set it (D773).
  const [mixFixed, stepsFixed] = ['mix', 'steps'].map((key) => effective.value.locked.has(key))
  const near = brainsHere.value.find((brain) => brain.api === 'device') ?? brainsHere.value.find(isLocal)
  const sensed = loaded.value.has('reflexes')
  const mix = settings.mix ?? 'balanced', tiers = /** @type {Record<string, string[]>} */ (app.policy.tiers ?? TIERS), kinds = settings.kinds ?? []
  // What a step or a kind may be: each brain's Fast, Smart and Best that its list has, a plan's every version, the version it is set to, and any a step or a kind names.
  const versions = choosable.flatMap((brain) => [...new Set([...(tiers[brain.provider] ?? []).filter((model) => modelsOf(brain).some((info) => info.id === model)), ...PLANS[brain.provider] ? modelsOf(brain).map((info) => info.id) : [], brain.model,
    ...steps.flatMap((step) => (step?.id === brain.id ? [step.model] : [])), ...kinds.flatMap((kind) => (kind.brain === brain.id ? [kind.model] : []))])].map((model) => ({ brain, model })))
  /** Who answers, its service and price or Free. @param {BrainConfig} brain */
  const priced = (brain) => [PLANS[brain.provider] ? '' : describe(brain).name, isLocal(brain) ? t('brain.free') : price(brain, brain.model, modelsOf(brain).find((info) => info.id === brain.model)?.pricing)].filter(Boolean).join(' · ')
  /** The brain and version to choose from, the one given selected. @param {BrainConfig} brain @param {(e: Event) => unknown} choose */
  const brainSelect = (brain, choose) => html`<select title=${t('auto.brain')} dir="ltr" ?disabled=${stepsFixed} @change=${choose}>${choosable.map((one) => html`<optgroup label=${PLANS[one.provider] ?? describe(one).name}>${versions.map((version, i) => (version.brain === one ? html`<option value=${i} ?selected=${one.id === brain.id && version.model === brain.model}>${version.model.split('/').at(-1)}</option>` : nothing))}</optgroup>`)}</select>`
  /** How much it thinks: Auto's or a level. @param {string} effort @param {(effort: Effort | undefined) => Promise<unknown>} set */
  const thinking = (effort, set) => html`<select title=${t('brain.thinking')} ?disabled=${stepsFixed} @change=${(/** @type {Event} */ e) => set(/** @type {Effort} */ (valueOf(e)) || undefined).catch(showError)}>${['', ...EFFORTS].map((one) => html`<option value=${one} ?selected=${effort === one}>${t(one ? `brain.thinking.${one}` : 'auto.name')}</option>`)}</select>`
  /** A kind of message: its step's brain and version, which to change, what it costs and how much it thinks. @param {unknown} icon @param {string} kind @param {number} level */
  const step = (icon, kind, level, brain = /** @type {BrainConfig} */ (steps[level])) => {
    const choose = (/** @type {Event} */ e) => { const { brain: one, model } = versions[Number(valueOf(e))], own = usual[level]?.id !== one.id || usual[level]?.model !== model; setStep(level, { brain: own ? one.id : undefined, model: own ? model : undefined }).catch(showError) }
    return html`<li role="group" aria-labelledby=${`auto-${kind}`}><span class="item-icon">${icon}</span><span class="item-text"><strong id=${`auto-${kind}`}>${t(`auto.${kind}`)}</strong>
      <small>${priced(brain)}</small></span>${brainSelect(brain, choose)}${thinking(settings.steps?.[level]?.effort ?? '', (one) => setStep(level, { effort: one }))}</li>`
  }
  /**
   * A kind of message of the person's own (D777): its words, which Intuition reads each message for, then its brain and
   * version and how much it thinks, as a step's, the brain Auto leans on where theirs has gone; Remove at its end.
   * @param {import('../core/types.js').OwnKind} kind
   */
  const own = (kind, theirs = choosable.find((one) => one.id === kind.brain), brain = /** @type {BrainConfig} */ (theirs ? { ...theirs, model: kind.model || theirs.model } : lean)) => html`<li role="group" aria-label=${kind.about || t('auto.kind')}><span class="item-icon">${icons.signpost}</span><span class="item-text"><span class="auto-kind">
      <input title=${t('auto.kind')} placeholder=${t('auto.kindExample')} dir="auto" .value=${live(kind.about)} ?disabled=${stepsFixed} @change=${(/** @type {Event} */ e) => setKind(kind.id, { about: valueOf(e).trim() }).catch(showError)}>
      <button class="icon-button" aria-label=${t('auto.kindRemove')} ?disabled=${stepsFixed} @click=${() => setKind(kind.id, null).catch(showError)}>${icons.trash}</button></span><small>${priced(brain)}</small></span>
      ${brainSelect(brain, (/** @type {Event} */ e) => { const { brain: one, model } = versions[Number(valueOf(e))]; setKind(kind.id, { brain: one.id, model }).catch(showError) })}${thinking(kind.effort ?? '', (one) => setKind(kind.id, { effort: one }))}</li>`
  /** A new kind, its words to write first: the keyboard goes there. */
  const add = () => setKind(null, { brain: lean?.id, model: lean?.model }).then(() => requestAnimationFrame(() => /** @type {HTMLInputElement | undefined} */ ([...document.querySelectorAll('app-settings .auto-kind input')].at(-1))?.focus())).catch(showError)
  const here = (/** @type {unknown} */ icon, /** @type {string} */ kind) => html`<li><span class="item-icon">${icon}</span><span class="item-text"><strong>${t(`auto.${kind}`)}</strong><small><bdi dir="ltr">${describe(/** @type {BrainConfig} */ (near)).name}</bdi></small></span><span class="brain-price">${t('brain.free')}</span></li>`
  return html`${head(t('auto.how'), autoLine())}<p class="muted">${t('auto.stakes')}</p>
    ${lean ? html`<section><h3 id="auto-mix">${t('auto.mix')}</h3><div class="list brains" role="radiogroup" aria-labelledby="auto-mix">${Object.keys(MIXES).map((id) => html`<div class=${mix === id ? 'is-selected' : ''}>
      <label class="item" for=${`mix-${id}`}><input id=${`mix-${id}`} type="radio" name="mix" .checked=${live(mix === id)} ?disabled=${mixFixed} @change=${() => updateSettings({ mix: /** @type {Mix} */ (id) }).catch(showError)}>
      <span class="item-text"><strong>${t(`auto.mix.${id}`)}</strong><small>${t(`auto.mix.${id}Text`)}</small></span></label></div>`)}</div></section>` : nothing}
    <section><h3 id="auto-who">${t('brain.who')}</h3><ul class="list auto-steps" aria-labelledby="auto-who">
      ${lean ? (sensed ? [...kinds.map((kind) => own(kind)), html`<li><button class="button" ?disabled=${stepsFixed} @click=${add}>${icons.plus} ${t('auto.kindAdd')}</button></li>`, step(icons.bolt, 'quick', 0), step(icons.lamp, 'everyday', 1), step(icons.star, 'demanding', 2)] : step(icons.lamp, 'all', MIXES[mix].levels[1])) : nothing}
      ${near && sensed && lean ? here(icons.lock, 'personal') : nothing}
      ${near ? here(icons['brain-device'], lean ? 'offline' : 'all') : nothing}
    </ul></section>
    <p class="hint">${t('auto.steps')}${lean && sensed ? html` ${t('auto.kindHint', { name: t('cap.reflexes.name') })}` : nothing}</p>
    ${loaded.value.has('double-check') && lean && secondOpinion(lean, brainsHere.value) ? html`<ul class="list"><li><label class="item" for="auto-check"><span class="item-text"><strong>${t('auto.check')}</strong><small>${t('auto.checkText')}</small></span></label>
      <input id="auto-check" type="checkbox" class="switch" role="switch" .checked=${live(Boolean(settings.crossCheck))} @change=${(/** @type {Event} */ e) => updateSettings({ crossCheck: /** @type {HTMLInputElement} */ (e.target).checked || undefined }).catch(showError)}></li></ul>` : nothing}
    ${mixFixed || stepsFixed ? html`<p class="muted">${lockedBy()}</p>` : nothing}`
}

/** The versions a brain's service lists, once asked. @param {BrainConfig} brain */
const modelsOf = (brain) => app.models.value[brain.id] ?? []

/**
 * Auto's steps here (D773): the brains it may set a step to, those in the cloud then those on this device or this computer,
 * the one in the cloud it leans on, each step as Auto would set it itself, and as it is, that brain as it is where its
 * service has no version for the step. Whoever answers now: Keep on this device leaves them as they are, for when Auto is back.
 */
function ladder() {
  const cloud = brainsHere.value.filter((brain) => !isLocal(brain))
  const lean = cloud.find((brain) => brain.id === activeBrain.value?.id) ?? cloud[0]
  const choosable = lean ? [...cloud, ...brainsHere.value.filter(isLocal)] : []
  const input = { brains: choosable, preferred: lean?.id, tiers: app.policy.tiers ?? TIERS, has: (/** @type {BrainConfig} */ brain, /** @type {string} */ model) => modelsOf(brain).some((info) => info.id === model) }
  return { choosable, lean, usual: stepsOf(input), steps: stepsOf({ ...input, steps: effective.value.settings.steps }).map((step) => step ?? lean) }
}

/** A version's price for a typical answer, or the plan it is in (D235). @param {BrainConfig} brain @param {string} model @param {import('./prices.js').Pricing} [listed] */
const price = (brain, model, listed) => (PLANS[brain.provider] ? t('picker.plan', { plan: PLANS[brain.provider] }) : cost(priceOf(brain.provider, model, listed)))

/**
 * Its owner says of a Gemini key that its project is billed, or that they use it from the EEA, the UK or Switzerland, where
 * Google's paid terms cover free use, so what Google's services bring in may go to it; or takes it back (D440).
 * @param {string} id @param {boolean} said
 */
const billed = (id, said) => updateSettings({ brains: app.settings.value.brains.map((brain) => (brain.id === id ? { ...brain, trains: said ? false : undefined } : brain)) })

/** The brain whose key is being replaced. */
const rekeying = signal(/** @type {string | null} */ (null))

/** A brain's key replaced, then the brain asked again, which says whether its service takes it. @param {SubmitEvent} event @param {BrainConfig} brain */
async function rekey(event, brain) {
  event.preventDefault()
  await setSecret(app.fs, brain.id, String(new FormData(/** @type {HTMLFormElement} */ (event.target)).get('key')).trim())
  checked.delete(brain.id)
  rekeying.value = null
  await ask(brain)
}

/**
 * A brain's page: what it says when it can't answer; its versions, Fast, Smart and Best by name with their price, what
 * Auto asks for said above them, any other found by name; how much it thinks, once the user asked for an answer now
 * (D414); the projects it is used in (D194); for Gemini, whether its owner says Google never trains on what it is sent (D440);
 * its key; Remove at its foot. @param {BrainConfig} brain @param {boolean} closed
 */
function page(brain, closed) {
  const { name } = describe(brain)
  const models = app.models.value[brain.id] ?? []
  const tiers = (/** @type {Record<string, string[]>} */ (app.policy.tiers ?? TIERS)[brain.provider] ?? []).filter((model) => models.some((info) => info.id === model))
  // A plan's CLI lists the versions the plan may use, a few: every one is shown, Fast, Smart and Best first; a provider's list may hold hundreds, found by name.
  const plan = Boolean(PLANS[brain.provider]) && models.length > 0
  const shown = plan ? [...tiers, ...models.map((info) => info.id).filter((model) => !tiers.includes(model))] : tiers
  const version = (/** @type {string} */ model, /** @type {number} */ at) => {
    const [info, level] = [models.find((one) => one.id === model), tiers.indexOf(model)]
    return html`<div class=${brain.model === model ? 'is-selected' : ''}><label class="item" for=${`version-${at}`}><input id=${`version-${at}`} type="radio" name="version" .checked=${live(brain.model === model)} @change=${() => setVersion(brain.id, model)}>
      <span class="item-text"><strong><bdi dir="ltr">${info?.name ?? model.split('/').at(-1)}</bdi></strong><small>${level < 0 ? '' : `${t(LEVELS[level])} · `}${price(brain, model, info?.pricing)}</small></span></label></div>`
  }
  return html`${head(name, line(brain))}
    ${troubles.value[brain.id] ? html`<div class="brain-wait" role="alert"><p>${said(brain)} ${fix(brain)}</p><button class="button" @click=${() => ask(brain)}>${t('action.retry')}</button></div>` : nothing}
    ${brain.api === 'device' ? nothing : html`<section><h3 id="brain-version">${t('brain.model')}</h3>
      ${shown.length ? html`${tiers.length ? html`<p class="muted small">${t('brain.versionHint', { brain: name })}</p>` : nothing}
        <div class="list brains" role="radiogroup" aria-labelledby="brain-version">${shown.map(version)}${shown.includes(brain.model) ? nothing : version(brain.model, shown.length)}</div>` : nothing}
      ${plan ? nothing : html`<input class="model-input" aria-labelledby="brain-version" title=${t('brain.model')} list=${`models-${brain.id}`} .value=${live(brain.model)} dir="ltr" @change=${(/** @type {Event} */ e) => setVersion(brain.id, valueOf(e).trim())}>
      <datalist id=${`models-${brain.id}`}>${models.map((model) => html`<option value=${model.id}>${model.name ?? ''}</option>`)}</datalist>`}
      ${!closed && (effective.value.settings.hurried || brain.effort) ? html`<label for="brain-effort">${t('brain.thinking')}<select id="brain-effort" @change=${(/** @type {Event} */ e) => setEffort(brain.id, valueOf(e)).catch(showError)}>
        ${['', 'low', 'medium', 'high'].map((effort) => html`<option value=${effort} ?selected=${(brain.effort ?? '') === effort}>${t(effort ? `brain.thinking.${effort}` : 'auto.name')}</option>`)}</select></label>` : nothing}
    </section>`}
    ${closed || !placeable(brain) ? nothing : html`<section>${where(brain, (projects) => keepBrain(brain.id, projects).catch(showError))}</section>`}
    ${closed || brain.provider !== 'gemini' ? nothing : html`<section><label class="item" for="brain-billed"><input id="brain-billed" type="checkbox" aria-describedby="brain-billed-hint" .checked=${live(brain.trains === false)}
      @change=${(/** @type {Event} */ e) => billed(brain.id, /** @type {HTMLInputElement} */ (e.target).checked).catch(showError)}>${t('brain.gemini.billed')}</label><p id="brain-billed-hint" class="muted small">${t('brain.gemini.billedHint')}</p></section>`}
    ${closed || !KEYED.includes(brain.provider) ? nothing : html`<section><h3>${t('brain.key.label')}</h3><p class="muted small">${t('brain.key.text')}</p>${rekeying.value === brain.id
      ? html`<form class="stack" @submit=${(/** @type {SubmitEvent} */ e) => rekey(e, brain).catch(showError)}><label for="brain-rekey">${t('brain.key.label')}<input id="brain-rekey" name="key" type="password" autocomplete="off" spellcheck="false" required dir="ltr"></label>
        <div class="row"><button class="button primary">${t('brain.connect')}</button></div></form>`
      : html`<div class="row"><button class="button" @click=${() => { rekeying.value = brain.id }}>${t('brain.key.change')}</button></div>`}</section>`}
    ${closed ? nothing : html`<div class="row"><button class="button subtle danger" @click=${() => confirm(t('brain.confirmRemove')) && removeBrain(brain.id).then(() => go(''), showError)}>${icons.trash} ${t('action.remove')}</button></div>`}`
}

/** Adding a brain: before the first, why one is needed; the ways by what the user has, each opening its page. @param {boolean} first */
function adding(first) {
  const all = waysOf(true)
  // What was downloaded for the device's brain, on a device short of memory for it, has just been deleted (D319).
  const freed = deviceCheck.value?.freed
  return html`${first ? html`<p class="lede">${t('brain.lede', { name: BRAND.name })}</p>` : head(t('brain.add'))}${navigator.onLine ? nothing : html`<p class="status" role="status">${t('brain.offline')}</p>`}
    ${freed && local.value ? html`<p class="hint">${local.value.unfit(freed)}</p>` : nothing}
    ${['paid', 'keyed', 'free'].map((group) => all.some((one) => one.group === group) ? html`<section><h3>${t(`brain.${group}`)}</h3><ul class="list brain-rows">
      ${all.filter((one) => one.group === group).map(({ id, icon, title, needs }) => html`<li><button class="item" data-brain=${id} @click=${() => go(id)}>
        <span class="item-icon">${icon}</span><span class="item-text"><strong>${title}</strong><small>${needs}</small></span>${icons.chevron}</button></li>`)}</ul></section>` : nothing)}
    ${first ? slots('brains').filter((part) => !part.head).map((part) => part.draw()) : nothing}`
}

/** A way's page: what it needs, then the rest, and what it says back. @param {string} id */
function way(id) {
  const one = waysOf(true).find((each) => each.id === id)
  return one ? html`${head(one.title, one.needs, 'add')}<section class="brain-way">${one.body}${reply(id)}</section>` : adding(!effective.value.settings.brains.length)
}

// Entering Brains, each brain is asked again, as a key refused in a conversation sends the user here; this device
// is checked for its own; a way that failed to connect is forgotten once Brains is left.
let inside = false
effect(() => {
  const here = app.dialog.value === 'settings' && sectionOpen() === 'brains'
  if (here && !inside && navigator.onLine) for (const brain of effective.peek().settings.brains) if (brain.api !== 'device') ask(brain)
  if (here) checkDevice()
  else if (status.peek()?.kind === 'error') status.value = null
  if (!here) starting.value = null
  inside = here
})
