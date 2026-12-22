import {test,expect} from '@playwright/test';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,extname,sep,join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

const root=process.env.EYF_PUBLIC_ROOT||resolve(import.meta.dirname,'../..');
const origin='https://eyf-loader.test',password='test-only-loader-password';
const payloadPattern=/<script id="d" type="text\/plain">([A-Za-z0-9+/=]+)<\/script>/;
const fixture=`<!doctype html>
<html lang="es"><head><meta charset="utf-8">
</head>
<body><div class="wrap"><div class="brandbar"><strong>Generador sintético</strong></div><h1 id="fixture-ready">Aplicación desbloqueada</h1><div id="wrapRegNormal"><label>Registro</label><p class="hint">Inicio</p><input id="regInicio" value="1001"><p class="hint">Continuación</p></div><div id="wrapRegBavaria"><div id="regBavariaInputWrap"><p class="hint">Inicio</p><input id="regInicioBavaria" value="1001"></div></div></div>
<script data-certbridge-build="generador/puente.js">window.legacyBridgeExecuted=true;</script>
<script data-certbridge-build="generador/integracion.js">window.legacyHelperExecuted=true;</script>
<script>
const regInicioInput=document.getElementById('regInicio'),regInicioBavariaInput=document.getElementById('regInicioBavaria');
const currentTemplate='normal';let generating=false;
function leerRgi(){return 0;}function guardarRgi(){}function updateLivePreview(){}
window.fixtureEvents=[];window.fixtureDownload=null;
const fixtureBatch={lote:'S123',creado:'2026-12-04T10:00:00Z',branch:'certificados/lote-S123-AAAA',registros:{A123:{n:'PERSONA SINTÉTICA',d:'***123',c:'CURSO FICTICIO',h:'8',l:'CIUDAD FICTICIA',f:'2026-12-04',i:'INSTRUCTOR FICTICIO',r:'Rgi.1001'}}};
window.CertBridge={CONFIG:{baseURL:'https://eyf-loader.test/'},mount(){},async listLibrary(){return [];},async stageArchive(batch,metadata,artifact){window.fixtureEvents.push('archive');window.fixtureEnvelopes={metadata,artifact};},async waitForPublication(){window.fixtureEvents.push('published');}};
function downloadCertificate(blob,name){window.fixtureEvents.push('download');window.fixtureDownload={size:blob.size,name};}
window.fixtureBolivar=async function(){const bridgeBatch=fixtureBatch,bytes=new Uint8Array([10,20,30]),format='pptx',label='fixture';
      await CertBridge.waitForPublication(bridgeBatch);
      downloadCertificate(new Blob([bytes], {type: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'}), 'Certificados_Bolivar_' + (label || 'curso') + '.' + format);
};
window.fixtureEf=async function(){const bridgeBatch=fixtureBatch,output=new Blob([new Uint8Array([10,20,30])]),tmplPrefix='Fixture_',safeCurso='curso',format='pptx';
    await CertBridge.waitForPublication(bridgeBatch);
    downloadCertificate(output, tmplPrefix + (safeCurso || 'curso') + '.' + format);
};
function fixtureCatch(){try{}catch(err){
    // Deliberately avoid logging publication errors or credentials.
}}
</script>
</body>
</html>`;

async function cliShell(source){
  const directory=await mkdtemp(join(tmpdir(),'eyf-loader-fixture-'));
  try{
    const input=join(directory,'synthetic.html'),output=join(directory,'encrypted.html');writeFileSync(input,source,'utf8');
    const command=spawnSync(process.execPath,[join(root,'scripts/encriptar-generador.mjs'),input,output],{input:password+'\n',encoding:'utf8',timeout:30000});
    expect(command.status).toBe(0);return readFileSync(output,'utf8');
  }finally{if(!resolve(directory).startsWith(resolve(tmpdir())+sep)||!resolve(directory).split(sep).at(-1).startsWith('eyf-loader-fixture-'))throw Error('Directorio temporal inesperado.');await rm(directory,{recursive:true,force:true});}
}
async function legacyCLIShell(){
  const shell=legacyShell;
  expect(shell).toContain('data-eyf-vault-bootstrap');expect(shell).toContain('EyfCrypto.install(base,x.slice(0,16))');
  expect(payloadPattern.test(shell)).toBeTruthy();
  return shell;
}
let legacyShell;
test.beforeAll(async()=>{legacyShell=await cliShell(fixture);});

async function routeShell(page,shell){
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==origin){await route.abort('blockedbyclient');return;}
    if(url.pathname==='/generador/index.html'){await route.fulfill({contentType:'text/html; charset=utf-8',body:shell});return;}
    const path=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(!path.startsWith(resolve(root)+sep)){await route.fulfill({status:403});return;}
    try{await route.fulfill({contentType:({'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[extname(path)]||'application/octet-stream',body:await readFile(path)});}catch{await route.fulfill({status:404,body:'fixture not found'});}
  });
  await page.goto(origin+'/generador/index.html');return errors;
}

test('CLI legado instala la clave, actualiza el generador y archiva antes de entregar',async({page})=>{
  const errors=await routeShell(page,await legacyCLIShell());
  await page.locator('#k').fill(password);await page.locator('#b').click();
  await expect(page.locator('#fixture-ready')).toBeVisible();
  await expect(page.locator('#eyf-library-open')).toBeVisible();
  await expect(page.locator('#regInicio')).toHaveAttribute('readonly','');
  const result=await page.evaluate(async()=>{
    // This loader fixture uses three synthetic bytes, not a presentation.
    window.bridgeNormalizePptx=async blob=>blob;
    await fixtureEf();
    const decrypted=await EyfVaultCrypto.decrypt(window.fixtureEnvelopes.artifact);
    return {legacyBridge:window.legacyBridgeExecuted||false,legacyHelper:window.legacyHelperExecuted||false,keyFields:document.querySelectorAll('input[type=password]').length,events:fixtureEvents,bytes:Array.from(decrypted),download:fixtureDownload,metadata:window.fixtureEnvelopes.metadata,progress:document.getElementById('eyf-emission-progress').dataset.state};
  });
  // El CLI local conserva el puente de la fuente privada; el acceso privado desplegado se comprueba aparte.
  expect(result.legacyBridge).toBe(true);expect(result.legacyHelper).toBeFalsy();expect(result.keyFields).toBe(0);
  expect(result.events).toEqual(['archive','published','download']);expect(result.bytes).toEqual([10,20,30]);expect(result.download.name).toBe('Fixture_curso.pptx');expect(result.progress).toBe('done');
  expect(JSON.stringify(result.metadata)).not.toContain('PERSONA SINTÉTICA');expect(result.metadata.alg).toBe('AES-GCM');expect(errors).toEqual([]);
});

test('CLI legado conserva cerrado el generador ante una clave incorrecta',async({page})=>{
  const errors=await routeShell(page,await legacyCLIShell());
  await page.locator('#k').fill('incorrecta-sintetica');await page.locator('#b').click();
  await expect(page.locator('#e')).toContainText('Clave incorrecta');
  await expect(page.locator('#fixture-ready')).toHaveCount(0);await expect(page.locator('#eyf-library-open')).toHaveCount(0);
  expect(await page.evaluate(()=>typeof window.EyfVaultCrypto)).toBe('undefined');expect(errors).toEqual([]);
});

test('el comando de cifrado nuevo conserva la biblioteca al volver a cifrar',async({page})=>{
  const directory=await mkdtemp(join(tmpdir(),'eyf-loader-fixture-'));
  try{
    const input=join(directory,'synthetic.html'),output=join(directory,'encrypted.html');
    const modern='<!doctype html><html><head></head><body><h1 id="modern-ready">Generador moderno sintético</h1><script data-certbridge-build="generador/biblioteca.js">window.modernLibrary=true;</script><script>async function bridgeFinishEmission(){}</script></body></html>';
    writeFileSync(input,modern,'utf8');
    const command=spawnSync(process.execPath,[join(root,'scripts/encriptar-generador.mjs'),input,output],{input:password+'\n',encoding:'utf8',timeout:30000});
    expect(command.status).toBe(0);const shell=readFileSync(output,'utf8');expect(shell).not.toContain('Generador moderno sintético');
    const errors=await routeShell(page,shell);await page.locator('#k').fill(password);await page.locator('#b').click();
    await expect(page.locator('#modern-ready')).toBeVisible();
    expect(await page.evaluate(()=>({library:window.modernLibrary,crypto:typeof EyfVaultCrypto.encrypt,passwordFields:document.querySelectorAll('input[type=password]').length}))).toEqual({library:true,crypto:'function',passwordFields:0});expect(errors).toEqual([]);
  }finally{if(!resolve(directory).startsWith(resolve(tmpdir())+sep)||!resolve(directory).split(sep).at(-1).startsWith('eyf-loader-fixture-'))throw Error('Directorio temporal inesperado.');await rm(directory,{recursive:true,force:true});}
});
test('CLI local mantiene UTF-8 sin incluir contraseña ni fuente en claro',async({page})=>{
  const text='Capacitación, formación y prevención — E&F';
  const source='<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body><h1 id="utf8-ready">'+text+'</h1><script data-certbridge-build="generador/biblioteca.js">window.libraryFixture=true;</script><script>async function bridgeFinishEmission(){}</script></body></html>';
  const shell=await cliShell(source);expect(shell).toContain('charset="utf-8"');expect(shell).not.toContain(password);expect(shell).not.toContain(text);
  const errors=await routeShell(page,shell);await page.locator('#k').fill(password);await page.locator('#b').click();await expect(page.locator('#utf8-ready')).toHaveText(text);expect(await page.evaluate(()=>document.characterSet)).toBe('UTF-8');expect(errors).toEqual([]);
});
