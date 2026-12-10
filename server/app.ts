import { createServer, type ServerResponse } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { createGemini, createWeather, parseCounts } from './integrations.ts'
import { createIntake } from './intake.ts'
import { intakeReport } from './requestBody.ts'

const mime: Record<string,string> = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'}
function json(response: ServerResponse,status: number,body: unknown) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  response.end(JSON.stringify(body))
}
export function createApp(options: {dist?:string;geminiKey?:string;model?:string;fetcher?:typeof fetch} = {}) {
  const root=resolve(options.dist??'dist')
  const weather=createWeather(options.fetcher??fetch)
  const model=options.model??'gemini-2.5-flash-lite'
  const briefing=createGemini(options.fetcher??fetch,options.geminiKey,model)
  const intake=createIntake(options.fetcher??fetch,options.geminiKey,model)
  return createServer({requestTimeout:10_000,headersTimeout:7_000,maxHeaderSize:8192},async (request,response)=>{
    response.setHeader('X-Content-Type-Options','nosniff')
    response.setHeader('Referrer-Policy','no-referrer')
    response.setHeader('X-Frame-Options','DENY')
    response.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)')
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    try {
      if (!request.url || request.url.length>2048 || !request.url.startsWith('/')) return json(response,400,{error:'Invalid URL'})
      const url=new URL(request.url,'http://localhost')
      if (url.pathname==='/api/intake' && request.method==='POST') {
        if (['cross-site','same-site'].includes(request.headers['sec-fetch-site']??'')) return json(response,403,{error:'Same-origin requests only'})
        if (request.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json') {
          return json(response,415,{error:'Send application/json'})
        }
        const body=await intakeReport(request)
        if (body.status!==200) return json(response,body.status,{error:'Invalid or oversized report'})
        return json(response,200,await intake(body.report))
      }
      if (!['GET','HEAD'].includes(request.method??'')) {
        response.setHeader('Allow','GET, HEAD')
        return json(response,405,{error:'Method unsupported'})
      }
      if (url.pathname==='/api/intake') {
        response.setHeader('Allow','POST')
        return json(response,405,{error:'Use POST'})
      }
      if (url.pathname==='/healthz') return json(response,200,{status:'ok'})
      if (url.pathname.startsWith('/api/')) {
        if (['cross-site','same-site'].includes(request.headers['sec-fetch-site']??'')) return json(response,403,{error:'Same-origin requests only'})
        if (request.method==='HEAD') return json(response,405,{error:'Use GET'})
        if (url.pathname==='/api/weather') return json(response,200,await weather())
        if (url.pathname==='/api/briefing') {
          const data=parseCounts(url.searchParams)
          return data ? json(response,200,await briefing(data)) : json(response,400,{error:'Invalid briefing counts'})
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
  })
}
