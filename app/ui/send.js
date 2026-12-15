// SPDX-License-Identifier: MIT
// Sending a message and answering it: the prompt and the notes since (D46), what the brain reads of
// the files shared, Auto's choice of a brain, the run with its approvals, and the provider's cache
// kept warm (D49). Loaded when the user starts typing or sends, not with the first screen (D148):
// state.js's send, retry, rewind, fork and warm load it, and so do editing a request (ui/edit.js, D312) and a
// routine's run out of sight (D317).
import { effect } from '@preact/signals-core'
import { isLocal } from '../core/settings.js'
import { createConversation, rewriteRecords, loadConversation } from '../core/conversations.js'
import { envelope, userRecords, applyUpdate, titleOf, linkedFiles, foldTurns, isPicture, unanswered, routineOf, filesMade, callsIn, splitSuggestions } from '../core/events.js'
import { buildSystemPrompt, promptState, promptRecord, frozenPrompt, changeNotes, toChatMessages } from '../core/prompt.js'
import { resolveRule, ruleFromPermission, guardHooks } from '../core/rules.js'
import { yes } from './yes.js'
import { plain } from './composer.js'
import { fire } from '../core/hooks.js'
import { removal } from './removal.js'
import { t, useStrings, locale, languageName } from '../core/i18n.js'
import { fileText, documentPart, splitPages, pagesThatFit, preselect, estimateTokens, estimateMessages, sourceNumber, nextSource } from '../core/files.js'
import { getSecret } from './secrets.js'
import { windowOf } from './prices.js'
import { unlock, contributions, slots, FIRST_REQUEST } from './caps.js'
import { begin, moveTo, mark, end, watched, deciding } from './trail.js'
import {
  app, effective, activeBrain, brainsHere, brainLabel, assistantName, cloudAllowed, currentFiles, conversationOf, readBody, loadModels,
  notify, setPresence, setRule, showError, updateSettings, refreshConversations, sidebarOpen, openConversation, turnPage, beginRun, endRun, stop, CITED, keepRecords, newTasks, showRun, stirred,
} from './state.js'

/** @import { BrainConfig, Envelope, ToolCallInfo, ResourceLink } from '../core/types.js' */
/** @import { Decision, PermissionOption, Run } from './state.js' */
/** @import { Question, Answer } from '../caps/ask/answers.js' */
/** What the brain entry records of why this brain answers: how much it thinks, and Auto's level and reason (D414). @typedef {Record<string, unknown> & { effort?: import('../core/types.js').Effort }} Why */

// A shared file's share of the brain's context (see docs/architecture.md#retrieval-and-extraction).
const DOCUMENT_SHARE = 0.25
const DEVICE_CONTEXT = 32768
const DEFAULT_CONTEXT = 128000
// Anthropic's default cache lifetime is 5 minutes (D49).
const CACHE_TTL_MS = 5 * 60_000
// A turn's block of steps, and in a folder, where work takes more (D141), before it stops or a moving plan goes on (D364).
const STEPS = 12
const FOLDER_STEPS = 40
// Local servers whose window is asked of them, the smallest Ollama gives being 4,096 (D359).
const SERVERS = ['ollama', 'lmstudio']

// ─── Files ───────────────────────────────────────────────────────────────────

/** @type {Map<string, string | null>} uri → extracted text; files are named by content, so this never goes stale */
const texts = new Map()

/**
 * Whether others work with the person on the thing of the project at this place (caps/together): what a brain reads of it, a note by its
 * place or a call by what it read (`read`) or cites, is marked from elsewhere as it is kept, so that the task's Always allow sends nothing out
 * unasked after it (D673). @param {unknown} uri
 */
const others = (uri) => typeof uri === 'string' && slots('others').some((one) => one.holds(uri))

/** @param {ResourceLink} link @param {string[]} pages */
export function rememberText(link, pages) {
  texts.set(link.uri, pages.map((page, i) => `[[page ${i + 1}]]\n${page}`).join('\n\n'))
}

/** @type {Map<string, { mimeType: string, data: string }[]>} uri → a picture, or a scan's pages, as brains that can see take them, base64 */
const pictures = new Map()

/** Whether a brain that can see is shown a file: a picture, or a scan, whose pages have no text once its text is read (D479). @param {ResourceLink} link */
const shown = (link) => isPicture(link) || (/\.pdf$/.test(link.uri) && !splitPages(texts.get(link.uri) ?? '.').join('').trim())

/** What the brain reads for each linked file, and the pictures it sees if it can. @param {Envelope[]} records @param {BrainConfig} brain */
async function documents(records, brain) {
  const sees = seesPictures(brain)
  for (const link of linkedFiles(records)) {
    if (!texts.has(link.uri)) texts.set(link.uri, await fileText(app.fs, app.projectDir, link.uri))
    if (sees && shown(link) && !pictures.has(link.uri)) pictures.set(link.uri, await seen(link))
  }
  return (/** @type {ResourceLink} */ link) => documentPart(link, texts.get(link.uri) ?? null, sees ? pictures.get(link.uri) : undefined)
}

/** A shared picture, kept as given, as brains see it: smaller when it is large (D324); a scan's pages, drawn. @param {ResourceLink} link */
async function seen(link) {
  const bytes = await app.fs.readBytes(`${app.projectDir}/${link.uri}`)
  const [{ seenBy, pagesSeen }, { encode }] = await Promise.all([import('../caps/files/pictures.js'), import('./seal.js')])
  const drawn = !bytes ? [] : isPicture(link) ? [await seenBy(bytes, String(link.mimeType))] : await pagesSeen(bytes).catch(() => [])
  return drawn.map(({ mimeType, bytes }) => ({ mimeType, data: encode(bytes) }))
}

/**
 * Whether a brain is shown pictures: not the one on this device yet (its eyes come later, D42),
 * nor a model its provider lists as reading text only. Others are trusted to see.
 * @param {BrainConfig} brain
 */
export function seesPictures(brain) {
  const input = app.models.value[brain.id]?.find((model) => model.id === brain.model)?.input
  return brain.api !== 'device' && (!input || input.includes('image'))
}

/**
 * How many tokens a brain reads at most: as its provider lists it, else as models.dev's catalogue says (Gemini's and
 * OpenAI's lists don't), so a task is summed up near its window, not a quarter of the way to it (D359).
 * @param {BrainConfig} brain @returns {Promise<number>}
 */
async function contextTokens(brain) {
  return brain.api === 'device' ? DEVICE_CONTEXT : app.models.value[brain.id]?.find((model) => model.id === brain.model)?.contextLength ?? (await windowOf(brain.provider, brain.model)) ?? DEFAULT_CONTEXT
}

/**
 * Links for the files about to be sent. Each records which pages go into the context,
 * decided now against the brain's budget and then frozen (files.js): the first ones, or for a
 * brain of 32k or less, such as the device's, those that match the message (D55).
 * @param {number} window the brain's, in tokens @param {Envelope[]} records @param {import('./state.js').Attachment[]} items @param {string} text
 */
function attachedLinks(window, records, items, text) {
  const small = window <= DEVICE_CONTEXT
  let budget = window * DOCUMENT_SHARE
  /** @type {ResourceLink[]} */
  const links = []
  for (const { status, link, pages } of items) {
    if (status !== 'ready' || !link || !pages) continue
    const chosen = small ? preselect(pages, text, Math.max(budget, 1)) : [pagesThatFit(pages, Math.max(budget, 1))]
    budget -= chosen.reduce((sum, [first, last]) => sum + pages.slice(first - 1, last).reduce((n, page) => n + estimateTokens(page), 0), 0)
    const whole = chosen.length === 1 && chosen[0][1] >= pages.length
    // The number the brain cites it by, kept if the same file was shared before.
    const source = sourceNumber([...linkedFiles(records), ...links], link)
    links.push({ ...link, _meta: { ...(!whole && { pages: chosen, of: pages.length }), source } })
  }
  return links
}

// ─── The decision inbox ──────────────────────────────────────────────────────

let decisionId = 0

/**
 * Queues a decision for the user and waits for the answer. Helpers keep working meanwhile,
 * so several can wait at once, each answered on its own.
 * @param {Partial<Decision>} decision @returns {Promise<any>}
 */
function queue(decision) {
  return new Promise((resolve) => {
    const back = deciding(decision.conversation, { kind: 'toolCall' in decision ? String(decision.toolCall?.kind ?? 'other') : 'question' })
    // A card answered from the keyboard hands its focus on: to the next card waiting, else to the box.
    const item = /** @type {Decision} */ ({ ...decision, id: ++decisionId, resolve: (/** @type {PermissionOption | Answer[] | null} */ answer) => {
      back()
      const held = document.activeElement?.closest('.approval'); app.decisions.value = app.decisions.value.filter((other) => other !== item)
      resolve(answer); if (held) requestAnimationFrame(() => /** @type {HTMLElement | null} */ (document.querySelector('.approval button, #prompt'))?.focus())
    } })
    app.decisions.value = [...app.decisions.value, item]
  })
}

/** Questions from Jean or a helper; null when the user doesn't answer. @param {Question[]} questions @param {string} [from] @param {AbortSignal} [signal] @returns {Promise<Answer[] | null>} */
export const askUser = (questions, from, signal) => queue({ questions, from, conversation: conversationOf(signal)?.path })

/** What an approval is kept to, when its tool keeps "Always allow" itself; a guard's, which keeps asking (D295); or a service's. */
const SCOPES = ['folder', 'site', 'projects', 'film', 'guard', 'service']

/**
 * An approval card. "Always allow" and "Never" set the rule, which the other cards of that kind then
 * follow. In the user's folder, "Always allow" holds for that folder only, which its tool keeps (D141);
 * for a site the computer reaches, for that site only (D162); for a meeting, for its projects only (D224);
 * for a film, for films (D251).
 * @param {ToolCallInfo} toolCall @param {string} conversation
 */
async function approve(toolCall, conversation) {
  const scope = SCOPES.find((key) => toolCall._meta?.[key]) ?? ''
  const held = (await import('./granted.js')).standing(toolCall, conversation, scope)
  if (held.through) return 'allow_once'
  const answer = await queue({ toolCall, conversation, task: held.offered })
  held.keep(answer)
  const option = /** @type {PermissionOption} */ (answer === 'allow_task' ? 'allow_once' : answer)
  if (scope && option === 'allow_always') for (const other of app.decisions.value) if ('toolCall' in other && other.toolCall.name === toolCall.name && other.toolCall._meta?.[scope] === toolCall._meta?.[scope]) other.resolve('allow_once')
  // Kept, it says where it is taken back: a guard's keeps asking, and a call of no kind sets nothing. A service's
  // Always allow or Never is that service's alone, which its connection keeps and says.
  const always = ruleFromPermission(option)
  if (scope === 'service' && always) import('../caps/connections/connections.js').then((connections) => connections.keep(String(toolCall._meta?.service), String(toolCall.kind), always))
  else if (option === 'allow_always' && (scope ? scope !== 'guard' : toolCall.kind)) import('./approval-pages.js').then((pages) => pages.kept(scope ? '' : String(toolCall.kind)))
  const rule = scope ? null : always
  if (rule && toolCall.kind) {
    await setRule(toolCall.kind, rule)
    for (const other of app.decisions.value) if ('toolCall' in other && other.toolCall.kind === toolCall.kind && !SCOPES.some((key) => other.toolCall._meta?.[key])) other.resolve(rule === 'allow' ? 'allow_once' : 'reject_once')
  }
  return option
}

// ─── Sending ─────────────────────────────────────────────────────────────────

/**
 * What the brain knows of the user and the room: the project, the instructions (the
 * organisation's, the user's, the project's), and what capabilities add (memory, skills) for the task.
 * @param {{ id: string, path: string, records: Envelope[] } | null} task null: one about to start on screen
 * @returns {Promise<import('../core/prompt.js').Sections>}
 */
async function context(task, told = false) {
  const { dir, data, body } = app.project.value
  const home = data.default === true
  const instructions = [app.policy.instructions, await readBody('instructions.md'), home ? '' : await readBody(`${dir}/instructions.md`)].filter(Boolean).join('\n\n')
  const added = await Promise.all(contributions().sections.map((section) => section(task)))
  // The project's name, then what the user calls its assistant there and how it should be.
  const project = [String(data.name), ...(data.assistantName ? [`The user calls you ${data.assistantName} here.`] : []), ...(body.trim() ? [`How to be: ${body.trim()}`] : [])].join('\n')
  // The register answers address the person in (D776), its module read once one is chosen, or the conversation was told one.
  const { register: kept } = app.settings.value, register = kept || told ? (await import('./register.js')).registerLine(kept, locale.value, told) : ''
  return Object.assign({ ...(register && { register }), ...(!home && { project }), ...(instructions && { instructions }) }, ...added)
}

/** When a request stops waiting for capabilities to come back: five seconds after the first one waited, and from then on at once. */
let late = /** @type {Promise<void> | null} */ (null)
/**
 * What a request waits for, or less once five seconds have passed since the first request: a capability that never comes back,
 * its module stuck on what the browser never answers, holds no request, and its tools are deferred once it comes (D47, D771).
 * @param {Promise<unknown>} capabilities
 */
const inTime = (capabilities) => Promise.race([capabilities, late ??= new Promise((resolve) => setTimeout(resolve, 5000))])

/**
 * The records a message adds: the frozen prompt when the conversation has none yet, or
 * notes for what changed since (D46), any notes the message comes with, then the message itself.
 * @param {string} text @param {BrainConfig} brain @param {{ id: string, path: string, records: Envelope[] } | null} task the conversation it goes to, null for a new one on screen
 * @param {Envelope[]} [notes] @param {import('./state.js').Attachment[]} [items] the files it shares
 */
async function prepare(text, brain, task, notes = [], items = app.attachments.value) {
  const records = task?.records ?? []
  for (const { update: u } of notes) if (u?.sessionUpdate === '_system_note' && 'uri' in u.data && others(u.data.uri)) u.data.others = true
  // Things Jean made comes with the first message, so a file can be made from the start (D119), and
  // so do questions, so the brain can ask from the start (D146), noting the user's name, Jean's
  // own skills, which the brain may read before Skills is found (D406), and the receipt, so the browser's
  // record of what the page reached covers the first answer (D252), pages, for their rule (D289), and layouts, which draw it;
  // each comes back at the next visit, so pages already written show again.
  await inTime(Promise.all([app.ready, ...FIRST_REQUEST.map(unlock)]))
  const { tools: all, lines, rules } = contributions()
  // A tool for some brains only (D491) is neither declared nor listed for another.
  const tools = all.filter((tool) => tool.for?.(brain) ?? true)
  // Connections' tools are deferred: found with find_tools, never declared upfront (D47); one the user turned off isn't either (D304).
  const names = tools.filter((tool) => !tool.hidden && !tool.deferred && !tool.off).map((tool) => tool.spec.name)
  const frozen = frozenPrompt(records)
  const sections = await context(task, Boolean(frozen?.state.sections?.register))
  const now = promptState({ language: languageName(locale.value, 'en'), tools: names, sections })
  const head = frozen
    ? changeNotes(frozen.state, now, sections, tools.filter((tool) => tool.off).map((tool) => tool.spec.name))
    : [promptRecord(app.deviceId, buildSystemPrompt({ assistantName: assistantName(), uiLanguage: now.language, tools: lines.filter((line) => tools.some((tool) => tool.spec.name === line.name) || !all.some((tool) => tool.spec.name === line.name)), rules, sections, now: new Date() }), now)]
  return [...head, ...notes, ...userRecords(text, attachedLinks(await contextTokens(brain), records, items, text), app.deviceId)]
}

// ─── Auto ────────────────────────────────────────────────────────────────────

/** The highest level Auto used in a conversation: it never steps down within one. @param {Envelope[]} records */
const autoLevel = (records) => Math.max(0, ...records.map((record) => /** @type {Partial<ToolCallInfo> | undefined} */ (record.update)?.rawInput?.auto?.level ?? 0))

/** The most thinking asked of a brain in a conversation, by its index among `efforts`: Auto never asks for less within one (D414). @param {Envelope[]} records @param {readonly string[]} efforts */
const effortLevel = (records, efforts) => Math.max(-1, ...records.map((record) => efforts.indexOf(/** @type {Partial<ToolCallInfo> | undefined} */ (record.update)?.rawInput?.effort)))

/** The last answer's text, for "is the user unhappy with it?". @param {Envelope[]} records */
const lastAnswer = (records) => {
  const update = records.findLast((record) => record.update?.sessionUpdate === 'agent_message_chunk')?.update
  return update?.sessionUpdate === 'agent_message_chunk' ? update.content.text : undefined
}

/**
 * The brain for the next answer: the one the user picked, or Auto's choice from what the
 * reflexes make of the message (they also offer a capability when one would help). Auto
 * loads with the first message, not with the first screen (D140).
 * @param {string} text @param {Envelope[]} records @param {number} [boost] levels above the last one
 * @param {BrainConfig | 'auto'} [chosen] who answers whatever the box has: a routine's own brain, or Auto (D303)
 * @param {boolean} [pictured] the message shares a picture the box doesn't hold: the camera's (D645)
 * @returns {Promise<{ brain: BrainConfig, meta?: Why, signals: import('./auto.js').Signals } | null>}
 */
async function pickBrain(text, records, boost = 0, chosen, pictured = false) {
  const { settings } = effective.value
  const [{ sense }, { chooseBrain, chooseEffort, startedWith, ownKind, EFFORTS, TIERS }, { mayRead, limitedUse }] = await Promise.all([import('./discovery.js'), import('./auto.js'), import('../core/llm.js')])
  // While Auto chooses, the person's kinds of message are asked too, until one of them answers the task, which then keeps it; none where policy set the steps (D777).
  const kinds = effective.value.locked.has('steps') || (chosen !== 'auto' && (chosen !== undefined || !settings.auto)) ? [] : settings.kinds ?? [], kept = kinds.length ? kindKept(records) : undefined
  const signals = await sense(text, lastAnswer(records), kept ? [] : kinds.filter((kind) => kind.about.trim()))
  // How much it thinks: the brain's own setting, or as much as the request demands, never less than before (D414).
  const floor = effortLevel(records, EFFORTS)
  const meta = (/** @type {BrainConfig} */ brain, /** @type {Record<string, unknown>} */ more = {}, setting = brain.effort) => ({ ...more, effort: chooseEffort({ setting, signals: { ...signals, unhappy: signals.unhappy || boost > 0 }, floor }) })
  // While Auto chooses, a task that started with a skill whose brain the user set answers with it, if it may read the task (D773).
  const skill = chosen === undefined && settings.auto ? settings.skillBrains?.[startedWith(text, records, Object.keys(settings.skillBrains ?? {})) ?? ''] : undefined
  const theirs = skill && brainsHere.value.find((brain) => brain.id === skill.brain && (cloudAllowed() || isLocal(brain)) && mayRead(brain, records, app.policy))
  if (chosen !== 'auto' && (chosen || theirs || !settings.auto)) {
    const brain = chosen || (theirs && { ...theirs, model: skill?.model || theirs.model }) || activeBrain.value
    return brain && (cloudAllowed() || isLocal(brain)) ? { brain, meta: meta(brain), signals } : null
  }
  // A task that used Google's services, among the brains that may read it, their plans checked, if any; with none, the request says why (D440).
  if (limitedUse(records)) await import('../caps/connections/terms.js').then((terms) => terms.checkAll())
  const allowed = brainsHere.value.filter((brain) => mayRead(brain, records, app.policy))
  const brains = allowed.length ? allowed : brainsHere.value
  await Promise.all(brains.filter((brain) => !isLocal(brain)).map(loadModels))
  const choice = chooseBrain({
    brains,
    preferred: settings.activeBrain,
    cloud: cloudAllowed(),
    online: navigator.onLine,
    // A conversation with a picture, or a scan, needs a brain that can see it.
    signals: { ...signals, pictures: pictured || currentFiles().some(shown) },
    floor: Math.min(2, autoLevel(records) + boost),
    has: (brain, model) => (app.models.value[brain.id] ?? []).some((info) => info.id === model),
    sees: seesPictures,
    tiers: app.policy.tiers ?? TIERS,
    mix: settings.mix,
    steps: settings.steps,
  })
  // A kind of the person's, when nothing keeps the message on this device: its brain, version and thinking, as they set them (D777).
  const own = choice && ['demand', 'unhappy', 'default'].includes(choice.reason) ? ownKind({ kinds, kept, found: signals.kinds, brains: brains.filter((brain) => cloudAllowed() || isLocal(brain)), sees: seesPictures, pictures: pictured || currentFiles().some(shown) }) : undefined
  if (own) return { brain: own.brain, meta: meta(own.brain, { auto: { level: choice?.level ?? 0, reason: 'kind', kind: own.kind.id, about: own.kind.about } }, own.kind.effort ?? own.brain.effort), signals }
  return choice && { brain: choice.brain, meta: meta(choice.brain, { auto: { level: choice.level, reason: choice.reason } }, choice.effort), signals }
}

/** The person's kind of message an earlier answer of the task was given for, which answers it from then on (D777). @param {Envelope[]} records */
const kindKept = (records) => /** @type {string | undefined} */ (records.map((record) => /** @type {Partial<ToolCallInfo> | undefined} */ (record.update)?.rawInput?.auto?.kind).findLast(Boolean))

/**
 * A message on its way, which holds the box from now until its run has it, so that nothing is asked twice. Going elsewhere frees
 * the box there (showRun); so does stopping short of a run.
 * @param {string} text
 * @param {{ boost?: number, notes?: Envelope[], call?: { name: string, args: Record<string, unknown> }, files?: import('./state.js').Attachment[], brain?: BrainConfig | 'auto', look?: boolean }} [options] boost: Auto's levels above the last
 *   answer's; notes: what the brain is told just before the message ("Since last time"); call: the one call the turn is,
 *   whose result is the answer, with no brain before or after it (a flow run by hand or by a routine, D218); files: what it
 *   shares, if not the box's (the file that set a routine off, D294); brain: who answers, if not the box's choice (a routine's, D303);
 *   look: a look the camera took while Jean watches, kept only once its answer says something (D645)
 * @returns {Promise<boolean | void>} false for a look that said nothing, which left nothing
 */
async function request(text, { boost = 0, notes = [], call, files = app.attachments.value, brain: chosen, look = false } = {}) {
  if ((!text.trim() && !files.some((item) => item.status === 'ready')) || app.busy.value) return
  const trail = (asking = begin(app.current.peek()?.path ?? ''))
  if (boost) void askedAgain()
  if (files.some((item) => item.status === 'reading')) return end(trail, 'reading'), notify(t('files.stillReading'))
  if (!brainsHere.value.length) return end(trail, 'brainless'), (app.draft.value = text), import('./picker.js').then((module) => module.openPicker())
  let current = app.current.value
  const from = current?.path
  // Unless the user went elsewhere meanwhile, another task or a new one, which has no path either: then it is
  // answered out of sight (D147), and still is if they go while it slides in.
  const asked = newTasks.peek()
  const stays = () => app.current.peek()?.path === from && newTasks.peek() === asked
  app.busy.value = true
  if (!look) setPresence('thinking')
  // What the box's modes share with it, taken now: the camera's picture of this moment (D645). A look brings its own.
  const shared = look ? files : [...files, ...(await Promise.all(slots('modes').map((mode) => mode.files?.() ?? []))).flat()]
  mark(trail, 'choose')
  const picked = await pickBrain(text.trim(), current?.records ?? [], boost, chosen, shared.length > files.length || look)
  if (!picked || (look && !current)) {
    end(trail, 'refused')
    showRun()
    if (look) return false
    notify(t('auto.noPrivate'), { alert: true })
    return void import('./picker.js').then((module) => module.openPicker())
  }
  const { brain, meta, signals } = picked
  mark(trail, 'prepare')
  // What the box's modes ask of it (Visual answers, D300), and what the reflexes read in it (a danger, D228), told just before it too;
  // given the message and its brain, which reads a child's danger itself where the reflexes aren't on (D661).
  const modes = slots('modes').flatMap((mode) => mode.notes?.(current?.records ?? [], signals, { text: text.trim(), brain }) ?? [])
  const added = await prepare(text.trim(), brain, current, [...notes, ...await mentioned(text), ...modes], shared)
  // A look leaves the box as the user has it, and is written with its answer, if it has one (runAgent).
  if (look && current) return runAgent({ ...current, records: [...current.records, ...added] }, brain, meta, undefined, undefined, added, trail)
  // Only the words sent leave the box: what was typed meanwhile stays, and so do words that aren't the request's.
  const box = plain.of(app.draft.peek()).trimStart(), own = box.startsWith(text.trim())
  if (own) app.draft.value = box.slice(text.trim().length).trimStart()
  if (files === app.attachments.value) app.attachments.value = []
  if (!current) {
    const created = await createConversation(app.fs, { projectDir: app.projectDir, by: app.deviceId })
    current = { id: created.id, path: created.path, records: [] }
    moveTo(trail, created.path)
    // What it keeps from the start, like the folder it starts on (D149).
    await fire(watched(contributions().hooks, trail), 'task.start', { task: created.path, id: created.id }, () => {})
  }
  // In a task worked on together, one answer at a time: the request waits its turn before it is written (caps/together, D734).
  await fire(watched(contributions().hooks, trail), 'task.turn', { task: current.path }, () => {})
  await keepRecords(current.path, added)
  // Listed at once, to come back to; the room's first as the page turns below, the drawer it opens with it (D369).
  const first = !current.records.length && !app.conversations.value.length
  if (!current.records.length && !first) refreshConversations()
  const next = { ...current, records: [...current.records, ...added] }
  // Each file it shares may set a routine off (D294), unless this is a routine's own run.
  const routine = routineOf(next.records)?.routine
  for (const file of linkedFiles(added)) fire(contributions().hooks, 'file.add', { task: next.path, file, routine }, () => {})
  const show = async () => {
    if (first) await refreshConversations()
    // Drawn before the new view is captured, as when it slides (D234).
    if (first && sidebarOpen.peek()) await import('./inbox.js')
    // What was typed since goes with its words to their new place, whose draft it is; the place they left keeps none (ui/router.js).
    const typed = stays() && own && !from && app.draft.peek()
    if (typed) app.draft.value = ''
    if (stays()) app.current.value = next
    if (typed) app.draft.value = typed
  }
  if (stays()) {
    // The big welcome question morphs into the conversation title.
    if (!current.records.length && document.startViewTransition) await document.startViewTransition(show).updateCallbackDone
    else await show()
  } else if (first) refreshConversations()
  // The title is written alongside the answer.
  if (!titleOf(next.records)) import('./title.js').then(({ nameConversation }) => nameConversation(next.path, next.records, brain))
  await runAgent(next, brain, meta, call, undefined, undefined, trail)
}

/** The trail of the request on screen until its run takes it over, which a failure before then ends (ui/trail.js). @type {import('./trail.js').Trail | null} */
let asking = null

/** Sends a message, once a page being turned is (state.js's send waits for it); failing before its run, it gives the box back. @param {string} text @param {Parameters<typeof request>[1]} [options] */
export const send = (text, options) => request(text, options).catch((error) => { if (asking) end(asking, 'threw'); showRun(); throw error })

/** What / and @ named in a message, told just before it (D199). @param {string} text @returns {Promise<Envelope[]>} */
const mentioned = async (text) => (/(?:^|\s)[/@]\S/u.test(text) ? import('./complete.js').then((module) => module.pointed(text)).catch((error) => (console.warn(error), [])) : [])

/**
 * Sends a request in a task of its own, out of sight (D147), the page, the box and its files as they are: a routine's run
 * that fell due or a file set off (D317, D583). The task starts on its project's folder, never one chosen on screen, and without the
 * box's modes. @param {string} text @param {{ notes?: Envelope[], call?: { name: string, args: Record<string, unknown> }, files?: import('./state.js').Attachment[], brain?: BrainConfig | 'auto' }} [options] as send()'s
 */
export async function sendAside(text, { notes = [], call, files = [], brain: chosen } = {}) {
  const picked = await pickBrain(text, [], 0, chosen)
  if (!picked) return notify(t('auto.noPrivate'), { alert: true })
  const created = await createConversation(app.fs, { projectDir: app.projectDir, by: app.deviceId })
  await fire(contributions().hooks, 'task.start', { task: created.path, id: created.id, aside: true }, () => {})
  const task = { id: created.id, path: created.path, records: /** @type {Envelope[]} */ ([]) }
  task.records = await prepare(text, picked.brain, task, [...notes, ...await mentioned(text)], files)
  await keepRecords(task.path, task.records)
  refreshConversations()
  for (const file of linkedFiles(task.records)) fire(contributions().hooks, 'file.add', { task: task.path, file, routine: routineOf(task.records)?.routine }, () => {})
  import('./title.js').then(({ nameConversation }) => nameConversation(task.path, task.records, picked.brain))
  await runAgent(task, picked.brain, picked.meta, call)
}

/** Run the agent on the current conversation, up to its last user message. @param {string} [text] its words, for Auto */
export async function retry(text = '') {
  const current = app.current.value
  if (!current || app.busy.value) return
  const picked = await pickBrain(text, current.records)
  if (picked) await runAgent(current, picked.brain, picked.meta)
}

/**
 * Records leave for good once the hooks on `remove` let them (D412): a task's, all of them as it or its project goes, those asking
 * a request again leaves out (D188), or those a Sync round takes; or a profile, whose tasks this one can't read. A hook may keep them first, or refuse,
 * which a toast says; `act` removes them, and only then does `record` tell whoever follows the records.
 * @param {Parameters<typeof removal>[1]} removals @param {() => Promise<unknown>} act @returns {Promise<boolean>} whether they went
 */
export async function removing(removals, act) {
  const refuse = await removal(contributions().hooks, removals, act, async (task) => (await loadConversation(app.fs, task).catch(() => null))?.records ?? [])
  if (refuse) notify(refuse, { alert: true })
  return !refuse
}

/** An answer asked again (D712). */
const askedAgain = () => updateSettings({ retried: (effective.peek().settings.retried ?? 0) + 1 })

/**
 * Goes back to a request: what came after it is gone from the conversation, but its title and pin, and the
 * request is answered again (D188); edited, it is asked now in its new words (D312).
 * @param {number} upTo how many records lead up to its end @param {string} [text] its new words
 */
export async function rewind(upTo, text) {
  // An answer being written to a later request stops, and ends, before anything is left out.
  const path = app.current.value?.path
  stop()
  await new Promise((resolve) => { const done = effect(() => { if (!app.running.value.includes(path ?? '')) queueMicrotask(() => resolve(done())) }) })
  const current = app.current.value
  if (!current || current.path !== path || app.busy.value) return
  void askedAgain()
  // Edited, its words go too, with its files, which come just before them (a request before ends with its own words),
  // and so does its note of what / and @ named (D199), unless the new words name all it did.
  const from = text === undefined ? upTo : current.records.slice(0, upTo - 1).findLastIndex(({ update }) => update?.sessionUpdate !== 'user_message_chunk' || update.content.type !== 'resource_link') + 1
  const start = current.records.slice(0, from).findLastIndex((record) => record.update && record.update.sessionUpdate !== '_system_note') + 1
  const told = current.records.slice(start, from).find(({ update }) => update?.sessionUpdate === '_system_note' && update.data.kind === 'mentions')
  const words = /** @type {{ data: Extract<import('../core/types.js').SystemNoteData, { kind: 'mentions' }> } | undefined} */ (told?.update)?.data.words ?? []
  const kept = text === undefined || !told || (await import('./mentions.js')).holds(text, words).length === words.length
  const records = [...current.records.slice(0, from).filter((record) => kept || record !== told),
    ...current.records.slice(upTo).filter((record) => record.meta?.title || typeof record.meta?.pinned === 'boolean')]
  const left = current.records.filter((record) => !records.includes(record))
  if (!(await removing([{ task: current.path, records: left }], () => rewriteRecords(app.fs, current.path, records)))) return
  const named = text && /(?:^|\s)[/@]\S/u.test(text) ? await import('./complete.js').then((module) => module.pointed(text, kept ? words : [])) : []
  const added = text === undefined ? [] : [...named, ...userRecords(text, linkedFiles(current.records.slice(from, upTo)), app.deviceId)]
  await keepRecords(current.path, added)
  app.current.value = { ...current, records: [...records, ...added] }
  await retry(text)
}

/**
 * Duplicates the conversation up to the end of a request into a new one, which answers it; the
 * conversation stays as it is (D230). @param {number} upTo how many records lead up to its end
 */
export async function fork(upTo) {
  const current = app.current.value
  if (!current) return
  // What led up to the request keeps its times, and its title, which may have come after it; the request is asked now.
  const from = current.records.slice(0, upTo - 1).findLastIndex(({ update }) => update?.sessionUpdate !== 'user_message_chunk' || update.content.type !== 'resource_link') + 1
  const at = new Date().toISOString()
  const records = [...current.records.slice(0, from), ...current.records.slice(upTo).filter((record) => record.meta?.title),
    ...current.records.slice(from, upTo).map((record) => ({ ...record, at }))]
  const created = await createConversation(app.fs, { projectDir: app.projectDir, by: app.deviceId })
  await keepRecords(created.path, records)
  // What it keeps from the one it comes from, like its folder (D149).
  await fire(contributions().hooks, 'task.start', { task: created.path, id: created.id, from: current }, () => {})
  await turnPage(() => openConversation(created.path))
  refreshConversations()
  const picked = await pickBrain('', records)
  if (!picked) return
  if (!titleOf(records)) import('./title.js').then(({ nameConversation }) => nameConversation(created.path, records, picked.brain))
  await runAgent({ id: created.id, path: created.path, records }, picked.brain, picked.meta)
}

// ─── Steering (D365) ─────────────────────────────────────────────────────────

/** The answers being written, by their conversation's path, for what the user sends meanwhile. @type {Map<string, Run>} */
const working = new Map()

/** Shows a run's waiting steers under its live answer, when it is on screen. @param {Run} run */
const showSteers = (run) => app.current.peek()?.path === run.path && (app.live.value = { turn: run.turn, steers: run.steers })

/** What the user sends while the task on screen works steers it: its brain reads it before the next step; until then it waits under the live answer. Sent before the run begins, it stays in the box; after it ends, it is the next request. @param {string} text */
export function steer(text) {
  const run = working.get(app.current.peek()?.path ?? '')
  if (!run) return void (app.busy.peek() ? (app.draft.value = text) : send(text))
  run.steers = [...run.steers ?? [], text]
  showSteers(run)
}

/** A steer taken back to the box before it was read. @param {number} i */
export function takeBack(i) {
  const run = working.get(app.current.peek()?.path ?? '')
  const text = run?.steers?.[i]
  if (!run || !text) return
  run.steers = run.steers?.filter((_, j) => j !== i)
  app.draft.value = [app.draft.peek().trim(), text].filter(Boolean).join('\n\n')
  showSteers(run)
}

/** Steers not read yet go back to the box. @param {string[]} texts */
const backToBox = (texts) => { app.draft.value = [app.draft.peek().trim(), ...texts].filter(Boolean).join('\n\n') }

// A reload puts what the task on screen hasn't read back in the box, whose words the tab keeps (ui/router.js).
addEventListener('pagehide', (event) => {
  const steers = working.get(app.current.peek()?.path ?? '')?.steers
  if (!event.persisted && steers?.length) backToBox(steers)
})

/**
 * Goes on with the task on screen where it stopped between steps, at its limit or when its page closed (D364): the next
 * block of steps, on the turn's own brain, whose thinking replays to the model that wrote it.
 */
export async function keepGoing() {
  const current = app.current.value
  if (!current || app.busy.value) return
  const step = foldTurns(current.records).at(-1)?.steps.at(-1)
  const { provider, model, auto, effort, included } = step?.tools.findLast((tool) => tool.kind === 'think' && !tool.name && !tool._meta?.parent && !tool._meta?.compact)?.rawInput ?? {}
  const own = brainsHere.value.find((brain) => brain.provider === provider && !brain.included === !included && (cloudAllowed() || isLocal(brain)))
  const picked = own ? { brain: { ...own, model }, meta: { auto, effort } } : await pickBrain('', current.records)
  if (step && picked) await runAgent(current, picked.brain, picked.meta, undefined, step.index)
}

// ─── Answer now (D414) ───────────────────────────────────────────────────────

/** What tells the brain answering each task to answer now while it thinks, by the task's path. @type {Map<string, { now?: () => void }>} */
const hurries = new Map()

/** Tells the brain answering the task on screen to answer now, from what it thought so far. */
export const answerNow = () => hurries.get(app.current.peek()?.path ?? '')?.now?.()

/** The first time a brain is told to answer now, the user hears that how much each brain thinks can be set, unless policy keeps the brains. */
async function hurried() {
  const { settings, locked } = effective.value
  if (settings.hurried) return
  await updateSettings({ hurried: true })
  if (!locked.has('brains')) notify(t('thinking.found'), { label: t('settings.title'), run: () => import('./dialogs.js').then((dialogs) => dialogs.openSettings('brains')) })
}

/**
 * What the loop says moves the trail on: a request to a brain, its first event, a wait before asking again, a call.
 * @param {import('./trail.js').Trail} trail @param {import('../core/types.js').AcpUpdate} update @param {BrainConfig} brain
 */
function staged(trail, update, brain) {
  const at = trail.stages.at(-1)?.id
  if (update.sessionUpdate === 'tool_call' && update.status === 'in_progress') mark(trail, update.name ? 'call' : 'ask', update.name ? { kind: update.kind } : { brain: brain.provider })
  else if (update.sessionUpdate === 'tool_call_update' && typeof update._meta?.retrying === 'boolean') mark(trail, update._meta.retrying ? 'retry' : 'ask', { brain: brain.provider })
  else if (/^agent_(message|thought)_chunk$/.test(update.sessionUpdate) && (at === 'ask' || at === 'retry' || at === 'hook')) mark(trail, 'write', { brain: brain.provider })
}

/**
 * Answers a conversation up to its last user message, on screen or not (D147). @param {{ id: string, path: string, records: Envelope[] }} conversation
 * @param {BrainConfig} brain @param {Why} [meta] why Auto chose it @param {{ name: string, args: Record<string, unknown> }} [call] the one call the turn is (D218)
 * @param {number} [after] the step it goes on after, with a block of steps more (Keep going, D364)
 * @param {Envelope[]} [held] a look's records, which the conversation has once its answer says something, a letter or a figure, or
 *   calls a tool (D645): a look that says nothing is never written nor shown, and the next request reads what it would have read without it
 * @param {import('./trail.js').Trail} [trail] where the request is, from when it was sent (ui/trail.js)
 * @returns {Promise<boolean | void>} false for such a look
 */
async function runAgent(conversation, brain, meta, call, after, held, trail = begin(conversation.path)) {
  if (asking === trail) asking = null
  /** @type {Run} */
  const run = { ...conversation, brain, turn: { user: null, notes: [], steps: [], at: new Date().toISOString() }, settled: [], controller: new AbortController(), ...(held && { held }) }
  const { path, records: sent } = run
  /** @type {Envelope[]} everything the run kept, steers' work included */
  const all = []
  const shown = () => app.current.peek()?.path === path
  let frame = 0
  const repaint = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      if (shown() && !run.held) app.live.value = { turn: run.turn, steers: run.steers }
      else stirred.value++
    })
  }
  let written = Promise.resolve()
  /** A look's answer so far; its follow-ups say nothing of what it saw. */
  let told = ''
  const said = () => {
    const look = /** @type {Envelope[]} */ (run.held)
    delete run.held
    written = keepRecords(path, look)
    const latest = app.current.peek()
    if (latest?.path === path) app.current.value = { ...latest, records: [...latest.records, ...look] }
    beginRun(run)
  }

  let [stopped, failed] = [false, false]
  const hurry = /** @type {{ now?: () => void }} */ ({})
  hurries.set(path, hurry)
  working.set(path, run)
  beginRun(run)
  try {
    // The loop and the brains' adapters load with the first message, not with the first screen.
    const [{ runTurn }, { elsewhere }] = await Promise.all([import('../core/loop.js'), import('./elsewhere.js'), inTime(app.ready)])
    const careful = elsewhere(async (task) => (await loadConversation(app.fs, task).catch(() => null))?.records, () => app.policy.rules, () => useStrings('approvals').then(() => t('approvals.elsewhere')))
    const frozen = frozenPrompt(sent)
    // A turn the page closed on while it waited for the user goes on from there, asking again (D212); one that is a single call starts on it.
    const one = call && { id: `call-${Date.now().toString(36)}`, ...call }
    // What the brain reads of a task worked on together: others' words quoted, their activity left out (caps/together, D734).
    const viewed = slots('view').reduce((records, part) => part.records(records, path), sent)
    const resume = one ? { step: 0, calls: [one] } : after === undefined ? unanswered(viewed) : { step: after, calls: [] }
    if (linkedFiles(sent).length) mark(trail, 'read')
    const messages = toChatMessages(viewed, await documents(sent, brain), resume)
    // The device's brain answers its steps itself, through its turn.step hook.
    if (brain.api === 'device') await unlock('brain-local')
    // What the brain last read and wrote says how full its window is, unless a summary came since. Compaction comes in once
    // the conversation passes half of it (D359), as a request counted it or Jean estimates it, with what each call brings in.
    const window = await contextTokens(brain)
    const before = sent.findLast(({ update }) => update?.sessionUpdate === 'compaction_update' || (update?.sessionUpdate === 'tool_call' && !update.name && !update._meta?.parent && update.rawOutput?.usage))?.update
    const usage = before?.sessionUpdate === 'tool_call' ? before.rawOutput.usage : undefined
    const counted = (/** @type {import('../core/types.js').Usage | undefined} */ used) => (used?.inputTokens ?? 0) + (used?.outputTokens ?? 0)
    let size = 0
    // So does a task holding pictures, which it sums up past as many as providers take in a request (D645).
    const grown = (/** @type {number} */ now) => ((size = now) > (SERVERS.includes(brain.provider) ? 4096 : window) / 2 || linkedFiles(sent).some(isPicture)) && unlock('compact')
    await grown(Math.max(estimateMessages([frozen?.system, messages]), counted(usage)))
    mark(trail, 'key', { brain: brain.provider })
    const apiKey = (await getSecret(app.fs, brain.id)) ?? undefined
    asked.set(path, Date.now())
    const { settings } = effective.value
    const ended = await runTurn({
      brain,
      apiKey,
      system: frozen?.system ?? '',
      history: resume ? messages : messages.slice(0, messages.findLastIndex((message) => message.role === 'user') + 1),
      resume,
      // Every tool can be called from a script; the brain sees the declared ones (D47).
      tools: () => contributions().tools,
      declared: frozen?.state.tools ?? [],
      label: brainLabel(brain),
      meta,
      effort: meta?.effort,
      hurry,
      firstSource: nextSource(sent),
      maxSteps: one ? 1 : (after ?? -1) + 1 + (frozen?.state.sections?.folder ? FOLDER_STEPS : STEPS),
      window,
      usage,
      signal: run.controller.signal,
      // The organisation's guards and the person's (D295), then the capabilities' hooks, with the task and the kinds of
      // note its turn came with (a brief of what's new since last time only reads).
      hooks: () => watched([...guardHooks(app.policy.guards ?? [], 'policy', yes), ...guardHooks(app.settings.value.guards ?? [], 'user', yes), careful, ...contributions().hooks], trail),
      about: { task: path, notes: foldTurns(sent).at(-1)?.notes.map((note) => note.data.kind) ?? [] },
      rule: (kind, reserved) => resolveRule(kind, { user: settings.rules, policy: app.policy.rules, reserved }),
      askPermission: (request) => approve(request.toolCall, path),
      onUpdate: (update, step) => {
        staged(trail, update, brain)
        if (run.held && update.sessionUpdate === 'agent_message_chunk') told += update.content.text
        if (run.held && ((update.sessionUpdate === 'tool_call' && update.name) || /[\p{L}\p{N}]/u.test(splitSuggestions(told).text))) said()
        if (update.sessionUpdate === 'agent_message_chunk' && shown() && !run.held) setPresence('answering')
        if (update.sessionUpdate === 'tool_call_update' && update._meta?.hurried) hurried()
        if (update.sessionUpdate === 'tool_call_update' && update.status === 'completed' && !update._meta?.parent) grown(update.rawOutput?.usage ? counted(update.rawOutput.usage) : size + estimateMessages(update.rawOutput))
        applyUpdate(run.turn, update, step)
        repaint()
      },
      persist: async (records) => {
        if (run.held) return
        for (const { update: u } of records) if (u?.sessionUpdate === 'tool_call' && (others(u._meta?.read) || u._meta?.sources?.some((source) => others(source.url)))) u._meta = { ...u._meta, others: true }
        await written
        all.push(...records)
        await keepRecords(path, records)
        if (!records.some(({ update }) => update?.sessionUpdate === 'user_message_chunk')) return void run.settled.push(...records)
        // A steer read: what came before it is the conversation's now, and the live answer starts again under it (D365).
        const before = [...run.settled, ...records]
        ;[run.records, run.settled, run.turn] = [[...run.records, ...before], [], { user: null, notes: [], steps: [], at: new Date().toISOString() }]
        const latest = app.current.peek()
        if (latest?.path !== path) return
        app.current.value = { ...latest, records: [...latest.records, ...before] }
        showSteers(run)
      },
      // What the user sent meanwhile, read before the next step as one message of theirs, never before anything of the answer,
      // where it would join the request's words (D365).
      steer: () => {
        const texts = all.length ? run.steers ?? [] : []
        if (!texts.length) return []
        run.steers = []
        return [envelope(app.deviceId, { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: texts.join('\n\n') }, _meta: { steer: true } })]
      },
    })
    stopped = ended.stopReason === 'max_steps'
    // What the one call gave for the user to read is the answer.
    const gave = one && all.findLast(({ update }) => update?.sessionUpdate === 'tool_call' && update.toolCallId === one.id)?.update
    const text = gave?.sessionUpdate === 'tool_call' && gave.status === 'completed' ? String(gave._meta?.answer ?? '').trim() : ''
    if (text) {
      const answer = envelope('jean', { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } }, 0)
      run.settled.push(answer)
      all.push(answer)
      await keepRecords(path, [answer])
    }
    if (shown() && !run.held) setPresence('done')
  } catch (error) {
    failed = true
    if (shown() && !run.held) {
      setPresence('idle')
      if (/** @type {{ code?: string } | null | undefined} */ (error)?.code !== 'aborted') showError(error)
      else notify(t('activity.unfinished'), { quiet: true })
    }
  } finally {
    end(trail, failed ? 'failed' : run.controller.signal.aborted ? 'stopped' : stopped ? 'paused' : 'answered')
    cancelAnimationFrame(frame)
    working.delete(path)
    hurries.delete(path)
    endRun(run)
    // A look that said nothing, or failed before it did, leaves the room as it was; what the user typed meanwhile is their next request.
    if (run.held) {
      if (shown()) [app.busy.value, app.live.value] = [false, null]
      if (run.steers?.length && shown()) send(run.steers.join('\n\n'))
      return false
    }
    // What was kept meanwhile, like the title, stays.
    const latest = app.current.peek()
    const records = [...(latest?.path === path ? latest.records : run.records), ...run.settled]
    if (shown()) {
      app.current.value = { ...conversation, records }
      app.busy.value = false
      app.live.value = null
    }
    const answer = lastAnswer(all)
    // An answer that came while the user was elsewhere waits for them, unread (D288), as does a task paused at its limit (D364); not one stopped, or deleted.
    if ((answer || stopped) && !shown() && !run.controller.signal.aborted) await (await import('./title.js')).markConversation(path, { unread: true }, 'jean')
    else await refreshConversations()
    setTimeout(() => app.presence.value === 'done' && setPresence('idle'), 1800)
    const at = foldTurns(records).at(-1)?.at
    if (answer && at) suggestActions(at, answer, records, conversation)
    if (at) fire(contributions().hooks, 'turn.end', { task: path, at, answer: answer ?? '', records, aborted: run.controller.signal.aborted, stopped,
      made: filesMade(callsIn(all)), routine: routineOf(records)?.routine,
      cites: Boolean(answer && /\[\d+(?:,\s*\d+)*(?:\]|:|,\s*p\.)/.test(answer) && nextSource(records) > 1) }, cited)
    // What the user sent as the last step answered is the next request, on screen or not; stopped or failed, it goes back to the box (D365).
    const left = run.steers ?? []
    if (left.length && (run.controller.signal.aborted || failed)) { if (shown()) backToBox(left) }
    else if (left.length && shown()) send(left.join('\n\n'))
    else if (left.length) {
      const added = await prepare(left.join('\n\n'), brain, { ...conversation, records }, [], [])
      await keepRecords(path, added)
      runAgent({ ...conversation, records: [...records, ...added] }, brain, meta)
    }
  }
}

/**
 * An answer that cites its sources: until Double-check is here to check it (its turn.end hook), citations
 * in regular use offer it (counted, an event with no language, D6). @param {{ cites: boolean }} turn
 */
async function cited({ cites }) {
  const count = effective.value.settings.cited ?? 0
  if (cites && count < CITED) await updateSettings({ cited: count + 1 })
}

/**
 * Follow-ups from the catalogue, picked by the reflexes when they're on.
 * @param {string} at @param {string} answer @param {Envelope[]} records
 * @param {{ id: string, path: string }} conversation the one answered, which may no longer be on screen
 */
async function suggestActions(at, answer, records, conversation) {
  const ids = await (await import('./discovery.js')).followUps(answer, records, conversation)
  if (ids.length) app.actions.value = { ...app.actions.value, [at]: ids }
}

// Escape stops the answer on screen, as Stop does, unless something else takes it first: a dialog, a menu,
// the box's / and @ menu, a pane with the keyboard, or a field of its own, as a request being edited (D315).
document.addEventListener('keydown', (event) => {
  const at = /** @type {Element} */ (event.target)
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !app.busy.peek() || at.closest('.pane')
    || (at.matches(':read-write') && at.id !== 'prompt') || document.querySelector('dialog:modal, [popover]:not([popover=manual]):popover-open')) return
  event.preventDefault()
  stop()
})

// ─── Cache warming (D49) ─────────────────────────────────────────────────────

/** When a brain was last asked, by conversation ('' before one exists): one answered out of sight (D147) keeps only its own cache warm. */
const asked = new Map()

/**
 * Called when the user starts typing or a file is ready: if the provider's cache has
 * probably expired, write it now with the prefix the next message will share. Not under
 * data-loss checks, which see each turn's requests and not this one (D674).
 */
export async function warm() {
  const brain = activeBrain.value
  const current = app.current.value
  if (brain?.api !== 'anthropic' || app.busy.value || app.policy.dlp) return
  const records = current?.records ?? []
  const lastActivity = Math.max(asked.get(current?.path ?? '') ?? 0, Date.parse(records.at(-1)?.at ?? '') || 0)
  if (Date.now() - lastActivity < CACHE_TTL_MS - 30_000) return
  if (!records.length && !app.attachments.value.some((item) => item.status === 'ready')) return
  asked.set(current?.path ?? '', Date.now())
  try {
    const all = [...records, ...await prepare('', brain, current)]
    const frozen = frozenPrompt(all)
    const declared = frozen?.state.tools ?? []
    const tools = contributions().tools.filter((tool) => declared.includes(tool.spec.name)).map((tool) => tool.spec)
    const messages = toChatMessages(all, await documents(all, brain))
    const [{ warmCache }, { EFFORTS }] = await Promise.all([import('../core/llm.js'), import('./auto.js')])
    // How much it thinks is part of what the cache holds: the brain's own setting, or as much as Auto asked so far (D414).
    const effort = brain.effort ?? EFFORTS[effortLevel(records, EFFORTS)]
    await warmCache({ brain, apiKey: (await getSecret(app.fs, brain.id)) ?? undefined, system: frozen?.system, messages, tools, effort })
  } catch (error) {
    console.debug('Cache warm-up skipped', error)
  }
}
