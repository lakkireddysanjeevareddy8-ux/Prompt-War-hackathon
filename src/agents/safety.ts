import type { Road } from '../model'
export const safety = (roads: Road[], exposed: Set<string>) =>
  new Set(roads.filter(r => r.closed || exposed.has(r.id)).map(r => r.id))
