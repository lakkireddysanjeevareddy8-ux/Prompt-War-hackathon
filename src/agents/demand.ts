import type { Relief } from '../model'
export const score = (r: Relief) => r.urgency * 100 + Math.min(99, Math.floor(r.people / 25))
export const demand = (requests: Relief[]) => [...requests].sort((a,b) => score(b)-score(a) || a.id.localeCompare(b.id))
