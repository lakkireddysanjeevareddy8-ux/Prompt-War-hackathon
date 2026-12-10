import { describe, expect, it } from 'vitest'
import { createRouter } from './agents/routing'
import { dispatch } from './orchestrator'
import { open, type ReliefInput, type Road } from './model'
import { seed } from './seed'
import { initialState, restore, save, type StoragePort } from './services/storage'

const relief:ReliefInput={site:'camp',supply:'Water',people:1_200,units:100,urgency:3}
const graph:Road[]=[
  {id:'AB',a:'a',b:'b',minutes:2},{id:'AC',a:'a',b:'c',minutes:2},
  {id:'BD',a:'b',b:'d',minutes:3},{id:'CD',a:'c',b:'d',minutes:3},
  {id:'AD',a:'a',b:'d',minutes:50},
]
describe('routing and dispatch safety boundaries',()=>{
  it('reuses an origin search and returns stable equal-cost shortest routes',()=>{
    const route=createRouter(graph,new Set(),1)
    expect(route('a','d')).toEqual({nodes:['a','b','d'],roads:['AB','BD'],minutes:5})
    expect(route('a','c')).toEqual({nodes:['a','c'],roads:['AC'],minutes:2})
    expect(route('a','a')).toEqual({nodes:['a'],roads:[],minutes:0})
    expect(route('d','a')?.minutes).toBe(5)
    expect(route('a','isolated')).toBeUndefined()
  })
  it('keeps per-road weather rounding and excludes closed links from every route',()=>{
    const route=createRouter(graph,new Set(['BD']),1.25)
    expect(route('a','d')).toEqual({nodes:['a','c','d'],roads:['AC','CD'],minutes:7})
    const isolated=createRouter(graph,new Set(['AB','AC','AD']),1)
    expect(isolated('a','d')).toBeUndefined()
  })
  it('does not interrupt pending approvals for an unreachable higher-priority request',()=>{
    const setup=seed()
    setup.approval=true
    setup.requests=[{...relief,id:'R02',urgency:1}]
    for (const road of setup.roads) if (road.a==='east'||road.b==='east') road.closed=true
    const before=dispatch(setup,{type:'plan'})
    const after=dispatch(before,{type:'request',value:{...relief,site:'east'}})
    expect(after.missions).toEqual(before.missions)
    expect(after.requests.at(-1)?.reason).toMatch(/No eligible route/)
  })
  it('does not churn pending approvals for oversized high-priority cargo',()=>{
    const setup=seed()
    setup.approval=true
    setup.requests=[{...relief,id:'R02',urgency:1}]
    const before=dispatch(setup,{type:'plan'})
    const after=dispatch(before,{type:'request',value:{...relief,units:500}})
    expect(after.missions).toEqual(before.missions)
    expect(after.requests.at(-1)?.reason).toMatch(/vehicle/)
  })
  it('holds loaded cargo during emergency stop and hands it off only after resuming',()=>{
    const setup=seed()
    setup.requests=[{...relief,id:'R02'}]
    const moving=dispatch(dispatch(setup,{type:'plan'}),{type:'advance'})
    const mission=moving.missions.find(open)!
    expect(mission).toMatchObject({status:'active',loaded:true})
    const carrier=moving.vehicles.find(v=>v.id===mission.vehicle)!
    const replacement=moving.vehicles.find(v=>v.id!==carrier.id&&v.capacity>=relief.units)!
    replacement.site=carrier.site
    const paused=dispatch(moving,{type:'stop',value:true})
    const held=dispatch(paused,{type:'vehicle',id:carrier.id,broken:true})
    expect(held.missions.find(open)).toMatchObject({vehicle:carrier.id,status:'held'})
    expect(()=>dispatch(held,{type:'advance'})).toThrow(/Resume operations/)
    const resumed=dispatch(held,{type:'stop',value:false})
    expect(resumed.missions.find(open)).toMatchObject({vehicle:replacement.id,status:'active',loaded:true})
    expect(resumed.warehouses).toEqual(moving.warehouses)
  })
})
describe('restored operational invariants',()=>{
  function backend() {
    let content=''
    return {getItem:()=>content,setItem:(_,value)=>{content=value}} satisfies StoragePort
  }
  it('rejects a snapshot whose declared stock cannot cover active reservations',()=>{
    const storage=backend()
    const state=initialState()
    const reservation=state.missions.find(m=>m.request==='R02')!
    state.warehouses.find(w=>w.site===reservation.warehouse)!.stock.Water=0
    save(storage,state)
    expect(restore(storage).warning).toMatch(/could not be restored/)
  })
  it('rejects a route with a tampered ETA before movement can use it',()=>{
    const storage=backend()
    const state=initialState()
    state.missions.find(open)!.route.minutes=0
    save(storage,state)
    expect(restore(storage).warning).toMatch(/could not be restored/)
  })
})
