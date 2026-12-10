import { deterministicBriefing, type Briefing, type Counts } from '../../shared/briefing'
import type { WeatherResult } from '../../server/integrations'
import { validObservation } from '../agents/fieldWeather'
async function query(path: string,signal: AbortSignal) {
  const response=await fetch(path,{signal,headers:{Accept:'application/json'}})
  if (!response.ok) throw new Error('Service unavailable')
  return response.json() as Promise<unknown>
}
export async function getWeather(signal: AbortSignal): Promise<WeatherResult> {
  try {
    const data=await query('/api/weather',signal) as WeatherResult
    if ((data?.source==='live'||data?.source==='stale')&&validObservation(data)&&Number.isFinite(data.temperature)) return data
  } catch { /* The simulation continues with its own weather inputs. */ }
  return {source:'unavailable'}
}
export async function getBriefing(c: Counts): Promise<Briefing> {
  const queryString=new URLSearchParams({open:String(c.open),held:String(c.held),delivered:String(c.delivered),
    restricted:String(c.restricted),stopped:c.stopped?'1':'0'})
  try {
    const data=await query('/api/briefing?'+queryString,AbortSignal.timeout(7500)) as Briefing
    if ((data?.source==='gemini'||data?.source==='deterministic') && typeof data.text==='string') return data
  } catch { /* Use the same briefing logic when the server is unavailable. */ }
  return deterministicBriefing(c)
}
