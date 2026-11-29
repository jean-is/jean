// SPDX-License-Identifier: MIT
// Documents (D473, D474, D485), Docs for short: a document is a Markdown file of the project's, `documents/<ulid>-<slug>.md`,
// named once and never renamed, its name, author and times in its front matter. Jean's brain makes one with
// `document`, and it opens in a pane beside the conversation, in its editor (./editor.js), in Jean's own
// document, ProseMirror and the editor's modules loaded with the first one. Each change is written through
// core/fs.js a moment later; what the person selects in it, or did with Jean's suggestions, the brain reads
// with the next message, with the document as it is now when it changed. The brain changes it with `suggest`,
// its whole new text and a few words for each change, which the person accepts or rejects (D505). From any task, @ in
// the box lists the project's documents (ui/complete.js, D488), and the brain knows them from its <documents>
// section; one it changes unseen opens first, unchanged, its text the brain's to read. A document goes by its title, its first
// line, wherever it is named, the name its file was made under only until it has one; its pane's head says it once the title is scrolled past,
// and how it is saved.
import { effect, signal } from '@preact/signals-core'
import { html, nothing } from 'lit-html'
import { register, slots } from '../../ui/caps.js'
import { app, conversationOf } from '../../ui/state.js'
import { icons } from '../../ui/menu-icons.js'
import { page, prose, reread } from '../../ui/creations.js'
import { styleSheet } from '../../ui/sheet.js'
import { noteRecord, isPicture } from '../../core/events.js'
import { taskFiles, picturesPlaced } from '../../core/files.js'
import { parseFrontMatter, stringifyFrontMatter, slug } from '../../core/settings.js'
import { ulid } from '../../core/ulid.js'
import { t, useStrings } from '../../core/i18n.js'
import '../made/paper.js'
import { kitSlot } from '../slides/kit-slot.js'
/** @import { Editor, Kept } from './types.js' */

await Promise.all([useStrings('documents'), ...['prosemirror/prosemirror', 'prosemirror/tables', 'prosemirror/gapcursor'].map((name) => styleSheet(new URL(`../../vendor/${name}.css`, import.meta.url))),
  styleSheet(new URL('editor.css', import.meta.url)), styleSheet(new URL('../interactive/interactive.css', import.meta.url))])

/** How many of the project's documents the brain's <documents> names. */
const LISTED = 20
/** A brain's Markdown with the pictures it names as files of its task, one the user shared or one made, where the editor draws them. @param {string} markdown @param {AbortSignal} [signal] */
const placed = (markdown, signal) => ((conversation) => picturesPlaced(markdown, taskFiles(conversation?.records ?? [], conversation?.turn?.steps).filter(isPicture)))(conversationOf(signal))

/** The documents on show, each in its editor, by its place: each in a pane beside the task (D635), each of which the brain hears of. @type {Map<string, Editor>} */
const open = new Map()
/** The one opened last. @type {Editor | null} */
export let shown = null

/** A document's name: its title, else the one the brain made it under. @param {{ data: Record<string, unknown>, body: string }} read */
const nameOf = ({ data, body }) => String(/^# +(.*\S)/.exec(body)?.[1] ?? data.name ?? t('documents.untitled'))
/**
 * What each open document says of itself outside its page: in its pane's head, its title as it is typed, whether it is scrolled past, how its last write went;
 * in the box, where the person is in it, the words they selected or else the heading the caret is under (`place`, as the brain is told).
 * @typedef {{ title?: string, past?: boolean, saved?: string, picked?: string, here?: string, place?: string }} Said
 */
const heads = signal(/** @type {Record<string, Said>} */ ({}))
/** A passage or a place asked about from a document that then made way for the box, where it covers the conversation: told with that task's next message, as a file's is (D690). @type {{ text: string, uri: string, task?: string } | null} */
let pointed = null
/** @param {string} path @param {Said | null} what none once it closes */
const says = (path, what) => { const { [path]: was, ...rest } = heads.peek(); heads.value = what ? { ...rest, [path]: { ...was, ...what } } : rest }
/** Where Jean's changes left to decide wait (D505). @param {string} path */
const waiting = (path) => path.replace(/^documents\//, 'documents/.suggested/').replace(/\.md$/, '.json')

/**
 * A document's editor, for a pane beside the task (ui/preview.js, D635), as many as there are: its box, which reads the file, let go with the view.
 * @param {{ uri: string }} file @param {(() => void)[]} holds
 */
export async function editor(file, holds) {
  const path = file.uri
  // Its project's, where it is saved as it goes, whichever the room is by then.
  const project = app.projectDir, saved = await app.fs.read(`${project}/${path}`), now = new Date().toISOString()
  let unwritten = saved === null
  // One the user made from Creations isn't written until they write in it, or accept what Jean suggests.
  const { data: head, body } = unwritten ? { data: { format: 1, author: 'user', created: now, changed: now }, body: '' } : parseFrontMatter(saved ?? '')
  const box = Object.assign(document.createElement('div'), { className: 'document' })
  const { create } = await import('./editor.js')
  const one = /** @type {Editor} */ ({ path, name: nameOf({ data: head, body }), head, body, context: '' })
  const side = `${project}/${waiting(path)}`
  let held = null
  try { held = JSON.parse((await app.fs.read(side)) ?? 'null') } catch {}
  one.editor = create(box, {
    name: one.name, path, markdown: body, pictures: String(head.pictures ?? ''),
    write: async (text, pictures) => {
      const { pictures: _, ...rest } = one.head
      one.body = text
      one.name = nameOf({ data: one.head, body: text })
      one.head = { ...rest, changed: new Date().toISOString(), ...(pictures && { pictures }) }, says(path, { title: one.name })
      await app.fs.write(`${project}/${path}`, stringifyFrontMatter(one.head, text))
      if (unwritten) (unwritten = false), reread()
    },
    // A picture pasted, kept in the project as the box keeps one (caps/files), its place from the document's folder.
    keep: async (file) => {
      const [{ fitPicture }, { addFile }] = await Promise.all([import('../files/pictures.js'), import('../../core/files.js')]), fit = await fitPicture(file)
      return fit && `../${(await addFile(app.fs, { projectDir: project, ...fit, pages: [''], by: app.deviceId })).uri}`
    },
    tell: (context) => { one.context = context }, say: (what) => says(path, what),
    asking: () => { if (document.documentElement.dataset.dock === 'over') (pointed = { text: one.context || heads.peek()[path]?.place || '', uri: path, task: app.current.peek()?.path }), import('../../ui/preview.js').then(({ unshow }) => unshow(path)) },
    held,
    hold: (left) => (left ? app.fs.write(side, JSON.stringify({ format: 1, author: 'jean', changed: new Date().toISOString(), ...left }))
      : app.fs.exists(side).then((there) => (there ? app.fs.remove(side) : undefined))),
  })
  open.set(path, (shown = one)), says(path, { title: one.name, saved: unwritten ? '' : 'saved' })
  // What other capabilities add to its editor: each one's caret where it is worked on together (caps/together).
  const adding = effect(() => { for (const slot of slots('editor')) slot.add(one.editor.view, `${project}/${path}`) })
  // Its file changed elsewhere, by Sync or in another tab: what changed comes in where it is, its front matter too; taken away, it stays open.
  const unwatch = app.fs.watch?.(async (changed) => {
    const now = changed === `${project}/${path}` ? await app.fs.read(changed) : null
    const read = now === null ? null : parseFrontMatter(now)
    if (read && one.editor.take(read.body)) Object.assign(one, { head: read.data, name: nameOf(read) })
  }, { all: true })
  holds.push(() => {
    unwatch?.()
    adding(), says(path, null)
    one.editor.destroy()
    if (open.get(path) === one) open.delete(path)
    if (shown === one) shown = [...open.values()].at(-1) ?? null
  })
  return box
}

/** The document at a place in the project, on show already or opened beside the task, once its editor has opened it. @param {string} path */
async function show(path) {
  if (open.has(path)) return /** @type {Editor} */ (open.get(path))
  ;(await import('../../ui/preview.js')).preview({ uri: path, ...((await metaOf(path)) ?? { name: `${t('documents.untitled')}.md`, title: t('documents.untitled'), mimeType: 'text/markdown' }) })
  for (let wait = 0; wait < 100 && !open.has(path); wait++) await new Promise((resolve) => setTimeout(resolve, 50))
  const one = open.get(path)
  if (!one) throw new Error('The document could not be opened.')
  return one
}

/** A document opened at the `nth` of its open tasks with a day, the caret at its end: a notice's (caps/soon/tell.js). @param {string} path @param {string} day @param {number} nth */
export const openAt = async (path, day, nth) => (await import('./mentions.js')).toTask((await show(path)).editor.view, day, nth)

/** What an address names: a document by its name, none when there is no such document. @param {string} path */
export async function metaOf(path) {
  const text = /^documents\/[^/]+\.md$/.test(path) && await app.fs.read(`${app.projectDir}/${path}`)
  return text ? ((name) => ({ name: `${name}.md`, title: name, mimeType: 'text/markdown' }))(nameOf(parseFrontMatter(text))) : null
}

/**
 * The documents a project keeps (the open one's unless named), the latest made first, with their text and how to open
 * them, read again each time as skills are: what @ offers, its creations (D497), and the brain's <documents>. @param {string} [dir] the project's
 */
export async function kept(dir = app.projectDir) {
  const paths = (await app.fs.list(`${dir}/documents`)).flatMap(({ kind, name }) => (kind === 'file' && name.endsWith('.md') ? [`documents/${name}`] : [])).sort().reverse()
  return Promise.all(paths.map(async (path) => {
    const read = parseFrontMatter((await app.fs.read(`${dir}/${path}`)) ?? ''), name = nameOf(read)
    return { path, name, changed: String(read.data.changed ?? ''), created: String(read.data.created ?? ''), pinned: read.data.pinned === true, text: read.body,
      link: /** @type {import('../../core/types.js').ResourceLink} */ ({ type: 'resource_link', uri: path, name: `${name}.md`, title: name, mimeType: 'text/markdown' }) }
  }))
}

/** The user's new document, beside the task, the caret on its title, written once they write. */
async function blank() {
  const one = await show(`documents/${ulid()}-document.md`)
  requestAnimationFrame(() => one.editor.view.focus())
}

// From the Creations page: pinned, renamed with its title line, copied or deleted, the one on show through its editor, saved at once, so that it isn't dated after what comes next.
/** @param {string} body @param {string} name */
const titled = (body, name) => (/^# /.test(body) ? body.replace(/^.*/, () => `# ${name}`) : `# ${name}\n\n${body}`)
/** @param {string} path */
const current = async (path, one = open.get(path)) => (one ? { data: one.head, body: one.editor.markdown() } : parseFrontMatter((await app.fs.read(`${app.projectDir}/${path}`)) ?? ''))
/** @param {Kept} item @param {boolean} [pinned] @param {string} [name] */
async function amend({ path }, pinned, name) {
  const read = await current(path), { pinned: was, ...data } = read.data
  const head = { ...data, ...(name && data.name !== undefined && { name }), ...(name && { changed: new Date().toISOString() }), ...((pinned ?? was) && { pinned: true }) }
  const one = open.get(path)
  if (one) { one.head = head; if (name) { one.editor.retitle(name); one.editor.flush() } }
  await app.fs.write(`${app.projectDir}/${path}`, stringifyFrontMatter(head, name ? titled(read.body, name) : read.body))
}
/** @param {Kept} item @param {string} name */
async function copy({ path }, name) {
  const read = await current(path), { pinned, ...data } = read.data, now = new Date().toISOString(), to = `documents/${ulid()}-${slug(name) || 'document'}.md`
  await app.fs.write(`${app.projectDir}/${to}`, stringifyFrontMatter({ ...data, ...(data.name !== undefined && { name }), author: 'user', created: now, changed: now }, titled(read.body, name)))
  return to
}
/** @param {Kept} item */
const remove = ({ path }) => Promise.all([path, waiting(path)].map((one) => app.fs.remove(`${app.projectDir}/${one}`)))

/**
 * The notes a message comes with for each document on show that the brain hasn't read as it is now (D635): its place,
 * what the person selected in it or did with Jean's suggestions, and its text.
 * @param {import('../../core/types.js').Envelope[]} records
 */
const notes = (records) => {
  /** What the task's last note of a kind said of a document. @param {'document' | 'place'} kind @param {string} uri */
  const said = (kind, uri, last = records.findLast(({ update }) => update?.sessionUpdate === '_system_note' && update.data.kind === kind && update.data.uri === uri)) => (last?.update?.sessionUpdate === '_system_note' ? last.update.text : '')
  const kept = pointed?.text && pointed.task === app.current.peek()?.path ? [noteRecord(pointed.text, { kind: 'passage', uri: pointed.uri })] : []
  pointed = null
  return [...kept, ...[...open.values()].flatMap((one) => {
    const text = `The document ${one.name} (${one.path}) is open beside the conversation. It reads:\n\n${one.body}${one.context ? `\n\n${one.context}` : ''}`, place = one.context || !one.body.trim() ? '' : heads.peek()[one.path]?.place
    return [...(said('document', one.path) === text ? [] : [noteRecord(text, { kind: 'document', uri: one.path })]), ...(place && said('place', one.path) !== place ? [noteRecord(place, { kind: 'place', uri: one.path })] : [])]
  })]
}
/** In the box, what a document on show will tell Jean of where the person is in it: the words they selected, else the heading the caret is under; pressed, it is told no more until they move. */
const chips = () => Object.entries(heads.value).map(([path, { picked, here }]) => (picked || here ? html`<button type="button" class="mode-chip doc-chip" aria-pressed="true" @click=${() => open.get(path)?.editor.hush()}>${picked ? icons.file : icons.pin}<span dir="auto">${picked || here}</span>${icons.close}</button>` : nothing))

/** @type {import('../../core/loop.js').Tool} */
const documentTool = {
  spec: {
    name: 'document',
    description: "Make a document the user keeps: a letter, notes, a plan… It opens beside the conversation, where the user edits it, and you change it with suggest. Write it in Markdown, in the user's language: a picture of the task by its name, ![words](name.png), another creation by [[its place|its name]].",
    parameters: { type: 'object', required: ['name', 'markdown'],
      properties: { name: { type: 'string', description: "Its name, in the user's language, without an extension" }, markdown: { type: 'string', description: 'What it says' } } },
  },
  kind: 'edit',
  title: (args) => `Document ${args?.name ?? ''}`,
  run: async (args, ctx) => {
    const name = String(args?.name ?? '').trim().replace(/\.md$/i, '') || 'Document'
    const path = `documents/${ulid()}-${slug(name) || 'document'}.md`
    const now = new Date().toISOString()
    // Its first line is its title: the brain's, else its name.
    const markdown = placed(String(args?.markdown ?? '').trim(), ctx.signal), body = /^# /.test(markdown) ? markdown : titled(markdown, name).trim()
    const text = stringifyFrontMatter({ format: 1, name, author: 'jean', created: now, changed: now }, `${body}\n`)
    await app.fs.write(`${app.projectDir}/${path}`, text)
    ctx.meta.files = [{ uri: path, name: `${name}.md`, mimeType: 'text/markdown', size: new TextEncoder().encode(text).length }]
    if (conversationOf(ctx.signal)?.path === app.current.peek()?.path) await show(path).catch(() => {})
    return `Made ${name}, at ${path}, open beside the conversation. Change it with suggest.`
  },
}

/** @type {import('../../core/loop.js').Tool} */
const suggestTool = {
  spec: {
    name: 'suggest',
    description: 'Change a document the user keeps: give its whole text as it is now, with your changes, and what each change does. Each change shows in the document for the user to accept or reject.',
    parameters: { type: 'object', required: ['document', 'markdown'],
      properties: { document: { type: 'string', description: 'Its place, as document gave it' }, markdown: { type: 'string', description: 'Its whole new text, in Markdown' },
        notes: { type: 'array', items: { type: 'string' }, description: "What you did, in a few words in the user's language, for each block you change, add or take away, in order" } } },
  },
  kind: 'edit',
  title: (args) => `Suggest changes to ${args?.document ?? ''}`,
  locations: (args) => [{ path: String(args?.document ?? '') }],
  run: async (args, ctx) => {
    const path = String(args?.document ?? '')
    if (!/^documents\/[^/]+\.md$/.test(path) || (!open.has(path) && !(await app.fs.exists(`${app.projectDir}/${path}`)))) throw new Error(`There is no document ${path}: make one with document.`)
    if (conversationOf(ctx.signal)?.path !== app.current.peek()?.path) return 'The user is in another task: suggest the changes once they are back in this one.'
    // One that wasn't on show opens as it is, which the brain reads before it changes it (D488).
    if (!open.has(path)) return show(path).then((one) => `${one.name} is open beside the conversation now, unchanged. It reads:\n\n${one.body}\n\nSuggest your changes to this text.`)
    return (await show(path)).editor.suggest(placed(String(args?.markdown ?? ''), ctx.signal), Array.isArray(args?.notes) ? args.notes.map(String) : [])
  },
}

register({
  id: 'documents',
  tools: [documentTool, suggestTool],
  lines: [
    { name: 'document', line: 'make a document the user keeps and edits beside the conversation' },
    { name: 'suggest', line: 'change a document, each change for the user to accept or reject' },
  ],
  rules: ['Writing the user will go on changing is a document; change it with suggest.'],
  // The project's documents, the latest made first, by name and place (D488): a change to them reaches a task as a note.
  sections: async () => {
    const all = (await kept()).map(({ path, name }) => `- ${name}: ${path}`)
    return all.length ? { documents: ['suggest with one that is not open beside the conversation opens it there, unchanged, and gives you its text.', ...all.slice(0, LISTED),
      ...(all.length > LISTED ? [`- and ${all.length - LISTED} older ones`] : [])].join('\n') } : {}
  },
  // Its pane's head: its title as it is typed, the pane's name too, shown once it is scrolled past; then whether it is saved, in a status there before its words, none in a private window, which keeps nothing.
  slots: { modes: { at: 9, draw: chips, notes }, head: { at: 3, draw: () => null, title: (/** @type {{ uri: string }} */ file) => heads.value[file.uri]?.title, named: (/** @type {{ uri: string }} */ file, /** @type {unknown} */ _renamed, one = heads.value[file.uri]) => one && html`<span dir="auto" class=${one.past ? '' : 'visually-hidden'}>${one.title}</span>`,
    said: (/** @type {{ uri: string }} */ file, one = heads.value[file.uri]) => one && html`<span class="pane-said" role="status">${/^sav/.test(one.saved ?? '') && !app.ephemeral.value ? t(`documents.${one.saved}`) : ''}</span>` }, look: kitSlot, out: { at: 1, draw: () => null, of: (/** @type {{ uri: string }} */ { uri }) => /^documents\//.test(uri), load: async () => { const { documentWays } = await import('../made/ways.js'); return { ways: (/** @type {{ uri: string, name: string, title: string }} */ file, /** @type {Element} */ pane) => ((one) => (one ? documentWays(file, one, pane) : null))(open.get(file.uri)) } } }, creations: { id: 'documents', at: 1, draw: () => icons.file, kept, mention: 'document', preview: (/** @type {{ text: string }} */ item) => prose(item.text),
    make: blank, pin: amend, rename: (/** @type {Kept} */ item, /** @type {string} */ name) => amend(item, undefined, name), copy, remove }, main: page },
})
