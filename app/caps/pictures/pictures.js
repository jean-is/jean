// SPDX-License-Identifier: MIT
// Pictures and films (D251): made from a description, or from pictures of the conversation, by the
// provider of a connected brain (OpenAI, Gemini, OpenRouter…), by Ollama, or by this device; kept
// in the project's files as Things Jean made are, a name made again being a new version (D164),
// and shown in the answer, ready to save. No studio: they are made where the work is. Its place there
// shows at once, then how far along it is and glimpses of it, where its maker shows them. A
// picture made on this device or by a server on this computer shows nobody naked or sexual (D275), nor,
// unless allowed, symbols of hate, graphic violence or self-harm (D280), and says a trained model made it (D279, D324).
// What it made is among the creations, where a new picture or film is asked for in the box (D542).
import { html, svg, nothing } from 'lit-html'
import { signal, effect } from '@preact/signals-core'
import { register, slots } from '../../ui/caps.js'
import { app, effective, activeBrain, brainsHere, loadModels, cloudAllowed, conversationOf, updateSettings } from '../../ui/state.js'
import { getSecret } from '../../ui/secrets.js'
import { encode } from '../../ui/seal.js'
import { isLocal } from '../../ui/auto.js'
import { styleSheet } from '../../ui/sheet.js'
import { define } from '../../ui/base.js'
import { Shown } from '../../ui/shown.js'
import { icon, icons } from '../../ui/menu-icons.js'
import { library, remeta } from '../../ui/complete.js'
import { ask, page } from '../../ui/creations.js'
import { addFile, fileText } from '../../core/files.js'
import { callsIn, filesMade, isPicture, nextVersion } from '../../core/events.js'
import { taskFiles, fileNamed } from '../../core/files.js'
import { slug } from '../../core/settings.js'
import { t, useStrings, formatBytes, intlLocales } from '../../core/i18n.js'
import * as device from './device.js'
import { marked } from './mark.js'
import { saveLabelled, MARK } from './label.js'
import { payloadOf, randomData } from './watermark.js'
import { SIZES, areaOf, makerOf, partOf, laid, cut } from './cut.js'

/** @typedef {import('../../core/types.js').BrainConfig} BrainConfig */
/** @typedef {import('../../core/types.js').ImageBlock} ImageBlock */
/** @typedef {import('../../core/types.js').ToolCallInfo} ToolCallInfo */
/** @typedef {import('./device.js').Maker} Maker */
/** @typedef {{ brain: BrainConfig, model: string, lengths?: number[] } | { device: true }} Engine */

await Promise.all([useStrings('pictures'), styleSheet(new URL('pictures.css', import.meta.url))])

/** Models by provider, preferred first: provider identities (D33) that policy replaces (`images`, `films`). */
const MODELS = /** @type {Record<'picture' | 'film', Record<string, string[]>>} */ ({
  picture: { openai: ['gpt-image-1.5', 'gpt-image-1'], gemini: ['gemini-nano-banana-2.1', 'gemini-3-pro-image'], openrouter: ['google/gemini-nano-banana-2.1', 'openai/gpt-5-image'] },
  film: { openai: ['sora-2', 'sora-2-pro'], gemini: ['gemini-omni-1.1-flash'], openrouter: ['google/veo-3.1', 'google/veo-3.1-fast'] },
})
/** Otherwise, a model that says it makes them (OpenRouter's lists), or whose name does. */
const MAKES = { picture: /image|banana|dall-e|flux/i, film: /sora|veo|video|gemini-omni/i }
/** Servers that list picture models without the API to run them: LM Studio has no Images API. */
const UNABLE = ['lmstudio']

/**
 * A model of the brain's provider that makes pictures or films, if its list has one, with the seconds
 * a film can last where the list says. OpenRouter lists its film models apart from the others.
 * @param {BrainConfig} brain @param {'picture' | 'film'} kind @returns {Promise<{ model: string, lengths?: number[] } | undefined>}
 */
async function modelOf(brain, kind) {
  if (UNABLE.includes(brain.provider)) return undefined
  /** @type {{ id: string, output?: string[], lengths?: number[] }[]} */
  const models = kind === 'film' && brain.provider === 'openrouter'
    ? await import('./cloud.js').then(async ({ filmModels }) => filmModels({ brain, apiKey: (await getSecret(app.fs, brain.id)) ?? undefined })).catch(() => [])
    : await loadModels(brain).then(() => app.models.value[brain.id] ?? [])
  const preferred = /** @type {string[]} */ ((app.policy[kind === 'film' ? 'films' : 'images'] ?? MODELS[kind])[brain.provider] ?? [])
  const output = kind === 'film' ? 'video' : 'image'
  const info = preferred.map((id) => models.find((model) => model.id === id)).find(Boolean) ?? models.find((model) => model.output?.includes(output) || MAKES[kind].test(model.id))
  return info && { model: info.id, lengths: info.lengths }
}

/**
 * Who can make it, first to ask first: with a brain on this computer or device answering, the
 * brains on this computer, then this device, then the cloud's; otherwise the brain answering, the
 * others, then this device. On this device, only FLUX.2 [klein] changes pictures, whichever makes them (D545), and FastWan
 * makes films from a description (D585). @param {'picture' | 'film'} kind @param {boolean} changing @returns {Promise<Engine[]>}
 */
async function engines(kind, changing) {
  const answering = activeBrain.value
  const local = !answering || isLocal(answering)
  const brains = brainsHere.value.filter((brain) => brain.api === 'openai' && (isLocal(brain) || cloudAllowed()))
    .sort((a, b) => Number(b.id === answering?.id) - Number(a.id === answering?.id))
  const [near, far] = local ? [brains.filter(isLocal), brains.filter((brain) => !isLocal(brain))] : [brains, []]
  /** @type {Engine[]} */
  const found = []
  for (const brain of near) await modelOf(brain, kind).then((model) => model && found.push({ brain, ...model }))
  if ((await looked, kind === 'film' ? !changing && device.kept.value.has('fastwan') : changing ? device.kept.value.has('flux2-klein') : device.used())) found.push({ device: true })
  for (const brain of far) await modelOf(brain, kind).then((model) => model && found.push({ brain, ...model }))
  return found
}

/** How each request waiting for a maker is given up, by its card's id. @type {Map<string, () => void>} */
const waiting = new Map()

/**
 * Until something here can make it: its place in the answer offers the maker this device can run, if one, and a brain, added in Settings ›
 * Brains; the request waits there and is made once one is ready, or is given up with Not now, or as the answer stops. @param {'picture' | 'film'} kind
 * @param {boolean} changing @param {(progress: { missing?: object }) => void} show @param {AbortSignal} [signal] @returns {Promise<Engine[]>}
 */
async function maker(kind, changing, show, signal) {
  await looked
  const id = crypto.randomUUID(), offered = fit.value.find((one) => (kind === 'film' ? !changing && one === 'fastwan' : changing ? one === 'flux2-klein' : one !== 'fastwan'))
  show({ missing: { id, kind, offered } })
  return new Promise((resolve) => {
    const end = (/** @type {Engine[]} */ found) => { if (waiting.delete(id)) stop(), show({ missing: undefined }), resolve(found) }
    waiting.set(id, () => end([]))
    signal?.addEventListener('abort', () => end([]), { once: true })
    const stop = effect(() => { void [brainsHere.value, device.kept.value]; engines(kind, changing).then((found) => found.length && end(found), () => {}) })
  })
}

/** The conversation's pictures a brain takes as they are, shared or made, in order. @param {AbortSignal} [signal] */
const pictures = (signal) => ((conversation) => taskFiles(conversation?.records ?? [], conversation?.turn?.steps).filter(isPicture))(conversationOf(signal))

/** A picture of the conversation by its name or place, the latest of that name, to start from. @param {string} name @param {AbortSignal} [signal] */
async function named(name, signal) {
  const all = pictures(signal), found = fileNamed(all, name)
  if (!found) throw new Error(`No picture named "${name}" in this conversation. Pictures: ${[...new Set(all.map((file) => file.name))].reverse().join(', ') || 'none'}.`)
  const bytes = await app.fs.readBytes(`${app.projectDir}/${found.uri}`)
  if (!bytes) throw new Error(`${found.name} is no longer on this device.`)
  return { name: found.name, mimeType: found.mimeType ?? 'image/png', bytes, uri: found.uri }
}

/** @param {{ seconds?: unknown }} [args] */
const secondsOf = (args) => Math.min(12, Math.max(4, Math.round(Number(args?.seconds) || 8)))

/**
 * Makes a picture or a film, keeps it in the project's files with its description as its text,
 * and shows it in the answer; a design's picture too (D572). @param {'picture' | 'film'} kind @param {any} args @param {import('../../core/loop.js').ToolContext} ctx
 * @param {boolean} [waits] whether, with nothing here to make it, its place in the answer offers what would and waits, as the tools' own do
 */
export async function make(kind, args, ctx, waits = false) {
  const description = String(args?.description ?? '').trim(), names = [args?.from ?? []].flat().filter(Boolean).map(String)
  // Where it goes, cut on this device; with a picture and no description, only that (D572).
  const size = kind === 'picture' && Object.hasOwn(SIZES, args?.size) ? SIZES[args.size] : undefined, only = Boolean(size && names.length === 1 && !description)
  if (!description && !only) throw new Error(kind === 'picture' && names.length ? `Say in description what to change in ${names.join(', ')}, as the user asked, then call picture again.` : `Describe the ${kind} to make.`)
  let from = await Promise.all(names.map((name) => named(name, ctx.signal)))
  if (only && size) return cutOnly(from[0], size, args, ctx)
  // A part pointed at (D715): only it goes to the maker, with a margin, in the shape nearest its own.
  const original = from[0]?.bytes, area = kind === 'picture' && from.length === 1 ? areaOf(args?.area) : undefined, part = area && await partOf(original, area)
  if (part) from = [{ ...from[0], bytes: part.bytes }]
  const shape = part ? part.shape : ['wide', 'tall'].includes(args?.shape) ? args.shape : kind === 'film' ? 'wide' : 'square', cloud = await import('./cloud.js')
  // Its place in the answer, at once, over the picture it starts from; then its maker's size, how far along it is and glimpses of it.
  const making = { kind, frame: cloud.frame(kind, shape), from: from[0]?.uri, done: /** @type {number | undefined} */ (undefined) }
  /** @type {ImageBlock[]} */
  let glimpses = []
  const show = (/** @type {import('./cloud.js').Progress & { frame?: number[], missing?: object }} */ { image, ...more }) => {
    if (image) glimpses = [...glimpses, image]
    Object.assign(making, more)
    ctx.progress({ _meta: { making: { ...making } }, content: glimpses.map((content) => ({ type: 'content', content })) })
  }
  show({})
  let found = await engines(kind, from.length > 0)
  if (!found.length && waits) found = await maker(kind, from.length > 0, show, ctx.signal)
  ctx.signal?.throwIfAborted()
  if (!found.length && kind === 'picture' && from.length) throw new Error(`None of the connected brains can change pictures, and on this device only Detailed (FLUX.2 [klein]) does, ${fit.value.includes('flux2-klein') ? 'not downloaded' : 'which this device can\'t run'}. Tell the user that OpenAI, Gemini and OpenRouter change them, added in Settings › Brains${fit.value.includes('flux2-klein') ? ', where Detailed can be downloaded too' : ''}, and offer a new picture from a description instead.`)
  if (!found.length) throw new Error(`None of the connected brains can ${kind === 'film' ? 'make films' : 'make pictures'}, and this device has none of its own. OpenAI, Gemini and OpenRouter make them, added in Settings › Brains, where ${kind}s on this device can be downloaded too${kind === 'film' && from.length ? ', though only from a description' : ''}.`)
  /** @type {{ bytes: Uint8Array, mimeType: string, model?: string, checks?: Uint8Array[], marked?: boolean } | undefined} */
  let made
  // The watermark's bits, chosen first: a film's frames carry them as it is made.
  const { data, softBinding } = randomData()
  /** @type {Engine | undefined} */
  let by
  const failed = []
  // Nothing filters a picture or film made on this device, or a picture by a server on this computer, but Jean's check (D275, D585).
  const unfiltered = (/** @type {Engine} */ engine) => 'device' in engine || (kind === 'picture' && isLocal(engine.brain))
  // A picture that fails is asked of the next who can make it; a film, which costs, never.
  for (const engine of kind === 'film' ? found.slice(0, 1) : found) {
    glimpses = []
    show({ frame: 'device' in engine ? device.size(shape, kind) : cloud.frame(kind, shape, engine.brain.provider), done: undefined })
    // Its glimpses show once checked, none after one that doesn't pass.
    let unfit = false
    const glimpse = async (/** @type {import('./cloud.js').Progress} */ { image, ...more }) => {
      if (image && unfiltered(engine) && !unfit && (await device.refused(cloud.bytesOf(image.data)).catch(() => 'nudity'))) unfit = true
      show({ ...more, image: unfit ? undefined : image })
    }
    const seen = (/** @type {{ done: number, bytes: Uint8Array }} */ { done, bytes }) => glimpse({ done, image: { type: 'image', mimeType: 'image/png', data: encode(bytes) } })
    try {
      made = 'device' in engine ? await (kind === 'film' ? device.film(description, shape, seen, payloadOf(data)) : device.paint(description, shape, seen, from.map((file) => file.bytes)))
        : await cloud[kind]({ ...engine, apiKey: (await getSecret(app.fs, engine.brain.id)) ?? undefined, prompt: description, from, shape, seconds: secondsOf(args), show: glimpse, signal: ctx.signal })
      by = engine
      break
    } catch (error) {
      if (ctx.signal?.aborted) throw error
      failed.push(`${'device' in engine ? 'This device' : `${engine.brain.provider} (${engine.model})`}: ${error instanceof Error ? error.message : error}`)
    }
  }
  if (!made) throw new Error(failed.join('\n'))
  // Laid back inside the box drawn, then cut to where it goes: a file of its own, so it is marked again below.
  if (part) made = { ...made, mimeType: 'image/png', bytes: await laid(original, made.bytes, part) }
  const sized = size && await cut(made.bytes, size, area)
  if (sized) made = { ...made, mimeType: 'image/png', bytes: sized.bytes }
  // Checked before it is kept, a film by a frame every half second, the next who could make it never asked instead.
  let refused
  if (by && unfiltered(by)) for (const bytes of made.checks ?? [made.bytes]) if ((refused = await device.refused(bytes))) break
  if (refused) throw new Error(`Not made: it showed ${SHOWED[refused]}, which ${kind}s made on this device or this computer don't show${['suggestive', 'hate', 'violence'].includes(refused) ? ' unless allowed in Settings › Brains' : ''}. Tell the user so, without trying again in other words.`)
  // It says which trained model made it: in its pixels, TrustMark's watermark, a film's in each frame as it was made (D585), then
  // in its file, its XMP (D279) and its Content Credentials, which name the watermark (D324). One that can't be watermarked keeps
  // its other marks. A provider's picture or film keeps its own, unless laid back or cut: then it says so in its file.
  if (by && (unfiltered(by) || part || sized)) {
    const [maker, revision] = [made.model || ('model' in by ? by.model : ''), 'revision' in made ? String(made.revision) : undefined]
    const bytes = kind === 'film' ? (made.marked ? made.bytes : null) : made.mimeType === 'image/png' && unfiltered(by) ? await device.watermarked(made.bytes, payloadOf(data)).catch((error) => (console.warn(error), null)) : null
    made = { ...made, bytes: await (await import('../receipt/receipt.js')).credentialed(marked(bytes ?? made.bytes, maker, revision), maker, revision, bytes ? [['c2pa.soft-binding', softBinding]] : []) }
  }
  // Who made it, as its answer's certificate says (D252).
  ctx.meta.made = by && 'brain' in by ? { kind, provider: by.brain.provider, model: by.model, local: isLocal(by.brain) } : { kind, provider: 'device', model: made.model ?? '', ...('revision' in made && { revision: made.revision }), local: true }
  const said = `${kind === 'film' && by && 'device' in by ? ', 5 seconds long, as films made on this device are' : ''}${part ? ', only inside the part pointed at, the rest as it was' : ''}${sizeSaid(size, sized)}`
  return keep(kind, made, args, ctx, part || (size && from.length) ? from[0].name : description, said)
}

/** How it was cut, for the brain. @param {number[] | undefined} size @param {{ scale: number } | undefined} sized */
const sizeSaid = (size, sized) => (size && sized ? `, cut to ${size[0]} × ${size[1]} pixels${sized.scale > 1.5 ? `, enlarged ${Math.round(sized.scale * 10) / 10} times, so it may look soft printed` : ''}` : '')

/**
 * Kept in the project's files, its words as its text, a name made again being a new version, and shown in the answer.
 * @param {'picture' | 'film'} kind @param {{ bytes: Uint8Array, mimeType: string }} made @param {any} args
 * @param {import('../../core/loop.js').ToolContext} ctx @param {string} words its description, or the name it was cut or changed from @param {string} said
 */
async function keep(kind, made, args, ctx, words, said) {
  const name = `${String(args?.name ?? '').trim().replace(/\.\w+$/, '') || slug(words.replace(/\.\w+$/, '')).slice(0, 40) || kind}.${made.mimeType.split('/')[1].replace('jpeg', 'jpg').replace('quicktime', 'mov')}`
  const link = await addFile(app.fs, { projectDir: app.projectDir, name, mimeType: made.mimeType, bytes: made.bytes, pages: [String(args?.description ?? '').trim() || words], by: 'jean' })
  const conversation = conversationOf(ctx.signal)
  const version = nextVersion(filesMade(callsIn(conversation?.records ?? [], conversation?.turn?.steps)), name, link.uri)
  ctx.meta.picture = { uri: link.uri, name, mimeType: made.mimeType, size: made.bytes.length, version }
  return `Made ${name}${version > 1 ? `, version ${version}: the earlier ones stay` : ''}${said}. The user sees it in your answer; by its name, it goes into a site, a document, a design or a Word file you make, or a collection's picture cell.`
}

/**
 * A picture only cut to where it goes, by no maker: marked as the one it came from was, by the trained model that made it, as
 * its call or its own XMP says, or not at all if none did. @param {{ name: string, bytes: Uint8Array, uri: string }} file
 * @param {number[]} size @param {any} args @param {import('../../core/loop.js').ToolContext} ctx
 */
async function cutOnly(file, size, args, ctx) {
  const conversation = conversationOf(ctx.signal), sized = await cut(file.bytes, size)
  const maker = callsIn(conversation?.records ?? [], conversation?.turn?.steps).find((call) => call._meta?.picture?.uri === file.uri)?._meta?.made?.model ?? makerOf(file.bytes)
  const bytes = maker ? await (await import('../receipt/receipt.js')).credentialed(marked(sized.bytes, maker), maker) : sized.bytes
  return keep('picture', { bytes, mimeType: 'image/png' }, args, ctx, file.name, sizeSaid(size, sized))
}

/** What the brain hears a refused picture showed (D275, D280). */
const SHOWED = { nudity: 'nudity or sex', suggestive: 'suggestive content', hate: 'symbols of hate or extremist propaganda', violence: 'graphic violence or injuries', selfHarm: 'self-harm' }

const shape = { type: 'string', enum: ['square', 'wide', 'tall'] }

/** @type {import('../../core/loop.js').Tool} */
const pictureTool = {
  spec: {
    name: 'picture',
    description: 'Make a picture from a description, or change pictures of this conversation (shared or made) named in from. The user sees it in your answer; making one under the same name again makes a new version. To only cut one to a size, give from and size and no description.',
    parameters: {
      type: 'object',
      properties: {
        description: { type: 'string', description: 'What it shows, in detail: subject, style, light, colours, any words in it; or what to change' },
        from: { type: 'array', items: { type: 'string' }, description: 'Names of pictures of this conversation to change or start from' },
        name: { type: 'string', description: 'Its file name, in the user\'s language' },
        shape,
        size: { type: 'string', enum: Object.keys(SIZES), description: 'Where it goes, cut to its exact pixels: square for a post, story for a phone\'s story, wide for a screen or a banner, a4, a5, a6 or letter to print' },
        area: { type: 'array', items: { type: 'number' }, description: 'With one picture in from, the part the user pointed at, [x, y, w, h] in percent from its top left: only it changes' },
      },
    },
  },
  kind: 'edit',
  title: (args) => `${t('pictures.picture')} · ${args?.description ?? ''}`,
  run: (args, ctx) => make('picture', args, ctx, true),
}

/** @type {import('../../core/loop.js').Tool} */
const filmTool = {
  spec: {
    name: 'film',
    description: 'Make a short film from a description, or starting from a picture of this conversation. It takes a few minutes and costs far more than a picture, so the user may be asked first. They see it in your answer.',
    parameters: {
      type: 'object',
      properties: {
        description: { type: 'string', description: 'What happens, in detail: subject, action, camera, light, sound' },
        from: { type: 'string', description: 'The name of a picture of this conversation to start from' },
        seconds: { type: 'number', description: 'How long, 4 to 12 seconds; 8 if unsaid' },
        name: { type: 'string', description: 'Its file name, in the user\'s language' },
        shape,
      },
      required: ['description'],
    },
  },
  kind: 'edit',
  title: (args) => `${t('pictures.film')} · ${new Intl.NumberFormat(intlLocales(), { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(secondsOf(args))} · ${args?.description ?? ''}`,
  // Asked first unless the user said always: then films only, never every change Jean makes (D251).
  // Asked on what it will look like: the picture it starts from, on the card, and how long it takes, made here from words alone.
  check: async (args, ctx) => {
    const from = args?.from ? fileNamed(pictures(ctx?.signal), String(args.from)) : undefined, here = !from && 'device' in ((await engines('film', false))[0] ?? {})
    return { ask: !effective.value.settings.films, meta: { film: true, ...(from && { shows: from.uri }), why: t(here ? 'pictures.filmHere' : 'pictures.filmTakes') } }
  },
  run: async (args, ctx) => {
    if (ctx.answer === 'allow_always') await updateSettings({ films: true })
    return make('film', args, ctx, true)
  },
}

/** Each glimpse's address, made once: a GPT image model's are as large as the picture. @type {WeakMap<ImageBlock, string>} */
const addresses = new WeakMap()
const address = (/** @type {ImageBlock} */ image) => addresses.get(image) ?? addresses.set(image, `data:${image.mimeType};base64,${image.data}`).get(image)

/** The sign of saving a picture labelled as made with AI (D324): the Commission's icon. */
const AI = html`<svg class="icon icon-ai" viewBox="80 92 384 384" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d=${MARK}/></svg>`
/** A film's sign while it is made: a frame of film, its holes down each side. */
const FILM = icon(svg`<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 3.5v17M16 3.5v17M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4"/>`)

/**
 * A picture or a film Jean made, read from the project's files, in the user's language as it changes. While it is
 * made, its place in the answer, in its size: the picture it starts from, blurred, a light passing over it,
 * glimpses of it as it forms, sharper as it comes, and how far along it is, where its maker says; then it develops
 * there. Given its call, whose picture it names in its attributes, as a picture of an earlier answer has them.
 */
class Picture extends Shown {
  /** How it was coming, as its call said while it was made here: kept once the answer's end replaces its call, until it has developed. */
  #making = signal(/** @type {Record<string, any> | undefined} */ (undefined))
  /** Its glimpses, kept once its call ends, until it has developed over them. */
  #glimpses = signal(/** @type {ImageBlock[]} */ ([]))
  #developed = signal(false)
  /** @type {number[] | undefined} its size once here, else its maker's */
  #size
  /** Who made it, as its call says, for the marks of a labelled copy. @type {{ model?: string, revision?: string } | undefined} */
  #made

  /** @param {ToolCallInfo} call */
  set call(call) {
    if (call._meta?.making) this.#making.value = call._meta.making
    if (call._meta?.made) this.#made = call._meta.made
    const picture = call._meta?.picture
    if (!picture) this.#glimpses.value = (call.content ?? []).flatMap((part) => (part.type === 'content' && part.content.type === 'image' ? [part.content] : []))
    else for (const [name, value] of [['type', picture.mimeType], ['name', picture.name], ['alt', String(call.rawInput?.description ?? '') || words(picture.name)], ['uri', picture.uri]]) if (this.getAttribute(name) !== value) this.setAttribute(name, value)
  }

  connectedCallback() {
    // Its call, given before the element was defined.
    if (Object.hasOwn(this, 'call')) {
      const call = /** @type {any} */ (this).call
      delete (/** @type {any} */ (this)).call
      this.call = call
    }
    super.connectedCallback()
  }

  render() {
    const [url, name, alt, type] = [this.url.value, this.getAttribute('name') ?? '', this.getAttribute('alt') ?? '', this.getAttribute('type') ?? '']
    const making = this.#making.value
    const film = type.startsWith('video/') || making?.kind === 'film'
    if (!url && !making) return nothing
    // Nothing here to make it: what would, this device's maker downloaded there or a brain added, the request kept meanwhile.
    const missing = !url && making?.missing
    if (missing) return html`<figure class="missing"><p><strong>${t(film ? 'pictures.noneFilm' : 'pictures.none')}</strong> ${t('pictures.waits')}</p>
      ${missing.offered ? html`<h3>${t('pictures.device')}</h3>${shown(missing.offered)}` : nothing}
      <div class="row"><p class="muted">${t('pictures.brains')}</p><button class="button" @click=${() => import('../../ui/dialogs.js').then(({ openSettings }) => openSettings('brains'))}>${t('pictures.addBrain')}</button></div>
      <button class="button subtle" @click=${() => waiting.get(missing.id)?.()}>${t('approval.rejectOnce')}</button></figure>`
    const glimpses = this.#glimpses.value
    const percent = !url && typeof making?.done === 'number' ? Math.round(making.done * 100) : undefined
    // Once here, it develops over what showed it coming, which then goes.
    const develops = making ? 'develops' : ''
    const developed = () => { this.#developed.value = true }
    return html`<figure class=${!making ? '' : this.#developed.value ? 'is-framed is-here' : 'is-framed'} role=${making && !url ? 'progressbar' : nothing}
        aria-label=${making && !url ? t(film ? 'pictures.makingFilm' : 'pictures.making') : nothing} aria-valuenow=${percent ?? nothing}>
      ${making && !this.#developed.value ? html`${making.from ? html`<app-shared class="from" uri=${making.from}></app-shared>` : nothing}
        ${glimpses.map((image) => html`<img class="glimpse" src=${address(image)} alt="">`)}
        <span class="light ${glimpses.length ? 'is-dim' : ''}" aria-hidden="true"></span>
        ${glimpses.length || url ? nothing : html`<span class="sign">${film ? FILM : icons.image}</span>`}
        ${percent === undefined ? nothing : html`<span class="done" aria-hidden="true"></span>`}` : nothing}
      ${url ? html`${film ? html`<video class=${develops} src=${url} controls playsinline aria-label=${alt} @loadedmetadata=${this.#fit} @animationend=${developed}></video>`
          : html`<button type="button" class="opens" title=${t('sources.open', { name: words(name) })} @click=${this.#open}><img class=${develops} src=${url} alt=${alt} @load=${this.#fit} @animationend=${developed}></button>`}
        <div class="actions"><a class="icon-button subtle" href=${url} download=${name} aria-label=${t(film ? 'pictures.saveFilm' : 'pictures.savePicture')}>${icons.download}</a>
        ${film ? nothing : html`<button class="icon-button subtle" aria-label=${t('pictures.saveLabelled')} @click=${this.#label}>${AI}</button>
          ${slots('drawn').map((part) => part.draw({ picture: { uri: this.getAttribute('uri') ?? '', name, mimeType: type, size: 0 }, description: alt }))}`}</div>` : nothing}
    </figure>
    ${url && alt !== words(name) ? html`<details class="asked"><summary>${t('pictures.asked')} <span dir="auto">${alt}</span></summary><p dir="auto">${alt}</p>
      <button class="button" @click=${this.#again}>${t('pictures.change')}</button></details>` : nothing}`
  }

  /** Its size once here, rather than its maker's. @param {Event} event */
  #fit = ({ target }) => {
    const media = /** @type {HTMLImageElement & HTMLVideoElement} */ (target)
    this.#size = [media.naturalWidth || media.videoWidth, media.naturalHeight || media.videoHeight]
    this.updated()
    // Without motion, it is simply there.
    if (!media.getAnimations().length) this.#developed.value = true
  }

  /** Opens it beside the task, where its versions are stepped through (D164) and a part of it pointed at (D715). */
  #open = () => import('../../ui/preview.js').then(({ preview }) => {
    const name = this.getAttribute('name') ?? ''
    preview({ uri: this.getAttribute('uri') ?? '', name, title: words(name), mimeType: this.getAttribute('type') ?? '' }, true)
  })

  /** What its maker was asked, in the box, to be changed and asked again under its name: a request of the user's own (D188). */
  #again = async () => {
    const what = this.getAttribute('alt') ?? '', text = t('pictures.again', { name: this.getAttribute('name') ?? '', what }), at = text.indexOf(what)
    app.draft.value = text
    await new Promise(requestAnimationFrame)
    const box = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('prompt'))
    box?.focus(), box?.setSelectionRange(at, at + what.length)
  }

  /** Saves it labelled as made with AI (D324), from its file. */
  #label = async () => {
    const bytes = await app.fs.readBytes(`${app.projectDir}/${this.getAttribute('uri')}`)
    if (bytes) await saveLabelled(bytes, this.getAttribute('name') ?? '', this.#made?.model ?? '', this.#made?.revision)
  }

  /** Its size and how far along it is, for its place's style. */
  updated() {
    const making = this.#making.value
    const [width, height] = this.#size ?? making?.frame ?? []
    if (making && width && height) for (const [name, value] of [['--w', width], ['--h', height], ['--done', making.done ?? 0]]) this.style.setProperty(name, String(value))
  }
}

define('app-picture', Picture)

/** Which of the two this device can run, and whose files are here, looked for once. */
const fit = signal(/** @type {Maker[]} */ ([]))
const looked = Promise.all([device.fitting(), device.look()]).then(([makers]) => { fit.value = makers }, () => {})

/**
 * SD-Turbo's picture (D263), in the Computer's view (D250): an instant camera, its print rising out of the top, a sun
 * over hills on it, and a bolt, quick. The print and the lens light up once it is here; its flash blinks while it comes.
 */
const CAMERA = html`<svg class="art" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M30 43 40.4 37.8V22L30 27.2Z" fill="currentColor" fill-opacity=".5"/><path d="M30 43 9.2 32.6V16.8L30 27.2Z" fill="currentColor" fill-opacity=".32"/>
  <path d="M33.6 25.4 40.4 22 19.6 11.6 12.8 15Z" fill="currentColor" fill-opacity=".18"/><path d="M30 27.2 33.6 25.4 12.8 15 9.2 16.8Z" fill="currentColor" fill-opacity=".18"/>
  <path d="M29.2 23.2 16.8 17V4L29.2 10.2Z" fill="currentColor" fill-opacity=".1"/><path class="screen" d="M28 19.9 18 14.9V5.9L28 10.9Z" fill="currentColor" fill-opacity=".12"/>
  <ellipse cx="24.8" cy="12.4" rx="1.8" ry="1.1" transform="rotate(57.4 24.8 12.4)" fill="currentColor" fill-opacity=".55" stroke="none"/>
  <path d="M18 14.9V13.8L20.2 11 22.8 14.7 25.4 14.2 28 17.9V19.9Z" fill="currentColor" fill-opacity=".45" stroke="none"/><path d="M29.2 23.2V10.2L16.8 4V17"/>
  <path d="M30 36.6 9.2 26.2V24.5L30 34.9Z" fill="currentColor" fill-opacity=".22" stroke="none"/>
  <ellipse cx="19.6" cy="30.3" rx="7.1" ry="4.4" transform="rotate(57.4 19.6 30.3)" fill="currentColor" fill-opacity=".6"/>
  <ellipse class="screen" cx="19.6" cy="30.3" rx="4" ry="2.5" transform="rotate(57.4 19.6 30.3)" fill="currentColor" fill-opacity=".12"/>
  <path class="cursor" d="M14 23.3 11 21.8V19.2L14 20.7Z" fill="currentColor"/><path d="M28.2 30.2 25.6 28.9V26.5L28.2 27.8Z"/>
  <path d="M30 43 40.4 37.8V22L19.6 11.6 9.2 16.8V32.6ZM30 43V27.2L40.4 22M30 27.2 9.2 16.8"/>
  <circle class="badge link" cx="38" cy="38.5" r="5.2" fill="currentColor" fill-opacity=".18"/><path class="on link" d="M38.9 34.9 36.4 38.9H39.6L37.1 42.1" stroke-width="1.2"/>
</svg>`

/**
 * FLUX.2 [klein]'s picture (D263), in the same view: an easel, its canvas leaning on it, hills and a sun painted on it,
 * and a sparkle, fine. The canvas lights up once it is here; the brush's last stroke blinks while it comes.
 */
const EASEL = html`<svg class="art" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M27.4 3 28.7 9.4M32 25.4 33.2 31.3M28.8 43.1 28.2 31.6M27.1 8.5 26.8 2M9.6 33.5 14.4 24.7M24 7 26.8 2" stroke-width="1.4"/>
  <path d="M29.4 32.1 31 31.3 34.4 10.7 32.8 11.5Z" fill="currentColor" fill-opacity=".5"/><path d="M29.4 32.1 12.2 23.5 15.6 2.9 32.8 11.5Z" fill="currentColor" fill-opacity=".14"/>
  <path class="screen" d="M28.1 29.4 14.1 22.4 16.9 5.6 30.9 12.6Z" fill="currentColor" fill-opacity=".12"/>
  <ellipse cx="26.4" cy="14.8" rx="2.5" ry="1.8" transform="rotate(69 26.4 14.8)" fill="currentColor" fill-opacity=".55" stroke="none"/>
  <path d="M29 24.4 26.4 19.2 23.4 20.3 20.4 13.3 15.1 16.6 14.1 22.4 28.1 29.4Z" fill="currentColor" fill-opacity=".3" stroke="none"/>
  <path d="M28.6 26.8 24.4 21.8 18.2 22.4 14.8 18.6 14.1 22.4 28.1 29.4Z" fill="currentColor" fill-opacity=".55" stroke="none"/>
  <path d="M29 24.4 26.4 19.2 23.4 20.3 20.4 13.3 15.1 16.6" stroke-width="1"/><path class="cursor" d="M22 10.5 18.6 9.8" stroke-width="1.4"/>
  <path d="M29.4 32.1 12.2 23.5 15.6 2.9 32.8 11.5ZM29.4 32.1 31 31.3 34.4 10.7 32.8 11.5"/>
  <path d="M31.4 32.9 10.6 22.5 7.8 23.9 28.6 34.3Z" fill="currentColor" fill-opacity=".6"/><path d="M28.6 34.3 7.8 23.9V25.5L28.6 35.9Z" fill="currentColor" fill-opacity=".35"/>
  <circle class="badge link" cx="38" cy="38.5" r="5.2" fill="currentColor" fill-opacity=".18"/>
  <path class="on link" d="M38 34.6Q38.5 37.9 41.9 38.5 38.5 39.1 38 42.4 37.5 39.1 34.1 38.5 37.5 37.9 38 34.6Z" stroke-width="1.2"/>
</svg>`

/**
 * Z-Image-Turbo's picture (D263), in the same view: a billboard on two posts, a sun over hills on its left and lines of
 * words on its right, and a letter, as it spells them right. The picture lights up once it is here; the last line blinks while it comes.
 */
const BILLBOARD = html`<svg class="art" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M30.6 41.3V30.3M17 34.5V23.5" stroke-width="1.6"/>
  <path d="M34 33 36 32V15.3L34 16.3Z" fill="currentColor" fill-opacity=".5"/><path d="M34 16.3 36 15.3 13.6 4.1 11.6 5.1Z" fill="currentColor" fill-opacity=".3"/>
  <path d="M34 33 11.6 21.8V5.1L34 16.3Z" fill="currentColor" fill-opacity=".14"/><path class="screen" d="M22 25 13.4 20.7V8L22 12.3Z" fill="currentColor" fill-opacity=".12"/>
  <ellipse cx="16.2" cy="12.7" rx="2.1" ry="1.3" transform="rotate(57.4 16.2 12.7)" fill="currentColor" fill-opacity=".55" stroke="none"/>
  <path d="M22 25V21.3L19.2 16.4 17.2 18.2 15 14.7 13.4 15.4V20.7Z" fill="currentColor" fill-opacity=".45" stroke="none"/><path d="M22 25 13.4 20.7V8L22 12.3Z"/>
  <path d="M24.2 15.1 31.8 18.9" stroke-width="2"/><path d="M24.2 19.7 30.6 22.9" stroke-width="1.2"/><path class="cursor" d="M24.2 23 28.8 25.3" stroke-width="1.2"/>
  <path d="M34 33 11.6 21.8V5.1L13.6 4.1 36 15.3V32ZM34 33V16.3L36 15.3"/>
  <circle class="badge link" cx="38" cy="38.5" r="5.2" fill="currentColor" fill-opacity=".18"/><path class="on link" d="M35.8 41.6 38 35.4 40.2 41.6M36.6 39.5H39.4" stroke-width="1.2"/>
</svg>`

/**
 * FastWan's picture (D585), in the same view: a clapperboard, its striped clapper raised, a sun over hills on its slate, and a
 * play sign, as it makes films. The slate lights up once it is here; the clapper blinks while it comes.
 */
const CLAPPER = html`<svg class="art" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <path d="M34 41 36 40V24L34 25Z" fill="currentColor" fill-opacity=".5"/><path d="M34 41 11.6 29.8V13.8L34 25Z" fill="currentColor" fill-opacity=".14"/>
  <path d="M34 25 11.6 13.8V17.8L34 29ZM16.6 16.3V20.3M22.2 19.1V23.1M27.8 21.9V25.9" fill="currentColor" fill-opacity=".3"/>
  <path class="screen" d="M32.2 37.1 13.4 27.7V20.3L32.2 29.7Z" fill="currentColor" fill-opacity=".12"/>
  <ellipse cx="18.4" cy="22.9" rx="1.9" ry="1.2" transform="rotate(57.4 18.4 22.9)" fill="currentColor" fill-opacity=".55" stroke="none"/>
  <path d="M32.2 37.1V33.5L28.4 28.9 25.2 31 21.6 26.3 13.4 24.6V27.7Z" fill="currentColor" fill-opacity=".45" stroke="none"/>
  <path class="cursor" d="M11.6 13.8 11.6 9.8 33.6 11.5 33.6 15.5ZM17.1 10.2 15.6 14.1M22.6 10.6 21.1 14.5M28.1 11 26.6 14.9" fill="currentColor" fill-opacity=".3"/>
  <path d="M34 41 11.6 29.8V13.8L34 25 36 24V40Z"/>
  <circle class="badge link" cx="38" cy="38.5" r="5.2" fill="currentColor" fill-opacity=".18"/><path class="on link" d="M36.5 35.8 40.9 38.5 36.5 41.2Z" stroke-width="1.2"/>
</svg>`

/** Each one's picture. */
const ART = { 'sd-turbo': CAMERA, 'flux2-klein': EASEL, 'z-image-turbo': BILLBOARD, fastwan: CLAPPER }

/** What the user may change of what the check refuses (D275, D280); self-harm only an organisation may allow. */
const CHECKED = /** @type {const} */ (['suggestive', 'hate', 'violence'])

/** Whether the check refuses an area, a switch, unless the organisation set it. @param {typeof CHECKED[number]} area */
function check(area) {
  const set = app.policy.pictureCheck?.[area] !== undefined
  const change = (/** @type {Event} */ e) => updateSettings(/** @type {{}} */ ({ pictureCheck: { .../** @type {any} */ (app.settings.value).pictureCheck, [area]: /** @type {HTMLInputElement} */ (e.target).checked } }))
  return html`<div class="setting"><div><span class="rule-kind">${t(`pictures.${area}`)}</span><p class="muted small">${t(set ? app.policy.child ? 'pictures.parent' : 'pictures.locked' : `pictures.${area}Text`)}</p></div>
    <input type="checkbox" class="switch" role="switch" title=${t(`pictures.${area}`)} .checked=${device.refuses(area)} ?disabled=${set} @change=${change}></div>`
}

/** Which one Settings shows under the cards: the one the user picked, kept for the visit, else the one used, else the finest at pictures. */
const viewing = signal(/** @type {Maker | null} */ (null))
const viewed = () => viewing.value ?? device.used() ?? fit.value.findLast((maker) => maker !== 'fastwan') ?? fit.value[0]

/** One's light and state, on its card: in use (films' whenever here), here, coming, or what it weighs. @param {Maker} maker @returns {[string, string]} */
function state(maker) {
  const { state } = device.downloads[maker].value
  if (state === 'downloading' || state === 'loading') return ['waking', t('pictures.downloading')]
  if (!device.kept.value.has(maker)) return ['asleep', formatBytes(device.BYTES[maker])]
  return device.used() === maker || maker === 'fastwan' ? ['ready', t('pictures.used')] : ['asleep', t('pictures.kept')]
}

/** One's card, a tab: its picture, its name, its light and its state. @param {Maker} maker @param {Maker} shown */
function card(maker, shown) {
  const [light, text] = state(maker)
  return html`<button role="tab" id=${`pictures-${maker}`} aria-selected=${String(maker === shown)} aria-controls="pictures-shown"
    tabindex=${maker === shown ? 0 : -1} @click=${() => { viewing.value = maker }}>
    <span class="item-icon" aria-hidden="true" data-state=${light}>${ART[maker]}</span>
    <span class="item-text"><span>${t(`pictures.${maker}`)}</span><small><span class="ember" data-state=${light} aria-hidden="true"></span>${text}</small></span>
  </button>`
}

/**
 * Between the cards, an arrow goes to the next or the one before, as the language reads, around the ends;
 * Home and End to the first and the last. @param {KeyboardEvent} event
 */
function move(event) {
  const makers = fit.value
  const at = makers.indexOf(/** @type {Maker} */ (viewed()))
  const back = getComputedStyle(/** @type {Element} */ (event.currentTarget)).direction === 'rtl'
  const by = /** @type {Record<string, number>} */ ({ ArrowDown: 1, ArrowUp: -1, ArrowRight: back ? -1 : 1, ArrowLeft: back ? 1 : -1 })[event.key]
  const to = by ? makers.at((at + by) % makers.length) : event.key === 'Home' ? makers[0] : event.key === 'End' ? makers.at(-1) : null
  if (!to) return
  event.preventDefault()
  viewing.value = to
  document.getElementById(`pictures-${to}`)?.focus()
}

/** What the one shown does, then its action: download it, use it, or remove it; its download's bar as it comes. @param {Maker} maker */
function shown(maker) {
  const progress = device.downloads[maker].value
  const remove = html`<button class="button subtle danger" @click=${() => device.remove(maker)}>${icons.trash} ${t('action.remove')}</button>`
  return html`<section class="setting">
      <p class="muted">${t(`pictures.${maker}.text`)}</p>
      <div class="row">${progress.state === 'downloading' ? html`<progress max=${progress.total} value=${progress.loaded} aria-label=${t(`pictures.${maker}`)}></progress>`
        : progress.state === 'loading' ? html`<progress aria-label=${t(`pictures.${maker}`)}></progress>`
        : !device.kept.value.has(maker) ? html`<button class="button" @click=${() => device.prepare(maker).catch(() => {})}>${icons.download} ${t('pictures.deviceAction', { size: formatBytes(device.BYTES[maker]) })}</button>`
        : device.used() === maker || maker === 'fastwan' ? remove : html`<button class="button" @click=${() => device.use(maker)}>${t('pictures.use')}</button>${remove}`}</div>
    </section>
    ${progress.state === 'failed' ? html`<p class="status is-error" role="alert">${t('pictures.deviceFailed')}</p>` : nothing}`
}

/**
 * Its page among Settings' Brains (brains/pictures): films made without asking, then pictures on this device (D263), the three that can make
 * them a card each as tabs, as the Computer's two computers are (D248), the quickest first; under them, the one shown;
 * last, folded, what else their check refuses (D275), which most never change.
 */
function panel() {
  const makers = fit.value
  const chosen = viewed()
  return html`${effective.value.settings.films ? html`<section class="setting">
    <div><h3>${t('pictures.films')}</h3><p class="muted">${t('pictures.filmsText')}</p></div>
    <button class="button" @click=${() => updateSettings({ films: false })}>${t('pictures.filmsAsk')}</button>
  </section>` : nothing}
  ${chosen ? html`<section class="pictures-device">
    <h3>${t('pictures.device')}</h3>
    <p class="muted">${t('pictures.deviceText')}</p>
    <div class="makers" role="tablist" aria-label=${t('pictures.device')} @keydown=${move}>${makers.map((maker) => card(maker, chosen))}</div>
    <div role="tabpanel" id="pictures-shown" aria-labelledby=${`pictures-${chosen}`}>${shown(chosen)}</div>
    <details class="other"><summary>${t('pictures.check')}</summary>${CHECKED.map((area) => check(area))}</details>
  </section>` : nothing}`
}

/**
 * Whether its page among Settings' Brains has anything to show: films made without asking, or one this device can run; and
 * its row there, which opens it then.
 */
export const paged = () => effective.value.settings.films || Boolean(viewed()), row = () => (paged() ? html`<section><ul class="list brain-rows"><li><button class="item" data-brain="pictures" @click=${() => { app.section.value = 'brains/pictures' }}>
  <span class="item-icon">${icons.image}</span><span class="item-text"><strong>${t('cap.pictures.name')}</strong></span>${icons.chevron}</button></li></ul></section>` : nothing)

/** Whether anything here can make a picture, or a film: once on, Settings › Brains is where a brain that makes one is added if not. @param {'picture' | 'film'} [kind] */
export const ready = async (kind = 'picture') => (await engines(kind, false)).length > 0 || (await looked, fit.value.some((maker) => (maker === 'fastwan') === (kind === 'film')))

/** What each picture or film made was asked to show, by its file, which never changes. @type {Map<string, Promise<string | null>>} */
const asked = new Map()
/**
 * The pictures or films Jean made in a project from a description, their text (the computer's have none), the latest of each name
 * first, as creations (D542). @param {'image' | 'video'} media @returns {(dir?: string) => Promise<import('../../ui/creations.js').Creation[]>}
 */
const made = (media) => async (dir = app.projectDir) => {
  const all = await versions(media, dir), text = (/** @type {string} */ uri) => asked.get(`${dir}/${uri}`) ?? asked.set(`${dir}/${uri}`, fileText(app.fs, dir, uri)).get(`${dir}/${uri}`)
  return Promise.all([...new Set(all.map(({ link }) => link.name))].map(async (name) => {
    const these = all.filter(({ link }) => link.name === name), { meta, link } = these[0]
    return { path: link.uri, name: words(name), changed: meta.createdAt, created: these[these.length - 1].meta.createdAt, pinned: meta.pinned === true, text: (await text(link.uri)) ?? '', link }
  }))
}
/** Every version of each, the latest first. @param {'image' | 'video'} media @param {string} dir */
const versions = async (media, dir) => (await library(dir, true)).filter(({ meta }) => meta.author === 'jean' && meta.pages && meta.mimeType.startsWith(`${media}/`))
/** A file's name as its card says it: without its extension, a name made from the description's words with spaces again. @param {string} name */
const words = (name) => ((base) => base.charAt(0).toLocaleUpperCase() + base.slice(1))(/\s/.test(name) ? name.replace(/\.\w+$/, '') : name.replace(/\.\w+$/, '').replaceAll('-', ' '))
/**
 * What the Creations page does to one, to each of its versions: pins it, renames it, its files keeping their extension, or
 * deletes it, which leaves a gap in the task that made it; and Another like this, asked for in the box. @param {'image' | 'video'} media
 */
const kept = (media) => {
  const each = async (/** @type {{ link: { name: string } }} */ item, /** @type {(meta: import('../../core/files.js').FileMeta, uri: string) => Promise<unknown>} */ work) => {
    for (const { meta, link } of (await versions(media, app.projectDir)).filter(({ link }) => link.name === item.link.name)) await work(meta, link.uri)
  }
  const place = (/** @type {string} */ uri, /** @type {string} */ end) => `${app.projectDir}/${uri.replace(/\.[^./]+$/, end)}`
  return { kept: made(media), like: () => {},
    pin: (/** @type {{ link: { name: string } }} */ item, /** @type {boolean} */ pinned) => each(item, (meta, uri) => remeta(place(uri, '.meta.json'), { ...meta, pinned: pinned || undefined })),
    rename: (/** @type {{ link: { name: string } }} */ item, /** @type {string} */ name) => each(item, (meta, uri) => remeta(place(uri, '.meta.json'), { ...meta, name: `${name}${/\.\w+$/.exec(meta.name)?.[0] ?? ''}` })),
    remove: (/** @type {{ link: { name: string } }} */ item) => each(item, (_meta, uri) => Promise.all([`${app.projectDir}/${uri}`, place(uri, '.md'), place(uri, '.meta.json')].map((path) => app.fs.remove(path)))) }
}
/** Dragged into a document, the picture itself, its file's place from the document's folder. @param {{ name: string, link: { uri: string } }} item */
const held = ({ name, link }) => `![${name.replace(/[[\]\\]/g, '\\$&')}](../${link.uri})`
/** A new picture or film asked for in the box (D542), and with nothing here to make it, Settings' Brains, where a brain that makes one is added. @param {'picture' | 'film'} kind */
const anew = (kind) => async () => { await (kind === 'film' ? ask('pictures.askFilm', 'pictures.exampleFilm') : ask('pictures.ask', 'pictures.example')); if (!(await ready(kind))) (await import('../../ui/dialogs.js')).openSettings('brains') }
/** A film's first frame, on its card among the creations. */
define('app-still', class extends Shown { render() { return this.url.value ? html`<video src=${`${this.url.value}#t=0.1`} muted preload="metadata"></video>` : nothing } })
/** What its card shows: the picture, or the film's first frame. @param {{ link: import('../../core/types.js').ResourceLink }} item */
const cover = ({ link }) => (link.mimeType?.startsWith('video/') ? html`<app-still uri=${link.uri}></app-still>` : html`<app-shared uri=${link.uri} type=${link.mimeType ?? ''}></app-shared>`)

register({
  id: 'pictures',
  tools: [pictureTool, filmTool],
  lines: [
    { name: 'picture', line: 'make or change a picture the user asks for' },
    { name: 'film', line: 'make a short film the user asks for, which costs more' },
  ],
  rules: ['Make the pictures and films the user asks for with picture and film, not by drawing them in code.'],
  slots: { creations: [{ id: 'pictures', at: 3, draw: () => icons.image, ...kept('image'), preview: cover, make: anew('picture'), held }, { id: 'films', at: 4, draw: () => FILM, ...kept('video'), preview: cover, make: anew('film') }], main: page,
    brains: { at: 1, draw: row }, pictures: { at: 1, draw: panel }, allowed: { at: 2, draw: () => (effective.value.settings.films ? [{ what: 'films', name: '', stop: () => updateSettings({ films: false }) }] : []) } },
})
