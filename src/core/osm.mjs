// Slippy-map coordinates: only the single tile explicitly requested by the user.
export const OSM_ATTRIBUTION='© OpenStreetMap contributors · openstreetmap.org/copyright';
export function tileFor(lon,lat,z){
  if(!Number.isFinite(lon)||lon< -180||lon>=180||!Number.isFinite(lat)||Math.abs(lat)>85.0511287798||!Number.isInteger(z)||z<0||z>19)throw Error('Invalid OSM coordinate or zoom');
  const n=2**z,rad=lat*Math.PI/180;
  return {z,x:Math.max(0,Math.min(n-1,Math.floor((lon+180)/360*n))),y:Math.max(0,Math.min(n-1,Math.floor((1-Math.asinh(Math.tan(rad))/Math.PI)/2*n)))};
}
export function validateTile(t){if(!t||typeof t!=='object'||Object.keys(t).some(k=>!['x','y','z'].includes(k))||!Number.isInteger(t.z)||t.z<0||t.z>19||!Number.isInteger(t.x)||!Number.isInteger(t.y)||t.x<0||t.y<0||t.x>=2**t.z||t.y>=2**t.z)throw Error('Invalid OSM tile');return t;}
export function tileBounds(t){validateTile(t);const n=2**t.z,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;return {west:t.x/n*360-180,east:(t.x+1)/n*360-180,north:lat(t.y),south:lat(t.y+1)};}
export function tileUrl(t){validateTile(t);return `https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`;}
