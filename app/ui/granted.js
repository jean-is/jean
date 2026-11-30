// SPDX-License-Identifier: MIT
// Allow for this task (D710): per task, by kind and scope (a folder, a site, a service), how often an approval was allowed
// once, or that it holds for the rest of the task, until the page reloads. Offered from the second card of a kind, never on
// a guard's card (D295) nor in a child's profile, but for the site an address goes to once the task read something from
// elsewhere (D673). Loaded with the first approval card.
import { app } from './state.js'

/** @type {Map<string, Map<string, number | true>>} */
const granted = new Map()

/**
 * Where a card stands for its task: whether it is let through unasked, whether For this task is offered, and what keeps the answer.
 * @param {import('../core/types.js').ToolCallInfo} toolCall @param {string} conversation @param {string} scope
 */
export function standing(toolCall, conversation, scope) {
  const keyOf = (/** @type {import('../core/types.js').ToolCallInfo} */ call) => `${call.kind}|${scope}:${call._meta?.[scope] ?? ''}|${call._meta?.origin ?? ''}`
  const [mine, key] = [granted.get(conversation) ?? new Map(), keyOf(toolCall)]
  // A guard keeps asking, but the content guard's card for an address holds for its site.
  const holds = scope !== 'guard' || (toolCall._meta?.guard === 'elsewhere' && Boolean(toolCall._meta?.origin))
  return {
    through: holds && mine.get(key) === true,
    offered: holds && !app.policy.child && Boolean(mine.get(key)),
    /** @param {string} answer */
    keep(answer) {
      if (answer === 'allow_task' || answer === 'allow_once') granted.set(conversation, mine.set(key, answer === 'allow_task' || Number(mine.get(key) ?? 0) + 1))
      if (answer === 'allow_task') for (const other of app.decisions.value) if ('toolCall' in other && other.conversation === conversation && keyOf(other.toolCall) === key) other.resolve('allow_once')
    },
  }
}
