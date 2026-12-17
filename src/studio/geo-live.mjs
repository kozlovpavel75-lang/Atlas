import {viewportTiles,tileKey} from '../core/osm.mjs';
// Only visible tiles. No speculative requests, no offline tile archives.
// Timers/clock are injectable so retry, scope and cache behaviour can be tested.
export function liveMap(native,changed,{now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const cache=new Map(),failed=new Map(),off=new Set();let timer=null,pending=null,blocked=false,scope='',wanted=[],signature='',generation=0,state='offline',eligible=false,viewport=null;
 const notify=s=>{if(state!==s){state=s;changed();}};
 const stopTimer=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 const fresh=key=>{const entry=cache.get(key);if(entry&&now()-entry.at>=300000){cache.delete(key);return false;}return !!entry;};
 const touch=key=>{const entry=cache.get(key);if(entry){cache.delete(key);cache.set(key,entry);}return entry?.raster;};
 const failure=key=>{const attempts=(failed.get(key)?.attempts??0)+1;failed.set(key,{attempts,next:now()+Math.min(300000,30000*2**(attempts-1))});};
 const available=()=>wanted.filter(t=>fresh(tileKey(t))).length;
 const displayState=()=>{const count=available();return count===wanted.length&&count?'online':count?'partial':wanted.some(t=>(failed.get(tileKey(t))?.attempts??0)<3)?'loading':'unavailable';};
 function schedule(delay=300){
  stopTimer();if(!eligible||blocked||pending)return;
  const missing=wanted.filter(t=>!fresh(tileKey(t))&&(failed.get(tileKey(t))?.attempts??0)<3);if(!missing.length)return;
  const wait=Math.min(...missing.map(t=>Math.max(0,(failed.get(tileKey(t))?.next??0)-now())));
  timer=setTimer(()=>{timer=null;void pump();},Math.max(delay,wait));timer?.unref?.();
 }
 async function pump(){
  if(!eligible||blocked||pending)return;
  const tiles=wanted.filter(t=>!fresh(tileKey(t))&&(failed.get(tileKey(t))?.attempts??0)<3&&(failed.get(tileKey(t))?.next??0)<=now()).slice(0,4);
  if(!tiles.length){schedule();return;}
  const epoch=generation,requested=new Set(tiles.map(tileKey));
  // Set pending before notifying: redraw may call update synchronously.
  pending=Promise.resolve().then(()=>native.visibleOsm(tiles));notify(available()?'partial':'loading');
  try{
   const result=await pending;
   if(epoch!==generation)return;
   if(result===null){blocked=true;notify('denied');return;}
   if(!Array.isArray(result))throw Error('Invalid tile response');
   const keys=new Set();
   for(const entry of result){const key=tileKey(entry.tile);if(!requested.has(key))continue;keys.add(key);failed.delete(key);cache.delete(key);cache.set(key,{raster:entry.raster,at:now()});}
   for(const key of requested)if(!keys.has(key))failure(key);
   // Evict other cached tiles first, preserving the current viewport.
   const target=new Set(wanted.map(tileKey));while(cache.size>96){const key=[...cache.keys()].find(k=>!target.has(k))??cache.keys().next().value;cache.delete(key);}
   while(failed.size>128)failed.delete(failed.keys().next().value);
   if(eligible){state=available()?displayState():'unavailable';changed();}
  }catch{if(epoch===generation){for(const key of requested)failure(key);notify(available()?'partial':'unavailable');}}
  finally{pending=null;while(failed.size>128)failed.delete(failed.keys().next().value);schedule(350);}
 }
 return {
  update(key,view,zoom,allow){
   const next=!!native?.visibleOsm&&allow&&!off.has(key);
   if(key!==scope||next!==eligible){generation++;scope=key;eligible=next;signature='';wanted=[];stopTimer();if(!next)state='offline';}
   viewport=view;if(!next||blocked)return;
   const tiles=viewportTiles(view,zoom),sig=tiles.map(tileKey).join(',');
   const changedView=sig!==signature;signature=sig;wanted=tiles;
   for(const t of wanted)if(fresh(tileKey(t)))touch(tileKey(t));
   if(changedView)state=displayState();
   if(changedView||timer===null&&!pending)schedule(180);
  },
  tiles(){
   if(!eligible||blocked||!viewport||!wanted.length)return undefined;
   const target=new Set(wanted.map(tileKey)),rasters=wanted.map(t=>fresh(tileKey(t))?touch(tileKey(t)):null).filter(Boolean);
   const z=wanted[0].z,intersects=key=>{const [level,x,y]=key.split('/').map(Number),size=3600000/2**level,left=x*size-1800000,top=y*size-1800000;return left<viewport.x+viewport.w&&left+size>viewport.x&&top<viewport.y+viewport.h&&top+size>viewport.y;};
   // Reuse only already viewed lower-resolution tiles while details load.
   const fallback=rasters.length===wanted.length?[]:[...cache.entries()].filter(([key])=>!target.has(key)&&Number(key.split('/')[0])<z&&intersects(key)&&fresh(key)).sort((a,b)=>Number(b[0].split('/')[0])-Number(a[0].split('/')[0])).slice(0,24).reverse().map(([,entry])=>entry.raster);
   return fallback.length||rasters.length?[...fallback,...rasters]:undefined;
  },
  state(){return eligible?(blocked?'denied':state):'offline';},
  coverage(){return {loaded:available(),total:wanted.length};},
  enabled(key){return !off.has(key)&&!blocked;},
  disable(key){off.add(key);eligible=false;wanted=[];signature='';generation++;stopTimer();state='offline';},
  enable(key){off.delete(key);blocked=false;failed.clear();signature='';},
  async idle(){try{await pending;}catch{}},
  reset(){generation++;cache.clear();failed.clear();off.clear();wanted=[];signature='';scope='';eligible=false;viewport=null;stopTimer();state='offline';}
 };
}
