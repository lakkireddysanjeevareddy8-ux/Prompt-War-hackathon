import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { briefingQueryKeys, createGemini, createWeather, parseCounts, resolveGeminiModel } from './integrations.ts'
import { createIntake } from './intake.ts'
import { readTextBody } from './requestBody.ts'
import { requestBudget, sameOrigin } from './apiProtection.ts'
import { createCopilot } from './copilot.ts'

const mime: Record<string,string> = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'}
function json(response: ServerResponse,status: number,body: unknown) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  response.end(JSON.stringify(body))
}
type HandlerOptions = {dist?:string;geminiKey?:string;model?:string;fetcher?:typeof fetch}
export type ApiPath = '/healthz' | '/api/weather' | '/api/briefing' | '/api/intake' | '/api/copilot'

export function createRequestHandler(options:HandlerOptions = {}) {
  const root=resolve(options.dist??'dist')
  const weather=createWeather(options.fetcher??fetch)
  const {model}=resolveGeminiModel(options.model)
  const key=options.geminiKey?.trim()
  const briefing=createGemini(options.fetcher??fetch,key,model)
  const intake=createIntake(options.fetcher??fetch,key,model)
  const copilot=createCopilot(options.fetcher??fetch,key,model)
  const budgets={briefing:requestBudget(),intake:requestBudget(),copilot:requestBudget()}
  function withinBudget(response:ServerResponse,endpoint:keyof typeof budgets) {
    const retry=budgets[endpoint]()
    if (!retry) return true
    response.setHeader('Retry-After',retry)
    json(response,429,{error:'AI endpoint busy. Try again shortly.'})
    return false
  }
  return async (request:IncomingMessage,response:ServerResponse,route?:ApiPath)=>{
    response.setHeader('X-Content-Type-Options','nosniff')
    response.setHeader('Referrer-Policy','no-referrer')
    response.setHeader('X-Frame-Options','DENY')
    response.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)')
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    try {
      if (!request.url || request.url.length>2048 || !request.url.startsWith('/')) return json(response,400,{error:'Invalid URL'})
      const url=new URL(request.url,'http://localhost')
      const path=route??url.pathname
      if ((path==='/api/intake'||path==='/api/copilot') && request.method==='POST') {
        if (!sameOrigin(request)) return json(response,403,{error:'Same-origin requests only'})
        if (request.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json' ||
          (request.headers['content-encoding']&&request.headers['content-encoding']!=='identity')) {
          return json(response,415,{error:'Send application/json'})
        }
        const reporting=path==='/api/intake'
        if (!withinBudget(response,reporting?'intake':'copilot')) return
        const body=await (reporting?readTextBody(request,'report',10,2000):readTextBody(request,'question',4,400))
        if (body.status!==200) return json(response,body.status,{error:'Invalid, oversized or incomplete request'})
        return json(response,200,reporting?await intake(body.text):await copilot(body.text))
      }
      if (!['GET','HEAD'].includes(request.method??'')) {
        response.setHeader('Allow','GET, HEAD')
        return json(response,405,{error:'Method unsupported'})
      }
      if (path==='/api/intake'||path==='/api/copilot') {
        response.setHeader('Allow','POST')
        return json(response,405,{error:'Use POST'})
      }
      if (path==='/healthz') return json(response,200,{status:'ok'})
      if (path.startsWith('/api/')) {
        // Allow following a public weather link while keeping cross-origin embeds
        // and programmatic requests behind the existing Fetch Metadata policy.
        const publicWeatherNavigation=path==='/api/weather' && request.method==='GET' &&
          request.headers['sec-fetch-mode']==='navigate' && request.headers['sec-fetch-dest']==='document'
        if (!publicWeatherNavigation && ['cross-site','same-site'].includes(request.headers['sec-fetch-site']??'')) {
          return json(response,403,{error:'Same-origin requests only'})
        }
        if (request.method==='HEAD') return json(response,405,{error:'Use GET'})
        if (path==='/api/weather') return json(response,200,await weather())
        if (path==='/api/briefing') {
          if (!sameOrigin(request)) return json(response,403,{error:'Same-origin requests only'})
          if (route && !url.search) return json(response,200,{status:'ok',requiredQuery:briefingQueryKeys})
          const data=parseCounts(url.searchParams)
          if (!data) return json(response,400,{error:'Invalid briefing counts'})
          if (withinBudget(response,'briefing')) return json(response,200,await briefing(data))
          return
        }
        return json(response,404,{error:'Endpoint not found'})
      }
      const pathname=decodeURIComponent(url.pathname)
      const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname))
      if (!file.startsWith(root+sep) || !Object.hasOwn(mime,extname(file))) return json(response,404,{error:'File not found'})
      const info=await stat(file).catch(()=>undefined)
      if (!info?.isFile()) return json(response,404,{error:'File not found'})
      response.writeHead(200,{
        'Content-Type':mime[extname(file)],'Content-Length':info.size,
        'Cache-Control':pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache',
      })
      if (request.method==='HEAD') { response.end(); return }
      const stream=createReadStream(file)
      stream.on('error',()=>response.destroy())
      response.on('close',()=>stream.destroy())
      stream.pipe(response)
    } catch {
      if (!response.headersSent) json(response,400,{error:'Invalid request'})
      else response.destroy()
    }
  }
}

export function createApp(options:HandlerOptions = {}) {
  const handle=createRequestHandler(options)
  return createServer({requestTimeout:10_000,headersTimeout:7_000,maxHeaderSize:8192},(request,response)=>handle(request,response))
}
