import { localIntent, validateIntent, type CopilotIntent, type CopilotResult } from '../../shared/copilot'
import { demand, score } from '../agents/demand'
import { freshObservation, regionalRisk } from '../agents/fieldWeather'
import { forecast } from '../agents/forecast'
import { namedRoads } from '../agents/hazards'
import { open, supplies, type Observation, type State } from '../model'
import { dispatch, environment } from '../orchestrator'
import { alternatives, pendingRequests, siteLabel, supplySources } from './contingency'

export async function interpret(question:string):Promise<CopilotResult> {
  const fallback:CopilotResult={source:'deterministic',intent:localIntent(question)}
  try {
    const response=await fetch('/api/copilot',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({question}),signal:AbortSignal.timeout(8000)})
    if (!response.ok) return fallback
    const result=await response.json() as CopilotResult
    const intent=validateIntent(result?.intent)
    if(result?.source==='gemini'&&intent) return {source:'gemini',intent}
  } catch { /* The same simulation answers are available locally. */ }
  return fallback
}

export function answer(state:State,question:string,intent:CopilotIntent,reading?:Observation):string[] {
  const live=reading??state.observation
  const weather=live&&freshObservation(live)?live:undefined
  const pending=pendingRequests(state)
  const active=state.missions.filter(open)
  const restricted=environment(state).excluded
  switch(intent.topic) {
    case 'priority': {
      if(state.stopped) return ['Emergency stop is active. Review holds before authorizing a resume.',...alternatives(state).slice(1,3)]
      const request=pending[0]??demand(state.requests.filter(r=>active.some(m=>m.request===r.id)))[0]
      if(!request) return ['There are no requests awaiting dispatch or delivery.']
      return [siteLabel(state,request.site)+' has the highest '+(pending.length?'queued':'open')+' priority. '+request.id+
        ' scores '+score(request)+' from urgency tier '+request.urgency+' and '+request.people+' affected people.',
        request.units+' '+request.supply.toLowerCase()+' units requested. '+(request.reason??'Monitor assignment and delivery progress.')]
    }
    case 'assignment': {
      const id=question.match(/\bM\d+\b/i)?.[0].toUpperCase()
      const namedVehicle=state.vehicles.find(vehicle=>question.toLowerCase().includes(vehicle.name.toLowerCase()))
      const mission=id?state.missions.find(m=>m.id===id):namedVehicle?
        active.find(m=>m.vehicle===namedVehicle.id):active.length===1?active[0]:undefined
      if(!mission) return ['Specify a mission ID or an assigned vehicle name, for example '+(active[0]?.id??'M001')+'.']
      const carrier=state.vehicles.find(v=>v.id===mission.vehicle)
      const decision=mission.decision
      return [mission.id+' uses '+(carrier?.name??mission.vehicle)+' via '+siteLabel(state,mission.warehouse)+'. '+
        (decision?decision.priority+' priority score, '+decision.available+' units available at allocation, '+decision.capacity+' capacity and '+decision.eta+' min initial ETA.':'Initial allocation details are unavailable.'),
        ...(decision?.allocation?[decision.allocation]:[]),
        ...(intent.focus!=='summary'?decision?.alternatives.slice(0,4)??[]:[]),
        ...(mission.hold?[mission.hold]:[])]
    }
    case 'risk': {
      const facts=[state.rain+' mm simulated rain. '+(restricted.size?[...restricted].join(', ')+' restricted.':'No restricted simulation roads.')]
      if(weather) facts.push('Open-Meteo '+weather.observedAt+' reported '+weather.rain+' mm and '+weather.wind+' km/h wind. '+
        regionalRisk(weather).advice+(state.weatherAssist?' Routing uses a fresh applied reading when available.':' Live weather assistance is off.'))
      else facts.push('No fresh live weather reading for this answer.')
      for(const mission of active.filter(m=>m.status==='held'||m.status==='approval'||m.route.roads.some(id=>state.roads.some(road=>road.id===id&&road.floodAt!==undefined))).slice(0,5)){
        facts.push(mission.id+' is '+mission.status+'. '+(mission.hold??(mission.status==='approval'?'Operator approval is required.':'Route uses a flood-prone segment currently open in the simulation.')))
      }
      const audit=state.audit.filter(entry=>entry.agent==='Safety'||entry.agent==='Weather').at(-1)
      if(audit) facts.push('Latest safety or weather event, step '+audit.tick+'. '+audit.text)
      return facts
    }
    case 'closure': {
      const roads=namedRoads(question,state)
      if(roads.length!==1) return ['Name one simulation road, for example Budameru crossing.']
      const road=roads[0]
      if(restricted.has(road.id)) return [road.id+' is already restricted in the simulation.']
      const next=dispatch(state,{type:'road',id:road.id,closed:true})
      const affected=active.filter(m=>m.route.roads.includes(road.id))
      return ['What-if only. '+road.id+' appears in '+affected.length+' open mission route(s).',...affected.slice(0,8).map(m=>{
        const replacement=next.missions.find(item=>item.request===m.request&&open(item))
        if(!replacement || replacement.status==='held') return m.id+' would '+(replacement?'be held.':'return to the queue.')
        return m.id+' would '+(m.id!==replacement.id?'be reassigned to '+replacement.id+' with ':'reroute with ')+
          replacement.route.minutes+' minutes remaining, previously '+m.route.minutes+'.'
      })]
    }
    case 'supplies': {
      const supply=supplies.find(s=>question.toLowerCase().includes(s.toLowerCase()))
      const request=pending.find(r=>!supply||r.supply===supply)??demand(state.requests.filter(r=>!supply||r.supply===supply))[0]
      if(request) return [request.id+' to '+siteLabel(state,request.site)+' needs '+request.units+' '+request.supply.toLowerCase()+' units.',
        ...supplySources(state,request).map(hub=>siteLabel(state,hub.site)+' has '+hub.available+' unreserved and '+hub.held+
          ' reserved units. '+(hub.minutes===undefined?'No delivery corridor.':hub.minutes+' min estimated from hub.'))]
      return forecast(state).map(item=>item.supply+' has '+item.available+' units free across the network. No matching request was found.')
    }
    case 'shortage': {
      const rows=forecast(state)
      return ['Forecast assumes the observed simulation pickup rate continues for three steps after current queued demand.',
        ...rows.map(row=>row.supply+': '+row.available+' free, '+row.pending+' pending, '+row.replenishment+
          ' additional units suggested. '+(row.steps===undefined?'No recorded pickup rate.':row.steps.toFixed(1)+' simulated steps of cover after the queue.'))]
    }
    case 'contingency': {
      const options=alternatives(state)
      return options.length?options:['No unresolved recovery or shortage decisions in the current simulation.']
    }
  }
}
