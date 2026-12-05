// SPDX-License-Identifier: MIT
// The drawer, after Manus' (D165): a new task, where each capability found leads, the tasks and
// the user at its foot, whose menu holds Settings, like the Claude apps' sidebar (D115). On a
// wide window it stays open beside the conversation (Mail's list, D111), the header's name, Search
// and the button that puts it away above it; otherwise it slides over it, with those two.
import { html, nothing } from 'lit-html'
import { signal } from '@preact/signals-core'
import { Element, define } from './base.js'
import { app, effective, newConversation, openConversation, stopRun, removing, showRun, refreshConversations, turnPage, setLocale, setLook, notify, chosenLook, offeredLocales, sitePage, fold, SHORTCUTS } from './state.js'
import { OWN, offeredLooks } from './looks.js'
import { oneRowEach, deleteConversation } from '../core/conversations.js'
import { serviceURL } from '../core/settings.js'
import { loaded, slots, unlock, isDenied } from './caps.js'
import { act } from './acts.js'
import { BRAND } from '../brand.js'
import { t, locale, intlLocales, languageName, preferredLocales, dir } from '../core/i18n.js'
import { icons } from './menu-icons.js'
import { focusComposer } from './composer.js'
import { place, all as creations, show, reread } from './creations.js'
import { virtual } from './virtual.js'

/** Routines whose earlier runs the user unfolded or folded in the list, by the routine's file (D122). */
const folds = signal(/** @type {Map<string, boolean>} */ (new Map()))
/** The task whose name is being changed, by its menu's id (D288), and the one whose menu was opened last, the only one filled (D627). */
const renaming = signal(/** @type {string | null} */ (null)), menuOf = signal('')
/** A task named, pinned or marked read or unread (D288). @param {Parameters<typeof import('./title.js').markConversation>} args */
const mark = async (...args) => (await import('./title.js')).markConversation(...args)

/**
 * The tasks, newest first, the open one marked (D165), those the user pinned under their own
 * heading above the others, a bubble before each, with the creations pinned, each with its kind's glyph (D605).
 * One being answered has a light before its name, ringed while a decision waits there (D147), and one answered since it was last open a still one (D288).
 * What can be done with one is in a menu at its end (D181), saving it as a web page too (D305); a double click renames it too. A routine's runs are one row, its newest, which unfolds the earlier
 * ones under it by date; unfolded while one of them is open or under way (D122). Tab stops once
 * per task; the arrows do the rest (move). Only the rows in view are drawn (D627), each with its menu empty until it opens. On a wide window
 * with two of them or more, each drags onto the screen as a tile of it (D635).
 * @param {'drawer' | 'list'} where
 */
function conversationList(where) {
  const all = oneRowEach(app.conversations.value), shut = app.folded.value
  const pinned = all.filter((item) => item.pinned), kept = creations.value.filter((item) => item.pinned)
  if (app.wide.value && all.length + kept.length > 1) unlock('split')
  return html`${pinned.length || kept.length ? html`<h2 class="sidebar-heading">${folding('pinned', t('history.pinned'))}</h2>${shut.has('pinned') ? nothing
      : [pinned.length ? taskList(where, pinned) : nothing, kept.length ? keptList(where, kept) : nothing]}` : nothing}
    <h2 class="sidebar-heading">${folding('tasks', t('history.title'))}</h2>
    ${shut.has('tasks') ? nothing : pinned.length < all.length ? taskList(where, all.filter((item) => !item.pinned)) : pinned.length ? nothing : html`<p class="muted">${t('history.empty')}</p>`}`
}

/** A heading's words, which fold what is under it. @param {string} name @param {unknown} words */
export const folding = (name, words) => html`<button class="fold" aria-expanded=${!app.folded.value.has(name)} @click=${() => fold(name)}>${words}${icons.chevron}</button>`

/** One list of tasks. @param {'drawer' | 'list'} where @param {ReturnType<typeof oneRowEach>} list */
function taskList(where, list) {
  const currentId = app.current.value?.id
  const running = app.running.value
  const waiting = [...app.decisions.value.map((decision) => decision.conversation), app.offering.value?.conversation]
  const [when, count] = [new Intl.DateTimeFormat(intlLocales(), { dateStyle: 'medium', timeStyle: 'short' }), new Intl.NumberFormat(intlLocales())]
  const rows = list.flatMap((item) => {
    const earlier = item.earlier ?? []
    const open = earlier.some((run) => run.id === currentId || running.includes(run.path)) || Boolean(folds.value.get(item.routine ?? ''))
    return [{ item, earlier, open, run: false }, ...(open ? earlier.map((run) => ({ item: run, earlier: [], open: false, run: true })) : [])]
  })
  /** @param {string} routine @param {boolean} open */
  const fold = (routine, open) => { folds.value = new Map(folds.value).set(routine, !open) }
  const [naming, opened] = [renaming.value, menuOf.value]
  /** @param {typeof rows[number]} row @param {number} i */
  const draw = ({ item, earlier, open, run }, i) => {
    const asks = running.includes(item.path) ? waiting.filter((path) => path === item.path).length : -1
    const menu = `task-${where}-${item.id}`
    const name = run ? when.format(new Date(item.createdAt)) : item.title || t('conversation.untitled')
    if (naming === menu) return html`<li><input dir="auto" title=${t('action.rename')} placeholder=${t('conversation.untitled')} .value=${item.title}
      @keydown=${(/** @type {KeyboardEvent} */ e) => named(e, item, menu)} @blur=${(/** @type {FocusEvent} */ e) => named(e, item, menu)}></li>`
    return html`<li class="${item.id === currentId ? 'is-current' : ''} ${run ? 'is-run' : ''}" aria-posinset=${i + 1} aria-setsize=${rows.length}>
      <button class="history-item" aria-current=${item.id === currentId ? 'true' : 'false'} draggable=${tiles()} data-tile=${item.id}
        @click=${() => turnPage(() => openConversation(item.path))} @dblclick=${() => item.routine || rename(menu)}>
        ${asks < 0 ? item.unread ? html`<span class="ember" role="img" data-unread aria-label=${t('history.unread')}></span>` : nothing
          : html`<span class="ember" role="img" ?data-waiting=${asks} aria-label=${asks ? t('inbox.waiting', { count: asks }) : t('activity.working')}></span>`}
        ${item.routine && !run ? html`${icons.alarm}<span class="visually-hidden">${t('cap.routines.name')}: </span>` : item.pinned ? html`${icons.task}<span class="visually-hidden">${t('history.pinned')}: </span>` : nothing}<span class="history-title" dir="auto">${name}</span>
      </button>
      ${earlier.length ? html`<button class="runs-toggle" tabindex="-1" aria-expanded=${open} aria-label=${t('history.runs', { count: earlier.length })}
        @click=${() => fold(item.routine ?? '', open)}>${count.format(earlier.length)}${icons.chevron}</button>` : nothing}
      <button class="icon-button subtle" tabindex="-1" popovertarget=${menu} aria-label=${t('action.more')} @click=${() => { menuOf.value = menu }}>${icons.more}</button>
      <div id=${menu} class="menu task-menu" popover>${opened !== menu ? nothing : html`<ul>${item.routine ? nothing : [
        action(menu, icons.pin, t(item.pinned ? 'action.unpin' : 'action.pin'), () => mark(item.path, { pinned: !item.pinned })),
        action(menu, icons.compose, t('action.rename'), () => rename(menu))]}
        ${action(menu, item.unread ? icons.check : icons.dot, t(item.unread ? 'history.markRead' : 'history.markUnread'), () => mark(item.path, { unread: !item.unread }))}
        ${action(menu, icons.download, t('history.save'), () => saveCopy(item), item.id === currentId ? SHORTCUTS.save : undefined)}
        ${slots('task').map((part) => part.draw(item, (/** @type {unknown} */ icon, /** @type {string} */ label, /** @type {(event: Event) => unknown} */ act, /** @type {string} */ shortcut) => action(menu, icon, label, act, item.id === currentId ? shortcut : undefined)))}
        ${action(menu, icons.trash, t('action.delete'), () => deleteTask(item.path))}</ul>`}</div>
    </li>`
  }
  return html`<ol class="history-list" @keydown=${move}>${virtual({ count: rows.length, key: (i) => rows[i].item.id, draw: (i) => draw(rows[i], i) })}</ol>`
}

/** The creations pinned, as the tasks are listed: each opens beside the task, and its menu unpins it. @param {'drawer' | 'list'} where @param {typeof creations.value} list */
const keptList = (where, list) => html`<ol class="history-list" @keydown=${move}>${list.map((item) => { const menu = `kept-${where}-${item.path}`; return html`<li>
  <button class="history-item" draggable=${tiles()} data-tile=${item.path} @click=${show(item)}>${item.kind.draw()}<span class="history-title" dir="auto">${item.name}</span></button>
  <button class="icon-button subtle" tabindex="-1" popovertarget=${menu} aria-label=${t('action.more')}>${icons.more}</button>
  <div id=${menu} class="menu task-menu" popover><ul>${action(menu, icons.pin, t('action.unpin'), () => item.kind.pin(item, false).then(reread))}
    ${slots('kept').map((part) => part.draw(item, (/** @type {unknown} */ icon, /** @type {string} */ label, /** @type {(event: Event) => unknown} */ act) => action(menu, icon, label, act)))}</ul></div></li>` })}</ol>`
/** Whether the rows drag onto the screen, once its tiles are found (D635). */
const tiles = () => (loaded.value.has('split') ? 'true' : nothing)

/** One of a task's actions, which closes its menu, with its keys on the open task's. @param {string} menu @param {unknown} icon @param {string} label @param {(event: Event) => unknown} act @param {string} [shortcut] */
const action = (menu, icon, label, act, shortcut) => html`<li><button type="button" popovertarget=${menu} popovertargetaction="hide" aria-keyshortcuts=${shortcut ?? nothing}
  @click=${act}>${icon}${label}${shortcut ? keys(shortcut) : nothing}</button></li>`
/** A menu's rows, each a list's item, those drawn as nothing left out. @param {unknown[]} rows */
export const listed = (rows) => rows.filter((row) => row !== nothing).map((row) => html`<li>${row}</li>`)

/** Saves a copy of a task as a web page (D305), from its menu or ⌘S; sharing it by link is found then, where a host is named (D361). @param {{ path: string, title: string }} task */
export const saveCopy = async (task) => {
  await import('./export.js').then((module) => module.saveTask(app.fs, task))
  act('task.save', { task: task.path })
  if (serviceURL('share', app.settings.value, app.policy) && app.policy.rules?.share !== 'never') unlock('share')
}

/** Deletes a task once the user says so, from its menu (D313): its answer stops, and it leaves the screen. @param {string} path */
export async function deleteTask(path) {
  if (!confirm(t('history.confirmDelete'))) return
  stopRun(path)
  if (!(await removing([{ task: path, all: true }], () => deleteConversation(app.fs, path)))) return
  if (app.current.value?.path === path) (app.current.value = null, showRun())
  await refreshConversations()
}

/** A box in the task's place for its new name. @param {string} menu */
function rename(menu) {
  renaming.value = menu
  requestAnimationFrame(() => {
    const box = /** @type {HTMLInputElement | null} */ (document.querySelector('.history-list input'))
    box?.focus()
    box?.select()
  })
}

/**
 * Enter or leaving the box names the task, Escape doesn't, and the keyboard goes back to it.
 * @param {KeyboardEvent | FocusEvent} event @param {import('../core/types.js').ConversationSummary} item @param {string} menu
 */
function named(event, item, menu) {
  const key = event instanceof KeyboardEvent ? event.key : ''
  if (renaming.peek() !== menu || (event instanceof KeyboardEvent && (event.isComposing || !['Enter', 'Escape'].includes(key)))) return
  event.preventDefault()
  event.stopPropagation()
  const title = /** @type {HTMLInputElement} */ (event.target).value.trim()
  renaming.value = null
  if (key !== 'Escape' && title && title !== item.title) mark(item.path, { title })
  if (key) requestAnimationFrame(() => /** @type {HTMLElement | null | undefined} */ (document.getElementById(menu)?.closest('li')?.querySelector('.history-item'))?.focus())
}

/**
 * The keyboard in the lists: ↑ ↓ go from task to task, pinned or not, Home and End to the first
 * and the last, and ← → along a task to its count and its ⋮ button, the other way round right to left.
 * Home and End scroll the drawer to its start or end first, where the first or the last is drawn (D627).
 * @param {KeyboardEvent} event
 */
async function move(event) {
  const list = /** @type {HTMLElement} */ (event.currentTarget)
  const from = /** @type {HTMLElement} */ (event.target)
  const along = [...from.closest('li')?.querySelectorAll(':scope > button') ?? []]
  const at = along.indexOf(from)
  if (at < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const edge = ['Home', 'End'].includes(event.key), tasks = () => [...list.parentElement?.querySelectorAll('.history-list > li > .history-item') ?? []], row = tasks().indexOf(along[0])
  // Scrolled there until the row at that end is drawn, a frame or two later.
  const drawn = () => { const one = tasks()[event.key === 'Home' ? 0 : tasks().length - 1]?.closest('li'); return one?.getAttribute('aria-posinset') === (event.key === 'Home' ? '1' : one?.getAttribute('aria-setsize')) }
  if (edge) { event.preventDefault(); const scroller = list.closest('app-inbox, dialog'); for (let i = 0; i < 10 && !drawn(); i++) { scroller?.scrollTo({ top: event.key === 'Home' ? 0 : scroller.scrollHeight }); await new Promise(requestAnimationFrame) } }
  const [back, on] = list.matches(':dir(rtl)') ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight']
  const to = new Map([['ArrowDown', tasks()[row + 1]], ['ArrowUp', tasks()[row - 1]], ['Home', tasks()[0]], ['End', tasks().at(-1)], [on, along[at + 1]], [back, along[at - 1]]]).get(event.key)
  if (!(to instanceof HTMLElement)) return
  event.preventDefault()
  to.focus()
}

/** The shortcut that goes back where this one goes on: ⌘⌥⇧E beside ⌘⇧E (D584). @param {string} shortcut */
export const backwards = (shortcut) => shortcut.replace('+', '+Alt+')
/** A shortcut as the keyboard shows it: ⌘⌥⇧L, ⌃⇧Tab and ⇧↩ on Apple's systems, Ctrl+Alt+Shift+L, Ctrl+Shift+Tab and Shift+Enter elsewhere. @param {string} shortcut */
export const keyNames = (shortcut) => (SHORTCUTS.new.startsWith('Meta') ? shortcut.replace('Meta+', '⌘').replace('Control+', '⌃').replace('Alt+', '⌥').replace('Shift+', '⇧').replace('Enter', '↩')
  : shortcut.replace('Control', 'Ctrl')).replace('Escape', 'Esc').replace('ArrowUp', '↑').replace('ArrowDown', '↓')
/** The same, left to right in any language. @param {string} shortcut */
const keys = (shortcut) => html`<kbd aria-hidden="true"><bdi dir="ltr">${keyNames(shortcut)}</bdi></kbd>`

/** Where a capability found leads, under a new task, as Manus lists its own: its section of Settings. Skills and Connections are only in Settings (D554). */
const PLACES = /** @type {const} */ ([['routines', 'alarm']])

/**
 * What the drawer holds, open beside the conversation or over it: a new task, which brings the
 * keyboard to the box, the places found, Creations once there are some (D497), the tasks under their heading, and the user at its foot.
 * @param {'drawer' | 'list'} where
 */
export const sidebarBody = (where) => html`<button class="place" aria-keyshortcuts=${SHORTCUTS.new}
    @click=${() => turnPage(newConversation).then(focusComposer)}>${icons.compose}${t('action.new')}</button>
  ${PLACES.filter(([id]) => loaded.value.has(id)).map(([id, icon]) => html`<button class="place"
    @click=${() => import('./dialogs.js').then((module) => module.openSettings(id))}>${icons[icon]}${t(`cap.${id}.name`)}</button>`)}
  ${place()}
  ${conversationList(where)}
  ${profileEntry(where)}`

// ─── The user, at the foot ────────────────────────────────────────────

/** @typedef {'actions' | 'languages' | 'profiles'} Page */
/** What the user's menu shows: its actions, the languages or the other profiles. */
const page = signal(/** @type {Page} */ ('actions'))

/** A name's first letter as it is read: a letter with its marks, upper case where the script has one. @param {string} name */
const initial = (name) => ([...new Intl.Segmenter(locale.value).segment(name)][0]?.segment ?? '').toLocaleUpperCase(locale.value)

/** Opens Settings on a section, from the menu. */
const toSettings = (/** @type {import('./dialogs.js').Section} */ section) => () => import('./dialogs.js').then((module) => module.openSettings(section))

/** Shows another page of the menu, with the keyboard on what it is about: the choice made, else its way back, or the row it came from. @param {Event} event @param {Page} next */
export function turn(event, next) {
  const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]')
  const from = page.value
  page.value = next
  requestAnimationFrame(() => /** @type {HTMLElement | null | undefined} */ (menu?.querySelector(next === 'actions' ? `[data-page="${from}"]` : '[aria-current="true"]') ?? menu?.querySelector('.back'))?.focus())
}

/** A look's name: the organisation's, or one of Jean's in the user's language. @param {string} id */
export const lookName = (id) => (id === OWN ? app.policy.look.name : t(`look.${id}.name`, { name: BRAND.name }))

/**
 * The menu's actions: this profile, or adding one (D228); Settings, the language and locking (D371); then the homepage and
 * Help. Light or dark, the look and what Jean can do are in Settings, and their keys.
 * @param {string} id
 */
function actions(id) {
  const fixed = effective.value.locked.has('locale')
  const adding = !loaded.value.has('profiles') && !app.ephemeral.value && !isDenied('profiles')
  const top = listed([...loaded.value.has('profiles') ? slots('profiles').map((part) => part.draw(id)) : [adding
      ? html`<button type="button" popovertarget=${id} popovertargetaction="hide" @click=${() => import('../caps/profiles/profiles.js').then((module) => module.add())}>${icons.plus}${t('profiles.add')}</button>` : nothing],
    ...slots('profile').map((part) => part.draw(id))])
  return html`${top.length ? html`<ul>${top}</ul>` : nothing}${adding || loaded.value.has('profiles') ? html`<hr>` : nothing}
    <ul><li><button type="button" popovertarget=${id} popovertargetaction="hide" aria-keyshortcuts=${SHORTCUTS.settings}
      @click=${toSettings('general')}>${icons.gear}${t('settings.title')}${keys(SHORTCUTS.settings)}</button></li>
    <li><button type="button" class="submenu" data-page="languages" ?disabled=${fixed} @click=${(/** @type {Event} */ e) => turn(e, 'languages')}>
      ${icons.language}${t('settings.language')}<span class="menu-value" lang=${locale.value}>${languageName(locale.value)}</span>${icons.chevron}</button></li></ul>
    ${links().length ? html`<hr><ul>${links().map(([icon, key, url, here]) => html`<li><button type="button" class=${here ? nothing : 'outside'} popovertarget=${id} popovertargetaction="hide"
      @click=${() => (here ? import('./home.js').then((module) => module.again()) : open(url))}>${icons[icon]}${t(key)}${here ? nothing : icons.external}</button></li>`)}</ul>` : nothing}`
}

/** The homepage, in place where it is under the app (D397), and Help; from the desktop app, the site's. */
const links = () => /** @type {Array<['globe' | 'help', string, string, boolean?]>} */ ([['globe', 'learn.home', sitePage('home'), !!document.querySelector('body > .home')], ['help', 'learn.help', sitePage('help')]].filter(([, , url]) => url))

/** A page of choices: its title, which goes back, then each group of choices, a list, the one in use marked. @param {string} title @param {unknown[][]} groups */
export const choices = (title, ...groups) => html`<button type="button" class="back" @click=${(/** @type {Event} */ e) => turn(e, 'actions')}>${icons.back}${title}</button>
  ${groups.filter((rows) => rows.length).map((rows) => html`<hr><ul>${rows}</ul>`)}`

/** One choice: picked, it applies at once and the menu stays on its page (D153). @param {boolean} current @param {() => unknown} pick @param {unknown} label @param {string} [lang] */
const choice = (current, pick, label, lang) => html`<li><button type="button" lang=${lang ?? nothing} translate=${lang ? 'no' : nothing} aria-current=${current ? 'true' : 'false'}
  @click=${pick}>${lang ? html`<span dir=${dir(lang)}>${label}</span>` : label}${current ? icons.check : nothing}</button></li>`

/** The languages offered, the browser's first, each in its own words. */
function languages() {
  const yours = preferredLocales(offeredLocales(), navigator.languages)
  const option = (/** @type {string} */ code) => choice(code === locale.value, () => setLocale(code), languageName(code), code)
  return choices(t('settings.language'), yours.map(option), offeredLocales().filter((code) => !yours.includes(code)).map(option))
}

/** The next look, in the gallery's order, the first again after the last, or the one before, its name shown, unless policy offers one (⌘⇧E, ⌘⌥⇧E, D238, D584). @param {boolean} back */
export function nextLook(back) {
  const ids = offeredLooks(app.policy)
  if (ids.length < 2) return
  const id = ids[(ids.indexOf(chosenLook.value) + (back ? ids.length - 1 : 1)) % ids.length]
  setLook({ id })
  notify(lookName(id))
}

/** The next language, in the menu's order, the browser's first, or the one before, its name shown in its own words, unless policy sets it (⌘⇧L, ⌘⌥⇧L, D253, D584). @param {boolean} back */
export async function nextLanguage(back) {
  if (effective.value.locked.has('locale')) return
  const yours = preferredLocales(offeredLocales(), navigator.languages)
  const codes = [...yours, ...offeredLocales().filter((code) => !yours.includes(code))]
  const code = codes[(codes.indexOf(locale.value) + (back ? codes.length - 1 : 1)) % codes.length]
  await setLocale(code)
  notify(languageName(code))
}

/**
 * The project's next task, in the drawer's order, the pinned first, a routine's runs as its row, the first again after the last,
 * or the one before, its name shown: read once the page asked for before shows, so each press goes one further (D118). ⌥↓ and ⌥↑
 * ask for it as Slack goes through channels, outside words being written (the box once empty); ⌃Tab and ⌃⇧Tab where a browser's tab
 * doesn't keep them, Control on every system, as tabs have it (ui/shell.js); neither when what has the keyboard took it first.
 * @param {boolean} back
 */
export const nextTask = (back) => turnPage(() => {
  const all = oneRowEach(app.conversations.value), rows = [...all.filter((item) => item.pinned), ...all.filter((item) => !item.pinned)]
  const path = app.current.value?.path, at = rows.findIndex((item) => item.path === path || item.earlier?.some((run) => run.path === path))
  const to = rows.at(at < 0 ? (back ? -1 : 0) : (at + (back ? -1 : 1)) % rows.length)
  if (!to || to.path === path) return
  notify(to.title || t('conversation.untitled'))
  return openConversation(to.path)
})

/** The arrow keys, Home and End walk a menu's rows. @param {KeyboardEvent} event */
function walk(event) {
  const rows = /** @type {HTMLElement[]} */ ([...(/** @type {HTMLElement} */ (event.currentTarget).querySelectorAll('button:not(:disabled)'))])
  const at = rows.indexOf(/** @type {HTMLElement} */ (document.activeElement))
  const to = { ArrowDown: rows[(at + 1) % rows.length], ArrowUp: rows.at(at - 1), Home: rows[0], End: rows.at(-1) }[event.key]
  if (!to) return
  event.preventDefault()
  to.focus()
}

/** A double click's second does nothing here: its page turned, it would land on whatever came under the pointer, another profile. */
const once = { capture: true, handleEvent: (/** @type {MouseEvent} */ event) => { if (event.detail > 1) { event.preventDefault(); event.stopPropagation() } } }

/**
 * The user at the foot of the drawer, open beside the conversation or over it (D165): their
 * initial and their name, the first name they set or else the first that capabilities' `person` slot
 * gives (the profile's, then what the account they signed in with calls them), or "You" until one is
 * known, opening a menu above them.
 * It goes back to its actions once closed. At the row's end, what capabilities' `foot` slot draws, given where: an icon button each, which
 * may open a popover of its own, the row being no button. Its `pop` draws that popover after the person's menu: outside the row, so that no
 * look takes it for the row's, and inside the drawer, a modal dialog, which leaves what is outside it out of reach.
 * @param {'drawer' | 'list'} where
 */
export function profileEntry(where) {
  const name = effective.value.settings.name || /** @type {string | undefined} */ (slots('person').map((part) => part.draw()).find(Boolean))
  const id = `profile-${where}`
  const shown = page.value
  return html`<div class="sidebar-settings profile"><button type="button" class="profile-button" popovertarget=${id}>
      <span class="avatar" aria-hidden="true">${name ? initial(name) : icons.person}</span>
      <span class="profile-name" dir="auto">${name || t('profile.you')}</span>${icons.chevron}
    </button>${slots('foot').map((part) => part.draw(where))}</div>
    <div id=${id} class="menu profile-menu" popover @keydown=${walk} @click=${once} @toggle=${(/** @type {ToggleEvent} */ e) => {
      if (e.newState === 'open') /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).querySelector('[aria-current="true"]') ?? /** @type {HTMLElement} */ (e.target).querySelector('button'))?.focus()
      if (e.newState === 'closed' && !document.querySelector('.profile-menu:popover-open')) page.value = 'actions'
    }}>${shown === 'languages' ? languages() : shown === 'profiles' ? slots('profiles').map((part) => part.page(id)) : actions(id)}</div>
    ${slots('foot').map((part) => part.pop?.(where))}`
}

class Inbox extends Element {
  render() {
    return sidebarBody('list')
  }
}

define('app-inbox', Inbox)
