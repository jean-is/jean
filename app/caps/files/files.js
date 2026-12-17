// SPDX-License-Identifier: MIT
// Files: the user drops, pastes or picks files, or captures their screen; Jean extracts their
// text, keeps the original in the project's library, and the next message links to them.
// Pictures have no text, nor do scans: brains that can see are shown them. Adds `read`, for
// pages that didn't fit in the message, and `search_files`; both reach every file of the project (D24), and its documents and collections;
// and `brand_look`, a design system proposed from the person's logo, brand guide or screenshot (D740), waiting for them on its page.
import { effect } from '@preact/signals-core'
import { register, loaded, unlock, isDenied } from '../../ui/caps.js'
import { app, effective, currentFiles, conversationOf, warm, notify } from '../../ui/state.js'
import { proposedPath } from '../../ui/kit.js'
import { rememberText } from '../../ui/send.js'
import { library } from '../../ui/complete.js'
import { all } from '../../ui/creations.js'
import { searchTool } from './search.js'
import { addFile, readTool, fileText, splitPages, fileNamed } from '../../core/files.js'
import { callsIn, isPicture, latestOf, noteRecord } from '../../core/events.js'
import { readZip } from '../../core/zip.js'
import { extractPages, paginate, results } from './extract.js'
import { fitPicture } from './pictures.js'
import { t, useStrings } from '../../core/i18n.js'

const MAX_BYTES = 100 * 1024 * 1024

/**
 * The conversation's files as they are now: a workbook the user changed in its pane, as its copy (D229); with `made`, also the latest of
 * each name that write and edit made, which the project's files, as Files last listed them, may not hold yet (D119).
 * @param {AbortSignal} [signal] @param {boolean} [made]
 */
const filesNow = (signal, made = false) => {
  const conversation = conversationOf(signal), records = conversation?.records ?? [], written = made ? callsIn(records, conversation?.turn?.steps).flatMap((call) => (call._meta?.file ? [{ type: /** @type {const} */ ('resource_link'), ...call._meta.file }] : [])) : []
  return [...currentFiles(signal), ...written.filter((file, i) => !written.slice(i + 1).some((later) => later.name === file.name))].map((link) => ({ ...link, uri: latestOf(records, link.uri) }))
}

/** The project's library, as @ lists it, kept up to date for read and search_files (D24). @type {import('../../core/types.js').ResourceLink[]} */
let shelf = []
const restock = () => library(app.projectDir).then((found) => { shelf = found.map(({ link }) => link) }).catch(() => {})
effect(() => { if (app.project.value.dir) restock() })

/** The project's documents and collections as Creations lists them, read again as tasks are, with their words. */
const kept = () => all.peek().filter(({ link }) => /^(documents|collections)\//.test(link.uri))
/** @param {string} uri */
const words = (uri) => kept().find(({ link }) => link.uri === uri)?.text
/** Every file the brain may read: the project's, then the conversation's, which win on a name; then documents and collections. @param {AbortSignal} [signal] */
const reachable = (signal) => {
  const here = filesNow(signal, true)
  return [...shelf.filter((link) => !here.some((other) => other.uri === link.uri || other.name === link.name)), ...here, ...kept().map(({ link }) => link)]
}

/** @param {any} args @param {AbortSignal} [signal] the run's, for its conversation's files */
const find = (args, signal) => {
  const wanted = String(args?.file ?? '').trim().toLowerCase()
  return filesNow(signal).findLast((link) => link.name.toLowerCase() === wanted || link.uri.toLowerCase() === wanted)
}

/**
 * A shared file's whole text, a workbook's formulas as what they came to, or a file's in the conversation's folder (D141); or a shared file's
 * bytes, in base64, which the computer's scripts take as bytes: for scripts (codemode), never declared to the brain. @type {import('../../core/loop.js').Tool}
 */
const fileTool = {
  spec: { name: 'file', description: 'The whole text of a shared file, or of a file in the folder by its path; with bytes, a shared file\'s bytes in base64.', parameters: { type: 'object', properties: { file: { type: 'string' }, bytes: { type: 'boolean' } }, required: ['file'] } },
  kind: 'read',
  hidden: true,
  title: (args) => `Read ${args?.file ?? ''}`,
  locations: (args) => {
    const link = find(args)
    return link ? [{ path: link.uri }] : []
  },
  run: async (args, ctx) => {
    const link = find(args, ctx.signal), sheets = /\.xlsx$/i.test(link?.name ?? String(args?.file)) ? results : (/** @type {string} */ text) => text
    const inFolder = !link && !args?.bytes && loaded.value.has('folders') ? await (await import('../folders/folders.js')).scriptFile(String(args?.file ?? ''), ctx) : null
    if (inFolder !== null) return sheets(inFolder)
    if (!link) throw new Error(`No file named "${args?.file}". Files: ${currentFiles(ctx.signal).map((f) => f.name).join(', ') || 'none'}.${args?.bytes && loaded.value.has('folders') ? ' The folder\'s are in /workspace.' : ''}`)
    const found = await (args?.bytes ? app.fs.readBytes(`${app.projectDir}/${link.uri}`) : fileText(app.fs, app.projectDir, link.uri))
    if (found === null) throw new Error(`"${link.name}" is no longer available.`)
    return typeof found === 'string' ? sheets(splitPages(found).join('\n')) : btoa(Array.from(found, (byte) => String.fromCharCode(byte)).join(''))
  },
}

/** A design system proposed from what the person shared (caps/slides/brand.js), waiting beside the kit of the task's project, or theirs, until they accept or reject it. @type {import('../../core/loop.js').Tool} */
const lookTool = {
  spec: { name: 'brand_look', description: "Propose the user's design system from their logo, brand guide (PDF or Word) or a screenshot of their site: its colours, made readable, its faces and its logo. They accept or reject it in Settings; nothing wears it before.",
    parameters: { type: 'object', properties: { files: { type: 'array', items: { type: 'string' }, description: 'The names of the files, as shown in the conversation' }, name: { type: 'string', description: "The brand's name" } }, required: ['files'] } },
  kind: 'edit',
  title: (args) => `Propose a design system from ${[args?.files ?? []].flat().join(', ')}`,
  run: async (args, ctx) => {
    const links = [args?.files ?? []].flat().map((name) => fileNamed(filesNow(ctx.signal), String(name))).filter((link) => link !== undefined), dir = app.project.peek().data.default === true ? null : app.projectDir
    if (!links.length) throw new Error(`No file named ${[args?.files].flat().join(', ')}. Files: ${currentFiles(ctx.signal).map((f) => f.name).join(', ') || 'none'}.`)
    const kit = await (await import('../slides/brand.js')).proposal(await Promise.all(links.map(async (link) => ({ name: link.name, bytes: (await app.fs.readBytes(`${app.projectDir}/${link.uri}`)) ?? new Uint8Array() }))), args?.name ? String(args.name) : undefined)
    await app.fs.write(proposedPath(dir), JSON.stringify(kit))
    // The design system's page is Slides', loaded for this visit: once Documents or Collections is found, it is there each time.
    await Promise.all([useStrings('files'), unlock('slides')])
    notify(t('files.lookProposed'), { label: t('skills.open'), run: () => import('../../ui/dialogs.js').then((dialogs) => dialogs.openSettings(`appearance/${dir === null ? 'kit' : 'kit-project'}`)) })
    return `Proposed, waiting in Settings › Appearance › Design system for the user to accept or reject: ${JSON.stringify({ ...kit.tokens, logo: kit.tokens.logo ? 'from the material' : undefined })}`
  },
}

/** search_files by meaning too, once meaning search is on (D302). @type {Parameters<typeof searchTool>[0]['meaning']} */
const meaning = async (query, links) => (loaded.value.has('meaning') ? (await import('../meaning/meaning.js')).rank(query, links) : null)
/** When words find nothing: meaning search might, where it runs (WebGPU), if the user hasn't turned it down. */
const unfound = () => (!('gpu' in navigator) || loaded.value.has('meaning') || isDenied('meaning') || effective.value.settings.offers.meaning ? '' : ' The words may differ: offer "meaning" to search by meaning.')

/** The passage of a file the user pointed at with Ask Jean, which the next message in its task tells the brain of (./marks.js, D690). @type {{ text: string, uri: string, task?: string } | null} */
let pointed = null
/** @param {NonNullable<typeof pointed>} one */
export const point = (one) => { pointed = one }

register({
  id: 'files',
  slots: { modes: { at: 12, draw: () => null, notes: () => { const one = pointed?.task === app.current.peek()?.path ? pointed : null; pointed = null; return one ? [noteRecord(one.text, { kind: 'passage', uri: one.uri })] : [] } } },
  tools: [readTool({ fs: app.fs, projectDir: () => app.projectDir, files: reachable, words }), searchTool({ fs: app.fs, projectDir: () => app.projectDir, files: reachable, words, meaning, unfound }), fileTool, lookTool],
  lines: [{ name: 'read', line: 'read pages of a file' }, { name: 'search_files', line: 'find what the project’s files say' }, { name: 'brand_look', line: 'propose the user’s design system from their logo, brand guide or screenshot, for them to accept' }],
  rules: ['Shared files are in the message, sometimes only some pages: read the others, search_files any file of the project. Cite a passage as [n: "its exact words"], n its source number, not a page.'],
})

let persisted = false

/**
 * Reads files into attachments for the next message. Each shows as "reading" until its
 * text is extracted and the file is stored.
 * @param {Iterable<File>} list
 */
export async function addFiles(list) {
  let files = [...list]
  // An export of Gemini's, ChatGPT's or Claude's is brought in, not shared (D340, D341).
  /** @type {File[]} */
  const exported = []
  for (const file of files) if (await isExport(file)) exported.push(file)
  if (exported.length && (await unlock('backup'))) {
    ;(await import('../backup/backup.js')).bringIn(exported)
    files = files.filter((file) => !exported.includes(file))
  }
  if (!files.length) return
  // Files are user data: ask the browser not to evict them (silent in Chrome and Edge).
  if (!persisted) {
    persisted = true
    navigator.storage?.persist?.().catch(() => {})
  }
  await Promise.all(files.map(readOne))
  restock()
  warm()
}

/**
 * Whether a file is an export to bring in rather than share: Google Takeout's, as Google names
 * them, or a zip holding conversations.json or projects.json at its root, as ChatGPT's and Claude's do.
 * @param {File} file
 */
async function isExport(file) {
  try {
    return /^takeout-.*\.(zip|tgz)$/i.test(file.name) || ((await file.slice(0, 2).text()) === 'PK' && readZip(new Uint8Array(await file.arrayBuffer())).some((entry) => /^(conversations(-\d+)?|projects)\.json$/.test(entry.name)))
  } catch {
    return false
  }
}

/** @param {File} file */
async function readOne(file) {
  const key = crypto.randomUUID()
  /** @param {Partial<import('../../ui/state.js').Attachment>} patch */
  const update = (patch) => {
    app.attachments.value = app.attachments.value.map((item) => (item.key === key ? { ...item, ...patch } : item))
  }
  app.attachments.value = [...app.attachments.value, { key, name: file.name, status: 'reading' }]
  try {
    if (file.size > MAX_BYTES) throw new Error(t('files.tooBig'))
    const { name, mimeType, bytes, pages } = await contents(file, (progress) => update({ progress }))
    const link = await addFile(app.fs, { projectDir: app.projectDir, name, mimeType, bytes, pages, by: app.deviceId })
    rememberText(link, pages)
    // A certificate of an answer, or its proof, brings what checks it (D274); so does a picture or a film with Content Credentials (D324),
    // and a file that says AI made it (D410). It is ready once that is here, so the message it goes with can ask for the check.
    const c2pa = /^(image|video)\/|\.(docx|xlsx|pptx|svg|html?)$/i.test(`${mimeType} ${name}`) && await import('../receipt/c2pa.js')
    if (/\.sd-jwt$/i.test(name) || (/\.json$/i.test(name) && /"protected"[\s\S]*"signature"/.test(pages.join('\n')))
      || (c2pa && (c2pa.storeIn(bytes) || (await c2pa.marksOf(name, bytes).catch(() => null))?.generated))) await unlock('certificates')
    update({ status: 'ready', link, pages, ...(isPicture(link) && { preview: URL.createObjectURL(new Blob([/** @type {BlobPart} */ (bytes)], { type: mimeType })) }) })
  } catch (error) {
    console.warn(file.name, error)
    const message = error instanceof Error && error.message ? error.message : t('files.unreadable')
    update({ status: 'failed', error: message })
    notify(t('files.failed', { name: file.name }), { alert: true })
  }
}

/**
 * What a file keeps: its bytes and its text's pages, or a picture as brains take it, with one empty page; a recording or a film,
 * what is said in it (D713). @param {File} file @param {(done: number) => void} progress
 */
async function contents(file, progress) {
  if (file.type.startsWith('image/')) {
    const picture = await fitPicture(file)
    if (!picture) throw new Error(t('files.unsupported'))
    return { ...picture, pages: [''] }
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (/^(audio|video)\//.test(file.type) || /\.(mp3|m4a|wav|ogg|oga|opus|flac|aac|weba|webm|mp4|m4v|mov)$/i.test(file.name)) {
    const lines = await (await import('../voice/heard.js')).heard(file, progress)
    if (!lines) throw new Error(t('files.unreadable'))
    if (!lines.length) throw new Error(await useStrings('files').then(() => t('files.noSpeech')))
    return { name: file.name, mimeType: file.type, bytes, pages: paginate(lines) }
  }
  const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
  const pages = await (pdf ? import('./pdf.js').then((module) => module.pdfPages(bytes)) : extractPages(file.name, bytes))
  if (!pages) throw new Error(t('files.unsupported'))
  // A PDF with no text is a scan: brains that can see are shown its pages (D479).
  if (!pdf && !pages.some((page) => page.trim())) throw new Error(t('files.noText'))
  return { name: file.name, mimeType: file.type, bytes, pages }
}

// A picture's preview lives as long as its attachment: removed or sent, it is let go.
let previews = new Set()
effect(() => {
  const shown = new Set(app.attachments.value.flatMap((item) => (item.preview ? [item.preview] : [])))
  for (const url of previews) if (!shown.has(url)) URL.revokeObjectURL(url)
  previews = shown
})
