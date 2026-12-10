# RESQ SWARM

**Every Second. Every Resource. Every Life.**

**Chosen challenge vertical:** Emergency response and supply-chain logistics.

**Target user persona:** A district emergency operations logistics coordinator responsible for prioritizing relief requests, allocating limited stock and vehicles, approving dispatches and recording delivery outcomes during a flood response.

**Approach:** RESQ SWARM is a browser-based simulator for a fictional flood around Vijayawada, Andhra Pradesh. Seven specialized agents support a deterministic, auditable dispatch engine. Gemini structures incident reports, interprets Copilot questions and writes advisory briefings. The coordinator reviews supply and hazard drafts. The dispatch engine enforces stock, capacity, routing and approval constraints.

[Open the deployed demo](https://resq-warrior.vercel.app/)

Verified production recovery point: commit `38df3284bb90583fc3870016f5998a28f040bedf`. The upgrade verification table records pre-deployment checks and identifies evidence from the earlier release.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
npm run lint
npm test
npm run test:coverage
npm run check
npm run build
npm start
```

On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`. After building, `npm start` serves the complete app and its API at http://localhost:8080. For frontend development, run `npm start` alongside Vite to enable its API proxy.

## Operator workflow

1. Open **Command Centre** to inspect the road network, active assignments, supply availability and agent activity.
2. Open **Simulation Lab** and apply the **Budameru flood** preset. The rainfall threshold closes the crossing, and Routing records the alternative path and estimated time. Reopen it by lowering rainfall.
3. Use **Fleet Management** to take a vehicle out of service or **Warehouses** to reconcile stock. Read the resulting assignment, hold or intervention reason in **Swarm Intelligence** and **Relief Requests**.
4. In **Relief Requests**, use **Emergency request intake** to extract an incident report with Gemini or enter it manually. Confirm reviewed supply lines as one atomic batch. A reported transport hazard has a separate review. Check the suggested simulation roads, choose a segment and confirm the simulated closure, or dismiss the report. Both outcomes are audited. The intake never establishes real road status.
5. In **Mission Control**, review **Contingency options** for shortages, blocked corridors and vehicle recovery. Advance the simulation one road segment at a time. A mission reaching its destination can be confirmed with a receipt reference. Audit records the receipt and delivered metrics update.
6. Turn on **Require dispatch approval** before submitting new demand. New assignments wait for approval. **Emergency stop** pauses new assignments and vehicle movement. Mission Control can return a pre-pickup assignment to the queue.
7. Use **Intelligence & Audit** for the Copilot, aggregate briefing, mission replay and audit export. Ask about the queue, a mission ID or vehicle, supplies, a forecast, or what would happen if a named road closed. Closure previews leave the simulation unchanged. Reset the scenario in **Simulation Lab** to repeat the demo.

## Architecture and algorithms

- `src/model.ts` holds strict domain types and the discriminated operator event union. `src/orchestrator.ts` stages each event on a cloned snapshot and commits once through the Zustand adapter.
- `src/agents/` holds the seven independent planning and verification modules. Agent decisions pass through typed results and shared domain state. Structured audit entries record their actual outputs.
- Demand ranks by urgency and affected population. Inventory subtracts outstanding reservations. Fleet excludes broken, busy and undersized vehicles. Dispatch explores feasible vehicle–hub pairs with shared stock and unique vehicles. It retains ranked request coverage first, then breaks ties by total ETA, summed scenario completion estimates and capacity. Existing open reservations remain committed under the existing release and recovery rules.
- The search looks ahead at the first 12 requests and visits at most 4,096 states, then assigns the remaining queue greedily. The fallback starts from a feasible greedy plan, so the searched portion never loses ranked coverage or worsens its tie-break objectives. The planner can choose a slower route for one request to preserve another assignment. The search does not guarantee a global optimum. Completion estimates assume independent per-segment factors of 99.5% on ordinary roads, 96% on flood-prone links, and an additional 99% multiplier per segment when the applied regional weather factor exceeds 1. Estimates are scenario heuristics without field calibration.
- Routing uses Dijkstra's algorithm over an undirected weighted graph. The planner builds adjacency lists once per replan and reuses each origin's shortest-path tree for all candidate destinations. Weather identifies threshold-exposed roads and applies a travel-time factor. Safety excludes operator-closed and flooded roads from choices. The algorithm evaluates both the deadhead leg to the pickup hub and the delivery leg.
- An uncollected assignment can be released and recalculated. Loaded inventory is debited once. If a vehicle breaks down while loaded, cargo transfers only when an eligible replacement is already at its location. Otherwise the mission holds until recovery or repair. An arrived vehicle retains its cargo and assignment until receipt confirmation.
- The local storage adapter uses versioned snapshots and validates the stored topology, references, assignments and audit before restoring. It retains the latest 400 events and preserves their sequence numbers. Older snapshots retain their original request and mission data. Replay covers the retained events. Sessions continue in memory if persistence fails.
- Mission explanations use the actual allocation score, available stock, vehicle capacity, route ETA and rejected candidates recorded at planning time. Mission Control also shows the current route, restrictions context and operator action.
- Copilot sends only the operator question to Gemini. Gemini selects a validated topic and explanation focus. The browser builds the answer from deterministic priorities, reservations, routes, audit events, forecasts and available weather, using the same local calculations with or without Gemini. It does not pass state-changing commands or provider-authored operational facts to the simulation.
- **Warehouses** estimates depletion using unreserved stock, uncovered demand and average pickups per simulation step. Recommendations target a three-step buffer and are advisory. **Fleet Management** supports one-shot browser GPS with explicit permission on localhost or HTTPS. Coordinates remain in browser storage and are separate from simulated positions. Reports become stale after 15 minutes.
- The offline network, routes and hazard overlays are rendered with Leaflet. Online OpenStreetMap tiles are optional. **Inspect site → View area in Google Maps** hands off the selected coordinates to the official [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) interface. It requires no key or billing account. The handoff opens location context and sends no mission or receipt data.
- The dependency-free Node production server keeps provider integrations server side. It validates briefing inputs, applies bounded timeouts and concurrency, caches readings and successful briefings, and serves the built SPA with security headers.
- Controls have accessible names, visible focus, programmatic status/error announcements and keyboard alternatives for map marker inspection. Route health and chart data also appear as text. The layout responds to narrow screens and respects reduced-motion preferences.

## Decision-making rules and assumptions

- **Prioritize:** Score each request as urgency tier × 100 plus `min(99, floor(affected people / 25))`. Sort higher scores first and break ties by request ID. Reconsider pending approvals when a higher-ranked request could use the available and pending resources.
- **Allocate:** Check unreserved inventory and available vehicle capacity. Compare feasible vehicle-to-hub and hub-to-site paths. Choose the lowest combined ETA, then prefer the smaller vehicle at equal ETA. This is greedy priority allocation and does not solve a fleet-wide scheduling problem.
- **Replan or hold:** Exclude closed links, recalculate times and release unusable pre-pickup reservations. Cargo already loaded stays on a held mission when no safe modeled route or co-located replacement exists. Emergency stop blocks new dispatches, movement and cargo transfer.
- **Verify:** Require arrival at the modeled destination and an operator-entered receipt before marking delivery. Neither Gemini output nor a GPS report certifies delivery.
- **Assumptions:** The road graph, requests, stock, capacity and fleet movement are simulation inputs. Regional weather can pad ETA. It cannot verify a road hazard. Each relief request uses one hub and one vehicle. The browser is the system of record for one operator's simulation, and there is no shared incident database or continuous fleet telemetry.

## Evaluation scenarios

| Scenario | Expected behavior |
|---|---|
| Rainfall reaches 65 mm | Budameru crossing closes and affected routes recompute |
| All access roads to a destination close | Unloaded request returns to the queue with an intervention reason, or loaded cargo holds |
| Warehouse count drops below reservations | Reservations are released until the new count is feasible and alternate allocations are attempted |
| Assigned vehicle breaks down | Unloaded cargo is reassigned where feasible, loaded cargo transfers locally or holds |
| Higher-priority demand arrives before approval | Eligible unapproved assignments can be reopened for priority allocation |
| Duplicate plan or receipt action | Planning preserves existing assignments and repeat confirmation is rejected |
| Reload, corrupt snapshot or reset | Valid committed state restores, corrupt data falls back to the seed, confirmed reset restores the opening scenario |

## Google services and live weather

- **Gemini API** generates an advisory incident briefing from aggregate simulation counts only. Configure `GEMINI_API_KEY` in a local untracked `.env` or inject it as a Cloud Run secret. `GEMINI_MODEL` can override the default `gemini-flash-lite-latest`. Missing keys, provider errors and throttling produce a labeled deterministic summary. The advisory cannot modify dispatch. The intake endpoint also uses Gemini to extract a strict, validated draft. A failed extraction opens manual review. Report text is sent to Google only when the operator selects extraction, and the server does not log or store the report. Keep personal and sensitive field information out of reports. The gateway allows one upstream request per 15 seconds per instance and caches a successful repeated query for one minute. Keep the key unset if you want to run the public demo without quota use. [Gemini API reference](https://ai.google.dev/api/generate-content)
- **Google Maps** opens the inspected site's coordinates for regional context. **Google Cloud Run** can host the container and APIs together.
- **Open-Meteo** supplies a current regional model reading with temperature, precipitation and wind. The dashboard refreshes every five minutes. The server labels a cached result on outage and shows Unavailable if no recent reading exists. Optional **Assist planning with live regional weather** applies conservative ETA padding based on regional precipitation, wind and weather code. Readings older than 30 minutes are not used. A model reading cannot mark a road open or closed. Scenario thresholds and operator road reports determine restrictions. [Open-Meteo API documentation](https://open-meteo.com/en/docs)

## Upgrade verification before deployment

| Verification | Result |
|---|---|
| `npm run lint` and `npm run check` | Passed |
| `npm test` and `npm run test:coverage` | 81 passed, 0 failed across ten files, up from 53. V8 measured 95.16% lines, 85.75% branches, 91.87% statements and 95.07% functions, up from 93.28%, 84.45%, 89.02% and 92.69% respectively. Scope covers engine, service adapters, shared schemas and server. Browser checks cover UI components. |
| Deterministic allocation comparison | Vehicle conflict fixture improved from one dispatch under the previous fastest-pair policy to two. The fleet kept the only 300-unit-capable truck for the water order. The stock conflict fixture routed an 80-unit order to another hub and reserved the only feasible 150-unit stock for the second order. |
| `npm run build:vercel` | Passed the production frontend build and packaged five standalone backend functions. Vite emitted non-blocking Motion notices about `use client`. |
| Desktop/mobile smoke and axe | Zero automated violations across all nine views and the rendered Copilot and hazard-review states in Chromium. Keyboard-driven review confirmed a closure, rerouted the affected mission and restored focus. Dismissal and Copilot previews left the road state unchanged. |
| Dependency review | Full and runtime-only npm audits reported zero known vulnerabilities. |
| Live providers | A local live check returned HTTP 200 for Gemini hazard extraction and Copilot interpretation. The configured alias was `gemini-flash-lite-latest`, and Google reported `gemini-3.5-flash-lite`. Open-Meteo returned a live reading. The deployed baseline previously passed live weather, briefing and supply intake checks. |
| Git and credentials | One local and one remote branch, both named `main`. Candidate source is below 10 MB. A credential scan found no matches in submission files or branch-reachable history. The first rejected push remains in the local reflog only. |
| Hosting | Vercel function artifacts and the Node server were checked locally. Docker and Cloud Run execution remain unverified. |

- [Problem-statement traceability matrix and seven-parameter checklist](docs/TRACEABILITY.md)
- [Four-minute evaluator demonstration](docs/EVALUATOR-DEMO.md)

## PromptWars evaluation checklist

| Parameter | Evidence and scope |
|---|---|
| Code Quality | Strict TypeScript, independent deterministic agents, typed events and validation at the API and dispatch boundaries. |
| Security | Server-only credentials, same-origin browser request protection, bounded JSON request bodies, timeout and cooldown. A public instance has a shared per-endpoint budget and should use provider quotas. |
| Efficiency | Per-replan route memoization, split chart bundle, cached weather, bounded audit history and shallow reuse of immutable audit entries. |
| Testing | Run lint, type checks, Vitest and the production build. Tests cover routing, reservations, breakdowns, structured output rejection, batch atomicity, live weather isolation, GPS and forecasts. |
| Accessibility | Keyboard navigation, labeled review controls, focus restoration and reduced-motion support. Run browser accessibility scans across all nine views before release. |
| Problem Statement Alignment | Simulated dispatch uses real allocation and routing computations. Gemini extracts input and generates briefings. Regional weather is timestamped and optional, and closures require scenario evidence or operator action. |
| Google Services | Gemini GenerateContent, Google Maps location links and a Cloud Run-ready server and Dockerfile. Enable an authorized Gemini project for credentialed end-to-end testing. |

## Vercel and Supabase

Use the repository root and **Node.js 24**. The repository's `vercel.json` runs `npm run build:vercel`. Leave the Output Directory override off so Vercel reads `.vercel/output`. The build bundles each source entry in `server/vercel-entry/` into a self-contained CommonJS Node Function, copies the Vite build into the static output, and maps `/healthz` to `/api/healthz`. The same request handler and provider adapters remain available through the Cloud Run server. [Vercel Build Output API](https://vercel.com/docs/build-output-api) · [Node.js function artifacts](https://vercel.com/docs/build-output-api/primitives)

Set these in **Project Settings → Environment Variables**, scoped to **Production**. Set them separately for Preview if you want live Gemini there.

| Variable | Value |
|---|---|
| `GEMINI_API_KEY` | Optional server-only Gemini credential. Leave it unset for manual intake review and deterministic briefings. |
| `GEMINI_MODEL` | Optional server-only model ID, default `gemini-flash-lite-latest`. Use an accessible model that supports structured JSON output for intake. |

Health checks and Open-Meteo need no environment variables. Same-origin weather requests, command-line checks and top-level browser links are supported. Cross-origin browser weather embeds and fetches stay restricted. AI endpoints check Fetch Metadata and compare any supplied Origin or Referer host to the request Host. They ignore forwarding headers. JSON POST bodies have an 8 KiB cap and a 3.5-second read deadline. A separate 30-request-per-minute budget per AI route runs within each warm handler instance, alongside upstream timeouts and cooldowns. These checks still allow direct clients and do not authenticate callers. Keep `GEMINI_API_KEY` free of any `VITE_` prefix. Vercel supplies the runtime, so leave `PORT` unset.

Vercel Hobby supports one project-level WAF rate limit rule. After authorization, a single IP-based rule matching the three AI paths can provide enforcement across instances. The upgrade installs no WAF rule. Set project-level Gemini quotas independently. [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

Vercel briefing, intake and Copilot responses report the requested model ID in `X-Resq-Gemini-Model` and its configuration source in `X-Resq-Gemini-Model-Source`. An invalid runtime model value selects the default and is labeled `invalid-runtime-env`. Response `source: gemini` confirms a successful provider result. Production environment changes require a new deployment.

After an authorized deployment, verify the JSON endpoints in PowerShell:

```powershell
$base = 'https://resq-warrior.vercel.app'
Invoke-RestMethod "$base/healthz"
Invoke-RestMethod "$base/api/weather"
Invoke-RestMethod "$base/api/briefing"  # Vercel readiness and required query fields
Invoke-RestMethod "$base/api/briefing?open=4&held=1&delivered=2&restricted=1&stopped=0"
Invoke-RestMethod "$base/api/intake" -Method Post -ContentType 'application/json' -Body (@{report='Deliver 20 water bottles to Ajit Singh Nagar Camp today.'} | ConvertTo-Json -Compress)
Invoke-RestMethod "$base/api/copilot" -Method Post -ContentType 'application/json' -Body (@{question='Which supplies are likely to run out?'} | ConvertTo-Json -Compress)
```

Supabase is outside the frozen submission. There are no Supabase dependencies, database migrations, authentication flows or environment variables to configure. Scenario state is browser-local and can differ across browsers or origins.

## GitHub submission commands

Run from the repository root after release approval. The current remote is `origin` and the existing branch is `main`.

```powershell
git status --short --branch
git check-ignore -- .env
git add -- README.md docs server shared src scripts vercel.json package.json package-lock.json tsconfig.json eslint.config.js vitest.config.ts
git diff --cached --check
git diff --cached --stat
git commit -m "Prepare RESQ SWARM competition release"
git push -u origin main
git ls-remote origin refs/heads/main
```

The submission uses the existing GitHub repository and its initial commit. Use a normal fast-forward push. Keep the local `.env` out of the staged file list.

## Container and Cloud Run

```sh
docker build -t resq-swarm .
docker run --rm -p 8080:8080 resq-swarm
curl http://localhost:8080/healthz
```

Cloud Run injects `PORT`, and the production server listens on `0.0.0.0`. The Dockerfile uses Node 24, builds the app in one stage and runs the server as a non-root user in the final stage. Cloud Run source deployment uses the Dockerfile. Both deployment ignore files exclude `.env`, and neither runtime requires a credential for the core demo. The HTTP startup probe checks `/healthz` independently of external providers. [Cloud Run source deployment](https://docs.cloud.google.com/run/docs/deploying-source-code) · [Container contract](https://docs.cloud.google.com/run/docs/container-contract)

After authorizing deployment, use a billing-enabled project with permission to deploy a public Cloud Run service and build its image. Replace `your-project-id` before running these PowerShell commands.

```powershell
$project = 'your-project-id'
$region = 'asia-south1'
gcloud auth login
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project $project
gcloud run deploy resq-swarm --source . --project $project --region $region --port 8080 --allow-unauthenticated --max-instances 1 "--startup-probe=httpGet.path=/healthz,httpGet.port=8080,initialDelaySeconds=0,periodSeconds=5,timeoutSeconds=2,failureThreshold=6"
$url = gcloud run services describe resq-swarm --project $project --region $region --format='value(status.url)'
Invoke-RestMethod "$url/healthz"
Invoke-RestMethod "$url/api/weather"
Invoke-RestMethod "$url/api/briefing?open=4&held=1&delivered=2&restricted=1&stopped=0"
```

Leave Gemini disabled for the public demo. If a future review authorizes enabling it, first create a secret named `resq-gemini-key` with an active credential and grant the service runtime identity `roles/secretmanager.secretAccessor` on that secret. Then attach the selected secret version. [Cloud Run secret configuration](https://docs.cloud.google.com/run/docs/configuring/services/secrets)

```powershell
gcloud run services update resq-swarm --project $project --region $region --update-secrets='GEMINI_API_KEY=resq-gemini-key:1'
```

The server cache is ephemeral. Simulation state lives in the operator's browser.

## Scope

All requests, facility placements, fleet positions, rainfall and graph links are simulation fixtures. Geographic map imagery is separate from the simulated routing layer. Do not use the routes for real emergency navigation. Live regional model readings are available when Open-Meteo responds. Field GPS is available as an optional one-time browser report. Continuous tracking and real-world routing are outside the simulation. The dispatch engine uses deterministic specialized agents and local state. Core workflows continue without the backend, external credentials, authentication or a cross-device database. One allocation fulfills one request from one hub with one vehicle. Delivery receipts are operator-entered references, and the audit is local and editable by browser users. For offline use, load the app shell from a local server or while connected first.
