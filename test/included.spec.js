// SPDX-License-Identifier: MIT
// Jean Cloud (D784): with Jean's inference gateway in the policy, the first message offers its free AI first, which
// answers at once with a secret Jean made as its key; today's cap offers credits, so many euros of them chosen in Settings ›
// Brains, then Stancer's page, here at once back with ?included, which ties them to the same secret, asks the stopped
// request again and opens Settings › Invoices on the invoice and the link that moves the credits; credits used up offer
// more, and Settings › Brains names the brain Jean Cloud, with the credits left, the invoices and an invitation for a
// colleague; an invoice's link moves the credits to this Jean. The gateway is a fake; its answers come from the fake brain.
import { readFile } from 'node:fs/promises'
import { test, expect, start, ask, openSettings, withPolicy, BRAIN_URL } from './helpers.js'

const GATEWAY = 'https://inference.test/'

/**
 * The gateway, faked: the brain's requests passed to the fake brain, or refused when nothing pays, and the actions for credits.
 * @param {import('@playwright/test').Page} page @param {Record<string, (body: any) => any>} [actions]
 */
async function gateway(page, actions = {}) {
  const seen = { cap: '', keys: /** @type {string[]} */ ([]), asked: /** @type {Record<string, any>[]} */ ([]), at: /** @type {string[]} */ ([]) }
  // The brain's requests, from anywhere or from Europe alone (/eu/v1), each one's place kept.
  await page.route(new RegExp(`^${GATEWAY}(eu/)?v1/`), async (route) => {
    const headers = route.request().headers()
    seen.keys.push(headers.authorization)
    const [, europe = '', path] = /^\/(eu\/)?v1(.*)$/.exec(new URL(route.request().url()).pathname) ?? []
    seen.at.push(europe ? 'europe' : 'world')
    // Gemini's on Vertex AI, from anywhere as from Europe.
    if (path === '/models') return route.fulfill({ json: { data: ['google/gemini-3.5-flash-lite', 'google/gemini-3.8-flash', 'google/gemini-4-carbon'].map((id) => ({ id })) } })
    if (seen.cap) return route.fulfill({ status: 402, json: { error: { code: 402, message: `${seen.cap}: refused.` } } })
    return route.fulfill({ response: await route.fetch({ url: `${BRAIN_URL}${path}` }) })
  })
  await page.route(`${GATEWAY}*`, async (route) => {
    // What it offers, credits and Europe alone among it, isn't one of the actions for credits.
    if (route.request().method() === 'GET') return route.fulfill({ json: actions['']?.({}) ?? { format: 1, free: true, credits: true } })
    const action = new URL(route.request().url()).pathname.slice(1), body = route.request().postDataJSON()
    seen.asked.push({ action, ...body })
    // An invoice is a page of HTML; the rest, JSON.
    const out = actions[action]?.(body) ?? {}
    return route.fulfill(typeof out === 'string' ? { contentType: 'text/html', body: out } : { json: out })
  })
  return seen
}

test('the first message offers free AI at once; today’s cap offers credits, so many chosen, then Stancer’s page, then the invoice and its link; credits used up offer more; whoever bought sees what is left, invoices and invitations', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await withPolicy(page, { urls: { inference: GATEWAY } })
  let claims = 0
  const seen = await gateway(page, {
    // Stancer's page, which brings the person back once paid, before Stancer's event has come.
    checkout: (body) => ({ url: `${body.back}?included` }),
    claim: () => (++claims > 1 ? { state: 'live', owner: true } : { state: 'waiting' }),
    balance: () => ({ credits: 940, owner: true }),
    invite: () => ({ invite: 'i'.repeat(43) }),
    invoices: () => ({ invoices: [{ number: 'JC-000001', at: Date.UTC(2027, 2, 10, 12), amount: 2000 }], recover: 'r'.repeat(43) }),
    invoice: (body) => `<!doctype html><title>${body.number}</title>`,
  })

  await start(page)
  await ask(page, 'Explain photosynthesis in simple words')
  const dialog = page.locator('app-first .first')
  await expect(dialog.locator('.first-included')).toHaveText('Start for free')
  await expect(dialog.locator('.first-where')).toHaveText('No account and no key: free credits to start, then a little free each day. More credits from €5.')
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
  // What it did names Jean Cloud, never OpenRouter, the provider its gateway speaks like.
  await expect(page.locator('details.step summary').filter({ hasText: 'asked once' }).last()).toContainText('Jean Cloud · gemini-3.8-flash')

  // Today's free AI used up, welcome credits too: Not now first, credits, or another brain.
  seen.cap = 'day'
  await ask(page, 'And now the water cycle')
  const question = page.locator('.ask')
  await expect(question).toContainText('Today’s free AI is used up. It comes back tomorrow.')
  await expect(question.getByRole('radio', { name: 'Not now' })).toBeChecked()
  await expect(question.getByRole('radio', { name: 'Use another brain' })).toBeVisible()
  await question.getByRole('radio', { name: 'Buy credits, from €5' }).check()
  seen.cap = ''
  await question.getByRole('button', { name: 'Send' }).click()

  // How much first, in Settings › Brains, ten euros unless changed, and a business's details for its invoice: Stancer's page takes a fixed amount.
  const buying = page.locator('app-settings dialog[open] section.included')
  const amount = buying.getByLabel('Amount')
  await expect(amount.locator('option')).toHaveText(['€5 · 500 credits', '€10 · 1,000 credits', '€20 · 2,000 credits', '€50 · 5,000 credits', '€100 · 10,000 credits', '€250 · 25,000 credits'])
  await expect(amount).toHaveValue('10')
  await amount.selectOption('20')
  await buying.getByLabel('Company name, for the invoice (optional)').fill('Acme SARL')
  await expect(buying.getByLabel('VAT number (optional)')).toHaveValue('')
  // Not without the buyer's express request to use the credits at once, knowing what a withdrawal then refunds.
  await buying.getByRole('button', { name: 'Continue to payment' }).click()
  await expect(buying.getByLabel(/I ask to use my credits at once/)).toBeFocused()
  expect(seen.asked.map(({ action }) => action)).not.toContain('checkout')
  await buying.getByLabel(/I ask to use my credits at once/).check()
  await buying.getByRole('button', { name: 'Continue to payment' }).click()

  // Back from paying, said on screen while Stancer's event comes: the same secret holds the credits, the request stopped is
  // asked again, and Settings › Invoices opens on the invoice and the link that moves the credits, which nothing else keeps.
  await expect(page.getByText('Payment received. Adding your credits…')).toBeVisible()
  await expect(page.getByText('Jean Cloud is ready.')).toBeVisible()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('And now the water cycle')
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)
  expect(page.url()).not.toContain('included')
  const invoices = page.locator('app-settings dialog[open] .settings-panel')
  await expect(invoices.getByRole('heading', { name: 'Invoices' })).toBeVisible()
  await expect(invoices).toContainText('Keep this link: opened on another device, it moves your credits there. Each invoice holds it too.')
  await expect(invoices.locator('.machine-line code')).toHaveText(new RegExp(`/\\?recover=${'r'.repeat(43)}$`))
  await expect(invoices.locator('.list li')).toHaveCount(1)
  await expect(invoices.locator('.list li')).toContainText(['JC-000001'])
  await expect(invoices.locator('.list li')).toContainText(['€20.00'])
  const [file] = await Promise.all([page.waitForEvent('download'), invoices.getByRole('button', { name: 'Download' }).click()])
  expect(file.suggestedFilename()).toBe('JC-000001.html')
  // What is left is asked each time Settings › Brains shows it after a change.
  const asked = seen.asked.filter(({ action }) => action !== 'balance')
  expect(asked.map(({ action }) => action)).toEqual(['checkout', 'claim', 'claim', 'invoices', 'invoice'])
  expect(asked[0]).toMatchObject({ amount: 20, consent: true, company: 'Acme SARL', vat: '', address: '' })
  expect(`Bearer ${asked[0].token}`).toBe(key)
  expect(new Set(seen.asked.map(({ token }) => token))).toEqual(new Set([asked[0].token]))
  expect(asked.at(-1)).toMatchObject({ number: 'JC-000001' })
  expect(await page.evaluate(() => import('/ui/state.js').then(({ app }) => app.settings.value.brains.map((one) => one.included)))).toEqual(['owner'])
  await page.keyboard.press('Escape')
  await expect(invoices).toHaveCount(0)

  // Credits used up: Not now first, more, or another brain.
  seen.cap = 'credits'
  await ask(page, 'And the carbon cycle')
  await expect(question).toContainText('Your credits are used up.')
  await expect(question.getByRole('radio', { name: 'Not now' })).toBeChecked()
  await expect(question.getByRole('radio', { name: 'Buy credits, from €5' })).toBeVisible()
  await question.getByRole('button', { name: 'Send' }).click()
  await expect(question).toHaveCount(0)
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)

  // Settings › Brains: the brain is Jean Cloud, its key never checked at OpenRouter's, its credits left said; whoever bought buys more, copies an invitation, and finds the invoices in Settings › Invoices.
  const settings = await openSettings(page, 'Brains')
  await expect(settings.getByText('Jean Cloud, as much as each message needs')).toBeVisible()
  await expect(settings.getByText('Jean Cloud · gemini-3.8-flash')).toBeVisible()
  await expect(settings.getByText('Needs you')).toHaveCount(0)
  const part = settings.locator('section.included')
  await expect(part.locator('h3')).toHaveText('Jean Cloud')
  await expect(part).toContainText('keeps none of them')
  await expect(part.getByText('940 credits left')).toBeVisible()
  await expect(part.getByRole('button', { name: /Buy credits, from €5/ })).toBeVisible()
  await part.getByRole('button', { name: 'Invite a colleague' }).click()
  await expect(page.getByText('Invitation copied.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`\\?join=${'i'.repeat(43)}$`))
  await part.getByRole('button', { name: 'Invoices' }).click()
  await expect(settings.getByRole('heading', { name: 'Invoices' })).toBeVisible()
  await expect(settings.locator('.settings-nav [aria-current="page"]')).toHaveText('Invoices')
  await expect(settings.locator('.list li')).toContainText(['JC-000001'])
})

test('an invitation joins the team’s credits with a secret of its own; a colleague sees what is left, and has nothing to buy, no invoices nor invitations', async ({ page }) => {
  await withPolicy(page, { urls: { inference: GATEWAY } })
  const seen = await gateway(page, {
    join: (body) => ({ state: body.invite === 'j'.repeat(43) ? 'joined' : 'unknown' }),
    claim: () => ({ state: 'live', owner: false }),
    balance: () => ({ credits: 1, owner: false }),
  })
  await start(page)
  await page.goto(`./?join=${'j'.repeat(43)}`)
  await expect(page.getByText('Jean Cloud is ready.')).toBeVisible()
  // Nothing was paid here.
  await expect(page.getByText('Payment received', { exact: false })).toHaveCount(0)
  expect(seen.asked.map(({ action }) => action)).toEqual(['join', 'claim'])
  expect(seen.asked[0].token).toMatch(/^[\w-]{43}$/)
  const settings = await openSettings(page, 'Brains')
  await expect(settings.locator('section.included h3')).toHaveText('Jean Cloud')
  await expect(settings.locator('section.included')).toContainText('1 credit left')
  await expect(settings.locator('section.included button')).toHaveCount(0)
})

test('an invoice’s link moves the credits to this Jean, its secret now whoever bought them; one that no longer works says so', async ({ page }) => {
  await withPolicy(page, { urls: { inference: GATEWAY } })
  const seen = await gateway(page, {
    recover: (body) => (body.code === 'r'.repeat(43) ? { state: 'recovered' } : { state: 'unknown' }),
    claim: () => ({ state: 'live', owner: true }),
  })
  await start(page)
  await page.goto(`./?recover=${'x'.repeat(43)}`)
  await expect(page.getByText('This link no longer works.')).toBeVisible()
  await page.goto(`./?recover=${'r'.repeat(43)}`)
  await expect(page.getByText('Jean Cloud is ready.')).toBeVisible()
  expect(seen.asked.map(({ action }) => action)).toEqual(['recover', 'recover', 'claim'])
  expect(seen.asked[1].token).toBe(seen.asked[0].token)
  expect(await page.evaluate(() => import('/ui/state.js').then(({ app }) => app.settings.value.brains.map((one) => one.included)))).toEqual(['owner'])
})

test('free, Settings › Brains offers credits: how much, then Stancer’s page; free, there are no invoices', async ({ page }) => {
  await withPolicy(page, { urls: { inference: GATEWAY } })
  const seen = await gateway(page, { checkout: () => ({ url: 'https://payment.stancer.test/payment_intents/pi_1' }) })
  await page.route('https://payment.stancer.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Pay</title>' }))
  await start(page)
  await ask(page, 'Hello')
  await page.locator('app-first .first-included').click()
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  const settings = await openSettings(page, 'Brains')
  await expect(settings.locator('.settings-nav button', { hasText: 'Invoices' })).toHaveCount(0)
  const part = settings.locator('section.included')
  await expect(part.getByRole('button', { name: 'Invoices' })).toHaveCount(0)
  await part.getByRole('button', { name: /Buy credits, from €5/ }).click()
  await expect(part.getByRole('button', { name: /Buy credits/ })).toHaveCount(0)
  await part.getByLabel(/I ask to use my credits at once/).check()
  await part.getByRole('button', { name: 'Continue to payment' }).click()
  await expect(page).toHaveURL('https://payment.stancer.test/payment_intents/pi_1')
  expect(seen.asked.map(({ action }) => action)).toEqual(['balance', 'checkout'])
  expect(seen.asked[1]).toMatchObject({ amount: 10, consent: true, company: '', vat: '', address: '' })
})

for (const lang of ['ar', 'ja']) {
  test(`in ${lang}, the first message offers free AI in its own words, the price in its numbers, nothing cut at 320 px`, async ({ page }) => {
    const words = JSON.parse(await readFile(new URL(`../app/locales/first/${lang}.json`, import.meta.url), 'utf8'))
    await withPolicy(page, { urls: { inference: GATEWAY } })
    await gateway(page)
    await page.setViewportSize({ width: 320, height: 720 })
    await start(page, lang)
    await ask(page, 'Hello')
    const button = page.locator('app-first .first-included')
    const price = await page.evaluate((lang) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(5), lang)
    await expect(button).toHaveText(words['first.free'])
    await expect(page.locator('app-first .first-where')).toHaveText(words['first.includedText'].replace('{price}', price))
    expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test(`in ${lang}, buying asks how much in its own words and numbers, and Settings › Invoices shows the link and each invoice, nothing cut at 320 px`, async ({ page }) => {
    const read = async (/** @type {string} */ part) => JSON.parse(await readFile(new URL(`../app/locales/${part}${lang}.json`, import.meta.url), 'utf8'))
    const words = { ...(await read('')), ...(await read('dialogs/')), ...(await read('included/')) }
    await withPolicy(page, { urls: { inference: GATEWAY } })
    await gateway(page, {
      recover: () => ({ state: 'recovered' }),
      claim: () => ({ state: 'live', owner: true }),
      balance: () => ({ credits: 940, owner: true }),
      invoices: () => ({ invoices: [{ number: 'JC-000002', at: Date.UTC(2027, 2, 10, 12), amount: 25000 }, { number: 'JC-000001', at: Date.UTC(2027, 0, 4, 12), amount: 500 }], recover: 'r'.repeat(43) }),
    })
    await page.setViewportSize({ width: 320, height: 720 })
    await start(page, lang)
    await page.goto(`./?recover=${'r'.repeat(43)}`)
    await expect(page.getByText(words['included.ready'].replace('{name}', 'Jean'))).toBeVisible()
    /** Nothing wider than the screen, and nothing cut in what `within` holds. @param {string} within */
    const fits = (within) => page.evaluate((within) => [document.documentElement.scrollWidth <= innerWidth,
      [...document.querySelectorAll(`${within} *`)].every((element) => element.scrollWidth <= element.clientWidth + 1 || getComputedStyle(element).display === 'inline')], within)
    const settings = await openSettings(page, words['settings.brains'])
    const part = settings.locator('section.included')
    // More credits is the first of three, once the gateway has said it sells them, which outside Europe is only asked here.
    await expect(part.locator('.row .button')).toHaveCount(3)
    await part.locator('.row .button').first().click()
    // The amounts in this language's numbers, each with its credits, the language's own plural.
    const first = await page.evaluate(({ lang, forms }) => forms[new Intl.PluralRules(lang).select(500)].replace('{price}', new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(5))
      .replace('{count}', new Intl.NumberFormat(lang).format(500)), { lang, forms: words['included.pack'] })
    await expect(part.locator('option').first()).toHaveText(first)
    await expect(part.locator('label')).toContainText([words['included.amount'], words['included.company'], words['included.vat'], words['included.address'], words['included.consent']])
    await expect(part.getByRole('button', { name: words['included.pay'] })).toBeVisible()
    expect(await fits('app-settings section.included')).toEqual([true, true])
    await settings.locator('.settings-nav button', { hasText: words['included.manage'] }).click()
    const panel = settings.locator('.settings-panel')
    await expect(panel.getByRole('heading')).toHaveText(words['included.manage'])
    await expect(panel.locator('p').first()).toHaveText(words['included.keep'])
    // The link reads left to right, whatever the language around it.
    await expect(panel.locator('.machine-line code')).toHaveAttribute('dir', 'ltr')
    await expect(panel.locator('.list li')).toHaveCount(2)
    await expect(panel.locator('.list li button')).toHaveText([words['included.download'], words['included.download']])
    const total = await page.evaluate((lang) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }).format(250), lang)
    await expect(panel.locator('.list li').first()).toContainText(total)
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    expect(await fits('app-settings .settings-panel')).toEqual([true, true])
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

test('a gateway that sells no credits gives free AI alone: the first message promises none, its day used up offers none, nor does Settings › Brains', async ({ page }) => {
  await withPolicy(page, { urls: { inference: GATEWAY } })
  const seen = await gateway(page, { '': () => ({ format: 1, free: true, credits: false, europe: false }) })
  await start(page)
  await ask(page, 'Hello')
  await expect(page.locator('app-first .first-where')).toHaveText('No account and no key: free credits to start, then a little free each day.')
  await page.locator('app-first .first-included').click()
  await expect(page.locator('.msg-jean .prose').last()).not.toBeEmpty()
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)
  seen.cap = 'day'
  await ask(page, 'And now the water cycle')
  const question = page.locator('.ask')
  await expect(question).toContainText('Today’s free AI is used up. It comes back tomorrow.')
  await expect(question.getByRole('radio', { name: 'Not now' })).toBeChecked()
  await expect(question.getByRole('radio', { name: 'Use another brain' })).toBeVisible()
  await expect(question.getByRole('radio', { name: /Buy credits/ })).toHaveCount(0)
  await question.getByRole('button', { name: 'Send' }).click()
  await expect(question).toHaveCount(0)
  const part = (await openSettings(page, 'Brains')).locator('section.included')
  await expect(part.locator('h3')).toHaveText('Jean Cloud')
  await expect(part).toContainText('only to check for abuse. A little is free each day, plus credits to start.')
  await expect(part).not.toContainText('credits you buy')
  await expect(part.locator('button')).toHaveCount(0)
  expect(seen.asked.map(({ action }) => action)).not.toContain('checkout')
})

test.describe('in Paris', () => {
  test.use({ timezoneId: 'Europe/Paris' })

  test('Jean Cloud answers from Europe alone, Gemini 3.8 Flash its everyday version, until the person switches it off', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY } })
    const seen = await gateway(page, { '': () => ({ format: 1, free: true, credits: true, europe: true }) })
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

  test('a gateway that offers no Europe answers from anywhere, with no switch', async ({ page }) => {
    await withPolicy(page, { urls: { inference: GATEWAY } })
    const seen = await gateway(page, { '': () => ({ format: 1, free: true, credits: true, europe: false }) })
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

  test('Jean Cloud answers from anywhere, unless policy holds it to Europe', async ({ page }) => {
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
