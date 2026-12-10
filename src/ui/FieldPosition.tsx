import { useEffect, useState } from 'react'
import { LocateFixed } from 'lucide-react'
import type { State } from '../model'
import { positionStale } from '../agents/fieldWeather'
import type { Send } from './Missions'

export function FieldPosition({state,id,send}:{state:State;id:string;send:Send}) {
  const [notice,setNotice]=useState('')
  const [pending,setPending]=useState(false)
  const [now,setNow]=useState(Date.now)
  const reading=state.fieldPositions?.[id]
  useEffect(()=>{
    if (!reading) return
    const timer=setInterval(()=>setNow(Date.now()),30_000)
    return ()=>clearInterval(timer)
  },[reading])
  function report() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setNotice('GPS is unavailable here. Use localhost or a secure HTTPS connection.')
      return
    }
    setPending(true)
    setNotice('Waiting for device location permission.')
    navigator.geolocation.getCurrentPosition(position=>{
      const {latitude,longitude,accuracy}=position.coords
      const at=new Date(position.timestamp).toISOString()
      const recorded=send({type:'field-position',id,value:{lat:latitude,lng:longitude,accuracy,at}})
      setNow(Date.now());setPending(false)
      setNotice(recorded?'Device location saved locally.':'The device location could not be saved.')
    },error=>{
      setPending(false)
      setNotice(error.code===1?'Location permission was denied.':error.code===3?'The GPS request timed out.':'Device location is unavailable.')
    },{maximumAge:0,timeout:10_000})
  }
  return <div className="field-position">
    <button className="secondary" onClick={report} disabled={pending} aria-label={`Report device GPS for ${id}`}><LocateFixed size={15}/> Report device GPS</button>
    {reading?<small><strong>{positionStale(reading,now)?'Stale GPS report':'Recent GPS report'}</strong> · {reading.lat.toFixed(5)}, {reading.lng.toFixed(5)} · ±{Math.ceil(reading.accuracy)} m · <time dateTime={reading.at}>{new Date(reading.at).toLocaleString()}</time></small>:<small>No field GPS report</small>}
    {notice&&<small role="status">{notice}</small>}
  </div>
}
