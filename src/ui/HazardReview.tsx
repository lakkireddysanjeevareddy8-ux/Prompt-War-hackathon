import { useState } from 'react'
import type { ReportedHazard } from '../../shared/intake'
import { hazardRoads } from '../agents/hazards'
import type { State } from '../model'
import type { Send } from './Missions'

export function HazardReview({hazard,state,send,onDecision}:{hazard:ReportedHazard;state:State;send:Send;onDecision:(message:string)=>void}) {
  const [road,setRoad]=useState('')
  const matches=hazardRoads(hazard,state)
  const ordered=[...matches.map(match=>match.id),...state.roads.filter(road=>!matches.some(match=>match.id===road.id)).map(road=>road.id)]
  return <fieldset className="intake-line hazard-review">
    <legend>Reported {hazard.kind} near {hazard.location}</legend>
    <p>{hazard.detail}</p>
    {matches.length?<ul className="alternatives">{matches.map(match=><li key={match.id}>{match.id}. {match.reason}</li>)}</ul>:
      <p>No road name or simulation site matched. Choose a segment only if you can identify it.</p>}
    <label>Simulation road<select value={road} onChange={event=>setRoad(event.target.value)}>
      <option value="">Choose a road segment</option>{ordered.map(id=><option key={id}>{id}</option>)}</select></label>
    <small>Closing a segment reroutes or holds affected simulated missions. The reported hazard remains unverified in the field.</small>
    <div className="row-actions">
      <button type="button" className="danger" disabled={!road} onClick={()=>{
        if (send({type:'reported-hazard',road,hazard,decision:'confirm'})) onDecision(road+' closed in the simulation. Affected missions replanned.')
      }}>Confirm simulation closure</button>
      <button type="button" className="secondary" onClick={()=>{
        if (send({type:'reported-hazard',road,hazard,decision:'reject'})) onDecision('Hazard report dismissed. Road restrictions unchanged.')
      }}>Dismiss hazard report</button>
    </div>
  </fieldset>
}
