// SPDX-License-Identifier: MIT
// What a brain's table_columns asks of a collection (caps/tables/tool.js): each column added where none has its name, or that one made another kind,
// given other choices or renamed, as its head's menu does, each a step Undo takes back. In a folder of its own, fetched as a brain first calls it.
import { reshapeTable, retype, load } from '../tables/tables.js'
import { propertyOf } from '../tables/table.js'

/** The collection as it is once they are. @param {import('../tables/tables.js').Loaded} one @param {unknown} asked */
export async function columns(one, asked) {
  if (one.table.kind) throw new Error(`${one.table.name} is a whiteboard: change it with whiteboard_change.`)
  for (const { name = '', rename, type, options, collection } of Array.isArray(asked) ? asked : []) {
    const was = propertyOf(one.table, String(name))
    if (!was) await reshapeTable(one, { add: { name: String(name), type: type ?? 'text', options, collection } })
    else if ((type && type !== was.type) || options || collection) await retype(one, was.id, type ?? was.type, collection, options)
    if (was && typeof rename === 'string') await reshapeTable(one, { rename: { id: was.id, name: rename } })
    one = (await load(one.folder, one.dir)) ?? one
  }
  return one
}
