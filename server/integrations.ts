import { deterministicBriefing, type Counts, type Briefing } from '../shared/briefing.ts'
export type WeatherReading = { source: 'live' | 'stale'; observedAt: string; temperature: number; rain: number; wind: number; code?: number }
export type WeatherResult = WeatherReading | { source: 'unavailable' }
type Fetch = typeof fetch

export const defaultGeminiModel='gemini-flash-lite-latest'
export function resolveGeminiModel(value?:string) {
  const configured=value?.trim()
  if (!configured) return {model:defaultGeminiModel,source:'default'}
  const model=configured.replace(/^(["'])(.*)\1$/,'$2').trim()
  if (/^gemini-[a-z0-9.-]{1,73}$/.test(model)) return {model,source:'runtime-env'}
  return {model:defaultGeminiModel,source:'invalid-runtime-env'}
}

const counts = ['open','held','delivered','restricted'] as const
export const briefingQueryKeys = [...counts,'stopped'] as const
export function parseCounts(query: URLSearchParams): Counts | undefined {
  const values = counts.map(key=>query.get(key))
  const stopped = query.get('stopped')
  if (!values.every(value=>value!==null && /^\d{1,5}$/.test(value)) || (stopped!=='0' && stopped!=='1')) return
  const [open,held,delivered,restricted] = values.map(Number)
  if (held>open) return
  return {open,held,delivered,restricted,stopped:stopped==='1'}
}
export function createGemini(fetcher: Fetch, key: string | undefined, model: string, now = Date.now) {
  let nextRequest = 0
  let pending: Promise<Briefing> | undefined
  let last: { fingerprint: string; result: Briefing; expires: number } | undefined
  return async (data: Counts): Promise<Briefing> => {
    const fingerprint = JSON.stringify(data)
    if (last?.fingerprint===fingerprint && last.expires>now()) return last.result
    if (!key || !/^[a-z0-9.-]{1,80}$/.test(model) || pending || nextRequest>now()) return deterministicBriefing(data)
    nextRequest = now()+15_000
    const generate = async (): Promise<Briefing> => {
      try {
        const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
          method:'POST',headers:{'content-type':'application/json','x-goog-api-key':key},
          signal:AbortSignal.timeout(6000),redirect:'error',
          body:JSON.stringify({
            contents:[{parts:[{text:`Summarize these fictional logistics simulation counts in two short plain-text sentences. Use only these facts, do not infer any live conditions and do not provide dispatch or navigation instructions. Counts: ${fingerprint}`}]}],
            generationConfig:{temperature:0.1,maxOutputTokens:160},
          }),
        })
        if (!response.ok) return deterministicBriefing(data)
        const body: {candidates?: {content?: {parts?: {text?: unknown; thought?: boolean}[]}}[]} = await response.json()
        const answer=body.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join(' ').trim()
        if (!answer || answer.length>900) return deterministicBriefing(data)
        const result: Briefing = {source:'gemini',text:answer}
        last = {fingerprint,result,expires:now()+60_000}
        return result
      } catch { return deterministicBriefing(data) }
    }
    pending = generate()
    try { return await pending } finally { pending=undefined }
  }
}
export function createWeather(fetcher: Fetch, now = Date.now) {
  let cached: { data: WeatherReading; at: number } | undefined
  let retryAt = 0
  let pending: Promise<WeatherResult> | undefined
  function fallback(): WeatherResult {
    return cached && now()-cached.at<3_600_000 ? {...cached.data,source:'stale'} : {source:'unavailable'}
  }
  return async (): Promise<WeatherResult> => {
    if (cached && now()-cached.at<300_000) return cached.data
    if (pending) return pending
    if (now()<retryAt) return fallback()
    const fetchReading = async (): Promise<WeatherResult> => {
      try {
        const url=new URL('https://api.open-meteo.com/v1/forecast')
        url.search=new URLSearchParams({latitude:'16.515',longitude:'80.642',current:'temperature_2m,precipitation,wind_speed_10m,weather_code',timezone:'GMT'}).toString()
        const response=await fetcher(url,{signal:AbortSignal.timeout(8000),redirect:'error'})
        if (!response.ok) throw new Error('Upstream weather unavailable')
        const body: {current?: {time?: string;temperature_2m?:number;precipitation?:number;wind_speed_10m?:number;weather_code?:number}} = await response.json()
        const current=body.current
        if (!current || typeof current.time!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(current.time) ||
          typeof current.temperature_2m!=='number' || !Number.isFinite(current.temperature_2m) ||
          typeof current.precipitation!=='number' || !Number.isFinite(current.precipitation) || current.precipitation<0 ||
          typeof current.wind_speed_10m!=='number' || !Number.isFinite(current.wind_speed_10m) || current.wind_speed_10m<0) {
          throw new Error('Invalid weather response')
        }
        const time = new Date(current.time+'Z')
        if (!Number.isFinite(time.getTime()) || Math.abs(now()-time.getTime())>3_600_000) throw new Error('Weather reading is out of date')
        const data: WeatherReading = {source:'live',observedAt:time.toISOString(),temperature:current.temperature_2m,rain:current.precipitation,wind:current.wind_speed_10m,code:typeof current.weather_code==='number'&&Number.isInteger(current.weather_code)&&current.weather_code>=0&&current.weather_code<=99?current.weather_code:undefined}
        cached = {data,at:now()}
        return data
      } catch {
        retryAt=now()+60_000
        return fallback()
      }
    }
    pending=fetchReading()
    try { return await pending } finally { pending=undefined }
  }
}
