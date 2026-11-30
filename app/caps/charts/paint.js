// SPDX-License-Identifier: MIT
// A collection's choices in the colours Tables gives them, on a chart: in slides and documents (caps/compose) and in a collection's Summary
// (caps/summary). `painted()` reads a choice's colour from the page as it is drawn, in sRGB for a chart's SVG and PowerPoint's writer; `tinted()`
// gives a chart's bars or slices those colours. Apart from Charts' element, so that neither has to load it to colour a chart.

/** A choice's colour as a chart draws it, in sRGB for its SVG and PowerPoint's writer: as Tables shows it, its hue, else a step's group (under way
 * the flame, done the ink's soft), else the line's, as a card's edge is, read from the page's own style, over the paper it is drawn on. @param {{ hue?: number, group?: string }} shade @param {Element} box */
export function painted({ hue, group }, box, probe = Object.assign(document.createElement('i'), { hidden: true }), paper = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d', { willReadFrequently: true }))) {
  document.body.append(probe), hue === undefined || (probe.dataset.hue = String(hue)), probe.style.color = hue !== undefined ? 'var(--hue)' : `var(${group === 'doing' ? '--flame' : group === 'done' ? '--ink-soft' : '--line-strong'})`
  for (const colour of [getComputedStyle(box).getPropertyValue('--deck-paper').trim() || getComputedStyle(document.body).backgroundColor, getComputedStyle(probe).color]) paper.fillStyle = colour, paper.fillRect(0, 0, 1, 1)
  return probe.remove(), `#${[...paper.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}

/** A chart's bars or slices, each in its colour where it has one, its colours those too when each has one, which PowerPoint's writer reads; lines keep their series' colour. @param {Record<string, any>} option @param {(string | undefined)[]} colours */
export const tinted = (option, colours) => ({ ...option, ...(colours.length && colours.every(Boolean) && option.series.every((/** @type {any} */ one) => one.type !== 'line') && { color: colours }), series: option.series.map((/** @type {any} */ series) => (series.type === 'line' ? series : { ...series, data: series.data.map((/** @type {any} */ one, /** @type {number} */ i) => (colours[i] ? { ...(one && typeof one === 'object' ? one : { value: one }), itemStyle: { color: colours[i] } } : one)) })) })
