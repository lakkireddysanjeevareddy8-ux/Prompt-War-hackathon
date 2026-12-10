import type { Road } from '../model'
export const weather = (rain: number, roads: Road[]) => ({
  exposed: new Set(roads.filter(r => r.floodAt !== undefined && rain >= r.floodAt).map(r => r.id)),
  slowdown: 1 + rain / 500,
})
