import { describe, expect, it, vi } from 'vitest'
import { completedGeminiText } from './geminiResponse.ts'
import { createGemini } from './integrations.ts'
import { createIntake } from './intake.ts'

const counts={open:4,held:1,delivered:2,restricted:1,stopped:false}
const record=(finishReason:string,parts:unknown[])=>Response.json({candidates:[{finishReason,content:{parts}}]})
describe('Gemini response boundaries',()=>{
  it('rejects partial and blocked briefings and preserves fallback origin labeling',async()=>{
    for (const reason of ['MAX_TOKENS','SAFETY']) {
      const upstream=vi.fn<typeof fetch>().mockResolvedValue(record(reason,[{text:'Incomplete summary'}]))
      expect(await createGemini(upstream,'test','gemini-flash-lite-latest')(counts)).toMatchObject({source:'deterministic'})
    }
  })
  it('rejects missing, malformed and oversized envelope data',async()=>{
    expect(await completedGeminiText(new Response(null),900,' ')).toBeUndefined()
    expect(await completedGeminiText(new Response('{bad json'),900,' ')).toBeUndefined()
    expect(await completedGeminiText(record('STOP',[{text:42}]),900,' ')).toBeUndefined()
    expect(await completedGeminiText(new Response('x'.repeat(65_537)),900,' ')).toBeUndefined()
    expect(await completedGeminiText(new Response('short',{headers:{'content-length':'70000'}}),900,' ')).toBeUndefined()
  })
  it('allows only non-empty bounded completed text and skips thought parts',async()=>{
    expect(await completedGeminiText(record('STOP',[{text:'ab'},{thought:true,text:'private'},{text:'cd'}]),4,'')).toBe('abcd')
    expect(await completedGeminiText(record('STOP',[{text:'ab'},{text:'cd'}]),4,' ')).toBeUndefined()
    expect(await completedGeminiText(record('STOP',[{text:'  '}]),4,'')).toBeUndefined()
  })
  it('rejects a complete but invalid intake draft instead of inventing fields',async()=>{
    const response=record('STOP',[{text:'{"location":"test","supplies":[],"people":-1}'}])
    const intake=createIntake(vi.fn<typeof fetch>().mockResolvedValue(response),'test','gemini-flash-lite-latest')
    expect(await intake('Exercise report with missing inventory and contact data')).toEqual({source:'manual',reason:'invalid-output'})
  })
})
