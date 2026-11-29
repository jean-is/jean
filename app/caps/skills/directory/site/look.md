# The look

Two style sheets are written for you and linked from every page, if you don't link them: `base.css`, the floor every page stands on, and `look.css`, the colours, typeface and style of this one, written from `look`. Never write either. Your `style.css` holds only what is this site's own, and whatever it writes wins over `base.css`. The user sees the site in three looks, yours (or their project's) first, each in a style of its own, and picks one: every page follows, its typeface, corners, lines and shadows with its colours. So the more of the site is drawn with the look's properties and the floor's classes, the better it wears all three.

- `look`, in `site`: an accent as `#rrggbb` for the subject and its audience, a pale `paper` only if it matters, and a `type`, its style: `elegant` (a serif of character, hairlines, square corners, much room), `vibrant` (a tall heavy face, thick lines, strong colour, a hard shadow), `soft` (a round face, round corners, no lines, a soft coloured shadow), `corporate` (a clear sans, small corners, thin lines, a discreet shadow, compact) or `minimal` (the same sans, lighter, hairlines, no shadow, the most room). The user's colours and style when they give some. To change the colours later (warmer, darker, their brand's), give `look` to `site_change`, and nothing else.
- Colours only through the look's properties: never a `#hex`, `rgb()` or colour name anywhere, not even in a drawing. By night `look.css` changes them itself, so write no dark mode of your own.
- Grounds: `var(--paper)`, and `var(--tint)` for a part set apart (`class="tint"`).
- Words: `var(--ink)`, and `var(--quiet)` for what matters less. Both read on the paper and the tint.
- Links, buttons and what stands out: `var(--accent)`; words on it, `var(--on-accent)`. A second accent for drawings and details: `var(--accent-2)`.
- Type: `var(--font)` for words, `var(--display)` with `font-weight: var(--display-weight)` for headings. The style's own typeface comes with the site as its own files, written for you; never name a font yourself, and nothing is downloaded.
- Shape, which follows the style: `var(--radius)` for every corner, `var(--line)` for every line's weight (none in `soft`: never rely on a line alone to set two things apart) and `var(--shadow)` for what lifts off the page. Use them for your own boxes, boards and lines, so that the site changes with its look. A display size of your own takes the look's jump: `calc(4rem * var(--jump))`.
- A softer shade, a line or a shadow: `color-mix(in srgb, var(--accent) 15%, var(--paper))`.
- Contrast holds as long as words in `--ink`, `--quiet`, `--accent` or `--accent-2` sit on `--paper` or `--tint`, and words in `--on-accent` on `--accent` or `--accent-2`.

## What base.css gives

- The page: a body in a column whose foot stays at the bottom, words at 1.0625rem and 1.6, headings in the display face, balanced, an `h1` between 2rem and 3.5rem times the look's jump, lines of 65 characters at most, pictures no wider than their place, a focus outline, the selection in the accent.
- `.wrap`, the page's width with its margins; `section`, with its room above and below; `.grid`, columns of 16rem at least that fill their row; `.tint`, a part on the tint; `.band`, a part in the accent, its words, links and button turned to read on it; `.card`, a panel on the paper with the look's corners, line and shadow, for each thing of a kind; `.scroll`, for a table that scrolls on its own; `.button`, in the accent, answering the pointer and a press, and `.button.quiet`, its outline alone, for a second action; `--gap` and `--wide`, the gap and the width it uses. Use these before writing boxes of your own.
- The top of the page: links in the ink that turn to the accent under the pointer and for the page one is on, none wrapping.
- `header .wrap` as a row that wraps, and `nav ul` as a row of links without bullets.
- A `form` as a column of 32rem, its labels bold, its fields as tall as a finger and saying when they are wrong; a `table` with lines under its rows and its figures in columns; `<details>` and its `<summary>`.
- All the motion a site has: links, buttons and fields that answer, the first screen's headline and what follows it coming in once, pages following each other, and nothing at all under reduced motion. So never a `transition`, an `animation` or `@keyframes` of your own.

Sizes in `rem`; widths through `min()`, `max-inline-size` and grids with `auto-fit` and `minmax`, never a fixed width in pixels. At 320 pixels wide nothing is cut and nothing scrolls sideways. Logical properties only: inline and block, start and end; never `left`, `right`, `margin-left` or `text-align: left`. A site's first screen, the lay of its parts and what it draws are its direction's (`site/directions.md`).

## A page

```html
<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Atelier Nord · Bike repairs</title>
<meta name="description" content="Bike repairs and servicing while you wait, with honest prices and spare parts for every kind of bike.">
<meta property="og:title" content="Atelier Nord · Bike repairs">
<meta property="og:description" content="Bike repairs and servicing while you wait, with honest prices.">
<meta property="og:type" content="website">
<link rel="stylesheet" href="base.css">
<link rel="stylesheet" href="look.css">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header><div class="wrap">
  <a href="index.html" class="name">Atelier Nord</a>
  <nav aria-label="Main"><ul>
    <li><a href="index.html" aria-current="page">Home</a></li>
    <li><a href="prices.html">Prices</a></li>
    <li><a href="visit.html">Visit</a></li>
  </ul></nav>
</div></header>
<main>
  <section class="hero"><div class="wrap">
    <h1>Your bike, fixed while you wait</h1>
    <p>Bring it in before noon and ride home the same day.</p>
    <a class="button" href="visit.html">Find the workshop</a>
  </div></section>
  <section class="tint"><div class="wrap">…</div></section>
</main>
<footer><div class="wrap"><p>Atelier Nord · [your address] · [your phone number]</p></div></footer>
</body>
</html>
```
