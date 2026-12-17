/**
 * Anahtar-değer depolama (TD-05): IndexedDB ince sarmalayıcı; yoksa localStorage, o da yoksa bellek.
 * Tek anahtar (`save`), değer JSON dizesi.
 */
import { SAVE_RULES } from '../data/save';

export interface KvStore {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
}

export function memoryStore(): KvStore {
  const m = new Map<string, string>();
  return {
    kind: 'memory',
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => void m.set(k, v),
    del: async (k) => void m.delete(k),
  };
}

function localStore(ls: Storage, prefix: string): KvStore {
  return {
    kind: 'localstorage',
    get: async (k) => ls.getItem(prefix + k),
    set: async (k, v) => ls.setItem(prefix + k, v),
    del: async (k) => ls.removeItem(prefix + k),
  };
}

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

async function idbStore(idb: IDBFactory, dbName: string, store: string): Promise<KvStore> {
  const open = idb.open(dbName, 1);
  open.onupgradeneeded = () => {
    if (!open.result.objectStoreNames.contains(store)) open.result.createObjectStore(store);
  };
  const db = await req(open);
  const tx = (mode: IDBTransactionMode) => db.transaction(store, mode).objectStore(store);
  return {
    kind: 'indexeddb',
    get: async (k) => {
      const v = await req(tx('readonly').get(k));
      return typeof v === 'string' ? v : null;
    },
    set: async (k, v) => {
      await req(tx('readwrite').put(v, k));
    },
    del: async (k) => {
      await req(tx('readwrite').delete(k));
    },
  };
}

/** En iyi kullanılabilir depolamayı aç (IndexedDB → localStorage → bellek). */
export async function openStore(): Promise<KvStore> {
  const g = globalThis as { indexedDB?: IDBFactory; localStorage?: Storage };
  try {
    if (g.indexedDB) return await idbStore(g.indexedDB, SAVE_RULES.dbName, SAVE_RULES.storeName);
  } catch {
    /* özel mod vb. → yedek */
  }
  try {
    if (g.localStorage) {
      const probe = `${SAVE_RULES.dbName}:probe`;
      g.localStorage.setItem(probe, '1');
      g.localStorage.removeItem(probe);
      return localStore(g.localStorage, `${SAVE_RULES.dbName}:`);
    }
  } catch {
    /* engellenmiş */
  }
  return memoryStore();
}
