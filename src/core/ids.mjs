// RFC 4122 v4 using Web Crypto, including local/in-memory browser contexts.
export function uuid(){
  if(typeof globalThis.crypto.randomUUID==='function')return globalThis.crypto.randomUUID();
  const b=globalThis.crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  const s=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);
}
