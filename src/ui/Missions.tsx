import { useState } from 'react'
import { ArrowRight, Check, Play, Route } from 'lucide-react'
import { score } from '../agents/demand'
import { environment } from '../orchestrator'
import { open, type Event, type Mission, type State } from '../model'
export type Send = (event:Event)=>boolean
export const status = {approval:'Awaiting approval',active:'Dispatched',held:'On hold',arrived:'Awaiting receipt',delivered:'Delivered',released:'Released'}
export const siteName = (s:State,id:string) => s.sites.find(site=>site.id===id)?.name ?? id
export function MissionList({state,send,compact=false}:{state:State;send:Send;compact?:boolean}) {
  const missions=compact?state.missions.filter(open).slice(0,4):[...state.missions].reverse()
  return <section className="panel" aria-labelledby="missions-title">
    <header className="panel-head"><div><h2 id="missions-title"><Route size={17}/> {compact?'Mission pipeline':'Dispatch and verification'}</h2><p>{state.missions.filter(open).length} open missions</p></div>
    <button className="secondary" disabled={state.stopped||!state.missions.some(m=>m.status==='active')} onClick={()=>send({type:'advance'})}><Play size={14}/> Advance step</button></header>
    {missions.length?missions.map(m=><MissionRow key={m.id} m={m} state={state} send={send} compact={compact}/>):<p className="empty">No missions have been assigned.</p>}
  </section>
}
function MissionRow({m,state,send,compact}:{m:Mission;state:State;send:Send;compact:boolean}) {
  const [proof,setProof]=useState('')
  const r=state.requests.find(r=>r.id===m.request)!
  const vehicle=state.vehicles.find(v=>v.id===m.vehicle)!
  return <article className="mission-row">
    <div className="mission-main"><span className="mission-id">{m.id}</span><div><strong>{siteName(state,r.site)}</strong><small>{vehicle.name} <ArrowRight size={11}/> {r.units} {r.supply.toLowerCase()} units</small></div></div>
    <div className="mission-state"><span className={`pill ${m.status==='held'?'red':m.status==='approval'||m.status==='arrived'?'amber':'teal'}`}>{status[m.status]}</span>
    {m.status==='active'&&<small>{m.route.minutes} min est.</small>}</div>
    {(m.hold||m.proof)&&<small className="mission-note">{m.hold??'Receipt '+m.proof}</small>}
    {!compact&&<details className="mission-explanation"><summary>Decision explanation for {m.id}</summary>
      <dl className="intake-facts">
        <dt>Priority</dt><dd>Score {m.decision?.priority??score(r)} · urgency tier {r.urgency} · {r.people} affected.</dd>
        <dt>Warehouse</dt><dd>{siteName(state,m.warehouse)} · {r.units} {r.supply.toLowerCase()} units requested{m.decision?` · ${m.decision.available} available at dispatch`:''}.</dd>
        <dt>Vehicle</dt><dd>{vehicle.name} · capacity {vehicle.capacity} units{m.decision?' · shortest feasible total travel time, with smaller capacity preferred at equal ETA':''}.</dd>
        <dt>Route</dt><dd>{m.route.roads.join(' → ')||'No remaining road segments'} · {m.route.minutes} min remaining{m.decision?` · initial ETA ${m.decision.eta} min with ${m.decision.excluded} restricted links excluded`:''}.</dd>
        <dt>Weather and hazards</dt><dd>{m.decision?.weather??'Initial weather context unavailable.'} Current simulated rain: {state.rain} mm. {environment(state).regional.level}.</dd>
        <dt>Operator action</dt><dd>{m.hold??(m.status==='arrived'?'Confirm delivery receipt.':m.status==='approval'?'Approve before dispatch.':state.stopped&&open(m)?'Resume operations when authorized.':'No intervention recorded.')}</dd>
      </dl>
      {m.decision?.alternatives.length ? <ul className="alternatives">{m.decision.alternatives.map((reason,index)=><li key={index}>{reason}</li>)}</ul>:
        <small>{m.decision?'No rejected alternatives recorded.':'Alternative details are unavailable for this older assignment.'}</small>}
    </details>}
    {!compact&&<div className="row-actions">
      {m.status==='approval'&&<button className="primary" disabled={state.stopped} onClick={()=>send({type:'approve',id:m.id})}><Check size={14}/> Approve</button>}
      {open(m)&&!m.loaded&&<button className="secondary" onClick={()=>send({type:'release',id:m.id})}>Return to queue</button>}
      {m.status==='arrived'&&<form className="inline-form" onSubmit={e=>{e.preventDefault();send({type:'confirm',id:m.id,proof})}}>
        <label><span className="sr-only">Receipt reference for {m.id}</span><input required minLength={3} maxLength={80} placeholder="Receipt reference" value={proof} onChange={e=>setProof(e.target.value)}/></label><button className="primary">Confirm delivery</button>
      </form>}
    </div>}
  </article>
}
