/* Acceso autenticado al cifrado privado. Nunca guarda la clave ni incorpora el token a una URL. */
(function(global){
  'use strict';
  const form=document.getElementById('private-form'),tokenInput=document.getElementById('private-token'),password=document.getElementById('private-password'),button=document.getElementById('private-open'),status=document.getElementById('private-status');
  const original=global.CertBridge,owner=original.CONFIG.owner,repo=original.CONFIG.privateRepo,apiRoot='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo);
  const tokenKey=original.TOKEN_KEY,connection=global.EyfConnection,connectionFields=document.getElementById('private-connection'),savedNotice=document.getElementById('private-saved'),change=document.getElementById('private-change');
  let unlockTicket=0,unlockController=null,opening=false,ready=false,connectionMode='none',sessionToken='',localAvailable=!!connection;
  function closeAccess(){delete global.EyfVaultCrypto;global.CertBridge=original;}
  function showConnection(mode){
    connectionMode=mode;const configuring=mode==='configure';
    connectionFields.hidden=!configuring;savedNotice.hidden=configuring;change.hidden=configuring;
    tokenInput.required=configuring;tokenInput.disabled=!configuring;tokenInput.value='';
    change.textContent=mode==='none'?'Configurar conexión una sola vez':'Cambiar conexión';
    change.setAttribute('aria-expanded',String(configuring));
    savedNotice.textContent=mode==='saved'?'Conexión guardada en este equipo. Entra con tu clave habitual.':mode==='session'?'Tu conexión actual se conservará automáticamente al entrar. Solo escribe tu clave.':'Este equipo aún no tiene conexión. Configúrala una sola vez; después entrarás solo con tu clave.';
  }
  try{sessionToken=sessionStorage.getItem(tokenKey)||'';}catch{}
  change.onclick=()=>{if(opening)return;showConnection('configure');tokenInput.focus();status.textContent='Usa tu mismo token, incluido uno sin vencimiento. La conexión se guardará automáticamente al entrar.';};
  document.getElementById('private-clear').onclick=async()=>{unlockTicket++;if(unlockController)unlockController.abort();try{sessionStorage.removeItem(tokenKey);}catch{}sessionToken='';password.value='';closeAccess();showConnection('none');status.textContent='Token retirado de esta sesión.';try{if(connection)await connection.clear();localAvailable=!!connection;status.textContent='Token retirado de esta sesión. Conexión olvidada en este equipo.';}catch{status.textContent='Token retirado de esta sesión. No se pudo borrar la conexión guardada; revisa el almacenamiento de este navegador.';}};
  const initialTicket=unlockTicket;
  Promise.resolve().then(()=>connection?connection.exists():false).then(saved=>{if(initialTicket===unlockTicket)showConnection(saved?'saved':sessionToken?'session':'none');}).catch(()=>{localAvailable=false;showConnection(sessionToken?'session':'none');status.textContent='Permite el almacenamiento de este sitio en tu navegador para conservar la conexión.';}).finally(()=>{ready=true;button.disabled=opening;change.disabled=opening;});
  function decode(value){if(typeof value!=='string'||value.length>20*1024*1024)throw Error('La copia cifrada es demasiado grande.');return Uint8Array.from(atob(value.replace(/\s/g,'')),c=>c.charCodeAt(0));}
  form.onsubmit=async event=>{
    event.preventDefault();if(opening||!ready)return;
    if(connectionMode==='none'){showConnection('configure');tokenInput.focus();status.textContent='Conecta este equipo una sola vez con tu mismo token. La clave que escribiste se conserva.';return;}
    opening=true;
    const ticket=++unlockTicket,controller=new AbortController();unlockController=controller;
    const current=()=>ticket===unlockTicket&&!controller.signal.aborted;
    const checkCurrent=()=>{if(!current())throw new DOMException('Acceso cancelado.','AbortError');};
    button.disabled=true;change.disabled=true;status.textContent='Comprobando el acceso al repositorio privado…';
    const mode=connectionMode;
    let token=mode==='session'?sessionToken:tokenInput.value.trim(),passphrase=password.value;
    try{
      if(!localAvailable)throw Error('Permite el almacenamiento de este sitio para guardar la conexión automáticamente y vuelve a abrir esta página.');
      if(mode==='saved'){status.textContent='Abriendo tu conexión guardada…';token=await connection.unlock(passphrase,{signal:controller.signal});checkCurrent();}
      if(!/^github_pat_[A-Za-z0-9_]+$/.test(token))throw Error('Conecta un fine-grained token con acceso a verificar y verificar-privado.');
      const get=async path=>{checkCurrent();const response=await fetch(apiRoot+path,{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'},cache:'no-store',redirect:'error',signal:controller.signal});checkCurrent();if(!response.ok)throw Error('GitHub no autorizó el acceso privado. Revisa que el token incluya ambos repositorios y Contents: Read and write.');const value=await response.json();checkCurrent();return value;};
      const info=await get('');if(info.private!==true||info.owner.login!==owner||info.name!==repo)throw Error('El almacenamiento debe ser privado. No se abrirá una copia pública.');
      const ref=await get('/git/ref/heads/main'),commit=await get('/git/commits/'+ref.object.sha),tree=await get('/git/trees/'+commit.tree.sha+'?recursive=1');
      if(tree.truncated||!Array.isArray(tree.tree))throw Error('No se pudo comprobar la copia privada completa.');
      const file=tree.tree.find(f=>f.path==='generador/carga.eyf'&&f.type==='blob'&&f.mode==='100644');if(!file)throw Error('La migración del generador aún no está publicada en el repositorio privado.');
      const blob=await get('/git/blobs/'+file.sha);if(blob.encoding!=='base64')throw Error('La copia privada está incompleta.');
      const envelope=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(blob.content)));
      if(envelope.v!==1||envelope.alg!=='AES-GCM'||envelope.kdf!=='PBKDF2-SHA256'||envelope.iterations!==600000)throw Error('La copia privada no usa el formato esperado.');
      const bytes=decode(envelope.payload);if(bytes.length<44)throw Error('La copia privada está dañada.');
      status.textContent='Abriendo el generador en este navegador…';
      const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
      checkCurrent();
      const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes.slice(0,16),iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      checkCurrent();
      let compressed;try{compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(16,28)},key,bytes.slice(28));}catch{throw Error('La clave no abre el generador. Comprueba la clave habitual.');}
      checkCurrent();
      let html=(await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).replace(/\r\n/g,'\n');
      checkCurrent();await global.EyfCrypto.install(base,bytes.slice(0,16),{currentKey:key});checkCurrent();password.value='';
      const publicClient=original.create({config:{privacyVersion:2}});publicClient.setToken(token);
      await global.EyfPrivateStorage.install(publicClient,{owner,repo});checkCurrent();
      // La implementación vigente se carga desde archivos públicos auditables, sin incluir plantillas.
      html=html.replace(/<script data-certbridge-build="generador\/puente\.js">[\s\S]*?<\/script>/,'');
      html=global.EyfUpgrade.transform(html);
      // Descarta también los enlaces de versiones antiguas: sus URLs pueden seguir en caché.
      const modules='puente|integracion|biblioteca|experiencia|diseno|registros-v2|reglas-datos|almacen-privado|modo-emision|cripto-biblioteca|actualizar-biblioteca|acceso-privado|conexion-local|pdf-ef';
      html=html.replace(new RegExp('<script\\b[^>]*\\bsrc=["\'](?:\\./)?(?:'+modules+')\\.js(?:\\?[^"\']*)?["\'][^>]*>\\s*<\\/script>','gi'),'');
      // Una copia ya integrada tampoco puede reinstalar un cliente público ni una integración antigua.
      html=html.replace(/<script data-certbridge-build="generador\/(?:puente|integracion|biblioteca|experiencia|diseno|registros-v2|reglas-datos|almacen-privado|modo-emision|pdf-ef)\.js">[\s\S]*?<\/script>/g,'');
      if(!html.includes('\n</head>\n')||!html.includes('\n</body>\n</html>'))throw Error('Esta versión del generador requiere actualizar su estructura antes de abrirse.');
      html=html.replace('\n</head>\n','<script src="pdf-ef.js?v=web-1"><\/script><script src="integracion.js?v=rapidez-1"><\/script><script src="biblioteca.js?v=confirmacion-1"><\/script><script src="experiencia.js?v=rapidez-1"><\/script><link rel="stylesheet" href="../assets/portal.css?v=rapidez-1">\n</head>\n');
      html=html.replace('\n</body>\n</html>','<script src="modo-emision.js?v=rapidez-1"><\/script><script src="diseno.js?v=rapidez-1"><\/script>\n</body>\n</html>');
      checkCurrent();
      // Una conexión ya abierta sigue cifrada: evita volver a derivar y escribir la misma credencial en cada visita.
      if(mode!=='saved'){status.textContent='Guardando tu conexión cifrada en este equipo…';await connection.remember(token,passphrase,{signal:controller.signal});checkCurrent();}
      passphrase='';
      checkCurrent();document.open();document.write(html);document.close();
    }catch(error){password.value='';closeAccess();if(current())status.textContent=error.message||'No se pudo abrir el generador privado.';else{try{sessionStorage.removeItem(tokenKey);}catch{}}}
    finally{passphrase='';token='';opening=false;if(unlockController===controller)unlockController=null;button.disabled=false;change.disabled=false;}
  };
})(window);
