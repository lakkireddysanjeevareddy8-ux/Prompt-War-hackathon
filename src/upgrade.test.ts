import { describe, expect, it, vi } from 'vitest'
import { allocate, allocationCandidates } from './agents/allocation'
import { demand } from './agents/demand'
import { hazardRoads } from './agents/hazards'
import { reserved } from './agents/inventory'
import { createRouter } from './agents/routing'
import { open } from './model'
import { dispatch, environment } from './orchestrator'
import { seed } from './seed'
import { alternatives, supplySources } from './services/contingency'
import { answer, interpret } from './services/copilot'
import { initialState } from './services/storage'

const hazard={kind:'flooding',location:'Budameru crossing',detail:'Standing water over the carriageway.'} as const
const closure={type:'reported-hazard',road:'Budameru crossing',hazard} as const
const start=()=>seed()

describe('fleet-wide planning',()=>{
  it('keeps a flexible vehicle for the cargo that only it can carry',()=>{
    const state=start()
    state.vehicles=state.vehicles.filter(vehicle=>['V01','V03'].includes(vehicle.id))
    state.vehicles[1].site='east'
    state.requests=[
      {id:'R01',supply:'Medical',site:'hospital',units:100,people:500,urgency:3},
      {id:'R02',supply:'Water',site:'camp',units:300,people:150,urgency:2},
    ]
    const {excluded,slowdown}=environment(state)
    const {candidates,stock}=allocationCandidates(state,demand(state.requests),createRouter(state.roads,excluded,slowdown),1)
    // The previous greedy policy selects the fastest truck for the first request.
    const greedyVehicle=candidates[0].options[0].v.id
    expect(greedyVehicle).toBe('V01')
    expect(candidates[1].options.every(option=>option.v.id===greedyVehicle)).toBe(true)
    expect(allocate(candidates,stock).map(option=>option?.v.id)).toEqual(['V03','V01'])
    const next=dispatch(state,{type:'plan'})
    expect(next.missions.map(m=>m.vehicle)).toEqual(['V03','V01'])
    expect(next.missions[0].decision?.allocation).toContain('competing requests')
  })
  it('uses another hub when the fastest hub is needed by a request with a larger stock minimum',()=>{
    const state=start()
    state.requests=[
      {id:'R01',supply:'Medical',site:'hospital',units:80,people:600,urgency:3},
      {id:'R02',supply:'Medical',site:'camp',units:150,people:500,urgency:2},
      {id:'R03',supply:'Medical',site:'camp',units:100,people:200,urgency:1},
    ]
    const next=dispatch(state,{type:'plan'})
    expect(next.missions.map(m=>[m.request,m.warehouse])).toEqual([['R01','north'],['R02','west']])
    expect(reserved(next,'west','Medical')).toBe(150)
    expect(reserved(next,'north','Medical')).toBe(80)
    expect(next.requests[2].reason).toMatch(/stock/)
  })
  it('never sacrifices a feasible higher-priority dispatch for a larger lower-priority batch',()=>{
    const state=start()
    state.vehicles=state.vehicles.slice(0,2)
    state.warehouses[0].stock.Water=300
    state.warehouses[1].stock.Water=0
    state.requests=[
      {id:'R01',supply:'Water',site:'camp',units:300,people:500,urgency:3},
      {id:'R02',supply:'Water',site:'camp',units:150,people:500,urgency:2},
      {id:'R03',supply:'Water',site:'camp',units:150,people:500,urgency:2},
    ]
    const result=dispatch(state,{type:'plan'})
    expect(result.missions.map(m=>m.request)).toEqual(['R01'])
    expect(result.missions[0].decision?.completion).toBeLessThan(100)
    expect(reserved(result,'west','Water')).toBe(300)
  })
  it('plans a deterministic tail after the 12-request search horizon',()=>{
    const state=start()
    state.requests=[...Array.from({length:12},(_,index)=>({
      id:'R'+(index+10),supply:'Water' as const,site:'camp',units:1000,people:1000,urgency:3 as const,
    })),{...state.requests[0],urgency:1 as const}]
    expect(dispatch(state,{type:'plan'}).missions.map(m=>m.request)).toEqual(['R01'])
  })
})

describe('operator hazard review',()=>{
  it('matches exact names before neighboring sites and returns no speculative match',()=>{
    const state=start()
    expect(hazardRoads(hazard,state).map(road=>road.id)).toEqual(['Budameru crossing'])
    expect(hazardRoads({...hazard,location:'near Ajit Singh Nagar Camp'},state).map(road=>road.id)).toContain('Bypass link')
    expect(hazardRoads({...hazard,location:'Unknown highway'},state)).toEqual([])
  })
  it('audits dismissal with no changes, then applies a confirmed closure and reroutes the same mission',()=>{
    const state=initialState()
    const rejected=dispatch(state,{...closure,decision:'reject'})
    expect(rejected.roads).toEqual(state.roads)
    expect(rejected.missions).toEqual(state.missions)
    expect(rejected.audit.at(-1)?.text).toMatch(/Rejected unverified/)
    const closed=dispatch(rejected,{...closure,decision:'confirm'})
    const mission=closed.missions.find(m=>m.request==='R02'&&open(m))!
    expect(mission.id).toBe(state.missions.find(m=>m.request==='R02')?.id)
    expect(mission.route.roads).not.toContain(closure.road)
    expect(closed.audit.some(entry=>entry.text.includes('simulation-only closure'))).toBe(true)
    expect(state.roads.find(road=>road.id===closure.road)?.closed).toBeUndefined()
  })
  it('rejects invalid edges and malformed model hazards at dispatch',()=>{
    const state=initialState()
    expect(()=>dispatch(state,{...closure,road:'Made-up road',decision:'confirm'})).toThrow(/not found/)
    expect(()=>dispatch(state,{...closure,hazard:{...hazard,detail:''},decision:'confirm'})).toThrow(/hazard review/)
  })
})

describe('grounded answers and contingencies',()=>{
  it('explains current priority, assignment, pending units and reserved stock',()=>{
    const state=initialState()
    const mission=state.missions.find(m=>m.request==='R02')!
    expect(answer(state,'Which community?',{topic:'priority',focus:'summary'}).join(' ')).toContain('R05')
    expect(answer(state,'Why '+mission.id+'?',{topic:'assignment',focus:'reason'}).join(' ')).toContain('priority score')
    expect(answer(state,'Why M123456?',{topic:'assignment',focus:'reason'})[0]).toContain('Specify')
    const sources=supplySources(state,state.requests.find(r=>r.id==='R02')!)
    expect(sources).toContainEqual(expect.objectContaining({site:mission.warehouse,held:260}))
    expect(answer(state,'Where can water be sourced?',{topic:'supplies',focus:'summary'}).join(' ')).toContain('unreserved')
    expect(answer(state,'What will run out?',{topic:'shortage',focus:'summary'}).join(' ')).toContain('simulation pickup rate')
  })
  it('performs a read-only closure preview and includes fresh weather and audit facts',()=>{
    const state=initialState()
    const preview=answer(state,'What if Budameru crossing closes?',{topic:'closure',focus:'summary'})
    expect(preview.join(' ')).toMatch(/What-if only.*17.*|What-if only.*29/)
    expect(state.roads.every(road=>!road.closed)).toBe(true)
    expect(answer(state,'What if a road closes?',{topic:'closure',focus:'summary'})[0]).toContain('Name one')
    const closed=dispatch(state,{...closure,decision:'confirm'})
    expect(answer(closed,'What if Budameru crossing closes?',{topic:'closure',focus:'summary'})[0]).toContain('already restricted')
    const observedAt=new Date().toISOString()
    expect(answer(closed,'Risk?',{topic:'risk',focus:'summary'},{observedAt,rain:4,wind:31}).join(' ')).toContain(observedAt)
    expect(answer(closed,'Risk?',{topic:'risk',focus:'summary'}).join(' ')).toContain('Latest safety or weather event')
  })
  it('offers a feasible single-corridor option, then distinguishes stock and fleet shortages',()=>{
    const state=start()
    state.requests=[state.requests[1]]
    state.roads.filter(road=>road.a==='camp'||road.b==='camp').forEach(road=>road.closed=true)
    expect(alternatives(state).join(' ')).toContain('Budameru crossing')
    state.warehouses.forEach(hub=>hub.stock.Water=0)
    expect(alternatives(state).join(' ')).toContain('Restore a reachable supply corridor')
    state.roads.forEach(road=>road.closed=false)
    expect(alternatives(state).join(' ')).toContain('replenish 260 units')
    state.warehouses[0].stock.Water=600
    state.vehicles.forEach(vehicle=>vehicle.broken=true)
    expect(alternatives(state).join(' ')).toContain('provide a vehicle with capacity for 260 units')
  })
  it('advises recovery at the cargo node and respects emergency stop',()=>{
    let state=start()
    state.requests=[state.requests[1]]
    state=dispatch(dispatch(state,{type:'plan'}),{type:'advance'})
    const mission=state.missions[0]
    state=dispatch(dispatch(state,{type:'stop',value:true}),{type:'vehicle',id:mission.vehicle,broken:true})
    expect(alternatives(state).join(' ')).toMatch(/Emergency stop.*cargo/)
    expect(answer(state,'Next?',{topic:'priority',focus:'summary'})[0]).toContain('Emergency stop')
  })
  it('reports reserved capacity and competing critical demand alongside severe weather',()=>{
    const state=initialState()
    const pending=state.requests.find(r=>r.id==='R05')!
    pending.urgency=3
    state.requests.push({...pending,id:'R06'})
    state.rain=120
    const report=alternatives(state).join(' ')
    expect(report).toContain('Multiple critical requests')
    expect(report).toContain('wait for')
    expect(report).toContain('Review exposed corridors')
  })
  it('handles completed queues, named vehicles and unknown supply demand',()=>{
    const state=initialState()
    const carrier=state.vehicles.find(v=>v.id===state.missions[0].vehicle)!
    expect(answer(state,'Why '+carrier.name+'?',{topic:'assignment',focus:'summary'})[0]).toContain(carrier.name)
    const empty=start()
    empty.requests=[]
    expect(answer(empty,'Any urgent requests?',{topic:'priority',focus:'summary'})).toEqual(['There are no requests awaiting dispatch or delivery.'])
    expect(answer(empty,'Where can food be sourced?',{topic:'supplies',focus:'summary'}).join(' ')).toContain('No matching request')
    expect(answer(empty,'Alternatives?',{topic:'contingency',focus:'summary'}).join(' ')).toContain('No unresolved')
  })
  it('checks the client response before trusting a Gemini interpretation',async()=>{
    const question='What happens if West approach closes?'
    const intent={topic:'risk',focus:'reason'}
    const fetcher=vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({source:'gemini',intent}))
      .mockResolvedValueOnce(Response.json({source:'gemini',intent:{...intent,action:'close road'}}))
      .mockResolvedValueOnce(Response.json(null))
      .mockResolvedValueOnce(new Response(null,{status:429}))
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch',fetcher)
    try{
      expect(await interpret(question)).toEqual({source:'gemini',intent})
      for(let i=0;i<4;i++) expect(await interpret(question)).toMatchObject({source:'deterministic',intent:{topic:'closure'}})
    } finally {vi.unstubAllGlobals()}
  })
})
