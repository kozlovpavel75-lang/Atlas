import {mkdtemp,mkdir,cp,rm,writeFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stageEngineering,GUIDE} from './stage-engineering.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const staging=await mkdtemp(path.join(tmpdir(),'atlas-engineering-'));
try {
  const {electronVersion}=await stageEngineering(root,staging);
  if(process.argv.includes('--stage-only')){console.log('Engineering staging verified: '+electronVersion);}
  else {
    const {packager}=await import('@electron/packager');
    const output=path.join(root,'out','engineering');await mkdir(output,{recursive:true});
    const name='ATLAS-Engineering',standard=path.join(output,name+'-win32-x64'),portable=path.join(output,name+'-Portable-win32-x64');
    for(const dir of [standard,portable]){try{await access(dir);throw Error('Output already exists: '+dir);}catch(e){if(e.code!=='ENOENT')throw e;}}
    const locations=await packager({dir:staging,out:output,name,executableName:'ATLAS',arch:'x64',platform:'win32',electronVersion,asar:true,overwrite:false,prune:false,win32metadata:{CompanyName:'ATLAS',FileDescription:'ATLAS Engineering — not release 1.0',ProductName:'ATLAS Engineering'}});
    if(locations.length!==1||path.resolve(locations[0])!==standard)throw Error('Unexpected package location');
    await access(path.join(standard,'ATLAS.exe'));
    for(const f of [GUIDE,'THIRD_PARTY_NOTICES.txt'])await cp(path.join(root,'docs',f),path.join(standard,f));
    await cp(standard,portable,{recursive:true,errorOnExist:true,force:false});
    await writeFile(path.join(portable,'portable.mode'),'ATLAS Engineering portable profile\n',{flag:'wx'});
    console.log([standard,portable].join('\n'));
  }
}finally{await rm(staging,{recursive:true,force:true});}
