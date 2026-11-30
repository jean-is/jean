// SPDX-License-Identifier: MIT
// A collection shown as its Summary (caps/tables/view.js fetches this folder as one is first shown), the way a spreadsheet's summary sheet sits beside
// its detail: a table of a line for each group that holds rows, then a chart of them, by the view's group else the first choice, status, person
// or box, else a date by its month (./sum.js), with how many rows it holds and what each number the view shows comes to, then the whole. It follows
// the view's rules, Find and its foot's totals, and every change as it comes. The chart is Charts', which it brings, its bars a choice's colour
// where the groups are choices, as their pills are, read again as the theme changes; amounts as the table writes them, with the view's parts.
import { html, nothing } from 'lit-html'
import { signal } from '@preact/signals-core'
import { t, useStrings, locale, intlLocales } from '../../core/i18n.js'
import { unlock } from '../../ui/caps.js'
import { theme } from '../../ui/state.js'
import { styleSheet } from '../../ui/sheet.js'
import { groupName } from '../tables/tables.js'
import { hueOf } from '../tables/table.js'
import { painted, tinted } from '../charts/paint.js'
import { option } from '../interactive/parts.js'
import { groupOf, measuresOf, summaryOf } from './sum.js'

await Promise.all([useStrings('summary'), styleSheet(new URL('summary.css', import.meta.url))])

/** Whether Charts has come, which a policy may deny: the Summary is its table alone then. */
const charted = signal(false)
void unlock('charts').then((come) => { charted.value = come })

/** @param {import('../card/card.js').Given} given */
export default function summary(given) {
  const { one, rows, hidden, state, parts } = given, by = groupOf(one.table, given.by)
  if (!by) return nothing
  const measures = measuresOf(one.table, { hidden, calculate: state.calculate }), { groups, all } = summaryOf(one.table, rows, { by, measures, locale: locale.value, names: one.names })
  const counted = new Intl.NumberFormat(intlLocales()), [first] = measures
  const named = (/** @type {unknown} */ value) => (by.options && typeof value === 'string' ? parts.pill(by, value) : html`<span dir="auto">${groupName(value, by)}</span>`)
  const line = (/** @type {import('../tables/changes.js').Row[]} */ some, /** @type {number} */ count) => html`<td>${counted.format(count)}</td>${measures.map(({ property, how }) => html`<td>${parts.totalOf(some, property, how, state.digits?.get(property.id))}</td>`)}`
  // Bars of the first number's totals, else of how many rows, a group each.
  // A choice's bar in its colour, as its pill and a card's edge have it (a hue, else a step's group's); a group of no choice keeps the chart's.
  const shade = (/** @type {unknown} */ value) => (theme.value, by.options && typeof value === 'string' ? painted({ hue: hueOf(by, value), group: by.options.find((option) => option.name === value)?.group }, document.body) : undefined)
  const drawn = tinted(option({ kind: 'bar', labels: groups.map(({ value }) => groupName(value, by)), series: [{ name: first ? t(`summary.${first.how}`, { column: first.property.name }) : t('summary.rows'), data: groups.map(({ count, values }) => (first ? values[0] ?? 0 : count)) }] }), charted.value ? groups.map(({ value }) => shade(value)) : [])
  return html`<div class="summary"><div class="summary-scroll"><table class="summary-table"><thead><tr><th scope="col" dir="auto">${by.name}</th><th scope="col">${t('summary.rows')}</th>${measures.map(({ property, how }) => html`<th scope="col" dir="auto">${t(`summary.${how}`, { column: property.name })}</th>`)}</tr></thead>
      <tbody>${groups.map((group) => html`<tr><th scope="row">${named(group.value)}</th>${line(group.rows, group.count)}</tr>`)}</tbody>
      <tfoot><tr><th scope="row">${t('summary.total')}</th>${line(rows, all.count)}</tr></tfoot></table></div>
    ${charted.value && groups.length ? html`<app-chart live source=${JSON.stringify(drawn)}></app-chart>` : nothing}</div>`
}
