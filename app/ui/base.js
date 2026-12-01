// SPDX-License-Identifier: MIT
// A custom element (light DOM) that re-renders whenever a signal it reads changes.
import { render, nothing } from 'lit-html'
import { effect } from '@preact/signals-core'

export class Element extends HTMLElement {
  /** @type {(() => void) | undefined} */
  #dispose

  connectedCallback() {
    // What a template gave it before it was defined goes through its own setter now.
    for (const [name, value] of Object.entries(this)) if (name in Object.getPrototypeOf(this) && !(name in HTMLElement.prototype)) delete (/** @type {any} */ (this))[name], (/** @type {any} */ (this))[name] = value
    this.#dispose = effect(() => {
      render(this.render(), this)
      this.updated()
    })
  }

  disconnectedCallback() {
    this.#dispose?.()
    this.#dispose = undefined
  }

  /** @returns {unknown} */
  render() {
    return nothing
  }

  /** Called after each render. */
  updated() {}
}

/** @param {string} name @param {CustomElementConstructor} constructor */
export function define(name, constructor) {
  if (!customElements.get(name)) customElements.define(name, constructor)
}
