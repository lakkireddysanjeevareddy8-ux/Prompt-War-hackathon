import { useRef, useState } from 'react'
import { ClipboardCheck, ClipboardPenLine, CornerDownRight, FileText, LoaderCircle, ScanLine } from 'lucide-react'
import { supplies, type ReliefInput, type State, type Supply, type Urgency } from '../model'
import type { IntakeDraft, IntakeFailure, IntakeResult } from '../../shared/intake'
import { validateIntake } from '../../shared/intake'
import type { Send } from './Missions'
import { HazardReview } from './HazardReview'

const reasons:Record<IntakeFailure,string> = {
  unconfigured:'Gemini is disabled on this server.',
  limited:'Gemini is busy or its quota is limited. Try later or complete the review manually.',
  permission:'Google denied Gemini access for the configured credential.',
  model:'The configured model or its structured-output settings are unavailable.',
  provider:'Gemini is temporarily unavailable.',
  'invalid-output':'Gemini returned an incomplete or invalid draft.',
}
type Line = { id:number; description:string; supply:Supply|''; units:string; include:boolean }
type Review = { draft?:IntakeDraft; notice:string; site:string; people:string; urgency:string; lines:Line[] }
async function extract(report:string): Promise<IntakeResult> {
  try {
    const response=await fetch('/api/intake',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({report}),signal:AbortSignal.timeout(12_000),
    })
    if (!response.ok) return {source:'manual',reason:'provider'}
    const result=await response.json() as IntakeResult
    if (result.source==='gemini') {
      const draft=validateIntake(result.draft)
      return draft ? {source:'gemini',draft} : {source:'manual',reason:'invalid-output'}
    }
    if (result.source==='manual'&&Object.hasOwn(reasons,result.reason)) return result
  } catch { /* Continue with manual review. */ }
  return {source:'manual',reason:'provider'}
}
export function RequestIntake({state,send}:{state:State;send:Send}) {
  const [report,setReport]=useState('')
  const [busy,setBusy]=useState(false)
  const [review,setReview]=useState<Review>()
  const [status,setStatus]=useState('')
  const [reviewedHazards,setReviewedHazards]=useState<number[]>([])
  const nextId=useRef(0)
  const heading=useRef<HTMLHeadingElement>(null)
  const reportField=useRef<HTMLTextAreaElement>(null)
  const confirmation=useRef<HTMLParagraphElement>(null)
  const sites=state.sites.filter(site=>site.kind==='hospital'||site.kind==='camp')
  const newLine=():Line=>({id:++nextId.current,description:'',supply:'',units:'',include:true})
  function openReview(draft?: IntakeDraft,notice='Manual review') {
    setReviewedHazards([])
    const exact=sites.find(site=>site.name.toLowerCase()===draft?.location?.trim().toLowerCase())
    const lines=draft?.supplies.map(item=>({
      id:++nextId.current,description:item.description,supply:item.kind==='Other'?'':item.kind,
      units:item.quantity?.toString()??'',include:true,
    } satisfies Line))
    setReview({draft,notice,site:exact?.id??'',people:draft?.people?.toString()??'',urgency:draft?.urgency?.toString()??'',
      lines:lines?.length?lines:[newLine()]})
    requestAnimationFrame(()=>heading.current?.focus())
  }
  function changeLine(id:number,value:Partial<Line>) {
    setReview(current=>current&&({...current,lines:current.lines.map(line=>line.id===id?{...line,...value}:line)}))
  }
  return <section className="panel intake-panel" aria-labelledby="intake-heading">
    <header className="panel-head"><div><h2 id="intake-heading"><ClipboardPenLine size={17}/> Emergency request intake</h2><p>Review extracted supply requests before sending them to the swarm.</p></div>
      <div className="intake-steps" aria-label="Intake progress">
        <span className={!review?'intake-current':''}><FileText size={14}/> Report</span>
        <CornerDownRight size={13} aria-hidden="true"/>
        <span className={review?'intake-current':''}><ClipboardCheck size={14}/> Operator review</span>
      </div>
    </header>
    <form className="stack-form intake-composer" aria-busy={busy} onSubmit={async event=>{
      event.preventDefault()
      setBusy(true);setReview(undefined);setStatus('')
      try {
        const result=await extract(report)
        if (result.source==='gemini') openReview(result.draft,'Gemini draft · operator review required')
        else openReview(undefined,reasons[result.reason])
      } finally {setBusy(false)}
    }}>
      <label>Incident report<textarea ref={reportField} required minLength={10} maxLength={2000} rows={4} value={report} onChange={event=>setReport(event.target.value)} disabled={busy} aria-describedby="report-guidance" placeholder="Describe the location, people affected, supplies needed and hazards reported."/></label>
      <div className="intake-guidance"><small id="report-guidance">Extraction sends this text to Google Gemini. Keep names, contact details and sensitive field information out of the report.</small><small className="intake-length">{report.length} / 2000</small></div>
      <div className="row-actions"><button className="primary" disabled={busy}>{busy?<LoaderCircle className="process-spinner" size={15}/>:<ScanLine size={15}/>} {busy?'Extracting…':'Extract with Gemini'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setStatus('');openReview()}}>Enter manually</button></div>
    </form>
    {busy&&<p className="intake-processing" role="status"><LoaderCircle className="process-spinner" size={16}/> Extracting location, urgency and supply quantities. Your report stays a draft until you confirm it.</p>}
    {status&&<p ref={confirmation} className="empty" role="status" tabIndex={-1}>{status}</p>}
    {review&&<form className="stack-form intake-review" aria-labelledby="review-heading" onSubmit={event=>{
      event.preventDefault()
      const values:ReliefInput[]=[]
      for (const line of review.lines.filter(line=>line.include)) {
        if (!line.supply) return
        values.push({site:review.site,people:Number(review.people),urgency:Number(review.urgency) as Urgency,supply:line.supply,units:Number(line.units)})
      }
      if (send({type:'request-batch',values})) {
        setReview(undefined);setReport('');setStatus(`${values.length} supply line(s) confirmed and passed to the swarm.`)
        requestAnimationFrame(()=>confirmation.current?.focus())
      }
    }}>
      <div className="intake-review-title"><h3 id="review-heading" tabIndex={-1} ref={heading}>Review and confirm</h3>
        <span className={`pill ${review.draft?'teal':'amber'}`}><i/>{review.draft?'Gemini extraction':'Manual review'}</span></div>
      <p className={`review-notice ${review.draft?'':'review-manual'}`} role="status">{review.notice}</p>
      {review.draft&&<dl className="intake-facts"><dt>Reported location</dt><dd>{review.draft.location??'Missing or ambiguous'}</dd>
        <dt>Reported risks</dt><dd>{review.draft.risks.join(', ')||'None extracted'}</dd>
        <dt>Missing information</dt><dd>{review.draft.missing.join(', ')||'None flagged'}</dd></dl>}
      {review.draft?.hazards?.map((hazard,index)=>reviewedHazards.includes(index)?null:
        <HazardReview key={index} hazard={hazard} state={state} send={send} onDecision={message=>{
          setReviewedHazards(current=>[...current,index])
          setStatus(message)
          requestAnimationFrame(()=>confirmation.current?.focus())
        }}/>)}
      {review.draft?.hazards?.length&&!review.draft.supplies.length?
        <p className="empty">This report contains no extracted supply lines. You can complete hazard review on its own.</p>:null}
      <div className="intake-fields">
        <label>Simulation destination<select required value={review.site} onChange={e=>setReview({...review,site:e.target.value})}><option value="">Select a verified simulation site</option>{sites.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></label>
        <label>Affected population<input required type="number" min={1} max={100000} value={review.people} onChange={e=>setReview({...review,people:e.target.value})}/></label>
        <label>Reviewed urgency<select required value={review.urgency} onChange={e=>setReview({...review,urgency:e.target.value})}><option value="">Select urgency</option><option value="1">Standard</option><option value="2">High</option><option value="3">Critical</option></select></label>
      </div>
      {review.lines.map((line,index)=><fieldset key={line.id} className="intake-line">
        <legend>Supply line {index+1}{line.description?` · ${line.description}`:''}</legend>
        <label className="toggle"><input type="checkbox" checked={line.include} onChange={e=>changeLine(line.id,{include:e.target.checked})}/> Include line {index+1}</label>
        <label>Inventory category<select required={line.include} disabled={!line.include} value={line.supply} onChange={e=>changeLine(line.id,{supply:e.target.value as Supply|''})}><option value="">Select category</option>{supplies.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Inventory units<input type="number" required={line.include} disabled={!line.include} min={1} max={100000} value={line.units} onChange={e=>changeLine(line.id,{units:e.target.value})}/></label>
      </fieldset>)}
      <small>Confirm the category and unit count for each included line. Exclude unsupported supplies.</small>
      <div className="row-actions"><button type="button" className="secondary" disabled={review.lines.length>=12} onClick={()=>setReview({...review,lines:[...review.lines,newLine()]})}>Add supply line</button>
        <button className="primary" disabled={!review.lines.some(line=>line.include)}>Confirm relief requests</button>
        <button type="button" className="secondary" onClick={()=>{setReview(undefined);requestAnimationFrame(()=>reportField.current?.focus())}}>Cancel review</button></div>
    </form>}
  </section>
}
