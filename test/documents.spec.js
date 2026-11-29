// SPDX-License-Identifier: MIT
// Documents (D485), in Chromium and WebKit: a Markdown file Jean keeps, open in the preview in its
// editor, ProseMirror in Jean's own document under its very policy, its Markdown written back byte for byte,
// what the brain hears of it, what an answer draws drawn in place, Jean's changes with Accept and Reject,
// the "/" menu, the bubble over a selection, blocks selected, moved and turned from the margin, their grip
// and its menu, a list's items as blocks, Japanese composition, Arabic, paste from Word and Google Docs read
// in a small sealed frame, the keys, Jean's theme, what a screen reader reads, focus, the clipboard and drag
// and drop, a phone; and Documents found as Jean writes a document again, then made and changed by the
// brain's own tools, a picture Jean made in the task put in by its name (D730), and found again from another task, with @ in the box
// and by the brain, which reads one before it changes it.
import { readFile } from 'node:fs/promises'
import { readZip } from '../app/core/zip.js'
import { test, expect, start as begin, connectFakeBrain, ask, answered, openTasks, openSettings, addProject, enterProject, paint, SHARE_URL } from './helpers.js'

const fixture = (/** @type {string} */ name) => readFile(new URL(`fixtures/editor/${name}`, import.meta.url), 'utf8')
const sample = () => fixture('jean-answer.md')
const PATH = 'documents/01JAQXDOC0000000000000000A-notes.md'

/** The editor on show, for the tests: its view and its Markdown, from Documents' own module. @param {import('@playwright/test').Page} page */
const reach = (page) => page.evaluate(async () => {
  const documents = await import('/caps/documents/documents.js')
  Object.defineProperty(globalThis, 'editor', { configurable: true, get: () => documents.shown?.editor })
})

/**
 * Jean in a language, Documents found, and a document open beside the conversation, once the file is open.
 * What its policy refuses, and what throws, is kept as `problems`, which the tests want empty.
 * @param {import('@playwright/test').Page} page @param {{ lang?: string, markdown?: string }} [options]
 */
async function start(page, { lang = 'en', markdown } = {}) {
  const text = markdown ?? await sample()
  await page.addInitScript(() => {
    const problems = /** @type {string[]} */ ((/** @type {any} */ (globalThis).problems = []))
    document.addEventListener('securitypolicyviolation', (event) => {
      // Not Jean's: Playwright's WebKit since build 2370 refuses every <select> a style attribute it doesn't have, on a bare page too.
      if (event.violatedDirective === 'style-src-attr' && event.target instanceof HTMLSelectElement && !event.target.hasAttribute('style')) return
      problems.push(`${event.violatedDirective} ${event.blockedURI}`)
    })
    addEventListener('error', (event) => problems.push(event.message))
  })
  // On a phone, the box doesn't take the keyboard at first, and English is the browser's language.
  if (lang !== 'en' || (page.viewportSize()?.width ?? 0) >= 600) await begin(page, lang)
  else {
    await page.goto('./')
    await expect(page.locator('.hero-question')).toBeVisible()
  }
  await page.evaluate(async ({ md, path }) => {
    const { app } = await import('/ui/state.js')
    await (await import('/ui/caps.js')).unlock('documents')
    await app.fs.write(`${app.projectDir}/${path}`, `---\nformat: 1\nname: notes\nauthor: jean\n---\n${md}`)
    ;(await import('/ui/preview.js')).preview({ uri: path, name: 'notes.md', title: 'notes', mimeType: 'text/markdown' }, innerWidth < 960)
  }, { md: text, path: PATH })
  await expect(page.locator('#doc')).toBeAttached()
  await reach(page)
  await expect.poll(() => markdownOf(page)).toBe(text)
  return { doc: page.locator('#doc') }
}

/** @param {import('@playwright/test').Page} page @returns {Promise<string[]>} */
const problems = (page) => page.evaluate(() => /** @type {any} */ (globalThis).problems)
/** @param {import('@playwright/test').Page} page @returns {Promise<string>} */
const markdownOf = (page) => page.evaluate(() => /** @type {any} */ (globalThis).editor.markdown())
/** What the file holds, but for its front matter. @param {import('@playwright/test').Page} page @param {string} [path] */
const saved = (page, path = PATH) => page.evaluate(async (at) => {
  const { app } = await import('/ui/state.js')
  return (await app.fs.read(`${app.projectDir}/${at}`))?.replace(/^---\n[\s\S]*?\n---\n/, '') ?? null
}, path)
/** What the brain reads with the next message of the document on show. @param {import('@playwright/test').Page} page */
const told = (page) => page.evaluate(async () => (await import('/ui/caps.js')).slots('modes').flatMap((mode) => mode.notes?.([]) ?? [])
  .find((note) => note.update?.sessionUpdate === '_system_note' && note.update.data.kind === 'document')?.update?.text ?? '')
/** A selection in the document: from some text, `offset` on, `length` long. @param {import('@playwright/test').Page} page @param {string} text @param {number} [offset] @param {number} [length] */
const place = (page, text, offset = 0, length = 0) => page.evaluate(async ([t, o, l]) => {
  const { TextSelection } = await import('#prosemirror')
  const { view } = /** @type {any} */ (globalThis).editor
  let at = -1
  view.state.doc.descendants((/** @type {any} */ node, /** @type {number} */ pos) => {
    const i = node.isText ? node.text.indexOf(t) : -1
    if (i >= 0 && at < 0) at = pos + i
    return at < 0
  })
  view.focus()
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at + Number(o), at + Number(o) + Number(l))))
  // The keyboard reaches the document a moment after it takes the focus from Jean's box.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)))
}, /** @type {const} */ ([text, offset, length]))
/** @param {import('@playwright/test').Page} page @param {string} text @param {number} [offset] */
const caretAt = (page, text, offset = 0) => place(page, text, offset)
/** @param {import('@playwright/test').Page} page @param {string} text */
const selectText = (page, text) => place(page, text, 0, text.length)
/** The caret at a place of the document. @param {import('@playwright/test').Page} page @param {number} pos */
const at = (page, pos) => page.evaluate(async (p) => {
  const { TextSelection } = await import('#prosemirror')
  const { view } = /** @type {any} */ (globalThis).editor
  view.focus()
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, p)))
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)))
}, pos)
/** @param {import('@playwright/test').Page} page */
const selection = (page) => page.evaluate(async () => {
  // ProseMirror reads the browser's selection when it changes, a moment after a key.
  await new Promise((resolve) => setTimeout(resolve, 50))
  const { from, to } = /** @type {any} */ (globalThis).editor.view.state.selection
  return { from, to }
})
/** @param {import('@playwright/test').Page} page */
const kindOf = (page) => page.evaluate(() => /** @type {any} */ (globalThis).editor.view.state.selection.toJSON().type)
/** Jean's suggestion of a new version, as its brain's suggest tool makes it. @param {import('@playwright/test').Page} page @param {string} markdown */
const suggest = (page, markdown, notes = /** @type {string[]} */ ([])) => page.evaluate(([text, words]) => /** @type {any} */ (globalThis).editor.suggest(text, words), /** @type {const} */ ([markdown, notes]))

test.describe('in Jean\'s own document', () => {
  test('the whole editor runs under Jean\'s policy: no frame, no policy of its own, no style attribute', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'One two three.\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n' })
    await expect(page.locator('app-preview iframe')).toHaveCount(0)
    expect(await doc.locator('td').nth(1).evaluate((td) => getComputedStyle(td).textAlign)).toBe('right')
    await selectText(page, 'two')
    await page.keyboard.press('ControlOrMeta+b')
    await selectText(page, 'three')
    await page.getByRole('toolbar', { name: 'Format' }).getByRole('button', { name: 'Italic' }).click()
    await at(page, await page.evaluate(() => /** @type {any} */ (globalThis).editor.view.state.doc.firstChild.nodeSize - 1))
    await page.keyboard.press('Enter')
    await page.keyboard.type('/hea')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Plan')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    expect(await markdownOf(page)).toBe('One **two** *three*.\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n')
    await suggest(page, 'One **two** *three*, changed.\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n')
    await expect(doc.locator('.suggest-new')).toHaveText(', changed')
    await doc.locator('.suggest-accept').click()
    expect(await markdownOf(page)).toBe('One **two** *three*, changed.\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n')
    expect(await problems(page)).toEqual([])
  })

  test('the brain reads the document, what is selected in it, and ⌘S saves at once', async ({ page }) => {
    await start(page)
    expect(await told(page)).toContain('The document Team offsite: plan for the week (documents/01JAQXDOC0000000000000000A-notes.md) is open beside the conversation. It reads:\n\n# Team offsite')
    await selectText(page, 'three files')
    await expect.poll(() => told(page)).toContain('Selected in Team offsite: plan for the week:\n\n**three files**')
    await caretAt(page, 'three files')
    await expect.poll(() => told(page)).not.toContain('Selected in')
    // ⌘S saves at once, and never opens the browser's own Save dialog, nor Jean's copy of the task.
    await caretAt(page, 'Questions?')
    await page.keyboard.type('Any ')
    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(() => saved(page)).toContain('Any Questions?')
  })
})

test.describe('the pane\'s head', () => {
  test('a document goes by its title, whatever name it was made under: its pane, what the brain reads and its editor say it, as it is typed; the head shows it once the title is scrolled past', async ({ page }) => {
    const { doc } = await start(page)
    const pane = page.locator('app-preview'), name = pane.locator('.pane-head h2 span')
    await expect(pane.locator('aside')).toHaveAttribute('aria-label', 'Team offsite: plan for the week')
    await expect(name).toHaveText('Team offsite: plan for the week')
    // Never twice a few lines apart: with the title in view, the head keeps it for screen readers alone.
    await expect(name).toHaveClass('visually-hidden')
    await pane.locator('.view').evaluate((view) => view.scrollTo(0, 400))
    await expect(name).not.toHaveClass('visually-hidden')
    await pane.locator('.view').evaluate((view) => view.scrollTo(0, 0))
    await expect(name).toHaveClass('visually-hidden')
    await place(page, 'plan for the week', 'plan for the week'.length)
    await page.keyboard.type(' in Lisbon')
    await expect(pane.locator('aside')).toHaveAttribute('aria-label', 'Team offsite: plan for the week in Lisbon')
    await expect(doc).toHaveAttribute('aria-label', 'Document: Team offsite: plan for the week in Lisbon')
    await expect.poll(() => told(page)).toContain('The document Team offsite: plan for the week in Lisbon (documents/')
    // One with no title yet keeps the name it was made under.
    await page.evaluate(async ({ path }) => {
      const { app } = await import('/ui/state.js')
      await app.fs.write(`${app.projectDir}/${path}`, '---\nformat: 1\nname: Shopping\nauthor: jean\n---\nMilk and bread.\n')
      ;(await import('/ui/preview.js')).preview({ uri: path, name: 'Shopping.md', title: 'Shopping', mimeType: 'text/markdown' }, true)
    }, { path: 'documents/01JAQXDOC0000000000000000B-shopping.md' })
    await expect(page.locator('app-preview aside[aria-label="Shopping"] .pane-head h2 span')).toHaveText('Shopping')
  })

  test('it says a document is saved, quietly, in a status there before its words; a write that fails says so in words over the document, with Try again and Copy, until one goes through', async ({ page, browserName, context }) => {
    const { doc } = await start(page)
    const said = page.locator('app-preview .pane-said'), alert = page.locator('app-preview').getByRole('alert')
    // A private window, as Playwright's WebKit is, keeps nothing, and nothing there says Saved.
    const kept = await page.evaluate(async () => ((await import('/ui/state.js')).app.ephemeral.value ? '' : 'Saved'))
    await expect(said).toHaveAttribute('role', 'status')
    await expect(said).toHaveText(kept)
    await expect(alert).toBeEmpty()
    // Its storage refuses: nothing is lost from the page, and the person is told what to do.
    await page.evaluate((path) => import('/ui/state.js').then(({ app }) => {
      const write = app.fs.write.bind(app.fs)
      Object.assign(globalThis, { refuses: true })
      app.fs.write = (/** @type {string} */ at, /** @type {string} */ text) => (/** @type {any} */ (globalThis).refuses && at.endsWith(path) ? Promise.reject(new Error('no room')) : write(at, text))
    }), PATH)
    await place(page, 'plan for the week', 'plan for the week'.length)
    await page.keyboard.type('!')
    await expect(alert).toContainText('Your last changes are not saved. They are still on this page: keep it open.')
    await expect(said).toHaveText('')
    expect(await saved(page)).not.toContain('week!')
    if (browserName === 'chromium') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await alert.getByRole('button', { name: 'Copy' }).click()
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('# Team offsite: plan for the week!')
    }
    await page.evaluate(() => Object.assign(globalThis, { refuses: false }))
    await alert.getByRole('button', { name: 'Try again' }).click()
    await expect(alert).toBeEmpty()
    await expect(said).toHaveText(kept)
    expect(await saved(page)).toContain('week!')
    await expect(doc.locator('h1')).toHaveText('Team offsite: plan for the week!')
    expect(await problems(page)).toEqual([])
  })
})

test.describe('asking from the page', () => {
  /** Every note the brain would read with the next message, by its kind. @param {import('@playwright/test').Page} page */
  const notes = (page) => page.evaluate(async () => (await import('/ui/caps.js')).slots('modes').flatMap((mode) => mode.notes?.([]) ?? []).map((note) => `${note.update?.data.kind}: ${note.update?.text}`))
  const chip = (/** @type {import('@playwright/test').Page} */ page) => page.locator('app-composer .doc-chip')

  test('what is selected shows in the box as what Jean will hear; Ask, in the bubble, takes the keyboard there; pressed, the chip leaves it out', async ({ page }) => {
    await start(page)
    await selectText(page, 'three files')
    await expect(chip(page)).toHaveText('three files')
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true')
    const ask = page.getByRole('toolbar', { name: 'Format' }).getByRole('button', { name: 'Ask Jean' })
    await ask.click()
    await expect(page.locator('#prompt')).toBeFocused()
    await expect(chip(page)).toHaveText('three files')
    await expect.poll(() => told(page)).toContain('Selected in Team offsite: plan for the week:\n\n**three files**')
    // Its place alone is no news while a passage is told.
    expect((await notes(page)).filter((note) => note.startsWith('place:'))).toEqual([])
    await chip(page).click()
    await expect(chip(page)).toHaveCount(0)
    expect(await told(page)).not.toContain('Selected in')
    expect(await problems(page)).toEqual([])
  })

  test('with nothing selected, where the caret is is told, its heading in the box, so that "here" is a place; "/" starts with Ask, which leaves no slash behind', async ({ page }) => {
    await start(page)
    // Nothing of it before the person goes into the document.
    await expect(chip(page)).toHaveCount(0)
    await place(page, 'Share this page with the team', 'Share this page with the team'.length)
    await expect(chip(page)).toHaveText('Before we leave')
    await expect.poll(() => notes(page)).toContainEqual('place: In Team offsite: plan for the week, the caret is under the heading "Before we leave", in the line "Share this page with the team". "Here" means that place.')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect.poll(() => notes(page)).toContainEqual('place: In Team offsite: plan for the week, the caret is under the heading "Before we leave", on an empty line after the line "Share this page with the team". "Here" means that place.')
    // Told once: a task whose last note says the same hears no more of it.
    const said = await page.evaluate(async () => {
      const { noteRecord } = await import('/core/events.js'), modes = (await import('/ui/caps.js')).slots('modes')
      const first = modes.flatMap((mode) => mode.notes?.([]) ?? [])
      return modes.flatMap((mode) => mode.notes?.(first.map((note) => noteRecord(note.update.text, note.update.data))) ?? []).length
    })
    expect(said).toBe(0)
    await page.keyboard.type('/')
    const menu = page.getByRole('listbox', { name: 'Turn into' })
    await expect(menu.getByRole('option').first()).toHaveText('Ask Jean')
    await page.keyboard.press('Enter')
    await expect(page.locator('#prompt')).toBeFocused()
    await expect(menu).toBeHidden()
    expect(await markdownOf(page)).not.toMatch(/^\/$/m)
    await chip(page).click()
    await expect(chip(page)).toHaveCount(0)
    expect((await notes(page)).filter((note) => note.startsWith('place:'))).toEqual([])
    expect(await problems(page)).toEqual([])
  })

  test('on a phone, where the document covers the conversation, Ask makes way for the box, and the passage is told with the next message, once', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 })
    await start(page)
    await selectText(page, 'three files')
    await page.locator('.bubble-ask').click()
    await expect(page.locator('app-preview')).toHaveCount(0)
    await expect(page.locator('#prompt')).toBeFocused()
    expect((await notes(page)).filter((note) => note.startsWith('passage:'))).toEqual(['passage: Selected in Team offsite: plan for the week:\n\n**three files**'])
    expect(await notes(page)).toEqual([])
  })

  test('a document with nothing under its title offers a start: what "/" adds, Ask, which puts a request in the box, its example selected, and a file\'s text; gone at the first letter', async ({ page }) => {
    await start(page, { markdown: '' })
    const starts = page.locator('#doc + .doc-starts')
    await expect(starts.locator('p')).toHaveText('Type / to add a list, a table, a chart…')
    await expect(starts.getByRole('button')).toHaveText(['Ask Jean', 'Start from a file'])
    // A title typed leaves them there, under the empty line, the words about "/" said once.
    await page.locator('#doc').click()
    await page.keyboard.type('Dinner')
    await page.keyboard.press('Enter')
    await expect(starts).toBeVisible()
    expect(await page.locator('#doc > p').evaluate((line) => getComputedStyle(line, '::before').content)).toBe('none')
    await starts.getByRole('button', { name: 'Ask Jean' }).click()
    await expect(page.locator('#prompt')).toBeFocused()
    await expect(page.locator('#prompt')).toHaveValue('Write a meal plan for the week in this document.')
    expect(await page.locator('#prompt').evaluate((/** @type {HTMLTextAreaElement} */ box) => box.value.slice(box.selectionStart, box.selectionEnd))).toBe('a meal plan for the week')
    // A file's text, its own head left out, under the title typed when it has none.
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), starts.getByRole('button', { name: 'Start from a file' }).click()])
    await chooser.setFiles({ name: 'plan.md', mimeType: 'text/markdown', buffer: Buffer.from('---\nname: plan\n---\nMonday: soup\n\n- Tuesday: rice\n') })
    await expect.poll(() => markdownOf(page)).toBe('# Dinner\n\nMonday: soup\n\n- Tuesday: rice\n')
    await expect(starts).toBeHidden()
    // Emptied, it offers them again; Jean's changes shown, it doesn't.
    await page.evaluate(() => { const { view } = /** @type {any} */ (globalThis).editor; view.dispatch(view.state.tr.delete(view.state.doc.firstChild.nodeSize, view.state.doc.content.size)) })
    await expect(starts).toBeVisible()
    await suggest(page, '# Dinner\n\nMonday: soup\n')
    await expect(starts).toBeHidden()
    expect(await problems(page)).toEqual([])
  })

  test('a document starts from Rich Text, an old Word file or a PDF as from Markdown: under its own title, the one typed, or its file\'s name; a file that can\'t be read says so', async ({ page }) => {
    await start(page, { markdown: '' })
    const starts = page.locator('#doc + .doc-starts'), doc = page.locator('#doc')
    const from = async (/** @type {string | { name: string, mimeType: string, buffer: Buffer }} */ file) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), starts.getByRole('button', { name: 'Start from a file' }).click()])
      await chooser.setFiles(typeof file === 'string' ? new URL(`fixtures/${file}`, import.meta.url).pathname : file)
    }
    const emptied = async () => {
      await page.evaluate(() => { const { view } = /** @type {any} */ (globalThis).editor; view.dispatch(view.state.tr.delete(view.state.doc.firstChild.nodeSize, view.state.doc.content.size)) })
      await expect(starts).toBeVisible()
    }
    // Rich Text with no title, and none typed: its file's name is one; a letter written as its byte, a list's item under its sign.
    await from({ name: 'Meal plan.rtf', mimeType: 'application/rtf', buffer: Buffer.from("{\\rtf1\\ansi\\ansicpg1252 Monday: soupe \\'e0 l\\'92oignon\\par{\\listtext\\'95\\tab}Tuesday: rice\\par}") })
    await expect.poll(() => markdownOf(page)).toBe('# Meal plan\n\nMonday: soupe à l’oignon\n\n- Tuesday: rice\n')
    await expect(starts).toBeHidden()
    // Word 97–2003, under the title there is: its paragraphs, its bullets a list, its table a table.
    await emptied()
    await from('older.doc')
    await expect(doc.locator('table tr')).toHaveCount(3)
    await expect(doc.locator('> h1')).toHaveText('Meal plan')
    await expect(doc.locator('> p').first()).toHaveText('Plan for the week')
    await expect(doc.locator('li')).toHaveText(['Apples', '日本語のテキスト'])
    await expect(doc.locator('table tr').last().locator('td')).toHaveText(['Tuesday', 'Rice | curry'])
    // A PDF, read by pdf.js under Jean's own policy: its title in place of the one typed, its lines joined into paragraphs, what its pages repeat left out.
    await emptied()
    await from('documents-xs.pdf')
    await expect(doc.locator('> h1').first()).toHaveText('Kestrava Logistics — compendium Staff directory')
    await expect(doc.locator('> p', { hasText: 'It enters into force on 30 September 2021' })).toHaveText('It enters into force on 30 September 2021 for an initial period of 24 months. It renews automatically for successive periods of twelve months unless terminated. Termination requires prior written notice of 90 days.')
    await expect(doc.locator('> p', { hasText: /^(Kestrava Logistics compendium|\d+ \/ 14)$/ })).toHaveCount(0)
    // One that isn't what its name says, and a scan, which has no text: said, the document as it was.
    await emptied()
    await from({ name: 'broken.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('not a Word file') })
    await expect(page.locator('.toast', { hasText: 'Couldn’t read broken.docx' })).toBeVisible()
    await from('scan.pdf')
    await expect(page.locator('.toast', { hasText: 'No text found (a scan?)' })).toBeVisible()
    await expect(starts).toBeVisible()
    await expect(doc.locator('> h1').first()).toHaveText('Kestrava Logistics — compendium Staff directory')
    expect(await problems(page)).toEqual([])
  })
})

test.describe('Markdown', () => {
  test('a file opened and saved untouched is the same file, and an edit changes only its line', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    await expect(doc.locator('h1')).toHaveText('Team offsite: plan for the week')
    await expect(doc.locator('table th')).toHaveCount(3)
    await expect(doc.locator('li[data-checked="true"] input[type=checkbox]')).toBeChecked()
    await caretAt(page, 'Keep receipts')
    await page.keyboard.type('Please: ')
    // Saved through Jean's storage, its front matter kept.
    await expect.poll(() => saved(page)).toContain('> Please: Keep receipts')
    const lines = /** @type {string} */ (await saved(page)).split('\n')
    const was = text.split('\n')
    expect(lines.filter((line, i) => line !== was[i])).toEqual(['> Please: Keep receipts: the finance team needs them by the 15th, and costs over 50 € need a reason.'])
    expect(await page.evaluate(async (path) => { const { app } = await import('/ui/state.js'); return (await app.fs.read(`${app.projectDir}/${path}`))?.split('\n').slice(0, 4) }, PATH)).toEqual(['---', 'format: 1', 'name: notes', 'author: jean'])
  })

  test('a task ticked by key keeps the keyboard, on its box, through its item being drawn again', async ({ page }) => {
    const { doc } = await start(page)
    const box = doc.locator('li', { hasText: 'Train tickets' }).getByRole('checkbox', { name: 'Train tickets' })
    await box.focus()
    await page.keyboard.press('Space')
    await expect(box).toBeChecked()
    await expect(box).toBeFocused()
  })

  test('a task ticked in the document is ticked in the file', async ({ page }) => {
    const { doc } = await start(page)
    await doc.locator('li', { hasText: 'Train tickets' }).getByRole('checkbox', { name: 'Train tickets' }).check()
    await expect.poll(() => saved(page)).toContain('- [x] Train tickets')
    await expect(doc.locator('li', { hasText: 'Train tickets' })).toHaveAttribute('data-checked', 'true')
  })

  test('what was typed last is saved when the preview closes at once', async ({ page }) => {
    await start(page, { markdown: 'One line.\n' })
    await caretAt(page, 'One line.', 9)
    await page.keyboard.type(' Two')
    await page.locator('app-preview .pane-head button').last().click()
    await expect(page.locator('#doc')).toHaveCount(0)
    await expect.poll(() => saved(page)).toBe('One line. Two\n')
  })
})

test.describe('suggestions', () => {
  test('Jean\'s changes show where they are, Jean\'s version with its words, accepted or rejected one by one (D505)', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    expect(await suggest(page, text.replace('plan for the week', 'plan for the fortnight').replace('## Schedule\n', '## Schedule\n\nA line Jean adds.\n'), ['A longer stay', 'A line on the schedule']))
      .toBe('Shown as 2 changes for the person to accept or reject.')
    const review = page.getByRole('region', { name: 'Suggested changes' })
    await expect(review).toContainText('2 changes suggested by Jean')
    // The bar says the round in Jean's few words.
    await expect(review.locator('.review-said')).toHaveText('A longer stay · A line on the schedule')
    // Jean's version where each change is: a line changed, the words it changes tinted, Jean's own words under it; a line added, as new.
    const heading = doc.locator('.suggest.is-changed')
    await expect(heading.locator(':scope > h1')).toHaveText('Team offsite: plan for the fortnight')
    await expect(heading.locator('.suggest-new')).toHaveText('fortnight')
    await expect(heading.locator('.suggest-why')).toHaveText('A longer stay')
    await expect(doc.locator('.suggest.is-added p')).toHaveText('A line Jean adds.')
    await expect(doc.locator('.suggest.is-added .suggest-tag')).toHaveText('New')
    // The person's line it would replace is hidden, and shows under Before.
    await expect(doc.locator('h1.suggest-old')).toBeHidden()
    await heading.getByRole('button', { name: 'Before' }).click()
    await expect(heading.locator('.suggest-was')).toContainText('Team offsite: plan for the week')
    // Nothing of a suggestion is in the file until it is accepted.
    expect(await markdownOf(page)).toBe(text)
    await heading.getByRole('button', { name: 'Accept' }).click()
    await expect(doc.locator('h1')).toHaveText('Team offsite: plan for the fortnight')
    await expect(review).toContainText('A change suggested by Jean')
    // ⌘Z undoes a change accepted, as any edit.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(doc.locator('h1')).toHaveText('Team offsite: plan for the week')
    await doc.locator('.suggest.is-added').getByRole('button', { name: 'Reject' }).click()
    await expect(review).toBeHidden()
    expect(await markdownOf(page)).toBe(text)
    await expect.poll(() => told(page)).toContain('Of the changes suggested to Team offsite: plan for the week, the user accepted 1 and rejected 1.')
  })

  test('in a list or a table Jean changes, what it changes is marked where it is: words tinted in their item or cell, an item added or a task ticked tinted whole, an item taken away struck', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    const jean = text.replace('Monday 08:12** — 14 seats', 'Monday 07:42** — 14 seats').replace('  - Vegetarian lunch for 5\n', '').replace('- Share this page with the team\n', '- Share this page with the team\n- Send the dietary form by Friday\n')
      .replace('| Tuesday | 860 € |', '| Tuesday | 900 € |').replace('- [ ] Train tickets', '- [x] Train tickets')
    await suggest(page, jean)
    const [list, table, tasks] = [0, 1, 2].map((n) => doc.locator('.suggest.is-changed').nth(n))
    await expect(list.locator('span.suggest-new')).toHaveText('07:42')
    await expect(list.locator('li.suggest-new')).toHaveText('Send the dietary form by Friday')
    await expect(list.locator('li.suggest-gone')).toHaveText('Vegetarian lunch for 5')
    expect(await list.locator('li.suggest-gone').evaluate((item) => getComputedStyle(item).textDecorationLine)).toBe('line-through')
    // The items Jean leaves as they are carry no mark, and each mark says what it is.
    await expect(list.locator('.suggest-new, .suggest-gone')).toHaveCount(3)
    await expect(list.locator('li.suggest-gone')).toHaveAttribute('title', 'Jean removes this')
    await expect(table.locator('.suggest-new')).toHaveText('900')
    await expect(table.locator('td', { hasText: '900 €' }).locator('.suggest-new')).toHaveCount(1)
    await expect(tasks.locator('li.suggest-new')).toHaveText('Train tickets')
    // Nothing of it is in the file until it is accepted, and then it is Jean's version.
    expect(await markdownOf(page)).toBe(text)
    await page.getByRole('region', { name: 'Suggested changes' }).getByRole('button', { name: 'Accept all' }).click()
    expect(await markdownOf(page)).toBe(jean)
    expect(await problems(page)).toEqual([])
  })

  test('Jean\'s words whose count is not the changes\' stay on the bar, on no change, and come back with the document', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    await suggest(page, text.replace('plan for the week', 'plan for the fortnight').replace('dinner at 19:30', 'dinner at 20:00'), ['A longer stay, a later dinner'])
    await expect(doc.locator('.suggest')).toHaveCount(2)
    await expect(doc.locator('.suggest-why')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Suggested changes' }).locator('.review-said')).toHaveText('A longer stay, a later dinner')
    await doc.locator('.suggest').first().getByRole('button', { name: 'Accept' }).click()
    await page.locator('app-preview').getByRole('button', { name: 'Close' }).click()
    await expect(page.locator('#doc')).toHaveCount(0)
    await page.evaluate((path) => import('/ui/preview.js').then(({ preview }) => preview({ uri: path, name: 'notes.md', title: 'notes', mimeType: 'text/markdown' })), PATH)
    await expect(page.locator('#doc .suggest')).toHaveCount(1)
    await expect(page.getByRole('region', { name: 'Suggested changes' }).locator('.review-said')).toHaveText('A longer stay, a later dinner')
  })

  test('the bar says which change is in view from the start, and a mark for each sits along the scroll edge at its place, the bar\'s own told apart; a press on one goes to its change', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    await suggest(page, text.replace('plan for the week', 'plan for the fortnight').replace('| Tuesday | 860 € |', '| Tuesday | 900 € |').replace('Questions? Reply here', 'Any question? Reply here'))
    const review = page.getByRole('region', { name: 'Suggested changes' }), marks = page.locator('.review-mark'), pane = page.locator('app-preview .view')
    await expect(review).toContainText('Change 1 of 3')
    await expect(marks).toHaveCount(3)
    await expect(marks.first()).toHaveAttribute('data-current', '')
    // Each lower than the one before, between the bar and the pane's foot, and none of it read to a screen reader, which has the bar's arrows.
    const [bar, view] = /** @type {{ y: number, height: number }[]} */ ([await review.boundingBox(), await pane.boundingBox()])
    await expect.poll(() => marks.first().evaluate((one) => one.getBoundingClientRect().y)).toBeGreaterThan(bar.y + bar.height - 8)
    const tops = await marks.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().y))
    expect(tops[1]).toBeGreaterThan(tops[0])
    expect(tops[2]).toBeGreaterThan(tops[1])
    expect(tops[2]).toBeLessThan(view.y + view.height)
    await expect(page.locator('.review-marks')).toHaveAttribute('aria-hidden', 'true')
    // A press on the last goes to its change, the bar's from then on.
    await marks.last().click()
    await expect(doc.locator('.suggest').last().getByRole('button', { name: 'Accept' })).toBeFocused()
    await expect(review).toContainText('Change 3 of 3')
    await expect(marks.last()).toHaveAttribute('data-current', '')
    // Scrolled back up by hand, the first not scrolled past is the bar's again, and the next arrow goes to it first.
    await pane.evaluate((box) => box.scrollTo(0, 0))
    await expect(review).toContainText('Change 1 of 3')
    await review.getByRole('button', { name: 'Next change' }).click()
    await expect(doc.locator('.suggest').first().getByRole('button', { name: 'Accept' })).toBeFocused()
    // A change decided has no mark left.
    await page.keyboard.press('Enter')
    await expect(marks).toHaveCount(2)
    expect(await problems(page)).toEqual([])
  })

  test('the bar\'s arrows take the keyboard from one change to the next, Accept takes it on to the next, and Accept all takes the rest', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    await suggest(page, text.replace('19:30', '20:00').replace('| Tuesday | 860 € |', '| Tuesday | 900 € |').replace('- [ ] Train tickets', '- [x] Train tickets'))
    const changes = doc.locator('.suggest')
    await expect(changes).toHaveCount(3)
    const review = page.getByRole('region', { name: 'Suggested changes' })
    await review.getByRole('button', { name: 'Next change' }).click()
    await expect(changes.nth(0).getByRole('button', { name: 'Accept' })).toBeFocused()
    await expect(review).toContainText('Change 1 of 3')
    await review.getByRole('button', { name: 'Next change' }).click()
    await expect(changes.nth(1).getByRole('button', { name: 'Accept' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(changes).toHaveCount(2)
    await expect(changes.nth(1).getByRole('button', { name: 'Accept' })).toBeFocused()
    await review.getByRole('button', { name: 'Accept all' }).click()
    await expect(changes).toHaveCount(0)
    const accepted = await markdownOf(page)
    expect(accepted).toContain('dinner at 20:00')
    expect(accepted).toContain('| Tuesday | 900 € | Malik |')
    expect(accepted).toContain('- [x] Train tickets')
  })

  test('the changes left to decide stay, with Jean\'s words, when the document closes and opens again, and nothing is left beside it once they are decided', async ({ page }) => {
    const text = await sample()
    const { doc } = await start(page)
    await suggest(page, text.replace('plan for the week', 'plan for the fortnight').replace('dinner at 19:30', 'dinner at 20:00'), ['A longer stay', 'A later dinner'])
    await doc.locator('.suggest').first().getByRole('button', { name: 'Accept' }).click()
    await expect(doc.locator('.suggest')).toHaveCount(1)
    await page.locator('app-preview').getByRole('button', { name: 'Close' }).click()
    await expect(page.locator('#doc')).toHaveCount(0)
    await page.evaluate((path) => import('/ui/preview.js').then(({ preview }) => preview({ uri: path, name: 'notes.md', title: 'notes', mimeType: 'text/markdown' })), PATH)
    await expect(page.locator('#doc .suggest')).toHaveCount(1)
    await expect(page.locator('#doc .suggest-why')).toHaveText('A later dinner')
    await expect(page.locator('#doc h1')).toHaveText('Team offsite: plan for the fortnight')
    await page.locator('#doc .suggest').getByRole('button', { name: 'Reject' }).click()
    await expect.poll(() => page.evaluate(async (path) => {
      const { app } = await import('/ui/state.js')
      return app.fs.exists(`${app.projectDir}/${path.replace('documents/', 'documents/.suggested/').replace(/\.md$/, '.json')}`)
    }, PATH)).toBe(false)
  })
})

test.describe('what an answer draws', () => {
  const SHAPES = '# Plan\n\nIntro.\n\n1. **Choose** the venue: by Monday.\n2. **Book** the train: for twelve.\n\n| | Lyon ★ | Lille |\n| --- | --- | --- |\n| Price | **€120** | €180 |\n| Time | 2 h | 1 h |\n\n'
    + '| Item | Cost |\n| --- | --- |\n| Rooms | 1,200 € |\n| Food | 300 € |\n\n> [!TIP]\n> Book early.\n\nA formula $x^2$ in a line.\n\nLast.\n'

  test('steps, a comparison, a note and a formula, as an answer draws them, and amounts at a column\'s end; their text once the caret is in them', async ({ page }) => {
    const { doc } = await start(page, { markdown: SHAPES })
    await expect(doc.locator('.drawn-form ol.steps > li')).toHaveCount(2)
    await expect(doc.locator('.drawn-form .table.is-compare')).toBeVisible()
    await expect(doc.locator('.drawn-form blockquote.callout.is-tip')).toBeVisible()
    await expect(doc.locator('.drawn-formula app-math')).toBeVisible()
    await expect(doc.locator('code.math')).toBeHidden()
    expect(await doc.locator('.tableWrapper').nth(1).locator('td').nth(1).evaluate((td) => getComputedStyle(td).textAlign)).toBe('right')
    // A click on the steps: their text, to change, then drawn again with the change once the caret leaves.
    await doc.locator('.drawn-form ol.steps').click()
    await expect(doc.locator('.drawn-form ol.steps')).toBeHidden()
    await expect(doc.locator('.drawn.is-editing > ol > li')).toHaveCount(2)
    expect(await page.evaluate(() => /** @type {any} */ (globalThis).editor.view.state.selection.$head.parent.textContent)).toBe('Choose the venue: by Monday.')
    await caretAt(page, 'by Monday.', 10)
    await page.keyboard.type(' Soon.')
    await caretAt(page, 'Last.')
    await expect(doc.locator('.drawn-form ol.steps > li').first()).toContainText('by Monday. Soon.')
    expect(await markdownOf(page)).toBe(SHAPES.replace('by Monday.', 'by Monday. Soon.'))
    // The arrows go into a block drawn, from the line before it.
    await caretAt(page, 'Intro.', 6)
    await page.keyboard.press('ArrowDown')
    await expect(doc.locator('.drawn.is-editing > ol')).toBeVisible()
    expect(await page.evaluate(() => /** @type {any} */ (globalThis).editor.view.state.selection.$head.parent.textContent)).toContain('Choose')
    // A click on the formula: its text.
    await doc.locator('.drawn-formula').click()
    await expect(doc.locator('code.math')).toHaveText('x^2')
    expect(await problems(page)).toEqual([])
  })

  test('a diagram, and a chart once a skill of the room writes charts', async ({ page }) => {
    const md = 'Intro.\n\n```mermaid\ngraph LR\n  A --> B\n```\n\n```echarts\n{"xAxis":{"type":"category","data":["a","b"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[1,2]}]}\n```\n\nLast.\n'
    const { doc } = await start(page, { markdown: md })
    await expect(doc.locator('.drawn.is-drawn .drawn-form app-diagram img').first()).toBeVisible()
    await expect(doc.locator('pre', { hasText: 'xAxis' })).toBeVisible()
    await page.evaluate(async () => { (await import('/ui/markdown.js')).declared.value = new Set(['echarts']) })
    await expect(doc.locator('.drawn-form app-chart')).toBeVisible()
    await expect(doc.locator('pre', { hasText: 'xAxis' })).toBeHidden()
    expect(await problems(page)).toEqual([])
  })

  test('a score and a diagram as tall as in an answer, with no room under them', async ({ page }) => {
    const blocks = '```abc\nX:1\nT:Scale\nM:4/4\nL:1/4\nK:C\nC D E F | G A B c |\n```\n\n```mermaid\ngraph LR\n  A --> B\n```\n'
    const { doc } = await start(page, { markdown: `Intro.\n\n${blocks}\nLast.\n` })
    await page.evaluate(async () => { (await import('/ui/markdown.js')).declared.value = new Set(['abc']) })
    await expect(doc.locator('.drawn-form app-score svg').first()).toBeVisible()
    await expect(doc.locator('.drawn-form figure app-diagram img').first()).toBeVisible()
    // The same blocks drawn by Jean's own renderer, as an answer is, as wide.
    await page.evaluate(async (text) => {
      const [{ markdown }, { render }] = await Promise.all([import('/ui/markdown.js'), import('lit-html')])
      const answer = Object.assign(document.createElement('div'), { className: 'prose answer-like' })
      answer.style.inlineSize = `${document.querySelector('#doc .drawn-form')?.clientWidth}px`
      document.body.append(answer)
      render(markdown(text), answer)
    }, blocks)
    await expect(page.locator('.answer-like app-score svg').first()).toBeVisible()
    await expect(page.locator('.answer-like figure app-diagram img').first()).toBeVisible()
    for (const widget of ['app-score', 'figure']) {
      const [inDocument, inAnswer] = await Promise.all([doc.locator(`.drawn-form ${widget}`).first(), page.locator(`.answer-like ${widget}`).first()].map(async (one) => (await one.boundingBox())?.height ?? 0))
      expect(Math.abs(inDocument - inAnswer), widget).toBeLessThan(2)
    }
  })

  test('Jean\'s changes draw it too: a chart changed, drawn as Jean would have it and as it is under Before; blocks added together one change, a block taken away another', async ({ page }) => {
    const chart = (/** @type {number} */ tuesday) => '```echarts\n' + JSON.stringify({ xAxis: { type: 'category', data: ['Mon', 'Tue'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: [120, tuesday] }] }) + '\n```'
    const md = `Intro.\n\n${chart(200)}\n\nMiddle.\n\n\`\`\`mermaid\ngraph LR\n  A --> B\n\`\`\`\n\nLast.\n`
    const { doc } = await start(page, { markdown: md })
    await page.evaluate(async () => { (await import('/ui/markdown.js')).declared.value = new Set(['echarts']) })
    await expect(doc.locator('.drawn-form app-chart')).toBeVisible()
    const drawn = (/** @type {import('@playwright/test').Locator} */ where) => where.locator('app-chart :is(canvas, svg), .diagram img').first()
    // A chart's numbers changed: Jean's version drawn, the chart as it is under Before, with Accept and Reject.
    await suggest(page, md.replace(chart(200), chart(340)))
    const change = doc.locator('.suggest.is-changed')
    await expect(drawn(change)).toBeVisible()
    await expect(doc.locator('pre', { hasText: 'xAxis' })).toBeHidden()
    await change.getByRole('button', { name: 'Before' }).click()
    await expect(drawn(change.locator('.suggest-was'))).toBeVisible()
    await change.getByRole('button', { name: 'Accept' }).click()
    await expect(doc.locator('.suggest')).toHaveCount(0)
    expect(await markdownOf(page)).toBe(md.replace(chart(200), chart(340)))
    // Accepted, it is drawn as it now is.
    await expect(doc.locator('.drawn-form app-chart')).toBeVisible()
    // Rejected, it stays as it was.
    await suggest(page, md.replace(chart(200), chart(500)))
    await doc.locator('.suggest').getByRole('button', { name: 'Reject' }).click()
    await expect(doc.locator('.suggest')).toHaveCount(0)
    expect(await markdownOf(page)).toBe(md.replace(chart(200), chart(340)))
    // A note and steps added together, one change, each drawn; a diagram taken away, another, drawn faded.
    await suggest(page, md.replace(chart(200), chart(340)).replace('Middle.\n\n', 'Middle.\n\n> [!NOTE]\n> Prices rise in May.\n\n1. **Book** the room.\n2. **Pay** the deposit.\n\n').replace(/```mermaid[\s\S]*?```\n\n/, ''))
    await expect(doc.locator('.suggest')).toHaveCount(2)
    await expect(doc.locator('.suggest.is-added blockquote.callout.is-note')).toContainText('Prices rise in May.')
    await expect(doc.locator('.suggest.is-added ol.steps > li')).toHaveCount(2)
    await expect(drawn(doc.locator('.suggest.is-gone'))).toBeVisible()
    await page.getByRole('button', { name: 'Accept all' }).click()
    await expect(doc.locator('.drawn-form blockquote.callout.is-note')).toBeVisible()
    await expect(doc.locator('.drawn-form ol.steps')).toBeVisible()
    expect(await problems(page)).toEqual([])
  })

  test('a block drawn is one block for its grip: selected whole, then removed', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'Intro.\n\n1. **Choose** the venue.\n2. **Book** the train.\n\nLast.\n' })
    await expect(doc.locator('.drawn-form')).toBeVisible()
    const at = /** @type {{ x: number, y: number }} */ (await doc.locator('.drawn-form').boundingBox())
    await page.mouse.move(at.x + 20, at.y + 6)
    const grip = page.locator('.block-handle')
    await expect(grip).toBeVisible()
    await grip.click()
    await expect(doc.locator('.block-selected')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Delete')
    expect(await markdownOf(page)).toBe('Intro.\n\nLast.\n')
  })
})

test.describe('found and used by the brain', () => {
  test('a document written again offers Documents; the brain then makes one, and its changes are accepted or rejected', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    await connectFakeBrain(page)
    await ask(page, 'Call write with {"name":"Letter.md","content":"# Letter\\n\\nDear Ana,"}')
    await answered(page)
    await expect(page.locator('.offer')).toHaveCount(0)
    await ask(page, 'Call write with {"name":"Letter.md","content":"# Letter\\n\\nDear Ana, thank you."}')
    await answered(page, 2)
    const offer = page.locator('.offer')
    await expect(offer).toContainText('Keep documents like this one beside the conversation, to change them by hand and with Jean?')
    await offer.getByRole('button', { name: 'Keep documents' }).click()
    await expect(offer).toHaveCount(0)
    await ask(page, 'Call document with {"name":"Cover letter","markdown":"# Cover letter\\n\\nI am writing to apply for the post."}')
    await answered(page, 3)
    // It opens beside the conversation, in its editor, and its card is under the answer.
    await expect(page.locator('#doc h1')).toHaveText('Cover letter')
    await expect(page.locator('app-preview .pane-head h2')).toHaveText('Cover letter')
    await expect(page.locator('app-file').last()).toContainText('Cover letter.md')
    const path = await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      return `documents/${(await app.fs.list(`${app.projectDir}/documents`)).map((entry) => entry.name).find((name) => name.endsWith('-cover-letter.md'))}`
    })
    expect(path).toMatch(/^documents\/[0-9A-HJKMNP-TV-Z]{26}-cover-letter\.md$/)
    await ask(page, `Call suggest with ${JSON.stringify({ document: path, markdown: '# Cover letter\n\nI am writing to apply for the post of editor.' })}`)
    await answered(page, 4)
    await expect(page.locator('#doc .suggest-new')).toHaveText(' of editor')
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
    await expect.poll(() => saved(page, path)).toBe('# Cover letter\n\nI am writing to apply for the post of editor.\n')
  })

  test('a picture Jean made in the task goes into a document by the name it was made under, kept at its place and drawn there; another creation by its place (D730)', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    await connectFakeBrain(page)
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('documents') })
    const uri = await paint(page, 'portrait-lea', 'Léa at seven, laughing, balloons behind her')
    await ask(page, `Call document with ${JSON.stringify({ name: 'Léa', markdown: '# Léa\n\n![Léa laughing](Portrait-Lea.png)\n\nSeven today, as [[documents/01JAQXDOC0000000000000000B-party.md|The party]] says.' })}`)
    await answered(page, 2)
    await expect(page.locator('#doc app-shared.picture')).toHaveAttribute('uri', uri)
    await expect(page.locator('#doc app-shared.picture img')).toHaveJSProperty('naturalWidth', 96)
    await expect(page.locator('#doc .ref')).toHaveText('The party')
    const path = await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      return `documents/${(await app.fs.list(`${app.projectDir}/documents`)).map((entry) => entry.name).find((name) => name.endsWith('-lea.md'))}`
    })
    expect(await saved(page, path)).toContain(`![Léa laughing](../${uri})`)
  })

  test('a document made in one task opens from another: with @ in the box, and by the brain, which is told of it and reads it before it changes it', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    await connectFakeBrain(page)
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('documents') })
    await ask(page, 'Call document with {"name":"Application","markdown":"# Application\\n\\nI am writing to apply for the post."}')
    await answered(page)
    const path = await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      return `documents/${(await app.fs.list(`${app.projectDir}/documents`)).map((entry) => entry.name).find((name) => name.endsWith('-application.md'))}`
    })
    /** The task on screen as the brain reads it: its prompt and notes. */
    const read = () => page.evaluate(async () => JSON.stringify((await import('/ui/state.js')).app.current.value?.records ?? []))
    const opened = () => expect(page.locator('#doc h1')).toHaveText('Application')

    // Another task: nothing is on show, and @ offers the project's creations first, by name.
    await page.locator('.wordmark').click()
    await expect(page.locator('.hero-question')).toBeVisible()
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
    const box = page.locator('#prompt')
    await box.pressSequentially('Make @app')
    await expect(page.locator('#complete .complete-heading').first()).toHaveText('Creations')
    await expect(page.locator('#complete [aria-selected="true"]')).toContainText('Application')
    await box.press('Enter')
    await expect(box).toHaveValue('Make @Application ')
    // It opens beside the conversation, and the box keeps the keyboard.
    await opened()
    await expect(page.locator('app-preview .pane-head h2')).toHaveText('Application')
    await expect(box).toBeFocused()
    await box.pressSequentially('shorter')
    await box.press('Enter')
    await answered(page)
    // The task's first message leaves it open; the brain read which documents the project keeps, which one @ named, and its text.
    await expect(page.locator('app-preview .pane-head h2')).toHaveText('Application')
    const records = await read()
    expect(records).toContain(`<documents>\\nsuggest with one that is not open beside the conversation opens it there, unchanged, and gives you its text.\\n- Application: ${path}\\n</documents>`)
    expect(records).toContain(`\\"@Application\\" is the document \\"Application\\", ${path}.`)
    expect(records).toContain(`The document Application (${path}) is open beside the conversation. It reads:\\n\\n# Application\\n\\nI am writing to apply for the post.`)

    // A third task: the brain changes it unseen, and it opens unchanged instead, its text for the brain to read; then the change is suggested.
    await page.locator('.wordmark').click()
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
    const change = `Call suggest with ${JSON.stringify({ document: path, markdown: '# Application\n\nI am writing to apply for the post of editor.' })}`
    await ask(page, change)
    await answered(page)
    await opened()
    await expect(page.locator('.msg-jean .prose').last()).toContainText('Application is open beside the conversation now, unchanged. It reads:')
    // Its step names it, as the creations have it, never by its place and the id in it.
    await expect(page.locator('.activity-list').last().locator('.line-words')).toHaveText('Edit Application')
    await expect(page.locator('#doc .suggest')).toHaveCount(0)
    await ask(page, change)
    await answered(page, 2)
    await expect(page.locator('#doc .suggest-new')).toHaveText(' of editor')
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
    await expect.poll(() => saved(page, path)).toBe('# Application\n\nI am writing to apply for the post of editor.\n')
  })

  test('a task opened again from the tasks shows the document it had beside it as it was left, and none once it was closed', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    await connectFakeBrain(page)
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('documents') })
    await ask(page, 'Call document with {"name":"Application","markdown":"# Application\\n\\nI am writing to apply for the post."}')
    await answered(page)
    await expect(page.locator('#doc h1')).toHaveText('Application')
    await page.locator('.wordmark').click()
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
    await ask(page, 'Hello there')
    await answered(page)
    const tasks = await openTasks(page)
    // The tasks' rows, not the creations' (D497).
    const made = tasks.locator('.history-item[aria-current]', { hasText: 'Application' })
    const other = tasks.locator('.history-item[aria-current]', { hasText: 'Hello there' })
    // Back in the task, the document is beside it again, in its address too; the other task had nothing beside it.
    await made.click()
    await expect(page.locator('#doc h1')).toHaveText('Application')
    await expect(page.locator('app-preview .pane-head h2')).toHaveText('Application')
    await expect(page).toHaveURL(/\?split=row\(here,documents\/[0-9A-HJKMNP-TV-Z]{26}-application\.md\)$/)
    await other.click()
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
    await made.click()
    await expect(page.locator('#doc h1')).toHaveText('Application')
    // Closed there, it stays closed when the task is opened again.
    await page.locator('app-preview').getByRole('button', { name: 'Close' }).click()
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
    await other.click()
    await made.click()
    await expect(page.locator('.msg-jean .prose')).toHaveCount(1)
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
  })

  test('Creations, once there are some: the drawer\'s place opens their page, nothing beside it under the pointer, a card each, kept in the address; each opens beside the task (D497, D605)', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    await connectFakeBrain(page)
    await ask(page, 'Hello there')
    await answered(page)
    const tasks = await openTasks(page)
    const place = tasks.getByRole('button', { name: 'Creations', exact: true })
    await page.evaluate(async (all) => {
      const [{ app, refreshConversations }, { ulid }] = await Promise.all([import('/ui/state.js'), import('/core/ulid.js')])
      for (const [i, name] of all.entries()) {
        const at = new Date(Date.UTC(2026, 9, 1 + i)).toISOString()
        await app.fs.write(`${app.projectDir}/documents/${ulid()}-${name.toLowerCase()}.md`, `---\nformat: 1\nname: ${name}\nauthor: jean\ncreated: ${at}\nchanged: ${at}\n---\n# ${name}\n`)
      }
      await refreshConversations()
    }, ['Budget', 'Menu', 'Packing', 'Letter', 'Plan', 'Speech', 'Recipe'])
    // Nothing of them before Documents is found, even with documents in the project.
    await expect(place).toHaveCount(0)
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('documents') })
    await expect(place).toBeVisible()

    // The pointer resting on it shows nothing beside it (D605).
    await place.hover()
    await expect(page.locator('.menu:popover-open')).toHaveCount(0)

    // Pressed: their page, on a new task, a card each, the latest changed first, its start drawn, in the address, and again after a reload.
    await place.click()
    const cards = page.locator('app-creations .creation')
    await expect(page.locator('app-creations h1')).toHaveText('Creations')
    await expect(cards).toHaveCount(7)
    await expect(cards.first().locator('.creation-open')).toHaveText('Recipe')
    await expect(cards.first().locator('.creation-open')).toHaveAccessibleName('Document: Recipe')
    await expect(cards.first().locator('.creation-preview h3')).toHaveText('Recipe')
    await expect(page).toHaveURL(/#\/\?creations$/)
    // Where Jean's data doesn't last, as in Playwright's WebKit (a private window's), a reload would start empty.
    if (!(await page.evaluate(async () => (await import('/ui/state.js')).app.ephemeral.value))) {
      // The drawer put away and opened again, kept open on this device, so that it loads with the page, before the room has its project.
      const toggle = page.locator('.sidebar-toggle')
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await page.reload()
      await expect(cards).toHaveCount(7)
      // The first New task after the reload leaves the page, and the address with it.
      await tasks.getByRole('button', { name: 'New task' }).click()
      await expect(page.locator('app-creations')).toHaveCount(0)
      await expect(page).toHaveURL(/#\/$/)
      // So does one asked for while its cards are still read after a reload, slow as many tasks' scores are: the page doesn't come once they are.
      await place.click()
      await expect(page).toHaveURL(/#\/\?creations$/)
      const slow = '**/ui/creations-page.js', read = page.waitForResponse((response) => response.url().endsWith('/ui/creations-page.js'))
      await page.route(slow, async (route) => { await new Promise((resolve) => setTimeout(resolve, 2000)); await route.continue() })
      await page.reload()
      await expect(page.locator('.hero-question')).toBeVisible()
      await tasks.getByRole('button', { name: 'New task' }).click()
      await read
      await expect(page).toHaveURL(/#\/$/)
      await expect(page.locator('app-creations')).toHaveCount(0)
      await page.unroute(slow)
      await place.click()
      await expect(cards).toHaveCount(7)
    }
    // A card picked, anywhere on it, opens beside the page, which stays.
    await cards.nth(2).click()
    await expect(page.locator('#doc h1')).toHaveText('Plan')
    await expect(page.locator('app-creations')).toBeVisible()
    await expect(page).toHaveURL(/\?creations&split=row\(here,documents\/[0-9A-HJKMNP-TV-Z]{26}-plan\.md\)$/)
    // A message sent makes a task of it, the creation still beside it; New task leaves the page too.
    await ask(page, 'Make it shorter')
    await answered(page)
    await expect(page.locator('app-creations')).toHaveCount(0)
    await expect(page.locator('#doc h1')).toHaveText('Plan')
    await place.click()
    await expect(cards).toHaveCount(7)
    await tasks.getByRole('button', { name: 'New task' }).click()
    await expect(page.locator('app-creations')).toHaveCount(0)
    await expect(page.locator('.hero-question')).toBeVisible()

    // Another project keeps the page, and the words typed, on its own creations, none yet: none matches them, it says, never a
    // page with nothing under its search, and, the words cleared, that nothing is made; back home, on these.
    await place.click()
    await expect(cards).toHaveCount(7)
    await page.locator('app-creations').getByRole('searchbox').fill('menu')
    await expect(cards).toHaveCount(1)
    await addProject(page, 'Garden')
    await enterProject(page, 'Garden')
    await expect(page.locator('app-creations .creations-none')).toContainText('No creation matches')
    await page.locator('app-creations .creations-none').getByRole('button', { name: 'Clear' }).click()
    await expect(page.locator('app-creations .creations-empty')).toBeVisible()
    await expect(cards).toHaveCount(0)
    await expect(page).toHaveURL(/#\/p\/[0-9A-HJKMNP-TV-Z]{26}\/\?creations$/)
    // While these are read, slowly here, the page doesn't say that nothing is made.
    await page.evaluate(async () => {
      const [{ app }, { slots }] = await Promise.all([import('/ui/state.js'), import('/ui/caps.js')]), kind = slots('creations')[0], kept = kind.kept, garden = app.projectDir
      kind.kept = async (/** @type {unknown[]} */ ...given) => {
        if (app.projectDir !== garden) { await new Promise((done) => setTimeout(done, 300)); Object.assign(window, { early: Boolean(document.querySelector('app-creations .creations-empty')) }); kind.kept = kept }
        return kept.call(kind, ...given)
      }
    })
    await enterProject(page, 'Jean')
    await expect(cards).toHaveCount(7)
    expect(await page.evaluate(() => /** @type {any} */ (window).early)).toBe(false)
    await expect(page).toHaveURL(/#\/\?creations$/)
  })

  test('Creations makes a new document, which goes by its title, and a new table, its name to type beside the task, each written once the user does something in it', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    const tasks = await openTasks(page)
    const place = tasks.getByRole('button', { name: 'Creations', exact: true })
    await page.evaluate(async () => { const { unlock } = await import('/ui/caps.js'); await unlock('documents'); await unlock('tables') })
    // Found, with nothing made yet: the place is as wide as the drawer's others, and the page says so around Create, with
    // nothing to find, show or order.
    await place.click()
    const creations = page.locator('app-creations')
    await expect(creations.locator('.creation')).toHaveCount(0)
    const [own, other] = await Promise.all([place.boundingBox(), tasks.getByRole('button', { name: 'New task' }).boundingBox()])
    expect(own?.width).toBe(other?.width)
    await expect(creations.locator('.creations-empty h2')).toHaveText('Nothing made yet')
    await expect(creations.locator('.creations-bar, .creations-chips')).toHaveCount(0)
    // Create's menu names each kind by its noun, with its few words; kinds of one group have no name over them.
    const create = creations.getByRole('button', { name: 'Create', exact: true }), kinds = creations.locator('#creations-new')
    await create.click()
    await expect(kinds.locator('b')).toHaveText(['Document', 'Collection'])
    await expect(kinds.locator('small')).toHaveText(['Pages to write and lay out', 'Lists in rows and columns'])
    await expect(kinds.locator('p')).toHaveCount(0)
    /** The project's creations of a kind, by name, as Documents and Tables keep them. @param {string} id */
    const names = (id) => page.evaluate(async (cap) => (await (await import(`/caps/${cap}/${cap}.js`)).kept()).map((one) => one.name), id)
    // Open beside the task, but nothing written until the user writes.
    await kinds.getByRole('button', { name: 'Document' }).click()
    await expect(page.locator('#doc')).toBeFocused()
    await page.waitForTimeout(500)
    expect(await names('documents')).toEqual([])
    await expect(creations.locator('.creation')).toHaveCount(0)
    await page.keyboard.type('Budget')
    await expect(page.locator('#doc h1')).toHaveText('Budget')
    await expect.poll(() => names('documents')).toEqual(['Budget'])
    await expect(creations.getByRole('button', { name: 'Budget' })).toBeVisible()
    // One: the page has its bar, with Create alone, as one creation has no order yet.
    await expect(creations.locator('.creations-empty')).toHaveCount(0)
    await expect(creations.locator('.creations-order')).toHaveCount(0)

    // Create, in the bar now, makes one too.
    await create.click()
    await kinds.getByRole('button', { name: 'Collection' }).click()
    // A new collection asks what to keep track of (caps/begin): an empty one, here.
    await page.locator('dialog.begin [data-start="empty"]').click()
    const name = page.locator('app-preview .pane-name')
    await expect(name).toBeFocused()
    await page.waitForTimeout(500)
    expect(await names('tables')).toEqual([])
    await page.keyboard.type('Trips')
    await page.keyboard.press('Tab')
    await expect.poll(() => names('tables')).toEqual(['Trips'])
    await expect(creations.locator('.creation')).toHaveCount(2)
    // Two can be ordered, and shown by kind, a chip for each kind that holds some, with its count, but there is nothing to find yet:
    // Sort is beside Create, at the bar's end.
    const sort = creations.getByRole('button', { name: 'Sort by: Last changed' })
    await expect(sort).toBeVisible()
    const [by, make] = await Promise.all([sort.boundingBox(), create.boundingBox()])
    expect((make?.x ?? 0) - (by?.x ?? 0) - (by?.width ?? 0)).toBeLessThan(16)
    await expect(creations.locator('.creations-chips button')).toHaveText(['All 2', 'Docs 1', 'Collections 1'])
    await expect(creations.locator('.creations-find')).toHaveCount(0)
  })

  test('where the page is narrow, a file beside it, the kinds fold into Show\'s menu beside Sort\'s, the search and Create share the bar\'s first line until it is narrower still, and Create\'s groups go one under the other', async ({ page }) => {
    await begin(page)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.evaluate(async (all) => {
      const [{ app }, { ulid }, { unlock }] = await Promise.all([import('/ui/state.js'), import('/core/ulid.js'), import('/ui/caps.js')])
      for (const name of all) {
        const at = new Date().toISOString()
        await app.fs.write(`${app.projectDir}/documents/${ulid()}-${name.toLowerCase()}.md`, `---\nformat: 1\nauthor: user\ncreated: ${at}\nchanged: ${at}\n---\n# ${name}\n`)
      }
      for (const id of ['documents', 'tables', 'skills', 'pictures']) await unlock(id)
      await (await import('/caps/tables/tables.js')).blank()
    }, ['Budget', 'Menu', 'Letter', 'Notes', 'Minutes of the meeting of parents and teachers'])
    const tasks = await openTasks(page)
    await tasks.getByRole('button', { name: 'Creations', exact: true }).click()
    const creations = page.locator('app-creations'), chips = creations.locator('.creations-chips'), show = creations.locator('.creations-kinds')
    const find = creations.locator('.creations-find'), create = creations.getByRole('button', { name: 'Create', exact: true }), heads = creations.locator('#creations-new p')
    /** How far apart two boxes' middles are, down the page. @param {import('@playwright/test').Locator} a @param {import('@playwright/test').Locator} b */
    const apart = async (a, b) => { const [one, two] = await Promise.all([a.boundingBox(), b.boundingBox()]); return Math.round((two?.y ?? 0) + (two?.height ?? 0) / 2 - (one?.y ?? 0) - (one?.height ?? 0) / 2) }
    // A window of 1,280 px, the drawer open: a chip for each kind that holds some, no Show, and Create's groups side by side, each under its name.
    await expect(chips.getByRole('button')).toHaveText(['All 6', 'Docs 5', 'Collections 1'])
    await expect(show).toBeHidden()
    // A long name takes a second line rather than being cut after a few letters, and no more than two.
    const lines = async (/** @type {string} */ name) => Math.round(await creations.locator('.creation-open', { hasText: name }).locator('span').evaluate((words) => words.getBoundingClientRect().height / parseFloat(getComputedStyle(words).lineHeight)))
    expect([await lines('Budget'), await lines('Minutes of the meeting')]).toEqual([1, 2])
    await create.click()
    await expect(heads.nth(0)).toHaveText('Write and plan')
    await expect(heads.nth(1)).toHaveText('Pictures and sound')
    expect(await apart(heads.nth(0), heads.nth(1))).toBe(0)
    await page.keyboard.press('Escape')
    // A document beside the page, in a window of 1,500 px: the page, not the window, is what is narrow, about 400 px. Show,
    // named by what it shows, takes the chips' place, on the bar's second line with Sort, under the search and Create.
    await creations.locator('.creation-open', { hasText: 'Budget' }).click()
    await expect(page.locator('#doc h1')).toHaveText('Budget')
    await page.setViewportSize({ width: 1500, height: 720 })
    await expect(chips).toBeHidden()
    await expect(show).toHaveAttribute('aria-label', 'Show: All')
    await expect(show).toHaveText('All')
    expect(Math.abs(await apart(find, create))).toBeLessThan(3)
    expect(await apart(find, show)).toBeGreaterThan(20)
    expect(Math.abs(await apart(show, creations.locator('.creations-order')))).toBeLessThan(3)
    // Create's groups, one under the other there.
    await create.click()
    expect(await apart(heads.nth(0), heads.nth(1))).toBeGreaterThan(40)
    await page.keyboard.press('Escape')
    // Show's menu picks a kind, as a chip does, and is marked while one is picked.
    await show.click()
    await expect(creations.locator('#creations-kinds [role="menuitemradio"]')).toHaveText(['All 6', 'Docs 5', 'Collections 1'])
    await creations.locator('#creations-kinds').getByRole('menuitemradio', { name: 'Collections 1' }).click()
    await expect(show).toHaveAttribute('aria-label', 'Show: Collections')
    await expect(show).toHaveClass(/is-on/)
    await expect(creations.locator('.creation')).toHaveCount(1)
    // The window at 1,280 px again, the page 320 px: the search has the bar's first line, its words whole, and Create comes after it.
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect.poll(() => apart(find, creations.locator('.creations-bar .primary'))).toBeGreaterThan(20)
    // The file closed, the page is wide again: the chips, the one picked pressed.
    await page.locator('app-preview').getByRole('button', { name: 'Close' }).click()
    await expect(show).toBeHidden()
    await expect(chips.getByRole('button', { name: 'Collections 1' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('Creations are found by their words and kind, pinned first, renamed in place with their title line, duplicated, and deleted with five seconds to undo, from each card\'s menu', { tag: '@chromium' }, async ({ page, browserName }) => {
    await begin(page)
    await connectFakeBrain(page)
    const tasks = await openTasks(page)
    const place = tasks.getByRole('button', { name: 'Creations', exact: true })
    await page.evaluate(async (all) => {
      const [{ app }, { ulid }, { unlock }] = await Promise.all([import('/ui/state.js'), import('/core/ulid.js'), import('/ui/caps.js')])
      for (const [i, name] of all.entries()) {
        const at = new Date(Date.now() - (all.length - i) * 1000).toISOString()
        await app.fs.write(`${app.projectDir}/documents/${ulid()}-${name.toLowerCase()}.md`, `---\nformat: 1\nauthor: user\ncreated: ${at}\nchanged: ${at}\n---\n# ${name}\n\nAbout the ${name.toLowerCase()}.\n`)
      }
      await unlock('documents')
      await unlock('tables')
      // Skills too, whose slides and scores the project holds none of yet.
      await unlock('skills')
      await (await import('/caps/tables/tables.js')).blank()
    }, ['Budget', 'Menu', 'Letter'])
    /** The project's documents, by name and by what their file says. */
    const files = () => page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      return Object.fromEntries(await Promise.all((await (await import('/caps/documents/documents.js')).kept()).map(async ({ name, path }) => [name, await app.fs.read(`${app.projectDir}/${path}`)])))
    })
    await place.click()
    const creations = page.locator('app-creations'), cards = creations.locator('.creation'), names = cards.locator('.creation-open')
    await expect(names).toHaveText(['New collection', 'Letter', 'Menu', 'Budget'])
    await expect(creations.locator('.creations-group')).toHaveCount(0)

    // By kind, from the chips over the cards, one for each kind that holds some, with its count, the one picked pressed; four
    // have nothing to find among them, the search coming with a fifth.
    const chips = creations.locator('.creations-chips'), kind = (/** @type {string} */ name) => chips.getByRole('button', { name })
    await expect(chips).toHaveAttribute('aria-label', 'Show: All')
    await expect(chips.getByRole('button')).toHaveText(['All 4', 'Docs 3', 'Collections 1'])
    await expect(kind('All 4')).toHaveAttribute('aria-pressed', 'true')
    await kind('Collections 1').click()
    await expect(chips).toHaveAttribute('aria-label', 'Show: Collections')
    await expect(kind('Collections 1')).toHaveAttribute('aria-pressed', 'true')
    await expect(names).toHaveText(['New collection'])
    await expect(page).toHaveURL(/#\/\?creations=tables$/)
    // One kind shown, Create names it and makes one at once, with no menu.
    await expect(creations.locator('.creations-bar .primary')).toHaveText('Collection')
    await expect(creations.locator('#creations-new')).toHaveCount(0)
    // A kind that holds none, as an address may ask for: the page says so, and Create is that kind's.
    await page.evaluate(async () => { (await import('/ui/creations.js')).kind.value = 'music' })
    await expect(creations.locator('.creations-none')).toHaveText('Nothing made yet')
    await expect(kind('Music 0')).toHaveAttribute('aria-pressed', 'true')
    await expect(creations.locator('.creations-bar .primary')).toHaveText('Score')
    await kind('All 4').click()
    await expect(chips.getByRole('button')).toHaveText(['All 4', 'Docs 3', 'Collections 1'])
    // All of them, Create has its menu: every kind that can be made, those with none yet too, in their groups, each under its name.
    await creations.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(creations.locator('#creations-new b')).toHaveText(['Document', 'Collection', 'Slides', 'Score'])
    await expect(creations.locator('#creations-new p')).toHaveText(['Write and plan', 'Pictures and sound'])
    await page.keyboard.press('Escape')
    await expect(creations.locator('.creations-find')).toHaveCount(0)

    // Pinned: first in the one grid, with its pin, in its file, and in the drawer's Pinned with its kind's glyph, opening beside the task (D605).
    const menu = async (/** @type {string} */ name) => {
      await cards.filter({ hasText: name }).click({ button: 'right' })
      return creations.locator('.task-menu:popover-open')
    }
    await (await menu('Menu')).getByRole('button', { name: 'Pin' }).click()
    await expect(names).toHaveText(['Menu', 'New collection', 'Letter', 'Budget'])
    await expect(cards.first().getByRole('img', { name: 'Pinned' })).toBeVisible()
    await expect(cards.getByRole('img', { name: 'Pinned' })).toHaveCount(1)
    await expect(creations.locator('.creations-group')).toHaveCount(0)
    await expect.poll(async () => (await files()).Menu).toContain('pinned: true')
    const pinned = tasks.locator('.history-list li:not([aria-hidden])', { hasText: 'Menu' })
    await expect(tasks.locator('.sidebar-heading')).toHaveText(['Pinned', 'Tasks'])
    expect(await pinned.locator('.history-item .icon').innerHTML()).toBe(await cards.filter({ hasText: 'Menu' }).locator('.creation-open .icon').innerHTML())
    await pinned.locator('.history-item').click()
    await expect(page.locator('#doc h1')).toHaveText('Menu')

    // Renamed in place: Enter keeps it, its title line too, even open beside the task; Escape doesn't.
    await cards.filter({ hasText: 'Budget' }).locator('.creation-open').click()
    await expect(page.locator('#doc h1')).toHaveText('Budget')
    await (await menu('Budget')).getByRole('button', { name: 'Rename' }).click()
    const box = creations.locator('.creation-rename')
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('Budget')
    await page.keyboard.type('Budget 2027')
    await page.keyboard.press('Enter')
    await expect(names.filter({ hasText: 'Budget 2027' })).toBeFocused()
    await expect(page.locator('#doc h1')).toHaveText('Budget 2027')
    await expect.poll(async () => (await files())['Budget 2027']).toContain('# Budget 2027\n')
    await (await menu('Letter')).getByRole('button', { name: 'Rename' }).click()
    await page.keyboard.type('Note')
    await page.keyboard.press('Escape')
    await expect(names.filter({ hasText: 'Letter' })).toHaveCount(1)

    // Duplicated: the copy first after those pinned, its name selected for one of its own, its title line with it.
    await (await menu('Letter')).getByRole('button', { name: 'Duplicate' }).click()
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('Letter (copy)')
    await page.keyboard.type('Letter to Anna')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await files())['Letter to Anna']).toContain('# Letter to Anna\n\nAbout the letter.')
    await expect(names).toHaveText(['Menu', 'Letter to Anna', 'Budget 2027', 'New collection', 'Letter'])

    // Five: found by their words, case aside, in a field always there, as wide as the bar leaves it; nothing found says so and clears.
    const find = creations.getByRole('searchbox', { name: 'Find a creation' })
    expect((await creations.locator('.creations-find').boundingBox())?.width).toBeGreaterThan(120)
    // Where colours are forced, which draw no shadow, it keeps a line round it (WebKit forces none).
    if (browserName === 'chromium') {
      await page.emulateMedia({ forcedColors: 'active' })
      expect(await creations.locator('.creations-find').evaluate((box) => { const { outlineStyle, outlineColor } = getComputedStyle(box); return [outlineStyle, outlineColor !== 'rgba(0, 0, 0, 0)'] })).toEqual(['solid', true])
      await page.emulateMedia({ forcedColors: 'none' })
    }
    await find.fill('ABOUT THE MENU')
    await expect(names).toHaveText(['Menu'])
    await expect(page).toHaveURL(/#\/\?creations=all\/changed\/ABOUT%20THE%20MENU(&|$)/)
    // The counts are of those found, each kind keeping its place, and the card marks each word, as Search marks them: in its
    // name, and, as its name lacks some, in a passage of its words.
    await expect(chips.locator('button')).toHaveText(['All 1', 'Docs 1', 'Collections 0'])
    await expect(cards.locator('.creation-open mark')).toHaveText(['Menu'])
    await expect(cards.locator('.creation-found mark')).toHaveText(['About', 'the', 'menu'])
    // Every word, in any order, as Search finds them: all of them in its name, it shows no passage.
    await find.fill('anna letter')
    await expect(names).toHaveText(['Letter to Anna'])
    await expect(cards.locator('.creation-open mark')).toHaveText(['Letter', 'Anna'])
    await expect(cards.locator('.creation-found')).toHaveCount(0)
    await find.fill('letter')
    await expect(cards.locator('.creation-open mark')).toHaveText(['Letter', 'Letter'])
    await expect(chips.locator('button')).toHaveText(['All 2', 'Docs 2', 'Collections 0'])
    // One kind shown that holds none of those found: the page says which, beside All's count, which shows them, the words kept;
    // pressed from the keyboard, it leaves it on the first of them.
    await page.evaluate(async () => { (await import('/ui/creations.js')).kind.value = 'tables' })
    await expect(creations.locator('.creations-none')).toContainText('Show: Collections')
    await creations.locator('.creations-none').getByRole('button', { name: 'All 2' }).press('Enter')
    await expect(names).toHaveText(['Letter to Anna', 'Letter'])
    await expect(names.first()).toBeFocused()
    await expect(page).toHaveURL(/#\/\?creations=all\/changed\/letter(&|$)/)
    // Words that nothing has, kept apart from the sentence that says so, as a tag's # needs where words run from the right;
    // Clear, from the keyboard, leaves it in the search.
    await find.fill('passport')
    await expect(creations.locator('.creations-none')).toContainText('No creation matches “⁨passport⁩”.')
    await creations.getByRole('button', { name: 'Clear' }).press('Enter')
    await expect(names).toHaveCount(5)
    await expect(find).toBeFocused()
    await expect(page).toHaveURL(/#\/\?creations(&|$)/)

    // Deleted: off the page at once, back with Undo; deleted again, gone from the project five seconds later.
    await (await menu('Letter to Anna')).getByRole('button', { name: 'Delete' }).click()
    await expect(names).toHaveCount(4)
    await expect(page.locator('.toast')).toContainText('“Letter to Anna” deleted.')
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
    await expect(names).toHaveCount(5)
    await (await menu('Letter to Anna')).getByRole('button', { name: 'Delete' }).click()
    await expect(names).toHaveCount(4)
    // Its toast says how long Undo lasts.
    await expect(page.locator('.toast')).toContainText('You can undo it for 5 seconds.')
    expect(Object.keys(await files())).toContain('Letter to Anna')
    await expect.poll(async () => Object.keys(await files()), { timeout: 8000 }).not.toContain('Letter to Anna')
    await expect(creations.locator('.creations-find')).toHaveCount(0)

    // By name, in the language's order, those pinned still first; a kind picked, Create is that kind's own.
    await creations.getByRole('button', { name: 'Sort by: Last changed' }).click()
    await creations.getByRole('menuitemradio', { name: 'Name' }).click()
    await expect(names).toHaveText(['Menu', 'Budget 2027', 'Letter', 'New collection'])
    // A document is beside the page, which is narrow: the kinds are in Show's menu there.
    await creations.locator('.creations-kinds').click()
    await creations.locator('#creations-kinds').getByRole('menuitemradio', { name: 'Docs 3' }).click()
    await expect(chips).toHaveAttribute('aria-label', 'Show: Docs')
    await expect(creations.locator('.creations-bar .primary')).toHaveText('Document')

    // In the address as the page shows them (D220), and only there: opened again from the drawer after a task, the page is as it
    // first shows; Back to it shows it as it was, and so does a reload.
    await expect(page).toHaveURL(/#\/\?creations=documents\/name(&|$)/)
    await names.filter({ hasText: 'Letter' }).click()
    await ask(page, 'Make it shorter')
    await answered(page)
    await place.click()
    await expect(page).toHaveURL(/[?&]creations(&|$)/)
    await expect(chips).toHaveAttribute('aria-label', 'Show: All')
    await expect(creations.getByRole('button', { name: 'Sort by: Last changed' })).toBeVisible()
    await page.goBack()
    await expect(creations).toHaveCount(0)
    await page.goBack()
    await expect(page).toHaveURL(/[?&]creations=documents\/name(&|$)/)
    await expect(chips).toHaveAttribute('aria-label', 'Show: Docs')
    await expect(creations.getByRole('button', { name: 'Sort by: Name' })).toBeVisible()
    await expect(names).toHaveText(['Menu', 'Budget 2027', 'Letter'])
    if (!(await page.evaluate(async () => (await import('/ui/state.js')).app.ephemeral.value))) {
      await page.reload()
      await expect(chips).toHaveAttribute('aria-label', 'Show: Docs')
      await expect(names).toHaveText(['Menu', 'Budget 2027', 'Letter'])
    }

    // Unpinned from its menu in the drawer: gone from Pinned, and from the page's (D605).
    const drawer = await openTasks(page)
    const row = drawer.locator('.history-list li:not([aria-hidden])', { hasText: 'Menu' })
    await row.hover()
    await row.getByRole('button', { name: 'More options' }).click()
    await row.getByRole('button', { name: 'Unpin' }).click()
    await expect(drawer.locator('.sidebar-heading')).toHaveText(['Tasks'])
    await expect(cards.getByRole('img', { name: 'Pinned' })).toHaveCount(0)
    await expect(names).toHaveText(['Budget 2027', 'Letter', 'Menu'])
  })

  test('hundreds of creations: each group draws only the cards in view, as long as all of them, the far ones drawn as they are scrolled to, and a copy of the last one\'s name box takes the keyboard at the top (D627)', async ({ page }) => {
    await begin(page)
    const tasks = await openTasks(page)
    await page.evaluate(async () => {
      const [{ app }, { ulid }, { unlock }] = await Promise.all([import('/ui/state.js'), import('/core/ulid.js'), import('/ui/caps.js')])
      await Promise.all(Array.from({ length: 400 }, (_, i) => {
        const at = new Date(Date.now() - i * 7 * 36e5).toISOString()
        return app.fs.write(`${app.projectDir}/documents/${ulid()}-note-${i}.md`, `---\nformat: 1\nname: Note ${i}\nauthor: user\ncreated: ${at}\nchanged: ${at}\n---\n# Note ${i}\n`)
      }))
      await unlock('documents')
    })
    await tasks.getByRole('button', { name: 'Creations', exact: true }).click()
    const creations = page.locator('app-creations'), cards = creations.locator('.creation'), names = cards.locator('.creation-open span')
    await expect(names.first()).toHaveText('Note 0')
    // This month's first, under no name, then each earlier month's under its own, the name alone, which a count beside it
    // would make a day; only the cards in view and a screen either side are drawn, each saying its place in its group.
    const heads = creations.locator('.creations-group'), months = await heads.allTextContents()
    expect(months.length).toBeGreaterThan(2)
    for (const month of months) expect(month).toMatch(/^\p{L}+( \d{4})?$/u)
    expect(Number(await cards.first().getAttribute('aria-setsize'))).toBeLessThan(400)
    await expect(cards.first()).toHaveAttribute('aria-posinset', '1')
    expect(await page.evaluate(async () => (await import('/ui/creations.js')).all.value.length)).toBe(400)
    // Found by words, they stay together, however far apart they were made: one grid, under no month's name.
    await creations.getByRole('searchbox').fill('Note 39')
    await expect(cards).toHaveCount(14)
    await expect(heads).toHaveCount(0)
    await expect(creations.locator('.creations-cards')).toHaveCount(1)
    // As long as all of them from the first frame: the words taken out, the page scrolled to its end before the next (WebKit keeps
    // no scroll anchor, so a group above growing then would leave it in their middle), the oldest, its preview drawn.
    await creations.getByRole('searchbox').evaluate(async (input) => {
      ;(/** @type {HTMLInputElement} */ (input)).value = ''
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await null
      scrollTo(0, document.documentElement.scrollHeight)
    })
    await expect(heads).toHaveCount(months.length)
    expect(await cards.count()).toBeLessThan(120)
    const oldest = cards.filter({ hasText: 'Note 399' })
    await expect(oldest).toBeInViewport()
    await expect(oldest.locator('.creation-preview')).toContainText('Note 399')
    await expect(names.filter({ hasText: /^Note 0$/ })).toHaveCount(0)
    // Its copy goes first, drawn there at once, its name in a box that takes the keyboard.
    await oldest.getByRole('button', { name: 'More options' }).click()
    await page.locator('#creation-menu').getByRole('button', { name: 'Duplicate' }).click()
    const box = creations.locator('.creation-rename')
    await expect(box).toBeFocused()
    await expect(box).toHaveValue(/Note 399/)
    await expect(box).toBeInViewport()
  })
})

test.describe('Japanese input', () => {
  test('a composition through an IME, committed, and Enter that confirms it', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright drives no IME in WebKit: its keyboard sends text, never a composition (to check by hand in Safari)')
    const { doc } = await start(page, { lang: 'ja', markdown: '日本語のメモ\n\nEnglish line.\n' })
    await page.evaluate(() => {
      const seen = /** @type {string[]} */ ((/** @type {any} */ (globalThis).seen = []))
      for (const type of ['compositionstart', 'compositionupdate', 'compositionend']) document.getElementById('doc')?.addEventListener(type, (event) => seen.push(`${type}:${/** @type {CompositionEvent} */ (event).data}`))
    })
    await caretAt(page, 'メモ', 2)
    const cdp = await page.context().newCDPSession(page)
    for (const text of ['か', 'かい', 'かいぎ']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await cdp.send('Input.imeSetComposition', { text: '会議', selectionStart: 2, selectionEnd: 2 })
    // Enter confirms the conversion: a keydown during the composition (keyCode 229), never a new paragraph.
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229 })
    await cdp.send('Input.insertText', { text: '会議' })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await expect(doc.locator('p').first()).toHaveText('日本語のメモ会議')
    await expect(doc.locator('p')).toHaveCount(2)
    const events = await page.evaluate(() => /** @type {any} */ (globalThis).seen)
    expect(events[0]).toBe('compositionstart:')
    expect(events.at(-1)).toBe('compositionend:会議')
    // In bold: what is composed takes the mark the caret has. A pause first, as a person makes between two words.
    await page.waitForTimeout(600)
    await page.keyboard.press('ControlOrMeta+b')
    await cdp.send('Input.imeSetComposition', { text: 'です', selectionStart: 2, selectionEnd: 2 })
    await cdp.send('Input.insertText', { text: 'です' })
    await expect.poll(() => markdownOf(page)).toBe('日本語のメモ会議**です**\n\nEnglish line.\n')
    // One ⌘Z takes back what was composed in one go.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => markdownOf(page)).toBe('日本語のメモ会議\n\nEnglish line.\n')
    await cdp.detach()
  })
})

test.describe('Arabic and English', () => {
  const MIXED = 'مرحبا بالعالم، هذا Jean يكتب 2026 تقريرا.\n\nHello world, then مرحبا in the middle.\n'

  test('each paragraph takes its own direction, and the caret moves as the text reads', async ({ page }) => {
    const { doc } = await start(page, { lang: 'ar', markdown: MIXED })
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl')
    expect(await doc.locator('p').evaluateAll((ps) => ps.map((p) => getComputedStyle(p).direction))).toEqual(['rtl', 'ltr'])
    // At the start of the Arabic paragraph, ArrowLeft goes forward into it, as it reads.
    await caretAt(page, 'مرحبا')
    const begin = (await selection(page)).from
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
    expect((await selection(page)).from).toBe(begin + 3)
    await page.keyboard.press('ArrowRight')
    expect((await selection(page)).from).toBe(begin + 2)
    // In the English paragraph, ArrowRight goes forward.
    await caretAt(page, 'Hello')
    const english = (await selection(page)).from
    await page.keyboard.press('ArrowRight')
    expect((await selection(page)).from).toBe(english + 1)
    // Typing both, and a word selected with Shift+arrows made bold.
    await caretAt(page, 'middle.', 7)
    await page.keyboard.insertText(' نص عربي and English')
    await caretAt(page, 'Jean')
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight')
    const { from, to } = await selection(page)
    const chosen = await page.evaluate(([a, b]) => /** @type {any} */ (globalThis).editor.view.state.doc.textBetween(a, b), [from, to])
    await page.keyboard.press('ControlOrMeta+b')
    const text = await markdownOf(page)
    expect(text).toContain(`**${chosen.trim()}**`)
    expect(text).toContain('Hello world, then مرحبا in the middle. نص عربي and English\n')
  })

  test('a list or a quote takes its first letter\'s direction, its bullets and boxes on that side', async ({ page }) => {
    const { doc } = await start(page, { lang: 'ar', markdown: '- أول\n- [ ] مهمة\n\n> اقتباس\n\n- First\n- Second\n' })
    const sides = await doc.locator(':scope > .drawn > :is(ul, blockquote)').evaluateAll((all) => all.map((box) => getComputedStyle(box).direction))
    expect(sides).toEqual(['rtl', 'rtl', 'ltr'])
    // The task's box is at the line's start, on the right.
    const [item, box] = await Promise.all([doc.locator('li[data-checked]').boundingBox(), doc.locator('li[data-checked] input').boundingBox()])
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeGreaterThan((item?.x ?? 0) + (item?.width ?? 0) - 40)
  })

  test('a new line reads as the document does, right to left, until its first letter', async ({ page }) => {
    const { doc } = await start(page, { lang: 'ar', markdown: MIXED })
    await caretAt(page, 'تقريرا.', 7)
    await page.keyboard.press('Enter')
    await expect(doc.locator('p').nth(1)).toHaveAttribute('dir', 'rtl')
    await page.keyboard.insertText('Hello')
    await expect(doc.locator('p').nth(1)).toHaveAttribute('dir', 'ltr')
    await expect.poll(() => doc.locator('p').nth(1).evaluate((p) => getComputedStyle(p).direction)).toBe('ltr')
  })
})

test.describe('the slash menu', () => {
  /** @param {import('@playwright/test').Page} page */
  const pointed = (page) => page.evaluate(() => document.getElementById('doc')?.getAttribute('aria-activedescendant') ?? null)

  test('"/" at a line\'s start offers what the line can become, narrowed as one types', async ({ page }) => {
    await start(page, { markdown: 'First.\n' })
    const menu = page.getByRole('listbox', { name: 'Turn into' })
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('option')).toHaveCount(31)
    await expect(menu.getByRole('option', { name: 'Ask Jean' })).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.type('hea')
    await expect(menu.getByRole('option')).toHaveCount(3)
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('option', { name: 'Heading 2' })).toHaveAttribute('aria-selected', 'true')
    expect(await pointed(page)).toBe('slash-1')
    await expect(page.locator('.document [role="status"]')).toHaveText('Heading 2, 2 of 3')
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    expect(await pointed(page)).toBeNull()
    await page.keyboard.type('Plan')
    expect(await markdownOf(page)).toBe('First.\n\n## Plan\n')
  })

  test('the empty line the caret is on says what "/" adds, while the document has the keyboard, never in a list', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n\n- one\n' })
    const hint = (/** @type {import('@playwright/test').Locator} */ line) => line.evaluate((p) => getComputedStyle(p, '::before').content)
    await caretAt(page, 'First.', 6)
    await expect.poll(() => hint(doc.locator('p').first())).toBe('none')
    await page.keyboard.press('Enter')
    const line = page.locator('#doc > p').nth(1)
    await expect.poll(() => hint(line)).toBe('"Type / to add a list, a table, a chart…"')
    // On one line, inside the line's own width.
    expect(await line.evaluate((p) => [getComputedStyle(p, '::before').whiteSpace, getComputedStyle(p, '::before').textOverflow])).toEqual(['nowrap', 'ellipsis'])
    await page.keyboard.type('/')
    await expect.poll(() => hint(line)).toBe('none')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await expect.poll(() => hint(line)).not.toBe('none')
    // Gone with the keyboard, and from a list's new item.
    await doc.evaluate((element) => element.blur())
    await expect.poll(() => hint(line)).toBe('none')
    await caretAt(page, 'one', 3)
    await page.keyboard.press('Enter')
    await expect.poll(() => hint(doc.locator('li p').nth(1))).toBe('none')
    expect(await doc.locator('[data-placeholder]:not(h1)').count()).toBe(0)
  })

  test('it offers what an answer draws: a formula and what visual answers draw, and a score once a skill of the room writes them, but no ECharts chart', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n' })
    const menu = page.getByRole('listbox', { name: 'Turn into' })
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    for (const name of ['Formula', 'Page', 'Bar chart', 'Line chart', 'Area chart', 'Pie chart', 'Horizontal bar chart', 'Flowchart', 'Mind map', 'Sequence diagram', 'Map', 'Timeline', 'Key figures']) await expect(menu.getByRole('option', { name, exact: true })).toBeVisible()
    await expect(menu.getByRole('option', { name: 'Chart', exact: true })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    expect(await problems(page)).toEqual([])
    // A skill that writes scores: the menu offers one, drawn at once, the caret on the line after it. One that writes ECharts' charts adds
    // nothing: the page's charts are the same ones.
    await page.evaluate(async () => { (await import('/ui/markdown.js')).declared.value = new Set(['echarts', 'abc']) })
    await page.keyboard.type('/')
    await expect(menu.getByRole('option')).toHaveCount(32)
    await expect(menu.getByRole('option', { name: 'Chart', exact: true })).toHaveCount(0)
    // (abcjs adds a style element of its own, which Jean's policy refuses, in an answer too: the score is drawn all the same.)
    await page.keyboard.type('music')
    await page.keyboard.press('Enter')
    await expect(doc.locator('.drawn-form app-score svg').first()).toBeVisible()
    await page.keyboard.type('After.')
    expect(await markdownOf(page)).toMatch(/^First\.\n\n```abc\nX:1\n[\s\S]*\n```\n\nAfter\.\n$/)
  })

  test('what visual answers draw, in any room: each drawn at once as an answer draws it, written as visual answers write it', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n' })
    const menu = page.getByRole('listbox', { name: 'Turn into' })
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    /** @param {string} typed @param {string} name */
    const add = async (typed, name) => {
      await page.keyboard.type('/')
      await page.keyboard.type(typed)
      await expect(menu.getByRole('option', { name, exact: true })).toHaveAttribute('aria-selected', 'true')
      await page.keyboard.press('Enter')
    }
    await add('bar', 'Bar chart')
    // A page's chart, drawn by Charts, in one box: the page's, not one of its own inside it.
    const chart = doc.locator('.drawn.is-drawn .drawn-form app-parts app-chart')
    await expect(chart.locator(':is(canvas, svg)').first()).toBeVisible()
    await expect(chart).toHaveCSS('border-top-width', '0px')
    await add('mind', 'Mind map')
    await expect(doc.locator('.drawn.is-drawn .drawn-form .diagram img')).toBeVisible()
    await add('key', 'Key figures')
    await expect(doc.locator('.drawn.is-drawn .drawn-form ul.figures li')).toHaveCount(3)
    await add('time', 'Timeline')
    await expect(doc.locator('.drawn.is-drawn .drawn-form ol.timeline li')).toHaveCount(3)
    await page.keyboard.type('After.')
    expect(await markdownOf(page)).toBe('First.\n\n```html\n<app-chart kind="bar">\nA | B | C | D\n1: 3, 5, 2, 6\n</app-chart>\n```\n\n```mermaid\nmindmap\n  root((A))\n    B\n    C\n    D\n```\n\n'
      + '- **3** A\n- **85%** B\n- **12** C\n\n* **09:00** A\n* **10:30** B\n* **12:00** C\n\nAfter.\n')
    // Each is added below a block from its menu, none is what a block is turned into.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+F10')
    const blockMenu = page.getByRole('menu', { name: 'Block options' })
    await expect(blockMenu.getByRole('group', { name: 'Add below' }).getByRole('menuitem', { name: 'Pie chart' })).toBeVisible()
    await expect(blockMenu.getByRole('group', { name: 'Turn into' }).getByRole('menuitem', { name: /chart|map|Timeline|Key figures/i })).toHaveCount(0)
    await page.keyboard.press('Escape')
    expect(await problems(page)).toEqual([])
  })

  test('a table of contents: its headings as they are, each under the one above it, drawn again as they change; a click goes to one; `[TOC]` in the file, their list for Word, a copy or a share', async ({ page }) => {
    const md = '# Trip\n\nIntro.\n\n## Before\n\nPack.\n\n### Papers\n\nPassport.\n\n## Back\n\nHome.\n'
    const { doc } = await start(page, { markdown: md })
    const menu = page.getByRole('listbox', { name: 'Turn into' })
    await caretAt(page, 'Intro.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await page.keyboard.type('contents')
    await expect(menu.getByRole('option')).toHaveText([/Table of contents$/])
    await page.keyboard.press('Enter')
    const toc = doc.getByRole('navigation', { name: 'Table of contents' })
    await expect(toc.getByRole('button')).toHaveText(['Before', 'Papers', 'Back'])
    await expect(toc.locator('ul ul').getByRole('button')).toHaveText(['Papers'])
    // Its grip beside its first entry, not past its end, where a caret would be.
    const first = /** @type {{ x: number, y: number, height: number }} */ (await toc.getByRole('button').first().boundingBox())
    await page.mouse.move(first.x + 4, first.y + first.height / 2)
    await expect(page.locator('.block-handle')).toBeVisible()
    const grip = /** @type {{ y: number, height: number }} */ (await page.locator('.block-handle').boundingBox())
    expect(Math.abs(grip.y + grip.height / 2 - (first.y + first.height / 2))).toBeLessThan(4)
    expect(await markdownOf(page)).toBe(md.replace('Intro.\n', 'Intro.\n\n[TOC]\n'))
    // A heading changed, or a line made one: drawn again at once.
    await caretAt(page, 'Back', 4)
    await page.keyboard.type(' home')
    await caretAt(page, 'Pack.', 5)
    await page.keyboard.press('Enter')
    await page.keyboard.type('### Bags')
    await expect(toc.getByRole('button')).toHaveText(['Before', 'Bags', 'Papers', 'Back home'])
    // A click goes to the heading: the caret at its start, the document's keyboard.
    await toc.getByRole('button', { name: 'Papers' }).click()
    expect(await page.evaluate(() => { const { $from } = /** @type {any} */ (globalThis).editor.view.state.selection; return [$from.parent.textContent, $from.parentOffset] })).toEqual(['Papers', 0])
    await expect(doc).toBeFocused()
    // Where nothing draws it, it is their list.
    expect(await page.evaluate(() => /** @type {any} */ (globalThis).editor.markdown(true))).toMatch(/^# Trip\n\nIntro\.\n\n- Before\n  - Bags\n  - Papers\n- Back home\n\n## Before\n/)
    await expect.poll(() => saved(page)).toContain('Intro.\n\n[TOC]\n\n## Before')
    expect(await problems(page)).toEqual([])
  })

  test('a table of contents in Arabic sets itself apart on the right; in Japanese, one with no heading says where they go', async ({ page, browser }) => {
    const { doc } = await start(page, { lang: 'ar', markdown: '# رحلة\n\n[TOC]\n\n## قبل\n\nنص.\n' })
    const toc = doc.getByRole('navigation', { name: 'جدول المحتويات' })
    await expect(toc.getByRole('button')).toHaveText(['قبل'])
    expect(await toc.evaluate((nav) => [getComputedStyle(nav).borderRightWidth, getComputedStyle(nav).borderLeftWidth])).toEqual(['2px', '0px'])
    const other = await browser.newPage()
    const { doc: ja } = await start(other, { lang: 'ja', markdown: '# 旅\n\n[TOC]\n\n本文。\n' })
    await expect(ja.getByRole('navigation', { name: '目次' })).toHaveText('追加した見出しがここに表示されます。')
    await other.close()
  })

  test('Escape leaves the slash as text, and a slash inside a line opens nothing', async ({ page }) => {
    await start(page, { markdown: 'First.\n' })
    const menu = page.getByRole('listbox')
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await page.keyboard.type('usr/bin and/or')
    await expect(menu).toBeHidden()
    expect(await markdownOf(page)).toBe('First.\n\n/usr/bin and/or\n')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/zzz')
    await expect(menu).toContainText('No results')
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
  })

  test('"---" alone on a line is a divider, as in Markdown; Backspace makes it text again', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n' })
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('---')
    await expect(doc.locator('hr')).toHaveCount(1)
    await page.keyboard.type('Next')
    expect(await markdownOf(page)).toBe('First.\n\n---\n\nNext\n')
    // Typed at once after it, Backspace gives the dashes back; inside a line they stay dashes.
    await caretAt(page, 'Next', 4)
    await page.keyboard.press('Enter')
    await page.keyboard.type('***')
    await expect(doc.locator('hr')).toHaveCount(2)
    await page.keyboard.press('Backspace')
    await expect(doc.locator('hr')).toHaveCount(1)
    await page.keyboard.type(' and a-b---c')
    expect(await markdownOf(page)).toBe('First.\n\n---\n\nNext\n\n\\*\\*\\* and a-b---c\n')
  })

  test('2, 3 or 4 columns side by side, each holding its own blocks, written as Pandoc writes them and read back as they were, right to left in Arabic (D501)', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n' })
    const menu = page.getByRole('listbox')
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/col')
    await expect(menu.getByRole('option', { name: /^\d columns$/ })).toHaveCount(3)
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('3 col')
    await expect(menu.getByRole('option')).toHaveCount(1)
    await page.keyboard.press('Enter')
    const columns = doc.locator('.columns > .column')
    await expect(columns).toHaveCount(3)
    await page.keyboard.type('Left')
    await page.keyboard.press('Enter')
    await page.keyboard.type('- one')
    await columns.nth(1).click()
    await page.keyboard.type('Middle')
    // Nothing crosses from one column to the next: Backspace at a column's start, or Delete at its end, leaves them as they are.
    await caretAt(page, 'Middle', 0)
    await page.keyboard.press('Backspace')
    await caretAt(page, 'one', 3)
    await page.keyboard.press('Delete')
    await expect(columns).toHaveText(['Leftone', 'Middle', ''])
    // Side by side once Layouts' style sheet, which the editor loads, lays them out: the first, then the next after it in the document's direction.
    /** @param {1 | -1} dir */
    const besides = (dir) => Promise.all([columns.nth(0).boundingBox(), columns.nth(1).boundingBox()])
      .then(([one, two]) => Boolean(one && two && one.y === two.y && (dir > 0 ? two.x >= one.x + one.width : one.x >= two.x + two.width)))
    await expect.poll(() => besides(1)).toBe(true)
    expect(await markdownOf(page)).toBe('First.\n\n:::: columns\n::: column\nLeft\n\n- one\n:::\n\n::: column\nMiddle\n:::\n\n::: column\n:::\n::::\n')
    // Inside a column, "/" offers what a line can become, never another block of its own.
    await caretAt(page, 'Middle', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(menu.getByRole('option', { name: 'Heading 1' })).toBeVisible()
    await expect(menu.getByRole('option', { name: /columns|Divider|Table/ })).toHaveCount(0)

    // A file's columns, in Arabic: the first on the right, the file written back as it was.
    const arabic = ':::: columns\n::: column\nالأول\n:::\n\n::: column\nالثاني\n:::\n::::\n'
    await start(page, { lang: 'ar', markdown: arabic })
    await expect.poll(() => besides(-1)).toBe(true)
    expect(await markdownOf(page)).toBe(arabic)
  })

  test('"@" puts in who a line is for, the assistant first, or a day, today, tomorrow or one picked, drawn as the language writes it and changed with a press', async ({ page }) => {
    await start(page, { markdown: '- [ ] Call the bank\n' })
    const menu = page.getByRole('listbox', { name: 'People and dates' }), day = page.locator('#doc time.day')
    /** A day from today as a date cell holds it, and as the page writes it. @param {number} ahead @param {string} [iso] */
    const days = (ahead, iso) => page.evaluate(([n, given]) => { const d = new Date(); d.setDate(d.getDate() + n); const value = given ?? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return [value, new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(`${value}T00:00`))] }, /** @type {const} */ ([ahead, iso]))
    await caretAt(page, 'Call the bank', 13)
    await page.keyboard.type(' @')
    await expect(menu.getByRole('option')).toHaveText([/Jean$/, /Today$/, /Tomorrow$/, /Date$/])
    await page.keyboard.type('tom')
    await expect(menu.getByRole('option')).toHaveText([/Tomorrow$/])
    await page.keyboard.press('Enter')
    const [iso, said] = await days(1)
    await expect(day).toHaveText(said)
    await page.keyboard.type('for @jea')
    await page.keyboard.press('Enter')
    await page.keyboard.type('now')
    await expect.poll(() => markdownOf(page)).toBe(`- [ ] Call the bank ${iso} for @[Jean] now\n`)
    // Pressed, a day opens a field over it, its changes written at once; Enter closes it, the keyboard after the day.
    await day.click()
    const field = page.locator('.day-field')
    await expect(field).toBeFocused()
    await field.fill('2027-01-15')
    await page.keyboard.press('Enter')
    await expect(field).toHaveCount(0)
    await expect(day).toHaveText((await days(0, '2027-01-15'))[1])
    await expect.poll(() => markdownOf(page)).toBe('- [ ] Call the bank 2027-01-15 for @[Jean] now\n')
    // "@" in a word is no menu; the assistant's name asks it, in the box, to do what its line says and tick it.
    await caretAt(page, 'now', 3)
    await page.keyboard.type(' mail a@b')
    await expect(menu).toBeHidden()
    await page.locator('#doc .mention-ask').click()
    await expect(page.locator('#prompt')).toHaveValue('In “notes”, do this, then tick it if it is a task: Call the bank 2027-01-15 for now mail a@b')
    await expect(page.locator('#prompt')).toBeFocused()
    // Date puts in today and opens its field at once; Escape closes it, today kept.
    await caretAt(page, 'a@b', 3)
    await page.keyboard.type(' @dat')
    await page.keyboard.press('Enter')
    await expect(field).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(day.nth(1)).toHaveText((await days(0))[1])
    expect(await problems(page)).toEqual([])
  })

  for (const [lang, today] of /** @type {const} */ ([['ar', 'اليوم'], ['ja', '今日']])) {
    test(`"@" offers today in ${lang}, drawn as the language writes it`, async ({ page }) => {
      await start(page, { lang, markdown: 'Note\n' })
      await caretAt(page, 'Note', 4)
      await page.keyboard.type(' @')
      await page.getByRole('option', { name: today }).click()
      const written = await page.evaluate((code) => { const d = new Date(); return new Intl.DateTimeFormat(code, { dateStyle: 'medium' }).format(new Date(d.getFullYear(), d.getMonth(), d.getDate())) }, lang)
      await expect(page.locator('#doc time.day')).toHaveText(written)
    })
  }

  test('a table’s column or row is picked by its grip and changed from its menu, as a collection’s; ⌘⌥ and an arrow move it, Shift+F10 opens a menu for both', async ({ page }) => {
    await start(page, { markdown: '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n' })
    const grips = page.locator('#doc .grid-grip'), item = (/** @type {string} */ name) => page.getByRole('menuitem', { name, exact: true })
    await expect(grips).toHaveCount(0)
    await caretAt(page, '1', 1)
    await expect(page.locator('#doc .grid-grip.is-column')).toHaveCount(2)
    await expect(page.locator('#doc .grid-grip.is-row')).toHaveCount(3)
    // A column's grip: its menu puts one before or after it, moves it or deletes it; the first can't move to the start.
    await page.getByRole('button', { name: 'Column 2' }).click()
    await expect(page.getByRole('menu', { name: 'Column' })).toBeVisible()
    await expect(item('Move right')).toBeDisabled()
    await item('Move left').click()
    await expect.poll(() => markdownOf(page)).toBe('| B | A |\n| --- | --- |\n| 2 | 1 |\n| 4 | 3 |\n')
    await page.getByRole('button', { name: 'Column 1' }).click()
    await item('Insert right').click()
    await page.getByRole('button', { name: 'Column 3' }).click()
    await item('Delete column').click()
    await expect.poll(() => markdownOf(page)).toBe('| B |  |\n| --- | --- |\n| 2 |  |\n| 4 |  |\n')
    // A row's grip, the same for rows, the keyboard going through its menu.
    await page.getByRole('button', { name: 'Row 3' }).click()
    await expect(page.getByRole('menu', { name: 'Row' })).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(item('Move up')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => markdownOf(page)).toBe('| B |  |\n| --- | --- |\n| 4 |  |\n| 2 |  |\n')
    // ⌘⌥ and an arrow move the row the caret is in; Shift+F10 opens the menu for its row and its column, Escape closing it.
    await caretAt(page, '4', 1)
    await page.keyboard.press('ControlOrMeta+Alt+ArrowDown')
    await expect.poll(() => markdownOf(page)).toBe('| B |  |\n| --- | --- |\n| 2 |  |\n| 4 |  |\n')
    await page.keyboard.press('Shift+F10')
    const both = page.getByRole('menu', { name: 'Rows and columns' })
    await expect(both.getByRole('menuitem')).toHaveCount(10)
    await page.keyboard.press('Escape')
    await expect(both).toBeHidden()
    expect(await problems(page)).toEqual([])
  })

  test('a fence and its language alone on a new line, then Enter, make a code block, as a space after them does', async ({ page }) => {
    await start(page, { markdown: 'First.\n' })
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('```js')
    await page.keyboard.press('Enter')
    await page.keyboard.type('let a = 1')
    await expect(page.locator('.ProseMirror pre[data-lang="js"]')).toHaveText('let a = 1')
    // Anything else on the line stays a line, which Enter splits.
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('Then ```')
    await page.keyboard.press('Enter')
    await page.keyboard.type('More.')
    expect(await markdownOf(page)).toBe('First.\n\n```js\nlet a = 1\n```\n\nThen \\`\\`\\`\n\nMore.\n')
  })

  test('a to-do list that goes on with Enter, a table chosen with a click, a divider', async ({ page }) => {
    await start(page, { markdown: 'First.\n' })
    const menu = page.getByRole('listbox')
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/todo')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Buy milk')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Call Ana')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/tab')
    await menu.getByRole('option', { name: 'Table', exact: true }).click()
    await page.keyboard.type('Who')
    await page.keyboard.press('Tab')
    await page.keyboard.type('What')
    await caretAt(page, 'First.', 0)
    await page.keyboard.press('Enter')
    // The line made before it, after the title, empty.
    await at(page, 3)
    await page.keyboard.type('/div')
    await page.keyboard.press('Enter')
    expect(await markdownOf(page)).toBe('---\n\nFirst.\n\n- [ ] Buy milk\n- [ ] Call Ana\n\n| Who | What |\n| --- | --- |\n|  |  |\n')
  })

  test('Text next after asking, a callout, a web bookmark titled from its page, and a table view once Tables is found, with one empty row its first field takes the keyboard in, drawn and changed in place', async ({ page }) => {
    // The page a bookmark is made of, which lets other sites read it.
    await page.route('https://example.test/**', (route) => route.fulfill({ contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html><head><title>Lisbon &amp; Porto</title></head></html>' }))
    const { doc } = await start(page, { markdown: 'Trip.\n' })
    const menu = page.getByRole('listbox')
    await caretAt(page, 'Trip.', 5)
    await page.keyboard.press('Enter')
    // Text, next after asking, leaves a line of text as it is.
    await page.keyboard.type('/')
    await expect(menu.getByRole('option').nth(1)).toHaveText(/Text/)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    // A callout: a quote that starts with an emoji, drawn as an answer draws a note once the caret leaves it.
    await page.keyboard.type('/callout')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Pack light.')
    await caretAt(page, 'Trip.', 0)
    await expect(doc.locator('.drawn-form .callout.is-tip')).toContainText('Pack light.')
    // A web bookmark: the line asks for an address; given, it is a card, its title read from the page.
    await at(page, await page.evaluate(() => /** @type {any} */ (globalThis).editor.view.state.doc.content.size - 1))
    await page.keyboard.type('/web')
    await page.keyboard.press('Enter')
    await expect(doc.locator('p.is-asking')).toHaveAttribute('data-ask', 'Paste a web address, then press Enter')
    await page.keyboard.type('example.test/trip')
    await page.keyboard.press('Enter')
    await expect(doc.locator('p.bookmark a')).toHaveText('Lisbon & Porto')
    await expect(doc.locator('p.bookmark .bookmark-site')).toHaveText('example.test')
    await expect.poll(() => markdownOf(page)).toBe('Trip.\n\n> 💡 Pack light.\n\n[Lisbon & Porto](https://example.test/trip)\n')
    // A table view isn't offered before Tables is found; then it makes a table, drawn where the line is.
    await page.keyboard.press('Enter')
    await page.keyboard.type('/table')
    await expect(menu.getByRole('option')).toHaveText([/Table$/, /Table of contents$/])
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('tables') })
    await page.keyboard.type('/table view')
    await page.keyboard.press('Enter')
    const table = doc.locator('.drawn-form app-table')
    await expect(table.locator('.table-grid')).toBeVisible()
    await expect.poll(() => markdownOf(page)).toMatch(/\n```table\ncollections\/[0-9A-HJKMNP-TV-Z]{26}-new-collection\n```\n$/)
    const kept = () => page.evaluate(async () => {
      const tables = await import('/caps/tables/tables.js')
      const [first] = await tables.kept()
      const one = await tables.load(first.path)
      return { name: one?.table.name, columns: one?.table.properties.map((property) => `${property.name} (${property.type})`), rows: one?.rows.map((row) => row.cells) }
    })
    // It starts with one empty row, its first field taking the keyboard, to write in at once.
    await expect(table.locator('tbody tr')).toHaveCount(1)
    await expect(table.locator('tbody').getByTitle('Name', { exact: true })).toBeFocused()
    await page.keyboard.type('Lisbon')
    await page.keyboard.press('Tab')
    await expect.poll(async () => (await kept()).rows).toEqual([{ name: 'Lisbon' }])
    // Changed in place, as in the pane: its name, a column of a kind named at once.
    await table.getByTitle('Collection name').fill('Stays')
    await table.getByTitle('Collection name').press('Tab')
    await table.getByRole('button', { name: 'Add a column' }).click()
    await page.locator('.table-menu:popover-open').getByRole('button', { name: 'Date', exact: true }).click()
    await expect(table.locator('thead input')).toBeFocused()
    await page.keyboard.type('Arrival')
    await page.keyboard.press('Tab')
    await table.locator('tbody').getByTitle('Arrival', { exact: true }).fill('2026-11-03')
    await table.locator('tbody').getByTitle('Arrival', { exact: true }).press('Tab')
    await expect.poll(kept).toEqual({ name: 'Stays', columns: ['Name (text)', 'Arrival (date)'], rows: [{ name: 'Lisbon', date: '2026-11-03' }] })
    // Still drawn: what was done in it never took the caret into its text.
    await expect(table.locator('.table-grid')).toBeVisible()
    expect(await problems(page)).toEqual([])
  })

  test('an existing collection found by its name after the slash, and held where the line is', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'Trip.\n' })
    const menu = page.getByRole('listbox')
    // Two collections the project keeps, made before, one with a row.
    const [jobs] = await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      await (await import('/ui/caps.js')).unlock('tables')
      return Promise.all([['01K85Z1T00000000000000000A', 'Job applications', 'jobs'], ['01K85Z1T00000000000000000B', 'Reading list', 'reading']].map(async ([id, name, slug]) => {
        const folder = `collections/${id}-${slug}`
        const at = '2026-10-21T09:00:00.000Z'
        await app.fs.write(`${app.projectDir}/${folder}/collection.json`, JSON.stringify({ format: 1, id, name, author: 'user', created: at, changed: at, properties: [{ id: 'name', name: 'Name', type: 'text' }], views: [{ id: 'table', type: 'table' }] }))
        await app.fs.write(`${app.projectDir}/${folder}/changes.jsonl`, slug === 'jobs' ? `${JSON.stringify({ row: '01K80000000000000000000001', set: { name: 'Atelier Lune' }, at, by: 'user' })}\n` : '')
        return folder
      }))
    })
    await caretAt(page, 'Trip.', 5)
    await page.keyboard.press('Enter')
    // "/" alone offers what a line can become, none of them.
    await page.keyboard.type('/')
    await expect(menu.getByRole('option', { name: 'New collection' })).toBeVisible()
    await expect(menu.getByRole('option', { name: 'Job applications' })).toHaveCount(0)
    // Some of its name, and it is there, alone.
    await page.keyboard.type('job')
    await expect(menu.getByRole('option')).toHaveText([/Job applications/])
    await page.keyboard.press('Enter')
    const table = doc.locator('.drawn-form app-table')
    await expect(table.getByTitle('Collection name')).toHaveValue('Job applications')
    await expect(table.locator('tbody tr').first().getByTitle('Name', { exact: true })).toHaveValue('Atelier Lune')
    await expect.poll(() => markdownOf(page)).toBe(`Trip.\n\n\`\`\`table\n${jobs}\n\`\`\`\n`)
    // "Collection" offers a new one, then those the project keeps, the latest made first.
    await page.keyboard.type('/collection')
    await expect(menu.getByRole('option')).toHaveText([/New collection/, /Reading list/, /Job applications/])
    await page.keyboard.press('Escape')
    expect(await problems(page)).toEqual([])
  })

  test('in Japanese: the full-width ／ a Japanese keyboard types opens it, and Japanese names narrow it', async ({ page, browserName }) => {
    await start(page, { lang: 'ja', markdown: 'メモ\n' })
    const menu = page.getByRole('listbox', { name: 'ブロックの種類' })
    await caretAt(page, 'メモ', 2)
    await page.keyboard.press('Enter')
    if (browserName === 'chromium') {
      // Through the IME, as a Japanese keyboard types it.
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.imeSetComposition', { text: '／', selectionStart: 1, selectionEnd: 1 })
      await cdp.send('Input.insertText', { text: '／' })
      await expect(menu).toBeVisible()
      for (const text of ['み', 'みだ', 'みだし', '見出し']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
      await cdp.send('Input.insertText', { text: '見出し' })
      await cdp.detach()
    } else {
      // Typed without a composition, which Playwright can't make in WebKit.
      await page.keyboard.insertText('／')
      await expect(menu).toBeVisible()
      await page.keyboard.insertText('見出し')
    }
    await expect(menu.getByRole('option')).toHaveCount(3)
    await page.keyboard.press('Enter')
    await page.keyboard.insertText('タイトル')
    expect(await markdownOf(page)).toBe('メモ\n\n# タイトル\n')
    // What visual answers draw, by their Japanese names: the charts a page draws.
    await page.keyboard.press('Enter')
    await page.keyboard.insertText('／')
    await expect(menu).toBeVisible()
    await page.keyboard.insertText('グラフ')
    await expect(menu.getByRole('option')).toHaveText([/棒グラフ$/, /折れ線グラフ$/, /面グラフ$/, /円グラフ$/, /横棒グラフ$/])
  })

  test('in Arabic: its names, right to left, at the line\'s start on the right', async ({ page }) => {
    await start(page, { lang: 'ar', markdown: 'سطر أول.\n' })
    const menu = page.getByRole('listbox', { name: 'تحويل إلى' })
    await caretAt(page, 'سطر أول.', 8)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(menu).toBeVisible()
    await expect(menu).toHaveCSS('direction', 'rtl')
    await expect(menu.getByRole('option', { name: 'قائمة مهام' })).toBeVisible()
    for (const name of ['مخطط دائري', 'خريطة ذهنية', 'خط زمني']) await expect(menu.getByRole('option', { name })).toBeAttached()
    const box = /** @type {{ x: number, width: number }} */ (await menu.boundingBox())
    const line = /** @type {{ x: number, width: number }} */ (await page.locator('#doc p').nth(1).boundingBox())
    // Its right edge under the slash, where the line starts.
    expect(Math.abs(box.x + box.width - (line.x + line.width))).toBeLessThan(24)
  })

  test('its rows sit under their groups\' headings, each a group a screen reader names, those chosen last first, kept on this device; typing narrows across them all', async ({ page }) => {
    await start(page, { markdown: '# Notes\n\nA line.\n' })
    const menu = page.getByRole('listbox', { name: 'Turn into' })
    const open = async () => { await caretAt(page, 'A line.', 7); await page.keyboard.press('Enter'); await page.keyboard.type('/'); await expect(menu).toBeVisible() }
    const groups = () => menu.getByRole('group').evaluateAll((all) => all.map((group) => `${group.getAttribute('aria-label')}: ${group.querySelector('.slash-heading')?.textContent} ${group.querySelectorAll('[role=option]').length}`))
    await open()
    expect(await groups()).toEqual(['Text: Text 7', 'Lists: Lists 3', 'Layout: Layout 7', 'Charts and diagrams: Charts and diagrams 13'])
    // Asking comes first, under no heading; then Text's own rows, a quote and code with them.
    await expect(menu.locator(':scope > [role=option]')).toHaveText(['Ask Jean'])
    await expect(menu.getByRole('group', { name: 'Text' }).getByRole('option')).toHaveText(['¶Text', 'H1Heading 1', 'H2Heading 2', 'H3Heading 3', '❝Quote', '💡Callout', '‹›Code'])
    // Typed, the list is one again, in the same order.
    await page.keyboard.type('list')
    await expect(menu.getByRole('group')).toHaveCount(0)
    await expect(menu.getByRole('option')).toHaveText(['•Bulleted list', '1.Numbered list', '☐To-do list'])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.locator('#doc .task-box')).toHaveCount(1)
    await page.keyboard.type('milk')
    await open()
    // In a list's item, what it can become: the one chosen last first, which the arrows reach after Ask and the status says.
    expect((await groups())[0]).toBe('Last used: Last used 1')
    await expect(menu.getByRole('group', { name: 'Last used' }).getByRole('option')).toHaveText(['☐To-do list'])
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('#doc')).toHaveAttribute('aria-activedescendant', 'slash-1')
    await expect(page.locator('#slash-1')).toHaveText('☐To-do list')
    await page.keyboard.press('Escape')
    // Three at most, the latest first, never Ask; in the device's own storage, nothing of it in the file.
    for (const typed of ['quote', 'divider', 'heading 2']) { await open(); await page.keyboard.type(typed); await page.keyboard.press('Enter') }
    expect(await page.evaluate(async () => localStorage.getItem((await import('/ui/opfs.js')).mine('app.slash')))).toBe('heading2\ndivider\nquote')
    expect(await markdownOf(page)).not.toMatch(/slash|lately/)
    expect(await problems(page)).toEqual([])
  })
})

test.describe('the bubble over a selection', () => {
  /** @param {import('@playwright/test').Page} page */
  const bubbleOf = (page) => page.getByRole('toolbar', { name: 'Format' })
  /** @param {import('@playwright/test').Page} page @param {string} text */
  const box = (page, text) => page.evaluate((t) => {
    const { view } = /** @type {any} */ (globalThis).editor
    let at = -1
    view.state.doc.descendants((/** @type {any} */ node, /** @type {number} */ pos) => { const i = node.isText ? node.text.indexOf(t) : -1; if (i >= 0 && at < 0) at = pos + i; return at < 0 })
    const [a, b] = [view.coordsAtPos(at), view.coordsAtPos(at + t.length)]
    return { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }
  }, text)

  test('it shows over text selected, and its buttons put marks on and take them off', async ({ page }) => {
    await start(page, { markdown: '# Notes\n\nOne two three.\n\nAnother line.\n' })
    const bubble = bubbleOf(page)
    await expect(bubble).toBeHidden()
    await selectText(page, 'One')
    await expect(bubble).toBeVisible()
    // Above the selection.
    const bubbleBox = /** @type {{ y: number, height: number }} */ (await bubble.boundingBox())
    expect(bubbleBox.y + bubbleBox.height).toBeLessThanOrEqual((await box(page, 'One')).top)
    await bubble.getByRole('button', { name: 'Bold' }).click()
    await expect(bubble.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    await selectText(page, 'two')
    await bubble.getByRole('button', { name: 'Italic' }).click()
    await selectText(page, 'three')
    await bubble.getByRole('button', { name: 'Strikethrough' }).click()
    expect(await markdownOf(page)).toBe('# Notes\n\n**One** *two* ~~three~~.\n\nAnother line.\n')
    // All of it bold: pressed, and a press takes it off; part of it: not pressed, and a press puts it on all.
    await selectText(page, 'One')
    await expect(bubble.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    await bubble.getByRole('button', { name: 'Bold' }).click()
    await place(page, 'One', 0, 'One **two'.length - 2)
    await expect(bubble.getByRole('button', { name: 'Italic' })).toHaveAttribute('aria-pressed', 'false')
    await bubble.getByRole('button', { name: 'Italic' }).click()
    expect(await markdownOf(page)).toBe('# Notes\n\n*One two* ~~three~~.\n\nAnother line.\n')
    // The caret alone, or the keyboard in Jean's box: no bubble.
    await caretAt(page, 'Another')
    await expect(bubble).toBeHidden()
    await selectText(page, 'Another')
    await expect(bubble).toBeVisible()
    await page.locator('#prompt').click()
    await expect(bubble).toBeHidden()
  })

  test('a selection made with the mouse: the bubble comes when the button is let go', async ({ page }) => {
    await start(page, { markdown: 'Drag across these words to select them.\n' })
    const bubble = bubbleOf(page)
    const line = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('#doc p').boundingBox())
    await page.mouse.move(line.x + 2, line.y + line.height / 2)
    await page.mouse.down()
    await page.mouse.move(line.x + line.width * 0.5, line.y + line.height / 2, { steps: 5 })
    await expect(bubble).toBeHidden()
    await page.mouse.up()
    await expect(bubble).toBeVisible()
  })

  test('a link: typed, made safe, refused when it would run, removed; ⌘K opens it', async ({ page }) => {
    await start(page, { markdown: 'One two three.\n' })
    const bubble = bubbleOf(page)
    const address = bubble.getByRole('textbox', { name: 'Link address' })
    await selectText(page, 'two')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(address).toBeFocused()
    await page.keyboard.type('example.com/plan')
    await page.keyboard.press('Enter')
    expect(await markdownOf(page)).toBe('One [two](https://example.com/plan) three.\n')
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await selectText(page, 'three')
    await bubble.getByRole('button', { name: 'Link' }).click()
    await page.keyboard.type('javascript:alert(1)')
    await page.keyboard.press('Enter')
    await expect(address).toHaveAttribute('aria-invalid', 'true')
    await page.keyboard.press('Escape')
    await expect(bubble.getByRole('button', { name: 'Link' })).toBeFocused()
    expect(await markdownOf(page)).toBe('One [two](https://example.com/plan) three.\n')
    await selectText(page, 'two')
    await expect(bubble.getByRole('button', { name: 'Link' })).toHaveAttribute('aria-pressed', 'true')
    await bubble.getByRole('button', { name: 'Link' }).click()
    await expect(address).toHaveValue('https://example.com/plan')
    await bubble.getByRole('button', { name: 'Remove link' }).click()
    expect(await markdownOf(page)).toBe('One two three.\n')
  })

  test('from the keyboard: Shift+arrows, then Alt+F10 or Tab into it, arrows along it, Escape back', async ({ page }) => {
    await start(page, { markdown: 'One two three.\n' })
    const bubble = bubbleOf(page)
    await caretAt(page, 'two')
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(async () => { const { from, to } = await selection(page); return to - from }).toBe(3)
    await expect(bubble).toBeVisible()
    await expect(bubble).toHaveAttribute('aria-keyshortcuts', 'Alt+F10')
    await page.keyboard.press('Alt+F10')
    await expect(bubble.getByRole('button', { name: 'Bold' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(bubble.getByRole('button', { name: 'Italic' })).toBeFocused()
    await page.keyboard.press('Enter')
    expect(await markdownOf(page)).toBe('One *two* three.\n')
    // ⌘B in the bubble acts as in the document.
    await page.keyboard.press('ControlOrMeta+b')
    expect(await markdownOf(page)).toBe('One ***two*** three.\n')
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    expect(await page.evaluate(() => { const { from, to } = /** @type {any} */ (globalThis).editor.view.state.selection; return to - from })).toBe(3)
    // Tab goes back to where the arrows were, the bubble next after the document in the order of focus, and Shift+Tab back to it.
    await page.keyboard.press('Tab')
    await expect(bubble.getByRole('button', { name: 'Italic' })).toBeFocused()
    expect(await bubble.evaluate((bar) => bar.previousElementSibling?.matches('.view:has(#doc)'))).toBe(true)
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    // Escape in the document, once the bubble is back over the selection, hides it, until the selection changes.
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await expect(bubble).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(bubble).toBeHidden()
    // ProseMirror puts its selection back on the page 20 ms after it takes the focus, over a key that just moved it.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 30)))
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(bubble).toBeVisible()
  })

  test('none over code, and none while the slash menu is open', async ({ page }) => {
    await start(page, { markdown: '```\ncode here\n```\n\nText.\n' })
    await selectText(page, 'code')
    await expect(bubbleOf(page)).toBeHidden()
    await caretAt(page, 'Text.', 5)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(page.getByRole('listbox')).toBeVisible()
    await expect(bubbleOf(page)).toBeHidden()
  })

  test('in Arabic: its names, right to left, its arrows too', async ({ page }) => {
    await start(page, { lang: 'ar', markdown: 'مرحبا بالعالم، هذا Jean يكتب.\n' })
    const bubble = page.getByRole('toolbar', { name: 'التنسيق' })
    await selectText(page, 'بالعالم')
    await expect(bubble).toBeVisible()
    await expect(bubble).toHaveCSS('direction', 'rtl')
    const bold = bubble.getByRole('button', { name: 'غامق' })
    const italic = bubble.getByRole('button', { name: 'مائل' })
    expect((await bold.boundingBox())?.x ?? 0).toBeGreaterThan((await italic.boundingBox())?.x ?? 0)
    await page.keyboard.press('Alt+F10')
    await expect(bold).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(italic).toBeFocused()
    await page.keyboard.press('Enter')
    expect(await markdownOf(page)).toBe('مرحبا *بالعالم*، هذا Jean يكتب.\n')
  })

  test('with the caret in a link, it shows that link: its address, which opens it, what changes it and what removes it; typing puts it away, ⌘K changes the address', async ({ page }) => {
    await start(page, { markdown: '# Trip\n\nSee [the hotel’s **own** site](https://example.org/hotel) before Friday, then write to [Ana](mailto:ana@example.org).\n\nA plain line.\n' })
    const bar = page.getByRole('toolbar', { name: 'Link' })
    await caretAt(page, 'own', 1)
    await expect(bar).toBeVisible()
    // The whole link, its bold part too; under its line, off what is being read.
    const address = bar.getByRole('link')
    await expect(address).toHaveText('example.org/hotel')
    await expect(address).toHaveAttribute('href', 'https://example.org/hotel')
    await expect(address).toHaveAttribute('target', '_blank')
    await expect(address).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(bar.getByRole('button')).toHaveCount(2)
    expect((await bar.boundingBox())?.y).toBeGreaterThan((await page.locator('#doc a').first().boundingBox())?.y ?? 0)
    // From the keyboard: Alt+F10 goes in, the arrows along its three stops, Shift+Tab back (Escape first puts away a button's tip, when one shows).
    await page.keyboard.press('Alt+F10')
    await expect(address).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('button', { name: 'Link', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('button', { name: 'Remove link' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator('#doc')).toBeFocused()
    // Typing puts it away until the caret is put somewhere again.
    await page.keyboard.type('x')
    await expect(bar).toBeHidden()
    await page.keyboard.press('ArrowLeft')
    await expect(bar).toBeVisible()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.locator('.bubble-address')).toHaveValue('https://example.org/hotel')
    await page.locator('.bubble-address').fill('example.org/inn')
    await page.keyboard.press('Enter')
    expect(await markdownOf(page)).toContain('[the hotel’s **oxwn** site](https://example.org/inn) before')
    await expect(page.locator('#doc')).toBeFocused()
    // An e-mail address, without its scheme; removed, its words stay.
    await caretAt(page, 'Ana', 1)
    await expect(address).toHaveText('ana@example.org')
    await bar.getByRole('button', { name: 'Remove link' }).click()
    expect(await markdownOf(page)).toContain('then write to Ana.')
    await expect(bar).toBeHidden()
    // No link under the caret, nothing shows.
    await caretAt(page, 'A plain line', 3)
    await expect(page.locator('.bubble')).toBeHidden()
    expect(await problems(page)).toEqual([])
  })
})

test.describe('blocks', () => {
  const DOC = '# Plan\n\nFirst paragraph.\n\nSecond paragraph.\n\n- one\n- two\n\nLast paragraph.\n'
  /** @param {import('@playwright/test').Locator} locator */
  const boxOf = async (locator) => {
    await expect(locator).toBeVisible()
    return /** @type {{ x: number, y: number, width: number, height: number }} */ (await locator.boundingBox())
  }
  /** Hovers a block and gives its grip, once it shows. @param {import('@playwright/test').Page} page @param {import('@playwright/test').Locator} block */
  const gripOf = async (page, block) => {
    const at = await boxOf(block)
    await page.mouse.move(at.x + 20, at.y + 6)
    const grip = page.locator('.block-handle')
    await expect(grip).toBeVisible()
    return grip
  }
  /** Drags with the mouse, by small steps, as a hand does. @param {import('@playwright/test').Page} page @param {{ x: number, y: number }} from @param {{ x: number, y: number }} to */
  const drag = async (page, from, to) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await page.mouse.up()
  }
  /** The document's margin, where the line starts. @param {import('@playwright/test').Page} page */
  const margin = async (page) => (await boxOf(page.locator('.doc-wrap'))).x + 6

  test('a drag from the margin selects the blocks it crosses; Delete removes them, ⌘Z brings them back', async ({ page }) => {
    await start(page, { markdown: DOC })
    const x = await margin(page)
    const first = await boxOf(page.locator('#doc > p').nth(0))
    const second = await boxOf(page.locator('#doc > p').nth(1))
    await page.mouse.move(x, first.y + 4)
    await page.mouse.down()
    await page.mouse.move(x + 54, second.y + second.height - 4, { steps: 6 })
    await expect(page.locator('.marquee')).toBeVisible()
    await page.mouse.up()
    await expect(page.locator('.marquee')).toBeHidden()
    await expect(page.locator('#doc > .block-selected')).toHaveCount(2)
    await expect(page.locator('.document [role="status"]')).toHaveText('2 blocks selected')
    await expect(page.getByRole('toolbar', { name: 'Format' })).toBeHidden()
    // The brain is told what is selected, as of any selection.
    await expect.poll(() => told(page)).toContain('Selected in Plan:\n\nFirst paragraph.\n\nSecond paragraph.')
    await page.keyboard.press('Backspace')
    expect(await markdownOf(page)).toBe('# Plan\n\n- one\n- two\n\nLast paragraph.\n')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await markdownOf(page)).toBe(DOC)
    await expect(page.locator('#doc > .block-selected')).toHaveCount(2)
  })

  test('a list\'s items are blocks of their own: selected one by one, moved among the list and out of it', async ({ page }) => {
    await start(page, { markdown: DOC })
    const x = await margin(page)
    const one = await boxOf(page.locator('#doc li').nth(0))
    // A rectangle across the second paragraph's end and the list's first item takes that item alone of the list.
    const second = await boxOf(page.locator('#doc > p').nth(1))
    await drag(page, { x, y: second.y + second.height - 4 }, { x: x + 54, y: one.y + one.height / 2 })
    await expect(page.locator('.block-selected')).toHaveText(['Second paragraph.', 'one'])
    // From the keyboard: Escape on the second item, up to the first, moved down past it, then out of the list below.
    await caretAt(page, 'two')
    await page.keyboard.press('Escape')
    await expect(page.locator('.block-selected')).toHaveText(['two'])
    await page.keyboard.press('ArrowUp')
    await expect(page.locator('.block-selected')).toHaveText(['one'])
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    expect(await markdownOf(page)).toBe('# Plan\n\nFirst paragraph.\n\nSecond paragraph.\n\n- two\n- one\n\nLast paragraph.\n')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    expect(await markdownOf(page)).toBe('# Plan\n\nFirst paragraph.\n\nSecond paragraph.\n\n- two\n\nLast paragraph.\n\n- one\n')
    await expect(page.locator('.block-selected')).toHaveText(['one'])
    // Moved back up past the paragraph, then next to its old list, it joins it again.
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
    expect(await markdownOf(page)).toBe('# Plan\n\nFirst paragraph.\n\nSecond paragraph.\n\n- two\n- one\n\nLast paragraph.\n')
  })

  test('two lists of a kind moved next to each other stay two lists in the file', async ({ page }) => {
    await start(page, { markdown: '- a\n- b\n\nMiddle.\n\n- c\n' })
    await caretAt(page, 'Middle.')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    const text = await markdownOf(page)
    expect(text).toBe('- a\n- b\n\n* c\n\nMiddle.\n')
    await expect.poll(() => saved(page)).toBe(text)
  })

  test('a click in the margin puts the caret on that line', async ({ page }) => {
    await start(page, { markdown: DOC })
    const second = await boxOf(page.locator('#doc > p').nth(1))
    await page.mouse.click(await margin(page), second.y + second.height / 2)
    expect(await page.evaluate(() => { const { selection } = /** @type {any} */ (globalThis).editor.view.state; return [selection.empty, selection.$from.parent.textContent] })).toEqual([true, 'Second paragraph.'])
    await expect(page.locator('.block-selected')).toHaveCount(0)
  })

  test('the grip is centred on its block\'s first line, a heading\'s or a paragraph\'s', async ({ page }) => {
    await start(page, { markdown: '# Notes\n\n## A heading of the document\n\nA paragraph.\n\n- An item\n' })
    for (const selector of ['#doc > h2', '#doc > p', '#doc li']) {
      const line = await boxOf(page.locator(selector))
      const grip = await boxOf(await gripOf(page, page.locator(selector)))
      expect(Math.abs(grip.y + grip.height / 2 - (line.y + line.height / 2)), selector).toBeLessThan(3)
    }
  })

  test('the grip beside a block: a click selects it and opens its menu, a drag moves it', async ({ page }) => {
    await start(page, { markdown: DOC })
    const last = page.locator('#doc > p', { hasText: 'Last paragraph.' })
    const grip = await gripOf(page, last)
    const gripAt = await boxOf(grip)
    expect(gripAt.x + gripAt.width).toBeLessThanOrEqual((await boxOf(last)).x)
    await expect(grip).toHaveAccessibleName('Drag to move, click for options')
    await grip.click()
    await expect(page.locator('#doc > .block-selected')).toHaveText(['Last paragraph.'])
    const menu = page.getByRole('menu', { name: 'Block options' })
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    const again = await boxOf(await gripOf(page, last))
    const first = await boxOf(page.locator('#doc > p').nth(0))
    await drag(page, { x: again.x + again.width / 2, y: again.y + again.height / 2 }, { x: first.x + 8, y: first.y + 3 })
    await expect.poll(() => markdownOf(page)).toBe('# Plan\n\nLast paragraph.\n\nFirst paragraph.\n\nSecond paragraph.\n\n- one\n- two\n')
  })

  test('the grip\'s menu moves, turns and deletes blocks with no drag (WCAG 2.5.7), from the keyboard too', async ({ page }) => {
    await start(page, { markdown: DOC })
    const menu = page.getByRole('menu', { name: 'Block options' })
    await (await gripOf(page, page.locator('#doc > p').nth(1))).click()
    await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeFocused()
    await menu.getByRole('menuitem', { name: 'Move up' }).click()
    expect(await markdownOf(page)).toBe('# Plan\n\nSecond paragraph.\n\nFirst paragraph.\n\n- one\n- two\n\nLast paragraph.\n')
    await expect(page.locator('#doc > .block-selected')).toHaveText(['Second paragraph.'])
    // Turned into a heading, the blocks still selected; then into a list.
    await (await gripOf(page, page.locator('#doc > p').nth(0))).click()
    // What a paragraph can become: all but text.
    await expect(menu.getByRole('group', { name: 'Turn into' }).getByRole('menuitem')).toHaveCount(8)
    await menu.getByRole('menuitem', { name: 'Heading 2' }).click()
    expect(await markdownOf(page)).toContain('# Plan\n\n## Second paragraph.\n\nFirst paragraph.')
    await expect(page.locator('#doc > .block-selected')).toHaveText(['Second paragraph.'])
    // From the keyboard: Escape on a line, Shift+F10, the arrows, Enter.
    await caretAt(page, 'Last')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+F10')
    await expect(menu).toBeVisible()
    await page.keyboard.press('End')
    await expect(menu.getByRole('menuitem', { name: 'Delete' })).toBeFocused()
    await page.keyboard.press('Enter')
    expect(await markdownOf(page)).toBe('# Plan\n\n## Second paragraph.\n\nFirst paragraph.\n\n- one\n- two\n')
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    // The first block, under the title, can't move up: its Move up is off.
    await caretAt(page, 'Second paragraph')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+F10')
    await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeDisabled()
    await expect(menu.getByRole('menuitem', { name: 'Move down' })).toBeFocused()
  })

  test('the grip\'s menu offers all that "/" does: what the block can become, and the rest added below it, in an empty line\'s place, after a list', async ({ page }) => {
    const { doc } = await start(page, { markdown: DOC })
    const menu = page.getByRole('menu', { name: 'Block options' })
    const names = (/** @type {import('@playwright/test').Locator} */ items) => items.evaluateAll((all) => all.map((one) => one.lastChild?.textContent ?? '').sort())
    // What "/" offers on a line, but Text, which a paragraph is already.
    await caretAt(page, 'Last paragraph.', 15)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    const offered = await names(page.getByRole('listbox', { name: 'Turn into' }).getByRole('option'))
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await (await gripOf(page, page.locator('#doc > p').nth(0))).click()
    const add = menu.getByRole('group', { name: 'Add below' })
    expect(await names(menu.locator('[role="group"][aria-label] [role="menuitem"]'))).toEqual(offered.filter((name) => !['Ask Jean', 'Text'].includes(name)))
    await expect(menu.locator('.block-menu-head')).toHaveText(['Turn into', 'Add below'])
    // Below a paragraph, a divider, the caret on the line after it; ⌘Z takes it all back at once.
    await add.getByRole('menuitem', { name: 'Divider' }).click()
    expect(await markdownOf(page)).toBe('# Plan\n\nFirst paragraph.\n\n---\n\nSecond paragraph.\n\n- one\n- two\n\nLast paragraph.\n')
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await markdownOf(page)).toBe(DOC)
    // In place of an empty line, and after a list, from an item of it.
    await caretAt(page, 'Last paragraph.', 15)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+F10')
    await add.getByRole('menuitem', { name: 'Callout' }).click()
    await page.keyboard.type('Pack light.')
    await (await gripOf(page, doc.locator('li').first())).click()
    await add.getByRole('menuitem', { name: 'Divider' }).click()
    await expect.poll(() => markdownOf(page)).toBe('# Plan\n\nFirst paragraph.\n\nSecond paragraph.\n\n- one\n- two\n\n---\n\nLast paragraph.\n\n> 💡 Pack light.\n')
  })

  test('the blocks selected move together, by the grip of any of them', async ({ page }) => {
    await start(page, { markdown: DOC })
    const x = await margin(page)
    const first = await boxOf(page.locator('#doc > p').nth(0))
    const second = await boxOf(page.locator('#doc > p').nth(1))
    await drag(page, { x, y: first.y + 4 }, { x: x + 54, y: second.y + 6 })
    await expect(page.locator('#doc > .block-selected')).toHaveCount(2)
    const grip = await gripOf(page, page.locator('#doc > p').nth(1))
    const gripAt = await boxOf(grip)
    const last = await boxOf(page.locator('#doc > p', { hasText: 'Last paragraph.' }))
    await drag(page, { x: gripAt.x + gripAt.width / 2, y: gripAt.y + gripAt.height / 2 }, { x: last.x + last.width - 10, y: last.y + last.height - 3 })
    await expect.poll(() => markdownOf(page)).toBe('# Plan\n\n- one\n- two\n\nLast paragraph.\n\nFirst paragraph.\n\nSecond paragraph.\n')
  })

  test('a rectangle drawn to the pane\'s foot scrolls it, and selects the blocks it reaches', async ({ page }) => {
    const lines = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}.`)
    await start(page, { markdown: `${lines.join('\n\n')}\n` })
    const x = await margin(page)
    const view = await boxOf(page.locator('app-preview .view'))
    const first = await boxOf(page.locator('#doc > p').nth(0))
    await page.mouse.move(x, first.y + 4)
    await page.mouse.down()
    await page.mouse.move(x + 40, view.y + view.height - 6, { steps: 8 })
    await expect.poll(() => page.locator('app-preview .view').evaluate((pane) => pane.scrollTop)).toBeGreaterThan(200)
    await page.mouse.up()
    // Past the first screen's, under the title.
    const count = await page.locator('#doc > .block-selected').count()
    expect(count).toBeGreaterThan(15)
    await expect(page.locator('#doc > .block-selected').first()).toHaveText('Paragraph 1.')
  })

  test('Shift+arrows grow a single block either way: up from the block Escape selected, then down past it', async ({ page }) => {
    await start(page, { markdown: DOC })
    const selected = page.locator('.block-selected')
    await caretAt(page, 'two')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+ArrowUp')
    await expect(selected).toHaveText(['one', 'two'])
    await page.keyboard.press('Shift+ArrowUp')
    await expect(selected).toHaveText(['Second paragraph.', 'one', 'two'])
    await page.keyboard.press('Shift+ArrowDown')
    await page.keyboard.press('Shift+ArrowDown')
    await expect(selected).toHaveText(['two'])
    await page.keyboard.press('Shift+ArrowDown')
    await expect(selected).toHaveText(['two', 'Last paragraph.'])
    // At the top, under the title, there is nothing more to take.
    await caretAt(page, 'First')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+ArrowUp')
    await expect(selected).toHaveText(['First paragraph.'])
  })

  test('from the keyboard: Escape selects the block, arrows, Shift+arrows, ⌘⇧↑ ⌘⇧↓, Delete, and back to the text', async ({ page }) => {
    await start(page, { markdown: DOC })
    const selected = page.locator('#doc > .block-selected')
    await caretAt(page, 'Second')
    await page.keyboard.press('Escape')
    await expect(selected).toHaveText(['Second paragraph.'])
    await page.keyboard.press('ArrowUp')
    await expect(selected).toHaveText(['First paragraph.'])
    await page.keyboard.press('Shift+ArrowDown')
    await expect(selected).toHaveCount(2)
    // Under the title, they move no higher.
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
    expect(await markdownOf(page)).toBe(DOC)
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    expect(await markdownOf(page)).toBe('# Plan\n\n- one\n- two\n\nFirst paragraph.\n\nSecond paragraph.\n\nLast paragraph.\n')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
    expect(await markdownOf(page)).toBe(DOC)
    await expect(selected).toHaveCount(2)
    // A letter typed over blocks replaces nothing.
    await page.keyboard.type('x')
    expect(await markdownOf(page)).toBe(DOC)
    await page.keyboard.press('Delete')
    expect(await markdownOf(page)).toBe('# Plan\n\n- one\n- two\n\nLast paragraph.\n')
    // Escape twice: the block, then the text again, the caret at its end.
    await caretAt(page, 'Last')
    await page.keyboard.press('Escape')
    await expect(page.locator('.block-selected')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.block-selected')).toHaveCount(0)
    await page.keyboard.type(' Done')
    expect(await markdownOf(page)).toBe('# Plan\n\n- one\n- two\n\nLast paragraph. Done\n')
  })

  test('a drag from off the text inside a block, beside a heading or past a line\'s end, selects blocks, not text', async ({ page }) => {
    await start(page, { markdown: DOC })
    const heading = await boxOf(page.locator('#doc > h1'))
    const second = await boxOf(page.locator('#doc > p').nth(1))
    // Beside the title's short text, inside its box: the blocks under it, the title being none.
    await drag(page, { x: heading.x + heading.width - 30, y: heading.y + heading.height / 2 }, { x: heading.x + heading.width - 60, y: second.y + 6 })
    await expect(page.locator('#doc > .block-selected')).toHaveText(['First paragraph.', 'Second paragraph.'])
    expect(await kindOf(page)).toBe('block')
    await expect(page.getByRole('toolbar', { name: 'Format' })).toBeHidden()
    // Past the end of a paragraph's line, upwards.
    const first = await boxOf(page.locator('#doc > p').nth(0))
    await drag(page, { x: second.x + second.width - 20, y: second.y + second.height / 2 }, { x: second.x + second.width - 40, y: first.y + 4 })
    await expect(page.locator('#doc > .block-selected')).toHaveText(['First paragraph.', 'Second paragraph.'])
  })

  test('a click off the text puts the caret at the line\'s end; a drag on the text still selects text', async ({ page }) => {
    await start(page, { markdown: DOC })
    const at = await boxOf(page.locator('#doc > p').nth(0))
    await page.mouse.click(at.x + at.width - 20, at.y + at.height / 2)
    expect(await page.evaluate(() => { const { selection } = /** @type {any} */ (globalThis).editor.view.state; return [selection.toJSON().type, selection.empty, selection.$from.parentOffset, selection.$from.parent.textContent] })).toEqual(['text', true, 16, 'First paragraph.'])
    await expect(page.locator('.block-selected')).toHaveCount(0)
    // From the text itself, a drag selects text, as ever, and the bubble comes.
    await drag(page, { x: at.x + 2, y: at.y + at.height / 2 }, { x: at.x + 60, y: at.y + at.height / 2 })
    expect(await kindOf(page)).toBe('text')
    await expect(page.locator('.block-selected')).toHaveCount(0)
    await expect(page.getByRole('toolbar', { name: 'Format' })).toBeVisible()
  })

  test('a click anywhere under the text, down to the pane\'s foot, puts the caret at its end, on a line of its own under a block drawn, which stays drawn', async ({ page }) => {
    const markdown = '# Notes\n\nThe last line.\n\n$$\na^2 + b^2 = c^2\n$$\n'
    await start(page, { markdown })
    const pane = await boxOf(page.locator('app-preview .view'))
    // A second click where the first was is the browser's (a double click), so each is elsewhere.
    const under = (/** @type {number} */ x) => page.mouse.click(pane.x + x, pane.y + pane.height - 10)
    /** Where the caret is: whether at the document's end, and the line it is on. */
    const caret = () => page.evaluate(() => { const { selection, doc } = /** @type {any} */ (globalThis).editor.view.state; return [selection.empty && selection.from === doc.content.size - 1, selection.$from.parent.type.name, selection.$from.parent.textContent] })
    await under(30)
    expect(await caret()).toEqual([true, 'paragraph', ''])
    await expect(page.locator('#doc .drawn')).toHaveClass(/is-drawn/)
    await expect(page.locator('#doc .drawn')).not.toHaveClass(/is-editing/)
    expect(await markdownOf(page)).toBe(markdown)
    await page.keyboard.type('Done.')
    await caretAt(page, 'Notes')
    // Under a line of text, the caret at its end, and no line more.
    await under(90)
    expect(await caret()).toEqual([true, 'paragraph', 'Done.'])
    await expect.poll(() => markdownOf(page)).toBe(`${markdown}\nDone.\n`)
  })

  test('a double click off the text is the browser\'s, and a table\'s cells and code keep their own drags', async ({ page }) => {
    await start(page, { markdown: '| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```\ncode\nmore code\n```\n\nAfter the table.\n' })
    const cell = await boxOf(page.locator('#doc td').first())
    const other = await boxOf(page.locator('#doc td').nth(1))
    await drag(page, { x: cell.x + cell.width - 8, y: cell.y + cell.height / 2 }, { x: other.x + other.width - 8, y: other.y + other.height / 2 })
    await expect(page.locator('#doc > .block-selected')).toHaveCount(0)
    const code = await boxOf(page.locator('#doc pre'))
    await drag(page, { x: code.x + code.width - 10, y: code.y + 12 }, { x: code.x + 20, y: code.y + code.height - 10 })
    await expect(page.locator('#doc > .block-selected')).toHaveCount(0)
    const after = await boxOf(page.locator('#doc > p'))
    await page.mouse.dblclick(after.x + after.width - 20, after.y + after.height / 2)
    await expect(page.locator('.block-selected')).toHaveCount(0)
    expect(await page.evaluate(() => /** @type {any} */ (globalThis).editor.view.state.selection.$from.parent.textContent)).toBe('After the table.')
  })

  test('in Arabic: beside a heading\'s text on its left, where the line ends; the grip on the right', async ({ page }) => {
    await start(page, { lang: 'ar', markdown: '# عنوان\n\nسطر أول.\n\nسطر ثان.\n' })
    const heading = await boxOf(page.locator('#doc > h1'))
    const second = await boxOf(page.locator('#doc > p').nth(1))
    await drag(page, { x: heading.x + 30, y: heading.y + heading.height / 2 }, { x: heading.x + 60, y: second.y + 6 })
    await expect(page.locator('#doc > .block-selected')).toHaveCount(2)
    expect(await kindOf(page)).toBe('block')
    const line = page.locator('#doc > p').nth(1)
    const grip = await gripOf(page, line)
    expect((await boxOf(grip)).x).toBeGreaterThanOrEqual((await boxOf(line)).x + (await boxOf(line)).width)
    await grip.click()
    // The menu of every block under the title, selected: nowhere to move them, so the first kind to turn them into takes the keyboard.
    const menu = page.getByRole('menu', { name: 'خيارات الكتلة' })
    await expect(menu.getByRole('menuitem', { name: 'نقل للأعلى' })).toBeDisabled()
    await expect(menu.getByRole('menuitem', { name: 'نقل للأسفل' })).toBeDisabled()
    await expect(menu.getByRole('group', { name: 'تحويل إلى' }).getByRole('menuitem').first()).toBeFocused()
    await expect(menu).toHaveCSS('direction', 'rtl')
  })

  test('a block\'s highlight comes and goes in 150 ms, at once with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await start(page, { markdown: DOC })
    const block = page.locator('#doc > p').first()
    const timing = () => block.evaluate((p) => { const style = getComputedStyle(p); return { property: style.transitionProperty, duration: style.transitionDuration } })
    expect(await timing()).toEqual({ property: 'background-color, box-shadow', duration: '0.15s, 0.15s' })
    // The transitions themselves, running as the block is selected, then done.
    await caretAt(page, 'First')
    await page.keyboard.press('Escape')
    const running = await block.evaluate((p) => p.getAnimations().map((a) => [/** @type {CSSTransition} */ (a).transitionProperty, a.effect?.getTiming().duration]).sort())
    expect(running).toEqual([['background-color', 150], ['box-shadow', 150]])
    await expect.poll(() => block.evaluate((p) => p.getAnimations().length)).toBe(0)
    await expect(block).toHaveClass(/block-selected/)
    // And going away the same way.
    await page.keyboard.press('Escape')
    expect(await block.evaluate((p) => p.getAnimations().length)).toBe(2)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect((await timing()).duration).toBe('0s')
    await page.keyboard.press('Escape')
    expect(await block.evaluate((p) => p.getAnimations().length)).toBe(0)
  })
})

test.describe('theme', () => {
  /** The document as the room has it: light or dark, and the pane's ink. @param {import('@playwright/test').Page} page */
  const looks = async (page) => {
    const ink = await page.locator('app-preview .pane').evaluate((pane) => getComputedStyle(pane).color)
    const [scheme, text] = await page.locator('#doc').evaluate((doc) => [getComputedStyle(doc).colorScheme, getComputedStyle(doc).color])
    return { scheme, room: text === ink }
  }

  test('the document is dark when Jean is, by the system\'s setting, and follows its change, in the room\'s colours', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await start(page)
    expect(await looks(page)).toEqual({ scheme: 'dark', room: true })
    await page.emulateMedia({ colorScheme: 'light' })
    await expect.poll(() => looks(page)).toEqual({ scheme: 'light', room: true })
  })

  test('where a block dragged goes shows in the look\'s colour, at 3:1 or more against the page, by night and by day', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await start(page, { markdown: 'First.\n\nSecond.\n' })
    /** The line over the first word, and its contrast against what is behind the document, each layer's colour over the one under it. */
    const contrast = () => page.evaluate(() => {
      const { view } = /** @type {any} */ (globalThis).editor
      const at = view.coordsAtPos(1)
      view.dom.dispatchEvent(new DragEvent('dragover', { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true, clientX: at.left, clientY: (at.top + at.bottom) / 2 }))
      const context = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }))
      const rgba = (/** @type {Element} */ element) => {
        context.clearRect(0, 0, 1, 1)
        context.fillStyle = getComputedStyle(element).backgroundColor
        context.fillRect(0, 0, 1, 1)
        const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
        return [r, g, b, a / 255]
      }
      const layers = []
      for (let element = view.dom; element; element = element.parentElement) layers.unshift(rgba(element))
      const under = layers.reduce((below, [r, g, b, a]) => [r, g, b].map((v, k) => v * a + below[k] * (1 - a)), [255, 255, 255])
      const line = rgba(/** @type {Element} */ (document.querySelector('.prosemirror-dropcursor-inline, .prosemirror-dropcursor-block')))
      const luminance = (/** @type {number[]} */ rgb) => rgb.slice(0, 3).map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, k) => sum + c * [0.2126, 0.7152, 0.0722][k], 0)
      const [hi, lo] = [luminance(line), luminance(under)].sort((p, q) => q - p)
      return (hi + 0.05) / (lo + 0.05)
    })
    expect(await contrast()).toBeGreaterThanOrEqual(3)
    await page.emulateMedia({ colorScheme: 'light' })
    await expect.poll(contrast).toBeGreaterThanOrEqual(3)
  })

  test('Jean\'s own theme wins over the system\'s', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await start(page)
    await page.locator('#prompt').focus()
    await page.keyboard.press('ControlOrMeta+Shift+d')
    await expect.poll(() => looks(page)).toEqual({ scheme: 'dark', room: true })
  })
})

test.describe('the title and the pane', () => {
  test('a new document\'s first line is its title, a heading of the first level, and an empty document stays empty', async ({ page }) => {
    const { doc } = await start(page, { markdown: '' })
    const title = doc.locator(':scope > h1:only-child')
    await expect(title).toHaveCount(1)
    expect(await title.evaluate((h1) => parseFloat(getComputedStyle(h1).fontSize))).toBeGreaterThan(24)
    // Empty, it says what it is for, in the softer ink, and not once something is typed.
    // (WebKit gives the rule's empty data-ask too: "" "New document".)
    expect(await title.evaluate((h1) => getComputedStyle(h1, '::before').content.replace(/^"" /, ''))).toBe('"New document"')
    // Closed untouched, its file is as empty as it was.
    await page.locator('app-preview .pane-head button').last().click()
    await expect(page.locator('#doc')).toHaveCount(0)
    expect(await saved(page)).toBe('')
    await start(page, { markdown: '' })
    await at(page, 1)
    await page.keyboard.type('Plan')
    await expect(doc.locator(':scope > h1')).toHaveText('Plan')
    expect(await doc.locator(':scope > h1').evaluate((h1) => getComputedStyle(h1, '::before').content)).toBe('none')
    await page.keyboard.press('Enter')
    await page.keyboard.type('First step.')
    expect(await markdownOf(page)).toBe('# Plan\n\nFirst step.\n')
  })

  test('the first line is always the title, text alone: no "/" nor Markdown\'s kinds there, no marks nor line breaks, nothing before it, a picture pasted in it and a block let go on it going after it', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n\nSecond.\n' })
    // A document without one opens on an empty title, which isn't written.
    const title = doc.locator(':scope > h1:first-child')
    await expect(title).toHaveText('')
    await at(page, 1)
    await page.keyboard.type('/')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await page.keyboard.press('Backspace')
    await page.keyboard.type('- Plan')
    await page.keyboard.press('ControlOrMeta+b')
    await page.keyboard.type(' bold')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('!')
    await expect(title).toHaveText('- Plan bold!')
    await expect(title.locator('strong, br')).toHaveCount(0)
    expect(await markdownOf(page)).toBe('# - Plan bold!\n\nFirst.\n\nSecond.\n')
    // It is no block: Escape selects none, and no grip shows beside it.
    await page.keyboard.press('Escape')
    await expect(page.locator('.block-selected')).toHaveCount(0)
    const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await title.boundingBox())
    await page.mouse.move(box.x + 20, box.y + box.height / 2)
    await expect(page.locator('.block-handle')).toBeHidden()
    // A picture pasted in it goes on a line after it.
    await at(page, 3)
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(32, 18)
      ;/** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d')).fillRect(0, 0, 32, 18)
      const data = new DataTransfer()
      data.items.add(new File([await canvas.convertToBlob({ type: 'image/png' })], 'image.png', { type: 'image/png' }))
      ;/** @type {any} */ (globalThis).editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect.poll(() => markdownOf(page)).toMatch(/^# - Plan bold!\n\n!\[\]\(\.\.\/files\/sha256-[\da-f]{64}\.png\)\n\nFirst\.\n\nSecond\.\n$/)
    // A block dragged by its grip onto it goes after it.
    const second = /** @type {{ x: number, y: number, width: number, height: number }} */ (await doc.locator('p', { hasText: 'Second.' }).boundingBox())
    await page.mouse.move(second.x + 20, second.y + second.height / 2)
    const grip = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('.block-handle').boundingBox())
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 10, box.y + 4, { steps: 12 })
    await page.mouse.up()
    await expect.poll(() => markdownOf(page)).toMatch(/^# - Plan bold!\n\nSecond\.\n\n!\[\]/)
    // Everything selected and deleted leaves an empty title, and an empty file.
    await at(page, 3)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Delete')
    await expect(doc.locator(':scope > *')).toHaveCount(1)
    await expect(title).toHaveText('')
    expect(await markdownOf(page)).toBe('')
    expect(await problems(page)).toEqual([])
  })

  test('a document is shared as it is when Share is pressed, once sharing is found, in a task', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    await connectFakeBrain(page)
    await ask(page, 'Hello')
    await answered(page)
    await page.evaluate(async ([host, path]) => {
      const [{ app, updateSettings }, caps] = await Promise.all([import('/ui/state.js'), import('/ui/caps.js')])
      await updateSettings({ urls: { ...app.settings.value.urls, share: host } })
      await caps.unlock('share')
      await caps.unlock('documents')
      await app.fs.write(`${app.projectDir}/${path}`, `---\nformat: 1\nname: notes\nauthor: jean\n---\n# Notes\n\nFirst.\n`)
      ;(await import('/ui/preview.js')).preview({ uri: path, name: 'notes.md', title: 'notes', mimeType: 'text/markdown' }, innerWidth < 960)
    }, [SHARE_URL, PATH])
    await expect(page.locator('#doc h1')).toHaveText('Notes')
    await reach(page)
    await caretAt(page, 'First.', 6)
    await page.keyboard.type(' Second.')
    await page.locator('app-preview .pane-head .icon-group > [popovertarget^="out-"]').click()
    await page.locator('app-preview .out-menu').getByRole('button', { name: /^Share…/ }).click()
    await expect(page.locator('app-share-dialog dialog[open]')).toBeVisible()
    expect(await page.evaluate(async () => (await import('/caps/share/share.js')).sharing.value?.item)).toEqual({ text: '# Notes\n\nFirst. Second.\n' })
  })

  test('full screen: the pane fills the window, never the screen, what floats over the document over it', async ({ page }) => {
    await start(page, { markdown: 'First.\n' })
    const head = page.locator('app-preview .pane-head'), full = page.locator('app-preview[data-full]')
    await head.getByRole('button', { name: 'Full screen' }).click()
    await expect(full).toHaveCount(1)
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull()
    // Escape gives the window back, the document still open.
    await page.keyboard.press('Escape')
    await expect(full).toHaveCount(0)
    await head.getByRole('button', { name: 'Full screen' }).click()
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    const menu = page.locator('#slash-menu')
    await expect(menu).toBeVisible()
    expect(await menu.evaluate((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(x + width / 2, y + height / 2)) })).toBe(true)
    await page.keyboard.press('Backspace')
    // Its button is pressed while it fills the window; pressed again, it gives the window back.
    await expect(head.getByRole('button', { name: 'Full screen' })).toHaveAttribute('aria-pressed', 'true')
    await head.getByRole('button', { name: 'Full screen' }).click()
    await expect(full).toHaveCount(0)
  })
})

test.describe('paste', () => {
  /** A paste, its HTML read in the small sealed frame, a moment later. @param {import('@playwright/test').Page} page @param {string} html @param {string} text */
  const paste = (page, html, text) => page.evaluate(([h, t]) => {
    const data = new DataTransfer()
    data.setData('text/html', h)
    data.setData('text/plain', t)
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    const { view } = /** @type {any} */ (globalThis).editor
    view.dom.dispatchEvent(event)
    return event.defaultPrevented
  }, [html, text])

  const EXPECTED = '# Quarterly report\n\nThe **revenue** grew by *12\u00a0%* in the [third quarter](https://example.com/q3).\n\n- First point\n- Second point\n  - Nested point\n\n1. Step one\n2. Step two\n\n| Region | Sales |\n| --- | --- |\n| North | 1,200 |\n| South | 950 |\n'

  test('from Word: its heading, emphasis, link, lists and table', async ({ page }) => {
    await start(page, { markdown: '' })
    await at(page, 1)
    expect(await paste(page, await fixture('word.html'), 'Quarterly report')).toBe(true)
    await expect.poll(() => markdownOf(page)).toBe(EXPECTED)
    expect(await problems(page)).toEqual([])
  })

  test('from Google Docs: the same, from its spans and its lists inside lists', async ({ page }) => {
    await start(page, { markdown: '' })
    await at(page, 1)
    expect(await paste(page, await fixture('gdocs.html'), 'Quarterly report')).toBe(true)
    await expect.poll(() => markdownOf(page)).toBe(EXPECTED.replace('12 %', '12 %'))
  })

  test('what is pasted runs nothing and loads nothing but its pictures, without cookies nor the page\'s address, in Jean\'s own origin', async ({ page }) => {
    // Every request to the attacker's site, its headers read when the test looks. A request to a network that never
    // answers keeps them waiting, as CI's runners did, so the site refuses at once here, wherever the test runs.
    const asked = /** @type {import('@playwright/test').Request[]} */ ([])
    page.on('request', (request) => { if (request.url().includes('attacker.example')) asked.push(request) })
    await page.route('https://attacker.example/**', (route) => route.abort())
    await page.addInitScript(() => addEventListener('message', ({ data }) => { if (typeof data === 'string') (/** @type {any} */ (globalThis).pwned ??= []).push(data) }))
    await start(page, { markdown: 'Start.\n' })
    await caretAt(page, 'Start.', 6)
    const hostile = '<p>Hi <img src="https://attacker.example/x.png" onerror="parent.postMessage(\'pwned\',\'*\')"><script>parent.postMessage(\'pwned2\',\'*\')</script><a href="javascript:parent.postMessage(\'pwned3\',\'*\')">click</a> <a href="https://ok.example/">ok</a><svg onload="parent.postMessage(\'pwned4\',\'*\')"></svg><iframe src="https://attacker.example/"></iframe><style>body { display: none }</style></p>'
    await paste(page, hostile, 'Hi click ok')
    await expect.poll(() => markdownOf(page)).toContain('[ok](https://ok.example/)')
    await page.locator('#doc').click({ position: { x: 5, y: 5 } })
    await page.waitForTimeout(500)
    // Its picture, fetched to be kept and drawn from its address, with neither; never its frame.
    const sent = await Promise.all(asked.map(async (request) => ((await request.headerValue('referer')) || (await request.headerValue('cookie'))
      ? `${request.url()}, with the page's address or a cookie` : request.url())))
    expect([...new Set(sent)]).toEqual(['https://attacker.example/x.png'])
    expect(await page.evaluate(() => /** @type {any} */ (globalThis).pwned ?? [])).toEqual([])
    const text = await markdownOf(page)
    expect(text).toContain('[ok](https://ok.example/)')
    expect(text).not.toContain('javascript:')
    await expect(page.locator('body')).toBeVisible()
    expect(await problems(page)).toEqual([])
  })

  test('pictures pasted with words are kept too: fetched with no cookies nor the page\'s address and kept as the project\'s files, else drawn from where the user brought them, which the document remembers; another address is its words', async ({ page }) => {
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    // One site lets other sites read its pictures, the other shows them but refuses the read.
    await page.route('https://pictures.example/**', (route) => (route.request().url().endsWith('closed.png') && route.request().resourceType() === 'fetch' ? route.abort()
      : route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } })))
    await start(page, { markdown: 'Start.\n' })
    await caretAt(page, 'Start.', 6)
    await paste(page, '<p>Words <img src="https://pictures.example/open.png" alt="Open"> and <img src="https://pictures.example/closed.png" alt="Closed"></p>', 'Words and')
    await expect.poll(() => markdownOf(page)).toMatch(/^Start\.Words !\[Open\]\(\.\.\/files\/sha256-[\da-f]{64}\.png\) and !\[Closed\]\(https:\/\/pictures\.example\/closed\.png\)\n$/)
    await expect(page.locator('#doc app-shared.picture img')).toHaveAttribute('src', /^blob:/)
    await expect(page.locator('#doc img.picture[src="https://pictures.example/closed.png"]')).toHaveAttribute('referrerpolicy', 'no-referrer')
    await expect.poll(() => page.evaluate(async (path) => { const { app } = await import('/ui/state.js'); return (await app.fs.read(`${app.projectDir}/${path}`)) ?? '' }, PATH)).toContain('pictures: "https://pictures.example/closed.png"')
    // Jean's version drawing one from elsewhere draws its words.
    await suggest(page, `${await markdownOf(page)}\n![Else](https://elsewhere.example/y.png)\n`)
    await expect(page.locator('#doc .image-alt', { hasText: 'Else' })).toBeVisible()
    await expect(page.locator('#doc img[src*="elsewhere.example"]')).toHaveCount(0)
    expect(await problems(page)).toEqual([])
  })

  test('a picture pasted as a page copies one, as itself and as its address, is kept as the project\'s file and drawn, named as the page names it, nothing loaded from the address; copied, it pastes as a picture again', async ({ page }) => {
    const requests = /** @type {string[]} */ ([])
    page.on('request', (request) => requests.push(request.url()))
    await start(page, { markdown: 'Start.\n' })
    await caretAt(page, 'Start.', 6)
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(32, 18), context = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'))
      context.fillStyle = '#d97757'
      context.fillRect(0, 0, 32, 18)
      const data = new DataTransfer()
      data.setData('text/html', '<meta charset="utf-8"><img src="https://pictures.example/_next/image?url=card.png&w=3840&q=75" alt="An orange card"/>')
      data.items.add(new File([await canvas.convertToBlob({ type: 'image/png' })], 'image.png', { type: 'image/png' }))
      ;/** @type {any} */ (globalThis).editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    const PICTURE = /!\[An orange card\]\(\.\.\/(files\/sha256-[\da-f]{64}\.png)\)/
    await expect.poll(() => markdownOf(page)).toMatch(new RegExp(`^Start\\.${PICTURE.source}\\n$`))
    const uri = PICTURE.exec(await markdownOf(page))?.[1]
    expect(await page.evaluate(async (at) => { const { app } = await import('/ui/state.js'); return (await app.fs.readBytes(`${app.projectDir}/${at}`))?.length ?? 0 }, uri)).toBeGreaterThan(0)
    const picture = page.locator('#doc app-shared.picture')
    await expect(picture).toHaveAttribute('aria-label', 'An orange card')
    await expect(picture.locator('img')).toHaveAttribute('src', /^blob:/)
    await expect.poll(() => picture.locator('img').evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth)).toBe(32)
    // Copied, the line pastes again with its picture, read in the sealed frame as any HTML.
    await page.evaluate(async () => {
      const { TextSelection } = await import('#prosemirror')
      const { view } = /** @type {any} */ (globalThis).editor
      const data = new DataTransfer()
      data.setData('text/html', view.serializeForClipboard(view.state.doc.slice(view.state.doc.firstChild.nodeSize + 1, view.state.doc.content.size - 1)).dom.innerHTML)
      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
      view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect(picture).toHaveCount(2)
    expect(await markdownOf(page)).toBe(`Start.![An orange card](../${uri})Start.![An orange card](../${uri})\n`)
    expect(requests.filter((url) => url.includes('pictures.example'))).toEqual([])
    expect(await problems(page)).toEqual([])
  })

  /** The caret on a new empty line at the document's end. @param {import('@playwright/test').Page} page */
  const newLine = (page) => page.evaluate(async () => {
    const { TextSelection } = await import('#prosemirror')
    const { view } = /** @type {any} */ (globalThis).editor
    const tr = view.state.tr.insert(view.state.doc.content.size, view.state.schema.nodes.paragraph.create())
    view.focus()
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1)))
  })

  test('Markdown pasted as text, in a new document, is its title and its blocks, its picture kept; with ⇧ it stays text', async ({ page }) => {
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    await page.route('https://pictures.example/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }))
    await start(page, { markdown: '' })
    await at(page, 1)
    const MD = '# Trip to Lisbon\n\nA **short** plan, from [the guide](https://example.com/guide).\n\n## Days\n\n1. Alfama\n2. Belém\n\n- [ ] Tickets\n- [x] Hotel\n\n| Day | Where |\n| --- | --- |\n| 1 | Alfama |\n'
    expect(await paste(page, '', MD)).toBe(true)
    await expect(page.locator('#doc > h1')).toHaveText('Trip to Lisbon')
    await expect(page.locator('#doc h2')).toHaveText('Days')
    await expect(page.locator('#doc strong')).toHaveText('short')
    await expect(page.locator('#doc td').nth(1)).toHaveText('Alfama')
    expect(await markdownOf(page)).toBe(MD)
    // Its picture, at its address, drawn from there at once, then kept as the project's file.
    await newLine(page)
    await paste(page, '', 'See the ![map](https://pictures.example/map.png) and `the key`.')
    await expect.poll(() => markdownOf(page)).toMatch(/\nSee the !\[map\]\(\.\.\/files\/sha256-[\da-f]{64}\.png\) and `the key`\.\n$/)
    await expect(page.locator('#doc app-shared.picture')).toHaveAttribute('aria-label', 'map')
    // ⇧ pastes it as it is, lines of text.
    await newLine(page)
    await page.keyboard.down('Shift')
    await paste(page, '', '## Not a heading\n- nor a list\n- at all')
    await page.keyboard.up('Shift')
    await expect(page.locator('#doc > p', { hasText: '## Not a heading' })).toHaveCount(1)
    await expect(page.locator('#doc > p', { hasText: '- at all' })).toHaveCount(1)
    expect(await problems(page)).toEqual([])
  })

  test('a page of Markdown, as Chromium copies a text file\'s page or a code editor its lines, is read as Markdown; a code block in colours stays code', async ({ page }) => {
    await start(page, { markdown: 'Start.\n' })
    await newLine(page)
    const MD = '## Days\n\n- one\n- two'
    expect(await paste(page, `<pre style="color: rgb(0, 0, 0); font-weight: 400; white-space: pre-wrap;">${MD}</pre>`, MD)).toBe(true)
    await expect.poll(() => markdownOf(page)).toBe(`Start.\n\n${MD}\n`)
    await newLine(page)
    await paste(page, '<meta charset="utf-8"><div style="color: #cccccc; background-color: #1f1f1f; white-space: pre;"><div><span style="color: #569cd6; font-weight: bold;">### Plan</span></div><div><span>Some </span><span style="font-weight: bold;">**bold**</span></div></div>', '### Plan\nSome **bold**')
    await expect.poll(() => markdownOf(page)).toBe(`Start.\n\n${MD}\n\n### Plan\n\nSome **bold**\n`)
    await newLine(page)
    await paste(page, '<pre><span style="color: #6a737d;"># a comment</span>\necho hi</pre>', '# a comment\necho hi')
    await expect.poll(() => markdownOf(page)).toBe(`Start.\n\n${MD}\n\n### Plan\n\nSome **bold**\n\n\`\`\`\n# a comment\necho hi\n\`\`\`\n`)
    expect(await problems(page)).toEqual([])
  })

  test('⌘V pastes what the system clipboard holds into the document', async ({ page, browserName, context }) => {
    test.skip(browserName !== 'chromium', 'Playwright grants clipboard access to Chromium only; WebKit\'s pastes are covered by the paste events above')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const { doc } = await start(page, { markdown: 'Start.\n' })
    await page.evaluate(async (html) => {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob(['Quarterly report'], { type: 'text/plain' }) })])
    }, await fixture('gdocs.html'))
    await doc.click()
    await caretAt(page, 'Start.', 6)
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => markdownOf(page)).toContain('- Second point\n  - Nested point')
    expect(await markdownOf(page)).toContain('**revenue**')
  })

  test('copying from the document and pasting in Jean\'s box', async ({ page, browserName, context }) => {
    test.skip(browserName !== 'chromium', 'Playwright grants clipboard access to Chromium only')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await start(page)
    await selectText(page, 'Here is the plan')
    await page.keyboard.press('ControlOrMeta+c')
    await page.locator('#prompt').click()
    await page.keyboard.press('ControlOrMeta+v')
    await expect(page.locator('#prompt')).toHaveValue('Here is the plan')
  })
})

test.describe('keys', () => {
  test('⌘B, ⌘I, ⌘Z and ⌘⇧Z, the document\'s alone: ⌘B leaves the drawer be, in the text and in the title, and opens it from elsewhere', async ({ page }) => {
    await start(page, { markdown: 'One two three.\n' })
    const drawer = () => page.locator('.sidebar-toggle').getAttribute('aria-expanded')
    const was = await drawer()
    await selectText(page, 'two')
    await page.keyboard.press('ControlOrMeta+b')
    expect(await markdownOf(page)).toBe('One **two** three.\n')
    await page.waitForTimeout(200)
    expect(await drawer()).toBe(was)
    await at(page, 1)
    await page.keyboard.press('ControlOrMeta+b')
    await page.waitForTimeout(200)
    expect(await drawer()).toBe(was)
    await page.locator('#prompt').focus()
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(drawer).not.toBe(was)
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(drawer).toBe(was)
    await selectText(page, 'three')
    await page.keyboard.press('ControlOrMeta+i')
    expect(await markdownOf(page)).toBe('One **two** *three*.\n')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await markdownOf(page)).toBe('One **two** three.\n')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await markdownOf(page)).toBe('One two three.\n')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    expect(await markdownOf(page)).toBe('One **two** three.\n')
  })

  test('Tab indents a list\'s item, moves through a table, and otherwise leaves the editor', async ({ page, browserName }) => {
    await start(page, { markdown: '- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nAfter.\n' })
    await caretAt(page, 'two')
    await page.keyboard.press('Tab')
    expect(await markdownOf(page)).toContain('- one\n  - two')
    await page.keyboard.press('Shift+Tab')
    expect(await markdownOf(page)).toContain('- one\n- two')
    // Tab on the first item, which can't go deeper, stays in the list.
    await caretAt(page, 'one')
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('doc')
    // Tab selects the next cell's text, as a spreadsheet does: what is typed replaces it.
    await caretAt(page, 'a')
    await page.keyboard.press('Tab')
    await page.keyboard.type('B')
    await page.keyboard.press('Tab')
    await page.keyboard.type('1!')
    // From the last cell, Tab adds a row.
    await caretAt(page, '2', 1)
    await page.keyboard.press('Tab')
    await page.keyboard.type('3')
    expect(await markdownOf(page)).toContain('| a | B |\n| --- | --- |\n| 1! | 2 |\n| 3 |  |')
    // WebKit on a Mac moves the focus on ⌥Tab only, as Safari does unless Full Keyboard Access is on.
    await caretAt(page, 'After.')
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? '')).not.toBe('doc')
    expect(await markdownOf(page)).toContain('\nAfter.\n')
  })

  test('the browser\'s Format menu (iOS\'s B I U) makes text bold', async ({ page }) => {
    await start(page, { markdown: 'One two.\n' })
    await selectText(page, 'two')
    await page.evaluate(() => /** @type {any} */ (globalThis).editor.view.dom.dispatchEvent(new InputEvent('beforeinput', { inputType: 'formatBold', bubbles: true, cancelable: true })))
    expect(await markdownOf(page)).toBe('One **two**.\n')
  })

  test('Jean\'s own keys reach Jean: ⌘, from the document, Escape from the review bar', async ({ page }) => {
    const text = await sample()
    await start(page)
    await caretAt(page, 'Questions?')
    // Escape is the document's: it selects the block, and the preview stays.
    await page.keyboard.press('Escape')
    await expect(page.locator('.block-selected')).toHaveCount(1)
    await expect(page.locator('#doc')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(page.locator('app-settings dialog[open]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('app-settings dialog[open]')).toHaveCount(0)
    await suggest(page, text.replace('plan for the week', 'plan for the fortnight'))
    await page.getByRole('button', { name: 'Accept all' }).focus()
    await page.keyboard.press('Escape')
    await expect(page.locator('app-preview .pane')).toHaveCount(0)
  })
})

test.describe('focus', () => {
  test('Tab goes from Jean into the document, through the review bar when it shows, and back', async ({ page, browserName }) => {
    await start(page, { markdown: 'A paragraph.\n' })
    const [tab, back] = browserName === 'webkit' ? ['Alt+Tab', 'Alt+Shift+Tab'] : ['Tab', 'Shift+Tab']
    const close = page.locator('app-preview .pane-head button').last()
    await close.focus()
    await page.keyboard.press(tab)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await page.keyboard.press(back)
    await expect(close).toBeFocused()
    await suggest(page, 'A paragraph, changed.\n')
    // The bar first, with no arrows for one change; then the document, then the change's own row.
    await page.keyboard.press(tab)
    await expect(page.getByRole('button', { name: 'Accept all' })).toBeFocused()
    await page.keyboard.press(tab)
    await page.keyboard.press(tab)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await page.keyboard.press(tab)
    await expect(page.locator('#doc .suggest-row').getByRole('button', { name: 'Before' })).toBeFocused()
  })
})

test.describe('references and tags', () => {
  /** A document called Budget and a collection called Trips, kept by the project. @param {import('@playwright/test').Page} page */
  const keep = (page) => page.evaluate(async () => {
    const { app } = await import('/ui/state.js')
    const [budget, trips, at] = ['documents/01JAQXDOC0000000000000000B-budget.md', 'collections/01K85Z1T00000000000000000A-trips', '2026-10-21T09:00:00.000Z']
    await app.fs.write(`${app.projectDir}/${budget}`, `---\nformat: 1\nname: Budget\nauthor: user\nchanged: ${at}\n---\n# Budget\n\nRent.\n`)
    await app.fs.write(`${app.projectDir}/${trips}/collection.json`, JSON.stringify({ format: 1, id: '01K85Z1T00000000000000000A', name: 'Trips', author: 'user', created: at, changed: at, properties: [{ id: 'name', name: 'Name', type: 'text' }], views: [{ id: 'table', type: 'table' }] }))
    await app.fs.write(`${app.projectDir}/${trips}/changes.jsonl`, '')
    await (await import('/ui/caps.js')).unlock('tables')
    return [budget, trips]
  })

  test('"[[" offers the project\'s creations by name: one picked is referred to, as Obsidian writes it, and a click or Enter on it opens it; a collection is drawn where the line is, as "/" puts one (D575)', async ({ page }) => {
    await start(page, { markdown: '# Notes\n\nSee \n' })
    const [budget, trips] = await keep(page)
    const menu = page.getByRole('listbox', { name: 'Creations' })
    await caretAt(page, 'See ', 4)
    await page.keyboard.type('[[')
    await expect(menu.getByRole('option', { name: /Budget/ })).toBeVisible()
    // Escape leaves what was typed.
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('[[bud')
    await expect(menu.getByRole('option')).toHaveText([/Budget/])
    await page.keyboard.press('Enter')
    await expect.poll(() => markdownOf(page)).toBe(`# Notes\n\nSee [[${budget}|Budget]]\n`)
    const ref = page.locator('#doc .ref')
    await expect(ref).toHaveText('Budget')
    await page.keyboard.press('Enter')
    await page.keyboard.type('[[trips')
    await page.keyboard.press('Enter')
    await expect(page.locator('#doc .drawn-form app-table').getByTitle('Collection name')).toHaveValue('Trips')
    await expect.poll(() => markdownOf(page)).toBe(`# Notes\n\nSee [[${budget}|Budget]]\n\n\`\`\`table\n${trips}\n\`\`\`\n`)
    // Enter on it, selected, opens it beside the task, and so does a click.
    await page.evaluate(async () => {
      const { NodeSelection } = await import('#prosemirror')
      const { view } = /** @type {any} */ (globalThis).editor
      view.state.doc.descendants((/** @type {any} */ node, /** @type {number} */ pos) => { if (node.type.name === 'ref') view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos))) })
      view.focus()
    })
    await page.keyboard.press('Enter')
    // Beside the one being written, which writing in it kept (D635).
    await expect(page.locator('.doc h1', { hasText: 'Budget' })).toBeVisible()
    await page.goBack().catch(() => {})
    expect(await problems(page)).toEqual([])
  })

  test('#name in a line is a tag, drawn as one, the file as typed, which a click looks for among the creations; not in the title, in code or a link, of digits alone or inside a word (D576)', async ({ page }) => {
    const markdown = '# Plan #not\n\nTrip #paris and #2027-trip, #1984, C#, `#code` and [#link](https://e.x) #東京 #مدينة\n'
    const { doc } = await start(page, { markdown })
    await expect(doc.locator('.tag')).toHaveText(['#paris', '#2027-trip', '#東京', '#مدينة'])
    expect(await markdownOf(page)).toBe(markdown)
    await caretAt(page, 'Trip', 0)
    await page.keyboard.type('#todo ')
    await expect(doc.locator('.tag').first()).toHaveText('#todo')
    await expect.poll(() => markdownOf(page)).toBe(markdown.replace('Trip', '#todo Trip'))
    // A click on one opens Creations' page finding it, # and all: this document, not another without it.
    await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      await app.fs.write(`${app.projectDir}/documents/01JAQXDOC0000000000000000B-budget.md`, '---\nformat: 1\nname: Budget\nauthor: user\n---\n# Budget\n\nParis, rent.\n')
    })
    await doc.locator('.tag', { hasText: '#paris' }).click()
    await expect(page.locator('app-creations input[type="search"]')).toHaveValue('#paris')
    await expect(page.locator('app-creations .creation')).toHaveCount(1)
    await expect(page.locator(`app-creations .creation[data-path="${PATH}"]`)).toBeVisible()
  })
})

test.describe('drag and drop', () => {
  test('a piece of Jean\'s answer dragged into the document', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright brings a drag in from outside the page through Chromium\'s DevTools only')
    const { doc } = await start(page, { markdown: 'First.\n\nSecond.\n' })
    const target = /** @type {{ x: number, y: number, width: number, height: number }} */ (await doc.locator('p').last().boundingBox())
    // A drag the browser brings in, as one from Jean's conversation or another program: its data and where it is let go.
    const cdp = await page.context().newCDPSession(page)
    const data = { items: [{ mimeType: 'text/html', data: '<p>Jean\'s answer: <strong>a bold claim</strong>.</p>' }, { mimeType: 'text/plain', data: 'a bold claim' }], dragOperationsMask: 1 }
    for (const type of /** @type {const} */ (['dragEnter', 'dragOver', 'drop'])) await cdp.send('Input.dispatchDragEvent', { type, x: target.x + target.width - 2, y: target.y + target.height / 2, data })
    await cdp.detach()
    await expect.poll(() => markdownOf(page)).toContain('**a bold claim**')
  })

  test('HTML dropped from elsewhere is read in the small sealed frame too', async ({ page }) => {
    await start(page, { markdown: 'First.\n\nSecond.\n' })
    await page.evaluate(() => {
      const { view } = /** @type {any} */ (globalThis).editor
      const data = new DataTransfer()
      data.setData('text/html', 'Jean\'s answer: <strong>a bold claim</strong>.')
      const at = view.coordsAtPos(view.state.doc.content.size - 1)
      view.dom.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: at.left, clientY: (at.top + at.bottom) / 2 }))
    })
    await expect.poll(() => markdownOf(page)).toContain('**a bold claim**')
    expect(await problems(page)).toEqual([])
  })

  test('a collection dragged from Creations is held between the blocks where it is let go, drawn as its view', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n\nSecond.\n' })
    // Two collections the project keeps, one with a row.
    const [folder, other] = await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      const at = '2026-10-21T09:00:00.000Z'
      const places = await Promise.all([['01K85Z1T00000000000000000A', 'Trips', 'trips'], ['01K85Z1T00000000000000000B', 'Reading list', 'reading']].map(async ([id, name, slug]) => {
        const place = `collections/${id}-${slug}`
        await app.fs.write(`${app.projectDir}/${place}/collection.json`, JSON.stringify({ format: 1, id, name, author: 'user', created: at, changed: at, properties: [{ id: 'name', name: 'Name', type: 'text' }], views: [{ id: 'table', type: 'table' }] }))
        await app.fs.write(`${app.projectDir}/${place}/changes.jsonl`, slug === 'trips' ? `${JSON.stringify({ row: '01K80000000000000000000001', set: { name: 'Lisbon' }, at, by: 'user' })}\n` : '')
        return place
      }))
      await (await import('/ui/caps.js')).unlock('tables')
      return places
    })
    await (await openTasks(page)).getByRole('button', { name: 'Creations', exact: true }).click()
    const card = (/** @type {string} */ path) => page.locator(`app-creations .creation[data-path="${path}"]`)
    // Each kind's cards come as they are read, the latest first: all three in place, nothing moves under the drag.
    await expect(page.locator('app-creations .creation')).toHaveCount(3)
    for (const path of [folder, other, PATH]) await expect(card(path)).toHaveAttribute('draggable', 'true')
    // Let go over the first half of the first line, it goes before it, the caret at that line's start. The mouse drags it in small steps, as a hand
    // does, from near its top, which the message box floating over the page's foot doesn't cover, nudged first so that the drag starts there.
    await card(folder).hover({ position: { x: 40, y: 30 } })
    const [from, first] = /** @type {{ x: number, y: number }[]} */ (await Promise.all([card(folder).boundingBox(), doc.locator('p').first().boundingBox()]))
    await page.mouse.down()
    await page.mouse.move(from.x + 50, from.y + 40, { steps: 2 })
    await page.mouse.move(first.x + 4, first.y + 4, { steps: 12 })
    await page.mouse.up()
    await expect(doc.locator('.drawn-form app-table').getByTitle('Collection name')).toHaveValue('Trips')
    await expect.poll(() => markdownOf(page)).toBe(`\`\`\`table\n${folder}\n\`\`\`\n\nFirst.\n\nSecond.\n`)
    expect(await page.evaluate(() => { const { $from } = /** @type {any} */ (globalThis).editor.view.state.selection; return [$from.parent.textContent, $from.parentOffset] })).toEqual(['First.', 0])
    // Over the last line's end, after it, on a line of its own: the card's own dragstart fills what the drop brings (a second drag of
    // Playwright's mouse, right after one, sometimes never starts).
    await page.evaluate((path) => {
      const data = new DataTransfer(), line = /** @type {Element} */ (document.querySelector('#doc > p:last-of-type')).getBoundingClientRect()
      document.querySelector(`app-creations .creation[data-path="${path}"]`)?.dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true }))
      const at = { dataTransfer: data, bubbles: true, cancelable: true, clientX: line.right - 4, clientY: line.top + line.height / 2 }
      for (const type of ['dragover', 'drop']) document.elementFromPoint(at.clientX, at.clientY)?.dispatchEvent(new DragEvent(type, at))
    }, other)
    await expect(doc.locator('.drawn-form app-table').nth(1).getByTitle('Collection name')).toHaveValue('Reading list')
    await expect.poll(() => markdownOf(page)).toBe(`\`\`\`table\n${folder}\n\`\`\`\n\nFirst.\n\nSecond.\n\n\`\`\`table\n${other}\n\`\`\`\n`)
    // The caret on a new line after it, which the file doesn't keep while it is empty.
    expect(await page.evaluate(() => { const { selection, doc } = /** @type {any} */ (globalThis).editor.view.state; return [selection.from === doc.content.size - 1, selection.$from.parent.textContent] })).toEqual([true, ''])
    // Any other creation is a reference to it, where it is let go in a line, or on a line of its own after the title (D575).
    await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      await app.fs.write(`${app.projectDir}/documents/01JAQXDOC0000000000000000B-budget.md`, '---\nformat: 1\nname: Budget\nauthor: user\n---\n# Budget\n')
      ;(await import('/ui/creations.js')).reread()
    })
    const budget = 'documents/01JAQXDOC0000000000000000B-budget.md'
    await expect(card(budget)).toHaveAttribute('draggable', 'true')
    for (const [selector, x] of /** @type {const} */ ([['#doc > p:first-of-type', 'end'], ['#doc > h1', 'start']])) {
      await page.evaluate(([path, at, side]) => {
        // In view, as a hand lets go only where it sees: a drop before scrolled the document under its pane's head.
        /** @type {Element} */ (document.querySelector(at)).scrollIntoView({ block: 'nearest' })
        const data = new DataTransfer(), line = /** @type {Element} */ (document.querySelector(at)).getBoundingClientRect()
        document.querySelector(`app-creations .creation[data-path="${path}"]`)?.dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true }))
        const point = { dataTransfer: data, bubbles: true, cancelable: true, clientX: side === 'end' ? line.right - 2 : line.left + 2, clientY: line.top + line.height / 2 }
        for (const type of ['dragover', 'drop']) document.elementFromPoint(point.clientX, point.clientY)?.dispatchEvent(new DragEvent(type, point))
      }, [budget, selector, x])
    }
    await expect.poll(() => markdownOf(page)).toBe(`[[${budget}|Budget]]\n\n\`\`\`table\n${folder}\n\`\`\`\n\nFirst.[[${budget}|Budget]]\n\nSecond.\n\n\`\`\`table\n${other}\n\`\`\`\n`)
    // WebKit says so, now and then, when two collections' views settle in one frame: no error.
    expect((await problems(page)).filter((one) => !one.startsWith('ResizeObserver loop'))).toEqual([])
  })

  test('a picture Jean made, dragged from Creations or picked after "[[", goes in as itself, its file\'s place from the document\'s folder (D575)', async ({ page }) => {
    const { doc } = await start(page, { markdown: 'First.\n\nSecond.\n' })
    const uri = await page.evaluate(async () => {
      const { app } = await import('/ui/state.js')
      const canvas = new OffscreenCanvas(32, 18)
      ;/** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d')).fillRect(0, 0, 32, 18)
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
      const link = await (await import('/core/files.js')).addFile(app.fs, { projectDir: app.projectDir, name: 'a-black-card.png', mimeType: 'image/png', bytes, pages: ['A black card'], by: 'jean' })
      await (await import('/ui/caps.js')).unlock('pictures')
      return link.uri
    })
    await (await openTasks(page)).getByRole('button', { name: 'Creations', exact: true }).click()
    await expect(page.locator(`app-creations .creation[data-path="${uri}"]`)).toHaveAttribute('draggable', 'true')
    // Let go over the last line's end: after it, on a line of its own.
    await page.evaluate((path) => {
      const data = new DataTransfer(), line = /** @type {Element} */ (document.querySelector('#doc > p:last-of-type')).getBoundingClientRect()
      document.querySelector(`app-creations .creation[data-path="${path}"]`)?.dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true }))
      const at = { dataTransfer: data, bubbles: true, cancelable: true, clientX: line.right - 2, clientY: line.top + line.height / 2 }
      for (const type of ['dragover', 'drop']) document.elementFromPoint(at.clientX, at.clientY)?.dispatchEvent(new DragEvent(type, at))
    }, uri)
    const picture = `![A black card](../${uri})`
    await expect.poll(() => markdownOf(page)).toBe(`First.\n\nSecond.\n\n${picture}\n`)
    await expect(doc.locator('app-shared.picture img')).toHaveAttribute('src', /^blob:/)
    // "[[" offers it among the creations, and draws it where the line is.
    await caretAt(page, 'First.', 6)
    await page.keyboard.press('Enter')
    await page.keyboard.type('[[black')
    await expect(page.getByRole('listbox', { name: 'Creations' }).getByRole('option')).toHaveText([/A black card/])
    await page.keyboard.press('Enter')
    await expect.poll(() => markdownOf(page)).toBe(`First.\n\n${picture}\n\nSecond.\n\n${picture}\n`)
    await expect(doc.locator('app-shared.picture img')).toHaveCount(2)
    expect(await problems(page)).toEqual([])
  })

  test('a file dropped on the document is handed to Jean, which shares it in the conversation', async ({ page }) => {
    await start(page, { markdown: 'Text.\n' })
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(new File(['# A file'], 'dropped.md', { type: 'text/markdown' }))
      const dom = /** @type {HTMLElement} */ (document.getElementById('doc'))
      const rect = dom.getBoundingClientRect()
      dom.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: rect.left + 10, clientY: rect.top + 10 }))
    })
    await expect(page.locator('app-composer .attachments')).toContainText('dropped.md')
    expect(await markdownOf(page)).toBe('Text.\n')
  })
})

test.describe('accessibility', () => {
  test('what a screen reader reads in the document', async ({ page }) => {
    const text = await sample()
    await start(page)
    await suggest(page, text.replace('plan for the week', 'plan for the fortnight'))
    await expect(page.locator('.document')).toMatchAriaSnapshot(`
      - region "Suggested changes":
        - paragraph: A change suggested by Jean
        - button "Accept all"
        - button "Reject all"
      - 'textbox "Document: Team offsite: plan for the week"':
        - 'heading "Team offsite: plan for the fortnight" [level=1]'
        - group "A change suggested by Jean":
          - button "Before"
          - button "Accept"
          - button "Reject"
        - paragraph:
          - text: Here is the plan, built from the
          - strong: three files
        - table:
          - rowgroup:
            - row "Day Budget Owner":
              - columnheader "Day"
        - list:
          - listitem:
            - checkbox "Venue booked" [checked]
            - paragraph: Venue booked
    `)
    const editor = page.getByRole('textbox', { name: 'Document: Team offsite: plan for the week' })
    await expect(editor).toHaveAttribute('aria-multiline', 'true')
    await expect(editor.getByRole('heading', { level: 2 })).toHaveCount(6)
    await expect(editor.getByRole('table')).toHaveCount(1)
    await expect(editor.getByRole('columnheader')).toHaveCount(3)
    await expect(editor.getByRole('list')).toHaveCount(4)
    await expect(editor.getByRole('checkbox')).toHaveCount(3)
  })

  test('a line in another language says so, never in the file; a first column that names its rows heads them; Reject all and Accept all say so with an Undo, as ⌘Z', async ({ page }) => {
    const text = '# Plan\n\nProgramme de la semaine\n\nÀ faire avant de partir\n\nThe team met in Lyon.\n\nذهب الفريق إلى المدينة وعاد في المساء.\n\nチームは朝早く出発しました。\n\n| | Budget |\n|---|---|\n| Lundi | 1 240 € |\n| Mardi | 860 € |\n'
    const { doc } = await start(page, { lang: 'fr', markdown: text })
    expect(await doc.locator(':scope > p').evaluateAll((lines) => lines.map((line) => line.getAttribute('lang')))).toEqual([null, null, 'en', 'ar', 'ja'])
    await expect(doc.getByRole('rowheader')).toHaveText(['Lundi', 'Mardi'])
    await expect(doc.locator('th[scope="col"]')).toHaveCount(2)
    await suggest(page, text.replace('| Lundi', '| Lundi matin').replace('The team', 'Our team'))
    await page.getByRole('button', { name: 'Tout refuser' }).click()
    await expect(doc.locator('.suggest')).toHaveCount(0)
    await page.locator('.toast', { hasText: 'Toutes les modifications refusées' }).getByRole('button', { name: 'Annuler' }).click()
    await expect(doc.locator('.suggest')).toHaveCount(2)
    await page.getByRole('button', { name: 'Tout accepter' }).click()
    await expect(page.locator('.toast', { hasText: 'Toutes les modifications acceptées' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(doc.locator('.suggest')).toHaveCount(2)
    expect(await markdownOf(page)).toBe(text)
  })

  test('Chromium\'s own accessibility tree holds the document, in the page\'s', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP is Chromium\'s')
    await start(page, { markdown: '# Title\n\nSome **bold** text.\n' })
    const cdp = await page.context().newCDPSession(page)
    const tree = await cdp.send('Accessibility.getFullAXTree')
    const roles = tree.nodes.filter((n) => !n.ignored).map((n) => `${n.role?.value}:${n.name?.value ?? ''}`)
    expect(roles).toContain('textbox:Document: Title')
    expect(roles).toContain('heading:Title')
    await cdp.detach()
  })
})

test.describe('a phone', () => {
  test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })

  test('the document fits, a tap puts the caret, typing, the "/" menu, the bubble and Accept work', async ({ page }) => {
    const { doc } = await start(page)
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
    expect(widths.scroll).toBeLessThanOrEqual(widths.client)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    const frameAt = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('.document').boundingBox())
    expect(frameAt.width).toBeGreaterThan((page.viewportSize()?.width ?? 0) - 40)
    // A wide table scrolls in its own box.
    const table = await page.evaluate(() => { const wrap = /** @type {HTMLElement} */ (document.querySelector('.tableWrapper')); return { overflow: getComputedStyle(wrap).overflowX, inside: wrap.getBoundingClientRect().right <= document.documentElement.clientWidth + 1 } })
    expect(table).toEqual({ overflow: 'auto', inside: true })
    await doc.locator('p', { hasText: 'Questions?' }).tap()
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('doc')
    await page.keyboard.insertText('Tapped. ')
    await expect.poll(() => markdownOf(page)).toMatch(/Tapped\. /)
    // "/" on a line of its own: the menu fits on the screen, each choice a finger wide.
    await page.keyboard.press('Enter')
    await page.keyboard.insertText('/')
    const menu = page.getByRole('listbox')
    await expect(menu).toBeVisible()
    const view = /** @type {{ width: number, height: number }} */ (page.viewportSize())
    const menuAt = /** @type {{ x: number, y: number, width: number, height: number }} */ (await menu.boundingBox())
    expect(menuAt.x).toBeGreaterThanOrEqual(frameAt.x)
    expect(menuAt.x + menuAt.width).toBeLessThanOrEqual(Math.min(view.width, frameAt.x + frameAt.width) + 1)
    for (const option of await menu.getByRole('option').all()) {
      const box = await option.boundingBox()
      if (box) expect(box.height).toBeGreaterThanOrEqual(44)
    }
    await menu.getByRole('option', { name: 'To-do list' }).tap()
    await page.keyboard.insertText('Pack')
    await expect.poll(() => markdownOf(page)).toContain('- [ ] Pack')
    // A selection, as the handles leave it: the bubble below it, where the system's menu isn't, each button a finger wide.
    await selectText(page, 'Pack')
    await page.evaluate(() => { const { view } = /** @type {any} */ (globalThis).editor; document.querySelector('app-preview .view')?.scrollBy(0, view.coordsAtPos(view.state.selection.from).top - 120) })
    const bubble = page.getByRole('toolbar', { name: 'Format' })
    await expect(bubble).toBeVisible()
    const below = await page.evaluate(() => { const { view } = /** @type {any} */ (globalThis).editor; return view.coordsAtPos(view.state.selection.to).bottom })
    await expect.poll(async () => (await bubble.boundingBox())?.y ?? 0).toBeGreaterThan(below)
    for (const button of await bubble.getByRole('button').all()) expect(Math.min(...Object.values(/** @type {{ width: number, height: number }} */ (await button.boundingBox())).slice(2))).toBeGreaterThanOrEqual(44)
    await bubble.getByRole('button', { name: 'Bold' }).tap()
    await expect.poll(() => markdownOf(page)).toContain('- [ ] **Pack**')
    await suggest(page, (await markdownOf(page)).replace('plan for the week', 'plan for the fortnight'))
    const accept = doc.locator('.suggest-accept')
    const box = /** @type {{ width: number, height: number }} */ (await accept.boundingBox())
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(40)
    await accept.tap()
    await expect(doc.locator('h1')).toHaveText('Team offsite: plan for the fortnight')
  })

  test('blocks on a phone: the grip beside the block the caret is in, a finger wide; a tap selects it and opens its menu', async ({ page }) => {
    const { doc } = await start(page, { markdown: '# Plan\n\nFirst paragraph.\n\nSecond paragraph.\n' })
    const grip = page.locator('.block-handle')
    await expect(grip).toBeHidden()
    await doc.locator('p', { hasText: 'Second' }).tap()
    await expect(grip).toBeVisible()
    const at = /** @type {{ x: number, y: number, width: number, height: number }} */ (await grip.boundingBox())
    expect(Math.min(at.width, at.height)).toBeGreaterThanOrEqual(44)
    expect(at.x).toBeGreaterThanOrEqual((await page.locator('.document').boundingBox())?.x ?? 0)
    await grip.tap()
    await expect(page.locator('#doc > .block-selected')).toHaveText(['Second paragraph.'])
    const menu = page.getByRole('menu', { name: 'Block options' })
    for (const item of await menu.getByRole('menuitem').all()) expect((await item.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await menu.getByRole('menuitem', { name: 'Move up' }).tap()
    expect(await markdownOf(page)).toBe('# Plan\n\nSecond paragraph.\n\nFirst paragraph.\n')
  })
})

test.describe('out in the look here (D663)', () => {
  const LOGO = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="20"><rect width="80" height="20" fill="#2dd4bf"/></svg>').toString('base64')}`
  const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg=='
  const KIT = { tokens: { primary: '#2dd4bf', ink: '#223344', fonts: { heading: ['Georgia'], body: ['Verdana', 'sans-serif'] }, logo: LOGO, logoAt: 'bottom-start' } }

  /**
   * A document open, with a picture of the project's, and the person's design system.
   * @param {import('@playwright/test').Page} page @param {{ lang?: string, author?: string }} [options]
   */
  async function dressed(page, { lang = 'en', author = 'jean' } = {}) {
    await page.addInitScript(() => {
      const problems = /** @type {string[]} */ ((/** @type {any} */ (globalThis).problems = []))
      document.addEventListener('securitypolicyviolation', (event) => problems.push(`${event.violatedDirective} ${event.blockedURI}`))
      addEventListener('error', (event) => problems.push(event.message))
      ;/** @type {any} */ (window).printed = []
      window.print = () => { /** @type {any} */ (window).printed.push(document.querySelector('.paper-print')?.textContent ?? 'the task') }
    })
    await begin(page, lang)
    await page.evaluate(async ({ dot, path, kit, by }) => {
      const { app } = await import('/ui/state.js')
      await (await import('/ui/caps.js')).unlock('documents')
      await (await import('/ui/kit.js')).keepKit(null, kit)
      const { uri } = await (await import('/core/files.js')).addFile(app.fs, { projectDir: app.projectDir, name: 'dot.png', mimeType: 'image/png', bytes: Uint8Array.from(atob(dot), (c) => c.charCodeAt(0)), pages: [''], by: 'user' })
      const words = `# Plan\n\nSee [[documents/other.md|the budget]], and \`[[ kept ]]\`.\n\n![A dot](../${uri})\n\n| Item | Cost |\n| --- | --- |\n| Rent | 1200 |\n`
      await app.fs.write(`${app.projectDir}/${path}`, `---\nformat: 1\nname: notes\nauthor: ${by}\n---\n${words}`)
      ;(await import('/ui/preview.js')).preview({ uri: path, name: 'notes.md', title: 'notes', mimeType: 'text/markdown' }, innerWidth < 960)
    }, { dot: DOT, path: PATH, kit: KIT, by: author })
    await expect(page.locator('#doc app-shared img')).toBeVisible()
    await reach(page)
    // What a browser says of Jean's page before this, WebKit's style attributes, is no concern here.
    return /** @type {string[]} */ (await problems(page))
  }

  /** Saves it as Word from its menu, and reads the file's parts. @param {import('@playwright/test').Page} page */
  async function word(page) {
    await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.preview .out-menu').getByRole('button', { name: /^Word/ }).click()])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const files = readZip(new Uint8Array(Buffer.concat(chunks)))
    const xml = Object.fromEntries(await Promise.all(files.filter((one) => /\.(xml|rels)$/.test(one.name)).map(async (one) => [one.name, new TextDecoder().decode(await one.read())])))
    return { name: download.suggestedFilename(), xml, paths: files.map((one) => one.name) }
  }

  test('as Word from Save, in the design system: its colours and faces, its logo in its corner, its picture inside, a reference by its name; as Markdown as ever', { tag: '@chromium' }, async ({ page }) => {
    const before = await dressed(page)
    const { name, xml, paths } = await word(page)
    // Named as the document's title, not as its file was made.
    expect(name).toBe('Plan.docx')
    const colour = await page.evaluate(async () => (await import('/ui/colour.js')).readable('#2dd4bf', '#ffffff'))
    expect(xml['word/styles.xml']).toContain(`<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Arial"/><w:b/><w:bCs/><w:color w:val="${colour.slice(1)}"/>`)
    expect(xml['word/styles.xml']).toContain('<w:rPrDefault><w:rPr><w:rFonts w:ascii="Verdana" w:hAnsi="Verdana" w:cs="Arial"/><w:color w:val="223344"/>')
    expect(xml['word/document.xml']).toContain('<w:footerReference w:type="default" r:id="rIdLogo"/>')
    expect(xml['word/footer.xml']).toContain('<w:jc w:val="left"/>')
    expect(paths).toEqual(expect.arrayContaining(['word/media/logo.png', 'word/media/picture1.png']))
    expect(xml['word/document.xml']).toContain('descr="A dot"')
    expect(xml['word/document.xml']).toContain('the budget')
    expect(xml['word/document.xml']).toContain('[[ kept ]]')
    expect(xml['word/document.xml']).not.toContain('documents/other.md')
    expect(paths).toContain('docProps/custom.xml')
    await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
    const [markdown] = await Promise.all([page.waitForEvent('download'), page.locator('.preview .out-menu').getByRole('button', { name: /^Markdown/ }).click()])
    expect(markdown.suggestedFilename()).toBe('notes.md')
    expect(await problems(page)).toEqual(before)
  })

  test('what the user wrote themself says nothing of a trained model in Word, and a look changed reaches the next file', { tag: '@chromium' }, async ({ page }) => {
    await dressed(page, { author: 'user' })
    expect((await word(page)).paths).not.toContain('docProps/custom.xml')
    await page.evaluate(async () => (await import('/ui/kit.js')).keepKit(null, null))
    const { xml, paths } = await word(page)
    expect(xml['word/styles.xml']).toContain('<w:rFonts w:ascii="Calibri"')
    expect(paths).not.toContain('word/media/logo.png')
  })

  test('printed alone from Save or with ⌘P: only the document on paper, in the design system, its logo on its corner\'s side, without what Jean suggests; then gone', async ({ page }) => {
    const before = await dressed(page)
    await suggest(page, (await markdownOf(page)).replace('# Plan', '# Plan\n\nAn extra line of Jean\'s.'))
    await expect(page.locator('#doc .suggest')).toHaveCount(1)
    await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
    await page.locator('.preview .out-menu').getByRole('button', { name: /^Print or save as PDF/ }).click()
    await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).printed.length)).toBe(1)
    const printed = await page.evaluate(() => /** @type {any} */ (window).printed[0])
    expect(printed).toContain('the budget')
    expect(printed).not.toContain('An extra line')
    await page.emulateMedia({ media: 'print' })
    const sheet = page.locator('.paper-print')
    const [r, g, b] = await page.evaluate(async () => { const hex = (await import('/ui/colour.js')).readable('#2dd4bf', '#ffffff'); return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) })
    await expect.poll(() => sheet.locator('h1').evaluate((one) => getComputedStyle(one).color)).toBe(`rgb(${r}, ${g}, ${b})`)
    expect(await sheet.locator('h1').evaluate((one) => getComputedStyle(one).fontFamily)).toContain('Georgia')
    expect(await sheet.locator('.doc p').first().evaluate((one) => getComputedStyle(one).color)).toBe('rgb(34, 51, 68)')
    expect(await sheet.locator('.doc').evaluate((one) => getComputedStyle(one).fontFamily)).toContain('Verdana')
    await expect(sheet).toBeVisible()
    await expect(sheet.locator('app-shared img')).toBeVisible()
    await expect(sheet.locator('> .doc + .paper-logo.bottom-start')).toBeVisible()
    await expect(page.locator('app-shell')).toBeHidden()
    await page.evaluate(() => dispatchEvent(new Event('afterprint')))
    await expect(sheet).toHaveCount(0)
    await page.emulateMedia({ media: 'screen' })
    await expect(page.locator('#doc .suggest')).toHaveCount(1)
    // The keys, from inside the document.
    await page.locator('#doc p').first().click()
    await page.keyboard.press('ControlOrMeta+p')
    await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).printed.length)).toBe(2)
    await page.evaluate(() => dispatchEvent(new Event('afterprint')))
    expect(await problems(page)).toEqual(before)
  })

  test('what it draws: as a picture in Word, in place of its code, and drawn once more, once, on paper; code it doesn\'t draw stays code', async ({ page }) => {
    const before = await dressed(page)
    await page.evaluate(async () => { (await import('/ui/markdown.js')).declared.value = new Set(['echarts']) })
    const chart = '{"animation":false,"xAxis":{"type":"category","data":["a","b"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[1,2]}]}'
    await suggest(page, `${await markdownOf(page)}\n\`\`\`mermaid\ngraph LR\n  A --> B\n\`\`\`\n\n\`\`\`echarts\n${chart}\n\`\`\`\n\n\`\`\`js\nlet kept = 1\n\`\`\`\n`)
    await page.locator('.review').getByRole('button', { name: 'Accept all' }).click()
    // A block the caret is in shows its source, and Accept all may leave the caret in one.
    await page.locator('#doc h1').click()
    await expect(page.locator('#doc .drawn-form app-diagram img')).toBeVisible()
    await expect(page.locator('#doc .drawn-form app-chart [role="img"]')).toBeVisible()
    const { xml, paths } = await word(page)
    expect(paths).toEqual(expect.arrayContaining(['word/media/picture1.png', 'word/media/picture2.png', 'word/media/picture3.png']))
    expect(xml['word/document.xml']).not.toContain('graph LR')
    expect(xml['word/document.xml']).not.toContain('xAxis')
    expect(xml['word/document.xml']).toContain('let kept = 1')
    await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
    await page.locator('.preview .out-menu').getByRole('button', { name: /^Print or save as PDF/ }).click()
    await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).printed.length)).toBe(1)
    await page.emulateMedia({ media: 'print' })
    const sheet = page.locator('.paper-print')
    await expect(sheet.locator('app-diagram img')).toHaveCount(1)
    await expect(sheet.locator('app-diagram img')).toBeVisible()
    await expect(sheet.locator('app-chart [role="img"]')).toHaveCount(1)
    await expect(sheet.locator('app-chart [role="img"]')).toBeVisible()
    // As wide as the paper: the words and the chart, which keeps its proportions; between a Word file's margins, only while it prints.
    const margin = () => page.evaluate(() => document.adoptedStyleSheets.flatMap((one) => [...one.cssRules]).filter((rule) => rule instanceof CSSPageRule).map((rule) => /** @type {CSSPageRule} */ (rule).style.getPropertyValue('margin-top')))
    expect(await margin()).toEqual(['2.54cm'])
    await page.setViewportSize({ width: 1000, height: 700 })
    const box = await sheet.evaluate((one) => {
      const width = (/** @type {string} */ what) => /** @type {HTMLElement} */ (one.querySelector(what)).getBoundingClientRect().width, chart = /** @type {HTMLElement} */ (one.querySelector('.chart'))
      return { page: document.documentElement.clientWidth, sheet: width(':scope > .doc'), words: width('p'), canvas: width('canvas'), chart: chart.getBoundingClientRect().width, ratio: chart.getBoundingClientRect().width / chart.getBoundingClientRect().height, given: chart.style.aspectRatio }
    })
    expect(box.sheet).toBe(box.page)
    expect(box.words).toBe(box.page)
    expect(box.canvas).toBeCloseTo(box.chart, 0)
    const [wide, tall] = box.given.split('/').map(Number)
    expect(box.ratio).toBeCloseTo(wide / tall, 1)
    await page.evaluate(() => dispatchEvent(new Event('afterprint')))
    expect(await margin()).toEqual([])
    expect(await problems(page)).toEqual(before)
  })

  test('in its pane, on the design system\'s paper by day and by night, its words in its colours and faces, its logo in its corner, a day\'s logo on a plate by night; gone with the kit (D664)', async ({ page }) => {
    const before = await dressed(page)
    const tokens = { ...KIT.tokens, paper: '#fdf6e3', logoAt: 'top-end', dark: { paper: '#101820', ink: '#e8eef4', primary: '#7fdfd0' } }
    await page.evaluate(async (kit) => (await import('/ui/kit.js')).keepKit(null, { tokens: kit }), tokens)
    const view = page.locator('.view:has(> .document)'), mine = (/** @type {string} */ what, /** @type {string} */ property, /** @type {string} [pseudo] */ pseudo) => view.locator(what).first().evaluate((one, [name, at]) => getComputedStyle(one, at || undefined).getPropertyValue(name), [property, pseudo ?? ''])
    const rgb = (/** @type {string} */ hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`
    const day = await page.evaluate(async () => (await import('/ui/colour.js')).readable('#2dd4bf', '#fdf6e3'))
    await expect.poll(() => view.evaluate((one) => getComputedStyle(one).backgroundColor)).toBe('rgb(253, 246, 227)')
    expect(await mine('h1', 'color')).toBe(rgb(day))
    expect(await mine('h1', 'font-family')).toContain('Georgia')
    expect(await mine('#doc p', 'color')).toBe('rgb(34, 51, 68)')
    expect(await mine('#doc', 'font-family')).toContain('Verdana')
    expect(await mine('#doc .ref', 'color')).toBe(rgb(day))
    expect(await mine('.doc-wrap', 'background-image', '::before')).toContain('data:image/svg+xml')
    expect(await mine('.doc-wrap', 'background-color', '::before')).toBe('rgba(0, 0, 0, 0)')
    await page.evaluate(async () => { (await import('/ui/state.js')).app.chosenTheme.value = 'dark' })
    const night = await page.evaluate(async () => (await import('/ui/colour.js')).readable('#7fdfd0', '#101820'))
    await expect.poll(() => view.evaluate((one) => getComputedStyle(one).backgroundColor)).toBe('rgb(16, 24, 32)')
    expect(await mine('h1', 'color')).toBe(rgb(night))
    expect(await mine('#doc p', 'color')).toBe('rgb(232, 238, 244)')
    expect(await mine('.doc-wrap', 'background-color', '::before')).toBe('rgb(255, 255, 255)')
    await page.evaluate(async () => { (await import('/ui/state.js')).app.chosenTheme.value = 'light' })
    // Only a colour: the room's own paper and words, the colour deepened to read on them.
    const room = await view.evaluate(async (one) => { await (await import('/ui/kit.js')).keepKit(null, { tokens: { primary: '#2dd4bf' } }); await new Promise((resolve) => setTimeout(resolve, 200)); return getComputedStyle(one).backgroundColor })
    expect(room).not.toBe('rgb(253, 246, 227)')
    await page.evaluate(async () => (await import('/ui/kit.js')).keepKit(null, null))
    await expect.poll(() => mine('.doc-wrap', 'content', '::before')).toBe('none')
    expect(await problems(page)).toEqual(before)
  })

  test('a collection it holds goes as its rows: real ones in Word, a table on paper with nothing to change them by (D664)', async ({ page, browserName }) => {
    await dressed(page)
    const folder = 'collections/01K85Z1T00000000000000000Q-jobs'
    await page.evaluate(async ({ folder }) => {
      const { app } = await import('/ui/state.js'), at = '2026-10-21T09:00:00.000Z'
      await (await import('/ui/caps.js')).unlock('tables')
      await app.fs.write(`${app.projectDir}/${folder}/collection.json`, JSON.stringify({ format: 1, id: '01K85Z1T00000000000000000Q', name: 'Job applications', author: 'user', created: at, changed: at, properties: [{ id: 'name', name: 'Name', type: 'text' }, { id: 'pay', name: 'Pay', type: 'number' }], views: [{ id: 'table', type: 'table' }] }))
      await app.fs.write(`${app.projectDir}/${folder}/changes.jsonl`, `${JSON.stringify({ row: '01K80000000000000000000001', set: { name: 'Atelier | *Lune*', pay: 3100 }, at, by: 'user' })}\n`)
    }, { folder })
    await suggest(page, `${await markdownOf(page)}\n\`\`\`table\n${folder}\n\`\`\`\n`)
    await page.locator('.review').getByRole('button', { name: 'Accept all' }).click()
    await expect(page.locator('#doc .drawn-form app-table .table-grid')).toBeVisible()
    // Playwright's WebKit refuses every <select> a style attribute it doesn't have, as a collection's view holds some and draws them again.
    const refused = async (/** @type {string[]} */ all) => all.filter((one) => browserName !== 'webkit' || !one.startsWith('style-src-attr'))
    const before = await refused(await problems(page)), { xml } = await word(page), doc = xml['word/document.xml']
    expect(doc).not.toContain(folder)
    expect(doc).toContain('<w:pStyle w:val="Heading3"/>')
    expect(doc).toContain('Job applications')
    expect(doc.replace(/<[^>]+>/g, '')).toContain('Atelier | *Lune*')
    expect(doc).toContain('<w:tbl>')
    await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
    await page.locator('.preview .out-menu').getByRole('button', { name: /^Print or save as PDF/ }).click()
    await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).printed.length)).toBe(1)
    await page.emulateMedia({ media: 'print' })
    const sheet = page.locator('.paper-print')
    await expect(sheet.locator('h3')).toHaveText('Job applications')
    await expect(sheet.locator('table').last().locator('td')).toHaveText(['Atelier | *Lune*', new Intl.NumberFormat('en').format(3100)])
    await expect(sheet.locator('app-table, button, .table-tools')).toHaveCount(0)
    await page.evaluate(() => dispatchEvent(new Event('afterprint')))
    expect(await refused(await problems(page))).toEqual(before)
  })

  test('Settings offers the design system once Documents is found, Slides still unfound, once whatever else is found; it speaks of all, draws a page beside the deck, and marks what only slides show (D664)', { tag: '@chromium' }, async ({ page }) => {
    await begin(page)
    const settings = await openSettings(page, 'Appearance')
    const row = settings.getByRole('button', { name: /^Design system/ })
    await expect(row).toHaveCount(0)
    const loaded = () => page.evaluate(async () => (await import('/ui/caps.js')).loaded.peek().has('slides'))
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('documents') })
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('documents, collections, slides and designs')
    await row.click()
    await expect(settings.getByRole('heading', { name: 'Design system' })).toBeVisible()
    await expect(settings.locator('.kit-preview .deck-slide').first()).toBeAttached()
    await expect(settings.locator('.kit-sheet b')).toBeVisible()
    expect(await loaded()).toBe(false)
    await expect(settings.getByText('Slides only')).toHaveCount(2)
    await expect(settings.getByText('Printed pages and Word files stay white.')).toBeVisible()
    // The page of paper follows the colours as they are written, white whatever the kit's paper, its logo in its corner.
    await settings.getByRole('textbox', { name: /Main colour/ }).first().fill('#b4005a')
    await settings.getByRole('textbox', { name: /Main colour/ }).first().press('Tab')
    await settings.getByRole('textbox', { name: /Paper/ }).first().fill('#101820')
    await settings.getByRole('textbox', { name: /Paper/ }).first().press('Tab')
    await expect.poll(() => settings.locator('.kit-sheet b').evaluate((one) => getComputedStyle(one).color)).toBe('rgb(180, 0, 90)')
    expect(await settings.locator('.kit-sheet').evaluate((one) => getComputedStyle(one).backgroundColor)).toBe('rgb(255, 255, 255)')
    await page.evaluate(async () => { await (await import('/ui/caps.js')).unlock('slides'); await (await import('/ui/caps.js')).unlock('tables') })
    await settings.getByRole('button', { name: 'Appearance' }).first().click()
    await expect(settings.getByRole('button', { name: /^Design system/ })).toHaveCount(1)
  })

  test("Save's menu leads to the design system: the person's, or the project's where it has a look of its own, which goes over the person's (D664)", { tag: '@chromium' }, async ({ page }) => {
    await dressed(page)
    const settings = page.locator('dialog.settings')
    const leads = async () => {
      await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
      await page.locator('.preview .out-menu').getByRole('button', { name: 'Design system' }).click()
      await expect(settings.getByRole('heading', { name: 'Design system' })).toBeVisible()
      const at = await page.evaluate(async () => (await import('/ui/state.js')).app.section.peek())
      await page.keyboard.press('Escape')
      await expect(settings).toBeHidden()
      return at
    }
    const project = (/** @type {Record<string, unknown>} */ data) => page.evaluate(async (data) => {
      const { app } = await import('/ui/state.js')
      app.project.value = { ...app.project.value, data: { ...app.project.value.data, ...data } }
    }, data)
    expect(await leads()).toBe('appearance/kit')
    await project({ default: false })
    expect(await leads()).toBe('appearance/kit')
    await project({ colour: 'oklch(0.74 0.17 150)' })
    expect(await leads()).toBe('appearance/kit-project')
  })

  for (const lang of ['ar', 'ja']) test(`in ${lang}: Save's menu in its words, the file made, the print drawn`, async ({ page }) => {
    const before = await dressed(page, { lang })
    expect((await word(page)).paths).toContain('word/footer.xml')
    await page.locator('.preview .pane-head .icon-group > .icon-button[popovertarget^="out-"]').click()
    const items = page.locator('.preview .out-menu button')
    await expect(items).toHaveCount(5)
    expect(await items.first().textContent()).not.toMatch(/made\.|^Copy$/)
    expect(await items.last().textContent()).not.toMatch(/out\.|Design system/)
    await items.nth(3).click()
    await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).printed.length)).toBe(1)
    await page.evaluate(() => dispatchEvent(new Event('afterprint')))
    expect(await problems(page)).toEqual(before)
  })
})
