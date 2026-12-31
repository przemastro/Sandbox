// One atomic read-modify-write per key. Transactions serialize competing tabs.
let connection;
export async function update(key,change,readonly=false){
 if(readonly&&!connection){
  if(!indexedDB.databases)throw Error('Storage unknown')
  if(!(await indexedDB.databases()).some(db=>db.name==='qa-device-v1'))return change({})
 }
 connection??=new Promise((resolve,reject)=>{
  const req=indexedDB.open('qa-device-v1',1);
  req.onupgradeneeded=()=>readonly?req.transaction.abort():req.result.createObjectStore('records');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 }).catch(error=>{connection=undefined;throw error});
 const db=await connection;
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('records',readonly?'readonly':'readwrite'),store=tx.objectStore('records'),req=store.get(key);
  let result;
  req.onsuccess=()=>{
   try{
    const value=req.result??{};
    result=change(value);
    if(!readonly)store.put(value,key);
   }catch(e){reject(e);tx.abort()}
  };
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(tx.error||Error('Local storage unavailable'));
 });
}
export function checkpoint(row,body){
 if(!body){
  if(!row.revision)throw Object.assign(Error('No local checkpoint'),{status:404});
  return {...row};
 }
 if((row.revision||0)!==body.revision||row.payload==='')throw Object.assign(Error('Checkpoint changed. Reload before continuing.'),{status:409});
 row.payload=body.payload;row.revision=body.revision+1;
 return {revision:row.revision};
}

// No write access for the assistant's journal query.
export async function readAuditEntries(){
 const db=await new Promise((ok,no)=>{
  const req=indexedDB.open('qa-device-v1',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('records')
  req.onerror=()=>no(req.error)
  req.onsuccess=()=>ok(req.result)
 })
 try{return await new Promise((ok,no)=>{
  const req=db.transaction('records','readonly').objectStore('records').get('security-audit-v1')
  req.onsuccess=()=>ok(req.result?.entries||[])
  req.onerror=()=>no(req.error)
 })}finally{db.close()}
}
