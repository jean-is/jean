// SPDX-License-Identifier: MIT
// What a collection's Summary shows (./summary.js), worked out with no page: the column its rows are grouped by, the view's own else the
// first choice, status, person or box, else the first date, by its month; what each of its numbers comes to, as the view's foot works it
// out where it says, else added up, a share's averaged; and a line for each group that holds rows, then the whole. Pure, so Node's tests run it.
import { query, total } from '../tables/query.js'

/** @import { Table, Property, View } from '../tables/table.js' */
/** @import { Row } from '../tables/changes.js' */
/** @import { Total } from '../tables/query.js' */

const GROUPED = /^(select|status|person|checkbox)$/, OWN = /^(sum|average|min|max)$/
/** @param {Table} table */
const live = (table) => table.properties.filter((property) => !property.deleted)

/** The column a Summary groups by: the one given where rows can be grouped by it, else the first choice, status, person or box, else the first date. @param {Table} table @param {Property} [by] */
export const groupOf = (table, by) => (by && (GROUPED.test(by.type) || by.type === 'date') ? by : live(table).find((property) => GROUPED.test(property.type)) ?? live(table).find((property) => property.type === 'date'))

/**
 * What it measures: each number the view shows, by what its foot works out where that is a sum, an average, the smallest or the largest,
 * else added up, a share's averaged. @param {Table} table @param {Pick<View, 'hidden' | 'calculate'>} [view] @returns {{ property: Property, how: Total }[]}
 */
export const measuresOf = (table, { hidden = [], calculate = {} } = {}) => live(table).filter((property) => property.type === 'number' && !hidden.includes(property.id))
  .map((property) => ({ property, how: /** @type {Total} */ (OWN.test(String(calculate[property.id])) ? calculate[property.id] : property.format === 'percent' ? 'average' : 'sum') }))

/**
 * A Summary's lines: each group that holds rows, in the group's order, with how many rows and what each measure comes to, then the whole.
 * @param {Table} table @param {Row[]} rows those the view keeps @param {{ by: Property, measures: { property: Property, how: Total }[], locale?: string, names?: Map<string, string> }} how
 * @returns {{ groups: { value: unknown, rows: Row[], count: number, values: (number | null)[] }[], all: { count: number, values: (number | null)[] } }}
 */
export function summaryOf(table, rows, { by, measures, locale, names }) {
  const line = (/** @type {Row[]} */ some) => ({ count: some.length, values: measures.map(({ property, how }) => total(some, property, how)) })
  const groups = (query(table, rows, { group: { property: by.id }, locale, names }).groups ?? []).filter((group) => group.rows.length)
  return { groups: groups.map((group) => ({ ...group, ...line(group.rows) })), all: line(rows) }
}
