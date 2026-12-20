import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context={window:{}};
vm.runInNewContext(readFileSync(new URL('../generador/actualizar-biblioteca.js',import.meta.url),'utf8'),context);
const upgrade=context.window.EyfUpgrade.webPDF;

test('la fecha de Bavaria conserva literalmente los signos del lugar al exportar',()=>{
  const source="xml = xml.replace('Dado en Tunja, a los XX días del mes de XXXXX de 2026.', fechaRgiXml);";
  const result=upgrade(source);
  assert.ok(result.includes("replace('Dado en Tunja, a los XX días del mes de XXXXX de 2026.', () => fechaRgiXml)"));
  assert.equal(upgrade(result),result);
});
const oldBlock="if(format === 'pdf'){\n      if(location.protocol === 'file:') throw new Error('Abre el ejecutable.');\n      const response = await fetch('/exportar-pdf', {method: 'POST', headers: {'X-Generador-Certificados': '1'}, body: blob});\n      if(!response.ok) throw new Error(await response.text());\n      output = await response.blob();\n    }";
test('PDF web migra el manejador privado sin cambiar plantillas, firmas ni participantes',()=>{
  const html='<html><head>\n<script>const library="</head>";</script>\n</head>\n<body><script>const template="SYNTHETIC_PRIVATE_BYTES";'+oldBlock+'</script></body></html>';
  const result=upgrade(html);
  assert.ok(result.includes('const library="</head>";'));assert.ok(result.includes('const template="SYNTHETIC_PRIVATE_BYTES";'));
  assert.ok(result.includes('await EyfPdfEF.convert(blob)'));assert.ok(!result.includes("fetch('/exportar-pdf'"));
  assert.equal((result.match(/data-eyf-pdf-web/g)||[]).length,1);assert.ok(result.includes('src="pdf-ef.js?v=web-1"'));
  assert.equal(upgrade(result),result);
});
test('PDF web no acepta una variante desconocida del endpoint local',()=>{
  assert.throws(()=>upgrade('<html>'+oldBlock.replace('body: blob','body: other')+'</html>'),/versión compatible/);
});
test('PDF web no inyecta dentro del texto de una biblioteca si falta la cabecera real',()=>{
  assert.throws(()=>upgrade('<html><head><script>const fake="</head>";'+oldBlock+'</script></html>'),/cabecera/);
});
test('una carga que ya incluye el exportador integrado conserva sus recursos',()=>{
  const source='<head>\n<script data-certbridge-build="generador/pdf-ef.js">/* synthetic */</script>\n</head>\n<script>'+oldBlock+'</script>';
  const result=upgrade(source);assert.ok(result.includes('await EyfPdfEF.convert(blob)'));assert.ok(!result.includes('data-eyf-pdf-web'));
});
