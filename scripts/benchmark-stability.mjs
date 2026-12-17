// Reproducible synthetic LINK/history stress; no packaging, browser or network.
import {performance} from 'node:perf_hooks';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {renderSheet} from '../src/core/render.mjs';

const sizes=process.argv.slice(2).map(Number);
if(!sizes.length)sizes.push(300,3000,10000);
if(sizes.some(n=>!Number.isInteger(n)||n<1||n>20000))throw Error('Specify 1–20000 nodes');
for(const n of sizes){
 const p=createProject('Stress','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 for(let i=0;i<n;i++){
  s.elements.push({kind:'shape',id:'n'+i,layerId,label:'Node '+i,geometry:{x:i%100*180,y:Math.floor(i/100)*100,w:120,h:64},resourceIds:[]});
  if(i)s.elements.push({kind:'connector',id:'e'+i,layerId,from:'n'+(i-1),to:'n'+i,resourceIds:[]});
 }
 const h=new ProjectHistory(p),ops=h.project.sheets[0].elements.filter(e=>e.kind==='shape').map(e=>({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,geometry:{...e.geometry,x:e.geometry.x+10}}}));
 let t=performance.now();h.commit('Move',ops);const commitMs=Math.round(performance.now()-t);
 t=performance.now();let reopen='ok';try{ProjectHistory.restore(h.project,h.snapshot());}catch(e){reopen=e.message;}
 const restoreMs=Math.round(performance.now()-t),renderMs=[];
 for(let i=0;i<3;i++){t=performance.now();renderSheet(h.project,s.id,{viewport:{x:0,y:0,w:1200,h:800},pixelsPerUnit:1});renderMs.push(Math.round(performance.now()-t));}
 console.log(JSON.stringify({nodes:n,edges:n-1,commitMs,restoreMs,reopen,renderMs,renderMedianMs:[...renderMs].sort((a,b)=>a-b)[1]}));
}
