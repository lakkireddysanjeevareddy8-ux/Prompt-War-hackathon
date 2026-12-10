export const copilotTopics=['priority','assignment','risk','closure','supplies','shortage','contingency'] as const
export type CopilotTopic=typeof copilotTopics[number]
export type CopilotIntent={topic:CopilotTopic;focus:'summary'|'reason'|'alternatives'}
export const copilotSchema={
  type:'object',additionalProperties:false,required:['topic','focus'],
  properties:{topic:{type:'string',enum:copilotTopics},focus:{type:'string',enum:['summary','reason','alternatives']}},
}
export function validateIntent(value:unknown): CopilotIntent|undefined {
  if (!value || typeof value!=='object' || Object.keys(value).length!==2 || !('topic' in value) || !('focus' in value)) return
  const topic=copilotTopics.find(topic=>topic===value.topic)
  if (topic&&(value.focus==='summary'||value.focus==='reason'||value.focus==='alternatives')) return {topic,focus:value.focus}
}
export function localIntent(question:string): CopilotIntent {
  const focus=/\bwhy\b|\breason\b/i.test(question)?'reason':/\balternatives?\b|\boptions?\b/i.test(question)?'alternatives':'summary'
  const topics:[RegExp,CopilotTopic][]=[
    [/\bwhat (?:if|happens)|\b(?:closes?|closure|blocked road)\b/i,'closure'],
    [/\bassign(?:ed|ment)?\b|\bwhy\b.*\bvehicle\b/i,'assignment'],
    [/\bshortages?\b|\brun out\b|\bdepletion\b/i,'shortage'],
    [/\bsourc(?:e|ed|ing)\b|\bwarehouse\b|\binventory\b|\bavailable suppl/i,'supplies'],
    [/\bcontingency\b|\balternatives?\b|\bbreakdown\b|\brecover/i,'contingency'],
    [/\brisk\b|\bweather\b|\brestrict(?:ed|ions?)\b|\b(?:pending|active|held) missions?\b/i,'risk'],
  ]
  return {topic:topics.find(([pattern])=>pattern.test(question))?.[1]??'priority',focus}
}
export type CopilotResult={source:'gemini'|'deterministic';intent:CopilotIntent}
