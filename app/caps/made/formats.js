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

/**
 * Letter-sized paper where the region of a locale uses it, unless its time zone is where none does, as a browser in American English
 * in Paris is; else A4. @param {string} [locale] @param {string} [zone] the IANA time zone, this device's by default @returns {'a4' | 'letter'}
 */
export function paperFor(locale, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  try {
    return /^(US|CA|MX|PH|CL|CO|VE|PR)$/.test(new Intl.Locale(locale ?? '').maximize().region ?? '') && !/^(Europe|Africa|Asia|Australia|Indian)\/(?!Manila$)/.test(zone ?? '') ? 'letter' : 'a4'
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
  if (ext === 'xlsx') return { name: clean, mimeType: XLSX, ...await xlsx(bare(content), date, look ?? {}, clean.slice(0, -5), paper) }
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
const CHART = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
const DRAWN = 'http://schemas.openxmlformats.org/drawingml/2006/main'

/**
 * What a brain writes under a table, as JSON, that a table can't say (D785): charts of its rows or columns, cells coloured green, amber
 * or red by a test, lists to choose from, its tab's colour, and its print fitted to a page's width. Cells are named by a row's label,
 * a column's head or a range (B2:F2); a chart's series on another sheet after its name and "!".
 * @typedef {{ charts?: { type?: string, title?: string, series?: string | string[] }[], rules?: Record<string, Record<string, string>>, choices?: Record<string, string[]>, tab?: string, fit?: boolean }} Hints
 */
/** @typedef {{ name: string, rows: string[][], hints?: Hints }} Sheet */

/**
 * The sheets a spreadsheet's content describes: its Markdown tables, each named by the heading
 * above it and with the JSON block under it, or else CSV (or tab-separated) text as one sheet, named after the file. A table's line under its head takes as many
 * cells as the head, which a brain miscounts in a wide table, and Markdown would then read as no table at all. A formula is kept as written,
 * its stars no emphasis.
 * @param {string} content @param {string} title the file's name without its extension
 * @returns {Sheet[]}
 */
export function sheetsIn(content, title) {
  /** @type {Sheet[]} */
  const sheets = []
  let heading = ''
  for (const token of lexed(content.replace(/^(\|.*\|)[ \t]*\r?\n\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/gm, (_, head) => `${head}\n|${'---|'.repeat(head.split('|').length - 2)}`))) {
    if (token.type === 'heading') heading = token.text
    else if (token.type === 'table') sheets.push({ name: heading, rows: [token.header, ...token.rows].map((row) => row.map((/** @type {any} */ cell) => (/^\s*=/.test(cell.text) ? cell.text.trim().replace(/\\([!-/:-@[-`{-~])/g, '$1') : plain(cell.tokens)))) })
    else if (token.type === 'code' && sheets.length && /^\s*\{/.test(token.text)) /** @type {Sheet} */ (sheets.at(-1)).hints = hintsIn(token.text, heading)
  }
  if (!sheets.length) sheets.push({ name: title, rows: csvRows(content) })
  // Excel's rules: 31 characters at most, none of []:*?/\, each name its own.
  /** @type {Set<string>} */
  const taken = new Set()
  return sheets.map(({ name, rows, hints }, i) => {
    const base = name.replace(/[[\]:*?/\\]+/g, ' ').replace(/\s+/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31).trim() || `${title.slice(0, 26).trim() || 'Sheet'} ${i + 1}`
    let clean = base
    for (let n = 2; taken.has(clean.toLowerCase()); n++) clean = `${base.slice(0, 27).trim()} ${n}`
    taken.add(clean.toLowerCase())
    return { name: clean, rows, ...(hints && { hints }) }
  })
}

/** A table's hints, or why they can't be read. @param {string} text @param {string} name the table's heading @returns {Hints} */
const hintsIn = (text, name) => { try { return JSON.parse(text) } catch (error) { throw new Error(`The block under the table "${name}" isn't JSON: ${/** @type {Error} */ (error).message}`) } }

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
// Formulas that only compute: Excel's own functions over cell references, numbers and text. Nothing that reaches out when the file
// opens (WEBSERVICE, HYPERLINK, IMAGE, INDIRECT, a link to another program or workbook), nor tells where it is (CELL, INFO). Those Excel
// added after 2007 are kept under its `_xlfn.` prefix, or it shows #NAME?; the brain writes them without.
const NEWER = new Set(('IFS IFNA SWITCH XOR MAXIFS MINIFS CONCAT TEXTJOIN XLOOKUP XMATCH DAYS ISOWEEKNUM RRI PDURATION AGGREGATE CEILING.MATH FLOOR.MATH STDEV.S STDEV.P '
  + 'VAR.S VAR.P PERCENTILE.INC PERCENTILE.EXC QUARTILE.INC QUARTILE.EXC RANK.EQ RANK.AVG MODE.SNGL NETWORKDAYS.INTL WORKDAY.INTL').split(' '))
const FUNCTIONS = new Set([...NEWER, ...('SUM AVERAGE AVERAGEA MIN MINA MAX MAXA COUNT COUNTA COUNTBLANK COUNTIF COUNTIFS SUMIF SUMIFS AVERAGEIF AVERAGEIFS SUMPRODUCT SUMSQ '
  + 'PRODUCT MEDIAN MODE STDEV STDEVP VAR VARP QUARTILE PERCENTILE PERCENTRANK RANK LARGE SMALL CORREL SLOPE INTERCEPT RSQ FORECAST TREND GROWTH ROUND ROUNDUP '
  + 'ROUNDDOWN MROUND TRUNC INT MOD QUOTIENT ABS SIGN POWER SQRT EXP LN LOG LOG10 PI CEILING FLOOR GCD LCM FACT RAND RANDBETWEEN IF IFERROR AND OR NOT TRUE FALSE '
  + 'CHOOSE ISBLANK ISNUMBER ISTEXT ISERROR ISERR ISNA NA ISEVEN ISODD TODAY NOW DATE TIME YEAR MONTH DAY HOUR MINUTE SECOND WEEKDAY WEEKNUM EDATE EOMONTH DATEDIF '
  + 'DAYS360 YEARFRAC NETWORKDAYS WORKDAY DATEVALUE LEN LEFT RIGHT MID UPPER LOWER PROPER TRIM CLEAN CONCATENATE TEXT VALUE FIND SEARCH SUBSTITUTE REPLACE REPT '
  + 'EXACT CHAR CODE FIXED T N VLOOKUP HLOOKUP LOOKUP INDEX MATCH OFFSET ROW ROWS COLUMN COLUMNS PMT IPMT PPMT CUMIPMT CUMPRINC FV PV RATE NPER NPV XNPV IRR '
  + 'XIRR MIRR EFFECT NOMINAL SLN DB DDB SYD').split(' ')])
// What starts a formula after its `=`: a name, a reference, a number, a bracket, words in quotes or a sign; not "=== Notes ===".
const FORMULA = /^=\s*[\w$('".+-]/

/** @param {string} value */
const computes = (value) => FORMULA.test(value) && /^=[^|[\]{}\\]+$/.test(value)
  && [...value.replace(/"[^"]*"/g, '""').matchAll(/([A-Za-z_][\w.]*)\s*\(/g)].every((match) => FUNCTIONS.has(match[1].toUpperCase().replace(/^_XLFN\./, '')))
/** A formula as Excel keeps it: its newer functions under `_xlfn.`, words in quotes as they are. @param {string} formula */
const stored = (formula) => formula.split(/("[^"]*")/).map((part, i) => (i % 2 ? part : part.replace(/(?<![\w.])[A-Za-z][\w.]*(?=\s*\()/g, (name) => (NEWER.has(name.toUpperCase()) ? `_xlfn.${name}` : name)))).join('')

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

// A total over a range: what it works out, then its first column and row and its last.
const TOTAL = /^=(SUM|AVERAGE|MIN|MAX|COUNT)\(\s*\$?([A-Z]{1,3})\$?(\d+)\s*:\s*\$?([A-Z]{1,3})\$?(\d+)\s*\)$/i

/** "A", "B", … "Z", "AA"… @param {number} index zero-based @returns {string} */
const column = (index) => (index >= 26 ? column(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))

/** How wide a text shows: CJK characters take two columns. @param {string} text */
const width = (text) => [...text].reduce((sum, char) => sum + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/.test(char) ? 2 : 1), 0)

/** The months' names in some languages, short and long, which head periods as years and quarters do. */
const MONTHS = new Set(['en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'ar'].flatMap((lang) => Array.from({ length: 24 }, (_, i) => new Intl.DateTimeFormat(lang, { month: i < 12 ? 'short' : 'long' }).format(new Date(2001, i % 12, 15)).toLowerCase().replace(/\.$/, ''))))
/** The word for a year in some languages: a whole number from 1900 to 2100 whose label holds it is one, beside amounts too (=YEAR(B5)). */
const YEARS = new Set(['en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'ar', 'ru', 'pl', 'tr'].map((lang) => String(new Intl.DisplayNames(lang, { type: 'dateTimeField' }).of('year')).toLowerCase().replace(/^ال/, '')))
const yearly = (/** @type {string} */ words, /** @type {number | undefined} */ value) => Number.isInteger(value) && Number(value) >= 1900 && Number(value) <= 2100 && words.toLowerCase().split(/[^\p{L}]+/u).some((word) => YEARS.has(word))
/** Whether a head names a period: a year (2027, FY2027, 2027E), a quarter, a month or a year counted (Q1, T3, M12, Y1, 3月, Jan '27, March). @param {string} [head] */
const isPeriod = (head = '') => /(^|\D)(19|20)\d\d(\D|$)|^\p{L}{1,5}\.?[\s'-]{0,2}\d{1,2}$|^\d{1,2}\s?\p{L}{1,3}$/u.test(head.trim()) || MONTHS.has(head.trim().toLowerCase().replace(/\.$/, ''))
/** What shows as 0 at the six decimals a number takes at most: a formula's dust (5.7e-14, a debt paid off), which counts as 0. */
const DUST = 5e-7
/** How many decimals a number needs: those written, up to two; a figure computed, fewer the larger it is, enough below 1 to show it. @param {number} value */
const places = (value, abs = Math.abs(value), written = (String(Number(value.toPrecision(12))).split('.')[1] ?? '').length) => (written <= 2 ? written : abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : abs < DUST ? 0 : Math.min(6, 1 - Math.floor(Math.log10(abs))))
/** A number format: a share in %, a multiple with its x, a year bare, else with thousands apart, negatives in red if asked. @param {string} kind % x y or n @param {number} decimals @param {boolean} [red] */
const formatOf = (kind, decimals, red = false, zeros = decimals ? `.${'0'.repeat(decimals)}` : '') => (kind === '%' ? `0${zeros}%` : kind === 'x' ? `0${zeros}"x"` : kind === 'y' ? '0' : `#,##0${zeros}${red ? `;[Red]-#,##0${zeros}` : ''}`)
/** How many characters a number shows as in its format: a date's ten. @param {number} value @param {string | number | undefined} format */
const shown = (value, format = '', decimals = /\.(0+)/.exec(String(format))?.[1].length ?? 0) => (typeof format === 'number' ? 10 : new Intl.NumberFormat('en', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: format.includes(',') }).format(format.includes('%') ? value * 100 : value).length + (/[%x]/.test(format) ? 1 : 0))
/** The columns and rows cells span, from the first to the last. @param {[number, number][]} cells @returns {[number, number][]} */
const bounds = (cells) => [0, 1].map((i) => [Math.min(...cells.map((cell) => cell[i])), Math.max(...cells.map((cell) => cell[i]))])
/** Cells as Excel lists them: a range when they fill one. @param {[number, number][]} cells */
const sqref = (cells, [[left, right], [top, bottom]] = bounds(cells)) => ((right - left + 1) * (bottom - top + 1) === cells.length ? `${column(left)}${top}${right > left || bottom > top ? `:${column(right)}${bottom}` : ''}` : cells.map(([c, r]) => `${column(c)}${r}`).join(' '))
/** A range with its corners fixed, as a chart names it. @param {number} left @param {number} top @param {number} right @param {number} bottom */
const fixed = (left, top, right, bottom) => `$${column(left)}$${top}:$${column(right)}$${bottom}`

// What a Gantt chart's period cells held to draw a bar by hand, which its fill now draws.
const MARK = /^[█▓▒░■□▪●◆◇✓✔xX\s]+$/

/**
 * The Gantt chart a sheet holds: a run of three columns or more headed by dates in order, each a period from its date to the next's,
 * and to their left the first two columns whose cells are dates, each row's start and end, and the first whose words come back, two to
 * seven of them (a phase, a lot), its group. A date is typed, or a formula that comes to a day within a year of the periods (=EDATE(C2,1)).
 * @param {string[][]} rows @param {(row: number, column: number) => unknown} [result] what a formula came to, by its row and column from 0
 * @returns {{ start: number, end: number, first: number, last: number, after: number, months: boolean, group: number, groups: string[] } | null} after: the day the last period ends before
 */
export function timeline(rows, result = () => undefined) {
  const days = rows.length > 1 ? rows[0].map((value) => (numeric(value)?.[1] === 4 ? Number(numeric(value)?.[0]) : NaN)) : []
  const first = days.findIndex((day, i) => day < days[i + 1] && days[i + 1] < days[i + 2])
  const last = first + days.slice(first).findIndex((day, i, all) => !(all[i + 1] > day))
  const day = (/** @type {string} */ value, /** @type {number} */ r, /** @type {number} */ c, at = computes(value) && result(r, c)) => numeric(value)?.[1] === 4 || (typeof at === 'number' && Math.abs(at - (days[first] + days[last]) / 2) <= (days[last] - days[first]) / 2 + 366)
  const [start, end] = (rows[0] ?? []).slice(0, Math.max(first, 0)).flatMap((_, c) => (rows.slice(1).some((row, r) => row[c] && day(row[c], r + 1, c)) && rows.slice(1).every((row, r) => !row[c] || day(row[c], r + 1, c)) ? [c] : []))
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

/** The blue of typed numbers and the green of formulas reading another sheet, as models colour them; other formulas take the ink. */
const [INPUT, LINK] = ['#0000FF', '#008000']
/** Colours apart for colour blindness, after the look's own: a Gantt chart's bars' and a chart's series'. */
const APART = ['#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#8C8C8C']
/** Excel's own number formats, by their code; its rules' tests, by their sign. */
const BUILT_IN = /** @type {Record<string, number>} */ ({ 0: 1, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10 })
const OPERATORS = /** @type {Record<string, string>} */ ({ '>=': 'greaterThanOrEqual', '<=': 'lessThanOrEqual', '<>': 'notEqual', '>': 'greaterThan', '<': 'lessThan', '=': 'equal' })
/** A chart's axis of categories, labels under its lowest value, and its axis of values over light lines, each number shown as its cells show it. */
const AXES = '<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="2"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:crossAx val="1"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>'

/**
 * A workbook that looks finished from its tables alone (D785): the numbers of each row of a sheet headed by periods, else of each column,
 * in one format, as their words (a head, a row's label and units: %, x) and their values ask; columns as wide as what they show; the labels
 * beside periods in view; a total's row in bold over a line; in a workbook with formulas, typed numbers in blue and formulas reading another
 * sheet in green. A table's hints add charts, colours by threshold, lists to choose from, its tab's colour and its print's fit.
 * Its formulas are worked out across its sheets (../files/calc.js), so that it saves their results, which previews show; it comes with what the
 * brain should fix and its text as the brain reads it, each formula with what it came to. @param {string} content its CSV or Markdown tables
 * @param {Date} [date] @param {Look} [look] @param {string} [title] @param {'a4' | 'letter'} [paper] @returns {Promise<{ bytes: Uint8Array, checks: string, pages: string[] }>}
 */
async function xlsx(content, date, look = {}, title = '', paper = 'a4') {
  const { amid, calculate, columnOf: columnIndex, outer, report, saved, shown: said } = await import('../files/calc.js'), sheets = sheetsIn(content, title), strings = /** @type {Map<string, number>} */ (new Map())
  const shared = (/** @type {string} */ text) => strings.get(text) ?? strings.set(text, strings.size).get(text)
  let plans = sheets.map(({ rows }) => timeline(rows))
  const kept = /** @type {[string, string, string][]} */ ([])
  /** What a cell holds: a period's mark drawn by hand, which its fill now draws, left out. @param {number} s @param {number} c @param {string} value */
  const held = (s, c, value) => (plans[s] && c >= Number(plans[s]?.first) && c <= Number(plans[s]?.last) && MARK.test(value) ? '' : value)
  // Each cell as the formulas read it: a head row's words, a period's date, a number, a formula that only computes, or text.
  const book = sheets.map(({ name, rows }, s) => ({ name, cells: new Map(rows.flatMap((row, r) => row.flatMap((given, c) => {
    const value = held(s, c, given), ref = `${column(c)}${r + 1}`, head = r === 0 && rows.length > 1, number = head && !plans[s] ? null : numeric(value)
    if (!head && FORMULA.test(value) && !computes(value)) kept.push([name, ref, value])
    return /** @type {[string, import('../files/calc.js').Cell][]} */ (value ? [[ref, number ? { value: number[0] } : !head && computes(value) ? { formula: value.slice(1) } : { value }]] : [])
  }))) }))
  calculate(book)
  // A Gantt chart's dates may be formulas, now worked out, shown as dates.
  plans = sheets.map(({ rows }, s) => timeline(rows, (r, c) => book[s].cells.get(`${column(c)}${r + 1}`)?.result))
  const dates = plans.map((plan) => [plan?.start, plan?.end]), seen = /** @type {Map<string, boolean>} */ (new Map())
  /** The cells a formula names that hold something: sheet, column from 0, row from 1. @param {import('../files/calc.js').Place} place */
  const within = ({ sheet, top, left, bottom, right }) => {
    const t = book.indexOf(sheet), found = /** @type {[number, number, number][]} */ ([])
    for (let r = top; r <= Math.min(bottom, sheets[t].rows.length); r++) for (let c = left; c <= right; c++) if (sheets[t].rows[r - 1]?.[c]) found.push([t, c, r])
    return found
  }
  /**
   * A day: typed, or a formula that comes to one, shown as one: a date's function's (=EDATE(B2,1)), a day's give or take days (=D2+1),
   * the first or last of days (=MAX(D2:D8)). @param {number} s @param {number} c @param {number} r from 1 @returns {boolean}
   */
  const dated = (s, c, r) => {
    const text = sheets[s].rows[r - 1]?.[c] ?? '', key = `${s},${c},${r}`, cell = book[s].cells.get(`${column(c)}${r}`)
    if (numeric(text)?.[1] === 4) return true
    if (seen.has(key) || typeof cell?.result !== 'number' || !computes(text)) return Boolean(seen.get(key))
    seen.set(key, false)
    const top = outer(text.slice(1)).trim(), refs = cell.refs ?? [], one = /^('(?:[^']|'')+'!|[\p{L}\p{N}_.]+!)?\$?[A-Z]{1,3}\$?\d+(\s*[+-]\s*\d+(\.\d+)?)?$/iu.test(top) && refs.length === 1
    const day = /^(EDATE|EOMONTH|DATE|DATEVALUE|WORKDAY(\.INTL)?)$/i.test(top) || ((one || /^(MIN|MAX)$/i.test(top)) && refs.length > 0 && refs.flatMap((place) => within(place)).every(([t, k, j]) => dated(t, k, j)))
    seen.set(key, day)
    return day
  }
  /** What a formula came to as the brain reads it, a day as its date. @param {number} s @param {number} c @param {number} r from 1 @param {import('../files/calc.js').Value} result */
  const readAt = (s, c, r, result) => (typeof result === 'number' && dated(s, c, r) ? new Date(Date.UTC(1899, 11, 30) + result * 864e5).toISOString().slice(0, 10) : said(result))
  const styles = sheetStyles(look), [, face] = faces(look), hues = [look.colour ?? '#4472C4', ...APART], charts = /** @type {string[]} */ ([]), modelled = sheets.some(({ rows }) => rows.slice(1).some((row) => row.some(computes)))
  // Each sheet's numbers and formulas by "column,row" (from 0 and from 1), with their style; what each comes to, NaN where it is no number;
  // and its totals' rows, from 1: a label that says so, or a sum of the rows above.
  const known = sheets.map(({ rows }, s) => new Map(/** @type {[string, [number, number]][]} */ (rows.flatMap((row, r) => (r || rows.length === 1 ? row.flatMap((value, c) => (numeric(value) || computes(value) ? [[`${c},${r + 1}`, numeric(value) ?? [NaN, dates[s].includes(c) || dated(s, c, r + 1) ? 4 : 0]]] : [])) : [])))))
  const results = known.map((numbers, s) => new Map([...numbers].map(([key, [value]], _, __, [c, r] = key.split(',').map(Number), result = book[s].cells.get(`${column(c)}${r}`)?.result) => [key, Number.isNaN(value) ? (typeof result === 'number' ? Number(result.toPrecision(15)) : NaN) : value])))
  const totals = sheets.map(({ rows }, s) => new Set(rows.flatMap((row, r) => (rows.length > 1 && r > 0 && (/^total/i.test(row.find((value, c) => value && !known[s].has(`${c},${r + 1}`)) ?? '')
    || row.some((value) => ((match) => match?.[1].toUpperCase() === 'SUM' && match[2].toUpperCase() === match[4].toUpperCase() && Math.max(Number(match[3]), Number(match[5])) <= r)(TOTAL.exec(value)))) ? [r + 1] : []))))
  /**
   * The cells a hint names: a range (B2:F2), a row by its label (those after it) or a column by its head (those under it) but its total,
   * on another sheet after its name and "!"; those holding numbers, or anything (`any`). @param {unknown} ref @param {number} s the sheet it is under @param {boolean} [any]
   * @returns {{ sheet: number, cells: [number, number][], row: boolean }} row: whether they run along a row
   */
  const cellsOf = (ref, s, any = false) => {
    const text = String(ref), bang = text.lastIndexOf('!'), at = text.slice(bang + 1).trim(), named = at.toLowerCase(), sheet = bang < 0 ? s : sheets.findIndex(({ name }) => name.toLowerCase() === text.slice(0, bang).trim().replace(/^'|'$/g, '').toLowerCase())
    if (sheet < 0) throw new Error(`"${text}" names no sheet of the workbook, which has ${sheets.map(({ name }) => name).join(', ')}.`)
    const { rows } = sheets[sheet], box = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(at), r = box ? -1 : rows.findIndex((row, k) => k > 0 && row.some((value) => value.toLowerCase() === named)), cells = /** @type {[number, number][]} */ ([])
    const label = rows[r]?.findIndex((value) => value.toLowerCase() === named) ?? -1, c = box || r > 0 ? -1 : (rows[0] ?? []).findIndex((value) => value.toLowerCase() === named)
    const [[left, right], [top, bottom]] = box ? bounds([[columnIndex(box[1]), Number(box[2])], [columnIndex(box[3] ?? box[1]), Number(box[4] ?? box[2])]]) : r > 0 ? [[label + 1, rows[r].length - 1], [r + 1, r + 1]] : [[c, c], [2, c < 0 ? 0 : rows.length]]
    // A row's or a column's own cells, its total left out.
    for (let k = top; k <= bottom; k++) for (let j = left; j <= right; j++) if ((any ? rows[k - 1]?.[j] : known[sheet].has(`${j},${k}`)) && (box || (r > 0 ? !/^total/i.test(rows[0][j] ?? '') : !totals[sheet].has(k)))) cells.push([j, k])
    if (!cells.length && any && r > 0) cells.push([label + 1, r + 1])
    if (!cells.length) throw new Error(`"${text}" names no cells${any ? '' : ' with numbers'} on the sheet ${sheets[sheet].name}: name a row by its label, a column by its head, or a range such as B2:F2.`)
    return { sheet, cells, row: top === bottom }
  }
  /**
   * A chart's part (D785): bars side by side or stacked, lines or a doughnut, of rows or columns of numbers, each named by its label and over
   * the heads or the labels beside it, in the look's colour then six more apart for colour blindness, what it shows saved with it for those
   * that draw it without computing; titled as asked, else by its one series, a legend naming several. @param {NonNullable<Hints['charts']>[number]} chart @param {number} s
   * @returns {string} what it shows, for those who can't see it
   */
  const chartOf = ({ type = 'bar', title, series }, s) => {
    if (!['bar', 'stacked', 'line', 'doughnut'].includes(type)) throw new Error(`A chart is a bar, stacked, line or doughnut chart, not ${type}.`)
    const hue = (/** @type {number} */ i) => `<a:solidFill><a:srgbClr val="${hues[i % hues.length].slice(1).toUpperCase()}"/></a:solidFill>`, names = /** @type {string[]} */ ([])
    /** @param {string} tag @param {(string | number | undefined)[]} values @param {string} [head] */
    const cache = (tag, values, head = '') => `<c:${tag}>${head}<c:ptCount val="${values.length}"/>${values.map((value, k) => (value === undefined || Number.isNaN(value) ? '' : `<c:pt idx="${k}"><c:v>${xml(String(value))}</c:v></c:pt>`)).join('')}</c:${tag}>`
    // A range of several rows and columns, as Excel reads one: a series a row, or a column where it runs further down than across.
    const split = (/** @type {unknown} */ ref, [, on = '', a, b, c, d] = /^(.*!)?\$?([A-Z]{1,3})\$?(\d+):\$?([A-Z]{1,3})\$?(\d+)$/i.exec(String(ref).trim()) ?? []) => {
      const [[left, right], [top, bottom]] = a ? bounds([[columnIndex(a), Number(b)], [columnIndex(c), Number(d)]]) : [[0, 0], [0, 0]], across = right - left >= bottom - top
      return left === right || top === bottom ? [ref] : Array.from({ length: across ? bottom - top + 1 : right - left + 1 }, (_, k) => (across ? `${on}${column(left)}${top + k}:${column(right)}${top + k}` : `${on}${column(left + k)}${top}:${column(left + k)}${bottom}`))
    }
    const labels = /** @type {string[]} */ ([]), each = [series ?? []].flat().flatMap((ref) => split(ref)).map((ref, i) => {
      const { sheet, cells, row } = cellsOf(ref, s), { rows, name } = sheets[sheet], [[left, right], [top, bottom]] = bounds(cells), on = `'${name.replace(/'/g, "''")}'!`, points = Array.from({ length: row ? right - left + 1 : bottom - top + 1 }, (_, k) => (row ? [left + k, top] : [left, top + k]))
      // Each point's label as its cell shows it, a formula's by what it came to (=A2+1, a year).
      const label = (/** @type {number} */ c, /** @type {number} */ r, text = rows[r - 1]?.[c] ?? '') => (computes(text) ? readAt(sheet, c, r, book[sheet].cells.get(`${column(c)}${r}`)?.result) : text)
      if (!i) labels.push(...points.map(([c, r]) => (row ? label(c, 1) : label(0, r))))
      names.push((row ? rows[top - 1].find((value, k) => value && !known[sheet].has(`${k},${top}`)) : rows[0][left]) || String(ref))
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${xml(names[i])}</c:v></c:tx>${type === 'line' ? `<c:spPr><a:ln w="28575" cap="rnd">${hue(i)}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>` : type === 'doughnut' ? `<c:spPr><a:ln><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr>${points.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${hue(k)}</c:spPr></c:dPt>`).join('')}` : `<c:spPr>${hue(i)}</c:spPr><c:invertIfNegative val="0"/>`}`
        + `<c:cat><c:strRef><c:f>${xml(on + (row ? fixed(left, 1, right, 1) : fixed(0, top, 0, bottom)))}</c:f>${cache('strCache', points.map(([c, r]) => (row ? label(c, 1) : label(0, r))))}</c:strRef></c:cat><c:val><c:numRef><c:f>${xml(on + fixed(left, top, right, bottom))}</c:f>${cache('numCache', points.map(([c, r]) => results[sheet].get(`${c},${r}`)), '<c:formatCode>General</c:formatCode>')}</c:numRef></c:val>${type === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`
    }).join(''), heading = title || (names.length > 1 ? '' : names[0])
    // Labels more than a chart's width shows side by side, about 420 pixels of 7 a character: every second, third…, and under bars, which
    // Jean's pane labels each, tilted.
    const need = (labels.length * (Math.max(0, ...labels.map(width)) * 7 + 8)) / 420, tilted = type === 'line' ? '' : '<c:txPr><a:bodyPr rot="-2700000" vert="horz"/><a:lstStyle/><a:p><a:pPr><a:defRPr/></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>'
    const axes = need > 1 ? AXES.replace('<c:tickLblPos val="low"/>', `$&${tilted}`).replace('<c:noMultiLvlLbl', `<c:tickLblSkip val="${[2, 3, 4, 6, 12].find((k) => k >= need) ?? Math.ceil(need)}"/>$&`) : AXES
    // A line chart's plot area placed, its labels within, under its title's lines (about 40 characters each) and over its legend: Jean's pane
    // leaves room for its values' labels only then, and Excel lays them out inside it.
    const top = 7 + 8 * Math.ceil(width(heading) / 40), area = type === 'line' ? `<c:layout><c:manualLayout><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0.02"/><c:y val="${top / 100}"/><c:w val="0.96"/><c:h val="${((names.length > 1 ? 86 : 97) - top) / 100}"/></c:manualLayout></c:layout>` : '<c:layout/>'
    const plot = type === 'doughnut' ? `<c:doughnutChart><c:varyColors val="1"/>${each}<c:dLbls><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="1"/></c:dLbls><c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`
      : type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${each}<c:marker val="1"/><c:axId val="1"/><c:axId val="2"/></c:lineChart>${axes}` : `<c:barChart><c:barDir val="col"/><c:grouping val="${type === 'bar' ? 'clustered' : 'stacked'}"/><c:varyColors val="0"/>${each}<c:gapWidth val="60"/>${type === 'bar' ? '' : '<c:overlap val="100"/>'}<c:axId val="1"/><c:axId val="2"/></c:barChart>${axes}`
    charts.push(`${HEAD}<c:chartSpace xmlns:c="${CHART}" xmlns:a="${DRAWN}" xmlns:r="${OFFICE}"><c:roundedCorners val="0"/><c:chart>${heading ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr sz="1200" b="1"/><a:t>${xml(heading)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : ''}<c:autoTitleDeleted val="${heading ? 0 : 1}"/><c:plotArea>${area}${plot}</c:plotArea>${names.length > 1 || type === 'doughnut' ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>`
      + `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900">${look.ink ? `<a:solidFill><a:srgbClr val="${look.ink.slice(1).toUpperCase()}"/></a:solidFill>` : ''}<a:latin typeface="${xml(face)}"/></a:defRPr></a:pPr></a:p></c:txPr></c:chartSpace>`)
    return title || names.join(', ')
  }
  const worksheets = sheets.map(({ rows, hints = {} }, s) => {
    const header = rows.length > 1, numbers = known[s], values = results[s], heads = header ? rows[0] : [], plan = plans[s], gantt = (/** @type {number} */ c) => Boolean(plan && c >= plan.first && c <= plan.last)
    // Periods in the head, three in a row at least: from the first, each row is a series, its numbers alike, and the labels stay in view.
    // A number's kind: a date, a count, a percentage typed, a share or a multiple by its words (its head, its row's label and units), else an amount.
    const first = plan ? -1 : heads.findIndex((_, c) => c > 0 && [0, 1, 2].every((k) => isPeriod(heads[c + k]))), groupOf = /** @type {Map<string, string>} */ (new Map()), groups = /** @type {Map<string, number[]>} */ (new Map())
    numbers.forEach(([, style], key) => {
      const [c, r] = key.split(',').map(Number), row = rows[r - 1], words = `${heads[c] ?? ''} ${row.filter((value, k) => !numbers.has(`${k},${r}`) && (k === 0 || value.length < 5)).join(' ')}`
      const kind = style === 4 ? 'd' : /^=COUNT/i.test(row[c]) ? 'c' : style ? 'p' : words.includes('%') ? '%' : /(^|[\s(])[x×](?=$|[\s)])/i.test(words) ? 'x' : yearly(words, values.get(key)) ? 'y' : 'n', [, , left, top] = TOTAL.exec(row[c]) ?? []
      // A total looks like what it adds up.
      const group = (kind === 'n' && left && groupOf.get(`${columnIndex(left)},${top}`)) || `${first > 0 && c >= first ? `r${r}` : `c${c}`}${kind}`
      groupOf.set(key, group)
      groups.set(group, [...(groups.get(group) ?? []), /** @type {number} */ (values.get(key))])
    })
    // Decimals as the numbers need them, alike unless their sizes are far apart (a list of settings); a share by its words that holds more
    // than 150 is an amount; formulas Jean can't work out as the sheet's amounts, a count without any. Amounts that cross zero, a balance
    // that dips, show what is under it in red; outflows written below zero, all of them, stay in the ink.
    const fallback = Math.max(0, ...[...groups].flatMap(([group, list]) => (group.endsWith('n') ? list.filter(Number.isFinite).map((value) => places(value)) : [])))
    const formats = new Map([...groups].map(([group, list]) => {
      const sure = list.filter(Number.isFinite), sizes = sure.map(Math.abs).filter((size) => size >= DUST), kind = group.endsWith('%') && sure.some((value) => Math.abs(value) > 1.5) ? 'n' : group.slice(-1).replace('p', '%'), share = kind === '%' ? 100 : 1
      const year = kind === 'n' && sure.length === list.length && sure.every((value) => Number.isInteger(value) && value >= 1900 && value <= 2100)
      return [group, { kind: year ? 'y' : kind, share, red: sure.some((value) => value <= -DUST) && sure.some((value) => value >= DUST), alike: Math.max(...sizes) <= 1000 * Math.min(...sizes), decimals: sure.length ? Math.max(...sure.map((value) => places(value * share))) : { x: 2, '%': 1, c: 0 }[kind] ?? fallback }]
    }))
    const formatAt = (/** @type {string} */ key, value = /** @type {number} */ (values.get(key)), format = formats.get(/** @type {string} */ (groupOf.get(key)))) => (format?.kind === 'd' ? 14 : formatOf(format?.kind ?? 'n', format?.alike || !Number.isFinite(value) ? format?.decimals ?? 0 : places(value * (format?.share ?? 1)), format?.red))
    // As wide as what a cell shows, not its formula; one Jean can't work out as the widest number shown, and a bit.
    const widest = Math.max(8, ...[...values].map(([key, value]) => (Number.isFinite(value) ? shown(value, formatAt(key)) + 2 : 0)))
    const chars = (/** @type {string} */ key, text = '', value = values.get(key)) => (!numbers.has(key) ? width(text) : value !== undefined && Number.isFinite(value) ? shown(value, formatAt(key)) : widest)
    // Longer words wrap in a column 48 characters wide, unless the cell after them is empty, which they run over as Excel shows them.
    const widths = rows.reduce((most, row, r) => Array.from({ length: Math.max(most.length, row.length) }, (_, c) => (gantt(c) ? 5 : Math.min(Math.max(most[c] ?? 0, chars(`${c},${r + 1}`, row[c]), 8), 48))), /** @type {number[]} */ ([]))
    // The header stays in view as the rows scroll, and a Gantt chart's tasks or periods' labels as the columns do: all of them when they
    // take 120 characters at most, else those in the first 60, the periods after them in view; a sheet in Arabic or Hebrew runs right to left.
    const left = plan ? plan.first : Math.max(first, 0), within = (/** @type {number} */ most) => widths.slice(0, left).findIndex((_, c) => widths.slice(0, c + 1).reduce((a, b) => a + b + 2, 0) > most)
    const across = left && (within(120) < 0 ? left : Math.max(1, within(60)))
    const frozen = header ? `<pane${across ? ` xSplit="${across}"` : ''} ySplit="1" topLeftCell="${column(left)}2" activePane="${across ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>` : ''
    const choices = Object.entries(hints.choices ?? {}).map(([ref, options]) => /** @type {const} */ ([cellsOf(ref, s, true).cells, [options].flat().map((option) => String(option).replace(/[,"]/g, ' ').trim()).join(',')]))
    if (choices.some(([, list]) => list.length > 253)) throw new Error('A list to choose from holds 255 characters at most: shorten its choices.')
    const inputs = new Set(choices.flatMap(([cells]) => cells.map(([c, r]) => `${c},${r}`))), tests = Object.entries(hints.rules ?? {}).flatMap(([ref, each]) => Object.entries(each ?? {}).map(([tint, test]) => /** @type {const} */ ([ref, tint, test])))
    const rules = tests.map(([ref, tint, test], i) => {
      const [, operator, limit] = /^\s*(>=|<=|<>|>|<|=)\s*(-?\d+(?:\.\d+)?%?)\s*$/.exec(String(test)) ?? [], dxf = ['green', 'amber', 'red'].indexOf(tint)
      if (!operator || dxf < 0) throw new Error(`A rule colours cells green, amber or red by a test such as ">=1.3", not ${tint} by ${test}.`)
      return `<conditionalFormatting sqref="${sqref(cellsOf(ref, s).cells)}"><cfRule type="cellIs" dxfId="${dxf + 9}" priority="${i + 20}" operator="${OPERATORS[operator]}"><formula>${numeric(limit)?.[0]}</formula></cfRule></conditionalFormatting>`
    }).join('')
    // A section's head: a label alone in its row, or words in a row that leaves empty every column of numbers, two of them at least.
    const counted = new Set([...numbers.keys()].map((key) => Number(key.split(',')[0])))
    const data = rows.map((row, r) => {
      const sum = totals[s].has(r + 1), band = r > 0 && !sum && Boolean(row[0]) && ((row.length > 2 && row.filter(Boolean).length === 1) || (counted.size > 1 && [...counted].every((c) => !row[c])))
      return `<row r="${r + 1}">${Array.from({ length: sum || band ? Math.max(row.length, heads.length) : row.length }, (_, c) => {
      const key = `${c},${r + 1}`, ref = `${column(c)}${r + 1}`, at = numbers.get(key), value = gantt(c) && MARK.test(row[c] ?? '') ? '' : row[c] ?? ''
      if (r === 0 && header) return gantt(c) ? `<c r="${ref}" s="${plan?.months ? 5 : 6}"><v>${numeric(value)?.[0]}</v></c>` : value && `<c r="${ref}" t="s" s="${width(value) > widths[c] ? styles.style({ head: true, wrap: true }) : 1}"><v>${shared(value)}</v></c>`
      const formula = Boolean(at && Number.isNaN(at[0])), wrap = !at && width(value) > widths[c] && Boolean(row[c + 1] || gantt(c + 1))
      const styled = styles.style({ format: at ? formatAt(key) : 0, band, total: sum, wrap, of: inputs.has(key) || (modelled && at && !formula) ? INPUT : modelled && formula && value.includes('!') ? LINK : undefined }), styledAs = styled ? ` s="${styled}"` : ''
      // A formula with its result, typed as Excel types it, its dust as 0 as Excel works out a difference that comes to it; its newer functions under their prefix.
      const worked = book[s].cells.get(ref)?.result, [type, result] = formula ? saved(typeof worked === 'number' && Math.abs(worked) < DUST ? 0 : worked) : ['', '']
      return !value ? (sum || band ? `<c r="${ref}"${styledAs}/>` : '') : !at ? `<c r="${ref}" t="s"${styledAs}><v>${shared(value)}</v></c>` : formula ? `<c r="${ref}"${styledAs}${type}><f>${xml(stored(value.slice(1)))}</f>${result}</c>` : `<c r="${ref}"${styledAs}><v>${at[0]}</v></c>`
    }).join('')}</row>`
    }).join('')
    // Under a Gantt chart, what its colours tell: each group's words after a square in its colour.
    const legend = plan?.groups.length ? `<row r="${rows.length + 2}"><c r="A${rows.length + 2}" t="inlineStr"><is>${plan.groups.map((words, k) => `<r><rPr><color ${argb(hues[k])}/></rPr><t>■</t></r><r><t xml:space="preserve"> ${xml(words)}    </t></r>`).join('')}</is></c></row>` : ''
    // Charts two by two under the table and its legend, past the labels kept in view, 5 inches by 3, the second where the columns have run past the first.
    const titles = [hints.charts ?? []].flat().map((chart) => chartOf(chart, s)), after = charts.length - titles.length, tab = /^#[0-9a-f]{6}$/i.test(String(hints.tab)) ? `<tabColor ${argb(String(hints.tab))}/>` : '', fit = Boolean(hints.fit)
    const px = Array.from({ length: 64 }, (_, c) => (widths[c] === undefined ? 64 : widths[c] * 7 + 19)), beside = px.findIndex((_, c) => c > left && px.slice(left, c).reduce((a, b) => a + b, 0) >= 500)
    const drawing = titles.length ? `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${DRAWN}" xmlns:r="${OFFICE}">${titles.map((label, i) => `<xdr:oneCellAnchor><xdr:from><xdr:col>${i % 2 ? beside : left}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${rows.length + (legend ? 3 : 1) + Math.floor(i / 2) * 16}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="4572000" cy="2743200"/>`
      + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}" descr="${xml(label)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${CHART}"><c:chart xmlns:c="${CHART}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`).join('')}</xdr:wsDr>` : ''
    // Its parts in the order Excel reads them; a year in a head is no number written as text.
    return { drawing, charts: titles.map((_, i) => after + i + 1), sheet: `${HEAD}<worksheet xmlns="${SHEET}" xmlns:r="${OFFICE}">${tab || fit ? `<sheetPr>${tab}${fit ? '<pageSetUpPr fitToPage="1"/>' : ''}</sheetPr>` : ''}<sheetViews><sheetView workbookViewId="0"${rightToLeft(rows.flat().join(' ')) ? ' rightToLeft="1"' : ''}>${frozen}</sheetView></sheetViews>`
      + `${widths.length ? `<cols>${widths.map((chars, i) => `<col min="${i + 1}" max="${i + 1}" width="${chars + 2}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${data}${legend}</sheetData>${plan ? bars(plan, rows[0], rows.length) : ''}${rules}${choices.length ? `<dataValidations count="${choices.length}">${choices.map(([cells, list]) => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${sqref([...cells])}"><formula1>${xml(`"${list}"`)}</formula1></dataValidation>`).join('')}</dataValidations>` : ''}`
      + `${fit ? `<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="${paper === 'letter' ? 1 : 9}" orientation="${widths.reduce((a, b) => a + b + 2, 0) > 100 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>` : ''}${header ? `<ignoredErrors><ignoredError sqref="A1:${column(heads.length - 1)}1" numberStoredAsText="1"/></ignoredErrors>` : ''}${drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>` }
  })
  // Tasks that end after a Gantt chart's last period, whose bars it cuts short: their end typed, or what its formula came to.
  const iso = (/** @type {number} */ day) => new Date((day - 25569) * 864e5).toISOString().slice(0, 10)
  const late = sheets.flatMap(({ name, rows }, s, _, plan = plans[s], ends = rows.map((row, r) => Number(numeric(row[plan?.end ?? 0] ?? '')?.[0] ?? book[s].cells.get(`${column(plan?.end ?? 0)}${r + 1}`)?.result)),
    cut = plan ? rows.flatMap((row, r) => (r && ends[r] >= plan.after ? [`${row.find(Boolean)} (${iso(ends[r])})`] : [])) : []) => (plan && cut.length
    ? [`The periods of the Gantt chart on ${name} end on ${iso(plan.after - 1)}, before these tasks do: ${cut.slice(0, 10).join('; ')}. Add periods up to the last end.`] : []))
  // Each formula's result as the brain reads it, in the order the cells come.
  const read = book.flatMap(({ cells }, s) => [...cells].flatMap(([ref, { formula, result }]) => (formula === undefined ? [] : [/** @type {[string, string]} */ ([`=${formula}`, readAt(s, columnIndex(/^[A-Z]+/.exec(ref)?.[0] ?? ''), Number(/\d+$/.exec(ref)?.[0]), result)])])))
  const n = sheets.length, drawn = worksheets.flatMap(({ charts: own }, i) => (own.length ? [/** @type {const} */ ([i + 1, own])] : []))
  return { checks: report(book, kept, [amid(book), ...late]), pages: [withResults(content, read)], bytes: await zip({
    '[Content_Types].xml': contentTypes([['xl/workbook.xml', 'spreadsheetml.sheet.main'], ...sheets.map((_, i) => /** @type {[string, string]} */ ([`xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])),
      ['xl/styles.xml', 'spreadsheetml.styles'], ['xl/sharedStrings.xml', 'spreadsheetml.sharedStrings'], ['docProps/custom.xml', 'custom-properties'], ['docProps/core.xml', 'core'],
      ...drawn.map(([i]) => /** @type {[string, string]} */ ([`xl/drawings/drawing${i}.xml`, 'drawing'])), ...charts.map((_, i) => /** @type {[string, string]} */ ([`xl/charts/chart${i + 1}.xml`, 'drawingml.chart']))]),
    '_rels/.rels': relationships([['rId1', 'officeDocument', 'xl/workbook.xml'], ['rId2', 'custom-properties', 'docProps/custom.xml'], ['rId3', 'core', 'docProps/core.xml']]),
    'docProps/custom.xml': CUSTOM, 'docProps/core.xml': core(title),
    'xl/_rels/workbook.xml.rels': relationships([...sheets.map((_, i) => /** @type {[string, string, string]} */ ([`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`])),
      [`rId${n + 1}`, 'styles', 'styles.xml'], [`rId${n + 2}`, 'sharedStrings', 'sharedStrings.xml']]),
    // Excel works the formulas out again as the file opens.
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${SHEET}" xmlns:r="${OFFICE}"><sheets>${sheets.map(({ name }, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    ...Object.fromEntries(worksheets.map(({ sheet }, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet])),
    // A sheet's charts: its drawing, which places them, and their parts.
    ...Object.fromEntries(drawn.flatMap(([i, own]) => [[`xl/worksheets/_rels/sheet${i}.xml.rels`, relationships([['rId1', 'drawing', `../drawings/drawing${i}.xml`]])], [`xl/drawings/drawing${i}.xml`, worksheets[i - 1].drawing],
      [`xl/drawings/_rels/drawing${i}.xml.rels`, relationships(own.map((chart, k) => /** @type {[string, string, string]} */ ([`rId${k + 1}`, 'chart', `../charts/chart${chart}.xml`])))]])),
    ...Object.fromEntries(charts.map((chart, i) => [`xl/charts/chart${i + 1}.xml`, chart])),
    'xl/styles.xml': styles.part(),
    'xl/sharedStrings.xml': `${HEAD}<sst xmlns="${SHEET}" count="${strings.size}" uniqueCount="${strings.size}">${[...strings.keys()].map((text) => `<si><t xml:space="preserve">${xml(text)}</t></si>`).join('')}</sst>`,
  }, date) }
}

/** @param {number} format a number format: 9 is 0%, 10 is 0.00%, 14 the short date of the user's settings, 164 on those written out @param {number} [font] @param {number} [fill] @param {number} [border] @param {boolean} [wrap] */
const xf = (format, font = 0, fill = 0, border = 0, wrap = false) => `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${format ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${wrap ? ' applyAlignment="1"><alignment wrapText="1"/></xf>' : '/>'}`
/** @param {string} colour #rrggbb */
const argb = (colour) => `rgb="FF${colour.slice(1).toUpperCase()}"`
/**
 * The styles, each made the first time cells ask for it: words in the look's ink and face; a head row in its colour and headings' face on
 * its pale fill over a line in its colour (D664), else on grey over grey; a section's head in bold in that colour over a thin line; a total in
 * bold under a thin line on the same fill; words that wrap; a number in its
 * format, a Gantt chart's periods as months (17) or days (16). Then rules' fills: a Gantt chart's milestone in its ink, a bar in the look's
 * colour or its group's among six more apart for colour blindness, each over a white line, a year's line in grey; and green, amber and red.
 * @param {Look} look
 */
function sheetStyles(look) {
  const { colour, ink, soft } = look, [head, body] = faces(look), line = colour ?? '#808080', fill = `<fill><patternFill patternType="solid"><fgColor ${argb(soft ?? '#F2F2F2')}/><bgColor indexed="64"/></patternFill></fill>`
  const [fonts, fills, borders, formats, xfs] = [[], ['none', 'gray125'].map((pattern) => `<fill><patternFill patternType="${pattern}"/></fill>`), ['<border><left/><right/><top/><bottom/><diagonal/></border>'], [], []].map((list) => /** @type {string[]} */ (list))
  const pick = (/** @type {string[]} */ list, /** @type {string} */ item) => (list.indexOf(item) + 1 || list.push(item)) - 1, edge = (/** @type {string} */ side, /** @type {string} */ style, /** @type {string} */ colour) => `<${side} style="${style}"><color ${argb(colour)}/></${side}>`
  /** A style's place among them. @param {{ format?: number | string, of?: string, head?: boolean, band?: boolean, total?: boolean, wrap?: boolean }} [style] of: the words' colour; band: a section's head */
  const style = ({ format = 0, of = ink, head: top = false, band = false, total = false, wrap = false } = {}, tint = top || band ? colour ?? ink : of) => pick(xfs, xf(typeof format === 'number' ? format : BUILT_IN[format] ?? 164 + pick(formats, format),
    pick(fonts, `<font>${band || top || total ? '<b/>' : ''}<sz val="11"/>${tint ? `<color ${argb(tint)}/>` : ''}<name val="${xml(top ? head : body)}"/></font>`), top || total ? pick(fills, fill) : 0,
    top || total || band ? pick(borders, `<border><left/><right/>${total ? edge('top', 'thin', line) : '<top/>'}${top || band ? edge('bottom', top ? 'medium' : 'thin', line) : '<bottom/>'}<diagonal/></border>`) : 0, wrap))
  // Those cells name by their place: plain, a head, two percentages, a date, a Gantt chart's months and days, a section's head.
  for (const each of [{}, { head: true }, { format: 9 }, { format: 10 }, { format: 14 }, { format: 17, head: true }, { format: 16, head: true }, { band: true }]) style(each)
  /** @param {string} colour @param {string} [border] @param {string} [font] */
  const solid = (colour, border = `<border>${edge('top', 'medium', '#FFFFFF')}${edge('bottom', 'medium', '#FFFFFF')}</border>`, font = '') => `<dxf>${font}<fill><patternFill patternType="solid"><fgColor ${argb(colour)}/><bgColor ${argb(colour)}/></patternFill></fill>${border}</dxf>`
  return { style, part: () => `${HEAD}<styleSheet xmlns="${SHEET}">${formats.length ? `<numFmts count="${formats.length}">${formats.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(code)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="12">${[ink ?? '#1F2937', colour ?? '#4472C4', ...APART].map((each) => solid(each)).join('')}`
    + `<dxf><border>${edge('left', 'thin', '#8C8C8C')}</border></dxf>${[['#006100', '#C6EFCE'], ['#9C5700', '#FFEB9C'], ['#9C0006', '#FFC7CE']].map(([of, each]) => solid(each, '', `<font><color ${argb(of)}/></font>`)).join('')}</dxfs></styleSheet>` }
}
