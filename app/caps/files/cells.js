// SPDX-License-Identifier: MIT
// A workbook's cells changed in place (D229): a cell takes a formula ("=…"), TRUE or FALSE, a number (unless
// its style shows numbers as text), a date where it shows one, or text, in the cell itself so the shared strings stay as they were, and
// keeps its style, emptied too; the rest stays as it was once unzipped. The formulas it changes are worked out
// across the sheets (./calc.js); Excel works them all out again as it opens the file, and rebuilds their chain,
// dropped once a formula is written over. What changes only as a whole is refused, or Excel would repair the file:
// a table's header, a formula others share, part of an array.
import { readZip, writeZip } from '../../core/zip.js'
import { attr, columnIndex, columnName as column, dateStyles, decodeEntities, moved, relationships, resolveTarget, sharedStrings, sheetRows } from './extract.js'
import { Fail, calculate, report, saved } from './calc.js'

/** A cell to change: its sheet by its place among the workbook's, from 0, and its value as typed. @typedef {{ sheet: number, ref: string, value: string }} CellChange */
/** @typedef {{ at: number, source: string, attrs: string, body: string }} Placed */
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?(e[-+]?\d+)?$/i
const FORMULA = /<(?:\w+:)?f\b([^>]*)>(?:([^<]*)<)?/
const ESCAPES = /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })

/** Text safe in XML: escaped, without the characters XML forbids. @param {string} text */
const escape = (text) => text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>]/g, (char) => ESCAPES[char])
/** "B3" → [1, 3]; "B2:C4" → [1, 2, 2, 4]. @param {string} range */
const corners = (range) => range.split(':').flatMap((ref) => [columnIndex(ref), Number(/\d+$/.exec(ref)?.[0])])
/** The elements of that name, each with its attributes and what it holds. @param {string} name with its prefix */
const elements = (name) => new RegExp(`<${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${name}>)`, 'g')
/** A worksheet's or a workbook's prefix, as some writers give one ("x:"). @param {string} xml */
const prefixOf = (xml) => /<(\w+:)?(?:worksheet|workbook)\b/.exec(xml)?.[1] ?? ''
/** A row: its cells, then what else it held (its extensions). @param {string} p @param {string} attrs @param {{ source: string }[]} cells @param {string} body */
const rowOf = (p, attrs, cells, body) => `<${p}row${attrs}>${cells.map((cell) => cell.source).join('')}${body.replace(elements(`${p}c`), '').trim()}</${p}row>`
/** Rows or cells in order, each where its `r` says, else just after the one before. @param {RegExpMatchArray[]} matches @param {(ref: string) => number} at @param {number} last @returns {Placed[]} */
const placed = (matches, at, last) => matches.map((match) => {
  const ref = attr(match[1], 'r')
  return { at: (last = ref ? at(ref) : last + 1), source: match[0], attrs: match[1], body: match[2] ?? '' }
})

/** A workbook unzipped: its parts, read and written as text, its sheets in order, the styles that show numbers as text (format 49, "@") and those that show dates. @param {Uint8Array} bytes @param {string} name */
async function open(bytes, name) {
  const parts = new Map(await Promise.all(readZip(bytes).map(async (entry) => /** @type {[string, Uint8Array]} */ ([entry.name, await entry.read()]))))
  const text = (/** @type {string} */ path) => (parts.has(path) ? new TextDecoder().decode(parts.get(path)) : null)
  const put = (/** @type {string} */ path, /** @type {string} */ value) => void (parts.has(path) && parts.set(path, new TextEncoder().encode(value)))
  const workbook = text('xl/workbook.xml')
  if (workbook === null) throw new Error(`${name} isn't an Excel workbook.`)
  const targets = relationships(text('xl/_rels/workbook.xml.rels') ?? '')
  const sheets = [...workbook.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)].map((match) => ({ name: attr(match[1], 'name') ?? '', path: resolveTarget('xl', targets.get(attr(match[1], 'r:id') ?? '') ?? '') }))
  const xfs = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(text('xl/styles.xml') ?? '')?.[1] ?? ''
  const texts = new Set([...xfs.matchAll(/<(?:\w+:)?xf\b([^>]*)>/g)].flatMap((match, i) => (attr(match[1], 'numFmtId') === '49' ? [String(i)] : [])))
  return { name, parts, text, put, sheets, texts, dates: dateStyles(text('xl/styles.xml') ?? '') }
}
/** @typedef {Awaited<ReturnType<typeof open>>} Book */

/** What in a sheet changes only as a whole, as rectangles with why: array formulas over several cells, tables' headers. @param {Book} book @param {string} path @param {string} xml */
function wholes(book, path, xml) {
  const found = /** @type {[number[], string][]} */ ([])
  for (const match of xml.matchAll(new RegExp(FORMULA, 'g'))) {
    const ref = attr(match[1], 'ref')
    if (attr(match[1], 't') === 'array' && ref?.includes(':')) found.push([corners(ref), `is part of an array formula over ${ref}, which changes only as a whole`])
  }
  const dir = path.slice(0, path.lastIndexOf('/'))
  for (const [link] of (book.text(`${dir}/_rels/${path.slice(dir.length + 1)}.rels`) ?? '').matchAll(/<Relationship\b[^>]*\/table"[^>]*>/g)) {
    const table = /<(?:\w+:)?table\b([^>]*)>/.exec(book.text(resolveTarget(dir, attr(link, 'Target') ?? '')) ?? '')?.[1] ?? ''
    const [left, top, right] = corners(attr(table, 'ref') ?? '')
    if (attr(table, 'headerRowCount') !== '0' && top) found.push([[left, top, right, top], `heads a column of the table ${attr(table, 'displayName')}, which formulas may name`])
  }
  return found
}

/** A cell's XML; nothing for an empty one without a style. @param {string} ref @param {string} value @param {string | null} style @param {string} p the prefix @param {Book} book */
function cellOf(ref, value, style, p, { texts, dates }) {
  const head = `<${p}c r="${ref}"${style ? ` s="${style}"` : ''}`
  const typed = !texts.has(style ?? '0')
  // A date where its cell shows one, as Excel counts them: days since 1899-12-30.
  const day = dates.has(Number(style ?? 0)) && /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/.exec(value)
  if (day) value = String((Date.UTC(+day[1], +day[2] - 1, +day[3], +(day[4] ?? 0), +(day[5] ?? 0)) - Date.UTC(1899, 11, 30)) / 86_400_000)
  if (!value) return style ? `${head}/>` : ''
  if (/^=./s.test(value)) return `${head}><${p}f>${escape(value.slice(1))}</${p}f></${p}c>`
  if (typed && /^(true|false)$/i.test(value)) return `${head} t="b"><${p}v>${/^t/i.test(value) ? 1 : 0}</${p}v></${p}c>`
  if (typed && NUMBER.test(value)) return `${head}><${p}v>${value}</${p}v></${p}c>`
  return `${head} t="inlineStr"><${p}is><${p}t${/^\s|\s$/.test(value) ? ' xml:space="preserve"' : ''}>${escape(value)}</${p}t></${p}is></${p}c>`
}

/**
 * A sheet with one cell changed, once `check` lets it (given the cell's XML, '' if none); its row loses `spans`, a mere hint at where its cells are.
 * @param {string} xml @param {number} col from 0 @param {number} row from 1 @param {string} value @param {(ref: string, cell: string) => void} check @param {Book} book
 */
function writeCell(xml, col, row, value, check, book) {
  const p = prefixOf(xml)
  const data = elements(`${p}sheetData`).exec(xml)
  if (!data) throw new Error('This sheet is a chart, without cells.')
  const rows = placed([...(data[2] ?? '').matchAll(elements(`${p}row`))], Number, 0)
  const at = rows.findIndex((each) => each.at >= row)
  const found = rows[at]?.at === row ? rows[at] : null
  const cells = placed([...(found?.body ?? '').matchAll(elements(`${p}c`))], columnIndex, -1)
  const here = cells.findIndex((each) => each.at >= col)
  const old = cells[here]?.at === col ? cells[here] : null
  const ref = `${column(col)}${row}`
  check(ref, old?.source ?? '')
  const made = cellOf(ref, value, attr(old?.attrs ?? '', 's'), p, book)
  if (!old && !made) return xml
  cells.splice(here < 0 ? cells.length : here, old ? 1 : 0, ...(made ? [{ at: col, source: made, attrs: '', body: '' }] : []))
  const source = rowOf(p, (found?.attrs ?? ` r="${row}"`).replace(/\sspans="[^"]*"/, ''), cells, found?.body ?? '')
  rows.splice(at < 0 ? rows.length : at, found ? 1 : 0, { at: row, source, attrs: '', body: '' })
  return `${xml.slice(0, data.index)}<${p}sheetData${data[1]}>${rows.map((each) => each.source).join('')}</${p}sheetData>${xml.slice(data.index + data[0].length)}`
}

/** A workbook whose formulas are worked out again as it opens: `calcPr` where the standard puts it. @param {string} xml */
function recalc(xml) {
  const p = prefixOf(xml)
  const calc = new RegExp(`<${p}calcPr\\b([^>]*?)(/?)>`).exec(xml)
  if (calc) return `${xml.slice(0, calc.index)}<${p}calcPr${calc[1].replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${calc[2]}>${xml.slice(calc.index + calc[0].length)}`
  const at = new RegExp(`<${p}(?:oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\\b|</${p}workbook>`).exec(xml)?.index ?? xml.length
  return `${xml.slice(0, at)}<${p}calcPr fullCalcOnLoad="1"/>${xml.slice(at)}`
}

// ─── Formulas worked out again ───────────────────────────────────────────────


/**
 * Each sheet's cells as the formulas read them, with where each is in its sheet's XML, their formulas worked out (./calc.js): a shared
 * formula moved to each cell that uses it, an array's kept as the value it saved. @param {Book} book
 * @param {Map<number, string>} [edited] sheets' XML as changed, by their place @param {Map<number, Set<string>>} [changed] the cells changed, as "B3"
 */
function workedOut(book, edited = new Map(), changed = new Map()) {
  const shared = sharedStrings(book.text('xl/sharedStrings.xml') ?? '')
  /** A cell's value as it saved it: a number, text, TRUE or FALSE, an error. @param {string} type @param {string} body @param {string | undefined} value */
  const valueOf = (type, body, value) => (type === 'inlineStr' ? decodeEntities([...body.matchAll(/<(?:\w+:)?t\b[^>]*>([^<]*)</g)].map((match) => match[1]).join(''))
    : value === undefined ? undefined : type === 's' ? shared[Number(value)] : type === 'b' ? value === '1' : type === 'e' ? new Fail(value) : type === 'str' || type === 'd' ? decodeEntities(value) : Number(value))
  const sheets = book.sheets.map(({ name, path }, sheet) => {
    const xml = edited.get(sheet) ?? book.text(path) ?? '', p = prefixOf(xml), data = elements(`${p}sheetData`).exec(xml)
    const [masters, members] = [/** @type {Map<string | null, [import('./calc.js').Cell, number, number]>} */ (new Map()), /** @type {[import('./calc.js').Cell, number, number, string | null][]} */ ([])]
    const rows = placed([...(data?.[2] ?? '').matchAll(elements(`${p}row`))], Number, 0).map((row) => ({ ...row, cells: placed([...row.body.matchAll(elements(`${p}c`))], columnIndex, -1).map((placing) => {
      const f = FORMULA.exec(placing.body), kind = f && attr(f[1], 't'), value = valueOf(attr(placing.attrs, 't') ?? '', placing.body, /<(?:\w+:)?v>([^<]*)</.exec(placing.body)?.[1])
      const cell = /** @type {import('./calc.js').Cell} */ (f && (!kind || kind === 'normal' || kind === 'shared') ? { formula: decodeEntities(f[2] ?? ''), cached: value } : { value })
      if (kind === 'shared') (f?.[2] ? masters.set(attr(f[1], 'si'), [cell, row.at, placing.at]) : members.push([cell, row.at, placing.at, attr(f?.[1] ?? '', 'si')]))
      return { ...placing, ref: `${column(placing.at)}${row.at}`, cell }
    }) }))
    for (const [cell, row, col, si] of members) {
      const [master, top, left] = masters.get(si) ?? []
      cell.formula = master?.formula ? moved(master.formula, row - Number(top), col - Number(left)) : ''
    }
    return { name, path, xml, p, data, rows, cells: new Map(rows.flatMap((row) => row.cells.map((each) => /** @type {const} */ ([each.ref, each.cell])))) }
  })
  for (const [at, refs] of changed) for (const ref of refs) sheets[at].cells.set(ref, Object.assign(sheets[at].cells.get(ref) ?? {}, { changed: true }))
  calculate(sheets, /<(?:\w+:)?definedName\b/.test(book.text('xl/workbook.xml') ?? ''))
  return sheets
}

/**
 * The sheets saved after a change (D229), their formulas worked out again: those that use a changed cell, and theirs, on any sheet, save
 * their new result, and one Jean can't work out none, as no number beats a wrong one; the others keep theirs. @param {Book} book
 * @param {Map<number, string>} edited sheets' XML as changed, by their place @param {Map<number, Set<string>>} changed the cells, as "B3"
 */
function resave(book, edited, changed) {
  workedOut(book, edited, changed).forEach(({ path, xml, p, data, rows }, at) => {
    const again = (/** @type {import('./calc.js').Cell} */ cell) => cell.formula !== undefined && (cell.dirty || (cell.cached === undefined && Boolean(saved(cell.result)[1])))
    /** A cell with its new result, typed, in place of the one it saved. @param {Placed & { cell: import('./calc.js').Cell }} each */
    const fresh = ({ attrs, body, cell }) => {
      const [type, value] = saved(cell.result, p)
      return { source: `<${p}c${attrs.replace(/\st="[^"]*"/, '')}${type}>${body.replace(/<(?:\w+:)?v\b[^>]*(?:\/>|>[^<]*<\/(?:\w+:)?v>)/, '')}${value}</${p}c>` }
    }
    if (!data || !rows.some((row) => row.cells.some(({ cell }) => again(cell)))) return edited.has(at) && book.put(path, xml)
    const body = rows.map((row) => (row.cells.some(({ cell }) => again(cell)) ? rowOf(p, row.attrs, row.cells.map((each) => (again(each.cell) ? fresh(each) : each)), row.body) : row.source))
    book.put(path, `${xml.slice(0, data.index)}<${p}sheetData${data[1]}>${body.join('')}</${p}sheetData>${xml.slice(data.index + data[0].length)}`)
  })
}

/** What the brain is told of a workbook's formulas, all worked out anew: those that show an error or loop (D119). @param {Uint8Array} bytes @param {string} name */
export async function checks(bytes, name) {
  return report(workedOut(await open(bytes, name)))
}

/** @param {Book} book @param {CellChange[]} changes */
async function write(book, changes) {
  const sheets = /** @type {Map<number, string>} */ (new Map())
  const changed = /** @type {Map<number, Set<string>>} */ (new Map())
  let formulas = false
  for (const { sheet, ref, value } of changes) {
    const { name, path } = book.sheets[sheet] ?? { name: '', path: '' }
    const xml = sheets.get(sheet) ?? book.text(path)
    if (xml === null) throw new Error(`${book.name} has no sheet ${sheet + 1}.`)
    const [col, row] = /^[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref) ? corners(ref) : [-1, 0]
    if (col < 0 || col >= 16384 || row > 1048576) throw new Error(`"${ref}" isn't a cell, such as B3.`)
    changed.set(sheet, (changed.get(sheet) ?? new Set()).add(ref))
    const check = (/** @type {string} */ ref, /** @type {string} */ cell) => {
      const wall = wholes(book, path, xml).find(([[left, top, right = left, bottom = top]]) => col >= left && col <= right && row >= top && row <= bottom)
      if (wall) throw new Error(`${ref} in ${name} ${wall[1]}: change it in a spreadsheet app.`)
      const formula = FORMULA.exec(cell)
      if (formula && attr(formula[1], 't') === 'shared' && attr(formula[1], 'ref')) throw new Error(`${ref} in ${name} holds the formula that the cells of ${attr(formula[1], 'ref')} share: change it in a spreadsheet app.`)
      formulas ||= Boolean(formula)
    }
    sheets.set(sheet, writeCell(xml, col, row, value, check, book))
  }
  resave(book, sheets, changed)
  book.put('xl/workbook.xml', recalc(book.text('xl/workbook.xml') ?? ''))
  if (formulas && book.parts.delete('xl/calcChain.xml')) for (const path of ['xl/_rels/workbook.xml.rels', '[Content_Types].xml']) book.put(path, (book.text(path) ?? '').replace(/<(?:Relationship|Override)\b[^>]*calcChain\.xml"[^>]*>/g, ''))
  return writeZip([...book.parts].map(([name, bytes]) => ({ name, bytes })))
}

/** A workbook with cells changed, each taking what was typed in it. @param {Uint8Array} bytes @param {CellChange[]} changes @param {string} name */
export async function setCells(bytes, changes, name) {
  return write(await open(bytes, name), changes)
}

/** A cell as Files reads it, without what its formula came to: "=SUM(B2:B9) → 120" → "=SUM(B2:B9)", the arrow the first outside quotes. @param {string} text */
const bare = (text) => (text.startsWith('=') ? /^((?:[^"]|"[^"]*")*?) → /s.exec(text)?.[1] ?? text : text)

/**
 * A workbook with one passage of its text replaced, as Files reads it to the brain (a row's cells apart by tabs, a formula with what it came to): quoted
 * exactly, found once, within one row. The cells it spans take their new text, a formula without what it came to, which Excel works out; one that
 * ends its row may add cells after it, or empty them. @param {Uint8Array} bytes
 * @param {string} old @param {string} replacement @param {string} name @param {(text: string, old: string, replacement: string, name: string) => string} replaceOnce
 */
export async function replaceInSheet(bytes, old, replacement, name, replaceOnce) {
  if (/[\r\n]/.test(old + replacement)) throw new Error(`In ${name}, change one row at a time: no line breaks in the passage or the new text.`)
  const book = await open(bytes, name)
  const shared = sharedStrings(book.text('xl/sharedStrings.xml') ?? '')
  const lines = book.sheets.flatMap(({ path }, sheet) => sheetRows(book.text(path) ?? '', shared, book.dates, true).map((text, at) => ({ sheet, row: at + 1, text })))
  replaceOnce(lines.map((line) => line.text).join('\n'), old, replacement, name)
  // The passage has no line break, so it is within one row.
  const line = /** @type {(typeof lines)[number]} */ (lines.find((each) => each.text.includes(old)))
  const start = line.text.indexOf(old)
  const [was, now] = [line.text, line.text.slice(0, start) + replacement + line.text.slice(start + old.length)].map((text) => text.split('\t'))
  if (was.length !== now.length && start + old.length < line.text.length) throw new Error(`In ${name}, keep the cells a passage spans: as many tabs in the new text as in the passage, unless it ends its row.`)
  const changes = /** @type {CellChange[]} */ ([])
  for (let col = 0; col < Math.max(was.length, now.length); col++) {
    const [before, after] = [was[col] ?? '', now[col] ?? ''], value = bare(after), ref = `${column(col)}${line.row}`
    if (after === before || (value === after && value === bare(before))) continue
    // What a formula came to is Excel's to work out, never written.
    if (value === bare(before)) throw new Error(`${ref} in ${book.sheets[line.sheet].name} comes to what its formula, ${value}, works out: change the formula, or the cells it uses.`)
    changes.push({ sheet: line.sheet, ref, value })
  }
  return write(book, changes)
}
