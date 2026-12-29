/** Album pictures, kept in this browser only (IndexedDB). Without storage they last until the page closes. */
const DB = 'farm-run-album', STORE = 'pictures', memory = new Map<number, Blob>(), urls = new Map<number, string>(); let db: Promise<IDBDatabase | null> | null = null;
const open = () => (db ??= new Promise(res => { try { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE); q.onsuccess = () => res(q.result); q.onerror = q.onblocked = () => res(null); } catch { res(null); } }));
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> { const d = await open(); if (!d) return null; return new Promise(res => { try { const q = f(d.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch { res(null); } }); }
export const Pictures = {
  async put(id: number, b: Blob) { memory.set(id, b); await run('readwrite', s => s.put(b, id)); },
  /** An address for an img element, or null when the picture is gone. */
  async url(id: number): Promise<string | null> { const have = urls.get(id); if (have) return have; const b = memory.get(id) ?? (await run<Blob>('readonly', s => s.get(id))); if (!b) return null; const again = urls.get(id); if (again) return again; const u = URL.createObjectURL(b); urls.set(id, u); return u; },
  async blob(id: number): Promise<Blob | null> { return memory.get(id) ?? (await run<Blob>('readonly', s => s.get(id))); },
  async remove(id: number) { memory.delete(id); const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id); await run('readwrite', s => s.delete(id)); },
};
