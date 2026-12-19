// SPDX-License-Identifier: MIT
// A workbook's formulas worked out as Excel works them out (D119, D229), so that a file saves their results, which a preview, Quick
// Look and a mail's attachment show, and the brain hears which cells show an error. Numbers, text and booleans; + - * / ^ & and
// comparisons; cells and ranges of any sheet; the functions below. A formula Jean can't read, a function it doesn't know, or one in a
// loop leaves its cell without a result, and those that use it: no number beats a wrong one. Pure, so Node's tests run it.

/** An error Excel shows (#DIV/0!…), or '' for what Jean can't work out, 'loop' for a loop: thrown, it ends a formula as Excel's errors do. */
export class Fail {
  /** @param {string} code */
  constructor(code) { this.code = code }
}
const [UNKNOWN, LOOP, DIV, VALUE, NA, NUM, REF, NAME] = ['', 'loop', '#DIV/0!', '#VALUE!', '#N/A', '#NUM!', '#REF!', '#NAME?'].map((code) => new Fail(code))

/** What a cell holds: undefined when empty. @typedef {number | string | boolean | Fail | undefined} Value */
/** A value, or a range's cells, row by row. @typedef {Value | Value[][]} Got */
/** @typedef {() => Got} Arg */
/**
 * A cell: what it holds, or the formula that works it out (without its "="), with the result a workbook saved (`cached`) and whether it
 * `changed` since. `calculate()` gives each formula its `result` and says whether it is `dirty`, using a cell that changed, closes a
 * `loop`, takes its error from a cell it uses (`inherited`), or uses functions Jean doesn't work out (`missing`).
 * @typedef {{ value?: Value, formula?: string, cached?: Value, changed?: boolean, result?: Value, dirty?: boolean, loop?: boolean, inherited?: boolean, missing?: string[], busy?: boolean, queued?: boolean, done?: boolean, refs?: Place[] }} Cell
 */
/** @typedef {{ name: string, cells: Map<string, Cell> }} Sheet */
/**
 * A rectangle of a sheet's cells, rows from 1 and columns from 0, a whole column down to its sheet's last row; one for all the formulas
 * that name it, with its cells and their values once read. @typedef {{ sheet: Sheet, top: number, left: number, bottom: number, right: number, cells?: (Cell | undefined)[], values?: Value[][] }} Place
 */

// A number, a string, an error, a reference (on a sheet, quoted or not; a cell, a range or whole columns), a function, a name, an operator.
const TOKEN = /\s*(?:(\d+\.?\d*(?:E[-+]?\d+)?|\.\d+(?:E[-+]?\d+)?)|"((?:[^"]|"")*)"|(#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!))|(?:'((?:[^']|'')+)'!|([\p{L}\p{N}_.]+)!)?(?:(\$?[A-Z]{1,3}\$?\d+)(?::(\$?[A-Z]{1,3}\$?\d+))?|(\$?[A-Z]{1,3}):(\$?[A-Z]{1,3}))(?![\p{L}\p{N}_.(!])|([\p{L}_][\p{L}\p{N}_.]*)\(|([\p{L}_][\p{L}\p{N}_.]*)|(<=|>=|<>|[-+*/^&=<>(),%:{};]))/iuy
const LEVEL = /** @type {Record<string, number>} */ ({ '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 })
const TESTS = /** @type {Record<string, (order: number) => boolean>} */ ({ '=': (d) => d === 0, '<>': (d) => d !== 0, '<': (d) => d < 0, '>': (d) => d > 0, '<=': (d) => d <= 0, '>=': (d) => d >= 0 })
const ARITHMETIC = /** @type {Record<string, (x: number, y: number) => number>} */ ({ '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => (y ? x / y : thrown(DIV)), '^': (x, y) => x ** y })
const EPOCH = Date.UTC(1899, 11, 30)
// How deep a formula may use others before the deepest is worked out first, well short of the stack.
const DEPTH = 200

/** "A" → 0, "AA" → 26. @param {string} letters */
export const columnOf = (letters) => [...letters.toUpperCase()].reduce((index, char) => index * 26 + char.charCodeAt(0) - 64, 0) - 1
/** 0 → "A", 26 → "AA". @param {number} index @returns {string} */
export const lettersOf = (index) => (index >= 26 ? lettersOf(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))
/** @param {Fail} fail @returns {never} */
const thrown = (fail) => { throw fail }
/** A number Excel can show, else #NUM!. @param {number} value */
const finite = (value) => (Number.isFinite(value) ? value : thrown(NUM))
/** A range's cells as rows, or a value as one. @param {Got} got @returns {Value[][]} */
const grid = (got) => (Array.isArray(got) ? got : [[got]])
/** A value, a range of one cell read as its value; an error thrown. @param {Got} got @returns {number | string | boolean | undefined} */
const scalar = (got) => ((value) => (value instanceof Fail ? thrown(value) : value))(Array.isArray(got) ? (got.length === 1 && got[0].length === 1 ? got[0][0] : thrown(UNKNOWN)) : got)
/** Text that writes a day (2027-01-31, a head's), as Excel reads it in a sum or a date's function: its count of days; else undefined. @param {string} text */
const asDay = (text, time = /^\d{4}-\d\d-\d\d$/.test(text) ? Date.parse(text) : NaN) => (time >= Date.UTC(1900, 2, 1) && new Date(time).toISOString().startsWith(text) ? (time - EPOCH) / 864e5 : undefined)
/** A number as Excel reads one: TRUE is 1, empty 0, text that reads as a number that number, a day's its count of days. @param {Got} got */
const number = (got) => ((value, read = typeof value === 'string' && value.trim() ? asDay(value.trim()) ?? Number(value.trim().replace(/%$/, '')) / (value.trim().endsWith('%') ? 100 : 1) : NaN) =>
  (typeof value !== 'string' ? Number(value ?? 0) : Number.isFinite(read) ? read : thrown(VALUE)))(scalar(got))
/** Text as Excel writes a value, a number to 15 digits. @param {Got} got */
const text = (got) => ((value) => (typeof value === 'number' ? String(Number(value.toPrecision(15))) : typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : value ?? ''))(scalar(got))
/** @param {Got} got */
const bool = (got) => ((value) => (typeof value === 'string' ? (/^(true|false)$/i.test(value) ? /^t/i.test(value) : thrown(VALUE)) : Boolean(value)))(scalar(got))
/** Numbers come before text, text before booleans. @param {Value} value */
const rank = (value) => (typeof value === 'number' ? 0 : typeof value === 'string' ? 1 : 2)
/** Excel's order: an empty cell is 0, "" or FALSE beside what it is compared with; text case aside. @param {Value} a @param {Value} b @returns {number} */
function compare(a, b) {
  const [x, y] = [a ?? (typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0), b ?? (typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0)]
  const [p, q] = typeof x === 'string' ? [x.toLowerCase(), String(y).toLowerCase()] : [x, y]
  return rank(x) !== rank(y) ? rank(x) - rank(y) : p < q ? -1 : p > q ? 1 : 0
}
/** Each argument's values, a range's cells marked as such. @param {Arg[]} args @returns {[Value, boolean][]} */
const each = (args) => args.flatMap((arg) => ((got) => (Array.isArray(got) ? got.flat().map((value) => /** @type {[Value, boolean]} */ ([value, true])) : [/** @type {[Value, boolean]} */ ([got, false])]))(arg()))
/** A total's numbers: a range's numbers alone, a value given read as a number; an error, the total's. @param {Arg[]} args */
const numbers = (args) => each(args).flatMap(([value, ranged]) => (value instanceof Fail ? thrown(value) : !ranged ? [number(value)] : typeof value === 'number' ? [value] : []))
/** The numbers among values, an error thrown; each argument's number. */
const only = (/** @type {Value[]} */ values) => values.flatMap((value) => (value instanceof Fail ? thrown(value) : typeof value === 'number' ? [value] : [])), all = (/** @type {Arg[]} */ args) => args.map((arg) => number(arg()))
const sum = (/** @type {number[]} */ values) => values.reduce((a, b) => a + b, 0), mean = (/** @type {number[]} */ values) => (values.length ? sum(values) / values.length : thrown(DIV))
/** MIN's or MAX's, 0 when there are no numbers. @param {number[]} values @param {(a: number, b: number) => number} pick */
const extreme = (values, pick) => (values.length ? values.reduce((a, b) => pick(a, b)) : 0)
/** AND's and OR's values: a range's booleans and numbers, a value given read as a boolean. @param {Arg[]} args */
const logicals = (args) => ((values) => (values.length ? values : thrown(VALUE)))(each(args).flatMap(([value, ranged]) => (value instanceof Fail ? thrown(value) : !ranged ? [bool(value)]
  : typeof value === 'number' || typeof value === 'boolean' ? [Boolean(value)] : [])))
/** ROUND, ROUNDUP or ROUNDDOWN: away from zero by `how`, to 15 digits first as Excel rounds. @param {(n: number) => number} how @returns {(args: Arg[]) => number} */
const rounding = (how) => (args) => {
  const [value, digits = 0] = all(args), places = Math.trunc(digits), factor = 10 ** Math.abs(places), done = how(Number((places < 0 ? Math.abs(value) / factor : Math.abs(value) * factor).toPrecision(15)))
  return Math.sign(value) * (places < 0 ? done * factor : done / factor)
}

/** What a criterion of SUMIF or COUNTIF keeps: 5, ">5", "<>rent", "R*" (? and * any letters, ~ before them themselves), "" the empty. @param {Got} given */
function criterion(given) {
  const value = scalar(given), [, op = '=', rest = ''] = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(typeof value === 'string' ? value : '') ?? []
  const wanted = typeof value !== 'string' ? value : rest.trim() && Number.isFinite(Number(rest)) ? Number(rest) : /^(true|false)$/i.test(rest) ? /^t/i.test(rest) : rest
  const like = typeof wanted === 'string' && new RegExp(`^${wanted.replace(/~?[*?]|[.+^$|()[\]{}\\]/g, (w) => (w === '*' ? '.*' : w === '?' ? '.' : `\\${w.at(-1)}`))}$`, 'is')
  const equal = (/** @type {Value} */ cell) => (wanted === '' ? cell === undefined || cell === '' : like ? typeof cell === 'string' && like.test(cell) : cell === wanted)
  return (/** @type {Value} */ cell) => (op === '=' ? equal(cell) : op === '<>' ? !equal(cell) : cell !== undefined && typeof cell === typeof wanted && TESTS[op](compare(cell, wanted)))
}
/** The cells of `target` where each range from `from` meets the criterion after it, up to `to`. @param {Got} target @param {Arg[]} args @param {number} from @param {number} [to] */
function picked(target, args, from, to = args.length) {
  const tests = Array.from({ length: Math.floor((to - from) / 2) }, (_, k) => /** @type {const} */ ([grid(args[from + 2 * k]()).flat(), criterion(args[from + 2 * k + 1]())]))
  return grid(target).flat().filter((_, i) => tests.every(([cells, test]) => test(cells[i])))
}
/** Where a value is in a list, from 0: exactly (0, ? and * as in criteria), the last at most it in a list going up (1), at least it going down (-1). @param {Value} value @param {Value[]} list @param {number} type */
function position(value, list, type) {
  const same = type === 0 && criterion(typeof value === 'string' ? `=${value}` : value)
  const found = same ? list.findIndex((cell) => same(cell)) : list.findLastIndex((cell) => cell !== undefined && rank(cell) === rank(value) && compare(cell, value) * type <= 0)
  return found < 0 ? thrown(NA) : found
}
/** VLOOKUP's, or HLOOKUP's `across`: the cell so many along the line whose first cell is the one sought. @param {Arg[]} a @param {boolean} across */
function lookup(a, across) {
  const cells = grid(a[1]()), lines = across ? cells[0].map((_, col) => cells.map((row) => row[col])) : cells, n = Math.trunc(number(a[2]()))
  const line = lines[position(scalar(a[0]()), lines.map((each) => each[0]), a[3] && !bool(a[3]()) ? 0 : 1)]
  return n < 1 || n > line.length ? thrown(REF) : scalar(line[n - 1])
}
/** The rate at which flows, each so many periods from the first, are worth nothing, by Newton's method from a guess as Excel finds it. @param {number[]} flows @param {number[]} times @param {number} guess */
function rate(flows, times, guess) {
  if (!flows.some((flow) => flow > 0) || !flows.some((flow) => flow < 0)) throw NUM
  for (let r = guess, next = r, step = 0; step < 100 && next > -1; step++, r = next) {
    next = r - sum(flows.map((flow, i) => flow / (1 + r) ** times[i])) / sum(flows.map((flow, i) => (-times[i] * flow) / (1 + r) ** (times[i] + 1)))
    if (Math.abs(next - r) < 1e-12) return next
  }
  throw NUM
}
// Loans, Excel's way round: what is paid out is negative; `type` 1 when paid at each period's start.
/** @param {number[]} args rate, periods, payment, present value, type */
const fv = ([r, n, paid, pv = 0, type = 0]) => (r ? -(pv * (1 + r) ** n + (paid * (1 + r * type) * ((1 + r) ** n - 1)) / r) : -(pv + paid * n))
/** @param {number[]} args rate, periods, present value, future value, type */
const pmt = ([r, n, pv, future = 0, type = 0]) => (r ? (-r * (pv * (1 + r) ** n + future)) / ((1 + r * type) * ((1 + r) ** n - 1)) : -(pv + future) / n)
/** @param {number[]} args rate, period, periods, present value, future value, type */
const ipmt = ([r, per, n, pv, future = 0, type = 0], paid = pmt([r, n, pv, future, type])) => (per === 1 ? (type ? 0 : -pv) : type ? fv([r, per - 2, paid, pv, 1]) - paid : fv([r, per - 1, paid, pv])) * r
/** @param {number[]} args rate, periods, payment, future value, type */
const pv = ([r, n, paid, future = 0, type = 0]) => (r ? -(future + (paid * (1 + r * type) * ((1 + r) ** n - 1)) / r) / (1 + r) ** n : -(future + paid * n))
/** A day's count since 1899-12-30, as Excel counts from March 1900 on. @param {number} year @param {number} month from 0 @param {number} day */
const serial = (year, month, day) => (Date.UTC(year, month, day) - EPOCH) / 864e5
/** A day's year, month from 0 and day. @param {Arg} arg */
const dayOf = (arg) => ((date) => [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()])(new Date(EPOCH + Math.floor(number(arg())) * 864e5))

/** @type {Record<string, (args: Arg[]) => Got>} */
const FUNCTIONS = {
  IF: (a) => (bool(a[0]()) ? a[1]() : a[2] ? a[2]() : false),
  IFS: (a) => { for (let k = 0; k + 1 < a.length; k += 2) if (bool(a[k]())) return a[k + 1](); throw NA },
  IFERROR: (a) => { try { return scalar(a[0]()) } catch (error) { if (error instanceof Fail && error.code.startsWith('#')) return a[1](); throw error } },
  AND: (a) => logicals(a).every(Boolean), OR: (a) => logicals(a).some(Boolean), NOT: (a) => !bool(a[0]()),
  SUM: (a) => sum(numbers(a)), AVERAGE: (a) => mean(numbers(a)), MIN: (a) => extreme(numbers(a), Math.min), MAX: (a) => extreme(numbers(a), Math.max),
  PRODUCT: (a) => extreme(numbers(a), (x, y) => x * y), COUNT: (a) => each(a).filter(([value]) => typeof value === 'number').length, COUNTA: (a) => each(a).filter(([value]) => value !== undefined).length,
  SUMPRODUCT: (a) => ((lists) => sum(lists[0].map((_, i) => lists.reduce((product, list) => product * (typeof list[i] === 'number' ? Number(list[i]) : 0), 1))))(a.map((arg) => grid(arg()).flat())),
  SUMIF: (a) => sum(only(picked((a[2] ?? a[0])(), a, 0, 2))), SUMIFS: (a) => sum(only(picked(a[0](), a, 1))), AVERAGEIF: (a) => mean(only(picked((a[2] ?? a[0])(), a, 0, 2))),
  AVERAGEIFS: (a) => mean(only(picked(a[0](), a, 1))), COUNTIF: (a) => picked(a[0](), a, 0).length, COUNTIFS: (a) => picked(a[0](), a, 0).length,
  ROUND: rounding(Math.round), ROUNDUP: rounding(Math.ceil), ROUNDDOWN: rounding(Math.floor), INT: (a) => Math.floor(number(a[0]())), ABS: (a) => Math.abs(number(a[0]())),
  MOD: (a) => (([x, y]) => (y ? x - y * Math.floor(x / y) : thrown(DIV)))(all(a)), POWER: (a) => (([x, y]) => x ** y)(all(a)), SQRT: (a) => Math.sqrt(number(a[0]())),
  PMT: (a) => pmt(all(a)), IPMT: (a) => ipmt(all(a)), PPMT: (a) => ((args) => pmt([args[0], ...args.slice(2)]) - ipmt(args))(all(a)), FV: (a) => fv(all(a)), PV: (a) => pv(all(a)),
  NPV: (a) => ((r) => sum(numbers(a.slice(1)).map((flow, i) => flow / (1 + r) ** (i + 1))))(number(a[0]())),
  IRR: (a) => ((flows) => rate(flows, flows.map((_, i) => i), a[1] ? number(a[1]()) : 0.1))(only(grid(a[0]()).flat())),
  XIRR: (a) => ((flows, days) => rate(flows, days.map((day) => (day - days[0]) / 365), a[2] ? number(a[2]()) : 0.1))(only(grid(a[0]()).flat()), only(grid(a[1]()).flat())),
  INDEX: (a) => ((cells, [r, c = 1]) => (([row, col]) => (row < 1 || col < 1 ? thrown(row < 0 || col < 0 ? VALUE : UNKNOWN) : row > cells.length || col > cells[0].length ? thrown(REF)
    : scalar(cells[row - 1][col - 1])))(cells.length === 1 && a.length < 3 ? [1, r] : [r, c]))(grid(a[0]()), all(a.slice(1)).map(Math.trunc)),
  MATCH: (a) => position(scalar(a[0]()), grid(a[1]()).flat(), a[2] ? Math.sign(number(a[2]())) : 1) + 1, VLOOKUP: (a) => lookup(a, false), HLOOKUP: (a) => lookup(a, true),
  DATE: (a) => (([year, month, day]) => serial(year < 1900 ? year + 1900 : year, month - 1, day))(all(a)), YEAR: (a) => dayOf(a[0])[0], MONTH: (a) => dayOf(a[0])[1] + 1, DAY: (a) => dayOf(a[0])[2],
  EDATE: (a) => { const [year, month, day] = dayOf(a[0]), to = month + Math.trunc(number(a[1]())); return serial(year, to, Math.min(day, serial(year, to + 1, 0) - serial(year, to, 0))) },
  EOMONTH: (a) => { const [year, month] = dayOf(a[0]); return serial(year, month + Math.trunc(number(a[1]())) + 1, 0) },
  LEN: (a) => text(a[0]()).length, UPPER: (a) => text(a[0]()).toUpperCase(), LOWER: (a) => text(a[0]()).toLowerCase(), TRIM: (a) => text(a[0]()).trim().replace(/ +/g, ' '),
  LEFT: (a) => text(a[0]()).slice(0, a[1] ? number(a[1]()) : 1), RIGHT: (a) => ((value, n) => (n ? value.slice(-n) : ''))(text(a[0]()), a[1] ? number(a[1]()) : 1),
  MID: (a) => ((value, at, n) => value.slice(at - 1, at - 1 + n))(text(a[0]()), number(a[1]()), number(a[2]())), CONCAT: (a) => each(a).map(([value]) => text(value)).join(''), CONCATENATE: (a) => FUNCTIONS.CONCAT(a),
}

/**
 * Works out each formula of a workbook, across its sheets, into its cell's `result`. Once a cell changed, one that saved a result keeps
 * it unless it uses a cell that changed, or one that does. @param {Sheet[]} sheets @param {boolean} [named] the workbook defines names, which Jean doesn't read
 */
export function calculate(sheets, named = false) {
  const bottoms = new Map(sheets.map((sheet) => [sheet, [...sheet.cells.keys()].reduce((most, ref) => Math.max(most, Number(/\d+$/.exec(ref)?.[0])), 0)]))
  const sheetOf = new Map(sheets.flatMap((sheet) => [...sheet.cells.values()].map((cell) => /** @type {[Cell, Sheet]} */ ([cell, sheet]))))
  const changing = [...sheetOf.keys()].some((cell) => cell.changed), columns = /** @type {string[]} */ ([]), places = /** @type {Map<string, Place>} */ (new Map())
  let depth = 0
  /** A place's cells, row by row, found once. @param {Place} place @returns {(Cell | undefined)[]} */
  const cellsIn = (place) => {
    if (place.cells) return place.cells
    const { sheet, top, left, bottom, right } = place, found = []
    for (let row = top; row <= (bottom === Infinity ? bottoms.get(sheet) ?? 0 : bottom); row++) for (let col = left; col <= right; col++) found.push(sheet.cells.get(`${(columns[col] ??= lettersOf(col))}${row}`))
    return (place.cells = found)
  }
  /** A place's values, row by row, read once: a cell's result stays as it is once worked out. @param {Place} place @returns {Value[][]} */
  const read = (place) => (place.values ??= ((values, width) => Array.from({ length: values.length / width }, (_, i) => values.slice(i * width, i * width + width)))(cellsIn(place).map(get), place.right - place.left + 1))
  /** A cell's value, its formula worked out first; one met again on the way there is in a loop. @param {Cell | undefined} cell @returns {Value} */
  const get = (cell) => {
    if (cell?.formula === undefined || cell.done) return cell?.formula === undefined ? cell?.value : cell.result
    if (cell.busy || cell.queued) return (cell.loop = true), LOOP
    if (depth++ > DEPTH) throw (depth--, cell)
    const uses = (/** @type {(other: Cell) => boolean} */ test) => (cell.refs ?? []).some((place) => cellsIn(place).some((other) => other && test(other)))
    try {
      // A cell to work out first goes on up; a slip of Jean's, or a formula too deep for the stack, leaves the cell unknown.
      try { cell.result = scalar(compile(Object.assign(cell, { busy: true, refs: [], missing: [] }))()) ?? 0 } catch (error) { cell.result = error instanceof Fail ? error : error instanceof Error ? UNKNOWN : thrown(/** @type {Fail} */ (error)) }
      Object.assign(cell, { busy: false, done: true, inherited: cell.result instanceof Fail && uses((other) => (other.formula === undefined ? other.value : other.result) instanceof Fail) })
      if (changing) cell.dirty = cell.changed || uses((other) => (get(other), other.changed || Boolean(other.dirty)))
    } catch (deeper) {
      // A cell it uses goes first: this one is worked out again after it.
      Object.assign(cell, { busy: false, done: false })
      throw deeper
    } finally {
      depth--
    }
    return changing && !cell.dirty && cell.cached !== undefined ? (cell.result = cell.cached) : cell.result
  }
  /** A cell's formula made into what works it out, noting the places it names and the functions Jean doesn't know; throws when Jean can't read it. @param {Cell} cell @returns {Arg} */
  const compile = (cell) => {
    const tokens = /** @type {RegExpExecArray[]} */ ([]), scan = new RegExp(TOKEN), sheet = sheetOf.get(cell), refs = cell.refs ?? [], missing = cell.missing ?? []
    for (const source = String(cell.formula).trim(); scan.lastIndex < source.length;) tokens.push(scan.exec(source) ?? thrown(UNKNOWN))
    let i = 0
    const op = () => tokens[i]?.[12] ?? ''
    const close = () => (tokens[i++]?.[12] === ')' ? undefined : thrown(UNKNOWN))
    /** + - * / ^ & and comparisons, each level before those that bind less. @param {number} [min] @returns {Arg} */
    const expression = (min = 1) => {
      let left = unary()
      for (let o = op(); (LEVEL[o] ?? 0) >= min; o = op()) {
        const [a, b] = [left, (i++, expression(LEVEL[o] + 1))]
        left = o === '&' ? () => text(a()) + text(b()) : LEVEL[o] === 1 ? () => TESTS[o](compare(scalar(a()), scalar(b()))) : () => finite(ARITHMETIC[o](number(a()), number(b())))
      }
      return left
    }
    /** As Excel: a minus before ^, and % after. @returns {Arg} */
    const unary = () => {
      const o = op()
      if (o === '-' || o === '+') return (i++, ((inner) => (o === '-' ? () => -number(inner()) : inner))(unary()))
      let node = atom()
      for (; op() === '%'; i++) node = ((inner) => () => number(inner()) / 100)(node)
      return node
    }
    /** @returns {Arg} */
    const atom = () => {
      const t = tokens[i++] ?? thrown(UNKNOWN)
      if (t[1]) return () => Number(t[1])
      if (t[2] !== undefined) return () => t[2].replace(/""/g, '"')
      if (t[3]) return () => thrown(new Fail(t[3].toUpperCase()))
      if (t[6] || t[8]) {
        const name = t[4]?.replace(/''/g, "'") ?? t[5], on = name === undefined ? sheet : sheets.find((each) => each.name.toLowerCase() === name.toLowerCase())
        const ends = [t[6] ?? t[8], t[7] ?? t[9] ?? t[6]].map((ref) => ref.replace(/\$/g, '')), [left, right] = ends.map((ref) => columnOf(/^[A-Z]+/i.exec(ref)?.[0] ?? '')).sort((x, y) => x - y)
        const [top, bottom] = t[8] ? [1, Infinity] : ends.map((ref) => Number(/\d+$/.exec(ref)?.[0])).sort((x, y) => x - y), key = `${on && sheets.indexOf(on)}!${top}:${left}:${bottom}:${right}`
        const place = on && (places.get(key) ?? /** @type {Place} */ (places.set(key, { sheet: on, top, left, bottom, right }).get(key)))
        return place ? (refs.push(place), () => read(place)) : () => thrown(REF)
      }
      if (t[10]) {
        const name = t[10].toUpperCase().replace(/^_XL(FN|WS)\./, ''), args = /** @type {Arg[]} */ ([]), run = FUNCTIONS[name]
        if (op() !== ')') do args.push(op() === ',' || op() === ')' ? () => undefined : expression()); while (op() === ',' && ++i)
        close()
        return run ? () => ((got) => (typeof got === 'number' ? finite(got) : got))(run(args)) : (missing.push(name), () => thrown(UNKNOWN))
      }
      if (t[11]) return /^(true|false)$/i.test(t[11]) ? () => /^t/i.test(t[11]) : () => thrown(named ? UNKNOWN : NAME)
      return t[12] === '(' ? ((inner) => (close(), inner))(expression()) : thrown(UNKNOWN)
    }
    return ((run) => (i < tokens.length ? thrown(UNKNOWN) : run))(expression())
  }
  for (const start of [...sheetOf.keys()].filter((cell) => cell.formula !== undefined)) {
    // A chain longer than the stack is worked out from its deepest cell up; one met again on the way is a loop.
    for (const todo = [start]; todo.length;) {
      const cell = Object.assign(/** @type {Cell} */ (todo.at(-1)), { queued: false })
      try { get(cell), todo.pop() } catch (deeper) { todo.push(Object.assign(/** @type {Cell} */ (deeper), { queued: true })), (cell.queued = true) }
    }
  }
}

/** What a cell saves of its result: its type and its <v>, as Excel types them; nothing for one Jean can't work out. @param {Value} result @param {string} [p] the prefix @returns {[string, string]} */
export function saved(result, p = '') {
  const [type, value] = result instanceof Fail ? ['e', result.code.startsWith('#') ? result.code : ''] : typeof result === 'boolean' ? ['b', result ? '1' : '0']
    : typeof result === 'string' ? ['str', result.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')] : ['', String(Number(Number(result ?? 0).toPrecision(15)))]
  return type === 'e' && !value ? ['', ''] : [type ? ` t="${type}"` : '', `<${p}v>${value}</${p}v>`]
}

/**
 * What the brain reads of a cell's result, after its formula: a number to six digits, its whole part whole, TRUE or FALSE, an error's
 * code; '' for none, and for text that holds what ends a cell in Markdown or CSV, which reading past it would cut. @param {Value} result
 */
export const shown = (result) => (result instanceof Fail ? (result.code.startsWith('#') ? result.code : '') : typeof result === 'boolean' ? (result ? 'TRUE' : 'FALSE') : typeof result === 'number'
  ? String(Number(result.toPrecision(Math.min(21, Math.max(6, Math.floor(Math.log10(Math.abs(result))) + 1))))) : /[|,;\t"\r\n]/.test(result ?? '') ? '' : (result ?? '').trim())

/** A cell as a formula names it, on its sheet. @param {string} name @param {string} ref */
const at = (name, ref) => `${/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) ? name : `'${name.replace(/'/g, "''")}'`}!${ref}`
/** @param {string[]} items */
const listed = (items) => `${items.slice(0, 10).join('; ')}${items.length > 10 ? `, and ${items.length - 10} more` : ''}.`
// A cell or a range's corner a formula names on its own sheet: its column and its row.
const CELL = /(?<![\w.$])\$?([A-Z]{1,3})\$?(\d+)(?![\w(!])/gi

/**
 * Numbers typed where Excel would flag a formula left out of those around it: between two formulas that each work out from their own
 * row alone, as a column of totals across does, or from their own column alone, as a row of totals down does. @param {Sheet[]} sheets
 */
export function amid(sheets) {
  const found = sheets.flatMap(({ name, cells }) => [...cells].flatMap(([ref, { value, formula }]) => {
    const [, letters, row] = /^([A-Z]+)(\d+)$/.exec(ref) ?? [], c = columnOf(letters ?? 'A'), r = Number(row)
    /** Whether the cell this far away works out from its own row (or `down`, column) alone. @param {number} dc @param {number} dr @param {boolean} [down] */
    const own = (dc, dr, down = false, other = cells.get(`${lettersOf(c + dc)}${r + dr}`)?.formula ?? '!', names = [...other.replace(/"[^"]*"/g, '').matchAll(CELL)]) => !other.includes('!') && names.length > 0
      && names.every((match) => (down ? columnOf(match[1]) === c + dc : Number(match[2]) === r + dr))
    return typeof value === 'number' && formula === undefined && ((own(0, -1) && own(0, 1)) || (c > 0 && own(-1, 0, true) && own(1, 0, true))) ? [`${at(name, ref)} (${value})`] : []
  }))
  return found.length ? `These hold a number typed where the formulas on either side work theirs out, which Excel flags: ${listed(found)} Make each a formula like theirs, or leave it empty in a row of words alone.` : ''
}

/** A formula's own operators, what its parentheses and quotes hold left out: an equality's `=` shows in it. @param {string} formula */
export const outer = (formula) => { for (formula = formula.replace(/"(?:[^"]|"")*"/g, '""'); /\([^()]*\)/.test(formula);) formula = formula.replace(/\([^()]*\)/g, ''); return formula }

/**
 * What the brain is told of a workbook's formulas, so that it fixes them before saying the file works: the cells where an error starts,
 * the loops, formulas kept as text, what else was found (`notes`), functions Jean doesn't work out; '' when all is well. Apart, the checks
 * that came to FALSE, to say in the answer, as a gap may be the user's: an equality, two figures that should agree (=ROUND(B4-C4,2)=0);
 * never a threshold (=B4<0), a flag either way, nor an equality inside another function. @param {Sheet[]} sheets
 * @param {[string, string, string][]} [kept] each formula saved as text: its sheet's name, its cell and what it says @param {string[]} [notes]
 */
export function report(sheets, kept = [], notes = []) {
  const cells = sheets.flatMap((sheet) => [...sheet.cells].flatMap(([ref, cell]) => (cell.formula === undefined ? [] : [{ where: at(sheet.name, ref), cell, code: cell.result instanceof Fail ? cell.result.code : null }])))
  const errors = cells.filter(({ code }) => code?.startsWith('#')), first = errors.filter(({ cell }) => !cell.inherited), loops = cells.filter(({ cell }) => cell.loop)
  const missing = [...new Set(cells.flatMap(({ cell, code }) => (code === '' ? cell.missing ?? [] : [])))], more = errors.length - first.length
  const failed = cells.filter(({ cell }) => cell.result === false && /(^|[^<>])=/.test(outer(String(cell.formula))))
  const fix = [
    first.length ? `These cells show an error in Excel: ${listed(first.map(({ where, cell, code }) => `${where} shows ${code} (=${cell.formula})`))}` : '',
    more ? `${more} more ${more === 1 ? 'cell shows' : 'cells show'} an error that comes from another.` : '',
    loops.length ? `These formulas use themselves through the cells they use, a loop Excel warns of: ${listed(loops.map(({ where, cell }) => `${where} (=${cell.formula})`))}` : '',
    kept.length ? `These were saved as text, not formulas, as Jean saves only formulas that work out from the workbook alone: ${listed(kept.map(([name, ref, value]) => `${at(name, ref)}: ${value}`))}` : '',
    ...notes,
  ].filter(Boolean)
  return [...fix, fix.length ? 'Fix them before saying the file works.' : '', missing.length ? `Excel works out what uses ${missing.join(', ')}, which Jean can't check.` : '',
    failed.length ? `These checks came to FALSE: ${listed(failed.map(({ where, cell }) => `${where} (=${cell.formula})`))} Say so in the answer, and fix those that a mistake in the workbook made FALSE.` : ''].filter(Boolean).join(' ')
}
