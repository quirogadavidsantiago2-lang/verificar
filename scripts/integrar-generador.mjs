#!/usr/bin/env node
/** Build a private local generator from the user's HTML and public bridge sources.
 * Never supplies templates, signatures, API credentials or an encryption password.
 * Usage: node scripts/integrar-generador.mjs ORIGINAL.html SALIDA.html
 */
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {dirname, resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const [input, output] = process.argv.slice(2);
if (!input || !output || process.argv.length !== 4) {
  console.error('Uso: node scripts/integrar-generador.mjs ORIGINAL.html SALIDA.html');
  process.exit(1);
}
if (resolve(input) === resolve(output)) throw new Error('La salida debe ser una copia nueva del generador.');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let source = (await readFile(input, 'utf8')).replace(/\r\n/g, '\n');
if (source.includes('data-certbridge-build')) throw new Error('Este archivo ya contiene el puente. Usa el original.');
const replace = (before, after, expected = 1) => {
  const count = source.split(before).length - 1;
  if (count !== expected) throw new Error('El generador no coincide con la versión compatible: ancla ' + JSON.stringify(before.slice(0, 85)) + ' (' + count + ' coincidencias). No se escribió la salida.');
  source = source.split(before).join(after);
};

// Require instructor metadata for every template. Bolívar needs a name, not a signature.
replace("document.querySelector('[data-goto=\"4\"]').hidden = isBolivar;", "document.querySelector('[data-goto=\"4\"]').hidden = false;");
replace("sumInstructor.closest('.summary-item').hidden = isBolivar;", "sumInstructor.closest('.summary-item').hidden = false;");
replace("currentTemplate === 'bolivar' || instructorNombreInput.value.trim().length > 0", "instructorNombreInput.value.trim().length > 0");
replace("goToStep(currentStep === 5 && currentTemplate === 'bolivar' ? 3 : currentStep - 1)", "goToStep(currentStep - 1)");
replace("goToStep(currentStep === 3 && currentTemplate === 'bolivar' ? 5 : currentStep + 1)", "goToStep(currentStep + 1)");
replace("return currentTemplate !== 'bolivar' || (", "return (");

// Printed previews and artifacts expose only the final three document digits.
replace("'</td><td>' + escapeHtml(cedula) + '</td></tr>';", "'</td><td>' + escapeHtml(bridgeMaskDocument(cedula)) + '</td></tr>';");
replace('cedula = r[1];', 'cedula = bridgeMaskDocument(r[1]);');
replace('const participants = rows.map(([name, id]) => [nombresMayusculas.checked ? name.toUpperCase() : name, id]);',
  'const participants = rows.map(([name, id]) => [nombresMayusculas.checked ? name.toUpperCase() : name, bridgeMaskDocument(id)]);\n'
    + '    const bridgeBatch = await bridgeBeginEmission(participants);\n'
    + '    if(!bridgeBatch) return;');

// Public code cannot bypass the branch/PR/merge/Pages publication gate.
replace("setStatus('Generando certificados…');", "setStatus('Preparando publicación y certificados…');\n  const bridgeWrap = document.querySelector('.wrap');\n  const bridgeWasInert = bridgeWrap.inert;\n  bridgeWrap.inert = true;");
replace('const bytes = await generateBolivar(participants, format);',
  'const bytes = await generateBolivar(participants, format, bridgeBatch.codes);');
replace("downloadCertificate(output, tmplPrefix + (safeCurso || 'curso') + '.' + format);",
  "await bridgeFinishEmission(bridgeBatch, output, tmplPrefix + (safeCurso || 'curso') + '.' + format);");
replace("downloadCertificate(new Blob([bytes], {type: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'}), 'Certificados_Bolivar_' + (label || 'curso') + '.' + format);",
  "await bridgeFinishEmission(bridgeBatch, new Blob([bytes], {type: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'}), 'Certificados_Bolivar_' + (label || 'curso') + '.' + format);");
replace('  }finally{\n    generating = false;\n    checkReady();',
  '  }finally{\n    bridgeWrap.inert = bridgeWasInert;\n    generating = false;\n    checkReady();');
replace('    console.error(err);', "    if(window.EyfExperience)EyfExperience.stage('error',err.message);\n    // Deliberately avoid logging publication errors or credentials.");

// Keep the local duplicate warning, now checked globally across both local series
// by bridgeBeginEmission BEFORE any repository mutation.
const warningStart = "    if(usaRgi && rgiPrevio && regInicio < rgiPrevio && !confirm(";
const warningOffset = source.indexOf(warningStart);
if (warningOffset < 0 || source.indexOf(warningStart, warningOffset + 1) >= 0)
  throw new Error('No se encontró una única comprobación local de Rgi.');
const warningEnd = source.indexOf('\n    }', warningOffset);
if (warningEnd < 0) throw new Error('No se encontró el final de la comprobación local de Rgi.');
source = source.slice(0, warningOffset) + '    // La advertencia local ya se comprobó antes de publicar.\n'
  + source.slice(warningEnd + '\n    }'.length);

// Add a separate, unique QR image and visible code to each E&F slide. The white
// rectangle replaces the old institutional QR area; logos and signatures stay intact.
replace('      zip.file(slidePath, xml);',
  '      const bridgeSlide = bridgeDecoratePptxSlide(zip, xml, baseRelsXml, slideNum, bridgeBatch.codes[i], currentTemplate);\n'
    + '      xml = bridgeSlide.xml;\n      zip.file(relsPath, bridgeSlide.rels);\n'
    + '      zip.file(slidePath, xml);');
replace('        zip.file(relsPath, baseRelsXml);', '        zip.file(relsPath, bridgeSlide.rels);');

// Bolívar is rendered locally in both export formats, with the same approved geometry.
// Leave a clear gap before the QR's white background, including long course titles.
replace('const BOLIVAR_CAPTION = {width: 484,', 'const BOLIVAR_CAPTION = {width: 430,');
replace('async function generateBolivar(participants, format){', 'async function generateBolivar(participants, format, bridgeCodes){');
replace('for(const fields of pages){', 'for(const [bridgeIndex, fields] of pages.entries()){', 2);
replace('    }\n    return deck.write({outputType: \'arraybuffer\'});',
  '      bridgeAddBolivarPptx(slide, bridgeCodes[bridgeIndex]);\n    }\n    return deck.write({outputType: \'arraybuffer\'});');
replace('  }\n  return result.save();', '    await bridgeAddBolivarPdf(page, result, regular, bridgeCodes[bridgeIndex]);\n  }\n  return result.save();');

const assets = ['vendor/qrcode-generator.js', 'generador/puente.js', 'generador/integracion.js', 'generador/diseno.js', 'generador/biblioteca.js', 'generador/experiencia.js'];
const blocks = [];
const qrLicense = await readFile(join(root, 'vendor/LICENSE-qrcode-generator.txt'), 'utf8');
for (const asset of assets) {
  const text = (asset.startsWith('vendor/') ? '/*!\n' + qrLicense.replace(/\*\//g, '* /') + '\n*/\n' : '')
    + await readFile(join(root, asset), 'utf8');
  blocks.push('<script data-certbridge-build="' + asset + '">\n' + text.replace(/<\/script/gi, '<\\/script') + '\n</script>');
}
replace('<script>\nconst NORMAL_TEMPLATE_B64 = ', blocks.join('\n') + '\n<script>\nconst NORMAL_TEMPLATE_B64 = ');
const theme = await readFile(join(root,'assets/portal.css'),'utf8');
replace('\n</head>\n', '\n<style data-eyf-theme>\n'+theme+'\n</style>\n</head>\n');
await mkdir(dirname(resolve(output)), {recursive: true});
await writeFile(output, source, {encoding: 'utf8', flag: 'wx'});
console.log('Generador local creado. No contiene credenciales y no se publicó. Mantén este HTML privado y cífralo antes de subirlo.');
