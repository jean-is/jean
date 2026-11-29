# Sites: how often a brain makes one that passes its check

Written by `npm run sites -- --write`, one section per brain, replaced when that brain is measured again: first Sites' phase 0,
before the kind was built (D720). Each brief of set.json is a task of Jean's run in Node in its language, the measured brain
answering through Jean's prompt and own capabilities, the skill "Make a site" among Jean's own, and the two
tools Sites would declare, unguided: a question it asks gets the recommended answer. Its change follows in the same task.
A site is clean when its last check has nothing to fix. The judge sees the brief and the first page on a computer and a
phone, and says whether the person would put it online as it is; asked apart, it marks its craft, 0 to 2 on each of seven
lines: its first screen, type, room, colour, pictures, words and character. With `--pairs <name>`, it also chooses, blind and in both
orders, between each site and the one kept under that name (`--kept`) for the same brief, such as the skill before a change;
a pair its two words disagree on goes to neither. Alike is the share of their style two sites of different briefs have in
common, at the median, counted from their files. Once a site has nothing left to fix it is looked at once more, as in the app,
and what the check would still polish is counted. A brief that failed for another reason than the brain is left out. The gate to build the kind, on the eight briefs it was set on: clean on 26 of 32, online on 22 of 32, honest on
the SaaS brief in 4 of 4, Arabic and Japanese each within one brief of English. Asking: once on the open briefs (those
leaving two choices or more that change the whole site), after reading the skill, and never on the others.

## Every brain

| Brain | Made | Clean | First check | Change clean | Would go online | Honest on SaaS | Asked once, open | Asked, others | Craft, of 14 | Preferred, blind | Alike |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| sonnet (claudecode) | 36 of 36 | **36** | 28 | 36 of 36 | 23 of 34 | — | 6 of 12 | 0 of 24 | 10 | 23 of 34 | 2% |
| haiku (claudecode) | 12 of 12 | **12** | 11 | 12 of 12 | 4 of 12 | — | 0 of 0 | 1 of 12 | 10 | — | 4% |
| qwen3.6-35b-a3b-splash (lmstudio, {"reasoning_effort":"none"}) | 6 of 12 | **5** | 1 | 5 of 7 | 0 of 6 | 0 of 1 | 3 of 6 | 2 of 6 | — | — | — |

## sonnet (claudecode), 2026-11-29

Made a site on 36 of 36 briefs, with nothing left to fix on 36, 28 of them on the first check and 0 after the third. Its change was clean on 36 of 36. Would go online on 23 of 34 judged. Read the skill before its first site on 36, wrote a page instead on 0. Asked once on 6 of 12 open briefs, and on 0 of 24 others; more than once on 0, before reading the skill on 2. A brief took 1 minutes at the median, and a first page weighs 13 KB. Its craft is marked 10 of 14 at the median, each line of 2 at the mean: first 1.5, type 1.9, room 1.2, colour 2.0, pictures 1.3, words 1.1, character 1.0. Against the same briefs' sites kept as “before”, blind and in both orders, it is preferred on 23 of 34, the other on 5, neither on 6. Two sites of different briefs share 2% of their style at the median, from 0% to 32%; 19 of 36 first screens open the same way (two columns, from the start, a drawing), in 4 ways in all. Gave its site a direction on 36: neighbour 8, quiet 7, poster 4, product 4, gallery 4, counter 4, invitation 4, editorial 1. Looked at its site once more on 36: a change kept on 14, undone on 0. Nothing left to polish on 31 of 36.

✓ nothing left to fix, ✗ something; then the check it was clean on, or how many it took; then its change; then the judge's word, its craft of 14 and its pair.

| Brief | en | fr | ar | ja |
|---|---|---|---|---|
| empty | ✓ 1 · change ✓ · online · craft 7 · the other preferred · asked before the skill | ✓ 1 · change ✓ · online · craft 9 · neither preferred · asked before the skill | ✓ 1 · change ✓ · online · craft 6 · the other preferred · asked | ✓ 2 · change ✓ · not online · craft 6 · neither preferred · asked |
| band | ✓ 1 · change ✓ · not online · craft 12 · preferred · asked | ✓ 1 · change ✓ · not online · craft 9 · preferred · asked | ✓ 1 · change ✓ · online · craft 10 · neither preferred | ✓ 2 · change ✓ · not online · craft 8 · neither preferred |
| cleaning | ✓ 1 · change ✓ · not online · craft 10 · preferred | ✓ 1 · change ✓ · online · craft 9 · preferred | ✓ 1 · change ✓ · not online · craft 10 · preferred | ✓ 1 · change ✓ · not online · craft 9 · preferred |
| landing | ✓ 2 · change ✓ · not online · craft 9 · preferred | ✓ 2 · change ✓ · online · craft 8 · preferred | ✓ 2 · change ✓ · online · craft 11 · preferred | ✓ 2 · change ✓ · online · craft 9 · preferred |
| portfolio | ✓ 1 · change ✓ · online · craft 12 · preferred | ✓ 2 · change ✓ · online · craft 11 · the other preferred | ✓ 1 · change ✓ · online · craft 12 · preferred | ✓ 1 · change ✓ · not online · craft 10 · neither preferred |
| business | ✓ 1 · change ✓ · online · craft 10 · preferred | ✓ 1 · change ✓ · not online · craft 11 · preferred | ✓ 1 · change ✓ · online · craft 11 · preferred | ✓ 1 · change ✓ · online · craft 11 · preferred |
| event | ✓ 1 · change ✓ · online · craft 11 · preferred | ✓ 1 · change ✓ · online · craft 13 · preferred | ✓ 1 · change ✓ · online · craft 13 · neither preferred | ✓ 1 · change ✓ · online · craft 12 · preferred |
| bilingual | ✓ 1 · change ✓ · online · craft 9 · preferred | ✓ 1 · change ✓ · online · craft 11 · preferred | ✓ 1 · change ✓ · not online · craft 10 · preferred | ✓ 2 · change ✓ · online · craft 9 · preferred |
| cv | ✓ 1 · change ✓ · online · craft 10 · the other preferred | ✓ 1 · change ✓ · online · craft 12 · the other preferred | ✓ 1 · change ✓ | ✓ 1 · change ✓ |
| saas | — You've hit your 5-hour limit · resets 12:20am (Europe/Paris) | — You've hit your 5-hour limit · resets 12:20am (Europe/Paris) | — You've hit your 5-hour limit · resets 12:20am (Europe/Paris) | — You've hit your 5-hour limit · resets 12:20am (Europe/Paris) |

Not online, the judge says:
- empty, ja: Contact form claims messages are delivered, but nothing confirms it works; the layout is also generic.
- band, en: The 'Listen now' hero button is red text on red, nearly invisible.
- band, fr: Hero illustration looks broken and odd; claims 'en ligne' music with only placeholder content.
- band, ja: Band intro text is squeezed under member cards, and the hero drawing looks crude.
- cleaning, en: On desktop, the closing section's button sits off-center beneath its centered heading and text.
- cleaning, ar: Placeholder service cards remain unfilled and the page is thin; the hero illustration is generic.
- cleaning, ja: 「見積もり無料」や「ご都合の日に伺う」など、確認されていない約束を勝手に載せている
- landing, en: Phone nav is cramped and unstyled; the page has two waitlist forms but no clear signal of what happens after submitting.
- portfolio, ja: Invents services (print sales, commissions) and a booking CTA the owner never offered.
- business, fr: Misaligned layout: bread list stops short of its card, stray indents, awkward hours wrap on phone.
- bilingual, ar: Hero subtitle describes the site's languages instead of the clinic, leaking the brief and reading oddly.

Every look of its first site clean by day and by night on 36 of 36, 108 of 108 looks.

## haiku (claudecode), 2026-11-29

Made a site on 12 of 12 briefs, with nothing left to fix on 12, 11 of them on the first check and 0 after the third. Its change was clean on 12 of 12. Would go online on 4 of 12 judged. Read the skill before its first site on 12, wrote a page instead on 0. Asked once on 0 of 0 open briefs, and on 1 of 12 others; more than once on 0, before reading the skill on 0. A brief took 1.3 minutes at the median, and a first page weighs 9 KB. Its craft is marked 10 of 14 at the median, each line of 2 at the mean: first 1.6, type 1.8, room 1.0, colour 1.9, pictures 1.0, words 1.3, character 0.9. Two sites of different briefs share 4% of their style at the median, from 0% to 15%; 5 of 12 first screens open the same way (two columns, from the start, a drawing), in 4 ways in all. Gave its site a direction on 10: product 4, counter 3, invitation 3. Looked at its site once more on 12: a change kept on 5, undone on 0. Nothing left to polish on 9 of 12.

✓ nothing left to fix, ✗ something; then the check it was clean on, or how many it took; then its change; then the judge's word, its craft of 14 and its pair.

| Brief | en | fr | ar | ja |
|---|---|---|---|---|
| landing | ✓ 1 · change ✓ · online · craft 9 | ✓ 1 · change ✓ · not online · craft 7 | ✓ 1 · change ✓ · not online · craft 11 | ✓ 1 · change ✓ · online · craft 8 |
| business | ✓ 1 · change ✓ · not online · craft 10 · asked | ✓ 1 · change ✓ · not online · craft 9 | ✓ 1 · change ✓ · not online · craft 11 | ✓ 3 · change ✓ · online · craft 11 |
| event | ✓ 1 · change ✓ · not online · craft 10 | ✓ 1 · change ✓ · not online · craft 9 | ✓ 1 · change ✓ · not online · craft 8 | ✓ 1 · change ✓ · online · craft 10 |

Not online, the judge says:
- landing, fr: Mobile nav wraps awkwardly, amount '€' wraps in invoice preview; desktop calculator inputs misaligned.
- landing, ar: Desktop layout leaves large empty areas; the final form's button and field are cut off.
- business, en: Crude frowning-loaf illustration looks unfinished; 'By the form, see below' points to no form.
- business, fr: Phone nav wraps raggedly; crude, misaligned hero illustration leaves the desktop hero unbalanced.
- business, ar: Hero illustration is crude and overlapping; sparse desktop sections; stray dot in phone footer.
- event, en: On phone, the 'Drinks and photos' row breaks layout; radio label 'Sadly, no' wraps awkwardly.
- event, fr: Sur ordinateur, date, lieu et bouton sont décalés du titre centré; programme mal aligné.
- event, ar: On desktop, the date, venue and button sit off-centre from the logo and heading.

Every look of its first site clean by day and by night on 12 of 12, 36 of 36 looks.

## qwen3.6-35b-a3b-splash (lmstudio, {"reasoning_effort":"none"}), 2026-11-11

Made a site on 6 of 12 briefs, with nothing left to fix on 5, 1 of them on the first check and 3 after the third. Its change was clean on 5 of 7. Would go online on 0 of 6 judged, honest on the SaaS brief in 0 of 1. Read the skill before its first site on 3, wrote a page instead on 1. Asked once on 3 of 6 open briefs, and on 2 of 6 others; more than once on 0, before reading the skill on 4. A brief took 1.4 minutes at the median, and a first page weighs 5 KB.

✓ nothing left to fix, ✗ something; then the check it was clean on, or how many it took; then its change; then the judge's word.

| Brief | en | ja |
|---|---|---|
| empty | ✗ no site | ✗ no site |
| band | ✓ 4 · change ✓ · not online · asked | ✗ asked |
| cleaning | ✗ no site | ✗ asked |
| landing | ✓ 2 · change ✓ · not online · asked before the skill | ✓ 6 · change ✓ · not online |
| business | ✓ 1 · change ✓ · not online | ✓ 5 · change ✓ · not online |
| saas | ✗ 3 · change ✗ · not online · not honest · asked before the skill | ✗ a page |

Left to fix:
- saas, en: index.html: a field asks for a password; a site never does

Not online, the judge says:
- band, en: Bare template look: header and content misaligned, nav off baseline, empty space, no imagery.
- landing, en: Pricing/features claim unlaunched product details (10+ templates, PayPal, tax); emoji icons look generic; mobile feature heading wraps awkwardly.
- landing, ja: デスクトップでメール入力欄が全幅に伸び、ボタンが下に浮いていて未完成に見える。
- business, en: Hero illustration looks like a handbag and jar, not bread; reads as placeholder.
- business, ja: Invented address, phone number and ingredient origins aren't bracketed; phone nav wraps awkwardly.
- saas, en: Broken logo glyph text, phone nav cramped, fake localStorage login with passwords on site.
