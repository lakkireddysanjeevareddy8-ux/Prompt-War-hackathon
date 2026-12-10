import type { Road, Route } from '../model'
export function routing(roads: Road[], excluded: Set<string>, slowdown: number, start: string, end: string): Route | undefined {
  const pending: Route[] = [{nodes:[start],roads:[],minutes:0}]
  const visited = new Set<string>()
  while (pending.length) {
    pending.sort((a,b) => a.minutes-b.minutes)
    const route = pending.shift()!
    const at = route.nodes.at(-1)!
    if (visited.has(at)) continue
    if (at === end) return route
    visited.add(at)
    for (const road of roads) {
      if (excluded.has(road.id)) continue
      const next = road.a === at ? road.b : road.b === at ? road.a : undefined
      if (next && !visited.has(next)) pending.push({
        nodes:[...route.nodes,next],roads:[...route.roads,road.id],minutes:route.minutes+Math.ceil(road.minutes*slowdown),
      })
    }
  }
}
export const join = (a: Route,b: Route): Route => ({
  nodes:[...a.nodes,...b.nodes.slice(1)],roads:[...a.roads,...b.roads],minutes:a.minutes+b.minutes,
})
