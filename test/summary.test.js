// SPDX-License-Identifier: MIT
// A collection's Summary (caps/summary/sum.js): the column it groups by, what it measures, and a line for each group that holds rows, then the whole.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { groupOf, measuresOf, summaryOf } from '../app/caps/summary/sum.js'
import { reshape } from '../app/caps/tables/table.js'
import { fixture } from '../scripts/views.js'

const visits = async () => fixture(JSON.parse(await readFile(new URL('views/en.json', import.meta.url), 'utf8')).tables.visits, 1)
const AT = '2026-11-29T10:00:00.000Z'

test('groupOf: the column given where rows group by it, else the first choice, status, person or box, else the first date; none with neither', async () => {
  const { table } = await visits(), [, stage, price, who, day] = table.properties
  assert.equal(groupOf(table, who), who)
  assert.equal(groupOf(table, day), day)
  assert.equal(groupOf(table, price), stage, 'a number groups nothing')
  assert.equal(groupOf(table), stage)
  const dated = reshape(reshape(table, { remove: 'stage' }, AT), { remove: 'who' }, AT)
  assert.equal(groupOf(dated)?.id, 'day')
  assert.equal(groupOf(reshape(dated, { remove: 'day' }, AT)), undefined)
})

test('measuresOf: each number the view shows, as its foot works it out where it is a sum, an average, the smallest or the largest, else added up, a share averaged', async () => {
  const { table } = await visits()
  assert.deepEqual(measuresOf(table).map(({ property, how }) => [property.id, how]), [['price', 'sum']])
  assert.deepEqual(measuresOf(table, { calculate: { price: 'max' } }).map(({ how }) => how), ['max'])
  assert.deepEqual(measuresOf(table, { calculate: { price: 'count' } }).map(({ how }) => how), ['sum'], 'a count is the line\'s own')
  assert.deepEqual(measuresOf(table, { hidden: ['price'] }), [])
  const shares = reshape(table, { add: { name: 'Margin', type: 'number', format: 'percent' } }, AT)
  assert.deepEqual(measuresOf(shares).map(({ property, how }) => [property.name, how]), [['Price', 'sum'], ['Margin', 'average']])
})

test('summaryOf: a line for each group holding rows, in its order, how many and what each measure comes to; a date by its month, an empty cell its own group; then the whole', async () => {
  const { table, rows } = await visits(), [, stage, price, , day] = table.properties
  const measures = [{ property: price, how: /** @type {const} */ ('sum') }]
  const by = summaryOf(table, rows, { by: stage, measures })
  assert.deepEqual(by.groups.map(({ value, count, values }) => [value, count, values]), [['To visit', 3, [1255000]], ['Visited', 2, [540000]], ['Offer made', 1, [190000]]])
  assert.deepEqual(by.all, { count: 6, values: [1985000] })
  // By month, the row with no day last; a group that holds no row isn't a line.
  const months = summaryOf(table, rows, { by: day, measures: [{ property: price, how: 'average' }] })
  assert.deepEqual(months.groups.map(({ value, count, values }) => [value, count, values]), [['2026-10', 1, [190000]], ['2026-11', 3, [320000]], ['2026-12', 1, [560000]], [null, 1, [275000]]])
  assert.deepEqual(summaryOf(table, rows.filter((row) => row.cells.stage === 'Visited'), { by: stage, measures }).groups.map(({ value }) => value), ['Visited'])
  assert.deepEqual(summaryOf(table, [], { by: stage, measures }), { groups: [], all: { count: 0, values: [0] } })
})
