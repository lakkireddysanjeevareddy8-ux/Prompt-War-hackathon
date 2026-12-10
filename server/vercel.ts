import type { IncomingMessage, ServerResponse } from 'node:http'
import { createRequestHandler, type ApiPath } from './app.ts'
import { resolveGeminiModel } from './integrations.ts'

export function vercelHandler(path:ApiPath) {
  const configuredModel=process.env.GEMINI_MODEL?.trim()
  const model=resolveGeminiModel(configuredModel)
  const handle=createRequestHandler({geminiKey:process.env.GEMINI_API_KEY,model})
  const reportModel=path==='/api/briefing'||path==='/api/intake'
  return (request:IncomingMessage,response:ServerResponse) => {
    if (reportModel && /^gemini-[a-z0-9.-]{1,73}$/.test(model)) {
      response.setHeader('X-Resq-Gemini-Model',model)
      response.setHeader('X-Resq-Gemini-Model-Source',configuredModel?'runtime-env':'default')
    }
    return handle(request,response,path)
  }
}
