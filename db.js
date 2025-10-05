(function(){
  const DB_NAME = 'pft_db';
  const DB_VERSION = 1;
  const STORES = { transactions: 'transactions', investments: 'investments', kv: 'kv' };
  const MIGRATION_FLAG = 'pft_migrated_v1';

  function openDB(){
    return new Promise((resolve, reject)=>{
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e)=>{
        const db = req.result;
        if(!db.objectStoreNames.contains(STORES.transactions)){
          db.createObjectStore(STORES.transactions, { keyPath: 'id', autoIncrement: true });
        }
        if(!db.objectStoreNames.contains(STORES.investments)){
          db.createObjectStore(STORES.investments, { keyPath: 'id', autoIncrement: true });
        }
        if(!db.objectStoreNames.contains(STORES.kv)){
          db.createObjectStore(STORES.kv, { keyPath: 'key' });
        }
      };
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error);
    });
  }

  function tx(db, storeName, mode='readonly'){
    const t = db.transaction(storeName, mode);
    return t.objectStore(storeName);
  }

  async function getAll(store){
    const db = await openDB();
    return new Promise((resolve, reject)=>{
      const st = tx(db, store, 'readonly');
      const req = st.getAll();
      req.onsuccess = ()=> resolve(req.result || []);
      req.onerror = ()=> reject(req.error);
    });
  }

  async function clear(store){
    const db = await openDB();
    return new Promise((resolve, reject)=>{
      const st = tx(db, store, 'readwrite');
      const req = st.clear();
      req.onsuccess = ()=> resolve();
      req.onerror = ()=> reject(req.error);
    });
  }

  async function bulkPut(store, items){
    const db = await openDB();
    return new Promise((resolve, reject)=>{
      const t = db.transaction(store, 'readwrite');
      const st = t.objectStore(store);
      items.forEach(item=> st.put(item));
      t.oncomplete = ()=> resolve();
      t.onerror = ()=> reject(t.error);
    });
  }

  async function put(store, item){
    const db = await openDB();
    return new Promise((resolve, reject)=>{
      const t = db.transaction(store, 'readwrite');
      const st = t.objectStore(store);
      const req = st.put(item);
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error);
    });
  }

  async function replaceAll(store, items){
    await clear(store);
    await bulkPut(store, items);
  }

  async function deleteByIds(store, ids){
    const db = await openDB();
    return new Promise((resolve, reject)=>{
      const t = db.transaction(store, 'readwrite');
      const st = t.objectStore(store);
      ids.forEach(id => st.delete(id));
      t.oncomplete = ()=> resolve();
      t.onerror = ()=> reject(t.error);
    });
  }

  async function maybePersist(){
    if(navigator.storage && navigator.storage.persist){
      try { await navigator.storage.persist(); } catch {}
    }
  }

  async function migrateFromLocalStorage(){
    try{
      // Only migrate once; prevent resurrecting deleted items later
      if(localStorage.getItem(MIGRATION_FLAG)) return;
      const txKey = 'pft_transactions';
      const invKey = 'pft_investments';
      const txExisting = await getAll(STORES.transactions);
      const invExisting = await getAll(STORES.investments);
      if(((txExisting||[]).length === 0) && localStorage.getItem(txKey)){
        const arr = JSON.parse(localStorage.getItem(txKey));
        if(Array.isArray(arr) && arr.length){ await bulkPut(STORES.transactions, arr); }
      }
      if(((invExisting||[]).length === 0) && localStorage.getItem(invKey)){
        const arr = JSON.parse(localStorage.getItem(invKey));
        if(Array.isArray(arr) && arr.length){ await bulkPut(STORES.investments, arr); }
      }
      // Mark migrated and clear legacy to avoid re-import
      localStorage.setItem(MIGRATION_FLAG, '1');
      try { localStorage.removeItem(txKey); } catch {}
      try { localStorage.removeItem(invKey); } catch {}
    }catch(e){ console.warn('Migration skipped', e); }
  }

  // Expose global API
  window.PFTDB = {
    getAll,
    bulkPut,
    put,
    replaceAll,
    deleteByIds,
    stores: STORES,
    init: async function(){ await maybePersist(); await migrateFromLocalStorage(); }
  };
})();
