# Directions

A site has one direction, chosen for its subject and its visitors before any code, given to `site` as `direction`, and kept on every page. A direction says how the first screen opens, how the parts are laid out and what they are drawn with; its `type` is the style it suits, which you give in `look` unless the user asks for another (`site/look.md`). Two sites in the same direction still differ by their words, their look and their pictures. Never mix two. To set a site in another direction later, `site` again with its place, the same pages and words, and the other `direction`.

## What every direction keeps

A site looks finished when every screen of it has something drawn and something to read, and nothing is left bare.

- The first screen always has words and a picture: its headline, one line, its call to action in sight, and with them the user's own picture, or else a drawing of the subject's own things (its tools, what it makes, its instrument, the place it celebrates), or the product shown as its own interface. Never words alone, and never a picture that says nothing.
- A drawing is a small scene in inline SVG, of several plain shapes in the look's colours (`fill="var(--accent)"` and the like), on a ground of its own (the tint, rounded as the look rounds), as wide as its column and whole inside it. Never one small icon alone in an empty space, never a person, and never a shape that draws nothing (a circle, a blob, a wave) put there to fill. `aria-hidden="true"` when it only decorates, or `role="img"` with an `aria-label` when it says something.
- The headline says the one thing only this site can say, at a size nobody can miss (`site/words.md`). Only what the request gave is made large or set apart: a board, a strip or a line at display size holds facts the request gave; what is left to fill in stays small, in running words, a card, a list or the foot.
- The first page is whole on its own: after the first screen, four parts or more, each with enough to say, a taste of every other page among them (some of what is sold with its prices, the hours and the way in, the steps to order, who they are), each ending on the link to the rest, and a last part that says the call to action again. Never a first page of one screen and a button.
- Parts lie on grounds that take turns: the paper, the tint, and once or twice a band in the accent, its words in `--on-accent`. Things of a kind (what is offered, places, dates, people, steps) are cards (`.card`), with the look's corners, lines and shadow; a band in the accent is `.band`; a group fills its row, two, three or four across, and nothing is left alone on a row made for several.
- On a wide screen nothing sits beside an empty half: a part's words and what goes with them (a picture, a panel, a list, a form) share its row, or the part is one centred column. A form sits beside the words that say what it is for.
- The phone first. At 320 pixels every grid is one column, in an order that still reads. Rows of several things (a date, a place, a link) are cards or a list that stacks, never a table; a table is for prices and figures, of two or three columns, inside `.scroll`. No word is broken to fit, in any script, and no link of two words wraps.
- No height taken from the screen (`vh`, `dvh`): a part is as tall as what it holds and the room around it.
- Type has a scale with real jumps and few sizes, each with a job: small labels, running words, a lead, headings, and one display size far above the rest, between a phone's and a computer's with `clamp()`. A long headline takes a smaller display size. No capitals and no spacing between letters for effect: neither holds in every script.
- What sits under a centred heading is centred too; what starts at the start stays there down the page.
- Your own controls answer the pointer, the keyboard and a press as `.button` does. The motion is `base.css`'s: none of your own.
- No small label above a headline, no numbers before parts that aren't steps, no emoji, no gradient on words.

## The directions

**poster**: an event, a band, an opening, a shop with one thing to say. Type: `vibrant`.
First screen: a band in the accent from edge to edge, the headline at poster size (`clamp(3rem, 12vw, 8.5rem)`, tight) with one line and the call to action, and beside them a drawing of the subject's own things in `--on-accent` and the paper's colours; under it, where the request gave them, a strip of the facts (date, hours, place) between two lines. Layout: full bands, each one statement with its cards, paper, tint and accent in turn, the look's thick lines between them.

**editorial**: a craft, a restaurant, a practice, a person with a story. Type: `elegant`.
First screen: a headline over two or three lines across seven columns of twelve, with a lead and the call to action; in the other five, the user's picture or a drawing, tall; a hairline under both, then what the request gave in two or three columns under small quiet labels, as a magazine opens. Layout: each part's heading in a narrow column beside its content, which fills the rest with cards framed by hairlines or with a list; a part on the tint between two on the paper.

**counter**: a bakery, a café, a salon, a repair shop: people come for the hours, the prices and the place. Type: `soft`.
First screen: a headline, large, with its call to action, beside a drawing of what it makes or its tools; under them a board, framed in the look's line, with the facts the request gave as big words under small labels (when it is open, where, how to order or call); with fewer than two such facts, no board. Layout: what it sells as a menu on a card, each item a line, a dotted leader, its price; how to order as steps beside their button; where to find it on the tint.

**gallery**: a photographer, an artist, a maker whose pictures say it. Type: `minimal`.
First screen: the name and one line, with the call to action, over the first row of the pictures themselves, large. Layout: every picture once, none left out and none twice, in a grid that fills its rows (three across, or two; the first may span two), each a `<figure>` with a small quiet caption; then who they are beside a picture or a panel of what they offer, on the tint; then the way to reach them beside its form.

**invitation**: a wedding, a party, a ceremony. Type: `elegant`.
First screen: centred; a drawing of the place or the occasion (its flowers, its table, its bridge, its lights) on the tint; the headline in the display face, very large; the date as one line between two hairlines; the place; one button. Layout: one centred column for words, wider for cards: the day's plan as a list of times, each with its line; places to stay as cards; the reply as a band in the tint with its form.

**product**: an app, a tool, a service sold online. Type: `corporate`.
First screen: the headline at the start, one line of gain and the form itself right there (a field and its button on one line), beside the product shown whole as its own interface, built in HTML and CSS in the site's colours (an invoice, a list, a message), on a soft shadow from `color-mix()`; one column on a phone, the form first. Layout: tiles of uneven sizes that fill their rows (one across two columns); steps as a numbered line across; a part on the tint for what it works out or shows.

**neighbour**: a local service, a club, a school, a charity, a family business. Type: `soft`.
First screen: a warm headline, large, with one line and the call to action, beside a drawing of the subject's own things on a rounded ground in the tint. Layout: roomy; each part a large rounded panel that fills the width, on the tint and the paper in turn, with cards inside for what they do and how it goes, and two panels side by side where two belong together (clients and joining the team); a form beside the words that say what it is for.

**quiet**: a CV, a personal page, a consultant. Type: `minimal`.
First screen: the name at display size, one line on what they do and the way to reach them, beside a panel on the tint holding what the request gave about them (where they are, what they do now, their languages) or a drawing of their trade's own things. Layout: each part's heading beside its content on a wide screen; experience and work as cards on a band in the tint, their dates in the quiet colour; skills and the like as a row of small panels that fills its width; the way to reach them on a last band, beside its form or its links.
