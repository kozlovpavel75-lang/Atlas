export const SHOW_STEP_LIMIT = 32;

export function validatePresentation(records) {
  if (records === undefined) return;
  if (!Array.isArray(records) || records.length > 1) throw Error('Invalid presentation');
  const record = records[0];
  if (!record) return;
  if (record.id !== 'show' || !Array.isArray(record.steps) || record.steps.length > SHOW_STEP_LIMIT) throw Error('Invalid presentation');
  for (const step of record.steps) {
    if (!step || typeof step.sheetId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(step.sheetId)
      || !['full', 'reveal'].includes(step.mode) || !['none', 'fade'].includes(step.effect)
      || !Number.isInteger(step.seconds) || step.seconds < 1 || step.seconds > 120
      || typeof step.caption !== 'string' || step.caption.length > 500
      || !Array.isArray(step.ids) || step.ids.length > 500
      || step.ids.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) throw Error('Invalid presentation step');
  }
}

export function replaceShowSteps(history, steps) {
  const record = { id: 'show', steps };
  const existing = history.project.presentations?.[0];
  return history.commit('Presentation steps', [{
    action: existing ? 'replace' : 'insert', collection: 'presentations',
    ...(existing ? { id: existing.id } : {}), record,
  }]);
}


// Remove only missing reveal IDs; never turn a partial reveal into a full slide.
export function pruneRevealViews(project,sheetId,removed){
 const show=project.presentations?.[0];if(!show)return [];
 let changed=false;const steps=show.steps.flatMap(step=>{
  if(step.sheetId!==sheetId||step.mode!=='reveal')return [step];
  const ids=step.ids.filter(id=>!removed.has(id));if(ids.length===step.ids.length)return [step];changed=true;return ids.length?[{...step,ids}]:[];
 });
 return changed?[{action:'replace',collection:'presentations',id:show.id,record:{...show,steps}}]:[];
}
