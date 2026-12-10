import { open, supplies, type State } from '../model'
import { reserved } from './inventory'
export function forecast(state:State) {
  const covered=new Set(state.missions.filter(m=>m.status==='delivered'||open(m)).map(m=>m.request))
  const collected=new Set(state.missions.filter(m=>m.loaded).map(m=>m.request))
  return supplies.map(supply=>{
    const available=state.warehouses.reduce((sum,w)=>sum+w.stock[supply]-reserved(state,w.site,supply),0)
    const pending=state.requests.filter(r=>r.supply===supply&&!covered.has(r.id)).reduce((sum,r)=>sum+r.units,0)
    const used=state.requests.filter(r=>r.supply===supply&&collected.has(r.id)).reduce((sum,r)=>sum+r.units,0)
    const rate=state.tick>0 ? used/state.tick : 0
    const afterQueue=Math.max(0,available-pending)
    return {supply,available,pending,rate,steps:rate>0?afterQueue/rate:undefined,
      replenishment:Math.max(0,Math.ceil(pending+rate*3-available))}
  })
}
