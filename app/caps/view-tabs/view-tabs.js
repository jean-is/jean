// SPDX-License-Identifier: MIT
// A collection's views as tabs over its rows (caps/over draws this in the table's bar), as a spreadsheet's sheets sit side by side: All
// rows, then each view kept, then each Jean proposed to this person, not yet kept (D755). A press shows one, as the bar's menu does;
// with no view but All rows, nothing shows. They wrap where the pane is narrow, so that none is hidden.
import { html, nothing } from 'lit-html'
import { keptViews } from '../tables/table.js'
import { yoursOf } from '../tables/tables.js'
import { styleSheet } from '../../ui/sheet.js'

await styleSheet(new URL('view-tabs.css', import.meta.url))

/**
 * @param {{ one: import('../tables/tables.js').Loaded, as?: import('@preact/signals-core').Signal<string>, tabs?: [string, string] }} given the collection, the view on
 * show by its id, and Tables' words for the menu's views (Show as) and All rows, which the view gives, as it gives a layout its words
 */
export default function tabs({ one, as, tabs: [label, all] = ['', ''] }) {
  if (one.table.kind || !as || !all) return nothing
  const kept = keptViews(one.table), yours = yoursOf(one).value
  const proposed = Object.keys(yours).filter((key) => yours[key].name && !kept.some((view) => view.id === key))
  if (!kept.length && !proposed.length) return nothing
  const at = as.value, on = [...kept.map((view) => view.id), ...proposed].includes(at) ? at : ''
  const tab = (/** @type {string} */ id, /** @type {string} */ name, offered = false) => html`<li><button type="button" class=${offered ? 'view-tab is-offered' : 'view-tab'} aria-current=${String(id === on)}
    @click=${() => { as.value = id }}><span dir="auto">${name}</span></button></li>`
  return html`<ul class="view-tabs" aria-label=${label}>${[tab('', all), ...kept.map((view) => tab(view.id, view.name ?? '')), ...proposed.map((key) => tab(key, yours[key].name ?? '', true))]}</ul>`
}
