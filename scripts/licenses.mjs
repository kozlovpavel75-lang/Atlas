import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { basename, join } from 'node:path'

const lock = JSON.parse(readFileSync('package-lock.json','utf8'))
const manifest = JSON.parse(readFileSync('package.json','utf8'))
const index = Object.entries(lock.packages).filter(([dir,entry])=>dir && (!entry.dev || dir === 'node_modules/electron'))
  .map(([dir,entry])=>({dir,entry}))
const notices = index.map(({dir,entry})=>{
  const name = entry.name ?? dir.slice(dir.lastIndexOf('node_modules/') + 13)
  const files = existsSync(dir) ? readdirSync(dir).filter(file=>/^(licen[cs]e|notice|copying)([. -]|$)/i.test(file)) : []
  return name + '@' + entry.version + ' — ' + (entry.license ?? 'see upstream metadata') + '\n' +
    files.map(file=>basename(file)+'\n'+readFileSync(join(dir,file),'utf8').replaceAll('\r\n','\n').trim()).join('\n\n')
})
writeFileSync('docs/THIRD_PARTY_NOTICES.txt',
  'ATLAS '+manifest.version+'\nThird-party software notices for the production dependency graph.\nElectron binary notices are also distributed with the runtime.\n\n'+notices.join('\n\n--------------------------------------------\n\n')+'\n')
