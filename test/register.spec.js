// SPDX-License-Identifier: MIT
// The register answers address the person in (D776): chosen under the language in Settings, of those the language offers,
// read by the brain at a conversation's start and as a note when it changes.
import { readFileSync } from 'node:fs'
import { test, expect, start, connectFakeBrain, ask, answered, openSettings, closeSettings, chooseLanguage } from './helpers.js'

const words = (/** @type {string} */ lang, part = 'dialogs/') => JSON.parse(readFileSync(new URL(`../app/locales/${part}${lang}.json`, import.meta.url), 'utf8'))
/** The frozen prompt of the task on show, then its notes. @param {import('@playwright/test').Page} page */
const told = (page) => page.evaluate(async () => {
  const records = (await import('/ui/state.js')).app.current.value?.records ?? []
  return [records.find((record) => record.meta?.prompt)?.meta?.prompt.system, ...records.flatMap((record) => (record.update?.sessionUpdate === '_system_note' ? [record.update.text] : []))].join('\n\n')
})

test('a register chosen under the language is what the brain reads; a language’s own are offered in it alone, and a change in a conversation is a note', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  const settings = await openSettings(page, words('en')['settings.general'])
  const register = settings.locator('select.register')
  await expect(register).toHaveAccessibleName('Tone')
  // English's own above, named as it is.
  await expect(register.locator('option')).toHaveText(['Shakespearean', 'Formal', 'Everyday', 'Casual'])
  await expect(register.locator('option[lang="en"]')).toHaveText(['Shakespearean'])
  await expect(register).toHaveValue('')
  await register.selectOption('formal')
  await closeSettings(page)
  await ask(page, 'Hello')
  await answered(page)
  expect(await told(page)).toMatch(/<\/language>\n\n<register>\nWrite every reply to the user in a formal, elevated register, .* What you write for the user to send or keep takes the register it needs\.\n<\/register>/)

  // In French, two of its own, named in French, in one scale: the French of Rabelais and Montaigne above, the slang of the cités below.
  await openSettings(page, words('en')['settings.general'])
  await chooseLanguage(settings, 'fr')
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(register).toHaveAccessibleName('Registre')
  await expect(register.locator('option')).toHaveText(['Vieux françois', 'Soutenu', 'Courant', 'Familier', 'Argotique'])
  await expect(register.locator('option[lang="fr"]')).toHaveText(['Vieux françois', 'Argotique'])
  await expect(register).toHaveValue('formal')
  await register.selectOption('old')
  await closeSettings(page)
  await ask(page, 'Bonjour')
  await answered(page, 2)
  expect(await told(page)).toContain('The <register> section is now:\nWhen you reply in French, write every sentence in the French of the sixteenth century, as Rabelais and Montaigne wrote it')

  // Another language doesn't offer French's: the everyday one there, said in words to a conversation that was told another.
  await openSettings(page, words('fr')['settings.general'])
  await chooseLanguage(settings, 'en')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(register.locator('option')).toHaveText(['Shakespearean', 'Formal', 'Everyday', 'Casual'])
  await expect(register).toHaveValue('')
  await closeSettings(page)
  await ask(page, 'Thanks')
  await answered(page, 3)
  expect(await told(page)).toContain('The <register> section is now:\nThe user no longer asks for a register: write to them in the neutral, standard register of their language')
  // And French has it again.
  await openSettings(page, words('en')['settings.general'])
  await chooseLanguage(settings, 'fr')
  await expect(register).toHaveValue('old')
})

test('what Jean says beside its answers takes the register kept, from the first showing: the welcome, the box and an offer; a language’s own in it alone', async ({ page }) => {
  await start(page)
  const question = page.locator('.hero-question'), box = page.locator('#prompt'), casual = words('en', 'register/')
  await expect(question).toHaveText(words('en', '')['welcome.question'])
  const settings = await openSettings(page, words('en')['settings.general'])
  await settings.locator('select.register').selectOption('casual')
  await closeSettings(page)
  await expect(question).toHaveText(casual['welcome.question.casual'])
  await expect(box).toHaveAttribute('placeholder', casual['composer.placeholder.casual'])
  // Kept, they are the room's first words, never the everyday ones a moment before.
  await page.reload()
  expect(await question.textContent()).toBe(casual['welcome.question.casual'])
  expect(await box.getAttribute('placeholder')).toBe(casual['composer.placeholder.casual'])
  // An offer in it too: a spreadsheet shared brings the computer's.
  await connectFakeBrain(page)
  await page.locator('.composer input[type="file"]').setInputFiles({ name: 'Sales.csv', mimeType: 'text/csv', buffer: Buffer.from('month,total\nJan,10\n') })
  await expect(page.locator('aside.offer')).toContainText(casual['cap.computer.offer.casual'])
  await page.locator('aside.offer').getByRole('button', { name: 'No thanks' }).click()
  // Japanese's own, in Japanese alone.
  await openSettings(page, words('en')['settings.general'])
  await chooseLanguage(settings, 'ja')
  await settings.locator('select.register').selectOption('kansai')
  await closeSettings(page)
  await expect(question).toHaveText('なに手伝うたらええ？')
  await openSettings(page, words('ja')['settings.general'])
  await chooseLanguage(settings, 'en')
  await closeSettings(page)
  await expect(question).toHaveText(words('en', '')['welcome.question'])
})

test('by default nothing of a register is sent', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await ask(page, 'Hello')
  await answered(page)
  expect(await told(page)).not.toContain('register')
})

for (const lang of ['ar', 'ja']) {
  test(`the register’s row is in the language’s own words, and fits a phone’s width (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await start(page, lang)
    const all = words(lang)
    const settings = await openSettings(page, all['settings.general'])
    const register = settings.locator('select.register'), row = settings.locator('li:has(select.register)')
    await expect(register).toHaveAccessibleName(all['settings.register'])
    await expect(row.locator('small')).toHaveText(all['settings.registerText'])
    // Japanese's own around its three: a samurai's speech above, Kansai's below.
    const three = [all['register.formal'], all['register.everyday'], all['register.casual']]
    await expect(register.locator('option')).toHaveText(lang === 'ja' ? ['武士言葉', ...three, '関西弁'] : three)
    const [box, panel] = await Promise.all([register.boundingBox(), settings.locator('.settings-panel').boundingBox()])
    expect(box && panel && box.x >= panel.x && box.x + box.width <= panel.x + panel.width, 'the menu stays within the panel').toBe(true)
    // The welcome and the box speak in it, within a phone's width.
    await register.selectOption('formal')
    await closeSettings(page)
    const question = page.locator('.hero-question')
    await expect(question).toHaveText(words(lang, 'register/')['welcome.question.formal'])
    expect(await question.evaluate((element) => element.scrollWidth <= element.clientWidth && element.getBoundingClientRect().right <= innerWidth), 'the question fits').toBe(true)
    await expect(page.locator('#prompt')).toHaveAttribute('placeholder', words(lang, 'register/')['composer.placeholder.formal'])
  })
}
