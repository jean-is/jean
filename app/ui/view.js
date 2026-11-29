// SPDX-License-Identifier: MIT
// What a file shows as beside the conversation (D126): in its pane, and in the browser for a
// file of the conversation's folder or the project's workspace that isn't a page (D190), so both
// show a file the same way. A picture, a film or a sound as itself; a MIDI file, which no browser
// plays, as the sound Jean's own synthesizer makes of it; a web page in a frame of its
// own (preview.html), doing what Settings lets it (D143), by default running its scripts without
// any network; a PDF's pages drawn by pdf.js; an Office file or a CSV as Office draws it, in a
// frame of the same kind (D183); Markdown laid out as an answer is, its blocks drawn as they would be
// there, and a file of a kind of block an answer draws (a tune's .abc, a diagram's .mmd, a map's
// .geojson, a deck's .deck.html, D591) drawn as that block; a game played in its page of its own (D648); anything else as its text, unless it isn't
// text. One this browser can't draw, play or read says so in its place. A task saved as a web page
// (D305) or shared by link (D361) shows its files with it too (ui/reader.js).
// Loaded the first time a file shows, with its style sheet.
import { html, svg, render, nothing } from 'lit-html'
import { effect } from '@preact/signals-core'
import { markdown, widget } from './markdown.js'
import { pagePolicy, PAGE_SANDBOX } from './csp.js'
import { styleSheet } from './sheet.js'
import { app, notify, keepRecords } from './state.js'
import { noteRecord } from '../core/events.js'
import { t } from '../core/i18n.js'

const FRAME = new URL('../preview.html', import.meta.url).href
// A saved task has it from the render package, whose server sends it as text: there its relay is written in the frame, as a page's is (caps/interactive).
const RELAY = new URL(FRAME).origin === location.origin ? null : await fetch(FRAME).then((response) => response.text())
/** The kind of block a file is by its name; a deck's file is its Markdown (D591). */
const KINDS = /** @type {Record<string, string>} */ ({ abc: 'abc', mmd: 'mermaid', mermaid: 'mermaid', geojson: 'geojson' })

await styleSheet(new URL('view.css', import.meta.url))

/**
 * A file to show: its name, its bytes, its media type when known, its text when it isn't its bytes
 * as they are (what was read from a file shared), whether it is Markdown whatever its name says
 * (a document Jean wrote), for a workbook in its pane, that its cells change there (D229), where a citation points (D481), and for a
 * picture, what it is handed to once it loads, to point at a part (D715).
 * @typedef {{ name: string, bytes: Uint8Array, type?: string, text?: () => Promise<string>, prose?: boolean, cells?: { at?: import('../caps/files/office.js').Place },
 *   at?: { page?: number, words?: string, area?: number[] }, pointable?: (event: Event) => void }} File
 */
/**
 * What a web page may do, as Settings and policy have it (D143, D158): its rights, its policy, and
 * what its frame allows. @typedef {{ allows: Record<import('./csp.js').PageRight, boolean>, sites: string[], policy: string, allow: string }} Page
 */

/**
 * A file's view: a template or an element. What it holds on to (a picture's address, a PDF) goes
 * into `holds`, to be let go with it. @param {File} file @param {(() => void)[]} holds @param {Page} page
 * @returns {Promise<unknown>}
 */
export async function viewOf(file, holds, page) {
  const { name, bytes } = file
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? ''
  const midi = /^(midi?|kar|rmi)$/.test(ext) || /^audio\/(x-)?midi?$/.test(file.type ?? '')
  const media = midi ? 'audio' : /^(image|video|audio)\//.exec(file.type ?? '')?.[1]
  if (media) {
    const sound = midi ? await (await import('../caps/files/midi.js')).midiSound(bytes).catch((error) => console.warn('View', error) ?? null) : null
    if (midi && !sound) return unshown()
    const url = URL.createObjectURL(sound ?? new Blob([/** @type {BlobPart} */ (bytes)], { type: file.type }))
    holds.push(() => URL.revokeObjectURL(url))
    // A kind this browser can't draw or play (a TIFF or HEIC picture outside Safari) says so in its place.
    const failed = (/** @type {Event} */ event) => /** @type {Element} */ (event.currentTarget).replaceWith(unshown())
    const picture = media === 'image' && html`<img class="view-picture" src=${url} alt=${name} @error=${failed} @load=${file.pointable}>`
    return picture ? (file.at?.area ? pointed(picture, 100, 100, [file.at.area]) : picture)
      : media === 'video' ? html`<video class="view-film" src=${url} controls @error=${failed}></video>`
      : html`<audio class="view-sound" src=${url} controls @error=${failed}></audio>`
  }
  // A deck's file (D591): the Markdown it holds, drawn as slides, never run as the page it is.
  const deck = /\.deck\.html?$/i.test(name) && (await import('@codename/deck')).readDeckFile(new TextDecoder().decode(bytes))
  // A game's file (D648), where scripts run: its page of its own, its engine inside it, offline.
  if (/\.game\.html$/i.test(name) && page.allows.scripts) return frame(await (await import('../caps/games/page.js')).alone(new TextDecoder().decode(bytes)), name, pagePolicy({ ...page.allows, web: false, network: false }, [], true), `${page.allow}; gamepad *`)
  if (/^html?$/.test(ext) && !deck) return frame(new TextDecoder().decode(bytes), name, page.policy, page.allow)
  // A PDF's pages, drawn by pdf.js; its text when pdf.js can't open it.
  const pages = ext === 'pdf' && await pdf(bytes, holds, file.at).catch((error) => console.warn('View', error))
  if (pages) return pages
  const { extractPages, decodeText, isBinary } = await import('../caps/files/extract.js')
  const office = /^(docx|xlsx|pptx)$/.test(ext)
  const plain = office || isBinary(bytes) ? '' : decodeText(bytes)
  // An Office file as Office draws it; a CSV as Excel shows it, made a workbook by Jean's own writer (D183), and so an
  // .xls that is text, as many exports are, unless it is a web page or XML.
  const csv = page.allows.scripts && (/^(csv|tsv)$/.test(ext) || (ext === 'xls' && /^\s*[^<\s]/.test(plain))) ? await (await import('../caps/made/formats.js')).makeFile(name.replace(/\.(csv|tsv|xls)$/i, '.xlsx'), plain).catch(() => null) : null
  if (csv || (office && page.allows.scripts)) return frame(await (await import('../caps/files/office.js')).officePage(csv ? 'xlsx' : ext, csv?.bytes ?? bytes, name, csv ? undefined : file.cells, file.at?.words), name, pagePolicy(page.allows, page.sites, true), page.allow)
  // Everything else shows from its text: an Office file's words, as an older Word file's, Rich Text's and OpenDocument's, any other file as it is, unless it isn't text.
  const text = deck || (file.text ? await file.text() : office || /^(doc|odt|rtf)$/.test(ext) ? ((await extractPages(name, bytes).catch(() => null)) ?? []).join('\n\n') : plain)
  if (!text && !office && isBinary(bytes)) return unshown()
  const kind = deck ? 'deck' : Object.hasOwn(KINDS, ext) ? KINDS[ext] : ''
  // Drawn as an answer is, by its own widget(), and again as what that needs comes or goes: a skill, a block's widget, a
  // diagram's module, the layouts. A file of a kind of block is drawn by that block's widget while a skill of the room declares
  // the kind, as pages, diagrams and maps always are (D196); one its widget can't draw (a .geojson that isn't GeoJSON) shows as it
  // would without.
  const box = document.createElement('div')
  if (file.at?.words) holds.push(() => CSS.highlights?.delete('cite'))
  holds.push(effect(() => {
    const drawn = kind && widget({ lang: kind, text })
    render(drawn ? html`<div class="view-drawn prose" dir="auto">${drawn}</div>`
      : /^(md|markdown)$/.test(ext) || file.prose ? html`<article class="view-sheet prose" dir="auto">${markdown(text)}</article>`
      : html`<pre class="view-text" dir="auto">${text}</pre>`, box)
    if (file.at?.words) light(box, file.at.words)
  }))
  return box
}

/**
 * Where words are among pieces of text read as one, folded, as anchor() found them in a file's text (D481): where each piece starts, and
 * where they start and end. @param {string[]} pieces @param {string} words
 */
async function seek(pieces, words) {
  const [{ phrase }, { fold }] = await Promise.all([import('../caps/files/search.js'), import('../core/search.js')])
  let at = 0
  const starts = pieces.map((piece) => (at += piece.length) - piece.length)
  const found = phrase(words.replace(/^#+ /gm, ''))?.exec(fold(pieces.join('')))
  return found && { starts, from: found.index, to: found.index + found[0].length }
}

/**
 * Where words are in a view's text, as a range, else null (D481): a PDF page's words count a line where pdf.js breaks one (D690).
 * @param {Node} box @param {string} words
 */
export async function rangeOf(box, words) {
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  /** @type {Node[]} */
  const nodes = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node)
  const found = await seek(nodes.map((node) => (node.nodeValue ?? '') + (node.parentNode?.nextSibling?.nodeName === 'BR' ? '\n' : '')), words)
  if (!found) return null
  const at = (/** @type {number} */ i) => { const n = Math.max(0, found.starts.findLastIndex((start) => start <= i)); return /** @type {[Node, number]} */ ([nodes[n], Math.min(i - found.starts[n], nodes[n].nodeValue?.length ?? 0)]) }
  const range = new Range()
  range.setStart(...at(found.from))
  range.setEnd(...at(found.to))
  return range
}

/** The words a citation points at in a text's view, lit and brought into view (D481). @param {Element} box @param {string} words */
async function light(box, words) {
  const range = await rangeOf(box, words)
  if (!range || !globalThis.Highlight) return
  CSS.highlights.set('cite', new Highlight(range))
  bring(box, range)
}

/** Brings what a citation points at to the middle of its view, its top when it is taller, scrolling the view alone. @param {Element} box @param {Element | Range} target */
const bring = (box, target) => requestAnimationFrame(() => {
  const view = box.closest('.view')
  const [a, b] = [target.getBoundingClientRect(), view?.getBoundingClientRect()]
  if (view && b) view.scrollBy(0, a.height > b.height ? a.top - b.top : a.top + a.height / 2 - b.top - b.height / 2)
})

/**
 * A page or a picture with what a citation points at marked over it (D481): the rest dimmed and its place outlined, in an SVG of its
 * size whose rects are x, y, width and height in its units; brought into view. @param {unknown} content @param {number} w @param {number} h @param {number[][]} rects
 */
function pointed(content, w, h, rects) {
  const box = Object.assign(document.createElement('div'), { className: 'view-marked' })
  render(html`${content}${rects.length ? html`<svg class="view-mark" viewBox=${`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
    <path fill-rule="evenodd" d=${`M0 0H${w}V${h}H0Z${rects.map(([x, y, rw, rh]) => `M${x} ${y}h${rw}v${rh}h${-rw}Z`).join('')}`}></path>
    ${rects.map(([x, y, rw, rh]) => svg`<rect x=${x} y=${y} width=${rw} height=${rh} vector-effect="non-scaling-stroke"></rect>`)}</svg>` : nothing}`, box)
  bring(box, box.querySelector('rect') ?? box)
  return box
}

/** @typedef {import('pdfjs-dist/types/src/display/api.js').TextItem} TextItem  each item of a page's text, asked without marked content */

/**
 * Where words are on a PDF's page, as rects at scale 1 (D481): its items' text read as one, as pageText joins them, folded; none
 * where they read otherwise (a right-to-left line, which pdf.js gives as drawn). A rect a line, its runs joined, with room around
 * the words for reading: a quarter of its type's size each side, about a space, so it doesn't cross the word before or after
 * them, and up and down its share of the space to the nearest line above or
 * below it on the page, a quarter under the baseline and the rest over, so that a line's rect meets the next one's and never
 * crosses its words. @param {any} page @param {string} words @returns {Promise<number[][]>}
 */
async function rectsOf(page, words) {
  const [{ items }, viewport] = [await page.getTextContent(), page.getViewport({ scale: 1 })]
  const found = await seek(items.map((/** @type {TextItem} */ item) => item.str + (item.hasEOL ? '\n' : '')), words)
  /** @type {{ x1: number, x2: number, y: number, h: number }[]} */
  const lines = []
  if (found) items.forEach((/** @type {TextItem} */ item, /** @type {number} */ i) => {
    const [a, b] = [Math.max(found.from - found.starts[i], 0), Math.min(found.to - found.starts[i], item.str.length)]
    const [x, y, h, w] = [item.transform[4], item.transform[5], item.height, item.width / item.str.length]
    const [line, x1, x2] = [lines.find((other) => Math.abs(other.y - y) < h / 3), x + w * a, x + w * b]
    if (a < b) line ? Object.assign(line, { x1: Math.min(line.x1, x1), x2: Math.max(line.x2, x2), h: Math.max(line.h, h) }) : lines.push({ x1, x2, y, h })
  })
  return lines.map(({ x1, x2, y, h }) => {
    const pitch = Math.max(h, Math.min(1.6 * h, ...items.filter((/** @type {TextItem} */ other) => other.str.trim() && other.transform[4] < x2 && other.transform[4] + other.width > x1 && Math.abs(other.transform[5] - y) > h / 3).map((/** @type {TextItem} */ other) => Math.abs(other.transform[5] - y))))
    const [[a, b], [c, d]] = [[x1 - h / 4, y - pitch / 4], [x2 + h / 4, y + (pitch * 3) / 4]].map(([px, py]) => viewport.convertToViewportPoint(px, py))
    return [Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)]
  })
}

/**
 * A cell the user changed in a workbook's frame (D229): checked, written into what `read` gives, kept by `keep`, which says what the note for the
 * brain of the task on screen carries; one that changes only in a spreadsheet app says so. @param {unknown} cell @param {Window} frame
 * @param {{ name: string, said: string, read: () => Promise<Uint8Array | null>, keep: (bytes: Uint8Array, at: import('../caps/files/office.js').Place) => Promise<{ was?: string, uri?: string }> }} file
 */
export async function changeCell(cell, frame, { name, said, read, keep }) {
  const { sheet, ref, value, sheetName, at } = /** @type {Record<string, any>} */ (cell ?? {})
  const conversation = app.current.peek()
  if (!/\.xlsx$/i.test(name) || !Number.isInteger(sheet) || typeof ref !== 'string' || typeof value !== 'string' || value.length > 32767) return
  try {
    const bytes = await read()
    if (!bytes) return notify(t('files.missing', { name }), { alert: true })
    const changed = await (await import('../caps/files/cells.js')).setCells(bytes, [{ sheet, ref, value }], name)
    const data = await keep(changed, { sheet, x: Number(at?.x) || 0, y: Number(at?.y) || 0, ref })
    const note = noteRecord(`The user changed ${name} ${said}: ${ref} in ${String(sheetName)} is ${value ? `now ${value}` : 'empty'}.`, { kind: 'cells', ...data })
    if (!conversation) return
    await keepRecords(conversation.path, [note], true)
  } catch (error) {
    console.warn('View', error)
    notify(t('preview.locked'), { alert: true })
    frame.postMessage({ unchanged: true }, '*')
  }
}

/** What shows in place of a file that can't. */
const unshown = () => Object.assign(document.createElement('p'), { className: 'view-note', textContent: t('view.unshown') })

/**
 * A web page, in a frame of its own: an opaque origin (scripts and forms, never allow-same-origin)
 * whose relay writes the policy ahead of the page. Both go in once, when the frame is ready. What
 * it allows is set before its address, since a frame takes it as it loads (D158).
 * @param {string} source @param {string} name @param {string} policy @param {string} allow
 */
function frame(source, name, policy, allow) {
  const send = { once: true, handleEvent: (/** @type {Event} */ event) => /** @type {HTMLIFrameElement} */ (event.target).contentWindow?.postMessage({ page: source, policy }, '*') }
  return html`<iframe class="view-frame" sandbox=${PAGE_SANDBOX} allow=${allow} src=${RELAY === null ? FRAME : nothing} srcdoc=${RELAY ?? nothing} title=${name} @load=${send}></iframe>`
}

/**
 * A PDF's pages, drawn when they come into view, at the size they show, and let go when they
 * are far from it; the page a citation points at with its words or its area marked (D481).
 * @param {Uint8Array} bytes @param {(() => void)[]} holds @param {File['at']} at
 */
async function pdf(bytes, holds, at) {
  const task = await (await import('../caps/files/pdf.js')).openPdf(bytes)
  holds.push(() => task.destroy())
  const doc = await task.promise
  const pages = Object.assign(document.createElement('div'), { className: 'view-pages' })
  /** @type {WeakMap<object, (seen: boolean) => void>} */
  const seen = new WeakMap()
  const observer = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => seen.get(target)?.(isIntersecting)), { rootMargin: '100% 0px' })
  // Its words are as wide as the page shows (D690).
  const sized = new ResizeObserver((entries) => entries.forEach(({ target }) => target.parentElement?.style.setProperty('--total-scale-factor', String(target.clientWidth / Number(/** @type {HTMLElement} */ (target).dataset.width)))))
  holds.push(() => observer.disconnect(), () => sized.disconnect())
  // Page by page, so the first shows at once; a PDF let go stops this (getPage fails).
  ;(async () => {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const { width, height } = page.getViewport({ scale: 1 })
      const canvas = document.createElement('canvas')
      canvas.style.aspectRatio = `${width} / ${height}`
      canvas.dataset.width = String(width)
      // Its words laid over it as pdf.js lays them, to select, once it first comes near; told with `textlayer` (D690).
      const sheet = Object.assign(document.createElement('div'), { className: 'view-page' }), words = Object.assign(document.createElement('div'), { className: 'view-words' })
      sheet.dataset.page = String(n)
      sheet.append(canvas, words)
      /** @type {{ cancel: () => void, promise: Promise<unknown> } | null} */
      let drawing = null, laid = false
      seen.set(canvas, (near) => {
        drawing?.cancel()
        const viewport = page.getViewport({ scale: near ? (canvas.clientWidth * devicePixelRatio) / width : 0 })
        Object.assign(canvas, { width: Math.floor(viewport.width), height: Math.floor(viewport.height) })
        drawing = canvas.width ? page.render({ canvas, viewport }) : null
        drawing?.promise.catch(() => {})
        if (near && !laid) laid = true, void import('../caps/files/pdf.js').then(async ({ textLayer }) => new (await textLayer())({ textContentSource: page.streamTextContent(), container: words, viewport: page.getViewport({ scale: 1 }) }).render())
          .then(() => sheet.dispatchEvent(new Event('textlayer', { bubbles: true })), () => {})
      })
      const rects = n === at?.page && (at.area ? [at.area] : at.words ? await rectsOf(page, at.words) : [])
      pages.append(rects ? pointed(sheet, at?.area ? 100 : width, at?.area ? 100 : height, rects) : sheet)
      observer.observe(canvas)
      sized.observe(canvas)
    }
  })().catch(() => {})
  return pages
}
