import { seed } from '../seed'
import { dispatch, environment } from '../orchestrator'
import { reserved } from '../agents/inventory'
import { auditLimit, open, supplies, type Mission, type State } from '../model'
import { validObservation, validPosition } from '../agents/fieldWeather'
export const storageKey = 'resq-swarm:v1'
export type StoragePort = Pick<Storage,'getItem'|'setItem'>
export const initialState = () => dispatch(seed(),{type:'plan'})
export function restore(storage: StoragePort): { state: State; warning?: string } {
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return {state:initialState()}
    const {version,state}: {version:number;state:State} = JSON.parse(raw)
    if (version!==1 || !valid(state)) throw new Error('Invalid snapshot')
    state.audit=state.audit.slice(-auditLimit)
    return {state}
  } catch {
    return {state:initialState(),warning:'Saved state could not be restored. The default scenario was loaded.'}
  }
}
const integer = (n:number) => Number.isSafeInteger(n) && n>=0
function valid(s: State) {
  if (!s || ![s.sites,s.roads,s.warehouses,s.vehicles,s.requests,s.missions,s.audit].every(Array.isArray) ||
    ![s.tick,s.seq,s.nextMission,s.nextRequest,s.rain].every(integer) || s.rain>300 ||
    typeof s.stopped!=='boolean' || typeof s.approval!=='boolean') return false
  const network=seed()
  if ((s.weatherAssist!==undefined&&typeof s.weatherAssist!=='boolean') ||
      (s.observation!==undefined&&(!s.weatherAssist||!validObservation(s.observation))) ||
      (s.fieldPositions!==undefined&&(s.fieldPositions===null||typeof s.fieldPositions!=='object'||Array.isArray(s.fieldPositions)||
        !Object.entries(s.fieldPositions).every(([id,position])=>network.vehicles.some(v=>v.id===id)&&validPosition(position))))) return false
  const same = (a:unknown,b:unknown) => JSON.stringify(a)===JSON.stringify(b)
  if (!same(s.sites,network.sites) || !same(s.roads.map(r=>Object.fromEntries(Object.entries(r).filter(([key])=>key!=='closed'))),network.roads) ||
    !s.roads.every(r=>r.closed===undefined||typeof r.closed==='boolean')) return false
  const at = (id:string) => s.sites.some(site=>site.id===id)
  const distinct = (values:string[])=>new Set(values).size===values.length
  const route = (m:State['missions'][number]) => m.route.nodes.length===m.route.roads.length+1 &&
    m.route.nodes.every(at) && integer(m.route.minutes) &&
    (m.decision===undefined||[m.decision.priority,m.decision.available,m.decision.capacity,m.decision.eta,m.decision.excluded].every(integer)&&
      typeof m.decision.weather==='string'&&Array.isArray(m.decision.alternatives)&&m.decision.alternatives.every(a=>typeof a==='string')&&
      (m.decision.allocation===undefined||typeof m.decision.allocation==='string')&&
      (m.decision.completion===undefined||(integer(m.decision.completion)&&m.decision.completion<=100))) &&
    m.route.roads.every((id,i)=>s.roads.some(r=>r.id===id &&
      ((r.a===m.route.nodes[i]&&r.b===m.route.nodes[i+1])||(r.b===m.route.nodes[i]&&r.a===m.route.nodes[i+1]))))
  const roads=new Map(s.roads.map(road=>[road.id,road]))
  const {excluded,slowdown}=environment(s)
  function validMission(m:Mission) {
    const request=s.requests.find(r=>r.id===m.request)
    const vehicle=s.vehicles.find(v=>v.id===m.vehicle)
    if (!request||!vehicle||vehicle.capacity<request.units||
      !/^M\d{3,}$/.test(m.id)||Number(m.id.slice(1))>=s.nextMission||
      !s.warehouses.some(w=>w.site===m.warehouse)||
      !['approval','active','held','arrived','delivered','released'].includes(m.status)||
      typeof m.loaded!=='boolean'||!route(m)) return false
    if (m.route.nodes.at(-1)!==request.site || (open(m)&&vehicle.site!==m.route.nodes[0])) return false
    if (m.status==='arrived'||m.status==='delivered') {
      if (!m.loaded||m.route.roads.length!==0||m.route.minutes!==0) return false
    }
    if (m.status==='approval'||m.status==='active') {
      if (vehicle.broken||m.status==='approval'&&m.loaded||m.route.roads.some(id=>excluded.has(id))) return false
      const minutes=m.route.roads.reduce((sum,id)=>sum+Math.ceil(roads.get(id)!.minutes*slowdown),0)
      if (m.route.minutes!==minutes) return false
    }
    if (m.status==='delivered' && (typeof m.proof!=='string'||m.proof.trim().length<3||m.proof.length>80)) return false
    return (m.proof===undefined||typeof m.proof==='string') && (m.hold===undefined||typeof m.hold==='string')
  }
  return s.warehouses.length===network.warehouses.length &&
    distinct(s.warehouses.map(w=>w.site)) &&
    s.warehouses.every(w=>network.warehouses.some(n=>n.site===w.site)&&supplies.every(k=>integer(w.stock[k]))) &&
    s.vehicles.length===network.vehicles.length && distinct(s.vehicles.map(v=>v.id)) &&
    s.vehicles.every(v=>network.vehicles.some(n=>n.id===v.id&&n.capacity===v.capacity&&n.name===v.name)&&at(v.site)&&typeof v.broken==='boolean') &&
    distinct(s.requests.map(r=>r.id)) && s.requests.every(r=>/^R\d{2,}$/.test(r.id) && Number(r.id.slice(1))<s.nextRequest &&
      s.sites.some(site=>site.id===r.site&&['hospital','camp'].includes(site.kind)) &&
      supplies.includes(r.supply) && integer(r.units) && r.units>0 && r.units<=100000 &&
      integer(r.people) && r.people>0 && r.people<=100000 && [1,2,3].includes(r.urgency) &&
      (r.reason===undefined||typeof r.reason==='string')) &&
    distinct(s.missions.map(m=>m.id)) && distinct(s.missions.filter(open).map(m=>m.vehicle)) &&
    distinct(s.missions.filter(m=>m.status!=='released').map(m=>m.request)) &&
    s.missions.every(validMission) &&
    s.warehouses.every(w=>supplies.every(supply=>reserved(s,w.site,supply)<=w.stock[supply])) &&
    s.audit.length<=s.seq && (s.seq===0||s.audit.length>0) && s.audit.every((a,i)=>a.seq===s.seq-s.audit.length+i+1 && integer(a.tick) && a.tick<=s.tick &&
      ['Weather','Demand','Inventory','Routing','Fleet','Safety','Verification','Operator'].includes(a.agent) &&
      typeof a.text==='string' && (!a.mission || (s.missions.some(m=>m.id===a.mission?.id) && route(a.mission))))
}
export function save(storage: StoragePort,state: State) {
  storage.setItem(storageKey,JSON.stringify({version:1,state}))
}
