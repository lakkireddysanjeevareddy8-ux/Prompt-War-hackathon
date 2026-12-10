import { once } from 'node:events'
import { createServer, get } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const request=fetch
const report='Deliver 20 water bottles to Ajit Singh Nagar Camp today.'
let server: ReturnType<typeof createServer>
let base: string
const upstream=vi.fn<typeof fetch>(async input=>{
  if (!String(input).startsWith('https://api.open-meteo.com/')) throw new Error('Unexpected upstream request')
  return Response.json({current:{
    time:new Date().toISOString().slice(0,16),temperature_2m:28,precipitation:0,wind_speed_10m:12,weather_code:0,
  }})
})

beforeAll(async()=>{
  vi.stubEnv('GEMINI_API_KEY','')
  vi.stubEnv('GEMINI_MODEL','  "gemini-flash-lite-latest"  ')
  vi.stubGlobal('fetch',upstream)
  const routes={
    '/api/healthz':(await import('./vercel-entry/healthz.ts')).default,
    '/api/weather':(await import('./vercel-entry/weather.ts')).default,
    '/api/briefing':(await import('./vercel-entry/briefing.ts')).default,
    '/api/intake':(await import('./vercel-entry/intake.ts')).default,
  }
  server=createServer((req,res)=>{
    const path=new URL(req.url??'/', 'http://localhost').pathname as keyof typeof routes
    // Model the rewrite destination that the Vercel function can receive.
    const route=Object.hasOwn(routes,path)?routes[path]:undefined
    if (route) void route(req,res)
    else res.writeHead(404).end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address=server.address()
  if (!address||typeof address==='string') throw new Error('No test server address')
  base=`http://127.0.0.1:${address.port}`
})
afterAll(async()=>{
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  if (server?.listening) { server.close(); await once(server,'close') }
})

describe('Vercel entry points',()=>{
  it('serves health JSON at the destination of the public /healthz rewrite',async()=>{
    const response=await request(base+'/api/healthz')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^application\/json/)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({status:'ok'})
  })
  it('serves frontend and external weather navigation through the same cached adapter',async()=>{
    const response=await request(base+'/api/weather',{headers:{'Sec-Fetch-Site':'same-origin',Referer:base+'/'}})
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({source:'live',temperature:28,wind:12})

    const navigation={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document',Referer:'https://example.com/'}
    // Node's fetch rewrites Sec-Fetch-Mode, so use HTTP for a navigation fixture.
    const external=await new Promise<{status?:number;allowOrigin?:string;body:string}>((resolve,reject)=>{
      get(base+'/api/weather',{headers:navigation},response=>{
        response.setEncoding('utf8')
        let body=''
        response.on('data',chunk=>{body+=chunk})
        response.on('end',()=>resolve({
          status:response.statusCode,allowOrigin:response.headers['access-control-allow-origin'],body,
        }))
        response.on('error',reject)
      }).on('error',reject)
    })
    expect(external.status).toBe(200)
    expect(external.allowOrigin).toBeUndefined()
    expect(JSON.parse(external.body)).toMatchObject({source:'live',temperature:28,wind:12})
    expect(upstream).toHaveBeenCalledTimes(1)

    const spoofed={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'cors',Origin:'https://example.com',
      Referer:base+'/', 'X-Forwarded-Host':new URL(base).host,'X-Forwarded-Proto':'https'}
    expect((await request(base+'/api/weather',{headers:spoofed})).status).toBe(403)
    expect((await request(base+'/api/briefing',{headers:navigation})).status).toBe(403)
  })
  it('reports briefing readiness and preserves query validation and fallback',async()=>{
    const readiness=await request(base+'/api/briefing')
    expect(readiness.status).toBe(200)
    expect(readiness.headers.get('x-resq-gemini-model')).toBe('gemini-flash-lite-latest')
    expect(readiness.headers.get('x-resq-gemini-model-source')).toBe('runtime-env')
    expect(await readiness.json()).toEqual({status:'ok',requiredQuery:['open','held','delivered','restricted','stopped']})
    const response=await request(base+'/api/briefing?open=4&held=1&delivered=2&restricted=1&stopped=0')
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({source:'deterministic',text:expect.stringContaining('4 open missions')})
    expect((await request(base+'/api/briefing?open=-1')).status).toBe(400)
  })
  it('reads the intake POST stream and preserves schema, limits and cross-site validation',async()=>{
    const send=(body:string,extra:Record<string,string>={})=>request(base+'/api/intake',{
      method:'POST',headers:{'Content-Type':'application/json',...extra},body,
    })
    const response=await send(JSON.stringify({report}))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({source:'manual',reason:'unconfigured'})
    const bad=await send('{invalid')
    expect(bad.status).toBe(400)
    expect(bad.headers.get('content-type')).toMatch(/^application\/json/)
    expect((await send(JSON.stringify({report:'X'.repeat(9000)}))).status).toBe(413)
    expect((await send(JSON.stringify({report}),{'Sec-Fetch-Site':'cross-site'})).status).toBe(403)
    expect((await request(base+'/api/intake')).headers.get('allow')).toBe('POST')
  })
})
