// SPDX-License-Identifier: MIT
// Runs Jean's inference gateway (inference.js, D784) on Node 22 or later, with nothing to install:
//   INFERENCE_CONFIG='{"origins":["https://jean.is"],"models":["google/gemini-3.8-flash"],"free":{"models":["google/gemini-3.8-flash"]},
//     "google":{"account":{…a service account's key…},"world":{"api":"https://aiplatform.googleapis.com/v1/projects/<project>/locations/global",
//     "models":{"google/gemini-3.8-flash":{"input":0.75,"output":3.75}}}}}' node inference/serve.js
// with "europe" beside "world" for Europe alone, at Vertex's eu multi-region, and
// "stripe":{"key":"sk_live_…","webhook":"whsec_…","price":"price_…"} for credits bought, a hundred to a unit of its price. PORT (8792 by default)
// and HOST (127.0.0.1; 0.0.0.0 to answer other machines) say where it listens, INFERENCE_DIR (./kept by default) where it
// keeps state.json, and INFERENCE_PROXIED=1 takes the address from the proxy in front. Stripe's endpoint is
// <gateway>/webhook, sent checkout.session.completed and checkout.session.async_payment_succeeded. It writes what credits
// were spent within ten seconds, and as it exits; each hour it forgets checkouts never paid and welcome credits unspent for a
// month, and ends credits past their year.
import { writeFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { listener, stopping } from '../host/serve.js'
import { inference } from './inference.js'

/** The state kept in a folder, written whole to a file beside it, then put in its place, so a stop never halves it. @param {string} dir */
export async function folder(dir) {
  await mkdir(dir, { recursive: true })
  const file = join(dir, 'state.json')
  /** @type {import('./inference.js').State} */
  const state = JSON.parse(await readFile(file, 'utf8').catch(() => '{"format":1,"accounts":{},"gifts":{}}'))
  const save = async () => {
    await writeFile(`${file}.new`, JSON.stringify(state))
    await rename(`${file}.new`, file)
  }
  // On the way out, what credits were spent since the last write, at once: the server's stop doesn't wait for a write.
  process.once('exit', () => writeFileSync(file, JSON.stringify(state)))
  return { state, save }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const PORT = Number(process.env.PORT) || 8792
  const HOST = process.env.HOST ?? '127.0.0.1'
  const dir = process.env.INFERENCE_DIR ?? 'kept'
  /** @type {import('./inference.js').Config} */
  const config = JSON.parse(process.env.INFERENCE_CONFIG ?? '{}')
  if (!config.google?.account?.private_key || !config.google.world?.api || !config.origins?.length || !config.models) throw new Error('inference: INFERENCE_CONFIG needs origins, models, google.account and google.world, and free or stripe')
  if (config.stripe && !(config.stripe.key && config.stripe.webhook && config.stripe.price)) throw new Error('inference: stripe needs key, webhook and price')
  const handle = inference(config, await folder(dir))
  setInterval(() => handle.sweep().catch((error) => console.error('The sweep failed:', error)), 3_600_000).unref()
  stopping(createServer(listener(/** @type {any} */ (handle), process.env.INFERENCE_PROXIED === '1'))).listen(PORT, HOST, () => console.log(`Inference gateway on http://${HOST}:${PORT}/, keeping its state in ${dir}`))
}
