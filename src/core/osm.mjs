// Slippy-map coordinates for bounded, visible viewport requests.
export const OSM_ATTRIBUTION='© OpenStreetMap contributors · openstreetmap.org/copyright';
export function tileFor(lon,lat,z){
  if(!Number.isFinite(lon)||lon< -180||lon>=180||!Number.isFinite(lat)||Math.abs(lat)>85.0511287798||!Number.isInteger(z)||z<0||z>19)throw Error('Invalid OSM coordinate or zoom');
  const n=2**z,rad=lat*Math.PI/180;
  return {z,x:Math.max(0,Math.min(n-1,Math.floor((lon+180)/360*n))),y:Math.max(0,Math.min(n-1,Math.floor((1-Math.asinh(Math.tan(rad))/Math.PI)/2*n)))};
}
export function validateTile(t){if(!t||typeof t!=='object'||Object.keys(t).some(k=>!['x','y','z'].includes(k))||!Number.isInteger(t.z)||t.z<0||t.z>19||!Number.isInteger(t.x)||!Number.isInteger(t.y)||t.x<0||t.y<0||t.x>=2**t.z||t.y>=2**t.z)throw Error('Invalid OSM tile');return t;}
export function tileBounds(t){validateTile(t);const n=2**t.z,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;return {west:t.x/n*360-180,east:(t.x+1)/n*360-180,north:lat(t.y),south:lat(t.y+1)};}
export function tileUrl(t){validateTile(t);return `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`;}

export const tileKey=t=>t.z+'/'+t.x+'/'+t.y;
// ATLAS world units: longitude * 10000; spherical Mercator Y uses the same scale.
export function viewportTiles(v,pixelsPerUnit,{maxTiles=24}={}){
 if(!v||![v.x,v.y,v.w,v.h,pixelsPerUnit].every(Number.isFinite)||v.w<=0||v.h<=0||pixelsPerUnit<=0||!Number.isInteger(maxTiles)||maxTiles<1||maxTiles>48)throw Error('Invalid OSM viewport');
 let z=Math.max(0,Math.min(19,Math.round(Math.log2(3600000*pixelsPerUnit/256))));
 for(;z>=0;z--){const n=2**z,size=3600000/n,x0=Math.max(0,Math.floor((v.x+1800000)/size)),x1=Math.min(n-1,Math.ceil((v.x+v.w+1800000)/size)-1),y0=Math.max(0,Math.floor((v.y+1800000)/size)),y1=Math.min(n-1,Math.ceil((v.y+v.h+1800000)/size)-1);
  const count=Math.max(0,x1-x0+1)*Math.max(0,y1-y0+1);if(count>maxTiles)continue;
  const tiles=[],cx=(v.x+v.w/2+1800000)/size,cy=(v.y+v.h/2+1800000)/size;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)tiles.push({z,x,y});
  return tiles.sort((a,b)=>(a.x+.5-cx)**2+(a.y+.5-cy)**2-(b.x+.5-cx)**2-(b.y+.5-cy)**2);
 }
 return [];
}
export function validateTileBatch(tiles){if(!Array.isArray(tiles)||tiles.length<1||tiles.length>4)throw Error('Invalid OSM tile batch');tiles.forEach(validateTile);if(new Set(tiles.map(tileKey)).size!==tiles.length||tiles.some(t=>t.z!==tiles[0].z))throw Error('Invalid OSM tile batch');return tiles;}
