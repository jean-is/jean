// SPDX-License-Identifier: MIT
// The bubble over a selection in a document (D485), as in Notion: bold, italic, strikethrough and a link for the text
// selected, then Ask, which takes the keyboard to the box, where what is selected shows as what Jean will hear. It shows once the selection is made (the mouse let go, Shift+arrows, a phone's handles),
// above it, or below it on a touch screen, where the system's own menu sits above. From the keyboard,
// Alt+F10 (the editors' convention) or Tab reaches it, next after the document in the order of focus, the arrows move along it in the
// direction the page reads, and Escape or Shift+Tab gives the document its focus and selection back; Escape in the document hides it.
// ⌘K opens its link box. It is a toolbar whose buttons say whether they are on: on when
// all the selected text has the mark, which a press then takes off; otherwise a press puts it on all.
// With nothing selected and the caret put in a link, it shows that link: its address, which opens it, then what changes it and
// what removes it. Typing puts it away until the caret is put somewhere again.
import { Plugin, PluginKey, TextSelection } from '#prosemirror'
import { el, icon, float, pop, SPEECH } from '../../ui/dom.js'

/** @typedef {import('prosemirror-state').EditorState} EditorState */
/** @typedef {import('prosemirror-view').EditorView} EditorView */
/** @typedef {import('prosemirror-model').MarkType} MarkType */
/** A mark the bubble puts on and takes off. @typedef {{ key: string, glyph: string, type: MarkType, keys: string }} Format */

export const bubbleKey = /** @type {PluginKey<{ dismissed: boolean }>} */ (new PluginKey('bubble'))

/** Text selected, outside what takes no marks (code, the title), that the bubble acts on. @param {EditorState} state */
function selectedText(state) {
  const { selection } = state
  if (selection.empty || !(selection instanceof TextSelection) || selection.$from.parent.type.spec.marks === '') return false
  return /\S/.test(state.doc.textBetween(selection.from, selection.to, ' ', ' '))
}

/** How much of the selected text has the mark: 'all', 'some' or 'none'. @param {EditorState} state @param {MarkType} type */
function coverage(state, type) {
  let all = true, some = false
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
    if (node.isText) type.isInSet(node.marks) ? (some = true) : (all = false)
    return !node.isText
  })
  return some && all ? 'all' : some ? 'some' : 'none'
}

/** The link the caret is in or at an end of, with nothing selected: its address, and where it starts and ends. @param {EditorState} state @param {MarkType} link */
export function linkAt(state, link) {
  const { $from, empty } = state.selection, base = $from.start()
  let run = /** @type {{ href: string, from: number, to: number } | null} */ (null), found = run
  if (empty && $from.depth) $from.parent.forEach((child, offset) => {
    const href = link.isInSet(child.marks)?.attrs.href, to = base + offset + child.nodeSize
    run = href ? { href, from: run && run.href === href ? run.from : base + offset, to } : null
    if (run && run.from <= $from.pos && $from.pos <= to) found = run
  })
  return found
}

/**
 * @param {{ formats: Format[], link: MarkType, href: (typed: string) => string | null, label: (key: string) => string, mac: boolean, tabbable: (state: EditorState) => boolean, wrong: (said: string) => void, ask: () => void }} options
 * `href` makes a typed address a link's (null when it can't be one), and `wrong` says when it can't; `tabbable` says where Tab may go to the bubble rather than indent; `ask` asks the assistant about what is selected.
 */
export function bubble({ formats, link, href, label, mac, tabbable, wrong, ask }) {
  /** What the view gives the keys: whether the bubble shows, and how to go into it. */
  const ui = { shown: false, enter: () => {}, linkBox: () => {} }

  return new Plugin({
    key: bubbleKey,
    state: {
      init: () => ({ dismissed: false }),
      apply(tr, value) {
        const meta = tr.getMeta(bubbleKey)
        if (meta) return { dismissed: Boolean(meta.dismiss) }
        return tr.selectionSet || tr.docChanged ? { dismissed: tr.docChanged && tr.selection.empty } : value
      },
    },
    props: {
      handleKeyDown(view, event) {
        if (event.isComposing) return false
        const mod = mac ? event.metaKey : event.ctrlKey
        if (event.altKey && event.key === 'F10' && ui.shown) return ui.enter(), true
        if (event.key === 'Tab' && !event.shiftKey && !mod && !event.altKey && ui.shown && tabbable(view.state)) return ui.enter(), true
        if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k' && (selectedText(view.state) || linkAt(view.state, link))) return view.dispatch(view.state.tr.setMeta(bubbleKey, { dismiss: false })), ui.linkBox(), true
        return event.key === 'Escape' && ui.shown && (view.dispatch(view.state.tr.setMeta(bubbleKey, { dismiss: true })), true)
      },
    },
    view(editor) {
      const tools = formats.map((format) => {
        const button = /** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: `bubble-tool bubble-${format.key}`, 'aria-keyshortcuts': `${mac ? 'Meta' : 'Control'}+${format.keys}` }, el('span', { 'aria-hidden': 'true' }, format.glyph)))
        button.addEventListener('click', () => {
          const { from, to } = editor.state.selection
          editor.dispatch(coverage(editor.state, format.type) === 'all' ? editor.state.tr.removeMark(from, to, format.type) : editor.state.tr.addMark(from, to, format.type.create()))
        })
        return { format, button }
      })
      const linkButton = /** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: 'bubble-tool bubble-link', 'aria-keyshortcuts': `${mac ? 'Meta' : 'Control'}+K` }, icon('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2')))
      const asking = Object.assign(/** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: 'bubble-tool bubble-ask' }, icon(SPEECH))), { onclick: ask })
      // A link's own: its address, which opens it, before the button that changes it, and the one that removes it after.
      const opens = /** @type {HTMLAnchorElement} */ (el('a', { class: 'bubble-open', dir: 'ltr', target: '_blank', rel: 'noopener noreferrer' }))
      const drop = Object.assign(/** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: 'bubble-tool bubble-drop' }, el('span', { 'aria-hidden': 'true' }, '⌫'))), { onclick: () => relink(null) })
      const every = [...tools.map(({ button }) => button), opens, linkButton, drop, asking]
      /** Those that show: a selection's, or a link's. */
      let buttons = every
      const address = /** @type {HTMLInputElement} */ (el('input', { type: 'url', class: 'bubble-address', dir: 'ltr', autocomplete: 'off', spellcheck: 'false' }))
      const apply = /** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: 'bubble-apply' }, el('span', { 'aria-hidden': 'true' }, '↵')))
      const unlink = /** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: 'bubble-unlink' }, el('span', { 'aria-hidden': 'true' }, '⌫')))
      const box = el('div', { class: 'bubble-box', hidden: '' }, address, apply, unlink)
      const bar = el('div', { role: 'toolbar', class: 'bubble', hidden: '', popover: 'manual', 'aria-keyshortcuts': 'Alt+F10' }, el('ul', {}, ...every.map((button) => el('li', {}, button))), box)
      document.body.append(bar)

      // A press on the bubble leaves the focus and the selection in the document: on mousedown, which a
      // tap makes too, as WebKit makes no click at all from a tap whose pointerdown was cancelled.
      bar.addEventListener('mousedown', (event) => { if (event.target !== address) event.preventDefault() })

      let pointer = false
      /** Where the arrows are along the bubble: one stop in the order of focus, as a toolbar has. */
      let roving = 0
      const focusAt = (/** @type {number} */ i) => {
        roving = (i + buttons.length) % buttons.length
        buttons.forEach((button, k) => { button.tabIndex = k === roving ? 0 : -1 })
        buttons[roving].focus()
      }
      ui.enter = () => focusAt(roving)

      const linking = () => !box.hidden
      /** What it acts on: the link the caret is in, else what is selected. */
      const span = () => linkAt(editor.state, link) ?? editor.state.selection
      const closeBox = (/** @type {boolean} */ back) => {
        box.hidden = true
        bar.classList.remove('linking')
        address.removeAttribute('aria-invalid')
        if (back) linkButton.focus()
      }
      ui.linkBox = () => {
        const { from, to } = span()
        let current = ''
        editor.state.doc.nodesBetween(from, to, (node) => { current ||= link.isInSet(node.marks)?.attrs.href ?? ''; return !current })
        ;[address.value, unlink.hidden, box.hidden] = [current, !current, false]
        bar.classList.add('linking')
        draw()
        address.focus(), address.select()
      }
      /** The selected text's link, to this address or none, and the keyboard back in the document. @param {string | null} target */
      const relink = (target) => {
        const { from, to } = span()
        const tr = editor.state.tr.removeMark(from, to, link)
        editor.dispatch(target ? tr.addMark(from, to, link.create({ href: target })) : tr)
        closeBox(false)
        editor.focus()
      }
      const setLink = () => (href(address.value) ? relink(href(address.value)) : (address.setAttribute('aria-invalid', 'true'), wrong(label('badLink'))))
      linkButton.addEventListener('click', () => (linking() ? closeBox(true) : ui.linkBox()))
      apply.addEventListener('click', setLink)
      unlink.addEventListener('click', () => relink(null))

      bar.addEventListener('keydown', (event) => {
        if (event.isComposing) return
        // Shift+Tab from its first stop goes back to the document that opened it.
        if (event.key === 'Tab' && event.shiftKey && (event.target === address || !box.contains(/** @type {Node} */ (event.target)))) return event.preventDefault(), editor.focus()
        if (event.target === address) {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          event.preventDefault()
          return event.key === 'Enter' ? setLink() : closeBox(true)
        }
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
        if (step !== undefined) focusAt(roving + (getComputedStyle(bar).direction === 'rtl' ? -step : step))
        else if (event.key === 'Home' || event.key === 'End') focusAt(event.key === 'Home' ? 0 : buttons.length - 1)
        else if (event.key === 'Escape') linking() ? closeBox(true) : editor.focus()
        else {
          const mod = mac ? event.metaKey : event.ctrlKey
          const format = mod && tools.find(({ format: f }) => f.keys.toLowerCase() === `${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`)
          if (!format) return
          format.button.click()
        }
        event.preventDefault()
      })

      const place = () => {
        const { from, to } = span(), [a, b] = [editor.coordsAtPos(from), editor.coordsAtPos(to)]
        const [left, right] = a.top === b.top ? [a.left, b.right] : [Math.min(a.left, b.left), Math.max(a.right, b.right)]
        // On a touch screen, below the selection: the system's menu takes the space above it. A link's, below it too, off the line being read.
        const touch = matchMedia('(pointer: coarse)').matches
        float(bar, { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), left, right }, { over: !touch && buttons[0] !== opens, centred: true, gap: touch ? 16 : 8 })
      }

      const draw = () => {
        const state = editor.state, at = linkAt(state, link)
        const focused = editor.hasFocus() || bar.contains(document.activeElement)
        const show = Boolean(at || selectedText(state)) && !pointer && focused && !bubbleKey.getState(state)?.dismissed
        ui.shown = show
        if (!show) return void (bar.hidden || (pop(bar, editor.dom, false), closeBox(false)))
        bar.setAttribute('aria-label', label(at ? 'link' : 'format'))
        for (const one of every) /** @type {HTMLElement} */ (one.parentElement).hidden = at ? ![opens, linkButton, drop].includes(one) : one === opens || one === drop
        buttons = every.filter((one) => !one.parentElement?.hidden)
        if (at) opens.textContent = at.href.replace(/^(https?:\/\/|mailto:)/i, ''), /^(https?|mailto):/i.test(at.href) ? (opens.href = at.href) : opens.removeAttribute('href')
        for (const { format, button } of tools) {
          button.setAttribute('aria-label', label(format.key))
          button.setAttribute('aria-pressed', String(coverage(state, format.type) === 'all'))
        }
        linkButton.setAttribute('aria-label', label('link')), asking.setAttribute('aria-label', label('ask')), drop.setAttribute('aria-label', label('removeLink'))
        linkButton.setAttribute('aria-pressed', String(Boolean(at) || coverage(state, link) !== 'none'))
        address.title = address.placeholder = label('linkAddress')
        apply.setAttribute('aria-label', label('applyLink'))
        unlink.setAttribute('aria-label', label('removeLink'))
        buttons.forEach((button, k) => { button.tabIndex = k === roving % buttons.length ? 0 : -1 })
        pop(bar, editor.dom, true)
        place()
      }

      // While the mouse drags a selection, nothing shows: the bubble comes when it is let go.
      const down = () => { pointer = true; draw() }
      const up = () => { if (pointer) { pointer = false; draw() } }
      const later = () => setTimeout(draw, 0)
      const replace = () => { if (!bar.hidden) place() }
      const off = new AbortController()
      const on = { signal: off.signal }
      editor.dom.addEventListener('mousedown', down, on)
      document.addEventListener('mouseup', up, on)
      for (const kind of ['focusin', 'focusout']) document.addEventListener(kind, later, on)
      addEventListener('scroll', replace, { ...on, capture: true })
      addEventListener('resize', replace, on)
      draw()
      return { update: draw, destroy: () => (off.abort(), bar.remove()) }
    },
  })
}
