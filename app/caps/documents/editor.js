// SPDX-License-Identifier: MIT
// A document's editor (D485), in Jean's own document under its policy: a Markdown file edited as a document, which
// documents.js opens with create(). No toolbar: Markdown at a line's start, "/", a bubble over a selection, the usual keys and
// the browser's Format menu shape the text; blocks are selected from the margin or their grip, to remove, move or turn. What an
// answer draws, it draws too (./drawn.js). Saved a moment after each change; Jean hears the selection and what became of its
// suggestions. Pasted HTML is read in a sealed frame (./clipboard.js), never with innerHTML; Markdown pasted as text, as Markdown.
// A picture pasted is kept as the project's file; a creation dragged from Creations is held as a block.
import {
  EditorState, Plugin, PluginKey, Selection, TextSelection, NodeSelection, Fragment, Slice, DOMParser as SchemaParser, DOMSerializer, EditorView, Decoration, DecorationSet, history, undo, redo, keymap,
  baseKeymap, toggleMark, setBlockType, wrapIn, chainCommands, exitCode, InputRule, inputRules, wrappingInputRule, textblockTypeInputRule, undoInputRule,
  splitListItem, liftListItem, sinkListItem, wrapInList, tableEditing, goToNextCell, addRowAfter, isInTable, TableView, dropCursor, gapCursor,
} from '#prosemirror'
import { effect } from '@preact/signals-core'
import { render, nothing } from 'lit-html'
import { t as translate } from '../../core/i18n.js'
import { app, assistantName, openFile, notify } from '../../ui/state.js'
import { mine } from '../../ui/opfs.js'
import { reviewBar } from '../../ui/review.js'
import { PAGE_SANDBOX, pagePolicy } from '../../ui/csp.js'
import { encode } from '../../ui/seal.js'
import { unlock, loaded } from '../../ui/caps.js'
import { declared, PAGES } from '../../ui/markdown.js'
import { schema, parse, parseDoc, titled, serialize, sliceMarkdown, safeHref, words, brought, withContents, pasted } from './markdown.js'
import { el, RTL, free, langOf, icon, SPEECH, FILE } from '../../ui/dom.js'
import { STARTS } from '../interactive/starts.js'
import { fromTree, bare } from './clipboard.js'
import { suggestions, suggest, accept, reject, pending, proposal, suggestionKey } from './suggest.js'
import { merge3 } from '../../ui/merge.js'
import { slashMenu, slashKey } from './slash.js'
import { mentions } from './mentions.js'
import { grid } from './grid.js'
import { bookmarks, askKey } from './bookmark.js'
import { bubble } from './bubble.js'
import { blocks } from './blocks.js'
import { drawnViews, inPlace, forms, contents, contentsView } from './drawn.js'
import '../../ui/shown.js'

/** @import { PMNode, Command, Change, Keep, Creations } from './types.js' */

const { nodes: N, marks: M } = schema, MAC = /Mac|iP(hone|[oa]d)/.test(navigator.platform)

/** The editor's words, in Jean's language. @param {string} key @param {Record<string, string | number>} [values] `n` picks a plural's form */
const t = (key, values = {}) => translate(`documents.${key}`, { name: assistantName(), ...values, count: Number(values.n ?? 0) })

// ── The small sealed frame that reads what a paste or a drop brings as HTML ─────────────────────────────
/** Its scripts run, as a page's whose scripts are data; nothing comes from the web or goes to it, whatever Settings let pages do. */
const POLICY = pagePolicy({ scripts: true, fullscreen: false, downloads: false, web: false, network: false, maps: false }, [], true)
/** @type {Promise<Window> | null} */
let reader = null

/** The frame, made at the first paste and kept: preview.html's relay, writing a page that answers each message's port with clipboard.js's tree. */
function sealed() {
  reader ??= new Promise((resolve) => {
    const frame = /** @type {HTMLIFrameElement} */ (el('iframe', { sandbox: PAGE_SANDBOX, 'aria-hidden': 'true', tabindex: '-1', hidden: '' }))
    addEventListener('message', ({ source, data }) => { if (source && source === frame.contentWindow && data?.reader) resolve(source) })
    frame.addEventListener('load', async () => {
      const module = `data:text/javascript;base64,${encode(new Uint8Array(await (await fetch(new URL('clipboard.js', import.meta.url))).arrayBuffer()))}`
      const page = /* html */ `<script type="importmap">${JSON.stringify({ imports: { 'documents/clipboard.js': module } })}</script><script type="module">import { cleanTree } from 'documents/clipboard.js'
addEventListener('message', ({ source, data, ports }) => { if (source === parent && typeof data?.html === 'string') ports[0]?.postMessage(cleanTree(data.html)) }); parent.postMessage({ reader: true }, '*')</script>`
      frame.contentWindow?.postMessage({ page, policy: POLICY }, '*')
    }, { once: true })
    frame.src = new URL('../../preview.html', import.meta.url).href
    document.body.append(frame)
  })
  return reader
}

/**
 * HTML a paste or a drop brought, read in the frame, built in an inert document, put in; a paste's pictures with no words, kept, in place
 * of the addresses that came with them (D35); lines alone (bare) that read as Markdown, as Markdown. @param {EditorView} view @param {string} html @param {string} text @param {number | null} at @param {File[]} pictures @param {Keep} [keep] a paste's
 */
async function insertHTML(view, html, text, at, pictures, keep) {
  const { port1, port2 } = new MessageChannel()
  ;(await sealed()).postMessage({ html }, '*', [port2])
  const tree = await new Promise((resolve) => { port1.onmessage = ({ data }) => resolve(Array.isArray(data) ? data : []) })
  const $at = at === null ? view.state.selection.$from : view.state.doc.resolve(at)
  let read = (bare(tree) && pasted(text, $at)) || SchemaParser.fromSchema(schema).parseSlice(fromTree(tree, document.implementation.createHTMLDocument('')), { context: $at })
  // Pasted in the title, which holds text alone, they go on a line of their own after it.
  let to = at
  if (pictures.length && !read.content.textBetween(0, read.content.size).trim()) {
    const alts = /** @type {string[]} */ ([]), kept = await Promise.all(pictures.map((file) => keep?.(file) ?? null)), title = at === null && view.state.selection.$from.parent.type === N.title
    read.content.descendants((node) => void (node.type === N.image && alts.push(node.attrs.alt)))
    read = new Slice(Fragment.from(N.paragraph.create(null, kept.flatMap((src, i) => (src ? [N.image.create({ src, alt: alts[i] })] : [])))), title ? 0 : 1, title ? 0 : 1)
    if (title) to = view.state.doc.firstChild?.nodeSize ?? 0
  }
  bring(view, read.content, keep)
  const { state } = view, slice = new Slice(plainHeads(read.content), read.openStart, read.openEnd)
  view.dispatch((to === null ? state.tr.replaceSelection(slice) : state.tr.replaceRange(to, to, slice)).scrollIntoView().setMeta('paste', true).setMeta('uiEvent', at === null ? 'paste' : 'drop'))
}

/** Pictures pasted with words, at their pages' addresses: drawn from there, which the user brought, then each kept once fetched. @param {EditorView} view @param {Fragment} content @param {Keep} [keep] */
function bring(view, content, keep) {
  const remote = new Set()
  if (keep) content.descendants((node) => { if (node.type === N.image && /^(https:|data:image\/)/.test(node.attrs.src)) brought.add(node.attrs.src), remote.add(node.attrs.src) })
  for (const src of remote) {
    fetched(src).then((file) => file && keep?.(file)).then((kept) => {
      const tr = view.state.tr
      if (kept && !view.isDestroyed) view.state.doc.descendants((node, pos) => void (node.type === N.image && node.attrs.src === src && tr.setNodeMarkup(pos, null, { ...node.attrs, src: kept })))
      if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false))
    }).catch(() => {})
  }
}

/** A picture's bytes, a data: one's from itself, another's from its address, with no cookies and no page's address; none when it isn't one. @param {string} src */
async function fetched(src) {
  const data = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(src)
  const blob = data ? new Blob([Uint8Array.from(atob(data[2]), (c) => c.charCodeAt(0))], { type: data[1] }) : await (await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer' })).blob()
  return blob.type.startsWith('image/') ? new File([blob], `picture.${blob.type.slice(6).replace(/[^a-z].*/, '')}`, { type: blob.type }) : null
}

/**
 * A paste's or a drop's HTML, and a paste's pictures, taken from ProseMirror and read in the frame; nothing for text alone, which ProseMirror reads itself.
 * @param {EditorView} view @param {Event} event @param {DataTransfer | null | undefined} data @param {number | null} at @param {Keep} [keep] @returns {boolean}
 */
function taken(view, event, data, at, keep) {
  const html = data?.getData('text/html'), pictures = keep ? [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/')) : []
  if ((!html && !pictures.length) || view.composing) return false
  return event.preventDefault(), insertHTML(view, html ?? '', data?.getData('text/plain') ?? '', at, pictures, keep), true
}

/** A copy's pictures as <img>, in ProseMirror's inert document, so that they paste as pictures. */
const COPY = new DOMSerializer({ ...DOMSerializer.nodesFromSchema(schema), image: ({ attrs }) => ['img', attrs] }, DOMSerializer.marksFromSchema(schema))

// A creation dragged from Creations (D575), as the Markdown a document holds of it: a reference where it is let go, in a line that
// takes one; a collection, `BLOCK`, between blocks, where the drop line shows, which takes it as columns (top-level blocks, D501), the caret
// on the line after it; any other drop forgets it.
const BLOCK = 'text/x-creation-block', HOLD = /** @type {any} */ ({ slice: new Slice(Fragment.from(N.columns.create(null, N.column.create(null, N.paragraph.create()))), 0, 0) })
/** @param {EditorView} view @param {DragEvent} event */
function dropped(view, event) {
  const block = event.dataTransfer?.getData(BLOCK), markdown = block || event.dataTransfer?.getData('text/x-creation')
  const $at = view.state.doc.resolve(view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? 0)
  if (view.dragging === HOLD) view.dragging = null
  if (!markdown) return false
  event.preventDefault()
  const ref = !block && parse(markdown).doc.firstChild?.firstChild
  if (ref && $at.parent.canReplaceWith($at.index(), $at.index(), ref.type)) return view.focus(), view.dispatch(view.state.tr.insert($at.pos, ref).scrollIntoView()), true
  // Never before the title.
  const at = Math.max(!$at.depth ? $at.pos : $at.pos <= ($at.start(1) + $at.end(1)) / 2 ? $at.before(1) : $at.after(1), view.state.doc.firstChild?.nodeSize ?? 0)
  const { content } = parse(markdown).doc, tr = view.state.tr.insert(at, content), end = at + content.size, next = tr.doc.nodeAt(end)
  if (!next?.isTextblock || next.type.spec.code) tr.insert(end, N.paragraph.create())
  view.focus()
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView())
  return true
}

/**
 * A table's first row is its head, bold already in Markdown: Word and Google Docs copy it as cells,
 * their text bold. @param {Fragment} content @returns {Fragment}
 */
function plainHeads(content) {
  /** @type {PMNode[]} */
  const out = []
  content.forEach((node) => {
    if (node.type !== N.table) return void out.push(node.isLeaf || node.isText ? node : node.copy(plainHeads(node.content)))
    /** @type {PMNode[]} */
    const cells = []
    node.child(0).forEach((cell) => cells.push(N.table_header.create(cell.attrs, Fragment.fromArray(cell.content.content.map((child) => child.mark(M.strong.removeFromSet(child.marks)))), cell.marks)))
    out.push(node.copy(node.content.replaceChild(0, node.child(0).copy(Fragment.fromArray(cells)))))
  })
  return Fragment.fromArray(out)
}

// ── What the keys, "/" and the bubble do ──────────────────────────────────────────────────────────────
/** How deep the list's item a selection is in sits, or 0. @param {import('prosemirror-state').Selection} selection */
const itemDepth = ({ $from }) => { let depth = $from.depth; while (depth > 0 && $from.node(depth).type !== N.list_item) depth--; return depth }

/** Tab moves into a list's item or to a table's next cell; anywhere else, focus leaves the editor. @param {1 | -1} dir @returns {Command} */
const tab = (dir) => (state, dispatch, view) => {
  if (itemDepth(state.selection)) {
    (dir > 0 ? sinkListItem : liftListItem)(N.list_item)(state, dispatch)
    return true
  }
  if (!isInTable(state)) return false
  if (goToNextCell(dir)(state, dispatch)) return true
  if (dir > 0 && view && addRowAfter(state, dispatch)) goToNextCell(1)(view.state, view.dispatch)
  return true
}

/** A mark's key, the document's even where the mark can't go (the title, code): never Jean's or the browser's. @param {import('prosemirror-model').MarkType} type @returns {Command} */
const format = (type) => (state, dispatch) => (toggleMark(type)(state, dispatch), true)
/** None in the title, which holds text alone, nor the browser's own. @type {Command} */
const lineBreak = (state, dispatch) => (state.selection.$from.parent.type !== N.title && dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()), true)

/**
 * In a column, Backspace at a line's start, or Delete at its end, that nothing else took does nothing, where the browser
 * would join two columns (D501). @param {-1 | 1} dir @returns {Command}
 */
const edge = (dir) => ({ selection: { $from, empty } }) => empty && $from.depth > 2 && $from.node(1).type === N.columns && (dir < 0 ? !$from.parentOffset : $from.parentOffset === $from.parent.content.size)

/** A paragraph that holds a fence of three backquotes and a language alone, the caret at its end, made a code block of that language. @type {Command} */
const fence = ({ selection: { $from, empty }, tr }, dispatch) => ((lang) => lang !== undefined && empty && $from.parent.type === N.paragraph && $from.parentOffset === $from.parent.content.size
  && (dispatch?.(tr.delete($from.start(), $from.end()).setBlockType($from.start(), $from.start(), N.code_block, { lang }).scrollIntoView()), true))(/^```([\w-]*)$/.exec($from.parent.textContent)?.[1])
/** @type {Record<string, Command>} */
const KEYS = {
  'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo,
  'Mod-b': format(M.strong), 'Mod-i': format(M.em), 'Mod-e': format(M.code), 'Mod-Shift-x': format(M.del),
  'Mod-Alt-1': setBlockType(N.heading, { level: 1 }), 'Mod-Alt-2': setBlockType(N.heading, { level: 2 }), 'Mod-Alt-3': setBlockType(N.heading, { level: 3 }), 'Mod-Alt-0': setBlockType(N.paragraph),
  // A fence and a language alone on a line make it a code block, as a space after them does; in a task, Enter makes the next line a task too.
  Enter: (state, dispatch) => followSelected(state) || fence(state, dispatch) || (Boolean(itemDepth(state.selection)) && splitListItem(N.list_item, state.selection.$from.node(itemDepth(state.selection)).attrs.checked === null ? undefined : { checked: false })(state, dispatch)),
  'Shift-Enter': chainCommands(exitCode, lineBreak), 'Mod-Enter': chainCommands(exitCode, lineBreak),
  Tab: tab(1), 'Shift-Tab': tab(-1), Backspace: undoInputRule,
}

// What "/" offers (slash.js): what the line can become, by its name and a few words to find it by.
/** A list of tasks to tick. @type {Command} */
const taskList = (state, dispatch) => wrapInList(N.bullet_list)(state, dispatch && ((tr) => dispatch(tr.setNodeMarkup(tr.selection.$from.before(itemDepth(tr.selection)), null, { checked: false }))))
/**
 * Blocks put where the line is, when it is empty, or after it; the caret goes into the first of
 * them that holds text, from the `into`th on. @param {() => PMNode[]} make @param {number} [into] @returns {Command}
 */
const insertBlocks = (make, into = 0) => (state, dispatch) => {
  const { $from } = state.selection
  if ($from.depth !== 1) return false
  if (dispatch) {
    const [empty, blocks] = [$from.parent.content.size === 0, make()]
    const at = empty ? $from.before() : $from.after()
    const tr = state.tr.replaceWith(at, empty ? $from.after() : at, blocks)
    dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(blocks.slice(0, into).reduce((pos, block) => pos + block.nodeSize, at) + 1))).scrollIntoView())
  }
  return true
}
/**
 * A block an answer draws, from its Markdown, of the kind its fence names (a list's, `list`): the caret in it while it is empty, else
 * on the line after it. @param {string} markdown @param {PMNode} [block]
 */
const widget = (markdown, block = /** @type {PMNode} */ (parseDoc(markdown).firstChild)) => ({ kind: String(block.attrs.lang ?? 'list'), run: insertBlocks(() => [block, N.paragraph.create()], block.content.size ? 1 : 0) })
/** A callout: a quote that starts with 💡, drawn as a note, the caret after it. @type {Command} */
const callout = (state, dispatch) => insertBlocks(() => [N.blockquote.create(null, N.paragraph.create(null, schema.text('💡 '))), N.paragraph.create()])(state, dispatch && ((tr) => dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.selection.from + 3)))))
/** A web bookmark: a line that asks for an address (./bookmark.js). @type {Command} */
const bookmark = (state, dispatch) => insertBlocks(() => [N.paragraph.create()])(state, dispatch && ((tr) => dispatch(tr.setMeta(askKey, tr.selection.$from.before()))))
/** Columns side by side (D501), `n` of them, the caret in the first. @param {number} n */
const columns = (n) => insertBlocks(() => [N.columns.create(null, Array.from({ length: n }, () => N.column.create(null, N.paragraph.create()))), N.paragraph.create()])
/** A collection's place in a table block, which drawn.js draws as its view. @param {string} folder */
const holding = (folder) => insertBlocks(() => [N.code_block.create({ lang: 'table' }, schema.text(folder)), N.paragraph.create()], 1)
/** A picture of the project's, drawn where the line is. @param {string} uri @param {string} alt */
const picture = (uri, alt) => insertBlocks(() => [N.paragraph.create(null, N.image.create({ src: `../${uri}`, alt })), N.paragraph.create()], 1)
// References (D575): a creation of the project, which a click on it, or Enter, follows.
/** One where the caret is. @param {string} uri @param {string} label @returns {Command} */
const reference = (uri, label) => (state, dispatch) => {
  const { $from } = state.selection
  if (!$from.parent.canReplaceWith($from.index(), $from.index(), N.ref)) return false
  dispatch?.(state.tr.replaceSelectionWith(N.ref.create({ uri, label }), false).scrollIntoView())
  return true
}
/** The creation one names, by its place or else its name, opened as Creations opens it. @param {string} uri */
async function follow(uri) {
  const all = await (await import('../../ui/creations.js')).creationsHere(), name = uri.toLocaleLowerCase()
  const item = all.find((one) => one.link.uri === uri || one.path === uri) ?? all.find((one) => one.name.toLocaleLowerCase() === name)
  if (item) item.kind.open ? item.kind.open(item) : openFile(item.link)
}
/** Enter on one selected follows it. @type {Command} */
const followSelected = ({ selection }) => selection instanceof NodeSelection && selection.node.type === N.ref && (follow(selection.node.attrs.uri), true)
/** What "[[" offers of each kind, by a glyph. */
const KINDS = /** @type {Record<string, string>} */ ({ documents: '¶', tables: '⊞', pictures: '▨', films: '▶', music: '♪', slides: '▭', apps: '⧉' })
const refKey = /** @type {typeof slashKey} */ (new PluginKey('refs'))

/** A new collection, held where the line is. @type {Command} */
const tableView = (state, _dispatch, view) => {
  if (state.selection.$from.depth !== 1) return false
  if (view) import('../tables/tables.js').then(({ blank }) => blank()).then((folder) => holding(folder)(view.state, view.dispatch))
  return true
}
const ITEMS = [
  // Text on any line, which "/" offers first.
  { key: 'text', glyph: '¶', words: 'text paragraph plain', run: /** @type {Command} */ ((state, dispatch) => (state.selection.empty && state.selection.$from.parent.type === N.paragraph) || setBlockType(N.paragraph)(state, dispatch)) },
  ...['title', 'subtitle', ''].map((more, i) => ({ key: `heading${i + 1}`, glyph: `H${i + 1}`, words: `heading ${more} h${i + 1} ${'#'.repeat(i + 1)}`, run: setBlockType(N.heading, { level: i + 1 }) })),
  { key: 'bullets', glyph: '•', words: 'bulleted list bullets unordered ul -', run: wrapInList(N.bullet_list) },
  { key: 'numbers', glyph: '1.', words: 'numbered list ordered ol 1.', run: wrapInList(N.ordered_list) },
  { key: 'tasks', glyph: '☐', words: 'to-do todo task checklist checkbox [ ]', run: taskList },
  { key: 'quote', glyph: '❝', words: 'quote blockquote citation >', run: wrapIn(N.blockquote) },
  { key: 'callout', glyph: '💡', words: 'callout note tip info aside box', run: callout },
  { key: 'codeBlock', glyph: '‹›', words: 'code snippet ```', run: setBlockType(N.code_block) },
  { key: 'table', glyph: '▦', words: 'table grid columns', run: insertBlocks(() => [N.table.create(null, [N.table_row.create(null, [N.table_header.create(), N.table_header.create()]), N.table_row.create(null, [N.table_cell.create(), N.table_cell.create()])]), N.paragraph.create()]) },
  { key: 'tableView', glyph: '⊞', words: 'table view database data board spreadsheet', kind: 'table', run: tableView },
  { key: 'divider', glyph: '—', words: 'divider separator line rule hr ---', run: insertBlocks(() => [N.horizontal_rule.create(), N.paragraph.create()]) },
  { key: 'toc', glyph: '§', words: 'table of contents toc outline summary index', run: insertBlocks(() => [N.toc.create(), N.paragraph.create()], 1) },
  ...['two', 'three', 'four'].map((n, i) => ({ key: `columns${i + 2}`, glyph: 'ⅡⅢⅣ'[i], words: `columns ${n} ${i + 2} side by side layout`, run: columns(i + 2) })),
  { key: 'bookmark', glyph: '↗', words: 'web bookmark link url address site embed', run: bookmark },
  // What an answer draws, each with a start drawn at once, the caret on the line after it (a page's in its text): a formula and what
  // visual answers draw (a page, its charts, diagrams, a map, a timeline, key figures) always, a score and slides while a skill of the
  // room writes them (widgets()). An ECharts chart has none: the page's charts are the same ones, in words people can change.
  { key: 'formula', glyph: '∑', words: 'formula equation math latex', ...widget('```math\na^2 + b^2 = c^2\n```') },
  ...STARTS.map(({ markdown, ...item }) => ({ ...item, ...widget(markdown) })),
  { key: 'score', glyph: '♪', words: 'music score tune notes sheet abc', ...widget('```abc\nX:1\nM:4/4\nL:1/4\nK:C\nC D E F | G A B c |\n```') },
  { key: 'slides', glyph: '▭', words: 'slides deck presentation slidev', ...widget('```deck\n# 1\n\n---\n\n## 2\n```') },
]
/** What "/" offers now, as the room's skills change: the blocks an answer draws only as it can (`kind`), and a table view once Tables is found. */
const widgets = () => ITEMS.filter(({ kind }) => !kind || ['math', 'list', ...PAGES].includes(kind) || declared.value.has(kind) || (kind === 'table' && loaded.value.has('tables')))
/** The headings "/" puts its rows under, in its order, and the keys each holds: what an answer draws comes last. Those chosen last, three, are kept on this device, never in the file. */
const GROUPS = /** @type {[string, RegExp][]} */ ([['text', /^(text|heading\d|quote|callout|codeBlock)$/], ['lists', /^(bullets|numbers|tasks)$/], ['layout', /^(table|tableView|divider|toc|columns\d|bookmark)$/], ['drawn', /./]]), LATELY = 'app.slash'
/** What a block can be turned into from its grip's menu, which puts the rest below it (blocks.js). */
const TURNS = ITEMS.filter((item) => !('kind' in item) && !/^(table|divider|toc|callout|bookmark|columns\d)$/.test(item.key))

// What the bubble over a selection puts on (bubble.js).
const FORMATS = [
  { key: 'bold', glyph: 'B', type: M.strong, keys: 'B' },
  { key: 'italic', glyph: 'I', type: M.em, keys: 'I' },
  { key: 'strike', glyph: 'S', type: M.del, keys: 'Shift+X' }, { key: 'codeBlock', glyph: '‹›', type: M.code, keys: 'E' },
]
/**
 * A typed address as a link's: https:// added when it has no scheme, mailto: for an e-mail
 * address, a place in the file kept; never an address that runs (safeHref). @param {string} typed
 */
function linkHref(typed) {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return null
  if (/^([a-z][a-z\d+.-]*:|#|\/)/i.test(text)) return safeHref(text)
  if (/^[^@/]+@[^@/]+\.[^@/]+$/.test(text)) return `mailto:${text}`
  return /^[^/]+\.[a-z]{2,}(\/|$)/i.test(text) ? `https://${text}` : null
}

const RULES = inputRules({ rules: [
  textblockTypeInputRule(/^(#{1,6})\s$/, N.heading, (match) => ({ level: match[1].length })),
  wrappingInputRule(/^\s*>\s$/, N.blockquote),
  wrappingInputRule(/^\s*([-+*])\s$/, N.bullet_list, (match) => ({ bullet: match[1] })),
  wrappingInputRule(/^(\d+)([.)])\s$/, N.ordered_list, (match) => ({ order: Number(match[1]), delim: match[2] }), (match, node) => node.childCount + node.attrs.order === Number(match[1])),
  textblockTypeInputRule(/^```([\w-]*)\s$/, N.code_block, (match) => ({ lang: match[1] })),
  // "---" alone on a line is a divider, as Markdown reads it, and the caret goes to the line after it.
  new InputRule(/^(---|\*\*\*|___)$/, (state, match, start, end) => {
    const $start = state.doc.resolve(start)
    if ($start.depth !== 1 || $start.parent.type !== N.paragraph || state.doc.resolve(end).parentOffset !== $start.parent.content.size) return null
    const tr = state.tr.replaceWith($start.before(), $start.after(), [N.horizontal_rule.create({ markup: match[1] }), N.paragraph.create()])
    return tr.setSelection(TextSelection.create(tr.doc, $start.before() + 2))
  }),
] })

// A line with no letter yet (empty, a slash, a number) reads as the document does, where dir="auto"
// would make it left to right: in Arabic, a new line starts on the right. Every line gets its dir
// here, as ProseMirror drops an attribute a decoration had set rather than give back toDOM's. A list or a
// quote takes its first letter's, its bullets and boxes on that side: dir="auto" passes over lines with a dir.
// A note's own mark ([!TIP]) is no letter of its text. A line takes its language where Jean is sure of it (ui/dom.js), never in the file, read
// once for as long as the line and the page's language stay.
let langs = new WeakMap(), langsIn = ''
const direction = new Plugin({
  props: {
    decorations(state) {
      const dir = document.documentElement.dir || 'ltr'
      if (langsIn !== (langsIn = document.documentElement.lang)) langs = new WeakMap()
      // The empty line the caret is on, at the top or in a column and not asking for an address, says what "/" adds there.
      const { $from, empty } = state.selection
      const hint = empty && $from.parent.type === N.paragraph && !$from.parent.content.size && ($from.depth === 1 || $from.node(-1).type === N.column) && askKey.getState(state) !== $from.before() ? $from.before() : -1
      /** @type {Decoration[]} */
      const list = []
      state.doc.descendants((node, pos) => {
        const letter = /\p{L}/u.exec(node.textContent.replace(/^\[!\w+\]/, ''))?.[0]
        if (/^(bullet_list|ordered_list|blockquote|table)$/.test(node.type.name)) list.push(Decoration.node(pos, pos + node.nodeSize, { dir: letter ? (RTL.test(letter) ? 'rtl' : 'ltr') : dir }))
        if (!node.isTextblock) return true
        const lang = letter && !node.type.spec.code && (langs.get(node) ?? langs.set(node, langOf(node.textContent)).get(node))
        // The title, empty, says what it is for.
        if (!node.type.spec.code) list.push(Decoration.node(pos, pos + node.nodeSize, { dir: letter ? (RTL.test(letter) ? 'rtl' : 'ltr') : dir, ...(letter && { 'data-typed': '' }), ...(lang && { lang }), ...(node.type === N.title ? { 'data-placeholder': t('untitled'), 'aria-level': '3', ...(!node.textContent && { 'aria-label': t('untitled') }) } : pos === hint && { 'data-placeholder': t('hint') }), ...(node.type === N.heading && { 'aria-level': String(node.attrs.level + 2) }) }))
        return false
      })
      return DecorationSet.create(state.doc, list)
    },
  },
})

// The first line of a document is its title, a node of its own (markdown.js): first, text alone, nothing before it, never
// another kind; empty, it isn't written, so an empty document stays empty in its file until something is written. Blocks let go on it
// go after it.
/** @type {(view: EditorView, event: DragEvent, slice: Slice, moved: boolean) => boolean} */
function belowTitle(view, event, slice, moved) {
  const $at = view.state.doc.resolve(view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? 0), tr = view.state.tr
  if ($at.parent.type !== N.title || slice.openStart || !slice.content.firstChild?.isBlock) return false
  if (moved) tr.deleteSelection()
  view.dispatch(tr.insert(tr.mapping.map(view.state.doc.firstChild?.nodeSize ?? 0), slice.content).scrollIntoView())
  return true
}

// ── An editor ─────────────────────────────────────────────────────────────────────────────────────────
/**
 * A document's editor in `box`: `write` for each change, `keep` for a picture pasted, `tell` for what the brain hears with the next message, `say` for what its pane's head and the box say (how a write went, the title scrolled past, where the person is in it), `asking` as they ask from it, Jean's
 * changes left to decide `held` as it opens and given to `hold`, and `pictures`, the addresses it draws the user's pasted ones from, given back with each write.
 * @param {HTMLElement} box @param {{ name: string, path?: string, markdown: string, pictures?: string, write: (markdown: string, pictures: string) => Promise<void>, keep: Keep, tell: (context: string) => void, say?: (what: { saved?: string, past?: boolean, picked?: string, here?: string, place?: string }) => void, asking?: () => void,
 *   held?: { markdown: string, notes?: string[], said?: string[] } | null, hold?: (left: { markdown: string, notes: string[], said: string[] } | null) => void }} file
 */
export function create(box, { name: given, path, markdown: text, pictures, write, keep, tell, say, asking, held, hold }) {
  brought.clear()
  for (const src of pictures?.split(' ') ?? []) if (src) brought.add(src)
  unlock('layouts')
  const review = el('div', { class: 'review-slot' }), track = el('div', { class: 'review-marks', 'aria-hidden': 'true' }), failed = review.appendChild(el('div', { class: 'doc-unsaved', role: 'alert' }))
  const live = el('p', { class: 'visually-hidden', role: 'status' }), mount = el('div', { class: 'doc-wrap' })
  box.append(track, review, mount, live)
  /** @param {string} said */
  const announce = (said) => { live.textContent = ''; setTimeout(() => { live.textContent = said }, 50) }

  const read = titled(parse(text)), { sources } = read
  /** A text as the editor holds it, what it was read from kept: Jean's version with the title it left out, `keep`. @param {string} text @param {PMNode} [keep] */
  const reading = (text, keep) => { const next = titled(parse(text), keep); sources.merge(next.sources); return next.doc }
  let tally = { accepted: 0, rejected: 0 }
  /** Jean's words for its last changes, which the bar says while none sits on a change, their count not being the changes'. @type {string[]} */
  let round = held?.said ?? []
  /** The change the bar says: the one its arrows went to last, `reached`, else the one in view; and the pane's view, which scrolls, once the document is in it. @type {number | null} */
  let current = null, reached = false, past = false, pane = /** @type {Element | null} */ (null)

  /** Jean's changes decided all at once, which Undo or ⌘Z gives back until the document changes. @type {{ kind: string, was: Change[], doc: PMNode, had: typeof tally } | null} */
  let last = null
  const back = () => {
    if (last?.doc !== view.state.doc) return false
    const { kind, was, had } = /** @type {NonNullable<typeof last>} */ (last)
    if (kind === 'accept') undo(view.state, view.dispatch)
    view.dispatch(view.state.tr.setMeta(suggestionKey, { set: was }).setMeta('addToHistory', false))
    ;[tally, last] = [had, null]
    return tell(''), view.focus(), true
  }

  /** @param {'accept' | 'reject'} kind @param {number[]} ids @param {boolean} [all] the bar's, said with an Undo */
  function act(kind, ids, all) {
    const was = pending(view.state), had = { ...tally }
    const from = was.find((change) => ids.includes(change.id))?.from ?? 0
    const onIt = ids.includes(Number(document.activeElement?.closest('.suggest')?.getAttribute('data-change')))
    ;(kind === 'accept' ? accept : reject)(view, ids)
    // Accepted, a block an answer draws shows as it now is: the caret before it rather than in its text.
    const at = view.state.selection.$head.depth ? view.state.selection.$head.before(1) : -1
    if (at >= 0 && /** @type {HTMLElement | null} */ (view.nodeDOM(at))?.matches('.drawn.is-drawn')) view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(at), -1)))
    tally[kind === 'accept' ? 'accepted' : 'rejected'] += ids.length
    if (all) notify(t(kind === 'accept' ? 'acceptedAll' : 'rejectedAll'), { label: translate('memory.undo'), run: back, undo: true })
    else announce(t(kind === 'accept' ? 'accepted' : 'rejected'))
    const left = pending(view.state)
    // The keyboard goes on to the next change from the one decided.
    if (left.length && onIt) reach(left.find((change) => change.from >= from) ?? left[0])
    else if (!left.length || !box.contains(document.activeElement)) view.focus()
    if (!left.length) tell(`Of the changes suggested to ${name()}, the user accepted ${tally.accepted} and rejected ${tally.rejected}.`)
    last = all ? { kind, was, doc: view.state.doc, had } : null
  }

  // The project's collections, which "/" offers by name, read again a moment apart, the menu drawn again with them.
  let known = /** @type {{ path: string, name: string }[]} */ ([])
  let asked = 0
  const collections = () => {
    if (!loaded.peek().has('tables')) return []
    if (Date.now() - asked > 2000) {
      asked = Date.now()
      import('../tables/tables.js').then(({ kept }) => kept()).then((all) => { known = all; if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(slashKey, {})) })
    }
    return known.map(({ path, name }) => ({ key: path, name, typed: true, glyph: '⊞', words: `collection ${t('collection')}`, run: holding(path) }))
  }
  // All the project's creations, which "[[" offers (D575), read again a moment apart: a collection or a picture drawn where the line is, as "/" puts one, any other referred to.
  let made = /** @type {Creations} */ ([])
  let looked = 0
  const creations = () => {
    if (Date.now() - looked > 2000) {
      looked = Date.now()
      import('../../ui/creations.js').then(({ creationsHere }) => creationsHere()).then((all) => { made = all; if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(refKey, {})) })
    }
    return made.flatMap((item) => (item.path === path ? [] : [{ key: item.path, name: item.name, glyph: KINDS[item.kind.id] ?? '↗', words: item.kind.id, run: item.kind.id === 'tables' ? holding(item.path) : item.kind.id === 'pictures' ? picture(item.link.uri, item.name) : reference(item.link.uri, item.name) }]))
  }

  // Who a line is for and a day, "@"'s (./mentions.js), the document named by its title.
  /** Its name: its title as it is now, else the one it was made under. */
  const name = () => view.state.doc.firstChild?.textContent || given
  const said = mentions({ label: t, announce, path, name })
  const lately = () => (localStorage.getItem(mine(LATELY)) ?? '').split('\n')
  const plugins = [
    // First, so that its Enter, Tab and arrows come before the keymaps' while it is open.
    // Its first row asks the assistant, who hears where the line is; then those chosen last, then each under its group's heading.
    slashMenu({ items: () => {
      const all = [...widgets(), ...collections()].map((item) => { const at = GROUPS.findIndex(([, keys]) => keys.test(item.key)); return { ...item, at, group: GROUPS[at][0] } }).sort((a, b) => a.at - b.at)
      return [{ key: 'ask', glyph: icon(SPEECH, 1.5), words: 'ask ai write', run: (/** @type {EditorState} */ _state, /** @type {unknown} */ go) => (go && setTimeout(ask), true) }, ...lately().flatMap((key) => all.find((item) => item.key === key && !('typed' in item)) ?? []).map((item) => ({ ...item, group: 'lately', lately: true })), ...all]
    }, label: t, announce, chose: (key) => key === 'ask' || localStorage.setItem(mine(LATELY), [key, ...lately().filter((one) => one !== key)].slice(0, 3).join('\n')) }),
    slashMenu({ items: creations, label: t, announce, key: refKey, trigger: /[[［]{2}([^\]］\n]{0,32})$/, id: 'refs', name: () => translate('creations.title') }),
    said.plugin, keymap({ Enter: said.change }), grid({ label: t }),
    bookmarks({ href: linkHref, label: t, announce }),
    bubble({ formats: FORMATS, link: M.link, href: linkHref, label: t, mac: MAC, tabbable: (state) => !itemDepth(state.selection) && !isInTable(state), wrong: (said) => notify(said, { alert: true }), ask: () => ask() }),
    blocks({ label: t, announce, mac: MAC, kinds: TURNS, adds: () => widgets().filter((item) => !TURNS.includes(item)) }),
    inPlace,
    contents,
    RULES,
    keymap({ ...KEYS, 'Mod-s': () => (flush(), true), 'Mod-z': (state, dispatch) => back() || undo(state, dispatch) }),
    keymap(baseKeymap),
    keymap({ Backspace: edge(-1), Delete: edge(1) }),
    history(),
    // In the look's colour (editor.css), not black, which a dark page hides.
    dropCursor({ color: false, width: 2 }),
    gapCursor(),
    tableEditing(),
    suggestions({ strings: () => ({ accept: t('accept'), reject: t('reject'), before: t('before'), added: t('added'), gone: t('gone'), changed: t('suggests', { n: 1 }) }),
      act, changed: (changes) => { showReview(changes); later(keepLeft, 300) }, form: forms }),
    direction,
  ]

  // A document with nothing under its title offers a start there: what "/" adds, unless its empty line says so, asking for a draft in the box, its example selected
  // for the person's own words, as other kinds are asked for (ui/creations.js), or a file's text (asMarkdown() in caps/files/texts.js: Markdown, text, Word old and new,
  // OpenDocument, Rich Text, a PDF), under its own title, else the one typed, else its file's name, the starts dimmed while it is read; one that can't be read says so.
  // Gone at the first letter, and while Jean's changes show.
  const starts = el('div', { class: 'doc-starts' }), bare = ({ doc } = view.state) => doc.childCount < 3 && doc.content.size === (doc.firstChild?.nodeSize ?? 0) + (doc.childCount - 1) * 2 && !pending(view.state).length
  const drafted = () => (asking?.(), import('../../ui/creations.js').then(({ ask }) => ask('documents.draft', 'documents.example')))
  const fromFile = () => Object.assign(document.createElement('input'), { type: 'file', accept: '.md,.markdown,.txt,.docx,.doc,.odt,.rtf,.pdf', onchange: async (/** @type {Event} */ event) => {
    const file = /** @type {HTMLInputElement} */ (event.target).files?.[0], text = file && await (starts.inert = true, import('../files/texts.js')).then(async ({ asMarkdown }) => asMarkdown(file.name, new Uint8Array(await file.arrayBuffer()), !view.state.doc.firstChild?.content.size)).catch(() => null).finally(() => (starts.inert = false))
    if (text?.trim()) view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, reading(text, view.state.doc.firstChild ?? undefined).content)), view.focus()
    else if (file) notify(translate(text === '' ? 'files.noText' : 'files.failed', { name: file.name }), { alert: true })
  } }).click()
  const start = (/** @type {string} */ key, /** @type {string} */ glyph, /** @type {() => unknown} */ onclick) => Object.assign(el('button', { type: 'button' }, icon(glyph, 1.5), t(key)), { onclick })

  const me = free('doc')
  /** @param {EditorState} state */
  const attributes = (state) => ({ id: me, class: 'doc prose', role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('document', { file: state.doc.firstChild?.textContent || given }), 'aria-description': t('leave'), spellcheck: 'true' })

  // A table scrolls sideways in a box of its own, so a wide one never widens the pane.
  const views = () => ({ ...drawnViews((node) => new TableView(node, 64)), toc: contentsView(t), ...said.views })
  words.done = t('done')
  const view = new EditorView(mount, {
    state: EditorState.create({ doc: read.doc, plugins }),
    attributes,
    nodeViews: views(),
    clipboardSerializer: COPY,
    // Text that reads as Markdown, as Markdown, but with ⇧.
    clipboardTextParser: (text, $at, plain) => /** @type {Slice} */ (plain ? null : pasted(text, $at)),
    handlePaste: (view, _event, slice) => (bring(view, slice.content, keep), false),
    handleDrop: belowTitle,
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      starts.hidden = !bare()
      if (tr.docChanged) later(save, 300)
      // Changed since: the changes decided all at once stay so, and their Undo goes.
      if (tr.docChanged && last) { if (/** @type {{ run?: () => void } | undefined} */ (app.toast.peek()?.action)?.run === back) app.toast.value = null; last = null }
      if (tr.selectionSet || tr.docChanged) later(select, 250)
    },
    handleDOMEvents: {
      // A link in the document is text to change: a click puts the caret in it, as anywhere else; with ⌘ or Ctrl, it opens. A reference opens, and
      // a tag opens Creations' page finding it, as Obsidian's search does (D576).
      click(_view, event) {
        const ref = /** @type {HTMLElement} */ (event.target).closest?.('.ref')
        if (ref) return event.preventDefault(), follow(ref.getAttribute('data-uri') ?? ''), true
        const tag = /** @type {HTMLElement} */ (event.target).closest?.('.tag')
        if (tag) return event.preventDefault(), import('../../ui/creations.js').then(({ seek }) => seek(tag.getAttribute('data-tag') ?? '')), true
        const link = /** @type {HTMLElement} */ (event.target).closest?.('a[href]')
        if (!link) return false
        event.preventDefault()
        const href = safeHref(link.getAttribute('href') ?? '')
        if ((MAC ? event.metaKey : event.ctrlKey) && href && /^(https?|mailto):/i.test(href)) open(href, '_blank', 'noopener,noreferrer')
        return true
      },
      // A task's box, ticked or not, is its item's: the browser's own click, never ProseMirror's.
      mousedown: (_view, event) => Boolean(/** @type {Element} */ (event.target).closest?.('.task-box')),
      change(view, event) {
        const box = /** @type {HTMLInputElement} */ (event.target)
        const at = box.matches('.task-box input') ? view.posAtDOM(/** @type {Node} */ (box.closest('li')?.lastElementChild), 0) - 1 : -1
        // Any other field's change (a table's a document holds) is its own.
        if (at < 0 || view.state.doc.nodeAt(at)?.type !== N.list_item) return false
        view.dispatch(view.state.tr.setNodeMarkup(at, null, { ...view.state.doc.nodeAt(at)?.attrs, checked: box.checked }))
        return /** @type {HTMLElement | null} */ (view.nodeDOM(at))?.querySelector('input')?.focus(), true
      },
      // The browser's own Format menu: Bold, Italic and Strikethrough, as iOS offers them on a selection.
      beforeinput(view, event) {
        const command = /** @type {Record<string, Command>} */ ({ formatBold: toggleMark(M.strong), formatItalic: toggleMark(M.em), formatStrikeThrough: toggleMark(M.del) })[event.inputType]
        return Boolean(command) && (event.preventDefault(), command(view.state, view.dispatch))
      },
      // A paste's HTML, read in the sealed frame, never here: on the DOM's own event, as ProseMirror reads the HTML
      // before it asks handlePaste. Text alone is ProseMirror's own way, which builds its elements one by one.
      paste: (view, event) => taken(view, event, event.clipboardData, null, keep),
      // A drop of HTML from elsewhere, the same, and a creation's, `dropped`; a block moved inside the document is ProseMirror's, and files are Jean's, for the box.
      dragover: (view, event) => { view.dragging = event.dataTransfer?.types.includes(BLOCK) ? HOLD : view.dragging === HOLD ? null : view.dragging },
      drop: (view, event) => dropped(view, event) || (!view.dragging && taken(view, event, event.dataTransfer, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null)),
      // The keyboard gone elsewhere says what was typed last.
      blur: () => (flush(), false),
    },
  })

  mount.append(starts), (starts.hidden = !bare())

  /** @type {Record<string, ReturnType<typeof setTimeout>>} */
  const timers = {}
  /** @param {() => void} work @param {number} ms */
  function later(work, ms) { clearTimeout(timers[work.name]); timers[work.name] = setTimeout(work, ms) }

  /** Its Markdown, each table of contents `listed` as its headings, for what draws none. */
  const markdown = (listed = false) => serialize(listed ? withContents(view.state.doc) : view.state.doc, sources)
  // What the file holds as far as the editor knows, and its last writes, which never come back as changed elsewhere.
  let saved = text, wrote = /** @type {string[]} */ ([])
  function save() {
    const now = markdown()
    if (now === saved) return
    ;[saved, wrote] = [now, [now, ...wrote.slice(0, 3)]]
    const slow = setTimeout(saying, 1000, 'saving')
    write(now, [...brought].filter((src) => now.includes(src)).join(' ')).then(() => 'saved', () => { saved = ''; return 'unsaved' }).then((how) => (clearTimeout(slow), saying(how)))
  }
  /**
   * How the last write went, said in the pane's head; one that failed, in words here until one goes through, with Try again and Copy, the text being in this tab alone.
   * @param {string} how
   */
  function saying(how) {
    const button = (/** @type {string} */ key, /** @type {() => unknown} */ run) => Object.assign(el('button', { type: 'button', class: 'button' }, translate(key)), { onclick: run })
    // Said once, its buttons left where they are while writes go on failing: leaving the document for one writes again.
    if (how === 'saved') failed.replaceChildren()
    else if (how === 'unsaved' && !failed.firstChild) failed.append(el('p', {}, t('unsaved')), button('action.retry', flush), button('action.copy', () => navigator.clipboard.writeText(markdown(true)).then(() => notify(translate('toast.copied')))))
    say?.({ saved: how })
  }
  function flush() { clearTimeout(timers.save); save() }
  // The page going away says what was typed last.
  addEventListener('pagehide', flush)

  // Where the person is in it, which the brain hears with the next message and the box shows meanwhile: what is selected, else where the caret is, under which heading and in which line.
  let selected = false
  function select() {
    const { from, to, empty, $from } = view.state.selection, { doc } = view.state, at = $from.index(0), line = $from.depth ? $from.parent.textContent.trim() : ''
    if (!empty || selected) tell(empty ? '' : `Selected in ${name()}:\n\n${sliceMarkdown(doc, from, to)}`)
    selected = !empty
    let heading = ''
    for (let i = Math.min(at, doc.childCount - 1); i >= 0 && !heading; i--) if (/^(heading|title)$/.test(doc.child(i).type.name)) heading = doc.child(i).textContent.trim()
    say?.(empty ? { picked: '', here: heading || name(), place: `In ${name()}, the caret is ${heading ? `under the heading "${heading}", ` : ''}${line ? 'in' : 'on an empty line after'} the line "${(line || doc.textBetween(Math.max(0, from - 400), $from.depth ? $from.before(1) : from, '\n').trim().split('\n').pop() || '').slice(0, 160)}". "Here" means that place.` } : { picked: doc.textBetween(from, to, ' ').trim(), here: '', place: '' })
  }
  /** Asked from the document, by the bubble or "/": the box takes the keyboard, and says what Jean will hear of where the person is. */
  const ask = () => { clearTimeout(timers.select), select(), asking?.(), document.getElementById('prompt')?.focus() }

  /** What is left to decide, kept beside the document. */
  function keepLeft() {
    const left = pending(view.state)
    hold?.(left.length ? { markdown: serialize(proposal(view.state), sources), notes: left.map((change) => change.why), said: left.some((change) => change.why) ? [] : round } : null)
  }

  /** The bar over the changes (ui/review.js). @param {Change[]} changes */
  function showReview(changes) {
    if (!changes.some((change) => change.id === current)) current = null
    const at = changes.findIndex((change) => change.id === current), whys = changes.flatMap((change) => change.why || [])
    const all = changes.map((change) => change.id)
    if (changes.length && !review.firstElementChild) announce(t('suggests', { n: changes.length }))
    render(changes.length ? reviewBar({
      label: t('review'), count: t('suggests', { n: changes.length }), said: (whys.length ? whys : round).join(' · '), whole: !whys.length, at: at >= 0 ? t('change', { i: at + 1, n: changes.length }) : '', go: changes.length > 1 ? go : null,
      previous: t('previous'), next: t('next'), accept: () => act('accept', all, true), reject: () => act('reject', all, true), acceptAll: t('acceptAll'), rejectAll: t('rejectAll'),
    }) : nothing, review)
    later(mark, 50)
  }

  // Where the changes are: a mark for each along the pane's scroll edge, at its place in the document, which a press goes to as the bar's arrows do; the bar's own in
  // ink: the one the keyboard is on, else the first not scrolled past. Placed again as the changes, the pane's size or where it is scrolled to change.
  const again = () => later(mark, 50), sized = new ResizeObserver(again)
  function mark() {
    const changes = pending(view.state), bar = review.getBoundingClientRect()
    if (!pane && (pane = box.closest('.view'))) pane.addEventListener('scroll', again, { passive: true }), sized.observe(pane)
    const port = pane?.getBoundingClientRect(), under = port && bar.top - port.top < port.height / 2 ? bar.height : 0
    const places = changes.map((change) => view.dom.querySelector(`[data-change="${change.id}"]`)?.getBoundingClientRect() ?? bar), on = Number(document.activeElement?.closest('.suggest')?.getAttribute('data-change'))
    const seen = (/** @type {number} */ i) => Boolean(port && places[i].bottom > port.top + under + 8), now = changes.find((change, i) => change.id === on && seen(i) && places[i].top < /** @type {DOMRect} */ (port).bottom) ?? changes.find((_, i) => seen(i)) ?? changes.at(-1)
    track.replaceChildren(...(pane && port ? changes : []).map((change, i) => {
      const one = Object.assign(el('i', { class: 'review-mark', ...(change === now && { 'data-current': '' }) }), { onclick: () => reach(change) })
      return (one.style.insetBlockStart = `${under + (places[i].top - /** @type {DOMRect} */ (port).top + /** @type {Element} */ (pane).scrollTop) / /** @type {Element} */ (pane).scrollHeight * (/** @type {DOMRect} */ (port).height - bar.height)}px`), one
    }))
    if (now && now.id !== current) (current = now.id), (reached = false), showReview(changes)
    // Its title scrolled past, which its pane's head then says.
    const gone = Boolean(port && (view.dom.firstElementChild?.getBoundingClientRect().bottom ?? 0) < port.top + under)
    if (gone !== past) say?.({ past: (past = gone) })
  }

  /** A change in view, the keyboard on its Accept. @param {Change} change */
  function reach(change) {
    [current, reached] = [change.id, true]
    showReview(pending(view.state))
    const button = /** @type {HTMLElement | null} */ (view.dom.querySelector(`[data-change="${change.id}"] .suggest-accept`))
    button?.focus()
    button?.closest('.suggest')?.scrollIntoView({ block: 'nearest' })
  }

  /** @param {1 | -1} step */
  function go(step) {
    const changes = pending(view.state), at = changes.findIndex((change) => change.id === current)
    // The one in view first, then on from it.
    if (changes.length) reach(changes[at < 0 ? (step > 0 ? 0 : changes.length - 1) : reached || step < 0 ? (at + step + changes.length) % changes.length : at])
  }

  // A key with ⌘ (Ctrl) the document acted on is its alone: ⌘B makes bold and leaves the drawer be, ⌘S saves it and no copy of the task.
  view.dom.addEventListener('keydown', (event) => { if (event.defaultPrevented && (MAC ? event.metaKey : event.ctrlKey)) event.stopPropagation() })

  // ⌘Z and ⌘⇧Z from the bar or a change's row undo and redo in the document.
  box.addEventListener('keydown', (event) => {
    if (!(MAC ? event.metaKey : event.ctrlKey) || event.key.toLowerCase() !== 'z' || event.isComposing || !/** @type {Element} */ (event.target).closest('.review-slot, .suggest-row')) return
    if (event.shiftKey || !back()) (event.shiftKey ? redo : undo)(view.state, view.dispatch)
    event.preventDefault()
  })

  // What "[[" offers, read as it opens, so that it has them at once, and again when it first opens (D575).
  creations()
  looked = 0

  // Jean's changes left to decide.
  if (held?.markdown) suggest(view, reading(held.markdown, view.state.doc.firstChild ?? undefined), held.notes)

  // Its words in Jean's language, again when it changes, the document drawn again with them.
  const stop = effect(() => {
    const was = words.done
    words.done = t('done')
    view.setProps({ attributes, ...(was !== words.done && { nodeViews: views() }) })
    showReview(pending(view.state))
    starts.replaceChildren(el('p', {}, t('hint')), start('ask', SPEECH, drafted), start('fromFile', FILE, fromFile))
  })

  return {
    view,
    markdown,
    flush,
    /** Jean's version, as changes, with Jean's words. @param {string} proposed @param {string[]} [notes] */
    suggest(proposed, notes) {
      tally = { accepted: 0, rejected: 0 }
      round = (notes ?? []).flatMap((one) => String(one).trim() || [])
      const changes = suggest(view, reading(proposed, view.state.doc.firstChild ?? undefined), notes)
      return changes ? `Shown as ${changes} changes for the person to accept or reject.` : 'Nothing differs.'
    },
    /**
     * Its file as it is now, changed elsewhere (Sync, another tab): what changed there comes in where it is, out of ⌘Z's way,
     * with what was typed here since the last save. Whether anything came in. @param {string} file
     */
    take(file) {
      if (file === saved || wrote.includes(file)) return false
      const next = reading(merge3(saved, markdown(), file) ?? file), { content } = view.state.doc
      ;[saved, wrote] = [file, []]
      // Only the blocks between what the two share at their start and end are replaced, so the caret stays where it was.
      const start = content.findDiffStart(next.content), { a, b } = content.findDiffEnd(next.content) ?? { a: 0, b: 0 }, over = Math.max(0, Number(start) - Math.min(a, b))
      if (start !== null) view.dispatch(view.state.tr.replace(start, a + over, next.slice(start, b + over)).setMeta('addToHistory', false))
      return true
    },
    /** Where the person is in it, told no more until they move. */
    hush() { if (selected) tell(''); selected = false; say?.({ picked: '', here: '', place: '' }) },
    /** Its title renamed. @param {string} name */
    retitle(name) {
      view.dispatch(view.state.tr.insertText(name, 1, (view.state.doc.firstChild?.nodeSize ?? 2) - 1))
    },
    destroy() {
      flush()
      for (const timer of [timers.keepLeft, timers.mark]) clearTimeout(timer)
      keepLeft(), stop(), sized.disconnect(), pane?.removeEventListener('scroll', again), removeEventListener('pagehide', flush), view.destroy()
    },
  }
}
