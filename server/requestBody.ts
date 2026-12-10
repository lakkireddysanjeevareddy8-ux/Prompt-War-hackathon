import type { IncomingMessage } from 'node:http'
export async function intakeReport(request:IncomingMessage) {
  const limit=8192
  if (Number(request.headers['content-length'])>limit) {
    request.resume()
    return {status:413} as const
  }
  const body:Buffer[]=[]
  let bytes=0
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    if (!Buffer.isBuffer(chunk)) return {status:400} as const
    bytes+=chunk.length
    if (bytes>limit) { request.resume(); return {status:413} as const }
    body.push(chunk)
  }
  try {
    const json:unknown=JSON.parse(Buffer.concat(body).toString('utf8'))
    if (typeof json!=='object'||json===null||Object.keys(json).length!==1||!('report' in json)||
        typeof json.report!=='string'||json.report.trim().length<10||json.report.length>2000) return {status:400} as const
    return {status:200,report:json.report.trim()} as const
  } catch { return {status:400} as const }
}
