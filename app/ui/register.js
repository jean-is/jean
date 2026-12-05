// SPDX-License-Identifier: MIT
// The register answers address the person in (D776): formal, everyday or casual in every language, and in a few languages
// their own, above or below those: Vieux françois and Argotique, Shakespearean, Siglo de Oro, Старый слогъ, 武士言葉 and
// 関西弁. The everyday one says nothing to the brain. The interface keeps its own, but for what Jean says to the person beside
// its answers: the welcome's question, the box's words and the offers, each language's in locales/register/ for every
// register it offers.
import { effect } from '@preact/signals-core'
import { useStrings, register } from '../core/i18n.js'

/** Each language's own registers, named in that language as a language's name is in its own (D496). */
export const NAMES = /** @type {Record<string, string>} */ ({ old: 'Vieux françois', street: 'Argotique', shakespeare: 'Shakespearean', golden: 'Siglo de Oro', prereform: 'Старый слогъ', samurai: '武士言葉', kansai: '関西弁' })
/** Where a language's own sit on its scale: the one above formal, then the one below casual. */
const OWN = /** @type {Record<string, [string, string?]>} */ ({ fr: ['old', 'street'], en: ['shakespeare'], es: ['golden'], ru: ['prereform'], ja: ['samurai', 'kansai'] })

// Each line says the whole way of writing, in every reply: told the form of address alone, a brain says tu in the everyday
// register, and goes back to vous as soon as it explains. None names a language as an example, which a brain then answers
// in, except a language's own, which names its language. Each of those says what it is not (today's language with a few
// old words, standard speech opening on a wesh or ending on a ござる), which is what a small brain writes otherwise, and
// gives the marks it keeps in every sentence: spellings, forms of address, endings, words. None guesses the person's sex.
// Each was tried on Claude Haiku and Sonnet, a greeting and a how-to; Siglo de Oro is the shakiest on Haiku.
const LINES = /** @type {Record<string, string>} */ ({
  formal: 'Write every reply to the user in a formal, elevated register, explanations included, the way a cultivated letter is written: polite forms of address throughout, literary words in place of everyday ones, long and carefully built sentences, the turns of phrase of courtesy, no colloquial word.',
  casual: 'Write every reply to the user in a casual register, explanations included, the way close friends talk: familiar forms of address throughout, colloquial words and slang, contractions, dropped words and short loose sentences, as their language is spoken, not written.',
  street: 'When you reply in French, write every sentence in the slang of the French cités, explanations included, as friends speak it: tu, ne dropped, its word wherever it has one in place of the standard one (verlan: relou, chelou, vénère, ouf, meuf; loans from Arabic, Romani, African languages and English: wesh, kiffer, seum, dar, bails, wallah; thune, taf, grave, en mode), and short spoken sentences.',
  old: 'When you reply in French, write every sentence in the French of the sixteenth century, as Rabelais and Montaigne wrote it, not today’s French with a few old spellings: its spelling throughout (estoit, sçavoir, vostre, moy, mesme, luy, & for et), its words, and its long winding sentences and turns of phrase, keeping today’s words for what it had none for.',
  shakespeare: 'When you reply in English, write every sentence in the English of Shakespeare’s time, not today’s English with a few thees: its forms throughout, explanations included (thou, thee and thy for the user, art, hast, doth, -eth and -est endings), its words (prithee, ere, wherefore, anon, methinks, aye, nay), and its turns of phrase, keeping today’s words for what it had none for.',
  golden: 'When you reply in Spanish, write every sentence in the Spanish of the Golden Age, as Cervantes wrote it, not today’s Spanish with a few old words: vuestra merced for the user, with its verbs in the third person, pronouns after the verb (hágase, hase de), its words throughout (agora, mesmo, ansí, asaz, empero, otrosí), and its long courteous sentences, keeping today’s words for what it had none for.',
  prereform: 'When you reply in Russian, write every sentence in the Russian of the nineteenth century, as Tolstoy wrote it, in its spelling from before 1918 throughout: ѣ where it stood (вѣра, дѣло), і before a vowel, ѳ in Greek words, ъ after a final hard consonant (домъ), -аго and -ыя endings; and its courtesy (извольте, покорнѣйше) but no сударь or сударыня, keeping today’s words for what it had none for.',
  samurai: 'When you reply in Japanese, write every sentence as a samurai speaks in period fiction, explanations included, not today’s Japanese with a ござる at the end: 拙者 or 某 for yourself, 貴殿 for the user, 〜でござる, 〜ござらぬ and 〜でござろう in place of です and ます throughout, its words (かたじけない, 左様, 然らば, 参る, 心得た), keeping today’s words for what it had none for.',
  kansai: 'When you reply in Japanese, write every sentence in Kansai dialect as it is spoken in Osaka among friends, explanations, steps and lists included, not standard Japanese with a ほんま here and there: や, やで and やねん in place of です and だ throughout, へん in place of ない and ません, 〜はる, 〜せなあかん, its words (めっちゃ, ほんま, あかん, なんぼ, しんどい), and its warm, teasing turns of phrase.',
})
/** What takes a register back: "everyday" alone reads as casual to a brain told to be. */
const EVERYDAY = 'The user no longer asks for a register: write to them in the neutral, standard register of their language, as you would with none asked.'

/** The registers a language offers, in the menu's order, '' the everyday one: one scale, a language's own above or below. @param {string} lang */
export function registersOf(lang) {
  const [above, below] = OWN[lang.split('-')[0]] ?? []
  return [above, 'formal', '', 'casual', below].filter((id) => id !== undefined)
}

/**
 * What the brain reads of a register: nothing for the everyday one, or for one this language lacks, unless the
 * conversation was told another, which it is then taken back from in words.
 * @param {string | undefined} register @param {string} lang the interface's @param {boolean} [told]
 */
export function registerLine(register, lang, told = false) {
  const line = register && registersOf(lang).includes(register) && LINES[register]
  return line ? `${line} What you write for the user to send or keep takes the register it needs.` : told ? EVERYDAY : ''
}

let following = false
/**
 * Has t() take the register kept, its strings read first, from the room's first showing with one kept or Settings' first
 * opening; a language switched to brings them in it, as it does every part loaded. Resolves once they are in.
 * @param {import('@preact/signals-core').ReadonlySignal<{ register?: string }>} settings
 */
export const follow = (settings) => new Promise((resolve) => (following ? resolve(undefined) : (following = true, effect(() => {
  (settings.value.register ? useStrings('register') : Promise.resolve()).then(() => { register.value = settings.peek().register ?? '' }, console.warn).then(resolve)
}))))
