import { describe, expect, it } from 'vitest'
import { dispatch, environment } from './orchestrator'
import { auditLimit, open, type ReliefInput } from './model'
import { seed } from './seed'
import { initialState, restore, save, type StoragePort } from './services/storage'
import { forecast } from './agents/forecast'
import { positionStale } from './agents/fieldWeather'
const request:ReliefInput={site:'camp',supply:'Water',units:100,people:150,urgency:2}
describe('Phase 2 swarm boundaries',()=>{
  it('plans confirmed batch quantities and rejects the complete batch if any line is invalid',()=>{
    const state=seed()
    state.requests=[]
    const second={...request,supply:'Food',units:50} as const
    const result=dispatch(state,{type:'request-batch',values:[request,second]})
    expect(result.requests).toHaveLength(2)
    expect(result.missions.filter(open)).toHaveLength(2)
    expect(result.missions[0].decision).toMatchObject({priority:206,capacity:expect.any(Number),available:expect.any(Number)})
    expect(result.missions.some(m=>Boolean(m.decision?.alternatives.length))).toBe(true)
    expect(()=>dispatch(state,{type:'request-batch',values:[request,{...second,units:-1}]})).toThrow()
    expect(state.requests).toEqual([])
  })
  it('honors fleet capacity and stock constraints for confirmed intake',()=>{
    const state=seed()
    state.requests=[]
    const result=dispatch(state,{type:'request-batch',values:[{...request,units:500},{...request,units:900}]})
    expect(result.missions).toHaveLength(0)
    expect(result.requests[0].reason).toMatch(/vehicle/)
    expect(result.requests[1].reason).toMatch(/stock/)
  })
  it('pads ETA for fresh live weather without closing roads',()=>{
    const initial=initialState()
    const mode=dispatch(initial,{type:'weather-assist',value:true})
    const result=dispatch(mode,{type:'observation',value:{observedAt:new Date().toISOString(),rain:2,wind:56,code:95}})
    expect(environment(result).excluded).toEqual(environment(initial).excluded)
    expect(environment(result).regional.level).toBe('Elevated')
    expect(result.missions[0].route.minutes).toBeGreaterThan(initial.missions[0].route.minutes)
    expect(()=>dispatch(mode,{type:'observation',value:{observedAt:'2020-01-01T00:00:00Z',rain:1,wind:10}})).toThrow()
    const disabled=dispatch(result,{type:'weather-assist',value:false})
    expect(disabled.missions[0].route.minutes).toBe(initial.missions[0].route.minutes)
  })
  it('stores GPS reports separately and labels them stale after 15 minutes',()=>{
    const state=initialState()
    const at=new Date().toISOString()
    const next=dispatch(state,{type:'field-position',id:'V01',value:{lat:16.5,lng:80.6,accuracy:12,at}})
    expect(next.vehicles).toEqual(state.vehicles)
    expect(next.missions).toEqual(state.missions)
    const position=next.fieldPositions?.V01
    expect(position).toBeDefined()
    expect(position&&positionStale(position,Date.parse(at)+16*60_000)).toBe(true)
    expect(()=>dispatch(state,{type:'field-position',id:'V01',value:{lat:91,lng:80,accuracy:12,at}})).toThrow()
  })
  it('forecasts unmet demand without allocating replenishment',()=>{
    const state=seed()
    state.requests=[{...request,id:'R01',units:1500}]
    const report=forecast(state).find(r=>r.supply==='Water')
    expect(report).toMatchObject({available:1020,pending:1500,replenishment:480,rate:0})
    expect(state.missions).toHaveLength(0)
  })
  it('bounds the audit and restores monotonic sequence numbers from local storage',()=>{
    let state=initialState()
    for(let i=0;i<auditLimit+20;i++)state=dispatch(state,{type:'approval',value:i%2===0})
    expect(state.audit).toHaveLength(auditLimit)
    expect(state.audit[0].seq).toBe(state.seq-auditLimit+1)
    let saved=''
    const storage:StoragePort={getItem:()=>saved,setItem:(_,value)=>{saved=value}}
    save(storage,state)
    const current=restore(storage)
    expect(current.warning).toBeUndefined()
    expect(current.state).toEqual(state)
  })
})
