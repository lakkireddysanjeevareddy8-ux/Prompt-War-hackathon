import { createApp } from './app.ts'
const port = Number(process.env.PORT ?? 8080)
if (!Number.isInteger(port) || port<1 || port>65535) throw new Error('PORT must be an integer from 1 to 65535.')
const server = createApp({geminiKey:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL})
server.listen(port,'0.0.0.0',()=>console.info(`RESQ SWARM listening on port ${port}`))
process.once('SIGTERM',()=>server.close())
