// SPDX-License-Identifier: MIT
// Sites (D720): a site's paths and changes, what the brain is given, and its check from its files, which npm run sites measures
// brains with too; its looks (D739), each readable by day and by night, and the colours the brain writes put as their properties; words
// retyped in place (D741), each the one text of its page that read so, written as text; its directions (D778), each a part of its
// skill's sheet; and how alike sites are, which npm run sites counts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkFiles, told, SEEN } from '../app/caps/sites/check.js'
import { pathIn, changed, reach, PLACE, sited, played, retyped, waitingOf } from '../app/caps/sites/file.js'
import { SCRIPT, scriptOf, withReplies, formed } from '../app/caps/sites/replies.js'
import { checkScreens } from '../app/caps/prototypes/check.js'
import { LINES, SITE, CHANGE } from '../app/caps/sites/tool.js'
import { styleOf, shared, alike } from './sites/alike.js'
import { LOOK, FACES, STYLES, dealt, lookOf, ownLook, projectLook, facesOf, cssOf, worn, saidOf } from '../app/caps/sites/look.js'
import { BASE, FLOOR } from '../app/caps/sites/floor.js'
import { contrast } from '../app/ui/colour.js'
import { readFile } from 'node:fs/promises'

const encode = (/** @type {string} */ text) => new TextEncoder().encode(text)

/** A page as the skill asks for one. @param {string} lang @param {string} title @param {string} body @param {string} [head] */
const page = (lang, title, body, head = '') => /* html */ `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${title}: breads baked every morning, cakes to order, and a shop open six days a week.">
<meta property="og:title" content="${title}"><meta property="og:description" content="Breads baked every morning."><meta property="og:type" content="website">
<link rel="stylesheet" href="${lang === 'en' ? '' : '../'}style.css">${head}</head>
<body><header><a href="index.html">Fournil</a><nav aria-label="Main"><a href="index.html" aria-current="page">Home</a></nav></header>
<main>${body}</main><footer><p>[your address]</p></footer></body></html>`

const versions = /* html */ '<link rel="alternate" hreflang="en" href="/index.html"><link rel="alternate" hreflang="ar" href="/ar/index.html">'

test('a site as the skill asks passes, in two languages, one right to left', () => {
  const files = new Map([
    ['index.html', encode(page('en', 'Fournil · Bakery', '<a href="ar/index.html" lang="ar" hreflang="ar">العربية</a><h1>Bread every morning</h1><img src="bread.jpg" alt="A loaf on a board" width="800" height="600"><form method="post" data-form="cake"><label for="email">Email</label><input id="email" type="email" name="email"><button>Send</button><p data-sent hidden>Thank you: we write back within a day.</p><p data-unsent hidden>It didn’t go. Call us instead.</p></form>', versions))],
    ['ar/index.html', encode(page('ar', 'فورنيل · مخبز', '<h1>خبز كل صباح</h1>', versions))],
    ['style.css', encode('body { margin-inline: auto; padding-block: 1rem; text-align: start; }')],
    ['bread.jpg', new Uint8Array([0xff, 0xd8, 0xff])],
  ])
  const report = checkFiles(files)
  assert.deepEqual(report.problems, [])
  assert.deepEqual(report.languages, ['en', 'ar'])
  assert.deepEqual(report.fill, ['[your address] (index.html, ar/index.html)'])
  assert.match(told(report, { name: 'Fournil', place: 'sites/1-fournil' }), /nothing to fix/)
})

test('what the skill forbids is each said, with its page', () => {
  const files = new Map([
    ['index.html', encode(/* html */ `<!doctype html><html><head><title></title><script src="https://cdn.example/lib.js"></script></head><body>
<h1>One</h1><h3>Skipped</h3><img src="missing.jpg"><a href="about.html"></a><button onclick="go()">Go</button><script>go = () => 1</script>
<form action="https://forms.example/x"><input name="password" type="password"></form></body></html>`)],
    ['lost.html', encode(page('en', 'Lost', '<h1>Lost</h1>'))],
    ['style.css', encode('@import url("https://fonts.example/a.css");')],
  ])
  const { problems } = checkFiles(files)
  for (const expected of ['<html> says no lang', 'its title is 0 characters', 'it loads https://cdn.example/lib.js from another site', 'its h3 “Skipped” follows an h1',
    'the picture missing.jpg has no alt', 'the picture missing.jpg is nothing the site has', 'a link to about.html has no name', 'its link to about.html reaches nothing',
    'onclick="…" runs a script', 'a script inside the page', 'a form sends to https://forms.example/x', 'a field asks for a password', 'it has 0 main part',
    'lost.html: nothing leads to it from index.html', 'style.css: it loads something from another site']) {
    assert.ok(problems.some((problem) => problem.includes(expected)), `missing: ${expected}\n${problems.join('\n')}`)
  }
})

test('a form says in the page’s words whether what was sent went, each field named, both lines hidden until then; a prototype’s needn’t (D751)', () => {
  const form = (/** @type {string} */ inside) => new Map([['index.html', encode(page('en', 'Fournil · Bakery', `<h1>Order a cake</h1><form method="post" data-form="orders"><label for="who">Your name</label>${inside}<button>Order</button></form>`))]])
  const said = (/** @type {string} */ inside) => checkFiles(form(inside)).problems.filter((problem) => problem.includes('form'))
  assert.deepEqual(said('<input id="who" name="who"><p data-sent hidden>Thanks.</p><p data-unsent hidden>It didn’t go.</p>'), [])
  assert.deepEqual(said('<input id="who">'), ['index.html: a form has no [data-sent] element: a hidden line saying, in the page’s words, that what was sent went and what happens next',
    'index.html: a form has no [data-unsent] element: a hidden line saying, in the page’s words, that it didn’t go and how else to reach them', 'index.html: a form’s field #who has no name, so what is typed in it isn’t sent'])
  assert.deepEqual(said('<input id="who" name="who"><p data-sent>Thanks.</p><p data-unsent hidden>No.</p>'), ['index.html: a form’s [data-sent] shows before anything is sent: give it hidden'])
  // A prototype's form sends nowhere: none of this is said of it.
  assert.equal(checkScreens(form('<input id="who">')).problems.filter((problem) => problem.includes('form')).length, 0)
})

test('a site with a form goes online with the script its replies go with, each page with one loading it; one without, as it is (D751)', () => {
  const files = new Map([['index.html', encode('<html><head><title>A</title></head><body><form method="post" data-form="orders"></form></body></html>')], ['fr/index.html', encode('<p>Bonjour</p>')], ['style.css', encode('p {}')]])
  const out = withReplies(files, scriptOf('https://hst.ing', 'KEY'))
  assert.deepEqual([...out.keys()], ['index.html', 'fr/index.html', 'style.css', SCRIPT])
  assert.equal(new TextDecoder().decode(out.get('index.html')), `<html><head><title>A</title><script src="/${SCRIPT}" defer></script></head><body><form method="post" data-form="orders"></form></body></html>`)
  assert.equal(out.get('fr/index.html'), files.get('fr/index.html'))
  const script = new TextDecoder().decode(out.get(SCRIPT))
  assert.match(script, /^\/\/ Jean's script for this site's forms/)
  assert.match(script, /const at = "https:\/\/hst\.ing", key = "KEY"/)
  assert.match(script, /fetch\(at \+ '\/v1\/sites\/' \+ location\.hostname\.split\('\.'\)\[0\] \+ '\/replies'/)
  // The same files make the same script and pages, so Publish again finds nothing changed.
  assert.deepEqual(withReplies(files, scriptOf('https://hst.ing', 'KEY')), out)
  const plain = new Map([['index.html', encode('<form method="post"></form>')]])
  assert.equal(withReplies(plain, 'x'), plain)
  assert.ok(formed('<form class="a" data-form="rsvp">') && !formed('<form data-formula="x">') && !formed('<p data-form="x">'))
})

test('each language has every page, and names the others', () => {
  const files = new Map([
    ['index.html', encode(page('en', 'Home', '<h1>Home</h1><a href="prices.html">Prices</a>'))],
    ['prices.html', encode(page('en', 'Prices', '<h1>Prices</h1>'))],
    ['fr/index.html', encode(page('fr', 'Accueil', '<h1>Accueil</h1>'))],
    ['style.css', encode('p { margin-left: 1rem; }')],
  ])
  const { problems } = checkFiles(files)
  assert.ok(problems.includes('fr/prices.html is missing: each language has every page'))
  assert.ok(problems.some((problem) => problem.startsWith('index.html: it names no version in en, fr')))
  // margin-left is only backwards where a language reads right to left: none here.
  assert.ok(!problems.some((problem) => problem.includes('physical')))
})

test("a site's paths: its own files, never its record, a hidden file, one outside it, a kind it doesn't hold or the script its forms go online with", () => {
  assert.equal(pathIn('./fr/index.html'), 'fr/index.html')
  assert.equal(pathIn('/photos/dunes.JPG'), 'photos/dunes.JPG')
  for (const wrong of ['', 'site.json', '../index.html', 'a//b.html', '.hidden/page.html', 'https://example.com/a.html', 'notes.docx', 'app.php', SCRIPT]) assert.throws(() => pathIn(wrong), undefined, wrong)
  assert.ok(PLACE.test('sites/01ABC-bakery') && !PLACE.test('sites/01ABC-bakery/index.html') && !PLACE.test('sites/.cache'))
  const files = new Map([['index.html', 1], ['fr/index.html', 1], ['menu.html', 1]])
  assert.deepEqual(['', 'fr/', 'fr', 'menu', 'menu.html', 'missing'].map((path) => reach(files, path)), ['index.html', 'fr/index.html', 'fr/index.html', 'menu.html', 'menu.html', null])
})

test('a change by exact passages: each found once in its file, or nothing changed and each failure said', () => {
  const files = new Map([['index.html', encode('<h1>Bread</h1><p>Bread</p>')], ['style.css', encode('a { color: red }')]])
  const done = changed(files, [{ path: 'style.css', old: 'red', new: 'brown' }])
  assert.ok('files' in done)
  assert.equal(new TextDecoder().decode(done.files.get('style.css')), 'a { color: brown }')
  assert.equal(new TextDecoder().decode(files.get('style.css')), 'a { color: red }', 'the site as it was is left alone')
  const failed = changed(files, [{ path: 'index.html', old: 'Bread', new: 'Cake' }, { path: 'about.html', old: 'x', new: 'y' }, { path: 'style.css', old: 'red', new: 'pink' }])
  assert.ok('error' in failed)
  assert.match(failed.error, /index\.html: the passage "Bread" is found 2 times, not once; about\.html isn't in the site/)
  assert.match(failed.error, /^Nothing changed/)
})

test('a page on its own as a site the host runs: its scripts in files of their own, what its on…="" do in one more, its data and its styles left in', () => {
  const page = /* html */ `<!doctype html><html lang="fr"><head><title>Pain</title><style>b { color: red }</style><script type="application/json" id="d">{"a":1}</script>
<script>let loaves = 3</script><script type="module">import './x.js'</script><script src="kept.js"></script></head>
<body><button onclick="loaves++; show(&quot;pain&quot;)" class="go">+</button><input onInput='say(this.value)'><img src="a.png"/></body></html>`
  const files = sited(page)
  assert.deepEqual([...files.keys()], ['script-1.js', 'script-2.js', 'on.js', 'index.html'])
  assert.equal(files.get('script-1.js'), 'let loaves = 3')
  assert.equal(files.get('script-2.js'), "import './x.js'")
  const index = String(files.get('index.html'))
  assert.match(index, /<script src="script-1\.js"><\/script><script src="script-2\.js" type="module"><\/script><script src="kept\.js"><\/script>/)
  assert.match(index, /<script type="application\/json" id="d">\{"a":1\}<\/script>/)
  assert.match(index, /<style>b \{ color: red \}<\/style>/)
  assert.match(index, /<button class="go" data-on="1">\+<\/button><input data-on="2"><img src="a\.png"\/><script src="on\.js"><\/script><\/body>/)
  assert.doesNotMatch(index, /on(click|input)=/i)
  assert.equal(files.get('on.js'), `document.querySelector('[data-on="1"]').addEventListener('click', function (event) {\nloaves++; show("pain")\n})\n`
    + `document.querySelector('[data-on="2"]').addEventListener('input', function (event) {\nsay(this.value)\n})`)
  // A page with nothing inside to move is the same page.
  assert.deepEqual([...sited('<p>Hi</p>')], [['index.html', '<p>Hi</p>']])
  // A policy of its own, written for the page opened alone (a game's allows inline scripts only), would stop the files its scripts become: the host's holds.
  const own = sited(`<head><META charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'unsafe-inline' data: blob:"><meta http-equiv=content-security-policy content="default-src 'none'"><script>go()</script>`)
  assert.equal(own.get('index.html'), '<head><META charset="utf-8"><script src="script-1.js"></script>')
})

test('what the brain is given: a line each within 40 tokens, schemas within 400', () => {
  assert.deepEqual(LINES.map((line) => line.name), [SITE.name, CHANGE.name])
  for (const line of LINES) assert.ok(Math.ceil(`- ${line.name}: ${line.line}`.length / 4) <= 40, line.line)
  for (const spec of [SITE, CHANGE]) assert.ok(Math.ceil(JSON.stringify(spec).length / 4) <= 400, `${spec.name}: ${JSON.stringify(spec).length} characters`)
})

const { palettes } = JSON.parse(await readFile(new URL('../app/caps/designs/layouts.json', import.meta.url), 'utf8'))
const styles = Object.keys(STYLES), designs = await readFile(new URL('../app/caps/designs/designs.css', import.meta.url), 'utf8'), decode = (/** @type {Uint8Array | undefined} */ bytes) => new TextDecoder().decode(bytes)

test('every look, dealt, the project’s or the brain’s, reads at AA by day and by night, in every style', () => {
  const looks = [...styles.flatMap((style) => palettes.map((/** @type {any} */ one) => lookOf(one.id, style, { paper: one.ground, ink: one.ink, accent: one.accent, accent2: one.accent2 }))),
    ownLook({ accent: '#c2410c' }, 'vibrant'), ownLook({ accent: '#ffe066', paper: '#fffef5', ink: '#777777' }, 'soft'), ownLook({ accent: '#7dd3fc', paper: '#0b1020' }, 'minimal'),
    projectLook({ primary: '#e11d48', voice: 'elegant', soft: '#fde2e7', dark: { paper: '#101014', primary: '#ff7799' } }, (colour) => colour), projectLook({ primary: '#ffcc00' }, (colour) => colour)]
  const pairs = [['ink', 'paper'], ['ink', 'tint'], ['quiet', 'paper'], ['quiet', 'tint'], ['accent', 'paper'], ['accent', 'tint'], ['accent-2', 'paper'], ['accent-2', 'tint'], ['on-accent', 'accent'], ['on-accent', 'accent-2']]
  for (const look of looks) {
    assert.ok(look)
    for (const when of /** @type {const} */ (['day', 'night'])) for (const [words, ground] of pairs) {
      const colours = /** @type {Record<string, string>} */ (look[when])
      assert.ok(contrast(colours[words], colours[ground]) >= 4.5, `${look.id} by ${when}: ${words} ${colours[words]} on ${ground} ${colours[ground]}`)
    }
    // A night of its own: a dark paper, unless the day's is dark already.
    assert.ok(contrast(look.night.paper, '#000000') < contrast(look.night.paper, '#ffffff'), look.id)
  }
  assert.equal(ownLook({ accent: 'teal' }, 'soft'), null)
  assert.equal(projectLook({ voice: 'bold' }, (colour) => colour), null)
  // A style it doesn't know is the one given; a project's voice asks for the style nearest it.
  assert.deepEqual([ownLook({ accent: '#c2410c', type: 'brutal' }, 'soft')?.voice, ownLook({ accent: '#c2410c', type: 'minimal' }, 'soft')?.voice], ['soft', 'minimal'])
  assert.deepEqual(['bold', 'handwritten', undefined].map((voice) => projectLook({ primary: '#0057b8', voice }, (colour) => colour)?.voice), ['vibrant', 'soft', 'corporate'])
})

test('three looks are dealt, the project’s first, then the brain’s, then palettes apart, each in a style of its own, the same each time; the one worn kept (D780)', () => {
  const page = (/** @type {string} */ lang) => new Map([['index.html', encode(`<!doctype html><html lang="${lang}" dir="ltr"><head></head></html>`)]])
  const project = () => projectLook({ primary: '#0057b8', voice: 'handwritten' }, (colour) => colour)
  const given = { accent: '#2a6f4e', type: 'elegant' }, three = dealt({ files: page('ja'), seed: 'sites/01J-bakery', palettes, project, given })
  assert.deepEqual(three.looks.map((look) => look.id).slice(0, 2), ['project', 'own'])
  assert.equal(new Set(three.looks.map((look) => look.voice)).size, 3, 'three styles')
  assert.deepEqual([three.look.id, three.look.voice], ['own', 'elegant'], 'the colours and style given are worn at once')
  assert.deepEqual(three.kept, { id: 'own', voice: 'elegant', own: given })
  // Picked again, the brain's colours stay among them, kept.
  const again = dealt({ files: page('ja'), seed: 'sites/01J-bakery', palettes, project, kept: { ...three.kept, id: 'project', voice: 'soft' } })
  assert.deepEqual([again.look.id, again.looks[1].id, again.kept.own], ['project', 'own', given])
  const plain = dealt({ files: page('en'), seed: 'sites/01J-bakery', palettes })
  assert.equal(new Set(plain.looks.map((look) => look.id)).size, 3)
  assert.equal(new Set(plain.looks.map((look) => look.voice)).size, 3)
  assert.equal(plain.look, plain.looks[0])
  assert.deepEqual(plain.looks, dealt({ files: page('en'), seed: 'sites/01J-bakery', palettes }).looks)
})

test('a look’s face comes with the site as its own files: those of its style’s voice for the scripts its pages write, each once, none where the look has fonts of its own (D780)', () => {
  const site = (/** @type {string} */ words) => new Map([['index.html', encode(`<html><body><h1>${words}</h1></body></html>`)], ['style.css', encode('h1 { color: var(--ink) }')], ['notes.txt', encode('Ελληνικά')]])
  const look = (/** @type {string} */ style) => lookOf('own', style, { paper: '#ffffff', ink: '#111111', accent: '#9a4a1c', accent2: '#235d97' })
  const files = (/** @type {string} */ style, /** @type {string} */ words) => facesOf(designs, look(style), site(words)).map((face) => face.file)
  // A letter two files hold (œ) takes the first alone; a script the face lacks takes none, and the device's own stands in.
  assert.deepEqual(files('elegant', 'Café œuf Привет'), ['elegant-latin.woff2', 'elegant-cyrillic.woff2'])
  assert.deepEqual(files('soft', 'مرحبا bread'), ['friendly-latin.woff2', 'friendly-arabic.woff2'])
  assert.deepEqual(files('vibrant', 'パン屋'), ['bold-latin.woff2'])
  assert.deepEqual(files('minimal', 'Ελληνικά'), ['calm-greek.woff2', 'calm-latin.woff2'].sort().reverse().sort((a, b) => designs.indexOf(a) - designs.indexOf(b)))
  assert.deepEqual(facesOf(designs, { ...look('elegant'), fonts: { heading: ['Their Own'] } }, site('Bread')), [])
  // Every style's voice has files there, and a stack behind them.
  for (const [voice] of Object.values(STYLES)) assert.ok(designs.includes(`font-family: ${voice[0].toUpperCase()}${voice.slice(1)};`) && FACES[voice], voice)
  // look.css declares each file under one name, which its headings take first, and for a face that also sets running words, those too.
  const elegant = { ...look('elegant'), faces: facesOf(designs, look('elegant'), site('Café')) }, minimal = { ...look('minimal'), faces: facesOf(designs, look('minimal'), site('Café')) }
  assert.match(cssOf(elegant), /^\/\*[^\n]*\n@font-face \{ font-family: "Site face"; src: url\(fonts\/elegant-latin\.woff2\) format\("woff2"\); unicode-range: U\+0000-00FF,[^;]*; font-weight: [^;]+; font-display: swap; \}\n:root \{/)
  assert.match(cssOf(elegant), /--font: system-ui[^;]*; --display: "Site face", ui-serif/)
  assert.match(cssOf(minimal), /--font: "Site face", system-ui[^;]*; --display: "Site face", system-ui/)
  assert.doesNotMatch(cssOf(look('elegant')), /Site face|@font-face/)
  // Worn, the site holds them in fonts/ with their licence; in another style, that one's, the first's gone.
  const bytes = (/** @type {{ faces?: { file: string }[] }} */ one) => new Map([...(one.faces ?? []).map((face) => /** @type {[string, Uint8Array]} */ ([face.file, encode(face.file)])), ['OFL.txt', encode('SIL')]])
  const first = worn(site('Café'), elegant, bytes(elegant)).files, second = worn(first, minimal, bytes(minimal)).files
  assert.deepEqual([...first.keys()].filter((path) => path.startsWith('fonts/')), ['fonts/elegant-latin.woff2', 'fonts/OFL.txt'])
  assert.deepEqual([...second.keys()].filter((path) => path.startsWith('fonts/')).sort(), ['fonts/OFL.txt', 'fonts/calm-latin.woff2'])
  assert.deepEqual([...worn(second, look('minimal')).files.keys()].filter((path) => path.startsWith('fonts/')), [])
})

test('look.css holds every property, its style’s shape and shadow among them, its night under a dark preference, the project’s fonts first', () => {
  const css = cssOf(/** @type {import('../app/caps/sites/look.js').Look} */ (projectLook({ primary: '#0057b8', voice: 'elegant', fonts: { heading: ['Playfair Display'], body: ['Inter";}x{'] } }, (colour) => colour)))
  for (const name of ['paper', 'tint', 'ink', 'quiet', 'accent', 'accent-2', 'on-accent', 'font', 'display', 'display-weight', 'radius', 'line', 'jump', 'room', 'slow', 'shadow', 'band']) assert.match(css, new RegExp(`--${name}: `))
  // Each style (D780) is a voice with a stack behind it, a shape of five values (D779) and a shadow, and base.css draws with each of them and with nothing look.css lacks.
  assert.deepEqual(styles, ['elegant', 'vibrant', 'soft', 'corporate', 'minimal'])
  assert.deepEqual(/** @type {any} */ (SITE.parameters).properties.look.properties.type.enum, styles)
  for (const [voice, , , shape] of Object.values(STYLES)) assert.ok(FACES[voice] && shape.split(' ').length === 5, voice)
  assert.match(css, /--radius: 0rem; --line: 1px; --jump: 1\.25; --room: 1\.25; --slow: 0\.7s; --shadow: none; --band: var\(--accent\); \}/)
  for (const [, name] of FLOOR.matchAll(/var\(--([\w-]+)/g)) assert.ok(css.includes(`--${name}: `) || FLOOR.includes(`--${name}: `), name)
  assert.match(css, /color-scheme: light dark;[\s\S]*@media \(prefers-color-scheme: dark\) \{ :root \{ --paper: #/)
  assert.match(css, /--display: "Playfair Display", ui-serif/)
  assert.match(css, /--font: "Interx", system-ui/)
  const night = cssOf(lookOf('night', 'vibrant', { paper: '#1c2240', ink: '#f4f1e8', accent: '#ffc857', accent2: '#8ecae6' }))
  assert.match(night, /color-scheme: dark;/)
  assert.doesNotMatch(night, /@media/)
})

test('a site wears its look: base.css and look.css linked from each page, its colours put as the nearest properties, what can’t be read said', () => {
  const look = lookOf('sunny', 'corporate', { paper: '#fff4da', ink: '#1f2a44', accent: '#b23c26', accent2: '#235d97' })
  const files = new Map([
    ['index.html', encode('<html><head><link rel="stylesheet" href="style.css"></head><body><p style="color: #ffffff; background: #9a3b14">Hi</p><style>.x { border-color: #333 }</style><svg aria-hidden="true"><rect fill="#f3eee6"/><path stroke="url(#g)" fill="hsl(10 70% 40%)"/></svg></body></html>')],
    ['fr/index.html', encode('<html><head><link rel="stylesheet" href="../look.css"></head><body></body></html>')],
    ['es/index.html', encode('<html><head></head><body></body></html>')],
    ['style.css', encode(':root { --paper: #fff; --brand: #2a6f4e; } a:not(.white) { color: #2a6f4e; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2); } .hero { background: linear-gradient(#ffffff, #f5f0e8); font-family: "Gold"; } .band { background: rgb(42 111 78 / 50%); } h1 { color: oklch(50% 0.1 30) }')],
    [LOOK, encode(':root { --accent: red }')],
  ])
  const out = worn(files, look), said = saidOf(out)
  assert.match(decode(out.files.get('index.html')), /<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="base.css"><link rel="stylesheet" href="look.css"><\/head>/)
  assert.match(decode(out.files.get('index.html')), /style="color: var\(--on-accent\); background: var\(--accent\)"/)
  assert.match(decode(out.files.get('index.html')), /\.x \{ border-color: var\(--ink\) \}/)
  assert.match(decode(out.files.get('index.html')), /<rect fill="var\(--tint\)"\/><path stroke="url\(#g\)" fill="var\(--accent\)"\/>/)
  assert.equal(decode(out.files.get('fr/index.html')), decode(files.get('fr/index.html')).replace('</head>', '<link rel="stylesheet" href="../base.css"></head>'))
  assert.match(decode(out.files.get('es/index.html')), /href="\.\.\/base\.css"><link rel="stylesheet" href="\.\.\/look\.css"/)
  // The floor (D779) is Jean's, the same for every site, in a layer under whatever the site writes, and stills itself under reduced motion.
  assert.equal(decode(out.files.get(BASE)), FLOOR)
  assert.match(FLOOR, /^\/\*[^\n]*\*\/\n@layer floor \{\n/)
  assert.match(FLOOR, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after \{ animation: none !important; transition: none !important;/)
  assert.doesNotMatch(FLOOR, /#[\da-f]{3,8}\b|rgb\(|\b(left|right)\b/i, 'no colour of its own, and logical properties alone')
  const css = decode(out.files.get('style.css'))
  assert.doesNotMatch(css, /--paper:/, 'the look’s own properties are look.css’s')
  assert.match(css, /--brand: var\(--accent-2\)/)
  assert.match(css, /a:not\(\.white\) \{ color: var\(--accent-2\); box-shadow: 0 1px 2px rgba\(0, 0, 0, 0\.2\);/)
  assert.match(css, /background: linear-gradient\(var\(--paper\), var\(--tint\)\); font-family: "Gold";/)
  assert.match(css, /background: color-mix\(in srgb, var\(--accent-2\) 50%, transparent\)/)
  assert.equal(decode(out.files.get(LOOK)), cssOf(look))
  assert.deepEqual(out.left, ['style.css: oklch(50% 0.1 30)'])
  assert.match(said.problems[0], /^style\.css: oklch\(50% 0\.1 30\): write one of look\.css's properties/)
  assert.match(said.line, /^look\.css's properties were put in place of 10 colours/)
  // Worn again, nothing more is put.
  assert.deepEqual(worn(out.files, look).put, [])
  assert.deepEqual(SITE.parameters.properties.look, CHANGE.parameters.properties.look)
})

test('words retyped in place are the one text of the page that read so, written as text, never markup (D741)', () => {
  const html = '<h1>Bread &amp; cakes</h1>\n<p>Open <strong>every</strong> day.</p><nav><a href="a.html">Home</a></nav><footer><a href="a.html">Home</a> &copy; 2026</footer><p title="Fresh">Fresh</p>'
  // A text whole, its tags' ends with it, as HTML writes it; what is typed written as text.
  assert.deepEqual(retyped(html, 'Bread & cakes', 'Bread, cakes & <tea>'), { old: '>Bread &amp; cakes<', new: '>Bread, cakes &amp; &lt;tea&gt;<' })
  assert.deepEqual(retyped(html, 'Open ', 'Come '), { old: '>Open <', new: '>Come <' })
  // An attribute is no text, and a name its page writes twice, or one it can't read, is refused.
  assert.deepEqual(retyped(html, 'Fresh', 'Warm'), { old: '>Fresh<', new: '>Warm<' })
  assert.equal(retyped(html, 'Home', 'Start'), null)
  assert.equal(retyped(html, ' © 2026', ' © 2027'), null)
  // Words nobody wrote, none left, or a control character, nothing.
  assert.equal(retyped(html, 'Elsewhere', 'Here'), null)
  assert.equal(retyped(html, 'Fresh', '  '), null)
  assert.equal(retyped(html, 'Fresh', 'War\u0000m'), null)
  // A space the browser kept from collapsing is a space, a no-break space of the page's own kept.
  assert.deepEqual(retyped(html, 'Fresh', 'Warm\u00a0'), { old: '>Fresh<', new: '>Warm <' })
  assert.deepEqual(retyped('<p>Prix&nbsp;: 3 €</p>', 'Prix\u00a0: 3 €', 'Prix\u00a0: 4 €'), { old: '>Prix&nbsp;: 3 €<', new: '>Prix\u00a0: 4 €<' })
  // Right to left, as typed.
  assert.deepEqual(retyped('<h1 dir="rtl">خبز كل صباح</h1>', 'خبز كل صباح', 'خبز طازج كل صباح'), { old: '>خبز كل صباح<', new: '>خبز طازج كل صباح<' })
  // As site_change applies it, found once.
  const files = new Map([['index.html', encode(html)]]), done = changed(files, [{ path: 'index.html', ...retyped(html, 'Bread & cakes', 'Bread') }])
  assert.ok('files' in done && new TextDecoder().decode(done.files.get('index.html')).startsWith('<h1>Bread</h1>'))
  assert.equal(waitingOf('sites/01J-fournil'), 'sites/.suggested/01J-fournil')
  assert.ok(!PLACE.test(waitingOf('sites/01J-fournil')))
})

// A site or a prototype shared by a link or sent to an app (D361, D683) is one page that plays: nothing serves its other pages there.
test('several pages as one that plays: each whole in a script ahead of the first, none of them ending that script, which keeps the choices a link carries for them to read', () => {
  const pages = { 'index.html': '<!doctype html><title>Services</title><a href="time.html?service=cut">Cut</a><script>document.title += "</script>"</script>', 'time.html': '<!doctype html><p>مرحبا</p><script>new URLSearchParams(location.search)</script>' }
  const one = played(pages), script = /^<!doctype html><meta charset="utf-8"><script>([\s\S]*?)<\/script>/.exec(one)?.[1] ?? ''
  assert.ok(script, 'a doctype and its charset first, as a file read from its bytes needs them, then the script')
  assert.doesNotMatch(script, /<\//, 'no page ends it')
  const kept = JSON.parse(/self\.pages=(\{.*\});self\.play=/s.exec(script)?.[1] ?? '{}')
  assert.deepEqual(Object.keys(kept), ['index.html', 'time.html'])
  assert.deepEqual(kept, { ...pages, 'time.html': pages['time.html'].replace('location.search', 'self.search') }, 'the address can’t be set where a link shows it, so its pages read their choices from the script')
  assert.match(script, /^self\.search='';/)
  assert.ok(one.endsWith(`play("index.html")</script>${pages['index.html']}`), 'then the first page')
  assert.ok(played(pages, 'time.html').endsWith(kept['time.html']))
  // A script given by a data: address, as a site's page put together has its own, is written in the page, at its end, where a deferred one runs,
  // in a block: its pages share one window, where its `const` declared by the page before would stop it.
  const code = 'document.title = "é </script>" + location.search', held = played({ 'index.html': `<!doctype html><head><script src="data:text/javascript;base64,${Buffer.from(code).toString('base64')}" defer></script></head><body><h1>A</h1></body>` })
  assert.ok(held.endsWith('<!doctype html><head></head><body><h1>A</h1><script>{document.title = "é <\\/script>" + self.search\n}</script></body>'), held.slice(-120))
})

test('a site has one direction: each the tool names is a part of the skill’s sheet, in its order, and each kind names some of them (D778)', async () => {
  const sheet = (/** @type {string} */ name) => readFile(new URL(`../app/caps/skills/directory/site/${name}.md`, import.meta.url), 'utf8')
  const [directions, kinds, steps] = await Promise.all([sheet('directions'), sheet('kinds'), sheet('SKILL')])
  /** @type {string[]} */
  const DIRECTIONS = /** @type {any} */ (SITE.parameters).properties.direction.enum
  assert.equal(DIRECTIONS.length, 8)
  assert.deepEqual([...directions.matchAll(/^\*\*([a-z]+)\*\*: /gm)].map(([, name]) => name), DIRECTIONS)
  // Each kind names the directions that fit it, all of them the sheet's.
  const named = [...kinds.matchAll(/^Directions: (.+)\.$/gm)].map(([, list]) => list.split(/, | or /))
  assert.equal(named.length, [...kinds.matchAll(/^## /gm)].length)
  for (const one of named.flat()) assert.ok(DIRECTIONS.includes(one), one)
  // The steps send the brain to each sheet beside them.
  for (const beside of ['kinds', 'directions', 'words', 'look', 'polish', 'refine']) assert.ok(steps.includes(`\`site/${beside}.md\``), beside)
})

test('how alike two sites are: the share of their style both wrote, look.css and base.css aside and however it is spaced, and the way most first screens open', () => {
  const site = (/** @type {string} */ css, page = '') => new Map([['style.css', encode(css)], [LOOK, encode(':root { --ink: #000000; }')], [BASE, encode('body { margin: 0 }')], ['index.html', encode(page)], ['site.js', encode('a { b: c }')]])
  const one = styleOf(site('body { margin: 0; color: var(--ink) }\n/* a note */ h1 { font-size: 2rem }\n@media (min-width: 40rem) { h1 { font-size: 3rem } }', '<style>.hero { padding: 1rem }</style>'))
  assert.deepEqual([...one], ['body { margin: 0 }', 'body { color: var(--ink) }', 'h1 { font-size: 2rem }', 'h1 { font-size: 3rem }', '.hero { padding: 1rem }'])
  const other = styleOf(site('body{margin:0;color:var(--ink)}\nh1 { font-size: 6rem }'))
  assert.equal(shared(one, other), 2 / 6)
  assert.equal(shared(new Set(), new Set()), 0)
  // Two sites of the same brief aren't compared; one site alone has nothing to be like.
  assert.deepEqual(alike([{ id: 'bakery', style: one, opens: 'one column, centred, words alone' }, { id: 'band', style: other, opens: 'one column, centred, words alone' }, { id: 'band', style: other, opens: 'two columns, from the start, a drawing' }]),
    { median: 2 / 6, least: 2 / 6, most: 2 / 6, opens: { how: 'one column, centred, words alone', sites: 2, of: 3, ways: 2 } })
  assert.equal(alike([{ id: 'bakery', style: one }]), null)
})

test('what a designer would polish is said apart from what is wrong: motion of its own, a focus outline taken away, a height from the screen, an emoji; and the second look comes once nothing is left to fix (D779)', () => {
  const site = (/** @type {string} */ css, body = '<h1>Bread</h1>') => new Map([['index.html', encode(page('en', 'Fournil', body))], ['style.css', encode(css)], ['base.css', encode('a { transition: color 1s; outline: none; block-size: 50vh }')]])
  const fine = checkFiles(site('body { min-block-size: 100dvh } .board { border: var(--line) solid var(--ink) } a:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--accent) }'))
  assert.deepEqual([fine.problems, fine.polish], [[], []])
  const rough = checkFiles(site('.hero { min-block-size: 80vh; transition: all 1s } @keyframes in { from { opacity: 0 } } a { outline: 0 }', '<h1>Bread 🍞</h1>'))
  assert.deepEqual(rough.problems, [], 'none of it is wrong')
  assert.deepEqual(rough.polish, ["index.html: an emoji stands where words belong, or a drawing in the look's colours", "style.css: motion is base.css's to give: take out its transition, animation and @keyframes",
    'style.css: it takes the focus outline away: keep base.css\'s, or draw another under :focus-visible', 'style.css: a height is taken from the screen (vh): a part is as tall as what it holds and the room around it'])
  // The brain reads what to polish only with its second look, once, and never while something is left to fix.
  const at = { name: 'Fournil', place: 'sites/1-fournil' }, read = { ...rough, reading: ['First screen: 420 px tall, its words and pictures across 38% of the width'] }
  assert.doesNotMatch(told(read, at), /polish|once more/)
  assert.match(told(read, at, true), /nothing to fix\.\nLeft to fill in: \[your address\] \(index\.html\)\.\nNow look at it once more[^\n]*\n- First screen: 420 px tall[^\n]*\nTo polish:\n- index\.html: an emoji[\s\S]*\nRead `site\/polish`, then make one more change/)
  assert.doesNotMatch(told({ ...read, problems: ['index.html: it has no h1'] }, at, true), /once more/)
  // What the page itself runs is one expression that holds nothing the probe's own string would end on.
  assert.equal(typeof new Function(`return ${SEEN.replace(/\(\)$/, '')}`)(), 'function')
  assert.doesNotMatch(SEEN, /`|\$\{|<\/script/i)
})
