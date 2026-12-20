// Optional, local-only artifact check. Never commit the HTML or downloaded certificates.
import {test,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import JSZip from 'jszip';
import {pptxQRCodes,pdfQRCodes,pdfText} from './artifact-qr.mjs';
import {privateGeneratorHTML} from './private-generator.mjs';
import {tenParticipants,extendedCourse} from './ten-participants.mjs';

const generator=process.env.GENERADOR_LOCAL,root=resolve(import.meta.dirname,'../..');
const prefix='/repos/quirogadavidsantiago2-lang/verificar',origin='http://127.0.0.1:4173';
const people=[['PERSONA SINTETICA UNO','800000123'],['PERSONA SINTETICA DOS','800000456'],['PERSONA SINTETICA TRES','800000789']];
const token='github_pat_TESTONLY000000000000',digest=value=>createHash('sha1').update(value).digest('hex');
test.skip(!generator,'Define GENERADOR_LOCAL para comprobar los artefactos privados v2.');

async function mockAPI(page){
  const initial=new Map([['data/DEMO.json',{lote:'DEMO',creado:'2026-12-02T00:00:00Z',registros:{AAAA:{n:'DEMO SINTETICO',d:'***001',c:'CURSO SINTETICO',h:'8',l:'CIUDAD',f:'2026-12-02',i:'INSTRUCTOR',r:'Rgi.1001'}}}]]);
  const blobs=new Map(),commits=new Map(),trees=new Map(),branches=new Map();let revision=0;
  const state={requests:[],writes:[],unexpected:[],main:false,pages:false};
  function commit(files){const tree=digest('tree-'+(++revision)),sha=digest('commit-'+revision);trees.set(tree,new Map(files));commits.set(sha,{tree,files:new Map(files)});return sha;}
  let main=commit(initial);
  const shaFor=value=>{const body=JSON.stringify(value),sha=digest('blob '+Buffer.byteLength(body)+'\0'+body);blobs.set(sha,value);return sha;};
  const content=value=>({type:'file',encoding:'base64',content:Buffer.from(JSON.stringify(value)).toString('base64'),sha:shaFor(value)});
  const filesFor=ref=>commits.get(ref==='main'?main:branches.get(ref)||ref)?.files;
  state.publicFiles=()=>[...filesFor('main')].filter(([name])=>!initial.has(name));
  await page.route('https://api.github.com/**',async route=>{
    const request=route.request(),url=new URL(request.url()),path=decodeURIComponent(url.pathname),method=request.method();
    state.requests.push({method,path,query:url.search});let status=200,value;
    if(path===prefix+'/git/ref/heads/main'&&method==='GET')value={object:{sha:main,type:'commit'}};
    else if(path.startsWith(prefix+'/git/ref/heads/')&&method==='GET'){const sha=branches.get(path.slice((prefix+'/git/ref/heads/').length));value=sha?{object:{sha,type:'commit'}}:null;}
    else if(path.startsWith(prefix+'/git/commits/')&&method==='GET'){const node=commits.get(path.split('/').at(-1));value=node?{tree:{sha:node.tree}}:null;}
    else if(path.startsWith(prefix+'/git/trees/')&&method==='GET'){const files=trees.get(path.split('/').at(-1));value=files?{truncated:false,tree:[...files].map(([path,body])=>({path,type:'blob',mode:'100644',sha:shaFor(body),size:Buffer.byteLength(JSON.stringify(body))}))}:null;}
    else if(path.startsWith(prefix+'/git/blobs/')&&method==='GET'){const body=blobs.get(path.split('/').at(-1));value=body?content(body):null;}
    else if(path===prefix+'/git/refs'&&method==='POST'){
      const body=request.postDataJSON();assert.notEqual(body.ref,'refs/heads/main');assert.equal(body.sha,main);branches.set(body.ref.replace('refs/heads/',''),main);state.writes.push({method,path,body});value={ref:body.ref,object:{sha:main}};status=201;
    }else if(path.startsWith(prefix+'/contents/data/')&&method==='PUT'){
      const body=request.postDataJSON(),name=path.slice((prefix+'/contents/').length);assert.notEqual(body.branch,'main');assert.ok(branches.has(body.branch));assert.equal(body.sha,undefined);
      const files=new Map(filesFor(body.branch));assert.equal(files.has(name),false);const payload=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));files.set(name,payload);const sha=commit(files);branches.set(body.branch,sha);state.writes.push({method,path,body});value={content:{path:name,sha:shaFor(payload)},commit:{sha}};status=201;
    }else if(path.startsWith(prefix+'/contents/data/')&&method==='GET'){const payload=filesFor(url.searchParams.get('ref')||'main')?.get(path.slice((prefix+'/contents/').length));value=payload?content(payload):null;}
    else if(path.startsWith(prefix+'/compare/')&&method==='GET'){
      const [before,head]=path.slice((prefix+'/compare/').length).split('...'),previous=filesFor(before),current=filesFor(head);assert.ok(previous&&current);value={status:'ahead',behind_by:0,files:[...current].filter(([name])=>!previous.has(name)).map(([filename])=>({filename,status:'added'}))};
    }else if(path.includes('/check-runs')&&method==='GET'){
      assert.equal(request.headers().authorization,undefined);const head=path.split('/commits/')[1].split('/')[0];value={check_runs:[{name:'validar',head_sha:head,app:{slug:'github-actions'},status:'completed',conclusion:'success'}]};
    }else if(path===prefix+'/git/refs/heads/main'&&method==='PATCH'){
      const body=request.postDataJSON();assert.equal(body.force,false);assert.ok(commits.has(body.sha));main=body.sha;state.writes.push({method,path,body});state.main=true;state.pages=true;value={object:{sha:main}};
    }else{state.unexpected.push({method,path});status=500;value={message:'Unexpected synthetic API request'};}
    if(value===null||value===undefined){status=404;value={message:'Not Found'};}
    await route.fulfill({status,json:value,headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.route('https://quirogadavidsantiago2-lang.github.io/**',async route=>{
    const path=new URL(route.request().url()).pathname.replace('/verificar/',''),payload=state.pages?filesFor('main').get(path):null;
    return route.fulfill(payload?{json:payload}:{status:404,body:'Not Found'});
  });
  return state;
}

async function setup(page,template,format,participants=people){
  const html=privateGeneratorHTML(generator,root),errors=[],external=[];
  const archives=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());if(url.origin!==origin){external.push(url.origin);return route.abort('blockedbyclient');}
    const name=/\/([a-z-]+\.js)$/.exec(url.pathname)?.[1];
    if(name){
      try{let body=readFileSync(join(root,'generador',name),'utf8');
        if(name==='puente.js')body+='\n;{const create=CertBridge.create;window.CertBridge={...create({pollMs:10,pollAttempts:10,config:{privacyVersion:2}}),create};}\n';
        return route.fulfill({contentType:'text/javascript',body});
      }catch{return route.abort('blockedbyclient');}
    }
    if(url.pathname.startsWith('/assets/')&&!url.pathname.includes('..'))return route.fulfill({body:readFileSync(join(root,url.pathname.slice(1)))});
    return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
  });
  const api=await mockAPI(page);await page.goto(origin+'/generador-local-v2');await page.waitForFunction(()=>typeof setTemplate==='function'&&window.EyfExperience);
  for(const name of ['reglas-datos.js','registros-v2.js','modo-emision.js'])await page.addScriptTag({path:join(root,'generador',name)});
  await page.addScriptTag({path:join(root,'generador/cripto-biblioteca.js')});
  await page.exposeBinding('__fixtureArchive',async(_,entry)=>{
    archives.push(entry);
    return {metadataPath:'biblioteca/entradas/'+entry.lote+'.eyf',filePath:'biblioteca/archivos/'+entry.lote+'.eyf',fileSha:'e'.repeat(40)};
  });
  await page.evaluate(async({template,format,people,token,extendedCourse})=>{
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('synthetic-v2-library-password'),'PBKDF2',false,['deriveKey']);
    await EyfCrypto.install(key,crypto.getRandomValues(new Uint8Array(16)));
    const bridge=CertBridge;window.fixtureArchiveCalls=0;
    window.CertBridge={...bridge,
      prepare:async records=>{const batch=await bridge.prepare(records);window.fixtureV2Batch=batch;return batch;},
      stageArchive:async(batch,metadata,artifact)=>{const result=await window.__fixtureArchive({lote:batch.lote,metadata,artifact});fixtureArchiveCalls++;return result;},
      listLibrary:async()=>[],listPendingLibrary:async()=>[],
      waitForPublication:async(...args)=>{if(fixtureArchiveCalls!==1)throw Error('La descarga no puede preceder al archivo cifrado.');return bridge.waitForPublication(...args);}
    };
    CertBridge.setToken(token);
    setTemplate(template);rows=people;cursoInput.value='CURSO SINTETICO';horasInput.value='20';ciudadInput.value='CIUDAD SINTETICA';diaInput.value='9';mesInput.value='diciembre';anioInput.value='2026';instructorNombreInput.value='INSTRUCTOR SINTETICO';incluirRegBavaria.checked=true;
    if(people.length===10){cursoInput.value=extendedCourse.course;ciudadInput.value=extendedCourse.city;instructorNombreInput.value=extendedCourse.instructor;diaInput.value='17';dosDiasToggle.checked=true;dia2Input.value='18';}
    document.getElementById('exportFormat').value=format;goToStep(5);renderPreview();checkReady();
  },{template,format,people:participants,token,extendedCourse});
  await expect(page.locator('#eyf-test-mode')).toHaveCount(0);expect(await page.evaluate(()=>EyfEmissionMode.isTest())).toBe(false);await expect(page.locator('#genBtn')).toBeEnabled();
  return {api,errors,external,archives};
}

function validatePair(payload,index){
  const parent=resolve(tmpdir()),dir=mkdtempSync(join(parent,'eyf-private-v2-'));
  try{
    writeFileSync(join(dir,payload.lote+'.v2.json'),JSON.stringify(payload));writeFileSync(join(dir,payload.lote+'.indice.json'),JSON.stringify(index));
    const checked=spawnSync(process.execPath,[join(root,'scripts/validate-data.mjs'),dir],{cwd:dir,encoding:'utf8',timeout:20000});expect(checked.status,checked.stdout+checked.stderr).toBe(0);
  }finally{assert.ok(dir.startsWith(parent+sep));rmSync(dir,{recursive:true,force:true});}
}

for(const template of ['normal','bavaria','bomberos','bolivar'])test('PowerPoint abre XML con puntuación en '+template,async({page})=>{
  test.setTimeout(120000);
  const participants=[["ANA, O'NEILL; JR. & CÍA.",'800000123'],['JOSÉ “PEPE” PÉREZ','800000456'],['LUIS <HIJO> RUIZ','800000789']];
  const {errors}=await setup(page,template,'pptx',participants);
  await page.evaluate(()=>{document.getElementById('ciudad').value='SAN $'+String.fromCharCode(96)+' JOSÉ';});
  const event=page.waitForEvent('download');await page.locator('#genBtn').click();await page.locator('#eyf-confirm-submit').click();
  const bytes=readFileSync(await (await event).path()),zip=await JSZip.loadAsync(bytes);
  const xmls=await Promise.all(Object.keys(zip.files).filter(name=>/\.(?:xml|rels)$/.test(name)).map(async name=>[name,await zip.file(name).async('string')]));
  const malformed=await page.evaluate(files=>files.filter(([,xml])=>new DOMParser().parseFromString(xml,'application/xml').querySelector('parsererror')).map(([name])=>name),xmls);
  expect(malformed).toEqual([]);
  const slideText=await page.evaluate(files=>files.filter(([name])=>/^ppt\/slides\/slide\d+\.xml$/.test(name)).map(([,xml])=>new DOMParser().parseFromString(xml,'application/xml').documentElement.textContent),xmls);
  for(const text of slideText)expect(text).toContain('SAN $'+String.fromCharCode(96)+' JOSÉ');
  expect(errors).toEqual([]);
  if(process.env.EYF_PUNCTUATION_DIR)writeFileSync(join(process.env.EYF_PUNCTUATION_DIR,template+'.pptx'),bytes);
});

for(const [label,participants]of [['tres',people],['diez',tenParticipants]])for(const [template,format] of ['normal','bavaria','bomberos','bolivar'].flatMap(template=>['pptx','pdf'].map(format=>[template,format])))test('plantilla privada v2: '+label+' personas y QR largos '+template+' '+format,async({page})=>{
  test.setTimeout(120000);const {api,errors,external,archives}=await setup(page,template,format,participants);
  const event=page.waitForEvent('download');await page.locator('#genBtn').click();await expect(page.locator('#eyf-confirm')).toBeVisible();await expect(page.locator('#eyf-confirm-details')).toContainText('Producción');await page.locator('#eyf-confirm-submit').click();
  const download=await event,bytes=readFileSync(await download.path());
  // Optional private evidence stays outside the repository and is never a CI artifact.
  const destination=process.env.EYF_PRIVATE_ARTIFACT_DIR?resolve(process.env.EYF_PRIVATE_ARTIFACT_DIR,participants.length+'-personas'):null;
  if(destination){expect(destination.startsWith(root+sep)||destination===root).toBe(false);mkdirSync(destination,{recursive:true});writeFileSync(join(destination,template+'.'+format),bytes);}
  const result=await page.evaluate(()=>({payload:fixtureV2Batch.publicPayload,index:fixtureV2Batch.publicIndex,codes:fixtureV2Batch.codes,archives:fixtureArchiveCalls}));
  expect(api.main).toBe(true);expect(result.archives).toBe(1);expect(result.codes).toHaveLength(participants.length);validatePair(result.payload,result.index);
  expect(new Set(result.codes.map(item=>item.code)).size).toBe(participants.length);
  expect(archives).toHaveLength(1);
  const restored=await page.evaluate(async entry=>({metadata:JSON.parse(new TextDecoder().decode(await EyfVaultCrypto.decrypt(entry.metadata))),bytes:[...await EyfVaultCrypto.decrypt(entry.artifact)]}),archives[0]);
  expect(Buffer.from(restored.bytes)).toEqual(bytes);expect(restored.metadata.count).toBe(participants.length);expect(restored.metadata.file.name.endsWith('.'+format)).toBe(true);
  expect(restored.metadata.verificationUrls).toEqual(Object.fromEntries(result.codes.map(item=>[item.registro,item.url])));
  const registered=Object.values(result.index.registros).map(record=>record.r);
  if(template==='bolivar')expect(registered.every(value=>value===undefined)).toBe(true);
  else{
    expect(registered.sort((a,b)=>Number(a.slice(4))-Number(b.slice(4)))).toEqual(participants.map((_,index)=>'Rgi.'+(1002+index)));
    await expect(page.locator(template==='bavaria'?'#regInicioBavaria':'#regInicio')).toHaveValue(String(1002+participants.length));
  }
  const urls=result.codes.map(item=>item.url).sort();for(const url of urls)expect(new URL(url).hash).toMatch(/^#k=[A-Za-z0-9_-]{43}$/);
  if(format==='pptx'){const slides=await pptxQRCodes(bytes);expect(slides).toHaveLength(participants.length);expect(slides.flatMap(slide=>slide.decoded.filter(url=>urls.includes(url))).sort()).toEqual(urls);
    for(let i=0;i<participants.length;i++){expect(slides[i].decoded).toContain(result.codes[i].url);expect(slides[i].xml.replace(/(?<=\d)[.,](?=\d)/g,'')).toContain(participants[i][1]);}
    const text=slides.map(slide=>[...slide.xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map(match=>match[1]).join('')).join('\n');
    // Bolívar formats the same full document with thousands separators.
    const digits=text.replace(/(?<=\d)[.,](?=\d)/g,'');
    for(const [,document]of participants){expect(digits).toContain(document);expect(text).not.toContain('***'+document.slice(-3));}
  }
  else{const pdf=await pdfQRCodes(bytes);expect(pdf.pages).toBe(participants.length);expect(pdf.decoded.filter(url=>urls.includes(url)).sort()).toEqual(urls);
    const text=(await pdfText(bytes)).replace(/(?<=\d)[.,](?=\d)/g,'');
    for(const [,document]of participants){expect(text).toContain(document);expect(text).not.toContain('***'+document.slice(-3));}
  }
  const publicFiles=api.publicFiles();expect(publicFiles.map(([path])=>path).sort()).toEqual(['data/'+result.payload.lote+'.indice.json','data/'+result.payload.lote+'.v2.json']);
  const published=JSON.stringify(publicFiles);for(const [name,document] of participants){expect(published).not.toContain(name);expect(published).not.toContain(document);expect(published).not.toContain('***'+document.slice(-3));}
  for(const url of urls){const key=new URL(url).hash.slice(3);expect(published).not.toContain(key);expect(JSON.stringify(api.requests)).not.toContain(key);}
  expect(errors).toEqual([]);expect(external).toEqual([]);expect(api.unexpected).toEqual([]);
  if(destination)writeFileSync(join(destination,template+'-'+format+'-checks.json'),JSON.stringify({template,format,people:participants.length,uniqueCodes:true,encryptedArchiveRestored:true,artifactBytes:bytes.length,verificationURLSHA256:result.codes.map(item=>createHash('sha256').update(item.url).digest('hex'))},null,2));
});
