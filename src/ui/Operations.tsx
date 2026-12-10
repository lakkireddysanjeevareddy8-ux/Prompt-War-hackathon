import { useState } from 'react'
import { ArrowRight, CloudRain, FlaskConical, Package, Plus, Route, Truck } from 'lucide-react'
import { supplies, open, type Event, type State, type Supply, type Urgency } from '../model'
import { reserved } from '../agents/inventory'
import { demand, score } from '../agents/demand'
import { environment } from '../orchestrator'
import { siteName, status, type Send } from './Missions'
import { RequestIntake } from './RequestIntake'
import { FieldPosition } from './FieldPosition'
import { forecast } from '../agents/forecast'
import { useOperations } from '../store'

export function Fleet({state,send}:{state:State;send:Send}) {
  return <section className="panel"><header className="panel-head"><div><h2><Truck size={17}/> Response fleet</h2><p>Simulated positions follow the scenario. A GPS report is a separate one-time device reading.</p></div></header>
    {state.vehicles.map(v=>{
      const m=state.missions.find(m=>open(m)&&m.vehicle===v.id)
      return <article className="data-row" key={v.id}><div><strong>{v.name}</strong><small>{v.id} · {siteName(state,v.site)} · {v.capacity} units</small></div><span className={`pill ${v.broken?'red':m?'amber':'teal'}`}>{v.broken?'Out of service':m?m.id:'Available'}</span>
        <button className="secondary" onClick={()=>send({type:'vehicle',id:v.id,broken:!v.broken})}>{v.broken?'Restore vehicle':'Simulate breakdown'}</button><FieldPosition state={state} id={v.id} send={send}/></article>
    })}
  </section>
}
export function Inventory({state,send}:{state:State;send:Send}) {
  return <div className="stack"><div className="split">{state.warehouses.map(w=><section className="panel" key={w.site}><header className="panel-head"><div><h2><Package size={17}/> {siteName(state,w.site)}</h2><p>On-hand counts and mission reservations</p></div></header>
    {supplies.map(supply=><StockRow key={supply} site={w.site} supply={supply} state={state} send={send}/>)}</section>)}</div>
    <section className="panel"><header className="panel-head"><div><h2>Supply depletion forecast</h2><p>Scenario estimate using unreserved stock, uncovered requests and average units picked up per simulation step.</p></div></header>
    {forecast(state).map(row=><div className="data-row" key={row.supply}><div><strong>{row.supply}</strong><small>{row.available} unreserved · {row.pending} pending · {row.rate.toFixed(1)} units per step</small>
      <small>{row.steps===undefined?'No consumption history yet':`Estimated runway after pending demand: ${row.steps.toFixed(1)} simulation steps`}</small></div>
      {row.replenishment>0&&<span className="pill amber">Recommend replenishing {row.replenishment} units</span>}</div>)}
    <p className="empty">Recommendation assumes no new arrivals and a three-step buffer at the historical average. It creates no automatic replenishment mission.</p></section>
  </div>
}
function StockRow({site,supply,state,send}:{site:string;supply:Supply;state:State;send:Send}) {
  const stock=state.warehouses.find(w=>w.site===site)!.stock[supply]
  const held=reserved(state,site,supply)
  const [draft,setDraft]=useState('')
  return <form className="data-row" onSubmit={e=>{
    e.preventDefault()
    if(send({type:'stock',site,supply,units:Number(draft)}))setDraft('')
  }}><div><strong>{supply}</strong><small>{stock} on hand · {held} reserved · {stock-held} available</small></div><label><span className="sr-only">New {supply} count</span><input required type="number" min={0} max={100000} step={1} placeholder={String(stock)} value={draft} onChange={e=>setDraft(e.target.value)}/></label><button className="secondary">Update count</button></form>
}
const urgency = {1:'Standard',2:'High',3:'Critical'}
export function Requests({state,send}:{state:State;send:Send}) {
  return <div className="stack"><RequestIntake state={state} send={send}/><div className="request-layout"><section className="panel"><header className="panel-head"><div><h2>Relief queue</h2><p>Ranked by urgency and affected population</p></div></header>
    {demand(state.requests).map(r=>{
      const m=state.missions.find(m=>m.request===r.id&&m.status!=='released')
      return <article className="data-row" key={r.id}><div><strong>{siteName(state,r.site)}</strong><small>{r.id} · {r.units} {r.supply.toLowerCase()} · {r.people} people · score {score(r)}</small><small className={r.reason?'amber':''}>{m?status[m.status]:r.reason??'Queued'}</small></div>
      <label><span className="sr-only">Urgency for {r.id}</span><select disabled={Boolean(m&&m.status!=='approval')} value={r.urgency} onChange={e=>send({type:'priority',id:r.id,urgency:Number(e.target.value) as Urgency})}>{Object.entries(urgency).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></article>
    })}
  </section><section className="panel"><header className="panel-head"><h2><Plus size={17}/> New relief request</h2></header>
    <form className="stack-form" onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget
      const data=new FormData(form)
      if(send({type:'request',value:{site:String(data.get('site')),supply:String(data.get('supply')) as Supply,units:Number(data.get('units')),people:Number(data.get('people')),urgency:Number(data.get('urgency')) as Urgency}})) form.reset()
    }}>
      <label>Destination<select name="site">{state.sites.filter(s=>s.kind==='camp'||s.kind==='hospital').map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Supply<select name="supply">{supplies.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Units<input required name="units" type="number" min={1} max={100000}/></label>
      <label>Affected people<input required name="people" type="number" min={1} max={100000}/></label>
      <label>Urgency<select name="urgency">{Object.entries(urgency).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <button className="primary">Submit request</button>
    </form>
  </section></div></div>
}
function scenarioMetrics(state:State) {
  const hub=state.warehouses.find(w=>w.site==='west')
  return [
    {label:'Road restrictions',value:environment(state).excluded.size,tone:'red'},
    {label:'Vehicles operational',value:state.vehicles.filter(v=>!v.broken).length,tone:'blue'},
    {label:'Missions on hold',value:state.missions.filter(m=>m.status==='held').length,tone:'amber'},
    {label:'Gollapudi water available',value:(hub?.stock.Water??0)-reserved(state,'west','Water'),tone:'teal'},
  ]
}

export function Simulation({state,send,reset}:{state:State;send:Send;reset:()=>void}) {
  const [rain,setRain]=useState('')
  const [confirmReset,setConfirmReset]=useState(false)
  const [impact,setImpact]=useState<{label:string;before:ReturnType<typeof scenarioMetrics>;after:ReturnType<typeof scenarioMetrics>;events:string[]}>()
  const env=environment(state)
  const displayed=impact?.after??scenarioMetrics(state)
  function run(label:string,event:Event) {
    if (!send(event)) return false
    const updated=useOperations.getState().state
    setImpact({label,before:scenarioMetrics(state),after:scenarioMetrics(updated),
      events:updated.audit.filter(entry=>entry.seq>state.seq).slice(-3).map(entry=>entry.text)})
    return true
  }
  return <div className="stack simulation">
    <section className="panel scenario-impact" aria-labelledby="impact-title">
      <header className="panel-head"><div><h2 id="impact-title"><FlaskConical size={17}/> {impact?'Scenario impact':'Scenario baseline'}</h2><p>{impact?`${impact.label} · before and after`:'Apply a disruption to compare the real changes.'}</p></div>
        {impact&&<span className="pill amber"><i/>Exercise applied</span>}</header>
      <dl className="impact-metrics" aria-live="polite">{displayed.map(({label,value,tone},index)=>{
        const previous=impact?.before[index].value
        const delta=previous===undefined?0:value-previous
        return <div key={label} className="impact-metric"><dt>{label}</dt><dd>{previous!==undefined&&<><span aria-label={`Before: ${previous}`}>{previous}</span><ArrowRight size={14} aria-hidden="true"/></>}<strong className={tone} aria-label={previous===undefined?undefined:`After: ${value}`}>{value}</strong></dd>
          {impact&&<dd className="impact-delta"><small>{delta===0?'No change':`${delta>0?'+':''}${delta} change`}</small></dd>}</div>
      })}</dl>
      {impact&&impact.events.length>0&&<ul className="impact-events" aria-label="Latest effects">{impact.events.map((event,index)=><li key={index}>{event}</li>)}</ul>}
    </section>
    <div className="split simulation-actions"><section className="panel"><header className="panel-head"><div><h2><FlaskConical size={17}/> Scenario controls</h2><p>Each event goes through the swarm orchestrator.</p></div></header>
    <div className="stack-form">
      <div className="weather"><CloudRain size={27}/><div><strong>{state.rain} mm</strong><small>Simulated rainfall · {env.exposed.size} flooded links</small></div></div>
      <form className="inline-form" onSubmit={e=>{e.preventDefault();if(run('Custom rainfall',{type:'rain',value:Number(rain)}))setRain('')}}><label>Rainfall in mm<input required type="number" min={0} max={300} value={rain} placeholder={String(state.rain)} onChange={e=>setRain(e.target.value)}/></label><button className="primary">Apply rainfall</button></form>
      <div className="scenario-presets" aria-label="Disruption presets">
        <button className="scenario-button" onClick={()=>run('Budameru flood',{type:'rain',value:85})}><CloudRain size={17}/><span>Budameru flood · 85 mm</span><ArrowRight size={14}/></button>
        <button className="scenario-button" onClick={()=>run('Severe rainfall',{type:'rain',value:120})}><CloudRain size={17}/><span>Severe rainfall · 120 mm</span><ArrowRight size={14}/></button>
        <button className="scenario-button" onClick={()=>run('Gollapudi water shortage',{type:'stock',site:'west',supply:'Water',units:0})}><Package size={17}/><span>Exhaust Gollapudi water stock</span><ArrowRight size={14}/></button>
        <button className="scenario-button" onClick={()=>{
          const broken=!state.vehicles.find(v=>v.id==='V01')?.broken
          run(broken?'Falcon 01 breakdown':'Falcon 01 restored',{type:'vehicle',id:'V01',broken})
        }}><Truck size={17}/><span>Toggle Falcon 01 breakdown</span><ArrowRight size={14}/></button>
      </div>
      <button className="danger" onClick={()=>setConfirmReset(true)}>Reset scenario</button>
      {confirmReset&&<div className="reset-box" role="group" aria-label="Confirm simulation reset"><p>This clears local missions, requests and audit history.</p><div className="row-actions"><button className="danger" onClick={()=>{reset();setImpact(undefined);setConfirmReset(false)}}>Confirm reset</button><button className="secondary" onClick={()=>setConfirmReset(false)}>Cancel</button></div></div>}
    </div>
  </section><section className="panel"><header className="panel-head"><div><h2><Route size={17}/> Road restrictions</h2><p>Manual closures and weather exclusions</p></div></header>
    {state.roads.map(r=><article className="data-row" key={r.id}><div><strong>{r.id}</strong><small>{r.closed?'Operator closure':env.exposed.has(r.id)?'Flooded':'Open'} · {r.minutes} min nominal</small></div><button className={r.closed?'secondary':'danger'} onClick={()=>run(`${r.closed?'Reopened':'Closed'} ${r.id}`,{type:'road',id:r.id,closed:!r.closed})}>{r.closed?'Reopen':'Close road'}<span className="sr-only"> {r.id}</span></button></article>)}
  </section></div></div>
}
