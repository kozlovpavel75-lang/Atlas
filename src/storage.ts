import type { Project } from './model'
import { documentText, MAX_PROJECT, parseProject } from './model'

type Desktop = {
  openProject(): Promise<{ name: string; text: string } | null>
  saveProject(text: string, name: string): Promise<boolean>
  exportFile(data: Uint8Array, name: string): Promise<boolean>
}
declare global { interface Window { atlasDesktop?: Desktop } }

const openDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('atlas-studio', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('state')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
async function recoveryOperation(action: (store: IDBObjectStore) => IDBRequest, mode: IDBTransactionMode) {
  const db = await openDatabase()
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('state', mode)
      const request = action(tx.objectStore('state'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
    })
  } finally { db.close() }
}
export async function recover() {
  const raw = await recoveryOperation(s => s.get('recovery'), 'readonly')
  return typeof raw === 'string' ? parseProject(raw) : null
}
export function autosave(data: Project) {
  const text = documentText(data)
  return recoveryOperation(s => s.put(text, 'recovery'), 'readwrite')
}
export function download(data: Blob, name: string) {
  const url = URL.createObjectURL(data)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export const filename = (name: string) => name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 120) || 'Atlas'
export async function saveProject(data: Project) {
  const text = documentText(data)
  const name = filename(data.title) + '.atlas'
  if (window.atlasDesktop) return window.atlasDesktop.saveProject(text, name)
  download(new Blob([text], { type: 'application/json' }), name)
  return true
}
export async function openProject(file: File) {
  if (file.size > MAX_PROJECT) throw new Error('Файл перевищує 48 МБ')
  return parseProject(await file.text())
}
export async function saveExport(data: Blob, name: string) {
  if (window.atlasDesktop) return window.atlasDesktop.exportFile(new Uint8Array(await data.arrayBuffer()), name)
  download(data, name)
  return true
}
