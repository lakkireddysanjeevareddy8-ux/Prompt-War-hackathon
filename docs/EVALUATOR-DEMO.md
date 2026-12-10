# RESQ SWARM evaluator demo

Allow roughly four minutes. The demo works without API credentials.

## Start

With Node.js 24, run `npm ci`, `npm run build` and `npm start`. Open http://127.0.0.1:8080. A static Vercel preview also supports the core workflow. Use the Node server when demonstrating live weather and server API status.

## Run the scenario

1. **Reset the scenario.** In **Simulation Lab**, choose **Reset scenario** and confirm. Open **Command Centre** to show the seeded network, assigned vehicles and live or unavailable regional weather. The road network and incident are fictional.
2. **Observe real replanning.** Apply **Budameru flood · 85 mm** in **Simulation Lab**. Open **Swarm Intelligence** and inspect the Weather and Routing entries. Confirm how a restricted crossing changes an affected route, ETA or allocation. In **Mission Control**, expand **Decision explanation** to show stock, capacity, alternatives and intervention context.
3. **Review an intake.** In **Relief Requests**, try: “150 people are stranded near Ajit Singh Nagar Camp and urgently need 200 water bottles and 50 food packets.” Select **Extract with Gemini**. If Google denies access or the host has no API, continue with the manual review. Select the simulation site, population and urgency, add both supply lines and confirm. The swarm applies stock, vehicle and route constraints to the confirmed batch.
4. **Preview and then review a hazard in the upgrade candidate.** Reset the scenario. Ask the Copilot in **Intelligence & Audit**, “What happens if Budameru crossing closes?” The preview leaves the road open. With Gemini available, submit “Fictional report: floodwater covers Budameru crossing” in **Relief Requests**. Review the suggested segment and confirm the simulated closure. Verify the reroute and Safety audit. With credentials unavailable, use the existing manual road control in **Simulation Lab**.
5. **Exercise the operator controls.** In **Mission Control**, turn on emergency stop to show movement disabled, then resume. Advance until a mission arrives and enter a test receipt such as `DEMO-01`. In **Intelligence & Audit**, replay that mission or export the audit. Generate a briefing and show its source label.

For a shorter demo, show why a request remains queued when suitable stock, vehicle capacity or a corridor is unavailable. Optional GPS reporting is a single permission-gated test device reading. It is unnecessary for the scenario.

## What to tell the evaluator

Dispatch decisions come from deterministic specialized agents. The bounded planner can retain a flexible vehicle for a competing request. Gemini extracts supply and hazard drafts, interprets Copilot questions and generates advisory briefings. Copilot facts and closure previews come from the simulation. Provider failures switch the intake to manual review and leave local briefing and Copilot answers available. Open-Meteo supplies regional model weather. Vehicle movement, facility stock, road hazards and delivery events are simulated.
