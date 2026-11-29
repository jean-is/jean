// SPDX-License-Identifier: MIT
// How alike sites are (npm run sites), from their files and how each first screen opens, with no brain: what each site styles, as
// its selectors with their declarations, Jean's own look.css and base.css aside, the share of it two sites of different briefs have in common,
// and the arrangement most first screens share. Pure.
import { LOOK } from '../../app/caps/sites/look.js'
import { BASE } from '../../app/caps/sites/floor.js'

/** @typedef {{ id: string, style: Set<string>, opens?: string }} Site  a brief's site: what it styles, and how its first screen opens */

/**
 * What a site styles, as it wrote it: each selector with each of its declarations, from its style sheets and its pages' own styles.
 * @param {Map<string, Uint8Array>} files @returns {Set<string>}
 */
export function styleOf(files) {
  const out = /** @type {Set<string>} */ (new Set()), plain = (/** @type {string} */ text) => text.replace(/\s+/g, ' ').trim()
  const read = (/** @type {string} */ css) => {
    for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      // Each declaration as its property and its value, however it was spaced.
      for (const one of body.split(';')) { const [property, ...value] = one.split(':'); if (value.length && plain(property)) out.add(`${plain(selector)} { ${plain(property)}: ${plain(value.join(':'))} }`) }
    }
  }
  for (const [path, bytes] of files) {
    const text = path !== LOOK && path !== BASE && /\.(css|html?)$/i.test(path) ? new TextDecoder().decode(bytes) : ''
    if (/\.css$/i.test(path)) read(text)
    else for (const [, css] of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) read(css)
  }
  return out
}

/** The share of their style two sites have in common: what both wrote, of all that either wrote. @param {Set<string>} a @param {Set<string>} b */
export function shared(a, b) {
  const both = [...a].filter((one) => b.has(one)).length, all = a.size + b.size - both
  return all ? both / all : 0
}

/**
 * How alike a run's sites are: the share each two of different briefs have in common, at the median, the least and the most, and the
 * arrangement most first screens open with; null with fewer than two briefs. @param {Site[]} sites
 */
export function alike(sites) {
  const shares = sites.flatMap((one, i) => sites.slice(i + 1).filter((other) => other.id !== one.id).map((other) => shared(one.style, other.style))).sort((a, b) => a - b)
  if (!shares.length) return null
  const opened = sites.flatMap((one) => (one.opens ? [one.opens] : [])), counts = new Map()
  for (const how of opened) counts.set(how, (counts.get(how) ?? 0) + 1)
  const [most, times] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
  return { median: shares[Math.floor(shares.length / 2)], least: shares[0], most: /** @type {number} */ (shares.at(-1)), opens: { how: String(most), sites: Number(times), of: opened.length, ways: counts.size } }
}
