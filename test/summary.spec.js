// SPDX-License-Identifier: MIT
// A collection shown as its Summary (caps/summary): picked from Show as, a line for each group that holds rows, then a chart of them, how many
// and what each number comes to as the table writes it, then the whole; by Arrange's group, a date by its month; following a change and Find; one
// with nothing to group by says which column to add. Proposed by Jean, it is a tab. At 320 px nothing leaves the pane; in Arabic and Japanese, its
// words are the language's.
import { test, expect, start } from './helpers.js'

/** Spending beside the task, by category and day; with `bare`, its columns the name and the amount alone. @param {import('@playwright/test').Page} page @param {boolean} [bare] */
const spending = (page, bare = false) => page.evaluate(async (bare) => {
  const [{ app }, { unlock }] = await Promise.all([import('/ui/state.js'), import('/ui/caps.js')])
  await unlock('tables')
  const tables = await import('/caps/tables/tables.js')
  const columns = [{ name: 'Item', type: 'text' }, ...(bare ? [] : [{ name: 'Category', type: 'select', options: ['Home', 'Food'] }, { name: 'Day', type: 'date' }]), { name: 'Amount', type: 'number', format: 'money', currency: 'EUR' }]
  const folder = await tables.makeTable({ name: 'Spending', columns }, app.projectDir)
  await tables.change(/** @type {any} */ (await tables.load(folder)), [['Rent', 'Home', '2026-10-01', 950], ['Groceries', 'Food', '2026-10-03', 320], ['Power', 'Home', '2026-11-05', 85], ['Market', 'Food', '2026-11-18', 140]]
    .map(([Item, Category, Day, Amount]) => ({ set: bare ? { Item, Amount } : { Item, Category, Day, Amount } })), 'user')
  ;(await import('/ui/preview.js')).preview({ uri: folder, name: 'Spending', title: 'Spending' })
}, bare)
/** Shown as the layout named, from the bar's menu. @param {import('@playwright/test').Page} page @param {string} name */
const showAs = async (page, name) => {
  await page.locator('app-preview .table-kept').click()
  await page.locator('.table-menu:popover-open').getByRole('button', { name, exact: true }).click()
}
/** The Summary's table, each line its cells' words. @param {import('@playwright/test').Page} page */
const lines = (page) => page.locator('app-preview .summary-table tr').evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => /** @type {HTMLElement} */ (cell).innerText.trim())))

test('a collection’s Summary: picked from Show as, a chart of its groups and a line for each, how many and its amounts, then the whole; by month too, following a change and Find', async ({ page }) => {
  await start(page)
  await spending(page)
  await expect(page.locator('app-preview .table-grid tbody tr[data-row]')).toHaveCount(4)
  await showAs(page, 'Summary')
  await expect(page.locator('app-preview .summary app-chart .chart')).toBeVisible()
  await expect.poll(() => lines(page)).toEqual([['Category', 'Rows', 'Amount (sum)'], ['Home', '2', '€1,035.00'], ['Food', '2', '€460.00'], ['Total', '4', '€1,495.00']])
  await expect(page.locator('app-preview .summary-table thead th[scope="col"]')).toHaveCount(3)
  await expect(page.locator('app-preview .summary-table tbody th .table-pill')).toHaveText(['Home', 'Food'])
  // Each bar in its choice's colour, the one its pill is drawn from.
  const colours = () => page.evaluate(() => {
    const paper = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d', { willReadFrequently: true }))
    const hex = (/** @type {string} */ colour) => { paper.fillStyle = colour; paper.fillRect(0, 0, 1, 1); return `#${[...paper.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, '0')).join('')}` }
    const bars = /** @type {any} */ (document.querySelector('app-preview .summary app-chart'))?.chart?.getOption().series[0].data.map((/** @type {any} */ bar) => bar?.itemStyle?.color)
    const pills = [...document.querySelectorAll('app-preview .summary-table tbody .table-pill')].map((pill) => hex(getComputedStyle(pill).getPropertyValue('--hue').trim()))
    return { bars, pills }
  })
  await expect.poll(async () => { const { bars, pills } = await colours(); return bars?.length === 2 && bars.join() === pills.join() && bars[0] !== bars[1] }).toBe(true)
  // A change shows at once.
  await page.evaluate(async () => {
    const tables = await import('/caps/tables/tables.js'), one = /** @type {any} */ (tables.shown.value)
    await tables.change(one, [{ set: { Item: 'Bakery', Category: 'Food', Day: '2026-11-20', Amount: 40 } }], 'user')
  })
  await expect.poll(() => lines(page)).toContainEqual(['Food', '3', '€500.00'])
  // Grouped by the day in Arrange: a line for each month.
  await page.locator('app-preview .table-tools').getByRole('button', { name: 'Arrange' }).click()
  await page.locator('.table-panel:popover-open select').first().selectOption({ label: 'Day' })
  await page.keyboard.press('Escape')
  await expect.poll(() => lines(page)).toEqual([['Day', 'Rows', 'Amount (sum)'], ['October 2026', '2', '€1,270.00'], ['November 2026', '3', '€265.00'], ['Total', '5', '€1,535.00']])
  // Find keeps some rows: the Summary sums those alone.
  await page.locator('app-preview .creations-find').click()
  await page.getByRole('searchbox', { name: 'Find a row' }).fill('Market')
  await expect.poll(() => lines(page)).toEqual([['Day', 'Rows', 'Amount (sum)'], ['November 2026', '1', '€140.00'], ['Total', '1', '€140.00']])
})

test('a collection with nothing to group by says which column to add, and adding it shows its Summary; one Jean proposes as a summary is a tab; at 320 px nothing leaves the pane', async ({ page }) => {
  await start(page)
  await spending(page, true)
  await expect(page.locator('app-preview .table-grid tbody tr[data-row]')).toHaveCount(4)
  await showAs(page, 'Summary')
  await expect(page.locator('app-preview .table-none [role="status"]')).toHaveText('Add a “Choice” column to show the rows this way.')
  await page.locator('app-preview .table-none').getByRole('button', { name: 'Add a column' }).click()
  await expect.poll(() => lines(page)).toEqual([['Choice', 'Rows', 'Amount (sum)'], ['No Choice', '4', '€1,495.00'], ['Total', '4', '€1,495.00']])
  // Proposed as Jean's table_view makes one: a tab, shown as a Summary.
  await page.evaluate(async () => {
    const [{ shown, alone }, { viewFrom }] = await Promise.all([import('/caps/tables/tables.js'), import('/caps/views/views.js')])
    await alone(/** @type {any} */ (shown.value), 'p1', viewFrom(/** @type {any} */ (shown.value).table, { name: 'Where it goes', show: 'summary' }))
  })
  await page.locator('app-preview ul.view-tabs').getByRole('button', { name: 'Where it goes' }).click()
  await expect(page.locator('app-preview .summary-table')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(page.locator('app-preview .summary-table')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const pane = await page.locator('app-preview').boundingBox(), table = await page.locator('app-preview .summary-scroll').boundingBox()
  expect(table && pane && table.x >= pane.x && table.x + table.width <= pane.x + pane.width + 1).toBe(true)
})

for (const [lang, summary, head] of /** @type {const} */ ([['ar', 'ملخص', ['الصفوف', 'Amount (المجموع)']], ['ja', '集計', ['行数', 'Amount（合計）']]])) {
  test(`a collection’s Summary in ${lang}: its words the language’s`, async ({ page }) => {
    await start(page, lang)
    await spending(page)
    await expect(page.locator('app-preview .table-grid tbody tr[data-row]')).toHaveCount(4)
    await showAs(page, summary)
    await expect(page.locator('app-preview .summary-table thead th')).toHaveText(['Category', ...head])
    await expect(page.locator('app-preview .summary-table tbody th')).toHaveText(['Home', 'Food'])
    await expect(page.locator('app-preview .summary app-chart .chart')).toBeVisible()
  })
}
