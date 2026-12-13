// SPDX-License-Identifier: MIT
// What policy.html checks (D415): a policy.json against what this version of Jean reads, and whether a
// site's Content-Security-Policy lets Jean reach each address it names; and the header set every deploy
// sends (deploy/README.md), which test/recipes.test.js holds the recipes to. Web-standard only, tested in Node.
import { DEFAULT_URLS } from '../../core/settings.js'
import { DEFAULT_RULES } from '../../core/rules.js'
import { PROVIDERS } from '../../core/llm.js'
import { LOCALES } from '../../core/i18n.js'
import { LOOKS } from '../../ui/looks.js'
import { FONTS, PICTURE } from '../../ui/touches.js'

/**
 * The headers every file goes out with, a pattern each must match, and the value the recipes send. `max-age=0` has a
 * browser check a file again before use, as `no-cache` does: Bunny CDN, which caches nothing marked `no-cache`, sends it.
 */
export const HEADERS = /** @type {const} */ ([
  ['cache-control', /\bno-cache\b|(?:^|[\s,])max-age=0(?:$|[\s,])/, 'no-cache'],
  ['x-content-type-options', /^nosniff$/i, 'nosniff'],
  ['content-security-policy', /(^|[;,]\s*)frame-ancestors\s+('self'|'none')/, "frame-ancestors 'self'"],
  ['strict-transport-security', /\bmax-age=[1-9]/, 'max-age=31536000'],
  ['referrer-policy', /^(no-referrer|same-origin)$/i, 'no-referrer'], ['cross-origin-opener-policy', /^same-origin/i, 'same-origin-allow-popups'], ['permissions-policy', /\bgeolocation=\(\)/, 'geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=()'],
])
/** The types browsers insist on, by a file's ending, and every other ending a deploy holds (deploy/README.md). */
export const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain',
  '.md': 'text/markdown', '.csv': 'text/csv', '.xml': 'application/xml', '.zip': 'application/zip',
  '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.sf3': 'application/octet-stream',
})
/** The pages Jean links to without .html, each language's (site/, D438), the check page (D274) among them. */
export const PAGES = ['privacy', 'terms', 'files', 'check', 'fr/privacy', 'fr/terms', 'fr/files']

const RULE = new Set(['allow', 'ask', 'never'])
/** Web search's sources and services, as policy's `searches` names them (D271, D671). */
export const SEARCHES = ['wikipedia', 'vikidia', 'kiwix', 'brave', 'tavily', 'google', 'kagi']
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/

/**
 * What this version reads in policy.json, and the shape of each part (docs/enterprise.md): an object's
 * fields, `name!` when it must be there, `*` for any name; a list's item; a set of values; or a kind.
 * @typedef {string | Set<unknown> | Shape[] | { [name: string]: Shape }} Shape
 * @type {Record<string, Shape>}
 */
export const SCHEMA = {
  // The JSON Schema an editor checks the file against (in app/schemas/, made from this one), which Jean doesn't read.
  $schema: 'link',
  // name: what the organisation calls its copy (D698), wherever Jean says its name.
  name: 'text', locale: 'locale', locales: ['locale'],
  look: { 'name!': 'text', on: new Set(Object.keys(LOOKS)), accent: 'colour', background: 'colour', size: 'number', font: new Set(Object.keys(FONTS)), css: 'text', logo: 'picture' },
  looks: [new Set(Object.keys(LOOKS))],
  // The organisation's kit for decks (D594): its tokens, layouts and the pictures their art names (D606), SVG written out among them, which deck checks against its grammar as it draws.
  kit: { name: 'text', tokens: { '*': 'any' }, layouts: { '*': 'any' }, pictures: { '*': 'text' } },
  brains: [{ 'id!': 'text', 'provider!': new Set(Object.keys(PROVIDERS)), api: new Set(['openai', 'anthropic', 'device']), baseURL: 'address', model: 'text', label: 'text', headers: { '*': 'text' }, projects: ['text'], jurisdiction: 'text', trains: 'flag', auth: new Set(['oidc']), effort: new Set(['low', 'medium', 'high']) }],
  // Beside its brains, the providers whose brains people may keep of their own, `*` any (core/settings.js).
  ownBrains: [new Set([...Object.keys(PROVIDERS), '*'])],
  tiers: { '*': ['text'] },
  // Where AI included answers from, which no one changes: Europe alone, or anywhere (D784); without it, Europe where the device's time zone is.
  region: new Set(['europe', 'world']),
  // What matters most to Auto, and its quick, everyday and demanding steps, each a brain by its id at a version, or {} for Auto's own (D773).
  mix: new Set(['less', 'balanced', 'best']), steps: [{ brain: 'text', model: 'text', effort: new Set(['low', 'medium', 'high']) }],
  rules: Object.fromEntries([...Object.keys(DEFAULT_RULES), 'share'].map((kind) => [kind, RULE])),
  guards: [{ 'id!': 'text', kind: 'text', service: 'text', if: 'text', 'then!': new Set(['ask', 'never']), reason: 'text' }],
  capabilities: { deny: ['capability'], preUnlock: ['capability'] },
  instructions: 'text',
  urls: Object.fromEntries([...Object.keys(DEFAULT_URLS), 'render', 'brave', 'tavily', 'google', 'kagi', 'node', 'claude', 'copilot', 'antigravity'].map((name) => [name, name === 'support' ? 'contact' : 'link'])),
  signIn: { 'issuer!': 'address', 'clientId!': 'text', scopes: ['text'] },
  connections: [{ 'id!': 'text', 'name!': 'text', 'url!': 'address', auth: new Set(['none', 'key', 'oauth', 'oidc']), servers: ['address'], projects: ['text'], gateway: 'flag' }],
  directory: [{ 'id!': 'text', '*': 'any' }],
  // The directory's services shown, by id, beside those `directory` names: any it gains later stays out (connections/directory.js).
  directoryOnly: ['text'],
  skills: { sources: ['address'], only: 'flag' },
  // The ideas under the box in place of Jean's (D743): each one's words, in other languages as a skill's are (D222), and a ready-made skill
  // it brings; `only`, theirs alone, which no one changes.
  starters: { list: [{ 'title!': 'text', 'prompt!': 'text', skill: 'text', ...Object.fromEntries(LOCALES.flatMap((lang) => [[`title-${lang}`, 'text'], [`prompt-${lang}`, 'text']])) }], only: 'flag' },
  extensions: { ready: ['address'] },
  // on: the sources on and no others, locked; deny: those never on, `brain` the brain's own search.
  searches: { on: [new Set(SEARCHES)], deny: [new Set([...SEARCHES, 'brain'])] },
  pages: { scripts: 'flag', fullscreen: 'flag', downloads: 'flag', web: 'flag', network: 'flag', maps: 'flag', sites: ['text'] },
  // Origins a site's pages take style sheets, pictures and fonts from in Jean's preview, as their host's `sites.sources` (host/sites.js).
  sites: { sources: Object.fromEntries(['style-src', 'img-src', 'font-src'].map((name) => [name, ['address']])) },
  mapStyles: { light: 'address', dark: 'address' },
  // This computer's browser (D746): off, or only for the sites listed, matched as the computer's are.
  browser: { thisComputer: 'flag', sites: ['text'] },
  computer: { internet: new Set(['ask', 'any', 'off']), sites: ['text'], relay: 'text', timeMs: 'number', limitMB: 'number', workspaceMB: 'number', registries: { pyodide: 'address', pypi: 'address', npm: 'address' } },
  images: { '*': ['text'] },
  films: { '*': ['text'] },
  pictureCheck: { '*': 'flag' },
  lock: new Set(['required']),
  child: 'flag',
  key: 'text',
  audit: { 'otlpEndpoint!': 'address', auth: 'any', content: 'flag', headers: { '*': 'text' }, service: 'text', person: new Set(['email', 'pseudonym']),
    trustee: { 'kty!': new Set(['EC']), 'crv!': new Set(['P-256']), 'x!': 'text', 'y!': 'text', kid: 'text', '*': 'any' } },
  retention: 'text', dlp: { detect: ['any'], labels: ['text'], brains: ['text'], then: new Set(['ask', 'never']), mask: { hide: ['text'], words: ['text'], keep: ['text'], pictures: new Set(['hold', 'send']) } }, session: { idle: 'text', signOut: new Set(['wipe']) }, jurisdictions: ['text'], seal: { est: 'address', csc: 'address', credential: 'text', auth: new Set(['oidc', 'tls']) }, trust: ['text'],
  colleagues: { certify: 'flag', apart: [['text']], inside: 'flag', guests: new Set(['refuse']) },
}
// A group's section goes over policy as RFC 7386 has it, null taking a part away, but signs no one in (D429).
SCHEMA.groups = [{ 'id!': 'text', name: 'text', 'policy!': Object.fromEntries(Object.entries(SCHEMA).filter(([name]) => !['$schema', 'signIn', 'key'].includes(name))) }]

/** @typedef {[path: string, problem: string, detail?: unknown]} Problem */

/** Of names, the one a typo most likely meant: one edit away, or two for a long one. @param {string} name @param {string[]} names */
function nearest(name, names) {
  /** @param {string} a @param {string} b */
  const distance = (a, b) => {
    let row = [...Array(b.length + 1).keys()]
    for (let i = 1; i <= a.length; i++) {
      const next = [i]
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      row = next
    }
    return row[b.length]
  }
  return names.map((other) => other.replace(/!$/, '')).find((other) => other !== '*' && distance(name.toLowerCase(), other.toLowerCase()) <= (name.length > 6 ? 2 : 1))
}

/** The type each kind of value has in JSON. */
const KINDS = { text: 'string', flag: 'boolean', number: 'number', address: 'string', link: 'string', contact: 'string', capability: 'string', locale: 'string', colour: 'string', picture: 'string' }
/** An address, its {placeholders} filled, or null. @param {string} address */
const parse = (address) => { try { return new URL(address.replace(/\{\w+\}/g, 'x')) } catch { return null } }

/**
 * What a policy holds that this version doesn't read, or reads otherwise, and the addresses it names.
 * @param {unknown} policy @param {string[]} [capabilities]  capabilities.json's, when known
 * @returns {{ problems: Problem[], addresses: Array<[path: string, address: string]> }}
 */
export function checkPolicy(policy, capabilities) {
  /** @type {Problem[]} */
  const problems = []
  /** @type {Array<[string, string]>} */
  const addresses = []
  /** @param {string} path @param {string} name */
  const at = (path, name) => (/^[A-Za-z_]\w*$/.test(name) ? (path ? `${path}.${name}` : name) : `${path}[${JSON.stringify(name)}]`)
  /** @param {unknown} value @param {Shape} shape @param {string} path */
  const walk = (value, shape, path) => {
    if (shape === 'any' || (value === null && /^groups\[\d+\]\.policy\./.test(path))) return
    if (shape instanceof Set) return void (shape.has(value) || problems.push([path, 'oneOf', [...shape]]))
    if (Array.isArray(shape)) return void (Array.isArray(value) ? value.forEach((item, i) => walk(item, shape[0], `${path}[${i}]`)) : problems.push([path, 'list']))
    if (typeof shape === 'object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return void problems.push([path, 'object'])
      for (const name of Object.keys(shape)) if (name.endsWith('!') && !Object.hasOwn(value, name.slice(0, -1))) problems.push([at(path, name.slice(0, -1)), 'missing'])
      for (const [name, item] of Object.entries(value)) {
        const own = shape[name] ?? shape[`${name}!`] ?? shape['*']
        own === undefined ? problems.push([at(path, name), 'unread', nearest(name, Object.keys(shape))]) : walk(item, own, at(path, name))
      }
      return
    }
    if (typeof value !== KINDS[/** @type {keyof typeof KINDS} */ (shape)]) return void problems.push([path, shape === 'flag' || shape === 'number' ? shape : 'text'])
    if (shape === 'locale' && !LOCALES.includes(/** @type {string} */ (value))) problems.push([path, 'oneOf', LOCALES])
    if (shape === 'colour' && !/^#[\da-f]{6}$/i.test(/** @type {string} */ (value))) problems.push([path, 'colour'])
    if (shape === 'picture' && !PICTURE.test(/** @type {string} */ (value))) problems.push([path, 'picture'])
    if (shape === 'capability' && capabilities && !capabilities.includes(/** @type {string} */ (value))) problems.push([path, 'capability'])
    // Where a report goes to support (D771) may be a mail address too.
    if (shape === 'contact' && /^mailto:/i.test(/** @type {string} */ (value))) { if (!/^mailto:[^@\s/?]+@[\w.-]+\.[a-z]{2,}$/i.test(/** @type {string} */ (value))) problems.push([path, 'address']) }
    else if (shape === 'address' || ((shape === 'link' || shape === 'contact') && /^[a-z][a-z\d+.-]*:/i.test(/** @type {string} */ (value)))) {
      const url = parse(/** @type {string} */ (value))
      if (!url || !/^(https|wss|http|ws):$/.test(url.protocol)) problems.push([path, 'address'])
      else if (/^(http|ws):$/.test(url.protocol) && !LOCAL.test(url.hostname)) problems.push([path, 'https'])
      else addresses.push([path, /** @type {string} */ (value)])
    }
  }
  walk(policy, SCHEMA, '')
  return { problems, addresses }
}

/**
 * A Content-Security-Policy header's policies, each as its directives (a header may hold several,
 * comma-separated, and a site may send several headers, which fetch joins with commas).
 * @param {string | null} header @returns {Array<Map<string, string[]>>}
 */
export const policiesOf = (header) => (header ?? '').split(',').map((policy) => new Map(policy.split(';').map((directive) => directive.trim().split(/\s+/)).filter(([name]) => name).map(([name, ...sources]) => [name.toLowerCase(), sources])))

/**
 * Whether every policy lets a page at `self` reach an address with fetch, by CSP Level 3's source
 * lists: 'self', schemes, hosts with `*.`, ports and paths; a WebSocket's address counts as its http(s) one.
 * @param {Array<Map<string, string[]>>} policies @param {string} address @param {string} self the page's own address
 */
export function allows(policies, address, self) {
  const url = parse(address)
  const page = new URL(self)
  if (!url) return false
  const to = url.protocol.replace(/^ws(s?):$/, 'http$1:').slice(0, -1)
  /** @param {string} a a source's scheme, which reaches its secure form too */
  const scheme = (a) => a === to || (a === 'http' && to === 'https') || (a === 'ws' && /^https?$/.test(to)) || (a === 'wss' && to === 'https')
  /** @param {string} source */
  const matches = (source) => {
    if (source === "'self'") return url.host === page.host && (to === page.protocol.slice(0, -1) || to === 'https')
    if (/^[a-z][a-z\d+.-]*:$/i.test(source)) return scheme(source.slice(0, -1).toLowerCase())
    const host = /^(?:([a-z][a-z\d+.-]*):\/\/)?(\*|(?:\*\.)?[^/:*]+)(?::(\*|\d+))?(\/.*)?$/i.exec(source)
    if (!host) return false
    const [, own = page.protocol.slice(0, -1), name, port, path] = host
    const named = name.toLowerCase()
    const at = url.port || (to === 'https' ? '443' : '80')
    return scheme(own.toLowerCase()) && (named === '*' || (named.startsWith('*.') ? url.hostname.endsWith(named.slice(1)) : url.hostname === named))
      && (port === undefined ? !url.port : port === '*' || port === at || (port === '80' && at === '443'))
      && (!path || (path.endsWith('/') ? url.pathname.startsWith(path) : url.pathname === path))
  }
  return policies.every((policy) => {
    const sources = policy.get('connect-src') ?? policy.get('default-src')
    return !sources || sources.some(matches)
  })
}
