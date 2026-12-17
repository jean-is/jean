// SPDX-License-Identifier: MIT
// Files Jean makes (D119): a Word document from Markdown, a spreadsheet from CSV or Markdown
// tables, or any other text file as it is. Office files are zips of XML, written with
// core/zip.js and the lexer Jean already loads: no file-format library. Those that can say so
// say a trained model made them, as the AI Act asks (D324): Word's and Excel's in their document
// properties, a drawing in its XMP, a web page in schema.org's terms. Pure, so Node's tests run it.
import { lexed } from '../layouts/shapes.js'
import { writeZip } from '../../core/zip.js'
import { xmpOf, GENERATED } from '../pictures/mark.js'
import { BRAND } from '../../brand.js'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const TEXT = /** @type {Record<string, string>} */ ({
  txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values',
  html: 'text/html', htm: 'text/html', svg: 'image/svg+xml', xml: 'application/xml', json: 'application/json',
  ics: 'text/calendar', vcf: 'text/vcard', yaml: 'application/yaml', yml: 'application/yaml', css: 'text/css',
  js: 'text/javascript', py: 'text/x-python', sql: 'application/sql', srt: 'application/x-subrip', vtt: 'text/vtt', log: 'text/plain',
})
// Kinds that aren't text: written as text, they would be broken files. Any other kind is text.
const BINARY = new Set(('pdf doc docm dot xls xlsm xlsb ppt pptx pptm odt ods odp pages numbers key epub zip gz tgz bz2 xz 7z rar tar iso ' +
  'png jpg jpeg gif webp avif heic heif bmp tif tiff ico psd mp3 wav m4a aac ogg flac wma mp4 m4v mov webm avi mkv wmv ' +
  'exe msi dmg apk jar wasm woff woff2 ttf otf sqlite db parquet').split(' '))

const encoder = new TextEncoder()

/** A name every system takes: no folders, none of the characters Windows refuses, at most 120 characters. @param {string} name */
export function fileName(name) {
  const clean = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/ (?=\.[a-z0-9]{1,8}$)/i, '').replace(/^\.+\s*/, '')
  const ext = /\.[a-z0-9]{1,8}$/i.exec(clean)?.[0] ?? ''
  return clean.length > 120 ? clean.slice(0, 120 - ext.length).trimEnd() + ext : clean
}

/** Letter-sized paper where the region of a locale uses it, else A4. @param {string} [locale] @returns {'a4' | 'letter'} */
export function paperFor(locale) {
  try {
    return /^(US|CA|MX|PH|CL|CO|VE|PR)$/.test(new Intl.Locale(locale ?? '').maximize().region ?? '') ? 'letter' : 'a4'
  } catch {
    return 'a4'
  }
}

/**
 * The file a name and its content make: the extension says which kind.
 * @param {string} name @param {string} content Markdown for .docx, CSV or Markdown tables for .xlsx, else the text itself
 * @param {{ paper?: 'a4' | 'letter', date?: Date, look?: Look | null, pictures?: Map<string, Picture>, made?: boolean }} [options] a Word file's: in the look here (D601, D663), the
 *   pictures it holds by the address its Markdown gives them or the code they draw, and whether a trained model made it, as what the user wrote themself isn't (D324)
 * @returns {Promise<{ name: string, mimeType: string, bytes: Uint8Array, checks?: string, pages?: string[] }>} a workbook's `checks`: what its formulas come to that the brain
 *   should fix; its `pages`: its text as the brain reads it, each formula with what it came to
 */
export async function makeFile(name, content, { paper = 'a4', date, look, pictures, made = true } = {}) {
  const clean = fileName(name), ext = /\.([a-z0-9]{1,8})$/i.exec(clean)?.[1].toLowerCase() ?? ''
  if (!content.trim()) throw new Error('The file has no content.')
  if (ext === 'docx') return { name: clean, mimeType: DOCX, bytes: await docx(content, paper, date, look ?? {}, pictures, made, clean.slice(0, -5)) }
  // What formulas came to, which the brain may copy from what it read, is no part of them.
  if (ext === 'xlsx') return { name: clean, mimeType: XLSX, ...await xlsx(bare(content), date, look ?? {}, clean.slice(0, -5)) }
  if (!ext) throw new Error('Name the file with its kind, e.g. "Report.docx", "Budget.xlsx" or "Notes.txt".')
  if (BINARY.has(ext)) throw new Error(`A .${ext} file can't be made: it isn't text. Make a Word document (.docx, which Word saves as PDF too), a spreadsheet (.xlsx), a drawing (.svg) or a text file (.md, .csv, .html…).`)
  // A byte-order mark, so Excel reads a CSV as UTF-8.
  return { name: clean, mimeType: TEXT[ext] ?? 'text/plain', bytes: encoder.encode((/^[ct]sv$/.test(ext) ? '\ufeff' : '') + (MARKS[ext]?.(content) ?? content)) }
}


/**
 * A file's text with one passage changed: the passage must be there exactly once.
 * @param {string} text @param {string} passage @param {string} replacement @param {string} name for the messages
 */
export function replaceOnce(text, passage, replacement, name) {
  if (!passage) throw new Error('Quote the passage to change.')
  const count = text.split(passage).length - 1
  if (count === 1) return text.replace(passage, () => replacement)
  if (count) throw new Error(`The passage is in ${name} ${count} times: quote more of the text around it.`)
  throw new Error(`The passage is not in ${name}, which reads:\n${text.length > 3000 ? `${text.slice(0, 3000)}\n…` : text}`)
}

// ─── XML ─────────────────────────────────────────────────────────────────────

const ESCAPES = /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })
/** Text safe in XML: escaped, without the characters XML forbids. @param {string} text */
const xml = (text) => text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, (char) => ESCAPES[char])
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

/** @param {[string, string][]} parts path → content type, under officedocument's but the title's @param {string[]} [pictures] the kinds of picture it holds */
const contentTypes = (parts, pictures = []) => `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${
  pictures.map((kind) => `<Default Extension="${kind}" ContentType="image/${kind}"/>`).join('')}${parts.map(([path, type]) => `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-${type === 'core' ? 'package.core-properties' : `officedocument.${type}`}+xml"/>`).join('')}</Types>`

/** @param {[string, string, string, string?][]} links id, type (under officeDocument's but the title's), target, and External for a web address */
const relationships = (links) => `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${
  links.map(([id, type, target, mode]) => `<Relationship Id="${id}" Type="${type === 'core' ? `${PACKAGE}/relationships/metadata/core-properties` : `${OFFICE}/${type}`}" Target="${xml(target)}"${mode ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`

/** A file's title, which Word and Excel show and read out (RGAA 13.3): its name. @param {string} title */
const core = (title) => `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title></cp:coreProperties>`
/** @param {Record<string, string | Uint8Array>} parts path → XML, or a picture's bytes @param {Date} [date] */
const zip = (parts, date) => writeZip(Object.entries(parts).map(([name, part]) => ({ name, bytes: typeof part === 'string' ? encoder.encode(part) : part })), date)

/** Arabic, Hebrew, Persian, Urdu, Syriac, Thaana… */
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
/** Whether a text reads right to left: its first letter does. @param {string} text */
const rightToLeft = (text) => RTL.test(/\p{L}/u.exec(text)?.[0] ?? '')

// ─── The AI Act's mark (D324) ────────────────────────────────────────────────

/** What a web page says of how it was made, in schema.org's terms for IPTC's: a trained model, and the system. */
const MADE = /* html */ `<script type="application/ld+json">{"@context":"https://schema.org","@type":"CreativeWork","digitalSourceType":"https://schema.org/TrainedAlgorithmicMediaDigitalSource","creator":{"@type":"SoftwareApplication","name":${JSON.stringify(BRAND.name)}}}</script>`
/** A web page's mark in its head, else at its start; a drawing's XMP in its metadata, after its opening tag. Text that already says so stays as it is. */
const MARKS = /** @type {Record<string, (text: string) => string>} */ ({
  html: (text) => (text.includes('TrainedAlgorithmicMediaDigitalSource') ? text : /<\/head>/i.test(text) ? text.replace(/<\/head>/i, (end) => `${MADE}${end}`) : `${MADE}\n${text}`),
  svg: (text) => (text.includes(GENERATED) ? text : text.replace(/<svg\b[^>]*[^/]>/, (open) => `${open}<metadata>${xmpOf(BRAND.name)}</metadata>`)),
})
MARKS.htm = MARKS.html
/** A Word document's or a workbook's custom properties: IPTC's Digital Source Type and the system, which Word and Excel show under Properties. */
const CUSTOM = `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">${
  [['DigitalSourceType', GENERATED], ['AISystemUsed', BRAND.name]].map(([name, value], i) => `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="${i + 2}" name="${name}"><vt:lpwstr>${xml(value)}</vt:lpwstr></property>`).join('')}</Properties>`

// ─── Word ────────────────────────────────────────────────────────────────────

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const PAPER = { a4: '<w:pgSz w:w="11906" w:h="16838"/>', letter: '<w:pgSz w:w="12240" w:h="15840"/>' }

/** @typedef {{ links: string[], lists: [number, number][], media: Picture[], pictures?: Map<string, Picture>, colour?: string, fill?: string }} Parts what the other parts list as the document is written: link addresses, each numbered list's start and level, the pictures it holds of those it was given; the look's colour and pale fill */
/** A picture as Word takes it, the size it shows at in CSS pixels. @typedef {{ bytes: Uint8Array, type: 'png' | 'jpeg', width: number, height: number }} Picture */
/** The look here on white paper (ui/kit.js, D601, D663): its colours as `#rrggbb`, those for words reading on white, its voice or its own fonts, and for Word, its logo and the corner it sits in. @typedef {{ colour?: string, ink?: string, muted?: string, soft?: string, voice?: string, fonts?: { heading: string[], body: string[] }, logo?: Picture | string, logoAt?: string }} Look */
/** @typedef {{ b?: boolean, i?: boolean, s?: boolean, code?: boolean, link?: boolean }} Format */

/** @param {string} markdown @param {'a4' | 'letter'} paper @param {Date | undefined} date @param {Look} look @param {Map<string, Picture> | undefined} pictures @param {boolean} made @param {string} title */
async function docx(markdown, paper, date, look, pictures, made, title) {
  /** @type {Parts} */
  const parts = { links: [], lists: [], media: [], pictures, colour: look.colour?.slice(1), fill: look.soft?.slice(1) }
  const body = blocks(lexed(markdown, { breaks: true }), parts) || '<w:p/>'
  // The logo on every page in its corner, as on a slide: in the page's head, or its foot.
  const { logoAt = 'top-end' } = look, logo = typeof look.logo === 'object' ? look.logo : undefined, [edge, tag] = logoAt.startsWith('bottom') ? ['footer', 'ftr'] : ['header', 'hdr']
  const section = `<w:sectPr>${logo ? `<w:${edge}Reference w:type="default" r:id="rIdLogo"/>` : ''}${PAPER[paper]}<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`
  return zip({
    '[Content_Types].xml': contentTypes([['word/document.xml', 'wordprocessingml.document.main'], ['word/styles.xml', 'wordprocessingml.styles'], ['word/numbering.xml', 'wordprocessingml.numbering'], ['docProps/core.xml', 'core'], ...(made ? /** @type {[string, string][]} */ ([['docProps/custom.xml', 'custom-properties']]) : []),
      ...(logo ? /** @type {[string, string][]} */ ([[`word/${edge}.xml`, `wordprocessingml.${edge}`]]) : [])], [...new Set([...parts.media, ...(logo ? [logo] : [])].map(({ type }) => type))]),
    '_rels/.rels': relationships([['rId1', 'officeDocument', 'word/document.xml'], ['rId3', 'core', 'docProps/core.xml'], ...(made ? /** @type {[string, string, string][]} */ ([['rId2', 'custom-properties', 'docProps/custom.xml']]) : [])]),
    ...(made && { 'docProps/custom.xml': CUSTOM }), 'docProps/core.xml': core(title),
    'word/_rels/document.xml.rels': relationships([['rId1', 'styles', 'styles.xml'], ['rId2', 'numbering', 'numbering.xml'],
      ...parts.links.map((url, i) => /** @type {[string, string, string, string]} */ ([`rIdLink${i + 1}`, 'hyperlink', url, 'External'])),
      ...parts.media.map(({ type }, i) => /** @type {[string, string, string]} */ ([`rIdPicture${i + 1}`, 'image', `media/picture${i + 1}.${type}`])), ...(logo ? /** @type {[string, string, string][]} */ ([['rIdLogo', edge, `${edge}.xml`]]) : [])]),
    'word/document.xml': `${HEAD}<w:document xmlns:w="${W}" xmlns:r="${OFFICE}"><w:body>${body}${section}</w:body></w:document>`,
    'word/styles.xml': stylesOf(look),
    'word/numbering.xml': numbering(parts.lists),
    ...Object.fromEntries(parts.media.map(({ bytes, type }, i) => [`word/media/picture${i + 1}.${type}`, bytes])),
    ...(logo && { [`word/media/logo.${logo.type}`]: logo.bytes, [`word/_rels/${edge}.xml.rels`]: relationships([['rId1', 'image', `media/logo.${logo.type}`]]),
      // In a document that reads right to left, Word's left is where a line starts, as an end's right is where it ends.
      [`word/${edge}.xml`]: `${HEAD}<w:${tag} xmlns:w="${W}" xmlns:r="${OFFICE}"><w:p><w:pPr>${rightToLeft(markdown) ? '<w:bidi/>' : ''}<w:jc w:val="${logoAt.endsWith('end') ? 'right' : 'left'}"/></w:pPr>${drawing('rId1', logo, '', 1)}</w:p></w:${tag}>` }),
  }, date)
}

/** The widest and tallest a picture shows, the text's room on A4 between Word's margins, in EMU (9,525 to a CSS pixel). */
const ROOM = [5731200, 8229600]
/** A picture in a line of the text, no larger than its room. @param {string} rel its relationship @param {Picture} picture @param {string} alt @param {number} id */
function drawing(rel, { width, height }, alt, id) {
  const scale = Math.min(9525, ROOM[0] / width, ROOM[1] / height), [cx, cy] = [width, height].map((side) => Math.round(side * scale))
  return `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${xml(alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
}

/** One of the pictures the document was given, in its place, else what stands for it. @param {Parts} parts @param {string} at what it was given by @param {string} alt @param {string} or */
const given = (parts, at, alt, or, picture = parts.pictures?.get(at)) => (picture ? drawing(`rIdPicture${parts.media.push(picture)}`, picture, alt, parts.media.length + 1) : or)

/** @param {any[]} tokens @param {Parts} parts @param {string} [style] a paragraph style for all of them (a quote's) @returns {string} */
function blocks(tokens, parts, style = '') {
  return tokens.map((token) => {
    switch (token.type) {
      case 'heading': return paragraph(runs(token.tokens, parts), { style: `Heading${token.depth}`, text: token.text })
      case 'paragraph': case 'text': return paragraph(runs(token.tokens ?? [token], parts), { style, text: token.text })
      case 'list': return list(token, parts, 0)
      case 'table': return table(token, parts)
      case 'blockquote': return blocks(token.tokens, parts, 'Quote')
      // Code an answer draws (a chart, a diagram), as the picture it was given of it.
      case 'code': return paragraph(given(parts, token.text, '', run(token.text, { code: true })), { style: parts.pictures?.has(token.text) ? '' : 'Code' })
      case 'hr': return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr></w:pPr></w:p>'
      // Raw HTML is shown as text, as in answers.
      case 'html': return paragraph(run(token.text.trim()), { style, text: token.text })
      default: return ''
    }
  }).join('')
}

/**
 * @param {string} content runs
 * @param {{ style?: string, text?: string, numbering?: [number, number], indent?: number, align?: string | null, tight?: boolean }} options
 *   numbering: the list's id and level; text: what decides the direction; tight: no space after it (a table's cells)
 */
function paragraph(content, { style = '', text = '', numbering, indent, align, tight } = {}) {
  // In the order the schema wants them: Word refuses a file that mixes it up.
  const props = (style ? `<w:pStyle w:val="${style}"/>` : '')
    + (numbering ? `<w:numPr><w:ilvl w:val="${numbering[1]}"/><w:numId w:val="${numbering[0]}"/></w:numPr>` : '')
    + (rightToLeft(text) ? '<w:bidi/>' : '')
    + (tight ? '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>' : '')
    + (indent ? `<w:ind w:left="${indent}"/>` : '')
    + (align === 'center' || align === 'right' ? `<w:jc w:val="${align}"/>` : '')
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${content}</w:p>`
}

/** Inline tokens as runs. @param {any[]} tokens @param {Parts} parts @param {Format} [format] @returns {string} */
function runs(tokens = [], parts, format = {}) {
  return tokens.map((token) => {
    switch (token.type) {
      case 'strong': return runs(token.tokens, parts, { ...format, b: true })
      case 'em': return runs(token.tokens, parts, { ...format, i: true })
      case 'del': return runs(token.tokens, parts, { ...format, s: true })
      case 'codespan': return run(token.text, { ...format, code: true })
      case 'br': return '<w:r><w:br/></w:r>'
      case 'checkbox': return run(token.checked ? '☑ ' : '☐ ', format)
      case 'image': return given(parts, token.href, token.text, run(`[${token.text || token.href}]`, format))
      case 'link': {
        const inner = runs(token.tokens, parts, { ...format, link: true })
        if (!/^(https?:|mailto:)/i.test(token.href)) return inner
        parts.links.push(token.href)
        return `<w:hyperlink r:id="rIdLink${parts.links.length}">${inner}</w:hyperlink>`
      }
      default: return token.tokens ? runs(token.tokens, parts, format) : run(String(token.text ?? ''), format)
    }
  }).join('')
}

/** @param {string} text @param {Format} [format] */
function run(text, format = {}) {
  if (!text) return ''
  const props = (format.link ? '<w:rStyle w:val="Hyperlink"/>' : '')
    + (format.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : '')
    + (format.b ? '<w:b/><w:bCs/>' : '') + (format.i ? '<w:i/><w:iCs/>' : '') + (format.s ? '<w:strike/>' : '')
    + (RTL.test(text) ? '<w:rtl/>' : '')
  // Line breaks and tabs are elements of their own.
  const content = text.split('\n').map((line) => line.split('\t').map((part) => (part ? `<w:t xml:space="preserve">${xml(part)}</w:t>` : '')).join('<w:tab/>')).join('<w:br/>')
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${content}</w:r>`
}

/** Each item is a numbered or bulleted paragraph; what follows in it is indented to match. @param {any} token @param {Parts} parts @param {number} level */
function list(token, parts, level) {
  if (token.ordered) parts.lists.push([Number(token.start) || 1, level])
  // Bullets are list 1; each numbered list has its own, so it starts at its own number.
  const id = token.ordered ? parts.lists.length + 1 : 1
  return token.items.map((/** @type {any} */ item) => {
    let first = true
    return item.tokens.map((/** @type {any} */ child) => {
      if (child.type === 'list') return list(child, parts, Math.min(level + 1, 8))
      if (child.type === 'checkbox') return ''
      if (child.type !== 'text' && child.type !== 'paragraph') return blocks([child], parts)
      const box = item.task && first ? [{ type: 'checkbox', checked: item.checked }] : []
      const options = first ? { numbering: /** @type {[number, number]} */ ([id, level]) } : { indent: 720 * (level + 1) }
      first = false
      return paragraph(runs([...box, ...(child.tokens ?? [child])], parts), { ...options, text: child.text })
    }).join('')
  }).join('')
}

const BORDERS = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('')}</w:tblBorders>`
  + '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>'

/** Borders and shading on the table itself, not in a style: previews and other apps show them too. @param {any} token @param {Parts} parts */
function table(token, parts) {
  const width = Math.floor(9000 / token.header.length)
  const direction = rightToLeft(token.header.map((/** @type {any} */ cell) => cell.text).join(' ')) ? '<w:bidiVisual/>' : ''
  /** @param {any[]} cells @param {boolean} header */
  const row = (cells, header) => `<w:tr>${header ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.map((cell, i) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${header && parts.colour ? `<w:tcBorders><w:bottom w:val="single" w:sz="12" w:space="0" w:color="${parts.colour}"/></w:tcBorders>` : ''}${header ? `<w:shd w:val="clear" w:color="auto" w:fill="${parts.fill ?? 'F2F2F2'}"/>` : ''}</w:tcPr>${
    paragraph(runs(cell.tokens, parts, { b: header }), { text: cell.text, align: token.align[i], tight: true })}</w:tc>`).join('')}</w:tr>`
  // A paragraph after it, as Word keeps one: two tables in a row would merge.
  return `<w:tbl><w:tblPr>${direction}<w:tblW w:w="5000" w:type="pct"/>${BORDERS}</w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(token.header.length)}</w:tblGrid>${
    row(token.header, true)}${token.rows.map((/** @type {any[]} */ cells) => row(cells, false)).join('')}</w:tbl><w:p/>`
}

/** @param {[number, number][]} lists each numbered list's first number and level */
function numbering(lists) {
  const BULLETS = ['•', '◦', '▪']
  const NUMBERS = ['decimal', 'lowerLetter', 'lowerRoman']
  /** @param {(level: number) => [string, string]} kind format and text, by level */
  const levels = (kind) => Array.from({ length: 9 }, (_, level) => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${kind(level)[0]}"/><w:lvlText w:val="${kind(level)[1]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('')
  return `${HEAD}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0">${levels((level) => ['bullet', BULLETS[level % 3]])}</w:abstractNum><w:abstractNum w:abstractNumId="1">${
    levels((level) => [NUMBERS[level % 3], `%${level + 1}.`])}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${
    lists.map(([start, level], i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`
}

/** Each voice's faces in Word, Office's own, its headings' then its words', where calm keeps Word's (D601). */
const FACES = /** @type {Record<string, [string, string]>} */ ({ elegant: ['Georgia', 'Calibri'], bold: ['Arial Narrow', 'Calibri'], friendly: ['Trebuchet MS', 'Trebuchet MS'] })
/** @param {string} face */
const fonts = (face) => `<w:rFonts w:ascii="${xml(face)}" w:hAnsi="${xml(face)}" w:cs="Arial"/>`
/** The face of a stack Word can name: its first that is no browser's family. @param {string[] | undefined} faces */
const named = (faces) => faces?.find((face) => !/^(ui-.*|system-ui|serif|sans-serif|monospace|cursive|fantasy)$/.test(face))
/** @param {string | undefined} colour #rrggbb @param {string} [or] without one */
const colourOf = (colour, or) => (colour || or ? `<w:color w:val="${colour?.slice(1) ?? or}"/>` : '')

/** @param {number} level @param {number} size in half-points @param {string[]} look its face and its colour, each where the schema has it */
const heading = (level, size, [face, colour]) => `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${level < 3 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${level - 1}"/></w:pPr><w:rPr>${face}<w:b/><w:bCs/>${colour}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`

/** A look's faces in Office, its headings' then its words', its own else its voice's. @param {Look} look */
const faces = ({ voice, fonts: own }) => ((voiced, body) => [named(own?.heading) ?? (own ? body : voiced), body])(FACES[voice ?? '']?.[0] ?? 'Calibri', named(own?.body) ?? FACES[voice ?? '']?.[1] ?? 'Calibri')

/** The styles: words in the look's ink and faces, headings and links in its colour, a quote in its muted one, code on its pale fill. @param {Look} own */
function stylesOf(own) {
  const { colour, ink, muted, soft } = own, [head, body] = faces(own), look = [head === body ? '' : fonts(head), colourOf(colour)]
  return `${HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr>${fonts(body)}${colourOf(ink)}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${xml(globalThis.document?.documentElement.lang || 'en')}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    // In the style too, as previews read none of the document's defaults.
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr>${fonts(body)}${colourOf(ink)}</w:rPr></w:style>`
    + [36, 30, 26, 24, 22, 22].map((size, i) => heading(i + 1, size, look)).join('')
    + `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/><w:iCs/>${colourOf(muted, '595959')}</w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="${soft?.slice(1) ?? 'F2F2F2'}"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>`
    + `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr>${colourOf(colour, '0563C1')}<w:u w:val="single"/></w:rPr></w:style></w:styles>`
}

// ─── Excel ───────────────────────────────────────────────────────────────────

const SHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

/** @typedef {{ name: string, rows: string[][] }} Sheet */

/**
 * The sheets a spreadsheet's content describes: its Markdown tables, each named by the heading
 * above it, or else CSV (or tab-separated) text as one sheet, named after the file. A table's line under its head takes as many
 * cells as the head, which a brain miscounts in a wide table, and Markdown would then read as no table at all.
 * @param {string} content @param {string} title the file's name without its extension
 * @returns {Sheet[]}
 */
export function sheetsIn(content, title) {
  /** @type {Sheet[]} */
  const sheets = []
  let heading = ''
  for (const token of lexed(content.replace(/^(\|.*\|)[ \t]*\r?\n\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/gm, (_, head) => `${head}\n|${'---|'.repeat(head.split('|').length - 2)}`))) {
    if (token.type === 'heading') heading = token.text
    else if (token.type === 'table') sheets.push({ name: heading, rows: [token.header, ...token.rows].map((row) => row.map((/** @type {any} */ cell) => plain(cell.tokens))) })
  }
  if (!sheets.length) sheets.push({ name: title, rows: csvRows(content) })
  // Excel's rules: 31 characters at most, none of []:*?/\, each name its own.
  /** @type {Set<string>} */
  const taken = new Set()
  return sheets.map(({ name, rows }, i) => {
    const base = name.replace(/[[\]:*?/\\]+/g, ' ').replace(/\s+/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31).trim() || `${title.slice(0, 26).trim() || 'Sheet'} ${i + 1}`
    let clean = base
    for (let n = 2; taken.has(clean.toLowerCase()); n++) clean = `${base.slice(0, 27).trim()} ${n}`
    taken.add(clean.toLowerCase())
    return { name: clean, rows }
  })
}

/**
 * A workbook's text without what its formulas came to, as the brain reads them (`withResults()`): "| =SUM(B2:B9) → 120 |" →
 * "| =SUM(B2:B9) |": a formula's first arrow outside its quotes and a result, never empty nor quoted (`shown()`), up to its cell's end. @param {string} text
 */
export const bare = (text) => text.replace(/((?:^|[|,;\t])[ \t]*"?=(?:[^"\n|]|"[^"\n]*")*?) → [^"|\n]+?(?=[ \t]*(?:[|,;\t"]|$))/gm, '$1')

/**
 * The brain's text with what each formula came to after it, "=SUM(B2:B9) → 120", each found as a whole cell after the one before,
 * as written or quoted in CSV; the text as written if reading past them wouldn't give it back.
 * @param {string} content @param {[string, string][]} results each formula's cell as read, and what it shows
 */
function withResults(content, results) {
  let shown = '', at = 0
  for (const [formula, result] of results) {
    const cell = Object.assign(new RegExp(`(?<=(?:^|[|,;\\t])[ \\t]*"?)(?:${[formula, formula.replace(/"/g, '""')].map((form) => form.replace(/[.*+?^${}()[\]\\]/g, '\\$&')).join('|')})(?=[ \\t]*(?:[|,;\\t"]|$))`, 'gm'), { lastIndex: at })
    if (result && cell.exec(content)) shown += `${content.slice(at, cell.lastIndex)} → ${result}`, at = cell.lastIndex
  }
  return bare(shown += content.slice(at)) === content ? shown : content
}

/** A cell's inline tokens as plain text. @param {any[]} tokens @returns {string} */
const plain = (tokens = []) => tokens.map((token) => (token.tokens ? plain(token.tokens) : token.type === 'br' ? ' ' : String(token.text ?? ''))).join('').trim()

/**
 * CSV rows, separated by commas, semicolons or tabs, with quoted cells that may hold any of them,
 * line breaks included. Empty lines are skipped. The separator is the one Excel's own first line
 * names ("sep=;"), else the one that splits the most of the first rows into the same number of
 * cells, so a title above the table, a quoted "Name, first" or decimal commas don't mislead it;
 * on a tie, a tab before a semicolon before a comma, which ordinary text holds more of.
 * @param {string} text @param {string} [separator] the separator, when known @returns {string[][]}
 */
export function csvRows(text, separator) {
  const source = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), named = separator ? null : /^"?sep=(.)"?\n/i.exec(source)
  if (!separator) return csvRows(source.slice(named?.[0].length ?? 0), named?.[1] ?? ['\t', ';', ','].map((s) => /** @type {const} */ ([s, alike(csvRows(source.slice(0, 65536), s).slice(0, 100))])).sort((a, b) => b[1] - a[1])[0][0])
  /** @type {string[][]} */
  const rows = [[]]
  let cell = '', quoted = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') cell += source[i++]
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && !cell.trim()) quoted = true
    else if (char === separator || char === '\n') {
      /** @type {string[]} */ (rows.at(-1)).push(cell.trim())
      cell = ''
      if (char === '\n') rows.push([])
    } else cell += char
  }
  /** @type {string[]} */ (rows.at(-1)).push(cell.trim())
  return rows.filter((row) => row.some(Boolean))
}

/** How many rows have the commonest number of cells, when that is more than one. @param {string[][]} rows */
const alike = (rows) => Math.max(0, ...rows.map((row) => (row.length > 1 ? rows.filter((other) => other.length === row.length).length : 0)))

const NUMBER = /^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$/
const PERCENT = /^(-?(?:0|[1-9]\d{0,14})(\.\d+)?)\s?%$/
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
// Formulas that only compute: these functions, cell references, numbers and text. Nothing that
// reaches out when the file opens (WEBSERVICE, HYPERLINK, a link to another program or workbook).
const FUNCTIONS = new Set(('SUM AVERAGE MIN MAX COUNT COUNTA COUNTBLANK COUNTIF COUNTIFS SUMIF SUMIFS AVERAGEIF AVERAGEIFS SUMPRODUCT PRODUCT MEDIAN MODE '
  + 'STDEV VAR ROUND ROUNDUP ROUNDDOWN INT MOD ABS POWER SQRT IF IFS IFERROR AND OR NOT TODAY DATE YEAR MONTH DAY WEEKDAY EDATE EOMONTH '
  + 'DATEDIF NETWORKDAYS LEN LEFT RIGHT MID UPPER LOWER PROPER TRIM CONCAT CONCATENATE TEXT VALUE VLOOKUP HLOOKUP XLOOKUP INDEX MATCH '
  + 'RANK LARGE SMALL PERCENTILE PMT IPMT PPMT FV PV RATE NPV IRR XIRR').split(' '))
// Functions newer than the file format, which Excel reads only under this prefix, else shows #NAME?.
const NEWER = /(?<![\w.])(IFS|CONCAT|XLOOKUP)\(/gi

/** @param {string} value */
const computes = (value) => /^=[^|[\]{}\\]+$/.test(value)
  && [...value.replace(/"[^"]*"/g, '""').matchAll(/([A-Za-z_][\w.]*)\s*\(/g)].every((match) => FUNCTIONS.has(match[1].toUpperCase()))

/**
 * A value Excel keeps as a number, and its style: 2 and 3 a percentage, 4 a date.
 * @param {string} value @returns {[number, number] | null}
 */
function numeric(value) {
  if (NUMBER.test(value)) return [Number(value), 0]
  const percent = PERCENT.exec(value)
  if (percent) return [Number((Number(percent[1]) / 100).toPrecision(15)), percent[2] ? 3 : 2]
  const day = DATE.exec(value)
  const time = day ? Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : NaN
  // Excel counts days from 1900, wrongly taking it as a leap year: from March 1900 on, it's right.
  if (day && time >= Date.UTC(1900, 2, 1) && new Date(time).toISOString().startsWith(value)) return [(time - Date.UTC(1899, 11, 30)) / 864e5, 4]
  return null
}

// A total over a range, which looks like what it adds up (a percentage, a date): as the range's first cell.
const TOTAL = /^=(?:SUM|AVERAGE|MIN|MAX)\(\s*\$?([A-Z]{1,3})\$?(\d+)\s*:/i

/** "A", "B", … "Z", "AA"… @param {number} index zero-based @returns {string} */
const column = (index) => (index >= 26 ? column(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))

/** How wide a text shows: CJK characters take two columns. @param {string} text */
const width = (text) => [...text].reduce((sum, char) => sum + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/.test(char) ? 2 : 1), 0)

// What a Gantt chart's period cells held to draw a bar by hand, which its fill now draws.
const MARK = /^[█▓▒░■□▪●◆◇✓✔xX\s]+$/

/**
 * The Gantt chart a sheet holds: a run of three columns or more headed by dates in order, each a period from its date to the next's,
 * and to their left the first two columns whose cells are dates, each row's start and end, and the first whose words come back, two to
 * seven of them (a phase, a lot), its group. @param {string[][]} rows
 * @returns {{ start: number, end: number, first: number, last: number, after: number, months: boolean, group: number, groups: string[] } | null} after: the day the last period ends before
 */
export function timeline(rows) {
  const days = rows.length > 1 ? rows[0].map((value) => (numeric(value)?.[1] === 4 ? Number(numeric(value)?.[0]) : NaN)) : []
  const first = days.findIndex((day, i) => day < days[i + 1] && days[i + 1] < days[i + 2])
  const last = first + days.slice(first).findIndex((day, i, all) => !(all[i + 1] > day))
  const [start, end] = (rows[0] ?? []).slice(0, Math.max(first, 0)).flatMap((_, c) => (rows.slice(1).some((row) => numeric(row[c] ?? '')?.[1] === 4) && rows.slice(1).every((row) => !row[c] || numeric(row[c])?.[1] === 4) ? [c] : []))
  if (end === undefined) return null
  // A month or a quarter on in months, so that the last ends with its month; else as long as the one before.
  const months = rows[0].slice(first, last + 1).every((value) => value.endsWith('-01')), [year, month] = rows[0][last].split('-').map(Number), [, before] = rows[0][last - 1].split('-').map(Number)
  const kinds = rows[0].slice(0, first).map((_, c) => [...new Set(rows.slice(1).map((row) => row[c] ?? '').filter(Boolean))]), group = kinds.findIndex((words, c) => c !== start && c !== end && words.length > 1 && words.length < 8 && words.length < rows.slice(1).filter((row) => row[c]).length && !numeric(words[0]))
  return { start, end, first, last, months, group, groups: kinds[group] ?? [], after: months ? Date.UTC(year, month - 1 + ((month - before + 12) % 12 || 12), 1) / 864e5 + 25569 : 2 * days[last] - days[last - 1] }
}

/**
 * A Gantt chart's bars, drawn as Excel draws a rule's fill so that they follow the dates: a period's cell filled where its row runs then,
 * in its group's colour (the look's for the first, or none), or in the ink where the row starts and ends on one day (a milestone),
 * a gap between rows; each year's January after a line. The last period ends on a date written out.
 * @param {NonNullable<ReturnType<typeof timeline>>} plan @param {string[]} heads the header row @param {number} height
 */
const bars = ({ start, end, first, last, after, group, groups }, heads, height) => /** @type {[number, number, string | number][]} */ ([[first, last - 1, `${column(first + 1)}$1`], [last, last, after]]).map(([from, to, until], i) => {
  const [s, e, at] = [`$${column(start)}2`, `$${column(end)}2`, `${column(from)}$1`], rule = (/** @type {number} */ dxf, /** @type {string} */ formula, /** @type {number} */ k) => `<cfRule type="expression" dxfId="${dxf}" priority="${i * 9 + k + 1}"${dxf ? '' : ' stopIfTrue="1"'}><formula>${xml(formula)}</formula></cfRule>`
  const runs = `${s}<${until},${e}>=${at}`, kinds = groups.map((words, k) => rule(k ? k + 1 : 1, `AND($${column(group)}2="${words.replace(/"/g, '""')}",${runs})`, k + 1)).join('')
  return `<conditionalFormatting sqref="${column(from)}2:${column(to)}${height}">${rule(0, `AND(${s}=${e},${s}<${until},${s}>=${at})`, 0)}${kinds}${rule(1, `AND(${runs})`, 8)}</conditionalFormatting>`
}).join('') + heads.flatMap((head, c) => (c > first && c <= last && head.endsWith('-01-01') ? [`${column(c)}1:${column(c)}${height}`] : [])).join(' ').replace(/.+/, (years) => `<conditionalFormatting sqref="${years}"><cfRule type="expression" dxfId="8" priority="19"><formula>TRUE</formula></cfRule></conditionalFormatting>`)

/**
 * A workbook, its formulas worked out across its sheets so that it saves their results, which previews show, what the brain should fix,
 * and its text as the brain reads it, with those results. @param {string} content its CSV or Markdown tables @param {Date} [date] @param {Look} [look]
 * @param {string} [title] its name, without its extension @returns {Promise<{ bytes: Uint8Array, checks: string, pages: string[] }>}
 */
async function xlsx(content, date, look = {}, title = '') {
  const { calculate, columnOf, report, saved, shown } = await import('../files/calc.js'), sheets = sheetsIn(content, title), strings = /** @type {Map<string, number>} */ (new Map())
  const shared = (/** @type {string} */ text) => strings.get(text) ?? strings.set(text, strings.size).get(text)
  const plans = sheets.map(({ rows }) => timeline(rows)), kept = /** @type {[string, string, string][]} */ ([])
  /** What a cell holds: a period's mark drawn by hand, which its fill now draws, left out. @param {number} s @param {number} c @param {string} value */
  const held = (s, c, value) => (plans[s] && c >= Number(plans[s]?.first) && c <= Number(plans[s]?.last) && MARK.test(value) ? '' : value)
  // Each cell as the formulas read it: a head row's words, a period's date, a number, a formula that only computes, or text.
  const book = sheets.map(({ name, rows }, s) => ({ name, cells: new Map(rows.flatMap((row, r) => row.flatMap((given, c) => {
    const value = held(s, c, given), ref = `${column(c)}${r + 1}`, head = r === 0 && rows.length > 1, number = head && !plans[s] ? null : numeric(value)
    if (!head && /^=./s.test(value) && !computes(value)) kept.push([name, ref, value])
    return /** @type {[string, import('../files/calc.js').Cell][]} */ (value ? [[ref, number ? { value: number[0] } : !head && computes(value) ? { formula: value.slice(1) } : { value }]] : [])
  }))) }))
  calculate(book)
  /**
   * One cell: a number, a formula with its result, or text (the header's in bold, style 1, as a phase's or a group's row alone in its first cell, style 7).
   * @param {string} value @param {string} ref @param {boolean} header @param {number} s its sheet @param {boolean} [group]
   */
  const cell = (value, ref, header, s, group) => {
    if (!value) return ''
    const number = header ? null : numeric(value)
    if (number) return `<c r="${ref}"${number[1] ? ` s="${number[1]}"` : ''}><v>${number[0]}</v></c>`
    if (!header && computes(value)) {
      const [type, result] = saved(book[s].cells.get(ref)?.result), total = TOTAL.exec(value), style = total ? numeric(sheets[s].rows[Number(total[2]) - 1]?.[columnOf(total[1])] ?? '')?.[1] : 0
      return `<c r="${ref}"${style ? ` s="${style}"` : ''}${type}><f>${xml(value.slice(1).replace(NEWER, '_xlfn.$1('))}</f>${result}</c>`
    }
    return `<c r="${ref}" t="s"${header ? ' s="1"' : group ? ' s="7"' : ''}><v>${shared(value)}</v></c>`
  }
  const worksheets = sheets.map(({ rows }, s) => {
    const header = rows.length > 1
    const plan = plans[s], period = (/** @type {number} */ c) => Boolean(plan && c >= plan.first && c <= plan.last)
    const widths = rows.reduce((most, row) => row.map((value, i) => (period(i) ? 5 : Math.min(Math.max(most[i] ?? 0, width(value), 8), 60))), /** @type {number[]} */ ([]))
    const cols = widths.map((chars, i) => `<col min="${i + 1}" max="${i + 1}" width="${chars + 2}" customWidth="1"/>`).join('')
    // The header stays in view as the rows scroll, and a Gantt chart's tasks as its periods do, when they leave it room;
    // a sheet in Arabic or Hebrew runs right to left.
    const across = plan && widths.slice(0, plan.first).reduce((a, b) => a + b + 2, 0) <= 120 ? plan.first : 0
    const frozen = header ? `<pane${across ? ` xSplit="${across}"` : ''} ySplit="1" topLeftCell="${column(across)}2" activePane="${across ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>` : ''
    const direction = rightToLeft(rows.flat().join(' ')) ? ' rightToLeft="1"' : ''
    const data = rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => (r === 0 && period(c) ? `<c r="${column(c)}1" s="${plan?.months ? 5 : 6}"><v>${numeric(value)?.[0]}</v></c>`
      : cell(held(s, c, value), `${column(c)}${r + 1}`, r === 0 && header, s, r > 0 && row.length > 2 && Boolean(row[0]) && row.filter(Boolean).length === 1))).join('')}</row>`).join('')
    return `${HEAD}<worksheet xmlns="${SHEET}"><sheetViews><sheetView workbookViewId="0"${direction}>${frozen}</sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${data}</sheetData>${plan ? bars(plan, rows[0], rows.length) : ''}</worksheet>`
  })
  // Each formula's result as the brain reads it, in the order the cells come.
  const n = sheets.length, results = book.flatMap(({ cells }) => [...cells.values()].flatMap(({ formula, result }) => (formula === undefined ? [] : [/** @type {[string, string]} */ ([`=${formula}`, shown(result)])])))
  return { checks: report(book, kept), pages: [withResults(content, results)], bytes: await zip({
    '[Content_Types].xml': contentTypes([['xl/workbook.xml', 'spreadsheetml.sheet.main'], ...sheets.map((_, i) => /** @type {[string, string]} */ ([`xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])),
      ['xl/styles.xml', 'spreadsheetml.styles'], ['xl/sharedStrings.xml', 'spreadsheetml.sharedStrings'], ['docProps/custom.xml', 'custom-properties'], ['docProps/core.xml', 'core']]),
    '_rels/.rels': relationships([['rId1', 'officeDocument', 'xl/workbook.xml'], ['rId2', 'custom-properties', 'docProps/custom.xml'], ['rId3', 'core', 'docProps/core.xml']]),
    'docProps/custom.xml': CUSTOM, 'docProps/core.xml': core(title),
    'xl/_rels/workbook.xml.rels': relationships([...sheets.map((_, i) => /** @type {[string, string, string]} */ ([`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`])),
      [`rId${n + 1}`, 'styles', 'styles.xml'], [`rId${n + 2}`, 'sharedStrings', 'sharedStrings.xml']]),
    // Excel works the formulas out again as the file opens.
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${SHEET}" xmlns:r="${OFFICE}"><sheets>${sheets.map(({ name }, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    ...Object.fromEntries(worksheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet])),
    'xl/styles.xml': sheetStyles(look),
    'xl/sharedStrings.xml': `${HEAD}<sst xmlns="${SHEET}" count="${strings.size}" uniqueCount="${strings.size}">${[...strings.keys()].map((text) => `<si><t xml:space="preserve">${xml(text)}</t></si>`).join('')}</sst>`,
  }, date) }
}

/** @param {number} format a built-in number format: 9 is 0%, 10 is 0.00%, 14 the short date of the user's settings @param {number} [font] @param {number} [fill] @param {number} [border] */
const xf = (format, font = 0, fill = 0, border = 0) => `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${format ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}/>`
/** @param {string} colour #rrggbb */
const argb = (colour) => `rgb="FF${colour.slice(1).toUpperCase()}"`
/**
 * The styles: words in the look's ink and face; a head row in its colour and headings' face, on its pale fill, over a line in its colour (D664),
 * a Gantt chart's periods there as months (17) or days (16); a group's row in bold; a milestone in its ink, a bar in the look's colour,
 * or its group's among six more apart for colour blindness, each over a white line, and a year's line in grey. @param {Look} look
 */
function sheetStyles(look) {
  const { colour, ink, soft } = look, [head, body] = faces(look), line = colour ? `<border><left/><right/><top/><bottom style="medium"><color ${argb(colour)}/></bottom><diagonal/></border>` : '', tint = colour ?? ink
  const edge = (/** @type {string} */ side, /** @type {string} */ style, /** @type {string} */ colour) => `<${side} style="${style}"><color ${argb(colour)}/></${side}>`
  const words = `<sz val="11"/>${ink ? `<color ${argb(ink)}/>` : ''}<name val="${xml(body)}"/>`, solid = (/** @type {string} */ fill) => `<dxf><fill><patternFill patternType="solid"><fgColor ${argb(fill)}/><bgColor ${argb(fill)}/></patternFill></fill><border>${edge('top', 'medium', '#FFFFFF')}${edge('bottom', 'medium', '#FFFFFF')}</border></dxf>`
  return `${HEAD}<styleSheet xmlns="${SHEET}"><fonts count="3"><font>${words}</font><font><b/><sz val="11"/>${tint ? `<color ${argb(tint)}/>` : ''}<name val="${xml(head)}"/></font><font><b/>${words}</font></fonts>`
    + `<fills count="${soft ? 3 : 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${soft ? `<fill><patternFill patternType="solid"><fgColor ${argb(soft)}/><bgColor indexed="64"/></patternFill></fill>` : ''}</fills><borders count="${line ? 2 : 1}"><border><left/><right/><top/><bottom/><diagonal/></border>${line}</borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">${xf(0)}${xf(0, 1, soft ? 2 : 0, line ? 1 : 0)}${xf(9)}${xf(10)}${xf(14)}`
    + `${xf(17, 1, soft ? 2 : 0, line ? 1 : 0)}${xf(16, 1, soft ? 2 : 0, line ? 1 : 0)}${xf(0, 2)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>`
    + `<dxfs count="9">${[ink ?? '#1F2937', colour ?? '#4472C4', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#8C8C8C'].map(solid).join('')}<dxf><border>${edge('left', 'thin', '#8C8C8C')}</border></dxf></dxfs></styleSheet>`
}
