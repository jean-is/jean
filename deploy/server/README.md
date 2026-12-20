# Jean's services on a server of their own

jean.is's own files are on Bunny CDN ([bunny/](../bunny/README.md)). What can't be static files runs on one server in the EU that runs nothing else, from the two files here:

| Name | Service | Keeps |
|---|---|---|
| `gateway.jean.is` | [The gateway](../../gateway/), for the services a browser can't reach (D191) | Nothing |
| `hst.ing` | [The share host](../../host/) (D361), and where sites are published (D720) | Sealed copies it can't read, and each site name's token hash and files' hashes, in `share-data/`; sites' files are in Bunny's storage ([bunny/](../bunny/README.md#published-sites)) |
| `relay.jean.is` | [The relay](../../relay/), where a person's devices and the people they send to meet (D45 · D226) | Sealed messages it can't read, 7 days at most, once turned on each person's sealed store (D721), and the sealed records of each change, in `relay-data/` |
| `keys.jean.is` | [The request service](../../requests/), where the page for a key sends | Each request, in `requests-data/` |
| `gateway.jean.is/inference/` | [Jean's inference gateway](../../inference/), Jean Cloud's (D784): free AI's and credits' requests passed to Vertex AI as the project's service account, Stancer's events | In `inference-data/`: welcome credits spent within a month, by their secret's hash; for those who bought credits, each member by their secret's hash, the credits left and what each spent, the payments under way at Stancer and the invoices, with a business's name, VAT number and address if it gave them; never a request, an answer, a person's name or an email. Today's free AI stays in memory |
| An organisation's own address | Its hosted copy (D456, [deploy/](../README.md#hosted-copies)) | Jean's files and its `policy.json`, in `hosted/` |

[`compose.yaml`](compose.yaml) runs each in its container behind Caddy, which holds ports 80 and 443, gets every name's certificate from Let's Encrypt and sends plain HTTP on to HTTPS ([`Caddyfile`](Caddyfile)). Nothing is logged: Caddy discards its own messages and writes no access log, and Docker keeps no container's output.

## Set it up, once

A server in the EU with Docker and its Compose plugin, ports 22, 80 and 443 open and no others. In `/srv/jean`, as root:

1. This folder's two files.
2. The code, from the commit jean.is was built from (CI sends it at every deploy afterwards), run on the computer that holds the repository:

```bash
npm run host
```

```bash
git archive HEAD gateway requests relay | ssh <server> 'mkdir -p /srv/jean/code && tar -x -C /srv/jean/code'
```

```bash
rsync -r dist/host/ <server>:/srv/jean/code/host/
```

   `dist/host/` holds the share host and the viewer it names, and its `package.json` has Node read the folder as modules; `code/` needs one too: `{"type":"module"}`.

3. The services' settings, each readable by root alone (`chmod 600`):
   - `gateway.env`: `GATEWAY_CONFIG=` its configuration on one line, `{"origins":["https://jean.is"]}` and the sign-in apps' `clients`.
   - `share.env`: `HOST_CONFIG=` the share host's, with the public half of the key that seals its records, `"shares":"https://hst.ing/s/"`, `"sites":{"address":"https://{name}.hst.ing/","bunny":{"storage":"https://storage.bunnycdn.com/<zone>/","api":"https://api.bunny.net/"}}` and an `alert` address for reports; then `BUNNY_STORAGE_KEY=` the sites' storage zone's password and `BUNNY_API_KEY=` the account's key, which purges.
   - `requests.env`: `REQUESTS_CONFIG=` the request service's, with `"site":"https://jean.is/"`, the address its answers send people back to, and the mail server.
   - `relay.env`: `RELAY_CONFIG=` the relay's: its `origins`, `https://jean.is`, the desktop app's `http://127.0.0.1:24601` and every hosted copy whose policy names this relay, and the public half of the key that seals its records (`node host/serve.js keys` makes a pair). Without `stores` it keeps no person's store: see [Turning the store on](#turning-the-store-on).
4. The folders the services write, owned by uid 1000: `share-data/`, `requests-data/` and `relay-data/`. `hosted/tenants/` holds an empty `Caddyfile` until the first hosted copy.
5. Check the configuration, then start:

```bash
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile
```

```bash
docker compose up -d
```

6. DNS, not proxied: `gateway.jean.is`, `keys.jean.is`, `relay.jean.is`, `hst.ing` and `www.hst.ing`, and the name hosted copies' CNAME records point at, as A and AAAA records for the server. Every other name of hst.ing, `*.hst.ing`, goes to Bunny's pull zone for published sites.

## Jean's inference gateway

It runs once these are in place, on top of the setup above (D784):

1. At Google Cloud, in the project: billing and the Vertex AI API turned on; a service account allowed Vertex AI (`roles/aiplatform.user`), and its key; the project's caching off (its `cacheConfig` with `disableCache`, in every region), and, for Gemini's abuse logging, a Google Cloud Master Agreement, which alone exempts the project (Gemini 4 Carbon is logged up to 30 days on every request under the online terms); a budget on the billing account, alerting, as a last guard; and for Claude, Haiku 5.5 and Sonnet 5.5 enabled in Model Garden and their quota asked of Google, on `global` and `eu`, of which a new project has none.
2. At Stancer, for credits: the account validated and its live secret key (`sprod_…`); then the webhook, made with Stancer's API, `curl -u sprod_…: -H 'content-type: application/json' -d '{"url":"https://gateway.jean.is/inference/webhook"}' https://api.stancer.com/v2/webhooks/`, whose answer's `secret` signs Stancer's events: keep it. Nothing else is set at Stancer: the gateway makes each payment for the amount chosen in Jean, by card, and the invoices itself.
3. `inference.env`, root's alone: `INFERENCE_CONFIG={"origins":["https://jean.is"],"models":["google/gemini-3.5-flash-lite","google/gemini-3.8-flash","google/gemini-4-carbon"],"free":{"models":["google/gemini-3.8-flash"],"day":0.05,"address":0.5,"everyone":20,"secrets":5,"gift":100},"credit":0.0067,"google":{"account":{"type":"service_account","client_email":"…","private_key":"…","token_uri":"https://oauth2.googleapis.com/token",…},"world":{"api":"https://aiplatform.googleapis.com/v1/projects/<project>/locations/global","models":{"google/gemini-3.5-flash-lite":{"input":0.3,"output":2.5,"window":1048576},"google/gemini-3.8-flash":{"input":0.75,"output":3.75,"window":1048576},"google/gemini-4-carbon":{"input":4,"output":20,"window":1048576}}},"europe":{"api":"https://aiplatform.eu.rep.googleapis.com/v1/projects/<project>/locations/eu","models":{"google/gemini-3.5-flash-lite":{"input":0.33,"output":2.75,"window":1048576},"google/gemini-3.8-flash":{"input":0.825,"output":4.125,"window":1048576},"google/gemini-4-carbon":{"input":4.4,"output":22,"window":1048576}}}},"stancer":{"key":"sprod_…","webhook":"…","seller":{"name":"Warehouse SAS","lines":["SAS au capital de 1 000 €","66 avenue des Champs-Élysées, 75008 Paris, France","RCS Paris 949 551 618 · SIRET 949 551 618 00018"],"vat":"FR…"},"item":"Jean Cloud, {credits} crédits","prefix":"JC-"}}`, where `everyone` is what the free AI may cost a day in all, in US dollars, welcome credits included, `gift` the welcome credits a secret has once past its day, and `credit` the US dollars of AI a credit buys at the prices below, a hundred being sold for €1; `google` the service account's key, as Google gives it, and where Vertex AI answers, each with the project's address there and each version's US dollars a million tokens read and written there, as Google's price list has them and its OpenAI-compatible address names Gemini's: `world`, its global endpoint, and `europe`, its European multi-region, at Google's global prices and 10%, which answers devices in Europe (without it, none). Gemini 3.8 Flash is the everyday and free version; Claude's, as Vertex names them (`claude-haiku-5-5`), only once Google raises the project's quota for them from none. `stancer` holds Stancer's secret key and the webhook's secret; `seller`, Warehouse SAS as each invoice names it, its VAT number checked on the EU's VIES first, and `rate` beside them if its prices include VAT at another rate than 20% (`0.2`); `item`, the invoice's line, `{credits}` the credits bought; and `prefix`, what the invoices' numbers start with (`JC-000001`), never changed once one is made, as they follow each other; without `stancer`, free AI alone. And `inference-data/`, owned by uid 1000.
4. This folder's `compose.yaml`, `Caddyfile` and `update.sh` (as `/srv/jean/update`), then `docker compose up -d inference` and `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`, which sends `/inference/` on gateway.jean.is to it without a break.
5. On GitHub, the environment `jean.is`'s variable `INFERENCE` set to `1`, so CI sends `inference/` with the rest, and `"urls":{"inference":"https://gateway.jean.is/inference/"}` in its `POLICY`, which has Jean offer it; then `PLUS.open` in `site/pricing/page.js`.

## Keep it current

CI does it at every push to main, right after deploying jean.is (D659): it sends the commit's gateway, key service, share host and relay to [`update.sh`](update.sh), installed as `/srv/jean/update` (root's, mode 755), through a key that may run nothing else. The script refuses a tar that holds anything but those files, recreates the four services, checks that each answers, and puts the previous code back if one doesn't. Once, on the server, the key's public half goes in `~ubuntu/.ssh/authorized_keys` behind its restrictions:

```text
command="sudo -n /srv/jean/update",restrict ssh-ed25519 AAAA… jean CI deploy
```

Its private half is the environment `jean.is`'s secret `SERVER_KEY` on GitHub, beside `SERVER` (`ubuntu@<address>`) and `SERVER_HOST_KEYS` (the server's lines from a `known_hosts` that has checked it). By hand, the same tar does the same over any SSH connection: `tar -C <folder> -cf - gateway host requests relay | ssh <server> sudo /srv/jean/update`.

The settings in the `.env` files are read only as a container starts, so after changing one, recreate its service:

```bash
docker compose up -d --force-recreate gateway share requests relay
```

Hosted copies' releases come from `DEPLOY_TO=<server>:/srv/jean/hosted POLICY='{}' npm run deploy`, and their sites from `npm run tenant` ([deploy/](../README.md#hosted-copies)).

## Adding the relay to a server that runs the others

`update.sh` refuses a tar that doesn't hold exactly what it expects, so the server changes before CI sends `relay/`:

1. DNS for `relay.jean.is`, then `relay.env` and `relay-data/` as above.
2. This folder's `compose.yaml`, `Caddyfile` and `update.sh` (as `/srv/jean/update`, root's, mode 755) in place of the old ones. Check the configuration as above, then `docker compose up -d caddy gateway share requests`, and `docker compose restart caddy` if Caddy wasn't recreated: a running Caddy keeps the file it started with, so without the restart `relay.jean.is` gets no route and no certificate, and nothing says so. The relay itself waits for the deploy: its code imports `host/`'s, which only the deploy brings at the same commit, and started beside an older `host/` it stops at once, with nothing logged.
3. Only then the deploy whose CI sends the relay (a push, or the failed deploy job run again): until the server has the new script, a deploy that sends `relay/` fails, and one that doesn't fails once it has. `update.sh` starts the relay with the other three and checks that it answers.

## Turning the store on

The relay keeps people's stores (D721, up to 1 GB each) only once `relay.env` says so, and jean.is's policy names the relay only after that. In this order:

1. `relay-data/` on a disk of its own (a block volume mounted at `/srv/jean/relay-data`, owned by uid 1000), so that stores never fill the disk the other services share.
2. The privacy policy and the terms, in English and French at least, naming the store: what it keeps (sealed files it can't read, 1 GB, gone after 6 months unused) and the records.
3. In `relay.env`, beside `origins` and `recordKey`: `"limits":{"free":<bytes>}`, the floor under which no message is taken, and `"stores":{"free":<bytes>}`, a higher one under which no store takes more, both for that disk; `"stores":{}` takes every default.
4. `docker compose up -d --force-recreate relay`; `GET https://relay.jean.is/` then shows `store`.
5. Only then jean.is's `POLICY` names `urls.relay`, in a deploy whose e2e passes.

## Turning journals on

The relay keeps journals, what people work on together (D733), only once `relay.env` says so. In this order:

1. The privacy policy, the terms and *Where your files go*, in English and French at least, naming them: changes sealed on people's devices, which the relay can't read, kept 7 days after the last; a tombstone of the tokens' hashes, 90 days; the records.
2. In `relay.env`, `"journals":{}`, which takes every default (`JOURNAL` in `relay/journal.js`).
3. `docker compose up -d --force-recreate relay`; `GET https://relay.jean.is/` then shows `journals`.

`update.sh` takes the code without `relay/journal.js`, without it and `relay/colleagues.js`, or without those and `relay/store.js`, so that a job from before them, run again, still deploys. A module the services gain goes into its `expected` and into CI's `git archive` together (`test/deploy.test.js`), and the server's `/srv/jean/update` is replaced before the push that sends it, since CI can't change it.

## Moving from another server

Copy `share-data/`, `requests-data/` and `relay-data/` as they are, owner and all, before the DNS records change: a share whose copy stays behind can no longer be opened, and its link breaks.

## Adding published sites to a server that runs the others

The share host's code gains `host/sites.js`, which `update.sh` refuses until it expects it, so the server changes before CI sends it (D720):

1. This folder's `update.sh` as `/srv/jean/update` (root's, mode 755). Until it is there, the first push to main that holds `host/sites.js` deploys jean.is but fails at Jean's server, which keeps its code.
2. `share.env` as above, with `shares`, `sites`, `alert` and the two Bunny keys, then `docker compose up -d --force-recreate share`.
3. DNS: `*.hst.ing` for Bunny's pull zone ([bunny/](../bunny/README.md#published-sites)).
4. jean.is's `POLICY` naming `"urls":{"share":"https://hst.ing/s/"}`, so new links are made there; a link made before, at the root, goes on to it.
