import {tileUrl,tileBounds,validateTile,validateTileBatch,OSM_ATTRIBUTION} from '../src/core/osm.mjs';
// Fetch injected from an isolated Chromium session: HTTP cache and validators
// are handled by Chromium, not by renderer or project storage.
export class OsmService {
  #busy=false; #last=-Infinity; #until=-Infinity; #fetch; #clock;
  constructor(fetcher,clock=()=>Date.now()){this.#fetch=fetcher;this.#clock=clock;}
  async view(tile,{consent=false}={}){
    validateTile(tile);if(consent!==true)throw Error('OSM consent required');if(this.#clock()<this.#until)throw Error('OSM cooldown');if(this.#busy||this.#clock()-this.#last<1500)throw Error('OSM request limit');
    this.#busy=true;this.#last=this.#clock();try{return await this.#load(tile);}finally{this.#busy=false;}
  }
  async visible(tiles,{consent=false}={}){
    validateTileBatch(tiles);if(consent!==true)throw Error('OSM consent required');if(this.#clock()<this.#until)throw Error('OSM cooldown');if(this.#busy||this.#clock()-this.#last<300)throw Error('OSM request limit');this.#busy=true;this.#last=this.#clock();
    try{const out=[];for(let i=0;i<tiles.length&&this.#clock()>=this.#until;i+=2){const results=await Promise.allSettled(tiles.slice(i,i+2).map(tile=>this.#load(tile)));for(let j=0;j<results.length;j++)if(results[j].status==='fulfilled')out.push({tile:tiles[i+j],raster:results[j].value});}return out;}finally{this.#busy=false;}
  }
  async #load(tile){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const r=await this.#fetch(tileUrl(tile),{method:'GET',redirect:'error',credentials:'omit',headers:{'User-Agent':'ATLAS-Analytical-Studio/1.0 (https://github.com/kozlovpavel75-lang/Atlas)'},signal:controller.signal});
      if([403,429,503].includes(r.status)){
        const raw=r.headers.get('retry-after'),seconds=raw&&/^\d+$/.test(raw)?Number(raw)*1000:raw?Date.parse(raw)-this.#clock():0;
        const pause=Math.max(r.status===403?3600000:60000,Number.isFinite(seconds)?seconds:0);
        this.#until=Math.max(this.#until,this.#clock()+pause);
      }
      if(!r.ok||!/^image\/png(?:;|$)/i.test(r.headers.get('content-type')??''))throw Error('OSM tile unavailable');
      const len=Number(r.headers.get('content-length'));if(len>512*1024)throw Error('OSM tile too large');
      const reader=r.body?.getReader();if(!reader)throw Error('Empty OSM tile');const chunks=[];let size=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512*1024)throw Error('OSM tile too large');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
      const bytes=Buffer.concat(chunks);if(bytes.length<24||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==256||bytes.readUInt32BE(20)!==256)throw Error('Invalid OSM tile PNG');
      return {data:'data:image/png;base64,'+bytes.toString('base64'),...tileBounds(tile),attribution:OSM_ATTRIBUTION,visible:true,opacity:1};
    }finally{clearTimeout(timer);}
  }
}

