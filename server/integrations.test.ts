import { afterEach, describe, expect, it, vi } from 'vitest'
import { once } from 'node:events'
import { createApp } from './app.ts'
import { createGemini, createWeather, parseCounts, resolveGeminiModel } from './integrations.ts'

const counts = {open:4,held:1,delivered:2,restricted:1,stopped:false}
const query = 'open=4&held=1&delivered=2&restricted=1&stopped=0'
describe('Gemini briefing gateway',()=>{
  it('validates aggregate metrics and limits the accepted input',()=>{
    expect(parseCounts(new URLSearchParams(query))).toEqual(counts)
    expect(parseCounts(new URLSearchParams(query.replace('held=1','held=7')))).toBeUndefined()
    expect(parseCounts(new URLSearchParams(query.replace('open=4','open=<script>')))).toBeUndefined()
    expect(parseCounts(new URLSearchParams(query+'&open=5'))).toBeUndefined()
    expect(parseCounts(new URLSearchParams(query+'&unknown=5'))).toBeUndefined()
  })
  it('uses the key only in a Google request header and caches a successful result',async()=>{
    const upstream=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'internal'},{text:'Four missions are open.'}]}}],
    })))
    const generate=createGemini(upstream,'test-secret','gemini-2.5-flash-lite')
    expect(await generate(counts)).toEqual({source:'gemini',text:'Four missions are open.'})
    expect(await generate(counts)).toEqual({source:'gemini',text:'Four missions are open.'})
    expect(upstream).toHaveBeenCalledTimes(1)
    const [url,request]=upstream.mock.calls[0]
    expect(String(url)).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//)
    expect(String(url)).not.toContain('test-secret')
    expect(new Headers(request?.headers).get('x-goog-api-key')).toBe('test-secret')
    expect(String(request?.body)).not.toContain('test-secret')
    const rateLimited=await generate({...counts,restricted:2})
    expect(rateLimited.source).toBe('deterministic')
    expect(upstream).toHaveBeenCalledTimes(1)
  })
  it('falls back for absent credentials, rate limits and transport failures',async()=>{
    expect(resolveGeminiModel(undefined)).toEqual({model:'gemini-flash-lite-latest',source:'default'})
    expect(resolveGeminiModel('GEMINI_MODEL=invalid')).toEqual({model:'gemini-flash-lite-latest',source:'invalid-runtime-env'})
    expect(resolveGeminiModel('gemini-3.1-flash-lite')).toEqual({model:'gemini-3.1-flash-lite',source:'runtime-env'})
    const upstream=vi.fn<typeof fetch>().mockRejectedValue(new Error('Timeout'))
    expect(await createGemini(upstream,undefined,'gemini-2.5-flash-lite')(counts)).toMatchObject({source:'deterministic'})
    expect(upstream).not.toHaveBeenCalled()
    expect(await createGemini(upstream,'test','gemini-2.5-flash-lite')(counts)).toMatchObject({source:'deterministic'})
  })
})
describe('weather gateway',()=>{
  it('caches a fresh reading and returns stale then unavailable after an upstream outage',async()=>{
    let now=Date.parse('2026-12-10T05:10:00Z')
    const upstream=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({
      current:{time:'2026-12-10T05:00',temperature_2m:27,precipitation:0.2,wind_speed_10m:10},
    }))).mockRejectedValue(new Error('Timeout'))
    const get=createWeather(upstream,()=>now)
    expect(await get()).toMatchObject({source:'live',temperature:27,rain:0.2,wind:10})
    expect(await get()).toMatchObject({source:'live'})
    expect(upstream).toHaveBeenCalledTimes(1)
    now+=301_000
    expect(await get()).toMatchObject({source:'stale'})
    now+=3_600_000
    expect(await get()).toEqual({source:'unavailable'})
  })
  it('rejects invalid provider data',async()=>{
    const upstream=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({current:{time:'now'}})))
    expect(await createWeather(upstream)()).toEqual({source:'unavailable'})
  })
})
describe('HTTP server',()=>{
  const servers: ReturnType<typeof createApp>[]=[]
  afterEach(async()=>{
    for(const server of servers.splice(0)) await new Promise<void>((resolve,reject)=>{
      server.close(error=>error?reject(error):resolve())
    })
  })
  it('serves health independent of providers and rejects unsafe methods and inputs',async()=>{
    const server=createApp()
    servers.push(server)
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const address=server.address()
    if (!address||typeof address==='string') throw new Error('Missing server address')
    const base=`http://127.0.0.1:${address.port}`
    const health=await fetch(base+'/healthz')
    expect(await health.json()).toEqual({status:'ok'})
    expect(health.headers.get('x-content-type-options')).toBe('nosniff')
    expect((await fetch(base+'/api/briefing')).status).toBe(400)
    expect((await fetch(base+'/api/briefing?'+query,{headers:{'Sec-Fetch-Site':'cross-site'}})).status).toBe(403)
    expect((await fetch(base+'/api/briefing?'+query,{method:'POST'})).status).toBe(405)
    expect(await (await fetch(base+'/api/briefing?'+query)).json()).toMatchObject({source:'deterministic'})
    expect((await fetch(base+'/.env')).status).toBe(404)
  })
})
