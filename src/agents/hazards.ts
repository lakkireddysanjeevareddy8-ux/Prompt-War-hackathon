import type { ReportedHazard } from '../../shared/intake'
import type { State } from '../model'

const normalized=(text:string)=>' '+text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' '

export function namedRoads(text:string,state:State) {
  const location=normalized(text)
  return state.roads.filter(road=>location.includes(normalized(road.id)))
}
export function hazardRoads(hazard:ReportedHazard,state:State) {
  const exact=namedRoads(hazard.location,state)
  if (exact.length) return exact.map(road=>({id:road.id,reason:'Road name matches the reported location.'}))
  const location=normalized(hazard.location)
  const nearby=new Set(state.sites.filter(site=>location.includes(normalized(site.name))).map(site=>site.id))
  return state.roads.filter(road=>nearby.has(road.a)||nearby.has(road.b))
    .map(road=>({id:road.id,reason:'Touches the reported simulation site. Check the segment before applying a restriction.'}))
}
