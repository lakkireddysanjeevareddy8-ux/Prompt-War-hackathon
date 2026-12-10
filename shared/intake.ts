export const supplyKinds = ['Water','Food','Medical'] as const
export const hazardKinds = ['flooding','road damage','obstruction','other'] as const
export type ReportedHazard = {kind:typeof hazardKinds[number];location:string;detail:string}
export type IntakeDraft = {
  location: string | null
  people: number | null
  urgency: 1 | 2 | 3 | null
  supplies: { description: string; kind: typeof supplyKinds[number] | 'Other'; quantity: number | null }[]
  risks: string[]
  missing: string[]
  hazards?: ReportedHazard[]
}
export type IntakeFailure = 'unconfigured' | 'limited' | 'permission' | 'model' | 'provider' | 'invalid-output'
export type IntakeResult = { source:'gemini'; draft:IntakeDraft } | { source:'manual'; reason:IntakeFailure }
const string = {type:'string'}
export const intakeSchema = {
  type:'object',additionalProperties:false,
  required:['location','people','urgency','supplies','risks','missing'],
  properties:{
    location:{type:['string','null']},people:{type:['integer','null'],minimum:1,maximum:100000},
    urgency:{type:['integer','null'],minimum:1,maximum:3},
    supplies:{type:'array',maxItems:12,items:{
      type:'object',additionalProperties:false,required:['description','kind','quantity'],
      properties:{description:string,kind:{type:'string',enum:[...supplyKinds,'Other']},quantity:{type:['integer','null'],minimum:1,maximum:100000}},
    }},
    risks:{type:'array',maxItems:8,items:string},missing:{type:'array',maxItems:8,items:string},
    hazards:{type:'array',maxItems:6,items:{
      type:'object',additionalProperties:false,required:['kind','location','detail'],
      properties:{kind:{type:'string',enum:hazardKinds},location:string,detail:string},
    }},
  },
}
function record(value: unknown, keys: string[]): value is Record<string,unknown> {
  return typeof value==='object' && value!==null && Object.keys(value).length===keys.length &&
    keys.every(key=>Object.hasOwn(value,key))
}
const text = (v: unknown): v is string => typeof v==='string' && v.trim().length>0 && v.length<=240
const count = (v: unknown): v is number|null => v===null || typeof v==='number' && Number.isInteger(v) && v>=1 && v<=100000
const list = (v: unknown): v is string[] => Array.isArray(v) && v.length<=8 && v.every(text)
export function validateHazard(value:unknown): ReportedHazard|undefined {
  if (!record(value,['kind','location','detail']) || !text(value.location) || !text(value.detail)) return
  const kind=hazardKinds.find(kind=>kind===value.kind)
  if (kind) return {kind,location:value.location,detail:value.detail}
}
export function validateIntake(value: unknown): IntakeDraft | undefined {
  const hasHazards=Boolean(value&&typeof value==='object'&&Object.hasOwn(value,'hazards'))
  if (!record(value,hasHazards?[...intakeSchema.required,'hazards']:intakeSchema.required)) return
  const {location,people,urgency,supplies,risks,missing,hazards}=value
  if (!(location===null||text(location)) || !count(people) ||
      !(urgency===null||urgency===1||urgency===2||urgency===3) ||
      !list(risks) || !list(missing) || !Array.isArray(supplies) || supplies.length>12) return
  const parsed: IntakeDraft['supplies']=[]
  for (const item of supplies) {
    if (!record(item,['description','kind','quantity'])) return
    const {description,kind,quantity}=item
    if (!text(description) || !count(quantity) || !(kind==='Water'||kind==='Food'||kind==='Medical'||kind==='Other')) return
    parsed.push({description,kind,quantity})
  }
  const result: IntakeDraft={location,people,urgency,supplies:parsed,risks,missing}
  if (hasHazards) {
    if (!Array.isArray(hazards)||hazards.length>6) return
    result.hazards=[]
    for (const value of hazards) {
      const hazard=validateHazard(value)
      if (!hazard) return
      result.hazards.push(hazard)
    }
  }
  return result
}
