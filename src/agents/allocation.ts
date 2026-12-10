import { open, type Relief, type Route, type State, type Vehicle, type Warehouse } from '../model'
import { reserved } from './inventory'
import { join } from './routing'

type Router = (from:string,to:string)=>Route|undefined
export type Assignment = {w:Warehouse;v:Vehicle;path:Route;completion:number}
type CandidateSet = {request:Relief;options:Assignment[]}
const stockKey=(site:string,supply:Relief['supply'])=>JSON.stringify([site,supply])
const searchBudget=4096
const searchHorizon=12

// Independent segment completion assumptions for the simulation, without field calibration.
function estimateCompletion(path:Route, floodProne:Set<string>, weatherFactor:number) {
  return path.roads.reduce((p,id)=>p*(floodProne.has(id)?.96:.995)*(weatherFactor>1?.99:1),1)
}

export function allocationCandidates(s:State,requests:Relief[],route:Router,weatherFactor:number) {
  const busy=new Set(s.missions.filter(open).map(m=>m.vehicle))
  const stock=new Map<string,number>()
  const floodProne=new Set(s.roads.filter(road=>road.floodAt!==undefined).map(road=>road.id))
  const candidates=requests.map(request=>{
    const options:Assignment[]=[]
    for (const w of s.warehouses) {
      const key=stockKey(w.site,request.supply)
      if (!stock.has(key)) stock.set(key,w.stock[request.supply]-reserved(s,w.site,request.supply))
      if (stock.get(key)!<request.units) continue
      const delivery=route(w.site,request.site)
      if (!delivery) continue
      for (const v of s.vehicles) {
        if (v.broken || busy.has(v.id) || v.capacity<request.units) continue
        const pickup=route(v.site,w.site)
        if (!pickup) continue
        const path=join(pickup,delivery)
        options.push({w,v,path,completion:estimateCompletion(path,floodProne,weatherFactor)})
      }
    }
    options.sort((a,b)=>a.path.minutes-b.path.minutes || b.completion-a.completion || a.v.capacity-b.v.capacity)
    return {request,options}
  })
  return {candidates,stock}
}

export function allocate(candidates:CandidateSet[],initialStock:Map<string,number>) {
  const stock=new Map(initialStock)
  const used=new Set<string>()
  const eligible=({request}:CandidateSet,{w,v}:Assignment)=>
    !used.has(v.id) && (stock.get(stockKey(w.site,request.supply))??0)>=request.units
  const reserve=({request}:CandidateSet,{w,v}:Assignment,direction:1|-1)=>{
    const key=stockKey(w.site,request.supply)
    stock.set(key,stock.get(key)!-request.units*direction)
    if (direction===1) used.add(v.id)
    else used.delete(v.id)
  }
  const greedy=(sets:CandidateSet[])=>sets.map(set=>{
    const option=set.options.find(option=>eligible(set,option))
    if (option) reserve(set,option,1)
    return option
  })
  const window=candidates.slice(0,searchHorizon)
  let best=greedy(window)
  stock.clear()
  for(const [key,value] of initialStock) stock.set(key,value)
  used.clear()
  function preferable(trial:(Assignment|undefined)[]) {
    for (let i=0;i<window.length;i++) {
      if (Boolean(trial[i])!==Boolean(best[i])) return Boolean(trial[i])
    }
    const sum=(list:(Assignment|undefined)[],value:(option:Assignment)=>number)=>
      list.reduce((total,option)=>total+(option?value(option):0),0)
    const eta=sum(trial,a=>a.path.minutes)-sum(best,a=>a.path.minutes)
    const completion=sum(trial,a=>a.completion)-sum(best,a=>a.completion)
    return eta<0 || eta===0&&(completion>1e-9 ||
      Math.abs(completion)<=1e-9&&sum(trial,a=>a.v.capacity)<sum(best,a=>a.v.capacity))
  }
  let remaining=searchBudget
  const trial:(Assignment|undefined)[]=[]
  function visit(index:number) {
    if (remaining--<=0) return
    const set=window[index]
    if (!set) {
      if (preferable(trial)) best=[...trial]
      return
    }
    const options=set.options.filter(option=>eligible(set,option))
    if (!options.length) {
      trial[index]=undefined
      visit(index+1)
      return
    }
    for (const option of options) {
      trial[index]=option
      reserve(set,option,1)
      visit(index+1)
      reserve(set,option,-1)
      if (remaining<=0) break
    }
  }
  visit(0)
  best.forEach((option,index)=>{if (option) reserve(window[index],option,1)})
  return [...best,...greedy(candidates.slice(searchHorizon))]
}
