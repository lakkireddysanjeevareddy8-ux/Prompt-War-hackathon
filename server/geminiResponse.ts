const maxEnvelopeBytes=65_536

const asObject=(value:unknown): Record<string,unknown>|undefined =>
  value!==null && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : undefined

async function readEnvelope(response:Response): Promise<unknown> {
  const body=response.body
  if (!body) return
  if (Number(response.headers.get('content-length'))>maxEnvelopeBytes) {
    await body.cancel()
    return
  }
  const reader=body.getReader()
  const decoder=new TextDecoder()
  let bytes=0
  let encoded=''
  try {
    while (true) {
      const {value,done}=await reader.read()
      if (done) break
      bytes+=value.byteLength
      if (bytes>maxEnvelopeBytes) {
        await reader.cancel()
        return
      }
      encoded+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(encoded+decoder.decode()) as unknown
  } catch {
    return
  } finally {
    reader.releaseLock()
  }
}

export async function completedGeminiText(response:Response,maxLength:number,separator:string) {
  const envelope=asObject(await readEnvelope(response))
  const candidates=envelope?.candidates
  if (!Array.isArray(candidates)) return
  const candidate=asObject(candidates[0])
  if (candidate?.finishReason!=='STOP') return
  const parts=asObject(candidate.content)?.parts
  if (!Array.isArray(parts)) return
  const text:string[]=[]
  for (const value of parts) {
    const part=asObject(value)
    if (!part) return
    if (part.thought===true) continue
    if (typeof part.text!=='string' || (part.thought!==undefined&&part.thought!==false)) return
    text.push(part.text)
  }
  const answer=text.join(separator).trim()
  return answer.length>0&&answer.length<=maxLength ? answer : undefined
}
