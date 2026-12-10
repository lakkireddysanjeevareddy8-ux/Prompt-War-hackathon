import type { IncomingMessage, ServerResponse } from 'node:http'
import { createRequestHandler, type ApiPath } from './app.ts'

export function vercelHandler(path:ApiPath) {
  const handle=createRequestHandler({
    geminiKey:process.env.GEMINI_API_KEY,
    model:process.env.GEMINI_MODEL,
  })
  return (request:IncomingMessage,response:ServerResponse) => handle(request,response,path)
}
