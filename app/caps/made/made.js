// SPDX-License-Identifier: MIT
// Things Jean made: files the brain writes (a Word document, a spreadsheet, a text file),
// kept in the project's files and shown under the answer, ready to save (D119); an answer
// copied as rich text (pastes formatted into Word, Outlook and Google Docs), shared, downloaded as a
// web page or a Word document, its tables as CSV (opens in Excel), or printed alone. Browser features
// only; no file-format library. A Word file and a print wear the look here (./paper.js, D601, D663).
import { html, nothing, render, svg } from 'lit-html'
import { lexed } from '../layouts/shapes.js'
import { signal } from '@preact/signals-core'
import { Element, define } from '../../ui/base.js'
import { register, loaded, slots } from '../../ui/caps.js'
import { app, notify, conversationOf, currentFiles } from '../../ui/state.js'
import { save } from '../../ui/save.js'
import { act } from '../../ui/acts.js'
import { icon, icons } from '../../ui/menu-icons.js'
import { addFile, fileText, fileTitle, splitPages, taskFiles, picturesPlaced } from '../../core/files.js'
import { callsIn, filesMade, isPicture, latestOf, nextVersion, versionsOf, titleOf } from '../../core/events.js'
import { t, locale, intlLocales, formatBytes, useStrings } from '../../core/i18n.js'
import { languageOf } from '../../ui/language.js'
import { offerOnce } from '../../ui/discovery.js'
import { all as creations } from '../../ui/creations.js'
import { dress, downloadWord, wordLook, picturesIn } from './paper.js'
import { copyRich } from './ways.js'
import { onPaper } from '../../ui/kit.js'

// An answer's More options say Download and Web page in the words of a pane's menu (ui/out.js, D683).
await useStrings('out')

/** @typedef {import('../../core/events.js').MadeFile} MadeFile what a call that made a file records (`_meta.file`), with its version (D164) */

// ─── Writing files ───────────────────────────────────────────────────────────

/**
 * Files made in the conversation a call works for, oldest first: those of earlier answers, then
 * this one's, the computer's pages included (D164).
 * @param {AbortSignal} [signal] its run's @returns {MadeFile[]}
 */
function madeFiles(signal) {
  const conversation = conversationOf(signal)
  return filesMade(callsIn(conversation?.records ?? [], conversation?.turn?.steps))
}

/**
 * What edit changes, oldest first: the files written here, and the workbooks the user shared, cell by cell (D229); the
 * computer changes its own, in /workspace. @param {AbortSignal} [signal] its run's @returns {(MadeFile & { shared?: boolean })[]}
 */
function editable(signal) {
  const conversation = conversationOf(signal), records = conversation?.records ?? [], steps = conversation?.turn?.steps
  const [written, shared] = /** @type {Set<unknown>[]} */ ([new Set(callsIn(records, steps).map((call) => call._meta?.file)), new Set(currentFiles(signal).filter((link) => /\.xlsx$/i.test(link.name)))])
  return taskFiles(records, steps).flatMap((file) => (written.has(file) ? [/** @type {MadeFile} */ (file)] : shared.has(file) ? [{ mimeType: '', size: 0, ...file, shared: true }] : []))
}

/**
 * Makes the file and keeps it in the project's files like a shared one, with what the brain
 * wrote as its text, so it can be changed later, a workbook's with what each formula came to, which read and search_files show
 * and edit reads past; or keeps a workbook changed cell by cell, with
 * what Files reads as its text (D229). The call records it; the answer shows it. A workbook's `checks` say what its formulas come to
 * that the brain should fix: errors, loops, formulas kept as text.
 * @param {string} name @param {string | { bytes: Uint8Array, mimeType: string, pages: string[], checks?: string }} content
 * @param {import('../../core/loop.js').ToolContext} ctx
 */
async function keep(name, content, ctx) {
  // The writers load with the first file made, not with the first message.
  const { makeFile, paperFor } = await import('./formats.js'), word = /\.docx$/i.test(name), conversation = conversationOf(ctx.signal)
  // A Word file holds the task's pictures it names, the user's or those made, as a document does.
  const placed = typeof content === 'string' && word ? picturesPlaced(content, taskFiles(conversation?.records ?? [], conversation?.turn?.steps).filter(isPicture)) : content
  const { name: kept, mimeType, bytes, checks = '', pages = [/** @type {string} */ (content)] } = typeof placed === 'string' ? await makeFile(name, placed, { paper: paperFor(navigator.language), look: word ? await wordLook() : /\.xlsx$/i.test(name) ? await onPaper() : null,
    ...(word && { pictures: await picturesIn(placed) }) }) : { name, ...placed }
  const link = await addFile(app.fs, { projectDir: app.projectDir, name: kept, mimeType, bytes, pages, by: 'jean' })
  // Each version is a file of its own, by its content, and the earlier ones stay where they are (D164).
  const version = nextVersion(madeFiles(ctx.signal), kept, link.uri)
  // A document written again could be kept and changed beside the conversation (D485).
  if (version > 1 && /\.(md|docx)$/i.test(kept)) offerOnce('documents', true)
  ctx.meta.file = /** @type {MadeFile} */ ({ uri: link.uri, name: kept, mimeType, size: bytes.length, version })
  return { kept, version, checks: checks && ` ${checks}` }
}

/** @type {import('../../core/loop.js').Tool} */
const writeTool = {
  spec: {
    name: 'write',
    description: [
      'Make a file the user can save, or replace one you made. Its extension says what it is:',
      '.docx, a Word document, written in Markdown (headings, lists, tables, bold, links);',
      '.xlsx, any spreadsheet (a budget, a plan, a list), written as CSV, or as Markdown tables, each under a heading that names its sheet:',
      'numbers plain (1234.5, 25%), dates as 2026-10-03, formulas in English (=SUM(B2:B9)), each figure\'s unit in its head or a Unit column (k€, %, x), from which its format, totals and colours follow;',
      'under a table, a ```json block can add {"charts":[{"type":"bar|stacked|line|doughnut","title":"…","series":["Revenue"]}],"rules":{"DSCR":{"green":">=1.3","red":"<1.2"}},"choices":{"Scenario":["Base","Low"]},"tab":"#2E5AAC","fit":true},',
      'naming cells by a row\'s label, a column\'s head or a range (B2:F2), on another sheet as Sheet!Revenue;',
      'a Gantt chart as columns for task, phase (a few, each over several tasks), start and end, then a column per month or week headed by its first day (2027-01-01) and left empty, which fills in as bars in each phase\'s colour;',
      'or any text file, as it is (.md, .html, .svg, .json, .ics, .tex, .py…; .csv only when asked for).',
      'Unless they ask for a file, make or offer instead: a table to keep track of something, a design to print or post, pictures for a picture or illustration. Three documents or more at once: offer helpers before the first.',
    ].join(' '),
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The file name with its extension, in the user\'s language, e.g. "Sales report.docx"' },
        content: { type: 'string', description: 'What it holds' },
      },
      required: ['name', 'content'],
    },
  },
  kind: 'edit',
  title: (args) => `Write ${args?.name ?? ''}`,
  run: async (args, ctx) => {
    const { kept, version, checks } = await keep(String(args?.name ?? ''), String(args?.content ?? ''), ctx)
    return `Saved ${kept}. It shows under your answer, ready to save${version > 1 ? `, as version ${version}: the earlier ones stay under theirs` : ''}.${checks}`
  },
}

/** @type {import('../../core/loop.js').Tool} */
const editTool = {
  spec: {
    name: 'edit',
    description: "Change part of a file you made with write, or of a workbook the user shared: replace a passage, quoted exactly as you read it, with new text. A workbook you didn't write reads a row a line from row 1, its cells apart by tabs from column A, a formula as =… → what it came to, which Excel works out again. The passage must be there once, within one row of such a workbook. The user gets the new version.",
    parameters: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'The file\'s name' },
        old: { type: 'string', description: 'The passage, exactly as it is now' },
        new: { type: 'string', description: 'What replaces it; empty to remove it' },
      },
      required: ['file', 'old', 'new'],
    },
  },
  kind: 'edit',
  title: (args) => `Edit ${args?.file ?? ''}`,
  locations: (args) => [{ path: String(args?.file ?? '') }],
  run: async (args, ctx) => {
    const files = editable(ctx.signal), wanted = String(args?.file ?? '').trim().toLowerCase()
    const made = files.findLast((file) => file.name.toLowerCase() === wanted)
    if (!made) throw new Error(`No file named "${args?.file}" was made in this conversation, nor a workbook shared. Those you can change: ${[...new Set(files.map((file) => file.name))].join(', ') || 'none'}. Use write to make it.`)
    const { replaceOnce, bare, XLSX } = await import('./formats.js')
    // As it is now: a workbook holds the copy the user last changed it into in its pane (D229).
    const found = { ...made, mimeType: made.mimeType || XLSX, uri: latestOf(conversationOf(ctx.signal)?.records ?? [], made.uri) }, text = await fileText(app.fs, app.projectDir, found.uri)
    if (text === null) throw new Error(`${found.name} is no longer on this device.${made.shared ? '' : ' Use write to make it again.'}`)
    const workbook = /\.xlsx$/i.test(found.name), pages = splitPages(text)
    // A workbook reads with what its formulas came to, which the passage may quote or not: no part of what changes.
    const [old, replacement] = [String(args?.old ?? ''), String(args?.new ?? '')], plain = (/** @type {string} */ part) => (workbook ? bare(part) : part)
    if (old !== replacement && plain(old) === plain(replacement)) throw new Error('That changes only what a formula comes to, which follows from the cells it uses: change those, or the formula.')
    // A workbook shared, or changed in its pane, has what Files reads as its text: it changes cell by cell, the rest kept as it is (D229).
    const changed = workbook && pages[0]?.startsWith('Sheet: ') ? await changeCells(found, old, replacement, replaceOnce) : replaceOnce(plain(pages.join('\n')), plain(old), replacement, found.name)
    const { kept, version, checks } = await keep(found.name, changed, ctx)
    return `Changed ${kept}. The new version${version > 1 ? `, version ${version},` : ''} shows under your answer, and ${made.shared ? 'the one the user shared stays as it was' : 'the earlier one stays under its own'}.${checks}`
  },
}

/**
 * A workbook's cells changed by a passage of how it reads (D229), with what Files reads of it now.
 * @param {MadeFile} file @param {string} old @param {string} replacement @param {typeof import('./formats.js').replaceOnce} replaceOnce
 */
async function changeCells(file, old, replacement, replaceOnce) {
  const bytes = await app.fs.readBytes(`${app.projectDir}/${file.uri}`)
  if (!bytes) throw new Error(`${file.name} is no longer on this device. Use write to make it again.`)
  const cells = await import('../files/cells.js'), changed = await cells.replaceInSheet(bytes, old, replacement, file.name, replaceOnce)
  return { bytes: changed, mimeType: file.mimeType, pages: (await (await import('../files/extract.js')).extractPages(file.name, changed)) ?? [], checks: await cells.checks(changed, file.name) }
}

register({
  id: 'made',
  tools: [writeTool, editTool],
  lines: [
    { name: 'write', line: 'make a file the user can save: .docx, .xlsx or text' },
    { name: 'edit', line: 'change part of a file you made, or of a workbook the user shared' },
  ],
  rules: ['Documents and spreadsheets the user asks for are files.', 'In files, write formulas with symbols, such as φ ≈ 1.618 or x², not LaTeX.'],
})

/** The kinds of file Jean and its computer make, by extension, each with its icon, and in words people use where there are some (any other shows its extension). */
const KINDS = /** @type {Record<string, string>} */ ({ docx: 'document', xlsx: 'sheet', csv: 'sheet', tsv: 'sheet', html: 'page', htm: 'page', svg: 'drawing', txt: 'text', md: 'text', markdown: 'text',
  png: 'picture', jpg: 'picture', jpeg: 'picture', gif: 'picture', webp: 'picture', pdf: 'pdf', pptx: 'slides', ics: 'event', vcf: 'contact',
  json: 'code', xml: 'code', yaml: 'code', yml: 'code', css: 'code', js: 'code', py: 'code', sql: 'code', tex: 'code' })
const WORDS = /** @type {Record<string, string>} */ ({ document: 'made.kind.document', sheet: 'made.kind.sheet', page: 'made.kind.page', drawing: 'made.kind.drawing', design: 'made.kind.design', game: 'made.kind.game', text: 'made.kind.text', picture: 'files.picture' })
const TILES = /** @type {Record<string, unknown>} */ ({ game: icon(svg`<path d="M7.5 7h9a4.5 4.5 0 0 1 4.4 5.4l-1 4.4a2.3 2.3 0 0 1-4 1L14 16h-4l-1.9 1.8a2.3 2.3 0 0 1-4-1l-1-4.4A4.5 4.5 0 0 1 7.5 7zM8 10v4M6 12h4M15.5 10.5v.01M17.5 13v.01"/>`), document: icons.file, sheet: icons.table, page: icons.globe, drawing: icons.image, design: icons.image, text: icons.note, picture: icons.image, contact: icons.person, code: icons.code, pdf: icons.pdf, slides: icons.slides,
  event: icon(svg`<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><circle cx="8" cy="14" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="14" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="14" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="17.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="17.5" r="1" fill="currentColor" stroke="none"/>`) })

/**
 * A file Jean made, under the answer: a card with its name, the kind of file it is and its size,
 * opened beside the task (D126) or saved. A web page opens in the browser once it is on, where its
 * links lead on and the other files of /workspace it uses come along (D172). A game plays beside the
 * task, named as it is now, a picture of it being played across the card (D648). A picture is its own
 * tile, and so is a drawing (.svg), where its scripts never run.
 */
class FileMade extends Element {
  // A newer version of the file can take this one's place under the answer.
  static observedAttributes = ['uri', 'name', 'type', 'size', 'version']
  #url = ''

  render() {
    const name = this.getAttribute('name') ?? '', type = this.getAttribute('type') ?? ''
    const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '', uri = this.getAttribute('uri') ?? ''
    // A design is a drawing too, named as Creations names it (D572); a game is as Creations has it (D648).
    const kind = /^designs\//.test(uri) ? 'design' : /^games\//.test(uri) ? 'game' : KINDS[ext]
    const game = kind === 'game' ? creations.value.find((one) => one.path === uri) : undefined, title = game?.name ?? (kind === 'game' ? name.replace(/\.game\.html$/i, '') : name)
    const label = t('made.save', { name })
    // Its version, once its task, another's in its pane (caps/split), has more than one of the file (D164).
    const versions = versionsOf(filesMade(callsIn((/** @type {{ task?: typeof app.current.value }} */ (this.closest('app-conversation'))?.task ?? app.current.value)?.records ?? [], app.live.value?.turn.steps)), name)
    const version = Number(this.getAttribute('version')) || 0
    const open = async () => (kind === 'page' && loaded.peek().has('browser')
      ? (await import('../browser/browser.js')).showMade({ uri, name })
      : (await import('../../ui/preview.js')).preview({ uri, name, title: kind === 'game' ? title : fileTitle(name), mimeType: type, ...(version && { version }) }, true))
    // The whole card opens the file for a pointer; its Open button is the one keyboards and screen readers reach.
    return html`<div class="file-card" @click=${(/** @type {MouseEvent} */ event) => /** @type {HTMLElement} */ (event.target).closest('button') || open()}>
      ${game?.picture ? html`<img class="file-picture" src=${game.picture} alt="">` : nothing}
      <span class="file-tile" aria-hidden="true">${this.#url ? html`<img src=${this.#url} alt="">` : TILES[kind] ?? icons.file}</span>
      <span class="file-about"><span class="file-name"><span dir="auto">${title}</span></span>
        <span class="file-meta"><span>${WORDS[kind] ? t(WORDS[kind]) : ext.toUpperCase()}</span><span>${formatBytes(Number(this.getAttribute('size')) || 0)}</span>${version && versions.length > 1 ? html`<span>${t('made.version', { n: version })}</span>` : nothing}</span></span>
      <button class="icon-button" aria-label=${label} @click=${() => this.#save(name, type)}>${icons.download}</button>
      <button class="button" aria-label=${t('sources.open', { name: title })} @click=${open}>${t('made.open')}</button>
    </div>`
  }

  connectedCallback() {
    super.connectedCallback()
    this.#preview()
  }

  attributeChangedCallback() {
    if (!this.isConnected) return
    render(this.render(), this)
    this.#preview()
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    URL.revokeObjectURL(this.#url)
    this.#url = ''
  }

  async #preview() {
    const uri = this.getAttribute('uri'), type = this.getAttribute('type') ?? ''
    const bytes = type.startsWith('image/') ? await this.#bytes() : null
    if (uri !== this.getAttribute('uri') || !this.isConnected) return
    URL.revokeObjectURL(this.#url)
    this.#url = bytes ? URL.createObjectURL(new Blob([/** @type {BlobPart} */ (bytes)], { type })) : ''
    render(this.render(), this)
  }

  /** What it holds now: a workbook the user changed in its pane, the copy they changed it into (D229); a design, its faces and pictures inside it (D572); a game, its engine (D648). */
  #bytes() {
    const uri = this.getAttribute('uri') ?? ''
    if (/^designs\//.test(uri) && loaded.peek().has('designs')) return import('../designs/designs.js').then((module) => module.bytesOf(uri))
    if (/^games\//.test(uri) && loaded.peek().has('games')) return import('../games/games.js').then((module) => module.bytesOf(uri))
    return app.fs.readBytes(`${app.projectDir}/${latestOf(app.current.peek()?.records ?? [], uri)}`)
  }

  /** @param {string} name @param {string} type */
  async #save(name, type) {
    const bytes = await this.#bytes()
    if (!bytes) return notify(t('files.missing', { name }), { alert: true })
    save(new Blob([/** @type {BlobPart} */ (bytes)], { type }), name)
    act('file.save', { task: app.current.peek()?.path, format: /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() })
  }
}

/** How many answers' menus there are, each with its own id. */
let menus = 0

/**
 * Under an answer: Copy, the most used, before Read aloud and About this answer; then, as
 * `menu`, More options: under the last answer, what the `more` slot draws (Good and Not right), then the other ways to take it away: Share, a link to it and the files it
 * made (`files`) once sharing by link is found (D361), else the system's share sheet where there is
 * one; then under Download, as a pane's menu has it (ui/out.js, D683), its formats by their names: a web page, drawn as Jean draws it,
 * Word, and each table as CSV; Print.
 */
const RIGHT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
/** Each block of an answer that holds right-to-left words, or in a room that reads right to left, in its own direction, as one direction can't hold both. @param {ParentNode} prose @param {string} source */
const sided = (prose, source) => { if (RIGHT.test(source) || document.documentElement.dir === 'rtl') for (const block of prose.querySelectorAll('p, ul, ol, li, h1, h2, h3, h4, h5, h6, blockquote, th, td')) { const letter = /\p{L}/u.exec(block.textContent ?? '')?.[0]; if (letter) /** @type {HTMLElement} */ (block).dir = RIGHT.test(letter) ? 'rtl' : 'ltr' } }

class Made extends Element {
  #menu = `answer-menu-${++menus}`
  /** Under the task's last answer, whose More options lead with what the `more` slot draws: an attribute, which survives the upgrade, and a signal, as a new answer moves it. */
  static observedAttributes = ['last']
  #last = signal(false)
  attributeChangedCallback() { this.#last.value = this.hasAttribute('last') }

  render() {
    const source = /** @type {string} */ (/** @type {{ source?: string }} */ (this).source ?? '')
    const prose = this.closest('.msg-jean')?.querySelector('.prose')
    if (prose) prose.setAttribute('lang', languageOf(source, locale.value)), sided(prose, source)
    if (!source) return nothing
    if (!this.hasAttribute('menu')) return html`<button class="icon-button subtle" aria-label=${t('action.copy')} @click=${() => copyRich(source, this.closest('.msg-jean'))}>${icons.copy}</button>`
    const id = this.#menu
    const title = titleOf(app.current.value?.records ?? [])
    const name = title || t('conversation.untitled')
    const tables = tablesIn(source)
    const linked = slots('drawn')
    const sharing = linked.length || 'share' in navigator
    const task = app.current.value?.path
    const first = this.#last.value ? slots('more').flatMap((part) => part.draw({ at: this.getAttribute('at') ?? '', menu: id })) : []
    /**
     * One of the menu's items, which closes it, and once done tells what it did, if it says (D421).
     * @param {unknown} icon @param {string} label @param {(event: Event) => unknown} run @param {string} [type] @param {string} [format]
     */
    const item = (icon, label, run, type, format) => html`<li><button type="button" popovertarget=${id} popovertargetaction="hide"
      @click=${async (/** @type {Event} */ event) => { await run(event); if (type) act(type, { task, format }) }}>${icon}${label}</button></li>`
    return html`<button class="icon-button subtle" popovertarget=${id} aria-label=${t('action.more')}>${icons.more}</button>
      <div id=${id} class="menu answer-menu" popover>
        ${first.length ? html`<ul>${first}</ul><hr>` : nothing}
        ${sharing ? html`<ul>${linked.length ? linked.map((part) => part.draw({ text: source, files: /** @type {{ files?: unknown }} */ (this).files }, item)) : item(icons.share, t('made.share'),
          () => navigator.share({ title, text: source }).then(() => act('answer.share', { task }), (/** @type {Error} */ error) => error.name === 'AbortError' || console.warn('Share', error)))}</ul><hr>` : nothing}
        <div role="group" aria-label=${t('out.download')}><p class="menu-heading" aria-hidden="true">${t('out.download')}</p>
        <ul>${item(icons.globe, t('out.webPage'), () => import('../../ui/export.js').then((module) => module.saveAnswer(source, name)), 'answer.save', 'html')}
        ${item(icons.file, t('made.out.word'), () => downloadWord(source, name), 'answer.save', 'docx')}
        ${tables.map((table, i) => item(icons.table, tables.length > 1 ? t('made.csvNumbered', { count: i + 1 }) : t('made.csvTitle'), () => downloadCSV(table, i + 1), 'answer.save', 'csv'))}</ul></div>
        <hr>
        <ul>${item(icons.print, t('made.print'), () => dress().then(() => printAlone(this.closest('.msg-jean'))), 'answer.print')}</ul>
      </div>`
  }
}

/**
 * Prints the answer alone, after the mark that starts every print: what is beside it, and beside
 * each of its parents up to the page's main part, is `no-print` until the print dialog closes.
 * @param {globalThis.Element | null} answer
 */
function printAlone(answer) {
  const beside = /** @type {globalThis.Element[]} */ ([])
  for (let node = answer; node?.parentElement && node.localName !== 'main'; node = node.parentElement) {
    beside.push(...[...node.parentElement.children].filter((other) => other !== node && !other.classList.contains('no-print')))
  }
  for (const other of beside) other.classList.add('no-print')
  addEventListener('afterprint', () => { for (const other of beside) other.classList.remove('no-print') }, { once: true })
  print()
}

// ─── Tables ──────────────────────────────────────────────────────────────────

/** @typedef {string[][]} Table rows of cells, the header first */

/** @param {string} source @returns {Table[]} */
export function tablesIn(source) {
  /** @type {Table[]} */
  const tables = []
  /** @param {any[]} tokens */
  const visit = (tokens) => {
    for (const token of tokens) {
      if (token.type === 'table') {
        tables.push([token.header, ...token.rows].map((/** @type {any[]} */ row) => row.map((cell) => inlineText(cell.tokens))))
      } else if (token.tokens && token.type !== 'paragraph') visit(token.tokens)
      else if (token.items) visit(token.items)
    }
  }
  try {
    visit(lexed(source))
  } catch {}
  return tables
}

/** @param {any[] | undefined} tokens @returns {string} */
function inlineText(tokens = []) {
  return tokens.map((token) => {
    if (token.tokens) return inlineText(token.tokens)
    if (token.type === 'br') return ' '
    return decode(token.text ?? token.raw ?? '')
  }).join('')
}

const ENTITIES = /** @type {Record<string, string>} */ ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })
/** @param {string} text */
const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity])

/**
 * CSV the way spreadsheets in this locale expect it: `;` where the decimal mark is a
 * comma (as Excel does in French), a BOM so Excel reads UTF-8.
 * @param {Table} table @param {string | string[]} lang
 */
export function toCSV(table, lang) {
  const decimal = new Intl.NumberFormat(lang).formatToParts(1.5).find((part) => part.type === 'decimal')?.value
  const separator = decimal === ',' ? ';' : ','
  const quote = (/** @type {string} */ cell) => (/[",;\n\r]/.test(cell) || /^\s|\s$/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)
  return '﻿' + table.map((row) => row.map(quote).join(separator)).join('\r\n') + '\r\n'
}

/** @param {Table} table @param {number} index */
function downloadCSV(table, index) {
  save(new Blob([toCSV(table, intlLocales())],{ type: 'text/csv;charset=utf-8' }), `${t('made.tableFile', { count: index })}.csv`)
}

define('app-made', Made)
define('app-file', FileMade)
