// Main-process session API. No IPC registration; caller owns dialogs and authorization.
import { ProjectHistory } from './history.mjs';
import { readProjectFile, saveProjectFile, saveRecovery } from './container.mjs';
import { createProjectIndex } from './index.mjs';
import { selectBlobs } from './resources.mjs';
export class ProjectSession {
  #history; #blobs; #password; #queue=Promise.resolve();
  constructor(project,{history,blobs=new Map(),password}={}){
    this.#history=history===undefined?new ProjectHistory(project):ProjectHistory.restore(project,history);
    this.#blobs=new Map([...selectBlobs(project,history,blobs)].map(([id,bytes])=>[id,Buffer.from(bytes)]));this.#password=password;
  }
  static async open(filename,{password,limit}={}){
    const decoded=await readProjectFile(filename,{password,limit});return new ProjectSession(decoded.project,{history:decoded.history,blobs:decoded.blobs,password});
  }
  get project(){return this.#history.project;}
  get canUndo(){return this.#history.canUndo;}
  get canRedo(){return this.#history.canRedo;}
  get journal(){return this.#history.journal;}
  get index(){return createProjectIndex(this.project);}
  readResource(id){if(!this.project.resources.some(r=>r.id===id&&r.storage==='binary'))throw new Error('Unknown current resource');return Buffer.from(this.#blobs.get(id));}
  #prune(){this.#blobs=selectBlobs(this.project,this.#history.snapshot(),this.#blobs);}
  commit(label,ops,{blobs=new Map()}={}){
    if(!(blobs instanceof Map)||!Array.isArray(ops))throw new Error('Invalid resource transaction');
    const staged=new Map(this.#blobs), expected=new Set();
    for(const op of ops){
      if(op.collection!=='resources'||!op.record)continue;
      if(op.record.storage==='binary'){
        if(op.action==='insert'){
          if(staged.has(op.record.id))throw new Error('Resource version ID already retained');
          const bytes=blobs.get(op.record.id);
          if(!(bytes instanceof Uint8Array))throw new Error('Missing binary resource: '+op.record.id);
          staged.set(op.record.id,Buffer.from(bytes));expected.add(op.record.id);
        }else if(op.action==='replace'&&!staged.has(op.record.id))throw new Error('Use a new resource ID for new bytes');
      }else if(op.action==='replace'&&staged.has(op.record.id))throw new Error('Use a new resource ID for storage changes');
    }
    for(const id of blobs.keys())if(!expected.has(id))throw new Error('Unexpected binary resource: '+id);
    const changed=this.#history.commit(label,ops);
    if(changed){this.#blobs=staged;this.#prune();}return changed;
  }
  undo(){const changed=this.#history.undo();if(changed)this.#prune();return changed;}
  redo(){const changed=this.#history.redo();if(changed)this.#prune();return changed;}
  #serialize(task){const result=this.#queue.then(task);this.#queue=result.catch(()=>{});return result;}
  #capture({includeHistory=true,limit}={}){
    const project=this.project,history=includeHistory?this.#history.snapshot():undefined;
    return {project,options:{blobs:selectBlobs(project,history,this.#blobs),password:this.#password,limit,history}};
  }
  save(filename,settings={}){const {project,options}=this.#capture(settings);return this.#serialize(()=>saveProjectFile(filename,project,options));}
  recover(root,{keep=3,...settings}={}){const {project,options}=this.#capture(settings);return this.#serialize(()=>saveRecovery(root,project,{...options,keep}));}
}
