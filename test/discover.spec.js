// SPDX-License-Identifier: MIT
// Discovery (0.3): the first idea shares a sample spreadsheet (D366), Settings' Capabilities groups the
// capabilities, a page each, "turn on everything" says what still waits, a capability found turns off and on
// again (D433), what the organisation turned on stays on, and the brain picker offers Auto, the connected brains and
// "Keep on this device".
import { test, expect, start, connect, connectFakeBrain, openSettings, closeSettings, ask, openTasks, turnOn, withPolicy, BRAIN_URL, MAIL_URL } from './helpers.js'

test('every capability’s modules load in this engine', async ({ page }) => {
  await start(page)
  const failed = await page.evaluate(async () => {
    const { capabilities, shell } = await (await fetch('capabilities.json')).json()
    const modules = [...shell, ...Object.values(capabilities).flatMap((capability) => /** @type {any} */ (capability).files)]
      .filter((file) => /^caps\/.*\.js$/.test(file) && !/-(worker|worklet)\.js$|games\/shell\.js$|interactive\/alive\.js$|profiles\/child\.js$/.test(file))
    const results = await Promise.allSettled(modules.map((file) => import(`/${file}`)))
    return results.flatMap((result, i) => (result.status === 'rejected' ? [`${modules[i]}: ${result.reason}`] : []))
  })
  expect(failed).toEqual([])
})

/**
 * Jean installed as anyone would open it, without the tests' block on service workers, on a device that could run a brain of
 * its own (first.spec.js), then opened again with the network gone. @param {import('@playwright/test').Browser} browser
 * @param {string | undefined} baseURL @param {string} [lang]
 */
async function installedOffline(browser, baseURL, lang) {
  const context = await browser.newContext({ serviceWorkers: 'allow', baseURL })
  const page = await context.newPage()
  await page.addInitScript(() => {
    const adapter = { features: new Set(['shader-f16']) }
    Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => ({ requestAdapter: async () => adapter }) })
    Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => 8 })
    Object.defineProperty(StorageManager.prototype, 'estimate', { configurable: true, value: async () => ({ quota: 50e9, usage: 0 }) })
  })
  if (lang) await start(page, lang)
  else await page.goto('./')
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#prompt')).toBeVisible()
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.ready?.then(() => 'ready', String))).toBe('ready')
  return { context, page }
}

test('Jean starts offline from a fresh install, with no capability found, and a first request has all that one online has (D667)', { tag: '@chromium' }, async ({ browser, baseURL }) => {
  const { context, page } = await installedOffline(browser, baseURL)
  const failed = /** @type {string[]} */ ([])
  page.on('requestfailed', (request) => failed.push(request.url()))
  // Precached, what a first request loads is only in a cache until then: nothing of it shows before it is found (D281); search starts with the app (D5).
  await expect.poll(() => page.evaluate(async () => [...(await import('/ui/caps.js')).loaded.value.keys()])).toEqual(['discovery', 'find'])
  await expect(page.locator('app-made, app-receipt')).toHaveCount(0)
  // A brain on this computer, which answers with the network gone. Answered in the page, since in WebKit a request under a service worker
  // passes Playwright's routes; set after the reload, since WebKit's window is private, and not through the first step, which needs the network.
  await page.evaluate(async (baseURL) => {
    const [network, event] = [window.fetch, (/** @type {object} */ delta, /** @type {string | null} */ finish_reason) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`]
    const stream = `${event({ content: 'Still here.' }, null)}${event({}, 'stop')}data: [DONE]\n\n`
    window.fetch = (input, init) => (String(input).startsWith(baseURL) ? Promise.resolve(new Response(stream, { headers: { 'content-type': 'text/event-stream' } })) : network(input, init))
    await (await import('/ui/state.js')).updateSettings({ activeBrain: 'here', brains: [{ id: 'here', provider: 'custom', api: 'openai', baseURL, model: 'fake', label: 'Here' }] })
  }, BRAIN_URL)
  await ask(page, 'Still there?')
  await expect(page.locator('.msg-jean .prose')).toHaveText('Still here.')
  // The task is frozen with every tool and rule, so it lacks nothing for its whole life, and the answer has what is drawn under it.
  const frozen = await page.evaluate(async () => (await import('/core/prompt.js')).frozenPrompt((await import('/ui/state.js')).app.current.value?.records ?? []))
  expect(frozen?.state.tools).toEqual(expect.arrayContaining(['write', 'edit', 'ask_user', 'skill', 'about', 'save_name']))
  expect(frozen?.system).toContain('Documents and spreadsheets the user asks for are files.')
  await expect(page.locator('.msg-jean .msg-actions').getByRole('button', { name: 'Copy' })).toBeVisible()
  await expect(page.locator('.msg-jean .msg-actions app-receipt button')).toBeVisible()
  expect(failed).toEqual([])
  // Skills isn't precached: a skill of Jean's own that the prompt names can't be read yet, and the brain is told that, not that it doesn't exist.
  const read = (/** @type {string} */ name) => page.evaluate(async (named) => (await import('/ui/caps.js')).contributions().tools.find((tool) => tool.spec.name === 'skill')?.run({ name: named }, /** @type {any} */ ({ declared: [] })).catch((/** @type {Error} */ error) => error.message), name)
  expect(await read('letter')).toContain("can't be read without the network")
  expect(await read('no-such-skill')).toContain('There is no skill named')
  await context.close()
})

test('offline with no brain yet, the chip and a request open Settings › Brains, which says why; back online, the first step comes (D329, D667)', { tag: '@chromium' }, async ({ browser, baseURL }) => {
  const { context, page } = await installedOffline(browser, baseURL)
  const settings = page.locator('app-settings dialog[open]')
  await page.locator('.brain-chip').click()
  await expect(settings.locator('.status')).toHaveText('You’re offline. A brain needs the internet to set up, unless one already runs on your computer.')
  // The way that works without the internet is there. OpenRouter's says why it can't, rather than leaving for the browser's own error page.
  await expect(settings.locator('[data-brain="local"]')).toBeVisible()
  await expect(settings.locator('[data-brain="device"]')).toHaveCount(0)
  await settings.locator('[data-brain="quick"]').click()
  await settings.getByRole('button', { name: 'Continue with OpenRouter' }).click()
  await expect(page.locator('.toast')).toContainText('You’re offline')
  expect(new URL(page.url()).origin).toBe(new URL(/** @type {string} */ (baseURL)).origin)
  await closeSettings(page)
  // A request does the same, and stays in the box.
  await ask(page, 'Still there?')
  await expect(settings.getByText('You’re offline').first()).toBeVisible()
  await closeSettings(page)
  await expect(page.locator('#prompt')).toHaveValue('Still there?')
  // Back online, with no reload: the first step, the device's brain beside its free way, asked of this device again.
  await context.setOffline(false)
  await page.locator('.brain-chip').click()
  const first = page.locator('app-first .first')
  await expect(first.locator('h2')).toHaveText('One step before I answer')
  await expect(first.locator('.first-also')).toBeVisible()
  await context.close()
})

for (const [lang, words] of [['ar', 'أنت غير متصل بالإنترنت'], ['ja', 'オフラインです']]) {
  test(`offline with no brain yet, Settings › Brains says why, in the page's language and direction (${lang})`, async ({ browser, baseURL }) => {
    const { context, page } = await installedOffline(browser, baseURL, lang)
    await page.locator('.brain-chip').click()
    const said = page.locator('app-settings dialog[open] .status')
    await expect(said).toContainText(words)
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    expect(await said.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await context.close()
  })
}

test('the first idea shares a sample spreadsheet with a request about it, and Files is found (D366)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  const first = page.locator('.starter').first()
  await expect(first).toHaveText('Try a spreadsheet')
  await first.click()
  await expect(page.locator('.attachment')).toContainText('sales.csv')
  await expect(page.locator('#prompt')).toHaveValue('Which product grew the most over the year? Show it as a chart.')
  await expect(page.locator('#prompt')).toBeFocused()
  await page.locator('#prompt').press('Enter')
  await expect(page.locator('.msg-files')).toContainText('sales.csv')
  // A spreadsheet to chart: the brain offers the computer in its answer, which goes on once it is turned down.
  await page.locator('.msg-jean').getByRole('button', { name: 'No thanks' }).click()
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  expect(await page.evaluate(async () => (await import('/ui/caps.js')).loaded.value.has('files'))).toBe(true)
})

test('the ideas for a tune and a quiz add Jean’s own skill for each before their request (D400)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await page.locator('.starter', { hasText: 'Compose a tune' }).click()
  await expect(page.locator('#prompt')).toHaveValue('Compose a short lullaby, as sheet music I can play.')
  await expect(page.locator('#prompt')).toBeFocused()
  await page.locator('.starter', { hasText: 'Make a quiz' }).click()
  await expect(page.locator('#prompt')).toHaveValue('Make a quiz on the planets of the solar system, for a ten-year-old.')
  expect(await page.evaluate(async () => (await (await import('/caps/skills/skills.js')).skills()).map((skill) => skill.name).sort())).toEqual(['music-score', 'quiz'])
})

test('Capabilities groups the capabilities by what each is for, a page each, and says what still waits', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  const settings = await openSettings(page, 'Capabilities')
  await expect(page.locator('app-settings [aria-current="page"]')).toHaveText('Capabilities')
  await expect(settings.locator('.data-head h2')).toHaveText('Capabilities')
  const lede = settings.locator('.data-head + .lede')
  await expect(lede).toContainText(/^\d+ of \d+ discovered\. The rest come when a moment calls for them, and each says how\.$/)
  await expect(settings.locator('.case-group > h3')).toContainText(['Files and documents', 'Remembering and finding', 'Doing it again', 'The web and your services', 'Brains and bigger tasks', 'Voice and notifications', 'Keeping and sharing'])
  // Still to find, a row says how it comes; found, what it does.
  const row = (/** @type {string} */ name) => settings.locator('.case > li').filter({ has: page.locator('.item-text > strong').getByText(name, { exact: true }) })
  await expect(row('Collections')).toHaveClass('is-todo')
  await expect(row('Collections')).toContainText('Ask to keep track of something')
  await expect(row('Files made for you')).toContainText('Send your first message.')
  const found = Number((await lede.textContent())?.match(/^\d+/)?.[0])
  await expect(settings.locator('.case-bar meter')).toHaveAttribute('value', String(found))
  // Its page: what it does, how it comes, Turn on; then back on the list, on its row, lit.
  await row('Collections').locator('button.item').click()
  await expect(settings.locator('.case-head .lede')).toHaveText('Not found yet · Files and documents')
  await expect(settings.locator('.settings-panel > section > h3')).toHaveText('How to find it')
  await settings.locator('.settings-panel > .row').getByRole('button', { name: 'Turn on' }).click()
  await expect(settings.locator('.case-head .lede')).toHaveText('On · Files and documents')
  await expect(settings.locator('.settings-panel > section > h3')).toHaveText('How it came')
  await settings.locator('.settings-panel > .back').click()
  await expect(row('Collections')).toHaveClass('is-on')
  await expect(row('Collections')).toContainText('Collections beside the conversation')
  await expect(row('Collections').locator('button.item')).toBeFocused()
  await expect(lede).toContainText(`${found + 1} of`)
  // Turned on all at once, what still waits for the user says so, rather than On: a download, a lock to set.
  await settings.getByRole('button', { name: 'Turn on everything' }).click()
  await expect(settings.locator('.case > li.is-todo')).toHaveCount(0)
  await expect(row('Intuition').locator('.data-state')).toHaveText('345 MB to download')
  await expect(row('Lock').locator('.data-state')).toHaveText('Not set up')
  await expect(lede).toContainText(/^(\d+) of \1 discovered\. \d+ wait for something from you, marked below\.$/)
  await expect(settings.getByRole('button', { name: 'Turn on everything' })).toHaveCount(0)
  // Its page offers the download, its size said.
  await row('Intuition').locator('button.item').click()
  await expect(settings.locator('.case-wait')).toContainText('345 MB to download')
  await expect(settings.locator('.case-wait').getByRole('button', { name: 'Download (345 MB)' })).toBeVisible()
})

test('a capability found turns off from its page, asked first, still found, the page opening afresh without it, and on again (D433)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await turnOn(page, 'Web search')
  const settings = page.locator('app-settings dialog[open]')
  const nav = settings.locator('.settings-nav')
  const lede = settings.locator('.case-head .lede')
  await expect(nav).toContainText('Web search')
  await expect(lede).toHaveText('On · The web and your services')
  await expect(settings.locator('.case-head').getByRole('button', { name: 'Open' })).toBeVisible()
  // Things Jean made is always there, so nothing turns it off.
  await settings.locator('.settings-panel > .back').click()
  const row = (/** @type {string} */ name) => settings.locator('.case > li').filter({ has: page.locator('.item-text > strong').getByText(name, { exact: true }) })
  const found = (await settings.locator('.data-head + .lede').textContent())?.match(/^\d+ of \d+/)?.[0] ?? ''
  await row('Files made for you').locator('button.item').click()
  await expect(settings.getByRole('button', { name: 'Turn off' })).toHaveCount(0)
  await settings.locator('.settings-panel > .back').click()
  await row('Web search').locator('button.item').click()
  // Playwright's WebKit keeps nothing, as a private window, where opening afresh would lose the visit: nothing turns off there.
  if (await page.evaluate(async () => (await import('/ui/state.js')).app.ephemeral.value)) return expect(settings.getByRole('button', { name: 'Turn off' })).toHaveCount(0)
  await settings.getByRole('button', { name: 'Turn off' }).click()
  await expect(settings.locator('.case-wait')).toHaveText(/Turn off Web search\? Jean opens again where you were, and what it made is kept\./)
  await settings.locator('.case-wait').getByRole('button', { name: 'Cancel' }).click()
  await expect(settings.locator('.case-wait')).toHaveCount(0)
  // Said at once, but while an answer is being written, the page waits for it.
  await page.evaluate(async () => { (await import('/ui/state.js')).app.busy.value = true })
  await settings.getByRole('button', { name: 'Turn off' }).click()
  await settings.locator('.case-wait').getByRole('button', { name: 'Turn off' }).click()
  await expect(lede).toHaveText('Off · The web and your services')
  await page.waitForTimeout(300)
  await expect(nav).toContainText('Web search')
  await page.evaluate(async () => { (await import('/ui/state.js')).app.busy.value = false })
  // Its code can't be unloaded: the page opens afresh where it was, on its page, without it.
  await expect(nav).not.toContainText('Web search')
  await expect(page.locator('app-settings [aria-current="page"]')).toHaveText('Capabilities')
  await expect(lede).toHaveText('Off · The web and your services')
  // Found, so never offered nor turned on by what the user does, until its page does it; and still counted as found.
  expect(await page.evaluate(async () => {
    const { loaded, unlock } = await import('/ui/caps.js')
    return [loaded.value.has('web-search'), await unlock('web-search')]
  })).toEqual([false, false])
  await settings.locator('.settings-panel > .back').click()
  await expect(settings.locator('.data-head + .lede')).toContainText(found)
  await expect(row('Web search')).toHaveClass('is-off')
  await expect(row('Web search').locator('.data-state')).toHaveText('Off')
  await row('Web search').locator('button.item').click()
  await settings.locator('.settings-panel > .row').getByRole('button', { name: 'Turn on' }).click()
  await expect(lede).toHaveText('On · The web and your services')
  await expect(nav).toContainText('Web search')
})

test('what the organisation turned on says so, and only the organisation turns it off', { tag: '@chromium' }, async ({ page }) => {
  await withPolicy(page, { capabilities: { preUnlock: ['web-search'] } })
  await start(page)
  await expect.poll(() => page.evaluate(async () => (await import('/ui/caps.js')).loaded.value.has('web-search'))).toBe(true)
  const settings = await openSettings(page, 'Capabilities')
  const row = settings.locator('.case > li').filter({ has: page.locator('.item-text > strong').getByText('Web search', { exact: true }) })
  await expect(row.locator('.data-state')).toHaveText('Set by your organization')
  await row.locator('button.item').click()
  await expect(settings.locator('.case-head .lede')).toHaveText('On · The web and your services')
  await expect(settings.locator('.settings-panel > .hint')).toHaveText('Set by your organization')
  await expect(settings.getByRole('button', { name: 'Turn off' })).toHaveCount(0)
})

/** Tasks in another project, which offers count too (D281). @param {import('@playwright/test').Page} page @param {number} count */
async function tasksElsewhere(page, count) {
  await page.evaluate(async (count) => {
    const { app, refreshProjects } = await import('/ui/state.js')
    const { createProject } = await import('/core/settings.js')
    const { createConversation, appendRecords } = await import('/core/conversations.js')
    const { userRecords } = await import('/core/events.js')
    const projectDir = await createProject(app.fs, { name: 'Garden', by: 'test' })
    for (let i = 1; i <= count; i++) await appendRecords(app.fs, (await createConversation(app.fs, { projectDir, by: 'test' })).path, userRecords(`Garden note ${i}`, [], 'test'))
    await refreshProjects()
  }, count)
}

test('offers count the tasks of every project, wait their turn when due, and give way to what the user does now', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  // Three tasks in another project: Backup and Intuition are about all of them, so they are due.
  await tasksElsewhere(page, 3)
  // Intuition is due, and Backup too outside a private window (WebKit's here): whichever count came first shows first.
  const offer = page.locator('aside.offer')
  const ephemeral = await page.evaluate(async () => (await import('/ui/state.js')).app.ephemeral.value)
  let left = ['pick the right brain for each request', ...(ephemeral ? [] : ['Keep a copy of everything'])]
  await expect(offer).toContainText(new RegExp(left.join('|')))
  // A spreadsheet shared now takes its place.
  await page.locator('.composer input[type="file"]').setInputFiles({ name: 'Sales.csv', mimeType: 'text/csv', buffer: Buffer.from('month,total\nJan,10\n') })
  await expect(offer).toContainText('Want exact numbers')
  // Then what is due comes back, one after the other, none lost.
  while (left.length) {
    await offer.getByRole('button', { name: 'No thanks' }).click()
    await expect(offer).toContainText(new RegExp(left.join('|')))
    const shown = (await offer.textContent()) ?? ''
    left = left.filter((text) => !shown.includes(text))
  }
})

test.describe('on a phone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36', viewport: { width: 412, height: 892 }, hasTouch: true, isMobile: true })

  test('Intuition is never offered, listed or loaded, even turned on ahead with its weights here (D660)', { tag: '@chromium' }, async ({ page }) => {
    const workers = /** @type {string[]} */ ([])
    page.on('worker', (worker) => workers.push(worker.url()))
    await page.goto('./')
    await expect(page.locator('.hero-question')).toBeVisible()
    await connectFakeBrain(page)
    // Three tasks with a brain: on a computer Backup and Intuition are due; here Backup alone, outside a private window.
    await tasksElsewhere(page, 3)
    await expect.poll(() => page.evaluate(async () => (await import('/ui/discovery.js')).everywhere.value)).toBe(3)
    const ephemeral = await page.evaluate(async () => (await import('/ui/state.js')).app.ephemeral.value)
    const offer = page.locator('aside.offer')
    if (!ephemeral) {
      await expect(offer).toContainText('Keep a copy of everything')
      await offer.getByRole('button', { name: 'No thanks' }).click()
      await expect.poll(() => page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.offers.backup)).toBeDefined()
    }
    await expect(offer).toHaveCount(0)
    const settings = await openSettings(page, 'Capabilities')
    const row = (/** @type {string} */ name) => settings.locator('.case > li').filter({ has: page.locator('.item-text > strong').getByText(name, { exact: true }) })
    await expect(row('Backup')).toHaveCount(1)
    await expect(row('Intuition')).toHaveCount(0)
    // Turned on ahead, as a child's profile does (D228), with Kev's weights as if downloaded on an earlier visit: nothing registers or loads.
    const { here, state, on } = await page.evaluate(async () => {
      const cache = await caches.open('transformers-cache')
      await Promise.all(['q4', 'q4f16'].map((dtype) => cache.put(`https://huggingface.co/jean-is/kev-0.6b-reflexes-ONNX/resolve/main/onnx/model_${dtype}.onnx_data`, new Response('kev'))))
      const { unlock, loaded } = await import('/ui/caps.js')
      await unlock('reflexes')
      const kev = await import('/caps/reflexes/reflexes.js')
      return { here: await kev.isDownloaded(), state: kev.download.value.state, on: loaded.value.has('reflexes') }
    })
    expect({ here, state, on }).toEqual({ here: true, state: 'idle', on: false })
    expect(workers.filter((url) => url.includes('kev-worker'))).toEqual([])
  })
})

test('an offer on the first screen keeps above the ideas and the box, never under them, on a phone too', async ({ page }) => {
  await start(page, 'fr')
  await connectFakeBrain(page)
  await tasksElsewhere(page, 2)
  const offer = page.locator('aside.offer')
  await expect(offer).toContainText('Télécharger')
  // The page as it opens, not scrolled: what is at the centre of each of its buttons is that button, at every size.
  const uncovered = () => offer.locator('button').evaluateAll((buttons) => buttons.map((button) => {
    const { x, y, width, height } = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  }))
  for (const [width, height] of [[390, 844], [360, 640], [1280, 600], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(uncovered).toEqual([true, true])
    await expect(page.locator('.starter')).toHaveCount(4)
  }
})

// A plain 1×1 PNG.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

test('what brains rarely offer is offered on events with no language: a file from a service, a picture (D286)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  const offer = page.locator('aside.offer')
  const input = page.locator('.composer input[type="file"]')
  // An invitation shared: the calendar it came from could be connected.
  await input.setInputFiles({ name: 'Lunch.ics', mimeType: 'text/calendar', buffer: Buffer.from('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Lunch\nEND:VEVENT\nEND:VCALENDAR\n') })
  await expect(offer).toContainText('one of your services')
  // A picture shared now takes its place: it could be changed.
  await input.setInputFiles({ name: 'Garden.png', mimeType: 'image/png', buffer: PIXEL })
  await expect(offer).toContainText('change a picture you share')
})

test('something said again from an earlier task offers memory, and a task continued on three days a project (D286)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  const offer = page.locator('aside.offer')
  await page.evaluate(async () => {
    const { app, refreshConversations } = await import('/ui/state.js')
    const { createConversation, appendRecords } = await import('/core/conversations.js')
    const { userRecords, envelope, metaRecord } = await import('/core/events.js')
    const said = await createConversation(app.fs, { projectDir: app.projectDir, by: 'test' })
    await appendRecords(app.fs, said.path, userRecords("I'm vegetarian and allergic to nuts, so keep that in mind for recipes. What could I cook tonight?", [], 'test'))
    // A task continued yesterday and the day before.
    const day = (/** @type {number} */ ago) => new Date(Date.now() - ago * 86_400_000).toISOString()
    const garden = await createConversation(app.fs, { projectDir: app.projectDir, by: 'test' })
    const answer = envelope('jean', { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Noted.' } }, 0)
    await appendRecords(app.fs, garden.path, [metaRecord('test', { title: 'Garden plan' }), ...[2, 1].flatMap((ago) => [...userRecords(`Garden plan, day ${ago}`, [], 'test'), answer].map((record) => ({ ...record, at: day(ago) })))])
    await refreshConversations()
  })
  await ask(page, "As I said, I'm vegetarian and allergic to nuts. Plan a dinner for six.")
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  await expect(offer).toContainText('remember things like this')
  await offer.getByRole('button', { name: 'No thanks' }).click()
  const item = (await openTasks(page)).locator('.history-item', { hasText: 'Garden plan' })
  await item.click()
  await expect(item).toHaveAttribute('aria-current', 'true')
  await ask(page, 'Now the vegetable beds.')
  await expect(offer).toContainText('make this a project')
})

test('the picker: a menu above the chip, Auto by default, a brain by hand, kept on this device', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  const chip = page.locator('.brain-chip')
  await expect(chip).toContainText('Auto')
  await chip.click()
  const picker = page.locator('#brain-menu')
  await expect(picker.locator('[aria-current="true"]')).toContainText('Auto')
  const [menu, under] = await Promise.all([picker.boundingBox(), chip.boundingBox()])
  expect((menu?.y ?? 0) + (menu?.height ?? 0)).toBeLessThanOrEqual(under?.y ?? 0)
  // Keeping on this device is offered once a brain is in the cloud.
  await expect(picker.getByRole('switch')).toHaveCount(0)
  await picker.getByRole('button', { name: /fake-brain-1/ }).click()
  await expect(picker).toBeHidden()
  await expect(chip).toContainText('fake-brain-1')
  await page.evaluate(() => import('/ui/brains.js').then(({ addBrain }) => addBrain({ id: 'cloud', provider: 'openai', api: 'openai', baseURL: 'https://api.openai.invalid/v1', model: 'gpt-6-sol' })))
  await expect(chip).toContainText('gpt-6-sol')
  await chip.click()
  await expect(picker.getByRole('button', { name: /gpt-6-sol/ })).toBeVisible()
  // Kept on this device, the cloud's brains aren't offered, and the one picked by hand gives way to Auto.
  await picker.getByRole('switch', { name: 'Keep on this device' }).click()
  await expect(picker.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await expect(picker.getByRole('button', { name: /gpt-6-sol/ })).toHaveCount(0)
  await expect(picker.getByRole('button', { name: /fake-brain-1/ })).toBeVisible()
  await expect(picker.locator('[aria-current="true"]')).toContainText('Auto')
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()
  const settings = await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value)
  expect(settings.auto).toBe(true)
  expect(settings.cloud).toBe(false)
  // A project kept on this device holds the switch on, and says why.
  await page.evaluate(() => import('/ui/state.js').then(({ app, updateSettings }) => {
    app.project.value = { ...app.project.value, data: { ...app.project.value.data, cloud: false } }
    return updateSettings({ cloud: true })
  }))
  await chip.click()
  const kept = picker.getByRole('switch', { name: 'Keep on this device' })
  await expect(kept).toHaveAttribute('aria-checked', 'true')
  await expect(kept).toBeDisabled()
  await expect(kept).toHaveAttribute('title', 'This project is kept on this device')
  await expect(picker.getByRole('button', { name: /gpt-6-sol/ })).toHaveCount(0)
  // Settings › Brains: who answers, Keep on this device one of its ways, held in a project kept there; a brain that
  // can't be reached says so atop and on its row, which opens its page, its version there; the ways to add one, each a page.
  await page.keyboard.press('Escape')
  const brains = await openSettings(page, 'Brains')
  await expect(brains.getByRole('radio', { name: /^Keep on this device This project is kept on this device/ })).toBeChecked()
  await expect(brains.getByRole('radio', { name: /^Auto/ })).toBeDisabled()
  await expect(brains.locator('.brain-wait')).toContainText('Couldn’t reach OpenAI.')
  const cloud = brains.locator('.brain-rows button', { hasText: 'OpenAI' })
  await expect(cloud.locator('small')).toHaveText('In the cloud')
  await expect(cloud.locator('.brain-trouble')).toHaveText('Needs you')
  await cloud.click()
  await expect(page).toHaveURL(/#\/settings\/brains\/cloud$/)
  await expect(brains.getByRole('heading', { name: 'OpenAI' })).toBeFocused()
  await expect(brains.locator('.model-input')).toHaveValue('gpt-6-sol')
  await expect(brains.getByRole('button', { name: 'Remove' })).toBeVisible()
  await brains.locator('.back').click()
  await expect(cloud).toBeFocused()
  await brains.getByRole('button', { name: 'Add a brain' }).click()
  await expect(brains.getByRole('heading', { name: 'Add a brain' })).toBeFocused()
  await brains.locator('[data-brain="key"]').click()
  await expect(brains.getByLabel('Key', { exact: true })).toBeVisible()
  await brains.locator('.back').click()
  await expect(brains.locator('[data-brain="key"]')).toBeFocused()
})

test('Auto’s steps: what matters most, each step any brain connected, and the picker’s Fast, Smart and Best are them (D773)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await page.evaluate(async () => {
    const { app, updateSettings } = await import('/ui/state.js')
    await updateSettings({ activeBrain: 'claude', brains: [
      { id: 'claude', provider: 'anthropic', api: 'anthropic', baseURL: 'https://api.anthropic.invalid/v1', model: 'claude-sonnet-5-5' },
      { id: 'gemini', provider: 'gemini', api: 'openai', baseURL: 'https://gemini.invalid/v1beta/openai', model: 'gemini-3.8-flash' },
      { id: 'near', provider: 'lmstudio', api: 'openai', baseURL: 'http://localhost:1234/v1', model: 'qwen3.6-35b-a3b' }] })
    app.models.value = { claude: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'].map((id) => ({ id })), gemini: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-carbon'].map((id) => ({ id })) }
  })
  const brains = await openSettings(page, 'Brains')
  await brains.getByRole('button', { name: 'Adjust' }).click()
  await expect(brains.getByRole('heading', { name: 'How Auto chooses' })).toBeFocused()
  // Under the title, what is at stake: who reads the messages, at what price.
  await expect(brains.locator('.brain-head + .muted')).toHaveText('Each brain here reads the messages it answers, at its service’s price and under its terms.')
  // Without Intuition every message gets its mix's everyday step: Smart when Balanced, the quick one to spend less, the top one for the best.
  const step = brains.getByRole('group', { name: 'Every message' })
  const version = step.getByTitle('Brain')
  await expect(brains.getByRole('radio', { name: /^Balanced/ })).toBeChecked()
  await expect(version.locator('option:checked')).toHaveText('claude-sonnet-5-5')
  await brains.getByRole('radio', { name: /^Spend less/ }).check()
  await expect(version.locator('option:checked')).toHaveText('claude-haiku-5-5')
  // That step becomes another maker's brain, thinking little, and the line under Auto names both.
  await version.selectOption({ label: 'gemini-3.5-flash-lite' })
  await step.getByTitle('Thinking').selectOption('low')
  await expect(brains.locator('.brain-head .lede')).toContainText('Google Gemini and Anthropic')
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value)).toMatchObject({ mix: 'less', steps: [{ brain: 'gemini', model: 'gemini-3.5-flash-lite', effort: 'low' }, null, null] })
  await brains.getByRole('radio', { name: /^Best answers/ }).check()
  await expect(version.locator('option:checked')).toHaveText('claude-opus-5-5')
  // Picking what Auto would choose itself gives the step back to it, how much it thinks kept.
  await brains.getByRole('radio', { name: /^Spend less/ }).check()
  await version.selectOption({ label: 'claude-haiku-5-5' })
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.steps)).toEqual([{ effort: 'low' }, null, null])
  // A brain on this computer can be a step too, free.
  await version.selectOption({ label: 'qwen3.6-35b-a3b' })
  await expect(step.locator('small')).toHaveText('LM Studio · Free')
  await version.selectOption({ label: 'gemini-3.5-flash-lite' })
  // Once Double-check is found, with another maker's brain here, a switch has that brain check answers, off by default (D100).
  const check = brains.getByRole('switch', { name: 'Double-check with another maker' })
  await expect(check).toHaveCount(0)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('double-check'))
  await expect(check).not.toBeChecked()
  await check.check()
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.crossCheck)).toBe(true)
  // Back on Brains, the keyboard is on Auto's Adjust, where it came from.
  await brains.locator('.back').click()
  await expect(brains.getByRole('button', { name: 'Adjust' })).toBeFocused()
  // Always the same has each version under its service's name, as the steps do: its tier and version alone, whole on a phone.
  await expect(brains.getByRole('combobox', { name: 'Always the same' }).locator('optgroup[label="Anthropic"] option:checked')).toHaveText('Smart · claude-sonnet-5-5')
  // Keeping to this device leaves Auto's line as it was: it says what Auto does once it's back.
  const line = brains.locator('.brains > div').first().locator('small')
  await expect(line).toContainText('Google Gemini and Anthropic')
  await brains.getByRole('radio', { name: /^Keep on this device/ }).check()
  await expect(brains.getByRole('radio', { name: /^Keep on this device/ })).toBeChecked()
  await expect(line).toContainText('Google Gemini and Anthropic')
  await brains.getByRole('radio', { name: /^Auto/ }).check()
  await closeSettings(page)
  await page.locator('.brain-chip').click()
  await expect(page.locator('#brain-menu').getByRole('button', { name: 'Fast' })).toHaveAttribute('title', /^gemini-3\.5-flash-lite/)
  await expect(page.locator('#brain-menu').getByRole('button', { name: 'Smart' })).toHaveAttribute('title', /^claude-sonnet-5-5/)
})

test('a plan’s page lists every version its program offers, Fast, Smart and Best first, each a step can be too', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await page.evaluate(async () => {
    const { app, updateSettings } = await import('/ui/state.js')
    await updateSettings({ activeBrain: 'plan', brains: [{ id: 'plan', provider: 'claudecode', api: 'anthropic', baseURL: 'http://127.0.0.1:9/v1', model: 'sonnet' }] })
    app.models.value = { plan: [['claude-opus-5-5', 'Opus 5.5'], ['claude-fable-5-2', 'Fable 5.2'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-opus-4-8', 'Opus 4.8']].map(([id, name]) => ({ id, name })) }
  })
  const brains = await openSettings(page, 'Brains')
  await brains.locator('.brain-rows [data-brain="plan"]').click()
  const versions = brains.getByRole('radiogroup', { name: 'Brain version' })
  // A name it had before it listed versions stays, last, until another is picked; nothing to type, its list is the plan's.
  await expect(versions.locator('strong')).toHaveText(['Haiku 5.5', 'Sonnet 5.5', 'Opus 5.5', 'Fable 5.2', 'Opus 4.8', 'sonnet'])
  await expect(versions.getByRole('radio', { name: /^Haiku 5\.5/ })).toHaveAccessibleName('Haiku 5.5 Fast · in your Claude plan')
  await expect(brains.getByRole('textbox', { name: 'Brain version' })).toHaveCount(0)
  await versions.getByRole('radio', { name: /^Fable 5\.2/ }).check()
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.brains[0].model)).toBe('claude-fable-5-2')
  await expect(versions.locator('strong')).toHaveText(['Haiku 5.5', 'Sonnet 5.5', 'Opus 5.5', 'Fable 5.2', 'Opus 4.8'])
  // A step of Auto can be any of them.
  await brains.locator('.back').click()
  await brains.getByRole('button', { name: 'Adjust' }).click()
  await expect(brains.getByRole('group', { name: 'Every message' }).getByTitle('Brain').locator('option')).toHaveText(['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2', 'claude-opus-4-8'])
  // Claude Code takes how much it thinks, which the step sets as any brain's (D414).
  await brains.getByRole('group', { name: 'Every message' }).getByTitle('Thinking').selectOption('low')
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.steps)).toEqual([null, { effort: 'low' }, null])
})

test('the person’s own kinds of message, in their words under Who answers: Intuition finds a message of one, whose brain answers the rest of the task (D777)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  // A brain in the cloud, which the fake brain answers for, and Intuition stood in for: a message about a contract is of the kind that says so.
  await page.route('https://api.openai.example/v1/**', async (route) => (route.request().url().endsWith('/models') ? route.fulfill({ json: { data: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6-sol'].map((id) => ({ id })) } })
    : route.fulfill({ response: await route.fetch({ url: route.request().url().replace('https://api.openai.example', BRAIN_URL.replace(/\/v1$/, '')) }) })))
  await page.evaluate(async () => {
    const { updateSettings } = await import('/ui/state.js')
    const { loaded } = await import('/ui/caps.js')
    await updateSettings({ activeBrain: 'cloud', brains: [{ id: 'cloud', provider: 'openai', api: 'openai', baseURL: 'https://api.openai.example/v1', model: 'gpt-6-sol' }] })
    const decide = async (/** @type {string} */ text, /** @type {Record<string, any>} */ questions) => {
      const options = Object.keys(questions.kinds?.criteria ?? {})
      const choice = (/contract/i.test(text) && options.find((option) => /contract/i.test(option))) || 'something else'
      return questions.kinds ? { kinds: { type: 'choice', choice, probabilities: Object.fromEntries(options.map((option) => [option, option === choice ? 0.9 : 0.1 / options.length])) } } : {}
    }
    loaded.value = new Map(loaded.peek()).set('reflexes', /** @type {any} */ ({ id: 'reflexes', decide }))
  })
  const brains = await openSettings(page, 'Brains')
  await brains.getByRole('button', { name: 'Adjust' }).click()
  await expect(brains.locator('.hint').last()).toContainText('Intuition reads each message for the kinds you add.')
  // Added, its words come first, where the keyboard goes; then its brain, version and how much it thinks, as a step's.
  await brains.getByRole('button', { name: 'Add a kind of message' }).click()
  const words = brains.getByRole('textbox', { name: 'A kind of message, in your words' })
  await expect(words).toBeFocused()
  await words.fill('Contracts and law')
  await words.blur()
  const kind = brains.getByRole('group', { name: 'Contracts and law' })
  // Above the steps it wins over, Add under it.
  await expect(brains.locator('.auto-steps > li').first()).toHaveAccessibleName('Contracts and law')
  await expect(brains.locator('.auto-steps > li').nth(1).getByRole('button')).toHaveAccessibleName('Add a kind of message')
  await kind.getByTitle('Brain').selectOption({ label: 'gpt-6.2-astra' })
  await kind.getByTitle('Thinking').selectOption('high')
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.kinds)).toMatchObject([{ about: 'Contracts and law', brain: 'cloud', model: 'gpt-6.2-astra', effort: 'high' }])
  await closeSettings(page)
  /** The brain the last answer asked, as its entry keeps it. */
  const asked = () => page.evaluate(async () => {
    const entry = (await import('/ui/state.js')).app.current.value?.records.map((record) => /** @type {any} */ (record.update)).findLast((update) => update?.sessionUpdate === 'tool_call' && update.kind === 'think' && !update.name)
    return { model: entry?.rawInput?.model, effort: entry?.rawInput?.effort, reason: entry?.rawInput?.auto?.reason }
  })
  // A message of none of them: Auto's steps, its everyday one.
  await ask(page, 'Hello there')
  await expect(page.locator('.msg-jean:not(.is-streaming)')).toHaveCount(1)
  expect(await asked()).toMatchObject({ model: 'gpt-6.2-sol', reason: 'default' })
  // A message about a contract: the kind's brain, at its version and thinking, said under the answer in the person's words.
  await ask(page, 'Can you check this contract clause?')
  await expect(page.locator('.msg-jean:not(.is-streaming)')).toHaveCount(2)
  expect(await asked()).toEqual({ model: 'gpt-6.2-astra', effort: 'high', reason: 'kind' })
  // The rest of the task keeps it, whatever it is about.
  await ask(page, 'Thanks!')
  await expect(page.locator('.msg-jean:not(.is-streaming)')).toHaveCount(3)
  expect(await asked()).toEqual({ model: 'gpt-6.2-astra', effort: 'high', reason: 'kind' })
  // Removed, it is gone.
  await openSettings(page, 'Brains')
  await brains.getByRole('button', { name: 'Adjust' }).click()
  await kind.getByRole('button', { name: 'Remove this kind of message' }).click()
  await expect(kind).toHaveCount(0)
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.kinds)).toBeUndefined()
})

test('policy sets what matters most to Auto and its steps, which Settings shows locked (D773)', { tag: '@chromium' }, async ({ page }) => {
  await withPolicy(page, { brains: [{ id: 'gateway', provider: 'openai', api: 'openai', baseURL: 'https://gateway.invalid/v1', model: 'small' }], mix: 'best', steps: [{ brain: 'gateway', model: 'small' }, {}, {}] })
  await start(page)
  const brains = await openSettings(page, 'Brains')
  await brains.getByRole('button', { name: 'Adjust' }).click()
  await expect(brains.getByRole('radio', { name: /^Best answers/ })).toBeChecked()
  await expect(brains.getByRole('radio', { name: /^Spend less/ })).toBeDisabled()
  await expect(brains.getByRole('group', { name: 'Every message' }).getByTitle('Brain')).toBeDisabled()
  await expect(brains.locator('.hint + .muted')).toHaveText('Set by your organization')
})

test('beside the organisation’s brains, a person keeps their own of the providers policy leaves them, each of policy’s locked, and adds only those', { tag: '@chromium' }, async ({ page }) => {
  await withPolicy(page, { brains: [{ id: 'corp', provider: 'custom', api: 'openai', baseURL: BRAIN_URL, model: 'fake-brain-1', label: 'Corp' }], ownBrains: ['openai'] })
  await start(page)
  // Two of the person's own: OpenAI's, which policy leaves them, and Mistral's, which it doesn't.
  await page.evaluate(async () => (await import('/ui/state.js')).updateSettings({ brains: [
    { id: 'mine', provider: 'openai', api: 'openai', baseURL: 'https://api.openai.com/v1', model: 'gpt-6-sol' },
    { id: 'gone', provider: 'mistral', api: 'openai', baseURL: 'https://api.mistral.ai/v1', model: 'large' },
  ] }))
  const brains = await openSettings(page, 'Brains')
  const rows = brains.locator('.brain-rows button.item')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('Set by your organization')
  await expect(rows.nth(1)).toContainText('OpenAI')
  await expect(rows.nth(1)).not.toContainText('Set by your organization')
  await rows.first().click()
  await expect(brains.getByRole('button', { name: 'Remove' })).toHaveCount(0)
  await brains.locator('.back').click()
  await rows.nth(1).click()
  await expect(brains.getByRole('button', { name: 'Remove' })).toBeVisible()
  await brains.locator('.back').click()
  // Adding one: a key, OpenAI's alone, and no other way.
  await brains.getByRole('button', { name: 'Add a brain' }).click()
  await expect(brains.locator('[data-brain]')).toHaveCount(1)
  await brains.locator('[data-brain="key"]').click()
  await expect(brains.locator('#brain-provider option')).toHaveText(['OpenAI'])
})

test('a service’s refusal says what its tool takes, and a script parses a long result whole', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await turnOn(page, 'Computer in this tab')
  await page.keyboard.press('Escape')
  await connect(page, `${MAIL_URL}/rows/mcp`, 2)
  await ask(page, 'Query the ledger')
  // The sandbox starts first: as in computer.spec.js, that can take a while on a busy machine.
  await page.locator('.approval').getByRole('button', { name: 'Always allow' }).click({ timeout: 30_000 })
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Read 400 rows.', { timeout: 30_000 })

  const called = await page.evaluate(async () => {
    const { loaded } = await import('/ui/caps.js')
    const tool = loaded.value.get('connections').tools.find((/** @type {any} */ one) => one.spec.name.endsWith('_query_rows'))
    const context = { meta: {}, cite: () => [1] }
    const refused = async (/** @type {any} */ data) => tool.run({ data }, context).catch((/** @type {Error} */ error) => error.message)
    return {
      direct: await tool.run({ data: { mode: 'rows', url: 'a' } }, context),
      forScript: await tool.run({ data: { mode: 'rows', url: 'a' } }, { ...context, parent: 'c' }),
      asResult: await refused({ mode: 'guess' }),
      asProtocol: await refused({ mode: 'protocol' }),
    }
  })
  const takes = 'Its arguments: { data: { mode: "rows", url: string } | { mode?: "sql", query: string } }'
  expect(called.asResult).toBe(`Input validation error: Invalid arguments for tool query_rows: data: Invalid input\n${takes}`)
  expect(called.asProtocol).toBe(`Invalid params\n${takes}`)
  expect(called.direct.endsWith('… (cut here)')).toBe(true)
  expect(called.direct.length).toBeLessThan(12_100)
  expect(JSON.parse(called.forScript.slice(called.forScript.indexOf('{'))).results).toHaveLength(400)
})
