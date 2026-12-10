import { auditLimit, supplies, open, type Agent, type Event, type Mission, type Route, type State, type Urgency } from './model'
import { demand, score } from './agents/demand'
import { fleet } from './agents/fleet'
import { inventory, reserved } from './agents/inventory'
import { createRouter, join } from './agents/routing'
import { safety } from './agents/safety'
import { verification } from './agents/verification'
import { weather } from './agents/weather'
import { freshObservation, regionalRisk, validPosition } from './agents/fieldWeather'
import { allocate, allocationCandidates } from './agents/allocation'
import { validateHazard } from '../shared/intake'

export function environment(s: State) {
  const forecast = weather(s.rain,s.roads)
  const regional=regionalRisk(s.weatherAssist?s.observation:undefined)
  return { ...forecast, slowdown:forecast.slowdown*regional.factor, regional, excluded:safety(s.roads,forecast.exposed) }
}
function log(s: State, agent: Agent, text: string, mission?: Mission) {
  s.audit.push({seq:++s.seq,tick:s.tick,agent,text,mission:mission && structuredClone(mission)})
}
function find<T>(items: T[], matches: (item:T)=>boolean, label: string): T {
  const item = items.find(matches)
  if (!item) throw new Error(label + ' was not found.')
  return item
}
const request = (s: State,id: string) => find(s.requests,r=>r.id===id,'Request')
const vehicle = (s: State,id: string) => find(s.vehicles,v=>v.id===id,'Vehicle')
const warehouse = (s: State,site: string) => find(s.warehouses,w=>w.site===site,'Warehouse')
const mission = (s: State,id: string) => find(s.missions,m=>m.id===id,'Mission')
const label = (s:State,id:string) => s.sites.find(site=>site.id===id)?.name ?? id
const validUnits = (value: number,min=1) => Number.isSafeInteger(value) && value >= min && value <= 100_000
const validUrgency = (value: Urgency) => value === 1 || value === 2 || value === 3

function release(s: State,m: Mission,reason: string) {
  m.status = 'released'
  m.hold = reason
  log(s,'Fleet',reason,m)
}
function reconsiderApprovals(s: State,route: (from:string,to:string)=>Route|undefined) {
  const approvals=s.missions.filter(m=>m.status==='approval')
  if (approvals.length===0) return
  const pending=new Set(approvals.map(m=>m.request))
  const active=new Set(s.missions.filter(m=>m.status!=='released').map(m=>m.request))
  const withoutApprovals={...s,missions:s.missions.filter(m=>m.status!=='approval')}
  const candidates=s.requests.filter(r=>{
    if (pending.has(r.id)) return true
    if (active.has(r.id)) return false
    const vehicles=fleet(withoutApprovals,r.units)
    return inventory(withoutApprovals,r.supply,r.units).some(w=>
      route(w.site,r.site)&&vehicles.some(v=>route(v.site,w.site)))
  })
  if (demand(candidates).slice(0,approvals.length).some(r=>!pending.has(r.id))) {
    for (const m of approvals) release(s,m,`${m.id} reopened for higher-priority demand.`)
  }
}

function replan(s: State,reason: string) {
  const { excluded, slowdown, regional } = environment(s)
  const route=createRouter(s.roads,excluded,slowdown)
  const assigned = s.missions.filter(open)
  if (reason === 'stock') {
    // Release lower-priority reservations first when a recount reduces stock.
    assigned.sort((a,b)=>score(request(s,a.request))-score(request(s,b.request)) || b.request.localeCompare(a.request))
  }
  for (const m of assigned) {
    if (m.status === 'arrived') continue
    const v = vehicle(s,m.vehicle)
    const r = request(s,m.request)
    const stock = warehouse(s,m.warehouse)
    if (!m.loaded && (v.broken || stock.stock[r.supply] < reserved(s,m.warehouse,r.supply))) {
      release(s,m,`${m.id} released after ${reason}. Reservation returned for reassignment.`)
      continue
    }
    const pickup = route(v.site,m.warehouse)
    const delivery = route(m.warehouse,r.site)
    const next = m.loaded ? route(v.site,r.site) : pickup && delivery && join(pickup,delivery)
    if (!m.loaded && !next) {
      release(s,m,`${m.id} lost its route after ${reason}. Trying alternate resources.`)
      continue
    }
    if (m.loaded && v.broken && next && !s.stopped) {
      const replacement = fleet(s,r.units).find(candidate=>candidate.site===v.site)
      if (replacement) {
        m.vehicle = replacement.id
        log(s,'Fleet',`${m.id}: cargo transferred to ${replacement.name} at ${label(s,v.site)}.`,m)
      }
    }
    const blocked = vehicle(s,m.vehicle).broken ? 'Loaded vehicle requires repair or a replacement at its current site.' :
      !next ? 'No open route for the loaded cargo. Restore a corridor or arrange recovery.' : undefined
    if (blocked || !next) {
      if (m.status !== 'held' || m.hold !== blocked) {
        m.status = 'held'
        m.hold = blocked
        log(s,'Safety',`${m.id}: ${blocked}`,m)
      }
      continue
    }
    if (m.status==='held'&&s.stopped) continue
    if (m.status === 'held' || next.roads.join('|') !== m.route.roads.join('|') || next.minutes !== m.route.minutes) {
      if (m.status === 'held') m.status = 'active'
      m.hold = undefined
      m.route = next
      log(s,'Routing',`${m.id} recomputed after ${reason}. ${next.minutes} min remaining.`,m)
    }
  }
  if (s.stopped) return
  if (reason==='priority'||reason==='request'||reason==='request-batch') reconsiderApprovals(s,route)
  const served = new Set(s.missions.filter(m=>m.status!=='released').map(m=>m.request))
  const {candidates,stock:available}=allocationCandidates(s,demand(s.requests).filter(r=>!served.has(r.id)),route,regional.factor)
  const selections=allocate(candidates,available)
  for (const [index,{request:r,options}] of candidates.entries()) {
    const sources = inventory(s,r.supply,r.units)
    const vehicles = fleet(s,r.units)
    const alternatives: string[] = []
    const busy=new Set(s.missions.filter(open).map(m=>m.vehicle))
    for (const w of s.warehouses) {
      if (!sources.includes(w)) alternatives.push(`${label(s,w.site)}: ${w.stock[r.supply]-reserved(s,w.site,r.supply)} available, ${r.units} required.`)
    }
    for (const v of s.vehicles) {
      if (!vehicles.includes(v)) alternatives.push(`${v.name}: ${v.broken?'out of service':busy.has(v.id)?'already assigned':`capacity ${v.capacity} below ${r.units}`}.`)
    }
    for (const w of sources) {
      if (!route(w.site,r.site)) {
        alternatives.push(`${label(s,w.site)}: no eligible delivery corridor.`)
        continue
      }
      for (const v of vehicles) if (!route(v.site,w.site)) {
        alternatives.push(`${v.name} → ${label(s,w.site)}: no eligible pickup corridor.`)
      }
    }
    const choice = selections[index]
    if (!choice) {
      const failure = !sources.length ? 'Insufficient unreserved stock. Replenish a hub or submit a smaller request.' :
        !vehicles.length ? 'No available vehicle with sufficient capacity. Free or add a vehicle.' :
        'No eligible route links a vehicle, supply hub and destination. Review road closures.'
      if (r.reason !== failure) log(s,!sources.length?'Inventory':!vehicles.length?'Fleet':'Routing',`${r.id}: ${failure}`)
      r.reason = failure
      continue
    }
    const {w,v,path} = choice
    const feasible=options.filter(other=>sources.includes(other.w)&&vehicles.includes(other.v))
    for (const other of feasible.filter(other=>other!==choice)) {
      const reason=selections.some(selection=>selection!==choice&&selection?.v.id===other.v.id)?
        'vehicle retained for another request':'ranked below the selected fleet-wide plan'
      alternatives.push(`${other.v.name} via ${label(s,other.w.site)}: ${other.path.minutes} min, ${reason}.`)
    }
    const decision={priority:score(r),available:w.stock[r.supply]-reserved(s,w.site,r.supply),capacity:v.capacity,
      eta:path.minutes,excluded:excluded.size,weather:`${s.rain} mm simulated rainfall. ${regional.level}. ${regional.advice}`,alternatives,
      allocation:choice===feasible[0]?'Best individual option in the selected fleet plan.':'Selected for the batch to balance competing requests and shared stock.',
      completion:Math.round(choice.completion*100)}
    log(s,'Demand',`${r.id} scored ${score(r)} for urgency ${r.urgency} and ${r.people} people affected.`)
    const id = 'M'+String(s.nextMission++).padStart(3,'0')
    const m: Mission = {id,request:r.id,vehicle:v.id,warehouse:w.site,status:s.approval?'approval':'active',loaded:false,route:path,decision}
    s.missions.push(m)
    delete r.reason
    log(s,'Inventory',`${r.units} ${r.supply.toLowerCase()} units reserved at ${label(s,w.site)}.`,m)
    log(s,'Routing',`${path.minutes} min via ${path.roads.join(' → ') || 'same site'}. ${excluded.size} restricted roads excluded.`,m)
    log(s,'Fleet',`${v.name} assigned with ${v.capacity} units of capacity. ${s.approval?'Awaiting approval.':'Auto-dispatched.'}`,m)
  }
}

function advance(s: State) {
  if (s.stopped) throw new Error('Resume operations before advancing missions.')
  const active = s.missions.filter(m=>m.status==='active')
  if (!active.length) throw new Error('No active missions to advance.')
  s.tick++
  const env = environment(s)
  for (const m of active) {
    const v = vehicle(s,m.vehicle)
    const r = request(s,m.request)
    const load = () => {
      if (m.loaded || v.site !== m.warehouse) return
      const hub = warehouse(s,m.warehouse)
      if (hub.stock[r.supply] < r.units) throw new Error('Reserved inventory is unavailable.')
      hub.stock[r.supply] -= r.units
      m.loaded = true
      log(s,'Inventory',`${m.id} collected ${r.units} units at ${label(s,v.site)}.`,m)
    }
    load()
    const nextRoad = m.route.roads[0]
    const nextSite = m.route.nodes[1]
    if (nextRoad && nextSite) {
      const segment = find(s.roads,road=>road.id===nextRoad,'Road')
      if (v.broken || env.excluded.has(nextRoad) || !((segment.a===v.site && segment.b===nextSite)||(segment.b===v.site && segment.a===nextSite))) {
        throw new Error('Route state changed. Replan before advancing.')
      }
      v.site = nextSite
      m.route = {nodes:m.route.nodes.slice(1),roads:m.route.roads.slice(1),minutes:m.route.minutes-Math.ceil(segment.minutes*env.slowdown)}
      log(s,'Fleet',`${v.name} reached ${label(s,v.site)}.`,m)
    }
    load()
    if (m.loaded && v.site === r.site) {
      m.status = 'arrived'
      log(s,'Verification',`${m.id} arrived. Awaiting a receipt reference.`,m)
    }
  }
}

export function dispatch(previous: State,event: Event): State {
  const s:State = structuredClone({...previous,audit:[]})
  s.audit = previous.audit.slice(-auditLimit)
  if (s.observation&&!freshObservation(s.observation)) {
    delete s.observation
    log(s,'Weather','Live model reading expired. Simulated travel times are in use.')
    if (event.type==='advance'||event.type==='field-position'||event.type==='release'||(event.type==='reported-hazard'&&event.decision==='reject')) replan(s,'expired weather reading')
  }
  if ((event.type==='road'&&typeof event.closed!=='boolean') ||
      (event.type==='vehicle'&&typeof event.broken!=='boolean') ||
      ((event.type==='stop'||event.type==='approval')&&typeof event.value!=='boolean')) {
    throw new Error('Choose a valid control state.')
  }
  switch(event.type) {
    case 'plan': break
    case 'advance': advance(s); break
    case 'road': {
      const road = find(s.roads,r=>r.id===event.id,'Road')
      road.closed = event.closed
      log(s,'Safety',`${road.id} ${road.closed?'closed':'reopened'} by operator.`)
      break
    }
    case 'reported-hazard': {
      const hazard=validateHazard(event.hazard)
      if (!hazard || !['confirm','reject'].includes(event.decision)) throw new Error('Choose a valid hazard review decision.')
      if (event.decision==='reject') {
        log(s,'Operator',`Rejected unverified ${hazard.kind} report near ${hazard.location}. No road restriction applied.`)
        s.audit=s.audit.slice(-auditLimit)
        return s
      }
      const road=find(s.roads,r=>r.id===event.road,'Road')
      road.closed=true
      log(s,'Safety',`Operator confirmed a simulation-only closure of ${road.id} after reported ${hazard.kind} near ${hazard.location}. Field status remains unverified.`)
      break
    }
    case 'rain':
      if (!validUnits(event.value,0) || event.value > 300) throw new Error('Rainfall must be an integer from 0 to 300 mm.')
      s.rain = event.value
      log(s,'Weather',`${s.rain} mm simulated rainfall. ${environment(s).exposed.size} road flood thresholds reached.`)
      break
    case 'vehicle':
      vehicle(s,event.id).broken = event.broken
      log(s,'Fleet',`${event.id} ${event.broken?'reported a breakdown':'returned to service'}.`)
      break
    case 'stock':
      if (!supplies.includes(event.supply) || !validUnits(event.units,0)) throw new Error('Stock must be an integer from 0 to 100,000 units.')
      warehouse(s,event.site).stock[event.supply] = event.units
      log(s,'Inventory',`Counted ${event.units} ${event.supply.toLowerCase()} units at ${label(s,event.site)}.`)
      break
    case 'request':
    case 'request-batch': {
      const values = event.type==='request' ? [event.value] : event.values
      if (!Array.isArray(values)||values.length<1||values.length>12) throw new Error('Submit 1–12 supply lines.')
      for (const value of values) {
        if (!value || !s.sites.some(site=>site.id===value.site && (site.kind==='hospital'||site.kind==='camp')) ||
          !supplies.includes(value.supply) || !validUnits(value.units) || !validUnits(value.people) || !validUrgency(value.urgency)) {
          throw new Error('Choose a relief site, supply and urgency. Units and affected people must be whole numbers from 1 to 100,000.')
        }
        const {site,supply,units,people,urgency} = value
        s.requests.push({id:'R'+String(s.nextRequest++).padStart(2,'0'),site,supply,units,people,urgency})
        log(s,'Demand',`New relief request for ${label(s,site)} entered the queue.`)
      }
      break
    }
    case 'priority':
      if (!validUrgency(event.urgency)) throw new Error('Choose a valid urgency.')
      if (s.missions.some(m=>m.request===event.id&&m.status!=='approval'&&m.status!=='released')) {
        throw new Error('Only queued or unapproved requests can be reprioritized.')
      }
      request(s,event.id).urgency = event.urgency
      log(s,'Demand',`${event.id} urgency updated to ${event.urgency}.`)
      break
    case 'weather-assist':
      if (typeof event.value!=='boolean') throw new Error('Choose a valid weather mode.')
      s.weatherAssist=event.value
      if (!event.value) delete s.observation
      log(s,'Weather',event.value?'Regional weather assistance enabled.':'Regional weather assistance disabled.')
      break
    case 'observation':
      if (!s.weatherAssist||!freshObservation(event.value)) throw new Error('A fresh regional model reading is required.')
      s.observation={...event.value}
      log(s,'Weather',`Open-Meteo reading ${event.value.observedAt}. ${regionalRisk(event.value).level}. No road status inferred.`)
      break
    case 'field-position':
      vehicle(s,event.id)
      if (!validPosition(event.value)||Date.parse(event.value.at)>Date.now()+300_000) throw new Error('GPS report is invalid.')
      s.fieldPositions={...s.fieldPositions,[event.id]:{...event.value}}
      log(s,'Fleet',`Field position reported for ${event.id}. Simulated route position retained.`)
      s.audit=s.audit.slice(-auditLimit)
      return s
    case 'approval':
      s.approval = event.value
      log(s,'Operator',event.value?'New dispatches require approval.':'New dispatches may proceed autonomously.')
      break
    case 'stop':
      s.stopped = event.value
      log(s,'Operator',event.value?'Emergency stop engaged. Planning and movement paused.':'Emergency stop cleared.')
      break
    case 'approve': {
      const m = mission(s,event.id)
      if (s.stopped || m.status !== 'approval') throw new Error('Approval requires an unpaused mission awaiting approval.')
      m.status = 'active'
      log(s,'Operator',`${m.id} approved for dispatch.`,m)
      break
    }
    case 'release': {
      const m = mission(s,event.id)
      if (!open(m) || m.loaded) throw new Error('Only open missions before pickup can be released.')
      release(s,m,`${m.id} released by operator and returned to the request queue.`)
      s.audit=s.audit.slice(-auditLimit)
      return s
    }
    case 'confirm': {
      const m = mission(s,event.id)
      m.proof = verification(m,request(s,m.request),vehicle(s,m.vehicle),event.proof)
      m.status = 'delivered'
      log(s,'Verification',`${m.id} delivered. Receipt: ${m.proof}.`,m)
      break
    }
    default: throw new Error('Unknown operation.')
  }
  replan(s,event.type)
  s.audit=s.audit.slice(-auditLimit)
  return s
}
