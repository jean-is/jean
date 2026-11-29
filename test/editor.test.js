// SPDX-License-Identifier: MIT
// Documents' editor (D485), under node --test: a document's Markdown read and written back byte for byte,
// Jean's changes found where they are, blocks moved, a list's items among them, and two versions of a
// document merged from the one both came from (D157), and another person's caret found where it is in this copy (D733).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { EditorState, TextSelection } from 'prosemirror-state'
import { Marked } from 'marked'
import { parse, parseDoc, titled, serialize, same, schema, blockMarkdown, sliceMarkdown, outline, tree, withContents, pasted } from '../app/caps/documents/markdown.js'
import { bare } from '../app/caps/documents/clipboard.js'
import { Fragment } from 'prosemirror-model'
import { diff, tints, pairs } from '../app/caps/documents/suggest.js'
import { linkAt } from '../app/caps/documents/bubble.js'
import { BlockSelection, blockRange, moveBlocks, units } from '../app/caps/documents/blocks.js'
import { merge2, merge3 } from '../app/ui/merge.js'
import { spot, place } from '../app/caps/together/carets.js'

const ROOT = new URL('../', import.meta.url)
const SAMPLE = new URL('fixtures/editor/jean-answer.md', import.meta.url)
const corpus = async () => {
  const own = await Promise.all(['jean-answer.md', 'llm-styles.md'].map(async (name) => [name, await readFile(new URL(`fixtures/editor/${name}`, import.meta.url), 'utf8')]))
  // Jean's own docs: long, varied, full of tables, code and HTML; a stress test more than a sample.
  const docs = await Promise.all(['README.md', 'AGENTS.md', 'gateway/README.md', ...(await readdir(new URL('docs/', ROOT))).filter((n) => n.endsWith('.md')).map((n) => `docs/${n}`)]
    .map(async (name) => [name, await readFile(new URL(name, ROOT), 'utf8')]))
  return /** @type {Array<[string, string]>} */ ([...own, ...docs])
}

test('a file nobody changed is written back byte for byte', async () => {
  for (const [name, text] of await corpus()) {
    const { doc, sources } = parse(text)
    assert.equal(serialize(doc, sources), text, name)
  }
})

test('every block written again reads back as the same block, and writing it again changes nothing', async () => {
  for (const [name, text] of await corpus()) {
    parse(text).doc.forEach((node) => {
      const written = blockMarkdown(node)
      const back = parseDoc(written)
      assert.equal(back.childCount, 1, `${name}: ${written}`)
      assert.ok(same(back.firstChild, node), `${name}: ${written}`)
      assert.equal(blockMarkdown(/** @type {any} */ (back.firstChild)), written, `${name}: idempotent`)
    })
  }
})

// marked's own HTML, which doesn't go through the editor's reading: what the file says, whichever way it's written.
const html = (/** @type {string} */ text) => /** @type {string} */ (new Marked().parse(text)).replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim()

test('the whole file written again says what it said, as marked draws it', async () => {
  for (const [name, text] of await corpus()) assert.equal(html(serialize(parseDoc(text))), html(text), name)
})

test('a heading keeps the id a reference wrote after its words, never shows it, keeps it as its words change, and leaves it out of what goes out', () => {
  const text = '# Help\n\n## Prices {#prices}\n\nTen euros.\n'
  const { doc, sources } = parse(text), head = /** @type {import('prosemirror-model').Node} */ (doc.child(1))
  assert.equal(head.textContent, 'Prices')
  assert.equal(head.attrs.id, 'prices')
  assert.equal(serialize(doc, sources), text, 'unchanged, written back as it was')
  const state = EditorState.create({ doc }), tr = state.tr.insertText('Our prices', 1 + doc.child(0).nodeSize, 1 + doc.child(0).nodeSize + 'Prices'.length)
  assert.equal(serialize(tr.doc, sources), '# Help\n\n## Our prices {#prices}\n\nTen euros.\n', 'renamed, it keeps its id')
  assert.equal(serialize(withContents(doc), sources), '# Help\n\n## Prices\n\nTen euros.\n', 'Word, a copy, a share: no id')
})

test('the markers a file was written with are kept when a block is written again', () => {
  const cases = ['* one\n* two', '+ one\n+ two', '1) one\n2) two', '7. seven\n8. eight', '_em_ and __strong__ and ~~del~~', '~~~js\nx\n~~~', '- [x] done\n- [ ] to do',
    '| a | b |\n|:--|--:|\n| 1 | 2 |', 'As said [1], snake_case_name, $5 and $10, AT&T.', 'A star \\* kept text, and <b>html</b>.', 'Formula $x^2$ inline.']
  for (const source of cases) assert.equal(blockMarkdown(/** @type {any} */ (parseDoc(source).firstChild)), source)
})

test('who a line is for, @[their name], and a day, YYYY-MM-DD, are nodes of their own, written back as they were read', () => {
  const source = '- [ ] Call the bank @[Léa Martin] 2026-12-04\n- [x] Draft the plan @[Jean]'
  const nodes = (/** @type {string} */ text) => { const found = /** @type {string[]} */ ([]); parseDoc(text).descendants((node) => { if (/^(mention|day)$/.test(node.type.name)) found.push(`${node.type.name} ${node.attrs.name ?? node.attrs.value}`) }); return found }
  assert.deepEqual(nodes(source), ['mention Léa Martin', 'day 2026-12-04', 'mention Jean'])
  assert.equal(blockMarkdown(/** @type {any} */ (parseDoc(source).firstChild)), source)
  // Never a day that isn't one, nor one inside a longer word of digits, nor a name glued to a word or followed by a link's address.
  assert.deepEqual(nodes('v2026-11-27-final, 2026-02-30, 2026-11-27T10:00, mail a@[b], @[x](https://example.com), 1999-12-31.'), ['day 1999-12-31'])
  const written = schema.node('paragraph', null, [schema.text('For '), schema.node('mention', { name: 'Ana [B]' }), schema.text(' on '), schema.node('day', { value: '2027-01-15' })])
  assert.equal(blockMarkdown(written), 'For @[Ana B] on 2027-01-15')
})

test('text that would read as markup is escaped, and only that', () => {
  const p = (/** @type {string} */ text) => schema.node('paragraph', null, [schema.text(text)])
  const cases = [['2 * 3 * 4', '2 \\* 3 \\* 4'], ['[a](b) typed as text', '[a\\](b) typed as text'], ['# not a heading', '\\# not a heading'], ['1. not a list', '1\\. not a list'],
    ['$x$ is not a formula here', '\\$x\\$ is not a formula here'], ['&amp; typed', '&amp;amp; typed'], ['<b> typed', '&lt;b> typed']]
  for (const [text, expected] of cases) {
    const written = blockMarkdown(p(text))
    assert.equal(written, expected)
    assert.equal(parseDoc(written).firstChild?.textContent, text)
  }
})

test('one changed paragraph changes only its own lines', async () => {
  const text = await readFile(SAMPLE, 'utf8')
  const { doc, sources } = parse(text)
  let at = -1
  doc.descendants((node, pos) => { if (at < 0 && node.isText && node.text?.includes('Keep receipts')) at = pos; return at < 0 })
  const after = serialize(EditorState.create({ doc }).tr.insertText('Please k', at, at + 1).doc, sources).split('\n')
  const before = text.split('\n')
  assert.equal(after.length, before.length)
  assert.deepEqual(after.flatMap((line, i) => (line === before[i] ? [] : [i])), [before.findIndex((line) => line.includes('Keep receipts'))])
})

test('emphasis beside the punctuation of Chinese, Japanese and Korean is read as answers read it, and written back so it reads again', () => {
  const source = '雨天時は**5月21日（金）**に延期します。'
  /** @param {import('prosemirror-model').Node} doc */
  const bold = (doc) => { let text = ''; doc.descendants((node) => { if (node.isText && node.marks.some((mark) => mark.type.name === 'strong')) text += node.text; }); return text }
  assert.equal(bold(parseDoc(source)), '5月21日（金）')
  // Made bold in the editor, it is written with asterisks that read back as bold.
  const p = schema.node('paragraph', null, [schema.text('これは'), schema.text('「重要」', [schema.marks.strong.create()]), schema.text('です。')])
  const written = blockMarkdown(p)
  assert.equal(written, 'これは**「重要」**です。')
  assert.equal(bold(parseDoc(written)), '「重要」')
})

test('a selection is given as Markdown', () => {
  assert.equal(sliceMarkdown(parseDoc('Some **bold** text and a [link](https://e.x).'), 6, 15), '**bold** text')
})

/** Applies every change, as Accept all does. @param {import('prosemirror-model').Node} doc @param {import('prosemirror-model').Node} proposed */
function acceptAll(doc, proposed) {
  const changes = diff(doc, proposed)
  const tr = EditorState.create({ doc }).tr
  for (const change of [...changes].reverse()) tr.replaceWith(change.from, change.to, change.content)
  return { changes, doc: tr.doc }
}
/** What a change does to the document's blocks. @param {{ from: number, to: number, content: import('prosemirror-model').Fragment }} change */
const kindOf = (change) => (!change.content.size ? 'gone' : change.from === change.to ? 'added' : 'changed')

/** A piece of Markdown as the editor holds it, its title first. @param {string} text */
const held = (text) => titled(parse(text)).doc

test('Jean\'s changes are found block by block, and accepting all of them gives Jean\'s version (D505)', async () => {
  const text = await readFile(SAMPLE, 'utf8')
  const doc = held(text)
  /** @type {Array<[(s: string) => string, string[]]>} */
  const edits = [
    [(s) => s.replace('plan for the week', 'plan for the fortnight'), ['changed']],
    [(s) => s.replace('## Schedule\n', '## Schedule\n\nA line Jean adds.\n'), ['added']],
    [(s) => s.replace('- Share this page with the team\n', '- Share this page with the team\n- Print the tickets\n'), ['changed']],
    [(s) => s.replace('| Tuesday | 860 € | Malik |', '| Tuesday | 900 € | Malik |'), ['changed']],
    [(s) => s.replace('**three files**', '*three files*'), ['changed']],
    [(s) => s.replace('火曜日の**ワークショップ**は10時に始まります。', '火曜日の**ワークショップ**は11時に始まります。'), ['changed']],
    [(s) => s.replace(/> Keep receipts[^\n]*\n\n/, ''), ['gone']],
    [(s) => s.replace('plan for the week', 'plan for next week').replace('dinner at 19:30', 'dinner at 20:00').replace('- [ ] Train tickets', '- [x] Train tickets'), ['changed', 'changed', 'changed']],
    // Two blocks added together, and two taken away together, are one change each.
    [(s) => s.replace('## Notes\n', '## Notes\n\nOne.\n\nTwo.\n').replace(/## Checklist\n\n[\s\S]*?\n\n## Notes/, '## Notes'), ['gone', 'added']],
  ]
  for (const [edit, kinds] of edits) {
    const proposed = held(edit(text))
    const { changes, doc: accepted } = acceptAll(doc, proposed)
    assert.deepEqual(changes.map(kindOf), kinds, String(edit))
    assert.ok(accepted.eq(proposed), String(edit))
  }
})

test('a rewrite is each paragraph changed, paired with the one it rewrites, and a new one added, not all of them taken away and written again (D505)', () => {
  const letter = '# Letter\n\nHi Mr Durand,\n\nThe heating in my flat hasn\'t worked since Monday. It\'s really cold and the kids are sick.\n\nCan you send someone this week? I\'m home after 6pm.\n\n- Flat 4B\n\nThanks,\nAna\n'
  const formal = '# Letter\n\nDear Mr Durand,\n\nI am writing to let you know that the heating in my flat has not worked since Monday 20 October. The flat is very cold, and my children are unwell.\n\n'
    + 'Could you please send a technician by Friday 24 October? I am at home every day after 6 pm.\n\nIf the heating cannot be repaired by then, I would be grateful if you could lend us a temporary heater.\n\n- Flat 4B\n\nKind regards,\nAna Lima\n'
  const { changes, doc } = acceptAll(held(letter), held(formal))
  assert.deepEqual(changes.map(kindOf), ['changed', 'changed', 'changed', 'added', 'changed'])
  assert.ok(doc.eq(held(formal)))
})

test('in a line Jean changes, the words it changes are found, in English and in Japanese', () => {
  const line = (/** @type {string} */ text) => /** @type {import('prosemirror-model').Node} */ (parseDoc(text).firstChild)
  assert.deepEqual(tints(line('The quick brown fox jumps over the lazy dog.'), line('The quick red fox jumps over the lazy dog.')), [[10, 13]])
  assert.deepEqual(tints(line('東京で会議を開きます。'), line('大阪で会議を開きます。')), [[0, 2]])
  // Words with only a space or a sign between them are one: "19:30" to "20:00".
  assert.deepEqual(tints(line('Dinner at 19:30 tonight.'), line('Dinner at 20:00 tonight.')), [[10, 15]])
})

test('an empty line the person left, as Enter after the last line leaves one, is none of Jean\'s changes, and stays where it is', async () => {
  const text = await readFile(SAMPLE, 'utf8'), doc = held(text), empty = schema.nodes.paragraph.create()
  /** The document with an empty line after its `n`th block, the last by default. @param {number} [n] */
  const left = (n = doc.childCount) => { let at = 0; for (let i = 0; i < n; i++) at += doc.child(i).nodeSize; return doc.copy(doc.content.cut(0, at).append(Fragment.from(empty)).append(doc.content.cut(at))) }
  // Jean's text, which never holds one, is the same document: nothing to decide.
  assert.deepEqual(diff(left(), held(text)), [])
  // What Jean changes elsewhere is its one change, and the empty line is still there once it is accepted.
  const fortnight = held(text.replace('plan for the week', 'plan for the fortnight'))
  const { changes, doc: accepted } = acceptAll(left(), fortnight)
  assert.deepEqual(changes.map(kindOf), ['changed'])
  assert.ok(accepted.eq(fortnight.copy(fortnight.content.addToEnd(empty))))
  // An empty line is never the block Jean changes: what Jean writes beside one is added, the line kept.
  const under = acceptAll(left(2), held(text.replace('## Before we leave\n', 'A line Jean adds.\n\n## Before we leave\n')))
  assert.deepEqual(under.changes.map(kindOf), ['added'])
  assert.equal(under.doc.childCount, doc.childCount + 2)
})

test('inside a list or a table Jean changes, each item and each row is told apart: the same, changed, new or gone', () => {
  const inside = (/** @type {string} */ text) => { const all = /** @type {import('prosemirror-model').Node[]} */ ([]); parseDoc(text).firstChild?.forEach((child) => all.push(child)); return all }
  const told = (/** @type {string} */ was, /** @type {string} */ now) => pairs(inside(was), inside(now)).map(([a, b]) => (a && b ? (a.eq(b) ? 'same' : 'changed') : b ? 'new' : 'gone'))
  assert.deepEqual(told('- Book the train for Monday 08:12\n- Confirm the room with the venue\n- Vegetarian lunch for 5\n- Share this page with the team\n',
    '- Book the train for Monday 07:42\n- Confirm the room with the venue\n- Share this page with the team\n- Send the dietary form by Friday\n'), ['changed', 'same', 'gone', 'same', 'new'])
  assert.deepEqual(told('| Day | Budget |\n|:--|--:|\n| Monday | 1,240 € |\n| Tuesday | 860 € |\n', '| Day | Budget |\n|:--|--:|\n| Monday | 1,240 € |\n| Tuesday | 900 € |\n| Thursday | 120 € |\n'), ['same', 'same', 'changed', 'new'])
  // A task ticked is its item changed.
  assert.deepEqual(told('- [x] Venue booked\n- [ ] Train tickets\n', '- [x] Venue booked\n- [x] Train tickets\n'), ['same', 'changed'])
})

test('blocks moved next to each other keep a blank line between them, and read back as they were', () => {
  const { doc, sources } = parse('First.\n\nSecond.\n\nThird.\n')
  const two = doc.child(0).nodeSize + doc.child(1).nodeSize
  const text = serialize(doc.copy(doc.content.cut(two).append(doc.content.cut(0, two))), sources)
  assert.equal(text, 'Third.\n\nFirst.\n\nSecond.\n')
  assert.equal(parseDoc(text).childCount, 3)
})

test('two lists of a kind next to each other stay two: the second takes the other marker', () => {
  for (const [source, expected] of [['- a\n\nMid.\n\n- b\n', '- a\n\n* b\n'], ['1. a\n\nMid.\n\n1. b\n', '1. a\n\n1) b\n'], ['* a\n\nMid.\n\n* b\n', '* a\n\n- b\n']]) {
    const { doc, sources } = parse(source)
    const text = serialize(doc.copy(doc.content.cut(0, doc.child(0).nodeSize).append(doc.content.cut(doc.child(0).nodeSize + doc.child(1).nodeSize))), sources)
    assert.equal(text, expected)
    assert.equal(parseDoc(text).childCount, 2, text)
  }
})

test('columns side by side are Pandoc\'s fenced divs: read with any blocks in each, written back as they were, or again when changed (D501)', () => {
  const source = 'Before.\n\n:::: columns\n::: column\n## Left\n\n- one\n- two\n:::\n\n::: column\nRight, **bold**.\n:::\n::::\n\nAfter.\n'
  const { doc, sources } = parse(source)
  assert.deepEqual([...Array(doc.childCount).keys()].map((i) => doc.child(i).type.name), ['paragraph', 'columns', 'paragraph'])
  const [left, right] = [doc.child(1).child(0), doc.child(1).child(1)]
  assert.deepEqual([left.child(0).type.name, left.child(1).type.name, right.textContent], ['heading', 'bullet_list', 'Right, bold.'])
  assert.equal(serialize(doc, sources), source)
  // Changed, they are written again as Pandoc writes them, and read back as the same block; an empty column stays one.
  const empty = schema.nodes.columns.create(null, [left, right, schema.nodes.column.create(null, schema.nodes.paragraph.create())])
  const text = blockMarkdown(empty)
  assert.equal(text, ':::: columns\n::: column\n## Left\n\n- one\n- two\n:::\n\n::: column\nRight, **bold**.\n:::\n\n::: column\n:::\n::::')
  assert.ok(same(parseDoc(text).firstChild, empty))
  // Without their closing fence, or inside a quote, they are what they were written as; Pandoc's {.columns} opens them too.
  assert.equal(parseDoc(':::: columns\n::: column\nOpen.\n').child(0).type.name, 'paragraph')
  assert.equal(parseDoc('> ::: columns\n> ::: column\n> In.\n> :::\n> :::\n').firstChild?.firstChild?.type.name, 'raw_block')
  assert.equal(parseDoc('::: {.columns}\n::: {.column width="40%"}\nA\n:::\n:::\n').firstChild?.childCount, 1)
})

/**
 * Moves the blocks from the ith to the jth, or the caret's, up or down, and gives the Markdown and what is selected after.
 * @param {string} source @param {number | null} i @param {number} j @param {-1 | 1} dir @param {number} [caret]
 */
function move(source, i, j, dir, caret = 0) {
  const { doc, sources } = titled(parse(source))
  const all = units(doc)
  let state = EditorState.create({ doc, selection: i === null ? TextSelection.create(doc, caret) : BlockSelection.create(doc, all[i].from, all[j].to) })
  const moved = moveBlocks(dir)(state, (tr) => { state = state.apply(tr) })
  return { moved, text: serialize(state.doc, sources), chosen: blockRange(state).chosen.map((unit) => unit.node.textContent), type: state.selection.toJSON().type }
}

test('a table of contents is `[TOC]` alone on its line, as GitLab, Typora and Python-Markdown write it: read and written as it was; it lists the headings with words, but the title, each under the one above it', () => {
  const source = '# Trip\n\n[TOC]\n\n## Before\n\nPack.\n\n### Papers\n\n### \n\n## **On** the way\n\n#### Snacks\n\n## Back\n\nA [TOC] in a line, and [toc]:\n\n[toc]\n'
  const { doc, sources } = titled(parse(source))
  assert.deepEqual(doc.children.map((node) => node.type.name), ['title', 'toc', 'heading', 'paragraph', 'heading', 'heading', 'heading', 'heading', 'heading', 'paragraph', 'toc'])
  assert.equal(serialize(doc, sources), source)
  assert.equal(blockMarkdown(schema.nodes.toc.create()), '[TOC]')
  const heads = outline(doc)
  assert.deepEqual(heads.map(({ node }) => node.textContent), ['Before', 'Papers', 'On the way', 'Snacks', 'Back'])
  assert.deepEqual(heads.map(({ pos }) => doc.nodeAt(pos)?.type.name), ['heading', 'heading', 'heading', 'heading', 'heading'])
  /** @param {import('../app/caps/documents/markdown.js').Entry[]} entries @returns {any[]} */
  const shape = (entries) => entries.map(({ node, i, kids }) => [i, node.textContent, ...(kids.length ? [shape(kids)] : [])])
  assert.deepEqual(shape(tree(heads)), [[0, 'Before', [[1, 'Papers']]], [2, 'On the way', [[3, 'Snacks']]], [4, 'Back']])
  // A heading higher than the first starts the list again, and one lower than the one above it goes under it all the same.
  assert.deepEqual(shape(tree(outline(parseDoc('### Deep\n\n# Top\n\n### Under\n')))), [[0, 'Deep'], [1, 'Top', [[2, 'Under']]]])
  // Where nothing draws it (Word, a copy, a share), it is the list of the headings, their marks kept; with none, nothing.
  assert.equal(serialize(withContents(doc), sources), source.replace(/^\[TOC\]$/m, '- Before\n  - Papers\n- **On** the way\n  - Snacks\n- Back').replace(/\n\[toc\]\n$/, '\n- Before\n  - Papers\n- **On** the way\n  - Snacks\n- Back\n'))
  assert.equal(serialize(withContents(titled(parse('# Trip\n\n[TOC]\n\nNo heading.\n')).doc)), '# Trip\n\nNo heading.\n')
})

test('a list\'s items are blocks of their own: among their list, out of it as a list of their own, into the list beside them', () => {
  const doc = 'Para.\n\n- one\n- two\n- three\n\nLast.\n'
  assert.deepEqual(units(parseDoc(doc)).map((unit) => unit.node.textContent), ['Para.', 'one', 'two', 'three', 'Last.'])
  assert.deepEqual(move(doc, 2, 2, -1), { moved: true, text: 'Para.\n\n- two\n- one\n- three\n\nLast.\n', chosen: ['two'], type: 'block' })
  assert.equal(move(doc, 1, 1, -1).text, '- one\n\nPara.\n\n- two\n- three\n\nLast.\n')
  assert.equal(move(doc, 3, 3, 1).text, 'Para.\n\n- one\n- two\n\nLast.\n\n- three\n')
  assert.deepEqual(move(doc, 1, 3, 1).chosen, ['one', 'two', 'three'])
  assert.equal(move(doc, 1, 3, 1).text, 'Para.\n\nLast.\n\n- one\n- two\n- three\n')
  // A paragraph moves past a whole list, and a block at the top moves no higher.
  assert.equal(move(doc, 0, 0, 1).text, '- one\n- two\n- three\n\nPara.\n\nLast.\n')
  assert.equal(move(doc, 0, 0, -1).moved, false)
  // An item next to a list of its kind joins it, at its end from below and at its start from above.
  assert.equal(move('- a\n- b\n\n* c\n\nMid.\n', 2, 2, -1).text, '- a\n- b\n- c\n\nMid.\n')
  assert.equal(move('- a\n- b\n\n* c\n\nMid.\n', 1, 1, 1).text, '- a\n\n* b\n* c\n\nMid.\n')
  // An item moves with what is nested in it, and the caret's own block moves, the caret with it.
  assert.equal(move('Para.\n\n- one\n  - nested\n- two\n', 1, 1, 1).text, 'Para.\n\n- two\n- one\n  - nested\n')
  const caret = move(doc, null, 0, 1, units(held(doc))[2].at + 2)
  assert.deepEqual([caret.text, caret.type, caret.chosen], ['Para.\n\n- one\n- three\n- two\n\nLast.\n', 'text', ['two']])
})

test('a document\'s first line is its title, text alone: its first heading of the first level, else an empty one, which isn\'t written; nothing goes before it', () => {
  /** The editor's document, valid as its schema has it, its first line, and what it writes. @param {string} source @param {import('prosemirror-model').Node} [keep] */
  const read = (source, keep) => {
    const { doc, sources } = titled(parse(source), keep)
    doc.check()
    return [doc.firstChild?.type.name, doc.firstChild?.textContent, serialize(doc, sources)]
  }
  assert.deepEqual(read(''), ['title', '', ''])
  assert.deepEqual(read('# Notes\n\nText.\n'), ['title', 'Notes', '# Notes\n\nText.\n'])
  assert.deepEqual(read('Text.\n\n# Later\n'), ['title', '', 'Text.\n\n# Later\n'])
  assert.deepEqual(read('## Sub\n\nText.\n'), ['title', '', '## Sub\n\nText.\n'])
  // Its words alone: marks and a picture go; written again only then.
  assert.deepEqual(read('# The **Q3** plan ![chart](c.png) for *all*\n\nText.\n'), ['title', 'The Q3 plan for all', '# The Q3 plan for all\n\nText.\n'])
  // Jean's version without one keeps the title it had.
  const keep = /** @type {import('prosemirror-model').Node} */ (titled(parse('# Mine\n')).doc.firstChild)
  assert.deepEqual(read('Text.\n', keep), ['title', 'Mine', '# Mine\n\nText.\n'])
  assert.deepEqual(read('# Theirs\n\nText.\n', keep), ['title', 'Theirs', '# Theirs\n\nText.\n'])
  // A block moves no higher than the first after the title.
  assert.equal(move('# T\n\nPara.\n\nNext.\n', 0, 0, -1).moved, false)
  assert.equal(move('# T\n\nPara.\n\nNext.\n', 1, 1, -1).text, '# T\n\nNext.\n\nPara.\n')
})

test('text pasted that reads as Markdown makes the blocks it says where it goes, in an empty title a whole document; any other stays lines', () => {
  /**
   * A document, the caret after `before`'s first match, on an empty line at its end when it is null, in the title when '', and `text`
   * pasted there, written. @param {string} source @param {string | null} before @param {string} text
   */
  const paste = (source, before, text) => {
    const read = titled(parse(source)), doc = before === null ? read.doc.copy(read.doc.content.addToEnd(schema.nodes.paragraph.create())) : read.doc
    let at = before === null ? doc.content.size - 1 : before ? -1 : 1
    doc.descendants((node, pos) => { if (at < 0 && node.text?.includes(before ?? '')) at = pos + node.text.indexOf(before ?? '') + String(before).length })
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, at) })
    const slice = pasted(text, state.selection.$from)
    if (!slice) return null
    const next = state.apply(state.tr.replaceSelection(slice)).doc
    next.check()
    return serialize(next, read.sources)
  }
  // Plain text: lines of an email, a sum, one line that starts as an item would.
  for (const text of ['Hi Anna,\nThanks for the figures.\nBest, Omar', 'Total: 5*3*2 = 30', '- Omar, our host', '1. Introduction', '#hashtag and a [bracket] (aside)']) assert.equal(paste('Start.\n', null, text), null, text)
  // Each sign of Markdown, on an empty line.
  for (const [text, written] of [
    ['# Plan\n\nText.', '# Plan\n\nText.'], ['> Said.', '> Said.'], ['```js\nx()\n```', '```js\nx()\n```'], ['| a | b |\n| --- | --- |\n| 1 | 2 |', '| a | b |\n| --- | --- |\n| 1 | 2 |'],
    ['- one\n- two', '- one\n- two'], ['1. one\n2. two', '1. one\n2. two'], ['See [the site](https://example.com).', 'See [the site](https://example.com).'], ['a **bold** word', 'a **bold** word'], ['run `npm test`', 'run `npm test`'],
  ]) assert.equal(paste('Start.\n', null, text), `Start.\n\n${written}\n`, text)
  // In a line, its first line joins the words before, its last the words after, as any paste does.
  assert.equal(paste('Start  end.\n', 'Start ', 'a **bold** and\n\n- one\n- two'), 'Start a **bold** and\n\n- one\n- two end.\n')
  assert.equal(paste('Start.\n', 'Start.', '## Plan\n\nText.'), 'Start.Plan\n\nText.\n')
  // In an empty title, a whole document: its first heading of the first level the title, else none, and one line its words.
  assert.equal(paste('', '', '# Report\n\nIntro, *short*.\n\n## Part\n\n- a\n- b\n'), '# Report\n\nIntro, *short*.\n\n## Part\n\n- a\n- b\n')
  assert.equal(paste('', '', '## Part\n\nIntro.\n'), '## Part\n\nIntro.\n')
  assert.equal(paste('', '', 'The **Q3** plan'), '# The Q3 plan\n')
  // In a title with words, its first line joins them, plain.
  assert.equal(paste('# Notes\n\nText.\n', 'Notes', ' on **Q3**\n\nMore.'), '# Notes on Q3\n\nMore.\n\nText.\n')
})

test('HTML of lines of text alone, as a code editor or a browser\'s page of a text file copies Markdown, is told from HTML that shows more', () => {
  /** An element of the tree the sealed frame hands back. @param {string} tag @param {import('../app/caps/documents/clipboard.js').Tree} children @param {Record<string, string>} [style] */
  const el = (tag, children, style = {}) => ({ tag, attrs: {}, style, children })
  assert.equal(bare([el('pre', ['# Title\n\n- one\n- two'], { fontWeight: '400' })]), true)
  assert.equal(bare([el('div', [el('div', [el('span', ['# Title'], { fontWeight: 'bold' })]), el('div', [el('br', [])]), el('div', [el('span', ['- one'])])])]), true)
  assert.equal(bare([el('p', ['# Title']), el('p', [el('span', ['Text.'])])]), true)
  for (const tree of [[el('h1', ['Title'])], [el('p', [el('b', ['Bold'])])], [el('pre', [el('span', ['# a comment'])])], [el('p', [el('a', ['site'])])], [el('ul', [el('li', ['one'])])], [el('img', [])]]) assert.equal(bare(tree), false, JSON.stringify(tree))
})

test('a line is marked with its language only where Jean is sure of it, whatever language Jean is read in (RGAA 8.7)', async () => {
  const { langOf } = await import('../app/ui/dom.js')
  /** Each line's mark, the page in `lang`. @param {string} lang @param {string[]} lines */
  const marks = (lang, lines) => {
    const was = globalThis.document
    globalThis.document = /** @type {any} */ ({ documentElement: { lang } })
    try { return lines.map(langOf) } finally { globalThis.document = was }
  }
  const other = ['The team met in Lyon.', 'ذهب الفريق إلى المدينة وعاد في المساء.', 'チームは朝早く出発しました。']
  assert.deepEqual(marks('fr', ['Voici le plan, tiré des trois fichiers partagés, et le site du lieu.', ...other]), ['', 'en', 'ar', 'ja'])
  // Short French shares its few words with other languages: never marked as one of them, whichever language the page is in.
  for (const lang of ['fr', 'en', 'ro', 'nl', 'ar', 'ja']) assert.deepEqual(marks(lang, ['Programme de la semaine', 'À faire avant de partir']), ['', ''], lang)
  assert.deepEqual(marks('en', ['Voici le plan, tiré des trois fichiers partagés, et le site du lieu.', ...other]), ['fr', '', 'ar', 'ja'])
})

test('two versions of a document merge line by line from the one both came from: each side’s changes kept, the same change once, both where they differ', () => {
  const base = '# Trip\n\nWe leave on Monday.\n\n- tickets\n- passports\n\nCall Anna.\n'
  // One side alone changed: its version; neither, or both the same: that one.
  assert.equal(merge3(base, base, base), base)
  assert.equal(merge3(base, base.replace('Monday', 'Tuesday'), base), base.replace('Monday', 'Tuesday'))
  assert.equal(merge3(base, base, base.replace('Anna', 'Ana')), base.replace('Anna', 'Ana'))
  assert.equal(merge3(base, base.replace('Anna', 'Ana'), base.replace('Anna', 'Ana')), base.replace('Anna', 'Ana'))
  // Each changed its own lines, one took a line away and the other added one: all of it.
  const mine = base.replace('Monday', 'Tuesday').replace('- passports\n', '')
  const theirs = base.replace('Call Anna.', 'Call Anna and Tom.\nBring snacks.')
  assert.equal(merge3(base, mine, theirs), '# Trip\n\nWe leave on Tuesday.\n\n- tickets\n\nCall Anna and Tom.\nBring snacks.\n')
  // Side by side, a line taken away and one added are changed apart: both stay, the line taken away with them.
  assert.equal(merge3(base, mine, base.replace('- tickets\n', '- tickets\n- adapters\n')), base.replace('Monday', 'Tuesday').replace('- tickets\n', '- tickets\n- adapters\n'))
  // The same line changed apart: both stay, this side's first, as paragraphs of their own; a change beats taking it away.
  assert.equal(merge3(base, base.replace('Monday', 'Tuesday'), base.replace('Monday', 'Friday')), base.replace('We leave on Monday.', 'We leave on Tuesday.\n\nWe leave on Friday.'))
  assert.equal(merge3(base, base.replace('Call Anna.\n', ''), base.replace('Anna', 'Ana')), base.replace('Anna', 'Ana'))
  // Long: only what lies between the lines all three share at their start and end is lined up, and too much of it is left to the newer.
  const long = Array.from({ length: 30_000 }, (_, i) => `Line ${i}.`).join('\n')
  const merged = merge3(long, long.replace('Line 15000.', 'Line fifteen thousand.'), long.replace('Line 15010.', 'Line 15 010.'))
  assert.equal(merged, long.replace('Line 15000.', 'Line fifteen thousand.').replace('Line 15010.', 'Line 15 010.'))
  assert.equal(merge3(long, `${long}\nmine`, `theirs\n${long}`), null)
})

test('two versions with none both came from merge from the lines both hold: what only one has stays, both where they differ, the same once', () => {
  const mine = '# Memory\n\n- Likes tea\n- Lives in Lyon\n- Has a cat\n'
  const theirs = '# Memory\n\n- Likes tea\n- Lives in Paris\n- Speaks Japanese\n'
  assert.equal(merge2(mine, mine), mine)
  assert.equal(merge2(mine, theirs), '# Memory\n\n- Likes tea\n- Lives in Lyon\n- Has a cat\n\n- Lives in Paris\n- Speaks Japanese\n')
  assert.equal(merge2('', theirs), theirs)
  assert.equal(merge2(Array.from({ length: 3000 }, (_, i) => `${i}`).join('\n'), Array.from({ length: 3000 }, (_, i) => `${i}.`).join('\n')), null, 'too long to line up')
})

test('another person’s caret is found where it is in this copy, whatever changed above it meanwhile, and nonsense never throws', () => {
  /** Where a word starts. @param {import('prosemirror-model').Node} doc @param {string} word */
  const at = (doc, word) => { let found = -1; doc.descendants((node, pos) => { if (found < 0 && node.isText && node.text?.includes(word)) found = pos + node.text.indexOf(word) }); return found }
  const theirs = held('# Lisbon\n\nFriday: land at 20:15.\n\nSaturday: the castle in the morning.\n')
  const given = [spot(theirs, at(theirs, 'castle')), spot(theirs, at(theirs, 'Friday'))]
  assert.equal(place(theirs, given[0]), at(theirs, 'castle'))
  // Here, a paragraph came above it and a list between: each still on its own words.
  const mine = held('# Lisbon\n\nThursday: pack.\n\nFriday: land at 20:15.\n\n- tickets\n- passports\n\nSaturday: the castle in the morning.\n')
  assert.equal(place(mine, given[0]), at(mine, 'castle'))
  assert.equal(place(mine, given[1]), at(mine, 'Friday'))
  // Its own block changed meanwhile, as someone types in it: the block at its index, never past its words.
  const typed = held('# Lisbon\n\nFriday: land at 20:15.\n\nSat.\n')
  assert.equal(place(typed, given[0]), at(typed, 'Sat.') + 'Sat.'.length)
  // Past the last block, inside it; and what no copy would say.
  assert.equal(place(theirs, spot(theirs, theirs.content.size)), theirs.content.size - 1)
  for (const nonsense of [[Number.NaN, 1e12, ''], [-5, -5, 'x'], [1e9, 3, null]]) assert.ok(place(theirs, /** @type {any} */ (nonsense)) >= 0)
})

test('the link the caret is in: its address and all of it, its bold words too, at either end as well; none with words selected, in plain words or in the title', () => {
  const doc = held('# Trip\n\nSee [the hotel’s **own** site](https://example.org/hotel) before Friday, then [Ana](mailto:ana@example.org).\n')
  /** Where a word starts. @param {string} word */
  const at = (word) => { let found = -1; doc.descendants((node, pos) => { if (found < 0 && node.isText && node.text?.includes(word)) found = pos + node.text.indexOf(word) }); return found }
  /** @param {number} from @param {number} [to] */
  const found = (from, to = from) => linkAt(EditorState.create({ doc, selection: TextSelection.create(doc, from, to) }), schema.marks.link)
  const whole = { href: 'https://example.org/hotel', from: at('the hotel'), to: at(' before') }
  assert.deepEqual(found(at('hotel')), whole)
  assert.deepEqual(found(at('own') + 1), whole, 'in its bold words, a text of their own')
  assert.deepEqual(found(whole.from), whole)
  assert.deepEqual(found(whole.to), whole)
  assert.deepEqual(found(at('Ana') + 1), { href: 'mailto:ana@example.org', from: at('Ana'), to: at('Ana') + 3 })
  assert.equal(found(at('Friday')), null)
  assert.equal(found(at('hotel'), at('own')), null, 'words selected are the bubble’s other say')
  assert.equal(found(1), null)
})
