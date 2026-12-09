/* Conexión local cifrada: IndexedDB nunca recibe tokens ni contraseñas en claro. */
(function(global){
  'use strict';
  const DB='eyf-connection-v1',STORE='connection',KEY='github',ITERATIONS=600000,MAX_TOKEN=2048;
  const AAD=new TextEncoder().encode('E&F conexión GitHub v1');
  const fields=['v','alg','kdf','iterations','salt','iv','data'];
  const tokenOK=value=>typeof value==='string'&&value.length<=MAX_TOKEN&&/^github_pat_[A-Za-z0-9_]+$/.test(value);
  const failure=()=>new Error('No se pudo abrir la conexión guardada. Revisa la clave o conecta GitHub de nuevo.');
  function cancelled(){const error=new Error('Operación de conexión cancelada.');error.name='AbortError';return error;}
  function encode(bytes){let text='';for(let i=0;i<bytes.length;i+=4096)text+=String.fromCharCode(...bytes.subarray(i,i+4096));return global.btoa(text);}
  function decode(value,size,max){
    if(typeof value!=='string'||!value||value.length>Math.ceil(max/3)*4||value.length%4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw failure();
    let text;try{text=global.atob(value);}catch{throw failure();}
    if(text.length>max||(size!==null&&text.length!==size)||global.btoa(text)!==value)throw failure();
    return Uint8Array.from(text,char=>char.charCodeAt(0));
  }
  function envelope(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==fields.length||fields.some(key=>!Object.hasOwn(value,key))||value.v!==1||value.alg!=='AES-GCM'||value.kdf!=='PBKDF2-SHA256'||value.iterations!==ITERATIONS)throw failure();
    const salt=decode(value.salt,16,16),iv=decode(value.iv,12,12),data=decode(value.data,null,MAX_TOKEN+16);
    if(data.length<16)throw failure();return {salt,iv,data};
  }
  function create(options={}){
    const idb=options.indexedDB===undefined?global.indexedDB:options.indexedDB,crypto=options.crypto===undefined?global.crypto:options.crypto;
    let generation=0,databasePromise,queue=Promise.resolve(),activeTransaction=null,activeClearing=false;
    function check(epoch,signal){if(epoch!==generation||signal&&signal.aborted)throw cancelled();}
    function passwordOK(password){if(typeof password!=='string'||!password.length||password.length>4096)throw failure();}
    function database(){
      if(!idb||typeof idb.open!=='function')return Promise.reject(failure());
      if(!databasePromise){
        databasePromise=new Promise((resolve,reject)=>{
          let request,settled=false;
          const fail=()=>{if(!settled){settled=true;reject(failure());}};
          try{request=idb.open(DB,1);}catch{fail();return;}
          request.onupgradeneeded=()=>{try{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);}catch{fail();}};
          request.onerror=fail;request.onblocked=fail;
          request.onsuccess=()=>{
            const db=request.result;if(settled){db.close();return;}settled=true;
            db.onversionchange=()=>{db.close();databasePromise=null;};resolve(db);
          };
        }).catch(error=>{databasePromise=null;throw error;});
      }
      return databasePromise;
    }
    function serial(action){const next=queue.then(action);queue=next.catch(()=>{});return next;}
    function transact(kind,value,{epoch=generation,signal,clearing=false}={}){
      return serial(async()=>{
        if(!clearing)check(epoch,signal);const db=await database();if(!clearing)check(epoch,signal);
        return new Promise((resolve,reject)=>{
          let tx,result,finished=false;
          const cleanup=()=>{if(signal)signal.removeEventListener('abort',abort);if(activeTransaction===tx){activeTransaction=null;activeClearing=false;}};
          const fail=()=>{if(finished)return;finished=true;cleanup();reject(signal&&signal.aborted||!clearing&&epoch!==generation?cancelled():failure());};
          const abort=()=>{try{tx.abort();}catch{fail();}};
          try{
            tx=db.transaction(STORE,kind==='get'?'readonly':'readwrite');activeTransaction=tx;activeClearing=clearing;
            tx.onabort=fail;tx.onerror=fail;
            tx.oncomplete=()=>{if(finished)return;finished=true;cleanup();try{if(!clearing)check(epoch,signal);resolve(result);}catch(error){reject(error);}};
            if(signal){signal.addEventListener('abort',abort,{once:true});if(signal.aborted){abort();return;}}
            const store=tx.objectStore(STORE),request=kind==='put'?store.put(value,KEY):kind==='delete'?store.delete(KEY):store.get(KEY);
            request.onsuccess=()=>{result=request.result;};request.onerror=()=>{try{tx.abort();}catch{fail();}};
          }catch{try{if(tx)tx.abort();}catch{}fail();}
        });
      });
    }
    async function derive(password,salt,epoch,signal){
      check(epoch,signal);passwordOK(password);if(!crypto||!crypto.subtle||typeof crypto.getRandomValues!=='function')throw failure();
      const raw=new TextEncoder().encode(password);let base;
      try{base=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey']);}finally{raw.fill(0);}
      check(epoch,signal);
      const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      check(epoch,signal);return key;
    }
    async function exists(){
      const epoch=generation,value=await transact('get',undefined,{epoch});check(epoch);
      if(value===undefined)return false;try{envelope(value);return true;}catch{return false;}
    }
    async function unlock(password,{signal}={}){
      const epoch=generation;check(epoch,signal);passwordOK(password);
      let plain;
      try{
        const value=await transact('get',undefined,{epoch,signal});check(epoch,signal);const sealed=envelope(value);
        const key=await derive(password,sealed.salt,epoch,signal);
        plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.iv,additionalData:AAD},key,sealed.data));check(epoch,signal);
        const saved=new TextDecoder('utf-8',{fatal:true}).decode(plain);if(!tokenOK(saved))throw failure();return saved;
      }catch(error){if(epoch!==generation||signal&&signal.aborted)throw cancelled();if(error&&error.name==='AbortError')throw error;throw failure();}
      finally{if(plain)plain.fill(0);}
    }
    async function remember(token,password,{signal}={}){
      const epoch=generation;check(epoch,signal);passwordOK(password);if(!tokenOK(token))throw new Error('El token de GitHub no tiene un formato válido.');
      let plain;
      try{
        if(!crypto||typeof crypto.getRandomValues!=='function')throw failure();
        const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await derive(password,salt,epoch,signal);
        plain=new TextEncoder().encode(token);
        const data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:AAD},key,plain));check(epoch,signal);
        const value={v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:ITERATIONS,salt:encode(salt),iv:encode(iv),data:encode(data)};envelope(value);
        await transact('put',value,{epoch,signal});check(epoch,signal);
      }catch(error){if(epoch!==generation||signal&&signal.aborted)throw cancelled();if(error&&error.name==='AbortError')throw error;throw failure();}
      finally{if(plain)plain.fill(0);}
    }
    function clear(){
      ++generation;
      if(activeTransaction&&!activeClearing){try{activeTransaction.abort();}catch{}}
      return transact('delete',undefined,{clearing:true});
    }
    return Object.freeze({exists,unlock,remember,clear});
  }
  global.EyfConnection=Object.freeze({...create(),create});
})(globalThis);
