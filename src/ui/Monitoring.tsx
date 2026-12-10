import { useEffect, useState } from 'react'
import { CloudSun, FileText, RefreshCw } from 'lucide-react'
import type { WeatherResult } from '../../server/integrations'
import type { Briefing, Counts } from '../../shared/briefing'
import { getBriefing, getWeather } from '../services/monitoring'

export function LiveWeather() {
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
  return <section className="panel"><header className="panel-head"><div><h2><CloudSun size={17}/> Vijayawada weather</h2><p>Open-Meteo · regional model conditions</p></div>
    <button className="icon-btn" aria-label="Refresh live weather" title="Refresh live weather" disabled={loading} onClick={()=>{setLoading(true);refresh(i=>i+1)}}><RefreshCw size={15}/></button></header>
    <div className="monitor-copy" role="status">
      {loading?'Checking live weather…':reading?.source==='live'||reading?.source==='stale'?<>
        <span className={`pill ${reading.source==='live'?'teal':'amber'}`}>{reading.source==='live'?'LIVE MODEL':'CACHED READING'}</span>
        <strong>{reading.temperature} °C · {reading.rain} mm precipitation · {reading.wind} km/h wind</strong>
        <small>As of {new Date(reading.observedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · simulation rainfall is independent</small>
      </>:<><span className="pill amber">UNAVAILABLE</span><small>The simulation is running on its own rainfall inputs.</small></>}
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
