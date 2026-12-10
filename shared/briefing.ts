export type Counts = { open: number; held: number; delivered: number; restricted: number; stopped: boolean }
export type Briefing = { source: 'gemini' | 'deterministic'; text: string }
export function deterministicBriefing(c: Counts): Briefing {
  const next = c.stopped ? 'Dispatch and movement are paused by the operator.' : c.held ?
    'Review the held missions and their recorded recovery reasons.' : c.restricted ?
    'Review the restricted links and current simulated routes.' : 'Review the mission queue and outstanding delivery receipts.'
  return {source:'deterministic',text:`Simulation reports ${c.open} open missions, ${c.held} on hold, ${c.delivered} verified deliveries and ${c.restricted} restricted roads. ${next}`}
}
