export const records=new Map();
globalThis.indexedDB={open(){
 const req={result:{transaction(){
  const tx={objectStore(){return {
   get(key){const r={};queueMicrotask(()=>{r.result=structuredClone(records.get(key));r.onsuccess()});return r},
   put(value,key){records.set(key,structuredClone(value));queueMicrotask(()=>tx.oncomplete())}
  }},abort(){tx.onabort()}};
  return tx;
 }}};
 queueMicrotask(()=>req.onsuccess());return req;
}};
