// SPDX-License-Identifier: MIT
// Which modules use which strings: every quoted key, and every template that builds one
// (`cap.${id}.name`). Used to check where each string lives (D97).
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../../', import.meta.url)
const DIRS = ['app/core', 'app/ui', 'app/caps', 'app/ee', 'cli']
/**
 * Capabilities that bring their own part of the catalogue, locales/<id>/, loaded with them (D140, D146, D141, D157, D162, D196, D198,
 * D200, D215, D218, D251, D252, D254, D289, D329, D349, D359, D364, D385, D386, D415, D485, D491, D509, D645, D648, D700, D763, D771), Settings' Brains', Your data's, About you's, Appearance's, Approvals', What Jean can do's and the Creations page's, what Jean says beside its answers in each register, which stand for the room's (D776), and jean-cli's, cli/locales/, which only cli/ uses.
 */
export const PARTS = ['out', 'files', 'browser', 'backup', 'ask', 'folders', 'sync', 'computer', 'charts', 'scores', 'machine', 'slides', 'interactive', 'layouts', 'flows', 'pictures', 'receipt', 'feedback', 'projects', 'web-search', 'certificates', 'brain-local', 'extensions', 'tables', 'compose', 'first', 'notifications', 'connections', 'compact', 'plan', 'lock', 'share', 'devices', 'people', 'signin', 'enterprise', 'profiles', 'made', 'policy', 'tour', 'documents', 'designs', 'camera', 'screen', 'games', 'sites', 'prototypes', 'whiteboards', 'routines', 'brains', 'skills', 'data', 'you', 'look', 'approvals', 'case', 'creations', 'cli', 'together', 'begin', 'collect', 'soon', 'checks', 'row', 'sources', 'report', 'formula', 'summary', 'register', 'included']
/** Where the modules that use a part's strings are: enterprise's, its door and what it opens (D139); Brains', Your data's, About you's, Appearance's, Approvals', What Jean can do's and the Creations page's, their modules. @param {string} id */
export const owner = (id) => (id === 'cli' ? /^cli\// : id === 'data' ? /^app\/ui\/(data-pages|map)\.js$/ : id === 'you' ? /^app\/ui\/knows\.js$/ : id === 'look' ? /^app\/ui\/look-page\.js$/ : id === 'approvals' ? /^app\/ui\/(approval-pages|send)\.js$/ : id === 'case' ? /^app\/ui\/case-pages\.js$/ : id === 'creations' ? /^app\/ui\/creations-page\.js$/ : id === 'out' ? /^app\/(ui\/(out|preview|install)|caps\/(slides\/save|games\/games|interactive\/apps|made\/made|sites\/kind))\.js$/ : id === 'enterprise' ? /^app\/(caps\/enterprise|ee)\// : id === 'brains' ? /^app\/ui\/brain-pages\.js$/ : new RegExp(`^app/caps/${id}/`))

/** Every module of Jean's, with its text. @returns {Promise<Record<string, string>>} */
export async function sources() {
  /** @type {Record<string, string>} */
  const found = {}
  for (const dir of DIRS) {
    for (const entry of await readdir(new URL(`${dir}/`, ROOT), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.js')) continue
      // parentPath ends with a slash for a folder's own files in some Node versions.
      const path = relative(fileURLToPath(ROOT), join(entry.parentPath, entry.name)).replaceAll('\\', '/')
      found[path] = await readFile(new URL(path, ROOT), 'utf8')
    }
  }
  return found
}

/** @param {string} text */
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The keys a module's text names: quoted ones, and templates with a literal start such as
 * `cap.${id}.name`, which name every key they can build.
 * @param {string} text @param {string[]} keys
 */
export function keysIn(text, keys) {
  const named = new Set()
  const quoted = new Set([...text.matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)].map((m) => m[1] ?? m[2]))
  for (const key of keys) if (quoted.has(key)) named.add(key)
  // A template that is all key: `cap.${id}.name`, `kind.${tool.kind ?? 'other'}.doing`.
  for (const [, template] of text.matchAll(/`([a-z][\w-]*\.(?:[\w.-]|\$\{[^}]*\})*)`/g)) {
    if (!template.includes('${')) continue
    const pattern = new RegExp(`^${template.split(/\$\{[^}]*\}/).map(escape).join('.+')}$`)
    for (const key of keys) if (pattern.test(key)) named.add(key)
  }
  return named
}

/** Modules that show a dialog import ui/dialogs.js, which loads the dialogs' strings. @param {string} path @param {string} text */
export const showsDialogs = (path, text) => path === 'app/ui/dialogs.js' || /from '(\.\/|(\.\.\/)+ui\/)dialogs\.js'/.test(text)
