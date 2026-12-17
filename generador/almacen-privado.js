/* Biblioteca cifrada en un repositorio privado. Nunca escribe archivos en el repositorio público. */
(function(global){
  'use strict';
  const ID=/^[A-Z0-9]{4}$/,SHA=/^[a-f0-9]{40}$/i,BRANCH=/^(?:certificados\/lote|biblioteca\/eliminar)-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const installed=new WeakMap();
  const stable=x=>Array.isArray(x)?'['+x.map(stable).join(',')+']':object(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}':JSON.stringify(x);
  const paths=lote=>['biblioteca/entradas/'+lote+'.eyf','biblioteca/archivos/'+lote+'.eyf'];
  const batchOf=x=>x.batch||{lote:x.lote,creado:x.creado,registros:x.registros};
  const signature=x=>stable({batch:batchOf(x),publicPayload:x.publicPayload||null,publicIndex:x.publicIndex||null,verificationUrls:x.verificationUrls||null});
  function checkBatch(value){
    const batch=batchOf(value);
    if(!object(batch)||!ID.test(batch.lote||'')||batch.lote!==value.lote||typeof batch.creado!=='string'||!object(batch.registros)||!Object.keys(batch.registros).length||Object.entries(batch.registros).some(([id,r])=>!ID.test(id)||!object(r)||typeof r.d!=='string'||!/^\*{3}\d{1,3}$/.test(r.d)))throw Error('El lote no contiene registros protegidos válidos.');
    if(value.publicPayload&&(!object(value.publicPayload)||value.publicPayload.v!==2||value.publicPayload.lote!==batch.lote))throw Error('La publicación protegida no coincide con el lote.');
    return batch;
  }
  function envelope(value,metadata=false){
    if(!object(value)||value.v!==1||value.alg!=='AES-GCM'||Object.keys(value).length!==5||Object.keys(value).some(k=>!['v','alg','salt','iv','data'].includes(k)))throw Error('La biblioteca privada solo admite sobres cifrados.');
    const decode=(text,size,max)=>{
      if(typeof text!=='string'||!text||text.length>Math.ceil(max/3)*4||text.length%4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text))throw Error('Sobre cifrado incompatible.');
      const bytes=global.atob(text).length;if(size!==null&&bytes!==size||bytes>max)throw Error('Tamaño de sobre cifrado incompatible.');return bytes;
    };
    decode(value.salt,16,16);decode(value.iv,12,12);if(decode(value.data,null,8*1024*1024+16)<16)throw Error('Archivo cifrado incompleto.');
    const text=JSON.stringify(value);if(text.length>(metadata?512*1024:12*1024*1024))throw Error('El archivo supera el tamaño admitido por la biblioteca privada.');return text;
  }
  async function install(original,options={}){
    const {owner,repo}=options;
    if(!original||!object(original.CONFIG)||typeof original.waitForPublication!=='function'||typeof original.resumeArchived!=='function'||typeof original.listLibrary!=='function'||![owner,repo,original.CONFIG.owner,original.CONFIG.repo].every(x=>typeof x==='string'&&/^[A-Za-z0-9_.-]+$/.test(x)))throw Error('No se pudo configurar el almacenamiento privado.');
    if(owner.toLowerCase()===original.CONFIG.owner.toLowerCase()&&repo.toLowerCase()===original.CONFIG.repo.toLowerCase())throw Error('La biblioteca privada debe usar un repositorio distinto del verificador.');
    if(original.PRIVATE_CONFIG){const known=installed.get(original);if(!known||original.PRIVATE_CONFIG.owner!==owner||original.PRIVATE_CONFIG.repo!==repo)throw Error('Ya hay otra biblioteca privada conectada.');await known();global.CertBridge=original;return original;}
    const storage=options.storage||global.sessionStorage,fetcher=options.fetch||global.fetch.bind(global),tokenKey=original.TOKEN_KEY||'verificar.githubToken';
    const privateRoot='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo),publicRoot='https://api.github.com/repos/'+encodeURIComponent(original.CONFIG.owner)+'/'+encodeURIComponent(original.CONFIG.repo);
    const states=new WeakMap(),active=new Set();
    const requestTimeoutMs=options.requestTimeoutMs===undefined?30000:options.requestTimeoutMs;
    function token(){let value;try{value=storage.getItem(tokenKey)||'';}catch{throw Error('No se puede abrir sessionStorage. Usa una ventana normal.');}if(!value)throw Error('Conecta GitHub para abrir la biblioteca privada.');return value;}
    async function api(root,path,{method='GET',body,allow404=false}={},expected){
      const saved=token();if(expected&&saved!==expected)throw Error('La conexión cambió. Vuelve a conectar GitHub.');
      const controller=new AbortController();let timer;
      const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();const e=Error('La biblioteca no respondió a tiempo. Vuelve a intentarlo para recuperar la emisión.');e.code='NETWORK_TIMEOUT';reject(e);},requestTimeoutMs);});
      try{return await Promise.race([(async()=>{let response;try{response=await fetcher(root+path,{method,headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+saved,...(body===undefined?{}:{'Content-Type':'application/json'})},cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,...(body===undefined?{}:{body:JSON.stringify(body)})});}catch{throw Error('No se pudo conectar con la biblioteca privada. No se usará almacenamiento público.');}
      if(allow404&&response.status===404)return null;
      if(!response.ok){const error=Error(response.status===401||response.status===403?'GitHub rechazó el acceso a la biblioteca privada. Revisa el token y sus permisos.':'GitHub no pudo completar la operación de biblioteca privada (HTTP '+response.status+').');error.status=response.status;throw error;}
      if(response.status===204)return null;
      try{return await response.json();}catch{throw Error('GitHub devolvió una respuesta privada ilegible.');}
      })(),deadline]);}finally{clearTimeout(timer);controller.abort();}
    }
    async function ensurePrivate(write=false,expected){
      const session=expected||token(),info=await api(privateRoot,'',{},session);
      if(!info||info.private!==true)throw Error('Se bloqueó la biblioteca: el repositorio de almacenamiento no es privado.');
      if(write&&(!info.permissions||info.permissions.push!==true))throw Error('El token no tiene permiso para guardar en la biblioteca privada.');
      return session;
    }
    function decode(content){try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(global.atob(content.replace(/\s/g,'')),c=>c.charCodeAt(0)));}catch{throw Error('No se pudo leer un archivo de la biblioteca privada.');}}
    async function tree(branch='main',allow404=false,session){
      if(branch!=='main'&&!BRANCH.test(branch))throw Error('Rama privada no válida.');
      const ref=await api(privateRoot,'/git/ref/heads/'+encodeURIComponent(branch),{allow404},session);if(!ref)return null;
      if(!ref.object||!SHA.test(ref.object.sha||''))throw Error('Referencia privada no válida.');
      const commit=await api(privateRoot,'/git/commits/'+ref.object.sha,{},session);
      if(!commit.tree||!SHA.test(commit.tree.sha||''))throw Error('Árbol privado no válido.');
      const value=await api(privateRoot,'/git/trees/'+commit.tree.sha+'?recursive=1',{},session);
      if(value.truncated||!Array.isArray(value.tree))throw Error('La lista privada está incompleta. No se guardarán archivos.');
      return {sha:ref.object.sha,treeSha:commit.tree.sha,files:value.tree};
    }
    async function publicPayload(value,branch='main',session){
      const batch=checkBatch(value);if(branch!=='main'&&(!BRANCH.test(branch)||!branch.startsWith('certificados/lote-'+batch.lote+'-')))throw Error('La rama pública no corresponde al lote.');
      const expected=value.publicPayload||batch,suffix=value.publicPayload?'.v2.json':'.json';
      const file=await api(publicRoot,'/contents/data/'+batch.lote+suffix+'?ref='+encodeURIComponent(branch),{},session);
      let actual;try{if(file.encoding!=='base64')throw Error();actual=JSON.parse(decode(file.content));}catch{throw Error('No se pudo comprobar el lote público.');}
      if(stable(actual)!==stable(expected))throw Error('El lote público no coincide con la ficha privada.');return file.sha;
    }
    function pair(snapshot,lote,expected){
      const selected=snapshot.files.filter(f=>paths(lote).includes(f.path));if(!selected.length)return null;
      if(selected.length!==2||selected.some(f=>f.type!=='blob'||f.mode!=='100644'||!SHA.test(f.sha||''))||expected&&selected.some(f=>expected[f.path]!==f.sha))throw Error('La copia privada cambió o está incompleta. No se sobrescribirá.');
      return Object.fromEntries(selected.map(f=>[f.path,f.sha]));
    }
    async function blob(sha,session){
      if(!SHA.test(sha||''))throw Error('Referencia privada de archivo no válida.');
      const file=await api(privateRoot,'/git/blobs/'+sha,{},session);let value;try{if(file.encoding!=='base64')throw Error();value=JSON.parse(decode(file.content));}catch{throw Error('El archivo privado no se puede leer.');}envelope(value);return value;
    }
    function exact(before,after,changes){
      const leaves=files=>files.filter(f=>f.type!=='tree').map(f=>({path:f.path,type:f.type,mode:f.mode,sha:f.sha})).sort((a,b)=>a.path.localeCompare(b.path));
      const expected=before.files.filter(f=>!Object.hasOwn(changes,f.path));for(const [path,sha]of Object.entries(changes))if(sha!==null)expected.push({path,mode:'100644',type:'blob',sha});
      if(stable(leaves(expected))!==stable(leaves(after.files)))throw Error('La revisión privada contiene cambios ajenos a esta emisión.');
    }
    function randomID(){const bytes=global.crypto.getRandomValues(new Uint8Array(16));let id='';for(const b of bytes){if(b<252)id+='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b%36];if(id.length===4)return id;}return randomID();}
    async function samePair(shas,texts,session){
      const keys=Object.keys(shas),ordered=[keys.find(path=>path.startsWith('biblioteca/entradas/')),keys.find(path=>path.startsWith('biblioteca/archivos/'))];
      const values=[];for(const path of ordered)values.push(await blob(shas[path],session));
      return values.every((value,index)=>stable(value)===stable(JSON.parse(texts[index])));
    }
    async function mutate(value,{texts=null,metadataSha,onProgress}={}){
      const batch=checkBatch(value),lote=batch.lote,selectedPaths=paths(lote),expectedSignature=signature(value),session=await ensurePrivate(true);
      if(signature(value)!==expectedSignature)throw Error('El lote cambió mientras se comprobaba la biblioteca privada.');
      if(active.has(lote))throw Error('Ya hay una operación en curso para este lote.');active.add(lote);
      try{
        await publicPayload(value,texts?value.branch:'main',session);
        let expected=null,branch=texts?value.branch:'biblioteca/eliminar-'+lote+'-'+randomID(),uploaded=null;
        if(!BRANCH.test(branch)||texts&&!branch.startsWith('certificados/lote-'+lote+'-'))throw Error('La rama privada no corresponde al lote.');
        for(let attempt=0;attempt<3;attempt++){
          if(signature(value)!==expectedSignature)throw Error('El lote cambió durante el guardado privado.');
          await ensurePrivate(true,session);const main=await tree('main',false,session),found=pair(main,lote,texts?null:expected);
          if(texts&&found){if(!await samePair(found,texts,session))throw Error('Ya existe otra copia privada de este lote. No se sobrescribirá.');return {lote,shas:found};}
          if(!texts){
            if(!found)return {lote,removed:true,alreadyRemoved:true};
            if(!SHA.test(metadataSha||'')||found[selectedPaths[0]]!==metadataSha)throw Error('La ficha privada cambió. Actualiza la biblioteca antes de eliminar.');
            expected=expected||found;
          }
          const previous=await tree(branch,true,session);
          if(texts&&previous){const old=pair(previous,lote);if(old){if(!await samePair(old,texts,session))throw Error('La rama contiene otra copia privada. No se sobrescribirá.');uploaded=old;}}
          if(texts){
            const occupied=main.files.filter(f=>f.path.startsWith('biblioteca/')).reduce((sum,f)=>sum+(f.size||0),0);
            if(occupied+texts[0].length+texts[1].length>450*1024*1024)throw Error('La biblioteca privada alcanzó su capacidad.');
          }
          if(texts&&!uploaded){
            uploaded={};for(let i=0;i<2;i++){const saved=await api(privateRoot,'/git/blobs',{method:'POST',body:{content:texts[i],encoding:'utf-8'}},session);if(!SHA.test(saved.sha||''))throw Error('No se confirmó el archivo cifrado privado.');uploaded[selectedPaths[i]]=saved.sha;}
          }
          const changes=Object.fromEntries(selectedPaths.map(path=>[path,texts?uploaded[path]:null]));
          if(typeof onProgress==='function')onProgress(texts?'Guardando archivos cifrados en la biblioteca privada…':'Preparando la eliminación de la copia privada…');
          const createdTree=await api(privateRoot,'/git/trees',{method:'POST',body:{base_tree:main.treeSha,tree:selectedPaths.map(path=>({path,mode:'100644',type:'blob',sha:changes[path]}))}},session);
          if(!SHA.test(createdTree.sha||''))throw Error('No se confirmó el árbol privado.');
          const created=await api(privateRoot,'/git/commits',{method:'POST',body:{message:(texts?'Guardar':'Eliminar')+' biblioteca cifrada '+lote,tree:createdTree.sha,parents:[...new Set([...(previous?[previous.sha]:[]),main.sha])]}},session);
          if(!SHA.test(created.sha||''))throw Error('No se confirmó la revisión privada.');
          try{await api(privateRoot,previous?'/git/refs/heads/'+encodeURIComponent(branch):'/git/refs',{method:previous?'PATCH':'POST',body:previous?{sha:created.sha,force:false}:{ref:'refs/heads/'+branch,sha:created.sha}},session);}catch(error){if(error.status===409||error.status===422)continue;throw error;}
          const saved=await tree(branch,false,session);if(saved.sha!==created.sha)throw Error('La rama privada cambió antes de confirmarse.');exact(main,saved,changes);
          const latest=await tree('main',false,session);if(latest.sha!==main.sha)continue;
          if(signature(value)!==expectedSignature)throw Error('El lote cambió antes de confirmar el guardado privado.');
          await ensurePrivate(true,session);if(!texts)await publicPayload(value,'main',session);
          try{await api(privateRoot,'/git/refs/heads/main',{method:'PATCH',body:{sha:created.sha,force:false}},session);}catch(error){if(error.status===409||error.status===422)continue;throw error;}
          const confirmed=pair(await tree('main',false,session),lote,texts?uploaded:undefined);
          if(texts&&!confirmed||!texts&&confirmed)throw Error('GitHub no confirmó la operación en la biblioteca privada.');
          if(!texts)await publicPayload(value,'main',session);
          return texts?{lote,shas:confirmed}:{lote,removed:true};
        }
        throw Error('Otra actualización de la biblioteca terminó primero. Vuelve a intentar; no se sobrescribieron archivos.');
      }finally{active.delete(lote);}
    }
    async function stageArchive(batch,metadataEnvelope,artifactEnvelope){
      const texts=[envelope(metadataEnvelope,true),envelope(artifactEnvelope)],expected=signature(batch);
      const result=await mutate(batch,{texts});states.set(batch,{signature:expected,shas:result.shas});
      return {metadataPath:paths(batch.lote)[0],filePath:paths(batch.lote)[1],fileSha:result.shas[paths(batch.lote)[1]]};
    }
    async function verify(batch,state,signal){
      if(signal&&signal.aborted)throw Error('Espera cancelada.');
      if(!state||state.signature!==signature(batch))throw Error('Falta confirmar la copia privada de este lote.');
      const session=await ensurePrivate();if(!pair(await tree('main',false,session),batch.lote,state.shas))throw Error('La copia privada no está guardada. No se entregaron certificados.');
      if(signal&&signal.aborted)throw Error('Espera cancelada.');
    }
    async function waitForPublication(batch,options={}){const state=states.get(batch);await verify(batch,state,options.signal);const result=await original.waitForPublication(batch,options);await verify(batch,state,options.signal);return result;}
    async function resumeArchived(meta,branch=null,draft=null,options={}){
      const checkAbort=()=>{if(options.signal&&options.signal.aborted)throw Error('Recuperación cancelada.');};checkAbort();
      checkBatch(meta);const session=await ensurePrivate();let current=pair(await tree('main',false,session),meta.lote);
      if(!current&&branch){
        if((await published()).includes(meta.lote))throw Error('La copia privada de este lote publicado ya no está disponible. No se restaurará automáticamente.');
        const pending=pair(await tree(branch,false,session),meta.lote);let source=draft;
        if(!source&&pending)source={metadataEnvelope:await blob(pending[paths(meta.lote)[0]],session),artifactEnvelope:await blob(pending[paths(meta.lote)[1]],session)};
        checkAbort();
        if(source){const batch={...batchOf(meta),branch,...(meta.publicPayload?{publicPayload:meta.publicPayload}:{}),...(meta.publicIndex?{publicIndex:meta.publicIndex}:{}),...(meta.verificationUrls?{verificationUrls:meta.verificationUrls}:{})};await stageArchive(batch,source.metadataEnvelope,source.artifactEnvelope);current=pair(await tree('main',false,session),meta.lote);}
      }
      const state={signature:signature(meta),shas:current};if(!current)throw Error('Falta el archivo en la biblioteca privada.');
      await verify(meta,state,options.signal);const result=await original.resumeArchived(meta,branch,null,{...options,privateArchive:true});await verify(meta,state,options.signal);return result;
    }
    async function published(){const index=await original.listLibrary({withPublished:true});if(!index||!Array.isArray(index.publishedLots))throw Error('No se pudo comprobar la publicación de los lotes.');return index.publishedLots.filter(id=>ID.test(id));}
    async function listLibrary({withPublished=false}={}){
      const session=await ensurePrivate(),publishedLots=await published(),allowed=new Set(publishedLots),snapshot=await tree('main',false,session);
      const entries=snapshot.files.filter(f=>/^biblioteca\/entradas\/[A-Z0-9]{4}\.eyf$/.test(f.path)&&allowed.has(f.path.slice(-8,-4))&&f.type==='blob'&&f.mode==='100644').map(f=>({path:f.path,sha:f.sha,size:f.size||0}));return withPublished?{entries,publishedLots}:entries;
    }
    async function listPendingLibrary(){
      const session=await ensurePrivate(),publicLots=new Set(await published()),results=[];
      for(let page=1;page<=10;page++){
        const branches=await api(privateRoot,'/branches?per_page=100&page='+page,{},session);if(!Array.isArray(branches))throw Error('No se pudieron leer las ramas privadas.');
        for(const branch of branches){if(!/^certificados\/lote-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(branch.name||''))continue;const lote=branch.name.split('-')[1];if(publicLots.has(lote))continue;const snapshot=await tree(branch.name,false,session),found=pair(snapshot,lote);if(found)results.push({path:paths(lote)[0],sha:found[paths(lote)[0]],branch:branch.name});}
        if(branches.length<100)return results;
      }throw Error('Hay demasiadas ramas privadas para consultar las emisiones pendientes.');
    }
    async function readLibraryBlob(sha){const session=await ensurePrivate();return blob(sha,session);}
    async function readLibraryFile(path,branch='main'){
      if(!/^biblioteca\/(?:entradas|archivos)\/[A-Z0-9]{4}\.eyf$/.test(path))throw Error('Ruta privada de biblioteca no válida.');
      const session=await ensurePrivate(),snapshot=await tree(branch,false,session),file=snapshot.files.find(f=>f.path===path);
      if(!file||file.type!=='blob'||file.mode!=='100644')throw Error('No se encontró el archivo en la biblioteca privada.');return blob(file.sha,session);
    }
    async function deleteLibrary(meta,{metadataSha,onProgress}={}){
      checkBatch(meta);if(!meta.file||meta.file.path!==paths(meta.lote)[1]||!SHA.test(metadataSha||''))throw Error('Actualiza la biblioteca antes de eliminar este archivo.');return mutate(meta,{metadataSha,onProgress});
    }
    const adapter=Object.freeze({...original,PRIVATE_CONFIG:Object.freeze({owner,repo}),stageArchive,listLibrary,listPendingLibrary,readLibraryBlob,readLibraryFile,deleteLibrary,resumeArchived,waitForPublication});
    // Incluso si falla la comprobación inicial, la biblioteca queda cerrada y nunca vuelve al almacenamiento público.
    installed.set(adapter,ensurePrivate);global.CertBridge=adapter;await ensurePrivate();return adapter;
  }
  global.EyfPrivateStorage=Object.freeze({install});
})(window);
