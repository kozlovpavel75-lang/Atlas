// WGS84 inverse Transverse Mercator, UTM within ordinary zone widths.
const a=6378137, f=1/298.257223563, e=f*(2-f), ep=e/(1-e), k=.9996, D=Math.PI/180;
export function utmToWgs84(zone,hemisphere,easting,northing){
  if(!Number.isInteger(zone)||zone<1||zone>60||!['N','S'].includes(hemisphere)||!Number.isFinite(easting)||easting<100000||easting>900000||!Number.isFinite(northing)||northing<0||northing>10000000)throw Error('Invalid UTM coordinate');
  const x=easting-500000,y=northing-(hemisphere==='S'?10000000:0),m=y/k,mu=m/(a*(1-e/4-3*e*e/64-5*e**3/256)),j=(1-Math.sqrt(1-e))/(1+Math.sqrt(1-e));
  const phi=mu+(3*j/2-27*j**3/32)*Math.sin(2*mu)+(21*j*j/16-55*j**4/32)*Math.sin(4*mu)+151*j**3/96*Math.sin(6*mu)+1097*j**4/512*Math.sin(8*mu);
  const sin=Math.sin(phi),cos=Math.cos(phi),t=Math.tan(phi)**2,c=ep*cos*cos,n=a/Math.sqrt(1-e*sin*sin),r=a*(1-e)/(1-e*sin*sin)**1.5,d=x/(n*k);
  const lat=(phi-n*Math.tan(phi)/r*(d*d/2-(5+3*t+10*c-4*c*c-9*ep)*d**4/24+(61+90*t+298*c+45*t*t-252*ep-3*c*c)*d**6/720))/D;
  const lon=zone*6-183+(d-(1+2*t+c)*d**3/6+(5-2*c+28*t-3*c*c+8*ep+24*t*t)*d**5/120)/cos/D;
  if(![lon,lat].every(Number.isFinite)||lat<-80||lat>84||(hemisphere==='N'&&lat<-.000001)||(hemisphere==='S'&&lat>.000001)||Math.abs(lon)>180||Math.abs(lon-(zone*6-183))>6)throw Error('UTM outside supported zone');
  return [lon,lat];
}
export function parseUTM(input){const m=typeof input==='string'&&input.trim().match(/^UTM\s+(\d{1,2})\s*([NS])\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/i);if(!m)throw Error('Expected UTM 36N easting northing');return utmToWgs84(+m[1],m[2].toUpperCase(),+m[3],+m[4]);}
