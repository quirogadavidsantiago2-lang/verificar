import{test}from'node:test';import assert from'node:assert/strict';import{gzipSync}from'node:zlib';import{rotateEncrypted,b64,bytes64,passwordOK}from'../scripts/rotacion-crypto.mjs';
import{spawnSync}from'node:child_process';import{mkdtempSync,rmSync,mkdirSync,writeFileSync}from'node:fs';import{tmpdir}from'node:os';import{resolve,join,sep}from'node:path';
const previous='old-fixture-password',next='four random words fixture-only';
async function derive(password,salt){const b=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},b,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function fixture(){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await derive(previous,salt),plain=gzipSync('<html><body>Plantilla sintética sin firmas</body></html>'),c=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain),payload=b64(new Uint8Array([...salt,...iv,...new Uint8Array(c)]));const original=new Uint8Array([0,1,2,252,253,254,255]),vi=crypto.getRandomValues(new Uint8Array(12)),d=await crypto.subtle.encrypt({name:'AES-GCM',iv:vi,additionalData:new TextEncoder().encode('E&F biblioteca v1')},key,original);return{html:'<script id="d" type="text/plain">'+payload+'</script>',entries:[{path:'biblioteca/archivos/TEST.eyf',envelope:{v:1,alg:'AES-GCM',salt:b64(salt),iv:b64(vi),data:b64(new Uint8Array(d))}}],plain,original};}
test('rotación conserva cada byte y la clave anterior ya no abre las copias nuevas',async()=>{const f=await fixture(),out=await rotateEncrypted(f.html,f.entries,previous,next),p=bytes64(out.generator.payload),k=await derive(next,p.slice(0,16));assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:p.slice(16,28)},k,p.slice(28))),new Uint8Array(f.plain));const e=out.files[0].envelope;assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes64(e.iv),additionalData:new TextEncoder().encode('E&F biblioteca v1')},k,bytes64(e.data))),f.original);await assert.rejects(async()=>crypto.subtle.decrypt({name:'AES-GCM',iv:p.slice(16,28)},await derive(previous,p.slice(0,16)),p.slice(28)));assert.ok(!JSON.stringify(out).includes(next));assert.ok(!JSON.stringify(out).includes(previous));});
test('clave incorrecta o sobre alterado bloquea toda la rotación',async()=>{const f=await fixture();await assert.rejects(()=>rotateEncrypted(f.html,f.entries,'wrong-fixture-key',next));f.entries[0].envelope.data=b64(new Uint8Array(32));await assert.rejects(()=>rotateEncrypted(f.html,f.entries,previous,next));});
test('política exige al menos14 y rechaza claves numéricas o repetidas',()=>{for(const p of['1234567','1234567890123456','aaaaaaaaaaaaaa','short'])assert.equal(passwordOK(p),false);assert.equal(passwordOK(next),true);});

test('rotación admite el wrapper privado actual y conserva todos sus bytes',async()=>{
  const f=await fixture(),payload=/<script id="d" type="text\/plain">([^<]+)<\/script>/.exec(f.html)[1],wrapper={v:1,alg:'AES-GCM',kdf:'PBKDF2-SHA256',iterations:600000,payload};
  const out=await rotateEncrypted(JSON.stringify(wrapper),f.entries,previous,next),p=bytes64(out.generator.payload),k=await derive(next,p.slice(0,16));
  assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:p.slice(16,28)},k,p.slice(28))),new Uint8Array(f.plain));
  const e=out.files[0].envelope;assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes64(e.iv),additionalData:new TextEncoder().encode('E&F biblioteca v1')},k,bytes64(e.data))),f.original);
  await assert.rejects(()=>rotateEncrypted({...wrapper,iterations:1},[],previous,next),/formato/);
});

test('CLI de rotación exige checkout privado válido y falla sin iniciar servidor',t=>{
  const parent=resolve(tmpdir()),temporary=mkdtempSync(join(parent,'eyf-rotation-cli-'));
  t.after(()=>{assert.ok(temporary.startsWith(parent+sep));rmSync(temporary,{recursive:true,force:true});});
  const script=resolve(import.meta.dirname,'../scripts/rotar-clave-local.mjs'),publicRoot=resolve(import.meta.dirname,'..');
  for(const args of [[],[publicRoot],[temporary]]){
    const result=spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:5000});
    assert.equal(result.status,1,result.stdout+result.stderr);assert.equal(result.error,undefined);assert.equal(result.stdout,'');assert.match(result.stderr,/checkout.privado|repositorio público/);
  }
  mkdirSync(join(temporary,'generador'));writeFileSync(join(temporary,'generador','carga.eyf'),'<html><body>Acceso público sin carga</body></html>');
  const malformed=spawnSync(process.execPath,[script,temporary],{encoding:'utf8',timeout:5000});assert.equal(malformed.status,1,malformed.stdout+malformed.stderr);assert.equal(malformed.error,undefined);assert.equal(malformed.stdout,'');
});
