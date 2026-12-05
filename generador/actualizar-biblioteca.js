/* Upgrade the private decrypted generator in memory. No template bytes live here. */
(function(global){
  'use strict';
  function transform(input){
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
  global.EyfUpgrade=Object.freeze({transform});
})(window);
