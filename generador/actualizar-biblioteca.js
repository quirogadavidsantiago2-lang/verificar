/* Upgrade the private decrypted generator in memory. No template bytes live here. */
(function(global){
  'use strict';
  function webPDF(input){
    input=input.replace(/\r\n/g,'\n');
    // Preserve literal city text when replacing the date in a Bavaria slide.
    input=input.replaceAll("xml = xml.replace('Dado en Tunja, a los XX días del mes de XXXXX de 2026.', fechaRgiXml);",
      "xml = xml.replace('Dado en Tunja, a los XX días del mes de XXXXX de 2026.', () => fechaRgiXml);");
    const original=/if\(format === 'pdf'\)\{\s*if\(location\.protocol === 'file:'\) throw new Error\('[^']*'\);\s*const response = await fetch\('\/exportar-pdf', \{method: 'POST', headers: \{'X-Generador-Certificados': '1'\}, body: blob\}\);\s*if\(!response\.ok\) throw new Error\(await response\.text\(\)\);\s*output = await response\.blob\(\);\s*\}/g;
    let count=0;
    input=input.replace(original,()=>{count++;return "if(format === 'pdf'){\n      output = new Blob([await EyfPdfEF.convert(blob)], {type:'application/pdf'});\n    }";});
    if(count>1||input.includes("fetch('/exportar-pdf'"))throw new Error('Actualiza el generador: su exportador PDF no coincide con la versión compatible.');
    if((count||input.includes('await EyfPdfEF.convert(blob)'))&&!input.includes('data-eyf-pdf-web')&&!input.includes('data-certbridge-build="generador/pdf-ef.js"')){
      if(!input.includes('\n</head>\n'))throw new Error('No se encontró la cabecera del generador para cargar el PDF web.');
      input=input.replace('\n</head>\n','\n<script data-eyf-pdf-web src="pdf-ef.js?v=web-1"></script>\n</head>\n');
    }
    return input;
  }
  function transform(input){
    input=webPDF(input);
    input=input.replaceAll('cedula = bridgeMaskDocument(r[1]);','cedula = r[1];').replaceAll('name, bridgeMaskDocument(id)]);','name, id]);').replaceAll('escapeHtml(bridgeMaskDocument(cedula))','escapeHtml(cedula)');
    if(input.includes('data-eyf-library-upgrade'))return input;
    if(input.includes('data-certbridge-build="generador/biblioteca.js"')&&input.includes('async function bridgeFinishEmission('))return input;
    let html=input;
    function replace(before,after,expected=1){
      if(html.split(before).length-1!==expected)throw new Error('Esta versión del generador no es compatible con la biblioteca.');
      html=html.split(before).join(after);
    }
    const helper=/<script data-certbridge-build="generador\/integracion\.js">[\s\S]*?<\/script>/;
    if(!helper.test(html))throw new Error('No se encontró el integrador del generador.');
    const files=['integracion.js','biblioteca.js','experiencia.js'];
    html=html.replace(helper,files.map(name=>'<script data-eyf-library-upgrade src="'+name+'?v=biblioteca-1"></script>').join('\n'));
    replace('      await CertBridge.waitForPublication(bridgeBatch);\n      downloadCertificate(new Blob([bytes], {type: format === \'pdf\' ? \'application/pdf\' : \'application/vnd.openxmlformats-officedocument.presentationml.presentation\'}), \'Certificados_Bolivar_\' + (label || \'curso\') + \'.\' + format);',
      '      await bridgeFinishEmission(bridgeBatch, new Blob([bytes], {type: format === \'pdf\' ? \'application/pdf\' : \'application/vnd.openxmlformats-officedocument.presentationml.presentation\'}), \'Certificados_Bolivar_\' + (label || \'curso\') + \'.\' + format);');
    replace("    await CertBridge.waitForPublication(bridgeBatch);\n    downloadCertificate(output, tmplPrefix + (safeCurso || 'curso') + '.' + format);",
      "    await bridgeFinishEmission(bridgeBatch, output, tmplPrefix + (safeCurso || 'curso') + '.' + format);");
    replace("    // Deliberately avoid logging publication errors or credentials.","    if(window.EyfExperience)EyfExperience.stage('error',err.message);\n    // Deliberately avoid logging publication errors or credentials.");
    html=html.replace('cedula = bridgeMaskDocument(r[1]);','cedula = r[1];').replace('name, bridgeMaskDocument(id)]);','name, id]);');
    return html;
  }
  global.EyfUpgrade=Object.freeze({transform,webPDF});
})(window);
