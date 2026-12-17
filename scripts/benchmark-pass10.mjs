// Same immutable LINK snapshot, camera pans, full export, history and reopen.
import {performance} from 'node:perf_hooks';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
const sizes=process.argv.slice(2).map(Number);if(!sizes.length)sizes.push(300,1000,3000);
if(sizes.some(n=>!Number.isInteger(n)||n<1||n>10000))throw Error('Specify 1–10000 nodes');
const timed=fn=>{const t=performance.now(),value=fn();return {ms:performance.now()-t,value};};
const round=n=>Math.round(n*10)/10;
const timedAsync=async fn=>{const t=performance.now(),value=await fn();return {ms:performance.now()-t,value};};
for(const n of sizes){
 const p=createProject('Camera stress','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 for(let i=0;i<n;i++){
  s.elements.push({kind:'shape',id:'n'+i,layerId,label:'Node '+i,geometry:{x:i%50*180,y:Math.floor(i/50)*100,w:120,h:64},resourceIds:[]});
  if(i)s.elements.push({kind:'connector',id:'e'+i,layerId,from:'n'+(i-1),to:'n'+i,resourceIds:[]});
 }
 const h=new ProjectHistory(p),render=i=>renderSheet(h.project,s.id,{viewport:{x:(i%6)*160,y:Math.floor(i%6/3)*80,w:1200,h:800},pixelsPerUnit:1});
 const cold=timed(()=>render(0)),pan=[];
 for(let i=0;i<18;i++)pan.push(timed(()=>render(i)).ms);
 pan.sort((a,b)=>a-b);
 const full=timed(()=>renderSheet(h.project,s.id,{target:'export'}));
 const edit=timed(()=>h.commit('Move first node',[{action:'replace',collection:'elements',sheetId:s.id,id:'n0',record:{...h.project.sheets[0].elements[0],geometry:{...s.elements[0].geometry,x:20}}}]));
 const undo=timed(()=>h.undo()),redo=timed(()=>h.redo());
 const restore=timed(()=>ProjectHistory.restore(h.project,h.snapshot()));
 const packed=await timedAsync(()=>encodeProject(h.project,{history:h.snapshot()}));
 const decoded=await timedAsync(()=>decodeProject(packed.value));
 if(decoded.value.project.revision!==h.project.revision)throw Error('Container revision mismatch');
 console.log(JSON.stringify({nodes:n,edges:n-1,coldMs:round(cold.ms),panMedianMs:round((pan[8]+pan[9])/2),panP95Ms:round(pan[17]),exportMs:round(full.ms),exportChars:full.value.svg.length,fallbacks:full.value.warnings.filter(w=>w.startsWith('Route fallback')).length,editMs:round(edit.ms),undoMs:round(undo.ms),redoMs:round(redo.ms),restoreMs:round(restore.ms),encodeMs:round(packed.ms),decodeMs:round(decoded.ms),containerBytes:packed.value.length,rssMiB:Math.round(process.memoryUsage().rss/2**20)}));
}
