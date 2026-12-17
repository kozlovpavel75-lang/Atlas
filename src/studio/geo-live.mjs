import {viewportTiles,tileKey} from '../core/osm.mjs';
// Only the current visible viewport is requested. No prefetch or background area download.
// Raster payloads stay in a bounded transient cache, not in the project or its history.
export function liveMap(native,changed){
 const cache=new Map(),failed=new Map(),off=new Set();let timer=null,busy=false,blocked=false,scope='',wanted=[],signature='',generation=0,state='offline',eligible=false,viewport=null;
 const notify=s=>{if(state!==s){state=s;changed();}};
 const stopTimer=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
 const retryMs=30000;
 const expire=()=>{const now=Date.now();for(const [key,at] of failed)if(now-at>=retryMs)failed.delete(key);};
 const schedule=(delay=300)=>{stopTimer();if(!eligible||blocked||busy)return;expire();const missing=wanted.filter(t=>!cache.has(tileKey(t)));if(!missing.length)return;const now=Date.now(),wait=Math.min(...missing.map(t=>Math.max(0,(failed.get(tileKey(t))??-Infinity)+retryMs-now)));timer=setTimeout(()=>{timer=null;expire();void pump();},Math.max(delay,wait));timer?.unref?.();};
 async function pump(){
  if(!eligible||blocked||busy)return;
  const tiles=wanted.filter(t=>!cache.has(tileKey(t))&&!failed.has(tileKey(t))).slice(0,4);if(!tiles.length)return;
  busy=true;const epoch=generation;notify('loading');
  try{const result=await native.visibleOsm(tiles);
   if(epoch!==generation)return;
   if(result===null){blocked=true;notify('denied');return;}
   const keys=new Set();for(const entry of result){const key=tileKey(entry.tile);if(!tiles.some(t=>tileKey(t)===key))continue;keys.add(key);cache.delete(key);cache.set(key,entry.raster);}
   for(const t of tiles)if(!keys.has(tileKey(t)))failed.set(tileKey(t),Date.now());
   while(cache.size>96)cache.delete(cache.keys().next().value);
   while(failed.size>128)failed.delete(failed.keys().next().value);
   if(!eligible){state='offline';return;}
   state=wanted.some(t=>cache.has(tileKey(t)))?'online':'unavailable';changed();
  }catch{if(epoch===generation){for(const t of tiles)failed.set(tileKey(t),Date.now());notify('unavailable');}}
  finally{while(failed.size>128)failed.delete(failed.keys().next().value);busy=false;schedule(350);}
 }
 return {
  update(key,view,zoom,allow){const next=!!native?.visibleOsm&&allow&&!off.has(key);if(key!==scope||next!==eligible){generation++;scope=key;eligible=next;signature='';wanted=[];stopTimer();if(!next)state='offline';}
   viewport=view;if(!next||blocked)return;
   const tiles=viewportTiles(view,zoom),sig=tiles.map(tileKey).join(',');
   let retry=false;for(const t of tiles){const k=tileKey(t);if(failed.has(k)&&Date.now()-failed.get(k)>30000){failed.delete(k);retry=true;}}
   if(sig===signature&&!retry)return;signature=sig;wanted=tiles;
   const missing=tiles.some(t=>!cache.has(tileKey(t))&&!failed.has(tileKey(t)));state=tiles.some(t=>cache.has(tileKey(t)))?'online':missing?'loading':'unavailable';schedule(180);
  },
  tiles(){
   if(!eligible||blocked||!viewport||!wanted.length)return undefined;
   const target=new Set(wanted.map(tileKey)),rasters=wanted.map(t=>cache.get(tileKey(t))).filter(Boolean);
   // Use previously viewed tiles while the current resolution is still arriving.
   // Never fetch fallback tiles: this is a display-only reuse of the in-memory cache.
   const z=wanted[0].z,intersects=key=>{const [level,x,y]=key.split('/').map(Number),size=3600000/2**level,left=x*size-1800000,top=y*size-1800000;return left<viewport.x+viewport.w&&left+size>viewport.x&&top<viewport.y+viewport.h&&top+size>viewport.y;};
   const fallback=rasters.length===wanted.length?[]:[...cache.entries()].filter(([key])=>!target.has(key)&&intersects(key)).sort((a,b)=>Math.abs(Number(a[0].split('/')[0])-z)-Math.abs(Number(b[0].split('/')[0])-z)).slice(0,24).sort((a,b)=>Number(a[0].split('/')[0])-Number(b[0].split('/')[0])).map(([,r])=>r);
   return fallback.length||rasters.length?[...fallback,...rasters]:undefined;
  },
  state(){return eligible?(blocked?'denied':state):'offline';},
  enabled(key){return !off.has(key)&&!blocked;},
  disable(key){off.add(key);eligible=false;wanted=[];signature='';generation++;stopTimer();state='offline';},
  enable(key){off.delete(key);blocked=false;failed.clear();signature='';},
  reset(){generation++;cache.clear();failed.clear();off.clear();wanted=[];signature='';scope='';eligible=false;viewport=null;stopTimer();state='offline';}
 };
}
