import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validarAnulados,motivoPublicoSeguro} from '../scripts/reglas-datos.mjs';
const annul=motivo=>({version:1,anulados:{'DEMO-AAAA':{fecha:'2026-12-10T00:00:00Z',motivo}}});
test('motivos públicos administrativos no requieren datos personales',()=>{
 for(const reason of ['Error administrativo','Certificado reemplazado','Emitido por error','Corrección autorizada','Revisión de 2026']){assert.equal(motivoPublicoSeguro(reason),true);assert.deepEqual(validarAnulados(annul(reason)),[]);}
});
test('motivos rechazan documentos, teléfonos, correos, enlaces y prefijos de credenciales',()=>{
 for(const reason of ['Documento 123456','Teléfono 300 123 4567','Documento 1.234.567','Documento １２３４５６','Escribir a soporte@example.invalid','Escribir a josé@example.invalid','Ver https://example.invalid/','Ver www.example.invalid','Token github_pat_FIXTUREONLY','Token GHP_FIXTUREONLY']){
  assert.equal(motivoPublicoSeguro(reason),false,reason);assert.ok(validarAnulados(annul(reason)).length,reason);
 }
});
test('se conserva el formato y los controles previos de anulaciones',()=>{
 assert.ok(validarAnulados(annul('')).length);assert.ok(validarAnulados(annul('Motivo\nprivado')).length);assert.ok(validarAnulados(annul('Error administrativo'),()=>false).length);
 assert.deepEqual(Object.keys(annul('Error administrativo').anulados['DEMO-AAAA']),['fecha','motivo']);
});
