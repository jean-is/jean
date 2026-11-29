// SPDX-License-Identifier: MIT
// A collection's views as tabs over its rows (caps/view-tabs): none while it has no view but All rows; then All rows, each view kept and each
// Jean proposed, dashed until kept; a press shows one, as the bar's menu does, and a view grouped sums each group up. At 320 px they wrap,
// none cut; in Arabic and Japanese, their words are the language's and they run its way.
import { test, expect, start } from './helpers.js'

/** Spending beside the task, by category, with no view yet. @param {import('@playwright/test').Page} page */
const spending = (page) => page.evaluate(async () => {
  const [{ app }, { unlock }] = await Promise.all([import('/ui/state.js'), import('/ui/caps.js')])
  await unlock('tables')
  const tables = await import('/caps/tables/tables.js')
  const folder = await tables.makeTable({ name: 'Spending', columns: [{ name: 'Item', type: 'text' }, { name: 'Category', type: 'select', options: ['Home', 'Food'] }, { name: 'Amount', type: 'number' }] }, app.projectDir)
  await tables.change(/** @type {any} */ (await tables.load(folder)), [['Rent', 'Home', 950], ['Groceries', 'Food', 320], ['Power', 'Home', 85], ['Market', 'Food', 140]].map(([Item, Category, Amount]) => ({ set: { Item, Category, Amount } })), 'user')
  ;(await import('/ui/preview.js')).preview({ uri: folder, name: 'Spending', title: 'Spending' })
})
/** A view proposed, as Jean's table_view makes one from what it is sent, under an id of its own. @param {import('@playwright/test').Page} page @param {string} id @param {object} args */
const propose = (page, id, args) => page.evaluate(async ([id, args]) => {
  const [{ shown, alone }, { viewFrom }] = await Promise.all([import('/caps/tables/tables.js'), import('/caps/views/views.js')])
  const one = /** @type {any} */ (shown.value)
  await alone(one, String(id), viewFrom(one.table, args))
}, [id, args])

test('a collection’s views are tabs over its rows: none with no view, then All rows and a view Jean proposed, dashed until kept, a press showing it summed by its groups; at 320 px they wrap', async ({ page }) => {
  await start(page)
  await spending(page)
  const tabs = page.locator('app-preview ul.view-tabs'), rows = page.locator('app-preview .table-grid tbody tr[data-row]')
  await expect(rows).toHaveCount(4)
  await expect(tabs).toHaveCount(0)
  await propose(page, 'p1', { name: 'By category', group: 'Category' })
  // All rows on show, the view proposed beside it, named as the bar's menu names its views.
  await expect(tabs).toHaveAttribute('aria-label', 'Show as')
  await expect(tabs.getByRole('button')).toHaveText(['All rows', 'By category'])
  await expect(tabs.getByRole('button', { name: 'All rows' })).toHaveAttribute('aria-current', 'true')
  await expect(tabs.getByRole('button', { name: 'By category' })).toHaveClass(/is-offered/)
  // Pressed: on show, as the bar's pill says, its groups each summed up, the person asked to keep it.
  await tabs.getByRole('button', { name: 'By category' }).click()
  await expect(tabs.getByRole('button', { name: 'By category' })).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('app-preview .table-kept span[dir]')).toHaveText('By category')
  await expect(page.locator('app-preview .table-group th')).toHaveText([/Home\s*2/, /Food\s*2/])
  await expect(page.locator('app-preview .table-group .table-sub').filter({ hasText: /\d/ })).toHaveText([/1,035/, /460/])
  await page.locator('app-preview .table-yours').getByRole('button', { name: 'Keep' }).click()
  // Kept: a tab like any other, still on show.
  await expect(tabs.getByRole('button', { name: 'By category' })).not.toHaveClass(/is-offered/)
  await expect(tabs.getByRole('button', { name: 'By category' })).toHaveAttribute('aria-current', 'true')
  await tabs.getByRole('button', { name: 'All rows' }).click()
  await expect(page.locator('app-preview .table-group')).toHaveCount(0)
  await expect(rows).toHaveCount(4)
  // At 320 px, a long name and many views wrap, each tab whole within the pane.
  for (const [i, name] of ['Spent at home, month by month', 'Food only', 'The dearest first'].entries()) await propose(page, `p${i + 2}`, { name })
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(tabs.getByRole('button')).toHaveCount(5)
  for (const box of await tabs.getByRole('button').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()))) expect(box.x >= 0 && box.x + box.width <= 320, JSON.stringify(box)).toBe(true)
  expect(await tabs.evaluate((list) => list.scrollWidth <= list.clientWidth)).toBe(true)
})

for (const [lang, all, named] of /** @type {const} */ ([['ar', 'كل الصفوف', 'حسب الفئة'], ['ja', 'すべての行', 'カテゴリ別']])) {
  test(`a collection’s tabs in ${lang}: the language’s words, its way`, async ({ page }) => {
    await start(page, lang)
    await spending(page)
    await expect(page.locator('app-preview .table-grid tbody tr[data-row]')).toHaveCount(4)
    await propose(page, 'p1', { name: named, group: 'Category' })
    const tabs = page.locator('app-preview ul.view-tabs')
    await expect(tabs.getByRole('button')).toHaveText([all, named])
    await tabs.getByRole('button', { name: named }).click()
    await expect(page.locator('app-preview .table-group')).toHaveCount(2)
    // Right to left in Arabic, the first tab at the start.
    const [first, second] = await tabs.getByRole('button').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().x))
    expect(lang === 'ar' ? first > second : first < second).toBe(true)
  })
}
