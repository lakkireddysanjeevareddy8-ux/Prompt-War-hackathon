import { demand } from '../agents/demand'
import { fleet } from '../agents/fleet'
import { reserved } from '../agents/inventory'
import { createRouter } from '../agents/routing'
import { open, type Relief, type State } from '../model'
import { environment } from '../orchestrator'

export const siteLabel=(state:State,id:string)=>state.sites.find(site=>site.id===id)?.name??id
export function pendingRequests(state:State) {
  const assigned=new Set(state.missions.filter(m=>m.status!=='released').map(m=>m.request))
  return demand(state.requests.filter(request=>!assigned.has(request.id)))
}

function currentRouter(state:State) {
  const env=environment(state)
  return createRouter(state.roads,env.excluded,env.slowdown)
}
export function supplySources(state:State,request:Relief,route=currentRouter(state)) {
  return state.warehouses.map(hub=>{
    const held=reserved(state,hub.site,request.supply)
    return {site:hub.site,available:hub.stock[request.supply]-held,held,minutes:route(hub.site,request.site)?.minutes}
  }).sort((a,b)=>(a.minutes??Infinity)-(b.minutes??Infinity)||b.available-a.available)
}

export function alternatives(state:State):string[] {
  const advice:string[]=[]
  const env=environment(state)
  const route=createRouter(state.roads,env.excluded,env.slowdown)
  if(state.stopped) advice.push('Emergency stop is active. Review holds and resume only with operator authorization.')
  if(env.regional.level==='Elevated'||env.exposed.size) {
    advice.push('Review exposed corridors and consider delaying departure until conditions are assessed. Weather alone does not verify a closure.')
  }
  for(const mission of state.missions.filter(m=>m.status==='held').slice(0,4)){
    const carrier=state.vehicles.find(vehicle=>vehicle.id===mission.vehicle)
    const request=state.requests.find(r=>r.id===mission.request)
    if(!carrier||!request) continue
    if(carrier.broken) {
      const backup=fleet(state,request.units).find(vehicle=>vehicle.site===carrier.site)
      advice.push(mission.id+' holds loaded cargo at '+siteLabel(state,carrier.site)+'. '+(backup?
        backup.name+' is co-located with enough capacity. Transfer requires an open route and operations to be resumed.':
        'Restore the carrier or arrange an appropriate vehicle at that node. Cargo elsewhere cannot be reassigned.'))
    }
    if(!route(carrier.site,request.site)) advice.push(mission.id+' has no eligible delivery corridor from '+siteLabel(state,carrier.site)+'. Hold the cargo until an assessed corridor is available.')
  }
  const pending=pendingRequests(state)
  for(const request of pending.slice(0,4)){
    const hubs=supplySources(state,request,route)
    const stocked=hubs.filter(hub=>hub.available>=request.units)
    const carriers=fleet(state,request.units)
    if(!stocked.length){
      const best=[...hubs].filter(hub=>hub.minutes!==undefined).sort((a,b)=>b.available-a.available)[0]
      advice.push(request.id+' needs '+request.units+' '+request.supply.toLowerCase()+' units from one hub. '+(best?
        'Count or replenish '+(request.units-best.available)+' units at '+siteLabel(state,best.site)+', or review a smaller separately confirmed shipment.':
        'Restore a reachable supply corridor and replenish a hub before dispatch.'))
    } else if(!carriers.length){
      const busy=state.vehicles.filter(vehicle=>!vehicle.broken&&vehicle.capacity>=request.units&&state.missions.some(m=>open(m)&&m.vehicle===vehicle.id))
      advice.push(request.id+(busy.length?': wait for '+busy.map(vehicle=>vehicle.name).join(', ')+' or review a pre-pickup release if the competing priority warrants it.':
        ': restore or provide a vehicle with capacity for '+request.units+' units.'))
    } else if(!stocked.some(hub=>hub.minutes!==undefined&&carriers.some(vehicle=>route(vehicle.site,hub.site)))) {
      const candidates=state.roads.filter(road=>road.closed&&!env.exposed.has(road.id)).filter(road=>{
        const excluded=new Set(env.excluded)
        excluded.delete(road.id)
        const reopened=createRouter(state.roads,excluded,env.slowdown)
        return stocked.some(hub=>reopened(hub.site,request.site)&&carriers.some(vehicle=>reopened(vehicle.site,hub.site)))
      }).map(road=>road.id)
      advice.push(request.id+': no complete pickup and delivery corridor. '+(candidates.length?
        'If independently assessed and cleared, any one of these simulated reopenings restores a feasible corridor: '+candidates.join(', ')+'.':
        'Hold dispatch. No single operator closure can be lifted to restore a feasible route under current hazards.'))
    } else advice.push(request.id+': a feasible combination exists. Review the queue and compete for resources through Plan or approval controls.')
  }
  if(pending.filter(request=>request.urgency===3).length>1) {
    advice.push('Multiple critical requests are queued. Review affected populations, existing reservations and any pending approval before releasing a mission or changing priority.')
  }
  return advice
}
