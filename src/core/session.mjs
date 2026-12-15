// Main-process session API. No IPC registration; caller owns dialogs and authorization.
import { ProjectHistory } from './history.mjs';
import { readProjectFile, saveProjectFile, saveRecovery } from './container.mjs';
import { createProjectIndex } from './index.mjs';
export class ProjectSession {
  #history; #blobs; #password; #queue=Promise.resolve();
  constructor(project,{history,blobs=new Map(),password}={}){
    this.#history=history===undefined?new ProjectHistory(project):ProjectHistory.restore(project,history);
    this.#blobs=new Map([...blobs].map(([id,bytes])=>[id,Buffer.from(bytes)]));this.#password=password;
  }
  static async open(filename,{password,limit}={}){
    const decoded=await readProjectFile(filename,{password,limit});return new ProjectSession(decoded.project,{history:decoded.history,blobs:decoded.blobs,password});
  }
  get project(){return this.#history.project;}
  get canUndo(){return this.#history.canUndo;}
  get canRedo(){return this.#history.canRedo;}
  get journal(){return this.#history.journal;}
  get index(){return createProjectIndex(this.project);}
  commit(label,ops){
    // Binary attachment versioning is deliberately deferred. Prevent operations
    // that could change the retained byte set behind undo/redo.
    const binary=new Set(this.project.resources.filter(r=>r.storage==='binary').map(r=>r.id));
    if(ops.some(op=>op.collection==='resources'&&(binary.has(op.id)||binary.has(op.record?.id)||op.record?.storage==='binary')))throw new Error('Binary resource changes require versioned attachments');
    return this.#history.commit(label,ops);
  }
  undo(){return this.#history.undo();}
  redo(){return this.#history.redo();}
  #serialize(task){const result=this.#queue.then(task);this.#queue=result.catch(()=>{});return result;}
  #capture({includeHistory=true,limit}={}){
    return {project:this.project,options:{blobs:this.#blobs,password:this.#password,limit,history:includeHistory?this.#history.snapshot():undefined}};
  }
  save(filename,settings={}){const {project,options}=this.#capture(settings);return this.#serialize(()=>saveProjectFile(filename,project,options));}
  recover(root,{keep=3,...settings}={}){const {project,options}=this.#capture(settings);return this.#serialize(()=>saveRecovery(root,project,{...options,keep}));}
}
