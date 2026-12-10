import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import type { CopilotResult } from '../../shared/copilot'
import type { Observation, State } from '../model'
import { answer, interpret } from '../services/copilot'
import { getWeather } from '../services/monitoring'

const examples=[
  'Which community needs immediate assistance?',
  'Which missions are at risk?',
  'What happens if Budameru crossing closes?',
  'Which supplies are likely to run out?',
]

export function Copilot({state}:{state:State}) {
  const [question,setQuestion]=useState('')
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState<{question:string;intent:CopilotResult;weather?:Observation}>()
  const facts=result?answer(state,result.question,result.intent.intent,result.weather):[]
  return <section className="panel" aria-labelledby="copilot-heading">
    <header className="panel-head"><div><h2 id="copilot-heading"><MessageSquare size={17}/> RESQ AI Copilot</h2>
      <p>Ask about priorities, assignments, supply, risks or a simulated road closure.</p></div></header>
    <form className="stack-form" aria-busy={busy} onSubmit={async event=>{
      event.preventDefault()
      const text=question.trim()
      if(text.length<4||busy) return
      setBusy(true)
      try {
        const [intent,reading]=await Promise.all([interpret(text),getWeather(AbortSignal.timeout(5000))])
        setResult({question:text,intent,weather:reading.source==='live'?reading:undefined})
      } finally {setBusy(false)}
    }}>
      <label>Operational question<textarea required minLength={4} maxLength={400} rows={2} disabled={busy}
        value={question} onChange={event=>setQuestion(event.target.value)} aria-describedby="copilot-privacy"/></label>
      <small id="copilot-privacy">Only the question goes to Gemini for interpretation. Keep reports and personal details out of the question. Answers and what-ifs use this browser’s scenario.</small>
      <div className="row-actions"><button className="primary" disabled={busy||question.trim().length<4}>{busy?'Checking…':'Ask Copilot'}</button></div>
      <details><summary>Example questions</summary><div className="row-actions">
        {examples.map(example=><button key={example} type="button" className="secondary" disabled={busy} onClick={()=>setQuestion(example)}>{example}</button>)}
      </div></details>
    </form>
    <div role="status" className={result||busy?'empty':undefined}>
      {busy?'Checking current conditions and interpreting the question…':result&&<>
        <p><strong>{result.intent.source==='gemini'?'Gemini interpretation':'Local interpretation'}</strong> · Simulation analysis at step {state.tick}</p>
        <ul className="alternatives">{facts.map((fact,index)=><li key={index}>{fact}</li>)}</ul>
      </>}
    </div>
  </section>
}
