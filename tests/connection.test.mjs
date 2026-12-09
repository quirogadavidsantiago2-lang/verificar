import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import '../generador/conexion-local.js';

const {create}=globalThis.EyfConnection;
const token='github_pat_FIXTURE_ONLY_NEVER_VALID_123',password='prueba7';
const generic='No se pudo abrir la conexión guardada. Revisa la clave o conecta GitHub de nuevo.';
const clone=value=>value===undefined?undefined:structuredClone(value);

// Fixture pequeña del ciclo real de IndexedDB: solicitudes asíncronas, commit y rollback.
// No escribe en el navegador, el disco ni una base real.
function indexedDBFixture(){
  const values=new Map(),stores=new Set(),state={opens:[],operations:[],commits:[],holdNextPut:false,releasePut:null,putStarted:null};
  let signalPut,signalDelete;state.putStarted=new Promise(resolve=>{signalPut=resolve;});state.deleteStarted=new Promise(resolve=>{signalDelete=resolve;});
  const db={objectStoreNames:{contains:name=>stores.has(name)},createObjectStore:name=>{stores.add(name);return{};},close(){},transaction(name,mode){
    assert.equal(name,'connection');assert.ok(stores.has(name));
    const draft=new Map([...values].map(([key,value])=>[key,clone(value)]));let done=false,kind;
    const tx={oncomplete:null,onerror:null,onabort:null,abort(){if(done)throw Error('Transaction finished');done=true;queueMicrotask(()=>tx.onabort?.());},objectStore(requested){assert.equal(requested,name);return{get:key=>request('get',key),put:(value,key)=>request('put',key,value),delete:key=>request('delete',key)};}};
    function request(operation,key,value){
      kind=operation;state.operations.push({store:name,mode,operation,key,value:clone(value)});const req={result:undefined,error:null,onsuccess:null,onerror:null};
      queueMicrotask(()=>{
        if(done)return;
        if(operation==='get')req.result=clone(draft.get(key));
        else{assert.equal(mode,'readwrite');if(operation==='put')draft.set(key,clone(value));else draft.delete(key);req.result=key;}
        req.onsuccess?.();
        const commit=()=>{if(done)return;done=true;if(mode==='readwrite'){values.clear();for(const [key,value]of draft)values.set(key,clone(value));}state.commits.push(operation);tx.oncomplete?.();};
        if(operation==='put'&&state.holdNextPut){state.holdNextPut=false;state.releasePut=()=>queueMicrotask(commit);signalPut();}
        else if(operation==='delete'&&state.holdNextDelete){state.holdNextDelete=false;state.releaseDelete=()=>queueMicrotask(commit);signalDelete();}
        else queueMicrotask(commit);
      });return req;
    }
    return tx;
  }};
  return Object.assign(state,{values,open(name,version){state.opens.push({name,version});assert.equal(name,'eyf-connection-v1');assert.equal(version,1);const request={result:db,onupgradeneeded:null,onerror:null,onblocked:null,onsuccess:null};queueMicrotask(()=>{if(!stores.size)request.onupgradeneeded?.();queueMicrotask(()=>request.onsuccess?.());});return request;}});
}
function service(db=indexedDBFixture(),crypto=webcrypto){return{db,connection:create({indexedDB:db,crypto})};}
function delayedCrypto(){
  let release,started;const gate=new Promise(resolve=>{release=resolve;}),began=new Promise(resolve=>{started=resolve;});
  const crypto={getRandomValues:bytes=>webcrypto.getRandomValues(bytes),subtle:{importKey:(...args)=>webcrypto.subtle.importKey(...args),deriveKey:async(...args)=>{started();await gate;return webcrypto.subtle.deriveKey(...args);},encrypt:(...args)=>webcrypto.subtle.encrypt(...args),decrypt:(...args)=>webcrypto.subtle.decrypt(...args)}};
  return{crypto,began,release};
}
const rejectedAbort=promise=>assert.rejects(promise,error=>error.name==='AbortError'&&!error.message.includes(token));

test('no hay conexión por defecto y la API es asíncrona sin abrir storage al crearla',async()=>{
  const {db,connection}=service();assert.equal(db.opens.length,0);assert.equal(await connection.exists(),false);await assert.rejects(connection.unlock(password),{message:generic});
});
test('remember persiste solo un sobre AES-256-GCM y abre con la clave de siete caracteres',async()=>{
  const {db,connection}=service();await connection.remember(token,password);assert.equal(await connection.exists(),true);assert.equal(await connection.unlock(password),token);
  assert.deepEqual([...db.values.keys()],['github']);const stored=db.values.get('github');assert.deepEqual(Object.keys(stored).sort(),['v','alg','kdf','iterations','salt','iv','data'].sort());
  assert.equal(stored.v,1);assert.equal(stored.alg,'AES-GCM');assert.equal(stored.kdf,'PBKDF2-SHA256');assert.equal(stored.iterations,600000);assert.equal(Buffer.from(stored.salt,'base64').length,16);assert.equal(Buffer.from(stored.iv,'base64').length,12);
  const persisted=JSON.stringify({values:[...db.values],operations:db.operations});assert.ok(!persisted.includes(token));assert.ok(!persisted.includes(password));assert.ok(db.operations.every(op=>op.key==='github'&&op.store==='connection'));
  const base=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  const key=await webcrypto.subtle.deriveKey({name:'PBKDF2',salt:Buffer.from(stored.salt,'base64'),iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
  const plain=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(stored.iv,'base64'),additionalData:new TextEncoder().encode('E&F conexión GitHub v1')},key,Buffer.from(stored.data,'base64'));assert.equal(new TextDecoder().decode(plain),token);
  await assert.rejects(webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(stored.iv,'base64'),additionalData:new TextEncoder().encode('OTRO CONTEXTO')},key,Buffer.from(stored.data,'base64')));
});
test('clave incorrecta da un error genérico y no destruye la conexión',async()=>{
  const {db,connection}=service();await connection.remember(token,password);const initial=clone(db.values.get('github'));await assert.rejects(connection.unlock('otra-clave-ficticia'),{message:generic});assert.deepEqual(db.values.get('github'),initial);assert.equal(await connection.unlock(password),token);
});
test('otro contexto del mismo navegador recupera el sobre y cada guardado usa salt e IV nuevos',async()=>{
  const {db,connection}=service();await connection.remember(token,password);const before=clone(db.values.get('github'));assert.equal(await create({indexedDB:db,crypto:webcrypto}).unlock(password),token);await connection.remember(token,password);const after=db.values.get('github');assert.notEqual(before.salt,after.salt);assert.notEqual(before.iv,after.iv);assert.notEqual(before.data,after.data);
});
test('clear elimina el sobre y es idempotente',async()=>{
  const {db,connection}=service();await connection.remember(token,password);await connection.clear();await connection.clear();assert.equal(db.values.size,0);assert.equal(await connection.exists(),false);await assert.rejects(connection.unlock(password),{message:generic});
});
test('dos clear simultáneos se serializan sin abortarse entre sí',async()=>{
  const {db,connection}=service();await connection.remember(token,password);db.holdNextDelete=true;const first=connection.clear();await db.deleteStarted;const second=connection.clear();db.releaseDelete();await Promise.all([first,second]);assert.equal(db.values.size,0);assert.equal(await connection.exists(),false);
});
test('clear durante derivación invalida remember aunque el cifrado termine más tarde',async()=>{
  const db=indexedDBFixture(),delay=delayedCrypto(),connection=create({indexedDB:db,crypto:delay.crypto});
  const remembering=connection.remember(token,password),rejected=rejectedAbort(remembering);await delay.began;await connection.clear();assert.equal(db.values.size,0);delay.release();await rejected;assert.equal(db.values.size,0);assert.equal(db.operations.filter(op=>op.operation==='put').length,0);
});
test('clear durante un put pendiente aborta y serializa el borrado; un commit tardío no restaura el token',async()=>{
  const {db,connection}=service();db.holdNextPut=true;const remembering=connection.remember(token,password),rejected=rejectedAbort(remembering);await db.putStarted;
  await connection.clear();assert.equal(db.values.size,0);db.releasePut();await rejected;await new Promise(resolve=>setImmediate(resolve));assert.equal(db.values.size,0);assert.deepEqual(db.commits,['delete']);
});
test('un remember posterior a clear puede guardar una nueva conexión explícita',async()=>{
  const {connection}=service();await connection.remember(token,password);await connection.clear();const next='github_pat_FIXTURE_RECONNECTED_456';await connection.remember(next,password);assert.equal(await connection.unlock(password),next);
});
test('AbortSignal antes de comenzar no abre IndexedDB ni guarda información',async()=>{
  const {db,connection}=service(),controller=new AbortController();controller.abort();await rejectedAbort(connection.remember(token,password,{signal:controller.signal}));await rejectedAbort(connection.unlock(password,{signal:controller.signal}));assert.equal(db.opens.length,0);assert.equal(db.values.size,0);
});
test('AbortSignal durante derivación impide guardar el resultado tardío',async()=>{
  const db=indexedDBFixture(),delay=delayedCrypto(),connection=create({indexedDB:db,crypto:delay.crypto}),controller=new AbortController();
  const remembering=connection.remember(token,password,{signal:controller.signal}),rejected=rejectedAbort(remembering);await delay.began;controller.abort();delay.release();await rejected;assert.equal(db.values.size,0);
});
test('clear mientras unlock deriva la clave impide devolver el token',async()=>{
  const {db,connection}=service();await connection.remember(token,password);const delay=delayedCrypto(),other=create({indexedDB:db,crypto:delay.crypto});const unlocking=other.unlock(password),rejected=rejectedAbort(unlocking);await delay.began;await other.clear();delay.release();await rejected;assert.equal(db.values.size,0);
});
test('AbortSignal durante unlock no devuelve el token ni altera el sobre',async()=>{
  const {db,connection}=service();await connection.remember(token,password);const delay=delayedCrypto(),other=create({indexedDB:db,crypto:delay.crypto}),controller=new AbortController();const unlocking=other.unlock(password,{signal:controller.signal}),rejected=rejectedAbort(unlocking);await delay.began;controller.abort();delay.release();await rejected;assert.equal(await connection.unlock(password),token);
});
test('una cancelación durante decrypt prevalece sobre un error criptográfico tardío',async()=>{
  const {db,connection}=service();await connection.remember(token,password);let release,started;const gate=new Promise(resolve=>{release=resolve;}),began=new Promise(resolve=>{started=resolve;});
  const crypto={getRandomValues:bytes=>webcrypto.getRandomValues(bytes),subtle:{importKey:(...args)=>webcrypto.subtle.importKey(...args),deriveKey:(...args)=>webcrypto.subtle.deriveKey(...args),decrypt:async()=>{started();await gate;throw Error('Fallo criptográfico ficticio tardío');}}};
  const other=create({indexedDB:db,crypto}),controller=new AbortController(),unlocking=other.unlock(password,{signal:controller.signal}),rejected=rejectedAbort(unlocking);await began;controller.abort();release();await rejected;assert.equal(await connection.unlock(password),token);
});
test('un token inválido, demasiado largo o una contraseña vacía no llega a IndexedDB',async()=>{
  const {db,connection}=service();for(const bad of ['ghp_FIXTURE','github_pat_','github_pat_con espacio','github_pat_'+('A'.repeat(2048))])await assert.rejects(connection.remember(bad,password));await assert.rejects(connection.remember(token,''));assert.equal(db.opens.length,0);assert.equal(db.values.size,0);
});
test('schema y límites se comprueban antes de derivar una clave',async()=>{
  const {db,connection}=service();await connection.remember(token,password);const good=clone(db.values.get('github'));
  const malformed=[{...good,v:2},{...good,iterations:1},{...good,kdf:'SHA1'},{...good,salt:'AAAA'},{...good,iv:'AAAA'},{...good,token},{...good,data:'A'.repeat(10000)}];
  for(const value of malformed){db.values.set('github',value);assert.equal(await connection.exists(),false);await assert.rejects(connection.unlock(password),{message:generic});}
});
test('contenido alterado falla autenticación sin revelar el token',async()=>{
  const {db,connection}=service();await connection.remember(token,password);const stored=db.values.get('github'),data=Buffer.from(stored.data,'base64');data[0]^=1;db.values.set('github',{...stored,data:data.toString('base64')});await assert.rejects(connection.unlock(password),{message:generic});
});
test('IndexedDB o WebCrypto no disponibles fallan cerrado sin almacenamiento alternativo',async()=>{
  const missing=create({indexedDB:null,crypto:webcrypto});await assert.rejects(missing.exists(),{message:generic});await assert.rejects(missing.remember(token,password),{message:generic});await assert.rejects(missing.clear(),{message:generic});
  const noCrypto=create({indexedDB:indexedDBFixture(),crypto:null});await assert.rejects(noCrypto.remember(token,password),{message:generic});
});
