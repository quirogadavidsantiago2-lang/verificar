import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import {PNG} from 'pngjs';
import {PDFDocument, PDFRawStream, PDFName, decodePDFRawStream} from 'pdf-lib';
import {pdfQRCodes,pdfText} from './artifact-qr.mjs';

const root=resolve(import.meta.dirname,'../..');
const A='http://schemas.openxmlformats.org/drawingml/2006/main',P='http://schemas.openxmlformats.org/presentationml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PKG='http://schemas.openxmlformats.org/package/2006/relationships';
const urls=Array.from({length:3},(_,i)=>'https://grupo-eyf.pages.dev/?c=TEST-A12'+i+'#k='+'A'.repeat(42)+i);
function textShape(text){return `<p:sp><p:spPr><a:xfrm><a:off x="127000" y="127000"/><a:ext cx="6000000" cy="1000000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1800"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;}
async function pptx({external=false,path='../media/qr1.png',unsafeXML=false,cropped=false,unsupported=false,background=false}={}){
  const zip=new JSZip(),ids=[],relations=[];
  const backgroundImage=new PNG({width:20,height:20});backgroundImage.data.fill(255);zip.file('ppt/media/fondo.png',PNG.sync.write(backgroundImage));
  for(let i=1;i<=3;i++){
    ids.push(`<p:sldId id="${255+i}" r:id="rId${i}"/>`);relations.push(`<Relationship Id="rId${i}" Type="${R}/slide" Target="slides/slide${i}.xml"/>`);
    zip.file('ppt/media/qr'+i+'.png',Buffer.from((await QRCode.toDataURL(urls[i-1],{width:320,margin:4,errorCorrectionLevel:'H'})).split(',')[1],'base64'));
    const image=(id,x)=>`<p:pic><p:blipFill><a:blip r:embed="${id}"/>${cropped?'<a:srcRect l="100"/>':''}</p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="2000000"/><a:ext cx="2200000" cy="2200000"/></a:xfrm></p:spPr></p:pic>`;
    zip.file('ppt/slides/slide'+i+'.xml',`${unsafeXML?'<!DOCTYPE bad [<!ENTITY remote SYSTEM "https://example.invalid/secret">]>':''}<p:sld xmlns:p="${P}" xmlns:a="${A}" xmlns:r="${R}"><p:cSld>${background?'<p:bg><p:bgPr><a:blipFill><a:blip r:embed="rBg"/></a:blipFill></p:bgPr></p:bg>':''}<p:spTree>${textShape('PERSONA FICTICIA '+i+' / Cédula 80000012'+i)}${image('rImg',127000)}${image('rBg',4000000)}${unsupported?'<p:graphicFrame/>':''}</p:spTree></p:cSld></p:sld>`);
    zip.file('ppt/slides/_rels/slide'+i+'.xml.rels',`<Relationships xmlns="${PKG}"><Relationship Id="rImg" Type="${R}/image" Target="${i===1?path:'../media/qr'+i+'.png'}"${external?' TargetMode="External"':''}/><Relationship Id="rBg" Type="${R}/image" Target="../media/fondo.png"/></Relationships>`);
  }
  zip.file('ppt/presentation.xml',`<p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst>${ids.join('')}</p:sldIdLst><p:sldSz cx="10080625" cy="7812088"/></p:presentation>`);
  zip.file('ppt/_rels/presentation.xml.rels',`<Relationships xmlns="${PKG}">${relations.join('')}</Relationships>`);
  return [...await zip.generateAsync({type:'uint8array'})];
}
async function setup(page){
  const network=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{network.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>PDF sintético</title></head><body></body></html>'});});
  await page.goto('http://127.0.0.1:4173/pdf-synthetic');network.length=0;
  for(const path of ['node_modules/jszip/dist/jszip.min.js','node_modules/pdf-lib/dist/pdf-lib.min.js','generador/pdf-ef.js'])await page.addScriptTag({content:readFileSync(join(root,path),'utf8')});
  return {network,errors};
}
test('PDF web: tres personas, cédulas completas seleccionables y QR protegidos sin conexiones',async({page})=>{
  const state=await setup(page),input=await pptx();
  const bytes=await page.evaluate(async input=>[...await EyfPdfEF.convert(new Blob([new Uint8Array(input)]))],input);
  const output=Buffer.from(bytes),qr=await pdfQRCodes(output),text=await pdfText(output);
  expect(qr.pages).toBe(3);expect(qr.decoded.sort()).toEqual([...urls].sort());
  for(let i=1;i<=3;i++)expect(text).toContain('80000012'+i);
  expect(text).not.toContain('***');expect(state.network).toEqual([]);expect(state.errors).toEqual([]);
});
test('PDF web conserva la imagen de fondo de la plantilla Bolívar',async({page})=>{
  await setup(page);
  const counts=[];
  for(const background of [false,true]){
    const input=await pptx({background});
    const bytes=await page.evaluate(async input=>[...await EyfPdfEF.convert(new Blob([new Uint8Array(input)]))],input);
    const doc=await PDFDocument.load(Uint8Array.from(bytes));let draws=0;
    for(const [,obj] of doc.context.enumerateIndirectObjects()){
      if(!(obj instanceof PDFRawStream)||obj.dict.get(PDFName.of('Subtype'))?.toString()==='/Image')continue;
      try{draws+=(Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1').match(/\/[^\s/]+\s+Do/g)||[]).length;}catch{}
    }
    counts.push(draws);
  }
  expect(counts[1]-counts[0]).toBe(3);
});
for(const [label,options]of [['origen externo',{external:true}],['ruta fuera de media',{path:'../../secret.png'}],['entidad XML',{unsafeXML:true}],['recorte no soportado',{cropped:true}],['objeto desconocido',{unsupported:true}]])test('PDF web rechaza '+label+' sin red ni descarga',async({page})=>{
  const state=await setup(page),input=await pptx(options),downloads=[];page.on('download',download=>downloads.push(download));
  const result=await page.evaluate(async input=>{try{await EyfPdfEF.convert(new Blob([new Uint8Array(input)]));return 'accepted';}catch(error){return error.message;}},input);
  expect(result).not.toBe('accepted');expect(state.network).toEqual([]);expect(downloads).toEqual([]);expect(state.errors).toEqual([]);
});
