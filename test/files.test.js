// SPDX-License-Identifier: MIT
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { memoryFS, walk } from '../app/core/fs.js'
import { crc32, readZip, writeZip } from '../app/core/zip.js'
import { decodeText, docx, extractPages, extractable, isBinary, numbered, pageText, paginate, results, sheetRows, slideText } from '../app/caps/files/extract.js'
import { asMarkdown, blocks, doc, odt, prose, rtf } from '../app/caps/files/texts.js'
import { addFile, documentPart, estimateTokens, fileMeta, fileText, fileTitle, indexOf, joinPages, pagesThatFit, parsePages, passages, preselect, readTool, splitPages, weigh } from '../app/core/files.js'
import { searchTool, every, anchor, pack, unpack, indexed } from '../app/caps/files/search.js'
import { isPicture } from '../app/core/events.js'
import { exportBackup, importBackup, isBackedUp } from '../app/caps/backup/archive.js'
import { officePage } from '../app/caps/files/office.js'
import { checks, replaceInSheet, setCells } from '../app/caps/files/cells.js'
import { makeFile, replaceOnce } from '../app/caps/made/formats.js'
import { numbersFile, numbersPages } from './fixtures/numbers.js'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

const enc = new TextEncoder()
const dec = new TextDecoder()

/** @param {Record<string, string>} files */
const zipOf = (files) => writeZip(Object.entries(files).map(([name, text]) => ({ name, bytes: enc.encode(text) })))

// ─── Zip ─────────────────────────────────────────────────────────────────────

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xcbf43926)
  assert.equal(crc32(new Uint8Array()), 0)
})

test('writeZip and readZip round-trip, deflating what shrinks', async () => {
  const big = 'é'.repeat(5000)
  const zip = await zipOf({ 'a.txt': 'hi', 'dir/b.txt': big, 'ünï.txt': 'names are UTF-8' })
  const entries = readZip(zip)
  assert.deepEqual(entries.map((e) => e.name), ['a.txt', 'dir/b.txt', 'ünï.txt'])
  assert.equal(dec.decode(await entries[0].read()), 'hi')
  assert.equal(dec.decode(await entries[1].read()), big)
  assert.equal(entries[1].size, enc.encode(big).length)
  assert.ok(zip.length < enc.encode(big).length, 'the repetitive entry was deflated')
  assert.equal(dec.decode(await entries[2].read()), 'names are UTF-8')
})

test('readZip rejects what is not a zip', () => {
  assert.throws(() => readZip(enc.encode('just some text, long enough to scan for an end record')), /Not a zip/)
})

// ─── Extraction ──────────────────────────────────────────────────────────────

test('decodeText falls back to Windows-1252 and normalises line ends', () => {
  assert.equal(decodeText(enc.encode('a\r\nb\rc')), 'a\nb\nc')
  assert.equal(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café')
})

test('UTF-16 text reads as text, and only a file with a zero byte in its first 8000 is data', () => {
  const wide = new Uint8Array([0xff, 0xfe, ...[...'été\r\n'].flatMap((char) => [char.charCodeAt(0), 0])])
  assert.equal(decodeText(wide), 'été\n')
  assert.equal(decodeText(new Uint8Array([0xfe, 0xff, 0, 0x4a])), 'J')
  assert.ok(!isBinary(wide) && !isBinary(enc.encode('plain')) && !isBinary(new Uint8Array()))
  assert.ok(isBinary(new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6])))
  assert.ok(!isBinary(new Uint8Array([...enc.encode('x'.repeat(8000)), 0])))
})

test('paginate groups lines into pages of about 4000 characters', () => {
  const lines = Array.from({ length: 300 }, (_, i) => `line ${i} `.repeat(4))
  const pages = paginate(lines)
  assert.ok(pages.length > 1)
  assert.ok(pages.every((page) => page.length <= 4100))
  assert.equal(pages.join('\n').replace(/\s+/g, ' '), lines.join('\n').replace(/\s+/g, ' ').trim())
  assert.deepEqual(paginate(['']), [''])
})

test('docx: paragraphs, headings, tabs, tables, entities and rendered page breaks', () => {
  const xml = `<?xml version="1.0"?><w:document><w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Report</w:t></w:r></w:p>
    <w:p><w:r><w:t xml:space="preserve">Fish &amp; chips </w:t></w:r><w:r><w:tab/><w:t>&#233;t&#xE9;</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Total</w:t></w:r></w:p></w:tc></w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>A|B</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>3</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    <w:p><w:r><w:lastRenderedPageBreak/><w:t>Second page</w:t></w:r></w:p>
  </w:body></w:document>`
  const pages = docx(xml)
  assert.equal(pages.length, 2)
  assert.equal(pages[0], '# Report\nFish & chips \tété\n| Name | Total |\n| A\\|B | 3 |')
  assert.equal(pages[1], 'Second page')
})

test('docx without page breaks is paginated by size', () => {
  const para = `<w:p><w:r><w:t>${'word '.repeat(200)}</w:t></w:r></w:p>`
  const pages = docx(`<w:body>${para.repeat(10)}</w:body>`)
  assert.ok(pages.length >= 2)
})

test('slides and sheets', () => {
  assert.equal(slideText('<p:sld><a:p><a:r><a:t>Title</a:t></a:r></a:p><a:p><a:r><a:t>One</a:t></a:r><a:br/><a:r><a:t>Two</a:t></a:r></a:p></p:sld>'), 'Title\nOne\nTwo')
  const sheet = `<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>Inline</t></is></c><c r="B2"><v>42.5</v></c><c r="C2" t="b"><v>1</v></c><c r="D2" t="str"><f>A1</f><v>Name</v></c></row>
  </sheetData></worksheet>`
  assert.deepEqual(sheetRows(sheet, ['Name', 'Total']), ['Name\t\tTotal', 'Inline\t42.5\tTRUE\tName'])
})

test('a sheet reads a row a line, as its number says, each formula with what it came to, a shared one moved to each of its cells; its values alone where asked', () => {
  const sheet = `<x:worksheet><x:sheetData>
    <x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1"><x:v>0.30000000000000004</x:v></x:c></x:row>
    <x:row r="3"><x:c r="A3"><x:f t="shared" ref="A3:B4" si="0">B1*$B$1+'FY2026'!A3+FY2026!A3&amp;"A3"</x:f><x:v>1234567.891234</x:v></x:c><x:c r="B3"><x:f t="shared" si="0"/><x:v>0.10079945612345678</x:v></x:c></x:row>
    <x:row><x:c r="A4"><x:f t="shared" si="0"/><x:v>2</x:v></x:c><x:c r="C4" t="e"><x:f>1/0</x:f><x:v>#DIV/0!</x:v></x:c><x:c r="D4" t="str"><x:f>A1&amp;" → total"</x:f><x:v>Name → total</x:v></x:c><x:c r="E4" t="b"><x:f>B1&gt;0</x:f><x:v>1</x:v></x:c><x:c r="F4" s="1"><x:f>B1+46298</x:f><x:v>46298</x:v></x:c><x:c r="G4"><x:f>IF(B1,1,0)</x:f></x:c></x:row>
  </x:sheetData></x:worksheet>`
  assert.deepEqual(sheetRows(sheet, ['Name'], new Set([1]), true), [
    'Name\t0.30000000000000004',
    '',
    `=B1*$B$1+'FY2026'!A3+FY2026!A3&"A3" → 1234568\t=C1*$B$1+'FY2026'!B3+FY2026!B3&"A3" → 0.100799`,
    `=B2*$B$1+'FY2026'!A4+FY2026!A4&"A3" → 2\t\t=1/0 → #DIV/0!\t=A1&" → total" → Name → total\t=B1>0 → TRUE\t=B1+46298 → 2026-10-03\t=IF(B1,1,0)`,
  ], 'the whole of a big number, six digits of a small one')
  assert.deepEqual(sheetRows(sheet, ['Name'], new Set([1])), ['Name\t0.30000000000000004', '', '1234567.891234\t0.10079945612345678', '2\t\t#DIV/0!\tName → total\tTRUE\t2026-10-03\t=IF(B1,1,0)'])
  assert.equal(results(`Sheet: A\nName\t=A1&" → total" → Name → total\t=IF(B1,1,0)\n=B1*2 → 4\t3`), 'Sheet: A\nName\tName → total\t=IF(B1,1,0)\n4\t3', 'scripts read what formulas came to')
})

test('a sheet’s page holds 200 rows at most, and fewer when they are long, so one read holds it', async () => {
  const row = (/** @type {number} */ r) => `<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>${'x'.repeat(r <= 250 ? 10 : 200)}</t></is></c></row>`
  const bytes = await zipOf({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Long" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${Array.from({ length: 400 }, (_, i) => row(i + 1)).join('')}</sheetData></worksheet>`,
  })
  const pages = /** @type {string[]} */ (await extractPages('Long.xlsx', bytes))
  assert.deepEqual(pages.map((page) => page.split('\n')[0]), ['Sheet: Long (rows 1–200)', 'Sheet: Long (rows 201–326)', 'Sheet: Long (rows 327–400)'])
  assert.ok(pages.every((page) => page.length < 16_500), 'each page fits a read of 6,000 tokens')
})

test('an Office file is drawn in a page of its own: its viewer’s modules as text it makes blob: addresses of under an import map, its parser and the file as data, nothing from anywhere (D183)',
  { skip: !existsSync(new URL('../app/vendor/ooxml/graph.json', import.meta.url)) && 'npm run vendor makes vendor/ooxml' }, async (t) => {
    t.mock.method(globalThis, 'fetch', async (/** @type {URL} */ url) => new Response(await readFile(url)))
    const bytes = await zipOf({ '[Content_Types].xml': '<Types/>' })
    // The page's modules, and the rest of it.
    const split = (/** @type {string} */ page) => {
      const start = page.indexOf('Object.entries(') + 'Object.entries('.length, end = page.indexOf(').map(([name, text]) => [name, URL.createObjectURL(')
      return { text: page.slice(start, end), rest: page.slice(0, start) + page.slice(end) }
    }
    const page = await officePage('pptx', bytes, 'Plan <1>.pptx'), { text, rest } = split(page)
    // Never a module's data: address, which Chromium takes seconds over: the page makes blob: ones of their text, before any module loads.
    assert.equal(JSON.parse(text)['ooxml/pptx.mjs'], await readFile(new URL('../app/vendor/ooxml/pptx.mjs', import.meta.url), 'utf8'))
    assert.ok(!text.includes('<'), 'no tag in their text')
    assert.ok(rest.indexOf("type: 'importmap'") < rest.indexOf('<script type="module">'))
    assert.ok(!rest.includes('data:text/javascript'))
    assert.match(rest, /import \{ PptxScrollViewer as Viewer \} from 'ooxml\/pptx\.mjs'/)
    assert.match(rest, /wasmUrl: 'data:application\/wasm;base64,/)
    assert.ok(rest.includes(`atob('${Buffer.from(bytes).toString('base64')}')`), 'the file, as data')
    assert.ok(!/https?:|\/\/[a-z]/.test(rest.replace(/data:[^'"]+/g, '')), 'nothing from anywhere')
    assert.ok(!page.includes('<1>'), 'its name only as text')
    // A workbook in the preview has cells to change, and shows where it was looked at (D229); elsewhere it doesn't.
    const book = await officePage('xlsx', bytes, 'Budget.xlsx', { at: { sheet: 1, x: 0, y: 120, ref: 'B3</script>' } })
    assert.match(split(book).rest, /parent\.postMessage\(\{ cell: /)
    assert.ok(book.includes('const at = {"sheet":1,"x":0,"y":120,"ref":"B3\\u003c/script>"}'), 'where it was, as data')
    assert.ok(!split(await officePage('xlsx', bytes, 'Budget.xlsx')).rest.includes('postMessage'))
    assert.ok(!split(await officePage('docx', bytes, 'Plan.docx', {})).rest.includes('postMessage'))
  })

test('pageText reads right-to-left lines in order, joins wrapped Japanese and codes cut at a hyphen', () => {
  const item = (/** @type {string} */ str, dir = 'ltr', eol = false) => ({ str, dir, hasEOL: eol })
  // As pdf.js gives Arabic: each word right, the words left to right as drawn.
  assert.equal(pageText([item('يوما', 'rtl'), item(' '), item('(90)'), item(' '), item('تسعون', 'rtl'), item(' '), item('C-4471'), item(' '), item('العقد', 'rtl', true), item('Line two.')]),
    'العقد C-4471 تسعون (90) يوما\nLine two.')
  assert.equal(pageText([item('.'), item('يوما', 'rtl'), item(' '), item('ستين', 'rtl', true)]), 'ستين يوما.')
  assert.equal(pageText([item('ﺍﻟﺘﻜﻠﻔﺔ', 'rtl'), item(' .'), item('3'), item(' :'), item('ﺍﻟﻤﺼﺎﺑﻴﻦ', 'rtl')]), 'المصابين: 3. التكلفة')
  assert.equal(pageText([item('契約は九十日前の書面通', 'ltr', true), item('知により解約できる。')]), '契約は九十日前の書面通知により解約できる。')
  // Kangxi radicals and compatibility ideographs some PDFs name their characters by, as the characters.
  assert.equal(pageText([item('\u2f24阪拠点で\u2fac\u2f54の浸\u2f0a、2024年6\u2f49')]), '大阪拠点で雨水の浸入、2024年6月')
  assert.equal(pageText([item('Contract C-', 'ltr', true), item('4471 ends.')]), 'Contract C-4471 ends.')
  assert.equal(pageText([item('A first line  ', 'ltr', true), item('A second')]), 'A first line\nA second')
  // Lines set larger than most of the page are headings, marked as Markdown's.
  const sized = (/** @type {string} */ str, /** @type {number} */ height, eol = true) => ({ str, dir: 'ltr', hasEOL: eol, height })
  assert.equal(pageText([sized('Contracts', 14), sized('Contract C-4471 — Warehousing', 11), sized('Term and termination', 9.5), sized('Either party may end it with sixty days of notice, in writing.', 9), sized('The notice period is sixty days for both parties alike.', 9, false)]),
    '# Contracts\n## Contract C-4471 — Warehousing\n### Term and termination\nEither party may end it with sixty days of notice, in writing.\nThe notice period is sixty days for both parties alike.')
  // A heading and the text under it are two lines, in Japanese too, where two lines of one paragraph are one.
  assert.equal(pageText([sized('日本語の節', 14), sized('委員会は火曜日に会合を開き、新しい倉庫の提案を', 9), sized('検討した。', 9), sized('次の節', 14, false)], 90), '# 日本語の節\n委員会は火曜日に会合を開き、新しい倉庫の提案を検討した。\n# 次の節')
  // A heading wrapped over two lines is one heading (the body's size given, as pdf.js gives the whole document's).
  assert.equal(pageText([sized('Contract C-4510 — Cold-chain distribution agreement between Kestrava Logistics and Marlow', 11), sized('Furniture', 11), sized('This agreement is entered into by the parties named above, today.', 9, false)], 90),
    '## Contract C-4510 — Cold-chain distribution agreement between Kestrava Logistics and Marlow Furniture\nThis agreement is entered into by the parties named above, today.')
})

test('a spreadsheet reads its dates as dates and names its columns on every page', async () => {
  const rows = Array.from({ length: 250 }, (_, i) => `| INV-${1000 + i} | 2024-0${1 + (i % 9)}-1${i % 10} | ${i}.50 |`)
  const { bytes } = await makeFile('Ledger.xlsx', `## Ledger\n\n| Invoice | Date | Amount |\n| --- | --- | --- |\n${rows.join('\n')}\n`)
  const pages = /** @type {string[]} */ (await extractPages('Ledger.xlsx', bytes))
  assert.match(pages[0], /^Sheet: Ledger \(rows 1–200\)\nInvoice\tDate\tAmount\nINV-1000\t2024-01-10\t0\.5/)
  assert.match(pages[1], /^Sheet: Ledger \(rows 201–251\)\nInvoice\tDate\tAmount\nINV-1199\t/)
})

test('extractPages reads real Office containers in presentation order', async () => {
  const pptx = await zipOf({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId3"/><p:sldId id="2" r:id="rId2"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="rId2" Target="slides/slide1.xml"/><Relationship Id="rId3" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide1.xml': '<a:p><a:r><a:t>Shown second</a:t></a:r></a:p>',
    'ppt/slides/slide2.xml': '<a:p><a:r><a:t>Shown first</a:t></a:r></a:p>',
  })
  assert.deepEqual(await extractPages('Deck.PPTX', pptx), ['Shown first', 'Shown second'])

  const xlsx = await zipOf({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Q1 &amp; Q2" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Client</t></si><si><r><t>Ri</t></r><r><t>ch</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row></sheetData>',
  })
  assert.deepEqual(await extractPages('book.xlsx', xlsx), ['Sheet: Q1 & Q2\nClient\tRich'])

  assert.deepEqual(await extractPages('notes.md', enc.encode('# Hi\nthere')), ['# Hi\nthere'])
  assert.equal(await extractPages('scan.pdf', new Uint8Array()), null)
  // An .xls that is text, as exports often are, reads as its text; one of Excel's own isn't read here.
  assert.deepEqual(await extractPages('export.xls', new Uint8Array([0x4e, 0xe9, 0x3b, 0x31])), ['Né;1'])
  assert.equal(await extractPages('book.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])), null)
  assert.ok(extractable('a.docx') && extractable('b.csv') && extractable('e.numbers') && !extractable('c.pdf') && !extractable('d.exe'))
})

// ─── Numbers ──────────────────────────────────────────────────────────

test('a Numbers spreadsheet reads as its tables, named by sheet and table, and its text boxes: text, decimals as written, dates, booleans, durations, rich text', async () => {
  assert.deepEqual(await extractPages('Plan.numbers', await numbersFile()), numbersPages)
})

test('unsnappy: literals and copies, a copy overlapping what it writes', async () => {
  const { unsnappy } = await import('../app/caps/files/numbers.js')
  // "abc", then 6 bytes from 3 back, then "d": a varint of 10, a literal, a copy with a 1-byte offset, a literal.
  assert.equal(dec.decode(unsnappy(new Uint8Array([10, 2 << 2, 97, 98, 99, ((6 - 4) << 2) | 1, 3, 0, 100]))), 'abcabcabcd')
})

// ─── Cells changed in place (D229) ───────────────────────────────────────────

test('setCells works out again the formulas that use a changed cell, and theirs, on any sheet: shared ones moved to where they are; one it can’t, or in a loop, without a result (D229)', async () => {
  const c = (/** @type {string} */ ref, /** @type {string} */ inside) => `<c r="${ref}">${inside}</c>`
  const bytes = await zipOf({
    'xl/workbook.xml': `<workbook xmlns:r="${RELS}"><sheets><sheet name="Calc" sheetId="1" r:id="rId1"/><sheet name="Sum up" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>yes</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData>'
      + `<row r="1">${c('A1', '<v>1</v>')}${c('B1', '<f t="shared" ref="B1:B3" si="0">A1*10</f><v>10</v>')}${c('C1', '<f>SUM(B1:B3)</f><v>60</v>')}${c('D1', '<f>IF(A1&gt;0,E1,"no")</f><v>yes</v>').replace('<c r="D1">', '<c r="D1" t="str">')}<c r="E1" t="s"><v>0</v></c>${c('F1', '<f>F2+1</f><v>0</v>')}${c('G1', '<f>TODAY()-A2</f><v>45000</v>')}</row>`
      + `<row r="2">${c('A2', '<v>2</v>')}${c('B2', '<f t="shared" si="0"/><v>20</v>')}${c('C2', '<f>C1+A1</f><v>61</v>')}${c('F2', '<f>F1+A1</f><v>0</v>')}</row>`
      + `<row r="3">${c('A3', '<v>3</v>')}${c('B3', '<f t="shared" si="0"/><v>30</v>')}</row></sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': `<worksheet><sheetData><row r="1">${c('A1', "<f>'Calc'!C1*2</f><v>120</v>")}${c('B1', '<f>A1&gt;150</f>')}</row></sheetData></worksheet>`,
  })
  const pages = async (/** @type {string} */ ref, /** @type {string} */ value) => (await extractPages('Calc.xlsx', await setCells(bytes, [{ sheet: 0, ref, value }], 'Calc.xlsx'))).map((page) => page.split('\n').slice(1))
  assert.deepEqual(await pages('A2', '5'), [['1\t=A1*10 → 10\t=SUM(B1:B3) → 90\t=IF(A1>0,E1,"no") → yes\tyes\t=F2+1 → 0\t=TODAY()-A2', '5\t=A2*10 → 50\t=C1+A1 → 91\t\t\t=F1+A1 → 0', '3\t=A3*10 → 30'], ["='Calc'!C1*2 → 180\t=A1>150 → TRUE"]], 'what doesn’t use A2 stays as it was; a result none saved comes')
  assert.deepEqual(await pages('A1', '4'), [['4\t=A1*10 → 40\t=SUM(B1:B3) → 90\t=IF(A1>0,E1,"no") → yes\tyes\t=F2+1\t=TODAY()-A2 → 45000', '2\t=A2*10 → 20\t=C1+A1 → 94\t\t\t=F1+A1', '3\t=A3*10 → 30'], ["='Calc'!C1*2 → 180\t=A1>150 → TRUE"]])
  assert.deepEqual(await pages('A1', '-1'), [['-1\t=A1*10 → -10\t=SUM(B1:B3) → 40\t=IF(A1>0,E1,"no") → no\tyes\t=F2+1\t=TODAY()-A2 → 45000', '2\t=A2*10 → 20\t=C1+A1 → 39\t\t\t=F1+A1', '3\t=A3*10 → 30'], ["='Calc'!C1*2 → 80\t=A1>150 → FALSE"]])
  const sheet = (await partsOf(await setCells(bytes, [{ sheet: 0, ref: 'A1', value: '-1' }], 'Calc.xlsx')))['xl/worksheets/sheet2.xml']
  assert.ok(sheet.includes(`${c('A1', "<f>'Calc'!C1*2</f><v>80</v>")}<c r="B1" t="b"><f>A1&gt;150</f><v>0</v></c>`), 'typed as Excel types it')
  assert.equal(await checks(bytes, 'Calc.xlsx'), 'These formulas use themselves through the cells they use, a loop Excel warns of: Calc!F1 (=F2+1). Fix them before saying the file works. Excel works out what uses TODAY, which Jean can\'t check.')
})

const budget = () => makeFile('Budget.xlsx', 'Item,Amount\nRent,1200\nFood,450\nTotal,=SUM(B2:B3)').then((made) => made.bytes)
/** Each part of a workbook, by name, as text. @param {Uint8Array} bytes */
const partsOf = async (bytes) => Object.fromEntries(await Promise.all(readZip(bytes).map(async (entry) => [entry.name, dec.decode(await entry.read())])))
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

test('setCells: numbers, text, formulas and booleans in place, a style kept, a cell emptied or added in order; the other parts as they were (D229)', async () => {
  const bytes = await budget()
  const changed = await setCells(bytes, [
    { sheet: 0, ref: 'B2', value: '1300' }, { sheet: 0, ref: 'A3', value: 'Groceries & co' }, { sheet: 0, ref: 'B4', value: '' },
    { sheet: 0, ref: 'D1', value: ' Note ' }, { sheet: 0, ref: 'C5', value: '=B2*2' }, { sheet: 0, ref: 'C1', value: 'true' }, { sheet: 0, ref: 'A1', value: '007' },
  ], 'Budget.xlsx')
  assert.deepEqual(await extractPages('Budget.xlsx', changed), ['Sheet: Budget\n007\tAmount\tTRUE\t Note \nRent\t1300\nGroceries & co\t450\nTotal\n\t\t=B2*2 → 2600'])
  const [before, after] = [await partsOf(bytes), await partsOf(changed)]
  const sheet = after['xl/worksheets/sheet1.xml']
  assert.ok(sheet.includes('<c r="A1" s="1" t="inlineStr"><is><t>007</t></is></c>'), 'the header’s style kept; leading zeros keep it text')
  assert.ok(sheet.includes('<c r="C1" t="b"><v>1</v></c><c r="D1" t="inlineStr"><is><t xml:space="preserve"> Note </t></is></c></row>'), 'added after the row’s cells, in order')
  assert.ok(sheet.includes('<c r="A3" t="inlineStr"><is><t>Groceries &amp; co</t></is></c>'))
  assert.match(sheet, /<row r="4"><c r="A4" t="s" s="\d+"><v>4<\/v><\/c><c r="B4" s="\d+"\/><\/row><row r="5"><c r="C5"><f>B2\*2<\/f><v>2600<\/v><\/c><\/row><\/sheetData>/, 'a total emptied keeps its style; a row comes in order; a formula comes with its result')
  assert.ok((await partsOf(await setCells(bytes, [{ sheet: 0, ref: 'A2', value: '' }], 'Budget.xlsx')))['xl/worksheets/sheet1.xml'].includes('<row r="2"><c r="B2" s='), 'a cell without a style goes')
  assert.equal(after['xl/sharedStrings.xml'], before['xl/sharedStrings.xml'])
  assert.equal(after['xl/styles.xml'], before['xl/styles.xml'])
  assert.equal(after['xl/workbook.xml'].match(/fullCalcOnLoad="1"/g)?.length, 1)
  // An emptied cell with a style keeps it.
  assert.ok((await partsOf(await setCells(bytes, [{ sheet: 0, ref: 'A1', value: '' }], 'Budget.xlsx')))['xl/worksheets/sheet1.xml'].includes('<row r="1"><c r="A1" s="1"/>'))
  await assert.rejects(setCells(bytes, [{ sheet: 2, ref: 'A1', value: 'x' }], 'Budget.xlsx'), /Budget\.xlsx has no sheet 3/)
  for (const ref of ['B0', 'XFE1', 'A1048577', 'b2', 'A1:B2']) await assert.rejects(setCells(bytes, [{ sheet: 0, ref, value: 'x' }], 'Budget.xlsx'), /isn't a cell/, ref)
})

test('setCells: a prefixed sheet, rows and cells placed by order, a style that shows numbers as text, a shared formula’s cells, the formulas’ chain dropped (D229)', async () => {
  const bytes = await zipOf({
    '[Content_Types].xml': '<Types><Override PartName="/xl/workbook.xml" ContentType="main"/><Override PartName="/xl/calcChain.xml" ContentType="calcChain"/></Types>',
    'xl/workbook.xml': `<x:workbook xmlns:r="${RELS}"><x:sheets><x:sheet name="Data" sheetId="1" r:id="rId1"/></x:sheets><x:definedNames/><x:extLst/></x:workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="calcChain.xml"/></Relationships>',
    'xl/calcChain.xml': '<calcChain><c r="C2" i="1"/><c r="C3"/></calcChain>',
    'xl/styles.xml': '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="49" applyNumberFormat="1"><alignment/></xf></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<x:worksheet><x:sheetData><x:row r="1" spans="1:2"><x:c r="A1"><x:v>1</x:v></x:c><x:c r="B1" s="1"><x:v>7</x:v></x:c></x:row>'
      + '<x:row><x:c><x:v>2</x:v></x:c><x:c/><x:c r="C2"><x:f t="shared" ref="C2:C3" si="0">A2*2</x:f><x:v>4</x:v></x:c></x:row>'
      + '<x:row r="3"><x:c r="C3"><x:f t="shared" si="0"/><x:v>0</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  })
  const after = await partsOf(await setCells(bytes, [{ sheet: 0, ref: 'B1', value: '42' }, { sheet: 0, ref: 'B2', value: 'FALSE' }, { sheet: 0, ref: 'C3', value: '9' }], 'Data.xlsx'))
  const sheet = after['xl/worksheets/sheet1.xml']
  assert.ok(sheet.includes('<x:row r="1"><x:c r="A1"><x:v>1</x:v></x:c><x:c r="B1" s="1" t="inlineStr"><x:is><x:t>42</x:t></x:is></x:c></x:row>'), 'text as its style says, spans gone')
  assert.ok(sheet.includes('<x:row><x:c><x:v>2</x:v></x:c><x:c r="B2" t="b"><x:v>0</x:v></x:c><x:c r="C2">'), 'the second row and cell, where they are')
  assert.ok(sheet.includes('<x:row r="3"><x:c r="C3"><x:v>9</x:v></x:c></x:row>'), 'a cell that used the shared formula takes a value')
  assert.equal(after['xl/calcChain.xml'], undefined)
  assert.ok(!after['xl/_rels/workbook.xml.rels'].includes('calcChain') && !after['[Content_Types].xml'].includes('calcChain'))
  assert.ok(after['xl/workbook.xml'].includes('<x:definedNames/><x:calcPr fullCalcOnLoad="1"/><x:extLst/>'), 'calcPr where the standard puts it')
  await assert.rejects(setCells(bytes, [{ sheet: 0, ref: 'C2', value: '1' }], 'Data.xlsx'), /C2 in Data holds the formula that the cells of C2:C3 share/)
  // A value changed where no formula was keeps the formulas' chain.
  assert.ok((await partsOf(await setCells(bytes, [{ sheet: 0, ref: 'A1', value: '3' }], 'Data.xlsx')))['xl/calcChain.xml'])
})

test('setCells: a table’s header and part of an array formula change only as a whole, in a spreadsheet app (D229)', async () => {
  const bytes = await zipOf({
    'xl/workbook.xml': `<workbook xmlns:r="${RELS}"><sheets><sheet name="Scores" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029"/></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" t="inlineStr"><is><t>Score</t></is></c></row>'
      + '<row r="2"><c r="A2" t="inlineStr"><is><t>Ana</t></is></c><c r="B2"><v>3</v></c><c r="D2"><f t="array" ref="D2:D3">B2:B3*2</f><v>6</v></c></row></sheetData></worksheet>',
    'xl/worksheets/_rels/sheet1.xml.rels': `<Relationships><Relationship Id="rId1" Type="${RELS}/table" Target="../tables/table1.xml"/></Relationships>`,
    'xl/tables/table1.xml': '<table id="1" name="Scores" displayName="Scores" ref="A1:B2"><tableColumns count="2"><tableColumn id="1" name="Name"/><tableColumn id="2" name="Score"/></tableColumns></table>',
  })
  await assert.rejects(setCells(bytes, [{ sheet: 0, ref: 'B1', value: 'Points' }], 'Scores.xlsx'), /B1 in Scores heads a column of the table Scores/)
  await assert.rejects(setCells(bytes, [{ sheet: 0, ref: 'D3', value: '1' }], 'Scores.xlsx'), /D3 in Scores is part of an array formula over D2:D3/)
  const changed = await setCells(bytes, [{ sheet: 0, ref: 'A2', value: 'Bea' }, { sheet: 0, ref: 'B2', value: '4' }, { sheet: 0, ref: 'C1', value: 'Note' }], 'Scores.xlsx')
  assert.deepEqual(await extractPages('Scores.xlsx', changed), ['Sheet: Scores\nName\tScore\tNote\nBea\t4\t\t=B2:B3*2 → 6'])
  assert.ok((await partsOf(changed))['xl/workbook.xml'].includes('<calcPr calcId="191029" fullCalcOnLoad="1"/>'))
})

test('replaceInSheet: a passage within one row, as Files reads it; one that ends its row adds cells; a formula changes, or a value takes its place, but what it came to is worked out (D229)', async () => {
  const bytes = await budget()
  const text = async (/** @type {Uint8Array} */ data) => (await extractPages('Budget.xlsx', data)).join('\n')
  assert.equal(await text(bytes), 'Sheet: Budget\nItem\tAmount\nRent\t1200\nFood\t450\nTotal\t=SUM(B2:B3) → 1650')
  const changed = await replaceInSheet(bytes, 'Food\t450', 'Food\t500', 'Budget.xlsx', replaceOnce)
  assert.equal(await text(changed), 'Sheet: Budget\nItem\tAmount\nRent\t1200\nFood\t500\nTotal\t=SUM(B2:B3) → 1700', 'the total worked out again')
  assert.match((await partsOf(changed))['xl/worksheets/sheet1.xml'], /<row r="3"><c r="A3" t="s"><v>3<\/v><\/c><c r="B3" s="\d+"><v>500<\/v><\/c><\/row>/, 'only the cell that changed, its style kept')
  assert.equal(await text(await replaceInSheet(bytes, 'Rent\t1200', 'Rent\t1200\tmonthly', 'Budget.xlsx', replaceOnce)), 'Sheet: Budget\nItem\tAmount\nRent\t1200\tmonthly\nFood\t450\nTotal\t=SUM(B2:B3) → 1650')
  assert.equal(await text(await replaceInSheet(bytes, 'nt\t12', 'nt\t13', 'Budget.xlsx', replaceOnce)), 'Sheet: Budget\nItem\tAmount\nRent\t1300\nFood\t450\nTotal\t=SUM(B2:B3) → 1750')
  await assert.rejects(replaceInSheet(bytes, 'Item', 'Item\tCategory', 'Budget.xlsx', replaceOnce), /keep the cells a passage spans/)
  await assert.rejects(replaceInSheet(bytes, '450\nTotal', 'x', 'Budget.xlsx', replaceOnce), /one row at a time/)
  await assert.rejects(replaceInSheet(bytes, 'nowhere', 'x', 'Budget.xlsx', replaceOnce), /not in Budget\.xlsx/)
  await assert.rejects(replaceInSheet(bytes, '→ 1650', '→ 1700', 'Budget.xlsx', replaceOnce), /B4 in Budget comes to what its formula, =SUM\(B2:B3\), works out: change the formula, or the cells it uses/)
  const doubled = await replaceInSheet(bytes, 'SUM(B2:B3) → 1650', 'SUM(B2:B3)*2 → 1650', 'Budget.xlsx', replaceOnce)
  assert.equal(await text(doubled), 'Sheet: Budget\nItem\tAmount\nRent\t1200\nFood\t450\nTotal\t=SUM(B2:B3)*2 → 3300', 'what it came to before left aside')
  const tested = await replaceInSheet(bytes, '=SUM(B2:B3) → 1650', '=IF(B2>1000,TODAY(),0)', 'Budget.xlsx', replaceOnce)
  assert.equal(await text(tested), 'Sheet: Budget\nItem\tAmount\nRent\t1200\nFood\t450\nTotal\t=IF(B2>1000,TODAY(),0)', 'one Jean can’t work out shows as itself')
  assert.equal(await text(await replaceInSheet(bytes, 'Total\t=SUM(B2:B3) → 1650', 'Total\t1650', 'Budget.xlsx', replaceOnce)), 'Sheet: Budget\nItem\tAmount\nRent\t1200\nFood\t450\nTotal\t1650', 'a value in its place')
  assert.equal(await text(await replaceInSheet(bytes, 'Total\t=SUM(B2:B3) → 1650', 'Total\t=SUM(B2:B3)', 'Budget.xlsx', replaceOnce)), await text(bytes), 'the same formula, without what it came to, changes nothing')
  // Back as it was.
  assert.equal(await text(await replaceInSheet(changed, 'Food\t500', 'Food\t450', 'Budget.xlsx', replaceOnce)), await text(bytes))
})

test('replaceInSheet: a date reads, and is written, as a date where its cell shows one; a prefixed workbook as any other (D229)', async () => {
  const bytes = await zipOf({
    'xl/workbook.xml': `<x:workbook xmlns:r="${RELS}"><x:sheets><x:sheet name="Plan" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/styles.xml': '<x:styleSheet><x:cellXfs count="2"><x:xf numFmtId="0"/><x:xf numFmtId="14" applyNumberFormat="1"/></x:cellXfs></x:styleSheet>',
    'xl/sharedStrings.xml': '<x:sst><x:si><x:t>Start</x:t></x:si></x:sst>',
    'xl/worksheets/sheet1.xml': '<x:worksheet><x:sheetData><x:row r="2"><x:c r="A2" t="s"><x:v>0</x:v></x:c><x:c r="B2" s="1"><x:v>46298</x:v></x:c><x:c r="C2" s="1"><x:f>B2+30</x:f><x:v>46328</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  })
  const text = async (/** @type {Uint8Array} */ data) => (await extractPages('Plan.xlsx', data)).join('\n')
  assert.equal(await text(bytes), 'Sheet: Plan\n\nStart\t2026-10-03\t=B2+30 → 2026-11-02')
  const changed = await replaceInSheet(bytes, 'Start\t2026-10-03', 'Start\t2026-11-01', 'Plan.xlsx', replaceOnce)
  assert.equal(await text(changed), 'Sheet: Plan\n\nStart\t2026-11-01\t=B2+30 → 2026-12-01')
  assert.ok((await partsOf(changed))['xl/worksheets/sheet1.xml'].includes('<x:c r="B2" s="1"><x:v>46327</x:v></x:c>'), 'a count of days, in its style')
})

// ─── Library ─────────────────────────────────────────────────────────────────

test('pages round-trip through their markers', () => {
  assert.deepEqual(splitPages(joinPages(['one', 'two\n\nlines'])), ['one', 'two\n\nlines'])
  assert.deepEqual(splitPages('no markers'), ['no markers'])
})

test('fileTitle is a file\'s name without its folders or its last extension', () => {
  assert.equal(fileTitle('Budget.xlsx'), 'Budget')
  assert.equal(fileTitle('reports/2026/Bakery plan.docx'), 'Bakery plan')
  assert.equal(fileTitle('archive.tar.gz'), 'archive.tar')
  assert.equal(fileTitle('README'), 'README')
  assert.equal(fileTitle('.env'), '.env')
  assert.equal(fileTitle('خطة.md'), 'خطة')
})

test('addFile stores the original, its text and metadata once, by content', async () => {
  const fs = memoryFS()
  const bytes = enc.encode('hello')
  const input = { projectDir: 'projects/p', name: 'Hello.TXT', mimeType: 'text/plain', bytes, pages: ['hello'], by: 'dev1', now: new Date('2026-10-02T10:00:00Z') }
  const link = await addFile(fs, input)
  assert.match(link.uri, /^files\/sha256-[0-9a-f]{64}\.txt$/)
  assert.deepEqual({ ...link, uri: '' }, { type: 'resource_link', uri: '', name: 'Hello.TXT', mimeType: 'text/plain', size: 5 })
  assert.equal(await fileText(fs, 'projects/p', link.uri), '[[page 1]]\nhello')
  assert.equal((await fileMeta(fs, 'projects/p', link.uri))?.author, 'dev1')
  const again = await addFile(fs, { ...input, name: 'copy.txt' })
  assert.equal(again.uri, link.uri)
  assert.equal((await walk(fs)).length, 3)
})

test('pagesThatFit keeps whole files that fit, else the first pages (at least one)', () => {
  const pages = ['a'.repeat(300), 'b'.repeat(300), 'c'.repeat(300)]
  assert.deepEqual(pagesThatFit(pages, 1000), [1, 3])
  assert.deepEqual(pagesThatFit(pages, 250), [1, 2])
  assert.deepEqual(pagesThatFit(pages, 1), [1, 1])
  assert.equal(estimateTokens('日本語'), 3)
})

test('documentPart shows the recorded pages and says how to read the rest', () => {
  const text = joinPages(['p1', 'p2', 'p3'])
  /** @type {import('../app/core/types.js').ResourceLink} */
  const link = { type: 'resource_link', uri: 'files/x.pdf', name: 'x.pdf' }
  assert.equal(documentPart(link, text).text, text)
  const part = documentPart({ ...link, _meta: { pages: [[1, 2]], of: 3 } }, text)
  assert.equal(part.text, '[[page 1]]\np1\n\n[[page 2]]\np2\n\n(Pages 1–2 of 3. Use read for the others.)')
  // The pages that match a message, for a small brain: several ranges, each page with its number.
  const five = joinPages(['p1', 'p2', 'p3', 'p4', 'p5'])
  assert.equal(documentPart({ ...link, _meta: { pages: [[1, 1], [3, 4]], of: 5 } }, five).text, '[[page 1]]\np1\n\n[[page 3]]\np3\n\n[[page 4]]\np4\n\n(Pages 1, 3–4 of 5. Use read for the others.)')
  assert.equal(documentPart({ ...link, uri: 'files/y.txt' }, joinPages(['only'])).text, 'only')
  assert.match(documentPart(link, null).text, /no longer available/)
})

test('a picture is shown to a brain that can see, and named to one that can’t', () => {
  /** @type {import('../app/core/types.js').ResourceLink} */
  const link = { type: 'resource_link', uri: 'files/s.png', name: 'Screen.png', mimeType: 'image/png', _meta: { source: 3 } }
  assert.ok(isPicture(link) && isPicture({ ...link, mimeType: 'image/jpeg' }))
  assert.ok(!isPicture({ ...link, mimeType: 'image/svg+xml' }) && !isPicture({ ...link, mimeType: undefined }))
  const picture = { mimeType: 'image/png', data: 'iVBORw0K' }
  assert.deepEqual(documentPart(link, joinPages(['']), [picture]), { name: 'Screen.png', source: 3, text: '(The picture follows.)', images: [picture] })
  assert.match(documentPart(link, joinPages([''])).text, /^\(A picture\. You cannot see pictures/)
  assert.match(documentPart(link, null, [picture]).text, /no longer available/)
})

test('a scan, a PDF whose pages have no text, is shown as pictures of its pages, the first ones of a long one (D479)', () => {
  /** @type {import('../app/core/types.js').ResourceLink} */
  const scan = { type: 'resource_link', uri: 'files/s.pdf', name: 'Invoice.pdf', mimeType: 'application/pdf' }
  const pages = [{ mimeType: 'image/jpeg', data: '/9j/1' }, { mimeType: 'image/jpeg', data: '/9j/2' }]
  assert.deepEqual(documentPart(scan, joinPages(['', ''])), { name: 'Invoice.pdf', text: '(A scan. You cannot see pictures: say so if the user asks about it.)' })
  assert.deepEqual(documentPart(scan, joinPages(['', '']), pages), { name: 'Invoice.pdf', text: '(A scan: pictures of its pages follow.)', images: pages })
  assert.equal(documentPart(scan, joinPages(Array(30).fill('')), pages).text, '(A scan: pictures of its first 2 pages of 30 follow.)')
  // A PDF with text is read as its text, a page with none among them too.
  assert.deepEqual(documentPart(scan, joinPages(['Total: 120 euros', '']), pages), { name: 'Invoice.pdf', text: '[[page 1]]\nTotal: 120 euros\n\n[[page 2]]\n' })
})

test('parsePages', () => {
  assert.deepEqual(parsePages(undefined, 9), [1, 9])
  assert.deepEqual(parsePages('3', 9), [3, 3])
  assert.deepEqual(parsePages('2-5', 9), [2, 5])
  assert.deepEqual(parsePages('4–', 9), [4, 9])
  assert.deepEqual(parsePages('7-99', 9), [7, 9])
  assert.deepEqual(parsePages(12, 9), [9, 9])
  assert.deepEqual(parsePages('nonsense', 9), [1, 9])
})

test('passages: a document cut for searching, never across a page, each knowing its page and what heads it', () => {
  // As Markdown, Word and Excel come out: headings marked, tables tab-separated.
  const pages = [
    `# Contracts\n## Contract C-4471 — Warehousing\n${'Either party may end this Agreement with notice. '.repeat(30)}\nThe notice period is sixty days.`,
    `Sheet: Ledger\nInvoice\tDate\tAmount\n${Array.from({ length: 80 }, (_, i) => `INV-${100 + i}\t2024-01-0${1 + (i % 9)}\t${i}.00`).join('\n')}`,
  ]
  const cut = passages(pages, 120)
  for (const p of cut) assert.ok(estimateTokens(pages[p.page - 1].slice(p.start, p.end)) <= 160, 'about the size asked, a line more at most')
  for (const p of cut.filter((p) => p.page === 2)) assert.ok(p.start === 0 || pages[1][p.start - 1] === '\n', 'cut where a line ends')
  assert.deepEqual([...new Set(cut.map((p) => p.page))], [1, 2])
  assert.equal(cut.filter((p) => p.page === 1).at(-1)?.head, 'Contracts › Contract C-4471 — Warehousing', 'the headings above it')
  const rows = cut.filter((p) => p.page === 2).slice(1)
  assert.ok(rows.length && rows.every((p) => p.head === 'Contracts › Contract C-4471 — Warehousing\nInvoice\tDate\tAmount'), 'and a table’s column names')
  // As a PDF comes out: no headings, a running header and page numbers on every page.
  const pdf = ['Compendium\n1 / 3\nContract C-4471 — Warehousing\n' + 'The notice period is sixty days.\n'.repeat(20), 'Compendium\n2 / 3\nIncident report IR-5003 — Lyon site\n' + 'A forklift hose broke.\n'.repeat(20), 'Compendium\n3 / 3\nEnd.']
  const heads = passages(pdf, 60).map((p) => `${p.page}:${p.head}`)
  assert.ok(heads.includes('1:Contract C-4471 — Warehousing') && heads.includes('2:Incident report IR-5003 — Lyon site'), 'its page’s first line that isn’t on every page')
  // A page of a long table heads nothing with its first row.
  const ledger = ['Ledger\n1 / 3\nINV-221000 2025-08-08 Mirabel Motors 10,543.65 Disputed\n' + 'INV-221003 2025-08-09 Brellin Paper 1,234.50 Paid\n'.repeat(30), 'Ledger\n2 / 3\nx', 'Ledger\n3 / 3\ny']
  assert.deepEqual(passages(ledger, 60).filter((p) => p.page === 1).map((p) => p.head), passages(ledger, 60).filter((p) => p.page === 1).map(() => ''))
  // Headings start passages and head them by their path: the levels above a heading, all of them below one.
  const amended = ['# Amendments\n' + Array.from({ length: 12 }, (_, i) => `## Amendment 1 to contract C-${1000 + i}\nAgreed on ${i + 1} March 2021: the notice period for termination is changed to ${30 + i} days. All other terms remain unchanged.`).join('\n')]
  for (const p of passages(amended, 60)) {
    const text = amended[0].slice(p.start, p.end)
    const code = /C-1\d{3}/.exec(text)?.[0]
    assert.ok(code && (text.startsWith('## ') || text.startsWith('# ')), 'a heading starts it, with its code')
    assert.ok(p.head === '' || p.head === 'Amendments', p.head)
  }
  const nested = passages(['# Contracts\n## Contract C-4471 — Warehousing\nParties.\n### Term and termination\n' + 'The notice period is sixty days. '.repeat(20)], 40)
  // Short headings stay together (a heading starts a passage once the one before is half full); the text under them is headed by all three.
  assert.deepEqual([...new Set(nested.map((p) => p.head))], ['', 'Contracts › Contract C-4471 — Warehousing › Term and termination'])
  // A line longer than a passage is cut too: minified data, a table without line ends.
  assert.ok(passages(['x'.repeat(5000)], 100).length > 3)
})

test('preselect: for a brain too small for a file, the pages that match the message, page 1 first, within the budget', () => {
  const pages = Array.from({ length: 40 }, (_, i) => `Page ${i + 1}. ${'Boilerplate about warehousing services and storage. '.repeat(20)}${i === 26 ? 'Contract C-4471 sets a notice period of sixty days.' : ''}${i === 31 ? 'Amendment to contract C-4471: ninety days.' : ''}`)
  const budget = estimateTokens(pages[0]) * 3.5
  assert.deepEqual(preselect(pages, 'What notice period applies to contract C-4471?', budget), [[1, 1], [27, 27], [32, 32]])
  assert.deepEqual(preselect(pages, 'Summarise this, please.', budget), [[1, 3]], 'nothing stands out: the first pages')
  assert.deepEqual(preselect(pages.slice(0, 2), 'C-4471', budget * 10), [[1, 2]], 'all of it when it fits')
})

test('every: each place a phrase is, in order, case, accents and line breaks aside, never inside a longer code', () => {
  const pages = ['Contract C-4471 starts.\nSee contract\nc-4471 again, not C-44710.', 'Nothing here.', 'Le contrat C-4471 est résilié.']
  assert.deepEqual(every(pages, 'contract C-4471'), [{ page: 1, at: 0, length: 15 }, { page: 1, at: 28, length: 15 }])
  assert.deepEqual(every(pages, 'C-4471').map((place) => place.page), [1, 1, 3])
  assert.deepEqual(every(pages, 'RESILIE'), [{ page: 3, at: 22, length: 7 }])
  assert.deepEqual(every(pages, 'C-4472'), [])
  assert.deepEqual(every(['解約予告期間は九十日'], '予告期間'), [{ page: 1, at: 2, length: 4 }])
  assert.deepEqual(every(['l’avance — payée'], "l'avance - payee").map((place) => place.length), [16], 'whatever its apostrophes and dashes')
})

test('anchor: where a citation’s mark points, the words as the file writes them, in any quotation marks (D481)', () => {
  const pages = ['# Bail\nLe loyer est payable le 5 de chaque mois, à l’avance.\nLe dépôt de garantie est de 800 €.', 'Article 4 — Résiliation\nLe locataire peut résilier le bail\nà tout moment, avec un préavis de trois mois.', 'إيجار الشقة شهري', '家賃は毎月5日までに支払う。']
  assert.deepEqual(anchor(pages, ': "le loyer est payable le 5"'), { page: 1, words: 'Le loyer est payable le 5' })
  assert.deepEqual(anchor(pages, ": « Le loyer est payable le 5 de chaque mois, à l'avance. »"), { page: 1, words: 'Le loyer est payable le 5 de chaque mois, à l’avance' }, 'its last stop aside')
  assert.deepEqual(anchor(pages, ', p. 2: “le locataire peut résilier … trois mois”'), { page: 2, words: 'Le locataire peut résilier le bail\nà tout moment, avec un préavis de trois mois' }, 'from its start to its end, across a line')
  assert.deepEqual(anchor(pages, ': "Article 4 - Résiliation"'), { page: 2, words: 'Article 4 — Résiliation' })
  assert.deepEqual(anchor(pages, ': 「家賃は毎月5日」'), { page: 4, words: '家賃は毎月5日' })
  assert.deepEqual(anchor(pages, ': "إيجار الشقة"'), { page: 3, words: 'إيجار الشقة' })
  assert.equal(anchor(pages, ': "un dépôt de 900 €"'), null, 'words the file doesn’t hold')
  assert.equal(anchor(pages, ': "le locataire … six mois"'), null)
  assert.deepEqual(anchor(pages, ', p. 3'), { page: 3 })
  assert.deepEqual(anchor(pages, ': 10,20,30,40'), { page: undefined, area: [10, 20, 30, 40] }, 'an area, in percent')
  assert.deepEqual(anchor(pages, ', p. 2: 10%, 20%, 30.5%, 40%'), { page: 2, area: [10, 20, 30.5, 40] })
  // The same words on several pages: the page its mark names, else the first.
  assert.deepEqual(anchor(['le bail', 'le bail'], ', p. 2: "le bail"'), { page: 2, words: 'le bail' })
  assert.deepEqual(anchor(['le bail', 'le bail'], ': "le bail"'), { page: 1, words: 'le bail' })
})

test('the search tool finds passages across files, best first, with their file, page and source; or every place, counted', async () => {
  const fs = memoryFS()
  const contracts = await addFile(fs, { projectDir: 'p', name: 'Contracts.pdf', bytes: enc.encode('%PDF-1'), pages: ['## Contract C-4471 — Warehousing\nThe notice period is sixty days.', '## Contract C-4417 — Transport\nThe notice period is ninety days.', '## Amendment 1 to contract C-4471\nThe notice period is changed to 90 days.'], by: 'd' })
  const ledger = await addFile(fs, { projectDir: 'p', name: 'Ledger.xlsx', bytes: enc.encode('PK-2'), pages: ['Sheet: Ledger\nInvoice\tCustomer\tAmount\nINV-1\tBrellin Foods\t10.00\nINV-2\tOstmark Retail\t20.00\nINV-3\tBrellin Foods\t5.50'], by: 'd' })
  const linked = { ...contracts, _meta: { source: 4 } }
  const tool = searchTool({ fs, projectDir: () => 'p', files: () => [linked, ledger], maxTokens: 2000 })
  /** @type {any[]} */
  const cited = []
  const ctx = { cite: (/** @type {any[]} */ sources) => sources.map((s) => (cited.push(s), 7)) }
  const out = await tool.run({ query: 'notice period contract C-4471' }, ctx)
  assert.match(out, /^Source \[4\]: Contracts\.pdf, page 1\n## Contract C-4471 — Warehousing\nThe notice period is sixty days\./m)
  assert.ok(out.indexOf('page 3') < out.indexOf('page 2') || !out.includes('page 2'), 'the look-alike last, if at all')
  const all = await tool.run({ query: 'Brellin Foods', every: true }, ctx)
  assert.match(all, /^2 places in 1 file:/)
  assert.match(all, /Source \[7\]: Ledger\.xlsx, page 1\n.*INV-1\tBrellin Foods\t10\.00\n.*INV-3\tBrellin Foods\t5\.50/s)
  assert.deepEqual(cited, [{ title: 'Ledger.xlsx', url: ledger.uri }], 'a file not shared in the task gets its number from the turn')
  assert.match(await tool.run({ query: 'C-4471', file: 'ledger.xlsx' }, ctx), /^Nothing in Ledger\.xlsx matches "C-4471"\./)
  assert.match(await tool.run({ query: 'zebra' }, ctx), /^Nothing in the files matches "zebra"\./)
  assert.equal(indexOf(['a b', 'c']).passages.length, 2)
  // A page that starts with its own heading isn't headed by the one before.
  assert.deepEqual(indexOf(['## Contract C-4471\nText.', '## Contract C-4417\nMore.']).passages.map((p) => p.head), ['', ''])
})

test('a file\'s index is kept in .cache/words/ by its content: the next search reads it there, and one made by other code is made again', async () => {
  const pages = ['## Contract C-4471 — Warehousing\nThe notice period is sixty days.\nCustomer\tAmount\nBrellin\t10', '## Amendment\nNinety days, from 1 May.']
  const index = indexOf(pages)
  const bytes = pack(index)
  assert.deepEqual(unpack(bytes), index)
  bytes[14] = 0x30 // {"format":0
  assert.equal(unpack(bytes), null, 'another format')
  const fs = memoryFS()
  const notes = await addFile(fs, { projectDir: 'p', name: 'Notes.txt', bytes: enc.encode('n'), pages, by: 'd' })
  const kept = `.cache/words/${String(notes.uri.split('/').pop()).replace(/\.[^.]*$/, '')}.idx`
  assert.match(await searchTool({ fs, projectDir: () => 'p', files: () => [notes] }).run({ query: 'notice C-4471' }, {}), /sixty days/)
  assert.deepEqual(unpack(/** @type {Uint8Array} */ (await fs.readBytes(kept))), index, 'kept once made')
  // What is kept is what is searched: an index of other words, read by a search in another session.
  await fs.writeBytes(kept, pack(indexOf(['zebra', 'okapi'])))
  assert.match(await searchTool({ fs, projectDir: () => 'p', files: () => [notes] }).run({ query: 'zebra' }, {}), /^Source \[1\]: Notes\.txt, page 1\n/)
  await fs.writeBytes(kept, enc.encode('not an index'))
  assert.match(await searchTool({ fs, projectDir: () => 'p', files: () => [notes] }).run({ query: 'ninety' }, {}), /Ninety days/)
  assert.deepEqual(unpack(/** @type {Uint8Array} */ (await fs.readBytes(kept))), index, 'made again')
  // A file no longer there has no index kept for it: the same content may come back.
  assert.equal(await indexed(fs, 'p', 'files/gone.txt'), null)
  assert.equal(await fs.readBytes('.cache/words/gone.idx'), null)
})

test('with meaning search on, the search tool adds what it finds to what words find, by their ranks; off, it says it may help', async () => {
  const fs = memoryFS()
  const notes = await addFile(fs, { projectDir: 'p', name: 'Notes.txt', bytes: enc.encode('n'), pages: ['Revenue grew 12% in Q3.', 'The earnings call is on Monday.'], by: 'd' })
  /** @type {string[]} */
  const asked = []
  // Meaning puts page 1's passage first for "earnings", which words find on page 2 only.
  const meaning = async (/** @type {string} */ query) => (asked.push(query), [{ doc: 0, passage: 0 }, { doc: 0, passage: 1 }])
  const out = await searchTool({ fs, projectDir: () => 'p', files: () => [notes], meaning }).run({ query: 'earnings' }, {})
  assert.deepEqual(asked, ['earnings'])
  assert.ok(out.includes('Revenue grew 12%') && out.includes('earnings call'), 'both, fused')
  const off = searchTool({ fs, projectDir: () => 'p', files: () => [notes], unfound: () => ' Offer meaning.' })
  assert.match(await off.run({ query: 'income' }, {}), /^Nothing in the files matches "income"\. Offer meaning\.$/)
  assert.doesNotMatch(await off.run({ query: 'income', every: true }, {}), /Offer meaning/, 'every place of a phrase is words alone')
})

test('the read tool finds files by name and cuts long reads', async () => {
  const fs = memoryFS()
  const pages = Array.from({ length: 5 }, (_, i) => `Page ${i + 1} `.repeat(400))
  const link = await addFile(fs, { projectDir: 'p', name: 'Big.pdf', bytes: enc.encode('%PDF'), pages, by: 'd' })
  const tool = readTool({ fs, projectDir: () => 'p', files: () => [link], maxTokens: 1200 })
  assert.deepEqual(tool.locations?.({ file: 'big.pdf' }), [{ path: link.uri }])
  const out = await tool.run({ file: 'big.pdf', pages: '2-5' }, {})
  assert.match(out, /^Big\.pdf, pages 2–2 of 5\. Pages 3–5 are not shown\./)
  assert.ok(out.includes('[[page 2]]') && !out.includes('[[page 3]]'))
  await assert.rejects(tool.run({ file: 'other.pdf' }, {}), /No file named "other\.pdf"\. Files: Big\.pdf\./)
  const shot = await addFile(fs, { projectDir: 'p', name: 'Screen.png', mimeType: 'image/png', bytes: enc.encode('PNG'), pages: [''], by: 'd' })
  await assert.rejects(readTool({ fs, projectDir: () => 'p', files: () => [shot] }).run({ file: 'screen.png' }, {}), /"Screen\.png" is a picture or a scan, with the message/)
  const scan = await addFile(fs, { projectDir: 'p', name: 'Scan.pdf', mimeType: 'application/pdf', bytes: enc.encode('%PDF-scan'), pages: ['', ''], by: 'd' })
  await assert.rejects(readTool({ fs, projectDir: () => 'p', files: () => [scan] }).run({ file: 'scan.pdf' }, {}), /"Scan\.pdf" is a picture or a scan/)
})

test('search and read reach what isn\'t a file by its words as they are now, a document or a collection, after the files, which meaning alone reads', async () => {
  const fs = memoryFS()
  const notes = await addFile(fs, { projectDir: 'p', name: 'Notes.txt', bytes: enc.encode('n'), pages: ['Robert called on Monday.'], by: 'd' })
  const people = { type: /** @type {const} */ ('resource_link'), uri: 'collections/01K85Z1T00000000000000000B-robert', name: 'Les 5 Robert.xlsx' }
  const kept = new Map([[people.uri, 'Nom, Structure\nNom: Robert Badinter; Structure: Enia']])
  const words = (/** @type {string} */ uri) => kept.get(uri)
  /** @type {number[]} */
  const read = []
  const meaning = async (/** @type {string} */ query, /** @type {any[]} */ links) => (read.push(links.length), null)
  const tool = searchTool({ fs, projectDir: () => 'p', files: () => [notes, people], words, meaning })
  const out = await tool.run({ query: 'Robert' }, {})
  assert.match(out, /Source \[2\]: Les 5 Robert\.xlsx, page 1\nNom, Structure\nNom: Robert Badinter; Structure: Enia/)
  assert.deepEqual(read, [1], 'meaning reads the files alone')
  assert.match(await tool.run({ query: 'Enia', file: people.uri }, {}), /^Source \[1\]: Les 5 Robert\.xlsx/, 'one by its place')
  kept.set(people.uri, 'Nom, Structure\nNom: Robert Doisneau; Structure: Tandem')
  assert.match(await tool.run({ query: 'Tandem' }, {}), /Robert Doisneau/, 'as it is now')
  assert.match(await readTool({ fs, projectDir: () => 'p', files: () => [notes, people], words }).run({ file: people.uri }, {}), /^Les 5 Robert\.xlsx, pages 1–1 of 1\.\n\n\[\[page 1\]\]\nNom, Structure\nNom: Robert Doisneau/)
})

test("the read tool reads the files of the conversation that asked, by its run's signal, on screen or not", async () => {
  const fs = memoryFS()
  const here = await addFile(fs, { projectDir: 'p', name: 'Here.txt', bytes: enc.encode('here'), pages: ['On screen.'], by: 'd' })
  const away = await addFile(fs, { projectDir: 'p', name: 'Away.txt', bytes: enc.encode('away'), pages: ['Out of sight.'], by: 'd' })
  const run = new AbortController()
  const tool = readTool({ fs, projectDir: () => 'p', files: (signal) => (signal === run.signal ? [away] : [here]) })
  assert.match(await tool.run({ file: 'away.txt' }, { signal: run.signal }), /Out of sight\./)
  await assert.rejects(tool.run({ file: 'away.txt' }, {}), /No file named "away\.txt"\. Files: Here\.txt\./)
})

// ─── Backup ──────────────────────────────────────────────────────────────────

const HOME = (/** @type {string} */ id) => `---\nformat: 1\ndefault: true\nname: Home\n---\n${id}`

test('backups leave secrets, caches and temporary files out', async () => {
  assert.ok(isBackedUp('settings.json') && isBackedUp('projects/a/files/x.pdf'))
  assert.ok(!isBackedUp('.secrets/keys.json') && !isBackedUp('.cache/index') && !isBackedUp('a.md.tmp'))
  const fs = memoryFS({ 'settings.json': '{}', '.secrets/keys.json': 'secret', 'projects/A/project.md': HOME('A'), 'projects/A/files/x.bin': new Uint8Array([0, 255]) })
  const { bytes, files } = await exportBackup(fs, { by: 'dev', now: new Date('2026-10-02T10:00:00Z') })
  assert.equal(files, 3)
  const names = readZip(bytes).map((e) => e.name)
  assert.deepEqual(names, ['backup.json', 'projects/A/files/x.bin', 'projects/A/project.md', 'settings.json'])
  assert.ok(!dec.decode(bytes).includes('secret'))
})

test('importing adds what is missing, grows conversations and keeps local files', async () => {
  const source = memoryFS({
    'settings.json': '{"from":"backup"}',
    'projects/A/project.md': HOME('A'),
    'projects/A/conversations/1.jsonl': 'header\nline1\nline2\n',
    'projects/A/files/x.bin': new Uint8Array([1, 2, 3]),
  })
  const { bytes } = await exportBackup(source, { by: 'dev' })
  const target = memoryFS({
    'settings.json': '{"from":"device"}',
    'projects/B/project.md': HOME('B'), // the empty default project of a fresh device
    'projects/A/conversations/1.jsonl': 'header\nline1\n',
  })
  const result = await importBackup(target, bytes)
  assert.deepEqual(result, { added: 2, updated: 2, kept: 0 })
  assert.equal(JSON.parse(await target.read('settings.json') ?? '').from, 'backup')
  assert.equal(await target.read('projects/A/conversations/1.jsonl'), 'header\nline1\nline2\n')
  assert.deepEqual(await target.readBytes('projects/A/files/x.bin'), new Uint8Array([1, 2, 3]))
  assert.equal(await target.exists('projects/B'), false, 'the empty local default project is gone')
})

test('a restored backup brings its brains, connections and choices, on a profile with settings and on a fresh one, and the device keeps its own', async () => {
  const brain = { id: 'B1', provider: 'anthropic', api: 'anthropic', baseURL: 'https://api.anthropic.com', model: 'claude' }
  const { bytes } = await exportBackup(memoryFS({
    '.secrets/keys.json': '{"B1":"sk-old"}',
    'settings.json': JSON.stringify({
      format: 1, locale: 'fr', brains: [brain], activeBrain: 'B1', rules: { send: 'ask' }, unlocked: ['backup', 'projects', 'reflexes'], offers: { sync: '2026-11-01' }, auto: false, cloud: false,
      connections: [{ id: 'C1', name: 'Notion', url: 'https://mcp.notion.com/mcp', auth: 'oauth' }],
      voice: 'Thomas', dock: { width: 0.5 }, look: { id: 'paper' }, notifications: false, backedUp: '2026-11-01T09:00:00Z', dictated: 9, restored: true,
    }),
  }), { by: 'old' })
  // A device with settings of its own: its voice, its width, a brain set up here whose key is here, and no reflexes in its catalogue (D660).
  const local = { id: 'D1', provider: 'device', api: 'device', baseURL: '', model: 'gemma' }
  const device = memoryFS({
    '.secrets/keys.json': '{}',
    'settings.json': JSON.stringify({ format: 1, locale: null, brains: [local], activeBrain: 'D1', rules: {}, voice: 'Amélie', unlocked: ['first'], offers: {}, auto: true, cloud: true, dock: { width: 0.3 } }),
  })
  assert.deepEqual(await importBackup(device, bytes, ['backup', 'projects']), { added: 0, updated: 1, kept: 0 })
  const settings = JSON.parse(await device.read('settings.json') ?? '')
  assert.deepEqual(settings.brains, [brain, local], 'the backup’s brains, and the one only this device has')
  assert.deepEqual(settings.connections.map((/** @type {{ id: string }} */ c) => c.id), ['C1'])
  assert.deepEqual([settings.activeBrain, settings.locale, settings.auto, settings.rules, settings.offers], ['B1', 'fr', false, { send: 'ask' }, { sync: '2026-11-01' }])
  assert.deepEqual(settings.unlocked, ['backup', 'projects', 'first'], 'but what this device can’t run')
  // What stays on one device, as pairing has it (STAYS): its own, or none where it had none.
  assert.deepEqual([settings.voice, settings.dock, settings.cloud, settings.look, settings.notifications, settings.backedUp, settings.dictated, settings.restored],
    ['Amélie', { width: 0.3 }, true, undefined, undefined, undefined, undefined, undefined])
  assert.equal(await device.read('.secrets/keys.json'), '{}', 'keys never travel')
  // A profile with no settings yet takes the backup's over the defaults, without the other device's own.
  const fresh = memoryFS()
  assert.deepEqual(await importBackup(fresh, bytes, ['reflexes']), { added: 1, updated: 0, kept: 0 })
  const taken = JSON.parse(await fresh.read('settings.json') ?? '')
  assert.deepEqual([taken.format, taken.brains, taken.activeBrain, taken.unlocked, taken.voice, taken.cloud, taken.dock, taken.backedUp, taken.restored],
    [1, [brain], 'B1', ['backup', 'projects', 'reflexes'], null, true, undefined, undefined, undefined])
})

test('importing never shortens a conversation that diverged, and rejects non-backups', async () => {
  const { bytes } = await exportBackup(memoryFS({ 'c.jsonl': 'a\nb\nc\n' }), { by: 'd' })
  const target = memoryFS({ 'c.jsonl': 'a\nX\n' })
  assert.deepEqual(await importBackup(target, bytes), { added: 0, updated: 0, kept: 1 })
  assert.equal(await target.read('c.jsonl'), 'a\nX\n')
  await assert.rejects(importBackup(target, await zipOf({ 'x.txt': 'x' })), /not a backup/)
})

test('weigh totals the files by kind: tasks, files, workspaces, and the rest', async () => {
  const fs = memoryFS({
    'settings.json': '{}', 'memory.md': 'abc', '.cache/search.json': '12345', '.secrets/keys': 'k',
    'projects/01-home/project.md': 'xy', 'projects/01-home/conversations/01.jsonl': 'abcdef', 'projects/01-home/files/sha256-a.pdf': new Uint8Array(10),
    'projects/02-work/conversations/02.jsonl': 'été', 'projects/02-work/workspace/site/index.html': '<p>', 'projects/02-work/skills/x/SKILL.md': 'z',
  })
  assert.deepEqual(await weigh(fs), { conversations: 6 + 5, files: 10, workspace: 3, rest: 2 + 3 + 5 + 1 + 2 + 1 })
  assert.deepEqual(await weigh(memoryFS()), { conversations: 0, files: 0, workspace: 0, rest: 0 })
})

// ─── The files fewer people share, and a document started from a file ────────

test('a Word document\'s lists: an item under its sign, four spaces a level, numbered where its numbering says so', () => {
  const numbering = '<w:numbering><w:abstractNum w:abstractNumId="0" w15:restartNumberingAfterBreak="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>'
    + '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="lowerRoman"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2" w16cid:durableId="7"><w:abstractNumId w:val="1"/></w:num></w:numbering>'
  const item = (/** @type {string} */ text, /** @type {number} */ id, /** @type {number} */ level, style = 'ListParagraph') => `<w:p><w:pPr><w:pStyle w:val="${style}"/><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`
  const xml = `<w:body>${item('Apples', 1, 0)}${item('Green ones', 1, 1)}${item('First', 2, 0)}${item('Left out of its list', 0, 0)}${item('A numbered heading', 2, 0, 'Heading2')}${item('', 1, 0)}<w:p><w:r><w:t>Plain</w:t></w:r></w:p></w:body>`
  assert.deepEqual(docx(xml, numbered(numbering)), ['- Apples\n    1. Green ones\n1. First\nLeft out of its list\n## A numbered heading\n\nPlain'])
  // Without its numbering, every item is a bullet's; and none has a sign in what a brain reads of a file, as before.
  assert.deepEqual(docx(xml, new Map()), ['- Apples\n    - Green ones\n- First\nLeft out of its list\n## A numbered heading\n\nPlain'])
  assert.deepEqual(docx(xml), ['Apples\nGreen ones\nFirst\nLeft out of its list\n## A numbered heading\n\nPlain'])
})

test('an OpenDocument text: headings by their level, lists by their style, a table\'s rows, its spaces, and nothing of what was deleted', async () => {
  const content = `<office:document-content><office:automatic-styles><text:list-style style:name="L1"><text:list-level-style-number text:level="1"/></text:list-style><text:list-style style:name="L2"><text:list-level-style-bullet text:level="1"/></text:list-style></office:automatic-styles><office:body><office:text>
    <text:tracked-changes><text:changed-region><text:deletion><text:p>Deleted long ago</text:p></text:deletion></text:changed-region></text:tracked-changes>
    <text:h text:outline-level="1">Report</text:h><text:h text:outline-level="2">Part <text:span>one</text:span></text:h>
    <text:p>Fish &amp; chips,<text:s text:c="2"/>twice<text:tab/>now<text:line-break/>and then</text:p><text:p/>
    <text:list text:style-name="L2"><text:list-item><text:p>Apples</text:p><text:list><text:list-item><text:p>Green</text:p></text:list-item></text:list></text:list-item></text:list>
    <text:list text:style-name="L1"><text:list-item><text:p>First</text:p></text:list-item><text:list-item><text:p>Second</text:p></text:list-item></text:list>
    <table:table><table:table-row><table:table-cell><text:p>Day</text:p></table:table-cell><table:table-cell><text:p>Meal</text:p><text:p>or two</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>A|B</text:p></table:table-cell><table:table-cell/></table:table-row></table:table>
    <text:p>A frame's words<draw:frame><draw:text-box><text:p> inside</text:p></draw:text-box></draw:frame> stay with theirs.</text:p>
  </office:text></office:body></office:document-content>`
  const lines = ['# Report', '## Part one', 'Fish & chips,  twice\tnow\nand then', '', '- Apples', '    - Green', '1. First', '1. Second', '| Day | Meal or two |', '| A\\|B |  |', "A frame's words inside stay with theirs."]
  assert.deepEqual(odt(content), lines)
  // A list's style named in the file's styles, as one from Word has it.
  assert.deepEqual(odt('<office:body><text:list text:style-name="WWNum1"><text:list-item><text:p>One</text:p></text:list-item></text:list></office:body>', '<text:list-style style:name="WWNum1"><text:list-level-style-number text:level="1"/></text:list-style>'), ['1. One'])
  assert.ok(extractable('Report.ODT') && extractable('old.doc') && extractable('note.rtf'))
  assert.deepEqual(await extractPages('Report.odt', await zipOf({ mimetype: 'application/vnd.oasis.opendocument.text', 'content.xml': content })), [lines.join('\n')])
})

test('Rich Text, as Word writes it and as a Mac does: headings, each letter however it is written, lists, a table, and nothing of what isn\'t the text', async () => {
  const word = String.raw`{\rtf1\ansi\ansicpg1251\deff0{\fonttbl{\f0\fswiss Arial;}}{\colortbl;\red0\green0\blue0;}{\stylesheet{\s1\outlinelevel0 heading 1;}}{\info{\title Hidden}}{\*\generator Riched20;}
\pard\plain\s1\outlinelevel0\f0\fs32 Report\par
\pard\plain\f0\fs22 Caf\u233\'3f, na\u239?ve \'ef\'f0\'e8\'e2\'e5\'f2 \{braces\} \\ and a tab\tab here \emdash  done\par
{\listtext\pard\plain\f0 \'b7\tab}Apples\par
{\listtext\pard\plain 1.\tab}First\par
\pard\plain {\field{\*\fldinst{HYPERLINK "https://example.org/"}}{\fldrslt a link}} and \uc2\u26085\'93\'fa\uc1  text{\pict\wmetafile8 0102030405}{\header On every page\par}\par
\trowd\cellx3000\cellx6000\pard\intbl Day\cell Meal\par or two\cell\row\trowd\cellx3000\cellx6000\pard\intbl A|B\cell\cell\row
\pard Last one}`
  assert.deepEqual(rtf(word), ['# Report', 'Café, naïve привет {braces} \\ and a tab\there — done', '- Apples', '1. First', 'a link and 日 text', '| Day | Meal or two |', '| A\\|B |  |', 'Last one'])
  const mac = '{\\rtf1\\ansi\\ansicpg1252\\cocoartf2908{\\fonttbl\\f0\\froman Times-Roman;}\\pard\\f0\\fs24 \\\'c9t\\\'e9, c\\\'9cur\\\n{\\listtext\t\\uc0\\u8226 \t}\\uc0\\u26085 \\u26412 \\\nLast}'
  assert.deepEqual(rtf(mac), ['Été, cœur', '- 日本', 'Last'])
  // A code page no browser reads is read as Western Europe's.
  assert.deepEqual(rtf(String.raw`{\rtf1\ansicpg99999 caf\'e9}`), ['café'])
  assert.deepEqual(await extractPages('note.rtf', enc.encode(mac)), ['Été, cœur\n- 日本\nLast'])
  // Older programs save Rich Text under Word's name; and a Word document of today's kind may be renamed.
  assert.deepEqual(await extractPages('old.DOC', enc.encode(mac)), ['Été, cœur\n- 日本\nLast'])
  assert.deepEqual(await extractPages('renamed.doc', (await makeFile('Plan.docx', '# Plan\n\nIts text.\n')).bytes), ['# Plan\nIts text.'])
})

test('a Word 97–2003 document: its text out of its pieces, in one byte a letter or two, a table\'s rows; none from a file that isn\'t one', async () => {
  const bytes = new Uint8Array(await readFile(new URL('fixtures/older.doc', import.meta.url)))
  const lines = ['Plan for the week', 'A first paragraph, with accents: été, cœur — and a link.', '\t•\tApples', '\t•\t日本語のテキスト', 'Arabic: مرحبا بالعالم. Euro €.', '| Day | Meal |', '| Monday | Soup |', '| Tuesday | Rice \\| curry |', 'Last paragraph.']
  assert.deepEqual(doc(bytes).filter(Boolean), lines)
  assert.deepEqual(await extractPages('older.doc', bytes), [lines.join('\n')])
  await assert.rejects(extractPages('empty.doc', new Uint8Array(2048)))
  await assert.rejects(extractPages('cut.doc', bytes.subarray(0, 1024)))
  // Locked with a password: its text is there, but not to be read.
  const locked = bytes.slice(), at = bytes.findIndex((_, i) => bytes[i] === 0xec && bytes[i + 1] === 0xa5 && i % 512 === 0)
  locked[at + 11] |= 1
  assert.throws(() => doc(locked))
  // As a document's start: each line a paragraph, the bullets a Mac wrote out a list's, the table under its first row.
  assert.equal(await asMarkdown('older.doc', bytes),
    'Plan for the week\n\nA first paragraph, with accents: été, cœur — and a link.\n\n- Apples\n- 日本語のテキスト\n\nArabic: مرحبا بالعالم. Euro €.\n\n| Day | Meal |\n| --- | --- |\n| Monday | Soup |\n| Tuesday | Rice \\| curry |\n\nLast paragraph.\n')
})

test('a document started from a file: a paragraph a block, a table under a rule, a PDF\'s lines joined and its pages\' heads left out, a name for a text with no title', async () => {
  assert.equal(blocks('# Title\nOne\n\n   indented\n| a | b\\|c |\n| d | e |\nTwo\n- item\n    1. deep\n•\tbullet'),
    '# Title\n\nOne\n\nindented\n\n| a | b\\|c |\n| --- | --- |\n| d | e |\n\nTwo\n\n- item\n    1. deep\n- bullet\n')
  assert.equal(blocks('\n \n'), '')
  const long = 'This line runs to the right edge of its page and so goes on with the'
  assert.equal(prose([`Company report\n# Title\n${long}\nnext one, which ends early.\n1 / 3`, `Company report\n${long}\n• a short bullet\n${long}\n1. a numbered line\n2 / 3`, 'Company report\nThe end.\n3 / 3']),
    `# Title\n\n${long} next one, which ends early.\n\n${long}\n\n- a short bullet\n\n${long}\n\n1. a numbered line\n\nThe end.\n`)
  // Two pages say too little about what repeats.
  assert.equal(prose([`Company report\n${long}\nend.\n1 / 2`, 'Company report\nA second.\n2 / 2']), `Company report\n\n${long} end.\n\n1 / 2\n\nCompany report\n\nA second.\n\n2 / 2\n`)
  assert.equal(prose(['', '  ']), '')
  // Japanese lines go on with no space between them.
  assert.equal(prose(['委員会は火曜日に会合を開き、新しい倉庫の提案を検討した。\n費用について長い議論の末、春に工事を始めることで合意した。\n以上。']), '委員会は火曜日に会合を開き、新しい倉庫の提案を検討した。費用について長い議論の末、春に工事を始めることで合意した。以上。\n')

  assert.equal(await asMarkdown('plan.md', enc.encode('---\nname: plan\n---\nMonday: soup\n\n- Tuesday: rice\n')), 'Monday: soup\n\n- Tuesday: rice\n')
  assert.equal(await asMarkdown('Meal plan.final.txt', enc.encode('Monday: soup\n'), true), '# Meal plan.final\n\nMonday: soup\n')
  assert.equal(await asMarkdown('plan.md', enc.encode('# Dinner\n\nSoup\n'), true), '# Dinner\n\nSoup\n')
  assert.equal(await asMarkdown('empty.txt', enc.encode(' \n'), true), ' \n')
  assert.equal(await asMarkdown('photo.png', new Uint8Array(4)), null)
  // What Jean makes as a Word document comes back as the document it was.
  const made = '# Plan\n\nA paragraph of the plan.\n\n- One\n- Two\n\n1. First\n2. Second\n\n| Day | Meal |\n| --- | --- |\n| Monday | Soup |\n'
  assert.equal(await asMarkdown('Plan.docx', (await makeFile('Plan.docx', made)).bytes), made.replace('2. Second', '1. Second'))
})
