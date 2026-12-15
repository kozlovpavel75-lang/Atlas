import {tileUrl,tileBounds,validateTile,OSM_ATTRIBUTION} from '../src/core/osm.mjs';
// Fetch injected from an isolated Chromium session: HTTP cache and validators
// are handled by Chromium, not by renderer or project storage.
export class OsmService {
  #busy=false; #last=-Infinity; #fetch; #clock;
  constructor(fetcher,clock=()=>Date.now()){this.#fetch=fetcher;this.#clock=clock;}
  async view(tile,{consent=false}={}){
    validateTile(tile);if(consent!==true)throw Error('OSM consent required');if(this.#busy||this.#clock()-this.#last<1500)throw Error('OSM request limit');
    this.#busy=true;this.#last=this.#clock();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const r=await this.#fetch(tileUrl(tile),{method:'GET',redirect:'error',credentials:'omit',headers:{'User-Agent':'ATLAS-Analytical-Studio/0.2'},signal:controller.signal});
      if(!r.ok||!/^image\/png(?:;|$)/i.test(r.headers.get('content-type')??''))throw Error('OSM tile unavailable');
      const len=Number(r.headers.get('content-length'));if(len>512*1024)throw Error('OSM tile too large');
      const reader=r.body?.getReader();if(!reader)throw Error('Empty OSM tile');const chunks=[];let size=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512*1024)throw Error('OSM tile too large');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
      const bytes=Buffer.concat(chunks);if(bytes.length<24||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==256||bytes.readUInt32BE(20)!==256)throw Error('Invalid OSM tile PNG');
      return {data:'data:image/png;base64,'+bytes.toString('base64'),...tileBounds(tile),attribution:OSM_ATTRIBUTION,visible:true,opacity:1};
    }finally{clearTimeout(timer);this.#busy=false;}
  }
}
