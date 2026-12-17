// Run only on a previously exercised Portable package after moving its whole directory.
import {_electron} from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import {access,readFile} from 'node:fs/promises';
const executable=process.env.ATLAS_TEST_EXE;
if(!executable||process.env.ATLAS_TEST_PORTABLE!=='1')throw Error('Specify relocated Portable executable');
const root=path.dirname(path.resolve(executable)),profile=path.join(root,'data','profile');
await access(path.join(root,'portable.mode'));
assert.equal((await readFile(path.join(profile,'atlas-relocation-check.txt'),'utf8')).trim(),'portable profile preserved');
let app;
try{
 app=await _electron.launch({executablePath:executable,timeout:30000});
 const window=await app.firstWindow();
 await window.locator('body[data-ui-theme="brass"]').waitFor({timeout:15000});
 const paths=await app.evaluate(({app})=>({userData:app.getPath('userData'),session:app.getPath('sessionData')}));
 const canonical=p=>path.resolve(p).toLowerCase();
 assert.equal(canonical(paths.userData),canonical(profile));
 assert.equal(canonical(paths.session),canonical(path.join(root,'data','session')));
 assert.equal(await window.evaluate(()=>localStorage.getItem('atlas.uiTheme')),'brass');
 assert.equal(window.url(),'atlas://studio/studio/index.html');
 console.log('PASS Portable relocated after first launch: profile, session and UI preferences preserved');
}finally{if(app)await app.close();}
