// SPDX-License-Identifier: MIT
// The register answers address the person in: what each language offers, and what the brain reads of it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSystemPrompt, promptState, promptRecord, frozenPrompt, changeNotes, basePromptForBudget } from '../app/core/prompt.js'
import { readFile } from 'node:fs/promises'
import { registersOf, registerLine, NAMES } from '../app/ui/register.js'
import { setLoader, useLocale, useStrings, register, t } from '../app/core/i18n.js'
import { LOCALES } from './fixtures/locales.js'

/** A language's own registers, in the menu's order, and the language each line names. */
const OWN = { fr: ['old', 'formal', '', 'casual', 'street'], en: ['shakespeare', 'formal', '', 'casual'], es: ['golden', 'formal', '', 'casual'], ru: ['prereform', 'formal', '', 'casual'], ja: ['samurai', 'formal', '', 'casual', 'kansai'] }
const LANGUAGE = /** @type {Record<string, string>} */ ({ fr: 'French', en: 'English', es: 'Spanish', ru: 'Russian', ja: 'Japanese' })
const own = Object.entries(OWN).flatMap(([lang, ids]) => ids.filter((id) => NAMES[id]).map((id) => [id, lang]))

test('every language offers formal, everyday and casual, in that order, and a few their own in the same scale, the old above and slang or dialect below', () => {
  for (const lang of LOCALES) assert.deepEqual(registersOf(lang), OWN[/** @type {keyof OWN} */ (lang.split('-')[0])] ?? ['formal', '', 'casual'], lang)
  assert.deepEqual(registersOf('fr-CA'), registersOf('fr'))
  assert.deepEqual(registersOf('pt'), ['formal', '', 'casual'], 'none for a language with none of its own')
  // Named in their own language, Vieux françois and Старый слогъ as they wrote themselves.
  assert.deepEqual(NAMES, { old: 'Vieux françois', street: 'Argotique', shakespeare: 'Shakespearean', golden: 'Siglo de Oro', prereform: 'Старый слогъ', samurai: '武士言葉', kansai: '関西弁' })
  assert.equal(own.length, Object.keys(NAMES).length, 'each named one in a language')
})

test('the everyday register says nothing; another is one line on the whole way of writing, in every reply, what is written for others keeping its own', () => {
  assert.equal(registerLine(undefined, 'fr'), '')
  assert.equal(registerLine('', 'en'), '')
  assert.equal(registerLine('loud', 'en'), '', 'an unknown one is none')
  assert.match(registerLine('formal', 'ja'), /^Write every reply to the user in a formal, elevated register, explanations included, /)
  assert.match(registerLine('casual', 'de'), /^Write every reply to the user in a casual register, explanations included, /)
  assert.match(registerLine('old', 'fr'), /^When you reply in French, write every sentence in the French of the sixteenth century, as Rabelais and Montaigne wrote it, not today’s French with a few old spellings/)
  // Told its features alone, a brain writes standard French opening on a wesh: its word takes the standard one's place.
  assert.match(registerLine('street', 'fr'), /^When you reply in French, write every sentence in the slang of the French cités, explanations included, as friends speak it: tu, ne dropped, its word wherever it has one in place of the standard one \(verlan: relou, .*\), and short spoken sentences\./)
  // The marks each keeps in every sentence: forms, spellings, endings.
  assert.match(registerLine('shakespeare', 'en'), /^When you reply in English, write every sentence in the English of Shakespeare’s time, not today’s English with a few thees: its forms throughout, explanations included \(thou, thee and thy for the user, /)
  assert.match(registerLine('golden', 'es'), /^When you reply in Spanish, write every sentence in the Spanish of the Golden Age, as Cervantes wrote it, .*vuestra merced for the user, with its verbs in the third person/)
  assert.match(registerLine('prereform', 'ru'), /^When you reply in Russian, write every sentence in the Russian of the nineteenth century, .*in its spelling from before 1918 throughout: ѣ where it stood/)
  assert.match(registerLine('samurai', 'ja'), /^When you reply in Japanese, write every sentence as a samurai speaks in period fiction, explanations included, not today’s Japanese with a ござる at the end: .*〜でござる.* in place of です and ます throughout/)
  // Told its words, Haiku slipped back to standard Japanese in a how-to: its endings take the standard ones' place, in lists too.
  assert.match(registerLine('kansai', 'ja'), /^When you reply in Japanese, write every sentence in Kansai dialect as it is spoken in Osaka among friends, explanations, steps and lists included, .*や, やで and やねん in place of です and だ throughout/)
  // None guesses the person's sex: told the Russian of Tolstoy, a brain says сударь.
  assert.match(registerLine('prereform', 'ru'), /but no сударь or сударыня/)
  // The form of address alone gets tu in the everyday register: each says the words and the sentences too.
  assert.match(registerLine('formal', 'fr'), /polite forms of address throughout, literary words .*carefully built sentences/)
  assert.match(registerLine('casual', 'fr'), /familiar forms of address throughout, colloquial words and slang, contractions, .*loose sentences/)
  // A language named as an example is one a brain then answers in: a language's own alone names its language.
  for (const lang of LOCALES) for (const register of ['formal', 'casual']) assert.doesNotMatch(registerLine(register, lang), /French|German|Japanese|English|Spanish|Russian/, `${register} in ${lang}`)
  for (const [register, lang] of own) {
    assert.match(registerLine(register, lang), new RegExp(`^When you reply in ${LANGUAGE[lang]}, write every sentence `), register)
    // Kept for its language, it is none while the interface is in another.
    assert.equal(registerLine(register, lang === 'en' ? 'fr' : 'en'), '', register)
  }
  for (const register of Object.keys(NAMES)) assert.equal(registerLine(register, 'fr-CA'), registerLine(register, 'fr'), register)
  for (const [register, lang] of [['formal', 'fr'], ['casual', 'fr'], ...own]) {
    const line = registerLine(register, lang)
    assert.match(line, / What you write for the user to send or keep takes the register it needs\.$/, register)
    assert.ok(!line.includes('\n') && line.length / 4 <= 120, `${register}: one line`)
    // No shouting (AGENTS.md).
    assert.doesNotMatch(line, /\b[A-Z]{3,}\b/, register)
    assert.doesNotMatch(line, /\b(always|only|never|must)\b/i, register)
  }
})

test('a conversation told a register is told when the everyday one comes back, in words that say standard, not everyday', () => {
  const back = 'The user no longer asks for a register: write to them in the neutral, standard register of their language, as you would with none asked.'
  assert.equal(registerLine('', 'fr', true), back)
  assert.equal(registerLine('old', 'en', true), back, 'French’s own, the interface now in English')
  assert.equal(registerLine('formal', 'fr', true), registerLine('formal', 'fr'))
})

test('the prompt holds the register right after the language, and nothing of it by default', () => {
  const line = registerLine('formal', 'fr')
  const prompt = buildSystemPrompt({ assistantName: 'Jean', uiLanguage: 'French', sections: { register: line, project: 'Bakery', instructions: 'Keep it short.' } })
  assert.ok(prompt.includes(`use French.\n</language>\n\n<register>\n${line}\n</register>\n\n<project>\nBakery\n</project>\n\n<instructions>`), prompt)
  assert.doesNotMatch(buildSystemPrompt({ assistantName: 'Jean', uiLanguage: 'French', sections: { project: 'Bakery' } }), /register/)
  assert.doesNotMatch(basePromptForBudget(), /register/)
})

test('a register chosen, changed or taken back in a conversation is a note, the prompt staying as it was', () => {
  const at = new Date(2026, 10, 28)
  const state = (/** @type {string} */ register, told = false) => {
    const sections = { register: registerLine(register, 'fr', told) }
    return { sections, state: promptState({ language: 'French', tools: [], now: at, sections }) }
  }
  const start = state('')
  assert.deepEqual(start.state, { language: 'French', date: '2026-11-28', tools: [] }, 'nothing of it kept by default')
  const system = buildSystemPrompt({ assistantName: 'Jean', uiLanguage: 'French', sections: start.sections })
  const records = [promptRecord('dev', system, start.state)]

  const old = state('old')
  const chosen = changeNotes(start.state, old.state, old.sections)
  assert.deepEqual(chosen.map((note) => note.update?.sessionUpdate === '_system_note' && note.update.text), [`The <register> section is now:\n${registerLine('old', 'fr')}`])
  records.push(...chosen)
  assert.deepEqual(changeNotes(/** @type {any} */ (frozenPrompt(records)).state, old.state, old.sections), [], 'said once')

  const told = Boolean(frozenPrompt(records)?.state.sections?.register)
  assert.equal(told, true)
  const back = state('', told)
  const taken = changeNotes(/** @type {any} */ (frozenPrompt(records)).state, back.state, back.sections)
  assert.deepEqual(taken.map((note) => note.update?.sessionUpdate === '_system_note' && note.update.text), ['The <register> section is now:\nThe user no longer asks for a register: write to them in the neutral, standard register of their language, as you would with none asked.'])
  records.push(...taken)
  assert.equal(frozenPrompt(records)?.system, system)
  assert.deepEqual(changeNotes(/** @type {any} */ (frozenPrompt(records)).state, state('', true).state, state('', true).sections), [], 'and stays said')
})

test('what Jean says beside its answers takes the register kept, where its language has it: the welcome, the box and the offers', async () => {
  setLoader(async (lang, part) => JSON.parse(await readFile(new URL(`../app/locales/${part && `${part}/`}${lang}.json`, import.meta.url), 'utf8').catch(() => 'null')))
  await useStrings('register')
  /** @param {string} lang @param {string} kept @param {string} key */
  const said = async (lang, kept, key) => { await useLocale(lang); register.value = kept; return t(key) }
  const KEYS = ['welcome.question', 'composer.placeholder', 'cap.memory.offer', 'cap.flows.inAnswer']
  for (const lang of LOCALES) {
    for (const key of KEYS) {
      const [everyday, formal, casual] = [await said(lang, '', key), await said(lang, 'formal', key), await said(lang, 'casual', key)]
      assert.equal(new Set([everyday, formal, casual]).size, 3, `${key} in ${lang}`)
    }
  }
  assert.equal(await said('fr', 'formal', 'welcome.question'), 'En quoi puis-je vous être utile\u202f?')
  assert.equal(await said('fr', 'old', 'welcome.question'), 'En quoy vous puis-je servir\u202f?')
  // Canadian French has French's own, written as it writes, with no space before the question mark.
  assert.equal(await said('fr-CA', 'old', 'welcome.question'), 'En quoy vous puis-je servir?')
  // A language's own its own words, and none while the interface is in another: the everyday one there.
  for (const [kept, lang] of [...own, ['old', 'fr-CA'], ['street', 'fr-CA']]) {
    for (const key of KEYS) {
      const text = await said(lang, kept, key)
      assert.ok(!new Set([await said(lang, '', key), await said(lang, 'formal', key), await said(lang, 'casual', key)]).has(text), `${key} ${kept} in ${lang}`)
    }
    const other = lang === 'en' ? 'fr' : 'en'
    assert.equal(await said(other, kept, 'welcome.question'), await said(other, '', 'welcome.question'), kept)
  }
  assert.match(await said('ru', 'prereform', 'welcome.question'), /ѣ/)
  assert.match(await said('ja', 'samurai', 'welcome.question'), /ござる/)
  // Its placeholders are its key's.
  assert.match(await said('en', 'casual', 'cap.people.offer'), /\{name\}|Jean/)
  register.value = ''
})
