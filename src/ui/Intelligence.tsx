import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Activity, ArrowLeft, ArrowRight, CloudRain, ClipboardCheck, Download, ListChecks, Package, Route, ShieldCheck, Truck } from 'lucide-react'
import type { Agent, Entry, State } from '../model'
import { MapPanel } from './MapPanel'
import { BriefingPanel } from './Monitoring'
import { environment } from '../orchestrator'
import { open } from '../model'
import { Copilot } from './Copilot'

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
  const latestSeen=useRef(state.seq)
  const reduced=useReducedMotion()
  const previous=latestSeen.current
  useEffect(()=>{latestSeen.current=state.seq},[state.seq])
  return entries.length?<ol className="feed">{entries.map(e=>{
    const Icon=agents.find(agent=>agent.name===e.agent)?.icon??Activity
    const fresh=e.seq>previous&&!reduced
    return <motion.li key={e.seq} initial={fresh?{opacity:.45,x:-4}:false} animate={{opacity:1,x:0}} transition={{duration:.22}}>
      <span className={`feed-icon ${e.agent==='Safety'?'red':e.agent==='Weather'?'amber':'teal'}`}><Icon size={14}/></span>
      <div className="feed-copy"><div className="feed-heading"><strong>{e.agent}</strong><span>Step {e.tick}{e.mission?` · ${e.mission.id}`:''}</span></div><small>{e.text}</small></div>
      <span className="feed-sequence" aria-label={`Event ${e.seq}`}>#{e.seq}</span>
    </motion.li>
  })}</ol>:<p className="empty">No decisions recorded for this filter.</p>
}
export function Intelligence({state}:{state:State}) {
  const [filter,setFilter]=useState<Agent>()
  const activity=useMemo(()=>{
    const index=new Map<Agent,{count:number;latest:Entry}>()
    for(const entry of state.audit) index.set(entry.agent,{count:(index.get(entry.agent)?.count??0)+1,latest:entry})
    return index
  },[state.audit])
  return <div className="stack">
    <section className="panel agents-panel" aria-labelledby="agents-title">
      <header className="panel-head"><div><h2 id="agents-title"><Activity size={17}/> Agent activity</h2><p>Filter the shared decision log by agent.</p></div>
        <span className="panel-count">{state.audit.length} retained events</span></header>
      <div className="agent-grid">{agents.map(({name,title,icon:Icon,description})=>{
        const entry=activity.get(name)
        return <button className="agent-card" key={name} aria-pressed={filter===name} onClick={()=>setFilter(filter===name?undefined:name)}>
          <span className="agent-card-top"><span className="metric-icon teal"><Icon size={17}/></span><span className="agent-count">{entry?.count??0} events</span></span>
          <strong>{title}</strong><small>{description}</small>
          <span className="agent-last"><i className={entry?'recorded':''}/>{entry?`Last logged · step ${entry.latest.tick}${entry.latest.mission?` · ${entry.latest.mission.id}`:''}`:'No retained activity'}</span>
        </button>
      })}</div>
    </section>
    <section className="panel"><header className="panel-head"><div><h2><Activity size={17}/> {filter??'Swarm'} decision log</h2><p>Simulation steps and mission IDs connect related agent decisions.</p></div>{filter&&<button className="secondary" onClick={()=>setFilter(undefined)}>Show all</button>}</header><Feed state={state} limit={40} filter={filter}/></section>
  </div>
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
  const position=Math.min(index,Math.max(0,entries.length-1))
  const current=entries[position]
  return <div className="stack"><Copilot state={state}/><BriefingPanel counts={{open:state.missions.filter(open).length,held:state.missions.filter(m=>m.status==='held').length,delivered:state.missions.filter(m=>m.status==='delivered').length,restricted:environment(state).excluded.size,stopped:state.stopped}}/><section className="panel"><header className="panel-head"><div><h2>Mission replay</h2><p>Step through historical routes and decisions against the current network.</p></div><button className="secondary" onClick={()=>exportAudit(state)}><Download size={15}/> Export audit</button></header>
    <div className="replay-controls"><label>Mission<select aria-label="Mission" value={selected} onChange={event=>{setSelected(event.target.value);setIndex(0)}}><option value="">Select a mission</option>{state.missions.map(m=><option key={m.id}>{m.id}</option>)}</select></label>
    {current&&<div className="row-actions" role="group" aria-label="Replay controls"><button className="icon-btn" aria-label="Previous decision" disabled={!position} onClick={()=>setIndex(position-1)}><ArrowLeft size={16}/></button><span>{position+1} / {entries.length}</span><button className="icon-btn" aria-label="Next decision" disabled={position+1>=entries.length} onClick={()=>setIndex(position+1)}><ArrowRight size={16}/></button></div>}</div>
    {current&&<p className="empty" role="status"><strong>Step {current.tick} · {current.agent}</strong> · {current.text}</p>}
    {selected&&!current&&<p className="empty" role="status">No retained events for the selected mission.</p>}
  </section>
  {current?.mission&&<MapPanel state={state} replay={current.mission}/>}
  <section className="panel"><header className="panel-head"><div><h2>Operational audit</h2><p>{state.seq} total events · {state.audit.length} retained · latest 30 shown</p></div></header><Feed state={state} limit={30}/></section></div>
}
