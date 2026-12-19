// SPDX-License-Identifier: MIT
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Fail, amid, calculate, report, saved, shown as readAs } from '../app/caps/files/calc.js'

/** @typedef {import('../app/caps/files/calc.js').Sheet} Sheet */

/** A workbook from each sheet's cells, by name: a number, text or TRUE/FALSE as they are, a formula as "=…". @param {Record<string, Record<string, unknown>>} sheets @returns {Sheet[]} */
const book = (sheets) => Object.entries(sheets).map(([name, cells]) => ({
  name, cells: new Map(Object.entries(cells).map(([ref, value]) => [ref, typeof value === 'string' && value.startsWith('=') ? { formula: value.slice(1) } : { value: /** @type {any} */ (value) }])),
}))
/** What a result shows: a number to 15 digits as a cell saves it, an error's code, "loop", or undefined when unknown. @param {unknown} result */
const shown = (result) => (result instanceof Fail ? result.code || undefined : typeof result === 'number' ? Number(result.toPrecision(15)) : result)
/** Every formula's result in a workbook, by "Sheet!A1". @param {Record<string, Record<string, unknown>>} sheets */
function results(sheets) {
  const made = book(sheets)
  calculate(made)
  return Object.fromEntries(made.flatMap((sheet) => [...sheet.cells].filter(([, cell]) => cell.formula !== undefined).map(([ref, cell]) => [`${sheet.name}!${ref}`, shown(cell.result)])))
}
/** One formula's result, beside these cells of its sheet. @param {string} formula @param {Record<string, unknown>} [cells] */
const one = (formula, cells = {}) => results({ S: { ...cells, ZZ1: `=${formula}` } })['S!ZZ1']
/** Close to Excel's result, to its 9th digit. @param {unknown} actual @param {number} expected */
const near = (actual, expected) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= Math.abs(expected) * 1e-9 + 1e-9, `${actual} is not ${expected}`)

test('calc: numbers, text and booleans with Excel’s operators and precedence, results to 15 digits', () => {
  const cells = { A1: 2, A2: 3, B1: 10, C1: 'abc', C2: '3', D1: true }
  for (const [formula, expected] of /** @type {[string, unknown][]} */ ([
    ['A1+A2*B1', 32], [' ( A1 + A2 ) * B1 ', 50], ['-A1^2', 4], ['2^3^2', 64], ['-2^-1', -0.5], ['10/4-1', 1.5], ['50%', 0.5], ['B1%*A1', 0.2],
    ['0.1+0.2', 0.3], ['1/3', 0.333333333333333], ['1.5E3+.5', 1500.5], ['Z9+1', 1], ['Z9', 0], ['C2+1', 4], ['"3"*"2"', 6], ['D1+1', 2], ['TRUE', true],
    ['"a"&1&TRUE&Z9', 'a1TRUE'], ['1/3&""', '0.333333333333333'], ['"Say ""hi"""', 'Say "hi"'], ['C1="ABC"', true], ['1<"a"', true], ['"z"<TRUE', true],
    ['Z9=0', true], ['Z9=""', true], ['Z9=FALSE', true], ['A1<>2', false], ['A1>=2', true], ['1+2=3', true], ['"b">"A"', true], ['a1+b1', 12],
  ])) assert.equal(one(formula, cells), expected, formula)
})

test('calc: errors as Excel shows them, carried by what uses them and caught by IFERROR; what Jean can’t read or work out stays unknown', () => {
  const cells = { A1: 0, C1: 'abc' }
  for (const [formula, expected] of /** @type {[string, unknown][]} */ ([
    ['1/A1', '#DIV/0!'], ['C1+1', '#VALUE!'], ['-C1', '#VALUE!'], ['Revenue*2', '#NAME?'], ['Nowhere!A1', '#REF!'], ['#N/A', '#N/A'], ['1/A1+C1', '#DIV/0!'],
    ['IFERROR(1/A1,7)', 7], ['IFERROR(C1+1,"none")', 'none'], ['IFERROR(5,0)', 5], ['IFERROR(Z9,1)', 0],
    ['SUM(A1:A2', undefined], ['{1,2}', undefined], ['A1:A3+1', undefined], ['TODAY()', undefined], ['IFERROR(TODAY(),0)', undefined], ['1+', undefined], ['', undefined],
  ])) assert.equal(one(formula, cells), expected, formula)
})

test('calc: ranges and references across sheets, quoted names and whole columns; a sheet’s name in any case', () => {
  assert.deepEqual(results({
    '2. Tea & cake': { D7: 1, E7: 2, F7: 3, A1: '=SUM(Plan!A1:A2)' },
    Plan: { A1: 10, A2: 20, B1: "=SUM('2. Tea & cake'!D7:F7)", B2: "='2. Tea & cake'!$E$7*2", B3: '=SUM(A:A)', B4: '=plan!A1+PLAN!A2' },
    "Bob's": { A1: "='Bob''s'!A2+1", A2: 4 },
  }), { '2. Tea & cake!A1': 30, 'Plan!B1': 6, 'Plan!B2': 4, 'Plan!B3': 30, 'Plan!B4': 30, "Bob's!A1": 5 })
})

test('calc: IF works out only the branch it takes, as Excel does; IFS, AND, OR and NOT', () => {
  const cells = { A1: 5, A2: 0, A3: 'x' }
  for (const [formula, expected] of /** @type {[string, unknown][]} */ ([
    ['IF(A1>0,1,1/0)', 1], ['IF(A2,1/0,"no")', 'no'], ['IF(A1<0,1)', false], ['IF(A1,"yes")', 'yes'], ['IF(A3,1,2)', '#VALUE!'], ['IF(1/0,1,2)', '#DIV/0!'],
    ['IFS(A1>9,"big",A1>4,"mid",TRUE,"small")', 'mid'], ['IFS(A1>9,1)', '#N/A'],
    ['AND(A1>0,A2=0)', true], ['AND(A1>0,A2)', false], ['OR(A2,A1>9)', false], ['OR(A1:A2)', true], ['AND(A1:A3)', false], ['NOT(A2)', true], ['NOT(A1>1)', false],
  ])) assert.equal(one(formula, cells), expected, formula)
})

test('calc: totals, counts and conditions over ranges: text and empty cells left out, as Excel leaves them', () => {
  const cells = { A1: 1, A2: 2, A3: 3, A4: 'four', A5: true, B1: 'Rent', B2: 'rent', B3: 'Food', B4: 'Rates', C1: 100, C2: 200, C3: 50, C4: 25 }
  for (const [formula, expected] of /** @type {[string, unknown][]} */ ([
    ['SUM(A1:A6)', 6], ['SUM(A1:A3,10,"5",TRUE)', 22], ['SUM(B1:B4)', 0], ['MIN(A1:A4)', 1], ['MAX(A1:A4,-1)', 3], ['MAX(B1:B4)', 0], ['AVERAGE(A1:A4)', 2],
    ['AVERAGE(B1:B4)', '#DIV/0!'], ['COUNT(A1:A6)', 3], ['COUNTA(A1:A6)', 5], ['SUM(A1:A3,1/0)', '#DIV/0!'], ['PRODUCT(A2:A3)', 6], ['SUMPRODUCT(A1:A3,C1:C3)', 650],
    ['SUMIF(A1:A3,">1")', 5], ['SUMIF(B1:B4,"rent",C1:C4)', 300], ['SUMIF(B1:B4,"R*",C1:C4)', 325], ['SUMIF(B1:B4,"<>rent",C1:C4)', 75], ['SUMIF(C1:C4,100)', 100],
    ['SUMIFS(C1:C4,B1:B4,"R*",A1:A4,"<>2")', 125], ['COUNTIF(B1:B4,"rent")', 2], ['COUNTIF(A1:A6,">=2")', 2], ['COUNTIF(B1:B4,"?ent")', 2], ['COUNTIF(A1:A6,"")', 1],
    ['COUNTIFS(B1:B4,"r*",C1:C4,">50")', 2], ['AVERAGEIF(B1:B4,"rent",C1:C4)', 150],
  ])) assert.equal(one(formula, cells), expected, formula)
})

test('calc: rounding and arithmetic functions as Excel rounds', () => {
  for (const [formula, expected] of /** @type {[string, unknown][]} */ ([
    ['ROUND(2.5,0)', 3], ['ROUND(-2.5,0)', -3], ['ROUND(1.005,2)', 1.01], ['ROUND(1234.5,-2)', 1200], ['ROUND(2.345,2)', 2.35], ['ROUNDUP(1.21,1)', 1.3], ['ROUNDDOWN(-1.29,1)', -1.2],
    ['INT(-1.5)', -2], ['INT(2.7)', 2], ['MOD(-3,2)', 1], ['MOD(3,-2)', -1], ['MOD(5,0)', '#DIV/0!'], ['ABS(-2)', 2], ['POWER(2,10)', 1024], ['SQRT(16)', 4], ['SQRT(-1)', '#NUM!'],
  ])) assert.equal(one(formula), expected, formula)
})

test('calc: loans, present values and rates of return, to Excel’s own examples', () => {
  near(one('PMT(8%/12,10,10000)'), -1037.0320893591)
  near(one('PMT(0,10,1000)'), -100)
  near(one('PMT(0.1,3,1000,0,1)'), -365.5589123867)
  near(one('IPMT(0.1/12,1,3*12,8000)'), -66.6666666667)
  near(one('IPMT(0.1,3,3,8000)'), -292.4471299094)
  near(one('PPMT(0.1/12,1,2*12,2000)'), -75.6231860433)
  near(one('PPMT(0.08,10,10,200000)'), -27598.0534624213)
  near(one('FV(0.06/12,10,-200,-500,1)'), 2581.4033740601)
  near(one('PV(0.08/12,12*20,500)'), -59777.1458511878)
  near(one('NPV(10%,A1:A4)', { A1: -10000, A2: 3000, A3: 4200, A4: 6800 }), 1188.4434123352)
  const flows = { A1: -70000, A2: 12000, A3: 15000, A4: 18000, A5: 21000, A6: 26000 }
  near(one('IRR(A1:A6)', flows), 0.0866309480)
  near(one('IRR(A1:A5)', flows), -0.0212448482734)
  near(one('IRR(A1:A3,-10%)', flows), -0.4435069413)
  assert.equal(one('IRR(A2:A4)', flows), '#NUM!', 'no change of sign')
  const dated = { A1: -10000, A2: 2750, A3: 4250, A4: 3250, A5: 2750, B1: 39448, B2: 39508, B3: 39751, B4: 39859, B5: 39904 }
  near(one('XIRR(A1:A5,B1:B5)', dated), 0.3733625335)
})

test('calc: INDEX and MATCH, exactly or in sorted order; VLOOKUP; dates and text', () => {
  const cells = { A1: 'b', A2: 'a', A3: 'c', B1: 10, B2: 20, B3: 30, C1: 1, C2: 2, C3: 3, D1: 30, D2: 20, D3: 10 }
  for (const [formula, expected] of /** @type {[string, unknown][]} */ ([
    ['INDEX(A1:C3,2,3)', 2], ['INDEX(B1:B3,3)', 30], ['INDEX(A1:C1,2)', 10], ['INDEX(A1:C1,1,3)', 1], ['INDEX(A1:C3,4,1)', '#REF!'],
    ['MATCH("A",A1:A3,0)', 2], ['MATCH("?",A1:A3,0)', 1], ['MATCH(25,B1:B3,1)', 2], ['MATCH(25,B1:B3)', 2], ['MATCH(5,B1:B3,1)', '#N/A'], ['MATCH(25,D1:D3,-1)', 1], ['MATCH("z",A1:A3,0)', '#N/A'],
    ['INDEX(C1:C3,MATCH("c",A1:A3,0))', 3], ['VLOOKUP("c",A1:C3,3,FALSE)', 3], ['VLOOKUP(25,B1:C3,2)', 2], ['VLOOKUP("x",A1:C3,2,0)', '#N/A'],
    ['DATE(2027,1,31)', 46418], ['EDATE(46418,1)', 46446], ['EOMONTH(46418,1)', 46446], ['YEAR(46446)', 2027], ['MONTH(46446)', 2], ['DAY(46446)', 28],
    // A date written as text, a head's, is that day in a sum or a date's function, as Excel reads it; one that is no day stays text.
    ['EDATE("2027-01-31",1)', 46446], ['"2027-01-31"+1', 46419], ['YEAR("2027-01-31")', 2027], ['"2027-02-30"+1', '#VALUE!'], ['"2027-01-31"&""', '2027-01-31'],
    ['LEN("héllo")', 5], ['UPPER(A1)&LOWER("X")', 'Bx'], ['LEFT("Budget",3)&RIGHT("Budget")&MID("Budget",2,2)', 'Budtud'], ['CONCAT(A1,B1,"!")', 'b10!'], ['TRIM("  a   b ")', 'a b'],
  ])) assert.equal(one(formula, cells), expected, formula)
})

test('calc: a loop is told apart, and so are what use it; a chain thousands of cells long is worked out without running out of stack', () => {
  const made = book({ S: { A1: '=B1+1', B1: '=A1+1', C1: '=A1*2', D1: '=IF(FALSE,A1,3)' } })
  calculate(made)
  const cells = made[0].cells
  assert.deepEqual(['A1', 'B1', 'C1', 'D1'].map((ref) => shown(cells.get(ref)?.result)), ['loop', 'loop', 'loop', 3])
  assert.deepEqual(['A1', 'B1', 'C1'].filter((ref) => cells.get(ref)?.loop), ['A1'], 'the cell where the loop closes')
  // Each cell uses the one under it, the first worked out last; and a loop as long.
  const long = /** @type {Record<string, unknown>} */ ({ A20000: 1, C1: '=C20000' })
  for (let row = 1; row < 20000; row++) Object.assign(long, { [`A${row}`]: `=A${row + 1}+1`, [`C${row + 1}`]: `=C${row}+1` })
  const done = results({ S: long })
  assert.equal(done['S!A1'], 20000)
  assert.equal(done['S!C1'], 'loop')
})

test('calc: a changed workbook keeps the results it saved where nothing they use changed, works out the others and says which it did', () => {
  const made = book({ S: { A1: 1, A2: 2, B1: '=A1*10', B2: '=TODAY()+A2', B3: '=TODAY()', B4: '=A2*3' }, T: { A1: "='S'!B1+1" } })
  const [s, t] = made.map((sheet) => sheet.cells)
  Object.assign(/** @type {any} */ (s.get('A1')), { value: 5, changed: true })
  for (const [ref, cached] of /** @type {[string, number][]} */ ([['B1', 10], ['B2', 46000], ['B3', 45998], ['B4', 6]])) Object.assign(/** @type {any} */ (s.get(ref)), { cached })
  calculate(made)
  assert.deepEqual(['B1', 'B2', 'B3', 'B4'].map((ref) => [shown(s.get(ref)?.result), Boolean(s.get(ref)?.dirty)]), [[50, true], [46000, false], [45998, false], [6, false]])
  assert.deepEqual([shown(t.get('A1')?.result), t.get('A1')?.dirty], [51, true], 'across sheets, without a result saved')
})

test('calc: what a cell saves of its result, typed as Excel types it', () => {
  assert.deepEqual(saved(1234.5), ['', '<v>1234.5</v>'])
  assert.deepEqual(saved(0.1 + 0.2, 'x:'), ['', '<x:v>0.3</x:v>'])
  assert.deepEqual(saved('A & <B>'), [' t="str"', '<v>A &amp; &lt;B&gt;</v>'])
  assert.deepEqual(saved(true), [' t="b"', '<v>1</v>'])
  assert.deepEqual(saved(new Fail('#DIV/0!')), [' t="e"', '<v>#DIV/0!</v>'])
  assert.deepEqual(saved(new Fail('')), ['', ''])
  assert.deepEqual(saved(new Fail('loop')), ['', ''])
})

test('calc: what the brain reads of a result: six digits, the whole part whole; nothing for none, nor for text that would end its cell', () => {
  assert.deepEqual([1234567.891, -0.123456789, 0.1 + 0.2, 0, 1e-7 / 3, 2e21].map(readAs), ['1234568', '-0.123457', '0.3', '0', '3.33333e-8', '2e+21'])
  assert.deepEqual([true, false, new Fail('#N/A'), new Fail(''), new Fail('loop'), undefined].map(readAs), ['TRUE', 'FALSE', '#N/A', '', '', ''])
  assert.deepEqual([' short ', 'a → b', '', 'Smith, Ann', 'a;b', 'a|b', 'say "hi"', 'two\nlines'].map(readAs), ['short', 'a → b', '', '', '', '', '', ''])
})

test('calc: what the brain is told: where an error starts, the loops, formulas kept as text and functions Jean doesn’t work out', () => {
  const made = book({ Plan: { A1: 0, B1: '=10/A1', B2: '=B1*2', B3: '=Growth*2', B4: '=C4+1', C4: '=B4', B5: '=TODAY()', B6: '=SUM(A1:A2)' } })
  calculate(made)
  const told = report(made, [['Plan', 'B9', '=WEBSERVICE("https://example.com")']])
  assert.match(told, /Plan!B1 shows #DIV\/0! \(=10\/A1\)/)
  assert.match(told, /Plan!B3 shows #NAME\? \(=Growth\*2\)/)
  assert.doesNotMatch(told, /Plan!B2/, 'an error that comes from another cell is told once, where it starts')
  assert.match(told, /1 more cell shows an error that comes from another\. /)
  assert.match(told, /Plan!B4 \(=C4\+1\)/)
  assert.match(told, /Plan!B9: =WEBSERVICE/)
  assert.match(told, /Fix them before saying the file works\. Excel works out what uses TODAY, which Jean can't check\.$/)
  const fine = book({ S: { A1: 1, B1: '=A1+1' } })
  calculate(fine)
  assert.equal(report(fine), '')
  // A check that came to FALSE is told apart, to say in the answer, as a gap may be the user's: an equality, two figures that should
  // agree; never a threshold, a flag either way, nor a FALSE inside another function.
  const checked = book({ Checks: { A1: 5, B1: 4, C1: '=ROUND(A1-B1,2)=0', C2: '=SUM(A1:B1)=9', C3: '=A1<0', C4: '=A1>=B1', C5: '=A1<>A1', C6: '=IF(A1=B1,TRUE,FALSE)', C7: '=A1=A1', C8: '=AND(A1=B1,TRUE)' } })
  calculate(checked)
  assert.equal(report(checked), 'These checks came to FALSE: Checks!C1 (=ROUND(A1-B1,2)=0). Say so in the answer, and fix those that a mistake in the workbook made FALSE.')
  // A long list is cut, saying how many more.
  const many = book({ S: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`A${i + 1}`, '=1/0'])) })
  calculate(many)
  assert.match(report(many), /S!A10 shows #DIV\/0! \(=1\/0\), and 20 more\./)
})

test('calc: a number typed between formulas that work out from their own row alone, or their own column alone, is told, as Excel flags it', () => {
  const made = book({ P: {
    B2: 10, C2: 20, D2: '=SUM(B2:C2)', B3: 5, C3: 5, D3: 99, B4: 1, C4: 2, D4: '=$B4+C4', B5: '=SUM(B2:B4)', C5: 7, D5: '=SUM(D2:D4)',
    // An input between formulas that read other rows, as a model's are, stays unsaid.
    F2: '=F4*2', F3: 3, F4: '=F3+1', G2: '="F3"', G3: 4, G4: '=G4',
  } })
  calculate(made)
  const told = amid(made)
  assert.equal(told, 'These hold a number typed where the formulas on either side work theirs out, which Excel flags: P!D3 (99); P!C5 (7). Make each a formula like theirs, or leave it empty in a row of words alone.')
  assert.match(report(made, [], [told]), /alone\. Fix them before saying the file works\./)
  assert.equal(amid(book({ S: { A1: 1, B1: '=A1+1' } })), '')
})
