import type { IncomingMessage } from 'node:http'

export function sameOrigin(request:IncomingMessage) {
  const {host,origin,referer,'sec-fetch-site':site}=request.headers
  if (site && site!=='same-origin' && site!=='none') return false
  for (const value of [origin,referer]) {
    if (value===undefined) continue
    try {
      const url=new URL(value)
      if (!host || url.host!==host.toLowerCase() || (url.protocol!=='https:'&&url.protocol!=='http:')) return false
    } catch {return false}
  }
  return true
}

// Shared across calls to this handler only. Proxy-supplied IP headers are not used.
export function requestBudget(now=Date.now,limit=30,windowMs=60_000) {
  let expires=0
  let used=0
  return ()=>{
    const at=now()
    if (at>=expires) {expires=at+windowMs;used=0}
    if (used>=limit) return Math.max(1,Math.ceil((expires-at)/1000))
    used++
    return 0
  }
}
