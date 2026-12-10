# RESQ SWARM

**Every Second. Every Resource. Every Life.**

RESQ SWARM is a browser-based emergency logistics simulator for a fictional flood response around Vijayawada, Andhra Pradesh. Seven specialized agents coordinate requests, road restrictions, inventory, vehicles and proof of delivery through a deterministic swarm orchestrator.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
npm run lint
npm test
npm run check
npm run build
npm start
```

On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`. After building, `npm start` serves the complete app and its API at http://localhost:8080. For frontend development, run `npm start` alongside Vite to enable its API proxy.

## Operator workflow

1. Open **Command Centre** to inspect the road network, active assignments, supply availability and agent activity.
2. Open **Simulation Lab** and apply the **Budameru flood** preset. The rainfall threshold closes the crossing, and Routing records the alternative path and estimated time. Reopen it by lowering rainfall.
3. Use **Fleet Management** to take a vehicle out of service or **Warehouses** to reconcile stock. Read the resulting assignment, hold or intervention reason in **Swarm Intelligence** and **Relief Requests**.
4. In **Mission Control**, advance the simulation one road segment at a time. A mission reaching its destination can be confirmed with a receipt reference. Audit records the receipt and delivered metrics update.
5. Turn on **Require dispatch approval** before submitting new demand. New assignments wait for approval. **Emergency stop** pauses new assignments and vehicle movement. Mission Control can return a pre-pickup assignment to the queue.
6. Use **Intelligence & Audit** to generate an incident briefing, select a mission, step through its historical route snapshots against the current network, and export the audit log. To repeat an evaluation, reset the scenario in **Simulation Lab**.

## Architecture and algorithms

- `src/model.ts` holds strict domain types and the discriminated operator event union. `src/orchestrator.ts` stages each event on a cloned snapshot and commits once through the Zustand adapter.
- `src/agents/` holds the seven independent planning and verification modules. Agent decisions pass through typed results and shared domain state. Structured audit entries record their actual outputs.
- Demand orders requests by urgency tier and an affected-population modifier. Inventory subtracts outstanding reservations from on-hand stock. Fleet filters by capacity, availability and assignment uniqueness. Dispatch selects the lowest estimated total travel time over feasible vehicle and warehouse pairs.
- Routing uses Dijkstra's algorithm over an undirected weighted graph. Weather identifies threshold-exposed roads and applies a travel-time factor. Safety excludes operator-closed and flooded roads from choices. The algorithm evaluates both the deadhead leg to the pickup hub and the delivery leg.
- An uncollected assignment can be released and recalculated. Loaded inventory is debited once. If a vehicle breaks down while loaded, cargo transfers only when an eligible replacement is already at its location. Otherwise the mission holds until recovery or repair. An arrived vehicle retains its cargo and assignment until receipt confirmation.
- The local storage adapter uses versioned snapshots and validates the stored topology, references, assignments and audit before restoring. Sessions continue in memory if persistence fails.
- The offline network, routes and hazard overlays are rendered with Leaflet. Online OpenStreetMap tiles are optional. **Inspect site → View area in Google Maps** hands off the selected coordinates to the official [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) interface. It requires no key or billing account. The handoff opens location context and sends no mission or receipt data.
- The dependency-free Node production server keeps provider integrations server side. It validates briefing inputs, applies bounded timeouts and concurrency, caches readings and successful briefings, and serves the built SPA with security headers.
- Controls have accessible names, visible focus, programmatic status/error announcements and keyboard alternatives for map marker inspection. Route health and chart data also appear as text. The layout responds to narrow screens and respects reduced-motion preferences.

## Evaluation scenarios

| Scenario | Expected behavior |
|---|---|
| Rainfall rises above 65 mm | Budameru crossing closes and affected routes recompute |
| All access roads to a destination close | Unloaded request returns to the queue with an intervention reason, or loaded cargo holds |
| Warehouse count drops below reservations | Reservations are released until the new count is feasible and alternate allocations are attempted |
| Assigned vehicle breaks down | Unloaded cargo is reassigned where feasible, loaded cargo transfers locally or holds |
| Higher-priority demand arrives before approval | Eligible unapproved assignments can be reopened for priority allocation |
| Duplicate plan or receipt action | Planning preserves existing assignments and repeat confirmation is rejected |
| Reload, corrupt snapshot or reset | Valid committed state restores, corrupt data falls back to the seed, confirmed reset restores the opening scenario |

## Google services and live weather

- **Gemini API** generates an advisory incident briefing from aggregate simulation counts only. Configure `GEMINI_API_KEY` in a local untracked `.env` or inject it as a Cloud Run secret. `GEMINI_MODEL` can override the default `gemini-2.5-flash-lite`. Missing keys, provider errors and throttling produce a labeled deterministic summary. The advisory cannot modify dispatch. The gateway allows one upstream request per 15 seconds per instance and caches a successful repeated query for one minute. Keep the key unset if you want to run the public demo without quota use. [Gemini API reference](https://ai.google.dev/api/generate-content)
- **Google Maps** opens the inspected site's coordinates for regional context. **Google Cloud Run** can host the container and APIs together.
- **Open-Meteo** supplies a current regional model reading with temperature, precipitation and wind. The dashboard refreshes every five minutes. The server labels a cached result on outage and shows Unavailable if no recent reading exists. Live readings do not change simulated road conditions. [Open-Meteo API documentation](https://open-meteo.com/en/docs)

## Container and Cloud Run

```sh
docker build -t resq-swarm .
docker run --rm -p 8080:8080 resq-swarm
curl http://localhost:8080/healthz
```

Cloud Run injects `PORT`; the production server listens on `0.0.0.0`. The image runs as a non-root user using a Node 24 runtime, with a runtime-independent `GET /healthz` endpoint for HTTP probes. From an authenticated Google Cloud project, the following example deploys the current directory as a public demo with a bounded maximum instance count. For advisory Gemini, prepare a Secret Manager entry and grant the runtime service account access before attaching the secret. [Cloud Run container contract](https://docs.cloud.google.com/run/docs/container-contract)

```sh
gcloud run deploy resq-swarm --source . --region asia-south1 --allow-unauthenticated --max-instances 1
# Optional, after creating the secret and granting the runtime service account access
gcloud run services update resq-swarm --region asia-south1 --set-secrets GEMINI_API_KEY=resq-gemini-key:1
```

In the Cloud Run console, configure an HTTP startup probe with path `/healthz` and port `8080` if desired. The image and local app use an ephemeral backend cache. Simulation state lives in the operator's browser.

## Scope

All requests, facility placements, fleet positions, rainfall and graph links are simulation fixtures. Geographic map imagery is separate from the simulated routing layer. Do not use the routes for real emergency navigation. Live regional model readings are available when Open-Meteo responds. Live GPS remains unavailable. The dispatch engine uses deterministic specialized agents and local state. Core workflows continue without the backend, external credentials, authentication or a cross-device database. One allocation fulfills one request from one hub with one vehicle. Delivery receipts are operator-entered references, and the audit is local and editable by browser users. For offline use, load the app shell from a local server or while connected first.
