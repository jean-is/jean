// SPDX-License-Identifier: MIT
// Progressive discovery (docs/product.md): what Jean can do, and how each capability shows
// up. Triggers are events that carry no language (a long paste, a spreadsheet shared, a
// few conversations, plenty of them, the same kind of request a third time, or on three different days,
// links opened from answers, a sheet to print written as a web page or an SVG, and for what brains rarely offer, D286:
// something said again, a task on three days, an email, an invitation or a picture shared, a big request, a
// backup restored),
// reflexes, and the brain's own offer tool, never keywords (D6). Also find_tools, so tools
// that arrive mid-conversation can be reached (D47).
import { effect, signal } from '@preact/signals-core'
import { register, unlock, isDenied, loaded, contributions, WEIGHTS, AT_START } from './caps.js'
import { app, effective, answerOffer, notify, send, updateSettings, conversationOf, CITED } from './state.js'
import { findTools, reach } from '../core/deferred.js'
import { REFLEXES, CAPABILITIES, OFFERED, FOLLOW_UPS, YES, likeliest, exchange, dangerOf, kindsAsked, kindsFound } from './questions.js'
import { sheetLike } from './sheet-like.js'
import { words, alike, restated } from '../core/search.js'
import { foldTurns, openingOf, noteRecord, routineOf, isPicture } from '../core/events.js'
import { t, firstWords } from '../core/i18n.js'
import { host } from './host.js'
import { handheld } from './model.js'
import { atEnd, toEnd } from './chat.js'
import { serviceURL, isLocal } from '../core/settings.js'

/** @typedef {import('./auto.js').Signals} Signals */

const folders = 'showDirectoryPicker' in globalThis || !!(await host) // where Sync opens a folder: in the page, or through the desktop app's host (D169)
const gpu = 'gpu' in navigator // where search by meaning runs (D302)
const told = 'Notification' in globalThis // where a task done out of sight can be told
const shared = Boolean(serviceURL('share', app.settings.value, app.policy)) && app.policy.rules?.share !== 'never' // where a host keeps shares (D361)
const filmed = Boolean(navigator.mediaDevices?.getUserMedia) // where a camera can show Jean things (D645)
const screened = Boolean(navigator.mediaDevices?.getDisplayMedia) // where a screen can be shared, a computer's (D699)
const reflexive = !handheld() // where Kev runs: a computer, never a phone or a tablet (D660)
const relayed = Boolean(serviceURL('relay', app.settings.value, app.policy)) && !app.policy.child // where a relay carries what devices and people send each other (D700, D727)
const paired = relayed && !app.policy.signIn // a person's devices, which aren't paired at work (D731)
/** What Jean can do, in the order the house lights up (the collection page). */
export const CATALOGUE = ['files', 'made', 'documents', 'tables', 'designs', 'computer', ...(reflexive ? ['reflexes'] : []), 'memory', 'feedback', 'find', ...(gpu ? ['meaning'] : []), 'projects', 'folders', 'skills', 'routines', 'flows', 'starters', 'web-search', 'browser', 'pictures', 'machine', 'connections', 'helpers', 'double-check', 'since', ...(told ? ['notifications'] : []), 'names', 'live', ...(filmed ? ['camera'] : []), ...(screened ? ['screen'] : []), 'natural-voice', 'backup', ...(shared ? ['share'] : []), ...(folders ? ['sync'] : []), ...(paired ? ['devices'] : []), ...(relayed && shared ? ['people'] : []), ...(paired && shared ? ['together'] : []), 'lock', 'brain-local', 'extensions']

/** What the brain may offer, described for it in English, in a few words: it goes with every request. */
const OFFERS = /** @type {Record<string, string>} */ ({
  files: 'reading files the user shares (PDF, Word, Excel, CSV…)',
  ...(gpu && { meaning: "searching the project's files by meaning as well as by their words, in any language (a download, once)" }),
  computer: 'a computer in a sandbox that runs your code: offer it first when the user asks for an exact figure or a simulation, in place of working it out by hand or a page that does; also for data work and commands',
  documents: 'documents kept and edited beside the conversation',
  tables: 'a table you fill and keep up to date beside the conversation, in place of a spreadsheet file unless they ask for a file, when the user wants to keep track of something (applications, expenses, books…)',
  designs: 'a design to print, post or send, in place of an SVG, a web page or a Word file unless they ask for a file: an invitation, a poster, a flyer, a card',
  feedback: 'marking an answer not right, and why, so you answer again and keep it in mind: offer it when the user says an answer missed',
  memory: 'remembering lasting facts about the user and how they want you to answer, from one conversation to the next, which you otherwise forget: offer it as soon as they state one ("from now on…", "keep in mind…"), even beside another request, unless a project or a skill fits better',
  projects: 'a project of its own, with its notes and files, for something the user keeps coming back to',
  folders: 'working on the files of a folder of their computer, where they are',
  skills: 'saving how a task the user repeats or describes is done, as a skill',
  routines: 'doing a task on a schedule, once later like a reminder, or each time a file comes',
  flows: 'the steps of a task the user repeats, drawn and run again',
  starters: 'keeping requests the user makes often under the box of a new task, a click away, in place of typing them again',
  'web-search': 'searching the web for current or specific facts',
  browser: 'showing a web page beside the conversation',
  pictures: 'making or changing real pictures and short films, when the user asks for a picture, drawing or illustration, in place of an SVG you draw unless they ask for one',
  machine: "running commands on the user's own computer, such as a site's dev server",
  connections: 'connecting a service the user uses (email, documents, calendar…)',
  helpers: 'helpers doing the independent parts of a large task at the same time, when the user asks for three documents or posts or more at once',
  extensions: "adding an extension someone made, for what Jean doesn't do yet",
  certificates: 'checking whether words, a picture or a certificate came from Jean, when asked',
  ...(filmed && { camera: 'showing Jean through their camera what is in front of them, and talking about it hands-free' }),
  ...(screened && { screen: 'sharing their screen as they work in another app, so you guide them a step at a time and can watch: offer it when they ask how to do something in an app on their computer' }),
  ...(folders && { sync: 'keeping their work the same on their other computers' }),
  ...(paired && { devices: "using this Jean on the user's other devices, a phone or another computer, with its brains and settings" }),
  ...(relayed && shared && { people: 'sending a task or what it made to someone who also uses Jean, and getting their answer back' }),
})
/** What policy leaves to offer: it is set before this module loads (ui/app.js). */
const offerable = Object.keys(OFFERS).filter((id) => !isDenied(id))

/** The tools a capability brings, by name. @param {string} id */
const toolsOf = (id) => (loaded.value.get(id)?.tools ?? []).filter((tool) => !tool.hidden).map((tool) => tool.spec.name)

/** @type {import('../core/loop.js').Tool} */
const offerTool = {
  spec: {
    name: 'offer',
    description: `Suggest turning on something the user hasn't discovered yet, and wait for their answer. ${offerable.map((id) => `${id}: ${OFFERS[id]}.`).join(' ')}`,
    parameters: { type: 'object', properties: { capability: { type: 'string', enum: offerable } }, required: ['capability'] },
  },
  kind: 'think',
  title: (args) => `Offer ${args?.capability ?? ''}`,
  run: async (args, ctx) => {
    const id = String(args?.capability ?? ''), asked = !loaded.value.has(id)
    if (!Object.hasOwn(OFFERS, id) || isDenied(id)) return `"${id}" can't be offered.`
    if (id === 'web-search' && !loaded.value.has(id) && everywhere.value < SEARCHABLE) return `"${id}" can't be offered yet.`
    if (id === 'tables' && isLocal(ctx.brain)) return 'Tables need a brain in the cloud or a plan. Go on without it.'
    if (!loaded.value.has(id)) {
      // A no is for good, here as above the box: the brain hears it again, and the user sees nothing (D219).
      if (effective.value.settings.offers[id]) return 'The user said no to it before. Go on without it.'
      // One offer waits at a time, in the conversation that made it (D147).
      if (app.offering.peek()) return 'Another offer is waiting for the user. Go on without it.'
      const yes = await new Promise((resolve) => { app.offering.value = { id, conversation: conversationOf(ctx.signal)?.path, resolve } })
      // Answered from the keyboard, its card hands its focus on: to the next card waiting, else to the box.
      const held = document.activeElement?.closest('.approval'); app.offering.value = null; if (held) requestAnimationFrame(() => /** @type {HTMLElement | null} */ (document.querySelector('.approval button, #prompt'))?.focus())
      if (!yes) {
        // Only the user's own no is for good: an answer stopped, or left for another project, said nothing (D219).
        if (!ctx.signal?.aborted) await answerOffer(id)
        return 'The user said no. Go on without it.'
      }
      // Turned on meanwhile above the box or from its trophy, it has begun there.
      if (!loaded.value.has(id)) {
        if (!(await unlock(id))) return 'It could not be turned on.'
        // A project to name, or a service to connect: the answer waits for the user.
        await begin(id)
      }
    }
    const names = toolsOf(id).filter((name) => !ctx.declared.includes(name))
    // Just said yes to, it is for what the user asked: a brain may otherwise say it made what it never called a tool for.
    return names.length ? `It is on. New tools: ${names.join(', ')}. ${reach(names, ctx)}${asked ? ' Use them now for what the user asked.' : ''}` : 'It is on.'
  },
}

register({
  id: 'discovery',
  tools: [findTools({ tools: () => contributions().tools, none: 'There are no other tools, but what offer lists can be turned on.' }), offerTool],
  lines: [
    { name: 'find_tools', line: "find tools that aren't listed here, and how to call them" },
    { name: 'offer', line: 'suggest turning on something the user has not discovered yet' },
  ],
  rules: ['Offer at most one new thing per reply, and only when it clearly helps.'],
  // A task done while the user was in another tab or app: as they come back, a notification could say so next time.
  hooks: [{ on: 'turn.end', match: { aborted: false }, run: (e, next) => { if (told && e.answer && away()) addEventListener('focus', () => offerOnce('notifications', true), { once: true }); return next(e) } },
    // A task of four calls or more, or one out of steps, finds plans, silently (D364).
    { on: 'turn.end', run: (e, next) => { if (e.stopped || stepped(e.records)) unlock('plan'); return next(e) } },
    // A sheet to print or send written as a web page or an SVG could be a design, finished by hand (D587).
    { on: 'turn.end', run: (e, next) => { if (sheeted(e.records)) offerOnce('designs', true); return next(e) } }],
})

/** Whether the user is elsewhere: another tab, or another app. */
export const away = () => document.hidden || !document.hasFocus()

// ─── Offers above the box ────────────────────────────────────────────────────

/**
 * Offers a capability above the box, once, one at a time (D72): an offer about what the user is
 * doing now takes the place of the one shown, unless a download is under way; one merely due
 * (a count reached) waits until nothing is shown.
 * @param {string} id @param {boolean} [now]
 */
export function offerOnce(id, now = false) {
  const { settings } = effective.value
  // Peeked: an effect that offers must not run again because the offer it showed went away.
  const shown = app.offer.peek()
  // Turned on before, it is still loading after first paint, so not loaded yet: never offered.
  if ((shown && (shown.progress !== undefined || !now || shown.id === id)) || isDenied(id) || loaded.value.has(id) || settings.unlocked.includes(id) || settings.offers[id] || (['backup', 'lock'].includes(id) && app.ephemeral.value)) return
  const end = atEnd()
  app.offer.value = { id }
  // Read to the end of a task, the offer drawn under it comes into view above the box, which would cover it.
  if (end) toEnd()
}

/** @param {string} id */
export async function accept(id) {
  if (id === 'backup') {
    app.offer.value = null
    return (await import('./dialogs.js')).backup()
  }
  if (!(await unlock(id))) return (app.offer.value = null)
  await answerOffer(id)
  if (WEIGHTS.includes(id)) return downloadWeights(id)
  app.offer.value = null
  notify(t('offer.on', { name: t(`cap.${id}.name`) }))
  // Offered after the same kind of request a third time: make this one the first skill, or the
  // first routine when it came on three different days.
  if (id === 'skills' || id === 'routines') follow(id === 'skills' ? 'skill' : 'routine')
  // Offered after a task of several steps: those steps become the first flow.
  else if (id === 'flows' && stepped(app.current.peek()?.records ?? [])) follow('flow')
  // Offered for a sheet written as a web page or an SVG: it is laid out again as a design.
  else if (id === 'designs' && sheeted(app.current.peek()?.records ?? [])) (await import('../caps/designs/designs.js')).again()
  else begin(id)
}

/** What a capability leads to as soon as it is on: a project or an assistant to name, a service to connect, a conversation to have. @param {string} id */
export async function begin(id) {
  // Accepted in an answer: its weights come now, the answer waiting for them.
  if (WEIGHTS.includes(id)) await downloadWeights(id)
  if (id === 'projects') (await import('../caps/projects/projects.js')).editProject()
  if (id === 'names' && !app.project.value.data.default) (await import('../caps/projects/projects.js')).editProject(app.project.value)
  if (id === 'connections') await (await import('../caps/connections/connections.js')).connect()
  if (id === 'live') await (await import('../caps/live/live.js')).toggle()
  if (id === 'camera') await (await import('../caps/camera/camera.js')).open()
  if (id === 'find') app.dialog.value = 'find'
  if (id === 'since') await (await import('../caps/since/since.js')).make()
  if ((id === 'lock' || id === 'devices' || id === 'people' || id === 'starters') && app.dialog.peek() !== 'settings') (await import('./dialogs.js')).openSettings(id === 'lock' ? 'privacy/lock' : id)
  if (id === 'browser') (await import('../caps/browser/browser.js')).show()
  if (id === 'flows') (await import('../caps/flows/flows.js')).here()
  if (id === 'machine') (await import('../caps/machine/machine.js')).show()
  if (id === 'pictures' && !(await (await import('../caps/pictures/pictures.js')).ready())) (await import('./dialogs.js')).openSettings('brains')
  // A folder or a screen to choose, which the browser lets a page ask for just after a click: if that has gone by, a button asks.
  if (id === 'folders' || id === 'sync' || id === 'screen') {
    const { choose } = await (id === 'sync' ? import('../caps/sync/sync.js') : id === 'screen' ? import('../caps/screen/screen.js') : import('../caps/folders/folders.js'))
    if (navigator.userActivation?.isActive === false) notify(t(`cap.${id}.offer`), { label: t(`cap.${id}.yes`), run: () => choose() })
    else await choose()
  }
}

/** @param {string} id */
export async function decline(id) {
  app.offer.value = null
  await answerOffer(id)
}

/** A capability's weights' download (Kev's, the embedder's), with its progress shown where it was accepted. @param {string} id one of WEIGHTS */
export async function downloadWeights(id) {
  const module = await import(`../caps/${id}/${id}.js`)
  app.offer.value = { id, progress: 0 }
  const stop = effect(() => {
    const state = module.download.value
    if (state.state === 'downloading') app.offer.value = { id, progress: state.loaded / state.total }
  })
  try {
    await module.prepare()
    notify(t('offer.on', { name: t(`cap.${id}.name`) }))
  } catch (error) {
    console.warn(id, error)
    notify(t(`cap.${id}.failed`), { alert: true })
  } finally {
    stop()
    app.offer.value = null
  }
}

/** Turns on everything that needs no download ("unlock everything", in settings). */
export async function unlockAll() {
  await Promise.all(CATALOGUE.map(unlock))
  notify(t('collection.allOn'))
}

// An offer goes once what it offers is on, or turned down, however that happened: above the box,
// or in an answer, which then goes on.
effect(() => {
  const shown = app.offer.value
  if (shown && shown.progress === undefined && loaded.value.has(shown.id) && !WEIGHTS.includes(shown.id)) app.offer.value = null
  const offering = app.offering.value
  if (offering && (loaded.value.has(offering.id) || effective.value.settings.offers[offering.id])) offering.resolve(loaded.value.has(offering.id))
})

/** Conversations in every project: what search, backup and Intuition are offered for is all of them. */
export const everywhere = signal(0)
let counting = 0
effect(() => {
  const here = app.conversations.value.length
  const others = app.projects.value.filter((project) => project.dir !== app.projectDir)
  const round = ++counting
  Promise.all(others.map((project) => app.fs.list(`${project.dir}/conversations`))).then((lists) => {
    if (round === counting) everywhere.value = here + lists.flat().filter((entry) => entry.kind === 'file' && entry.name.endsWith('.jsonl')).length
  })
})

// Events that carry no language. Offers due at once wait their turn, in this order.
effect(() => {
  const count = everywhere.value
  if (count >= 3) offerOnce('backup')
  if (count >= 2 && reflexive && effective.value.settings.brains.length) offerOnce('reflexes')
})
/** Conversations before the lock is offered: plenty kept that only the person should open. */
export const LOCKABLE = 10
/** Conversations before the brain may offer web search, so the first ones show what Jean does on its own (D145). */
export const SEARCHABLE = 5
effect(() => {
  // Plenty kept, or a service's sign-in: it could open only to the person (D371). Policy may ask for it.
  if (everywhere.value >= LOCKABLE || (effective.value.settings.connections ?? []).length) offerOnce('lock')
})
if (app.policy.lock === 'required') unlock('lock')
// The organisation's ideas show through Ideas (D743).
if (app.policy.starters) unlock('starters')
// Search is there from the start, the way around the app besides the drawer (RGAA 12.1, D5).
AT_START.forEach(unlock)
effect(() => {
  // Someone who dictates often may rather talk.
  if ((effective.value.settings.dictated ?? 0) >= 3) offerOnce('live')
})
// Grouping, weekly (D716); Feedback (D712).
effect(() => {
  if (app.conversations.value.length >= 30 && app.project.value.data.default === true && Date.now() - (Date.parse(effective.value.settings.groupedAt ?? '') || 0) > 6.048e8) void import('../caps/projects/grouping.js').then((module) => module.suggest())
})
effect(() => { if ((effective.value.settings.retried ?? 0) >= 2) offerOnce('feedback') })
effect(() => {
  // Back after time away, with services connected: what's new there?
  if (app.back.value && ((effective.value.settings.connections ?? []).length || (app.policy.connections ?? []).length)) offerOnce('since', true)
})
effect(() => {
  // Some use inside a project: its assistant could have a name.
  const { data } = app.project.value
  if (!data.default && data.name && !data.assistantName && app.conversations.value.length >= 3) offerOnce('names')
})
/** Links opened from answers before the browser is offered: pages could open beside the conversation (D140). */
export const BROWSED = 3
document.addEventListener('click', (event) => {
  if (loaded.value.has('browser') || !(event.target instanceof Element) || !event.target.closest('app-conversation a[href^="http"]')) return
  updateSettings({ browsed: (app.settings.value.browsed ?? 0) + 1 })
})
effect(() => {
  if ((effective.value.settings.browsed ?? 0) >= BROWSED) offerOnce('browser')
})
// A server the sandbox refused could run on the user's own computer (D198).
document.addEventListener('app-server-refused', () => offerOnce('machine', true))
// Answers read aloud in its languages: the natural voice could read them (D455).
document.addEventListener('app-read-natural', () => offerOnce('natural-voice'))
// A web page made or changed in the conversation's folder could show there too (D156).
document.addEventListener('app-folder-changed', (event) => { if (/\.html?$/i.test(/** @type {CustomEvent} */ (event).detail.path)) offerOnce('browser', true) })
effect(() => {
  // Citations in regular use: each answer could be checked against them.
  if ((effective.value.settings.cited ?? 0) >= CITED) offerOnce('double-check')
})
let captured = false
document.addEventListener('app-screen-captured', () => { captured = true })
effect(() => {
  const shared = app.attachments.value.filter((item) => item.status === 'ready')
  // Rows of data: exact numbers are a script away.
  if (shared.some((item) => /\.(csv|tsv|xlsx?)$/i.test(item.name))) offerOnce('computer', true)
  // An email, an invitation or a contact card, read or not: the service it came from could be connected (D286).
  if (app.attachments.value.some((item) => /\.(eml|ics|vcf)$/i.test(item.name))) offerOnce('connections', true)
  // A picture: it could be changed (D286).
  if (shared.some((item) => item.link && isPicture(item.link))) offerOnce('pictures', true)
  // A screen captured: Jean could go on seeing it as the user works (D699).
  if (captured && shared.length) offerOnce('screen', true)
})
/** Pictures shared from a touch screen, likely a phone's photos, before the camera is offered (D645). */
const PHOTOS = 2
/** @type {Set<string>} */
const photos = new Set()
effect(() => {
  const fresh = app.attachments.value.filter((item) => item.status === 'ready' && item.link && isPicture(item.link) && !photos.has(item.key))
  if (!filmed || !fresh.length || !matchMedia('(pointer: coarse)').matches || loaded.peek().has('camera')) return
  for (const item of fresh) photos.add(item.key)
  const count = (app.settings.peek().photos ?? 0) + fresh.length
  updateSettings({ photos: count })
  if (count >= PHOTOS) offerOnce('camera', true)
})
effect(() => {
  // A backup restored here, most likely from another computer: Sync keeps the two the same (D286).
  if (folders && effective.value.settings.restored) offerOnce('sync', true)
})

// ─── Reflexes ────────────────────────────────────────────────────────────────

const clip = (/** @type {string} */ text) => (text.length > 1500 ? `${text.slice(0, 1200)}\n…\n${text.slice(-300)}` : text)

/** @template T @param {Promise<T>} promise @returns {Promise<T | null>} */
const quickly = (promise, ms = 2500) => Promise.race([promise.catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), ms))])

/**
 * What the reflexes make of a message, when they're on: how demanding it is, whether it is
 * personal, whether the previous answer missed, and which capability would help, which is
 * then offered; and of which of the person's kinds of message it is, in the same pass (D777). Never slows a message down for long.
 * @param {string} text @param {string} [previous] the answer before it @param {{ id: string, about: string }[]} [kinds] those to ask
 * @returns {Promise<Signals>}
 */
export async function sense(text, previous, kinds = []) {
  const decide = loaded.value.get('reflexes')?.decide
  if (!decide || !text) return {}
  const { offers } = effective.value.settings
  const open = (/** @type {string} */ id) => !loaded.value.has(id) && !isDenied(id) && !offers[id]
  const candidates = Object.fromEntries(Object.entries(CAPABILITIES).filter(([choice]) => open(OFFERED[choice])))
  const [about, after] = await Promise.all([
    quickly(decide(clip(text), {
      demand: REFLEXES.demand,
      personal: REFLEXES.personal,
      ...(Object.keys(candidates).length && { capability: REFLEXES.capability(candidates) }),
      ...(open('memory') && { lasting: REFLEXES.lasting }),
      ...(app.policy.child && { danger: REFLEXES.danger, home: REFLEXES.home }),
      ...kindsAsked(kinds),
    })),
    previous ? quickly(decide(exchange(clip(previous), clip(text)), { unhappy: REFLEXES.unhappy })) : null,
  ])
  const { demand, personal, capability, lasting } = about ?? {}
  if (capability?.type === 'choice' && capability.choice !== 'none' && capability.probabilities[capability.choice] >= YES) offerOnce(OFFERED[capability.choice], true)
  // A lasting fact, preference or correction: memory could keep it.
  if (lasting?.type === 'noul' && lasting.noul >= YES) offerOnce('memory', true)
  if (after?.unhappy?.type === 'noul' && after.unhappy.noul >= YES) offerOnce('feedback', true)
  return {
    ...(demand?.type === 'score' && { demand: likeliest(demand.probabilities) }),
    ...(personal?.type === 'noul' && { personal: personal.noul >= YES }),
    ...(after?.unhappy?.type === 'noul' && { unhappy: after.unhappy.noul >= YES }),
    danger: dangerOf(about ?? {}),
    ...(kinds.length && about && { kinds: kindsFound(about, kinds) }),
  }
}

// Past this many words, "Shorter" is offered: a length, so it works in every language.
const LONG_ANSWER = 220

// Requests whose first words are at least this alike are the same kind (core/search.js); so are
// a request and a skill's description (D121).
export const SAME_KIND = 0.5

/**
 * Whether the request that opened this conversation is the third of its kind: two earlier
 * conversations in this project began alike. The user's own requests compared word by word,
 * so it works in every language, with no keyword (D6). Returns its first words and when each
 * request of the kind was made, oldest first.
 * @param {import('../core/types.js').Envelope[]} records @param {string | undefined} id its own, left out of the count
 * @returns {{ opening: string, times: Date[] } | null}
 */
function sameKind(records, id) {
  // Not the titles: a brain writes those, and this one may still be on its way. Not a routine's
  // runs either: their request is the routine's, sent by Jean (D122).
  const opening = firstWords(openingOf(records))
  if (!opening || foldTurns(records).length !== 1 || routineOf(records)) return null
  const others = app.conversations.value.filter((item) => item.id !== id && item.opening && !item.routine)
  const scores = alike(opening, others.map((item) => firstWords(item.opening)))
  const kind = others.filter((_, i) => scores[i] >= SAME_KIND)
  if (kind.length < 2) return null
  const times = [...kind.map((item) => new Date(item.createdAt)), new Date(records[0]?.at ?? Date.now())]
  return { opening, times: times.sort((a, b) => a.getTime() - b.getTime()) }
}

/** Whether something the user keeps already covers a request: one of these texts is of its kind. @param {string} opening @param {string[]} texts */
const covered = (opening, texts) => alike(opening, texts).some((score) => score >= SAME_KIND)

/** Tasks of several steps before Flows is offered, and the calls that make one (D218). */
export const STEPPED = 2
const STEPS = 4
/** Whether the last request took several calls: steps a flow could keep. @param {import('../core/types.js').Envelope[]} records */
const stepped = (records) => (foldTurns(records).at(-1)?.steps ?? []).flatMap((step) => step.tools).filter((tool) => tool.name && !tool._meta?.parent).length >= STEPS

/** Requests made on three different days look like a habit a routine could keep (D122). @param {Date[]} times */
const habitual = (times) => new Set(times.map((time) => time.toDateString())).size >= 3

/**
 * Whether the request that opened this conversation says again something the user said in an
 * earlier one, other than a request of the same kind (D286): memory could keep it.
 * @param {import('../core/types.js').Envelope[]} records @param {string | undefined} id its own, left out
 */
function said(records, id) {
  const opening = openingOf(records)
  if (!opening || loaded.value.has('memory') || foldTurns(records).length !== 1 || routineOf(records)) return false
  return restated(opening, app.conversations.value.filter((item) => item.id !== id && item.opening && !item.routine).map((item) => item.opening), SAME_KIND)
}

/** Whether the last request wrote a web page or an SVG that reads as a sheet (D587). @param {import('../core/types.js').Envelope[]} records */
const sheeted = (records) => (foldTurns(records).at(-1)?.steps ?? []).flatMap((step) => step.tools)
  .some((tool) => tool.name === 'write' && sheetLike(String(tool.rawInput?.name ?? ''), String(tool.rawInput?.content ?? '')))

/** Files made in one request before Helpers is offered (D286). */
const MADE = 3
/** Whether the last request was a big one: it made three files or more, or an answer of it stopped at its length limit. @param {import('../core/types.js').Envelope[]} records */
function large(records) {
  const tools = (foldTurns(records).at(-1)?.steps ?? []).flatMap((step) => step.tools).filter((tool) => !tool._meta?.parent)
  return new Set(tools.flatMap((tool) => (tool.name === 'write' && tool.status === 'completed' ? [tool.rawInput?.name] : []))).size >= MADE
    || tools.some((tool) => tool.rawOutput?.stopReason === 'max_tokens')
}

/**
 * Follow-ups from the translated catalogue that fit an answer: "Shorter" for a long one; for
 * the third request of a kind, a ready-made skill from elsewhere when one fits, otherwise "Save
 * this as a skill" (offered above the box until skills are on), and "Make this a routine" when
 * the requests came on three different days; a skill the brain suggested; and, when the
 * reflexes are on, "As a table" and "Draft an email" when they fit.
 * @param {string} answer @param {import('../core/types.js').Envelope[]} records the conversation
 * @param {{ id: string, path: string }} conversation the one answered, which may no longer be on screen
 * @returns {Promise<string[]>}
 */
export async function followUps(answer, records, { id, path }) {
  const ids = words(answer).length > LONG_ANSWER ? ['shorter'] : []
  const kind = sameKind(records, id)
  const skills = loaded.value.has('skills') ? await import('../caps/skills/skills.js') : null
  if (kind && !isDenied('skills') && !covered(kind.opening, (await skills?.skills() ?? []).map((skill) => `${skill.name.replace(/-/g, ' ')} ${skill.title} ${skill.description}`))) {
    const found = skills && path ? await skills.lookFor(kind.opening).catch(() => null) : null
    if (found && path) skills?.suggested.set(path, found)
    else if (skills) ids.push('skill')
    else offerOnce('skills', true)
  }
  // Unless Skills is offered for it, the kind could wait under the box, a click away (D743).
  if (kind && app.offer.peek()?.id !== 'skills') offerOnce('starters', true)
  if (kind && habitual(kind.times) && !isDenied('routines')) {
    const routines = loaded.value.has('routines') ? await import('../caps/routines/routines.js') : null
    if (!routines) offerOnce('routines', true)
    else if (!covered(kind.opening, (await routines.routines()).map((routine) => `${routine.title} ${routine.request}`))) ids.push('routine')
  }
  if (path && skills?.suggested.has(path)) ids.push('ready')
  // A task of several steps could be a flow, to see and run again (D218); twice, and Flows is offered.
  if (stepped(records) && !isDenied('flows')) {
    if (loaded.value.has('flows')) ids.push('flow')
    else {
      const count = (effective.value.settings.stepped ?? 0) + 1
      await updateSettings({ stepped: count })
      if (count >= STEPPED) offerOnce('flows', true)
    }
  }
  // What brains rarely offer themselves (D286): the same task on three different days could be a project
  // (a routine's runs are one task), something said again could be kept, and a big request shared out.
  if (!routineOf(records) && habitual(foldTurns(records).flatMap((turn) => (turn.user ? [new Date(turn.user.at)] : [])))) offerOnce('projects', true)
  if (said(records, id)) offerOnce('memory', true)
  if (large(records)) offerOnce('helpers', true)
  const decide = loaded.value.get('reflexes')?.decide
  const result = decide ? await quickly(decide(clip(answer), FOLLOW_UPS), 4000) : null
  for (const [id, answer] of Object.entries(result ?? {})) if (answer.type === 'noul' && answer.noul >= YES) ids.push(id)
  return ids
}

/**
 * A follow-up from the catalogue, taken: its request is sent; a ready-made skill opens to be read.
 * "Make this a routine" tells the brain when requests of the kind were made, so the routine fits
 * the habit (D122).
 * @param {string} id
 */
export async function follow(id) {
  const path = app.current.peek()?.path
  if (id === 'ready') {
    const found = path && loaded.value.has('skills') ? (await import('../caps/skills/skills.js')).suggested.get(path) : null
    if (found) (await import('../caps/skills/ready.js')).preview(found)
    return
  }
  const times = id === 'routine' ? sameKind(app.current.peek()?.records ?? [], app.current.peek()?.id)?.times : null
  const stamps = (times ?? []).map((time) => time.toString().slice(0, 21))
  const notes = stamps.length ? [noteRecord(`Requests like this one were made on ${stamps.join(', ')} (local time).`, { kind: 'habit', at: (times ?? []).map((time) => time.toISOString()) })] : []
  send(t(`suggest.${id}.prompt`), { notes })
}
