// Petit wrapper IndexedDB : les données vivent d'abord sur l'appareil (hors connexion).
const NAME = 'monqg', VERSION = 1;
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
const tx = async (store, mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  });
};

export const idb = {
  all: () => tx('items', 'readonly', s => s.getAll()),
  put: item => tx('items', 'readwrite', s => s.put(item)),
  putMany: items => tx('items', 'readwrite', s => { items.forEach(i => s.put(i)); }),
  clear: () => tx('items', 'readwrite', s => s.clear()),
  getMeta: k => tx('meta', 'readonly', s => s.get(k)),
  setMeta: (k, v) => tx('meta', 'readwrite', s => s.put(v, k)),
  clearMeta: () => tx('meta', 'readwrite', s => s.clear()),
};
