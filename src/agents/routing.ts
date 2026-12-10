import type { Road, Route } from '../model'

type Edge = { site: string; road: string; minutes: number }
type Search = { distances: Map<string, number>; previous: Map<string, Edge> }

export function createRouter(roads: Road[], excluded: ReadonlySet<string>, slowdown: number) {
  const graph = new Map<string, Edge[]>()
  const searches = new Map<string, Search>()

  function connect(from: string, edge: Edge) {
    const neighbors = graph.get(from)
    if (neighbors) neighbors.push(edge)
    else graph.set(from, [edge])
  }
  for (const road of roads) {
    if (excluded.has(road.id)) continue
    const minutes = Math.ceil(road.minutes * slowdown)
    connect(road.a, {site:road.b,road:road.id,minutes})
    connect(road.b, {site:road.a,road:road.id,minutes})
  }

  function search(start: string): Search {
    const distances = new Map([[start,0]])
    const previous = new Map<string,Edge>()
    const pending = new Map([[start,0]])
    const settled = new Set<string>()
    // The scenario graph is small. A linear frontier scan keeps insertion-order ties stable.
    while (pending.size) {
      let at: string | undefined
      let time = Infinity
      for (const [site,minutes] of pending) {
        if (minutes < time) {
          at = site
          time = minutes
        }
      }
      if (at === undefined) break
      pending.delete(at)
      settled.add(at)
      for (const edge of graph.get(at) ?? []) {
        const total = time + edge.minutes
        if (settled.has(edge.site) || total >= (distances.get(edge.site) ?? Infinity)) continue
        distances.set(edge.site,total)
        previous.set(edge.site,{...edge,site:at})
        pending.delete(edge.site)
        pending.set(edge.site,total)
      }
    }
    return {distances,previous}
  }

  return (start: string,end: string): Route | undefined => {
    let tree = searches.get(start)
    if (!tree) {
      tree = search(start)
      searches.set(start,tree)
    }
    const minutes = tree.distances.get(end)
    if (minutes === undefined) return
    const nodes=[end]
    const roads:string[]=[]
    let step=tree.previous.get(end)
    while (step) {
      nodes.push(step.site)
      roads.push(step.road)
      step=tree.previous.get(step.site)
    }
    return {nodes:nodes.reverse(),roads:roads.reverse(),minutes}
  }
}

export const join = (a: Route,b: Route): Route => ({
  nodes:[...a.nodes,...b.nodes.slice(1)],roads:[...a.roads,...b.roads],minutes:a.minutes+b.minutes,
})
