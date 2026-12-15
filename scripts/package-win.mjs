import { packager } from '@electron/packager'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, cp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { version } = require('electron/package.json')
const packageInfo = require('../package.json')
const root = fileURLToPath(new URL('../', import.meta.url))
const staging = await mkdtemp(path.join(tmpdir(),'atlas-package-'))
try {
  await cp(path.join(root,'dist'), path.join(staging,'dist'), {recursive:true})
  await cp(path.join(root,'desktop'), path.join(staging,'desktop'), {recursive:true})
  await cp(path.join(root,'src','core'), path.join(staging,'src','core'), {recursive:true})
  await cp(path.join(root,'src','studio'), path.join(staging,'src','studio'), {recursive:true})
  await mkdir(path.join(staging,'docs'))
  for (const entry of ['USER_GUIDE.uk.md','THIRD_PARTY.md','THIRD_PARTY_NOTICES.txt']) {
    await cp(path.join(root,'docs',entry),path.join(staging,'docs',entry))
  }
  await writeFile(path.join(staging,'package.json'), JSON.stringify({
    name:'atlas-studio', productName:'ATLAS', version:packageInfo.version, main:'desktop/main.cjs',
    author:packageInfo.author, description:packageInfo.description,
  }))
  const locations = await packager({
    dir:staging, out:path.join(root,'out'), name:'ATLAS', executableName:'ATLAS',
    arch:'x64', platform:'win32', electronVersion:version, asar:true, overwrite:true,
    win32metadata:{CompanyName:'ATLAS',FileDescription:packageInfo.description,ProductName:'ATLAS'},
  })
  for (const dir of locations) {
    await cp(path.join(root,'docs','USER_GUIDE.uk.md'),path.join(dir,'USER_GUIDE.uk.md'))
    await cp(path.join(root,'docs','THIRD_PARTY_NOTICES.txt'),path.join(dir,'THIRD_PARTY_NOTICES.txt'))
  }
  console.log(locations.join('\n'))
} finally { await rm(staging,{recursive:true,force:true}) }
