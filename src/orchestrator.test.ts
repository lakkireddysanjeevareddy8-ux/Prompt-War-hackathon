import { describe, expect, it } from 'vitest'
import { demand } from './agents/demand'
import { reserved } from './agents/inventory'
import { open, type Event, type State } from './model'
import { dispatch, environment } from './orchestrator'
import { seed } from './seed'
import { createOperationsStore } from './store'
import { geographicContext } from './services/googleMaps'
import { initialState, restore, save, storageKey, type StoragePort } from './services/storage'

const reduce = (state:State,...events:Event[]) => events.reduce(dispatch,state)
const camp = (s:State) => s.missions.find(m=>m.request==='R02'&&open(m))!
function memoryStorage() {
  const data=new Map<string,string>()
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,value)}} satisfies StoragePort
}
describe('swarm orchestration',()=>{
  it('reports stock shortages without allocating vehicles or creating negative balances',()=>{
    const setup=seed()
    for(const warehouse of setup.warehouses) warehouse.stock.Water=0
    const result=dispatch(setup,{type:'plan'})
    expect(result.requests.find(r=>r.id==='R02')?.reason).toMatch(/Insufficient unreserved stock/)
    expect(result.missions.some(m=>m.request==='R02')).toBe(false)
    expect(result.warehouses.every(w=>w.stock.Water===0)).toBe(true)
  })
  it('prevents duplicate assignments across repeated planning and rejects oversized cargo',()=>{
    const first=initialState()
    const result=reduce(first,{type:'plan'},{type:'plan'},{type:'request',value:{site:'camp',supply:'Food',units:400,people:2500,urgency:3}})
    expect(result.missions).toEqual(first.missions)
    const assigned=result.missions.filter(open).map(m=>m.vehicle)
    expect(new Set(assigned).size).toBe(assigned.length)
  })
  it('recomputes committed routes after a road closure and excludes all restricted segments',()=>{
    const state=initialState()
    expect(camp(state).route.roads).toContain('Budameru crossing')
    const closed=dispatch(state,{type:'road',id:'Budameru crossing',closed:true})
    expect(camp(closed).id).toBe(camp(state).id)
    expect(camp(closed).route.roads).not.toContain('Budameru crossing')
    expect(closed.audit.some(a=>a.agent==='Routing'&&a.mission?.id===camp(closed).id&&a.text.includes('recomputed'))).toBe(true)
    expect(closed.missions.filter(open).every(m=>m.route.roads.every(id=>!environment(closed).excluded.has(id)))).toBe(true)
  })
  it('reports no eligible route when isolated and assigns the request once access is restored',()=>{
    const state=seed()
    state.requests=state.requests.filter(r=>r.id==='R02')
    for (const road of state.roads) if(road.a==='camp'||road.b==='camp')road.closed=true
    const blocked=dispatch(state,{type:'plan'})
    expect(blocked.requests[0].reason).toMatch(/No eligible route/)
    expect(blocked.missions).toHaveLength(0)
    const reopened=dispatch(blocked,{type:'road',id:'Budameru crossing',closed:false})
    expect(camp(reopened).route.roads).toContain('Budameru crossing')
  })
  it('releases an unloaded breakdown and reroutes with a feasible spare vehicle',()=>{
    const setup=seed()
    setup.requests=setup.requests.filter(r=>r.id==='R02')
    const state=dispatch(setup,{type:'plan'})
    const before=camp(state)
    const next=dispatch(state,{type:'vehicle',id:before.vehicle,broken:true})
    expect(next.missions.find(m=>m.id===before.id)?.status).toBe('released')
    expect(camp(next).vehicle).not.toBe(before.vehicle)
    expect(next.vehicles.find(v=>v.id===camp(next).vehicle)?.capacity).toBeGreaterThanOrEqual(260)
  })
  it('holds stranded loaded cargo without consuming stock twice and resumes after repair',()=>{
    const state=dispatch(initialState(),{type:'advance'})
    const before=camp(state)
    expect(before.loaded).toBe(true)
    const held=dispatch(state,{type:'vehicle',id:before.vehicle,broken:true})
    expect(camp(held).status).toBe('held')
    expect(held.warehouses).toEqual(state.warehouses)
    const resumed=dispatch(held,{type:'vehicle',id:before.vehicle,broken:false})
    expect(camp(resumed).status).toBe('active')
    expect(resumed.warehouses).toEqual(state.warehouses)
  })
  it('reconciles a depleted hub without double-counting reservations',()=>{
    const state=initialState()
    const before=camp(state)
    const next=dispatch(state,{type:'stock',site:before.warehouse,supply:'Water',units:0})
    expect(next.missions.find(m=>m.id===before.id)?.status).toBe('released')
    expect(reserved(next,before.warehouse,'Water')).toBe(0)
    expect(next.warehouses.find(w=>w.site===before.warehouse)?.stock.Water).toBe(0)
  })
  it('preserves the higher-priority reservation after a stock recount',()=>{
    const setup=seed()
    setup.warehouses[1].stock.Water=0
    setup.requests=setup.requests.filter(r=>r.id==='R02'||r.id==='R04')
    const first=dispatch(setup,{type:'plan'})
    expect(first.missions.filter(open)).toHaveLength(2)
    const next=dispatch(first,{type:'stock',site:'west',supply:'Water',units:260})
    expect(camp(next).id).toBe(camp(first).id)
    expect(next.missions.filter(open).map(m=>m.request)).toEqual(['R02'])
    expect(reserved(next,'west','Water')).toBe(260)
    const advanced=dispatch(next,{type:'advance'})
    expect(advanced.warehouses.find(w=>w.site==='west')?.stock.Water).toBe(0)
  })
  it('reopens unapproved assignments when a queued request outranks existing demand',()=>{
    const setup=seed()
    setup.approval=true
    setup.vehicles=setup.vehicles.slice(0,1)
    const state=dispatch(setup,{type:'plan'})
    expect(state.missions[0].request).toBe('R02')
    const next=reduce(state,{type:'priority',id:'R02',urgency:1})
    expect(demand(next.requests)[0].id).toBe('R01')
    expect(next.missions.find(open)?.request).toBe('R01')
    expect(next.missions[0].status).toBe('released')
  })
  it('coordinates seven agents through rainfall, dispatch, movement and verification',()=>{
    let state=dispatch(initialState(),{type:'rain',value:85})
    expect(environment(state).exposed.has('Budameru crossing')).toBe(true)
    expect(state.audit.some(a=>a.agent==='Weather')).toBe(true)
    state=dispatch(state,{type:'road',id:'City access',closed:true})
    for(let i=0;i<8&&camp(state).status==='active';i++) state=dispatch(state,{type:'advance'})
    const id=camp(state).id
    expect(camp(state).status).toBe('arrived')
    const delivered=dispatch(state,{type:'confirm',id,proof:' CAMP-002 '})
    expect(delivered.missions.find(m=>m.id===id)).toMatchObject({status:'delivered',proof:'CAMP-002'})
    expect(new Set(delivered.audit.map(e=>e.agent))).toEqual(new Set(['Demand','Inventory','Routing','Fleet','Weather','Safety','Verification']))
    expect(()=>dispatch(delivered,{type:'confirm',id,proof:'again'})).toThrow()
  })
  it('enforces approvals and emergency stop',()=>{
    const setup=seed()
    setup.approval=true
    const state=dispatch(setup,{type:'plan'})
    const id=camp(state).id
    expect(()=>dispatch(state,{type:'advance'})).toThrow(/No active/)
    const held=dispatch(state,{type:'stop',value:true})
    expect(()=>dispatch(held,{type:'approve',id})).toThrow()
    const approved=reduce(held,{type:'stop',value:false},{type:'approve',id})
    expect(dispatch(approved,{type:'advance'}).tick).toBe(1)
  })
  it('rejects invalid operator input and transitions atomically',()=>{
    const state=initialState()
    const unchanged=structuredClone(state)
    const events:Event[]=[
      {type:'rain',value:Infinity},{type:'stock',site:'west',supply:'Food',units:-1},
      {type:'road',id:'unknown',closed:true},
      {type:'request',value:{site:'west',supply:'Water',units:2.5,people:12,urgency:2}},
      {type:'request',value:{site:'camp',supply:'Water',units:1,people:0,urgency:2}},
      {type:'confirm',id:camp(state).id,proof:'receipt'},
    ]
    for(const event of events)expect(()=>dispatch(state,event)).toThrow()
    expect(state).toEqual(unchanged)
  })
})
describe('storage and external context',()=>{
  it('restores committed operations and resets to the deterministic opening state',()=>{
    const storage=memoryStorage()
    const store=createOperationsStore(storage)
    expect(store.getState().send({type:'rain',value:85})).toBe(true)
    expect(store.getState().send({type:'advance'})).toBe(true)
    const next=createOperationsStore(storage)
    expect(next.getState().state).toEqual(store.getState().state)
    next.getState().reset()
    expect(createOperationsStore(storage).getState().state).toEqual(initialState())
  })
  it('recovers corrupt or impossible snapshots and keeps operating if storage fails',()=>{
    const storage=memoryStorage()
    storage.setItem(storageKey,'bad JSON')
    expect(restore(storage).warning).toBeDefined()
    const state=initialState()
    state.missions[1].vehicle=state.missions[0].vehicle
    save(storage,state)
    expect(restore(storage).warning).toBeDefined()
    const store=createOperationsStore({getItem:()=>null,setItem:()=>{throw new Error('Quota')}})
    expect(store.getState().send({type:'rain',value:85})).toBe(true)
    expect(store.getState().warning).toMatch(/storage is unavailable/)
  })
  it('opens geographic context using coordinates and rejects invalid positions',()=>{
    const url=new URL(geographicContext(16.515,80.642))
    expect(url.origin).toBe('https://www.google.com')
    expect(url.searchParams.get('api')).toBe('1')
    expect(url.searchParams.get('query')).toBe('16.515,80.642')
    expect(()=>geographicContext(91,80.642)).toThrow()
  })
})
