// SPDX-License-Identifier: MIT
// A site's floor (D779): base.css, which Jean writes beside look.css and links from every page, so that no brain writes it again or
// forgets a part of it. Everything a page needs before its own style sheet: the reset, the body's column, type from the look's
// properties and its style (./look.js, D780), the measure, focus, selection, the classes the skill names (.wrap, .grid, .tint, .band,
// .card, .scroll, .button), fields and their states, tables, <details>, print, and all the motion a site has, still under reduced motion. It lies in
// a layer, so that whatever the site's own sheets write wins, wherever its link stands. Pure.

export const BASE = 'base.css'

/** base.css, the same for every site: its look's properties make it this site's. */
export const FLOOR = `/* The floor of the site, the same under every look: its own style sheets write over it. */
@layer floor {
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; -webkit-text-size-adjust: 100%; }
[id] { scroll-margin-block-start: 5rem; }
:root { --wide: 68rem; --gap: clamp(1rem, 4vw, 2.5rem); --quick: 160ms; --ease: cubic-bezier(0.2, 0.7, 0.2, 1); accent-color: var(--accent); }
body { margin: 0; min-block-size: 100dvh; display: flex; flex-direction: column; font: 1.0625rem/1.6 var(--font); color: var(--ink); background: var(--paper); -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
main { flex: 1; }
h1, h2, h3 { margin-block: 0 0.5em; font-family: var(--display); font-weight: var(--display-weight); overflow-wrap: break-word; text-wrap: balance; word-break: auto-phrase; }
h1 { font-size: clamp(2rem, 7vw, calc(3.5rem * var(--jump))); line-height: 1.05; }
h2 { font-size: clamp(1.5rem, 5vw, 2.25rem); line-height: 1.15; }
p, li, dd { max-inline-size: 65ch; text-wrap: pretty; }
img, svg, video { max-inline-size: 100%; block-size: auto; }
a { color: var(--accent); text-underline-offset: 0.2em; text-decoration-thickness: max(var(--line), 1px); }
li::marker { color: var(--accent); }
address { font-style: normal; }
figure { margin: 0; }
figcaption, dt, small { color: var(--quiet); font-size: 0.9375rem; }
dd { margin-inline-start: 0; margin-block-end: 0.75rem; }
hr { margin-block: 2rem; border: 0; border-block-start: max(var(--line), 1px) solid color-mix(in srgb, var(--ink) 18%, var(--paper)); }
blockquote { margin-inline: 0; padding-inline-start: 1.25rem; border-inline-start: max(var(--line), 2px) solid var(--accent); font: var(--display-weight) 1.25rem/1.4 var(--display); }
::selection { background: var(--accent); color: var(--on-accent); }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.wrap { max-inline-size: var(--wide); margin-inline: auto; padding-inline: var(--gap); }
section { padding-block: calc(clamp(2.5rem, 8vw, 5rem) * var(--room)); }
.grid { display: grid; gap: var(--gap); grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); }
.tint { background: var(--tint); }
.band { background: var(--band); color: var(--on-accent); }
.band :is(a, h1, h2, h3) { color: inherit; }
.band .button { background: var(--on-accent); border-color: var(--on-accent); color: var(--accent); }
.card { padding: clamp(1rem, 3vw, 1.75rem); border: var(--line) solid color-mix(in srgb, var(--ink) 18%, var(--paper)); border-radius: var(--radius); background: var(--paper); color: var(--ink); box-shadow: var(--shadow); }
.card > :first-child { margin-block-start: 0; }
.card > :last-child { margin-block-end: 0; }
a.card { text-decoration: none; }
a.card:hover { transform: translateY(-2px); border-color: var(--accent); }
.scroll { overflow-x: auto; }
.button { display: inline-block; padding: 0.75rem 1.25rem; border: var(--line) solid var(--accent); border-radius: var(--radius); background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
.button:hover { background: color-mix(in srgb, var(--accent) 86%, var(--ink)); border-color: color-mix(in srgb, var(--accent) 86%, var(--ink)); box-shadow: var(--shadow); }
.button:active { transform: translateY(1px); }
.button.quiet { background: none; color: var(--accent); }
header .wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; padding-block: 1rem; }
nav ul { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; margin: 0; padding: 0; list-style: none; }
header a { color: var(--ink); text-decoration: none; white-space: nowrap; }
header a:hover, header a[aria-current] { color: var(--accent); text-decoration: underline; text-decoration-thickness: max(var(--line), 2px); }
form { display: grid; gap: 1rem; max-inline-size: 32rem; }
label, summary { font-weight: 600; }
input, textarea, select { inline-size: 100%; min-block-size: 2.75rem; padding: 0.625rem; border: max(var(--line), 1px) solid var(--quiet); border-radius: calc(var(--radius) / 2); font: inherit; color: var(--ink); background: var(--paper); }
input[type="checkbox"], input[type="radio"] { inline-size: auto; min-block-size: 0; }
:is(input, textarea, select):user-invalid { border-color: var(--accent-2); outline: 2px solid var(--accent-2); }
table { inline-size: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
caption { text-align: start; color: var(--quiet); }
th, td { padding: 0.5rem 0.75rem 0.5rem 0; text-align: start; border-block-end: var(--line) solid color-mix(in srgb, var(--quiet) 35%, var(--paper)); }
summary { padding-block: 0.75rem; cursor: pointer; }
a, .button, input, textarea, select, summary { transition: color var(--quick), background-color var(--quick), border-color var(--quick), box-shadow var(--quick), transform var(--quick); }
main > :first-child :is(h1, h1 ~ *) { animation: come var(--slow) var(--ease) backwards; }
main > :first-child h1 ~ * { animation-delay: calc(var(--slow) / 4); }
@keyframes come { from { opacity: 0; transform: translateY(0.75rem); } }
@media print { nav, form, .button { display: none; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
}
@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }
`
