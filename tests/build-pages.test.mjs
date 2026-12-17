import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,readdirSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {buildPages} from '../scripts/build-pages.mjs';
import {headersForPath,pagesHeaders,VERIFIER_CSP,MINIMUM_CSP} from '../scripts/headers-pages.mjs';
import {huellaJSON} from '../scripts/lotes-historicos.mjs';
const synthetic={lote:'NUEV',creado:'2026-12-10T00:00:00Z',registros:{A123:{n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'2026-12-10',i:'INSTRUCTOR',r:'Rgi.9001'}}};
function temp(t){const parent=resolve(tmpdir()),root=mkdtempSync(join(parent,'eyf-pages-test-'));t.after(()=>{assert.ok(root.startsWith(parent+sep));rmSync(root,{recursive:true,force:true});});return root;}
function fixture(t){
 const root=temp(t),put=(path,content)=>{const target=join(root,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,typeof content==='string'||Buffer.isBuffer(content)?content:JSON.stringify(content));};
 put('index.html','<!doctype html><link rel="stylesheet" href="assets/style.css?v=old"><script src="assets/app.js?v=old"></script>');put('404.html','<!doctype html><p>No encontrado</p>');put('robots.txt','User-agent: *\nDisallow: /');
 put('generador/index.html','<!doctype html><link href="../assets/portal.css?v=old" rel="stylesheet"><script src="boot.js"></script>');put('generador/boot.js','window.fixture=true;');put('generador/biblioteca.js','window.fixtureLibrary=true;');
 put('assets/app.js','window.fixtureApp=true;');put('assets/style.css','@font-face{font-family:test;src:url(fonts/test.woff2)}body{color:#102e42}');put('assets/portal.css','body{background:#fff}');put('assets/fonts/test.woff2',Buffer.from([1,2,3]));
 put('vendor/qr.js','window.qr=true;');put('data/NUEV.json',synthetic);put('config/seguridad.json',{version:1,bibliotecaPrivada:true,nuevosLotesCifrados:true});
 const bytes=Buffer.from(JSON.stringify(synthetic));put('config/lotes-historicos.json',{version:1,lotes:{NUEV:{blob:createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),sha256:huellaJSON(synthetic)}}});
 return {root,put};
}
function fingerprint(root){const files=[];const walk=(path,prefix='')=>{for(const name of readdirSync(path,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const key=prefix+name.name,target=join(path,name.name);if(name.isDirectory())walk(target,key+'/');else files.push([key,createHash('sha256').update(readFileSync(target)).digest('hex')]);}};walk(root);return files;}

test('build reproducible: solo allowlist pública, hashes en HTML y copias compatibles para el loader',t=>{
 const {root,put}=fixture(t);for(const file of ['.env','IA_DE_CERTIFICADOS_privado.html','biblioteca/archivo.eyf','node_modules/private.js','docs/privado.md','scripts/secret.key'])put(file,'EXCLUIDO');
 const originalData=readFileSync(join(root,'data/NUEV.json')),originalHTML=readFileSync(join(root,'index.html'),'utf8');
 const result=buildPages({root}),first=fingerprint(result.output);assert.equal(result.output,join(root,'public'));
 assert.deepEqual(result.files.filter(file=>/^(?:\.env|node_modules\/|biblioteca\/|IA_DE|docs\/|scripts\/)/.test(file)),[]);assert.ok(result.files.includes('_headers'));assert.ok(result.files.includes('generador/biblioteca.js'));
 const html=readFileSync(join(result.output,'index.html'),'utf8'),gate=readFileSync(join(result.output,'generador/index.html'),'utf8');
 assert.match(html,/assets\/app\.[a-f0-9]{12}\.js/);assert.match(html,/assets\/style\.[a-f0-9]{12}\.css/);assert.match(gate,/\.\.\/assets\/portal\.[a-f0-9]{12}\.css/);assert.doesNotMatch(html,/\?v=old/);
 assert.equal(readFileSync(join(result.output,result.hashed['assets/style.css']),'utf8'),readFileSync(join(root,'assets/style.css'),'utf8'));
 assert.ok(result.files.includes('assets/portal.css'));assert.ok(result.files.includes('assets/app.js'));
 assert.equal(readFileSync(join(root,'index.html'),'utf8'),originalHTML);assert.deepEqual(readFileSync(join(root,'data/NUEV.json')),originalData);
 buildPages({root});assert.deepEqual(fingerprint(result.output),first);
});

test('DATA_DIR externo se valida y se copia sin modificar el directorio data original',t=>{
 const {root}=fixture(t),external=temp(t);writeFileSync(join(external,'OTRO.v2.json'),JSON.stringify({v:2,lote:'OTRO',creado:synthetic.creado,registros:{A123:{iv:Buffer.alloc(12,1).toString('base64'),data:Buffer.alloc(32,2).toString('base64')}}}));writeFileSync(join(external,'OTRO.indice.json'),JSON.stringify({v:2,lote:'OTRO',registros:{A123:{r:'Rgi.9002'}}}));
 const before=readFileSync(join(root,'data/NUEV.json')),result=buildPages({root,dataDir:external});
 assert.ok(result.files.includes('data/OTRO.v2.json'));assert.ok(!result.files.includes('data/NUEV.json'));assert.deepEqual(readFileSync(join(root,'data/NUEV.json')),before);
 writeFileSync(join(external,'OTRO.v2.json'),'{');assert.throws(()=>buildPages({root,dataDir:external}),/validador/);
});

test('DATA_DIR no elude la política v2: solo legado fijado por blob y SHA256; los retirados se rechazan',t=>{
 const {root}=fixture(t),external=temp(t),path=join(external,'OTRO.json');writeFileSync(path,JSON.stringify({...synthetic,lote:'OTRO'}));
 assert.throws(()=>buildPages({root,dataDir:external}),/política del build exige/);rmSync(path);
 const bytes=readFileSync(join(root,'data/NUEV.json'));writeFileSync(join(external,'NUEV.json'),bytes);assert.ok(buildPages({root,dataDir:external}).files.includes('data/NUEV.json'));
 writeFileSync(join(external,'NUEV.json'),bytes.toString('utf8')+'\n');assert.throws(()=>buildPages({root,dataDir:external}),/huellas revisadas/);
 rmSync(join(external,'NUEV.json'));writeFileSync(join(external,'0WGM.json'),JSON.stringify({...synthetic,lote:'0WGM'}));assert.throws(()=>buildPages({root,dataDir:external}),/validador/);
});

test('huella histórica tolera solo CRLF de checkout y publica LF sin cambiar el origen',t=>{
 const {root,put}=fixture(t),external=temp(t),canonical=Buffer.from(JSON.stringify(synthetic,null,2)+'\n'),checkout=canonical.toString('utf8').replace(/\n/g,'\r\n');
 put('config/lotes-historicos.json',{version:1,lotes:{NUEV:{blob:createHash('sha1').update('blob '+canonical.length+'\0').update(canonical).digest('hex'),sha256:huellaJSON(synthetic)}}});
 writeFileSync(join(external,'NUEV.json'),checkout);const result=buildPages({root,dataDir:external});
 assert.deepEqual(readFileSync(join(result.output,'data/NUEV.json')),canonical);assert.equal(readFileSync(join(external,'NUEV.json'),'utf8'),checkout);
 writeFileSync(join(external,'NUEV.json'),checkout+'\r\n');assert.throws(()=>buildPages({root,dataDir:external}),/huellas revisadas/);
});

test('build rechaza archivos privados y rutas inesperadas dentro de los directorios públicos',t=>{
 for(const file of ['generador/carga.eyf','assets/.env','vendor/private.key','assets/firma.pdf','data/token.json','config/secrets.json']){
  const {root,put}=fixture(t);put(file,'PROHIBIDO');assert.throws(()=>buildPages({root}),/prohibido|permitida|autorizada/);
 }
});

test('solo generador/index.html es público: copias HTML con nombres comunes también se rechazan',t=>{
 for(const name of ['copia-privada.html','copia.html','otra/index.html','backup/respaldo.HTML']){
  const source=fixture(t);source.put('generador/'+name,'PLANTILLA NO PUBLICABLE');assert.throws(()=>buildPages({root:source.root}),/página pública autorizada/);
  const previous=fixture(t);previous.put('public/generador/'+name,'NO PUBLICAR');assert.throws(()=>buildPages({root:previous.root}),/salida existente/);assert.equal(readFileSync(join(previous.root,'public/generador',name),'utf8'),'NO PUBLICAR');
 }
});

test('carpetas de trabajo anidadas nunca se copian ni se limpian como una salida publicable',t=>{
 for(const folder of ['docs','scripts','tests','node_modules','test-results','playwright-report']){
  const source=fixture(t);source.put('assets/'+folder+'/codigo.js','EXCLUIDO');assert.throws(()=>buildPages({root:source.root}),/carpeta privada/);
  const previous=fixture(t);previous.put('public/assets/'+folder+'/codigo.js','NO LIMPIAR');assert.throws(()=>buildPages({root:previous.root}),/salida existente/);assert.equal(readFileSync(join(previous.root,'public/assets',folder,'codigo.js'),'utf8'),'NO LIMPIAR');
 }
});

test('build rechaza symlinks del origen, DATA_DIR y salida sin seguir destinos',t=>{
 const {root}=fixture(t),external=temp(t);writeFileSync(join(external,'mantener.txt'),'NO TOCAR');
 symlinkSync(external,join(root,'assets/enlace'),process.platform==='win32'?'junction':'dir');
 assert.throws(()=>buildPages({root}),/enlaces/);rmSync(join(root,'assets/enlace'));
 const dataLink=join(root,'datos-enlace');symlinkSync(external,dataLink,process.platform==='win32'?'junction':'dir');assert.throws(()=>buildPages({root,dataDir:dataLink}),/enlaces/);
 symlinkSync(external,join(root,'public'),process.platform==='win32'?'junction':'dir');assert.throws(()=>buildPages({root}),/enlaces/);assert.equal(readFileSync(join(external,'mantener.txt'),'utf8'),'NO TOCAR');
});

test('build no limpia ni publica una salida previa con secretos o enlaces',t=>{
 const {root,put}=fixture(t);put('public/.env','NO PUBLICAR');assert.throws(()=>buildPages({root}),/salida existente/);assert.equal(readFileSync(join(root,'public/.env'),'utf8'),'NO PUBLICAR');
});

for(const state of ['ausente','JSON ilegible','esquema inválido'])test('política obligatoria: rechaza '+state+' antes de limpiar o publicar',t=>{
 const {root,put}=fixture(t),path=join(root,'config/seguridad.json');put('public/conservar.txt','SALIDA ANTERIOR');
 if(state==='ausente')rmSync(path);else if(state==='JSON ilegible')writeFileSync(path,'{');else put('config/seguridad.json',{version:1,bibliotecaPrivada:true});
 assert.throws(()=>buildPages({root}),/política/i);
 assert.equal(readFileSync(join(root,'public/conservar.txt'),'utf8'),'SALIDA ANTERIOR');
});

test('CI externo instala los motores configurados y conserva las comprobaciones de publicación',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/validar-forks.yml',import.meta.url),'utf8'),config=readFileSync(new URL('../playwright.config.mjs',import.meta.url),'utf8');
 const required=new Set([...config.matchAll(/browserName:\s*['"]([^'"]+)['"]/g)].map(match=>match[1]));
 const installed=/run:\s*npx playwright install([^\r\n]*)/.exec(workflow)?.[1].trim().split(/\s+/)||[];
 for(const engine of required)assert.ok(installed.includes(engine),'El CI externo no instala '+engine);
 assert.match(workflow,/npm audit --audit-level=high/);assert.match(workflow,/npm run build:pages/);assert.match(workflow,/contents: read/);assert.doesNotMatch(workflow,/contents: write|issues: write/);
 assert.match(workflow,/playwright-tres-motores-/);assert.match(workflow,/actions\/upload-artifact@[a-f0-9]{40}/);
 for(const match of workflow.matchAll(/uses:\s*(\S+)/g))assert.match(match[1],/@[a-f0-9]{40}$/);
});

test('headers conservan HTML revalidable, hash inmutable y CSP gradual compatible con generador',()=>{
 const html=headersForPath('/'),gate=headersForPath('/generador/'),hashed=headersForPath('/assets/app.123456abcdef.js'),plain=headersForPath('/assets/app.js');
 assert.equal(html['Content-Security-Policy'],VERIFIER_CSP);assert.equal(gate['Content-Security-Policy'],MINIMUM_CSP);assert.match(gate['Content-Security-Policy-Report-Only'],/script-src 'self'/);
 for(const headers of [html,gate,hashed,plain]){assert.equal(headers['X-Content-Type-Options'],'nosniff');assert.equal(headers['Referrer-Policy'],'no-referrer');assert.equal(headers['Cross-Origin-Opener-Policy'],'same-origin');assert.match(headers['Permissions-Policy'],/camera=\(self\)/);assert.match(headers['Content-Security-Policy'],/frame-ancestors 'none'/);}
 assert.equal(html['Cache-Control'],'no-cache');assert.equal(plain['Cache-Control'],'no-cache');assert.match(hashed['Cache-Control'],/immutable/);assert.equal(headersForPath('/assets/app.123456abcdef.js',{status:404})['Cache-Control'],'no-cache');
 const serialized=pagesHeaders(['assets/app.123456abcdef.js']);assert.match(serialized,/\/assets\/app\.123456abcdef\.js\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable/);assert.doesNotMatch(serialized,/unsafe-eval/);
});
