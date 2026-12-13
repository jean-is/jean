// SPDX-License-Identifier: MIT
// AI included (D784): with Jean's inference gateway in the policy, the first message offers its free AI first, which
// answers at once with a secret Jean made as its key; today's cap offers the plan, Stripe's page, here at once back with
// ?included, ties it to the same secret and asks the stopped request again, the month's cap offers another month, and
// Settings › Brains names the brain AI included, with the invoices and an invitation for a colleague. The gateway is a
// fake; its answers come from the fake brain.
import { readFile } from 'node:fs/promises'
import { test, expect, start, ask, openSettings, withPolicy, BRAIN_URL } from './helpers.js'

const GATEWAY = 'https://inference.test/'

/**
 * The gateway, faked: the brain's requests passed to the fake brain, or refused at a cap, and the plans' actions.
 * @param {import('@playwright/test').Page} page @param {Record<string, (body: any) => any>} [plans]
 */
async function gateway(page, plans = {}) {
  const seen = { cap: '', keys: /** @type {string[]} */ ([]), asked: /** @type {Record<string, any>[]} */ ([]), at: /** @type {string[]} */ ([]) }
  // The brain's requests, from anywhere or from Europe alone (/eu/v1), each one's place kept.
  await page.route(new RegExp(`^${GATEWAY}(eu/)?v1/`), async (route) => {
    const headers = route.request().headers()
    seen.keys.push(headers.authorization)
    const [, europe = '', path] = /^\/(eu\/)?v1(.*)$/.exec(new URL(route.request().url()).pathname) ?? []
    seen.at.push(europe ? 'europe' : 'world')
    if (path === '/models') return route.fulfill({ json: { data: (europe ? ['google/gemini-3.5-flash-lite', 'google/gemini-3.8-flash', 'google/gemini-4-carbon'] : ['anthropic/claude-haiku-5.5', 'google/gemini-3.8-flash', 'anthropic/claude-sonnet-5.5']).map((id) => ({ id })) } })
    if (seen.cap) return route.fulfill({ status: 402, json: { error: { code: 402, message: `${seen.cap}: refused.` } } })
    return route.fulfill({ response: await route.fetch({ url: `${BRAIN_URL}${path}` }) })
  })
  await page.route(`${GATEWAY}*`, async (route) => {
    // What it offers, Europe alone among it, isn't one of the plans' actions.
    if (route.request().method() === 'GET') return route.fulfill({ json: plans['']?.({}) ?? {} })
    const action = new URL(route.request().url()).pathname.slice(1), body = route.request().postDataJSON()
    seen.asked.push({ action, ...body })
    return route.fulfill({ json: plans[action]?.(body) ?? {} })
  })
  return seen
}

test('the first message offers free AI at once; today’s cap offers the plan, paid on Stripe’s page; the month’s cap another month; whoever paid has invoices and invitations', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await withPolicy(page, { urls: { inference: GATEWAY } })
  let claims = 0
  const seen = await gateway(page, {
    // Stripe's page, which brings the person back once paid, before Stripe's event has come.
    checkout: (body) => ({ url: `${body.back}?included` }),
    claim: () => (++claims > 1 ? { state: 'live', owner: true, seats: 2 } : { state: 'waiting' }),
    invite: () => ({ invite: 'i'.repeat(43) }),
    portal: () => ({ url: 'https://billing.stripe.test/p/session' }),
  })
  await page.route('https://billing.stripe.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Invoices</title>' }))

  await start(page)
  await ask(page, 'Explain photosynthesis in simple words')
  const dialog = page.locator('app-first .first')
  await expect(dialog.locator('.first-included')).toHaveText('Start for free')
  await expect(dialog.locator('.first-where')).toHaveText('No account and no key: free each day, up to a limit. For more, AI included is €9 a month.')
  // OpenRouter, and that Jean has no tie to it, are What matters' only.
  await expect(dialog).not.toContainText('OpenRouter')
  await dialog.locator('.first-included').click()

  // Free, at once: the request kept is answered through the gateway, a secret of Jean's own as its key, nothing paid.
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  await expect(page.locator('.msg-user').first()).toContainText('Explain photosynthesis')
  const brain = await page.evaluate(() => import('/ui/state.js').then(({ app }) => app.settings.value.brains[0]))
  expect(brain).toMatchObject({ provider: 'openrouter', included: 'free', baseURL: 'https://inference.test/v1', model: 'google/gemini-3.8-flash' })
  const key = seen.keys.at(-1)
  expect(key).toMatch(/^Bearer [\w-]{43}$/)
  expect(seen.asked).toEqual([])

  // Today's free AI used up: Not now first, the plan, or another brain.
  seen.cap = 'day'
  await ask(page, 'And now the water cycle')
  const question = page.locator('.ask')
  await expect(question).toContainText('Today’s free AI is used up. It comes back tomorrow.')
  await expect(question.getByRole('radio', { name: 'Not now' })).toBeChecked()
  await expect(question.getByRole('radio', { name: 'Use another brain' })).toBeVisible()
  await question.getByRole('radio', { name: 'AI included, €9 a month' }).check()
  seen.cap = ''
  await question.getByRole('button', { name: 'Send' }).click()

  // Back from paying, said on screen while Stripe's event comes: the same secret holds the plan, and the request stopped is asked again.
  await expect(page.getByText('Payment received. Getting your brain ready…')).toBeVisible()
  await expect(page.getByText('AI included is ready.')).toBeVisible()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('And now the water cycle')
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)
  expect(page.url()).not.toContain('included')
  expect(seen.asked.map(({ action }) => action)).toEqual(['checkout', 'claim', 'claim'])
  expect(`Bearer ${seen.asked[0].token}`).toBe(key)
  expect(seen.asked[1].token).toBe(seen.asked[0].token)
  expect(await page.evaluate(() => import('/ui/state.js').then(({ app }) => app.settings.value.brains.map((one) => one.included)))).toEqual(['owner'])

  // The month's cap: Not now first, another month's AI, or another brain.
  seen.cap = 'month'
  await ask(page, 'And the carbon cycle')
  await expect(question).toContainText('This month’s AI is used up. It comes back on')
  await expect(question.getByRole('radio', { name: 'Not now' })).toBeChecked()
  await expect(question.getByRole('radio', { name: 'Add a month’s AI, €9' })).toBeVisible()
  await question.getByRole('button', { name: 'Send' }).click()
  await expect(question).toHaveCount(0)
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)

  // Settings › Brains: the brain is AI included, its key never checked at OpenRouter's; whoever paid copies an invitation, and finds invoices on Stripe's page.
  const settings = await openSettings(page, 'Brains')
  await expect(settings.getByText('AI included, as much as each message needs')).toBeVisible()
  await expect(settings.getByText('AI included · gemini-3.8-flash')).toBeVisible()
  await expect(settings.getByText('Needs you')).toHaveCount(0)
  const part = settings.locator('section.included')
  await expect(part.locator('h3')).toHaveText('AI included')
  await expect(part).toContainText('keeps none of them')
  await part.getByRole('button', { name: 'Invite a colleague' }).click()
  await expect(page.getByText('Invitation copied.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`\\?join=${'i'.repeat(43)}$`))
  await part.getByRole('button', { name: /Payment and invoices/ }).click()
  await expect(page).toHaveURL('https://billing.stripe.test/p/session')
  expect(seen.asked.at(-1)).toMatchObject({ action: 'portal', token: seen.asked[0].token })
})

test('an invitation joins the team’s plan with a secret of its own; a colleague has no invoices nor invitations', async ({ page }) => {
  await withPolicy(page, { urls: { inference: GATEWAY } })
  const seen = await gateway(page, {
    join: (body) => ({ state: body.invite === 'j'.repeat(43) ? 'joined' : 'unknown' }),
    claim: () => ({ state: 'live', owner: false, seats: 2 }),
  })
  await start(page)
  await page.goto(`./?join=${'j'.repeat(43)}`)
  await expect(page.getByText('AI included is ready.')).toBeVisible()
  // Nothing was paid here.
  await expect(page.getByText('Payment received', { exact: false })).toHaveCount(0)
  expect(seen.asked.map(({ action }) => action)).toEqual(['join', 'claim'])
  expect(seen.asked[0].token).toMatch(/^[\w-]{43}$/)
  const settings = await openSettings(page, 'Brains')
  await expect(settings.locator('section.included h3')).toHaveText('AI included')
  await expect(settings.locator('section.included button')).toHaveCount(0)
})

test('free, Settings › Brains offers the plan', async ({ page }) => {
  await withPolicy(page, { urls: { inference: GATEWAY } })
  const seen = await gateway(page, { checkout: () => ({ url: 'https://checkout.stripe.test/c/pay' }) })
  await page.route('https://checkout.stripe.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Pay</title>' }))
  await start(page)
  await ask(page, 'Hello')
  await page.locator('app-first .first-included').click()
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  const settings = await openSettings(page, 'Brains')
  await settings.locator('section.included').getByRole('button', { name: /AI included, €9 a month/ }).click()
  await expect(page).toHaveURL('https://checkout.stripe.test/c/pay')
  expect(seen.asked.map(({ action }) => action)).toEqual(['checkout'])
})

for (const lang of ['ar', 'ja']) {
  test(`in ${lang}, the first message offers free AI in its own words, the price in its numbers, nothing cut at 320 px`, async ({ page }) => {
    const words = JSON.parse(await readFile(new URL(`../app/locales/first/${lang}.json`, import.meta.url), 'utf8'))
    await withPolicy(page, { urls: { inference: GATEWAY } })
    await page.setViewportSize({ width: 320, height: 720 })
    await start(page, lang)
    await ask(page, 'Hello')
    const button = page.locator('app-first .first-included')
    const price = await page.evaluate((lang) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(9), lang)
    await expect(button).toHaveText(words['first.free'])
    await expect(page.locator('app-first .first-where')).toHaveText(words['first.includedText'].replace('{price}', price))
    expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

// From Europe alone (D784): where the device's time zone is in Europe and the gateway offers it, the brain answers at /eu/v1;
// the person switches it off in Settings › Brains, and policy's `region` holds it either way.
const brainOf = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => import('/ui/state.js').then(({ app }) => app.settings.value.brains[0]))
/** @param {import('@playwright/test').Page} page */
async function startFree(page) {
  await start(page)
  await ask(page, 'Hello')
  await page.locator('app-first .first-included').click()
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)
}

test.describe('in Paris', () => {
  test.use({ timezoneId: 'Europe/Paris' })

  test('AI included answers from Europe alone, Gemini 3.8 Flash its everyday version, until the person switches it off', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY } })
    const seen = await gateway(page, { '': () => ({ format: 1, free: true, plans: true, europe: true }) })
    await startFree(page)
    expect(await brainOf(page)).toMatchObject({ baseURL: 'https://inference.test/eu/v1', api: 'openai', model: 'google/gemini-3.8-flash' })
    expect(new Set(seen.at)).toEqual(new Set(['europe']))
    const settings = await openSettings(page, 'Brains')
    const europe = settings.getByRole('switch', { name: /Keep requests in Europe/ })
    await expect(europe).toBeChecked()
    await expect(settings.locator('section.included')).toContainText('Only servers in Europe answer them.')
    await europe.uncheck()
    await expect.poll(() => brainOf(page)).toMatchObject({ baseURL: 'https://inference.test/v1', api: 'openai', model: 'google/gemini-3.8-flash' })
    await page.keyboard.press('Escape')
    seen.at.length = 0
    await ask(page, 'Again')
    await expect(page.locator('.msg-jean .prose').last()).toContainText('Again')
    expect(seen.at).not.toContain('europe')
  })

  test('a gateway that offers no Europe, on a plan without it, answers from anywhere, with no switch', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY } })
    const seen = await gateway(page, { '': () => ({ format: 1, free: true, plans: true, europe: false }) })
    await startFree(page)
    expect((await brainOf(page)).baseURL).toBe('https://inference.test/v1')
    expect(seen.at).not.toContain('europe')
    await expect((await openSettings(page, 'Brains')).locator('section.included')).toBeVisible()
    await expect(page.getByRole('switch', { name: /Keep requests in Europe/ })).toHaveCount(0)
  })

  test('policy holds it to anywhere, and says who set it', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY }, region: 'world' })
    await gateway(page, { '': () => ({ format: 1, europe: true }) })
    await startFree(page)
    expect((await brainOf(page)).baseURL).toBe('https://inference.test/v1')
    const europe = (await openSettings(page, 'Brains')).getByRole('switch', { name: /Keep requests in Europe/ })
    await expect(europe).not.toBeChecked()
    await expect(europe).toBeDisabled()
    await expect(page.locator('section.included')).toContainText('Set by your organization')
  })
})

test.describe('in New York', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('AI included answers from anywhere, unless policy holds it to Europe', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY } })
    await gateway(page, { '': () => ({ format: 1, europe: true }) })
    await startFree(page)
    expect((await brainOf(page)).baseURL).toBe('https://inference.test/v1')
    await expect((await openSettings(page, 'Brains')).getByRole('switch', { name: /Keep requests in Europe/ })).not.toBeChecked()
  })

  test('held to Europe by policy, the brain answers there, the switch locked on', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY }, region: 'europe' })
    const seen = await gateway(page, { '': () => ({ format: 1, europe: true }) })
    await startFree(page)
    expect((await brainOf(page)).baseURL).toBe('https://inference.test/eu/v1')
    expect(new Set(seen.at)).toEqual(new Set(['europe']))
    const europe = (await openSettings(page, 'Brains')).getByRole('switch', { name: /Keep requests in Europe/ })
    await expect(europe).toBeChecked()
    await expect(europe).toBeDisabled()
  })
})

test.describe('in New York, then held', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('a brain made before policy holds it to Europe moves there, its versions listed there', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY } })
    const seen = await gateway(page, { '': () => ({ format: 1, europe: true }) })
    await startFree(page)
    expect((await brainOf(page)).baseURL).toBe('https://inference.test/v1')
    await page.route((url) => url.pathname === '/policy.json', (route) => route.fulfill({ json: { urls: { inference: GATEWAY }, region: 'europe' } }))
    seen.at.length = 0
    await page.reload()
    await expect.poll(() => brainOf(page)).toMatchObject({ baseURL: 'https://inference.test/eu/v1', api: 'openai', model: 'google/gemini-3.8-flash' })
    await expect.poll(() => seen.at).toContain('europe')
  })
})
