import type { Observation, FieldPosition } from '../model'
const numeric=(value:unknown,max:number): value is number => typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max
export function validObservation(r: Observation | undefined) {
  return Boolean(r && typeof r.observedAt==='string' && Number.isFinite(Date.parse(r.observedAt)) &&
    numeric(r.rain,500) && numeric(r.wind,500) &&
    (r.code===undefined || (numeric(r.code,99)&&Number.isInteger(r.code))))
}
export function freshObservation(r:Observation,now=Date.now()) {
  const age=now-Date.parse(r.observedAt)
  return validObservation(r) && age>=-300_000 && age<=30*60_000
}
export function regionalRisk(r?: Observation) {
  if (!r) return {level:'No live adjustment',factor:1,advice:'Use simulated conditions and confirmed road restrictions.'}
  if (r.rain>=2 || r.wind>=50 || (r.code??0)>=95) {
    return {level:'Elevated',factor:1.25,advice:'Confirm corridor conditions with a field operator before departure.'}
  }
  if (r.rain>=.5 || r.wind>=30 || (r.code??0)>=61) {
    return {level:'Caution',factor:1.1,advice:'Allow additional travel time and check local reports.'}
  }
  return {level:'Low model signal',factor:1,advice:'Check local corridor conditions before any real operation.'}
}
export function validPosition(position: FieldPosition | undefined) {
  return Boolean(position && Number.isFinite(position.lat)&&Math.abs(position.lat)<=90 &&
    Number.isFinite(position.lng)&&Math.abs(position.lng)<=180 && numeric(position.accuracy,100_000) &&
    typeof position.at==='string'&&Number.isFinite(Date.parse(position.at)))
}
export const positionStale = (position: FieldPosition,now=Date.now())=>now-Date.parse(position.at)>15*60_000
