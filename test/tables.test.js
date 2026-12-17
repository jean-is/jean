// SPDX-License-Identifier: MIT
// Tables' engine (D474, D491): a table's collection.json, its changes.jsonl merged cell by cell, queries,
// undo and export; then the multilingual test set scripts/tables.js measures brains on.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { readZip } from '../app/core/zip.js'
import { createTable, readTable, tableProblems, checkCell, grown, mergeTables, propertyOf, folderOf, reshape, converted, titleOf, ownProblem, kindOf, notesOf, spotOf, arranged, currencyOf, hueOf, hueFor, HUES, propertyFrom, filesOf, MADE, calendarOf, keptViews, viewOf } from '../app/caps/tables/table.js'
import { parseChanges, stringifyChanges, nextAt, stamp, fold, merge, undo, inverse, marked, reading } from '../app/caps/tables/changes.js'
import { query, valueOf, ordered, total, filterOf } from '../app/caps/tables/query.js'
import { toCSV, exportTable, textOf, namesOf, rowNamed, said, amount, digitsOf } from '../app/caps/tables/export.js'
import { fill, rules } from '../app/caps/fill/fill.js'
import { TABLE_CREATE, LINE, EXAMPLES, tableCreate } from '../app/caps/tables/tool.js'
import { renamed } from '../app/caps/tables/formula.js'
import { compile, worked, result } from '../app/caps/formula/engine.js'
import { score, matchNames, STRICT } from '../scripts/tables.js'
import Ajv from 'ajv'

/** @import { Line } from '../app/caps/tables/changes.js' */

const dec = new TextDecoder()
/** A row's ULID, by number. @param {number} n */
const R = (n) => `01K8${String(n).padStart(22, '0')}`
/** 21 October 2026, 09:00 UTC, plus some minutes. @param {number} minutes */
const T = (minutes) => new Date(Date.UTC(2026, 9, 21, 9, minutes)).toISOString()
const TABLE_ID = '01K85Z1T' + 'A'.padStart(18, '0')

const JOBS = {
  name: 'Job applications',
  columns: [
    { name: 'Company', type: 'text' },
    { name: 'Role', type: 'text' },
    { name: 'Status', type: 'status', options: ['Applied', 'Interview', 'Offer', 'Rejected'] },
    { name: 'Applied on', type: 'date' },
    { name: 'Salary', type: 'number' },
    { name: 'Tags', type: 'multi-select', options: ['Remote', 'Paris', 'Startup'] },
    { name: 'Referral', type: 'checkbox' },
  ],
}
const jobs = () => createTable(JOBS, { id: TABLE_ID, author: 'jean', at: T(0) })

/** One line of changes.jsonl. @param {string} row @param {Record<string, unknown>} set @param {string} at @param {string} [by] @returns {Line} */
const line = (row, set, at, by = 'user') => ({ row, set, at, by })

/** Three applications, as Jean made them. */
const BASE = [
  line(R(1), { company: 'Acme', role: 'Designer', status: 'Applied', 'applied-on': '2026-10-01', salary: 52000, tags: ['Remote'] }, T(1), 'jean'),
  line(R(2), { company: 'Globex', role: 'Writer', status: 'Interview', 'applied-on': '2026-09-20', tags: ['Paris', 'Startup'], referral: true }, T(1), 'jean'),
  line(R(3), { company: 'Initech', role: 'Analyst', status: 'Rejected', 'applied-on': '2026-09-02', salary: 48000 }, T(1), 'jean'),
]

/** The rows' cells, by row. @param {Line[]} lines */
const cells = (lines) => Object.fromEntries(fold(lines).map((row) => [row.id, row.cells]))

// ─── collection.json ──────────────────────────────────────────────────────────────

test('createTable: ids from the first names, status steps in groups, a board for the status, and it reads back', () => {
  const table = jobs()
  assert.equal(table.format, 1)
  assert.equal(table.author, 'jean')
  assert.deepEqual(table.properties.map((p) => p.id), ['company', 'role', 'status', 'applied-on', 'salary', 'tags', 'referral'])
  assert.deepEqual(propertyOf(table, 'status')?.options, [{ name: 'Applied', group: 'todo' }, { name: 'Interview', group: 'doing' }, { name: 'Offer', group: 'doing' }, { name: 'Rejected', group: 'done' }])
  assert.deepEqual(table.views, [{ id: 'table', type: 'table' }, { id: 'board', type: 'board', group: 'status' }])
  assert.deepEqual(readTable(JSON.stringify(table)), table)
  assert.equal(folderOf(table), `collections/${TABLE_ID}-job-applications`)
  assert.deepEqual(tableProblems(table), [])
})

test('createTable: names in any script make ids, the same name twice is refused, and brains’ usual words for types are taken', () => {
  const ja = createTable({ name: '応募管理', columns: [{ name: '会社名', type: 'text' }, { name: '応募日', type: 'date' }, { name: '状況', type: 'status', options: ['応募済み', '面接', '内定', '不採用'] }] }, { id: TABLE_ID, author: 'jean', at: T(0) })
  assert.deepEqual(ja.properties.map((p) => p.id), ['会社名', '応募日', '状況'])
  assert.equal(folderOf(ja), `collections/${TABLE_ID}-collection`)
  const ar = createTable({ name: 'طلبات العمل', columns: [{ name: 'اسم الشركة', type: 'string' }, { name: 'الرابط', type: 'url' }, { name: 'مُحال', type: 'boolean' }, { name: 'الوسوم', type: 'multi_select', options: ['عن بعد'] }] }, { id: TABLE_ID, author: 'jean', at: T(0) })
  assert.deepEqual(ar.properties.map((p) => [p.id, p.type]), [['اسم-الشركة', 'text'], ['الرابط', 'link'], ['مُحال', 'checkbox'], ['الوسوم', 'multi-select']])
  assert.throws(() => createTable({ name: 'x', columns: [{ name: 'Date', type: 'date' }, { name: 'date', type: 'text' }] }, { id: TABLE_ID, author: 'jean', at: T(0) }), /two columns are named "date"/i)
  assert.throws(() => createTable({ name: 'x', columns: [{ name: 'When', type: 'calendar' }] }, { id: TABLE_ID, author: 'jean', at: T(0) }), /When.*calendar.*text, number/)
  assert.throws(() => createTable({ name: '', columns: [] }, { id: TABLE_ID, author: 'jean', at: T(0) }), /name/)
})

test('readTable: says what is wrong with a collection.json, and refuses one a newer Jean made', () => {
  const table = jobs()
  const broken = { ...table, properties: [...table.properties, { id: 'company', name: 'Pay', type: 'money' }, { id: 'stage', name: 'Stage', type: 'status', options: [{ name: 'New', group: 'later' }] }], views: [{ id: 'board', type: 'board', group: 'company' }] }
  const problems = tableProblems(/** @type {any} */ (broken))
  assert.ok(problems.some((p) => /Two columns have the id "company"/.test(p)), problems.join('\n'))
  assert.ok(problems.some((p) => /Pay.*money/.test(p)), problems.join('\n'))
  assert.ok(problems.some((p) => /Stage.*New.*todo, doing or done/.test(p)), problems.join('\n'))
  assert.ok(problems.some((p) => /board.*select, status, person or checkbox/.test(p)), problems.join('\n'))
  assert.throws(() => readTable(JSON.stringify(broken)), /money/)
  assert.throws(() => readTable(JSON.stringify({ ...table, format: 2 })), /newer/)
  assert.throws(() => readTable('{'), /JSON/)
})

test('checkCell: each type takes its own values, and nothing can be set in a column Jean works out', () => {
  const table = createTable({ name: 'All', columns: [
    { name: 'Name', type: 'text' }, { name: 'Count', type: 'number' }, { name: 'Kind', type: 'select', options: ['A', 'B'] },
    { name: 'Labels', type: 'multi-select', options: ['x', 'y'] }, { name: 'Step', type: 'status', options: ['To do', 'Done'] },
    { name: 'Due', type: 'date' }, { name: 'Done', type: 'checkbox' }, { name: 'Site', type: 'link' }, { name: 'Mail', type: 'email' },
    { name: 'Phone', type: 'phone' }, { name: 'Who', type: 'person' }, { name: 'Where', type: 'place' }, { name: 'Papers', type: 'files' },
    { name: 'Added', type: 'created-at' },
  ] }, { id: TABLE_ID, author: 'jean', at: T(0) })
  const ok = /** @type {[string, unknown][]} */ ([['name', 'Hi'], ['count', -2.5], ['kind', 'B'], ['labels', ['x', 'y']], ['step', 'Done'], ['due', '2026-10-21'], ['due', '2026-10-21T14:30'],
    ['done', false], ['site', 'https://jean.is/'], ['mail', 'ana@example.org'], ['phone', '+33 6 12 34 56 78'], ['who', 'Ana'], ['where', 'Lyon'],
    ['where', { name: 'Gare de Lyon', lat: 48.84, lon: 2.37 }], ['papers', [{ name: 'CV.pdf', file: `files/${'ab'.repeat(32)}.pdf` }]], ['count', null],
    ['kind', 'C'], ['labels', ['z']]])
  for (const [id, value] of ok) assert.equal(checkCell(/** @type {any} */ (propertyOf(table, id)), value), null, `${id} takes ${JSON.stringify(value)}`)
  const wrong = /** @type {[string, unknown][]} */ ([['name', 3], ['count', '3'], ['count', Infinity], ['kind', ' '], ['labels', 'x'], ['labels', [3]], ['step', 'Doing'],
    ['due', '21/10/2026'], ['due', '2026-02-30'], ['done', 'yes'], ['site', 'javascript:alert(1)'], ['mail', 'ana'], ['phone', 'call me'], ['papers', ['CV.pdf']], ['added', T(0)]])
  for (const [id, value] of wrong) assert.notEqual(checkCell(/** @type {any} */ (propertyOf(table, id)), value), null, `${id} refuses ${JSON.stringify(value)}`)
  assert.match(String(checkCell(/** @type {any} */ (propertyOf(table, 'step')), 'Doing')), /To do, Done/)
})

test('a status a brain gives fewer than two steps is a select, a board groups by it, and a select’s choices grow as values come (D491)', () => {
  const table = createTable({ name: 'Reading', columns: [{ name: 'Book', type: 'text' }, { name: 'Status', type: 'status' }, { name: 'Shelf', type: 'select', options: ['Home'] }] }, { id: TABLE_ID, author: 'jean', at: T(0) })
  assert.deepEqual(propertyOf(table, 'status'), { id: 'status', name: 'Status', type: 'select', options: [] })
  assert.deepEqual(table.views.at(-1), { id: 'board', type: 'board', group: 'status' })
  assert.equal(checkCell(/** @type {any} */ (propertyOf(table, 'status')), 'Reading'), null)
  const more = grown(table, [{ book: 'Dune', status: 'Reading', shelf: 'Home' }, { status: 'Done', shelf: 'Office' }, { status: 'Reading' }], T(5))
  assert.deepEqual(more?.properties.map((property) => property.options?.map((option) => option.name)), [undefined, ['Reading', 'Done'], ['Home', 'Office']])
  assert.equal(more?.changed, T(5))
  assert.equal(grown(/** @type {any} */ (more), [{ status: 'Done', shelf: 'Home' }], T(6)), null)
  assert.equal(createTable({ name: 'One', columns: [{ name: 'Step', type: 'status', options: ['Only'] }] }, { id: TABLE_ID, author: 'jean', at: T(0) }).properties[0].type, 'select')
})

test('reshape: the user renames a table, adds a column of a kind, renames one and takes one away, a name another has numbered, the last column kept', () => {
  const table = createTable({ name: 'Nouveau tableau', columns: [{ name: 'Nom', type: 'text' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  let next = reshape(table, { name: '  Voyages ', add: { name: 'Date', type: 'date' } }, T(1))
  assert.equal(next.name, 'Voyages')
  assert.deepEqual(next.properties.map((p) => [p.id, p.name, p.type]), [['nom', 'Nom', 'text'], ['date', 'Date', 'date']])
  assert.equal(next.changed, T(1))
  assert.deepEqual(tableProblems(next), [])
  // A second column of a kind takes a number; a choice added groups a board, which a second doesn't change.
  next = reshape(reshape(next, { add: { name: 'Date', type: 'date' } }, T(2)), { add: { name: 'Choix', type: 'select' } }, T(3))
  assert.deepEqual(next.properties.map((p) => p.name), ['Nom', 'Date', 'Date 2', 'Choix'])
  assert.deepEqual(next.views.at(-1), { id: 'board', type: 'board', group: 'choix' })
  assert.equal(reshape(next, { add: { name: 'Choix', type: 'select' } }, T(4)).views.length, 2)
  // Renamed to another's name, numbered; to nothing, unchanged; its id never changes.
  next = reshape(reshape(next, { rename: { id: 'date-2', name: 'Retour' } }, T(5)), { rename: { id: 'nom', name: 'Date' } }, T(6))
  assert.deepEqual(next.properties.map((p) => [p.id, p.name]), [['nom', 'Date 2'], ['date', 'Date'], ['date-2', 'Retour'], ['choix', 'Choix']])
  assert.equal(reshape(next, { rename: { id: 'nom', name: '  ' }, name: '' }, T(7)).properties[0].name, 'Date 2')
  // Taken away, it stays in collection.json as removed, its id never given again; the last one stays.
  next = reshape(reshape(next, { remove: 'date' }, T(8)), { add: { name: 'Date', type: 'date' } }, T(9))
  assert.equal(propertyOf(next, 'date')?.deleted, T(8))
  assert.deepEqual(next.properties.filter((p) => !p.deleted).map((p) => [p.id, p.name]), [['nom', 'Date 2'], ['date-2', 'Retour'], ['choix', 'Choix'], ['date-3', 'Date']])
  assert.deepEqual(tableProblems(next), [])
  const one = reshape(table, { remove: 'nom' }, T(10))
  assert.equal(one.properties[0].deleted, undefined)
  // Brought back where it was, numbered as another has its name by then.
  const back = reshape(next, { restore: 'date' }, T(10))
  assert.deepEqual(back.properties.filter((p) => !p.deleted).map((p) => [p.id, p.name]), [['nom', 'Date 2'], ['date', 'Date 3'], ['date-2', 'Retour'], ['choix', 'Choix'], ['date-3', 'Date']])
  assert.deepEqual(reshape(next, { restore: 'nom' }, T(10)).properties, next.properties)
  assert.throws(() => reshape(table, { add: { name: 'X', type: 'colour' } }, T(11)), /isn't a kind of column/)
})

test('reshape: a column moved before or after another, those taken away where they were, an unknown one moving nothing', () => {
  let table = createTable({ name: 'Voyages', columns: [{ name: 'Nom', type: 'text' }, { name: 'Date', type: 'date' }, { name: 'Prix', type: 'number' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  table = reshape(table, { remove: 'date' }, T(1))
  const ids = (/** @type {typeof table} */ one) => one.properties.map((p) => p.id)
  assert.deepEqual(ids(reshape(table, { move: { id: 'prix', to: 'nom', after: false } }, T(2))), ['prix', 'nom', 'date'])
  assert.deepEqual(ids(reshape(table, { move: { id: 'nom', to: 'prix', after: true } }, T(2))), ['date', 'prix', 'nom'])
  assert.deepEqual(ids(reshape(table, { move: { id: 'nom', to: 'gone', after: true } }, T(2))), ['nom', 'date', 'prix'])
  assert.equal(reshape(table, { move: { id: 'prix', to: 'nom', after: false } }, T(2)).changed, T(2))
})

test('reshape: a column inserted at a place among them all, made another kind with its id, name and choices, a board going with its choice, and the rows put in an order', () => {
  const table = createTable({ name: 'Trips', columns: [{ name: 'City', type: 'text' }, { name: 'Stage', type: 'select', options: ['Idea', 'Booked'] }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  // Inserted before the second column, then after the first: removed columns count among them all.
  let next = reshape(reshape(table, { remove: 'city' }, T(1)), { add: { name: 'Country', type: 'text', at: 1 } }, T(2))
  assert.deepEqual(next.properties.map((p) => [p.id, Boolean(p.deleted)]), [['city', true], ['country', false], ['stage', false]])
  // Made a number, a column keeps its id and name; a choice made text takes its board away, and made a choice again, it groups one.
  next = reshape(next, { retype: { id: 'stage', type: 'text' } }, T(3))
  assert.deepEqual(propertyOf(next, 'stage'), { id: 'stage', name: 'Stage', type: 'text' })
  assert.deepEqual(next.views, [{ id: 'table', type: 'table' }])
  next = reshape(next, { retype: { id: 'stage', type: 'select' } }, T(4))
  assert.deepEqual(next.views.at(-1), { id: 'board', type: 'board', group: 'stage' })
  // A status made a choice keeps its steps' names, as choices, and its board.
  const steps = reshape(createTable(JOBS, { id: TABLE_ID, author: 'jean', at: T(0) }), { retype: { id: 'status', type: 'select' } }, T(5))
  assert.deepEqual(propertyOf(steps, 'status')?.options, [{ name: 'Applied' }, { name: 'Interview' }, { name: 'Offer' }, { name: 'Rejected' }])
  assert.deepEqual(steps.views.at(-1), { id: 'board', type: 'board', group: 'status' })
  assert.deepEqual(tableProblems(steps), [])
  assert.throws(() => reshape(table, { retype: { id: 'city', type: 'colour' } }, T(6)), /isn't a kind of column/)
  // Made a status, a choice takes its choices as steps, the first to do and the last done; a status added takes the steps given, and groups a board.
  assert.deepEqual(propertyOf(reshape(table, { retype: { id: 'stage', type: 'status' } }, T(6)), 'stage')?.options, [{ name: 'Idea', group: 'todo' }, { name: 'Booked', group: 'done' }])
  const status = reshape(createTable({ name: 'Trips', columns: [{ name: 'City', type: 'text' }] }, { id: TABLE_ID, author: 'user', at: T(0) }), { add: { name: 'Status', type: 'status', options: ['To do', 'In progress', 'Done'] } }, T(6))
  assert.deepEqual(propertyOf(status, 'status')?.options?.map((option) => option.group), ['todo', 'doing', 'done'])
  assert.deepEqual(status.views.at(-1), { id: 'board', type: 'board', group: 'status' })
  assert.deepEqual(tableProblems(status), [])
  // The rows' order is kept as given, and checked when read.
  const sorted = reshape(table, { order: [R(2), R(1)] }, T(7))
  assert.deepEqual(sorted.order, [R(2), R(1)])
  assert.deepEqual(tableProblems({ ...sorted, order: [1] }), ["The table's order isn't a list of its rows' ids."])
  assert.equal('order' in reshape(table, { name: 'Voyages' }, T(8)), false)
})

test('a choice has a colour, one of seven: its place among its column\'s choices until the person picks one, a step its group\'s look; picked, checked, kept by another kind and by a merge, and a name its own', () => {
  const table = createTable({ name: 'Visits', columns: [{ name: 'Home', type: 'text' }, { name: 'Room', type: 'select', options: ['Living room', 'Kitchen', 'Bedroom', 'Hall', 'Attic', 'Cellar', 'Garage', 'Garden'] }, { name: 'Stage', type: 'status', options: ['To see', 'Seen', 'Signed'] }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const [room, stage] = [propertyOf(table, 'Room'), propertyOf(table, 'Stage')].map((property) => /** @type {import('../app/caps/tables/table.js').Property} */ (property))
  // By its place, the eighth as the first; a step none, nor a choice the column hasn't.
  assert.deepEqual(['Living room', 'Kitchen', 'Garage', 'Garden', 'Shed'].map((name) => hueOf(room, name)), [0, 1, 6, 0, undefined])
  assert.equal(hueOf(stage, 'Seen'), undefined)
  // Picked, it is kept with the choice; picked again as none, it is its place's again.
  const picked = reshape(table, { hue: { id: 'room', name: 'Kitchen', hue: 5 } }, T(1)), kitchen = /** @type {import('../app/caps/tables/table.js').Property} */ (propertyOf(picked, 'Room'))
  assert.deepEqual(kitchen.options?.[1], { name: 'Kitchen', hue: 5 })
  assert.equal(hueOf(kitchen, 'Kitchen'), 5)
  assert.deepEqual(tableProblems(picked), [])
  assert.deepEqual(propertyOf(reshape(picked, { hue: { id: 'room', name: 'Kitchen' } }, T(2)), 'Room')?.options?.[1], { name: 'Kitchen' })
  const stepped = reshape(picked, { hue: { id: 'stage', name: 'Signed', hue: 0 } }, T(2))
  assert.deepEqual(propertyOf(stepped, 'Stage')?.options?.[2], { name: 'Signed', group: 'done', hue: 0 })
  assert.equal(hueOf(/** @type {any} */ (propertyOf(stepped, 'Stage')), 'Signed'), 0)
  // Only one of the seven is a colour.
  for (const hue of [7, -1, 1.5, '2']) assert.match(tableProblems({ ...picked, properties: picked.properties.map((property) => (property.id === 'room' ? { ...property, options: [{ name: 'Kitchen', hue }] } : property)) }).join(), /Room: the choice "Kitchen" has a colour that isn't one of the 7/)
  // Made several choices, its choices keep their colours; so does the newer copy's in a merge.
  assert.deepEqual(propertyOf(reshape(picked, { retype: { id: 'room', type: 'multi-select' } }, T(3)), 'Room')?.options?.[1], { name: 'Kitchen', hue: 5 })
  assert.deepEqual(propertyOf(mergeTables(table, picked), 'Room')?.options?.[1], { name: 'Kitchen', hue: 5 })
  // Taken away, a choice is gone from its column, and no merge with an older copy brings it back until it is given again; given back as they were, the choices are whole again.
  const roomOf = (/** @type {any} */ one) => /** @type {any} */ (propertyOf(one, 'Room')), removed = reshape(picked, { choices: { id: 'room', options: (kitchen.options ?? []).filter((option) => option.name !== 'Kitchen') } }, T(4))
  assert.deepEqual([roomOf(removed).options.some((/** @type {any} */ option) => option.name === 'Kitchen'), roomOf(removed).gone], [false, ['Kitchen']])
  assert.deepEqual(tableProblems(removed), [])
  for (const merged of [mergeTables(removed, picked), mergeTables(picked, removed)]) assert.equal(roomOf(merged).options.some((/** @type {any} */ option) => option.name === 'Kitchen'), false)
  const again = /** @type {any} */ (grown(removed, [{ room: 'Kitchen' }], T(5)))
  assert.deepEqual([roomOf(again).options.at(-1), roomOf(again).gone], [{ name: 'Kitchen' }, []])
  const whole = reshape(removed, { choices: { id: 'room', options: kitchen.options ?? [] } }, T(6))
  assert.deepEqual([roomOf(whole).options, roomOf(whole).gone], [kitchen.options, undefined])
  // A person's face is one of the seven too, the same for a name wherever it is read.
  assert.equal(hueFor('Léa Martin'), hueFor('Léa Martin'))
  for (const name of ['Léa Martin', '田中', 'محمد', '']) assert.ok(Number.isInteger(hueFor(name)) && hueFor(name) >= 0 && hueFor(name) < HUES)
  assert.notEqual(hueFor('Léa Martin'), hueFor('Tom Roy'))
})

test('a picture or a files cell names files the collection keeps in its own folder, by their content: checked, read by their names, and a picture a kind people make, which a brain\'s words for one give too', () => {
  const table = createTable({ name: 'Plants', columns: [{ name: 'Plant', type: 'text' }, { name: 'Photo', type: 'image' }, { name: 'Papers', type: 'files' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const [photo, papers] = ['Photo', 'Papers'].map((name) => /** @type {import('../app/caps/tables/table.js').Property} */ (propertyOf(table, name)))
  assert.deepEqual([photo.type, papers.type], ['picture', 'files'])
  assert.deepEqual(tableProblems(table), [])
  for (const word of ['picture', 'Photo', 'images', 'photos']) assert.equal(propertyFrom({ name: 'x', type: word }, new Set()).type, 'picture', word)
  // table_create's list stays as phase 0 measured it: a picture is none of the kinds it names.
  assert.equal(/** @type {readonly string[]} */ (MADE).includes('picture'), false)
  const kept = { name: 'ficus.png', file: `files/${'ab'.repeat(32)}.png`, type: 'image/png' }
  for (const property of [photo, papers]) {
    for (const value of [[kept], [kept, { name: 'label.jpg', file: `files/${'0f'.repeat(32)}.jpg` }], [], null]) assert.equal(checkCell(property, value), null, JSON.stringify(value))
    // Never a path out of its folder, a name alone, or a file with no name.
    for (const value of [['ficus.png'], [{ name: 'ficus.png' }], [{ file: kept.file }], [{ name: 'x', file: '../settings.json' }], [{ name: 'x', file: `files/../${'ab'.repeat(32)}.png` }], [{ name: 'x', file: 'files/short.png' }], [{ ...kept, type: 3 }], kept]) assert.match(String(checkCell(property, value)), /a list of files/, JSON.stringify(value))
  }
  assert.deepEqual(filesOf([kept, 'x', null, { name: 'y' }]), [kept])
  assert.deepEqual(filesOf(null), [])
  assert.equal(textOf(/** @type {any} */ ({ cells: { photo: [kept, { ...kept, name: 'pot.png' }] } }), photo), 'ficus.png, pot.png')
})

test('a calendar is by a date column, the first until one is picked, its rows lasting until another when one is; a date takes a time of day; checked, and gone with their columns', () => {
  const table = createTable({ name: 'Stays', columns: [{ name: 'Guest', type: 'text' }, { name: 'Arrives', type: 'date' }, { name: 'Leaves', type: 'date' }, { name: 'Paid on', type: 'date' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const ids = (/** @type {import('../app/caps/tables/table.js').Table} */ one) => ((found) => found && [found.date.id, found.until?.id, found.dates.map(({ id }) => id)])(calendarOf(one))
  // By its first date column, lasting until none, with nothing kept.
  assert.deepEqual(ids(table), ['arrives', undefined, ['arrives', 'leaves', 'paid-on']])
  assert.equal(table.views.some((view) => view.type === 'calendar'), false)
  assert.equal(calendarOf(createTable({ name: 'x', columns: [{ name: 'a', type: 'text' }] }, { id: TABLE_ID, author: 'user', at: T(0) })), null)
  // Picked, they are the calendar view's, which merges and reads back.
  const lasting = reshape(table, { calendar: { until: 'leaves' } }, T(1))
  assert.deepEqual(lasting.views.find((view) => view.type === 'calendar'), { id: 'calendar', type: 'calendar', date: 'arrives', until: 'leaves' })
  assert.deepEqual(ids(lasting), ['arrives', 'leaves', ['arrives', 'leaves', 'paid-on']])
  assert.deepEqual(tableProblems(lasting), [])
  assert.deepEqual(ids(mergeTables(table, lasting)), ids(lasting))
  const other = reshape(lasting, { calendar: { date: 'paid-on', until: '' } }, T(2))
  assert.deepEqual(other.views.find((view) => view.type === 'calendar'), { id: 'calendar', type: 'calendar', date: 'paid-on' })
  // A row never lasts until the day it is on, nor a calendar by a column that is no date.
  assert.deepEqual(ids(reshape(lasting, { calendar: { date: 'leaves' } }, T(2))), ['leaves', undefined, ['arrives', 'leaves', 'paid-on']])
  for (const view of [{ date: 'guest' }, { date: 'arrives', until: 'arrives' }, { date: 'arrives', until: 'guest' }, {}]) assert.match(tableProblems({ ...table, views: [...table.views, { id: 'calendar', type: 'calendar', ...view }] }).join(), /a calendar is by a date column/)
  // Its end's column gone, it lasts until none; its own gone or made another kind, it is by the first date again.
  assert.deepEqual(ids(reshape(lasting, { remove: 'leaves' }, T(3))), ['arrives', undefined, ['arrives', 'paid-on']])
  assert.deepEqual(ids(reshape(lasting, { retype: { id: 'arrives', type: 'text' } }, T(3))), ['leaves', undefined, ['leaves', 'paid-on']])
  assert.equal(reshape(lasting, { remove: 'arrives' }, T(3)).views.some((view) => view.type === 'calendar'), false)
  // A date takes a time of day, kept as it becomes a date again from another kind, and only a date does.
  const timed = reshape(table, { time: { id: 'arrives', on: true } }, T(4))
  assert.equal(propertyOf(timed, 'Arrives')?.time, true)
  assert.deepEqual(tableProblems(timed), [])
  assert.equal('time' in /** @type {object} */ (propertyOf(reshape(timed, { time: { id: 'arrives', on: false } }, T(5)), 'Arrives')), false)
  assert.equal('time' in /** @type {object} */ (propertyOf(reshape(timed, { retype: { id: 'arrives', type: 'text' } }, T(5)), 'Arrives')), false)
  assert.equal(propertyOf(reshape(table, { time: { id: 'guest', on: true } }, T(5)), 'Guest')?.time, undefined)
  assert.match(tableProblems({ ...table, properties: table.properties.map((property) => (property.id === 'guest' ? { ...property, time: true } : property)) }).join(), /Guest: only a date takes a time/)
  assert.equal(propertyFrom({ name: 'When', type: 'date', time: true }, new Set()).time, true)
})

test('a number is money in a currency or a share (D752): from a brain\'s format or its money type, checked, changed from its head, and written so', () => {
  const made = createTable({ name: 'Budget', columns: [{ name: 'Item', type: 'text' }, { name: 'Cost', type: 'number', format: 'money', currency: 'EUR' }, { name: 'Tip', type: 'money', currency: 'JPY' },
    { name: 'Done', type: 'number', format: 'percent' }, { name: 'Count', type: 'number', format: 'pounds' }, { name: 'Note', type: 'text', format: 'money' }] }, { id: '01K85Z1T00000000000000000A', author: 'jean', at: '2026-11-14T09:00:00.000Z' })
  assert.deepEqual(made.properties.map(({ format, currency }) => [format, currency]), [[undefined, undefined], ['money', 'EUR'], ['money', 'JPY'], ['percent', undefined], [undefined, undefined], [undefined, undefined]])
  assert.match(tableProblems({ ...made, properties: [...made.properties, { id: 'x', name: 'X', type: 'text', format: 'money' }] }).join(), /only a number is money or a share/)
  assert.match(tableProblems({ ...made, properties: [...made.properties, { id: 'y', name: 'Y', type: 'number', format: 'money', currency: 'euro' }] }).join(), /ISO 4217/)
  // From the head: money in another currency, a share, then plain again; another kind loses it.
  const at = '2026-11-14T10:00:00.000Z', cost = (/** @type {any} */ table) => table.properties.find((/** @type {any} */ one) => one.id === 'cost')
  assert.deepEqual(cost(reshape(made, { number: { id: 'cost', format: 'money', currency: 'USD' } }, at)), { id: 'cost', name: 'Cost', type: 'number', format: 'money', currency: 'USD' })
  assert.deepEqual(cost(reshape(made, { number: { id: 'cost', format: 'percent', currency: 'USD' } }, at)), { id: 'cost', name: 'Cost', type: 'number', format: 'percent' })
  assert.deepEqual(cost(reshape(made, { number: { id: 'cost' } }, at)), { id: 'cost', name: 'Cost', type: 'number' })
  assert.deepEqual(cost(reshape(made, { retype: { id: 'cost', type: 'text' } }, at)), { id: 'cost', name: 'Cost', type: 'text' })
  // As the language writes it: money in its currency, a share of a hundred, plain numbers with their column's decimals.
  const row = (/** @type {Record<string, unknown>} */ cells) => /** @type {any} */ ({ cells })
  assert.equal(said(row({ cost: 480 }), cost(made), { locales: ['en'] }), '€480.00')
  assert.equal(said(row({ cost: 480 }), cost(made), { locales: ['fr'] }), '480,00\u00a0€')
  assert.equal(amount(1234, made.properties[2], ['ja']), '￥1,234')
  assert.equal(amount(12.5, made.properties[3], ['en']), '12.5%')
  const count = made.properties[4], rows = [row({ count: 1.5 }), row({ count: 2.25 }), row({ count: 3 }), row({ count: 0.12345 })]
  assert.equal(digitsOf(rows.slice(0, 3), count), 2)
  assert.equal(digitsOf(rows, count), 3)
  assert.equal(said(rows[2], count, { locales: ['en'], digits: 2 }), '3.00')
  // Out: a workbook keeps a share as a percentage; CSV writes the number.
  assert.equal(toCSV(made, [row({ item: 'Venue', cost: 480, done: 25 })]).split('\r\n')[1], 'Venue,480,,25,,')
})

test('currencyOf: a region\'s currency, the euro where it is and where nothing says', () => {
  assert.deepEqual(['US', 'GB', 'JP', 'FR', 'DE', 'CH', 'SA', 'MA', 'IN', 'CN', 'CL', 'UY', 'QQ', ''].map(currencyOf), ['USD', 'GBP', 'JPY', 'EUR', 'EUR', 'CHF', 'SAR', 'MAD', 'INR', 'CNY', 'CLP', 'UYU', 'EUR', 'EUR'])
})

test('converted: a value as a column of another kind holds it, or nothing, so that the cell stays as it was', () => {
  const column = (/** @type {any} */ type) => ({ id: 'x', name: 'X', type })
  assert.equal(converted(column('number'), '1 234,5'), 1234.5)
  assert.equal(converted(column('number'), 'about ten'), undefined)
  assert.equal(converted(column('text'), 12), '12')
  assert.equal(converted(column('text'), ['Rome', 'Oslo']), 'Rome, Oslo')
  assert.equal(converted(column('text'), { name: 'Lyon', lat: 45.76 }), 'Lyon')
  assert.equal(converted(column('text'), true), undefined)
  assert.deepEqual(converted(column('multi-select'), 'Rome, Oslo، Kyoto'), ['Rome', 'Oslo', 'Kyoto'])
  assert.equal(converted(column('select'), ['Rome']), 'Rome')
  assert.equal(converted(column('date'), '2026-10-21T09:00:00.000Z'), '2026-10-21T09:00:00.000Z')
  assert.equal(converted(column('date'), 'Tuesday'), undefined)
  assert.equal(converted(column('link'), 'https://example.test/'), 'https://example.test/')
  assert.equal(converted(column('email'), 'not an address'), undefined)
  assert.equal(converted(column('checkbox'), 'yes'), undefined)
  assert.equal(converted(column('text'), null), undefined)
  assert.equal(converted(column('text'), '  '), undefined)
})

test('a relation is to a collection by its place, this one or another, each cell one of its rows: added and made with it, checked, converted from names, and its rows named, sorted, filtered and written out by their names', () => {
  const companies = createTable({ name: 'Companies', columns: [{ name: 'Founded', type: 'number' }, { name: 'Name', type: 'text' }] }, { id: '01K85Z1T' + 'B'.padStart(18, '0'), author: 'user', at: T(0) })
  const OTHER = folderOf(companies)
  const firms = fold([line(R(11), { name: 'Globex', founded: 1989 }, T(1)), line(R(12), { name: 'Acme' }, T(2)), line(R(13), { name: 'Initech' }, T(3)), line(R(14), { name: 'initech' }, T(4))])
  // The row's name is its first text column's, else its first column's.
  assert.equal(titleOf(companies)?.id, 'name')
  assert.equal(titleOf(createTable({ name: 'Years', columns: [{ name: 'Year', type: 'number' }] }, { id: TABLE_ID, author: 'user', at: T(0) }))?.id, 'year')
  const names = namesOf(companies, firms)
  assert.deepEqual([...names.values()], ['Globex', 'Acme', 'Initech', 'initech'])
  // A row by its id, or alone by its name in any case; none, or two of that name, is no row.
  assert.equal(rowNamed(firms, names, R(12)), R(12))
  assert.equal(rowNamed(firms, names, ' ACME '), R(12))
  assert.equal(rowNamed(firms, names, 'Initech'), undefined)
  assert.equal(rowNamed(firms, names, 'Hooli'), undefined)
  assert.equal(rowNamed(firms, names, ''), undefined)
  assert.equal(rowNamed(firms, names, 12), 12)
  // Added, it names its collection, and can't go without one; a collection.json that forgets it says so.
  let table = reshape(jobs(), { add: { name: 'Employer', type: 'relation', collection: OTHER } }, T(5))
  const employer = /** @type {any} */ (propertyOf(table, 'employer'))
  assert.deepEqual(employer, { id: 'employer', name: 'Employer', type: 'relation', collection: OTHER })
  assert.deepEqual(tableProblems(table), [])
  assert.throws(() => reshape(jobs(), { add: { name: 'Employer', type: 'relation' } }, T(5)), /a relation names its collection/)
  assert.deepEqual(tableProblems({ ...table, properties: table.properties.map((p) => (p.id === 'employer' ? { ...p, collection: 'Companies' } : p)) }), ['Employer: a relation names its collection by its place.'])
  // Its cell holds a row's id, or nothing.
  assert.equal(checkCell(employer, R(12)), null)
  assert.equal(checkCell(employer, null), null)
  assert.match(String(checkCell(employer, ['Acme'])), /takes a row of its collection, by its name or its id/)
  // Made one, a text column keeps its id and name, each cell the row of its name; made text again, each the row's name; made a relation
  // to this collection itself, its id.
  table = reshape(table, { retype: { id: 'company', type: 'relation', collection: OTHER } }, T(6))
  assert.deepEqual(propertyOf(table, 'company'), { id: 'company', name: 'Company', type: 'relation', collection: OTHER })
  const company = /** @type {any} */ (propertyOf(table, 'company'))
  const named = (/** @type {string} */ name) => rowNamed(firms, names, name)
  assert.equal(converted(company, 'acme', named), R(12))
  assert.equal(converted(company, 'Initech', named), undefined)
  assert.equal(converted(company, 'Acme'), undefined)
  assert.equal(converted({ id: 'x', name: 'X', type: 'text' }, valueOf(fold([line(R(1), { company: R(11) }, T(7))])[0], company, names)), 'Globex')
  assert.equal(reshape(table, { retype: { id: 'company', type: 'relation', collection: folderOf(table) } }, T(8)).properties[0].collection, folderOf(table))
  assert.equal('collection' in reshape(table, { retype: { id: 'company', type: 'text' } }, T(8)).properties[0], false)
  // Read with its rows' names, a cell is its row's name, none when that row is gone, its id without them; sorted and filtered by
  // those names, and written out as them.
  const rows = fold([line(R(1), { role: 'Designer', company: R(13) }, T(9)), line(R(2), { role: 'Writer', company: R(12) }, T(10)), line(R(3), { role: 'Analyst', company: R(19) }, T(11)), line(R(4), { role: 'Clerk' }, T(12))])
  assert.deepEqual(rows.map((row) => valueOf(row, company, names)), ['Initech', 'Acme', null, null])
  assert.equal(valueOf(rows[0], company), R(13))
  assert.equal(textOf(rows[1], company, { names }), 'Acme')
  assert.deepEqual(query(table, rows, { sort: [{ property: 'Company' }], names }).rows.map((row) => row.cells.role), ['Writer', 'Designer', 'Analyst', 'Clerk'])
  assert.deepEqual(query(table, rows, { filter: { property: 'company', op: 'is', value: 'acme' }, names }).rows.map((row) => row.cells.role), ['Writer'])
  assert.equal(toCSV(table, rows.slice(0, 2), { names }).split('\r\n')[1].split(',')[0], 'Initech')
})

test('the table view keeps the filter\'s rules, the columns hidden and what each foot works out, checked, and a foot sums numbers or gives the share filled, a box\'s ticked', () => {
  const table = reshape(jobs(), { view: { filter: { and: [{ property: 'salary', op: 'greater-than', value: 50000 }] }, hidden: ['tags'], calculate: { salary: 'sum' } } }, T(1))
  assert.deepEqual(table.views[0], { id: 'table', type: 'table', filter: { and: [{ property: 'salary', op: 'greater-than', value: 50000 }] }, hidden: ['tags'], calculate: { salary: 'sum' } })
  assert.deepEqual(table.views[1], jobs().views[1])
  assert.deepEqual(reshape(table, { view: { calculate: { salary: undefined } } }, T(2)).views[0].filter, table.views[0].filter)
  // A change made from the view as it is by then.
  assert.deepEqual(reshape(table, { view: ({ hidden = [] }) => ({ hidden: [...hidden, 'role'] }) }, T(3)).views[0].hidden, ['tags', 'role'])
  assert.deepEqual(readTable(JSON.stringify(table)), table)
  assert.ok(tableProblems({ ...table, views: [{ id: 'table', type: 'table', filter: { and: [{ property: 'pay', op: 'is' }] } }] }).some((p) => /filters by a column the table hasn't: "pay"/.test(p)))
  const rows = fold(BASE)
  assert.deepEqual(query(table, rows, { filter: /** @type {any} */ (table.views[0].filter) }).rows.map((row) => row.id), [R(1)])
  const [salary, referral, role] = ['salary', 'referral', 'role'].map((id) => /** @type {any} */ (propertyOf(table, id)))
  assert.equal(total(rows, salary, 'sum'), 100000)
  assert.equal(total(rows, salary, 'percent'), 2 / 3)
  assert.equal(total(rows, referral, 'percent'), 1 / 3)
  assert.equal(total(rows, role, 'percent'), 1)
  assert.equal(total([], salary, 'percent'), 0)
})

test('views the person keeps, each a name and what it shows: the collection\'s own arrangement kept under a name, itself whole again; one arranged on its own, renamed, and taken away for every copy; what a person arranged since shows over its view; rows sorted by a view\'s column, and a rule on the person themselves', () => {
  const referred = { and: [{ property: 'referral', op: /** @type {const} */ ('is'), value: true }] }, bySalary = [{ property: 'salary', direction: /** @type {const} */ ('descending') }]
  const arranged = reshape(jobs(), { view: { group: 'status', filter: referred, hidden: ['tags'], sort: bySalary, calculate: { salary: 'sum' } } }, T(1))
  assert.deepEqual(keptViews(arranged), [])
  const kept = reshape(arranged, { keep: { name: ' Referred ', type: 'board' } }, T(2)), [view] = keptViews(kept)
  assert.deepEqual(view, { id: 'v20261021090200000', type: 'board', name: 'Referred', group: 'status', filter: referred, hidden: ['tags'], sort: bySalary, calculate: { salary: 'sum' } })
  // The collection's own is whole again, its feet as they were; what its board is by stays.
  assert.deepEqual(kept.views[0], { id: 'table', type: 'table', calculate: { salary: 'sum' } })
  assert.deepEqual(kept.views[1], jobs().views[1])
  assert.deepEqual(tableProblems(kept), [])
  assert.deepEqual(readTable(JSON.stringify(kept)), kept)
  // A view by its id, else the collection's own, which what its board is by never stands for; with what was arranged since over it.
  assert.deepEqual(viewOf(kept, view.id), view)
  assert.deepEqual(viewOf(kept, 'none'), kept.views[0])
  assert.deepEqual(viewOf(kept, 'board'), kept.views[0])
  assert.deepEqual(viewOf(kept, view.id, { [view.id]: { type: 'table', hidden: [] }, table: { group: 'tags' } }), { ...view, type: 'table', hidden: [] })
  assert.deepEqual(viewOf(kept, 'none', { table: { group: 'tags' } }), { ...kept.views[0], group: 'tags' })
  // A view proposed to this person, among theirs under an id of its own, shows as a view; never in place of one kept or of the collection's own.
  assert.deepEqual(viewOf(kept, 'p1', { p1: { name: 'Remote', type: 'board', group: 'status' } }), { id: 'p1', type: 'board', name: 'Remote', group: 'status' })
  assert.deepEqual(viewOf(kept, 'p1', { p1: { group: 'status' } }), kept.views[0])
  assert.deepEqual(viewOf(kept, 'table', { table: { name: 'All' } }).id, 'table')
  // Arranged on its own, the collection's as it was; kept again at the same moment, an id of its own; from a view with what was arranged since, that view as it was.
  const shown = reshape(kept, { view: { hidden: [] }, of: view.id }, T(3))
  assert.deepEqual([viewOf(shown, view.id).hidden, shown.views[0]], [[], kept.views[0]])
  const twice = reshape(kept, { keep: { name: 'Again', type: 'table' } }, T(2))
  assert.equal(new Set(twice.views.map((one) => one.id)).size, 4)
  const mine = reshape(kept, { keep: { name: 'Mine', type: 'calendar', from: view.id, filter: { and: [] } } }, T(4))
  assert.deepEqual(keptViews(mine).map((one) => [one.name, one.type, one.filter?.and.length, one.group]), [['Referred', 'board', 1, 'status'], ['Mine', 'calendar', 0, 'status']])
  assert.deepEqual(tableProblems(mine), [])
  assert.equal(reshape(kept, { keep: { name: ' ', type: 'table' } }, T(4)).views.length, 3)
  // The collection's own kept with what one person arranged over it stays as it is for the others.
  const over = reshape(arranged, { keep: { name: 'Hidden less', type: 'table', hidden: [] } }, T(4))
  assert.deepEqual([over.views[0], keptViews(over)[0].hidden, keptViews(over)[0].group], [arranged.views[0], [], 'status'])
  assert.deepEqual(reshape(arranged, { keep: { name: 'Averages', type: 'table', calculate: { salary: 'average' } } }, T(4)).views[0], arranged.views[0])
  // What a view is told to hold no more, as nothing or none, it no longer has; its id stays its own.
  assert.deepEqual(reshape(kept, { view: () => /** @type {any} */ ({ group: null, filter: undefined, hidden: null, id: 'other' }), of: view.id }, T(4)).views[2], { id: view.id, type: 'board', name: 'Referred', sort: bySalary, calculate: { salary: 'sum' } })
  assert.deepEqual(keptViews(reshape(arranged, { keep: /** @type {any} */ ({ name: 'Flat', type: 'table', group: null }) }, T(4)))[0].group, undefined)
  // Renamed, never the collection's own; taken away, it keeps its id and when, so that no copy brings it back.
  assert.equal(keptViews(reshape(kept, { named: { id: view.id, name: ' Friends ' } }, T(5)))[0].name, 'Friends')
  assert.deepEqual(reshape(kept, { named: { id: 'table', name: 'All' } }, T(5)).views, kept.views)
  const dropped = reshape(kept, { drop: view.id }, T(6))
  assert.deepEqual([keptViews(dropped), dropped.views[2]], [[], { id: view.id, type: 'board', name: 'Referred', deleted: T(6) }])
  assert.deepEqual(reshape(kept, { drop: 'table' }, T(6)).views, kept.views)
  assert.deepEqual([tableProblems(dropped), readTable(JSON.stringify(dropped))], [[], dropped])
  for (const other of [{ ...kept, changed: T(5) }, { ...kept, changed: T(9) }]) {
    assert.deepEqual(keptViews(mergeTables(dropped, other)), [])
    assert.deepEqual(mergeTables(dropped, other).views, mergeTables(other, dropped).views)
  }
  assert.deepEqual(keptViews(mergeTables(twice, mine)).map((one) => one.name).sort(), ['Again', 'Mine', 'Referred'])
  // Checked: a name of its own words; shown as a board or a calendar whatever its columns, as a table where they have nothing to show.
  assert.ok(tableProblems({ ...kept, views: [...kept.views, { id: 'v2', type: 'table', name: ' ' }] }).some((problem) => /needs a name/.test(problem)))
  assert.deepEqual(tableProblems({ ...kept, views: [...kept.views, { id: 'v2', type: 'board', name: 'Lanes' }, { id: 'v3', type: 'calendar', name: 'Days' }] }), [])
  assert.deepEqual(keptViews(reshape(kept, { remove: 'status' }, T(7))).map((one) => one.name), ['Referred'])
  // Its rows: those its rules keep, sorted by its column, empty cells last.
  const rows = fold(BASE)
  assert.deepEqual(filterOf(kept, view), referred.and)
  assert.deepEqual(filterOf(kept), [])
  assert.deepEqual(query(kept, rows, { sort: view.sort }).rows.map((row) => row.id), [R(1), R(3), R(2)])
  assert.deepEqual(query(kept, rows, { filter: { and: filterOf(kept, view) }, sort: view.sort }).rows.map((row) => row.id), [R(2)])
  // A rule on the person themselves, by the name they go by here, in any case; none where they have no name.
  const staffed = reshape(jobs(), { add: { name: 'Recruiter', type: 'person' } }, T(1)), people = fold([...BASE, line(R(1), { recruiter: 'Léa' }, T(2)), line(R(2), { recruiter: 'Tom' }, T(2))])
  const me = { property: 'recruiter', op: /** @type {const} */ ('is'), value: { me: true } }
  assert.deepEqual(query(staffed, people, { filter: me, me: 'LÉA' }).rows.map((row) => row.id), [R(1)])
  assert.deepEqual(query(staffed, people, { filter: { ...me, op: 'is-not' }, me: 'Léa' }).rows.map((row) => row.id), [R(2), R(3)])
  assert.deepEqual(query(staffed, people, { filter: me }).rows, [])
  assert.deepEqual(filterOf(reshape(staffed, { view: { filter: { and: [me] } } }, T(3))), [me])
})

test('ordered: the rows the order names first, as it names them, then the others as they were made; an id of no row changes nothing', () => {
  const rows = fold([1, 2, 3, 4].map((n) => ({ row: R(n), set: { name: `Row ${n}` }, at: T(n), by: 'user' })))
  assert.deepEqual(ordered(rows, [R(3), R(9), R(1)]).map((row) => row.id), [R(3), R(1), R(2), R(4)])
  assert.deepEqual(ordered(rows).map((row) => row.id), [R(1), R(2), R(3), R(4)])
})

test('mergeTables: two copies that each added a column keep both; the same column changed on both, the newer copy’s wins; a removed column stays removed', () => {
  const base = jobs()
  const a = { ...base, changed: T(10), properties: [...base.properties, { id: 'recruiter', name: 'Recruiter', type: /** @type {const} */ ('person') }] }
  const b = { ...base, changed: T(11), properties: [...base.properties.map((p) => (p.id === 'role' ? { ...p, name: 'Position' } : p.id === 'salary' ? { ...p, deleted: T(11) } : p)), { id: 'link', name: 'Link', type: /** @type {const} */ ('link') }] }
  const merged = mergeTables(a, b)
  assert.deepEqual(merged, mergeTables(b, a))
  assert.deepEqual(merged.properties.map((p) => p.id), ['company', 'role', 'status', 'applied-on', 'salary', 'tags', 'referral', 'link', 'recruiter'])
  assert.equal(propertyOf(merged, 'role')?.name, 'Position')
  assert.equal(propertyOf(merged, 'salary')?.deleted, T(11))
  assert.equal(merged.changed, T(11))
  // An option added on each copy: both stay, so no cell's value loses its option.
  const c = { ...base, changed: T(12), properties: base.properties.map((p) => (p.id === 'tags' ? { ...p, options: [...(p.options ?? []), { name: 'Lyon' }] } : p)) }
  const d = { ...base, changed: T(13), properties: base.properties.map((p) => (p.id === 'tags' ? { ...p, options: [...(p.options ?? []), { name: 'Berlin' }] } : p)) }
  assert.deepEqual(propertyOf(mergeTables(c, d), 'tags')?.options?.map((o) => o.name), ['Remote', 'Paris', 'Startup', 'Berlin', 'Lyon'])
})

// ─── changes.jsonl ───────────────────────────────────────────────────────────

test('parseChanges: a line per change, a half-written last line and lines that aren’t changes are left out', () => {
  const text = `${stringifyChanges(BASE)}{"row":"${R(4)}","set":{"company":"Hoo`
  assert.deepEqual(parseChanges(text), BASE)
  assert.deepEqual(parseChanges(`${JSON.stringify(BASE[0])}\nnot json\n{"row":"${R(5)}","at":"yesterday","by":"user","set":{}}\n{"at":"${T(2)}","by":"user","set":{}}\n`), [BASE[0]])
  assert.equal(stringifyChanges([]), '')
})

test('fold: each cell is its latest change, rows come in the order they were made, each with who made and changed it when', () => {
  const lines = [...BASE, line(R(1), { status: 'Interview' }, T(3)), line(R(1), { status: 'Offer', salary: 55000 }, T(5), 'jean'), line(R(1), { status: 'Rejected' }, T(4))]
  const rows = fold(lines)
  assert.deepEqual(rows.map((row) => row.id), [R(1), R(2), R(3)])
  assert.equal(rows[0].cells.status, 'Offer')
  assert.equal(rows[0].cells.salary, 55000)
  assert.deepEqual(rows[0].created, { at: T(1), by: 'jean' })
  assert.deepEqual(rows[0].changed, { at: T(5), by: 'jean' })
  assert.deepEqual(rows[0].stamps.role, { at: T(1), by: 'jean' })
  // In any order, the same rows.
  assert.deepEqual(fold([...lines].reverse()), rows)
  // null clears a cell.
  assert.equal('salary' in cells([...lines, line(R(1), { salary: null }, T(6))])[R(1)], false)
})

test('nextAt and stamp: a change is stamped after every change the copy has seen, even when its clock is behind, and a change’s lines share their stamp', () => {
  assert.equal(nextAt([], Date.parse(T(7))), T(7))
  assert.equal(nextAt(BASE, Date.parse(T(0))), new Date(Date.parse(T(1)) + 1).toISOString())
  const lines = stamp(BASE, [{ row: R(1), set: { status: 'Interview' } }, { row: R(2), delete: true }], { by: 'jean', now: Date.parse(T(2)), why: 'The user said Acme called back and Globex is closed.' })
  assert.deepEqual(lines, [
    { row: R(1), set: { status: 'Interview' }, at: T(2), by: 'jean', why: 'The user said Acme called back and Globex is closed.' },
    { row: R(2), delete: true, at: T(2), by: 'jean', why: 'The user said Acme called back and Globex is closed.' },
  ])
})

test('merge: two copies edited offline at the same time keep every change, whichever merges into which, and merging again changes nothing', () => {
  // Synced, then each copy goes on alone.
  const a = [...BASE, ...stamp(BASE, [{ row: R(1), set: { role: 'Lead designer' } }, { row: R(4), set: { company: 'Umbrella', status: 'Applied' } }], { by: 'user', now: Date.parse(T(10)) })]
  const b = [...BASE, ...stamp(BASE, [{ row: R(1), set: { salary: 60000 } }, { row: R(5), set: { company: 'Hooli', status: 'Applied' } }], { by: 'jean', now: Date.parse(T(10)) })]
  const merged = merge(a, b)
  assert.deepEqual(merged, merge(b, a))
  assert.deepEqual(merge(merged, a), merged)
  assert.deepEqual(merge(a, a), merge(a, []))
  assert.equal(merged.length, BASE.length + 4)
  const rows = cells(merged)
  // Made at the same moment, the rows come in their authors' order.
  assert.deepEqual(Object.keys(rows), [R(1), R(2), R(3), R(5), R(4)])
  assert.equal(rows[R(1)].role, 'Lead designer')
  assert.equal(rows[R(1)].salary, 60000)
  // A line written by hand, its keys in another order, is the same line.
  assert.equal(merge(merged, [JSON.parse(JSON.stringify({ by: 'jean', at: T(1), set: BASE[0].set, row: R(1) }))]).length, merged.length)
})

test('merge: the same cell edited on both copies, the later change wins; at the same moment, the author, then the value, settle it the same way everywhere', () => {
  const a = [...BASE, line(R(1), { status: 'Interview' }, T(10))]
  const b = [...BASE, line(R(1), { status: 'Rejected' }, T(11))]
  assert.equal(cells(merge(a, b))[R(1)].status, 'Rejected')
  assert.equal(cells(merge(b, a))[R(1)].status, 'Rejected')
  // At the same millisecond: 'user' comes after 'jean'.
  const c = [...BASE, line(R(1), { status: 'Offer' }, T(12), 'user')]
  const d = [...BASE, line(R(1), { status: 'Interview' }, T(12), 'jean')]
  assert.equal(cells(merge(c, d))[R(1)].status, 'Offer')
  assert.equal(cells(merge(d, c))[R(1)].status, 'Offer')
  // The same author on two devices at the same millisecond: the greater value, as JSON.
  const e = [...BASE, line(R(1), { status: 'Interview' }, T(12))]
  const f = [...BASE, line(R(1), { status: 'Applied' }, T(12))]
  assert.equal(cells(merge(e, f))[R(1)].status, 'Interview')
  assert.equal(cells(merge(f, e))[R(1)].status, 'Interview')
})

test('merge: a row deleted on one copy and edited on the other stays deleted if the edit came first, and comes back whole if it came after', () => {
  const deleted = [...BASE, { row: R(1), delete: true, at: T(20), by: 'user' }]
  const before = [...BASE, line(R(1), { status: 'Interview' }, T(15), 'jean')]
  const merged = merge(deleted, before)
  assert.deepEqual(fold(merged).map((row) => row.id), [R(2), R(3)])
  // The edit is kept: undoing the deletion brings the row back with it.
  const back = merge(merged, /** @type {NonNullable<ReturnType<typeof undo>>} */ (undo(merged, { author: 'user', by: 'user', now: Date.parse(T(21)) })).lines)
  assert.equal(cells(back)[R(1)].status, 'Interview')
  assert.equal(cells(back)[R(1)].company, 'Acme')
  const after = [...BASE, line(R(1), { status: 'Offer' }, T(25), 'jean')]
  const again = cells(merge(deleted, after))
  assert.deepEqual(Object.keys(again), [R(1), R(2), R(3)])
  assert.deepEqual(again[R(1)], { ...BASE[0].set, status: 'Offer' })
  assert.deepEqual(fold(merged, { deleted: true }).find((row) => row.id === R(1))?.deleted, { at: T(20), by: 'user' })
  assert.equal(fold(merge(deleted, after), { deleted: true }).find((row) => row.id === R(1))?.deleted, undefined)
})

test('merge: with a clock behind, a copy’s change after it saw another’s still wins; with a clock a year ahead, its change wins only until the others have seen it', () => {
  const synced = [...BASE, line(R(1), { status: 'Interview' }, T(60))]
  // Two hours behind, ten minutes after it got the change above.
  const behind = stamp(synced, [{ row: R(1), set: { status: 'Offer' } }], { by: 'user', now: Date.parse(T(60)) - 2 * 3600e3 + 600e3 })
  assert.equal(cells([...synced, ...behind])[R(1)].status, 'Offer')
  assert.ok(behind[0].at > T(60))
  // A year ahead: it wins over what was done meanwhile elsewhere…
  const ahead = stamp(BASE, [{ row: R(1), set: { status: 'Rejected' } }], { by: 'jean', now: Date.parse('2027-10-21T09:00:00.000Z') })
  const meanwhile = [...BASE, line(R(1), { status: 'Offer' }, T(30))]
  const merged = merge([...BASE, ...ahead], meanwhile)
  assert.equal(cells(merged)[R(1)].status, 'Rejected')
  // …and a change made once it is seen wins over it.
  const later = stamp(merged, [{ row: R(1), set: { status: 'Offer' } }], { by: 'user', now: Date.parse(T(40)) })
  assert.equal(cells([...merged, ...later])[R(1)].status, 'Offer')
})

test('undo: a change named goes back in place of the latest, and over one row’s lines, for that row alone', () => {
  const lines = stamp([], [{ row: R(1), set: { status: 'Applied' } }, { row: R(2), set: { status: 'Applied' } }], { by: 'user', now: Date.parse(T(1)) })
  lines.push(...stamp(lines, [{ row: R(1), set: { status: 'Interview' } }, { row: R(2), set: { status: 'Offer' } }], { by: 'jean', now: Date.parse(T(2)) }))
  lines.push(...stamp(lines, [{ row: R(2), set: { role: 'Lead' } }], { by: 'jean', now: Date.parse(T(3)) }))
  const back = undo(lines.filter((line) => 'row' in line && line.row === R(1)), { author: 'jean', by: 'user', now: Date.parse(T(4)), only: T(2) })
  assert.deepEqual(cells([...lines, ...(back?.lines ?? [])]), { [R(1)]: { status: 'Applied' }, [R(2)]: { status: 'Offer', role: 'Lead' } })
})

test('undo: an author’s latest change goes back, then the one before; a cell changed since by someone else stays as it is', () => {
  let lines = stamp([], [{ row: R(1), set: { company: 'Acme', status: 'Applied' } }], { by: 'jean', now: Date.parse(T(1)) })
  lines.push(...stamp(lines, [{ row: R(1), set: { role: 'Designer' } }], { by: 'user', now: Date.parse(T(2)) }))
  lines.push(...stamp(lines, [{ row: R(1), set: { status: 'Interview' } }, { row: R(2), set: { company: 'Globex' } }], { by: 'jean', now: Date.parse(T(3)) }))
  const first = undo(lines, { author: 'jean', by: 'user', now: Date.parse(T(4)) })
  assert.ok(first)
  assert.deepEqual(first.skipped, [])
  assert.ok(first.lines.every((l) => l.undoes === T(3) && l.by === 'user'))
  lines = [...lines, ...first.lines]
  assert.deepEqual(cells(lines), { [R(1)]: { company: 'Acme', status: 'Applied', role: 'Designer' } })
  // Then Jean's first change: the row stays, as the user wrote in it since.
  const second = undo(lines, { author: 'jean', by: 'user', now: Date.parse(T(5)) })
  assert.ok(second)
  lines = [...lines, ...second.lines]
  assert.deepEqual(cells(lines), { [R(1)]: { role: 'Designer' } })
  assert.equal(undo(lines, { author: 'jean', by: 'user', now: Date.parse(T(6)) }), null)
  // A change whose cell the user changed since: that cell is left.
  lines.push(...stamp(lines, [{ row: R(1), set: { status: 'Offer', salary: 50000 } }], { by: 'jean', now: Date.parse(T(7)) }))
  lines.push(...stamp(lines, [{ row: R(1), set: { status: 'Rejected' } }], { by: 'user', now: Date.parse(T(8)) }))
  const third = undo(lines, { author: 'jean', by: 'user', now: Date.parse(T(9)) })
  assert.deepEqual(third?.skipped, [{ row: R(1), property: 'status' }])
  assert.deepEqual(cells([...lines, ...(third?.lines ?? [])])[R(1)], { role: 'Designer', status: 'Rejected' })
  // A row Jean made and nobody touched since goes; a deletion undone brings the row back.
  const made = stamp([], [{ row: R(9), set: { company: 'Wayne' } }], { by: 'jean', now: Date.parse(T(1)) })
  assert.deepEqual(fold([...made, ...(undo(made, { author: 'jean', by: 'user', now: Date.parse(T(2)) })?.lines ?? [])]), [])
})

// ─── A whiteboard's rows (D747) ──────────────────────────────────────────────

const BOARD_ID = '01K85Z1T' + 'B'.padStart(18, '0')
/** A whiteboard: its notes' words, and the area each is in, a relation to itself. @returns {import('../app/caps/tables/table.js').Table} */
const board = () => ({ format: 1, id: BOARD_ID, name: 'Retro', kind: 'whiteboard', dir: 'ltr', author: 'user', created: T(0), changed: T(0),
  properties: [{ id: 'note', name: 'Note', type: 'text' }, { id: 'area', name: 'Area', type: 'relation', collection: `collections/${BOARD_ID}-retro` }], views: [{ id: 'table', type: 'table' }] })
/** Two areas, the first made first; notes in them, placed by hand or in the flow, one on the ground, one on the shelf; a text and a drawn line. */
const WALL = [
  line(R(1), { note: 'Went well', '@kind': 'area', '@spot': { area: null, x: 0, y: 0 } }, T(1)),
  line(R(2), { note: 'To change', '@kind': 'area', '@spot': { area: null, x: 1200, y: 0 } }, T(1)),
  line(R(3), { note: 'Flaky tests', area: R(2), '@spot': { area: R(2), x: 0, y: 64 } }, T(2)),
  line(R(4), { note: 'Slow builds', area: R(2), '@spot': { area: R(2), x: 0, y: 0 } }, T(2)),
  line(R(5), { note: 'Lunch', '@spot': { area: null, x: 40, y: 900 } }, T(2)),
  line(R(6), { note: 'Demo day', area: R(1) }, T(2)),
  line(R(7), { note: 'Ask Sam', area: R(2), '@spot': { area: R(1), x: 8, y: 8 } }, T(3)),
  line(R(8), { note: 'Wiki' }, T(3)),
  line(R(9), { note: 'Next sprint', '@kind': 'text', '@size': 'title', '@spot': { area: null, x: 0, y: -80 } }, T(3)),
  line(R(10), { '@kind': 'line', '@path': [0, 0, 12, 4, 30, 10], '@ink': 'ink', '@spot': { area: null, x: 600, y: 400 } }, T(3)),
]

test('a whiteboard is a collection of its own kind, in the direction it was made, its words in note and its areas in area; no column id starts with @', () => {
  assert.deepEqual(tableProblems(board()), [])
  assert.match(tableProblems({ ...board(), kind: 'mural' }).join(), /kind of collection/)
  assert.match(tableProblems({ ...board(), dir: 'up' }).join(), /direction/)
  assert.match(tableProblems({ ...board(), properties: [board().properties[0]] }).join(), /area/)
  assert.match(tableProblems({ ...jobs(), properties: [...jobs().properties, { id: '@spot', name: 'Spot', type: 'text' }] }).join(), /@/)
  // Its own columns stay as they are, and a select added groups no board: the whiteboard draws its own lanes.
  let one = reshape(board(), { add: { name: 'Mood', type: 'select', options: ['😀'] } }, T(1))
  assert.deepEqual(one.views.map((view) => view.type), ['table'])
  for (const edit of [{ remove: 'note' }, { remove: 'area' }, { retype: { id: 'area', type: 'text' } }, { retype: { id: 'note', type: 'number' } }]) one = reshape(one, edit, T(2))
  assert.deepEqual(tableProblems(one), [])
  assert.deepEqual(one.properties.slice(0, 2), board().properties)
})

test('ownProblem: what kind a row is, where it lies, a text\'s size, a drawn line\'s points and ink, a note\'s colour, an arrow\'s two ends, each checked; null clears any', () => {
  for (const [key, value] of [['@kind', 'area'], ['@kind', 'text'], ['@kind', 'line'], ['@spot', { area: R(1), x: 8, y: -16 }], ['@spot', { area: null, x: 0, y: 0 }], ['@size', 'title'], ['@size', 'line'],
    ['@path', [0, 0, 10, 4]], ['@ink', 'ink'], ['@ink', 0], ['@ink', 6], ['@hue', 0], ['@hue', 6], ['@hue', null], ['@kind', 'arrow'], ['@ends', [R(1), R(2)]], ['@spot', null], ['@kind', null]]) assert.equal(ownProblem(key, value), null, `${key} ${JSON.stringify(value)}`)
  for (const [key, value] of [['@kind', 'note'], ['@spot', { area: 'x', x: 0, y: 0 }], ['@spot', { area: null, x: 0.5, y: 0 }], ['@spot', { x: 0, y: 0 }], ['@size', 'big'], ['@path', [0, 0, 1]],
    ['@path', Array(4002).fill(1)], ['@path', [0.5, 1]], ['@ink', 7], ['@ink', 'red'], ['@hue', 7], ['@hue', -1], ['@hue', 'ink'], ['@hue', 2.5], ['@ends', [R(1)]], ['@ends', [R(1), R(1)]], ['@ends', ['a', 'b']], ['@ends', R(1)], ['@colour', 'red']]) assert.ok(ownProblem(key, value), `${key} ${JSON.stringify(value)}`)
})

test('a whiteboard\'s rows: their kinds, where each lies while its area is its own, and its notes as a grid or paper lists them: by area, those placed by hand first, top to bottom', () => {
  const rows = fold(WALL), areas = new Set([R(1), R(2)])
  assert.deepEqual(rows.map(kindOf), ['area', 'area', 'note', 'note', 'note', 'note', 'note', 'note', 'text', 'line'])
  assert.deepEqual(notesOf(rows).map((row) => row.id), [R(3), R(4), R(5), R(6), R(7), R(8)])
  // A spot counts while it names the row's own area: Ask Sam's names another, so it is in its area's flow.
  assert.deepEqual([R(1), R(3), R(5), R(6), R(7), R(8)].map((id) => spotOf(/** @type {any} */ (rows.find((row) => row.id === id)), areas)),
    [{ area: null, x: 0, y: 0 }, { area: R(2), x: 0, y: 64 }, { area: null, x: 40, y: 900 }, undefined, undefined, undefined])
  assert.deepEqual(arranged(rows).map((row) => row.id), [R(6), R(4), R(3), R(7), R(5), R(8)])
  // An area gone: its notes are on the shelf again, their spots no longer counting.
  const gone = fold([...WALL, { row: R(2), delete: true, at: T(4), by: 'user' }])
  assert.equal(spotOf(/** @type {any} */ (gone.find((row) => row.id === R(3))), new Set([R(1)])), undefined)
  assert.deepEqual(arranged(gone).map((row) => row.id), [R(6), R(5), R(3), R(4), R(7), R(8)])
})

test('Reject over a whiteboard: its own cells neither go back nor count as written since; an area Jean made goes, though moved since, and one Jean renamed stays an area', () => {
  const lines = [...stamp([], [{ row: R(2), set: { note: 'Wins', '@kind': 'area', '@spot': { area: null, x: 0, y: 0 } } }], { by: 'user', now: Date.parse(T(0)) })]
  lines.push(...stamp(lines, [{ row: R(1), set: { note: 'Risks', '@kind': 'area', '@spot': { area: null, x: 1200, y: 0 } } }, { row: R(3), set: { note: 'Flaky', area: R(1) } }, { row: R(2), set: { note: 'Good' } }], { by: 'jean', now: Date.parse(T(1)) }))
  lines.push(...stamp(lines, [{ row: R(1), set: { '@spot': { area: null, x: 2400, y: 0 } } }, { row: R(2), set: { '@spot': { area: null, x: 0, y: 600 } } }], { by: 'user', now: Date.parse(T(2)) }))
  // Moving them decided nothing: Jean's three rows wait, and only their words and areas.
  assert.deepEqual(marked(lines).map((one) => one.row), [R(1), R(3), R(2)])
  assert.deepEqual(marked(lines, T(1)), [])
  assert.deepEqual(marked([...lines, { row: R(4), set: { '@spot': { area: null, x: 0, y: 0 } }, at: T(3), by: 'jean' }]).map((one) => one.row), [R(1), R(3), R(2)])
  const back = (/** @type {string} */ row) => undo(lines.filter((one) => 'row' in one && one.row === row), { author: 'jean', by: 'user', now: Date.parse(T(3)), only: T(1) })?.lines ?? []
  const after = fold([...lines, ...back(R(1)), ...back(R(2))])
  assert.equal(after.some((row) => row.id === R(1)), false)
  assert.deepEqual(after.find((row) => row.id === R(2))?.cells, { note: 'Wins', '@kind': 'area', '@spot': { area: null, x: 0, y: 600 } })
})

test('inverse: what undoes a person\'s change on a whiteboard, its own cells with the rest: a note dragged out goes back with its area, a row made goes, one erased comes back', () => {
  const lines = [line(R(1), { note: 'Risks', '@kind': 'area', '@spot': { area: null, x: 0, y: 0 } }, T(1)), line(R(2), { note: 'Flaky', area: R(1), '@spot': { area: R(1), x: 8, y: 8 } }, T(1)),
    line(R(3), { '@kind': 'line', '@path': [0, 0, 4, 4], '@ink': 2, '@spot': { area: null, x: 0, y: 0 } }, T(1))]
  assert.deepEqual(inverse(lines, [{ row: R(2), set: { area: null, '@spot': { area: null, x: 400, y: 40 } } }, { row: R(4), set: { note: 'New', '@kind': 'area' } }, { row: R(3), delete: true }]), [
    { row: R(2), set: { area: R(1), '@spot': { area: R(1), x: 8, y: 8 } } }, { row: R(4), delete: true }, { row: R(3), delete: false }])
})

test('reading: a file read again with lines appended parses and folds only those, to the rows a whole fold gives; rewritten, or after a half-written line, it is read whole', () => {
  const [first, more] = [WALL.slice(0, 6), [...WALL.slice(6), line(R(3), { area: R(1) }, T(5)), { row: R(5), delete: true, at: T(6), by: 'user' }]]
  const a = reading('wall', stringifyChanges(first)), b = reading('wall', stringifyChanges(first) + stringifyChanges(more))
  assert.deepEqual(a.rows(), fold(first))
  assert.deepEqual(b.rows(), fold([...first, ...more]))
  assert.deepEqual(b.rows({ deleted: true }), fold([...first, ...more], { deleted: true }))
  assert.ok(b.lines.slice(0, first.length).every((one, i) => one === a.lines[i]), 'the lines read before are kept, not parsed again')
  assert.deepEqual(a.rows(), fold(first), 'what was read before is left as it was')
  const sorted = stringifyChanges(merge(first, more))
  assert.deepEqual(reading('wall', sorted).rows(), fold([...first, ...more]))
  const half = stringifyChanges(first) + '{"row":"' + R(9)
  assert.deepEqual(reading('half', half).rows(), fold(first))
  assert.deepEqual(reading('half', stringifyChanges(first) + stringifyChanges(more)).rows(), fold([...first, ...more]))
})

// ─── Queries ─────────────────────────────────────────────────────────────────

test('query: filters by a column’s id or name, any case, with and and or', () => {
  const table = jobs()
  const rows = fold(BASE)
  const ids = (/** @type {any} */ filter) => /** @type {{ rows: { id: string }[] }} */ (query(table, rows, { filter })).rows.map((row) => row.id)
  assert.deepEqual(ids({ property: 'Status', op: 'is', value: 'interview' }), [R(2)])
  assert.deepEqual(ids({ property: 'company', op: 'contains', value: 'AC' }), [R(1)])
  assert.deepEqual(ids({ property: 'company', op: 'does-not-contain', value: 'ac' }), [R(2), R(3)])
  assert.deepEqual(ids({ property: 'tags', op: 'contains', value: 'Startup' }), [R(2)])
  assert.deepEqual(ids({ property: 'salary', op: 'at-least', value: 50000 }), [R(1)])
  assert.deepEqual(ids({ property: 'salary', op: 'is-empty' }), [R(2)])
  assert.deepEqual(ids({ property: 'applied-on', op: 'less-than', value: '2026-09-30' }), [R(2), R(3)])
  assert.deepEqual(ids({ property: 'referral', op: 'is', value: true }), [R(2)])
  assert.deepEqual(ids({ property: 'referral', op: 'is', value: false }), [R(1), R(3)])
  assert.deepEqual(ids({ or: [{ property: 'status', op: 'is', value: 'Rejected' }, { property: 'tags', op: 'contains', value: 'Remote' }] }), [R(1), R(3)])
  assert.deepEqual(ids({ and: [{ property: 'salary', op: 'is-not-empty' }, { property: 'status', op: 'is-not', value: 'Rejected' }] }), [R(1)])
  assert.throws(() => ids({ property: 'Pay', op: 'is', value: 1 }), /no column "Pay".*Company, Role, Status/)
  assert.throws(() => ids({ property: 'salary', op: 'around', value: 1 }), /around/)
})

test('query: sorts each cell as it shows, numbers and dates, text as the language sorts it, empty cells last', () => {
  const table = jobs()
  const rows = fold([...BASE, line(R(4), { company: 'Éclair', status: 'Offer' }, T(2)), line(R(5), { company: 'eau' }, T(2)), line(R(6), { company: 'Zèbre 10', status: 'Applied' }, T(2)), line(R(7), { company: 'Zèbre 9', status: 'Applied' }, T(2))])
  const ids = (/** @type {any} */ sort, locale = 'fr') => /** @type {{ rows: { id: string }[] }} */ (query(table, rows, { sort, locale })).rows.map((row) => row.id)
  assert.deepEqual(ids([{ property: 'status' }]), [R(1), R(6), R(7), R(2), R(4), R(3), R(5)])
  assert.deepEqual(ids([{ property: 'salary', direction: 'descending' }]), [R(1), R(3), R(2), R(4), R(5), R(6), R(7)])
  assert.deepEqual(ids([{ property: 'company' }]), [R(1), R(5), R(4), R(2), R(3), R(7), R(6)])
  assert.deepEqual(ids([{ property: 'status' }, { property: 'company', direction: 'descending' }]), [R(6), R(7), R(1), R(2), R(4), R(3), R(5)])
  assert.deepEqual(ids([{ property: 'applied-on' }]), [R(3), R(2), R(1), R(4), R(5), R(6), R(7)])
})

test('query: a choice and a step sort by their names, not their places among the choices; a place and files by their names', () => {
  const table = createTable({ name: 'Trips', columns: [{ name: 'Name', type: 'text' }, { name: 'Pick', type: 'select', options: ['Zulu', 'alpha', 'Mike'] },
    { name: 'Stage', type: 'status', options: ['To book', 'Booked', 'Done'] }, { name: 'Where', type: 'place' }, { name: 'Files', type: 'files' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const rows = fold([
    line(R(1), { name: 'One', pick: 'Zulu', stage: 'To book', where: { name: 'Zagreb', lat: 45.8, lon: 16 }, files: [{ name: 'ticket.pdf', file: 'a' }] }, T(1)),
    line(R(2), { name: 'Two', pick: 'alpha', stage: 'Done', where: 'Amsterdam', files: [{ name: 'boarding.pdf', file: 'b' }] }, T(1)),
    line(R(3), { name: 'Three', pick: 'Mike', stage: 'Booked', where: { name: 'Lima' } }, T(1)),
  ])
  const ids = (/** @type {string} */ property, /** @type {'ascending' | 'descending'} */ direction = 'ascending') => query(table, rows, { sort: [{ property, direction }], locale: 'en' }).rows.map((row) => row.id)
  assert.deepEqual(ids('pick'), [R(2), R(3), R(1)])
  assert.deepEqual(ids('pick', 'descending'), [R(1), R(3), R(2)])
  assert.deepEqual(ids('stage'), [R(3), R(2), R(1)])
  assert.deepEqual(ids('where'), [R(2), R(3), R(1)])
  assert.deepEqual(ids('files'), [R(2), R(1), R(3)])
  // The board's lanes keep the steps' order.
  assert.deepEqual(query(table, rows, { group: { property: 'stage' } }).groups?.map((group) => group.value), ['To book', 'Booked', 'Done'])
})

test('query: groups by step with every step there, by the steps’ groups, a row in each of its labels, empty last', () => {
  const table = jobs()
  const rows = fold([...BASE, line(R(4), { company: 'Hooli' }, T(2))])
  /** @param {any} group */
  const groups = (group) => /** @type {{ groups: { value: unknown, rows: { id: string }[] }[] }} */ (query(table, rows, { group })).groups.map((g) => [g.value, g.rows.map((row) => row.id)])
  assert.deepEqual(groups({ property: 'status' }), [['Applied', [R(1)]], ['Interview', [R(2)]], ['Offer', []], ['Rejected', [R(3)]], [null, [R(4)]]])
  assert.deepEqual(groups({ property: 'status', by: 'group' }), [['todo', [R(1)]], ['doing', [R(2)]], ['done', [R(3)]], [null, [R(4)]]])
  assert.deepEqual(groups({ property: 'tags' }), [['Remote', [R(1)]], ['Paris', [R(2)]], ['Startup', [R(2)]], [null, [R(3), R(4)]]])
  assert.deepEqual(groups({ property: 'referral' }), [[false, [R(1), R(3), R(4)]], [true, [R(2)]]])
  assert.deepEqual(groups({ property: 'role' }), [['Analyst', [R(3)]], ['Designer', [R(1)]], ['Writer', [R(2)]], [null, [R(4)]]])
})

test('total: a column\'s sum, average, smallest, largest, count of cells filled and share filled, nothing to average in none (D752)', () => {
  const property = /** @type {any} */ ({ id: 'cost', name: 'Cost', type: 'number' }), box = /** @type {any} */ ({ id: 'paid', name: 'Paid', type: 'checkbox' })
  const rows = /** @type {any[]} */ ([{ cells: { cost: 4, paid: true } }, { cells: { cost: 10 } }, { cells: {} }, { cells: { cost: -1, paid: true } }])
  assert.deepEqual(['sum', 'average', 'min', 'max', 'count', 'percent'].map((how) => total(rows, property, /** @type {any} */ (how))), [13, 13 / 3, -1, 10, 3, 0.75])
  assert.deepEqual([total(rows, box, 'count'), total(rows, box, 'percent')], [2, 0.5])
  assert.equal(total([], property, 'average'), null)
  assert.equal(total([], property, 'percent'), 0)
})

test('query: a date groups by its month, the months in order, none last (D752)', () => {
  const table = createTable({ name: 'Trips', columns: [{ name: 'Where', type: 'text' }, { name: 'When', type: 'date' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const rows = fold(stamp([], [['Lyon', '2026-03-02'], ['Nice', '2026-01-20'], ['Pau', null], ['Metz', '2026-03-30']].map(([where, when], i) => ({ row: `01K80000000000000000000${i}0`, set: { where, when } })), { by: 'user', now: Date.parse(T(1)) }))
  assert.deepEqual(query(table, rows, { group: { property: 'when' } }).groups?.map((group) => [group.value, group.rows.map((row) => row.cells.where)]), [['2026-01', ['Nice']], ['2026-03', ['Lyon', 'Metz']], [null, ['Pau']]])
})

test('valueOf: who made a row and changed it, and when, an unticked box false and an empty cell null', () => {
  const companies = createTable({ name: 'Companies', columns: [{ name: 'Name', type: 'text' }, { name: 'Made by', type: 'created-by' }, { name: 'Changed', type: 'changed-at' }, { name: 'Client', type: 'checkbox' }, { name: 'City', type: 'text' }] }, { id: TABLE_ID, author: 'jean', at: T(0) })
  assert.deepEqual(tableProblems(companies), [])
  const [acme] = fold([line(R(1), { name: 'Acme' }, T(1), 'jean'), line(R(1), { name: 'Acme Inc.' }, T(2))])
  const column = (/** @type {string} */ ref) => /** @type {any} */ (propertyOf(companies, ref))
  assert.equal(valueOf(acme, column('made-by')), 'jean')
  assert.equal(valueOf(acme, column('changed')), T(2))
  assert.equal(valueOf(acme, column('client')), false)
  assert.equal(valueOf(acme, column('city')), null)
})

// ─── Export ──────────────────────────────────────────────────────────────────

test('toCSV: the columns’ names, then a row a line, quoted where needed, labels and ticks as words, a formula never', () => {
  const table = jobs()
  const rows = fold([...BASE, line(R(4), { company: '=HYPERLINK("http://x.example")', role: 'Writer, "senior"\nremote', salary: -5 }, T(2))])
  const csv = toCSV(table, rows, { labels: { yes: 'Yes', no: 'No' } })
  assert.equal(csv, [
    'Company,Role,Status,Applied on,Salary,Tags,Referral',
    'Acme,Designer,Applied,2026-10-01,52000,Remote,No',
    'Globex,Writer,Interview,2026-09-20,,"Paris, Startup",Yes',
    'Initech,Analyst,Rejected,2026-09-02,48000,,No',
    '"\'=HYPERLINK(""http://x.example"")","Writer, ""senior""\nremote",,,-5,,No',
    '',
  ].join('\r\n'))
})

test('exportTable: a CSV Excel reads as UTF-8, and a workbook with numbers as numbers, dates as dates, right to left in Arabic', async () => {
  const table = jobs()
  const rows = fold(BASE)
  const csv = await exportTable(table, rows, 'csv')
  assert.equal(csv.name, 'Job applications.csv')
  assert.deepEqual([...csv.bytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
  const book = await exportTable(table, rows, 'xlsx')
  assert.equal(book.name, 'Job applications.xlsx')
  const parts = Object.fromEntries(await Promise.all(readZip(book.bytes).map(async (entry) => [entry.name, dec.decode(await entry.read())])))
  assert.match(parts['xl/workbook.xml'], /<sheet name="Job applications"/)
  const sheet = parts['xl/worksheets/sheet1.xml']
  assert.match(sheet, /<c r="E2" s="\d+"><v>52000<\/v><\/c>/)
  assert.match(sheet, /<c r="D2" s="4"><v>\d+<\/v><\/c>/)
  assert.match(parts['xl/sharedStrings.xml'], /Paris, Startup/)
  const ar = createTable({ name: 'طلبات العمل', columns: [{ name: 'الشركة', type: 'text' }, { name: 'الحالة', type: 'status', options: ['تم التقديم', 'مقابلة'] }] }, { id: TABLE_ID, author: 'jean', at: T(0) })
  const arBook = await exportTable(ar, fold([line(R(1), { 'الشركة': 'أكمي', 'الحالة': 'مقابلة' }, T(1))]), 'xlsx')
  const arSheet = dec.decode(await /** @type {any} */ (readZip(arBook.bytes).find((entry) => entry.name === 'xl/worksheets/sheet1.xml')).read())
  assert.match(arSheet, /rightToLeft="1"/)
})

// ─── The brain's tool ────────────────────────────────────────────────────────

test('table_create: a capability line within 40 tokens, a tool that names every type a brain may make, its example in the user’s language, and what it sends makes a table', () => {
  assert.equal(LINE.name, TABLE_CREATE.name)
  assert.ok(Math.ceil(`- ${LINE.name}: ${LINE.line}`.length / 4) <= 40, LINE.line)
  const types = /** @type {any} */ (TABLE_CREATE.parameters).properties.columns.items.properties.type.enum
  assert.deepEqual(types, ['text', 'number', 'select', 'multi-select', 'status', 'date', 'checkbox', 'link', 'email', 'phone', 'person', 'place', 'files', 'relation'])
  // A relation names its collection.
  assert.deepEqual(/** @type {any} */ (TABLE_CREATE.parameters).properties.columns.items.properties.collection, { type: 'string' })
  for (const [lang, example] of Object.entries(EXAMPLES)) {
    assert.ok(tableCreate(lang).description.endsWith(JSON.stringify(example)), lang)
    // As live Jean sends it, the whiteboard's note included.
    for (const whiteboard of [false, true]) assert.ok(Math.ceil(JSON.stringify(tableCreate(lang, { whiteboard })).length / 4) <= 400, `${lang}: ${JSON.stringify(tableCreate(lang, { whiteboard })).length} characters`)
    assert.deepEqual(tableProblems(createTable(example, { id: TABLE_ID, author: 'jean', at: T(0) })), [], lang)
  }
  assert.equal(tableCreate('sw').description, TABLE_CREATE.description)
})

test('table_create where the whiteboard’s skill can be read: the note measured after its description, nothing else changed (test/whiteboard/results.md)', () => {
  for (const lang of [...Object.keys(EXAMPLES), 'sw']) {
    const plain = tableCreate(lang), noted = tableCreate(lang, { whiteboard: true })
    assert.equal(noted.description, `${plain.description} For notes to brainstorm or sort with others, such as a retrospective, read the skill whiteboard instead: it brings a whiteboard.`, lang)
    assert.deepEqual({ ...noted, description: '' }, { ...plain, description: '' }, lang)
  }
})

test('STRICT: the schema a brain’s reply is held to takes what Jean takes, refuses what Jean refuses, and asks a select for its choices', () => {
  const valid = new Ajv().compile(STRICT)
  const made = { id: TABLE_ID, author: 'jean', at: T(0) }
  const books = { name: 'Books', columns: [{ name: 'Title', type: 'text' }, { name: 'Read', type: 'status', options: ['To read', 'Read'] }, { name: 'Tags', type: 'multi-select', options: ['Novel'] }] }
  assert.equal(valid(books), true, JSON.stringify(valid.errors))
  assert.ok(createTable(books, made))
  for (const columns of [[], [{ name: 'Seen', type: 'radio' }], [{ name: '', type: 'text' }]]) {
    assert.throws(() => createTable({ ...books, columns }, made))
    assert.equal(valid({ ...books, columns }), false, JSON.stringify(columns))
  }
  assert.equal(valid({ ...books, name: '' }), false)
  // A relation with its collection is taken by both; without one, by neither.
  const read = { ...books, columns: [...books.columns, { name: 'Author', type: 'relation', collection: 'collections/01K85Z1T00000000000000000B-authors' }] }
  assert.equal(valid(read), true, JSON.stringify(valid.errors))
  assert.ok(createTable(read, made))
  const unread = { ...books, columns: [{ name: 'Author', type: 'relation' }] }
  assert.equal(valid(unread), false)
  assert.throws(() => createTable(unread, made), /Author: a relation names its collection/)
  // Stricter than Jean: a select without choices yet, a status of one step (Jean's select), choices on a text column, keys Jean leaves aside.
  for (const table of [{ ...books, columns: [{ name: 'Kind', type: 'select' }] }, { ...books, columns: [{ name: 'Read', type: 'status', options: ['Read'] }] },
    { ...books, columns: [{ name: 'Title', type: 'text', options: ['x'] }] }, { ...books, rows: [] }]) {
    assert.ok(createTable(table, made))
    assert.equal(valid(table), false, JSON.stringify(table))
  }
})

// ─── The multilingual test set ───────────────────────────────────────────────

const SET = new URL('./tables/', import.meta.url)
const english = JSON.parse(await readFile(new URL('en.json', SET), 'utf8'))
const langs = (await readdir(SET)).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5))

test('the test set: at least 12 requests in English, French, Arabic and Japanese, each with the table it should give', () => {
  assert.deepEqual(langs.sort(), ['ar', 'en', 'fr', 'ja'])
  assert.ok(Object.keys(english.requests).length >= 12)
  assert.deepEqual(Object.keys(english.tables).sort(), Object.keys(english.requests).sort())
  const types = new Set(/** @type {any} */ (TABLE_CREATE.parameters).properties.columns.items.properties.type.enum)
  for (const [id, expected] of Object.entries(english.tables)) {
    for (const property of /** @type {any[]} */ (expected)) {
      for (const type of [property.type, ...(property.also ?? [])].flat()) assert.ok(types.has(type), `${id}: ${type}`)
      assert.ok(property.names.length, id)
    }
  }
})

for (const lang of ['fr', 'ar', 'ja']) {
  test(`the test set in ${lang}: every request translated, with the names of its columns and steps`, async () => {
    const set = JSON.parse(await readFile(new URL(`${lang}.json`, SET), 'utf8'))
    assert.deepEqual(Object.keys(set.requests).sort(), Object.keys(english.requests).sort())
    for (const [id, text] of Object.entries(english.requests)) {
      assert.ok(typeof set.requests[id] === 'string' && set.requests[id].trim() && set.requests[id] !== text, `${lang} ${id} is translated`)
      assert.equal(set.tables[id]?.length, english.tables[id].length, `${lang} ${id} names every column`)
      set.tables[id].forEach((/** @type {any} */ property, /** @type {number} */ i) => {
        assert.ok(property.names.length, `${lang} ${id} ${i}`)
        assert.equal(property.options?.length, english.tables[id][i].options?.length, `${lang} ${id} ${i} options`)
      })
    }
  })
}

test('score: names matched across forms and scripts, types and steps checked, extra columns allowed', () => {
  assert.deepEqual(matchNames(['date', 'applied'], ['Company', 'Date applied', 'Role']), 1)
  assert.equal(matchNames(['société', 'entreprise'], ['Entreprise ciblée']), 0)
  assert.equal(matchNames(['الشركة'], ['اسم الشركة']), 0)
  assert.equal(matchNames(['会社'], ['会社名']), 0)
  assert.equal(matchNames(['رفض', 'مرفوض'], ['مَرفوض']), 0)
  const expected = [
    { names: ['company', 'employer'], type: 'text' },
    { names: ['status', 'stage'], type: 'status', also: ['select'], options: [{ names: ['applied'] }, { names: ['interview'] }, { names: ['offer'] }, { names: ['rejected', 'declined'] }] },
    { names: ['date', 'applied'], type: 'date' },
  ]
  const good = score(expected, { name: 'Jobs', columns: [{ name: 'Employer', type: 'text' }, { name: 'Stage', type: 'select', options: ['Applied', 'Interviewing', 'Offer received', 'Declined', 'Ghosted'] }, { name: 'Applied', type: 'date' }, { name: 'Notes', type: 'text' }] })
  assert.equal(good.correct, true, JSON.stringify(good))
  const wrongType = score(expected, { name: 'Jobs', columns: [{ name: 'Company', type: 'text' }, { name: 'Status', type: 'text' }, { name: 'Date', type: 'date' }] })
  assert.equal(wrongType.correct, false)
  assert.deepEqual(wrongType.misses, ['Status: text'])
  const missing = score(expected, { name: 'Jobs', columns: [{ name: 'Company', type: 'text' }, { name: 'Status', type: 'status', options: ['Applied', 'Done'] }] })
  assert.equal(missing.correct, false)
  assert.deepEqual(missing.misses, ['Status: steps interview, offer, rejected', 'no date'])
  // Two columns the names fit: the one whose steps are those wanted, before the one named first.
  const cycle = [{ names: ['頻度', 'サイクル'], type: 'select', options: [{ names: ['月'] }, { names: ['年'] }] }]
  assert.equal(score(cycle, { name: 'サブスク', columns: [{ name: '利用頻度', type: 'select', options: ['毎日', '週に数回'] }, { name: '支払いサイクル', type: 'select', options: ['毎月', '毎年'] }] }).correct, true)
  // A select whose steps are those wanted, before a status whose steps aren't.
  const reply = [{ names: ['返事', '出欠', '状況'], type: 'status', also: ['select'], options: [{ names: ['未定', '未回答'] }, { names: ['出席'] }, { names: ['欠席'] }] }]
  assert.equal(score(reply, { name: 'ゲスト', columns: [{ name: 'ゲスト名', type: 'text' }, { name: '招待状の状況', type: 'status', options: ['未送付', '送付済み', '返信あり'] }, { name: '出欠', type: 'select', options: ['出席', '欠席', '未定'] }] }).correct, true)
  assert.equal(score(expected, null).correct, false)
  assert.match(String(score(expected, { name: '', columns: [] }).misses[0]), /name/)
})

test('a Formula works out each row from its other cells, by their names, with Math\'s functions and constants by their names alone, never eval', () => {
  const at = T(0), table = createTable({ name: 'Trips', columns: [{ name: 'Name', type: 'text' }, { name: 'Unit price', type: 'number' }, { name: 'Nights', type: 'number' }, { name: 'Paid', type: 'checkbox' }] }, { id: TABLE_ID, author: 'user', at })
  const [name, price, nights] = table.properties
  const cells = { [name.id]: 'Lyon', [price.id]: 82.5, [nights.id]: 3 }, run = (/** @type {string} */ text) => compile(text, table.properties)(cells)
  assert.equal(run('Unit price * Nights'), 247.5)
  assert.equal(run('round(unit PRICE * nights)'), 248)
  assert.equal(run('max(Nights, 2) ** 2 + -1'), 8)
  assert.equal(run('2 ^ 3 ^ 2'), 512)
  assert.equal(run('Name + " (" + Nights + ")"'), 'Lyon (3)')
  assert.equal(run('floor(PI * 100) / 100'), 3.14)
  assert.equal(run('Paid + 1'), 1, 'an unticked box counts as false')
  assert.equal(compile('Nights * 2', table.properties)({}), 0, 'an empty number counts as 0')
  const cased = /** @type {any[]} */ ([{ id: 'low', name: 'Tva', type: 'number' }, { id: 'up', name: 'TVA', type: 'number' }, { id: 'most', name: 'Max', type: 'number' }])
  assert.equal(compile('TVA * 2 + Tva + tva', cased)({ low: 1, up: 10 }), 22, 'a name as it is cased first, then in any case')
  assert.equal(compile('max(Max, 2)', cased)({ most: 5 }), 5, 'a function stays one, whatever a column is called')
  assert.equal(run('Nights >= 3'), true)
  assert.equal(run('Nights + 1 = 4'), true)
  assert.equal(run('Name != "Lyon"'), false)
  assert.equal(run('if(Nights > 2, "long", "short")'), 'long')
  assert.equal(run('IF(Name = "Paris", 1, if(Nights < 3, 2, 3)) * 2'), 6)
  for (const text of ['Nights *', 'round(Nights', 'eval("1")', 'constructor', 'Nightsx', 'Math.round(1)', '1 2', 'if(Nights)', 'if(Nights, 1, 2, 3)', 'Nights >', '= 3']) assert.throws(() => compile(text, table.properties), /can't be worked out/, text)

  // Read, each row gets its cell, a later formula seen by an earlier one; one that can't be read, or an empty one, leaves its cells empty.
  const total = { id: 'total', name: 'Total', type: /** @type {const} */ ('formula'), formula: 'Unit price * Nights' }
  const both = { ...table, properties: [...table.properties, { id: 'twice', name: 'Twice', type: /** @type {const} */ ('formula'), formula: 'Total * 2' }, total, { id: 'broken', name: 'Broken', type: /** @type {const} */ ('formula'), formula: 'Nights +' }] }
  const rows = worked(both, fold([line(R(1), { [price.id]: 10, [nights.id]: 2, broken: 'old' }, T(1)), line(R(2), { [price.id]: 1 / 3, [nights.id]: 0 }, T(2))]))
  assert.deepEqual(rows.map((row) => [row.cells.total, row.cells.twice, row.cells.broken]), [[20, 40, null], [0, 0, null]])
  assert.equal(query(both, rows, { sort: [{ property: 'total', direction: 'descending' }] }).rows[0].id, R(1))
  assert.equal(total, both.properties.at(-2), 'the table is left as it is')
  assert.equal(checkCell(total, 3), 'Total is worked out by Jean: it can\'t be set.')

  // A column renamed keeps its formulas, written with its new name wherever they name it; a formula is kept by reshape().
  assert.equal(renamed('round(unit price * Nights) + Unit price', both.properties, price.id, 'Price'), 'round(Price * Nights) + Price')
  const after = reshape(reshape(both, { rename: { id: nights.id, name: 'Stays' } }, at), { formula: { id: 'twice', text: 'Total * 3' } }, at)
  assert.deepEqual(after.properties.filter((one) => one.type === 'formula').map((one) => one.formula), ['Total * 3', 'Unit price * Stays', 'Stays +'])
})

test('a Formula has functions for logic, numbers, words, days and lists, and says why and where one can\'t be read', () => {
  const table = createTable({ name: 'Tasks', columns: [{ name: 'Name', type: 'text' }, { name: 'Due', type: 'date' }, { name: 'Tags', type: 'multi-select' }, { name: 'Hours', type: 'number' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const [name, due, tags, hours] = table.properties
  const cells = { [name.id]: '  Write  the report ', [due.id]: '2026-01-31', [tags.id]: ['Urgent', 'Home'], [hours.id]: 2.345 }
  const run = (/** @type {string} */ text, given = cells) => compile(text, table.properties)(given)
  assert.equal(run('dateadd(Due, 1, "month")'), '2026-02-28', 'a month on, within its month')
  assert.equal(run('dateadd(Due, 2, "weeks")'), '2026-02-14')
  assert.equal(run('dateadd("2026-03-01T09:30", 90, "minutes")'), '2026-03-01T11:00', 'a time keeps its time of day')
  assert.equal(run('datediff(Due, "2026-03-01", "days")'), 29)
  assert.equal(run('datediff(Due, "2026-02-28", "months")'), 0, 'a month not yet whole')
  assert.equal(run('datediff("2024-02-29", Due, "y")'), 1)
  assert.deepEqual([run('year(Due)'), run('month(Due)'), run('day(Due)'), run('weekday(Due)')], [2026, 1, 31, 6])
  assert.equal(run('date(2026, 2, 30)'), '2026-03-02')
  assert.match(run('today()'), /^\d{4}-\d\d-\d\d$/)
  assert.equal(run('round(Hours, 1) & " h"'), '2.3 h')
  assert.equal(run('sum(1, Hours, "x", 3) > 6'), true)
  assert.equal(run('average(2, 4) + max(Tags, 1)'), 4, 'what is no number is left out')
  assert.equal(run('upper(left(trim(Name), 5))'), 'WRITE')
  assert.equal(run('replace(trim(Name), "report", "plan")'), 'Write the plan')
  assert.equal(run('and(contains(Tags, "urgent"), not(contains(Name, "x")))'), true, 'a list holds a choice in any case')
  assert.equal(run('count(Tags) & " · " & join(Tags, " / ")'), '2 · Urgent / Home')
  assert.equal(run('ifs(Hours > 5, "long", Hours > 2, "medium", "short")'), 'medium')
  assert.deepEqual([run('ifempty(Tags, "none")', {}), run('if(empty(Due), "no date")', {}), run('if(false, 1)')], ['none', 'no date', ''])
  assert.deepEqual([run('first(Tags) <> last(Tags)'), run('length(Name)'), run('length(Tags)')], [true, 20, 2])
  assert.equal(result(compile('Tags', table.properties), cells), 'Urgent, Home', 'a list kept as words')
  assert.equal(result(compile('Name * 2', table.properties), cells), null, 'what is no number is none')
  /** Why and where a formula can't be read. @param {string} text */
  const why = (text) => { try { compile(text, table.properties) } catch (error) { return [/** @type {any} */ (error).why, /** @type {any} */ (error).at, /** @type {any} */ (error).word] } }
  assert.deepEqual(why('Hours * Rate'), ['word', 8, 'Rate'])
  assert.deepEqual(why('round(Hours, 2'), ['close', 5, ''])
  assert.deepEqual(why('upper(Name, 2)'), ['parts', 0, 'upper'])
  assert.deepEqual(why('Hours +'), ['more', 7, ''])
  assert.deepEqual(why('Hours 2'), ['extra', 6, ''])
  assert.deepEqual(why('"open'), ['quote', 0, '"'])
  assert.deepEqual(why('toString(1)'), ['word', 0, 'toString'], 'nothing an object has by itself')
})

// ─── parts of a page filled from a collection (D633) ─────────────────────────────

test('a part of a page filled from a collection: a table of the columns named or shown, a chart by a column’s values or by month, figures worked out, a form’s fields by kind', () => {
  const one = { table: jobs(), rows: fold(BASE) }, how = { locales: ['en'], labels: { yes: 'Yes', no: 'No' } }
  const part = (/** @type {string} */ tag, text = '', attrs = {}) => ({ tag, attrs, text })
  assert.equal(fill(one, part('app-table', 'Company | Salary'), how).text, 'Company | Salary\nAcme | 52,000\nGlobex | \nInitech | 48,000')
  assert.equal(fill(one, part('app-table'), how).text.split('\n')[2], 'Globex | Writer | Interview | Sep 20, 2026 |  | Paris, Startup | Yes')
  one.table.views[0].hidden = ['role', 'tags']
  assert.equal(fill(one, part('app-table'), how).text.split('\n')[0], 'Company | Status | Applied on | Salary | Referral')
  assert.equal(fill(one, part('app-chart', '', { by: 'Status', sum: 'Salary' }), how).text, 'Applied | Interview | Offer | Rejected\nSalary: 52000, 0, 0, 48000')
  assert.equal(fill(one, part('app-chart', '', { by: 'applied on', count: '' }), how).text, 'Sep 2026 | Oct 2026\nJob applications: 2, 1')
  assert.equal(fill(one, part('app-chart', '', { by: 'Referral' }), how).text, 'No | Yes\nJob applications: 2, 1')
  assert.equal(fill(one, part('app-chart', '', { by: 'Nothing' }), how).text, '')
  assert.equal(fill(one, part('app-figures', 'sum Salary | Offered\ncount | Applications\ncount Referral | Referred\n42 | as it is'), how).text, '100,000 | Offered\n3 | Applications\n1 | Referred\n42 | as it is')
  const form = fill(one, part('app-form'), how)
  assert.equal(form.text, 'Company: \nRole: \nStatus: Applied, Interview, Offer, Rejected\nApplied on: date\nSalary: number\nTags: \nReferral: no')
  assert.deepEqual(form.columns?.map((property) => property.id), ['company', 'role', 'status', 'applied-on', 'salary', 'tags', 'referral'])
  assert.deepEqual(fill(one, part('app-form', 'Salary\nStatus: number\nUnknown'), how).columns?.map((property) => property.id), ['salary', 'status'])
  // In French, numbers and months as French writes them.
  const fr = { locales: ['fr'], labels: { yes: 'Oui', no: 'Non' } }
  assert.equal(fill(one, part('app-figures', 'sum Salary | Proposé'), fr).text, '100\u202f000 | Proposé')
  assert.equal(fill(one, part('app-chart', '', { by: 'Applied on' }), fr).text.split('\n')[0], 'sept. 2026 | oct. 2026')
})

test('a part keeps the rows its where keeps: in words or signs, numbers by size, a box, choices in any case, either of two, joined by and before or', () => {
  const one = { table: jobs(), rows: fold([...BASE, line(R(4), { company: 'Smith and Sons', role: 'Designer', status: 'Offer', 'applied-on': '2026-08-14' }, T(2))]) }
  const how = { locales: ['en'], labels: { yes: 'Yes', no: 'No' }, today: new Date(2026, 9, 27, 10) }
  const companies = (/** @type {string} */ where, given = how) => fill(one, { tag: 'app-table', attrs: { where }, text: 'Company' }, given).text.split('\n').slice(1).join(', ')
  assert.equal(companies('Status is Interview'), 'Globex')
  assert.equal(companies('status = interview'), 'Globex')
  for (const where of ['Status is not Rejected', 'Status != Rejected', 'Status is-not Rejected']) assert.equal(companies(where), 'Acme, Globex, Smith and Sons')
  // A number by its size: as text, "52000" would come before "9000".
  assert.equal(companies('Salary greater than 9000'), 'Acme, Initech')
  assert.equal(companies('Salary >= 52000'), 'Acme')
  assert.equal(companies('Salary is empty'), 'Globex, Smith and Sons')
  assert.equal(companies('Referral is yes'), 'Globex')
  // An empty box is one not ticked.
  for (const where of ['Referral is not checked', 'Referral is empty', 'Referral = false']) assert.equal(companies(where), 'Acme, Initech, Smith and Sons')
  assert.equal(companies('Tags contains paris'), 'Globex')
  for (const where of ['Status is Applied or Rejected', 'Status is Applied, Rejected', 'Status is Applied or Status is Rejected']) assert.equal(companies(where), 'Acme, Initech')
  assert.equal(companies('Status is not Applied or Rejected'), 'Globex, Smith and Sons')
  assert.equal(companies('Status is not Rejected and Salary at least 50000'), 'Acme')
  assert.equal(companies('Role is Writer and Status is Interview or Company is Initech'), 'Globex, Initech')
  // A name that holds "and", the column after it none.
  assert.equal(companies('Company is "Smith and Sons"'), 'Smith and Sons')
  assert.equal(companies('Company is Smith and Sons'), 'Smith and Sons')
  // Figures and a chart work out the rows kept.
  assert.equal(fill(one, { tag: 'app-figures', attrs: { where: 'Status is not Rejected' }, text: 'count | Open\nsum Salary | Offered' }, how).text, '3 | Open\n52,000 | Offered')
  assert.equal(fill(one, { tag: 'app-chart', attrs: { by: 'Status', where: 'Applied on is this month or last month' }, text: '' }, how).text, 'Applied | Interview | Offer | Rejected\nJob applications: 1, 1, 0, 1')
  // What it can't read throws, saying it: a column, a choice, a way to compare or a date it hasn't.
  for (const where of ['Stage is Interview', 'Status is Hired', 'Status resembles Applied', 'Applied on is soon', 'Referral is maybe']) assert.throws(() => companies(where), (error) => error instanceof Error && where.includes(error.message))
})

test('a where’s dates count from today, on the device’s calendar: a day, a month, this or last week, month or year, the last N days, and a time of day by local midnight', () => {
  const one = { table: jobs(), rows: fold(BASE) }, at = (/** @type {Date} */ today, locales = ['en']) => ({ locales, labels: { yes: 'Yes', no: 'No' }, today })
  const companies = (/** @type {string} */ where, /** @type {Date} */ today, locales = ['en']) => fill(one, { tag: 'app-table', attrs: { where }, text: 'Company' }, at(today, locales)).text.split('\n').slice(1).join(', ')
  const late = new Date(2026, 9, 31, 23, 59), early = new Date(2026, 10, 1, 0, 1)
  assert.equal(companies('Applied on is this month', late), 'Acme')
  assert.equal(companies('Applied on is this month', early), '')
  assert.equal(companies('Applied on is last month', early), 'Acme')
  assert.equal(companies('Applied on is last month', late), 'Globex, Initech')
  // Last month across a year's end, and last year.
  assert.equal(companies('Applied on is last month', new Date(2027, 0, 5)), '')
  assert.equal(companies('Applied on is last year', new Date(2027, 0, 5)), 'Acme, Globex, Initech')
  // The last 30 days, today among them: from 28 September.
  assert.equal(companies('Applied on is last 30 days', new Date(2026, 9, 27, 10)), 'Acme')
  assert.equal(companies('Applied on before today', new Date(2026, 9, 1, 8)), 'Globex, Initech')
  assert.equal(companies('Applied on is today', new Date(2026, 9, 1, 8)), 'Acme')
  assert.equal(companies('Applied on after 2026-09-20', late), 'Acme')
  assert.equal(companies('Applied on at most 2026-09-20', late), 'Globex, Initech')
  assert.equal(companies('Applied on is 2026-09', late), 'Globex, Initech')
  assert.equal(companies('Applied on is not 2026-09', late), 'Acme')
  // This week from the language's first day: Thursday 1 October is in the week of Sunday 4 October in French, not in American English.
  assert.equal(companies('Applied on is this week', new Date(2026, 9, 4, 12), ['fr']), 'Acme')
  assert.equal(companies('Applied on is this week', new Date(2026, 9, 4, 12), ['en-US']), '')
  // A time, as when a row was made, by local midnight.
  const notes = createTable({ name: 'Notes', columns: [{ name: 'Title', type: 'text' }, { name: 'Made', type: 'created-at' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const made = (/** @type {string} */ id, /** @type {Date} */ when) => ({ id, cells: { title: id }, created: { by: 'user', at: when.toISOString() }, changed: { by: 'user', at: when.toISOString() } })
  const rows = [made('September', new Date(2026, 8, 30, 23, 30)), made('October', new Date(2026, 9, 1, 0, 30))]
  assert.equal(fill({ table: notes, rows }, { tag: 'app-table', attrs: { where: 'Made is this month' }, text: 'Title' }, at(new Date(2026, 9, 27))).text, 'Title\nOctober')
  // Names and choices in Japanese.
  const spent = createTable({ name: '支出', columns: [{ name: '分類', type: 'select', options: ['食費', '家賃'] }, { name: '金額', type: 'number' }] }, { id: TABLE_ID, author: 'user', at: T(0) })
  const ids = spent.properties.map((property) => property.id), lines = [line(R(1), { [ids[0]]: '食費', [ids[1]]: 1200 }, T(1)), line(R(2), { [ids[0]]: '家賃', [ids[1]]: 80000 }, T(1)), line(R(3), { [ids[0]]: '食費', [ids[1]]: 800 }, T(1))]
  assert.equal(fill({ table: spent, rows: fold(lines) }, { tag: 'app-figures', attrs: { where: '分類 is 食費' }, text: 'sum 金額 | 食費' }, at(new Date(2026, 9, 27), ['ja'])).text, '2,000 | 食費')
  assert.deepEqual(rules(spent, '分類 = 食費', at(new Date(2026, 9, 27), ['ja'])), { and: [{ property: ids[0], op: 'is', value: '食費' }] })
})
