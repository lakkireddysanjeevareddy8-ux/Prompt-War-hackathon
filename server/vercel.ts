import type { IncomingMessage, ServerResponse } from 'node:http'
import { createRequestHandler, type ApiPath } from './app.ts'
import { resolveGeminiModel } from './integrations.ts'

export function vercelHandler(path:ApiPath) {
  const {model,source}=resolveGeminiModel(process.env.GEMINI_MODEL)
  const handle=createRequestHandler({geminiKey:process.env.GEMINI_API_KEY,model})
  const reportModel=path==='/api/briefing'||path==='/api/intake'||path==='/api/copilot'
  return (request:IncomingMessage,response:ServerResponse) => {
    if (reportModel) {
      response.setHeader('X-Resq-Gemini-Model',model)
      response.setHeader('X-Resq-Gemini-Model-Source',source)
    }
    return handle(request,response,path)
  }
}
