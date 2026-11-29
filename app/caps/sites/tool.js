// SPDX-License-Identifier: MIT
// What the brain is given for Sites (D720): two tools, each with its line, which sites.js runs, and a site's directions (D778). Pure.
import { STYLES } from './look.js'

export const LINES = [{ name: 'site', line: 'make a website of a few pages, or replace one whole; each call checks it and says what to fix' },
  { name: 'site_change', line: 'change a site by exact passages; it is checked again' }]

const FILE = { type: 'object', properties: {
  path: { type: 'string', description: 'Its path in the site: index.html, style.css, fr/index.html, photos/dunes.jpg' },
  text: { type: 'string', description: 'The whole file: a page, a style sheet, a script or a drawing' },
  from: { type: 'string', description: 'For a picture: the name of a file of the task, one the user shared or you made' } }, required: ['path'] }

/** The site's colours and style (D739, D780), which sites.js writes into look.css (./look.js). */
const LOOK = { type: 'object', description: "Colours and style, written into look.css: the user's when they give some, else an accent for the subject",
  properties: { accent: { type: 'string', description: '#rrggbb' }, paper: { type: 'string', description: '#rrggbb, pale' }, ink: { type: 'string', description: '#rrggbb' }, second: { type: 'string', description: '#rrggbb' },
    type: { type: 'string', enum: Object.keys(STYLES) } }, required: ['accent'] }

/**
 * A site's directions (D778) are the names `direction` takes, each a part of the skill's sheet site/directions.md: how its first screen
 * opens, its parts are laid out and its type and shapes are set. @type {import('../../core/types.js').ToolSpec}
 */
export const SITE = {
  name: 'site',
  description: 'Make a website of a few pages, or replace one whole. Read the skill site first. Give every file: pages as HTML, one style.css, a site.js only if needed, pictures from the task\'s files. Each call checks every page at 320 and 1280 pixels, for screen readers and search engines, and says what to fix: fix it, call again.',
  parameters: { type: 'object', properties: { name: { type: 'string', description: "The site's name, in the user's language" }, site: { type: 'string', description: "Its place, to replace it whole" },
    direction: { type: 'string', enum: ['poster', 'editorial', 'counter', 'gallery', 'invitation', 'product', 'neighbour', 'quiet'] }, files: { type: 'array', items: FILE }, look: LOOK }, required: ['name', 'files'] },
}

/** @type {import('../../core/types.js').ToolSpec} */
export const CHANGE = {
  name: 'site_change',
  description: 'Change a site by exact passages of its files, each found once; add or replace whole files with files, take some away with remove. It is checked again and said, as site does.',
  parameters: { type: 'object', properties: { site: { type: 'string', description: 'Its place, as site gave it' },
    changes: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, old: { type: 'string' }, new: { type: 'string' } }, required: ['path', 'old', 'new'] } },
    files: { type: 'array', items: FILE }, remove: { type: 'array', items: { type: 'string' } }, look: LOOK }, required: ['site'] },
}
