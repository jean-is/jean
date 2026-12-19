// SPDX-License-Identifier: MIT
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readZip } from '../app/core/zip.js'
import { extractPages } from '../app/caps/files/extract.js'
import { bare, csvRows, fileName, makeFile, paperFor, replaceOnce, sheetsIn, timeline } from '../app/caps/made/formats.js'
import { BRAND } from '../app/brand.js'

const dec = new TextDecoder()
const DATE = new Date(2026, 9, 3, 12, 0, 0)

/** The parts of an Office file, by path. @param {Uint8Array} bytes */
async function parts(bytes) {
  return Object.fromEntries(await Promise.all(readZip(bytes).map(async (entry) => [entry.name, dec.decode(await entry.read())])))
}

/** A workbook's cell's style, as its styles list it. @param {Record<string, string>} files @param {string} ref @param {number} [sheet] */
const xfOf = (files, ref, sheet = 1) => files['xl/styles.xml'].split('<cellXfs')[1].match(/<xf [^>]*?(?:\/>|>.*?<\/xf>)/g)?.[Number(new RegExp(`<c r="${ref}"(?: t="s")? s="(\\d+)"`).exec(files[`xl/worksheets/sheet${sheet}.xml`])?.[1] ?? 0)] ?? ''

/**
 * How a workbook's cell looks: its number format, bold or not, its words' colour and face, its fill and its lines.
 * @param {Record<string, string>} files @param {string} ref @param {number} [sheet]
 */
function looks(files, ref, sheet = 1) {
  const styles = files['xl/styles.xml'], all = (/** @type {string} */ tag) => styles.match(new RegExp(`<${tag}[ >].*?</${tag}>`, 'g')) ?? []
  const xf = xfOf(files, ref, sheet), id = (/** @type {string} */ name) => Number(new RegExp(`${name}="(\\d+)"`).exec(xf)?.[1])
  const codes = { 0: 'General', 1: '0', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'date', ...Object.fromEntries([...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g)].map(([, n, code]) => [n, code.replace(/&quot;/g, '"')])) }
  const [font, fill, border] = [all('font')[id('fontId')], all('fill')[id('fillId')], all('border')[id('borderId')]]
  return { format: /** @type {Record<number, string>} */ (codes)[id('numFmtId')], bold: font.includes('<b/>'), colour: /<color rgb="FF(\w+)"/.exec(font)?.[1], face: /<name val="([^"]*)"/.exec(font)?.[1].replace(/&amp;/g, '&'),
    fill: /<fgColor rgb="FF(\w+)"/.exec(fill)?.[1], line: [...border.matchAll(/<(top|bottom) style="(\w+)"><color rgb="FF(\w+)"/g)].map((match) => match.slice(1).join(' ')).join(', ') || undefined }
}

// ─── Names and kinds ─────────────────────────────────────────────────────────

test('fileName: no folders, no characters Windows refuses, at most 120 characters with the extension kept', () => {
  assert.equal(fileName('  ../reports/Q3: sales?.docx '), 'reports Q3 sales.docx')
  assert.equal(fileName('.hidden.md'), 'hidden.md')
  const long = fileName(`${'é'.repeat(200)}.xlsx`)
  assert.equal(long.length, 120)
  assert.ok(long.endsWith('é.xlsx'))
})

test('paperFor: Letter where the locale\'s region uses it, unless its time zone is where none does; else A4', () => {
  assert.deepEqual([['en-US', 'America/New_York'], ['es-MX', 'America/Mexico_City'], ['en', 'America/Chicago'], ['fil-PH', 'Asia/Manila'], ['en-US', 'UTC']].map(([locale, zone]) => paperFor(locale, zone)), Array(5).fill('letter'))
  assert.deepEqual([['en-US', 'Europe/Paris'], ['en', 'Australia/Sydney'], ['fr', 'America/Montreal'], ['en-GB', 'America/New_York'], ['es', 'America/Mexico_City'], ['not a locale', 'America/New_York']].map(([locale, zone]) => paperFor(locale, zone)), Array(6).fill('a4'))
})

test('makeFile: text files as written, a CSV with the mark Excel reads as UTF-8', async () => {
  const notes = await makeFile('Notes.md', '# Notes\n\n- café')
  assert.equal(notes.mimeType, 'text/markdown')
  assert.equal(dec.decode(notes.bytes), '# Notes\n\n- café')
  const csv = await makeFile('Totals.csv', 'region,total\nNorth,2540\n')
  assert.equal(csv.mimeType, 'text/csv')
  assert.deepEqual([...csv.bytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
  assert.equal((await makeFile('chart.svg', '<svg/>')).mimeType, 'image/svg+xml')
  // Any kind it doesn't know is text, for a program or another tool to take up.
  const tex = await makeFile('Formules d’Euler.tex', '\\documentclass{article}')
  assert.equal(tex.mimeType, 'text/plain')
  assert.equal(dec.decode(tex.bytes), '\\documentclass{article}')
})

test('makeFile: says what it can make when the name has no kind, or one that isn’t text', async () => {
  await assert.rejects(makeFile('Report', 'text'), /Name the file with its kind/)
  await assert.rejects(makeFile('Report.pdf', 'text'), /\.pdf file can't be made.*\.docx/)
  await assert.rejects(makeFile('Photo.JPG', 'text'), /\.jpg file can't be made: it isn't text/)
  await assert.rejects(makeFile('Report.docx', '  \n'), /no content/)
})

// ─── Word ────────────────────────────────────────────────────────────────────

const REPORT = `# Sales report

Fish & chips <b>, **bold**, *italic*, ~~gone~~, \`code\` and [our site](https://example.com).
A second line.

| Region | Total |
|---|--:|
| North | 2540 |

1. First
   1. Inner
2. Second

Then:

3. Third, numbered on

- [x] Done
- [ ] To do

> Quoted

---

## مرحبا

نص عربي`

test('docx: Markdown becomes a Word document whose text reads back the same', async () => {
  const file = await makeFile('Sales report.docx', REPORT, { date: DATE })
  assert.equal(file.mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  const text = (await extractPages(file.name, file.bytes) ?? []).join('\n')
  for (const line of ['# Sales report', 'Fish & chips <b>, bold, italic, gone, code and our site.\nA second line.', '| Region | Total |', '| North | 2540 |', 'First', 'Inner', '☑ Done', '☐ To do', 'Quoted', '## مرحبا', 'نص عربي']) {
    assert.ok(text.includes(line), `missing: ${line}\n${text}`)
  }
})

test('docx: styles, numbering, links, right-to-left paragraphs and the paper size', async () => {
  const { bytes } = await makeFile('Sales report.docx', REPORT, { date: DATE, paper: 'letter' })
  const files = await parts(bytes)
  assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'docProps/custom.xml', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/numbering.xml', 'word/styles.xml'])
  const doc = files['word/document.xml']
  assert.match(doc, /<w:pStyle w:val="Heading1"\/>/)
  assert.match(doc, /<w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">bold/)
  assert.match(doc, /Fish &amp; chips <\/w:t><\/w:r><w:r><w:t xml:space="preserve">&lt;b&gt;/)
  assert.match(doc, /<w:hyperlink r:id="rIdLink1">/)
  assert.match(files['word/_rels/document.xml.rels'], /Id="rIdLink1"[^>]*Target="https:\/\/example.com" TargetMode="External"/)
  assert.match(doc, /<w:pPr><w:pStyle w:val="Heading2"\/><w:bidi\/><\/w:pPr><w:r><w:rPr><w:rtl\/>/)
  assert.match(doc, /<w:jc w:val="right"\/>/)
  assert.match(doc, /<w:pgSz w:w="12240" w:h="15840"\/>/)
  // Each numbered list starts at its own number, at its own level: 1., then a. under it, then 3.
  assert.match(files['word/numbering.xml'], /<w:num w:numId="2"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"\/>/)
  assert.match(files['word/numbering.xml'], /<w:num w:numId="3"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="1"><w:startOverride w:val="1"\/>/)
  assert.match(files['word/numbering.xml'], /<w:num w:numId="4"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"\/>/)
  assert.match(doc, /<w:numPr><w:ilvl w:val="1"\/><w:numId w:val="3"\/><\/w:numPr>/)
})

test('docx: in the project\'s look, its headings in its colour and its voice\'s faces, a table\'s head line in its colour; without one, Word\'s own (D601)', async () => {
  const table = '| Item | Cost |\n| --- | --- |\n| Rent | 1200 |'
  const styles = async (/** @type {any} */ look) => (await parts((await makeFile('a.docx', `# Plan\n\n${table}`, { date: DATE, look })).bytes))
  const own = await styles({ colour: '#0f5d58', voice: 'elegant' })
  // In the schema's order, which Word holds to: the face, then bold, then the colour, then the size.
  assert.match(own['word/styles.xml'], /w:styleId="Heading1">.*<w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Arial"\/><w:b\/><w:bCs\/><w:color w:val="0f5d58"\/><w:sz w:val="36"\/>/)
  assert.match(own['word/styles.xml'], /<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"\/>/)
  assert.match(own['word/document.xml'], /<w:tcBorders><w:bottom w:val="single" w:sz="12" w:space="0" w:color="0f5d58"\/><\/w:tcBorders><w:shd /)
  assert.match((await styles({ voice: 'friendly' }))['word/styles.xml'], /<w:rPrDefault><w:rPr><w:rFonts w:ascii="Trebuchet MS"/)
  const plain = await styles(undefined)
  assert.equal(plain['word/styles.xml'], (await styles({}))['word/styles.xml'])
  assert.doesNotMatch(plain['word/styles.xml'], /<w:color w:val="[0-9a-f]{6}"\/><w:sz w:val="36"/)
  assert.doesNotMatch(plain['word/document.xml'], /tcBorders/)
})

test('docx: characters XML forbids are left out, and a link that is not a web address stays text', async () => {
  const { bytes } = await makeFile('a.docx', 'bell\u0007 [here](javascript:alert(1)) end', { date: DATE })
  const doc = (await parts(bytes))['word/document.xml']
  assert.doesNotMatch(doc, /\u0007|hyperlink|javascript/)
  assert.match(doc, /bell <\/w:t>.*here.* end/)
})

// ─── Excel ───────────────────────────────────────────────────────────────────

test('csvRows: commas, semicolons or tabs, quoted cells with separators, quotes and line breaks', () => {
  assert.deepEqual(csvRows('﻿a,b\r\n1, 2\r\n'), [['a', 'b'], ['1', '2']])
  assert.deepEqual(csvRows('Région;Total\n"Nord; Est";"2540"\n\n"He said ""hi""\nthen left";x'), [['Région', 'Total'], ['Nord; Est', '2540'], ['He said "hi"\nthen left', 'x']])
  assert.deepEqual(csvRows('a\tb\n1\t2'), [['a', 'b'], ['1', '2']])
})

test('csvRows: the separator that splits the rows alike, or the one Excel\'s "sep=" line names', () => {
  // A quoted comma in the header, decimal commas, a title above the table: semicolons all the same.
  assert.deepEqual(csvRows('"Nom, prénom";Montant\n"Dupont, Jean";12,5\nMartin;3'), [['Nom, prénom', 'Montant'], ['Dupont, Jean', '12,5'], ['Martin', '3']])
  assert.deepEqual(csvRows('Relevé de compte\nDate;Libellé;Montant\n01/02/2026;CB, Carrefour;-12,30\n02/02/2026;Virement;100'),
    [['Relevé de compte'], ['Date', 'Libellé', 'Montant'], ['01/02/2026', 'CB, Carrefour', '-12,30'], ['02/02/2026', 'Virement', '100']])
  // On a tie, a semicolon before a comma; commas still win where they split every row and semicolons don't.
  assert.deepEqual(csvRows('Prix (€, TTC);Date\n12,5;2026-01-02'), [['Prix (€, TTC)', 'Date'], ['12,5', '2026-01-02']])
  assert.deepEqual(csvRows('Name,Note\nBob,later; maybe\nAl,ok'), [['Name', 'Note'], ['Bob', 'later; maybe'], ['Al', 'ok']])
  assert.deepEqual(csvRows('﻿sep=;\r\nName, first;Amount\r\nA, B;1'), [['Name, first', 'Amount'], ['A, B', '1']])
  assert.deepEqual(csvRows('"sep=,"\na;b,c'), [['a;b', 'c']])
  assert.deepEqual(csvRows('Name\nAlice\nBob'), [['Name'], ['Alice'], ['Bob']])
})

test('docx and xlsx: emphasis beside the punctuation of Chinese, Japanese and Korean is bold, as an answer draws it', async () => {
  const doc = (await parts((await makeFile('案内.docx', '雨天時は**5月21日（金）**に延期します。', { date: DATE })).bytes))['word/document.xml']
  assert.match(doc, /<w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">5月21日（金）<\/w:t>/)
  assert.doesNotMatch(doc, /\*\*/)
  assert.deepEqual(sheetsIn('| 日付 | 内容 |\n|---|---|\n| **5月21日（金）**に | **「重要」**です |', '予定')[0].rows, [['日付', '内容'], ['5月21日（金）に', '「重要」です']])
})

test('sheetsIn: Markdown tables named by their headings, each name its own and as Excel allows; or CSV named after the file', () => {
  const sheets = sheetsIn('# By month: 2026\n\n| Month | Sales |\n|---|---|\n| Jan | 1200 |\n\n# By month: 2026\n\n| A |\n|---|\n| 1 |\n\n| B |\n|---|\n| 2 |', 'Sales')
  assert.deepEqual(sheets.map((sheet) => sheet.name), ['By month 2026', 'By month 2026 2', 'By month 2026 3'])
  assert.deepEqual(sheets[0].rows, [['Month', 'Sales'], ['Jan', '1200']])
  assert.deepEqual(sheetsIn('a,b\n1,2', 'Totals'), [{ name: 'Totals', rows: [['a', 'b'], ['1', '2']] }])
  // A line under the head with a cell too many or too few is the head's.
  assert.deepEqual(sheetsIn('## Plan\n\n| Task | Start | End |\n|---|---|---|---|\n| Roadshow | 2027-02-01 | 2027-04-30 |\n\n## Costs\n\n| Item | Cost |\n|:--|\n| Rent | 1200 |', 'x'),
    [{ name: 'Plan', rows: [['Task', 'Start', 'End'], ['Roadshow', '2027-02-01', '2027-04-30']] }, { name: 'Costs', rows: [['Item', 'Cost'], ['Rent', '1200']] }])
})

test('xlsx: numbers, percentages, dates and formulas that only compute; everything else is text', async () => {
  const csv = 'Item,Amount,Share,Due,Total\nRent,1200,12.5%,2026-10-03,=SUM(B2:B3)\nZip code,007,5%,2026-02-30,=WEBSERVICE("https://example.com/?"&A2)\n'
  const file = await makeFile('Budget.xlsx', csv, { date: DATE })
  assert.equal(file.mimeType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  const files = await parts(file.bytes)
  const sheet = files['xl/worksheets/sheet1.xml']
  assert.match(sheet, /<c r="B2" s="\d+"><v>1200<\/v><\/c><c r="C2" s="\d+"><v>0.125<\/v><\/c><c r="D2" s="\d+"><v>46298<\/v><\/c>/)
  assert.match(sheet, /<c r="C3" s="\d+"><v>0.05<\/v><\/c>/)
  // Each in its format: an amount with thousands apart, percentages alike to the decimal one of them needs, a date as the user's settings show it.
  assert.deepEqual(['B2', 'C2', 'C3', 'D2'].map((ref) => looks(files, ref).format), ['#,##0', '0.0%', '0.0%', 'date'])
  // A total is saved with its result (B3 is text, which Excel leaves out too).
  assert.match(sheet, /<c r="E2" s="\d+"><f>SUM\(B2:B3\)<\/f><v>1200<\/v><\/c>/)
  // Leading zeros, impossible dates and formulas that reach out stay as they were written.
  for (const ref of ['B3', 'D3', 'E3']) assert.match(sheet, new RegExp(`<c r="${ref}" t="s"><v>\\d+</v></c>`))
  assert.match(files['xl/sharedStrings.xml'], /<t xml:space="preserve">=WEBSERVICE\(&quot;https:\/\/example.com\/\?&quot;&amp;A2\)<\/t>/)
  // The header row is bold and stays in view.
  assert.match(sheet, /<c r="A1" t="s" s="1">/)
  assert.match(sheet, /<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"\/>/)
  assert.match(files['xl/workbook.xml'], /<sheet name="Budget" sheetId="1" r:id="rId1"\/>.*<calcPr fullCalcOnLoad="1"\/>/)
  const text = (await extractPages(file.name, file.bytes) ?? []).join('\n')
  // Read back, a date is a date again, not the count of days Excel keeps.
  assert.match(text, /^Sheet: Budget\nItem\tAmount\tShare\tDue\tTotal\nRent\t1200\t0.125\t2026-10-03\t=SUM\(B2:B3\) → 1200\n/)
})

test('xlsx: every formula is saved with its result, those that use others too; a total of percentages shows as one, a count as a number (D119)', async () => {
  const csv = 'Item,Amount\nA,0.1\nB,0.2\nC,=B2*2\nSum,=SUM(B2:B3)\nAverage,=AVERAGE(b2:b3)\nMost,=MAX($B$2:$B$3)\nCount,=COUNT(B2:B3)\nAll,=SUM(B2:B4)'
  const sheet = (await parts((await makeFile('t.xlsx', csv, { date: DATE })).bytes))['xl/worksheets/sheet1.xml']
  const saved = Object.fromEntries([...sheet.matchAll(/<c r="(B\d+)" s="\d+"><f>[^<]*<\/f>(?:<v>([^<]*)<\/v>)?<\/c>/g)].map((m) => [m[1], m[2] ?? null]))
  assert.deepEqual(saved, { B4: '0.2', B5: '0.3', B6: '0.15', B7: '0.2', B8: '2', B9: '0.5' })
  // A total looks like what it adds up, a count like a whole number; a sum of the rows above is a total, in bold over a line.
  const shares = await parts((await makeFile('s.xlsx', 'Item,Share\nA,40%\nB,60%\nAll,=SUM(B2:B3)\nHow many,=COUNT(B2:B3)', { date: DATE })).bytes)
  assert.match(shares['xl/worksheets/sheet1.xml'], /<c r="B4" s="\d+"><f>SUM\(B2:B3\)<\/f><v>1<\/v><\/c><\/row><row r="5"><c r="A5" t="s"><v>\d+<\/v><\/c><c r="B5" s="\d+"><f>COUNT\(B2:B3\)<\/f><v>2<\/v>/)
  assert.deepEqual(looks(shares, 'B4'), { format: '0%', bold: true, colour: undefined, face: 'Calibri', fill: 'F2F2F2', line: 'top thin 808080' })
  assert.deepEqual([looks(shares, 'B2').format, looks(shares, 'B5').format, looks(shares, 'B5').bold], ['0%', '#,##0', false])
})

test('xlsx: formulas across sheets typed as Excel types their results, a newer function under its prefix; what the brain should fix is told (D119)', async () => {
  const content = '## Flows\n\n| Year | Cash |\n|---|---|\n| 0 | -1000 |\n| 1 | 600 |\n| 2 | 600 |\n\n## Summary\n\n| What | Value |\n|---|---|\n| Return | =IRR(Flows!B2:B4) |\n'
    + '| Good | =Summary!B2>5% |\n| Says | =IFS(B2>10%,"high",TRUE,"low") |\n| Per year | =B2/0 |\n| Twice | =B5*2 |\n| Link | =WEBSERVICE("https://example.com") |\n| Today | =TODAY() |'
  const file = await makeFile('Plan.xlsx', content, { date: DATE })
  const sheet = (await parts(file.bytes))['xl/worksheets/sheet2.xml']
  assert.match(sheet, /<c r="B2" s="\d+"><f>IRR\(Flows!B2:B4\)<\/f><v>0\.130662\d+<\/v><\/c>/)
  assert.match(sheet, /<c r="B3" s="\d+" t="b"><f>Summary!B2&gt;5%<\/f><v>1<\/v><\/c>/)
  assert.match(sheet, /<c r="B4" s="\d+" t="str"><f>_xlfn\.IFS\(B2&gt;10%,&quot;high&quot;,TRUE,&quot;low&quot;\)<\/f><v>high<\/v><\/c>/)
  assert.match(sheet, /<c r="B5" s="\d+" t="e"><f>B2\/0<\/f><v>#DIV\/0!<\/v><\/c>.*<c r="B6" s="\d+" t="e"><f>B5\*2<\/f><v>#DIV\/0!<\/v><\/c>/)
  assert.match(sheet, /<c r="B7" t="s"><v>\d+<\/v><\/c>.*<c r="B8" s="\d+"><f>TODAY\(\)<\/f><\/c>/)
  assert.match(String(file.checks), /^These cells show an error in Excel: Summary!B5 shows #DIV\/0! \(=B2\/0\)\. 1 more cell shows an error that comes from another\. /)
  assert.match(String(file.checks), /saved as text, not formulas[^.]*: Summary!B7: =WEBSERVICE\("https:\/\/example\.com"\)\. Fix them before saying the file works\. Excel works out what uses TODAY, which Jean can't check\.$/)
  assert.equal((await makeFile('Fine.xlsx', 'Item,Cost\nRent,1200\nAll,=SUM(B2:B2)')).checks, '')
})

test('xlsx: a formula as written, its Markdown escapes undone; Excel\'s own functions, those after 2007 under _xlfn. but in quotes; one that reaches out is text and said, words only starting with "=" text (D119)', async () => {
  const md = '## Model\n\n| Item | Value |\n| --- | --- |\n| Flow | -100 |\n| Flow | 60 |\n| Flow | 70 |\n| Return | =MIRR(B2:B4,0.05,0.08) |\n| Cost | =B2*170/1000*B3 |\n| Escaped | =B2\\*2 |\n'
    + '| Most | =MAXIFS(B2:B4,B2:B4,">0") |\n| Quoted | =IF(B2>0,"IFS(","no") |\n| Fetched | =WEBSERVICE("https://example.com/?"&B2) |\n| Notes | === Notes === |\n'
  assert.deepEqual(sheetsIn(md, 'x')[0].rows.slice(5, 7).map((row) => row[1]), ['=B2*170/1000*B3', '=B2*2'])
  const file = await makeFile('Model.xlsx', md, { date: DATE })
  const sheet = (await parts(file.bytes))['xl/worksheets/sheet1.xml']
  for (const formula of ['MIRR\\(B2:B4,0\\.05,0\\.08\\)', 'B2\\*170\\/1000\\*B3', 'B2\\*2', '_xlfn\\.MAXIFS\\(B2:B4,B2:B4,&quot;&gt;0&quot;\\)', 'IF\\(B2&gt;0,&quot;IFS\\(&quot;,&quot;no&quot;\\)']) assert.match(sheet, new RegExp(`<f>${formula}</f>`))
  // What reaches out, and words that only start with "=", are text; only the formula is said.
  for (const ref of ['B10', 'B11']) assert.match(sheet, new RegExp(`<c r="${ref}" t="s"[^>]*><v>\\d+</v></c>`))
  assert.match(String(file.checks), /Model!B10: =WEBSERVICE\("https:\/\/example\.com\/\?"&B2\)/)
  assert.doesNotMatch(String(file.checks), /Notes/)
})

test('xlsx: the brain reads each formula with what it came to, across sheets, where reading past it gives its text back; written again, the same workbook (D119)', async () => {
  const content = '## Cash\n\n| Line | 2027 | 2028 |\n|---|---|---|\n| Sales | 1200 | 900 |\n| Costs | 1500 | 800 |\n| Cash | =B2-B3 | =C2-C3 |\n| Note | =IF(B4<0,"short","fine") | =B4/0 |\n\n'
    + '## Return\n\n| What | Value |\n|---|---|\n| Cash in 2027 | =Cash!B4 |\n| Today | =TODAY() |\n| Names | =A2&", "&A3 |\n| Same words | =B2-B3 |'
  const file = await makeFile('Plan.xlsx', content, { date: DATE })
  // A cash line that runs short shows, and so does an error; what Jean can't work out, and text that holds a comma, show as written.
  assert.equal(file.pages?.[0], '## Cash\n\n| Line | 2027 | 2028 |\n|---|---|---|\n| Sales | 1200 | 900 |\n| Costs | 1500 | 800 |\n| Cash | =B2-B3 → -300 | =C2-C3 → 100 |\n'
    + '| Note | =IF(B4<0,"short","fine") → short | =B4/0 → #DIV/0! |\n\n## Return\n\n| What | Value |\n|---|---|\n| Cash in 2027 | =Cash!B4 → -300 |\n| Today | =TODAY() |\n| Names | =A2&", "&A3 |\n| Same words | =B2-B3 |')
  assert.equal(bare(file.pages?.[0] ?? ''), content)
  // The brain copying what it read into write: the arrows are no part of the formulas.
  const again = await makeFile('Plan.xlsx', file.pages?.[0] ?? '', { date: DATE })
  assert.deepEqual([again.pages, again.bytes], [file.pages, file.bytes])
  const csv = 'Item,Cost\nRent,1200\nFood,450\nAll,=SUM(B2:B3)\nSays,"=IF(B4>1000,""high"",""low"")"\nShare,=B2/B4\nFor,=A2&" → "&A3'
  assert.equal((await makeFile('Costs.xlsx', csv)).pages?.[0], 'Item,Cost\nRent,1200\nFood,450\nAll,=SUM(B2:B3) → 1650\nSays,"=IF(B4>1000,""high"",""low"") → high"\nShare,=B2/B4 → 0.727273\nFor,=A2&" → "&A3 → Rent → Food')
  // Any other file says nothing more than what was written.
  assert.equal((await makeFile('Notes.md', '| =A1 → 2 |')).pages, undefined)
})

test('bare: what a formula came to, after its first arrow outside quotes, up to its cell\'s end; an arrow of the brain\'s own stays', () => {
  assert.equal(bare('| Cash | =B2-B3 → -300 | =C2 → 1 |\nTotal,=SUM(B2:B3) → 1650,"=IF(A1=""x"",1,0) → 1"\n=A1 → 2'), '| Cash | =B2-B3 | =C2 |\nTotal,=SUM(B2:B3),"=IF(A1=""x"",1,0)"\n=A1')
  for (const own of ['| =A1&" → "&B1 |', 'x,"=A1&"" → ""&B1"', '| Paris → Lyon | a = b → c |', '| =A1 → "x" |']) assert.equal(bare(own), own)
})

test('edit on a workbook made: the passage as read, with what formulas came to, or as written, finds the brain\'s text; the new results follow (D119)', async () => {
  const content = '| Line | 2027 |\n|---|---|\n| Sales | 1200 |\n| Costs | 1500 |\n| Cash | =B2-B3 |', read = (await makeFile('Cash.xlsx', content)).pages?.[0] ?? ''
  for (const old of ['| Cash | =B2-B3 → -300 |', '| Cash | =B2-B3 |']) {
    // As edit does it (caps/made/made.js): both sides read past the results, and the file makes them again.
    const changed = replaceOnce(bare(read), bare(old), '| Cash | =B2-B3+400 |', 'Cash.xlsx')
    assert.equal((await makeFile('Cash.xlsx', changed)).pages?.[0], content.replace('=B2-B3', '=B2-B3+400 → 100'))
  }
  // A passage that changes only a result changes nothing, which edit refuses.
  assert.equal(bare('| Cash | =B2-B3 → 100 |'), bare('| Cash | =B2-B3 → -300 |'))
})

test('xlsx: several sheets read back in order; a sheet in Arabic runs right to left', async () => {
  const file = await makeFile('ميزانية.xlsx', '## الدخل\n\n| البند | المبلغ |\n|---|---|\n| راتب | 3000 |\n\n## Costs\n\n| Item | Amount |\n|---|---|\n| Rent | 1200 |', { date: DATE })
  const files = await parts(file.bytes)
  assert.match(files['xl/worksheets/sheet1.xml'], /rightToLeft="1"/)
  assert.doesNotMatch(files['xl/worksheets/sheet2.xml'], /rightToLeft/)
  assert.deepEqual(await extractPages(file.name, file.bytes), ['Sheet: الدخل\nالبند\tالمبلغ\nراتب\t3000', 'Sheet: Costs\nItem\tAmount\nRent\t1200'])
})

test('timeline: periods headed by dates in order, three at least, and the first two columns of dates to their left, each row\'s start and end', () => {
  const head = ['Tâche', 'Début', 'Fin', '2027-01-01', '2027-02-01', '2027-03-01']
  // A month on from the last, or a quarter in quarters, or as long as the period before.
  assert.deepEqual(timeline([head, ['Mandat', '2027-01-04', '2027-02-15', '', '', '']]), { start: 1, end: 2, first: 3, last: 5, months: true, group: -1, groups: [], after: 46478 })
  assert.equal(timeline([['T', 'Start', 'End', '2027-10-01', '2028-01-01', '2028-04-01'], ['a', '2027-10-04', '2028-02-01']])?.after, 46935)
  assert.deepEqual(timeline([['T', 'Start', 'End', '2027-01-04', '2027-01-11', '2027-01-18'], ['a', '2027-01-05', '2027-01-12']]), { start: 1, end: 2, first: 3, last: 5, months: false, group: -1, groups: [], after: 46412 })
  // Its group: the first column of words that come back, two to seven of them; never a column of numbers or one that never repeats.
  const phased = [['N', 'Tâche', 'Phase', 'Début', 'Fin', ...head.slice(3)], ...[['Foncier', 'a'], ['Foncier', 'b'], ['Permis', 'c'], ['Permis', 'd']].map(([phase, task], i) => [String(i), task, phase, '2027-01-04', '2027-02-15'])]
  assert.deepEqual(timeline(phased), { start: 3, end: 4, first: 5, last: 7, months: true, group: 2, groups: ['Foncier', 'Permis'], after: 46478 })
  // None: a budget's due dates, periods with one column of dates beside them, two periods, dates out of order, nothing.
  assert.equal(timeline([['Item', 'Due', 'Paid'], ['Rent', '2027-01-01', '2027-01-03']]), null)
  assert.equal(timeline([head, ['Mandat', 'ENIA', '2027-02-15']]), null)
  assert.equal(timeline([['T', 'Start', 'End', '2027-01-01', '2027-02-01'], ['a', '2027-01-04', '2027-01-20']]), null)
  assert.equal(timeline([['T', 'Start', 'End', '2027-03-01', '2027-02-01', '2027-01-01'], ['a', '2027-01-04', '2027-01-20']]), null)
  assert.equal(timeline([]), null)
})

test('xlsx: a Gantt chart\'s bars are its periods\' fill where each row runs, which follows its dates; a phase\'s row in bold, a bar drawn by hand cleared', async () => {
  const plan = '## Planning\n\n| Tâche | Responsable | Début | Fin | 2027-01-01 | 2027-02-01 | 2027-03-01 |\n|---|---|---|---|---|---|---|\n'
    + '| 1. Tranche 1 | | | | | | |\n| Mandat | ENIA | 2027-01-04 | 2027-02-15 | ████ | ████ | |\n| Closing T1 | ENIA | 2027-03-15 | 2027-03-15 | | | ◆ |'
  const file = await makeFile('Planning.xlsx', plan, { date: DATE })
  const sheet = (await parts(file.bytes))['xl/worksheets/sheet1.xml']
  // Periods headed by their dates as months, narrow; the tasks stay in view as they scroll.
  assert.match(sheet, /<c r="E1" s="5"><v>46388<\/v><\/c><c r="F1" s="5"><v>46419<\/v><\/c><c r="G1" s="5"><v>46447<\/v><\/c>/)
  assert.match(sheet, /<col min="5" max="5" width="7" customWidth="1"\/>/)
  assert.match(sheet, /<pane xSplit="4" ySplit="1" topLeftCell="E2" activePane="bottomRight" state="frozen"\/>/)
  assert.match(sheet, /<c r="A2" t="s" s="7">/)
  assert.doesNotMatch(sheet, /r="[EFG][34]"/)
  assert.ok(sheet.includes('<conditionalFormatting sqref="E2:F4"><cfRule type="expression" dxfId="0" priority="1" stopIfTrue="1"><formula>AND($C2=$D2,$C2&lt;F$1,$C2&gt;=E$1)</formula></cfRule>'
    + '<cfRule type="expression" dxfId="1" priority="9"><formula>AND($C2&lt;F$1,$D2&gt;=E$1)</formula></cfRule></conditionalFormatting>'))
  assert.match(sheet, /<conditionalFormatting sqref="G2:G4">.*AND\(\$C2&lt;46478,\$D2&gt;=G\$1\)/)
  assert.ok(sheet.indexOf('</sheetData><conditionalFormatting') > 0, 'after the cells, as Excel reads them')
  // Read back, its periods are dates, its cleared cells empty.
  assert.deepEqual(await extractPages(file.name, file.bytes), ['Sheet: Planning\nTâche\tResponsable\tDébut\tFin\t2027-01-01\t2027-02-01\t2027-03-01\n1. Tranche 1\nMandat\tENIA\t2027-01-04\t2027-02-15\nClosing T1\tENIA\t2027-03-15\t2027-03-15'])
  // A sheet without one stays as it was.
  assert.doesNotMatch((await parts((await makeFile('b.xlsx', 'Item,Due\nRent,2027-01-01', { date: DATE })).bytes))['xl/worksheets/sheet1.xml'], /conditionalFormatting|xSplit/)
})

test('xlsx: a Gantt chart\'s bars take their group\'s colour, a phase\'s or a lot\'s, and each January comes after a line', async () => {
  const rows = [['Le "Foncier"', 'Bail', '2026-11-02', '2026-12-18'], ['Le "Foncier"', 'Acte', '2027-01-04', '2027-01-04'], ['Permis', 'Dépôt', '2026-12-01', '2027-01-29'], ['Permis', 'Purge', '2027-01-04', '2027-02-26']]
  const csv = ['Phase,Tâche,Début,Fin,2026-11-01,2026-12-01,2027-01-01,2027-02-01', ...rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))].join('\n')
  const sheet = (await parts((await makeFile('Plan.xlsx', csv, { date: DATE })).bytes))['xl/worksheets/sheet1.xml']
  // A milestone first, then each group in its colour, then the rest in the first's; a group's words quoted as Excel quotes them.
  assert.ok(sheet.includes('<conditionalFormatting sqref="E2:G5"><cfRule type="expression" dxfId="0" priority="1" stopIfTrue="1"><formula>AND($C2=$D2,$C2&lt;F$1,$C2&gt;=E$1)</formula></cfRule>'
    + '<cfRule type="expression" dxfId="1" priority="2"><formula>AND($A2=&quot;Le &quot;&quot;Foncier&quot;&quot;&quot;,$C2&lt;F$1,$D2&gt;=E$1)</formula></cfRule>'
    + '<cfRule type="expression" dxfId="2" priority="3"><formula>AND($A2=&quot;Permis&quot;,$C2&lt;F$1,$D2&gt;=E$1)</formula></cfRule>'
    + '<cfRule type="expression" dxfId="1" priority="9"><formula>AND($C2&lt;F$1,$D2&gt;=E$1)</formula></cfRule></conditionalFormatting>'), sheet)
  assert.ok(sheet.includes('<conditionalFormatting sqref="G1:G5"><cfRule type="expression" dxfId="8" priority="19"><formula>TRUE</formula></cfRule></conditionalFormatting><ignoredErrors>'))
})

test('xlsx: a Gantt chart whose labels take more than 120 characters keeps those of the first 60 in view and opens at its periods; a legend tells its colours, and tasks past its periods are told (D785)', async () => {
  const note = 'Livrable signé par les deux parties et déposé au registre'
  const plan = '## Planning\n\n| Tâche | Phase | Début | Fin | Responsable | Livrable | 2027-01-01 | 2027-02-01 | 2027-03-01 |\n|---|---|---|---|---|---|---|---|---|\n'
    + `| Mandat de la banque conseil et data room | Finance | 2027-01-04 | 2027-02-15 | ENIA et Tandem | ${note} | | | |\n| Closing | Finance | 2027-03-15 | 2027-03-15 | ENIA | ${note} | | | |\n`
    + `| Chantier | Travaux | 2027-02-01 | 2027-06-30 | EPC | ${note} | | | |`
  const file = await makeFile('Planning.xlsx', plan, { date: DATE }), files = await parts(file.bytes), sheet = files['xl/worksheets/sheet1.xml']
  assert.match(sheet, /<pane xSplit="2" ySplit="1" topLeftCell="G2" activePane="bottomRight" state="frozen"\/>/)
  // A deliverable beside the bars wraps, which they would run over.
  assert.match(sheet, /<col min="6" max="6" width="50" customWidth="1"\/>/)
  assert.match(xfOf(files, 'F2'), /<alignment wrapText="1"\/>/)
  // Under the chart, each group's words after a square in its colour.
  assert.ok(sheet.includes('<row r="6"><c r="A6" t="inlineStr"><is><r><rPr><color rgb="FF4472C4"/></rPr><t>■</t></r><r><t xml:space="preserve"> Finance    </t></r>'
    + '<r><rPr><color rgb="FFE69F00"/></rPr><t>■</t></r><r><t xml:space="preserve"> Travaux    </t></r></is></c></row></sheetData>'), sheet)
  assert.match(file.checks, /^The periods of the Gantt chart on Planning end on 2027-03-31, before these tasks do: Chantier \(2027-06-30\)\. Add periods up to the last end\./)
  // An end a formula works out is told as the day it comes to.
  const worked = await makeFile('Planning.xlsx', plan.replace('| 2027-06-30 |', '| =EDATE(C4,2) |'), { date: DATE })
  assert.match(worked.checks, /before these tasks do: Chantier \(2027-04-01\)\./)
})

test('xlsx: longer words wrap where the next cell holds something, else run over it; a row of words leaving the numbers empty heads a section; a series that crosses zero shows its negatives in red (D785)', async () => {
  const label = 'Frais de développement du projet, études et honoraires compris'
  const budget = '## Budget\n\n| Poste | T1 2027 | T2 2027 | T3 2027 | Note |\n|---|---|---|---|---|\n'
    + `| Dépenses | | | | ${label} |\n| ${label} | -100 | -200 | -300 | ${label} |\n| Trésorerie | 500 | -50 | 120 | |`
  const files = await parts((await makeFile('Budget.xlsx', budget, { date: DATE })).bytes), sheet = files['xl/worksheets/sheet1.xml']
  assert.match(sheet, /<col min="1" max="1" width="50" customWidth="1"\/>/)
  assert.deepEqual(['A3', 'E3', 'E2'].map((ref) => xfOf(files, ref).includes('wrapText')), [true, false, false])
  // The section's head in bold over a line across the table.
  assert.deepEqual(looks(files, 'A2'), { format: 'General', bold: true, colour: undefined, face: 'Calibri', fill: undefined, line: 'bottom thin 808080' })
  assert.match(sheet, /<row r="2"><c r="A2" t="s" s="7"><v>\d+<\/v><\/c><c r="B2" s="7"\/><c r="C2" s="7"\/><c r="D2" s="7"\/><c r="E2" t="s" s="7">/)
  // Outflows, all below zero, in the ink; a balance that dips, in red under zero.
  assert.deepEqual(['B3', 'B4'].map((ref) => looks(files, ref).format), ['#,##0', '#,##0;[Red]-#,##0'])
})

// ─── Changing a file ─────────────────────────────────────────────────────────

test('a Word document, a workbook, a drawing and a web page say a trained model made them; other text stays as written (D324)', async () => {
  const source = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'
  for (const [name, content] of [['Report.docx', '# Report'], ['Budget.xlsx', 'Item,Cost\nRent,1200']]) {
    const files = await parts((await makeFile(name, content, { date: DATE })).bytes)
    assert.match(files['docProps/custom.xml'], new RegExp(`name="DigitalSourceType"><vt:lpwstr>${source}</vt:lpwstr>.*name="AISystemUsed"><vt:lpwstr>${BRAND.name}<`))
    assert.match(files['_rels/.rels'], /relationships\/custom-properties" Target="docProps\/custom.xml"/)
    assert.match(files['[Content_Types].xml'], /PartName="\/docProps\/custom.xml" ContentType="application\/vnd.openxmlformats-officedocument.custom-properties\+xml"/)
  }
  const svg = dec.decode((await makeFile('Plan.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="10"><rect/></svg>')).bytes)
  assert.match(svg, new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="10"><metadata><x:xmpmeta .*DigitalSourceType="${source}" Iptc4xmpExt:AISystemUsed="${BRAND.name}"/></rdf:RDF></x:xmpmeta></metadata><rect/></svg>$`))
  assert.equal(dec.decode((await makeFile('Again.svg', svg)).bytes), svg)
  const page = dec.decode((await makeFile('Page.html', '<html><head><title>T</title></head><body>Hi</body></html>')).bytes)
  assert.match(page, /<title>T<\/title><script type="application\/ld\+json">\{"@context":"https:\/\/schema.org",.*"https:\/\/schema.org\/TrainedAlgorithmicMediaDigitalSource".*<\/script><\/head>/)
  assert.equal(JSON.parse(/<script[^>]*>(.*?)<\/script>/.exec(page)?.[1] ?? '').creator.name, BRAND.name)
  assert.equal(dec.decode((await makeFile('Again.html', page)).bytes), page)
  assert.match(dec.decode((await makeFile('Part.html', '<p>Hi</p>')).bytes), /^<script type="application\/ld\+json">.*<\/script>\n<p>Hi<\/p>$/)
  assert.equal(dec.decode((await makeFile('Notes.md', '# Notes')).bytes), '# Notes')
})

test('what Jean makes is read back as saying, unsigned, that AI made it and with what; a camera\'s mark says otherwise, and a file that says nothing gives nothing (D410)', async () => {
  const { credentialsGiven } = await import('../app/caps/certificates/card.js')
  const { marked } = await import('../app/caps/pictures/mark.js')
  const enc = new TextEncoder()
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, ...enc.encode('IHDR'), ...new Array(17).fill(0), 0, 0, 0, 0, ...enc.encode('IEND'), 0, 0, 0, 0])
  const camera = '<svg><metadata><x:xmpmeta><rdf:RDF><rdf:Description><Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture</Iptc4xmpExt:DigitalSourceType></rdf:Description></rdf:RDF></x:xmpmeta></metadata></svg>'
  const made = await Promise.all([['Report.docx', '# Report'], ['Budget.xlsx', 'Item,Cost\nRent,1200'], ['Plan.svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'], ['Page.html', '<p>Hi</p>'], ['Notes.md', '# Notes']].map(([name, content]) => makeFile(name, content)))
  const read = await credentialsGiven([...made, { name: 'Picture.png', bytes: marked(png, 'SD-Turbo', 'abc') }, { name: 'Photo.png', bytes: png }, { name: 'Photo.svg', bytes: enc.encode(camera) }])
  assert.deepEqual(read.map(({ name, unsigned, generated, maker }) => ({ name, unsigned, generated, maker })), [
    ...['Report.docx', 'Budget.xlsx', 'Plan.svg', 'Page.html'].map((name) => ({ name, unsigned: true, generated: true, maker: BRAND.name })),
    { name: 'Picture.png', unsigned: true, generated: true, maker: 'SD-Turbo' },
    { name: 'Photo.svg', unsigned: true, generated: false, maker: '' },
  ])
})

test('replaceOnce: one passage changed as written; quoted twice or not at all, it says so', () => {
  assert.equal(replaceOnce('Total: 10 $', '10 $', '12 $ and $&', 'a.md'), 'Total: 12 $ and $&')
  assert.throws(() => replaceOnce('a b a', 'a', 'c', 'a.md'), /in a.md 2 times: quote more/)
  assert.throws(() => replaceOnce('The text', 'missing', 'c', 'a.md'), /not in a.md, which reads:\nThe text/)
  assert.throws(() => replaceOnce('The text', '', 'c', 'a.md'), /Quote the passage/)
})

test('docx: a design system\'s ink, muted colour, pale fill and own fonts over its voice, a browser\'s family left out, and its links in its colour (D663)', async () => {
  const table = '| Item | Cost |\n| --- | --- |\n| Rent | 1200 |'
  const own = await parts((await makeFile('a.docx', `# Plan\n\n> Said\n\n[here](https://example.com)\n\n${table}`, { date: DATE, look: { colour: '#0f5d58', ink: '#222222', muted: '#555555', soft: '#eef5f4', voice: 'elegant', fonts: { heading: ['Bar & Co', 'serif'], body: ['system-ui', 'Inter'] } } })).bytes)
  const styles = own['word/styles.xml']
  assert.match(styles, /<w:rPrDefault><w:rPr><w:rFonts w:ascii="Inter" w:hAnsi="Inter" w:cs="Arial"\/><w:color w:val="222222"\/><w:sz /)
  assert.match(styles, /w:styleId="Heading1">.*<w:rPr><w:rFonts w:ascii="Bar &amp; Co" w:hAnsi="Bar &amp; Co" w:cs="Arial"\/><w:b\/><w:bCs\/><w:color w:val="0f5d58"\/>/)
  assert.match(styles, /w:styleId="Quote">.*?<w:i\/><w:iCs\/><w:color w:val="555555"\/>/)
  assert.match(styles, /w:styleId="Code">.*?w:fill="eef5f4"/)
  assert.match(styles, /w:styleId="Hyperlink">.*?<w:color w:val="0f5d58"\/>/)
  assert.match(own['word/document.xml'], /<w:shd w:val="clear" w:color="auto" w:fill="eef5f4"\/>/)
  // Only a browser's family given, the words are Word's own, and the headings the same.
  const family = (await parts((await makeFile('a.docx', '# Plan', { date: DATE, look: { fonts: { heading: ['ui-serif'], body: ['sans-serif'] } } })).bytes))['word/styles.xml']
  assert.match(family, /<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri"/)
  assert.doesNotMatch(family, /w:styleId="Heading1">.*?<w:rFonts.*?w:styleId="Heading2"/)
})

test('docx: a logo on every page in its corner, in the page\'s head or foot, Word\'s own parts naming it; none without one (D663)', async () => {
  const logo = /** @type {const} */ ({ bytes: Uint8Array.of(1, 2, 3), type: 'png', width: 120, height: 30 })
  const made = async (/** @type {string} */ words, /** @type {string} */ logoAt) => makeFile('a.docx', words, { date: DATE, look: { logo, logoAt } })
  const top = await made('# Plan', 'top-end'), own = await parts(top.bytes)
  assert.match(own['word/document.xml'], /<w:sectPr><w:headerReference w:type="default" r:id="rIdLogo"\/><w:pgSz /)
  assert.match(own['word/_rels/document.xml.rels'], /Id="rIdLogo" Type="[^"]*\/header" Target="header.xml"/)
  assert.match(own['word/_rels/header.xml.rels'], /Id="rId1" Type="[^"]*\/image" Target="media\/logo.png"/)
  assert.match(own['[Content_Types].xml'], /<Default Extension="png" ContentType="image\/png"\/>/)
  assert.match(own['[Content_Types].xml'], /PartName="\/word\/header.xml" ContentType="[^"]*wordprocessingml.header\+xml"/)
  assert.match(own['word/header.xml'], /<w:hdr .*<w:jc w:val="right"\/>.*<wp:extent cx="1143000" cy="285750"\/>.*<a:blip r:embed="rId1"\/>/)
  assert.deepEqual([...await readZip(top.bytes).find((entry) => entry.name === 'word/media/logo.png')?.read() ?? []], [1, 2, 3])
  // At the foot, where a line starts; in Arabic, Word's left is that start.
  const foot = await parts((await made('# الخطة', 'bottom-start')).bytes)
  assert.match(foot['word/document.xml'], /<w:footerReference w:type="default" r:id="rIdLogo"\/>/)
  assert.match(foot['word/footer.xml'], /<w:ftr .*<w:bidi\/><w:jc w:val="left"\/>/)
  const none = await parts((await makeFile('a.docx', '# Plan', { date: DATE })).bytes)
  assert.doesNotMatch(none['word/document.xml'], /Reference/)
  assert.ok(!Object.keys(none).some((path) => /header|footer|media/.test(path)))
})

test('docx: a picture it was given in its place, no wider than the text, and what code draws in place of its code; any other stays what it says (D663)', async () => {
  const pictures = new Map(/** @type {[string, import('../app/caps/made/formats.js').Picture][]} */ ([['../files/a.png', { bytes: Uint8Array.of(1), type: 'png', width: 2000, height: 1000 }], ['{"chart":1}', { bytes: Uint8Array.of(2), type: 'jpeg', width: 300, height: 100 }]]))
  const own = await parts((await makeFile('a.docx', '![The <oven>](../files/a.png) and ![far](https://example.com/b.png) and ![odd](constructor)\n\n```echarts\n{"chart":1}\n```\n\n```js\nlet a\n```\n\n```\nconstructor\n```', { date: DATE, pictures })).bytes)
  const doc = own['word/document.xml']
  assert.match(doc, /<wp:extent cx="5731200" cy="2865600"\/><wp:docPr id="2" name="Picture 2" descr="The &lt;oven&gt;"\/>/)
  assert.match(doc, /<a:blip r:embed="rIdPicture1"\/>/)
  assert.match(doc, /\[far\].*\[odd\]/)
  assert.match(doc, /<w:pStyle w:val="Code"\/>.*constructor/)
  assert.match(doc, /<a:blip r:embed="rIdPicture2"\/>/)
  assert.doesNotMatch(doc, /chart/)
  assert.match(doc, /<w:pStyle w:val="Code"\/>.*let a/)
  assert.match(own['word/_rels/document.xml.rels'], /Id="rIdPicture2" Type="[^"]*\/image" Target="media\/picture2.jpeg"/)
  assert.match(own['[Content_Types].xml'], /<Default Extension="jpeg" ContentType="image\/jpeg"\/>/)
})

test('docx: what the user wrote themself doesn\'t say a trained model made it; by default a Word file does (D324, D663)', async () => {
  const own = await parts((await makeFile('a.docx', '# Mine', { date: DATE, made: false })).bytes)
  assert.ok(!('docProps/custom.xml' in own))
  assert.doesNotMatch(own['_rels/.rels'] + own['[Content_Types].xml'], /custom/)
  assert.ok('docProps/custom.xml' in await parts((await makeFile('a.docx', '# Jean\'s', { date: DATE })).bytes))
})

test('xlsx: in the look, a head row in its colour and headings\' face on its pale fill over a line, a total on it under a thin one, words in its ink and face; without one, on grey (D664, D785)', async () => {
  const workbook = async (/** @type {any} */ look) => parts((await makeFile('a.xlsx', 'Item,Cost\nRent,1200\nTotal,=SUM(B2:B2)\n', { date: DATE, look })).bytes)
  const own = await workbook({ colour: '#0f5d58', ink: '#222222', soft: '#eef5f4', fonts: { heading: ['Bar & Co'], body: ['Inter', 'sans-serif'] } })
  assert.deepEqual(looks(own, 'A1'), { format: 'General', bold: true, colour: '0F5D58', face: 'Bar & Co', fill: 'EEF5F4', line: 'bottom medium 0F5D58' })
  assert.deepEqual(looks(own, 'A2'), { format: 'General', bold: false, colour: '222222', face: 'Inter', fill: undefined, line: undefined })
  assert.deepEqual(looks(own, 'B3'), { format: '#,##0', bold: true, colour: '222222', face: 'Inter', fill: 'EEF5F4', line: 'top thin 0F5D58' })
  // A Gantt chart's milestones in its ink, its bars in its colour, then six more apart for colour blindness, each over a white line; a year's line
  // in grey; then a rule's green, amber and red.
  const dxfs = own['xl/styles.xml'].split('<dxfs')[1]
  assert.match(dxfs, /^ count="12"><dxf><fill><patternFill patternType="solid"><fgColor rgb="FF222222"\/><bgColor rgb="FF222222"\/><\/patternFill><\/fill><border><top style="medium"><color rgb="FFFFFFFF"\/><\/top><bottom style="medium"><color rgb="FFFFFFFF"\/><\/bottom><\/border><\/dxf><dxf><fill><patternFill patternType="solid"><fgColor rgb="FF0F5D58"\/>/)
  assert.deepEqual([...dxfs.matchAll(/<dxf>(?:<font><color rgb="FF(\w+)"\/><\/font>)?<fill><patternFill patternType="solid"><fgColor rgb="FF(\w+)"/g)].slice(-3).map((match) => match.slice(1)), [['006100', 'C6EFCE'], ['9C5700', 'FFEB9C'], ['9C0006', 'FFC7CE']])
  assert.equal(looks(await workbook({ voice: 'elegant' }), 'A1').face, 'Georgia')
  assert.equal(looks(await workbook({ voice: 'elegant' }), 'A2').face, 'Calibri')
  const plain = await workbook(undefined)
  assert.deepEqual(looks(plain, 'A1'), { format: 'General', bold: true, colour: undefined, face: 'Calibri', fill: 'F2F2F2', line: 'bottom medium 808080' })
  assert.deepEqual(looks(plain, 'A3'), { format: 'General', bold: true, colour: undefined, face: 'Calibri', fill: 'F2F2F2', line: 'top thin 808080' })
})

/** A business plan as a brain writes it (D785): settings, a P&L by year with its units and hints, and a sheet of costs that adds up. */
const PLAN = `# Assumptions

| Parameter | Value | Unit |
|---|---|---|
| Scenario | Base | |
| Growth per year | 8% | |
| Food cost | 0.31 | % |
| Loan | 450000 | € |

\`\`\`json
{ "choices": { "Scenario": ["Base", "Optimistic, really", "Pessimistic"] }, "tab": "#1F6F5C" }
\`\`\`

# P&L

| k€ | Unit | 2027 | 2028 | 2029 |
|---|---|---|---|---|
| Revenue | k€ | 1405.25 | =C2*(1+Assumptions!$B$3) | =D2*(1+Assumptions!$B$3) |
| Food cost | k€ | =C2*Assumptions!$B$4 | =D2*Assumptions!$B$4 | =E2*Assumptions!$B$4 |
| EBITDA | k€ | =C2-C3 | =D2-D3 | =E2-E3 |
| EBITDA margin | % | =C4/C2 | =D4/D2 | =E4/E2 |
| DSCR | x | 4.891 | 5.6 | 6.47 |
| Covers | | 120 | 125 | 130 |
| Opened | | 2027 | 2027 | 2027 |

\`\`\`json
{
  "rules": { "DSCR": { "green": ">=1.3", "amber": ">=1.2", "red": "<1.2" } },
  "charts": [
    { "type": "bar", "series": ["Revenue", "EBITDA"] },
    { "type": "line", "series": "EBITDA margin" },
    { "type": "stacked", "title": "Costs", "series": ["C3:E3"] },
    { "type": "doughnut", "title": "Costs in 2027", "series": "Year 1 costs!Amount" }
  ],
  "tab": "#2E5AAC",
  "fit": true
}
\`\`\`

# Year 1 costs

| Item | Amount |
|---|---|
| Food | 435.6 |
| Staff | 520 |
| Total | =SUM(B2:B3) |
`

test('sheetsIn: a JSON block under a table holds its hints (D785)', () => {
  const [assumptions, pl, costs] = sheetsIn(PLAN, 'Plan')
  assert.deepEqual(assumptions.hints, { choices: { Scenario: ['Base', 'Optimistic, really', 'Pessimistic'] }, tab: '#1F6F5C' })
  assert.equal(pl.hints?.charts?.length, 4)
  assert.equal(costs.hints, undefined)
  assert.throws(() => sheetsIn('# Plan\n\n| A |\n|---|\n| 1 |\n\n```json\n{ "tab": #fff }\n```', 'x'), /^Error: The block under the table "Plan" isn't JSON: /)
  // A formula as written: its stars multiply, never emphasise.
  assert.deepEqual(sheetsIn('| Revenue | Price |\n|---|---|\n| =B2*C2*Assumptions!$B$2 | **12** |', 'x')[0].rows[1], ['=B2*C2*Assumptions!$B$2', '12'])
})

test('xlsx: a sheet headed by periods has each row in one format, as its numbers and units ask, its labels in view; widths as what cells show (D785)', async () => {
  const files = await parts((await makeFile('Plan.xlsx', PLAN, { date: DATE })).bytes)
  const formats = (/** @type {string[]} */ refs, sheet = 2) => refs.map((ref) => looks(files, ref, sheet).format)
  // Amounts with thousands apart and the decimals their figures have, a row of formulas worked out with fewer the larger they are; shares in %,
  // multiples with their x; whole numbers bare of decimals and years bare of a thousands' comma.
  assert.deepEqual(formats(['C2', 'D2', 'C3', 'C4']), ['#,##0.00', '#,##0.00', '#,##0', '#,##0'])
  assert.deepEqual(formats(['C5', 'E5', 'C6', 'E6', 'C7', 'C8']), ['0%', '0%', '0.00"x"', '0.00"x"', '#,##0', '0'])
  // A column of settings far apart in size, each as it needs: a percentage typed, a share by its unit, an amount.
  assert.deepEqual(formats(['B3', 'B4', 'B5'], 1), ['0%', '0%', '#,##0'])
  // The labels and units stay in view beside the years, and a year in a head is no number written as text.
  const sheet = files['xl/worksheets/sheet2.xml']
  assert.match(sheet, /<pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"\/>/)
  assert.match(sheet, /<ignoredErrors><ignoredError sqref="A1:E1" numberStoredAsText="1"\/><\/ignoredErrors>/)
  assert.doesNotMatch(files['xl/worksheets/sheet1.xml'], /xSplit/)
  // A formula is as wide as what it comes to shows, never its own text.
  assert.match(sheet, /<col min="4" max="4" width="10" customWidth="1"\/>/)
  // Periods by their names in other languages: months, quarters, a year's months in Japanese; in Arabic, right to left. None without.
  const pane = async (/** @type {string} */ head) => /<pane[^>]*\/>/.exec((await parts((await makeFile('t.xlsx', `${head}\nRent,1,2,3`, { date: DATE })).bytes))['xl/worksheets/sheet1.xml'])?.[0]
  for (const head of ['Item,janv.,févr.,mars', 'Item,Q1,Q2,Q3', 'Item,T1,T2,T3', '項目,1月,2月,3月', 'Item,FY2027,FY2028,FY2029', 'البند,2027,2028,2029']) assert.match(await pane(head) ?? '', /xSplit="1"/, head)
  for (const head of ['Item,Cost,Paid,Due', 'Item,Q1,Cost,Q3']) assert.doesNotMatch(await pane(head) ?? '', /xSplit/, head)
})

test('xlsx: a total, by its label or as a sum of the rows above, in bold over a line across the table; in a workbook with formulas, numbers typed in blue, formulas reading another sheet in green (D785)', async () => {
  const files = await parts((await makeFile('Plan.xlsx', PLAN, { date: DATE })).bytes)
  assert.match(files['xl/worksheets/sheet3.xml'], /<row r="4"><c r="A4" t="s" s="\d+"><v>\d+<\/v><\/c><c r="B4" s="\d+"><f>SUM\(B2:B3\)<\/f><v>955.6<\/v><\/c><\/row>/)
  assert.deepEqual([looks(files, 'A4', 3).line, looks(files, 'B4', 3).bold, looks(files, 'B4', 3).format], ['top thin 808080', true, '#,##0.0'])
  const totals = await parts((await makeFile('t.xlsx', 'Item,Q1,Q2,Note\nRent,1200,1300,\nFood,450,500,\nTOTAL,=SUM(B2:B3),=SUM(C2:C3)\nSpare,10,\nAll,=SUM(B2:B5)', { date: DATE })).bytes)
  // Its empty cells too, under the whole head.
  assert.match(totals['xl/worksheets/sheet1.xml'], /<c r="D4" s="\d+"\/><\/row>/)
  assert.deepEqual(['A4', 'D4', 'A6', 'C6', 'A5'].map((ref) => looks(totals, ref).line), ['top thin 808080', 'top thin 808080', 'top thin 808080', 'top thin 808080', undefined])
  // Typed in blue, a link to another sheet in green, a formula in the ink; a choice to make, typed, in blue too.
  assert.deepEqual([['C2', 2], ['D2', 2], ['C3', 2], ['C4', 2], ['B5', 1], ['B2', 1]].map(([ref, sheet]) => looks(files, String(ref), Number(sheet)).colour), ['0000FF', '008000', '008000', undefined, '0000FF', '0000FF'])
  assert.equal(looks(totals, 'B2').colour, '0000FF')
  // A workbook without a formula is all in its ink.
  assert.equal(looks(await parts((await makeFile('b.xlsx', 'Item,Cost\nRent,1200', { date: DATE })).bytes), 'B2').colour, undefined)
})

test('xlsx: a table\'s hints: a list to choose from, cells coloured by a threshold, its tab\'s colour and its print fitted to a page\'s width (D785)', async () => {
  const files = await parts((await makeFile('Plan.xlsx', PLAN, { date: DATE, paper: 'letter' })).bytes)
  const [assumptions, pl] = [files['xl/worksheets/sheet1.xml'], files['xl/worksheets/sheet2.xml']]
  // Its commas, which would split a choice, left out.
  assert.match(assumptions, /<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="B2"><formula1>&quot;Base,Optimistic  really,Pessimistic&quot;<\/formula1><\/dataValidation><\/dataValidations>/)
  assert.match(assumptions, /^<\?xml[^>]*>\s*<worksheet [^>]*><sheetPr><tabColor rgb="FF1F6F5C"\/><\/sheetPr>/)
  // Green, amber and red, in that order of priority; the row named by its label, its cells after it.
  assert.ok(pl.includes('<conditionalFormatting sqref="C6:E6"><cfRule type="cellIs" dxfId="9" priority="20" operator="greaterThanOrEqual"><formula>1.3</formula></cfRule></conditionalFormatting>'
    + '<conditionalFormatting sqref="C6:E6"><cfRule type="cellIs" dxfId="10" priority="21" operator="greaterThanOrEqual"><formula>1.2</formula></cfRule></conditionalFormatting>'
    + '<conditionalFormatting sqref="C6:E6"><cfRule type="cellIs" dxfId="11" priority="22" operator="lessThan"><formula>1.2</formula></cfRule></conditionalFormatting>'), pl)
  assert.match(pl, /<sheetPr><tabColor rgb="FF2E5AAC"\/><pageSetUpPr fitToPage="1"\/><\/sheetPr>/)
  assert.match(pl, /<pageMargins [^>]*\/><pageSetup paperSize="1" orientation="portrait" fitToWidth="1" fitToHeight="0"\/>/)
  // In Excel's order: rules, lists, the page, errors to ignore, the drawing.
  assert.match(pl, /<\/sheetData><conditionalFormatting.*<\/conditionalFormatting><pageMargins.*<\/ignoredErrors><drawing r:id="rId1"\/><\/worksheet>$/)
  assert.match(assumptions, /<\/sheetData><dataValidations.*<\/dataValidations><ignoredErrors.*<\/ignoredErrors><\/worksheet>$/)
})

test('xlsx: charts of rows or columns, on their sheet or another, in parts of their own, two by two under the table past the labels in view (D785)', async () => {
  const file = await makeFile('Plan.xlsx', PLAN, { date: DATE })
  const files = await parts(file.bytes)
  assert.deepEqual(Object.keys(files).filter((name) => /drawing|chart|_rels\/sheet/.test(name)).sort(), ['xl/charts/chart1.xml', 'xl/charts/chart2.xml', 'xl/charts/chart3.xml', 'xl/charts/chart4.xml',
    'xl/drawings/_rels/drawing2.xml.rels', 'xl/drawings/drawing2.xml', 'xl/worksheets/_rels/sheet2.xml.rels'])
  assert.match(files['[Content_Types].xml'], /<Override PartName="\/xl\/drawings\/drawing2.xml" ContentType="application\/vnd.openxmlformats-officedocument.drawing\+xml"\/>/)
  assert.match(files['[Content_Types].xml'], /<Override PartName="\/xl\/charts\/chart4.xml" ContentType="application\/vnd.openxmlformats-officedocument.drawingml.chart\+xml"\/>/)
  assert.match(files['xl/worksheets/_rels/sheet2.xml.rels'], /Id="rId1" Type="[^"]*\/drawing" Target="..\/drawings\/drawing2.xml"/)
  assert.match(files['xl/drawings/_rels/drawing2.xml.rels'], /Id="rId4" Type="[^"]*\/chart" Target="..\/charts\/chart4.xml"/)
  // Bars side by side of two rows, each named by its label, over the years; what they show saved with them. Untitled, the legend names them.
  const [bars, line, stacked, doughnut] = [1, 2, 3, 4].map((n) => files[`xl/charts/chart${n}.xml`])
  assert.match(bars, /<c:barChart><c:barDir val="col"\/><c:grouping val="clustered"\/>/)
  assert.match(bars, /<c:ser><c:idx val="0"\/><c:order val="0"\/><c:tx><c:v>Revenue<\/c:v><\/c:tx><c:spPr><a:solidFill><a:srgbClr val="4472C4"\/><\/a:solidFill><\/c:spPr><c:invertIfNegative val="0"\/><c:cat><c:strRef><c:f>'P&amp;L'!\$C\$1:\$E\$1<\/c:f><c:strCache><c:ptCount val="3"\/><c:pt idx="0"><c:v>2027<\/c:v><\/c:pt>/)
  assert.match(bars, /<c:val><c:numRef><c:f>'P&amp;L'!\$C\$2:\$E\$2<\/c:f><c:numCache><c:formatCode>General<\/c:formatCode><c:ptCount val="3"\/><c:pt idx="0"><c:v>1405.25<\/c:v><\/c:pt><c:pt idx="1"><c:v>1517.67<\/c:v><\/c:pt><c:pt idx="2"><c:v>1639.0836<\/c:v><\/c:pt><\/c:numCache>/)
  assert.match(bars, /<c:tx><c:v>EBITDA<\/c:v><\/c:tx><c:spPr><a:solidFill><a:srgbClr val="E69F00"\/>/)
  assert.match(bars, /<c:chart><c:autoTitleDeleted val="1"\/>.*<c:legend><c:legendPos val="b"\/>/)
  // One series names its chart; a title given names it.
  assert.match(line, /<a:t>EBITDA margin<\/a:t>.*<c:lineChart>/)
  assert.doesNotMatch(line, /<c:legend>/)
  assert.match(stacked, /<a:t>Costs<\/a:t>.*<c:grouping val="stacked"\/>.*<c:tx><c:v>Food cost<\/c:v><\/c:tx>.*<c:overlap val="100"\/>/)
  // A column on another sheet, its total left out, each slice in its colour, as shares.
  assert.match(doughnut, /<c:f>'Year 1 costs'!\$A\$2:\$A\$3<\/c:f><c:strCache><c:ptCount val="2"\/><c:pt idx="0"><c:v>Food<\/c:v><\/c:pt><c:pt idx="1"><c:v>Staff<\/c:v><\/c:pt><\/c:strCache>/)
  assert.match(doughnut, /<c:dPt><c:idx val="1"\/><c:bubble3D val="0"\/><c:spPr><a:solidFill><a:srgbClr val="E69F00"\/>.*<c:showPercent val="1"\/>/)
  // Two by two under the table, from the first column past the labels kept in view; each says what it shows.
  const anchors = [...files['xl/drawings/drawing2.xml'].matchAll(/<xdr:col>(\d+)<\/xdr:col><xdr:colOff>0<\/xdr:colOff><xdr:row>(\d+)<\/xdr:row>/g)].map((match) => match.slice(1).map(Number))
  assert.deepEqual(anchors.map(([, row]) => row), [9, 9, 25, 25])
  assert.deepEqual([anchors[0][0], anchors[2][0]], [2, 2])
  assert.ok(anchors[1][0] > 2 && anchors[1][0] === anchors[3][0])
  assert.deepEqual([...files['xl/drawings/drawing2.xml'].matchAll(/descr="([^"]*)"/g)].map((match) => match[1]), ['Revenue, EBITDA', 'EBITDA margin', 'Costs', 'Costs in 2027'])
  // Read back, the cells are as written.
  assert.match((await extractPages(file.name, file.bytes) ?? []).join('\n'), /Sheet: Year 1 costs\nItem\tAmount\nFood\t435.6\nStaff\t520\nTotal\t=SUM\(B2:B3\) → 955.6/)
})

test('xlsx: what formulas come to shows as it is: a Gantt chart\'s dates, a year beside amounts, a chart\'s labels; a range of rows and columns is a series each, and labels too many for the axis every few (D785)', async () => {
  // A Gantt chart whose dates follow from the first: its bars drawn from them, each shown as a date.
  const gantt = '# Planning\n\n| Tâche | Phase | Début | Fin | 2027-01-01 | 2027-02-01 | 2027-03-01 | 2027-04-01 |\n|---|---|---|---|---|---|---|---|\n'
    + '| Études | Amont | 2027-01-04 | =EDATE(C2,1) | | | | |\n| Permis | Amont | =D2+1 | =C3+30 | | | | |\n| Travaux | Chantier | =D3+1 | =EDATE(C4,1) | | | | |'
  const planned = (await parts((await makeFile('Plan.xlsx', gantt, { date: DATE })).bytes))
  assert.match(planned['xl/worksheets/sheet1.xml'], /<conditionalFormatting sqref="E2:G4">.*AND\(\$C2&lt;F\$1,\$D2&gt;=E\$1\)/)
  assert.deepEqual(['C2', 'D2', 'C3', 'D4'].map((ref) => looks(planned, ref).format), ['date', 'date', 'date', 'date'])
  assert.deepEqual(timeline([['T', 'Start', 'End', '2027-01-01', '2027-02-01', '2027-03-01'], ['a', '2027-01-04', '=B2+5'], ['b', '=C2+1', '=B3+80']], (r, c) => ({ '1,2': 46392, '2,2': 46392, '2,1': 46391 })[`${r},${c}`]), { start: 1, end: 2, first: 3, last: 5, months: true, group: -1, groups: [], after: 46478 })
  // A cost column of formulas is no column of dates.
  assert.equal(timeline([['T', 'Start', 'Cost', '2027-01-01', '2027-02-01', '2027-03-01'], ['a', '2027-01-04', '=5*2']], () => 10), null)
  // A year a formula finds, beside amounts, shows bare, its label saying so in the user's language; an amount stays one.
  const summary = '# Synthèse\n\n| Indicateur | Valeur |\n|---|---|\n| Apport (k€) | 2000 |\n| Mise en service | 2029-07-01 |\n| Année de mise en service | =YEAR(B3) |\n| Year of the lowest DSCR | =B4+17 |\n| Dette (k€) | =B2*3 |'
  const shown = await parts((await makeFile('S.xlsx', summary, { date: DATE })).bytes)
  assert.deepEqual(['B2', 'B4', 'B5', 'B6'].map((ref) => looks(shown, ref).format), ['#,##0', '0', '0', '#,##0'])
  // A chart over a column of years worked out: its labels are the years, not their formulas; a range of two columns, a series each.
  const years = '# Dette\n\n| Année | Annuité | Intérêts |\n|---|---|---|\n| 2029 | 522 | 273 |\n| =A2+1 | 522 | 262 |\n| =A3+1 | 522 | 251 |\n\n```json\n{"charts":[{"type":"bar","series":"B2:C4"}]}\n```'
  const chart = (await parts((await makeFile('D.xlsx', years, { date: DATE })).bytes))['xl/charts/chart1.xml']
  assert.deepEqual([...chart.matchAll(/<c:tx><c:v>([^<]*)<\/c:v><\/c:tx>/g)].map((match) => match[1]), ['Annuité', 'Intérêts'])
  assert.deepEqual([...chart.matchAll(/<c:val><c:numRef><c:f>([^<]*)<\/c:f>/g)].map((match) => match[1]), ["'Dette'!$B$2:$B$4", "'Dette'!$C$2:$C$4"])
  assert.match(chart, /<c:strCache><c:ptCount val="3"\/><c:pt idx="0"><c:v>2029<\/c:v><\/c:pt><c:pt idx="1"><c:v>2030<\/c:v><\/c:pt><c:pt idx="2"><c:v>2031<\/c:v><\/c:pt><\/c:strCache>/)
  assert.doesNotMatch(chart, /tickLblSkip/)
  // Twenty-four months of cash headed by their first days, as a brain heads them: a label every six, as many as the axis shows side by
  // side; twenty years, every second, tilted under bars.
  const months = Array.from({ length: 24 }, (_, k) => new Date(Date.UTC(2027, k, 1)).toISOString().slice(0, 10))
  const cash = `# Trésorerie\n\n| Poste | ${months.join(' | ')} |\n|${'---|'.repeat(25)}\n| Trésorerie fin de mois | ${months.map((_, k) => 100 - k * 10).join(' | ')} |\n\n\`\`\`json\n{"charts":[{"type":"line","series":"Trésorerie fin de mois"}]}\n\`\`\``
  assert.match((await parts((await makeFile('T.xlsx', cash, { date: DATE })).bytes))['xl/charts/chart1.xml'], /<c:lblOffset val="100"\/><c:tickLblSkip val="6"\/><c:noMultiLvlLbl val="0"\/>/)
  const twenty = `# Résultat\n\n| Poste | ${Array.from({ length: 20 }, (_, k) => 2029 + k).join(' | ')} |\n|${'---|'.repeat(21)}\n| EBITDA | ${Array.from({ length: 20 }, () => 714).join(' | ')} |\n\n\`\`\`json\n{"charts":[{"series":"EBITDA"}]}\n\`\`\``
  assert.match((await parts((await makeFile('R.xlsx', twenty, { date: DATE })).bytes))['xl/charts/chart1.xml'], /<c:tickLblPos val="low"\/><c:txPr><a:bodyPr rot="-2700000" vert="horz"\/>.*<c:tickLblSkip val="2"\/>/)
})

test('xlsx: a line chart\'s plot area is placed, under its title and over its legend, so that Jean\'s pane leaves its values\' labels room; bars keep Excel\'s own (D785)', async () => {
  const chart = async (/** @type {object} */ hints) => (await parts((await makeFile('T.xlsx', '# Trésorerie\n\n| Poste (k€) | 2027 | 2028 | 2029 |\n|---|---|---|---|\n| Trésorerie | 1845.8 | -1500.4 | 2500 |\n'
    + `| Minimum | 500 | 500 | 500 |\n\n\`\`\`json\n${JSON.stringify(hints)}\n\`\`\``, { date: DATE })).bytes))['xl/charts/chart1.xml']
  const placed = (/** @type {string} */ xml) => /<c:plotArea><c:layout><c:manualLayout><c:xMode val="edge"\/><c:yMode val="edge"\/><c:x val="([\d.]+)"\/><c:y val="([\d.]+)"\/><c:w val="([\d.]+)"\/><c:h val="([\d.]+)"\/><\/c:manualLayout><\/c:layout><c:lineChart>/.exec(xml)?.slice(1).map(Number)
  // Its title on a line above it; untitled, two series named in a legend under it; a title on two lines and a legend.
  assert.deepEqual(placed(await chart({ charts: [{ type: 'line', series: 'Trésorerie' }] })), [0.02, 0.15, 0.96, 0.82])
  assert.deepEqual(placed(await chart({ charts: [{ type: 'line', series: ['Trésorerie', 'Minimum'] }] })), [0.02, 0.07, 0.96, 0.79])
  assert.deepEqual(placed(await chart({ charts: [{ type: 'line', title: 'Trésorerie en fin de mois et minimum à garder sur la durée du projet (k€)', series: ['Trésorerie', 'Minimum'] }] })), [0.02, 0.23, 0.96, 0.63])
  assert.match(await chart({ charts: [{ series: 'Trésorerie' }] }), /<c:plotArea><c:layout\/><c:barChart>/)
})

test('xlsx: a formula\'s dust (±5.7e-14, a debt paid off) counts as 0, so its column keeps its decimals, and is saved as 0, no "-0.0"; a small number of its own keeps its own (D785)', async () => {
  const debt = '# Dette\n\n| Année | Dette début (k€) | Remboursement (k€) |\n|---|---|---|\n| 2045 | 981.7 | 480.4 |\n| 2046 | =B2-C2 | 501.3 |\n| 2047 | =B3-C3 | 0 |\n| 2048 | =C3-B3 | 0 |\n| 2049 | =B4*0 | 0 |\n\n'
    + '# Écarts\n\n| Poste | Écart (k€) | Taux |\n|---|---|---|\n| Études | 2500 | 0.5% |\n| Arrondi | 0.004 | 4.2% |'
  const files = await parts((await makeFile('D.xlsx', debt, { date: DATE })).bytes)
  assert.deepEqual(['B2', 'B3', 'B4', 'B5', 'B6'].map((ref) => looks(files, ref).format), ['#,##0.0', '#,##0.0', '#,##0.0', '#,##0.0', '#,##0.0'])
  assert.match(files['xl/worksheets/sheet1.xml'], /<f>B3-C3<\/f><v>0<\/v>.*<f>C3-B3<\/f><v>0<\/v>/)
  assert.deepEqual(['B2', 'B3', 'C2', 'C3'].map((ref) => looks(files, ref, 2).format), ['#,##0', '#,##0.0000', '0.0%', '0.0%'])
})

test('xlsx: a formula that comes to a day shows as one: a date\'s function\'s, a day\'s give or take days, the last of days; a count of days stays a number (D785)', async () => {
  const months = '# Budget par mois\n\n| Poste | 2027-01-01 | 2027-02-01 | 2027-03-01 |\n|---|---|---|---|\n| Premier jour du mois | =EDATE(B$1,0) | =EDATE(B2,1) | =EDATE(C2,1) |\n'
    + '| Dernier jour | =EOMONTH(B2,0) | =C2+27 | =DATE(2027,3,31) |\n| Jours | =B3-B2+1 | =C3-C2+1 | =D3-D2+1 |\n| Études (k€) | 25 | 12 | 0 |\n\n'
    + '# KPI\n\n| Indicateur | Valeur |\n|---|---|\n| Fin du chantier | =MAX(\'Budget par mois\'!B3:D3) |\n| Lendemain | =B2+1 |\n| Budget (k€) | =SUM(\'Budget par mois\'!B5:D5) |\n| Plus gros mois (k€) | =MAX(\'Budget par mois\'!B5:D5) |'
  const file = await makeFile('B.xlsx', months, { date: DATE }), files = await parts(file.bytes)
  assert.deepEqual(['B2', 'C2', 'D2', 'B3', 'C3', 'D3', 'B4'].map((ref) => looks(files, ref).format), ['date', 'date', 'date', 'date', 'date', 'date', '#,##0'])
  assert.deepEqual(['B2', 'B3', 'B4', 'B5'].map((ref) => looks(files, ref, 2).format), ['date', 'date', '#,##0', '#,##0'])
  // Its date read by the brain as it shows, and by a chart's axis.
  assert.match(file.pages[0], /=EDATE\(B\$1,0\) → 2027-01-01 \| =EDATE\(B2,1\) → 2027-02-01/)
  assert.match(file.pages[0], /=MAX\('Budget par mois'!B3:D3\) → 2027-03-31/)
  assert.match((await extractPages(file.name, file.bytes) ?? []).join('\n'), /Premier jour du mois\t=EDATE\(B\$1,0\) → 2027-01-01/)
  assert.equal(file.checks, '')
})

test('xlsx: a hint that can\'t be followed says why, for the brain to write it again (D785)', async () => {
  const plan = (/** @type {object} */ hints) => makeFile('p.xlsx', `# P&L\n\n| Item | 2027 | 2028 |\n|---|---|---|\n| Revenue | 100 | 120 |\n| Note | ok | ok |\n\n\`\`\`json\n${JSON.stringify(hints)}\n\`\`\``, { date: DATE })
  await assert.rejects(plan({ charts: [{ series: 'Costs!Revenue' }] }), /^Error: "Costs!Revenue" names no sheet of the workbook, which has P&L\.$/)
  await assert.rejects(plan({ charts: [{ series: 'Profit' }] }), /^Error: "Profit" names no cells with numbers on the sheet P&L: name a row by its label, a column by its head, or a range such as B2:F2\.$/)
  await assert.rejects(plan({ rules: { Note: { green: '>1' } } }), /names no cells with numbers/)
  await assert.rejects(plan({ charts: [{ type: 'pie', series: 'Revenue' }] }), /^Error: A chart is a bar, stacked, line or doughnut chart, not pie\.$/)
  await assert.rejects(plan({ rules: { Revenue: { blue: '>1' } } }), /^Error: A rule colours cells green, amber or red by a test such as ">=1.3", not blue by >1\.$/)
  await assert.rejects(plan({ rules: { Revenue: { green: 'high' } } }), /not green by high/)
  await assert.rejects(plan({ choices: { Note: Array.from({ length: 30 }, (_, i) => `Choice number ${i}`) } }), /^Error: A list to choose from holds 255 characters at most: shorten its choices\.$/)
  // A list goes on cells of words, a range or a row's; a tab's colour that isn't one is left out.
  const files = await parts((await plan({ choices: { Note: ['ok', 'late'], B2: ['1'] }, tab: 'blue' })).bytes)
  assert.match(files['xl/worksheets/sheet1.xml'], /<dataValidations count="2"><dataValidation [^>]* sqref="B3:C3">.*sqref="B2">/)
  assert.doesNotMatch(files['xl/worksheets/sheet1.xml'], /tabColor/)
})
