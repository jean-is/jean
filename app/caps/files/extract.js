// SPDX-License-Identifier: MIT
// Text out of the files people share: Word, PowerPoint and Excel (zips of XML), Numbers (numbers.js),
// and plain text. Returns pages, so the brain can read a long file a part at a time.
// A small tag scanner instead of DOMParser keeps this runnable in workers and Node.
// PDFs are read by pdf.js, in the Files capability; their pages' text is joined here.
import { readZip } from '../../core/zip.js'

/** @typedef {import('../../core/zip.js').ZipEntry} ZipEntry */

const PAGE_CHARS = 4000
// A sheet's page: as many rows, and so many characters as one read gives (about 6,000 tokens).
const SHEET_ROWS = 200
const SHEET_CHARS = 4 * PAGE_CHARS
const TEXT = /\.(txt|md|markdown|csv|tsv|json|xml|html?|log|ya?ml|ini|srt|vtt|sd-jwt)$/i

/** @param {string} name */
export const extractable = (name) => /\.(docx?|odt|rtf|pptx|xlsx|numbers)$/i.test(name) || TEXT.test(name)

/**
 * @param {string} name file name, used for its extension
 * @param {Uint8Array} bytes
 * @param {boolean} [whole] for a document started from the file: a Word document's paragraphs each in one piece, not cut where a page ended when it was
 *   last laid out, and its lists' items under their signs
 * @returns {Promise<string[] | null>} pages, or null when the format isn't handled here
 */
export async function extractPages(name, bytes, whole) {
  // A .doc may be Rich Text, as older programs save one under Word's name, or a Word document of today's kind, renamed.
  const end = name.toLowerCase().split('.').pop() ?? '', ext = end !== 'doc' ? end : bytes[0] === 0x7b ? 'rtf' : bytes[0] === 0x50 ? 'docx' : end
  // An .xls that is text, as many exports are, reads as its text; one of Excel's own isn't read.
  if (TEXT.test(name) || (ext === 'xls' && !isBinary(bytes))) return paginate(decodeText(bytes).split('\n'))
  if (ext === 'rtf' || ext === 'doc') return paginate(await import('./texts.js').then(({ rtf, doc }) => (ext === 'rtf' ? rtf(new TextDecoder('windows-1252').decode(bytes)) : doc(bytes))))
  if (!/^(docx|odt|pptx|xlsx|numbers)$/.test(ext)) return null
  if (ext === 'numbers') return tablePages(await (await import('./numbers.js')).numbersTables(readZip(bytes)))
  const entries = new Map(readZip(bytes).map((entry) => [entry.name, entry]))
  const xml = async (/** @type {string} */ path) => entries.get(path)?.read().then((part) => decoder.decode(part)) ?? null
  if (ext === 'odt') return paginate((await import('./texts.js')).odt((await xml('content.xml')) ?? '', (await xml('styles.xml')) ?? ''))
  if (ext === 'docx') return docx(((await xml('word/document.xml')) ?? '').replace(whole ? /<w:lastRenderedPageBreak\/>/g : /$^/, ''), whole ? numbered((await xml('word/numbering.xml')) ?? '') : undefined)
  return ext === 'pptx' ? pptx(xml, [...entries.keys()]) : xlsx(xml)
}

const decoder = new TextDecoder()

/** UTF-16 when it starts with its byte order mark (what Windows' Notepad and PowerShell may save). @param {Uint8Array} bytes */
const wide = (bytes) => (bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '')

/** Whether a file's bytes are data rather than text: a zero in its first 8000, as Git tells, unless it is UTF-16. @param {Uint8Array} bytes */
export const isBinary = (bytes) => !wide(bytes) && bytes.subarray(0, 8000).includes(0)

/** UTF-16 when it says so, UTF-8 when valid, else Windows-1252 (what older Windows apps save). @param {Uint8Array} bytes */
export function decodeText(bytes) {
  const read = (/** @type {string} */ as, fatal = false) => new TextDecoder(as, { fatal }).decode(bytes).replace(/\r\n?/g, '\n')
  if (wide(bytes)) return read(wide(bytes))
  try { return read('utf-8', true) } catch { return read('windows-1252') }
}

/**
 * Groups lines into pages of about PAGE_CHARS characters.
 * @param {string[]} lines
 */
export function paginate(lines) {
  const pages = /** @type {string[]} */ ([])
  let page = ''
  for (const line of lines) {
    if (page && page.length + line.length > PAGE_CHARS) pages.push(page.trimEnd()), page = ''
    page += line + '\n'
  }
  if (page.trim() || !pages.length) pages.push(page.trimEnd())
  return pages
}

// ─── XML scanning ────────────────────────────────────────────────────────────

/**
 * @typedef {{ close: boolean, name: string, attrs: string, selfClosing: boolean } | { text: string }} XmlToken
 */

const TOKEN = /<[?!][^>]*>|<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)/g

/** @param {string} source @returns {Generator<XmlToken>} */
export function* tokens(source) {
  for (const match of source.matchAll(TOKEN)) if (match[5] !== undefined || match[2]) yield match[5] !== undefined ? { text: decodeEntities(match[5]) } : { close: match[1] === '/', name: match[2], attrs: match[3], selfClosing: match[4] === '/' }
}

/** @param {string} attrs @param {string} name */
export function attr(attrs, name) {
  const match = new RegExp(`(?:^|\\s)${name.replace(/[.:]/g, '\\$&')}="([^"]*)"`).exec(attrs)
  return match ? decodeEntities(match[1]) : null
}

const ENTITIES = /** @type {Record<string, string>} */ ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })

/** XML's entities, named and numbered, as text. @param {string} text */
export const decodeEntities = (text) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, body) => {
  if (body[0] !== '#') return ENTITIES[body] ?? entity
  const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : Number(body.slice(1))
  return Number.isFinite(code) ? String.fromCodePoint(code) : entity
})

// ─── Word ────────────────────────────────────────────────────────────────────

/** A document's lists (word/numbering.xml): for each, whether each of its levels counts (1, a, i…) or is a bullet's. @param {string} source */
export function numbered(source) {
  const kinds = new Map([...source.matchAll(/<w:abstractNum\b[^>]*?w:abstractNumId="(\d+)"[\s\S]*?<\/w:abstractNum>/g)].map((match) => [match[1], [...match[0].matchAll(/<w:numFmt w:val="(\w+)"/g)].map((format) => format[1] !== 'bullet')]))
  return new Map([...source.matchAll(/<w:num\b[^>]*?w:numId="(\d+)"[^>]*>\s*<w:abstractNumId w:val="(\d+)"/g)].map((match) => [match[1], kinds.get(match[2]) ?? []]))
}

/**
 * Paragraphs become lines (headings get `#`), tables become `| a | b |` rows, and Word's last rendered page breaks become pages
 * when there are any. With `lists`, a list's items get `-` or `1.`, four spaces a level.
 * @param {string} source word/document.xml @param {Map<string, boolean[]>} [lists] from numbered(); one it doesn't name is a bullet's
 */
export function docx(source, lists) {
  /** @type {string[][]} */
  const pages = [[]]
  // depth: how many tables this is in.
  let para = '', heading = 0, item = '', inText = false, depth = 0, cell = '', row = /** @type {string[]} */ ([])
  const newPage = () => void (pages.at(-1)?.some((line) => line.trim()) && pages.push([]))
  for (const token of tokens(source)) {
    if ('text' in token) { if (inText) para += token.text; continue }
    const { name, close, attrs, selfClosing } = token, here = /** @type {string[]} */ (pages.at(-1))
    if (name === 'w:t') inText = !close && !selfClosing
    else if (name === 'w:tab' && !close) para += '\t'
    else if (name === 'w:br' && !close) attr(attrs, 'w:type') === 'page' ? newPage() : (para += '\n')
    else if (name === 'w:lastRenderedPageBreak' && depth === 0) para.trim() && here.push(para), para = '', newPage()
    else if (name === 'w:pStyle') heading = Number(/^(?:heading|titre|berschrift)\s*(\d)$/i.exec(attr(attrs, 'w:val') ?? '')?.[1] ?? (/^title$/i.test(attr(attrs, 'w:val') ?? '') ? 1 : heading))
    else if (name === 'w:ilvl' && lists) item = '    '.repeat(Number(attr(attrs, 'w:val') ?? 0))
    // A list's number is 0 where a paragraph leaves the list its style puts it in.
    else if (name === 'w:numId' && lists) item = attr(attrs, 'w:val') === '0' ? '' : item + (lists.get(attr(attrs, 'w:val') ?? '')?.[item.length / 4] ? '1. ' : '- ')
    else if (name === 'w:p' && !close && !selfClosing) para = item = '', heading = 0
    else if (name === 'w:p' && close) depth ? (cell += (cell ? ' ' : '') + para.trim()) : here.push(!para.trim() ? para : heading ? `${'#'.repeat(Math.min(heading, 6))} ${para}` : item + para), para = ''
    else if (name === 'w:tbl') depth += close ? -1 : 1
    else if (name === 'w:tr' && !close) row = []
    else if (name === 'w:tc' && close) row.push(cell.replace(/\|/g, '\\|')), cell = ''
    else if (name === 'w:tr' && close && depth === 1) here.push(`| ${row.join(' | ')} |`)
  }
  const found = pages.map((lines) => collapse(lines)).filter(Boolean)
  return found.length > 1 ? found : paginate(collapse(pages.flat()).split('\n'))
}

/** Lines to text, with runs of blank lines squeezed to one. @param {string[]} lines */
const collapse = (lines) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()

// ─── PowerPoint ──────────────────────────────────────────────────────────────

/**
 * One page per slide, in presentation order.
 * @param {(path: string) => Promise<string | null>} xml @param {string[]} names
 */
async function pptx(xml, names) {
  const order = await slideOrder(xml)
  const slides = order.length ? order : names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(/\d+/.exec(a)) - Number(/\d+/.exec(b)))
  const pages = (await Promise.all(slides.map(xml))).flatMap((source) => (source === null ? [] : [slideText(source)]))
  return pages.length ? pages : ['']
}

/** @param {(path: string) => Promise<string | null>} xml */
async function slideOrder(xml) {
  const presentation = (await xml('ppt/presentation.xml')) ?? '', targets = relationships((await xml('ppt/_rels/presentation.xml.rels')) ?? '')
  return [...presentation.matchAll(/<p:sldId\b([^>]*)>/g)].flatMap((match) => targets.get(attr(match[1], 'r:id') ?? '') ?? []).map((target) => resolveTarget('ppt', target))
}

/** @param {string} source */
export function slideText(source) {
  const lines = /** @type {string[]} */ ([])
  let line = '', inText = false
  for (const token of tokens(source)) {
    if ('text' in token) line += inText ? token.text : ''
    else if (token.name === 'a:t') inText = !token.close && !token.selfClosing
    else if (token.name === 'a:br') line += '\n'
    else if (token.name === 'a:p' && token.close) lines.push(line), line = ''
  }
  return collapse(lines)
}

/** Id → Target from a .rels file. @param {string} source */
export const relationships = (source) => new Map([...source.matchAll(/<Relationship\b([^>]*)>/g)].flatMap((match) => {
  const id = attr(match[1], 'Id'), target = attr(match[1], 'Target')
  return id && target ? [/** @type {[string, string]} */ ([id, target])] : []
}))

/** @param {string} base folder of the part that owns the .rels @param {string} target */
export function resolveTarget(base, target) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = base.split('/')
  for (const segment of target.split('/')) segment === '..' ? parts.pop() : segment !== '.' && parts.push(segment)
  return parts.join('/')
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/
const STRONG = /[\p{L}\p{N}]/u
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' }

/** The size most of a PDF's text is set in, in tenths of its unit. @param {{ str?: string, height?: number }[]} items */
export const bodySize = (items) => [...items.reduce((sizes, item) => sizes.set(Math.round((item.height ?? 0) * 10), (sizes.get(Math.round((item.height ?? 0) * 10)) ?? 0) + (item.str?.length ?? 0)), new Map())]
  .sort((a, b) => b[1] - a[1])[0]?.[0] || Infinity

/**
 * A PDF page's text from pdf.js's items, as people read it: headings marked as Markdown's by how much
 * larger than the body (the whole document's, if given) they are set, lines where the PDF ends them, but none
 * inside a word cut at a hyphen or between Chinese or Japanese characters; a right-to-left line in
 * reading order, since pdf.js gives each word right but the words as drawn, left to right; Arabic
 * and Hebrew letters, and Chinese and Japanese characters, as themselves, not the shapes and radicals
 * some PDFs name them by.
 * @param {{ str?: string, dir?: string, hasEOL?: boolean, height?: number }[]} items @param {number} [body] the body's size, from bodySize
 */
export function pageText(items, body = bodySize(items)) {
  const lines = items.reduce((/** @type {(typeof items)[]} */ all, item) => (all[all.length - 1].push(item), item.hasEOL && all.push([]), all), [[]])
  let out = ''
  let mark = ''
  for (const [i, line] of lines.entries()) {
    const weight = (/** @type {boolean} */ rtl) => line.filter((item) => (item.dir === 'rtl') === rtl && STRONG.test(item.str ?? '')).reduce((n, item) => n + (item.str ?? '').length, 0)
    const runs = line.reduce((/** @type {{ rtl: boolean, text: string }[]} */ all, item) => (item.dir !== 'rtl' && all.length && !all[all.length - 1].rtl
      ? all[all.length - 1].text += item.str ?? '' : all.push({ rtl: item.dir === 'rtl', text: item.str ?? '' }), all), [])
    // Read right to left, a run of left-to-right text keeps its order but the spaces and marks around it turn with the line.
    const turn = (/** @type {string} */ text = '') => [...text].reverse().map((c) => MIRROR[/** @type {'('} */ (c)] ?? c).join('')
    const text = (weight(true) > weight(false) ? runs.reverse().map(({ rtl, text }) => {
      const [, before, core, after] = rtl ? ['', '', text, ''] : /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(text) ?? []
      return turn(after) + (core ?? '') + turn(before)
    }) : runs.map((run) => run.text)).join('').replace(/[ \t]+$/, '').replace(/[\u2e80-\u2fdf\uf900-\ufaff\ufb1d-\ufdff\ufe70-\ufefc]+/g, (forms) => forms.normalize('NFKC'))
    const ratio = Math.max(0, ...line.map((item) => (item.str?.trim() ? Math.round((item.height ?? 0) * 10) : 0))) / body
    const joins = /-$/.test(out) && STRONG.test(text[0] ?? '') || CJK.test(out[out.length - 1] ?? '') && CJK.test(text[0] ?? '')
    const level = ratio >= 1.4 ? '# ' : ratio >= 1.15 ? '## ' : ratio > 1.03 ? '### ' : ''
    // A heading wrapped over two lines is one; a heading and the text under it are two, whatever letters they meet at.
    out += level && level === mark ? ` ${text}` : (i && !(joins && level === mark) ? '\n' : '') + level + text
    mark = text.trim() ? level : mark
  }
  return out.trim()
}

// ─── Excel ───────────────────────────────────────────────────────────────────

/**
 * Each sheet as tab-separated rows (tablePages). Values are as stored, but for dates, written as dates, and formulas with what they came to.
 * @param {(path: string) => Promise<string | null>} xml
 */
async function xlsx(xml) {
  const workbook = (await xml('xl/workbook.xml')) ?? '', targets = relationships((await xml('xl/_rels/workbook.xml.rels')) ?? '')
  const shared = sharedStrings((await xml('xl/sharedStrings.xml')) ?? ''), dates = dateStyles((await xml('xl/styles.xml')) ?? '')
  const sheets = /** @type {{ title: string, rows: string[] }[]} */ ([])
  for (const match of workbook.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)) {
    const target = targets.get(attr(match[1], 'r:id') ?? ''), source = target ? await xml(resolveTarget('xl', target)) : null
    if (source !== null) sheets.push({ title: `Sheet: ${attr(match[1], 'name') ?? ''}`, rows: sheetRows(source, shared, dates, true) })
  }
  return tablePages(sheets)
}

/** Tables' rows, SHEET_ROWS or SHEET_CHARS a page, each page headed by its table's title and its column names. @param {{ title: string, rows: string[] }[]} tables */
function tablePages(tables) {
  const pages = /** @type {string[]} */ ([])
  for (const { title, rows } of tables) {
    const starts = [0]
    for (let i = 0, size = 0; i < rows.length; i++) if ((size += rows[i].length + 1) > SHEET_CHARS && i > /** @type {number} */ (starts.at(-1)) || i - /** @type {number} */ (starts.at(-1)) >= SHEET_ROWS) starts.push(i), size = rows[i].length + 1
    for (const [n, start] of starts.entries()) {
      const chunk = rows.slice(start, starts[n + 1]), range = starts.length > 1 ? ` (rows ${start + 1}–${start + chunk.length})` : ''
      // Each page names its columns, as the first row does.
      if (start) chunk.unshift(rows[0])
      pages.push(`${title}${range}\n${chunk.join('\n')}`.trimEnd())
    }
  }
  return pages.length ? pages : ['']
}

/** @param {string} source xl/sharedStrings.xml */
export function sharedStrings(source) {
  const strings = /** @type {string[]} */ ([])
  let current = '', inText = false
  for (const token of tokens(source)) {
    if ('text' in token) current += inText ? token.text : ''
    else if (local(token.name) === 't') inText = !token.close && !token.selfClosing
    else if (local(token.name) === 'si') token.close ? strings.push(current) : (current = '')
  }
  return strings
}

/** A name without its prefix ("x:c" → "c"), as some writers give one. @param {string} name */
const local = (name) => name.slice(name.indexOf(':') + 1)

/**
 * @param {string} source a worksheet
 * @param {string[]} shared
 * @param {Set<number>} [dates] the styles that show a number as a date
 * @param {boolean} [formulas] each formula with what it came to, "=SUM(B2:B9) → 120" (its number to six digits, its whole part whole), not that alone
 * @returns {string[]} tab-separated rows, row n the nth, as cells are in their columns; a formula without its result shows as itself
 */
export function sheetRows(source, shared, dates = new Set(), formulas = false) {
  const rows = /** @type {string[]} */ ([]), masters = /** @type {Map<string | null, [string, number, number]>} */ (new Map())
  let row = /** @type {string[]} */ ([]), at = 0, column = 0, type = '', date = false, value = '', formula = '', share = /** @type {string | null | undefined} */ (null), inValue = false, inFormula = false
  for (const token of tokens(source)) {
    if ('text' in token) { inValue ? (value += token.text) : inFormula && (formula += token.text); continue }
    const { close, attrs, selfClosing } = token, name = local(token.name)
    if (name === 'row' && !close) row = [], at = Number(attr(attrs, 'r')) || at + 1
    // A row ends at its last cell that holds something; a gap between two, which join() reads as empty, stays, and so do rows between.
    else if (name === 'row' && close) {
      while (rows.length < at - 1) rows.push('')
      rows.push(row.join('\t').replace(/\t+$/, ''))
    }
    else if (name === 'c' && !close) {
      const ref = attr(attrs, 'r')
      column = ref ? columnIndex(ref) : row.length, type = attr(attrs, 't') ?? '', date = dates.has(Number(attr(attrs, 's') ?? -1)), value = formula = '', share = null
      if (selfClosing) row[column] = ''
    } else if (name === 'c' && close) {
      // A cell of a shared formula holds none: it is the first cell's, moved.
      if (share != null) formula ? masters.set(share, [formula, column, at]) : (formula = ((master) => (master ? moved(master[0], at - master[2], column - master[1]) : ''))(masters.get(share)))
      const shown = cellValue(date && !type ? 'd' : type, value, shared), number = Number(value)
      row[column] = (formula && (formulas || !value) ? `=${formula}${value ? ` → ${type || date || !Number.isFinite(number) ? shown : Number(number.toPrecision(Math.min(21, Math.max(6, Math.floor(Math.log10(Math.abs(number))) + 1))))}` : ''}` : shown).replace(/[\t\n]+/g, ' ')
    } else if (name === 'v' || name === 't') inValue = !close && !selfClosing
    else if (name === 'f') inFormula = !close && !selfClosing, close || (share = attr(attrs, 't') === 'shared' ? attr(attrs, 'si') : null)
  }
  while (rows.length && !rows.at(-1)) rows.pop()
  return rows
}

/** A workbook's text as scripts read it: each formula's result alone, where it has one. @param {string} text */
export const results = (text) => text.replace(/(^|\t)=(?:[^"\t\n]|"[^"\t\n]*")*? → /gm, '$1')

/** "A", "B", … "Z", "AA"… @param {number} index from 0 @returns {string} */
export const columnName = (index) => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))

/** A formula others share, as it is in a cell so many rows and columns from the one holding it: its cells move but for their $ parts, words in quotes and sheets' names stay. @param {string} formula @param {number} rows @param {number} cols */
export const moved = (formula, rows, cols) => formula.replace(/"[^"]*"|'[^']*'|(?<![\w.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(!])/g, (all, fixedCol, col, fixedRow, row) =>
  (col ? `${fixedCol}${fixedCol ? col : columnName(columnIndex(col) + cols)}${fixedRow}${fixedRow ? row : Number(row) + rows}` : all))

/** "BC12" → 54 (zero-based). @param {string} ref */
export const columnIndex = (ref) => [.../^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? 'A'].reduce((index, char) => index * 26 + char.charCodeAt(0) - 64, 0) - 1

/** @param {string} type @param {string} value @param {string[]} shared */
function cellValue(type, value, shared) {
  if (type === 's') return shared[Number(value)] ?? ''
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE'
  // A date is a count of days since 1899-12-30 (Excel's own count, its 1900 leap day included).
  if (type === 'd' && /^\d+(\.\d+)?$/.test(value)) return new Date(Date.UTC(1899, 11, 30) + Number(value) * 86_400_000).toISOString().slice(0, Number(value) % 1 ? 16 : 10).replace('T', ' ')
  return value
}

/**
 * The cell styles (their places in cellXfs) whose number format shows a date: Excel's own (14–22,
 * 27–36, 45–47, 50–58) or one whose code has days, months or years outside quotes and brackets.
 * @param {string} source xl/styles.xml
 */
export function dateStyles(source) {
  const custom = new Map([...source.matchAll(/<(?:\w+:)?numFmt\b([^>]*)>/g)].map((m) => [Number(attr(m[1], 'numFmtId')), decodeEntities(attr(m[1], 'formatCode') ?? '')]))
  const isDate = (/** @type {number} */ id) => id >= 14 && id <= 22 || id >= 27 && id <= 36 || id >= 45 && id <= 47 || id >= 50 && id <= 58
    || /[dmy]/i.test((custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))
  const xfs = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(source)?.[1] ?? ''
  return new Set([...xfs.matchAll(/<(?:\w+:)?xf\b([^>]*)\/?>/g)].flatMap((m, i) => (isDate(Number(attr(m[1], 'numFmtId') ?? 0)) ? [i] : [])))
}
