import { migrateValidatedV1, validateProject } from './project.mjs';
import { ProjectSession } from './session.mjs';
// The old Zod parser must validate the source before this adapter is called.
// Keep the original file untouched; the returned session saves to a new file.
export function migrateLegacySession(validated,{password}={}) {
  const project=migrateValidatedV1(validated),blobs=new Map();
  for(const resource of project.resources){
    const {data,...metadata}=resource.legacy;
    const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
    if(!match)throw new Error('Unsupported legacy image');
    const bytes=Buffer.from(match[2],'base64');
    if(bytes.toString('base64')!==match[2])throw new Error('Invalid legacy base64');
    resource.storage='binary';resource.mime=match[1];resource.legacy=metadata;
    blobs.set(resource.id,bytes);
  }
  validateProject(project);
  return new ProjectSession(project,{blobs,password});
}
