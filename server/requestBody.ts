import type { IncomingMessage } from 'node:http'

const bodyLimit=8192
type Body = {status:200;body:Buffer} | {status:400|408|413}

function readBody(request:IncomingMessage,timeout:number):Promise<Body> {
  return new Promise(resolve=>{
    const chunks:Buffer[]=[]
    let bytes=0
    const timer=setTimeout(()=>finish({status:408}),timeout)
    function finish(result:Body) {
      clearTimeout(timer)
      request.off('data',data).off('end',end).off('error',abort).off('aborted',abort)
      if (result.status!==200) request.resume()
      resolve(result)
    }
    function data(chunk:unknown) {
      if (!Buffer.isBuffer(chunk)) {finish({status:400});return}
      bytes+=chunk.length
      if (bytes>bodyLimit) {finish({status:413});return}
      chunks.push(chunk)
    }
    function end() {finish({status:200,body:Buffer.concat(chunks)})}
    function abort() {finish({status:400})}
    request.on('data',data).once('end',end).once('error',abort).once('aborted',abort)
  })
}

export async function readTextBody(request:IncomingMessage,field:'report'|'question',min:number,max:number,timeout=3500) {
  if (Number(request.headers['content-length'])>bodyLimit) {
    request.resume()
    return {status:413} as const
  }
  const result=await readBody(request,timeout)
  if (result.status!==200) return {status:result.status} as const
  try {
    const json:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result.body))
    if (!json || typeof json!=='object' || Object.keys(json).length!==1 || !Object.hasOwn(json,field)) return {status:400} as const
    const value=(json as Record<string,unknown>)[field]
    if (typeof value!=='string'||value.trim().length<min||value.length>max) return {status:400} as const
    return {status:200,text:value.trim()} as const
  } catch {return {status:400} as const}
}
