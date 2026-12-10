import { build } from 'esbuild'
import { cp, mkdir, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
const output=join(root,'.vercel','output')
const endpoints=['healthz','weather','briefing','intake','copilot']
const json=(value)=>JSON.stringify(value,null,2)+'\n'

await mkdir(output,{recursive:true})
await cp(join(root,'dist'),join(output,'static'),{recursive:true})

await Promise.all(endpoints.map(async name=>{
  const directory=join(output,'functions','api',name+'.func')
  const result=await build({
    absWorkingDir:root,
    entryPoints:['server/vercel-entry/'+name+'.ts'],
    outfile:join(directory,'index.js'),
    bundle:true,
    platform:'node',
    target:'node24',
    format:'cjs',
    metafile:true,
    footer:{js:'module.exports = module.exports.default;'},
  })
  const imports=Object.values(result.metafile.outputs).flatMap(file=>file.imports)
  if (imports.some(entry=>!entry.external||!isBuiltin(entry.path))) {
    throw new Error(`Function ${name} has an unbundled runtime dependency`)
  }
  await writeFile(join(directory,'package.json'),json({type:'commonjs'}))
  await writeFile(join(directory,'.vc-config.json'),json({
    runtime:'nodejs24.x',handler:'index.js',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:20,
  }))
  console.info(`Bundled /api/${name} with only Node built-in imports`)
}))

await writeFile(join(output,'config.json'),json({
  version:3,
  routes:[{src:'^/healthz$',dest:'/api/healthz'},{handle:'filesystem'}],
}))
