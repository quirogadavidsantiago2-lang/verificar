import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as rules from '../scripts/reglas-datos.mjs';

const source=readFileSync(new URL('../generador/integracion.js',import.meta.url),'utf8');
const person=["MARÍA O'NEILL",'001.234.567'];
const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function fixture({date={valid:true,day:9,second:null,month:12,year:2026},course='CURSO FICTICIO',hours='8',place='CIUDAD FICTICIA',instructor='INSTRUCTOR FICTICIO',testMode=false}={}){
  const calls={remote:0,confirm:0,prepare:0,publish:0,test:0,summaries:[]};
  const bridge={
    suggestNextRgi:async()=>{calls.remote++;return 1002;},
    prepare:async records=>{calls.prepare++;return {registros:records};},
    prepareTest:async records=>{calls.test++;return {test:true,registros:records};},
    publish:async batch=>{calls.publish++;return batch;},
  };
  const experience={stage(){},manual:()=>false,confirm:async summary=>{calls.confirm++;calls.summaries.push(summary);return true;}};
  const context={
    window:{EyfDataRules:rules,CertBridge:bridge,EyfExperience:experience,EyfLibrary:{},EyfVaultCrypto:{},EyfEmissionMode:{isTest:()=>testMode}},
    document:{addEventListener(){},getElementById:()=>({value:'pptx'})},CertBridge:bridge,EyfExperience:experience,currentTemplate:'normal',incluirRegBavaria:{checked:true},
    regInicioInput:{value:'77'},regInicioBavariaInput:{value:'88'},updateLivePreview(){},leerRgi:()=>0,
    courseDate:()=>date,horasInput:{value:hours},ciudadInput:{value:place},instructorNombreInput:{value:instructor},cursoInput:{value:course},
    monthNames:months,templateNames:{normal:'E&F',bavaria:'Bavaria',bolivar:'Bolívar',bomberos:'Bomberos'},
    fetch:()=>{throw Error('No se permite acceso a ninguna API real en estas pruebas.');},
  };
  Object.assign(context,context.window);context.window=context;
  vm.createContext(context);vm.runInContext(source,context);
  return {context,calls,begin:participants=>context.bridgeBeginEmission(participants)};
}
function untouched(context){return JSON.stringify({course:context.cursoInput.value,hours:context.horasInput.value,place:context.ciudadInput.value,instructor:context.instructorNombreInput.value,first:context.regInicioInput.value,other:context.regInicioBavariaInput.value});}

test('preflight: documento repetido con distinta puntuación se rechaza antes de consultar, confirmar o publicar',async()=>{
  const {context,calls,begin}=fixture(),participants=[person,['OTRA PERSONA','001 234-567']],original=structuredClone(participants),inputs=untouched(context);
  await assert.rejects(begin(participants),error=>{
    assert.match(error.message,/Participante 2.*repetido.*participante 1/);
    assert.ok(!error.message.includes('001.234.567')&&!error.message.includes('001 234-567'));
    return true;
  });
  assert.deepEqual(participants,original);assert.equal(untouched(context),inputs);
  assert.deepEqual(calls,{remote:0,confirm:0,prepare:0,publish:0,test:0,summaries:[]});
});

test('las cuatro plantillas permiten PDF web y E&F falla antes de publicar si no carga su exportador',async()=>{
  for(const template of ['normal','bavaria','bomberos']){
    const {context,calls,begin}=fixture();
    context.currentTemplate=template;context.document.getElementById=()=>({value:'pdf'});
    context.location={origin:'https://grupo-eyf.pages.dev'};
    await assert.rejects(begin([person]),/exportador PDF de E&F.*No se creó ningún lote/);
    assert.equal(calls.remote,0);assert.equal(calls.prepare,0);assert.equal(calls.publish,0);assert.equal(calls.confirm,0);
    context.EyfPdfEF={convert:async()=>new Uint8Array()};await begin([person]);assert.equal(calls.publish,1);
  }
  const {context,calls,begin}=fixture();context.currentTemplate='bolivar';
  context.document.getElementById=()=>({value:'pdf'});context.location={origin:'https://grupo-eyf.pages.dev'};
  await begin([person]);assert.equal(calls.publish,1);
});

test('fecha y Rgi se ajustan a su caja sin mover firmas, QR, documentos ni otras plantillas',()=>{
  const {context}=fixture();
  const other='<p:sp><a:r><a:rPr sz="1800"/><a:t>Documento 001.234.567</a:t></a:r></p:sp>';
  const date='<p:sp><a:xfrm><a:off x="764432" y="5095952"/><a:ext cx="6210795" cy="646331"/></a:xfrm><a:bodyPr><a:spAutoFit/></a:bodyPr><a:r><a:rPr sz="1800"/><a:t>Dado en CIUDAD FICTICIA, a los 9 y 10 días del mes de diciembre de 2026.</a:t></a:r><a:r><a:rPr lang="es-CO"/><a:t>Registro número Rgi.1002</a:t></a:r><a:endParaRPr sz="1800"/></p:sp>';
  const xml='<p:spTree>'+other+date+'<p:pic>firma y QR intactos</p:pic></p:spTree>';
  for(const template of ['normal','bomberos']){
    const result=context.bridgeFitCertificateDate(xml,template);
    assert.ok(result.includes(other));assert.ok(result.includes('<p:pic>firma y QR intactos</p:pic>'));
    assert.ok(result.includes('<a:off x="764432" y="5095952"/>'));assert.ok(result.includes('<a:ext cx="6210795" cy="646331"/>'));
    assert.ok(result.includes('<a:normAutofit/>'));assert.equal((result.match(/sz="1400"/g)||[]).length,3);
    assert.equal(context.bridgeFitCertificateDate(result,template),result);
  }
  for(const template of ['bavaria','bolivar'])assert.equal(context.bridgeFitCertificateDate(xml,template),xml);
});

test('nombres, cursos e instructor largos no hacen crecer las cajas sobre campos vecinos',()=>{
  const {context}=fixture();
  const text='<p:sp><p:spPr><a:xfrm><a:off x="100" y="200"/><a:ext cx="500" cy="646331"/></a:xfrm></p:spPr><p:txBody><a:bodyPr><a:spAutoFit/></a:bodyPr><a:p><a:r><a:t>NOMBRE LARGO / Cédula 0001234010</a:t></a:r></a:p></p:txBody></p:sp>';
  const date='<p:sp><p:spPr><a:xfrm><a:off x="832434" y="5071024"/><a:ext cx="6210795" cy="307777"/></a:xfrm></p:spPr><p:txBody><a:bodyPr><a:spAutoFit/></a:bodyPr><a:p><a:r><a:t>Dado en CIUDAD FICTICIA</a:t></a:r></a:p></p:txBody></p:sp>';
  const picture='<p:pic><p:spPr>FIRMA INTACTA</p:spPr></p:pic>',xml='<p:spTree>'+text+date+picture+'</p:spTree>';
  for(const template of ['normal','bavaria','bomberos']){
    const result=context.bridgeFitCertificateText(xml,template);
    assert.ok(!result.includes('<a:spAutoFit/>'));assert.equal((result.match(/<a:normAutofit\/>/g)||[]).length,2);
    assert.ok(result.includes('Cédula 0001234010'));assert.ok(result.includes(picture));
    assert.ok(result.includes('<a:off x="100" y="200"/>'));assert.ok(result.includes('cx="500" cy="646331"'));
    assert.ok(result.includes('cx="6210795" cy="'+(template==='bavaria'?'609600':'307777')+'"'));
    assert.equal(context.bridgeFitCertificateText(result,template),result);
  }
  assert.equal(context.bridgeFitCertificateText(xml,'bolivar'),xml);
});

test('el ajuste persiste el tamaño de fuente sin truncar nombres largos ni conservar párrafos vacíos',()=>{
  const {context}=fixture(),name='ALEJANDRA MARÍA FERNANDA RODRÍGUEZ CASTELLANOS';
  const shape='<p:sp><p:spPr><a:xfrm><a:off x="696427" y="3431258"/><a:ext cx="6350000" cy="461665"/></a:xfrm></p:spPr><p:txBody><a:bodyPr><a:spAutoFit/></a:bodyPr><a:p><a:r><a:rPr sz="2400"><a:latin typeface="Algerian"/></a:rPr><a:t>'+name+'</a:t></a:r></a:p><a:p><a:r><a:t> </a:t></a:r></a:p></p:txBody></p:sp>';
  const fitted=context.bridgeFitCertificateText(shape,'normal');
  assert.ok(fitted.includes(name));assert.ok(fitted.includes('typeface="Algerian"'));
  assert.equal((fitted.match(/<a:p>/g)||[]).length,1);
  const size=Number(/<a:rPr\b[^>]*\bsz="(\d+)"/.exec(fitted)[1]);assert.ok(size<2400&&size>=800);
  assert.ok(fitted.includes('cx="6350000" cy="461665"'));assert.equal(context.bridgeFitCertificateText(fitted,'normal'),fitted);
});

test('un texto excesivo se rechaza en vez de producir letras ilegibles',()=>{
  const {context}=fixture();
  const shape='<p:sp><p:spPr><a:xfrm><a:off x="696427" y="3431258"/><a:ext cx="6350000" cy="461665"/></a:xfrm></p:spPr><p:txBody><a:bodyPr><a:spAutoFit/></a:bodyPr><a:p><a:r><a:rPr sz="2400"><a:latin typeface="Algerian"/></a:rPr><a:t>'+('NOMBRE '.repeat(15)).trim()+'</a:t></a:r></a:p></p:txBody></p:sp>';
  assert.throws(()=>context.bridgeFitCertificateText(shape,'normal'),/demasiado largo|no cabe/);
});

test('preflight: archivos vacíos, filas incompletas y nombres inválidos señalan el participante sin consumir Rgi',async()=>{
  for(const [participants,expected] of [
    [[],/Participantes.*al menos una/],
    [[person,[]],/Participante 2.*nombre/],
    [[person,['OTRA PERSONA','']],/Participante 2.*documento/],
    [[person,['   ','002345678']],/Participante 2.*nombre/],
    [[person,['ANA\tPÉREZ','002345678']],/Participante 2.*nombre/],
  ]){
    const {context,calls,begin}=fixture(),original=structuredClone(participants),inputs=untouched(context);
    await assert.rejects(begin(participants),expected);
    assert.equal(untouched(context),inputs);assert.deepEqual(participants,original);
    assert.deepEqual(calls,{remote:0,confirm:0,prepare:0,publish:0,test:0,summaries:[]});
  }
});

test('preflight: fechas incompletas, iguales o invertidas no llegan a la confirmación ni a GitHub',async()=>{
  for(const date of [
    {valid:false,day:0,second:null,month:0,year:0},
    {valid:true,day:9,second:2,month:12,year:2026},
    {valid:true,day:9,second:9,month:12,year:2026},
    {valid:true,day:31,second:null,month:4,year:2026},
  ]){
    const {context,calls,begin}=fixture({date}),inputs=untouched(context);
    await assert.rejects(begin([person]),/Fecha:/);
    assert.equal(untouched(context),inputs);
    assert.deepEqual(calls,{remote:0,confirm:0,prepare:0,publish:0,test:0,summaries:[]});
  }
});

test('preflight: indica el campo incorrecto en curso, duración, ciudad e instructor sin consultas remotas',async()=>{
  for(const [options,expected] of [
    [{course:''},/Curso:/],[{hours:'1e3'},/Horas:/],[{hours:'0'},/Horas:/],[{hours:'Infinity'},/Horas:/],
    [{place:''},/Ciudad:/],[{instructor:''},/Instructor:/],
  ]){
    const {calls,begin}=fixture(options);await assert.rejects(begin([person]),expected);
    assert.deepEqual(calls,{remote:0,confirm:0,prepare:0,publish:0,test:0,summaries:[]});
  }
});

test('preflight: nombres con apóstrofos y documentos con ceros iniciales llegan intactos al certificado y enmascarados al lote',async()=>{
  const {calls,begin}=fixture({hours:'1,5',date:{valid:true,day:9,second:10,month:12,year:2026}});
  const participants=[person,['JOSÉ D’ANGELO','0001234568']],original=structuredClone(participants),batch=await begin(participants);
  assert.equal(calls.remote,1);assert.equal(calls.confirm,1);assert.equal(calls.prepare,1);assert.equal(calls.publish,1);
  assert.deepEqual(participants,original);assert.deepEqual(calls.summaries[0].people,original);
  assert.deepEqual(Array.from(batch.registros,row=>({n:row.n,d:row.d,r:row.r})),[
    {n:"MARÍA O'NEILL",d:'***567',r:'Rgi.1002'},{n:'JOSÉ D’ANGELO',d:'***568',r:'Rgi.1003'},
  ]);
  for(const row of batch.registros){assert.equal(row.f,'9 y 10 de diciembre de 2026');assert.equal(row.h,'1,5');assert.deepEqual(rules.validarRegistroNuevo(row),[]);}
});

test('preflight: acepta nombres con puntuación habitual sin modificarlos',async()=>{
  const {calls,begin}=fixture();
  const participants=[["ANA, O'NEILL; JR. & CÍA.",'0001234568'],['JOSÉ “PEPE” PÉREZ','0001234569']];
  const batch=await begin(participants);
  assert.deepEqual(calls.summaries[0].people,participants);
  assert.deepEqual(Array.from(batch.registros,row=>row.n),participants.map(([name])=>name));
  for(const row of batch.registros)assert.deepEqual(rules.validarRegistroNuevo(row),[]);
});

test('preflight: una prueba aplica los mismos controles sin consultar ni publicar en producción',async()=>{
  const {calls,begin}=fixture({testMode:true});
  await assert.rejects(begin([person,person]),/repetido/);
  assert.equal(calls.test,0);assert.equal(calls.remote,0);assert.equal(calls.confirm,0);
  const batch=await begin([person]);assert.equal(batch.test,true);assert.equal(calls.test,1);assert.equal(calls.confirm,1);
  assert.equal(calls.remote,0);assert.equal(calls.prepare,0);assert.equal(calls.publish,0);
});

test('reglas compartidas: nombres con puntuación se aceptan y controles se rechazan',()=>{
  const row={d:'***123',c:'CURSO',h:'8',l:'CIUDAD',f:'9 de diciembre de 2026',i:'INSTRUCTOR'};
  for(const n of ["O'NEILL PÉREZ",'D’ANGELO PÉREZ','JOSÉ ÁNGEL PEÑA',"'O'NEILL'",'‘D’ANGELO’',"O''NEILL",'D’’ANGELO','ANA & PÉREZ','ANA “PÉREZ”','ANA  PÉREZ','ANA, PÉREZ; JR.'])assert.deepEqual(rules.validarRegistroNuevo({...row,n}),[]);
  for(const n of ['','  ','ANA\nPÉREZ','ANA\u200bPÉREZ'])assert.ok(rules.validarRegistroNuevo({...row,n}).length,n);
});

test('reglas compartidas: el segundo día debe ser posterior y ambos deben existir en el calendario',()=>{
  for(const value of ['9 y 10 de diciembre de 2026','28 y 29 de febrero de 2024'])assert.equal(rules.fechaCursoValida(value),true,value);
  for(const value of ['9 y 2 de diciembre de 2026','9 y 9 de diciembre de 2026','28 y 29 de febrero de 2025'])assert.equal(rules.fechaCursoValida(value),false,value);
});
