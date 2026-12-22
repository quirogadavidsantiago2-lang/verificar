/* Integration helpers for the user's private, local certificate generator.
 * Contains no templates, signatures, credentials or personal records. */
'use strict';

function bridgeMaskDocument(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(-3);
  if (!digits) throw new Error('Cada participante necesita un documento con dígitos.');
  return '***' + digits;
}

function bridgeIsTestMode() {
  return !!(window.EyfEmissionMode && EyfEmissionMode.isTest());
}

function bridgeApplyRgiSuggestion(next) {
  const number = Number(next);
  if (!Number.isSafeInteger(number) || number < 1) return;
  const test = bridgeIsTestMode();
  if(!test && window.EyfExperience && EyfExperience.manual()) return;
  for (const input of [regInicioInput, regInicioBavariaInput]) input.value = String(test ? 1 : number);
  updateLivePreview();
}

function bridgeReviewEmission(participants) {
  const format = document.getElementById('exportFormat')?.value;
  if (format === 'pdf' && currentTemplate !== 'bolivar' && typeof window.EyfPdfEF?.convert !== 'function')
    throw new Error('Actualiza esta página para cargar el exportador PDF de E&F. No se creó ningún lote.');
  if (format === 'pdf' && participants.length > 1000)
    throw new Error('Divide la emisión PDF en hasta 1000 personas. No se creó ningún lote.');
  const rules=window.EyfDataRules;
  if(!rules || typeof rules.nombrePersonaValido!=='function')
    throw new Error('Actualiza esta página para cargar la revisión de participantes.');
  if(!Array.isArray(participants) || !participants.length)
    throw new Error('Participantes: carga al menos una persona antes de emitir.');
  if(participants.length>10000)throw new Error('Participantes: divide el archivo en lotes de hasta 10 000 personas.');
  const issues=[],documents=new Map();
  const date=courseDate(),hours=horasInput.value.trim(),place=ciudadInput.value.trim(),instructor=instructorNombreInput.value.trim();
  const course=currentTemplate==='bolivar'?cursoInput.value.trim():cursoInput.value.trim().toUpperCase();
  const dateText=date.valid?(date.second===null?date.day:date.day+' y '+date.second)+' de '+monthNames[date.month-1]+' de '+date.year:'';
  if(!course)issues.push('Curso: escribe el nombre de la capacitación.');
  if(!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(hours) || !Number.isFinite(Number(hours.replace(',','.'))) || Number(hours.replace(',','.'))<=0)
    issues.push('Horas: escribe un número positivo, por ejemplo 8 o 1,5.');
  if(!place)issues.push('Ciudad: escribe dónde se realizó el curso.');
  if(!instructor)issues.push('Instructor: escribe el nombre del instructor.');
  if(!date.valid || !rules.fechaCursoValida(dateText))
    issues.push(date.valid&&date.second!==null&&date.second<=date.day?'Fecha: el segundo día debe ser posterior al primero. Para una sola fecha, desactiva «Dos días».':'Fecha: selecciona un día, mes y año reales.');
  for(const [index,participant] of participants.entries()){
    const [name,id]=Array.isArray(participant)?participant:[],label='Participante '+(index+1);
    if(!rules.nombrePersonaValido(name))issues.push(label+': escribe un nombre en una sola línea.');
    const digits=typeof id==='string'?id.replace(/\D/g,''):'';
    if(!digits)issues.push(label+': falta un documento con dígitos.');
    else if(documents.has(digits))issues.push(label+': el documento está repetido respecto al participante '+documents.get(digits)+'. Conserva una sola fila por persona.');
    else documents.set(digits,index+1);
  }
  if(issues.length)throw new Error('Revisa los datos antes de emitir:\n'+issues.slice(0,10).join('\n')+(issues.length>10?'\nHay '+(issues.length-10)+' observaciones adicionales; revisa el archivo de participantes.':''));
  return {course,hours,place,instructor,dateText};
}

async function bridgeBeginEmission(participants) {
  const test = bridgeIsTestMode();
  if (!window.CertBridge || !window.EyfExperience || (!test && (!window.EyfLibrary || !window.EyfVaultCrypto)))
    throw new Error('Abre el generador protegido con tu clave para usar la biblioteca en línea.');
  // Catch input errors before any network request or irreversible new batch.
  const {course,hours,place,instructor,dateText}=bridgeReviewEmission(participants);
  const template = currentTemplate;
  const usesRgi = template !== 'bolivar' && (template !== 'bavaria' || incluirRegBavaria.checked);
  const rgiInput = template === 'bavaria' ? regInicioBavariaInput : regInicioInput;
  EyfExperience.stage('review',test?'Revisando una prueba local sin publicación ni consumo de Rgi…':'Comprobando la numeración publicada y los datos del curso…');
  if(test) bridgeApplyRgiSuggestion(1);
  else bridgeApplyRgiSuggestion(await CertBridge.suggestNextRgi());
  const localNext = test ? 0 : Math.max(leerRgi('ef'), leerRgi('bav'));
  if (!test && usesRgi && EyfExperience.manual() && localNext && Number(rgiInput.value) < localNext && !confirm(
    'El último registro usado en este equipo fue Rgi.' + (localNext - 1)
      + '. Vas a empezar en Rgi.' + rgiInput.value + ' y repetirías números ya emitidos. ¿Continuar de todos modos?')) return null;
  const first = test ? 1 : Number(rgiInput.value);
  if (usesRgi && (!Number.isSafeInteger(first) || first < 1 || !Number.isSafeInteger(first + participants.length - 1)))
    throw new Error('El registro Rgi inicial debe ser un entero positivo válido.');
  const summary = {mode:test?'Prueba':'Producción',people:participants,template:templateNames[template],course,place,date:dateText,hours,rgi:usesRgi ? 'Rgi.'+first+' a Rgi.'+(first+participants.length-1)+(test?' (simulados)':'') : ''};
  if (!await EyfExperience.confirm(summary)) { EyfExperience.stage('review','Emisión cancelada. Puedes revisar los datos antes de volver a emitir.');setStatus('Emisión cancelada antes de crear registros.'); return null; }
  const records = participants.map(([name,id],index)=>({n:name,d:bridgeMaskDocument(id),c:course,h:hours,l:place,f:dateText,i:instructor,...(usesRgi?{r:'Rgi.'+(first+index)}:{})}));
  if(test){
    if(typeof CertBridge.prepareTest!=='function')throw new Error('Actualiza el generador para preparar pruebas sin publicar.');
    const batch=await CertBridge.prepareTest(records);
    if(!batch || batch.test!==true)throw new Error('No se pudo preparar una emisión de prueba segura.');
    EyfExperience.stage('render','Creando '+participants.length+' certificados de PRUEBA SIN VALIDEZ…');
    return batch;
  }
  const batch = await CertBridge.prepare(records);
  const published = await CertBridge.publish(batch);
  EyfExperience.stage('render','Creando '+participants.length+' certificados con sus códigos únicos…');
  return published;
}

// Rebuild the presentation as a standard compressed ZIP before saving it.
// This also checks the XML and CRCs of the actual bytes delivered to Office.
async function bridgeNormalizePptx(blob) {
  if(typeof JSZip!=='function'||typeof DOMParser!=='function')
    throw new Error('Actualiza el generador para exportar PowerPoint.');
  try {
    const source=await JSZip.loadAsync(await blob.arrayBuffer(),{checkCRC32:true});
    for(const path of ['[Content_Types].xml','_rels/.rels','ppt/presentation.xml','ppt/_rels/presentation.xml.rels'])
      if(!source.file(path))throw new Error('Parte ausente');
    const output=new JSZip();
    for(const [path,entry] of Object.entries(source.files)){
      if(entry.dir)continue;
      const bytes=await entry.async('uint8array');
      if(/\.(?:xml|rels)$/i.test(path)){
        const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
        const doc=new DOMParser().parseFromString(text,'application/xml');
        if(doc.getElementsByTagName('parsererror').length)throw new Error('XML incompleto');
      }
      output.file(path,bytes,{createFolders:false});
    }
    return await output.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:6},
      mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
  } catch {
    throw new Error('No se pudo preparar un PowerPoint válido. No se descargó el archivo.');
  }
}

async function bridgeFinishEmission(batch, blob, name) {
  if(typeof name==='string'&&/\.pptx$/i.test(name))blob=await bridgeNormalizePptx(blob);
  if(batch && batch.test===true){
    const filename='PRUEBA_NO_VALIDA_'+String(name||'Certificados.pptx').replace(/^PRUEBA_NO_VALIDA_/, '');
    EyfExperience.stage('done','PRUEBA SIN VALIDEZ: archivo local preparado. No se publicó ningún lote ni se consumieron números Rgi.');
    downloadCertificate(blob,filename);return;
  }
  if (!window.EyfLibrary || !window.EyfVaultCrypto) throw new Error('No se puede guardar la copia protegida en línea. No se descargaron certificados.');
  EyfExperience.stage('cloud','Cifrando y guardando una copia de tus archivos en la biblioteca…');
  await EyfLibrary.archive(batch,blob,name,{template:currentTemplate});
  EyfExperience.stage('publish','Esperando la validación y la publicación de los registros…');
  await CertBridge.waitForPublication(batch);
  if (EyfLibrary.markPublished) await EyfLibrary.markPublished(batch.lote);
  const values=Object.values(batch.registros).map(r=>/^Rgi\.(\d+)$/.exec(r.r||'')).filter(Boolean).map(m=>Number(m[1]));
  if(values.length){const next=Math.max(...values)+1;guardarRgi(currentTemplate==='bavaria'?'bav':'ef',next);bridgeApplyRgiSuggestion(next);}
  EyfExperience.stage('done','Tu archivo ya está en la biblioteca en línea y sus registros están publicados.');
  downloadCertificate(blob,name);
}

function bridgeFitCertificateDate(xml, template) {
  // The inherited 18 pt date can grow into the signature after PowerPoint
  // substitutes the template font. Keep it inside its original text box.
  if (template === 'normal' || template === 'bomberos') {
    xml = xml.replace(/<p:sp\b[\s\S]*?<\/p:sp>/g, shape => {
      if (!shape.includes('Dado en ') || !shape.includes('Registro número Rgi.')) return shape;
      return shape.replace(/(<a:(?:rPr|endParaRPr)\b)([^>]*?)(\/?)>/g, (_, open, attrs, end) =>
        open + attrs.replace(/\s+sz="[^"]*"/g, '') + ' sz="1400"' + end + '>')
        .replace(/<a:spAutoFit\s*\/>/g, '<a:normAutofit/>');
    });
  }
  return xml;
}

function bridgeFitCertificateText(xml, template) {
  if(!['normal','bavaria','bomberos'].includes(template))return xml;
  xml=bridgeFitCertificateDate(xml,template);
  return xml.replace(/<p:sp\b[\s\S]*?<\/p:sp>/g,shape=>{
    if(!shape.includes('<p:txBody>'))return shape;
    // Unlike spAutoFit, normAutofit keeps long names, courses and instructor
    // captions inside the template's box rather than growing over other fields.
    // Bavaria's original date box only accommodates one line; reserve the
    // existing free space before the signatures for its date and optional Rgi.
    if(template==='bavaria'&&shape.includes('Dado en '))
      shape=shape.replace(/(<a:ext\b[^>]*\bcy=")(\d+)(")/,(_,start,height,end)=>start+Math.max(Number(height),609600)+end);
    return bridgeFitTextShape(shape.replace(/<a:spAutoFit\s*\/>/g,'<a:normAutofit/>'));
  });
}

function bridgeFitTextShape(shape) {
  const extent=/<a:ext\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(shape);
  const body=/<a:bodyPr\b([^>]*)>/.exec(shape);
  if(!extent||!body)return shape;
  const attribute=(text,key,fallback)=>{const match=new RegExp('\\b'+key+'="([^"]*)"').exec(text);return match?match[1]:fallback;};
  const width=Number(extent[1])/12700-(Number(attribute(body[1],'lIns',91440))+Number(attribute(body[1],'rIns',91440)))/12700;
  const height=Number(extent[2])/12700-(Number(attribute(body[1],'tIns',45720))+Number(attribute(body[1],'bIns',45720)))/12700;
  if(width<=0||height<=0)return shape;
  const unescape=text=>text.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
  const textOf=paragraph=>Array.from(paragraph.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g),match=>unescape(match[1])).join('');
  // Empty trailing paragraphs otherwise retain a full inherited line height.
  shape=shape.replace(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g,paragraph=>textOf(paragraph).trim()?paragraph:'');
  const paragraphs=Array.from(shape.matchAll(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g),match=>Array.from(match[0].matchAll(/<a:r>([\s\S]*?)<\/a:r>/g),run=>{
    const props=/<a:rPr\b([^>]*)/.exec(run[1])?.[1]||'';
    const family=/<a:latin\b[^>]*\btypeface="([^"]+)"/.exec(run[1])?.[1]||'Arial';
    return {text:textOf(run[1]),size:Number(attribute(props,'sz',1800))/100,bold:attribute(props,'b','0')==='1',italic:attribute(props,'i','0')==='1',family:/Atma|^\+/.test(family)?'Arial':family};
  })).filter(runs=>runs.some(run=>run.text.trim()));
  if(!paragraphs.length)return shape;
  const context=typeof document.createElement==='function'?document.createElement('canvas').getContext('2d'):null;
  const measure=(text,run,size)=>{
    // A browser may substitute the decorative name font even when Office has
    // it installed. Leave a conservative width for uppercase Algerian names.
    const conservative=/Algerian/i.test(run.family)?text.length*size*.7:0;
    if(!context)return Math.max(text.length*size*.65,conservative);
    context.font=(run.italic?'italic ':'')+(run.bold?'bold ':'')+size+'px "'+run.family.replace(/["\\]/g,'')+'", Arial';
    return Math.max(context.measureText(text).width*1.03,conservative);
  };
  const singleLine=shape.includes('typeface="Algerian"');
  const fits=scale=>{
    let totalHeight=0;
    for(const runs of paragraphs){
      let used=0,lineSize=0;
      for(const run of runs){
        const size=run.size*scale;
        for(const token of run.text.split(/(\s+)/u).filter(Boolean)){
          const length=measure(token,run,size);
          if(length>width)return false;
          if(used+length>width&&used){if(singleLine)return false;totalHeight+=lineSize*1.2;used=0;lineSize=0;}
          if(!used&&!token.trim())continue;
          used+=length;lineSize=Math.max(lineSize,size);
        }
      }
      totalHeight+=lineSize*1.2;
    }
    return totalHeight<=height;
  };
  let scale=1;
  for(let attempt=0;attempt<36&&!fits(scale);attempt++)scale*=.96;
  if(!fits(scale))throw new Error('El texto no cabe en esta plantilla. Acorta el nombre, curso, ciudad o instructor antes de emitir.');
  if(paragraphs.some(runs=>runs.some(run=>run.text.trim()&&run.size*scale<8)))
    throw new Error('El texto es demasiado largo para conservar una lectura clara. Acorta el nombre, curso, ciudad o instructor antes de emitir.');
  // PowerPoint's headless export does not recalculate normAutofit. Persist the
  // fitted run sizes as well, so opening/exporting gives the same bounded text.
  if(scale<.999){
    const scaled=attrs=>Math.max(100,Math.floor(Number(attribute(attrs,'sz',1800))*scale/10)*10);
    shape=shape.replace(/(<a:(?:rPr|defRPr|endParaRPr)\b)([^>]*?)(\/?)>/g,(_,start,attrs,end)=>start+attrs.replace(/\s+sz="[^"]*"/g,'')+' sz="'+scaled(attrs)+'"'+end+'>');
    shape=shape.replace(/<a:r>(?!\s*<a:rPr\b)/g,'<a:r><a:rPr sz="'+scaled('')+'"/>');
  }
  return shape;
}

function bridgeDecoratePptxSlide(zip, xml, rels, slideNumber, certificate, template) {
  if (!certificate || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(certificate.code)
      || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(certificate.qrDataUrl))
    throw new Error('El QR del certificado no es válido.');
  xml = bridgeFitCertificateText(xml, template);
  const emu = points => Math.round(points * 12700);
  const top = template === 'bomberos' ? 237 : 247;
  const test = certificate.isTest === true;
  const size = test ? 70 : 84, left = 641 + (84 - size) / 2, coverLeft = 638, coverWidth = 91, coverHeight = 100;
  let shapeId = Math.max(1, ...Array.from(xml.matchAll(/<p:cNvPr\b[^>]*\bid="(\d+)"/g), m => Number(m[1]))) + 1;
  const relationship = 'rId' + (Math.max(1, ...Array.from(rels.matchAll(/\bId="rId(\d+)"/g), m => Number(m[1]))) + 1);
  const media = 'verificacion-' + slideNumber + '.png';
  zip.file('ppt/media/' + media, b64ToUint8(certificate.qrDataUrl.split(',')[1]));
  if (!rels.includes('</Relationships>') || !xml.includes('</p:spTree>'))
    throw new Error('La estructura de la plantilla PPTX no es compatible.');
  rels = rels.replace('</Relationships>', '<Relationship Id="' + relationship
    + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + media + '"/></Relationships>');
  const transform = (x, y, w, h) => '<a:xfrm><a:off x="' + emu(x) + '" y="' + emu(y)
    + '"/><a:ext cx="' + emu(w) + '" cy="' + emu(h) + '"/></a:xfrm>';
  const rect = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
  const white = '<p:sp><p:nvSpPr><p:cNvPr id="' + shapeId++ + '" name="Fondo de verificación"/>'
    + '<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>' + transform(coverLeft, top, coverWidth, coverHeight)
    + rect + '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>';
  const picture = '<p:pic><p:nvPicPr><p:cNvPr id="' + shapeId++ + '" name="QR de verificación"/>'
    + '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>'
    + '<p:blipFill><a:blip r:embed="' + relationship + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
    + '<p:spPr>' + transform(left, top, size, size) + rect + '</p:spPr></p:pic>';
  const code = '<p:sp><p:nvSpPr><p:cNvPr id="' + shapeId++ + '" name="Código de verificación"/>'
    + '<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>' + transform(left - 3, top + size, size + 6, 12)
    + rect + '<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/>'
    + '<a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="es-CO" sz="1000" b="1">'
    + '<a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>'
    + certificate.code + '</a:t></a:r><a:endParaRPr lang="es-CO" sz="1000"/></a:p></p:txBody></p:sp>';
  const stamp = !test ? '' : '<p:sp><p:nvSpPr><p:cNvPr id="' + shapeId++ + '" name="Marca de prueba"/>'
    + '<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>' + transform(coverLeft, top + 84, coverWidth, 12)
    + rect + '<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/>'
    + '<a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="es-CO" sz="700" b="1"><a:solidFill><a:srgbClr val="B42318"/></a:solidFill>'
    + '<a:latin typeface="Arial"/></a:rPr><a:t>PRUEBA SIN VALIDEZ</a:t></a:r><a:endParaRPr lang="es-CO" sz="700"/></a:p></p:txBody></p:sp>';
  xml = xml.replace('</p:spTree>', white + picture + code + stamp + '</p:spTree>');
  return {xml, rels};
}

function bridgeAddBolivarPptx(slide, certificate) {
  const test = certificate.isTest === true, size = test ? 60 : 76;
  slide.addShape('rect', {x: 639 / 72, y: 285 / 72, w: 84 / 72, h: 97 / 72,
    line: {color: 'FFFFFF', transparency: 100}, fill: {color: 'FFFFFF'}});
  slide.addImage({data: certificate.qrDataUrl, x: (643 + (76 - size) / 2) / 72, y: 289 / 72, w: size / 72, h: size / 72});
  slide.addText(certificate.code, {x: 640 / 72, y: (test ? 351 : 365) / 72, w: 82 / 72, h: 12 / 72,
    fontFace: 'Arial', fontSize: 10, bold: true, color: '000000', align: 'center', margin: 0, breakLine: false});
  if(test)slide.addText('PRUEBA SIN VALIDEZ',{x:640/72,y:367/72,w:82/72,h:11/72,fontFace:'Arial',fontSize:6.5,bold:true,color:'B42318',align:'center',margin:0,breakLine:false});
}

async function bridgeAddBolivarPdf(page, document, font, certificate) {
  const {rgb} = PDFLib;
  const test = certificate.isTest === true, size = test ? 60 : 76;
  const image = await document.embedPng(certificate.qrDataUrl);
  page.drawRectangle({x: 639, y: BOLIVAR_HEIGHT - 285 - 97, width: 84, height: 97, color: rgb(1, 1, 1)});
  page.drawImage(image, {x: 643 + (76 - size) / 2, y: BOLIVAR_HEIGHT - 289 - size, width: size, height: size});
  const width = font.widthOfTextAtSize(certificate.code, 10);
  page.drawText(certificate.code, {x: 681 - width / 2, y: BOLIVAR_HEIGHT - (test ? 361 : 375),
    font, size: 10, color: rgb(0, 0, 0)});
  if(test){const text='PRUEBA SIN VALIDEZ',fontSize=6.5;page.drawText(text,{x:681-font.widthOfTextAtSize(text,fontSize)/2,y:BOLIVAR_HEIGHT-377,font,size:fontSize,color:rgb(.7,.14,.09)});}
}

document.addEventListener('certbridge:rgi', event => {
  if (!generating) bridgeApplyRgiSuggestion(event.detail.nextRgi);
});
document.addEventListener('eyf:emission-mode', event => {
  if(typeof generating!=='undefined' && generating)return;
  if(event.detail.test)bridgeApplyRgiSuggestion(1);
  else if(window.CertBridge && typeof CertBridge.suggestNextRgi==='function')void CertBridge.suggestNextRgi().then(bridgeApplyRgiSuggestion).catch(()=>{});
});
// The build injects these declarations before the original application's script.
// Mount after parsing so all original form bindings exist when the user interacts.
document.addEventListener('DOMContentLoaded', () => {
  CertBridge.mount();
  // Reads public lot numbers on opening; publication still checks them again.
  if(bridgeIsTestMode())bridgeApplyRgiSuggestion(1);
  else if(typeof CertBridge.suggestNextRgi==='function')void CertBridge.suggestNextRgi().catch(() => {});
}, {once: true});
