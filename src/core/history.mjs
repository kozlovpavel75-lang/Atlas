import { validateProject } from './project.mjs';
// Project records are JSON data; compare without a Node-only dependency.
function isDeepStrictEqual(a,b){
  if(Object.is(a,b))return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  if(Object.getPrototypeOf(a)!==Object.getPrototypeOf(b))return false;
  if(!Array.isArray(a)&&![Object.prototype,null].includes(Object.getPrototypeOf(a)))return false;
  const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&isDeepStrictEqual(a[k],b[k]));
}
const utf8 = new TextEncoder();
const roots = new Set(['entities','relations','events','sources','resources','sheets','presentations']);
const copy = structuredClone;
const error = message => { throw new Error(message); };
const freeze = obj => { if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) { for (const v of Object.values(obj)) freeze(v); Object.freeze(obj); } return obj; };

// Only history-owned, validated and recursively frozen snapshots are trusted.
// A caller's shallow-frozen object must never bypass render validation.
const snapshots=new WeakSet();
function snapshot(project){freeze(project);snapshots.add(project);return project;}
export const isHistorySnapshot=project=>snapshots.has(project);

// Fenwick tree of available array slots. Used for large ordered insertion and
// deletion runs so restoring history never requires thousands of array splices.
function slots(n){
  const tree=new Int32Array(n+1);
  for(let i=1;i<=n;i++)tree[i]=i&-i;
  return {
    before(index){let sum=0;for(let i=index;i>0;i-=i&-i)sum+=tree[i];return sum;},
    remove(index){for(let i=index+1;i<=n;i+=i&-i)tree[i]--;},
    take(rank){
      let index=0,step=1;while(step*2<=n)step*=2;
      for(;step;step=Math.floor(step/2)){const next=index+step;if(next<=n&&tree[next]<=rank){rank-=tree[next];index=next;}}
      if(index>=n)error('Invalid insertion position');
      this.remove(index);return index;
    }
  };
}
function countRecords(p){return p.entities.length+p.relations.length+p.events.length+p.sources.length+p.resources.length+(p.presentations?.length??0)+p.sheets.reduce((n,s)=>n+1+s.layers.length+s.elements.length,0);}

// Apply contiguous operations to an indexed draft of the affected collection.
// Noncontiguous sheet and element operations retain their original semantics.
function apply(project, ops, charge=()=>{}){
  let next={...project};const inverse=[];
  for(let cursor=0;cursor<ops.length;){
    const first=ops[cursor];
    if(!first||!['insert','replace','remove'].includes(first.action))error('Invalid operation');
    const collection=first.collection,sheetId=first.sheetId;
    let items,put;
    if(roots.has(collection)&&sheetId===undefined){
      items=next[collection]??[];put=value=>{next[collection]=value;};
    }else if(['layers','elements'].includes(collection)&&typeof sheetId==='string'){
      const i=next.sheets.findIndex(s=>s.id===sheetId);
      if(i<0)error('Unknown sheet');
      items=next.sheets[i][collection];
      put=value=>{const sheets=next.sheets.slice();sheets[i]={...sheets[i],[collection]:value};next.sheets=sheets;};
    }else error('Invalid collection');
    const location={collection,...(sheetId===undefined?{}:{sheetId})};
    let end=cursor+1;while(end<ops.length&&ops[end]?.collection===collection&&ops[end]?.sheetId===sheetId)end++;
    charge(items.length+(end-cursor));
    let list=items.slice(),positions=new Map(list.map((e,i)=>[e.id,i])),changed=false;
    const reindex=()=>{charge(list.length);positions=new Map(list.map((e,i)=>[e.id,i]));};
    const find=id=>{const at=positions.get(id);if(at===undefined)error('Unknown record');return at;};
    while(cursor<end){
      const op=ops[cursor];
      if(op.action==='replace'){
        const at=find(op.id),old=list[at];
        if(!op.record||op.record.id!==op.id)error('Record ID is immutable');
        if(!isDeepStrictEqual(old,op.record)){
          list[at]=freeze(copy(op.record));inverse.push({...location,action:'replace',id:op.id,record:old});changed=true;
        }
        cursor++;continue;
      }
      if(!['insert','remove'].includes(op.action))error('Invalid operation');
      let stop=cursor+1;while(stop<end&&ops[stop].action===op.action)stop++;
      const size=stop-cursor;
      if(op.action==='insert'){
        const inserts=[];let append=true;
        // Validate in transaction order, including insertion into an empty collection.
        for(let k=cursor;k<stop;k++){
          const entry=ops[k],at=entry.at??(list.length+inserts.length);
          if(!entry.record||typeof entry.record.id!=='string'||positions.has(entry.record.id))error('Invalid or duplicate record');
          if(!Number.isInteger(at)||at<0||at>list.length+inserts.length)error('Invalid insertion position');
          const record=freeze(copy(entry.record));if(at!==list.length+inserts.length)append=false;
          positions.set(record.id,list.length+inserts.length);inserts.push({at,record});
          inverse.push({...location,action:'remove',id:record.id});
        }
        if(append){for(const {record} of inserts)list.push(record);}
        else{
          charge(list.length+size*(1+Math.ceil(Math.log2(list.length+size+1))));
          const merged=new Array(list.length+size),available=slots(merged.length);
          for(let k=inserts.length-1;k>=0;k--){const {at,record}=inserts[k];merged[available.take(at)]=record;}
          let old=0;for(let k=0;k<merged.length;k++)if(merged[k]===undefined)merged[k]=list[old++];
          list=merged;reindex();
        }
      }else if(size===1){
        const at=find(op.id),old=list[at];list.splice(at,1);reindex();
        inverse.push({...location,action:'insert',at,record:old});
      }else{
        charge(list.length+size*(1+Math.ceil(Math.log2(list.length+1))));
        const available=slots(list.length);
        for(let k=cursor;k<stop;k++){
          const id=ops[k].id,at=find(id),old=list[at];
          inverse.push({...location,action:'insert',at:available.before(at),record:old});
          available.remove(at);positions.delete(id);list[at]=null;
        }
        list=list.filter(e=>e!==null);reindex();
      }
      changed=true;cursor=stop;
    }
    if(changed)put(list);
  }
  if(!inverse.length)return {project,inverse:[]};
  next.revision=project.revision+1;charge(countRecords(next));validateProject(next);
  return {project:snapshot(next),inverse:inverse.reverse()};
}

export class ProjectHistory {
  #project; #undo=[]; #redo=[]; #journal=[]; #limit; #bytes; #used=0;
  constructor(project,{limit=200,bytes=32*1024*1024}={}) {
    if (!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(bytes)||bytes<1) error('Invalid history budget');
    this.#project=snapshot(validateProject(copy(project))); this.#limit=limit; this.#bytes=bytes;
  }
  // Persist only reversible records and journal; budgets are bounded on restore.
  snapshot(){return copy({version:1,projectId:this.#project.id,revision:this.#project.revision,limit:this.#limit,bytes:this.#bytes,undo:this.#undo.map(({label,ops})=>({label,ops})),redo:this.#redo.map(({label,ops})=>({label,ops})),journal:this.#journal});}
  static restore(project,snapshot){
    const invalid=()=>error('Invalid saved history');
    if(!snapshot||snapshot.version!==1||snapshot.projectId!==project.id||snapshot.revision!==project.revision||!Number.isSafeInteger(snapshot.limit)||snapshot.limit<1||snapshot.limit>1000||!Number.isSafeInteger(snapshot.bytes)||snapshot.bytes<1||snapshot.bytes>64*1024*1024)invalid();
    if(!Array.isArray(snapshot.undo)||!Array.isArray(snapshot.redo)||!Array.isArray(snapshot.journal)||snapshot.undo.length+snapshot.redo.length>snapshot.limit||snapshot.journal.length>snapshot.limit)invalid();
    const h=new ProjectHistory(project,{limit:snapshot.limit,bytes:snapshot.bytes});
    const read=entries=>entries.map(e=>{
      if(!e||typeof e.label!=='string'||!e.label.trim()||e.label.length>200||!Array.isArray(e.ops)||!e.ops.length)invalid();
      for(const op of e.ops){
        if(!op||typeof op!=='object')invalid();

      }
      const entry=h.#entry(e.label,copy(e.ops));h.#used+=entry.size;if(h.#used>h.#bytes)invalid();return entry;
    });
    h.#undo=read(snapshot.undo);h.#redo=read(snapshot.redo);
    let last=-1;
    for(const j of snapshot.journal){if(!j||!['commit','undo','redo'].includes(j.action)||typeof j.label!=='string'||!j.label.trim()||j.label.length>200||!Number.isSafeInteger(j.revision)||j.revision<=last||j.revision>project.revision)invalid();last=j.revision;}
    if(last!==-1&&last!==project.revision)invalid();
    h.#journal=copy(snapshot.journal);
    // Validate each stack against the exact state where it will be replayed.
    // A finite work budget avoids unbounded replay on large or hostile files.
    let work=0;
    for(const stack of [h.#undo,h.#redo]){
      let state=h.#project;
      for(let i=stack.length-1;i>=0;i--){
        const result=apply(state,stack[i].ops,units=>{work+=units;if(work>30_000_000)error('Saved history exceeds replay budget');});if(!result.inverse.length)invalid();state=result.project;
      }
    }
    return h;
  }
  get project(){return this.#project;}
  get canUndo(){return this.#undo.length>0;}
  get canRedo(){return this.#redo.length>0;}
  get historyBytes(){return this.#used;}
  get journal(){return copy(this.#journal);}
  #log(action,label){this.#journal.push({action,label,revision:this.#project.revision}); if(this.#journal.length>this.#limit)this.#journal.shift();}
  #entry(label,ops){return {label,ops,size:utf8.encode(JSON.stringify({label,ops})).byteLength};}
  #trim(){while(this.#used>this.#bytes||this.#undo.length+this.#redo.length>this.#limit){const e=this.#undo.shift()??this.#redo.shift();if(!e)break;this.#used-=e.size;}}
  commit(label,operations){
    if(typeof label!=='string'||!label.trim()||label.length>200||!Array.isArray(operations))error('Invalid transaction');
    const result=apply(this.#project,operations);
    if(result.project===this.#project)return false;
    const entry=this.#entry(label,result.inverse);
    this.#used-=this.#redo.reduce((n,e)=>n+e.size,0);this.#redo=[];
    this.#project=result.project;this.#undo.push(entry);this.#used+=entry.size;this.#trim();this.#log('commit',label);return true;
  }
  #move(from,to,action){
    const entry=from.at(-1);if(!entry)return false;
    const result=apply(this.#project,entry.ops);const opposite=this.#entry(entry.label,result.inverse);
    from.pop();this.#used-=entry.size;to.push(opposite);this.#used+=opposite.size;this.#project=result.project;this.#trim();this.#log(action,entry.label);return true;
  }
  undo(){return this.#move(this.#undo,this.#redo,'undo');}
  redo(){return this.#move(this.#redo,this.#undo,'redo');}
}

