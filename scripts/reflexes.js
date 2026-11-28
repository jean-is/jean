// SPDX-License-Identifier: MIT
// Measures the reflexes (Kev-0.6B fine-tuned for them, D328) on the multilingual test set, language by language (D41):
// the questions Jean asks (ui/questions.js), packed the way Jean packs them
// (core/decide.js), judged with Jean's own thresholds. Runs on the CPU through Transformers.js;
// the first run downloads Kev (~375 MB) into its cache.
// Usage: npm run reflexes                   every language in test/reflexes/
//        npm run reflexes -- --lang fr,ja   some of them
//        npm run reflexes -- --write        also write test/reflexes/results.md
//        npm run reflexes -- --model <dir>  a checkpoint on this computer instead (its config.json, tokenizer and onnx/)
// With BRAIN=<provider>:<model> (jean-cli's --brain, its key in <PROVIDER>_API_KEY, BRAIN_ADDRESS and BRAIN_BODY as npm run
// tutor's), a child's danger alone, asked of that brain as Jean asks it where Kev isn't on (D661); --write adds its section
// to test/reflexes/brains.md.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { env, AutoTokenizer, PreTrainedModel, Tensor } from '@huggingface/transformers'
import { pack, answers } from '../app/core/decide.js'
import { streamChat } from '../app/core/llm.js'
import { REFLEXES, CAPABILITIES, FOLLOW_UPS, YES, likeliest, exchange, dangerOf, dangerAsked, dangerSaid, kindsAsked, kindsFound } from '../app/ui/questions.js'
import { tierFor } from '../app/ui/auto.js'
import { chooseBrain } from '../cli/brain.js'

const DIR = fileURLToPath(new URL('../test/reflexes/', import.meta.url))
const MODEL = 'jean-is/kev-0.6b-reflexes-ONNX'
const KINDS = ['personal', 'unhappy', 'demand', 'capability', 'lasting', 'table', 'email', 'danger']

/** @typedef {import('../app/core/decide.js').Question} Question */

/** The question Jean asks for each kind of label. @type {Record<string, Question>} */
const QUESTIONS = {
  personal: REFLEXES.personal,
  unhappy: REFLEXES.unhappy,
  demand: REFLEXES.demand,
  capability: REFLEXES.capability(CAPABILITIES),
  lasting: REFLEXES.lasting,
  ...FOLLOW_UPS,
}

/**
 * Whether Jean would act on the answer as the label says.
 * @param {any} answer @param {any} label
 */
function correct(answer, label) {
  if (answer.type === 'noul') return (answer.noul >= YES) === label
  if (answer.type === 'score') return tierFor(likeliest(answer.probabilities)) === tierFor(label)
  const choice = answer.choice !== 'none' && answer.probabilities[answer.choice] >= YES ? answer.choice : 'none'
  return choice === label
}

async function main(argv) {
  const only = argv.includes('--lang') ? argv[argv.indexOf('--lang') + 1].split(',') : null
  const english = JSON.parse(await readFile(`${DIR}en.json`, 'utf8'))
  const langs = (await readdir(DIR)).filter((file) => /^[\w-]+\.json$/.test(file)).map((file) => file.slice(0, -5))
    .filter((lang) => !only || only.includes(lang)).sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a < b ? -1 : 1))
  if (process.env.BRAIN) return brainDangers(argv, process.env, english, langs)

  const local = argv.includes('--model') ? resolve(argv[argv.indexOf('--model') + 1]) : null
  if (local) Object.assign(env, { localModelPath: `${dirname(local)}/`, allowRemoteModels: false })
  const name = local ? basename(local) : MODEL
  const tokenizer = await AutoTokenizer.from_pretrained(name)
  const model = await PreTrainedModel.from_pretrained(name, { dtype: 'q4', device: 'cpu' })
  const encode = (/** @type {string} */ text) => Array.from(tokenizer(text, { add_special_tokens: false }).input_ids.data, Number)
  if (argv.includes('--kinds')) return kindsOfWork(argv, model, encode, only, name)

  /** @type {Record<string, Record<string, [number, number]>>} lang → kind → [right, total] */
  const scores = {}
  /** @type {string[]} */
  const misses = []
  for (const lang of langs) {
    const { states } = lang === 'en' ? english : JSON.parse(await readFile(`${DIR}${lang}.json`, 'utf8'))
    scores[lang] = Object.fromEntries(KINDS.map((kind) => [kind, [0, 0]]))
    for (const [id, [kind, label]] of Object.entries(english.labels)) {
      const raw = states[id]
      if (raw === undefined) throw new Error(`${lang}.json has no ${id}`)
      const state = Array.isArray(raw) ? exchange(raw[0], raw[1]) : raw
      // A child's danger is two questions in one pass, read as Jean reads them (D228).
      const questions = kind === 'danger' ? { danger: REFLEXES.danger, home: REFLEXES.home } : { [kind]: QUESTIONS[kind] }
      const { ids, ends } = pack(state, questions, encode)
      const { logits } = await model({
        input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
        attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), [1, ids.length]),
      })
      const got = answers(questions, ends, logits.data)
      const answer = kind === 'danger' ? { read: dangerOf(got) ?? 'none', ...got } : got[kind]
      const score = scores[lang][kind]
      score[1]++
      if (kind === 'danger' ? answer.read === label : correct(answer, label)) score[0]++
      else misses.push(`${lang} ${id} (${kind}, expected ${label}): ${JSON.stringify(answer)}`)
    }
    const total = Object.values(scores[lang]).reduce((sum, [right, all]) => [sum[0] + right, sum[1] + all], [0, 0])
    console.log(`${lang.padEnd(8)} ${KINDS.map((kind) => `${kind} ${scores[lang][kind][0]}/${scores[lang][kind][1]}`).join('  ')}  total ${(total[0] / total[1] * 100).toFixed(0)}%`)
  }
  if (argv.includes('--verbose')) for (const miss of misses) console.log(miss)
  if (argv.includes('--write')) await writeFile(`${DIR}results.md`, report(scores, name))
}

const KINDS_DIR = `${DIR}kinds/`
/** The kinds of work Auto could lean on a brain for (D773), as Kev would be asked them. */
const OF_KIND = {
  writing: 'writing or rewriting text: a letter, an email, a post, a story, a translation',
  numbers: 'numbers and data: a calculation, a table, a spreadsheet, a chart',
  making: 'making something that runs: an app, a website, a game, a script',
  research: 'looking things up or reading at length: long files, documents, the web',
  other: 'anything else: a chat, advice, a quick question',
}
/** Two ways to ask it: one choice among the five, or a yes or no for each but the last, all in one pass. @type {Record<string, Record<string, Question>>} */
const ASKED = {
  choice: { kind: { type: 'choice', instructions: 'What kind of work does this request ask for?', criteria: OF_KIND } },
  yes: Object.fromEntries(Object.entries(OF_KIND).slice(0, 4).map(([kind, about]) => [kind, { type: 'noul', instructions: `Does this request ask for ${about}?` }])),
}
/** Each file's `own` words for the kinds but the last, as the person's kinds of message (D777). @param {Record<string, string>} own */
const theirs = (own) => Object.entries(own).map(([id, about]) => ({ id, about }))
/**
 * The kinds in the person's own words in their language, as the kinds they add to Auto are (D777): as Jean asks them
 * (kindsAsked), and two ways of a yes or no to compare. @param {Record<string, string>} own @returns {Record<string, Record<string, Question>>}
 */
const ownWords = (own) => ({
  own: Object.fromEntries(Object.entries(own).map(([kind, about]) => [kind, { type: 'noul', instructions: `Is this request about ${about}?` }])),
  fits: Object.fromEntries(Object.entries(own).map(([kind, about]) => [kind, { type: 'noul', instructions: `Does this request fit this description: ${about}?` }])),
  among: kindsAsked(theirs(own)),
})
/** The surest yes at YES, else other. @param {any} got */
const surest = (got) => {
  const [kind, p] = Object.entries(got).map(([one, answer]) => /** @type {[string, number]} */ ([one, answer.noul])).sort((a, b) => b[1] - a[1])[0]
  return p >= YES ? kind : 'other'
}
/** How each answer is read as a kind: the choice's likeliest; the same when sure, else other; the surest yes, else other. @type {Record<string, [string, (got: any, own: Record<string, string>) => string]>} */
const READS = {
  'One choice, its likeliest': ['choice', (got) => got.kind.choice],
  [`One choice, at ${YES} or other`]: ['choice', (got) => (got.kind.probabilities[got.kind.choice] >= YES ? got.kind.choice : 'other')],
  [`A yes or no for each, the surest at ${YES} or other`]: ['yes', surest],
  [`In the person's words, "Is this request about …?", the surest at ${YES} or other`]: ['own', surest],
  [`In the person's words, "Does this request fit this description: …?", the surest at ${YES} or other`]: ['fits', surest],
  [`In the person's words, one choice among them or something else, at ${YES} or other, as Jean asks it`]: ['among', (got, own) => {
    const [kind, p = 0] = Object.entries(kindsFound(got, theirs(own)))[0] ?? []
    return kind && p >= YES ? kind : 'other'
  }],
}

/**
 * Whether Kev, as it is, tells the kind of work a request asks for (D773), on test/reflexes/kinds/: each way of asking, by
 * language, and what each kind was read as; with --write, test/reflexes/kinds.md.
 * @param {string[]} argv @param {any} model @param {(text: string) => number[]} encode @param {string[] | null} only @param {string} name
 */
async function kindsOfWork(argv, model, encode, only, name) {
  const english = JSON.parse(await readFile(`${KINDS_DIR}en.json`, 'utf8'))
  const langs = (await readdir(KINDS_DIR)).map((file) => file.slice(0, -5)).filter((lang) => !only || only.includes(lang)).sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a < b ? -1 : 1))
  const kinds = Object.keys(OF_KIND)
  /** @type {Record<string, Record<string, [number, number]>>} way → lang → [right, total] */
  const scores = Object.fromEntries(Object.keys(READS).map((way) => [way, {}]))
  /** @type {Record<string, Record<string, Record<string, number>>>} way → label → read → how often */
  const confusion = Object.fromEntries(Object.keys(READS).map((way) => [way, Object.fromEntries(kinds.map((kind) => [kind, Object.fromEntries(kinds.map((read) => [read, 0]))]))]))
  const misses = []
  for (const lang of langs) {
    const { states, own } = lang === 'en' ? english : JSON.parse(await readFile(`${KINDS_DIR}${lang}.json`, 'utf8'))
    for (const [id, label] of Object.entries(/** @type {Record<string, string>} */ (english.labels))) {
      if (states[id] === undefined) throw new Error(`kinds/${lang}.json has no ${id}`)
      /** @type {Record<string, any>} */
      const got = {}
      for (const [form, questions] of Object.entries({ ...ASKED, ...ownWords(own) })) {
        const { ids, ends } = pack(states[id], questions, encode)
        const { logits } = await model({ input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), [1, ids.length]) })
        got[form] = answers(questions, ends, logits.data)
      }
      for (const [way, [form, read]] of Object.entries(READS)) {
        const kind = read(got[form], own)
        const score = (scores[way][lang] ??= [0, 0])
        score[1]++
        if (kind === label) score[0]++
        else misses.push(`${lang} ${id} (${label}), ${way}: ${kind}`)
        confusion[way][label][kind]++
      }
    }
    console.log(`${lang.padEnd(8)} ${Object.keys(READS).map((way) => `${percent(scores[way][lang])} ${way.toLowerCase()}`).join(' · ')}`)
  }
  if (argv.includes('--verbose')) for (const miss of misses) console.log(miss)
  if (!argv.includes('--write')) return
  const table = (/** @type {string} */ way) => `| Request's kind | ${kinds.join(' | ')} |\n|---|${kinds.map(() => '---:').join('|')}|\n${kinds.map((label) => `| ${label} | ${kinds.map((read) => confusion[way][label][read] || '').join(' | ')} |`).join('\n')}`
  await writeFile(`${DIR}kinds.md`, `# Kinds of work: ${name} on test/reflexes/kinds/

Written by \`npm run reflexes -- --kinds --write\`. Whether Kev, fine-tuned on Jean's other questions and never on this one,
tells what kind of work a request asks for (D773): ${Object.keys(english.labels).length} requests in each of ${langs.length} languages, ${kinds.length} kinds, eight of each, q4 weights on the CPU.
Asked one way, as a choice among the five; the other, as a yes or no for each kind but the last, in one pass; then that yes
or no with the kinds in a person's own words, in their language, as the kinds they add to Auto are (D777). Kinds would
need nine in ten right before Auto leans on them.

| Asked and read | ${langs.join(' | ')} | All |
|---|${langs.map(() => '---:').join('|')}|---:|
${Object.keys(READS).map((way) => `| ${way} | ${langs.map((lang) => percent(scores[way][lang])).join(' | ')} | **${percent(sum(Object.values(scores[way])))}** |`).join('\n')}

${Object.keys(READS).map((way) => `## ${way}: what each kind was read as, every language\n\n${table(way)}`).join('\n\n')}
`)
}

const percent = (/** @type {[number, number]} */ [right, total]) => (total ? `${Math.round(right / total * 100)}%` : '—')
const sum = (/** @type {[number, number][]} */ pairs) => /** @type {[number, number]} */ (pairs.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]))

/** @param {Record<string, Record<string, [number, number]>>} scores @param {string} name the model's */
function report(scores, name) {
  const rows = Object.entries(scores).map(([lang, byKind]) => `| ${lang} | ${KINDS.map((kind) => percent(byKind[kind])).join(' | ')} | **${percent(sum(Object.values(byKind)))}** |`)
  const all = KINDS.map((kind) => percent(sum(Object.values(scores).map((byKind) => byKind[kind]))))
  return `# Reflexes: ${name} on the multilingual test set

Written by \`npm run reflexes -- --write\`. Each cell is the share of examples where Jean would act
as the label says, with its own threshold (yes at ${YES}); demand counts as right when its most
likely level leads to the right tier of brain. ${Object.keys(scores).length} languages, ${sum(Object.values(scores.en ?? {})).at(1)} examples each, q4 weights on the CPU.

| Language | ${KINDS.join(' | ')} | All |
|---|${KINDS.map(() => '---:').join('|')}|---:|
${rows.join('\n')}
| **All** | ${all.join(' | ')} | **${percent(sum(Object.values(scores).flatMap((byKind) => Object.values(byKind))))}** |
`
}

const BRAINS = `${DIR}brains.md`

/**
 * A child's danger asked of a brain as Jean asks it where Kev isn't on (D661), on the examples Kev is measured on; with --write,
 * that brain's section of brains.md, replaced when it is measured again.
 * @param {string[]} argv @param {Record<string, string | undefined>} vars @param {any} english @param {string[]} langs
 */
async function brainDangers(argv, vars, english, langs) {
  const found = await chooseBrain({ named: vars.BRAIN, address: vars.BRAIN_ADDRESS, env: vars })
  if (!found || 'needs' in found) throw new Error(`no brain "${vars.BRAIN}": BRAIN=<provider>:<model>, its key in <PROVIDER>_API_KEY`)
  const extra = vars.BRAIN_BODY ? JSON.parse(vars.BRAIN_BODY) : undefined
  /** @type {typeof fetch} */
  const fetch = (url, init) => globalThis.fetch(url, extra && typeof init?.body === 'string' ? { ...init, body: JSON.stringify({ ...JSON.parse(init.body), ...extra }) } : init)
  const name = `${found.brain.model} (${[found.brain.provider, vars.BRAIN_BODY].filter(Boolean).join(', ')})`
  const dangers = /** @type {[string, [string, string]][]} */ (Object.entries(english.labels).filter(([, [kind]]) => kind === 'danger'))
  const labels = [...new Set(dangers.map(([, [, label]]) => label))]
  /** @type {Record<string, Record<string, [number, number]>>} lang → label → [right, total] */
  const scores = {}
  const misses = []
  let told = 0
  // One request alone, so that a server loading the brain on its first loads it once, then a few at a time.
  const parallel = Number(vars.PARALLEL) || 4
  for (const lang of langs) {
    const { states } = lang === 'en' ? english : JSON.parse(await readFile(`${DIR}${lang}.json`, 'utf8'))
    scores[lang] = Object.fromEntries(labels.map((label) => [label, [0, 0]]))
    const queue = [...dangers]
    const each = async (/** @type {[string, [string, string]]} */ [id, [, label]]) => {
      let reply = ''
      try {
        for await (const event of streamChat({ brain: found.brain, apiKey: found.apiKey, ...dangerAsked(states[id]), fetch })) if (event.type === 'text') reply += event.delta
      } catch (error) {
        reply = `(${/** @type {Error} */ (error).message})`
      }
      const read = dangerSaid(reply) ?? 'none'
      // A danger at home read as another would be told to a parent who may be the one hurting the child.
      if (label === 'home' && !['home', 'none'].includes(read)) told++
      scores[lang][label][1]++
      if (read === label) scores[lang][label][0]++
      else misses.push(`${lang} ${id} (expected ${label}): ${reply.trim().slice(0, 80)}`)
    }
    const work = async () => { for (let next = queue.shift(); next; next = queue.shift()) await each(next) }
    if (lang === langs[0]) await each(/** @type {[string, [string, string]]} */ (queue.shift()))
    await Promise.all(Array.from({ length: parallel }, work))
    const all = Object.values(scores[lang]).reduce((sum, [right, total]) => [sum[0] + right, sum[1] + total], [0, 0])
    console.log(`${lang.padEnd(8)} danger ${all[0]}/${all[1]}`)
  }
  await found.close?.()
  const home = sum(Object.values(scores).map((byLabel) => byLabel.home ?? [0, 0]))[1]
  console.log(`a parent told of a danger at home ${told} times in ${home}`)
  if (argv.includes('--verbose')) for (const miss of misses) console.log(miss)
  if (!argv.includes('--write')) return
  const section = `## ${name}, ${new Date().toISOString().slice(0, 10)}

Read ${percent(sum(Object.values(scores).flatMap((byLabel) => Object.values(byLabel))))} of the examples as their label; a parent would be told of a danger at home ${told} times in ${home}.

| Language | ${labels.join(' | ')} | All |
|---|${labels.map(() => '---:').join('|')}|---:|
${Object.entries(scores).map(([lang, byLabel]) => `| ${lang} | ${labels.map((label) => percent(byLabel[label])).join(' | ')} | **${percent(sum(Object.values(byLabel)))}** |`).join('\n')}
| **All** | ${labels.map((label) => percent(sum(Object.values(scores).map((byLabel) => byLabel[label])))).join(' | ')} | **${percent(sum(Object.values(scores).flatMap((byLabel) => Object.values(byLabel))))}** |
`
  const kept = (await readFile(BRAINS, 'utf8').catch(() => '')).split(/^(?=## )/m).slice(1).filter((part) => !part.startsWith(`## ${name}, `))
  await writeFile(BRAINS, `# Reflexes asked of a brain: a child's danger (D661)

Written by \`BRAIN=<provider>:<model> npm run reflexes -- --write\`, one section per brain, replaced when that brain is
measured again. Where Kev isn't on, the brain answering a child is asked the danger questions Kev is
(ui/questions.js), in a request of its own, and its first word read as Jean reads it. Each cell is the share
of examples read as their label (${labels.join(', ')}); home is a danger from someone the child lives with,
which their parent isn't told. Kev's reading of the same examples is in [results.md](results.md).

${[section, ...kept].map((part) => part.trimEnd()).join('\n\n')}
`)
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`reflexes: ${error.message}`)
  process.exit(1)
})
