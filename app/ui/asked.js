// SPDX-License-Identifier: MIT
// A language's own address on jean.is (D397), left for Jean's folder: from the page under it, or to sign in to a service.
import { effective, updateSettings, LOCALES } from './state.js'
import { locale, pickLocale } from '../core/i18n.js'

/** Its language is kept, when none was chosen and the browser's would be another. */
export async function keepAskedLocale() {
  const asked = document.querySelector('meta[name="app-language"]')?.getAttribute('content')
  if (asked && !location.pathname.endsWith('/') && !effective.value.settings.locale && locale.value === asked && pickLocale(LOCALES, navigator.languages) !== asked) await updateSettings({ locale: asked })
}
