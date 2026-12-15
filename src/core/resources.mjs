// Byte versions are immutable while referenced by the document or history.
export function retainedBinaryIds(project, history) {
  const ids = new Set(project.resources.filter(r=>r.storage==='binary').map(r=>r.id));
  for (const stack of [history?.undo??[],history?.redo??[]]) for (const entry of stack) for (const op of entry.ops) {
    if (op.collection==='resources' && op.record?.storage==='binary') ids.add(op.record.id);
  }
  return ids;
}
export function selectBlobs(project,history,blobs) {
  const selected=new Map();
  for (const id of retainedBinaryIds(project,history)) {
    const bytes=blobs.get(id);
    if (!(bytes instanceof Uint8Array)) throw new Error('Missing binary resource: '+id);
    selected.set(id,bytes);
  }
  return selected;
}
