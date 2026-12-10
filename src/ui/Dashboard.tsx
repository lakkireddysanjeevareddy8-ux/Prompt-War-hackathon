import { Activity, ArrowUpRight, Box, CircleAlert, CloudRain, Radio, Route, Truck } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { open, supplies, type State } from '../model'
import { environment } from '../orchestrator'
import { reserved } from '../agents/inventory'
import { MapPanel } from './MapPanel'
import { MissionList, type Send } from './Missions'
import { Feed } from './Intelligence'
import { LiveWeather, type useWeather } from './Monitoring'
const SupplyPlot=lazy(()=>import('./SupplyPlot'))

export function Metrics({state}:{state:State}) {
  const operational=state.vehicles.filter(v=>!v.broken).length
  const delivered=state.missions.filter(m=>m.status==='delivered')
  const deliveredRequests=new Set(delivered.map(m=>m.request))
  const units=state.requests.reduce((sum,r)=>sum+(deliveredRequests.has(r.id)?r.units:0),0)
  const active=state.missions.filter(m=>m.status==='active').length
  const {excluded,exposed}=environment(state)
  const metrics=[
    {label:'Open missions',value:state.missions.filter(open).length,detail:`${active} en route`,icon:Route,color:'teal'},
    {label:'Operational fleet',value:`${operational} / ${state.vehicles.length}`,detail:`${state.vehicles.length-operational} out of service`,icon:Truck,color:'blue'},
    {label:'Restricted roads',value:excluded.size,detail:`${exposed.size} weather exclusions`,icon:CircleAlert,color:'amber'},
    {label:'Units delivered',value:units,detail:`${delivered.length} verified deliveries`,icon:Box,color:'teal'},
  ]
  return <dl className="metrics" aria-label="Operational metrics">{metrics.map(m=><div key={m.label} className="panel metric"><dt><span className={`metric-icon ${m.color}`}><m.icon size={16}/></span>{m.label}</dt><dd><strong>{m.value}</strong><small>{m.detail}</small></dd></div>)}</dl>
}
function SupplyChart({state}:{state:State}) {
  const data=supplies.map(supply=>{
    const stock=state.warehouses.reduce((n,w)=>n+w.stock[supply],0)
    const committed=state.warehouses.reduce((n,w)=>n+reserved(state,w.site,supply),0)
    return {supply,Available:stock-committed,Reserved:committed}
  })
  return <section className="panel"><header className="panel-head"><div><h2><Box size={17}/> Supply readiness</h2><p>Available and reserved units across both hubs</p></div></header>
    <div className="chart"><Suspense fallback={<p className="empty" role="status">Loading supply chart…</p>}><SupplyPlot data={data}/></Suspense></div>
    <div className="chart-key">{data.map(item=><span key={item.supply}>{item.supply} <strong>{item.Available}</strong> free · {item.Reserved} held</span>)}</div>
  </section>
}
export function Dashboard({state,send,onIntelligence,onSimulation,weather}:{state:State;send:Send;onIntelligence:()=>void;onSimulation:()=>void;weather:ReturnType<typeof useWeather>}) {
  return <div className="stack command-centre">
    <Metrics state={state}/>
    <div className="command-grid"><MapPanel state={state}/><aside className="stack command-aside">
      <section className="panel incident"><header className="panel-head"><div><h2><CloudRain size={17}/> Flood bulletin</h2><p>Simulated incident · Andhra Pradesh</p></div><span className="pill amber">TRAINING</span></header>
        <div className="incident-body"><div><strong>{state.rain}<span> mm</span></strong><small>Rainfall scenario</small></div><div><strong>{environment(state).exposed.size}</strong><small>Flooded links</small></div></div>
        <button className="text-btn" onClick={onSimulation}>Open simulation lab <ArrowUpRight size={14}/></button>
      </section>
      <section className="panel"><header className="panel-head"><div><h2><Activity size={17}/> Swarm activity</h2><p>Agent decisions from the dispatch engine</p></div><Radio className="teal" size={16}/></header>
        <Feed state={state} limit={4}/><button className="text-btn" onClick={onIntelligence}>View decision log <ArrowUpRight size={14}/></button>
      </section>
    </aside></div>
    <div className="command-grid command-secondary"><MissionList state={state} send={send} compact/><div className="stack"><SupplyChart state={state}/><LiveWeather monitor={weather} state={state} send={send}/></div></div>
  </div>
}
