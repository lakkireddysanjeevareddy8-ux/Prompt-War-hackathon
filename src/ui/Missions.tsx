import { useMemo, useState } from 'react'
import { ArrowRight, Box, Check, ClipboardCheck, Clock3, CircleAlert, Flag, MapPin, Play, Route, Truck } from 'lucide-react'
import { score } from '../agents/demand'
import { environment } from '../orchestrator'
import { open, type Entry, type Event, type Mission, type State } from '../model'
import { alternatives } from '../services/contingency'

export type Send = (event:Event)=>boolean
export const status={approval:'Awaiting approval',active:'Dispatched',held:'On hold',arrived:'Awaiting receipt',delivered:'Delivered',released:'Released'}
export const siteName=(s:State,id:string)=>s.sites.find(site=>site.id===id)?.name??id

const stages=[
  {label:'Dispatch',icon:Truck},
  {label:'Pickup',icon:Box},
  {label:'Arrival',icon:Flag},
  {label:'Receipt',icon:ClipboardCheck},
] as const

function MissionProgress({mission:m}:{mission:Mission}) {
  const done=m.status==='delivered'?4:m.status==='arrived'?3:m.loaded?2:m.status==='active'||m.status==='held'?1:0
  return <ol className="mission-progress" aria-label="Mission milestones">{stages.map(({label,icon:Icon},index)=>{
    const complete=index<done
    const current=index===done&&m.status!=='released'
    const interrupted=current&&m.status==='held'
    return <li key={label} aria-current={current?'step':undefined} className={complete?'complete':interrupted?'interrupted':current?'current':''}>
      <span className="progress-node" aria-hidden="true">{complete?<Check size={14}/>:interrupted?<CircleAlert size={14}/>:<Icon size={14}/>}</span>
      <span>{label}</span><span className="sr-only">, {complete?'complete':interrupted?'on hold':current?'current':'pending'}</span>
    </li>
  })}</ol>
}

export function MissionList({state,send,compact=false}:{state:State;send:Send;compact?:boolean}) {
  const missions=compact?state.missions.filter(open).slice(0,4):[...state.missions].reverse()
  const eventsByMission=useMemo(()=>{
    const events=new Map<string,Entry[]>()
    if (!compact) for (const entry of state.audit) {
      if (!entry.mission) continue
      const id=entry.mission.id
      const list=events.get(id)??[]
      list.push(entry)
      events.set(id,list)
    }
    return events
  },[compact,state.audit])
  const openCount=state.missions.filter(open).length
  const contingencies=compact?[]:alternatives(state)
  return <section className={`panel mission-panel ${compact?'compact-missions':''}`} aria-labelledby="missions-title">
    <header className="panel-head"><div><h2 id="missions-title"><Route size={17}/> {compact?'Mission pipeline':'Dispatch and verification'}</h2><p>{openCount} open missions{!compact?` · ${state.missions.filter(m=>m.status==='held').length} on hold`:''}</p></div>
    <button className={compact?'secondary':'primary'} disabled={state.stopped||!state.missions.some(m=>m.status==='active')} onClick={()=>send({type:'advance'})}><Play size={14}/> Advance step</button></header>
    {contingencies.length>0&&<details className="mission-explanation">
      <summary>Contingency options · {contingencies.length}</summary>
      <ul className="alternatives">{contingencies.map((option,index)=><li key={index}>{option}</li>)}</ul>
    </details>}
    {missions.length?missions.map(m=><MissionRow key={m.id} m={m} state={state} send={send} compact={compact} entries={eventsByMission.get(m.id)}/>):
      <p className="empty">No missions have been assigned.</p>}
  </section>
}

function MissionRow({m,state,send,compact,entries}:{m:Mission;state:State;send:Send;compact:boolean;entries?:Entry[]}) {
  const [proof,setProof]=useState('')
  const r=state.requests.find(r=>r.id===m.request)!
  const vehicle=state.vehicles.find(v=>v.id===m.vehicle)!
  const active=m.status==='active'
  const recent=entries?.slice(-6).reverse()
  const eta=active?`${m.route.minutes} min est.`:undefined
  const tone=m.status==='held'?'red':m.status==='approval'||m.status==='arrived'?'amber':m.status==='released'?'neutral':'teal'
  return <article className={`mission-row ${m.status==='held'?'mission-held':''}`}>
    <div className="mission-main">
      <span className="mission-id">{m.id}</span>
      <div><strong>{siteName(state,r.site)}</strong><small>{vehicle.name} <ArrowRight size={11}/> {r.units} {r.supply.toLowerCase()} units</small></div>
    </div>
    <div className="mission-state"><span className={`pill ${tone}`}><i/>{status[m.status]}</span>
      {eta&&<small className="mission-eta"><Clock3 size={12}/>{eta}</small>}</div>
    {(m.hold||m.proof)&&<small className={`mission-note ${m.hold?'intervention-note':'receipt-note'}`}>{m.hold?<CircleAlert size={15}/>:<ClipboardCheck size={15}/>}<span>{m.hold??'Receipt '+m.proof}</span></small>}
    {!compact&&<>
      <div className="mission-corridor"><MapPin size={15}/><span>{siteName(state,m.route.nodes[0]??vehicle.site)}</span><ArrowRight size={13}/><span>{siteName(state,r.site)}</span>
        <small>{m.route.roads.length} remaining road segment{m.route.roads.length===1?'':'s'}</small></div>
      {m.status!=='released'&&<MissionProgress mission={m}/>}
      <details className="mission-explanation"><summary>Decision explanation for {m.id}</summary>
        <dl className="intake-facts">
          <dt>Priority</dt><dd>Score {m.decision?.priority??score(r)} · urgency tier {r.urgency} · {r.people} affected.</dd>
          <dt>Warehouse</dt><dd>{siteName(state,m.warehouse)} · {r.units} {r.supply.toLowerCase()} units requested{m.decision?` · ${m.decision.available} available at dispatch`:''}.</dd>
          <dt>Vehicle</dt><dd>{vehicle.name} · capacity {vehicle.capacity} units. {m.decision?.allocation}</dd>
          <dt>Route</dt><dd>{m.route.roads.join(' → ')||'No remaining road segments'} · {m.route.minutes} min remaining{m.decision?` · initial ETA ${m.decision.eta} min with ${m.decision.excluded} restricted links excluded`:''}.</dd>
          <dt>Weather and hazards</dt><dd>{m.decision?.weather??'Initial weather context unavailable.'} Current simulated rain: {state.rain} mm. {environment(state).regional.level}.</dd>
          {m.decision?.completion!==undefined&&<><dt>Scenario estimate</dt><dd>{m.decision.completion}% modeled route completion at assignment, based on assumed independent road risks.</dd></>}
          <dt>Operator action</dt><dd>{m.hold??(m.status==='arrived'?'Confirm delivery receipt.':m.status==='approval'?'Approve before dispatch.':state.stopped&&open(m)?'Resume operations when authorized.':'No intervention recorded.')}</dd>
        </dl>
        {m.decision?.alternatives.length ? <ul className="alternatives">{m.decision.alternatives.map((reason,index)=><li key={index}>{reason}</li>)}</ul>:
          <small>{m.decision?'No rejected alternatives recorded.':'Alternative details are unavailable for this older assignment.'}</small>}
      </details>
      {recent?.length?<details className="mission-explanation"><summary>Mission activity <span>{recent.length} recent</span></summary>
        <ol className="mission-history">{recent.map(entry=><li key={entry.seq}><b>Step {entry.tick} · {entry.agent}</b><small>{entry.text}</small></li>)}</ol>
      </details>:null}
      {(m.status==='approval'||(open(m)&&!m.loaded)||m.status==='arrived')&&<div className="row-actions mission-actions">
        {m.status==='approval'&&<button className="primary" disabled={state.stopped} onClick={()=>send({type:'approve',id:m.id})}><Check size={14}/> Approve</button>}
        {open(m)&&!m.loaded&&<button className="secondary" onClick={()=>send({type:'release',id:m.id})}>Return to queue</button>}
        {m.status==='arrived'&&<form className="inline-form" onSubmit={e=>{e.preventDefault();send({type:'confirm',id:m.id,proof})}}>
          <label><span className="sr-only">Receipt reference for {m.id}</span><input required minLength={3} maxLength={80} placeholder="Receipt reference" value={proof} onChange={e=>setProof(e.target.value)}/></label><button className="primary">Confirm delivery</button>
        </form>}
      </div>}
    </>}
  </article>
}
