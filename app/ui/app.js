// SPDX-License-Identifier: MIT
// Boot: storage, settings, language, default project, then the room.
import { effect } from '@preact/signals-core'
import { BRAND } from '../brand.js'
import { ensureHome, listProjects } from '../core/settings.js'
import { setLoader, useLocale, pickLocale, locale, dir } from '../core/i18n.js'
import { ulid } from '../core/ulid.js'
import { opfsFS, mine } from './opfs.js'
import { app, effective, theme, sidebarOpen, chosenLook, offeredLocales, THEME_KEY, SIDEBAR_KEY, FOLDED_KEY, SEEN_KEY, AWAY_MS, refreshConversations, refreshProjects, rememberUnlocked, send, changeSettings } from './state.js'
import { LOOKS, LOOK_KEY, OWN, lookId, baseOf, touched } from './looks.js'
import { configureCapabilities, unlock } from './caps.js'
import './shell.js'
import { focusComposer } from './composer.js'
import { startRouter } from './router.js'

// Never inside another site's page, whatever its headers say (D678).
try { void parent.location.href } catch { throw new Error('Framed') }
// The desktop app's key, taken before any other page asks (D169, D211), and its addresses (D260).
const nearby = location.hostname === '127.0.0.1' ? import('./host.js').then((host) => host.addresses()).catch(() => []) : []
// Titles show as tips (D233), loaded by the first pointer or focus.
for (const type of ['pointerover', 'focusin']) addEventListener(type, (event) => import('./tips.js').then((tips) => tips.first(event)), { once: true })
// Only a new version (D138) or a curtain (D669) holds the page it replaces.
addEventListener('pageswap', (event) => { if (!sessionStorage.getItem('app.update') && !sessionStorage.getItem('app.curtain')) /** @type {any} */ (event).viewTransition?.skipTransition() })

async function start() {
  // Plain HTTP reaches this computer alone (D260).
  const reach = ['localhost', '127.0.0.1', ...await nearby]
  document.head.append(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: `connect-src 'self' https: wss: ${reach.map((name) => `http://${name}:*`).join(' ')}` }))
  setLoader(async (lang, part) => {
    const response = await fetch(`locales/${part && `${part}/`}${lang}.json`)
    return response.ok ? response.json() : null
  })
  const fs = await opfsFS().catch(() => null)
  app.fs = fs ?? (await import('./memory.js')).inMemory()
  app.whole = fs?.whole ?? null
  app.ephemeral.value = !fs
  if (!fs) sessionStorage.removeItem('app.profile')
  app.deviceId = localStorage.getItem('app.device') ?? ulid()
  localStorage.setItem('app.device', app.deviceId)
  // Organisations opt in with <meta name="app-policy"> (docs/enterprise.md). The last one read
  // holds while the site can't be reached, so what one set never comes undone.
  const policyURL = document.querySelector('meta[name="app-policy"]')?.getAttribute('content') ?? ''
  const kept = policyURL ? await globalThis.caches?.open('app-policy').catch(() => undefined) : undefined
  const fresh = policyURL ? await fetch(policyURL).then((response) => (response.ok ? response : null), () => null) : null
  ;(fresh && kept?.put(policyURL, fresh.clone()))?.catch(() => {})
  const policy = fresh ?? await kept?.match(policyURL)
  app.policy = policy ? await policy.json().catch(() => ({})) : {}
  // As it is for the person signed in, by their groups (D429) and places (D434).
  if (app.policy.groups || app.policy.jurisdictions) await import('../caps/enterprise/enterprise.js').then((m) => m.groups(), console.warn)
  // The organisation's name for it (D698).
  BRAND.name = String(app.policy.name ?? '').trim() || BRAND.name
  // Several profiles here (D228): their menu, and in a child's, what a parent set, in policy's shape.
  if (fs && (await fs.whole.list('profiles')).length > 1) await unlock('profiles')
  await changeSettings()
  // Policy names capabilities by today's ids: `routines` are the tasks on a schedule (D122).
  const [deny, preUnlock] = ['deny', 'preUnlock'].map((list) => /** @type {string[]} */ (app.policy.capabilities?.[list] ?? []))
  configureCapabilities({ deny: [...deny, ...app.settings.value.off ?? []], remember: rememberUnlocked }) // and what the user turned off (D433)

  // On a language's own address on jean.is, its language, unless one was chosen (D397), of those offered.
  const asked = document.querySelector('meta[name="app-language"]')?.getAttribute('content')
  await useLocale(effective.value.settings.locale ?? pickLocale(offeredLocales(), asked ? [asked] : navigator.languages))
  // The organisation's sign-in (D385), then ee/ (D139).
  if (app.policy.signIn) await import('../caps/signin/signin.js').then((m) => m.start(), console.warn)
  if ('key audit retention groups jurisdictions seal trust dlp session colleagues'.split(' ').some((part) => part in app.policy)) await import('../caps/enterprise/enterprise.js').then((m) => m.start(), console.warn)

  const root = document.documentElement
  effect(() => {
    Object.assign(root, { lang: locale.value, dir: dir(locale.value) })
    // The install dialog's screenshots in Jean's language (D396): index.html names English's.
    document.querySelector('link[rel="manifest"]')?.setAttribute('href', locale.value === 'en' ? 'manifest.webmanifest' : `manifests/${locale.value}.webmanifest`)
    document.title = locale.value === (asked ?? 'en') && document.title || BRAND.name
  })
  effect(() => { root.dataset.presence = app.presence.value })
  // Light or dark: the device's, until the user picks the other (index.html applies it before the
  // first paint), switched at once, or the text would change colour before the room's fade.
  // Printing says light, and the print sheet makes the paper light: the screen stays as it was.
  const daylight = matchMedia('(prefers-color-scheme: light)')
  const printing = matchMedia('print')
  const follow = () => { if (!printing.matches) app.deviceTheme.value = daylight.matches ? 'light' : 'dark' }
  daylight.addEventListener('change', follow)
  follow()
  const chosen = localStorage.getItem(mine(THEME_KEY))
  if ((root.dataset.contrast = localStorage.getItem(mine('app.contrast')) ?? '')) import('./sheet.js').then(({ contrast }) => contrast())
  app.chosenTheme.value = chosen === 'light' || chosen === 'dark' ? chosen : null
  const browserBar = document.querySelector('meta[name="theme-color"]')
  app.look.value = baseOf(lookId(root.dataset.look))
  effect(() => {
    root.style.transition = 'none'
    root.dataset.theme = theme.value
    root.dataset.look = app.look.value
    void getComputedStyle(root).backgroundColor // switched, before the fade comes back
    root.style.removeProperty('transition')
    browserBar?.setAttribute('content', LOOKS[app.look.value].bar[theme.value === 'light' ? 1 : 0])
  })
  // On a wide window the drawer stays as the user left it (D165).
  const wide = matchMedia('(min-width: 48rem)')
  const measure = () => { app.wide.value = wide.matches }
  wide.addEventListener('change', measure)
  measure()
  app.sidebar.value = localStorage.getItem(mine(SIDEBAR_KEY)) === 'open'
  app.folded.value = new Set(localStorage.getItem(mine(FOLDED_KEY))?.split(' '))
  effect(() => { root.toggleAttribute('data-sidebar', sidebarOpen.value) })
  // A look (D111) switches once its sheet is in. Its id stays for index.html,
  // since a device without one starts in Tilde (D373); the user's touches go over it, and over the
  // organisation's look's, in a sheet of their own (CSSOM), their code loaded once there are some.
  let dressing = Promise.resolve()
  effect(() => {
    const id = baseOf(chosenLook.value, app.policy)
    localStorage.setItem(mine(LOOK_KEY), id)
    dressing = lookSheet(id).then(() => { if (id === baseOf(chosenLook.value, app.policy)) app.look.value = id })
  })
  const touches = new CSSStyleSheet()
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, touches]
  let touching = Promise.resolve()
  effect(() => {
    const own = chosenLook.value === OWN ? app.policy.look : undefined
    if (!own && !app.policy.look?.logo && !touched(effective.value.settings.look)) {
      touches.replaceSync('')
      return
    }
    touching = import('./touches.js').then(({ customCSS, logoed }) => touches.replaceSync(logoed(app.policy.look) + `${customCSS(own)}\n${customCSS(effective.peek().settings.look)}`))
  })
  await Promise.all([dressing, touching])

  const home = await ensureHome(app.fs, { by: app.deviceId })
  app.projects.value = await listProjects(app.fs)
  app.project.value = app.projects.value.find((project) => project.dir === home) ?? app.project.value
  // A project's light tints the little light and the room (D78), any CSS colour from project.md.
  effect(() => {
    const colour = app.project.value.data.colour
    if (typeof colour === 'string' && CSS.supports('color', colour)) root.style.setProperty('--tint', colour)
    else root.style.removeProperty('--tint')
  })
  await refreshConversations()
  if (location.search === '?app') return (await import('./install.js')).alone()
  await startRouter()
  app.fs.watch?.((path) => (path === 'settings.json' ? changeSettings() : path.endsWith('project.md') ? refreshProjects() : refreshConversations()))

  // Opened after time away: "Since last time" (an event with no language), each device its own.
  const seen = Number(localStorage.getItem(mine(SEEN_KEY))) || 0
  if (seen && Date.now() - seen > AWAY_MS) app.back.value = seen
  const stamp = () => localStorage.setItem(mine(SEEN_KEY), String(Date.now()))
  stamp()
  addEventListener('pagehide', stamp)
  document.addEventListener('visibilitychange', stamp)

  // D718, D714.
  if (app.settings.value.forget) import('./forget.js').then((module) => module.forget()).catch(console.warn)
  const back = new URLSearchParams(location.search), shared = back.get('shared')
  if (shared) import('./received.js').then((module) => module.received(shared)).catch(console.warn)
  ;/** @type {any} */ (globalThis).launchQueue?.setConsumer((/** @type {any} */ launch) => launch.files.length && import('./received.js').then((module) => module.opened(launch.files)))

  // First, before what jean.is has under it (D397).
  if (app.settings.value.register) await (await import('./register.js')).follow(app.settings)
  document.body.prepend(document.createElement('app-shell'))
  root.classList.add('is-ready')
  // The box has the keyboard, but not on a touchscreen, where one would cover the welcome and can cover the box (ui/keyboard.js).
  if (matchMedia('(pointer: fine)').matches) focusComposer()
  else import('./keyboard.js')
  // What the user discovered (and policy unlocks) comes back, after first paint.
  app.ready = Promise.all([import('./trail.js'), import('./discovery.js'), ...[...new Set([...app.settings.value.unlocked, ...preUnlock])].map(unlock)])
  if (document.getElementById('curtain')) import('./curtain.js').then((curtain) => curtain.lift()).catch(failed)
  // A search from the browser's bar is sent, the family page's ?child begins a profile,
  // or back from signing in: to a connection (?state=…), or to OpenRouter or ChatGPT.
  if (back.has('q')) { history.replaceState(null, '', location.pathname + location.hash); send(back.get('q') ?? '') }
  else if (back.has('child')) { history.replaceState(null, '', location.pathname + location.hash); if (!app.ephemeral.value && await unlock('profiles')) (await import('../caps/profiles/dialog.js')).open(true) }
  else if (!(back.has('state') && await (await import('../caps/connections/connections.js')).finishSignIn()) && back.size) await (await import('./brains.js')).finishSignIn()
  if (app.policy.signIn) import('../caps/signin/signin.js').then((m) => m.handled())
  // Watching for a new version, or finishing to bring one in.
  import('./update.js').then((update) => update.start())
}

/**
 * A look's style sheet, loaded once (index.html adds the first). It goes before ui/style.css,
 * whose rules it outranks with :root[data-look]; ties go to the room's (print, more contrast).
 * @param {import('./looks.js').LookId} id
 */
function lookSheet(id) {
  const href = `ui/looks/${id}.css`
  if ([...document.styleSheets].some((sheet) => sheet.href?.endsWith(href))) return Promise.resolve()
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href })
  const loaded = new Promise((resolve) => {
    link.addEventListener('load', resolve, { once: true })
    link.addEventListener('error', resolve, { once: true })
  })
  document.querySelector('link[href="ui/style.css"]')?.before(link)
  return loaded
}

/** Nothing stays hidden behind a curtain that can't lift. @param {unknown} error */
function failed(error) {
  console.error(error)
  document.getElementById('curtain')?.remove()
}

start().catch((error) => {
  failed(error)
  document.body.dataset.failed = 'true'
})
