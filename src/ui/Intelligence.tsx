import { useState } from 'react'
import { Activity, ArrowLeft, ArrowRight, Bot, CloudRain, ClipboardCheck, Download, ListChecks, Package, Route, ShieldCheck, Truck } from 'lucide-react'
import type { Agent, State } from '../model'
import { MapPanel } from './MapPanel'
import { BriefingPanel } from './Monitoring'
import { environment } from '../orchestrator'
import { open } from '../model'

const agents = [
  {name:'Weather',title:'Weather Intelligence',icon:CloudRain,description:'Evaluates rainfall thresholds and estimates road slowdown.'},
  {name:'Demand',title:'Demand Assessment',icon:ListChecks,description:'Ranks requests by urgency and affected population.'},
  {name:'Inventory',title:'Inventory Management',icon:Package,description:'Checks available stock and maintains reservations.'},
  {name:'Routing',title:'Route Optimization',icon:Route,description:'Finds the lowest travel-time path through open roads.'},
  {name:'Fleet',title:'Fleet Coordination',icon:Truck,description:'Assigns capacity, tracks progress and handles breakdowns.'},
  {name:'Safety',title:'Risk and Safety',icon:ShieldCheck,description:'Excludes restricted edges and holds stranded cargo.'},
  {name:'Verification',title:'Delivery Verification',icon:ClipboardCheck,description:'Validates arrival before accepting a receipt reference.'},
] as const
export function Feed({state,limit=6,filter}:{state:State;limit?:number;filter?:Agent}) {
  const entries=state.audit.filter(e=>!filter||e.agent===filter).slice(-limit).reverse()
  return entries.length?<ol className="feed">{entries.map(e=><li key={e.seq}>
    <span className={`feed-icon ${e.agent==='Safety'?'red':e.agent==='Weather'?'amber':'teal'}`}>{e.agent==='Safety'?<ShieldCheck size={14}/>:e.agent==='Weather'?<CloudRain size={14}/>:<Bot size={14}/>}</span>
    <div><strong>{e.agent}</strong><small>{e.text}</small></div><time>#{e.seq}</time>
  </li>)}</ol>:<p className="empty">No decisions recorded for this filter.</p>
}
export function Intelligence({state}:{state:State}) {
  const [filter,setFilter]=useState<Agent>()
  return <><div className="agent-grid">{agents.map(({name,title,icon:Icon,description})=><button className="panel agent-card" key={name} aria-pressed={filter===name} onClick={()=>setFilter(filter===name?undefined:name)}>
    <Icon size={19} className="teal"/><strong>{title}</strong><small>{description}</small><span className="pill teal">{state.audit.filter(e=>e.agent===name).length} logged decisions</span>
  </button>)}</div><section className="panel"><header className="panel-head"><h2><Activity size={17}/> {filter??'Swarm'} decision log</h2>{filter&&<button className="secondary" onClick={()=>setFilter(undefined)}>Show all</button>}</header><Feed state={state} limit={40} filter={filter}/></section></>
}
function exportAudit(state:State) {
  const blob=new Blob([JSON.stringify({source:'simulation',tick:state.tick,audit:state.audit},null,2)],{type:'application/json'})
  const href=URL.createObjectURL(blob)
  const link=document.createElement('a')
  link.href=href
  link.download='resq-swarm-audit.json'
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(href),1000)
}
export function Reports({state}:{state:State}) {
  const [selected,setSelected]=useState('')
  const [index,setIndex]=useState(0)
  const entries=state.audit.filter(e=>e.mission?.id===selected)
  const current=entries[index]
  return <div className="stack"><BriefingPanel counts={{open:state.missions.filter(open).length,held:state.missions.filter(m=>m.status==='held').length,delivered:state.missions.filter(m=>m.status==='delivered').length,restricted:environment(state).excluded.size,stopped:state.stopped}}/><section className="panel"><header className="panel-head"><div><h2>Mission replay</h2><p>Step through historical routes and decisions against the current network.</p></div><button className="secondary" onClick={()=>exportAudit(state)}><Download size={15}/> Export audit</button></header>
    <div className="replay-controls"><label>Mission<select aria-label="Mission" value={selected} onChange={event=>{setSelected(event.target.value);setIndex(0)}}><option value="">Select a mission</option>{state.missions.map(m=><option key={m.id}>{m.id}</option>)}</select></label>
    {current&&<div className="row-actions" role="group" aria-label="Replay controls"><button className="icon-btn" aria-label="Previous decision" disabled={!index} onClick={()=>setIndex(index-1)}><ArrowLeft size={16}/></button><span>{index+1} / {entries.length}</span><button className="icon-btn" aria-label="Next decision" disabled={index+1>=entries.length} onClick={()=>setIndex(index+1)}><ArrowRight size={16}/></button></div>}</div>
    {current&&<p className="empty" role="status"><strong>Step {current.tick} · {current.agent}</strong> · {current.text}</p>}
  </section>
  {current?.mission&&<MapPanel state={state} replay={current.mission}/>}
  <section className="panel"><header className="panel-head"><div><h2>Operational audit</h2><p>{state.seq} total events · {state.audit.length} retained · latest 30 shown</p></div></header><Feed state={state} limit={30}/></section></div>
}
