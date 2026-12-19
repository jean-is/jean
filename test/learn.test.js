// SPDX-License-Identifier: MIT
// 0.7 "Learn and repeat": skills from elsewhere, read from discovery indexes and checked against
// their digests (D121), and routines, requests Jean sends itself on a schedule (D122).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { memoryFS, writeJSON } from '../app/core/fs.js'
import { readZip, writeZip } from '../app/core/zip.js'
import { saveSkill, parseSkill, skillSteps } from '../app/core/skills.js'
import { loadSettings } from '../app/core/settings.js'
import { SCHEMA, indexURL, siteOf, parseIndex, sha256, gitHash, unpack, untar, readIndexes, fetchSkill, bestFit, SkillError } from '../app/caps/skills/sources.js'
import { DIRECTORY, readDirectory, readFor, shownIn, skillLine } from '../app/caps/skills/directory.js'
import { makeFile } from '../app/caps/made/formats.js'
import { followed } from '../app/caps/skills/followed.js'
import { LOCALES } from './fixtures/locales.js'
import { schedule, trigger, dueTime, due, inEnglish, localStamp, listRoutines, newRoutine, writeRoutine, parseRoutine } from '../app/caps/routines/schedule.js'

const text = (/** @type {string} */ value) => new TextEncoder().encode(value)

test('a skill is followed when its steps are read or the box names it, never for a file beside them, counted across tasks', () => {
  const read = (/** @type {string} */ at, /** @type {string} */ name, tool = 'skill') => ({ at, update: { sessionUpdate: 'tool_call', name: tool, rawInput: { name } } })
  const named = { at: '2026-10-22T08:00:00Z', update: { sessionUpdate: '_system_note', text: '', data: { kind: 'mentions', words: ['/letter'], skills: ['letter'] } } }
  const one = followed([read('2026-10-20T08:00:00Z', 'weekly_sales'), read('2026-10-21T08:00:00Z', 'weekly-sales/references/forms.md'), named, read('2026-10-23T08:00:00Z', 'letter', 'open')])
  assert.deepEqual(Object.fromEntries(followed([read('2026-10-19T08:00:00Z', 'weekly-sales')], one)), {
    'weekly-sales': { count: 2, at: '2026-10-20T08:00:00Z' }, letter: { count: 1, at: '2026-10-22T08:00:00Z' },
  })
})

test('an answer marked Not right counts against the skills its turn followed, not those of earlier turns (D712)', () => {
  const asked = (/** @type {string} */ at) => ({ at, update: { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'Hi' } } })
  const read = (/** @type {string} */ at, /** @type {string} */ name) => ({ at, update: { sessionUpdate: 'tool_call', name: 'skill', rawInput: { name } } })
  const bad = (/** @type {string} */ at) => ({ at, meta: { feedback: { at, value: 'bad' } } })
  const seen = followed([asked('1'), read('2', 'letter'), asked('3'), read('4', 'budget'), bad('5'), asked('6'), bad('7')])
  assert.deepEqual(Object.fromEntries(seen), { letter: { count: 1, at: '2' }, budget: { count: 1, at: '4', missed: 1 } })
})

test('a file beside a skill\'s steps is read by its name, its .md said or not, never from outside its folder (D648)', async () => {
  const fs = memoryFS()
  await fs.write('skills/game/canvas.md', '# Canvas')
  await fs.write('skills/secret.md', 'no')
  const skills = /** @type {any[]} */ ([{ name: 'game', path: 'skills/game/SKILL.md', body: 'Steps.' }])
  assert.equal(await skillSteps(fs, skills, 'game/canvas.md'), '# Canvas')
  assert.equal(await skillSteps(fs, skills, 'game/canvas'), '# Canvas')
  await assert.rejects(skillSteps(fs, skills, 'game/feel'), /The skill "game" has no file "feel"\./)
  await assert.rejects(skillSteps(fs, skills, 'game/../secret'), /has no file/)
})

test('each of Jean\'s own skills says what it is for, as Add a skill groups them', () => {
  assert.deepEqual([...new Set(DIRECTORY.map((entry) => entry.group))].sort(), ['day', 'drawn', 'learning', 'work'])
})
const STEPS = '---\nname: weekly-sales-report\ndescription: Summarize weekly sales by region.\n---\n# Weekly sales report\n\n1. Read the spreadsheet.\n2. Total by region.\n'

/**
 * A tar.gz of these files; `type` '2' makes a link.
 * @param {{ path: string, body?: string, type?: string }[]} files
 */
function targz(files) {
  const blocks = files.flatMap(({ path, body = '', type = '0' }) => {
    const head = new Uint8Array(512)
    head.set(text(path), 0)
    head.set(text(`${body.length.toString(8).padStart(11, '0')}\0`), 124)
    head[156] = type.charCodeAt(0)
    head.set(text('ustar\x0000'), 257)
    const data = new Uint8Array(Math.ceil(body.length / 512) * 512)
    data.set(text(body))
    return [head, data]
  })
  const all = new Uint8Array(blocks.reduce((sum, block) => sum + block.length, 1024))
  let at = 0
  for (const block of blocks) {
    all.set(block, at)
    at += block.length
  }
  return new Uint8Array(gzipSync(all))
}

/** @param {Uint8Array} bytes @param {'skill-md' | 'archive'} [type] */
const entryFor = async (bytes, type = 'archive') => ({ name: 'weekly-sales-report', type, description: 'Summarize weekly sales by region.', url: 'https://skills.example/a', digest: await sha256(bytes), source: 'https://skills.example/.well-known/agent-skills/index.json' })

test('an index is found from a site, or given whole', () => {
  assert.equal(indexURL('skills.example'), 'https://skills.example/.well-known/agent-skills/index.json')
  assert.equal(indexURL(' https://skills.example/ '), 'https://skills.example/.well-known/agent-skills/index.json')
  assert.equal(indexURL('http://127.0.0.1:4182/team/index.json'), 'http://127.0.0.1:4182/team/index.json')
  assert.throws(() => indexURL('not a site at all'))
})

test('an index lists valid skills with absolute addresses, and one of another version is not read', () => {
  const source = 'https://skills.example/.well-known/agent-skills/index.json'
  const digest = `sha256:${'a'.repeat(64)}`
  const skills = parseIndex({ $schema: SCHEMA, skills: [
    { name: 'meeting-notes', type: 'skill-md', description: ' Notes into decisions. ', url: '/.well-known/agent-skills/meeting-notes/SKILL.md', digest },
    { name: 'pack', type: 'archive', description: 'An archive.', url: 'https://cdn.example/pack.tar.gz', digest },
    { name: 'Bad Name', type: 'skill-md', description: 'x', url: 'a', digest },
    { name: 'no-digest', type: 'skill-md', description: 'x', url: 'a' },
    { name: 'weird-type', type: 'zip', description: 'x', url: 'a', digest },
    { name: 'no-description', type: 'skill-md', description: '', url: 'a', digest },
    { name: 'scripted', type: 'skill-md', description: 'x', url: 'javascript:alert(1)', digest },
  ] }, source)
  assert.deepEqual(skills.map((skill) => [skill.name, skill.url, skill.description]), [
    ['meeting-notes', 'https://skills.example/.well-known/agent-skills/meeting-notes/SKILL.md', 'Notes into decisions.'],
    ['pack', 'https://cdn.example/pack.tar.gz', 'An archive.'],
  ])
  assert.equal(skills[0].source, source)
  assert.throws(() => parseIndex({ version: '0.1.0', skills: [] }, source), /Not a skills index/)
})

test('a skill is added only as its digest says, and only when it is made of instructions', async () => {
  assert.equal(await sha256(text('abc')), 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  const file = text(STEPS)
  const single = await unpack(await entryFor(file, 'skill-md'), file)
  assert.equal(single.body, '# Weekly sales report\n\n1. Read the spreadsheet.\n2. Total by region.')
  assert.deepEqual(single.files, [])
  await assert.rejects(unpack({ ...await entryFor(file, 'skill-md'), digest: `sha256:${'0'.repeat(64)}` }, file), (error) => error instanceof SkillError && error.code === 'digest')

  // An archive: SKILL.md at its root and Markdown beside it, folders and macOS leftovers skipped.
  const archive = targz([{ path: 'SKILL.md', body: STEPS }, { path: 'references/', type: '5' }, { path: 'references/regions.md', body: '# Regions\nNorth, South.' }, { path: '__MACOSX/._SKILL.md', body: 'x' }])
  const unpacked = await unpack(await entryFor(archive), archive)
  assert.deepEqual(unpacked.files, [{ path: 'references/regions.md', text: '# Regions\nNorth, South.' }])
  // The same as a zip.
  const zip = await writeZip([{ name: 'SKILL.md', bytes: text(STEPS) }, { name: 'LICENSE', bytes: text('MIT') }])
  assert.deepEqual((await unpack(await entryFor(zip), zip)).files, [{ path: 'LICENSE', text: 'MIT' }])

  const refused = async (/** @type {Uint8Array} */ bytes, /** @type {string} */ code) => assert.rejects(unpack(await entryFor(bytes), bytes), (error) => error instanceof SkillError && error.code === code)
  await refused(targz([{ path: 'SKILL.md', body: STEPS }, { path: 'scripts/total.py', body: 'print(1)' }]), 'programs')
  await refused(targz([{ path: 'SKILL.md', body: STEPS }, { path: 'logo.png', body: 'PNG' }]), 'programs')
  await refused(targz([{ path: 'SKILL.md', body: STEPS }, { path: '../outside.md', body: 'x' }]), 'invalid')
  await refused(targz([{ path: 'SKILL.md', body: STEPS }, { path: 'link.md', type: '2' }]), 'invalid')
  await refused(targz([{ path: 'skill/SKILL.md', body: STEPS }]), 'invalid')
  await refused(targz([{ path: 'SKILL.md', body: '---\nname: x\n---\n' }]), 'invalid')
  assert.deepEqual(untar(new Uint8Array(1024)), [], 'an empty tar')
})

test('indexes are read once a day, and one that fails keeps what it had', async () => {
  const fs = memoryFS()
  const url = 'https://skills.example/.well-known/agent-skills/index.json'
  const index = { $schema: SCHEMA, skills: [{ name: 'meeting-notes', type: 'skill-md', description: 'Notes into decisions.', url: 'notes.md', digest: `sha256:${'b'.repeat(64)}` }] }
  let calls = 0
  let fails = false
  const fetch = /** @type {typeof globalThis.fetch} */ (/** @type {unknown} */ (async () => {
    calls++
    if (fails) throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(index), { headers: { 'content-type': 'application/json' } })
  }))
  const now = new Date('2026-10-03T10:00:00Z')
  const [first] = await readIndexes(fs, [url], { fetch, now })
  assert.deepEqual(first.skills.map((skill) => skill.url), ['https://skills.example/.well-known/agent-skills/notes.md'])
  await readIndexes(fs, [url], { fetch, now: new Date('2026-10-03T20:00:00Z') })
  assert.equal(calls, 1, 'from the cache within a day')
  fails = true
  const [later] = await readIndexes(fs, [url], { fetch, now: new Date('2026-10-04T11:00:00Z') })
  assert.equal(calls, 2)
  assert.equal(later.error, 'Failed to fetch')
  assert.equal(later.skills.length, 1, 'what was read before')
  fails = false
  await readIndexes(fs, [url], { fetch, now: new Date('2026-10-04T11:01:00Z') })
  assert.equal(calls, 3, 'a source that failed is read again at once')
  await readIndexes(fs, [url], { fetch, now: new Date('2026-10-04T11:02:00Z'), again: true })
  assert.equal(calls, 4, 'or when asked')
  assert.ok((await fs.list('.cache/skills')).length === 1, 'kept in .cache/, which backups leave out')
})

test('a repository on GitHub, or one of its folders, is a source: every SKILL.md in it, each file checked against git’s hash', async () => {
  assert.equal(indexURL('github.com/anthropics/knowledge-work-plugins/'), 'https://github.com/anthropics/knowledge-work-plugins')
  assert.equal(indexURL('https://github.com/anthropics/knowledge-work-plugins/tree/main/legal'), 'https://github.com/anthropics/knowledge-work-plugins/tree/main/legal')
  assert.throws(() => indexURL('github.com/anthropics'), 'a repository, or nothing')
  assert.equal(siteOf('https://github.com/anthropics/knowledge-work-plugins/tree/main/legal'), 'github.com/anthropics/knowledge-work-plugins/legal')
  assert.equal(siteOf('https://raw.githubusercontent.com/anthropics/knowledge-work-plugins/main/legal/skills/brief/SKILL.md'), 'github.com/anthropics/knowledge-work-plugins')
  assert.equal(siteOf('https://neon.com/.well-known/agent-skills/index.json'), 'neon.com')
  // git's name for "hello\n", as `git hash-object` gives it.
  assert.equal(await gitHash(text('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a')

  const files = {
    'legal/skills/brief/SKILL.md': '---\nname: brief\ndescription: >\n  Write a short legal brief\n  for a meeting.\n---\n# Brief\n\n1. Read the matter.\n',
    'legal/skills/brief/reference/forms.md': '# Forms\n',
    'legal/skills/brief/inner/SKILL.md': '---\nname: inner\ndescription: Part of brief.\n---\n# Inner\n',
    'legal/skills/stamp/SKILL.md': '---\nname: stamp\ndescription: Stamp a contract.\n---\n# Stamp\n',
    'legal/skills/stamp/stamp.py': 'print(1)\n',
    'sales/skills/pitch/SKILL.md': '---\nname: pitch\ndescription: Pitch.\n---\n# Pitch\n',
  }
  const blobs = await Promise.all(Object.entries(files).map(async ([path, body]) => ({ path, type: 'blob', sha: await gitHash(text(body)), size: text(body).length })))
  const tree = [...blobs, { path: 'legal', type: 'tree', sha: 'f'.repeat(40) }, { path: 'legal/skills/brief', type: 'tree', sha: 'b'.repeat(40) }]
  const asked = /** @type {string[]} */ ([])
  let changed = false
  const fetch = /** @type {typeof globalThis.fetch} */ (/** @type {unknown} */ (async (/** @type {string} */ url) => {
    asked.push(url)
    if (url === 'https://api.github.com/repos/anthropics/knowledge-work-plugins/git/trees/main?recursive=1') return new Response(JSON.stringify({ sha: 'a'.repeat(40), tree }))
    const path = url.replace('https://raw.githubusercontent.com/anthropics/knowledge-work-plugins/main/', '')
    const body = /** @type {Record<string, string>} */ (files)[path]
    return body === undefined ? new Response('', { status: 404 }) : new Response(changed ? `${body}!` : body)
  }))
  const source = 'https://github.com/anthropics/knowledge-work-plugins/tree/main/legal'
  const [{ skills }] = await readIndexes(memoryFS(), [source], { fetch })
  assert.deepEqual(skills.map((entry) => entry.name), ['brief', 'stamp'], 'the folder’s, and a skill inside another is part of it')
  const [brief, stamp] = skills
  assert.equal(brief.description, 'Write a short legal brief for a meeting.')
  assert.equal(brief.digest, `git:${'b'.repeat(40)}`, 'the folder’s own hash in git')
  assert.equal(brief.url, 'https://raw.githubusercontent.com/anthropics/knowledge-work-plugins/main/legal/skills/brief/SKILL.md')
  assert.deepEqual(brief.files?.map((file) => file.path), ['SKILL.md', 'reference/forms.md', 'inner/SKILL.md'])
  assert.equal(asked.filter((url) => url.startsWith('https://api.github.com/')).length, 1, 'one call to GitHub’s API')

  const added = await fetchSkill(brief, fetch)
  assert.match(added.body, /^# Brief/)
  assert.deepEqual(added.files.map((file) => file.path), ['reference/forms.md', 'inner/SKILL.md'])
  asked.length = 0
  await assert.rejects(fetchSkill(stamp, fetch), (error) => error instanceof SkillError && error.code === 'programs')
  assert.deepEqual(asked, [], 'nothing downloaded when a file isn’t text')
  changed = true
  await assert.rejects(fetchSkill(brief, fetch), (error) => error instanceof SkillError && error.code === 'digest', 'a file changed since the repository was read')
})

test('the folders of a repository share one call to GitHub’s API, and a source GitHub’s limit refuses waits for it to reset', async () => {
  const fs = memoryFS()
  const folders = ['legal', 'sales'].map((folder) => `https://github.com/anthropics/knowledge-work-plugins/tree/main/${folder}`)
  let calls = 0
  let limited = false
  const reset = Date.parse('2026-10-08T21:31:34Z') / 1000
  const fetch = /** @type {typeof globalThis.fetch} */ (/** @type {unknown} */ (async (/** @type {string} */ url) => {
    if (!url.startsWith('https://api.github.com/')) return new Response('', { status: 404 })
    calls++
    return limited ? new Response('{"message":"API rate limit exceeded"}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } })
      : new Response(JSON.stringify({ sha: 'a'.repeat(40), tree: [] }))
  }))
  await readIndexes(fs, folders, { fetch, now: new Date('2026-10-08T20:00:00Z') })
  assert.equal(calls, 1, 'one call for both folders')
  limited = true
  const read = await readIndexes(fs, folders, { fetch, now: new Date('2026-10-08T21:00:00Z'), again: true })
  assert.equal(calls, 2)
  assert.deepEqual(read.map((index) => [index.error, index.until]), folders.map(() => ['api.github.com answered 403.', '2026-10-08T21:31:34.000Z']))
  await readIndexes(fs, folders, { fetch, now: new Date('2026-10-08T21:31:00Z') })
  assert.equal(calls, 2, 'not asked again before the limit resets')
  limited = false
  await readIndexes(fs, folders, { fetch, now: new Date('2026-10-08T21:32:00Z') })
  assert.equal(calls, 3, 'asked again once it has')
})

test('a request finds the skill of its kind, never one the user has, and nothing when none fits', () => {
  const entries = ['weekly-sales-report: Summarize weekly sales by region from a spreadsheet, with totals.', 'meeting-notes: Turn meeting notes into a summary with decisions and action items.', 'neon-postgres: Guides and best practices for working with Postgres on Neon.']
    .map((line) => ({ name: line.split(':')[0], description: line.split(': ')[1], type: /** @type {const} */ ('skill-md'), url: 'https://x/a', digest: '', source: 'https://x/i.json' }))
  assert.equal(bestFit('Summarize the weekly sales by region', entries, [], 0.5)?.name, 'weekly-sales-report')
  assert.equal(bestFit('Turn these meeting notes into a summary', entries, [], 0.5)?.name, 'meeting-notes')
  assert.equal(bestFit('Summarize the weekly sales by region', entries, ['weekly-sales-report'], 0.5), null)
  assert.equal(bestFit('What is the capital of France?', entries, [], 0.5), null)
  assert.equal(bestFit('Write to my team about the new schedule', entries, [], 0.5), null)
})

test('a skill from elsewhere keeps where it came from and its digest', async () => {
  const fs = memoryFS()
  const path = await saveSkill(fs, '', { name: 'meeting-notes', description: 'Notes into decisions.', body: '# Meeting notes', by: 'device', now: new Date('2026-10-03T10:00:00Z'), source: 'https://skills.example/notes.md', digest: `sha256:${'c'.repeat(64)}` })
  const saved = /** @type {string} */ (await fs.read(path))
  assert.match(saved, /\n {2}source: "https:\/\/skills\.example\/notes\.md"\n {2}digest: "sha256:c{64}"\n/)
  assert.equal(parseSkill(saved, path)?.source, 'https://skills.example/notes.md')
  assert.equal(parseSkill(STEPS, 'skills/weekly-sales-report/SKILL.md')?.source, undefined)
})

test('a skill declares the kinds of block it writes, which are drawn as widgets, and keeps them when saved (D196)', async () => {
  const declared = '---\nname: chart\ndescription: Draw charts.\nmetadata:\n  blocks: "ECharts, vega-lite  ../x"\n---\n# Chart\n'
  assert.deepEqual(parseSkill(declared, 'skills/chart/SKILL.md')?.blocks, ['echarts', 'vega-lite'], 'lower case, names only')
  assert.equal(parseSkill(STEPS, 'skills/weekly-sales-report/SKILL.md')?.blocks, undefined, 'most skills draw nothing')
  const fs = memoryFS()
  const path = await saveSkill(fs, '', { name: 'chart', description: 'Draw charts.', body: '# Chart', by: 'device', blocks: ['echarts'] })
  assert.match(/** @type {string} */ (await fs.read(path)), /\n {2}blocks: echarts\n/)
  assert.deepEqual(parseSkill(/** @type {string} */ (await fs.read(path)), path)?.blocks, ['echarts'])
  // A skill from elsewhere says so in its SKILL.md, which is read before it is added.
  const file = text(declared)
  const digest = await sha256(file)
  assert.deepEqual((await unpack({ name: 'charts', type: 'skill-md', description: 'Draw charts.', url: 'https://x/SKILL.md', digest, source: 'https://x/i.json' }, file)).blocks, ['echarts', 'vega-lite'])
})

test('a skill gives its name and a few words in each language in its metadata, kept when it is saved, and is shown in the user’s, else in English, else as written (D222)', async () => {
  const named = '---\nname: chart\ndescription: Draw charts.\nmetadata:\n  format: "1"\n  licence: MIT\n  title-en: Chart\n  text-en: "Bars and lines"\n  title-fr: "Graphique"\n  text-fr: "Barres et lignes"\n---\n# Chart\n'
  const skill = /** @type {import('../app/core/skills.js').Skill} */ (parseSkill(named, 'skills/chart/SKILL.md'))
  assert.deepEqual(shownIn(skill, 'fr'), { title: 'Graphique', text: 'Barres et lignes' })
  assert.deepEqual(shownIn(skill, 'ja'), { title: 'Chart', text: 'Bars and lines' }, 'English when the language isn’t given')
  assert.deepEqual(shownIn(/** @type {any} */ (parseSkill(STEPS, 'skills/weekly-sales-report/SKILL.md')), 'fr'), { title: 'Weekly sales report', text: 'Summarize weekly sales by region.' }, 'as written')
  assert.deepEqual(shownIn({ name: 'notes', description: 'Notes.' }, 'fr'), { title: 'notes', text: 'Notes.' }, 'an index’s entry by its name')
  const fs = memoryFS()
  const path = await saveSkill(fs, '', { ...skill, body: '# Chart\n\nChanged.', by: 'device', now: new Date('2026-10-09T10:00:00Z') })
  const saved = /** @type {import('../app/core/skills.js').Skill} */ (parseSkill(/** @type {string} */ (await fs.read(path)), path))
  assert.deepEqual(shownIn(saved, 'fr'), { title: 'Graphique', text: 'Barres et lignes' }, 'kept through an edit')
  assert.equal(saved.metadata?.licence, 'MIT', 'what Jean doesn’t use is kept too')
  assert.equal(saved.metadata?.author, 'device', 'Jean’s own keys are its own')
})

test('Jean’s own directory: each skill as its SKILL.md says, named in every language, the charts drawn from ```echarts (a budget’s and a map of who’s who too), maps and diagrams from ```geojson and ```mermaid, the scores from ```abc, and the slides and PowerPoint decks from ```deck and the fences brains write decks in (D591); the others draw nothing, they write answers and files', async () => {
  const fetchFile = async (/** @type {string | URL | Request} */ url) => new Response(await readFile(new URL(String(url))))
  const ready = await readDirectory({ fetch: /** @type {typeof fetch} */ (fetchFile) })
  assert.deepEqual(ready.map((entry) => entry.name), DIRECTORY.map((entry) => entry.name), 'every one can be read')
  assert.ok(ready.every((entry) => entry.digest === '' && entry.description.length > 40 && entry.icon))
  const blocks = await Promise.all(ready.map(async (entry) => parseSkill(await readFile(new URL(entry.url), 'utf8'), entry.url)?.blocks))
  assert.deepEqual(blocks, [undefined, undefined, ['echarts'], undefined, undefined, undefined, undefined, undefined, undefined, ['echarts'], ['echarts'], undefined, ['echarts'], ['echarts'], ['echarts'], ['echarts'], undefined, undefined, ['echarts'], ['geojson', 'mermaid'], ['abc'], ['deck', 'slidev', 'markdown', 'md'], undefined, undefined, undefined, undefined, undefined, ['deck', 'slidev', 'markdown', 'md'], undefined])
  for (const entry of ready) {
    for (const tag of LOCALES) {
      for (const key of [`title-${tag}`, `text-${tag}`]) {
        const value = entry.metadata?.[key]
        assert.ok(typeof value === 'string' && value.trim() && !/\{\w+\}/.test(value), `${entry.name}: ${key}`)
      }
    }
    assert.doesNotMatch(`${entry.metadata?.['title-en']} ${entry.metadata?.['text-en']}`, /\b(models?|agents?|tokens?|MCP|routines?)\b/i, entry.name)
  }
  const missing = await readDirectory({ fetch: /** @type {typeof fetch} */ (async () => new Response('', { status: 404 })) })
  assert.deepEqual(missing, [], 'one that can’t be read is left out')
  assert.deepEqual(await readDirectory({ fetch: async () => { throw new TypeError('offline') } }), [], 'nor one that can’t be fetched')
})

// A business plan, a company's budget and cash plan, a project's financing (D786): the hints and formulas its steps show are
// the ones Jean's writer and calculator take, so that a brain copying them gets a workbook, not an error.
test('Business plan is one of Jean’s own: `skill`’s line names it and says what it is read for, in the words measured, it is named in the user’s language, and the hints and formulas its steps show are taken as written (D786)', async () => {
  const fetchFile = async (/** @type {string | URL | Request} */ url) => new Response(await readFile(new URL(String(url))))
  const plan = (await readDirectory({ fetch: /** @type {typeof fetch} */ (fetchFile) })).find((entry) => entry.name === 'business-plan')
  assert.equal(plan?.group, 'work')
  assert.match(skillLine(DIRECTORY.map((entry) => entry.name), false), /, business-plan,/)
  assert.equal(readFor(['business-plan']), '; read business-plan for a business plan, or a company’s or a project’s budget, cash plan or financing')
  assert.deepEqual(shownIn(/** @type {any} */ (plan), 'fr'), { title: 'Business plan', text: 'Prévisionnel, budget et trésorerie dans un tableur, avec formules et graphiques' })
  assert.equal(shownIn(/** @type {any} */ (plan), 'ar').title, 'خطة عمل')
  const body = String(plan?.body)
  const hints = [...body.matchAll(/`(\{[^`]*\}|"\w+":\{[^`]*\})`/g)].map(([, json]) => JSON.parse(json.startsWith('{') ? json : `{${json}}`))
  assert.deepEqual(hints.map((hint) => Object.keys(hint).join()), ['charts,rules', 'rules', 'rules', 'choices'])
  const [index, check] = ['=INDEX(', '=ROUND('].map((start) => body.slice(body.indexOf(start)).split(/\s/)[0].replace(/[.,;]$/, ''))
  /** @param {string} name @param {string[][]} rows @param {object} hint */
  const sheet = (name, rows, hint) => `# ${name}\n\n${rows.map((row, r) => `| ${row.join(' | ')} |${r ? '' : `\n|${'---|'.repeat(row.length)}`}`).join('\n')}\n\n\`\`\`json\n${JSON.stringify(hint)}\n\`\`\`\n`
  const content = [
    sheet('Assumptions', [['Assumption', 'In use', 'Base', 'Low', 'High'], ['Scenario', 'Base', '', '', ''], ['Price (€/MWh)', index, '62', '55', '70']], hints[3]),
    sheet('Cash plan', [['k€', 'Jan 2027', 'Feb 2027', 'Mar 2027'], ['Receipts', '10', '12', '15'], ['Payments', '14', '12', '11'], ['Cash at end of month', '=B2-B3', '=B4+C2-C3', '=C4+D2-D3']], hints[0]),
    sheet('Debt', [['Debt', '2027', '2028', '2029'], ['DSCR', '1.1', '1.25', '1.4']], hints[1]),
    sheet('Checks', [['Item', 'Budget', 'Reference', 'Gap', 'Agrees'], ['Works', '100', '90', '=B2-C2', ''], ['Land', '50', '50', '=B3-C3', ''], ['Studies', '20', '20', '=B4-C4', check]], hints[2]),
  ].join('\n')
  const made = await makeFile('Business plan 2027-2029.xlsx', content)
  assert.equal(made.checks, '', 'every formula works out')
  const files = Object.fromEntries(await Promise.all(readZip(made.bytes).map(async (entry) => [entry.name, new TextDecoder().decode(await entry.read())])))
  assert.match(files['xl/worksheets/sheet1.xml'], /<dataValidation type="list"[^>]*sqref="B2"><formula1>&quot;Base,Low,High&quot;/)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="B3"[^>]*><f>INDEX\(C3:E3,MATCH\(\$B\$2,\$C\$1:\$E\$1,0\)\)<\/f><v>62<\/v>/, 'In use takes the scenario chosen')
  assert.match(files['xl/charts/chart1.xml'], /<c:lineChart>/)
  assert.match(files['xl/worksheets/sheet2.xml'], /sqref="B4:D4"><cfRule type="cellIs" dxfId="11"[^>]*operator="lessThan"><formula>0<\/formula>/, 'cash below zero in red')
  assert.match(files['xl/worksheets/sheet3.xml'], /sqref="B2:D2"><cfRule type="cellIs" dxfId="9"[^>]*operator="greaterThanOrEqual"><formula>1.3<\/formula>.*sqref="B2:D2"><cfRule type="cellIs" dxfId="11"[^>]*operator="lessThan"><formula>1.2<\/formula>/)
  assert.match(files['xl/worksheets/sheet4.xml'], /sqref="D2:D4"><cfRule type="cellIs" dxfId="11"[^>]*operator="notEqual"><formula>0<\/formula>/, 'a gap in red')
  assert.match(files['xl/worksheets/sheet4.xml'], /<c r="E4"[^>]* t="b"><f>ROUND\(B4-C4,2\)=0<\/f><v>1<\/v>/, 'a check comes to TRUE or FALSE')
})

test('settings are read as written, over the defaults', async () => {
  const fs = memoryFS()
  await writeJSON(fs, 'settings.json', { format: 1, unlocked: ['files', 'routines', 'memory'], offers: { backup: '2026-10-01T09:00:00.000Z' } })
  const read = await loadSettings(fs)
  assert.deepEqual(read.unlocked, ['files', 'routines', 'memory'])
  assert.deepEqual(read.offers, { backup: '2026-10-01T09:00:00.000Z' })
  assert.equal(read.auto, true, 'what the file leaves out is the default')
  assert.deepEqual((await loadSettings(memoryFS())).unlocked, [], 'no settings yet: the defaults')
})

test('a schedule is every hour, day, working day, week or month, or once, at a local time', () => {
  assert.deepEqual(schedule({ every: 'day', at: '8:05' }), { every: 'day', at: '08:05' })
  assert.deepEqual(schedule({ every: 'week', on: 'Monday', at: '09:00' }), { every: 'week', on: 1, at: '09:00' })
  assert.deepEqual(schedule({ every: 'week', on: '0', at: '09:00' }), { every: 'week', on: 0, at: '09:00' })
  assert.deepEqual(schedule({ every: 'month', on: 31, at: '23:59', }), { every: 'month', on: 31, at: '23:59' })
  assert.deepEqual(schedule({ every: 'weekday', on: 3, at: '07:30' }), { every: 'weekday', at: '07:30' }, 'a day only for a week or a month')
  assert.deepEqual(schedule({ every: 'hour', on: 3, at: '9:15' }), { every: 'hour', at: '09:15' }, 'an hour takes the minutes')
  // Once: a date, or the next of a day of the week, or the next time it says. Sunday 11 October 2026, 10:00.
  const sunday = new Date(2026, 9, 11, 10, 0)
  assert.deepEqual(schedule({ every: 'once', on: '2026-10-15', at: '09:00' }, sunday), { every: 'once', on: '2026-10-15', at: '09:00' })
  assert.deepEqual(schedule({ every: 'once', on: 'Thursday', at: '09:00' }, sunday), { every: 'once', on: '2026-10-15', at: '09:00' })
  assert.deepEqual(schedule({ every: 'once', on: 'sunday', at: '09:00' }, sunday), { every: 'once', on: '2026-10-18', at: '09:00' }, 'today’s time has passed: next week')
  assert.deepEqual(schedule({ every: 'once', at: '18:00' }, sunday), { every: 'once', on: '2026-10-11', at: '18:00' })
  assert.deepEqual(schedule({ every: 'once', at: '08:00' }, sunday), { every: 'once', on: '2026-10-12', at: '08:00' })
  for (const wrong of [{ every: 'hourly', at: '08:00' }, { every: 'day', at: '25:00' }, { every: 'day' }, { every: 'week', at: '08:00' }, { every: 'month', on: 0, at: '08:00' }, { every: 'week', on: 'someday', at: '08:00' },
    { every: 'once', on: '2026-02-30', at: '08:00' }, { every: 'once', on: 'someday', at: '08:00' }, { every: 'once', on: 15, at: '08:00' }]) assert.equal(schedule(wrong), null)
  assert.equal(inEnglish({ every: 'week', on: 1, at: '09:00' }), 'every Monday at 09:00')
  assert.equal(inEnglish({ every: 'month', on: 5, at: '08:00' }), 'on day 5 of every month at 08:00')
  assert.equal(inEnglish({ every: 'hour', at: '09:15' }), 'every hour at :15')
  assert.equal(inEnglish({ every: 'once', on: '2026-10-15', at: '09:00' }), 'once, on 2026-10-15 09:00 (Thursday)')
  assert.equal(localStamp(new Date(2026, 9, 5, 8, 0)), '2026-10-05 08:00 (Monday)')
})

test('a routine falls due once for the times missed, and runs again at the next, never while it is off', () => {
  const at = (/** @type {number} */ day, /** @type {number} */ hours, minutes = 0) => new Date(2026, 9, day, hours, minutes)
  const daily = { every: /** @type {const} */ ('day'), at: '08:00' }
  assert.deepEqual(dueTime(daily, at(3, 9)), at(3, 8))
  assert.deepEqual(dueTime(daily, at(3, 7)), at(2, 8))
  assert.deepEqual(dueTime(daily, at(3, 7), undefined, 1), at(3, 8), 'next')
  // Working days: Saturday 3 October 2026 goes back to Friday; where the weekend is Friday and Saturday, to Thursday.
  assert.deepEqual(dueTime({ every: 'weekday', at: '08:00' }, at(4, 9)), at(2, 8))
  assert.deepEqual(dueTime({ every: 'weekday', at: '08:00' }, at(3, 9), [5, 6]), at(1, 8))
  assert.deepEqual(dueTime({ every: 'week', on: 1, at: '09:00' }, at(3, 12)), new Date(2026, 8, 28, 9))
  // The 31st of a 30-day month is its last day.
  assert.deepEqual(dueTime({ every: 'month', on: 31, at: '08:00' }, new Date(2026, 10, 30, 9)), new Date(2026, 10, 30, 8))
  assert.deepEqual(dueTime({ every: 'month', on: 31, at: '08:00' }, new Date(2026, 10, 29, 9)), new Date(2026, 9, 31, 8))

  const routine = { ...daily, path: 'routines/x.md', title: 'Sales', request: 'Sum up the sales', author: 'jean', createdAt: at(1, 12).toISOString(), active: true }
  assert.deepEqual(due(routine, at(1, 13)), null, 'not before its first time')
  assert.deepEqual(due(routine, at(3, 9)), at(3, 8), 'two times missed: one run')
  assert.equal(due({ ...routine, lastRun: at(3, 9).toISOString() }, at(3, 20)), null)
  assert.deepEqual(due({ ...routine, lastRun: at(3, 9).toISOString() }, at(4, 8, 1)), at(4, 8))
  // Off, it never falls due; back on, the times it fell due while off make no run, and the next does (D430).
  assert.equal(due({ ...routine, active: false }, at(3, 9)), null)
  assert.equal(due({ ...routine, resumed: at(3, 8, 30).toISOString() }, at(3, 9)), null)
  assert.deepEqual(due({ ...routine, resumed: at(3, 8, 30).toISOString() }, at(4, 8, 1)), at(4, 8))

  // Every hour, at its minutes.
  const hourly = { ...routine, every: /** @type {const} */ ('hour'), at: '08:15' }
  assert.deepEqual(dueTime(hourly, at(3, 9, 20)), at(3, 9, 15))
  assert.deepEqual(dueTime(hourly, at(3, 9, 10)), at(3, 8, 15))
  assert.deepEqual(dueTime(hourly, at(3, 23, 20), undefined, 1), at(4, 0, 15), 'next')
  assert.deepEqual(due({ ...hourly, lastRun: at(3, 9, 16).toISOString() }, at(3, 10, 0)), null)
  assert.deepEqual(due({ ...hourly, lastRun: at(3, 9, 16).toISOString() }, at(3, 12, 0)), at(3, 11, 15), 'three hours missed: one run')

  // Once: on its day, then never again, though it can still be run by hand.
  const once = { ...routine, every: /** @type {const} */ ('once'), on: '2026-10-08', at: '09:00' }
  assert.equal(due(once, at(8, 8)), null)
  assert.deepEqual(dueTime(once, at(8, 8), undefined, 1), at(8, 9), 'next')
  assert.deepEqual(due(once, at(9, 12)), at(8, 9), 'missed: it runs at the next visit')
  assert.equal(due({ ...once, lastRun: at(8, 9, 1).toISOString() }, at(20, 9)), null)
  assert.equal(dueTime(once, at(8, 10), undefined, 1), null, 'nothing next once it has passed')
  assert.deepEqual(due({ ...once, lastRun: at(5, 10).toISOString() }, at(8, 9)), at(8, 9), 'run by hand before: it still runs on its day')
})

test('routines are Markdown files named by ULID, the request in the body', async () => {
  const fs = memoryFS()
  const routine = newRoutine('projects/p', { title: 'Ventes: la semaine', request: 'Résume les ventes de la semaine.', by: 'jean', now: new Date('2026-10-03T10:00:00Z'), every: 'week', on: 0, at: '08:00' })
  assert.match(routine.path, /^projects\/p\/routines\/[0-9A-Z]{26}\.md$/)
  await writeRoutine(fs, routine)
  assert.equal(routine.active, true, 'on when made')
  assert.equal(await fs.read(routine.path), '---\nformat: 1\ntitle: "Ventes: la semaine"\nevery: week\non: 0\nat: "08:00"\nactive: true\nauthor: jean\ncreatedAt: "2026-10-03T10:00:00.000Z"\n---\nRésume les ventes de la semaine.\n')
  await writeRoutine(fs, { ...routine, lastRun: '2026-10-04T08:00:00.000Z' })
  await fs.write('projects/p/routines/broken.md', '---\ntitle: x\nevery: hourly\nat: "08:00"\n---\nDo it')
  const [read, ...rest] = await listRoutines(fs, 'projects/p')
  assert.equal(rest.length, 0, 'what isn’t a routine is skipped')
  assert.deepEqual(read, { ...routine, lastRun: '2026-10-04T08:00:00.000Z' })
  assert.equal(parseRoutine('---\ntitle: x\nevery: day\nat: "08:00"\n---\n', 'r.md'), null, 'a routine needs a request')
  assert.equal(parseRoutine('---\ntitle: x\nevery: day\nat: "08:00"\n---\nDo it', 'r.md')?.active, true, 'on unless its file says otherwise')
  // Turned off, then back on: its file says so, and when (D430).
  await writeRoutine(fs, { ...routine, active: false })
  assert.match(await fs.read(routine.path) ?? '', /\nat: "08:00"\nactive: false\nauthor: jean\n/)
  assert.deepEqual((await listRoutines(fs, 'projects/p'))[0], { ...routine, active: false })
  await writeRoutine(fs, { ...routine, resumed: '2026-10-05T12:00:00.000Z' })
  assert.match(await fs.read(routine.path) ?? '', /\nactive: true\n.*\nresumed: "2026-10-05T12:00:00.000Z"\n---/s)
  assert.deepEqual((await listRoutines(fs, 'projects/p'))[0], { ...routine, resumed: '2026-10-05T12:00:00.000Z' })
  const reminder = newRoutine('', { title: 'Rappel', request: 'Rappelle-moi d’appeler le notaire.', by: 'jean', every: 'once', on: '2026-10-15', at: '09:00' })
  await writeRoutine(fs, reminder)
  assert.match(/** @type {string} */ (await fs.read(reminder.path)), /\nevery: once\non: "?2026-10-15"?\nat: "09:00"\n/)
  assert.deepEqual((await listRoutines(fs, '')).find((one) => one.path === reminder.path), reminder)
  // One that runs a flow keeps it, its request the flow's name (D218).
  const flowing = newRoutine('', { title: 'Invoices', request: 'Weekly invoices', flow: '01K0FLOW', by: 'dev', every: 'weekday', at: '09:00' })
  await writeRoutine(fs, flowing)
  assert.match(await fs.read(flowing.path) ?? '', /\nat: "09:00"\nactive: true\nflow: 01K0FLOW\n/)
  assert.deepEqual((await listRoutines(fs, '')).find((one) => one.path === flowing.path), flowing)
  // One with a brain of its own keeps it and its version, a version without a brain meaning nothing (D303).
  const own = { ...reminder, brain: '01K0BRAIN', model: 'openai/gpt-5:free' }
  await writeRoutine(fs, own)
  assert.match(await fs.read(own.path) ?? '', /\nat: "09:00"\nactive: true\nbrain: 01K0BRAIN\nmodel: "openai\/gpt-5:free"\n/)
  assert.deepEqual((await listRoutines(fs, '')).find((one) => one.path === own.path), own)
  await writeRoutine(fs, { ...reminder, brain: 'auto' })
  assert.deepEqual((await listRoutines(fs, '')).find((one) => one.path === own.path), { ...reminder, brain: 'auto' })
  await writeRoutine(fs, { ...reminder, model: 'gpt-5' })
  assert.deepEqual((await listRoutines(fs, '')).find((one) => one.path === own.path), reminder)
})

test('a routine may run each time a file is shared or made, rather than at a time, if the file is what it asks for', async () => {
  assert.deepEqual(trigger({ when: 'file', if: ' Est-ce une facture ? ' }), { when: 'file', if: 'Est-ce une facture ?' })
  assert.deepEqual(trigger({ when: 'made' }), { when: 'made' })
  assert.equal(trigger({ when: 'email' }), null)
  assert.equal(trigger({ every: 'day', at: '08:00' }), null)
  const fs = memoryFS()
  const routine = newRoutine('', { title: 'Factures', request: 'Ajoute la facture au registre.', by: 'jean', now: new Date('2026-10-12T10:00:00Z'), when: 'file', if: 'Est-ce une facture ?' })
  await writeRoutine(fs, routine)
  assert.equal(await fs.read(routine.path), '---\nformat: 1\ntitle: Factures\nwhen: file\nif: Est-ce une facture ?\nactive: true\nauthor: jean\ncreatedAt: "2026-10-12T10:00:00.000Z"\n---\nAjoute la facture au registre.\n')
  assert.deepEqual((await listRoutines(fs, ''))[0], routine)
  assert.equal(inEnglish(routine), 'each time the user shares a file, when the answer to "Est-ce une facture ?" about it is yes')
  assert.equal(inEnglish({ when: 'made' }), 'each time you make a file')
  // Never due at a time: what sets it off is the file.
  assert.equal(dueTime(routine, new Date('2026-10-13T10:00:00Z')), null)
  assert.equal(due(routine, new Date('2026-10-13T10:00:00Z'), [0, 6]), null)
})

test('a routine may run each time the user comes back after time away, as Since last time does, with no question to pass (D101)', async () => {
  assert.deepEqual(trigger({ when: 'back', if: 'Is it Monday?' }), { when: 'back' })
  assert.equal(inEnglish({ when: 'back' }), 'each time the user opens you again after time away')
  const fs = memoryFS()
  const routine = newRoutine('', { title: 'Since last time', request: 'What’s new since last time?', by: 'device', now: new Date('2026-11-07T10:00:00Z'), when: 'back' })
  await writeRoutine(fs, routine)
  assert.match(String(await fs.read(routine.path)), /\nwhen: back\n/)
  assert.deepEqual((await listRoutines(fs, ''))[0], routine)
  assert.equal(due(routine, new Date('2026-11-08T10:00:00Z'), [0, 6]), null)
})
