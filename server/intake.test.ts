import { describe, expect, it, vi } from 'vitest'
import { createIntake } from './intake.ts'
import { createApp } from './app.ts'
import { once } from 'node:events'
import { validateIntake } from '../shared/intake.ts'

const draft={location:'Ajit Singh Nagar Camp',people:150,urgency:2,supplies:[{description:'Water bottles',kind:'Water',quantity:200}],risks:['People stranded'],missing:[]}
const report='Urgently send 200 water bottles to Ajit Singh Nagar Camp for 150 people.'
const wrap=(data:unknown)=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(data)}]}}]}))
describe('structured report intake',()=>{
  it('validates real structured fields and rejects extra fields, fractions or impossible urgency',()=>{
    expect(validateIntake(draft)).toEqual(draft)
    expect(validateIntake({...draft,dispatch:true})).toBeUndefined()
    expect(validateIntake({...draft,urgency:4})).toBeUndefined()
    expect(validateIntake({...draft,supplies:[{...draft.supplies[0],quantity:2.5}]})).toBeUndefined()
  })
  it('returns validated Gemini drafts and preserves ambiguity as null',async()=>{
    const partial={...draft,location:null,missing:['Choose a destination']}
    const upstream=vi.fn<typeof fetch>().mockResolvedValue(wrap(partial))
    const result=await createIntake(upstream,'test-key','gemini-2.5-flash-lite')(report)
    expect(result).toEqual({source:'gemini',draft:partial})
    const [target,options]=upstream.mock.calls[0]
    expect(String(target)).not.toContain('test-key')
    expect(new Headers(options?.headers).get('x-goog-api-key')).toBe('test-key')
    expect(JSON.parse(String(options?.body)).generationConfig.responseMimeType).toBe('application/json')
  })
  it.each([[403,'permission'],[404,'model'],[429,'limited'],[500,'provider']] as const)('classifies provider status %s without publishing provider output',async(status,reason)=>{
    const upstream=vi.fn<typeof fetch>().mockResolvedValue(new Response('private provider data',{status}))
    expect(await createIntake(upstream,'test-key','gemini-2.5-flash-lite')(report)).toEqual({source:'manual',reason})
  })
  it('rejects malformed results and enforces cooldown',async()=>{
    const upstream=vi.fn<typeof fetch>().mockResolvedValue(wrap({...draft,people:'150'}))
    const intake=createIntake(upstream,'test-key','gemini-2.5-flash-lite')
    expect(await intake(report)).toEqual({source:'manual',reason:'invalid-output'})
    expect(await intake(report)).toEqual({source:'manual',reason:'limited'})
    expect(upstream).toHaveBeenCalledTimes(1)
  })
  it('requires same-origin bounded JSON POST and falls back when the key is absent',async()=>{
    const app=createApp()
    app.listen(0,'127.0.0.1')
    await once(app,'listening')
    try {
      const address=app.address()
      if (!address||typeof address==='string') throw new Error('No address')
      const url=`http://127.0.0.1:${address.port}/api/intake`
      const headers={'Content-Type':'application/json'}
      const send=(body:string,site?:string)=>fetch(url,{method:'POST',headers:site?{...headers,'Sec-Fetch-Site':site}:headers,body})
      expect((await fetch(url)).status).toBe(405)
      expect((await send('{}')).status).toBe(400)
      expect((await send(JSON.stringify({report}),'cross-site')).status).toBe(403)
      expect((await send(JSON.stringify({report:'X'.repeat(9000)}))).status).toBe(413)
      expect(await (await send(JSON.stringify({report}))).json()).toEqual({source:'manual',reason:'unconfigured'})
    } finally { app.close(); await once(app,'close') }
  })
})
