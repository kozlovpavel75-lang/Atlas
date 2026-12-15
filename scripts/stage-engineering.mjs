import {cp,mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
export const GUIDE='ENGINEERING_WINDOWS.uk.md';
// The new studio uses native ESM + Node built-ins only, not the legacy Vite dist.
// Staging takes an empty destination; never removes a pre-existing directory.
export async function stageEngineering(root,dest){
  if(!path.isAbsolute(root)||!path.isAbsolute(dest)||root===dest)throw Error('Invalid staging paths');
  if((await readdir(dest)).length)throw Error('Staging destination must be empty');
  for(const entry of ['desktop','src/core','src/studio']){
    await mkdir(path.dirname(path.join(dest,entry)),{recursive:true});
    await cp(path.join(root,entry),path.join(dest,entry),{recursive:true,errorOnExist:true,force:false});
  }
  await mkdir(path.join(dest,'docs'));
  for(const name of [GUIDE,'THIRD_PARTY.md','THIRD_PARTY_NOTICES.txt'])await cp(path.join(root,'docs',name),path.join(dest,'docs',name),{errorOnExist:true,force:false});
  const metadata=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  if(typeof metadata.devDependencies?.electron!=='string'||!/^\d+\.\d+\.\d+$/.test(metadata.devDependencies.electron))throw Error('Exact Electron version required');
  await writeFile(path.join(dest,'package.json'),JSON.stringify({name:'atlas-engineering',productName:'ATLAS Engineering',version:'1.0.0-dev.23',private:true,main:'desktop/main.cjs',atlasEngineering:true,author:'ATLAS',description:'ATLAS engineering preview — not release 1.0'},null,2)+'\n',{flag:'wx'});
  return {electronVersion:metadata.devDependencies.electron};
}
