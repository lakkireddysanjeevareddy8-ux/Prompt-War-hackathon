import { useEffect, useState } from 'react'
import { CloudSun, FileText, RefreshCw } from 'lucide-react'
import type { WeatherResult } from '../../server/integrations'
import type { State } from '../model'
import { freshObservation, regionalRisk } from '../agents/fieldWeather'
import type { Send } from './Missions'
import type { Briefing, Counts } from '../../shared/briefing'
import { getBriefing, getWeather } from '../services/monitoring'

export function useWeather(state:State,send:Send) {
  const [reading,setReading]=useState<WeatherResult>()
  const [revision,refresh]=useState(0)
  const [loading,setLoading]=useState(true)
  useEffect(()=>{
    const controller=new AbortController()
    const update=async()=>{
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(9500)])
      const result=await getWeather(signal)
      if (!controller.signal.aborted){setReading(result);setLoading(false)}
    }
    void update()
    const timer=window.setInterval(()=>void update(),300_000)
    return ()=>{controller.abort();window.clearInterval(timer)}
  },[revision])
  useEffect(()=>{
    if (!state.weatherAssist || reading?.source!=='live' || !freshObservation(reading) ||
        state.observation?.observedAt===reading.observedAt) return
    const {observedAt,rain,wind,code}=reading
    send({type:'observation',value:{observedAt,rain,wind,code}})
  },[reading,state.weatherAssist,state.observation,send])
  useEffect(()=>{
    if (!state.observation) return
    const remaining=Date.parse(state.observation.observedAt)+30*60_000-Date.now()+20
    const timer=window.setTimeout(()=>send({type:'plan'}),Math.max(0,remaining))
    return ()=>window.clearTimeout(timer)
  },[state.observation,send])
  return {reading,loading,refresh:()=>{setLoading(true);refresh(i=>i+1)}}
}
export function LiveWeather({monitor,state,send}:{monitor:ReturnType<typeof useWeather>;state:State;send:Send}) {
  const {reading,loading,refresh}=monitor
  const risk=regionalRisk(reading?.source==='live'&&freshObservation(reading)?reading:undefined)
  return <section className="panel"><header className="panel-head"><div><h2><CloudSun size={17}/> Vijayawada weather</h2><p>Open-Meteo · regional model conditions</p></div>
    <button className="icon-btn" aria-label="Refresh live weather" title="Refresh live weather" disabled={loading} onClick={refresh}><RefreshCw size={15}/></button></header>
    <div className="monitor-copy" role="status">
      {loading?'Checking live weather…':reading?.source==='live'||reading?.source==='stale'?<>
        <span className={`pill ${reading.source==='live'?'teal':'amber'}`}>{reading.source==='live'?'LIVE MODEL':'CACHED READING'}</span>
        <strong>{reading.temperature} °C · {reading.rain} mm precipitation · {reading.wind} km/h wind</strong>
        <small>As of {new Date(reading.observedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · simulation rainfall is independent</small>
      </>:<><span className="pill amber">UNAVAILABLE</span><small>The simulation is running on its own rainfall inputs.</small></>}
      <small>{risk.level}. {risk.advice}</small>
    </div>
    <div className="monitor-copy">
      <label className="toggle"><input type="checkbox" checked={Boolean(state.weatherAssist)} onChange={e=>send({type:'weather-assist',value:e.target.checked})}/> Assist planning with live regional weather</label>
      <small>{state.observation?`Applied model reading: ${new Date(state.observation.observedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST.`:'Simulated travel-time inputs active.'} Model readings can add travel-time padding. Road restrictions still come from the scenario or an operator.</small>
    </div>
  </section>
}
export function BriefingPanel({counts}:{counts:Counts}) {
  const [briefing,setBriefing]=useState<{ result: Briefing; counts: Counts }>()
  const [loading,setLoading]=useState(false)
  const current=briefing&&JSON.stringify(counts)===JSON.stringify(briefing.counts)?briefing.result:undefined
  return <section className="panel"><header className="panel-head"><div><h2><FileText size={17}/> Incident briefing</h2><p>Advisory summary of simulation metrics</p></div>
    <button className="secondary" disabled={loading} onClick={async()=>{
      setLoading(true)
      try {setBriefing({result:await getBriefing(counts),counts})}
      finally {setLoading(false)}
    }}>{loading?'Generating…':'Generate briefing'}</button></header>
    <div className="monitor-copy" role="status">{current?<><span className="pill teal">{current.source==='gemini'?'GOOGLE GEMINI':'DETERMINISTIC SUMMARY'}</span><p>{current.text}</p></>:
      <small>{loading?'Summarizing the current simulation.':'Generate a briefing from the current incident metrics.'}</small>}</div>
  </section>
}
