// UI preferences are local to the application, never written to a project.
export const UI_THEMES=Object.freeze([
 ['brass','Графіт і латунь'],['navy','Темно-синя'],['graphite','Холодний графіт'],['light','Світла'],['contrast','Контрастна']
].map(Object.freeze));
export const DEFAULT_UI_THEME='brass';
const KEY='atlas.uiTheme';
export const normalizeTheme=value=>UI_THEMES.some(([id])=>id===value)?value:DEFAULT_UI_THEME;
export function readTheme(storage=()=>globalThis.localStorage){
 try{return normalizeTheme(storage().getItem(KEY));}catch{return DEFAULT_UI_THEME;}
}
export function writeTheme(value,storage=()=>globalThis.localStorage){
 const theme=normalizeTheme(value);try{storage().setItem(KEY,theme);}catch{/* Private or unavailable storage is nonfatal. */}
 return theme;
}
