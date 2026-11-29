// SPDX-License-Identifier: MIT
// A picture cut to where it goes, and a part of it redrawn and laid back: code doing what code does better than a
// maker. The sizes are Designs' (D572), in pixels, papers at 300 dpi. A part the user pointed at (D715) goes to the
// maker with a fifth more on each side to blend into, and only what lies inside the box they drew is laid back, its
// edge fading in, so every pixel outside the box stays as it was.

/** Where it goes, in pixels. */
export const SIZES = /** @type {Record<string, number[]>} */ ({ square: [1080, 1080], story: [1080, 1920], wide: [1920, 1080], a4: [2480, 3508], a5: [1748, 2480], a6: [1240, 1748], letter: [2550, 3300] })

const bitmap = (/** @type {Uint8Array} */ bytes) => createImageBitmap(new Blob([/** @type {BlobPart} */ (bytes)]))
const png = async (/** @type {OffscreenCanvas} */ canvas) => new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
/** A canvas of a size, and its context. @param {number} width @param {number} height @returns {[OffscreenCanvas, OffscreenCanvasRenderingContext2D]} */
const canvasOf = (width, height) => { const canvas = new OffscreenCanvas(width, height); return [canvas, /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'))] }

/** A part pointed at, [x, y, w, h] in percent from the top left, if it is one. @param {unknown} area @returns {number[] | undefined} */
export function areaOf(area) {
  const [x, y, w, h] = Array.isArray(area) ? area.map(Number) : []
  return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= 100.5 && y + h <= 100.5 ? [x, y, w, h] : undefined
}

/** Which trained model made a picture, as its XMP says (D279), if one did. @param {Uint8Array} bytes */
export const makerOf = (bytes) => /Iptc4xmpExt:AISystemUsed="([^"]*)"/.exec(new TextDecoder('latin1').decode(bytes))?.[1]

/**
 * The part pointed at, with its margin, as a picture for the maker, in the shape nearest its own; and where it lies, in pixels:
 * the box drawn, and the part with its margin. @param {Uint8Array} bytes @param {number[]} area
 */
export async function partOf(bytes, area) {
  const image = await bitmap(bytes), box = area.map((n, i) => (n / 100) * (i % 2 ? image.height : image.width)), [x, y, w, h] = box
  const left = Math.max(0, x - w / 5), top = Math.max(0, y - h / 5)
  const around = [left, top, Math.min(image.width, x + w * 1.2) - left, Math.min(image.height, y + h * 1.2) - top].map(Math.round)
  const [canvas, context] = canvasOf(around[2], around[3])
  context.drawImage(image, around[0], around[1], around[2], around[3], 0, 0, around[2], around[3])
  return { bytes: await png(canvas), box, around, shape: around[2] / around[3] > 1.2 ? 'wide' : around[3] / around[2] > 1.2 ? 'tall' : 'square' }
}

/**
 * The picture with the part the maker redrew laid back where it was, only inside the box drawn, its edge faded over a tenth
 * of the box's smaller side where the browser blurs a canvas. @param {Uint8Array} bytes @param {Uint8Array} part @param {{ box: number[], around: number[] }} where
 */
export async function laid(bytes, part, { box, around }) {
  const [image, redrawn] = await Promise.all([bitmap(bytes), bitmap(part)])
  const [canvas, context] = canvasOf(image.width, image.height), [layer, inside] = canvasOf(around[2], around[3])
  inside.drawImage(redrawn, 0, 0, around[2], around[3])
  const fade = 'filter' in inside ? Math.max(1, Math.min(box[2], box[3]) / 10) : 0
  inside.globalCompositeOperation = 'destination-in'
  if (fade) inside.filter = `blur(${fade / 2}px)`
  inside.fillRect(box[0] - around[0] + fade, box[1] - around[1] + fade, box[2] - 2 * fade, box[3] - 2 * fade)
  context.drawImage(image, 0, 0)
  context.beginPath()
  context.rect(box[0], box[1], box[2], box[3])
  context.clip()
  context.drawImage(layer, around[0], around[1])
  return png(canvas)
}

/**
 * Cut to where it goes, its pixels exact: as large as it goes, the part pointed at, if one, in its middle, else the picture's
 * own middle; and how many times it was enlarged. @param {Uint8Array} bytes @param {number[]} size @param {number[]} [area]
 */
export async function cut(bytes, [width, height], area) {
  const image = await bitmap(bytes), scale = Math.max(width / image.width, height / image.height), [w, h] = [width / scale, height / scale]
  const [cx, cy] = area ? [(area[0] + area[2] / 2) / 100, (area[1] + area[3] / 2) / 100] : [0.5, 0.5]
  const [canvas, context] = canvasOf(width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, Math.min(image.width - w, Math.max(0, cx * image.width - w / 2)), Math.min(image.height - h, Math.max(0, cy * image.height - h / 2)), w, h, 0, 0, width, height)
  return { bytes: await png(canvas), scale }
}
