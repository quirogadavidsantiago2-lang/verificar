/* Puente local generador → verificador. No contiene plantillas, firmas ni credenciales. */
(function (global) {
  'use strict';
  // La sede gratuita usa su propio verificador. La sede anterior conserva sus enlaces.
  const FREE_SITE = 'https://grupo-eyf.pages.dev';
  const CONFIG = Object.freeze({
    baseURL: global.location && global.location.origin === FREE_SITE ? FREE_SITE + '/' : 'https://quirogadavidsantiago2-lang.github.io/verificar/',
    owner: 'quirogadavidsantiago2-lang', repo: 'verificar', branch: 'main', publicationMode: 'automatic', privacyVersion: 1,
    privateRepo: 'verificar-privado', reservedLots: ['0WGM','5QQ0','755J','F6KF','JHZJ','NBWI','TEST']
  });
  const TOKEN_KEY = 'verificar.githubToken';
  const ID = /^[A-Z0-9]{4}$/;
  const FIELDS = ['n', 'd', 'c', 'h', 'l', 'f', 'i'];
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  function create(options = {}) {
    const config = Object.freeze({ ...CONFIG, ...(options.config || {}) });
    if (!/^[A-Za-z0-9_.-]+$/.test(config.owner) || !/^[A-Za-z0-9_.-]+$/.test(config.repo)) throw new Error('Repositorio no válido.');
    if (config.branch !== 'main') throw new Error('La rama de publicación debe ser main.');
    const base = new URL(config.baseURL);
    if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname))) throw new Error('La URL del verificador debe usar HTTPS.');
    if (base.username || base.password || base.search || base.hash || !base.pathname.endsWith('/')) throw new Error('La URL base debe terminar en / y no llevar credenciales, consulta ni fragmento.');
    const fetcher = options.fetch || global.fetch.bind(global);
    const storage = options.storage || global.sessionStorage;
    const doc = options.document || global.document;
    const rng = options.randomBytes || ((a) => global.crypto.getRandomValues(a));
    const now = options.now || (() => new Date());
    const pollMs = options.pollMs === undefined ? 15000 : options.pollMs;
    const pollAttempts = options.pollAttempts === undefined ? Number.POSITIVE_INFINITY : options.pollAttempts;
    const requestTimeoutMs = options.requestTimeoutMs === undefined ? 30000 : options.requestTimeoutMs;
    const states = new WeakMap();
    const dataBlobs = new Map();
    const apiRoot = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
    let panel, progress, statusNode, tokenInput, compareLink, checkButton, cancelButton, activeWait;

    function status(message, kind = 'info') {
      if (statusNode) { statusNode.textContent = message; statusNode.dataset.kind = kind; }
      if(doc)doc.dispatchEvent(new global.CustomEvent('certbridge:status',{detail:{message,kind}}));
    }
    function token() {
      try { return storage.getItem(TOKEN_KEY) || ''; }
      catch (_) { throw new Error('No se puede usar sessionStorage. Abre el generador en una ventana normal.'); }
    }
    function setToken(value) {
      const clean = String(value || '').trim();
      if (clean && !/^github_pat_[A-Za-z0-9_]+$/.test(clean)) throw new Error('Usa un fine-grained token de GitHub para este repositorio.');
      try { clean ? storage.setItem(TOKEN_KEY, clean) : storage.removeItem(TOKEN_KEY); }
      catch (_) { throw new Error('No se pudo guardar el token en sessionStorage.'); }
      if (tokenInput) tokenInput.value = clean;
    }
    function cancel() { if (activeWait) activeWait.finish(new Error('Publicación pendiente cancelada. No se descargaron certificados.')); }
    function checkPublicationNow(){if(checkButton&&!checkButton.disabled)checkButton.click();}
    function clearToken() { cancel(); setToken(''); status('Token eliminado de esta sesión.'); if(global.EyfConnection)global.EyfConnection.clear().then(()=>status('Conexión olvidada en este equipo.')).catch(()=>status('Token eliminado de esta sesión. No se pudo olvidar la conexión guardada en este equipo.','error')); }
    function errorHTTP(code) {
      const e = new Error(code === 401 || code === 403
        ? `GitHub rechazó el acceso (HTTP ${code}). Comprueba el vencimiento y Contents: Read and write para este repositorio.`
        : `GitHub no pudo completar la operación (HTTP ${code}). No se entregaron certificados.`);
      e.status = code; return e;
    }
    async function boundedRequest(url, init, read) {
      const controller=new AbortController(),parent=activeWait&&activeWait.controller.signal;
      let timer; const abort=()=>controller.abort();
      const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();const e=new Error('La conexión tardó demasiado. Puedes recuperar la emisión desde Biblioteca.');e.code='NETWORK_TIMEOUT';reject(e);},requestTimeoutMs);});
      const cancelled=new Promise((_,reject)=>{const stop=()=>{controller.abort();reject(new DOMException('Operación cancelada.','AbortError'));};if(parent){parent.addEventListener('abort',stop,{once:true});abort.stop=stop;if(parent.aborted)stop();}});
      try{return await Promise.race([(async()=>read(await fetcher(url,{...init,signal:controller.signal})))(),deadline,cancelled]);}
      finally{clearTimeout(timer);if(parent)parent.removeEventListener('abort',abort.stop);controller.abort();}
    }
    async function api(path, { method = 'GET', body, allow404 = false, publicRead = false } = {}) {
      const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      const saved = publicRead ? '' : token();
      if (saved) headers.Authorization = `Bearer ${saved}`;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      return boundedRequest(apiRoot + path, { method, headers, redirect: 'error', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) },async response=>{
      if (allow404 && response.status === 404) return null;
      if (!response.ok) {
        const e=errorHTTP(response.status),get=name=>response.headers&&response.headers.get(name),retry=get('Retry-After'),reset=get('X-RateLimit-Reset');
        if(response.status===429||response.status===403&&(retry!==null&&retry!==undefined||get('X-RateLimit-Remaining')==='0')){e.code='RATE_LIMIT';e.retryAfterMs=Math.max(1000,Number(reset)*1000-Date.now()||0);if(retry!==null&&retry!==undefined)e.retryAfterMs=Math.max(0,Number.isFinite(Number(retry))?Number(retry)*1000:Date.parse(retry)-Date.now()||1000);}
        throw e;
      }
      if (response.status === 204) return null;
      try { return await response.json(); }
      catch (_) { throw new Error('GitHub devolvió una respuesta que no se puede leer.'); }
      });
    }
    function encode(text) {
      const bytes = new TextEncoder().encode(text); let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return global.btoa(binary);
    }
    function decode(content) {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(global.atob(content.replace(/\s/g, '')), (c) => c.charCodeAt(0))); }
      catch (_) { throw new Error('Un lote del repositorio no se puede leer como UTF-8.'); }
    }
    function parse(content) { try { return JSON.parse(content.replace(/^\uFEFF/, '')); } catch (_) { throw new Error('Un lote del repositorio no es JSON válido.'); } }
    function object(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
    function rgiKey(value, legacy = false) {
      const match = (legacy ? /^rgi[\s.:-]*(\d+)$/i : /^rgi\.(\d+)$/i).exec(String(value).trim());
      if (!match) throw new Error('El registro Rgi debe tener el formato Rgi.1001.');
      return BigInt(match[1]).toString();
    }
    function record(raw, legacyRgi = false) {
      if (!object(raw)) throw new Error('Cada persona debe tener un registro válido.');
      const clean = {};
      for (const key of FIELDS) {
        if (key === 'h' && (typeof raw[key] === 'number' || typeof raw[key] === 'string')) clean[key] = String(raw[key]).trim();
        else if (typeof raw[key] === 'string') clean[key] = raw[key].trim();
        else throw new Error('Faltan datos obligatorios del certificado.');
        if (!clean[key]) throw new Error('Completa todos los datos obligatorios del certificado.');
      }
      if (!/^\*{3}\d{1,3}$/.test(clean.d)) throw new Error('El documento debe estar enmascarado: *** y solo los últimos tres dígitos.');
      if ('r' in raw) clean.r = 'Rgi.' + rgiKey(raw.r, legacyRgi);
      return clean;
    }
    function payload(batch) { return batch.publicPayload || { lote: batch.lote, creado: batch.creado, registros: batch.registros }; }
    const dataPath=batch=>'data/'+batch.lote+(batch.publicPayload?'.v2':'')+'.json';
    const dataFiles=batch=>[dataPath(batch),...(batch.publicPayload?['data/'+batch.lote+'.indice.json']:[])];
    const v2Signature=batch=>stable({index:batch.publicIndex||null,urls:batch.verificationUrls||null});
    const usedLots=snap=>new Set([...snap.lots.keys(),...(config.reservedLots||[])]);
    async function sealBatch(batch){
      if(config.privacyVersion!==2)return;
      if(!global.EyfRecordsV2)throw new Error('Falta el cifrado de registros. Actualiza el generador.');
      const sealed=await global.EyfRecordsV2.seal({lote:batch.lote,creado:batch.creado,registros:batch.registros},base.href);
      batch.publicPayload=sealed.payload;batch.publicIndex=sealed.index;batch.verificationUrls=sealed.urls;
      for(const item of batch.codes){item.url=sealed.urls[item.registro];item.qrDataUrl=qrPNG(item.url);}
    }
    function stable(x) {
      if (Array.isArray(x)) return '[' + x.map(stable).join(',') + ']';
      if (object(x)) return '{' + Object.keys(x).sort().map((k) => JSON.stringify(k) + ':' + stable(x[k])).join(',') + '}';
      return JSON.stringify(x);
    }
    function randomID() {
      let id = '';
      for (let round = 0; id.length < 4 && round < 128; round++) {
        const bytes = new Uint8Array(16); rng(bytes);
        for (const byte of bytes) { if (byte < 252) id += alphabet[byte % 36]; if (id.length === 4) break; }
      }
      if (id.length !== 4) throw new Error('No se pudieron obtener códigos aleatorios seguros. Vuelve a intentarlo.');
      return id;
    }
    function freeID(used) {
      for (let attempt = 0; attempt < 1000; attempt++) { const id = randomID(); if (!used.has(id)) return id; }
      throw new Error('No se pudo generar un código único. Vuelve a intentarlo.');
    }
    function qrPNG(url) {
      if (typeof global.qrcode !== 'function') throw new Error('Falta la librería QR local.');
      const qr = global.qrcode(0, 'H'); qr.addData(url, 'Byte'); qr.make();
      const cells = qr.getModuleCount(), scale = 6, margin = 4;
      const canvas = doc.createElement('canvas'); canvas.width = canvas.height = (cells + margin * 2) * scale;
      const ctx = canvas.getContext('2d'), navy='#102e42', red='#d72830';
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      const rounded=(x,y,w,h,r,color)=>{
        ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
        ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);
        ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
        ctx.fillStyle=color;ctx.fill();
      };
      ctx.fillStyle=navy;
      for(let row=0;row<cells;row++)for(let col=0;col<cells;col++){
        const finder=(row<7&&col<7)||(row<7&&col>=cells-7)||(row>=cells-7&&col<7);
        if(!finder&&qr.isDark(row,col))ctx.fillRect((col+margin)*scale,(row+margin)*scale,scale,scale);
      }
      // Keep each finder at its exact 7-module position and preserve the quiet
      // zone. Only its corners and colors change; data modules remain square.
      for(const [col,row]of [[0,0],[cells-7,0],[0,cells-7]]){
        const x=(col+margin)*scale,y=(row+margin)*scale;
        rounded(x,y,7*scale,7*scale,1.5*scale,red);
        rounded(x+scale,y+scale,5*scale,5*scale,.9*scale,'#fff');
        rounded(x+2*scale,y+2*scale,3*scale,3*scale,.55*scale,navy);
      }
      // A restrained central badge leaves room for the protected URL's data.
      const side=(Math.floor(cells*.23)|1)*scale,x=(canvas.width-side)/2,y=(canvas.height-side)/2;
      rounded(x-4,y-4,side+8,side+8,side*.2,'#fff');
      rounded(x,y,side,side,side*.18,navy);
      rounded(x+2,y+2,side-4,side-4,side*.16,'#fff');
      rounded(x+4,y+4,side-8,side-8,side*.15,red);
      rounded(x+5.5,y+5.5,side-11,side-11,side*.13,'#fff');
      // Vector EF monogram: the reference's red E and navy F remain sharp at
      // every QR size without loading an image or depending on an installed font.
      const unit=side*.66/180,lx=x+side*.17,ly=y+side*.2;
      const polygon=(points,color)=>{ctx.beginPath();points.forEach(([px,py],index)=>index?ctx.lineTo(lx+px*unit,ly+py*unit):ctx.moveTo(lx+px*unit,ly+py*unit));ctx.closePath();ctx.fillStyle=color;ctx.fill();};
      polygon([[20,5],[100,5],[85,28],[16,28]],red);
      polygon([[13,36],[42,36],[36,58],[82,58],[67,81],[31,81],[27,94],[69,94],[54,117],[0,117]],red);
      polygon([[112,5],[180,5],[165,28],[108,28]],navy);
      polygon([[103,36],[133,36],[128,56],[164,56],[149,79],[121,79],[109,117],[78,117]],navy);
      ctx.fillStyle=red;ctx.font='bold '+Math.max(4,Math.round(side*.075))+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText('GRUPO EMPRESARIAL',canvas.width/2,y+side*.76,side*.82);
      return canvas.toDataURL('image/png');
    }
    function populate(batch, records, usedLots, usedRecords) {
      batch.lote = freeID(usedLots); batch.registros = {}; batch.codes = [];
      const used = new Set(usedRecords);
      for (const data of records) {
        const registro = freeID(used); used.add(registro); batch.registros[registro] = { ...data };
        const code = batch.lote + '-' + registro, url = new URL(base.href); url.searchParams.set('c', code);
        batch.codes.push({ registro, code, url: url.href, qrDataUrl: qrPNG(url.href) });
      }
    }
    async function repositoryTree(branch=config.branch) {
      if(branch!==config.branch&&!/^(certificados\/lote|biblioteca\/eliminar)-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(branch))throw new Error('Rama de biblioteca no válida.');
      const ref = await api('/git/ref/heads/' + encodeURIComponent(branch));
      if (!ref || !ref.object || !/^[a-f0-9]{40}$/i.test(ref.object.sha)) throw new Error('No se pudo identificar main.');
      const commit = await api('/git/commits/' + ref.object.sha);
      if (!commit.tree || !/^[a-f0-9]{40}$/i.test(commit.tree.sha)) throw new Error('No se pudo leer el árbol de main.');
      const tree = await api('/git/trees/' + commit.tree.sha + '?recursive=1');
      if (tree.truncated || !Array.isArray(tree.tree)) throw new Error('GitHub devolvió una lista incompleta. No se puede asegurar la unicidad de lotes y Rgi.');
      return {sha:ref.object.sha,treeSha:commit.tree.sha,files:tree.tree};
    }
    async function snapshot() {
      const tree=await repositoryTree();
      const files = tree.files.filter((f) => /^data\/[A-Z0-9]{4}(?:\.(?:v2|indice))?\.json$/.test(f.path));
      const loaded=new Map();
      const lots = new Map(), indexes = new Map(), rgis = new Set(), recordIDs = new Set(); let max = 0n, cursor = 0;
      await Promise.all(Array.from({ length: Math.min(4, files.length) }, async () => {
        while (cursor < files.length) {
          const file = files[cursor++], lote = file.path.slice(5,9);
          if (!ID.test(lote) || file.type !== 'blob' || file.mode === '120000') throw new Error('Hay un archivo de lote no válido en el repositorio.');
          let blob=dataBlobs.get(file.sha);
          if(!blob){blob=await api('/git/blobs/'+file.sha);if(blob.encoding==='base64'&&typeof blob.content==='string'){if(dataBlobs.size>=2048)dataBlobs.delete(dataBlobs.keys().next().value);dataBlobs.set(file.sha,blob);}}
          if (blob.encoding !== 'base64' || typeof blob.content !== 'string') throw new Error('GitHub no devolvió el lote completo.');
          const data = parse(decode(blob.content));
          loaded.set(file.path,data);
          if(/\.(v2|indice)\.json$/.test(file.path))continue;
          if (!object(data) || data.lote !== lote || !object(data.registros)) throw new Error('El formato de un lote existente no es válido.');
          for (const [id, raw] of Object.entries(data.registros)) {
            if (!ID.test(id)) throw new Error('Un registro existente no tiene código válido.');
            recordIDs.add(id);
            const checked = record(raw, true);
            if ('r' in checked) {
              const key = rgiKey(checked.r);
              if (rgis.has(key)) throw new Error('El repositorio contiene números Rgi repetidos. Corrígelos antes de generar.');
              rgis.add(key); if (BigInt(key) > max) max = BigInt(key);
            }
          }
          lots.set(lote, data);
        }
      }));
      for(const file of files.filter(f=>f.path.endsWith('.v2.json'))){
        const lote=file.path.slice(5,9),value=loaded.get(file.path),index=loaded.get('data/'+lote+'.indice.json');
        if(lots.has(lote)||!global.EyfRecordsV2||global.EyfRecordsV2.validatePublic(value,index).length)throw new Error('Hay un lote cifrado o índice incompleto.');
        for(const [id,row] of Object.entries(index.registros)){recordIDs.add(id);if(row.r){const key=rgiKey(row.r);if(rgis.has(key))throw new Error('El repositorio contiene Rgi repetidos.');rgis.add(key);if(BigInt(key)>max)max=BigInt(key);}}
        lots.set(lote,value);
        indexes.set(lote,index);
      }
      if(files.some(f=>f.path.endsWith('.indice.json')&&!loaded.has('data/'+f.path.slice(5,9)+'.v2.json')))throw new Error('Hay un índice sin lote cifrado.');
      return { sha: tree.sha, lots, indexes, rgis, recordIDs, max };
    }
    const archivePaths=lote=>({metadataPath:'biblioteca/entradas/'+lote+'.eyf',filePath:'biblioteca/archivos/'+lote+'.eyf'});
    function envelope(value,limit=12*1024*1024){
      if(!object(value)||value.v!==1||value.alg!=='AES-GCM'||Object.keys(value).some(k=>!['v','alg','salt','iv','data'].includes(k)))throw new Error('Archivo cifrado no válido.');
      const valid=(s,n)=>typeof s==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(s)&&s.length%4===0&&global.atob(s).length===n;
      if(!valid(value.salt,16)||!valid(value.iv,12)||typeof value.data!=='string'||!value.data||value.data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value.data)||global.atob(value.data).length<16)throw new Error('El cifrado de la biblioteca está incompleto.');
      const text=JSON.stringify(value);if(text.length>limit)throw new Error('Archivo demasiado grande para esta biblioteca. Divide la emisión en lotes más pequeños.');return text;
    }
    async function readLibraryBlob(sha){
      if(!/^[a-f0-9]{40}$/i.test(sha||''))throw new Error('Referencia de archivo no válida.');
      const blob=await api('/git/blobs/'+sha);
      if(blob.encoding!=='base64'||typeof blob.content!=='string')throw new Error('No se pudo descargar el archivo completo.');
      const value=parse(decode(blob.content));envelope(value);return value;
    }
    async function readLibraryFile(path,branch=config.branch){
      if(!/^biblioteca\/(entradas|archivos)\/[A-Z0-9]{4}\.eyf$/.test(path))throw new Error('Ruta de biblioteca no válida.');
      const tree=await repositoryTree(branch),file=tree.files.find(f=>f.path===path);
      if(!file||file.type!=='blob'||file.mode==='120000')throw new Error('No se encontró el archivo cifrado.');
      return readLibraryBlob(file.sha);
    }
    async function listLibrary({withPublished=false}={}){
      const tree=await repositoryTree(),entries=tree.files.filter(f=>/^biblioteca\/entradas\/[A-Z0-9]{4}\.eyf$/.test(f.path)&&f.type==='blob'&&f.mode!=='120000').map(f=>({path:f.path,sha:f.sha,size:f.size||0}));
      return withPublished?{entries,publishedLots:tree.files.filter(f=>/^data\/[A-Z0-9]{4}(?:\.v2)?\.json$/.test(f.path)&&f.type==='blob'&&f.mode==='100644').map(f=>f.path.slice(5,9))}:entries;
    }
    let deletingLibrary = false;
    async function deleteLibrary(meta, {metadataSha, onProgress} = {}) {
      if(deletingLibrary)throw new Error('Ya hay una eliminación en curso. Espera a que termine.');
      const lote=meta&&meta.lote, paths=ID.test(lote||'')?Object.values(archivePaths(lote)):[];
      if(!paths.length||!object(meta.batch)||meta.batch.lote!==lote||!meta.file||meta.file.path!==paths[1]||!/^[a-f0-9]{40}$/i.test(metadataSha||''))
        throw new Error('Actualiza la biblioteca antes de eliminar este archivo.');
      const savedToken=token();if(!savedToken)throw new Error('Abre Conexión y conecta GitHub antes de eliminar.');
      const report=message=>{if(typeof onProgress==='function')onProgress(message);};
      const authorised=()=>{if(token()!==savedToken)throw new Error('La conexión cambió. Vuelve a conectar GitHub para continuar.');};
      const shaOK=value=>/^[a-f0-9]{40}$/i.test(value||'');
      deletingLibrary=true;
      try {
        const repo=await api('');if(!repo.permissions||repo.permissions.push!==true)throw new Error('GitHub no concedió permiso para eliminar de esta biblioteca.');
        report('Comprobando la copia guardada y conservando los registros de verificación…');
        const initial=await repositoryTree(), dataPath='data/'+lote+'.json', dataFile=initial.files.find(f=>f.path===dataPath);
        if(!dataFile||dataFile.type!=='blob'||dataFile.mode!=='100644')throw new Error('Solo se pueden quitar copias de lotes ya publicados.');
        const published=await api('/git/blobs/'+dataFile.sha);
        if(published.encoding!=='base64'||stable(parse(decode(published.content)))!==stable(meta.batch))throw new Error('La ficha no coincide con el lote publicado. Actualiza la biblioteca.');
        const selected=initial.files.filter(f=>paths.includes(f.path));
        if(!selected.length)return {lote,removed:true,alreadyRemoved:true};
        if(selected.length!==2||selected.some(f=>f.type!=='blob'||f.mode!=='100644')||selected.find(f=>f.path===paths[0]).sha!==metadataSha)
          throw new Error('La copia cambió o está incompleta. Actualiza la biblioteca antes de eliminar.');
        const expected=Object.fromEntries(selected.map(f=>[f.path,f.sha]));
        function remaining(tree){
          const data=tree.files.find(f=>f.path===dataPath);
          if(!data||data.sha!==dataFile.sha||data.mode!=='100644'||data.type!=='blob')throw new Error('El registro público cambió. Se bloqueó la eliminación.');
          const pair=tree.files.filter(f=>paths.includes(f.path));
          if(!pair.length)return false;
          if(pair.length!==2||pair.some(f=>f.type!=='blob'||f.mode!=='100644'||expected[f.path]!==f.sha))throw new Error('La copia cambió. No se eliminará otro archivo.');
          return true;
        }
        function exactRemoval(before,after){
          const leaves=tree=>tree.files.filter(f=>f.type!=='tree').map(f=>({path:f.path,mode:f.mode,type:f.type,sha:f.sha})).sort((a,b)=>a.path.localeCompare(b.path));
          if(stable(leaves({files:before.files.filter(f=>!paths.includes(f.path))}))!==stable(leaves(after)))throw new Error('La rama contiene cambios ajenos a esta copia. No se eliminará.');
        }
        let current=initial, branch, head, baseSha, count=0;
        async function stage(parent){
          authorised();
          const tree=await api('/git/trees',{method:'POST',body:{base_tree:current.treeSha,tree:paths.map(path=>({path,mode:'100644',type:'blob',sha:null}))}});
          if(!shaOK(tree.sha))throw new Error('GitHub no confirmó la eliminación preparada.');
          const commit=await api('/git/commits',{method:'POST',body:{message:'Eliminar copia cifrada de biblioteca '+lote,tree:tree.sha,parents:parent?[parent,current.sha]:[current.sha]}});
          if(!shaOK(commit.sha))throw new Error('GitHub no confirmó la revisión preparada.');
          if(!branch){
            for(let i=0;i<4;i++){
              const candidate='biblioteca/eliminar-'+lote+'-'+randomID();
              try{await api('/git/refs',{method:'POST',body:{ref:'refs/heads/'+candidate,sha:commit.sha}});branch=candidate;break;}
              catch(e){if(e.status!==409&&e.status!==422)throw e;}
            }
            if(!branch)throw new Error('No se pudo preparar una rama nueva para eliminar. Intenta nuevamente.');
          }else await api('/git/refs/heads/'+encodeURIComponent(branch),{method:'PATCH',body:{sha:commit.sha,force:false}});
          head=commit.sha;baseSha=current.sha;
          const saved=await repositoryTree(branch);if(saved.sha!==head)throw new Error('La rama cambió antes de validarse.');exactRemoval(current,saved);
        }
        await stage();
        for(;;){
          authorised();current=await repositoryTree();
          if(!remaining(current))return {lote,removed:true,alreadyRemoved:true};
          if(current.sha!==baseSha){
            if(++count>8)throw new Error('Hay otras publicaciones en curso. La copia sigue guardada; vuelve a intentar después.');
            report('Otra publicación terminó primero. Revalidando la eliminación sin cambiar los certificados…');await stage(head);
          }
          const branchTree=await repositoryTree(branch);if(branchTree.sha!==head)throw new Error('La rama cambió. No se eliminará la copia.');exactRemoval(current,branchTree);
          const comparison=await api('/compare/'+current.sha+'...'+head);
          if(comparison.status!=='ahead'||comparison.behind_by!==0||!Array.isArray(comparison.files)||comparison.files.length!==2||comparison.files.some(f=>!paths.includes(f.filename)||f.status!=='removed'))
            throw new Error('La rama incluye cambios ajenos a la copia. Se bloqueó la eliminación.');
          const checks=await api('/commits/'+head+'/check-runs?per_page=100',{publicRead:true});
          const validations=(checks.check_runs||[]).filter(c=>c.name==='validar'&&c.head_sha===head&&c.app&&c.app.slug==='github-actions');
          if(validations.some(c=>c.status==='completed'&&c.conclusion!=='success'))throw new Error('La validación falló. La copia permanece guardada en la biblioteca.');
          if(validations.length&&validations.every(c=>c.status==='completed'&&c.conclusion==='success')){
            const latest=await repositoryTree();if(latest.sha!==current.sha)continue;
            authorised();report('Validación aprobada. Quitando únicamente la copia cifrada de Biblioteca…');
            try{await api('/git/refs/heads/main',{method:'PATCH',body:{sha:head,force:false}});}
            catch(e){if(e.status===409||e.status===422){if(++count>8)throw new Error('GitHub no permitió completar la eliminación. La copia sigue guardada; vuelve a intentar.');await new Promise(r=>global.setTimeout(r,pollMs>0?pollMs:20));continue;}throw e;}
            const confirmed=await repositoryTree();if(remaining(confirmed))throw new Error('GitHub no confirmó la eliminación. Actualiza la biblioteca antes de intentar de nuevo.');
            return {lote,removed:true};
          }
          report('Validando la eliminación. Mantén esta pestaña abierta; los certificados seguirán verificables.');
          await new Promise(r=>global.setTimeout(r,pollMs>0?pollMs:20));
        }
      }finally{deletingLibrary=false;}
    }
    async function listPendingLibrary(){
      const main=await repositoryTree(),published=new Set(main.files.filter(f=>/^data\/[A-Z0-9]{4}\.json$/.test(f.path)).map(f=>f.path.slice(5,9))),branches=[];
      for(let page=1;page<=10;page++){
        const list=await api('/branches?per_page=100&page='+page);if(!Array.isArray(list))throw new Error('No se pudieron consultar las emisiones pendientes.');
        branches.push(...list.filter(b=>/^certificados\/lote-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(b.name)&&!published.has(b.name.split('-')[1])));
        if(list.length<100)break;if(page===10)throw new Error('Hay demasiadas ramas para completar la búsqueda de pendientes.');
      }
      const results=[];let cursor=0;
      await Promise.all(Array.from({length:Math.min(3,branches.length)},async()=>{while(cursor<branches.length){const branch=branches[cursor++].name,tree=await repositoryTree(branch);for(const f of tree.files)if(/^biblioteca\/entradas\/[A-Z0-9]{4}\.eyf$/.test(f.path)&&!published.has(f.path.slice(-8,-4))&&branch.startsWith('certificados/lote-'+f.path.slice(-8,-4)+'-'))results.push({path:f.path,sha:f.sha,branch});}}));return results;
    }
    async function stageArchive(batch,metadataEnvelope,artifactEnvelope){
      const state=states.get(batch);if(!state||!state.published||stable(payload(batch))!==state.expected)throw new Error('Prepara y envía el lote antes de guardar sus archivos.');
      const metadataText=envelope(metadataEnvelope,512*1024),artifactText=envelope(artifactEnvelope);
      const paths=archivePaths(batch.lote),tree=await repositoryTree(batch.branch);
      const staged=tree.files.filter(f=>f.path===paths.metadataPath||f.path===paths.filePath);
      if(staged.length){
        if(staged.length!==2||staged.some(f=>f.type!=='blob'||f.mode!=='100644'))throw new Error('La copia en línea está incompleta. No se sobrescribirá ningún archivo.');
        const [m,a]=await Promise.all([readLibraryBlob(staged.find(f=>f.path===paths.metadataPath).sha),readLibraryBlob(staged.find(f=>f.path===paths.filePath).sha)]);
        if(stable(m)!==stable(metadataEnvelope)||stable(a)!==stable(artifactEnvelope))throw new Error('Ya existe una copia diferente del lote. No se sobrescribirá.');
        state.archivePaths=paths;state.archiveShas=Object.fromEntries(staged.map(f=>[f.path,f.sha]));return {...paths,fileSha:state.archiveShas[paths.filePath]};
      }
      const occupied=tree.files.filter(f=>f.path.startsWith('biblioteca/')).reduce((sum,f)=>sum+(f.size||0),0);
      if(occupied+metadataText.length+artifactText.length>450*1024*1024)throw new Error('La biblioteca alcanzó su capacidad de almacenamiento. Exporta una copia y amplía el almacenamiento.');
      status('Guardando una copia cifrada del archivo y su ficha de búsqueda…');
      const blobs=await Promise.all([api('/git/blobs',{method:'POST',body:{content:metadataText,encoding:'utf-8'}}),api('/git/blobs',{method:'POST',body:{content:artifactText,encoding:'utf-8'}})]);
      if(blobs.some(b=>!/^[a-f0-9]{40}$/i.test(b.sha||'')))throw new Error('GitHub no confirmó la copia cifrada.');
      const newTree=await api('/git/trees',{method:'POST',body:{base_tree:tree.treeSha,tree:[{path:paths.metadataPath,mode:'100644',type:'blob',sha:blobs[0].sha},{path:paths.filePath,mode:'100644',type:'blob',sha:blobs[1].sha}]}});
      const commit=await api('/git/commits',{method:'POST',body:{message:'Guardar biblioteca cifrada del lote '+batch.lote,tree:newTree.sha,parents:[tree.sha]}});
      await api('/git/refs/heads/'+encodeURIComponent(batch.branch),{method:'PATCH',body:{sha:commit.sha,force:false}});
      const confirmed=await repositoryTree(batch.branch);
      const expected={[paths.metadataPath]:blobs[0].sha,[paths.filePath]:blobs[1].sha};
      if(Object.entries(expected).some(([path,sha])=>!confirmed.files.some(f=>f.path===path&&f.sha===sha&&f.type==='blob'&&f.mode!=='120000')))throw new Error('No se pudo confirmar la copia cifrada en línea.');
      state.archivePaths=paths;state.archiveShas=expected;
      return {...paths,fileSha:blobs[1].sha};
    }
    async function resumeArchived(meta,branch=null,draft=null,{signal,privateArchive=false}={}){
      const checkAbort=()=>{if(signal&&signal.aborted)throw new Error('Recuperación cancelada.');};checkAbort();
      const data=meta&&(meta.batch||meta.records);if(!object(data)||!ID.test(data.lote||'')||!object(data.registros)||data.lote!==meta.lote||typeof data.creado!=='string')throw new Error('La ficha no contiene un lote recuperable.');
      const records=Object.entries(data.registros).map(([id,r])=>{if(!ID.test(id))throw new Error('Código inválido en el lote recuperado.');return record(r);});
      if(!records.length)throw new Error('El lote recuperado está vacío.');
      const batch={lote:data.lote,creado:data.creado,registros:data.registros,branch:branch||config.branch,codes:Object.keys(data.registros).map(registro=>{const code=data.lote+'-'+registro,url=new URL(base.href);url.searchParams.set('c',code);return {registro,code,url:url.href,qrDataUrl:qrPNG(url.href)};})};
      if(meta.publicPayload){
        if(!global.EyfRecordsV2||global.EyfRecordsV2.validatePublic(meta.publicPayload,meta.publicIndex).length||!object(meta.verificationUrls))throw new Error('Faltan los datos de recuperación cifrados.');
        batch.publicPayload=meta.publicPayload;batch.publicIndex=meta.publicIndex;batch.verificationUrls=meta.verificationUrls;
        const allowedBases=[base.href,'https://grupo-eyf.pages.dev/','https://quirogadavidsantiago2-lang.github.io/verificar/'];
        for(const item of batch.codes){const u=new URL(meta.verificationUrls[item.registro]);if(u.username||u.password||!allowedBases.some(value=>{const allowed=new URL(value);return u.origin===allowed.origin&&u.pathname===allowed.pathname;})||u.search!=='?c='+item.code||!/^#k=[A-Za-z0-9_-]{43}$/.test(u.hash))throw new Error('El enlace de recuperación no es válido.');item.url=u.href;item.qrDataUrl=qrPNG(u.href);}
      }
      const actual=await api('/contents/'+dataPath(batch)+'?ref='+encodeURIComponent(batch.branch));
      if(actual.encoding!=='base64'||stable(parse(decode(actual.content)))!==stable(payload(batch)))throw new Error('El lote de la ficha no coincide con el publicado.');
      checkAbort();const state={records,published:true,expected:stable(payload(batch)),recordSignature:stable(batch.registros),v2Signature:v2Signature(batch)};states.set(batch,state);
      if(privateArchive){await waitForPublication(batch,{signal});return batch;}
      const paths=archivePaths(batch.lote),tree=await repositoryTree(batch.branch),files=tree.files.filter(f=>f.path===paths.metadataPath||f.path===paths.filePath);
      checkAbort();if(files.length===2&&files.every(f=>f.type==='blob'&&f.mode==='100644')){state.archivePaths=paths;state.archiveShas=Object.fromEntries(files.map(f=>[f.path,f.sha]));}
      else if(draft&&branch)await stageArchive(batch,draft.metadataEnvelope,draft.artifactEnvelope);
      else throw new Error('Falta la copia cifrada del certificado.');
      checkAbort();await waitForPublication(batch,{signal});return batch;
    }
    function noDuplicateRgis(records, snap) {
      const used = new Set(snap.rgis);
      for (const data of records) if ('r' in data) {
        const key = rgiKey(data.r);
        if (used.has(key)) throw new Error('Un número Rgi ya está publicado o se repite en este lote. Revisa la numeración.');
        used.add(key);
      }
    }
    async function suggestNextRgi() {
      const snap = await snapshot(), next = snap.max + 1n;
      const nextRgi = next <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(next) : next.toString();
      if (doc) doc.dispatchEvent(new global.CustomEvent('certbridge:rgi', { detail: { nextRgi } }));
      return nextRgi;
    }
    async function prepareTest(rawRecords){
      if(!Array.isArray(rawRecords)||!rawRecords.length||rawRecords.length>10000)throw new Error('La prueba debe contener entre 1 y 10000 personas.');
      const batch={lote:'TEST',creado:now().toISOString(),registros:{},codes:[],test:true},used=new Set();
      for(const raw of rawRecords){const id=freeID(used);used.add(id);batch.registros[id]=record(raw);const code='TEST-'+id,url=new URL(base.href);url.searchParams.set('c',code);batch.codes.push({registro:id,code,url:url.href,qrDataUrl:qrPNG(url.href),isTest:true});}
      if(!global.EyfDataRules)throw new Error('Falta la validación local. Actualiza el generador.');
      const errors=global.EyfDataRules.validarLoteNuevo({lote:batch.lote,creado:batch.creado,registros:batch.registros});if(errors.length)throw new Error(errors.join(' '));
      return batch;
    }
    async function prepare(rawRecords) {
      if (!Array.isArray(rawRecords) || !rawRecords.length || rawRecords.length > 1679616) throw new Error('El lote debe contener personas y caber en los códigos de cuatro caracteres.');
      status('Comprobando lotes y números Rgi en main…');
      const records = rawRecords.map((raw) => record(raw)), snap = await snapshot(); noDuplicateRgis(records, snap);
      if (rawRecords.length + snap.recordIDs.size > 1679616) throw new Error('No quedan códigos de registro suficientes.');
      const batch = { creado: now().toISOString() }; populate(batch, records, usedLots(snap), snap.recordIDs);await sealBatch(batch);
      states.set(batch, { records, prepared: stable(payload(batch)), recordSignature:stable(batch.registros), v2Signature:v2Signature(batch), published: false });
      status('Lote preparado. Todavía no se han entregado certificados.'); return batch;
    }
    async function publish(batch) {
      mount();
      if (!token()) { if (!panel.open) panel.showModal(); tokenInput.focus(); throw new Error('Conecta la publicación para guardar los registros y vuelve a generar.'); }
      const state = states.get(batch);
      if (!state || state.published || state.prepared !== stable(payload(batch)) || state.recordSignature!==stable(batch.registros) || state.v2Signature!==v2Signature(batch)) throw new Error('El lote cambió o ya fue enviado. Prepara un lote nuevo.');
      status('Creando una rama nueva para el lote…');
      for (let attempt = 0; attempt < 5; attempt++) {
        const snap = await snapshot(); noDuplicateRgis(state.records, snap);
        if (snap.lots.has(batch.lote) || batch.codes.some((item) => snap.recordIDs.has(item.registro)) || attempt) {populate(batch, state.records, usedLots(snap), snap.recordIDs);await sealBatch(batch);state.recordSignature=stable(batch.registros);state.v2Signature=v2Signature(batch);}
        const branch = 'certificados/lote-' + batch.lote + '-' + randomID();
        try { await api('/git/refs', { method: 'POST', body: { ref: 'refs/heads/' + branch, sha: snap.sha } }); }
        catch (e) { if (e.status === 422) continue; throw e; }
        const path = '/contents/' + dataPath(batch);
        try {
          await api(path, { method: 'PUT', body: { message: 'Publicar lote ' + batch.lote, content: encode(JSON.stringify(payload(batch), null, 2) + '\n'), branch } });
          if(batch.publicPayload)await api('/contents/data/'+batch.lote+'.indice.json',{method:'PUT',body:{message:'Índice sin datos personales '+batch.lote,content:encode(JSON.stringify(batch.publicIndex)),branch}});
        } catch (e) {
          if (e.status === 409 || e.status === 422) {
            const exists = await api(path + '?ref=' + encodeURIComponent(branch), { allow404: true });
            if (exists) continue;
          }
          throw e;
        }
        const saved = await api(path + '?ref=' + encodeURIComponent(branch));
        if (!saved || saved.encoding !== 'base64' || typeof saved.content !== 'string' || stable(parse(decode(saved.content))) !== stable(payload(batch))) throw new Error('No se pudo confirmar el lote en la rama. No se entregaron certificados.');
        if(batch.publicPayload){const index=await api('/contents/data/'+batch.lote+'.indice.json?ref='+encodeURIComponent(branch));if(index.encoding!=='base64'||stable(parse(decode(index.content)))!==stable(batch.publicIndex))throw new Error('No se pudo confirmar el índice.');}
        batch.branch = branch;
        batch.compareURL = `https://github.com/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/compare/${encodeURIComponent(config.branch)}...${encodeURIComponent(branch)}?expand=1`;
        state.published = true; state.expected = stable(payload(batch));
        if (compareLink) { compareLink.href = batch.compareURL; compareLink.hidden = config.publicationMode !== 'manual'; }
        status(config.publicationMode === 'manual' ? 'Lote subido a una rama. Abre el Pull Request y comprueba la publicación.' : 'Lote enviado. Validando y publicando automáticamente sus ' + batch.codes.length + ' registros. Mantén esta pestaña abierta hasta descargar.');
        return batch;
      }
      throw new Error('No se pudo reservar un lote y una rama nuevos. No se entregaron certificados.');
    }
    async function integrateBatch(batch, snap, cancelled) {
      const state = states.get(batch);
      if(state.v2Signature!==v2Signature(batch))throw new Error('El índice o los enlaces cambiaron. No se publicará el lote.');
      noDuplicateRgis(state.records, snap);
      const ref = await api('/git/ref/heads/' + encodeURIComponent(batch.branch));
      if (cancelled()) return;
      const head = ref && ref.object && ref.object.sha;
      if (!/^[a-f0-9]{40}$/i.test(head || '')) throw new Error('No se pudo identificar la rama del lote.');
      const comparison = await api('/compare/' + snap.sha + '...' + head);
      if (cancelled()) return;
      if (comparison.behind_by > 0) {
        await api('/merges', {method: 'POST', body: {base: batch.branch, head: snap.sha}});
        status('Otro lote se publicó primero. Actualizando esta rama y repitiendo la validación…'); return;
      }
      const allowed=new Set([...dataFiles(batch),...Object.values(state.archivePaths||{})]);
      if (comparison.status !== 'ahead' || !Array.isArray(comparison.files) || comparison.files.length !== allowed.size ||
          comparison.files.some(f=>!allowed.has(f.filename)||f.status!=='added'))
        throw new Error('La rama contiene cambios ajenos al lote. No se publicará automáticamente.');
      if(state.archivePaths){const tree=await repositoryTree(batch.branch);if(tree.sha!==head||Object.entries(state.archiveShas).some(([path,sha])=>!tree.files.some(f=>f.path===path&&f.sha===sha&&f.type==='blob'&&f.mode==='100644')))throw new Error('La copia cifrada cambió en la rama.');}
      const saved = await api('/contents/' + dataPath(batch) + '?ref=' + head);
      if (saved.encoding !== 'base64' || stable(parse(decode(saved.content))) !== state.expected)
        throw new Error('El lote cambió en la rama. Se ha bloqueado su publicación.');
      if(batch.publicPayload){const index=await api('/contents/data/'+batch.lote+'.indice.json?ref='+head);if(index.encoding!=='base64'||stable(parse(decode(index.content)))!==stable(batch.publicIndex))throw new Error('El índice cambió. No se publicará.');}
      const checks = await api('/commits/' + head + '/check-runs?per_page=100', {publicRead: true});
      if (cancelled()) return;
      const validations = (checks.check_runs || []).filter(c => c.name === 'validar' && c.head_sha === head && c.app && c.app.slug === 'github-actions');
      if (!validations.length || validations.some(c => c.status !== 'completed')) {
        status('Falta fusionar el lote: validación automática pendiente. Los certificados siguen bloqueados.'); return;
      }
      if (validations.some(c => c.conclusion !== 'success')) throw new Error('La validación automática falló. No se publicaron certificados.');
      const latest = await snapshot();
      if (cancelled()) return;
      if (latest.sha !== snap.sha) { status('La base cambió. Se comprobará otra vez antes de publicar.'); return; }
      noDuplicateRgis(state.records, latest);
      // Avance atómico, sin force: si main cambió, GitHub rechaza la operación.
      // Solo se autoriza el único archivo nuevo y la revisión exacta que pasó CI.
      try { await api('/git/refs/heads/main', {method: 'PATCH', body: {sha: head, force: false}}); }
      catch (error) {
        if (error.status === 409 || error.status === 422) { status('La publicación no pudo avanzar. Se reintentará respetando las protecciones de main.'); return; }
        throw error;
      }
      status('Registros publicados automáticamente. Esperando la confirmación de Pages…');
    }
    async function checkPublication(batch, expected, cancelled) {
      if (stable(payload(batch)) !== expected || states.get(batch).recordSignature!==stable(batch.registros) || states.get(batch).v2Signature!==v2Signature(batch)) throw new Error('El lote cambió después de subirlo. No se entregarán certificados.');
      const snap = await snapshot(), onMain = snap.lots.get(batch.lote);
      if (cancelled()) return false;
      if (!onMain) {
        if (config.publicationMode !== 'manual') await integrateBatch(batch, snap, cancelled);
        else status('Falta fusionar el Pull Request en main. Abre el enlace y comprueba de nuevo después de fusionarlo.');
        return false;
      }
      if (stable(onMain) !== expected) throw new Error('El código del lote aparece en main con otro contenido. Genera un lote nuevo.');
      if(batch.publicPayload&&stable(snap.indexes.get(batch.lote))!==stable(batch.publicIndex))throw new Error('El índice publicado no coincide con la ficha privada. No se entregaron certificados.');
      const state=states.get(batch);state.onMain=true;
      if(state.archivePaths){
        const mainTree=await repositoryTree();if(cancelled())return false;
        if(Object.entries(state.archiveShas).some(([path,sha])=>!mainTree.files.some(f=>f.path===path&&f.sha===sha&&f.type==='blob'&&f.mode==='100644')))
          throw new Error('El lote está en main pero falta su copia cifrada exacta. No se entregaron certificados.');
      }
      const url = new URL(dataPath(batch), base); url.searchParams.set('_verificar', String(now().getTime()));
      let response;
      try { response = await boundedRequest(url.href, { cache: 'no-store', redirect: 'error' },async r=>({ok:r.ok,value:r.ok?await r.json():null})); }
      catch (e) { if(e.code==='NETWORK_TIMEOUT')throw e;if (!cancelled()) status('El lote está en main, pero no se pudo consultar GitHub Pages. Comprueba la conexión y vuelve a intentarlo.'); return false; }
      if (cancelled()) return false;
      if (!response.ok) { status('El lote está en main. GitHub Pages puede tardar 1–2 minutos; vuelve a comprobar.'); return false; }
      let published;
      try { published = response.value; }
      catch (_) { if (!cancelled()) status('Pages todavía no devuelve el JSON del lote. Espera 1–2 minutos y comprueba de nuevo.'); return false; }
      if (cancelled()) return false;
      if (stable(published) !== expected) { status('Pages todavía no muestra el contenido exacto del lote. Espera 1–2 minutos y comprueba de nuevo.'); return false; }
      if(batch.publicPayload){
        const indexURL=new URL('data/'+batch.lote+'.indice.json',base);indexURL.searchParams.set('_verificar',String(now().getTime()));
        let indexResponse,index;
        try{index=await boundedRequest(indexURL.href,{cache:'no-store',redirect:'error'},async r=>{if(!r.ok)throw new Error();return r.json();});}
        catch(e){if(e.code==='NETWORK_TIMEOUT')throw e;if(!cancelled())status('El lote está publicado; falta confirmar su índice en Pages. Se comprobará automáticamente.');return false;}
        if(cancelled())return false;
        if(stable(index)!==stable(batch.publicIndex)){status('Pages todavía no muestra el índice exacto del lote. Se comprobará automáticamente.');return false;}
      }
      return true;
    }
    function waitForPublication(batch, { signal } = {}) {
      const state = states.get(batch);
      if (!state || !state.published) return Promise.reject(new Error('Primero sube el lote a una rama.'));
      mount(); cancel();
      if (signal && signal.aborted) return Promise.reject(new Error('Publicación cancelada.'));
      return new Promise((resolve, reject) => {
        let finished = false, checking = false, count = 0, timer;
        const onAbort = () => finish(new Error('Publicación cancelada. No se descargaron certificados.'));
        function finish(error) {
          if (finished) return; finished = true; clearTimeout(timer); if(activeWait&&activeWait.batch===batch)activeWait.controller.abort();
          if (signal) signal.removeEventListener('abort', onAbort);
          if (activeWait && activeWait.batch === batch) activeWait = null;
          checkButton.disabled = true; checkButton.hidden = true; cancelButton.hidden = true; progress.hidden = true;
          if (error) { status(error.message, 'error'); reject(error); }
          else { state.verified = true; status('Publicación confirmada en main y GitHub Pages. Ya se pueden entregar los certificados.', 'success'); resolve(batch); }
        }
        async function check() {
          if (finished || checking) return; checking = true; checkButton.disabled = true;
          try { if (await checkPublication(batch, state.expected, () => finished)) { finish(); return; } }
          catch (e) {
            if (finished) return;
            if(e.code==='RATE_LIMIT'){status('GitHub limitó temporalmente las consultas. Se reintentará respetando su plazo.');timer=setTimeout(check,Math.min(2147483647,Math.max(pollMs,e.retryAfterMs)));return;}
            if (e.status === 401 || e.status === 403) {finish(e);return;}
            else if (/conectar con GitHub/.test(e.message)) status(e.message, 'error');
            else { finish(e); return; }
          } finally { checking = false; if (!finished) checkButton.disabled = false; }
          if (!finished && ++count < pollAttempts && pollMs > 0) timer = setTimeout(check, state.onMain ? Math.min(pollMs,5000) : pollMs);
          else if (!finished) status(statusNode.textContent + ' Usa «Comprobar publicación» cuando hayas terminado; puedes cancelar sin descargar nada.');
        }
        activeWait = { batch, finish, controller:new AbortController() }; checkButton.hidden = true; checkButton.disabled = false; cancelButton.hidden = true; progress.hidden = false;
        checkButton.onclick = () => { clearTimeout(timer); count = 0; void check(); };
        cancelButton.onclick = onAbort;
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        void check();
      });
    }
    function mount() {
      if (panel) return panel;
      panel = doc.createElement('dialog'); panel.id = 'certbridge-panel';
      panel.setAttribute('aria-label','Conectar publicación');
      panel.style.cssText = 'box-sizing:border-box;width:min(92vw,540px);padding:24px;border:1px solid #aab4c0;border-radius:12px;background:#f5f8fc;color:#14253a;font:15px/1.5 system-ui;';
      const settings = doc.createElement('button'); settings.type='button'; settings.id='certbridge-settings'; settings.textContent='Conexión';
      settings.style.cssText='width:auto;min-height:32px;padding:6px 12px;font-size:13px;';
      settings.onclick=()=>{if(!panel.open)panel.showModal();tokenInput.focus();};
      const heading = doc.createElement('h2'); heading.textContent = 'Conectar publicación'; panel.append(heading);
      const help = doc.createElement('p'); help.textContent = 'Puedes usar tu token actual, incluido uno sin vencimiento, con Contents: Read and write en verificar y verificar-privado. La conexión se conserva automáticamente cifrada en este equipo y se abre con tu clave. Los lotes nuevos se validan en una rama y se publican automáticamente. Mantén esta pestaña abierta hasta descargar los certificados.'; panel.append(help);
      const label = doc.createElement('label'); label.textContent = 'Token de GitHub '; label.htmlFor = 'certbridge-token'; panel.append(label);
      tokenInput = doc.createElement('input'); tokenInput.id = 'certbridge-token'; tokenInput.type = 'password'; tokenInput.autocomplete = 'off'; tokenInput.spellcheck = false; tokenInput.style.cssText = 'width:min(100%,580px);padding:10px;'; tokenInput.value = token(); panel.append(tokenInput);
      const clear = doc.createElement('button'); clear.type = 'button'; clear.id = 'certbridge-clear'; clear.textContent = 'Borrar token'; clear.onclick = clearToken; panel.append(clear);
      const close = doc.createElement('button'); close.type='button'; close.textContent='Cerrar'; close.onclick=()=>panel.close(); panel.append(close);
      tokenInput.addEventListener('change', async () => {
        try { setToken(tokenInput.value); status('Consultando la siguiente numeración Rgi…'); const next = await suggestNextRgi(); status('Conexión comprobada. Siguiente Rgi sugerido: ' + next + '.'); if(panel.open)panel.close(); }
        catch (e) { status(e.message, 'error'); }
      });
      progress=doc.createElement('div');progress.id='certbridge-progress';progress.hidden=true;progress.style.cssText='max-width:820px;margin:12px auto;font:14px/1.5 system-ui;';
      statusNode = doc.createElement('p'); statusNode.id = 'certbridge-status'; statusNode.setAttribute('role', 'status'); statusNode.setAttribute('aria-live', 'polite'); progress.append(statusNode);
      compareLink = doc.createElement('a'); compareLink.id = 'certbridge-open-pr'; compareLink.textContent = 'Abrir Pull Request en GitHub'; compareLink.target = '_blank'; compareLink.rel = 'noopener noreferrer'; compareLink.hidden = true; compareLink.style.cssText = 'margin:12px;'; progress.append(compareLink);
      checkButton = doc.createElement('button'); checkButton.id = 'certbridge-check'; checkButton.type = 'button'; checkButton.textContent = 'Comprobar publicación'; checkButton.disabled = true; checkButton.hidden=true; progress.append(checkButton);
      cancelButton = doc.createElement('button'); cancelButton.id = 'certbridge-cancel'; cancelButton.type = 'button'; cancelButton.textContent = 'Cancelar espera'; cancelButton.hidden = true; 
      const toolbar=doc.querySelector('.brandbar')||doc.body;toolbar.append(settings);
      const generate=doc.getElementById('genBtn');if(generate)generate.insertAdjacentElement('afterend',statusNode);
      const wrap=doc.querySelector('.wrap');if(wrap)wrap.insertAdjacentElement('afterend',progress);else doc.body.append(progress);
      doc.body.append(panel); status('');
      return panel;
    }
    return Object.freeze({ CONFIG: config, TOKEN_KEY, mount, setToken, clearToken, suggestNextRgi, prepare, prepareTest, publish, waitForPublication, checkPublicationNow, cancel,stageArchive,listLibrary,listPendingLibrary,readLibraryBlob,readLibraryFile,resumeArchived,deleteLibrary });
  }
  const client = create();
  global.CertBridge = Object.freeze({ ...client, create, TOKEN_KEY });
})(window);
