import { afterEach, describe, expect, it, vi } from 'vitest'
import { getBriefing, getWeather } from './monitoring'

const counts={open:3,held:1,delivered:1,restricted:1,stopped:false}
const weather={observedAt:'2026-12-10T05:00:00Z',temperature:28,rain:0.6,wind:32,code:61}
afterEach(()=>vi.unstubAllGlobals())
describe('operator provider fallbacks',()=>{
  it('shows live and cached weather only for valid model readings',async()=>{
    const fetcher=vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({...weather,source:'live'}))
      .mockResolvedValueOnce(Response.json({...weather,source:'stale'}))
      .mockResolvedValueOnce(Response.json({...weather,source:'live',wind:-1}))
      .mockResolvedValueOnce(Response.json({source:'live',observedAt:weather.observedAt}))
    vi.stubGlobal('fetch',fetcher)
    const signal=new AbortController().signal
    expect(await getWeather(signal)).toMatchObject({source:'live',wind:32})
    expect(fetcher).toHaveBeenCalledWith('/api/weather',{signal,headers:{Accept:'application/json'}})
    expect(await getWeather(signal)).toMatchObject({source:'stale'})
    expect(await getWeather(signal)).toEqual({source:'unavailable'})
    expect(await getWeather(signal)).toEqual({source:'unavailable'})
  })
  it('keeps the simulation usable when the API is absent or returns HTML',async()=>{
    const fetcher=vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Not found',{status:404}))
      .mockResolvedValueOnce(new Response('<html>Unavailable</html>'))
      .mockRejectedValueOnce(new Error('Offline'))
    vi.stubGlobal('fetch',fetcher)
    const signal=new AbortController().signal
    expect(await getWeather(signal)).toEqual({source:'unavailable'})
    expect(await getWeather(signal)).toEqual({source:'unavailable'})
    expect(await getBriefing(counts)).toMatchObject({source:'deterministic',text:expect.stringContaining('3 open missions')})
  })
  it('preserves source labels and uses the local briefing if the API shape is invalid',async()=>{
    const fetcher=vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({source:'gemini',text:'Three missions are open.'}))
      .mockResolvedValueOnce(Response.json({source:'deterministic',text:'Local briefing'}))
      .mockResolvedValueOnce(Response.json({source:'gemini',text:42}))
    vi.stubGlobal('fetch',fetcher)
    expect(await getBriefing(counts)).toEqual({source:'gemini',text:'Three missions are open.'})
    expect(await getBriefing(counts)).toEqual({source:'deterministic',text:'Local briefing'})
    expect(await getBriefing(counts)).toMatchObject({source:'deterministic'})
  })
})
