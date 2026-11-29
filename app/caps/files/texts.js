// SPDX-License-Identifier: MIT
// Text out of the files fewer people share, loaded when one is read: OpenDocument text (.odt), Rich Text (.rtf) and
// Word 97–2003 (.doc), as extract.js reads a Word document: a paragraph a line, a heading with `#` where the file
// says it is one, a list's item with `-` or `1.`, a table's rows as `| a | b |`. And a file's whole text as
// Markdown, for a document started from it (caps/documents).
import { attr, decodeText, extractPages, tokens } from './extract.js'

/** A paragraph as its line: a heading's signs or a list item's before it. @param {string} text @param {number} head its level, or 0 @param {string} [mark] a list item's */
const line = (text, head, mark = '') => (head && text.trim() ? `${'#'.repeat(Math.min(head, 6))} ` : mark) + text

/** A table's row, its cells' own bars escaped. @param {string[]} cells */
const row = (cells) => `| ${cells.map((cell) => cell.trim().replace(/\|/g, '\\|')).join(' | ')} |`

// ─── OpenDocument ────────────────────────────────────────────────────────────

/** Tracked changes, which keep what was deleted, are left out. @param {string} source content.xml @param {string} [styles] styles.xml, for the lists it names @returns {string[]} */
export function odt(source, styles = '') {
  const numbered = new Set([...(styles + source).matchAll(/<text:list-style style:name="([^"]*)">\s*<text:list-level-style-number/g)].map((match) => match[1]))
  const lines = /** @type {string[]} */ ([]), lists = /** @type {boolean[]} */ ([])
  let para = '', open = 0, head = 0, item = false, gone = false, cells = /** @type {string[]} */ ([]), cell = '', inCell = 0
  for (const token of tokens(source.slice(Math.max(0, source.indexOf('<office:body'))))) {
    if ('text' in token) { if (open && !gone) para += token.text; continue }
    const { name, close, attrs, selfClosing } = token
    if (name === 'text:tracked-changes') gone = !close
    else if (gone) continue
    else if (name === 'text:p' || name === 'text:h') {
      if (!close && !selfClosing && !open++) head = name === 'text:h' ? Number(attr(attrs, 'text:outline-level') ?? 1) : 0
      // Its end, or an empty one's; one inside another, as a frame's is, ends with it.
      if (close ? --open : !selfClosing || open) continue
      if (inCell) cell += (cell ? ' ' : '') + para.trim()
      else lines.push(line(para, head, item ? '    '.repeat(lists.length - 1) + (lists.at(-1) ? '1. ' : '- ') : ''))
      para = '', item = false
    } else if (name === 'text:list') close ? lists.pop() : lists.push(attr(attrs, 'text:style-name') ? numbered.has(attr(attrs, 'text:style-name') ?? '') : Boolean(lists.at(-1)))
    else if (name === 'text:list-item' && !close) item = true
    else if (name === 'table:table-cell') close ? (inCell--, cells.push(cell), cell = '') : selfClosing ? cells.push('') : inCell++
    else if (name === 'table:table-row' && close) lines.push(row(cells)), cells = []
    else if (open && !close) para += name === 'text:s' ? ' '.repeat(Number(attr(attrs, 'text:c') ?? 1)) : name === 'text:tab' ? '\t' : name === 'text:line-break' ? '\n' : ''
  }
  return lines
}

// ─── Rich Text ───────────────────────────────────────────────────────────────

const SIGNS = /** @type {Record<string, string>} */ ({ par: '\n', sect: '\n', page: '\n', '\n': '\n', '\r': '\n', line: ' ', tab: '\t', emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', '~': '\u00a0', _: '\u2011', '\\': '\\', '{': '{', '}': '}' })
// What isn't the text: the fonts, colours and styles, the file's own notes, pictures, what repeats on each page, and any part a reader may skip (\*).
const APART = /^(fonttbl|colortbl|stylesheet|info|pict|object|header[lrf]?|footer[lrf]?|footnote|\*)$/
const PAGES = /** @type {Record<string, string>} */ ({ 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 10000: 'macintosh' })

/**
 * A heading is a paragraph with an outline level, as Word writes one. Letters are read as Unicode where the file gives them so, skipping
 * what it wrote for older readers, else from its code page. @param {string} source the file, a byte a character @returns {string[]}
 */
export function rtf(source) {
  const lines = /** @type {string[]} */ ([]), stack = /** @type {(typeof now)[]} */ ([]), bytes = /** @type {number[]} */ ([])
  let now = { apart: false, uc: 1, list: false }, text = '', mark = '', cells = /** @type {string[]} */ ([]), head = 0, table = false, page = new TextDecoder('windows-1252'), drop = 0
  /** Letters, after those still held as bytes; a list item's sign apart from its text. @param {string} some */
  const put = (some) => void (now.list ? (mark += page.decode(new Uint8Array(bytes.splice(0))) + some) : (text += page.decode(new Uint8Array(bytes.splice(0))) + some))
  for (const [, word, value, hex, sign, brace, plain] of source.matchAll(/\\([a-z]+)(-?\d+)? ?|\\'([\da-f]{2})|\\([^a-z])|([{}])|([^\\{}\r\n]+)/gi)) {
    const name = word ?? sign
    if (brace === '{') stack.push({ ...now })
    // A list item's sign, written out for readers that know no lists: a number or a letter, or a bullet.
    else if (brace) put(''), mark = now.list && !stack.at(-1)?.list ? (/[\p{L}\p{N}]/u.test(mark) ? '1. ' : '- ') : mark, now = stack.pop() ?? now
    else if (now.apart) continue
    else if (hex) drop ? drop-- : bytes.push(parseInt(hex, 16))
    else if (plain) put(plain.slice(drop)), drop = Math.max(0, drop - plain.length)
    else if (name === 'u') put(String.fromCharCode(Number(value) & 0xffff)), drop = now.uc
    else if (name === 'uc') now.uc = Number(value)
    else if (name === 'ansicpg') try { page = new TextDecoder(PAGES[value] ?? `windows-${value}`) } catch { /* one no browser reads: as Western Europe's */ }
    else if (APART.test(name)) now.apart = true
    else if (name === 'listtext' || name === 'pntext') now.list = true, mark = ''
    else if (name === 'outlinelevel') head = Number(value) + 1
    else if (name === 'pard') head = 0, table = false
    else if (name === 'intbl') table = true
    else if (name === 'cell') put(''), cells.push(text), text = mark = ''
    else if (name === 'row') lines.push(row(cells)), cells = []
    else if (SIGNS[name] !== '\n' || table) put(SIGNS[name] === '\n' ? ' ' : SIGNS[name] ?? '')
    else put(''), lines.push(line(text, head, mark)), text = mark = ''
  }
  if (text.trim()) lines.push(line(text, head, mark))
  return lines
}

// ─── Word 97–2003 ────────────────────────────────────────────────────────────

/**
 * The text of the document itself, without its notes, headers and footers, from the pieces its table names ([MS-DOC]), the two
 * read from the compound file that holds them ([MS-CFB]). Headings and lists are in styles this doesn't read: their text comes as
 * paragraphs. One locked with a password isn't read. @param {Uint8Array} bytes @returns {string[]}
 */
export function doc(bytes) {
  const data = (/** @type {Uint8Array} */ part) => new DataView(part.buffer, part.byteOffset, part.byteLength), file = data(bytes), END = 0xfffffffa
  const size = 1 << file.getUint16(30, true), small = 1 << file.getUint16(32, true), sector = (/** @type {number} */ n) => bytes.subarray((n + 1) * size, (n + 2) * size)
  const numbers = (/** @type {Uint8Array} */ part, view = data(part)) => Array.from({ length: part.length >> 2 }, (_, i) => view.getUint32(i * 4, true))
  // Where the allocation table is: 109 sectors named in the header, more in a chain of their own, each sector of it ending with the next's place.
  const tables = Array.from({ length: 109 }, (_, i) => file.getUint32(76 + i * 4, true)).filter((n) => n < END)
  for (let at = file.getUint32(68, true), list = [0]; at < END && tables.length < 1e6; at = list[list.length - 1]) tables.push(...(list = numbers(sector(at))).slice(0, -1).filter((n) => n < END))
  // A Mac writes a large file's table in a row and names only its first 109 sectors: the rest follow them.
  for (let n = (tables.at(-1) ?? END) + 1; tables.length < Math.min(file.getUint32(44, true), 1e6); n++) tables.push(n)
  const fat = tables.flatMap((n) => numbers(sector(n)))
  /** A stream: its sectors, each naming the next. @param {number} start @param {number[]} next @param {(n: number) => Uint8Array} one @param {number} [length] */
  const chain = (start, next, one, length) => {
    const parts = /** @type {Uint8Array[]} */ ([])
    for (let at = start; at < END && parts.length <= next.length; at = next[at]) parts.push(one(at))
    // Each is as long as the first, but the file's last when it was cut short.
    return parts.reduce((whole, part, i) => (whole.set(part, i * parts[0].length), whole), new Uint8Array(parts.length * (parts[0]?.length ?? 0))).subarray(0, length)
  }
  const folder = chain(file.getUint32(48, true), fat, sector), entries = new Map()
  for (let at = 0; at + 128 <= folder.length; at += 128) entries.set(new TextDecoder('utf-16le').decode(folder.subarray(at, at + Math.max(0, data(folder).getUint16(at + 64, true) - 2))), [data(folder).getUint32(at + 116, true), data(folder).getUint32(at + 120, true)])
  // A stream under 4096 bytes is kept in small sectors, inside the root's own stream.
  const [first, length] = entries.get('Root Entry') ?? [END, 0], root = chain(first, fat, sector, length), smalls = numbers(chain(file.getUint32(60, true), fat, sector))
  const stream = (/** @type {string} */ name, [start, length] = entries.get(name) ?? [END, 0]) => (length < file.getUint32(56, true) ? chain(start, smalls, (n) => root.subarray(n * small, (n + 1) * small), length) : chain(start, fat, sector, length))
  const word = stream('WordDocument'), flags = data(word).getUint16(10, true), table = stream(flags & 0x200 ? '1Table' : '0Table'), names = data(table)
  // Not Word's (0xa5ec), older than Word 97, whose files are laid out otherwise, or locked.
  if (data(word).getUint16(0, true) !== 0xa5ec || data(word).getUint16(2, true) < 193 || flags & 0x100 || !table.length) throw new Error('not read')
  let at = data(word).getUint32(0x1a2, true), text = ''
  while (table[at] === 1) at += 3 + names.getUint16(at + 1, true)
  const count = (names.getUint32(at + 1, true) - 4) / 12
  for (let i = 0; i < count; i++) {
    const letters = names.getUint32(at + 9 + i * 4, true) - names.getUint32(at + 5 + i * 4, true), where = names.getUint32(at + 5 + (count + 1) * 4 + i * 8 + 2, true), from = where & 0x40000000 ? (where & 0x3fffffff) / 2 : where
    text += where & 0x40000000 ? new TextDecoder('windows-1252').decode(word.subarray(from, from + letters)) : new TextDecoder('utf-16le').decode(word.subarray(from, from + letters * 2))
  }
  // Left out: a field's own code, the marks of pictures and notes. A cell ends with \x07, and so does its row, after its last: looked for only in a
  // paragraph that has one, since a long one without is searched from each of its letters.
  return text.slice(0, data(word).getInt32(0x4c, true)).replace(/\x13[^\x13-\x15]*(\x14|(?=\x15))|[\x00-\x06\x08\x15\x1f]/g, '').replace(/\x1e/g, '\u2011').split(/[\r\x0b\x0c]/)
    .flatMap((one) => (one.includes('\x07') ? one.replace(/((?:[^\x07]*\x07)+?)\x07/g, (_, cells) => `${row(cells.slice(0, -1).split('\x07'))}\r`).split('\r') : one))
}

// ─── A document started from a file ──────────────────────────────────────────

/** A bullet written as a letter, as a PDF has one, and a file made by a program that knows no lists; a table's row; a list's item. */
const BULLET = /^[•▪◦·‣]\s*/, ROW = /^\|.*\|$/, ITEM = /^(?: {4})*(?:- |1\. )/

/**
 * Lines a paragraph each as Markdown, as Jean writes it: an empty line between two blocks, none between a table's rows, which take a
 * rule under their first, or one list's items, indented as they came; any other line from its first letter. @param {string} text
 */
export const blocks = (text) => text.split('\n').filter((one) => one.trim()).map((one) => (ROW.test(one) || ITEM.test(one) ? one.trimEnd() : one.trim().replace(BULLET, '- '))).map((one, i, all) => {
  const after = all[i + 1] ?? '', rule = ROW.test(one) && !ROW.test(all[i - 1] ?? '') ? `\n|${' --- |'.repeat(one.split(/(?<!\\)\|/).length - 2)}` : ''
  // Two items of one list: of the same sign, or one a level under the other.
  const tied = ROW.test(one) ? ROW.test(after) : ITEM.test(one) && ITEM.test(after) && (ITEM.exec(one)?.[0] === ITEM.exec(after)?.[0] || one.search(/\S/) !== after.search(/\S/))
  return one + rule + (tied ? '\n' : '\n\n')
}).join('').replace(/\n+$/, '\n')

/**
 * A PDF's pages as Markdown. A PDF has lines, not paragraphs: a line that ran to the edge goes on with the next, unless that one is a
 * heading or a list's item, with no space after a Chinese or Japanese letter or sign; any other ends its paragraph. What most pages repeat at their top or their foot, their numbers aside, is the
 * page's, not the text's, and is left out. @param {string[]} pages
 */
export function prose(pages) {
  const same = (/** @type {string} */ one) => one.trim().replace(/\d+/g, '0'), parts = pages.map((page) => page.split('\n').filter((one) => one.trim())), atEdge = (/** @type {string[]} */ all, /** @type {number} */ i) => i < 2 || i > all.length - 3
  const repeated = (/** @type {string} */ one) => parts.filter((all) => all.some((other, i) => atEdge(all, i) && same(other) === same(one))).length > Math.max(2, pages.length / 2)
  const lines = parts.flatMap((all) => all.filter((one, i) => !(atEdge(all, i) && repeated(one)))), wide = ([...lines].sort((a, b) => a.length - b.length)[Math.floor(lines.length * 0.9)]?.length ?? 0) * 0.85
  return lines.map((one, i) => one.replace(BULLET, '- ') + (one.length < wide || /^(#|[•▪◦·‣-]\s|\d+[.)]\s)/.test(lines[i + 1] ?? '#') || /^#/.test(one) ? '\n\n' : /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]$/.test(one) ? '' : ' ')).join('').replace(/\n+$/, '\n')
}

/**
 * A file's text as a document's Markdown: Markdown and plain text as they are, their own head left out; with `named`, a text that opens with
 * no title takes its file's name for one. Null for a kind that isn't read. @param {string} name @param {Uint8Array} bytes @param {boolean} [named] @returns {Promise<string | null>}
 */
export async function asMarkdown(name, bytes, named) {
  const text = /\.pdf$/i.test(name) ? prose(await (await import('./pdf.js')).pdfPages(bytes)) : /\.(md|markdown|txt)$/i.test(name) ? decodeText(bytes).replace(/^---\n[\s\S]*?\n---\n/, '')
    : /\.(docx?|odt|rtf)$/i.test(name) ? blocks(((await extractPages(name, bytes, true)) ?? []).join('\n')) : null
  return named && text?.trim() && !/^\s*# /.test(text) ? `# ${name.replace(/\.[^.]+$/, '')}\n\n${text}` : text
}
