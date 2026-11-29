// SPDX-License-Identifier: MIT
// Files a collection's picture or files cell holds (caps/tables): each kept in the collection's own folder, named by its content's hash, so the same
// one twice is kept once, a picture as a browser opens one (./pictures.js). The user gives them from a cell's menu; a brain names files of its task,
// a picture it made or one the user gave, as a document or a site takes one. In a file of its own, fetched as one is first given.
import { app } from '../../ui/state.js'
import { sha256Hex, fileNamed } from '../../core/files.js'
import { propertyOf, FILE } from '../tables/table.js'

/** @import { Loaded } from '../tables/tables.js' */
/** @import { Property } from '../tables/table.js' */

/** How big a file a cell takes at most: what a letter to someone carries (caps/people). */
const MAX = 25_000_000

/** Each file kept, as a cell names it; one that is no picture where a picture goes, or too big, left out. @param {Loaded} one @param {Property} property @param {File[]} files */
export async function kept(one, property, files) {
  const all = []
  for (const file of files) {
    const fit = property.type === 'picture' ? await (await import('./pictures.js')).fitPicture(file) : { name: file.name, mimeType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }
    if (!fit || fit.bytes.length > MAX) continue
    const path = `files/${await sha256Hex(fit.bytes)}.${/\.([a-z0-9]{1,8})$/i.exec(fit.name)?.[1]?.toLowerCase() ?? 'bin'}`, at = `${one.dir}/${one.folder}/${path}`
    if (!(await app.fs.exists(at))) await app.fs.writeBytes(at, fit.bytes)
    all.push({ name: fit.name, file: path, ...(fit.mimeType && { type: fit.mimeType }) })
  }
  return all
}

/**
 * A brain's rows, each file it names in a picture or files cell, by its name or its place, kept and named as the cell holds it; one already the
 * collection's stays. Throws, in words a brain reads, for a name no file of the task has, or a file the cell can't take.
 * @param {Loaded} one @param {any[]} rows @param {{ uri: string, name: string, mimeType?: string }[]} files the task's
 */
export const named = (one, rows, files) => Promise.all(rows.map(async (edit) => ({ ...edit, ...(edit?.set && typeof edit.set === 'object' && { set: Object.fromEntries(await Promise.all(Object.entries(edit.set).map(async ([ref, value]) => {
  const property = propertyOf(one.table, ref)
  if (!/^(picture|files)$/.test(property?.type ?? '') || !value || property?.deleted) return [ref, value]
  return [ref, (await Promise.all((Array.isArray(value) ? value : [value]).map(async (item) => {
    if (FILE.test(item?.file)) return [item]
    const said = String(typeof item === 'object' ? item.file ?? item.name : item), file = fileNamed(files, said), bytes = file && await app.fs.readBytes(`${app.projectDir}/${file.uri}`)
    if (!file || !bytes) throw new Error(`${property?.name}: no file of this task is named ${said}. Name a picture you made or a file the user gave, as they are named.`)
    const cell = await kept(one, /** @type {Property} */ (property), [new File([/** @type {Uint8Array<ArrayBuffer>} */ (bytes)], file.name, { type: file.mimeType ?? '' })])
    if (!cell.length) throw new Error(`${property?.name}: ${file.name} ${property?.type === 'picture' ? 'is no picture' : 'is over 25 MB'}.`)
    return cell
  }))).flat()]
}))) }) })))
