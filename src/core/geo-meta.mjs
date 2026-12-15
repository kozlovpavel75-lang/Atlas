// Imported provider records describe source data, not verified real-world facts.
export function validateGeoMeta(m){
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).some(k=>!['provider','attribution','reference','fields'].includes(k))||!['CSV','TXT','Nominatim','Overpass','OSRM','OHsome','GeoJSON'].includes(m.provider))throw Error('Invalid GEO metadata');
  for(const k of ['attribution','reference'])if(typeof m[k]!=='string'||m[k].length>500)throw Error('Invalid GEO provenance');
  if(!Array.isArray(m.fields)||m.fields.length>100)throw Error('Invalid GEO fields');const keys=new Set();
  for(const f of m.fields){if(!f||Object.keys(f).some(k=>!['key','value'].includes(k))||typeof f.key!=='string'||!f.key||f.key.length>200||keys.has(f.key)||!(f.value===null||typeof f.value==='boolean'||typeof f.value==='string'&&f.value.length<=2000||Number.isFinite(f.value)))throw Error('Invalid GEO field');keys.add(f.key);}
  return m;
}
