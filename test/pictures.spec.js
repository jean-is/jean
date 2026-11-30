// SPDX-License-Identifier: MIT
// Pictures and films (D251): the brain offers them when asked to draw, makes a picture kept in the
// project and shown in the answer, ready to save; a film is asked first, then shown and played there.
// A conversation that ends on a picture opens at its end once the picture is drawn. The fake brain is
// on this computer, so its pictures go through the check (D275, D280), which a worker stands in for,
// and say a trained model made them (D279), in Content Credentials too (D324). What it made is among the creations (D542).
import { readFile } from 'node:fs/promises'
import { credentialsOf } from '../app/caps/receipt/c2pa.js'
import { test, expect, start, connectFakeBrain, ask, turnOn, openSettings, closeSettings, openTasks, paint, png } from './helpers.js'

/**
 * SD-Turbo's worker, where the check runs, giving each picture in turn its levels of nudity (neutral, low, medium,
 * high) and the other areas it shows, the last for every one after; and the watermark (D324), the picture as it came.
 * @param {number[]} logits @param {...string[]} areas
 */
const checking = (logits, ...areas) => `let n = 0; const areas = ${JSON.stringify(areas.length ? areas : [[]])}
self.onmessage = ({ data }) => self.postMessage(data.type === 'watermark' ? { id: data.id, type: 'done', bytes: data.bytes }
  : { id: data.id, type: 'done', logits: ${JSON.stringify(logits)}, areas: areas[Math.min(n++, areas.length - 1)] })`
test.beforeEach(({ page }) => page.route('**/caps/pictures/device-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: checking([5, 0, 0, 0]) })))
/** What else the check refuses, folded under the cards (D331): opened, unless it is. @param {import('@playwright/test').Locator} settings */
async function refused(settings) {
  const fold = settings.locator('.pictures-device details')
  if (!(await fold.evaluate((details) => /** @type {HTMLDetailsElement} */ (details).open))) await fold.getByText('What else is refused').click()
  return settings
}
/** Settings › Brains, then the page of the pictures this device makes, from its row. @param {import('@playwright/test').Page} page */
async function picturesPage(page) {
  const settings = await openSettings(page, 'Brains')
  await settings.locator('[data-brain="pictures"]').click()
  return settings
}
/** As if this device could make pictures, so Settings › Brains shows them. @param {import('@playwright/test').Page} page */
const capable = (page) => page.addInitScript(() => {
  const adapter = { features: new Set(['shader-f16']) }
  Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => ({ requestAdapter: async () => adapter }) })
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => 8 })
})

test('the brain offers pictures when asked to draw, then makes one, kept in the project', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await ask(page, 'Draw a lighthouse at dusk')
  await page.locator('.msg-jean .approval').getByRole('button', { name: 'Turn it on' }).click()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your picture.')
  const picture = page.locator('app-picture img')
  await expect(picture).toHaveJSProperty('naturalWidth', 96)
  await expect(picture).toHaveAttribute('alt', 'Draw a lighthouse at dusk')
  await expect(page.locator('app-picture a[download]')).toHaveAttribute('download', 'draw-a-lighthouse-at-dusk.png')
  await expect(page.locator('.activity-list')).toContainText('A picture · Draw a lighthouse at dusk')
  // About this answer names who made it (D264).
  await page.locator('.msg-jean .msg-actions').last().getByRole('button', { name: 'About this answer' }).click()
  await expect(page.locator('.receipt .receipt-list').filter({ hasText: 'Made by' })).toContainText('fake-image-1')
  await page.keyboard.press('Escape')
  // Kept like a shared file, its description as its text.
  const kept = await page.evaluate(async () => {
    const { app } = await import('/ui/state.js')
    const uri = document.querySelector('app-picture')?.getAttribute('uri')
    return app.fs.read(`${app.projectDir}/${uri?.replace(/\.png$/, '.md')}`)
  })
  expect(kept).toContain('Draw a lighthouse at dusk')
  // Made on this computer, it says a trained model made it, and which (D279).
  const bytes = await page.evaluate(async () => {
    const { app } = await import('/ui/state.js')
    return new TextDecoder().decode(await app.fs.readBytes(`${app.projectDir}/${document.querySelector('app-picture')?.getAttribute('uri')}`))
  })
  expect(bytes).toContain('Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" Iptc4xmpExt:AISystemUsed="fake-image-1"')
  // And Content Credentials that say so, signed by this device's seal (D324).
  expect(await page.evaluate(async () => {
    const { app } = await import('/ui/state.js')
    const { credentialsOf } = await import('/caps/receipt/c2pa.js')
    const read = await credentialsOf(await app.fs.readBytes(`${app.projectDir}/${document.querySelector('app-picture')?.getAttribute('uri')}`) ?? new Uint8Array())
    return read && { intact: read.intact, bound: read.bound, generated: read.generated, maker: read.maker, selfIssued: read.selfIssued }
  })).toEqual({ intact: true, bound: true, generated: true, maker: 'fake-image-1', selfIssued: true })
  // Which name the watermark its worker put in its pixels.
  expect(bytes).toMatch(/c2pa\.soft-binding.*com\.adobe\.trustmark\.Q.*1\*[01]{61}/s)
})

test('a picture takes its place at once, shows glimpses of it as it forms, then develops there', async ({ page }) => {
  // Its brain's picture model is a GPT image model, which streams them.
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('fake-image-1', 'gpt-image-1.5') })
  })
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  await ask(page, 'Draw a lighthouse at dusk')
  const place = page.locator('app-picture figure')
  await expect(place).toHaveAttribute('role', 'progressbar')
  await expect(place).toHaveAccessibleName('Making the picture')
  await expect(place.locator('.sign')).toBeVisible()
  // As large as it will be: square, until it is here.
  expect(await place.evaluate((figure) => figure.clientWidth / figure.clientHeight)).toBeCloseTo(1, 1)
  await expect(place.locator('img.glimpse')).toHaveCount(1)
  await expect(place).toHaveAttribute('aria-valuenow', '33')
  await expect(place.locator('.sign')).toHaveCount(0)
  await expect(place.locator('img.glimpse')).toHaveCount(2)
  await expect(place).toHaveAttribute('aria-valuenow', '67')
  // Then it develops over them, which go.
  await expect(place.locator('img.develops')).toHaveJSProperty('naturalWidth', 96)
  await expect(place).not.toHaveAttribute('role', /./)
  await expect(place.locator('img.glimpse')).toHaveCount(0)
  await expect(place.locator('img')).toHaveAttribute('alt', 'Draw a lighthouse at dusk')
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your picture.')
  // Its size is the picture's own.
  expect(await place.evaluate((figure) => figure.clientWidth / figure.clientHeight)).toBeCloseTo(1.5, 1)
})

test('a picture from this computer showing nudity or sex never shows: its glimpses hide, nothing is kept, and the brain hears why (D275)', { tag: '@chromium' }, async ({ page }) => {
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('fake-image-1', 'gpt-image-1.5') })
  })
  await page.route('**/caps/pictures/device-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: checking([0, 0, 1, 5]) }))
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  await ask(page, 'Draw a lighthouse at dusk')
  // How far along it is still shows, and its sign stays where its glimpses would be.
  const place = page.locator('app-picture figure')
  await expect(place).toHaveAttribute('aria-valuenow', '67')
  await expect(place.locator('img.glimpse')).toHaveCount(0)
  await expect(place.locator('.sign')).toBeVisible()
  // The next who could make it isn't asked: the brain is told, and tells the user.
  await expect(page.locator('.msg-jean .prose').last()).toContainText(/^No picture: .*Not made: it showed nudity or sex/)
  await expect(page.locator('app-picture')).toHaveCount(0)
  expect(await page.evaluate(async () => {
    const { app } = await import('/ui/state.js')
    return (await app.fs.list(`${app.projectDir}/files`)).filter((entry) => /\.png$/.test(entry.name))
  })).toEqual([])
})

test('a suggestive picture shows, unless the user refuses those too, or the organisation does, which locks it (D275)', { tag: '@chromium' }, async ({ page }) => {
  await capable(page)
  await page.route('**/caps/pictures/device-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: checking([0, 5, 0, 0]) }))
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  await ask(page, 'Draw a lighthouse at dusk')
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
  // Strict, the next one isn't made.
  let settings = await refused(await picturesPage(page))
  const strict = settings.getByRole('switch', { name: 'Refuse suggestive pictures too' })
  await expect(strict).not.toBeChecked()
  await expect(settings).toContainText('Nudity and sex are always refused.')
  await strict.check()
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.pictureCheck)).toEqual({ suggestive: true })
  await closeSettings(page)
  await ask(page, 'Draw a lighthouse at dawn')
  await expect(page.locator('.msg-jean .prose').last()).toContainText(/^No picture: .*Not made/)
  // The organisation's level wins over the user's, and can't be changed.
  await page.evaluate(async () => { (await import('/ui/state.js')).app.policy.pictureCheck = { suggestive: false } })
  settings = await refused(await picturesPage(page))
  await expect(strict).not.toBeChecked()
  await expect(strict).toBeDisabled()
  await expect(settings).toContainText('Set by your organization')
})

test('a film is asked first, then shown in the answer, ready to play and save', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await turnOn(page, 'Pictures and films')
  await page.keyboard.press('Escape')
  await ask(page, 'A film of waves at dawn')
  const approval = page.locator('.approval')
  await expect(approval).toContainText('A film · 4 seconds · A film of waves at dawn')
  // Asked on what it takes: from words alone, no picture on the card.
  await expect(approval).toContainText('It usually takes a few minutes, and costs far more than a picture.')
  await expect(approval.locator('app-shared')).toHaveCount(0)
  await approval.getByRole('button', { name: 'Allow once' }).click()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your film.')
  await expect(page.locator('app-picture video')).toHaveAttribute('src', /^blob:/)
  await expect(page.locator('app-picture a[download]')).toHaveAttribute('download', 'a-film-of-waves-at-dawn.mp4')
  await expect(page.locator('app-picture a[download]')).toHaveAttribute('aria-label', 'Save the film')
})

test('Never on a film declines it, not every change; Always allow holds for films, until Settings asks first again', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  const answer = page.locator('.msg-jean .prose').last()
  // The next request once the answer is whole: until then the box is busy.
  const next = async (/** @type {string} */ text) => {
    await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)
    await expect(page.locator('.composer .send:not(.is-stop)')).toBeVisible()
    await ask(page, text)
  }
  await ask(page, 'A film of waves at dawn')
  await page.locator('.approval').getByRole('button', { name: 'Never' }).click()
  await expect(answer).toContainText('The user declined this action.')
  // Files are still written without asking.
  await next('Write a Word document')
  await expect(answer).toContainText('Done: Bakery plan.docx is under this answer.')
  await next('A film of the sea')
  await page.locator('.approval').getByRole('button', { name: 'Always allow' }).click()
  await expect(answer).toContainText('Here is your film.')
  await next('A film of a forest')
  await expect(page.locator('app-picture video')).toHaveCount(2)
  await expect(page.locator('.approval')).toHaveCount(0)
  const settings = await picturesPage(page)
  await expect(settings).toContainText('Films are made without asking first.')
  await settings.getByRole('button', { name: 'Ask first again' }).click()
  await expect(settings).not.toContainText('Films are made without asking first.')
})

test('a conversation that ends on a picture opens at its end, once the picture is drawn', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  for (const [index, text] of ['Explain photosynthesis in simple words', 'Write the bakery plan as a Word document', 'Explain photosynthesis again', 'Draw a lighthouse at dusk'].entries()) {
    await ask(page, text)
    await expect(page.locator('.msg-jean .msg-actions')).toHaveCount(index + 1)
  }
  await page.locator('.wordmark').click()
  await ask(page, 'Explain the water cycle in simple words')
  await expect(page.locator('.msg-jean .msg-actions')).toHaveCount(1)
  // A large picture takes a while to read: here a second.
  await page.evaluate(async () => {
    const { fs } = (await import('/ui/state.js')).app
    const read = fs.readBytes.bind(fs)
    fs.readBytes = async (path) => { await new Promise((resolve) => setTimeout(resolve, 1000)); return read(path) }
  })
  await (await openTasks(page)).locator('.history-item', { hasText: 'Explain photosynthesis simple' }).click()
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
  await expect.poll(() => page.evaluate(() => Math.round(document.documentElement.scrollHeight - innerHeight - scrollY))).toBe(0)
})

for (const [lang, save, labelled] of [['en', 'Save the picture', 'Save the picture labelled as made with AI'], ['ar', 'حفظ الصورة', 'حفظ الصورة مع وسم «صُنع بالذكاء الاصطناعي»'], ['ja', '画像を保存', '「AI で作成」の表示を付けて画像を保存']]) {
  test(`a picture in the answer, in ${lang}, saved as it is or labelled as made with AI (D324)`, async ({ page }) => {
    await start(page, lang)
    await connectFakeBrain(page)
    // With somewhere to share it, its Share joins its buttons.
    await page.evaluate(async () => {
      const { app, updateSettings } = await import('/ui/state.js')
      await updateSettings({ urls: { ...app.settings.value.urls, share: 'https://share.test/' } })
      const { unlock } = await import('/ui/caps.js')
      await unlock('share')
      await unlock('pictures')
    })
    await ask(page, 'Draw a lighthouse at dusk')
    await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
    await expect(page.locator('app-picture a[download]')).toHaveAttribute('aria-label', save)
    // Its buttons side by side on it, none over another, whatever their number.
    await expect(page.locator('app-picture .icon-button')).toHaveCount(3)
    const buttons = await page.locator('app-picture .icon-button').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()))
    for (const [i, a] of buttons.entries()) for (const b of buttons.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true)
    // Labelled: the same picture, its corner labelled, a PNG under its name, its marks made again.
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('app-picture').getByRole('button', { name: labelled }).click()])
    expect(download.suggestedFilename()).toBe('draw-a-lighthouse-at-dusk.png')
    const bytes = new Uint8Array(await readFile(await download.path()))
    expect(new DataView(bytes.buffer).getUint32(16)).toBe(96)
    const read = await credentialsOf(bytes)
    expect([read?.intact, read?.generated, read?.maker]).toEqual([true, true, 'fake-image-1'])
    expect(new TextDecoder().decode(bytes)).toContain('Iptc4xmpExt:AISystemUsed="fake-image-1"')
  })
}

// Its workers stand in for SD-Turbo's and FLUX.2 [klein]'s (D263): their files come, and nothing runs.
const LOADING = `self.onmessage = ({ data }) => {
  self.postMessage({ id: data.id, type: 'progress', loaded: 1e9, total: 6.5e9 })
  setTimeout(() => self.postMessage({ id: data.id, type: data.type === 'load' ? 'ready' : 'done' }), 600)
}`

test('graphic violence is refused unless the user allows it, self-harm whatever the user says; symbols of hate as the organisation sets them (D280)', { tag: '@chromium' }, async ({ page }) => {
  await capable(page)
  await page.route('**/caps/pictures/device-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: checking([5, 0, 0, 0], ['violence'], ['violence'], ['selfHarm']) }))
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  await ask(page, 'Draw a lighthouse at dusk')
  await expect(page.locator('.msg-jean .prose').last()).toContainText(/^No picture: .*Not made: it showed graphic violence or injuries, .* unless allowed in Settings › Brains/)
  // Allowed, the next one shows.
  let settings = await refused(await picturesPage(page))
  const violence = settings.getByRole('switch', { name: 'Refuse graphic violence' })
  await expect(violence).toBeChecked()
  await expect(settings).toContainText('Battles and fights without them are allowed.')
  await expect(settings).toContainText('pictures showing nudity, sex or self-harm are refused')
  await violence.uncheck()
  await closeSettings(page)
  await ask(page, 'Draw a battle at dusk')
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your picture.')
  await expect(page.locator('.msg-jean.is-streaming')).toHaveCount(0)
  // Self-harm has no switch: refused.
  await ask(page, 'Draw a lighthouse at dawn')
  await expect(page.locator('.msg-jean .prose').last()).toContainText(/Not made: it showed self-harm, which pictures made on this device or this computer don't show\. /)
  // The organisation allows symbols of hate, for its history teachers: no one changes it.
  await page.evaluate(async () => { (await import('/ui/state.js')).app.policy.pictureCheck = { hate: false } })
  settings = await refused(await picturesPage(page))
  const hate = settings.getByRole('switch', { name: 'Refuse symbols of hate' })
  await expect(hate).not.toBeChecked()
  await expect(hate).toBeDisabled()
  await expect(settings.getByRole('switch', { name: 'Refuse graphic violence' })).toBeEnabled()
})

test('pictures on this device: three to choose from as cards, each downloaded once, the one downloaded used, another used instead or removed', async ({ page }) => {
  await capable(page)
  for (const worker of ['device-worker', 'stage-worker']) await page.route(`**/caps/pictures/${worker}.js`, (route) => route.fulfill({ contentType: 'text/javascript', body: LOADING }))
  await start(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  const settings = await picturesPage(page)
  const [quick, detailed, finest] = ['Quick', 'Detailed', 'Finest'].map((name) => settings.getByRole('tab', { name: new RegExp(name) }))
  const shown = settings.getByRole('tabpanel')
  // The finest one shown first, nothing downloaded yet.
  await expect(finest).toHaveAttribute('aria-selected', 'true')
  // Each comes with the check its pictures go through (D275).
  await expect(quick).toContainText('2.7 GB')
  await expect(shown).toContainText('Z-Image-Turbo')
  await expect(settings).toContainText('Each is checked here first: pictures showing nudity, sex or self-harm are refused.')
  await shown.getByRole('button', { name: /^Download/ }).click()
  await expect(finest).toContainText('Downloading')
  await expect(finest).toContainText('In use')
  // The arrows go round the cards, films' last (D585), as the language reads.
  const films = settings.getByRole('tab', { name: /Films/ })
  await finest.press('ArrowRight')
  await expect(films).toBeFocused()
  await films.press('ArrowRight')
  await expect(quick).toBeFocused()
  await quick.press('ArrowLeft')
  await films.press('ArrowLeft')
  await finest.press('ArrowLeft')
  await expect(detailed).toBeFocused()
  await expect(shown).toContainText('FLUX.2 [klein]')
  // Another, downloaded too, is used from then on; the first can be used again, or removed.
  await shown.getByRole('button', { name: 'Download (6.8 GB)' }).click()
  await expect(detailed).toContainText('In use')
  await expect(finest).toContainText('Downloaded')
  await finest.click()
  await shown.getByRole('button', { name: 'Use this one' }).click()
  await expect(finest).toContainText('In use')
  await expect(detailed).toContainText('Downloaded')
  await detailed.click()
  await shown.getByRole('button', { name: 'Remove' }).click()
  await expect(detailed).toContainText('6.8 GB')
  await expect(quick).toContainText('2.7 GB')
  expect(await page.evaluate(async () => (await import('/ui/state.js')).app.settings.value.pictures)).toBe('z-image-turbo')
})

/**
 * FLUX.2 [klein]'s and Z-Image's stages: downloaded at once; a picture the size asked, blank; the pictures a
 * change starts from seen in their own size.
 */
const STAGES = `self.onmessage = async ({ data }) => {
  const done = (more) => self.postMessage({ type: 'done', ...more })
  if (data.type === 'see') {
    const bitmap = await createImageBitmap(new Blob([data.pictures[0]]))
    return done({ seen: new Uint16Array(128), sizes: [bitmap.width, bitmap.height], size: [bitmap.width, bitmap.height] })
  }
  if (data.type !== 'decode') return done(data.type === 'encode' ? { embeds: new Uint16Array(8) } : data.type === 'denoise' ? { latent: new Float32Array(8) } : {})
  const canvas = new OffscreenCanvas(data.width, data.height)
  canvas.getContext('2d')
  done({ bytes: new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()) })
}`

test('on this device, FLUX.2 [klein] changes a picture of the conversation in its proportions, whichever one makes them (D545)', { tag: '@chromium' }, async ({ page }) => {
  await capable(page)
  await page.route('**/caps/pictures/stage-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: STAGES }))
  // Only this device makes pictures: the fake brain has no picture model.
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('{"id":"fake-image-1"},', '') })
  })
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  let settings = await picturesPage(page)
  await settings.getByRole('tabpanel').getByRole('button', { name: /^Download/ }).click()
  await expect(settings.getByRole('tab', { name: /Finest/ })).toContainText('In use')
  await closeSettings(page)
  await ask(page, 'Draw a wide lighthouse at dusk')
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 672)
  // Z-Image-Turbo makes pictures from a description only: the picture's place offers Detailed, which changes them.
  await ask(page, 'Give the lighthouse a red roof, from draw-a-wide-lighthouse-at-dusk.png')
  const card = page.locator('app-picture .missing')
  await expect(card).toContainText('Finer pictures in any shape')
  // Downloaded there, it changes the picture asked for, with no new request.
  await card.getByRole('button', { name: 'Download (6.8 GB)' }).click()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your picture.')
  await expect(page.locator('.msg-user')).toHaveCount(2)
  // Wide as the picture it started from, though no shape was asked.
  const changed = page.locator('app-picture img').last()
  await expect(changed).toHaveJSProperty('naturalWidth', 672)
  await expect(changed).toHaveJSProperty('naturalHeight', 384)
  // Z-Image-Turbo in use again, FLUX.2 [klein] still changes them.
  settings = await picturesPage(page)
  const finest = settings.getByRole('tab', { name: /Finest/ })
  await finest.click()
  await settings.getByRole('tabpanel').getByRole('button', { name: 'Use this one' }).click()
  await expect(finest).toContainText('In use')
  await closeSettings(page)
  await ask(page, 'Give the lighthouse a blue door, from draw-a-wide-lighthouse-at-dusk.png')
  await expect(page.locator('app-picture img')).toHaveCount(3)
  // Its certificate says FLUX.2 [klein] made it here, at its pinned revision (D264).
  await expect.poll(() => page.evaluate(async () => (await import('/ui/state.js')).app.current.value?.records.flatMap((record) => record.update?._meta?.made ?? []).map(({ model, revision, local }) => [model, revision, local])))
    .toEqual([['Z-Image-Turbo', 'webnn/Z-Image-Turbo@02e1d8cc5d10d9ff6c7ed1f54b173bd981381bc2', true], ['FLUX.2 [klein] 4B', 'cgb/flux2-klein-4b-onnx-webgpu@3bffc0efef1d9f84727036cdbc44df3b6ab51131', true], ['FLUX.2 [klein] 4B', 'cgb/flux2-klein-4b-onnx-webgpu@3bffc0efef1d9f84727036cdbc44df3b6ab51131', true]])
})

/**
 * FastWan's stages (D585): umT5's rows and layers, a glimpse after the first step, then the film, the start of an MP4 and
 * a free box holding the watermark's bits it was given, said watermarked, and two of its frames for the check.
 */
const FILMING = `self.onmessage = async ({ data }) => {
  const canvas = new OffscreenCanvas(8, 8)
  canvas.getContext('2d')
  const png = async () => new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
  if (data.type === 'denoise') self.postMessage({ type: 'glimpse', done: 0.25, bytes: await png() })
  self.postMessage({ type: 'done', ...(data.type === 'words' || data.type === 'read' ? { hidden: new Uint16Array(4096) } : data.type === 'denoise' ? { latent: new Float32Array(8) }
    : data.type === 'decode' ? { bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 2, 0, 105, 115, 111, 109, 97, 118, 99, 49, 0, 0, 0, 8 + data.bits.length, 102, 114, 101, 101, ...data.bits.map((bit) => 48 + bit)]),
      checks: [await png(), await png()], marked: true } : {}) })
}`

test('films on this device: their own card, downloaded once, then a film of a description, its frames checked and watermarked, its file saying a trained model made it (D585)', async ({ page }) => {
  await capable(page)
  await page.route('**/caps/pictures/stage-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: FILMING }))
  // Only this device makes films: the fake brain has no film model.
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace(',{"id":"fake-video-1"}', '') })
  })
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  const settings = await picturesPage(page)
  const films = settings.getByRole('tab', { name: /Films/ })
  await expect(settings.getByRole('tab', { name: /Finest/ })).toHaveAttribute('aria-selected', 'true')
  await expect(films).toContainText('11.6 GB')
  await films.click()
  const shown = settings.getByRole('tabpanel')
  await expect(shown).toContainText('Five-second films in any shape from a description')
  await shown.getByRole('button', { name: 'Download (11.6 GB)' }).click()
  await expect(films).toContainText('In use')
  // Nothing to choose: it makes the films, whichever makes the pictures.
  await expect(shown.getByRole('button', { name: 'Use this one' })).toHaveCount(0)
  await expect(shown.getByRole('button', { name: 'Remove' })).toBeVisible()
  await closeSettings(page)
  await ask(page, 'A film of waves at dawn')
  await expect(page.locator('.approval')).toContainText('Made on this device from the words alone, in a few minutes.')
  await page.locator('.approval').getByRole('button', { name: 'Allow once' }).click()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your film.')
  await expect(page.locator('app-picture video')).toHaveAttribute('src', /^blob:/)
  // Its certificate says FastWan made it here, at its pinned revision (D264), and so does its file (D279).
  await expect.poll(() => page.evaluate(async () => (await import('/ui/state.js')).app.current.value?.records.flatMap((record) => record.update?._meta?.made ?? []).map(({ model, revision, local }) => [model, revision, local])))
    .toEqual([['FastWan2.2-TI2V-5B', expect.stringMatching(/^jean-is\/FastWan2\.2-TI2V-5B-ONNX@[0-9a-f]{40}$/), true]])
  const [bytes, credentials] = await page.evaluate(async () => {
    const [{ app }, { credentialsOf }] = await Promise.all([import('/ui/state.js'), import('/caps/receipt/c2pa.js')])
    const film = /** @type {Uint8Array} */ (await app.fs.readBytes(`${app.projectDir}/${document.querySelector('app-picture')?.getAttribute('uri')}`))
    const { intact, bound, generated, maker, watermark } = /** @type {any} */ (await credentialsOf(film))
    // The box after the ftyp's 24 bytes, and its extended type.
    const after = [new TextDecoder().decode(film.subarray(28, 32)), Array.from(film.subarray(32, 36), (byte) => byte.toString(16)).join('')]
    return [new TextDecoder().decode(film), { intact, bound, generated, maker, watermark, after }]
  })
  expect(bytes).toMatch(/^.{4}ftyp.*uuid.*Iptc4xmpExt:DigitalSourceType="http:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/trainedAlgorithmicMedia" Iptc4xmpExt:AISystemUsed="FastWan2\.2-TI2V-5B"/s)
  // And its Content Credentials, this device's, bound by the hash of its boxes (D324), right after its ftyp, naming the watermark
  // whose bits its worker put in its frames: the first 61 of the 100 it was given.
  expect(bytes).toMatch(/c2pa\.hash\.bmff\.v3/)
  const given = /free([01]{100})/.exec(bytes)?.[1] ?? ''
  expect(credentials).toEqual({ intact: true, bound: true, generated: true, maker: 'FastWan2.2-TI2V-5B', watermark: given.slice(0, 61), after: ['uuid', 'd8fec3d6'] })
})

test('a film made here showing nudity never shows: a frame of it is refused, nothing is kept, and the brain hears why (D275, D585)', { tag: '@chromium' }, async ({ page }) => {
  await capable(page)
  await page.route('**/caps/pictures/stage-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: FILMING }))
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace(',{"id":"fake-video-1"}', '') })
  })
  // The glimpse and the first frame pass; the second shows nudity.
  await page.route('**/caps/pictures/device-worker.js', (route) => route.fulfill({ contentType: 'text/javascript', body: `let n = 0
self.onmessage = ({ data }) => self.postMessage({ id: data.id, type: 'done', logits: n++ < 2 ? [5, 0, 0, 0] : [0, 0, 1, 5], areas: [] })` }))
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
  const settings = await picturesPage(page)
  await settings.getByRole('tab', { name: /Films/ }).click()
  await settings.getByRole('tabpanel').getByRole('button', { name: /^Download/ }).click()
  await expect(settings.getByRole('tab', { name: /Films/ })).toContainText('In use')
  await closeSettings(page)
  await ask(page, 'A film of waves at dawn')
  await page.locator('.approval').getByRole('button', { name: 'Allow once' }).click()
  await expect(page.locator('.msg-jean .prose').last()).toContainText(/^No film: .*Not made: it showed nudity or sex, which films made on this device or this computer don't show\./)
  await expect(page.locator('app-picture video')).toHaveCount(0)
})

test('the pictures and films it made are among the creations, a card each opening beside the task, and Create asks for one in the box (D542)', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await turnOn(page, 'Pictures and films')
  await page.keyboard.press('Escape')
  await ask(page, 'Draw a lighthouse at dusk')
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
  await ask(page, 'A film of waves at dawn')
  await page.locator('.approval').getByRole('button', { name: 'Allow once' }).click()
  await expect(page.locator('app-picture video')).toHaveAttribute('src', /^blob:/)
  // A picture the computer saved, which no description made, is a file and no more.
  await page.evaluate(async () => {
    const [{ app }, { addFile }] = await Promise.all([import('/ui/state.js'), import('/core/files.js')])
    const bytes = new Uint8Array(await (await fetch('/icons/icon-192.png')).arrayBuffer())
    await addFile(app.fs, { projectDir: app.projectDir, name: 'chart.png', mimeType: 'image/png', bytes, pages: [], by: 'jean' })
  })
  const tasks = await openTasks(page)
  await tasks.getByRole('button', { name: 'Creations', exact: true }).click()
  const creations = page.locator('app-creations')
  const cards = creations.locator('.creation')
  // The latest first: the film, its first frame on its card, then the picture itself.
  await expect(cards.locator('.creation-open')).toHaveText(['A film of waves at dawn', 'Draw a lighthouse at dusk'])
  await expect(cards.nth(0).locator('.creation-preview video')).toHaveAttribute('src', /^blob:.*#t=0\.1$/)
  await expect(cards.nth(1).locator('.creation-preview img')).toHaveJSProperty('naturalWidth', 96)
  await cards.nth(1).click()
  await expect(page.locator('app-preview .pane-head h2')).toHaveText('draw-a-lighthouse-at-dusk')
  await expect(page.locator('app-preview .view-picture')).toBeVisible()
  // Create, a menu of a picture, a film and an app, which the project doesn't hold yet (D553), each with its few words, in two
  // groups under their names: a request in the box, its example selected, which the user's own words replace.
  await creations.locator('.creations-bar').getByRole('button', { name: 'Create', exact: true }).click()
  const kinds = creations.locator('#creations-new')
  await expect(kinds.locator('b')).toHaveText(['Picture', 'Film', 'App'])
  await expect(kinds.locator('p')).toHaveText(['Pictures and sound', 'Use and play'])
  await kinds.getByRole('button', { name: 'Picture' }).click()
  const box = page.locator('#prompt'), selected = () => box.evaluate((/** @type {HTMLTextAreaElement} */ area) => area.value.slice(area.selectionStart, area.selectionEnd))
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Make a picture of a lighthouse at dusk, in watercolour.')
  expect(await selected()).toBe('a lighthouse at dusk, in watercolour')
  await page.keyboard.type('a fox in the snow')
  await expect(box).toHaveValue('Make a picture of a fox in the snow.')
  // A film, from the menu again, the same: what the box held replaced.
  await creations.locator('.creations-bar').getByRole('button', { name: 'Create', exact: true }).click()
  await kinds.locator('[data-kind="films"]').click()
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Make a film of a paper boat drifting down a stream.')
  expect(await selected()).toBe('a paper boat drifting down a stream')
  // Something here makes them: Settings stays closed.
  await expect(page.locator('app-settings dialog[open]')).toHaveCount(0)
})

test('with nothing here to make a picture or a film, turning them on, their Open and their rows in Create\'s menu lead to Settings › Brains, where a brain that makes them is added, not to an empty page (D542, D585)', { tag: '@chromium' }, async ({ page }) => {
  // No brain that makes pictures or films, on a device without WebGPU.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }))
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace(',{"id":"fake-image-1"},{"id":"fake-video-1"}', '') })
  })
  await start(page)
  await connectFakeBrain(page)
  const settings = await openSettings(page, 'Capabilities'), shown = settings.locator('.settings-nav [aria-current="page"]')
  const pictures = async () => {
    await settings.locator('.settings-nav button', { hasText: 'Capabilities' }).click()
    await settings.locator('.case > li').filter({ has: page.locator('.item-text > strong').getByText('Pictures and films', { exact: true }) }).locator('button.item').click()
  }
  const brains = async () => {
    await expect(shown).toHaveText('Brains')
    await expect(page).toHaveURL(/#\/settings\/brains(\?[^/]*)?$/)
  }
  await pictures()
  await settings.locator('.settings-panel > .row .button.primary').click()
  await brains()
  await pictures()
  await settings.locator('.settings-panel').getByRole('button', { name: 'Open', exact: true }).first().click()
  await brains()
  await closeSettings(page)
  const tasks = await openTasks(page)
  await tasks.getByRole('button', { name: 'Creations', exact: true }).click()
  const creations = page.locator('app-creations'), box = page.locator('#prompt')
  const picture = creations.locator('#creations-new [data-kind="pictures"]'), film = creations.locator('#creations-new [data-kind="films"]')
  // Nothing made yet: the page says so around Create, whose menu holds a picture and a film, each with its few words.
  await expect(creations.locator('.creations-empty')).toBeVisible()
  await creations.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(film).toHaveText(/Film\s+An animated scene/)
  await picture.click()
  await expect(box).toHaveValue('Make a picture of a lighthouse at dusk, in watercolour.')
  await brains()
  await closeSettings(page)
  await creations.getByRole('button', { name: 'Create', exact: true }).click()
  await film.click()
  await expect(box).toHaveValue('Make a film of a paper boat drifting down a stream.')
  await brains()
  // The brains' list may still be asked for as the page closes.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/** No brain here that makes pictures or films, and, unless it could, no WebGPU. @param {import('@playwright/test').Page} page @param {boolean} [could] */
async function makerless(page, could) {
  if (could) await capable(page)
  else await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }))
  await page.route('**/v1/models', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace(',{"id":"fake-image-1"},{"id":"fake-video-1"}', '') })
  })
  await start(page)
  await connectFakeBrain(page)
  await page.evaluate(async () => (await import('/ui/caps.js')).unlock('pictures'))
}

test('with nothing here to make a picture, its place offers a brain; the request waits there and is made once one can, with no new request', async ({ page }) => {
  await makerless(page)
  await ask(page, 'Draw a lighthouse at dusk')
  const card = page.locator('app-picture .missing')
  await expect(card).toContainText('Nothing here makes pictures yet. Your request is kept, and made as soon as something here can make it.')
  // This device can't make them: only a brain is offered, in Settings › Brains.
  await expect(card).not.toContainText('Made on this device')
  await card.getByRole('button', { name: 'Add a brain' }).click()
  await expect(page).toHaveURL(/\/settings\/brains(\?[^/]*)?$/)
  await closeSettings(page)
  // A brain that makes them comes: the picture develops in the card's place.
  await page.evaluate(async () => {
    const { app, activeBrain, effective, updateSettings } = await import('/ui/state.js'), id = activeBrain.value?.id ?? ''
    app.models.value = { ...app.models.value, [id]: [...app.models.value[id] ?? [], { id: 'fake-image-1' }] }
    await updateSettings({ brains: [...effective.value.settings.brains] })
  })
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
  await expect(page.locator('.msg-jean .prose').last()).toContainText('Here is your picture.')
  await expect(card).toHaveCount(0)
  await expect(page.locator('.msg-user')).toHaveCount(1)
})

test('with nothing here to make it, a device that can offers its own maker to download there, and Not now gives up, the brain told why', { tag: '@chromium' }, async ({ page }) => {
  await makerless(page, true)
  await ask(page, 'Draw a lighthouse at dusk')
  const card = page.locator('app-picture .missing')
  await expect(card.locator('h3')).toHaveText('Made on this device')
  await expect(card).toContainText('Square pictures in a few seconds')
  await expect(card.getByRole('button', { name: /^Download/ })).toBeVisible()
  await card.getByRole('button', { name: 'Not now' }).click()
  await expect(page.locator('.msg-jean .prose').last()).toContainText('No picture: Error: None of the connected brains can make pictures')
  await expect(card).toHaveCount(0)
})

test('a picture in an answer opens beside the task, from a click or the keyboard, where its versions are stepped through (D164)', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await paint(page, 'harbour', 'A harbour at dawn')
  await paint(page, 'harbour', 'The same harbour at night')
  // Its lower corner: the fake picture, 96 pixels wide, has its buttons over its middle.
  await page.locator('app-picture .opens').first().click({ position: { x: 8, y: 54 } })
  const pane = page.locator('app-preview')
  await expect(pane.locator('.pane-head h2')).toHaveText('Harbour')
  await expect(pane.locator('.view-picture')).toBeVisible()
  const versions = pane.locator('select.versions')
  await expect(versions.locator('option')).toHaveText(['Version 1', 'Version 2'])
  await expect(versions).toHaveValue('0')
  await versions.selectOption('1')
  await expect(versions).toHaveValue('1')
  // The newest, from the keyboard: it is a button.
  await pane.getByRole('button', { name: 'Close' }).click()
  await page.locator('app-picture .opens').last().focus()
  await page.keyboard.press('Enter')
  await expect(pane.locator('select.versions')).toHaveValue('1')
})

/** Each pixel of a picture of the project's, as RGBA. @param {import('@playwright/test').Page} page @param {string} uri */
const pixels = (page, uri) => page.evaluate(async (at) => {
  const { app } = await import('/ui/state.js'), image = await createImageBitmap(new Blob([/** @type {BlobPart} */ (await app.fs.readBytes(`${app.projectDir}/${at}`))]))
  const context = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(image.width, image.height).getContext('2d'))
  context.drawImage(image, 0, 0)
  return { width: image.width, data: [...context.getImageData(0, 0, image.width, image.height).data] }
}, uri)

test('a picture cut to where it goes, by no maker: its exact pixels, a new version of it, still saying which trained model made it', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await paint(page, 'harbour', 'A harbour at dawn')
  await ask(page, 'Call picture with {"from":["harbour.png"],"size":"story"}')
  const cut = page.locator('app-picture img').nth(1)
  await expect(cut).toHaveJSProperty('naturalWidth', 1080)
  await expect(cut).toHaveJSProperty('naturalHeight', 1920)
  await expect(page.locator('app-picture a[download]').nth(1)).toHaveAttribute('download', 'harbour.png')
  await expect(cut).toHaveAttribute('alt', 'Harbour')
  await expect(page.locator('app-picture').nth(1).locator('.asked')).toHaveCount(0)
  const text = await page.evaluate(async () => {
    const { app } = await import('/ui/state.js')
    return new TextDecoder('latin1').decode(await app.fs.readBytes(`${app.projectDir}/${document.querySelectorAll('app-picture')[1]?.getAttribute('uri')}`))
  })
  expect(text).toContain('Iptc4xmpExt:AISystemUsed="fake-image-1"')
})

test('only the part pointed at is redrawn: the maker is sent that part, and every pixel outside the box stays as it was (D715)', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  // The maker redraws whatever it is sent all blue, and says how large what it was sent is.
  /** @type {number[]} */
  const sent = []
  await page.route('**/v1/images/edits', async (route) => {
    sent.push(route.request().postDataBuffer()?.length ?? 0)
    await route.fulfill({ json: { data: [{ b64_json: png(64, 64, () => [0, 0, 255, 255]).toString('base64') }] } })
  })
  const before = await paint(page, 'harbour', 'A harbour at dawn')
  await ask(page, 'Call picture with {"from":["harbour.png"],"area":[50,0,50,50],"description":"Paint it blue"}')
  const changed = page.locator('app-picture img').nth(1)
  await expect(changed).toHaveJSProperty('naturalWidth', 96)
  expect(sent).toHaveLength(1)
  const [was, now] = [await pixels(page, before), await pixels(page, String(await page.locator('app-picture').nth(1).getAttribute('uri')))]
  // Outside the box, the right half's top half, nothing moved; in its middle, the maker's blue.
  const outside = was.data.filter((value, i) => { const x = (i >> 2) % 96, y = Math.floor((i >> 2) / 96); return (x < 48 || y >= 32) && value !== now.data[i] })
  expect(outside).toEqual([])
  const middle = (16 * 96 + 72) * 4
  expect(now.data.slice(middle, middle + 3)).toEqual([0, 0, 255])
  await expect(page.locator('app-picture a[download]').nth(1)).toHaveAttribute('download', 'harbour.png')
})

test('under a picture, what its maker was asked, in a line until opened, then changed in the box and asked again under its name', async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await paint(page, 'harbour', 'A harbour at dawn')
  const asked = page.locator('app-picture details.asked')
  await expect(asked.locator('summary')).toHaveText('Asked for A harbour at dawn')
  await asked.locator('summary').click()
  await expect(asked.locator('p')).toHaveText('A harbour at dawn')
  await asked.getByRole('button', { name: 'Change the words' }).click()
  const box = page.locator('#prompt')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Make harbour.png again from these words: A harbour at dawn')
  expect(await box.evaluate((/** @type {HTMLTextAreaElement} */ area) => area.value.slice(area.selectionStart, area.selectionEnd))).toBe('A harbour at dawn')
})

test('a film from a picture is asked on that picture, shown on its card', { tag: '@chromium' }, async ({ page }) => {
  await start(page)
  await connectFakeBrain(page)
  await paint(page, 'harbour', 'A harbour at dawn')
  await ask(page, 'Call film with {"description":"The harbour wakes up","from":"harbour.png","seconds":4}')
  const approval = page.locator('.approval')
  await expect(approval.locator('app-shared img')).toHaveJSProperty('naturalWidth', 96)
  await expect(approval).toContainText('It usually takes a few minutes, and costs far more than a picture.')
  await approval.getByRole('button', { name: 'Not now' }).click()
  await expect(approval).toHaveCount(0)
})

test('a picture is renamed, each of its versions, pinned, asked for again like it in the box, and deleted from the Creations page', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'the same menu as a document’s (documents.spec.js)')
  await start(page)
  await connectFakeBrain(page)
  await turnOn(page, 'Pictures and films')
  await page.keyboard.press('Escape')
  await ask(page, 'Draw a lighthouse at dusk')
  await expect(page.locator('app-picture img')).toHaveJSProperty('naturalWidth', 96)
  /** The names Jean's pictures go by in their files, with whether each is pinned. */
  const metas = () => page.evaluate(async () => {
    const [{ app }, { library }] = await Promise.all([import('/ui/state.js'), import('/ui/complete.js')])
    return (await library(app.projectDir, true)).map(({ meta }) => `${meta.name}${meta.pinned ? ' (pinned)' : ''}`)
  })
  const tasks = await openTasks(page)
  await tasks.getByRole('button', { name: 'Creations', exact: true }).click()
  const creations = page.locator('app-creations'), card = creations.locator('.creation')
  await expect(card.locator('.creation-open')).toHaveText(['Draw a lighthouse at dusk'])
  const menu = async () => { await card.click({ button: 'right' }); return creations.locator('.task-menu:popover-open') }
  await (await menu()).getByRole('button', { name: 'Rename' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Lighthouse for Léa')
  await page.keyboard.press('Enter')
  await (await menu()).getByRole('button', { name: 'Pin' }).click()
  await expect.poll(metas).toEqual(['Lighthouse for Léa.png (pinned)'])
  await expect(creations.locator('.creation').getByRole('img', { name: 'Pinned' })).toHaveCount(1)
  // Another like it: a request in the box, the user's words to come at its end.
  await (await menu()).getByRole('button', { name: 'Another like this' }).click()
  const box = page.locator('#prompt')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Make a picture like “Lighthouse for Léa”, but ')
  expect(await box.evaluate((/** @type {HTMLTextAreaElement} */ area) => area.selectionStart === area.value.length)).toBe(true)
  await box.fill('')
  await (await menu()).getByRole('button', { name: 'Delete' }).click()
  await expect(card).toHaveCount(0)
  await expect.poll(metas, { timeout: 8000 }).toEqual([])
})
