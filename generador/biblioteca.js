/* Biblioteca privada E&F. El repositorio recibe exclusivamente archivos e índices cifrados. */
(function (global) {
  'use strict';
  const ID = /^[A-Z0-9]{4}$/;
  const MAX_FILE = 8 * 1024 * 1024;
  const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
  const CSS = `
  #eyf-library-open{width:auto!important;min-height:32px;padding:7px 12px!important;background:#102e42!important;border:1px solid #102e42!important;color:#fff!important;font:600 12px EyfSans,system-ui!important;border-radius:9px!important}
  #eyf-library-dialog{box-sizing:border-box;width:min(1060px,94vw);max-height:88dvh;border:1px solid #dbe5eb;border-radius:20px;padding:26px;background:#f4f7f8;color:#163246;overflow:auto;font:14px/1.5 EyfSans,system-ui}
  #eyf-library-dialog::backdrop{background:#071b2bbf;backdrop-filter:blur(3px)}
  #eyf-library-dialog *{box-sizing:border-box}#eyf-library-dialog h2{font:600 27px/1.2 EyfSans,system-ui;letter-spacing:-.7px;margin:0 0 8px;color:#102e42}
  .eyf-library-head{display:flex;justify-content:space-between;align-items:start;gap:18px;margin-bottom:22px}.eyf-library-head p{margin:0;color:#657987;font-size:13px;max-width:650px}
  #eyf-library-dialog button{width:auto!important;min-height:39px;padding:8px 14px!important;border:1px solid #cbd8e0!important;border-radius:9px!important;background:#fff!important;color:#163246!important;font:600 12px EyfSans,system-ui!important;cursor:pointer;box-shadow:none!important}
  #eyf-library-dialog button:disabled{opacity:.5;cursor:wait}#eyf-library-dialog button[data-action=download],#eyf-library-dialog button[data-action=resume]{background:#102e42!important;border-color:#102e42!important;color:white!important}
  #eyf-library-dialog button[data-action=delete]{color:#b42318!important;border-color:#edcfcc!important;background:#fff!important;font-size:11px!important;padding:7px 10px!important}.eyf-library-file-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
  #eyf-library-count{font-size:12px;font-weight:600;color:#476273;margin:0 0 14px}.eyf-library-filename{font-size:11px!important;color:#476273!important;padding-top:4px;overflow-wrap:anywhere}.eyf-library-certificates{margin-top:15px;padding-top:13px;border-top:1px solid #e4ebef}.eyf-library-certificates summary{color:#35576b;font:600 12px/1.5 EyfSans,system-ui;cursor:pointer}.eyf-library-certificate-list{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:10px}.eyf-library-certificate{min-width:0;display:grid;gap:8px;padding:12px;border:1px solid #dfe8ed;border-radius:10px;background:#f8fafb}.eyf-library-certificate strong{font-size:12px;line-height:1.5;color:#163246;overflow-wrap:anywhere}.eyf-library-certificate-data{display:flex;gap:8px 12px;flex-wrap:wrap;font-size:11px;color:#657987}.eyf-library-certificate-actions{display:flex;align-items:center;gap:9px 12px;flex-wrap:wrap}.eyf-library-code{font:600 12px/1.4 ui-monospace,Consolas,monospace;color:#163246;background:#eaf0f3;padding:5px 7px;border-radius:5px;user-select:all;white-space:nowrap}#eyf-library-dialog button[data-action=copy]{font-size:11px!important;min-height:32px;padding:6px 8px!important}.eyf-library-verify{color:#35576b;font-size:11px;font-weight:600;text-decoration:underline;text-underline-offset:3px}.eyf-library-verify-note{color:#657987;font-size:11px;line-height:1.5}.eyf-library-certificates summary:focus-visible,.eyf-library-verify:focus-visible{outline:3px solid #789cac;outline-offset:3px}
  .eyf-library-manual-link{min-width:0;padding:10px;border:1px solid #cbdbe3;border-radius:8px;background:#fff}.eyf-library-manual-link[hidden]{display:none!important}.eyf-library-manual-link label{display:block;margin:0 0 6px;color:#476273;font-size:11px;font-weight:600}#eyf-library-dialog .eyf-library-manual-link input{box-sizing:border-box;display:block;width:100%;min-width:0;height:40px;padding:8px;border:1px solid #a5bdcb;border-radius:6px;background:#f8fafb;color:#163246;font:11px/1.4 ui-monospace,Consolas,monospace}
  .eyf-library-toolbar{display:grid;grid-template-columns:minmax(220px,1fr) 180px auto;gap:12px;align-items:end;margin-bottom:16px}.eyf-library-field label{display:block;font-size:12px;font-weight:600;margin-bottom:6px}.eyf-library-field input,.eyf-library-field select{width:100%;height:42px;margin:0!important;border:1px solid #cbd8e0!important;border-radius:9px!important;padding:9px 12px!important;background:#fff!important;color:#163246!important;font:14px EyfSans,system-ui!important}
  #eyf-library-status{font-size:13px;color:#657987;margin:8px 0 16px;min-height:20px}#eyf-library-status[data-kind=error]{color:#b42318}#eyf-library-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}#eyf-library-wait[hidden],#eyf-library-more[hidden]{display:none!important}#eyf-library-more{display:block;margin:18px auto 0}
  .eyf-library-card{border:1px solid #dde6eb;background:#fff;border-radius:14px;padding:20px;min-width:0}.eyf-library-card h3{margin:10px 0 7px;color:#102e42;font:600 17px/1.35 EyfSans,system-ui;overflow-wrap:anywhere}.eyf-library-badge{display:inline-flex;padding:4px 8px;background:#e8f3ec;color:#276346;border-radius:5px;font-size:10px;font-weight:600;letter-spacing:.4px;text-transform:uppercase}.eyf-library-badge[data-pending=true]{background:#fff1d8;color:#805b17}.eyf-library-card p{font-size:12px;color:#657987;margin:6px 0;overflow-wrap:anywhere}.eyf-library-names{color:#35576b!important;line-height:1.6}.eyf-library-card footer{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #e4ebef;padding-top:14px;margin-top:14px}.eyf-library-card footer span{font-size:11px;color:#657987}.eyf-library-empty{grid-column:1/-1;text-align:center;padding:45px 20px;border:1px dashed #bacbd5;border-radius:14px;color:#657987;background:#fff}.eyf-library-empty strong{display:block;color:#163246;font-size:17px;margin-bottom:7px}.eyf-library-safety{font-size:11px;color:#657987;border-top:1px solid #dce6eb;margin:22px 0 0;padding-top:14px}
  #eyf-library-dialog :focus-visible{outline:3px solid #789cac!important;outline-offset:3px}
  #eyf-library-delete-dialog{box-sizing:border-box;width:min(540px,92vw);max-height:88dvh;overflow:auto;padding:28px;border:1px solid #edcfcc;border-top:4px solid #b42318;border-radius:18px;background:#fff;color:#163246;font:14px/1.5 EyfSans,system-ui;box-shadow:0 20px 80px #071b2b40}#eyf-library-delete-dialog::backdrop{background:#071b2bbf;backdrop-filter:blur(3px)}#eyf-library-delete-dialog *{box-sizing:border-box}#eyf-library-delete-dialog h2{margin:0 0 12px;color:#102e42;font:600 24px/1.2 EyfSans,system-ui;letter-spacing:-.5px}#eyf-library-delete-dialog p{margin:0 0 16px;color:#657987;font-size:13px}#eyf-library-delete-dialog dl{margin:0 0 20px;padding:5px 15px;border:1px solid #e1e8ec;border-radius:12px;background:#f8fafb}#eyf-library-delete-dialog dl>div{display:grid;grid-template-columns:94px 1fr;gap:12px;padding:10px 0;border-bottom:1px solid #e5ecef}#eyf-library-delete-dialog dl>div:last-child{border:0}#eyf-library-delete-dialog dt{color:#657987;font-size:12px}#eyf-library-delete-dialog dd{margin:0;color:#163246;font-size:12px;font-weight:600;overflow-wrap:anywhere}.eyf-library-delete-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}#eyf-library-delete-dialog button{width:auto!important;min-height:42px;padding:10px 15px!important;border:1px solid #cbd8e0!important;border-radius:9px!important;background:#fff!important;color:#476273!important;font:600 12px EyfSans,system-ui!important;cursor:pointer}#eyf-library-delete-dialog #eyf-library-delete-confirm{border-color:#b42318!important;background:#b42318!important;color:#fff!important}#eyf-library-delete-dialog :focus-visible{outline:3px solid #789cac!important;outline-offset:3px}
  @media(max-width:650px){#eyf-library-dialog{padding:20px;width:94vw;border-radius:16px;max-height:92dvh}.eyf-library-head{gap:10px}.eyf-library-head h2{font-size:23px!important}.eyf-library-head p{font-size:12px}#eyf-library-results{grid-template-columns:1fr}.eyf-library-toolbar{grid-template-columns:1fr auto}.eyf-library-field:first-child{grid-column:1/-1}.eyf-library-card{padding:17px}.eyf-library-card footer{flex-wrap:wrap}}
  `;

  function create(options = {}) {
    const doc = options.document || global.document;
    const bridge = () => options.bridge || global.CertBridge;
    const cryptoProvider = () => options.crypto || global.EyfVaultCrypto;
    const idb = options.indexedDB === undefined ? global.indexedDB : options.indexedDB;
    let dialog, results, countNode, statusNode, searchInput, filterInput, refreshButton, moreButton, waitingControls, cancelWait, checkWait, deleteDialog, deleteDetails, deleteConfirm, deleteCancel;
    let entries = [], refreshTicket = 0, databasePromise, activeOperation = null, loaded = false, unavailable = false, visibleLimit = 200;
    const deletedLots = new Set();

    function setStatus(message, kind = 'info') {
      if (statusNode) { statusNode.textContent = message; statusNode.dataset.kind = kind; }
    }
    function operation(name) {
      activeOperation = name;
      if (refreshButton) refreshButton.disabled = !!name;
      if (moreButton) moreButton.disabled = !!name;
      if (results) for (const button of results.querySelectorAll('button[data-action]')) button.disabled = !!name || button.dataset.unavailable === 'true';
      if (results) results.setAttribute('aria-busy', String(!!name));
    }
    function requireCrypto() {
      const provider = cryptoProvider();
      if (!provider || typeof provider.encrypt !== 'function' || typeof provider.decrypt !== 'function')
        throw new Error('Abre el generador con tu clave para acceder a la biblioteca protegida.');
      return provider;
    }
    function requireBridge() {
      const client = bridge();
      if (!client || typeof client.listLibrary !== 'function') throw new Error('La conexión con la biblioteca todavía no está disponible.');
      return client;
    }
    function emit(stage, lote) {
      doc.dispatchEvent(new global.CustomEvent('eyflibrary:archive', { detail: { stage, lote } }));
    }
    function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
    function safeName(value) {
      const name = String(value || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 160);
      if (!/\.(pptx|pdf)$/i.test(name)) throw new Error('La biblioteca admite certificados en PowerPoint o PDF.');
      return name;
    }
    function validateMetadata(meta) {
      if (!object(meta) || meta.v !== 1 || !ID.test(meta.lote || '') || !object(meta.batch) || meta.batch.lote !== meta.lote || !object(meta.batch.registros))
        throw new Error('Un registro de la biblioteca tiene un formato incompatible.');
      const records = Object.entries(meta.batch.registros);
      if (!records.length || records.some(([id, record]) => !ID.test(id) || !object(record) || typeof record.n !== 'string' || !/^\*{3}\d{1,3}$/.test(record.d || '')))
        throw new Error('Un registro de la biblioteca no cumple el formato seguro.');
      if (!object(meta.file) || meta.file.path !== 'biblioteca/archivos/' + meta.lote + '.eyf' || !Number.isInteger(meta.file.size) || meta.file.size < 1 || meta.file.size > MAX_FILE || !/^[a-f0-9]{64}$/.test(meta.file.sha256 || ''))
        throw new Error('Los datos del archivo protegido no son válidos.');
      safeName(meta.file.name);
      return meta;
    }
    function database() {
      if (!idb) return Promise.reject(new Error('No hay recuperación local disponible.'));
      if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
        const request = idb.open('EyfEncryptedLibrary', 1);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('drafts')) request.result.createObjectStore('drafts', { keyPath: 'lote' }); };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error('No se pudo abrir la recuperación local cifrada.'));
        request.onblocked = () => reject(new Error('La recuperación local está siendo actualizada en otra pestaña.'));
      });
      return databasePromise;
    }
    async function journal(operation, value) {
      const db = await database();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', operation === 'all' ? 'readonly' : 'readwrite'), store = tx.objectStore('drafts');
        const request = operation === 'put' ? store.put(value) : operation === 'delete' ? store.delete(value) : store.getAll();
        let result;
        request.onsuccess = () => { result = request.result; };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(new Error('No se pudo guardar la recuperación local cifrada.'));
        tx.onabort = () => reject(new Error('La recuperación local fue interrumpida.'));
      });
    }
    async function digest(bytes) {
      return Array.from(new Uint8Array(await global.crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
    }
    function begin(batch) {
      if (!batch || !ID.test(batch.lote || '')) throw new Error('El lote no es válido.');
      return true;
    }
    async function archive(batch, blob, filename, extra = {}) {
      const provider = requireCrypto(), client = requireBridge();
      begin(batch);
      if (!(blob instanceof global.Blob) || !blob.size || blob.size > MAX_FILE) throw new Error('El archivo debe pesar entre 1 byte y 8 MB para guardarse en la biblioteca.');
      if (typeof batch.branch !== 'string' || !batch.branch.startsWith('certificados/lote-')) throw new Error('Primero debe prepararse la rama del lote.');
      const name = safeName(filename), records = Object.values(batch.registros || {});
      emit('encrypting', batch.lote);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const artifactEnvelope = await provider.encrypt(bytes);
      const meta = validateMetadata({
        v: 1, lote: batch.lote, creado: batch.creado, archivedAt: new Date().toISOString(),
        names: records.map(record => String(record.n)), course: String(records[0] && records[0].c || ''),
        template: String(extra.template || ''), instructor: String(records[0] && records[0].i || ''),
        date: String(records[0] && records[0].f || ''), count: records.length,
        batch: { lote: batch.lote, creado: batch.creado, registros: batch.registros },
        ...(batch.publicPayload?{publicPayload:batch.publicPayload,publicIndex:batch.publicIndex,verificationUrls:batch.verificationUrls}:{}),
        file: { path: 'biblioteca/archivos/' + batch.lote + '.eyf', name, mime: blob.type || (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), size: bytes.byteLength, sha256: await digest(bytes) }
      });
      const metadataEnvelope = await provider.encrypt(encoder.encode(JSON.stringify(meta)));
      const draft = { lote: batch.lote, branch: batch.branch, createdAt: Date.now(), metadataEnvelope, artifactEnvelope };
      let localSaved = false;
      try { await journal('put', draft); localSaved = true; } catch (_) { /* La copia principal sigue siendo la nube. */ }
      emit('saving', batch.lote);
      try {
        await client.stageArchive(batch, metadataEnvelope, artifactEnvelope);
      } catch (_) {
        emit('error', batch.lote);
        throw new Error(localSaved
          ? 'El archivo quedó protegido para recuperación. Revisa la conexión y abre Biblioteca para continuar este mismo lote.'
          : 'No se pudo guardar el archivo en línea. Mantén esta pestaña abierta y vuelve a intentarlo; todavía no se entregaron certificados.');
      }
      emit('saved', batch.lote);
      return meta;
    }
    async function markPublished(lote) {
      if (!ID.test(lote || '')) return;
      try { await journal('delete', lote); } catch (_) { /* El archivo ya está confirmado en la nube. */ }
      entries = entries.filter(entry => !deletedLots.has(entry.meta.lote)).map(entry => entry.meta.lote === lote ? { ...entry, pending: false, branch: null, draft: null } : entry);
      if (results) render();
    }
    async function readEntries(list, provider, pending = false) {
      const client = requireBridge(), loaded = []; let cursor = 0, failed = 0, transportError = null;
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => {
        while (cursor < list.length) {
          const item = list[cursor++];
          try {
            if (!item || !/^[a-f0-9]{40}$/i.test(item.sha || '') || !/^biblioteca\/entradas\/[A-Z0-9]{4}\.eyf$/.test(item.path || '')) throw new Error('Entrada no válida');
            let envelope;try { envelope = await client.readLibraryBlob(item.sha); } catch (error) { transportError = error; throw error; }
            const meta = validateMetadata(JSON.parse(decoder.decode(await provider.decrypt(envelope))));
            if (item.path !== 'biblioteca/entradas/' + meta.lote + '.eyf') throw new Error('Código diferente');
            loaded.push({ meta, pending, branch: item.branch || null, metadataSha: item.sha });
          } catch (_) { failed++; }
        }
      }));
      return { loaded, failed, transportError };
    }
    async function refresh() {
      mount(); if (activeOperation) return;
      const ticket = ++refreshTicket; let accessReady = false;
      operation('refresh'); setStatus('Consultando tu biblioteca protegida…');
      try {
        const provider = requireCrypto(), client = requireBridge();
        accessReady = true;
        const index = await client.listLibrary({ withPublished: true });
        const cloudIndex = Array.isArray(index) ? index : index.entries;
        const publishedLots = new Set(Array.isArray(index) ? [] : index.publishedLots);
        const cloudLots = new Set(cloudIndex.map(item => item.path.slice(-8,-4)));
        const cloud = await readEntries(cloudIndex, provider);
        if (cloud.transportError) throw cloud.transportError;
        let pending = { loaded: [], failed: 0 }, pendingUnavailable = false;
        if (typeof client.listPendingLibrary === 'function') {
          try { pending = await readEntries(await client.listPendingLibrary(), provider, true); }
          catch (error) { if (loaded) throw error; pendingUnavailable = true; }
        }
        if (pending.transportError) throw pending.transportError;
        let drafts = [];
        try { drafts = await journal('all'); } catch (_) { /* Dispositivo sin almacenamiento local. */ }
        const local = []; let localFailures = 0;
        for (const draft of drafts || []) {
          if (deletedLots.has(draft.lote)) continue;
          try {
            const meta = validateMetadata(JSON.parse(decoder.decode(await provider.decrypt(draft.metadataEnvelope))));
            if (draft.lote !== meta.lote || !draft.branch || !draft.artifactEnvelope) throw new Error('Borrador incompatible');
            if (publishedLots.has(meta.lote) && !cloudLots.has(meta.lote)) { try { await journal('delete', meta.lote); } catch (_) {} continue; }
            local.push({ meta, pending: true, branch: draft.branch, draft });
          } catch (_) { localFailures++; }
        }
        if (ticket !== refreshTicket) return;
        // La nube publicada tiene prioridad sobre una recuperación local o una rama antigua.
        const unique = new Map();
        for (const entry of [...local, ...pending.loaded, ...cloud.loaded]) {
          if (deletedLots.has(entry.meta.lote)) continue;
          const old = unique.get(entry.meta.lote);
          unique.set(entry.meta.lote, old && old.draft && entry.pending ? { ...entry, draft: old.draft } : entry);
        }
        if (pendingUnavailable && !unique.size) throw new Error('No se pudieron consultar las emisiones pendientes. Vuelve a intentar.');
        entries = [...unique.values()].sort((a, b) => String(b.meta.creado).localeCompare(String(a.meta.creado)));
        const failures = cloud.failed + pending.failed + localFailures;
        loaded = !(failures && !entries.length); unavailable = !loaded;
        render();
        setStatus(failures
          ? `${entries.length} emisiones disponibles. ${failures} entradas no se pudieron abrir con esta clave o están dañadas.`
          : `${entries.length} emisiones disponibles${pendingUnavailable ? '. No se pudieron consultar las emisiones pendientes; vuelve a actualizar.' : '. Tus archivos permanecen cifrados en línea.'}`, failures ? 'error' : 'info');
      } catch (error) {
        if (ticket === refreshTicket) {
          if (!accessReady) { entries = []; loaded = false; visibleLimit = 200; }
          unavailable = !loaded; render();
          const message = error && error.message || 'Revisa la conexión y vuelve a intentar.';
          setStatus(loaded ? 'Mostrando la última consulta; no se pudo actualizar. ' + message : 'No se pudo consultar la biblioteca. ' + message, 'error');
        }
      } finally { if (ticket === refreshTicket) operation(null); }
    }
    function normalized(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es'); }
    function matches(entry) {
      const meta = entry.meta, query = normalized(searchInput.value).trim();
      if (filterInput.value === 'published' && entry.pending || filterInput.value === 'pending' && !entry.pending) return false;
      if (!query) return true;
      const records = Object.entries(meta.batch.registros);
      return normalized([meta.lote, meta.course, meta.date, meta.creado, meta.instructor, meta.template,
        ...records.flatMap(([id, row]) => [row.n, row.c, row.i, row.f, row.r || '', meta.lote + '-' + id])].join(' ')).includes(query);
    }
    function element(tag, className, text) {
      const el = doc.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el;
    }
    function formatDate(date) {
      const value = new Date(date);
      return Number.isNaN(value.getTime()) ? 'Fecha no disponible' : new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(value);
    }
    function verificationURL(code, stored) {
      try {
        const client = requireBridge(), value = client.CONFIG && client.CONFIG.baseURL;
        if (typeof value !== 'string' || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return null;
        const url = new global.URL(value);
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return null;
        if (url.username || url.password || url.search || url.hash || !url.pathname.endsWith('/')) return null;
        url.searchParams.set('c', code);
        if(stored){
          const saved=new global.URL(stored),trusted=[url,'https://grupo-eyf.pages.dev/','https://quirogadavidsantiago2-lang.github.io/verificar/'].map(value=>new global.URL(value));
          if(saved.username||saved.password||!trusted.some(base=>saved.origin===base.origin&&saved.pathname===base.pathname)||saved.search!==url.search||!/^#k=[A-Za-z0-9_-]{43}$/.test(saved.hash))return null;
          return saved.href; // conserva el destino y la clave del certificado original
        }
        return url.href;
      } catch (_) { return null; }
    }
    async function copyCode(code, link, manual, protectedRecord = false) {
      if (activeOperation) return;
      if (protectedRecord && !link) { setStatus('El enlace privado no está disponible. Actualiza la biblioteca antes de compartir este certificado.', 'error'); return; }
      operation('copy');
      try {
        requireCrypto();
        if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) || !global.navigator.clipboard || typeof global.navigator.clipboard.writeText !== 'function') throw new Error('Portapapeles no disponible.');
        await global.navigator.clipboard.writeText(protectedRecord ? link : code);
        setStatus(protectedRecord?'Enlace privado de verificación copiado. Compártelo solo con quien deba consultar el certificado.':'Código ' + code + ' copiado.');
      } catch (_) {
        if (protectedRecord && manual) {
          manual.hidden = false;const input = manual.querySelector('input');input.focus();input.select();
          setStatus('No se pudo copiar automáticamente. El enlace completo está seleccionado abajo: cópialo manualmente y conserva la parte que empieza por #k= para abrir el certificado.', 'error');
        } else setStatus('No se pudo copiar automáticamente. Selecciona el código visible ' + code + ' y cópialo manualmente.', 'error');
      }
      finally { operation(null); }
    }
    function certificateDetails(entry) {
      const meta = entry.meta, records = Object.entries(meta.batch.registros), details = element('details', 'eyf-library-certificates');
      details.append(element('summary', '', 'Ver ' + records.length + (records.length === 1 ? ' certificado' : ' certificados')));
      if (entry.pending) details.append(element('p', 'eyf-library-verify-note', 'La verificación estará disponible cuando termine la publicación.'));
      const list = element('ul', 'eyf-library-certificate-list'); let rendered = false; details.append(list);
      details.addEventListener('toggle', () => {
        if (!details.open || rendered || !details.isConnected) return;
        rendered = true;
        for (const [id, row] of records) {
          const code = meta.lote + '-' + id, item = element('li', 'eyf-library-certificate'); item.dataset.code = code;
          item.append(element('strong', '', row.n));
          const data = element('div', 'eyf-library-certificate-data'); data.append(element('span', '', 'Documento ' + row.d), element('span', '', row.r || 'Sin Rgi'));
          const actions = element('div', 'eyf-library-certificate-actions'); actions.append(element('code', 'eyf-library-code', code));
          const stored=meta.verificationUrls&&meta.verificationUrls[id],protectedRecord=!!stored||!!(meta.publicPayload&&meta.publicPayload.v===2),verified=protectedRecord?(typeof stored==='string'&&stored?verificationURL(code,stored):null):verificationURL(code);
          let manual = null;
          if (protectedRecord && verified) {
            manual = element('div', 'eyf-library-manual-link');manual.hidden = true;
            const label = element('label', '', 'Enlace privado completo'),input = element('input');input.type = 'text';input.readOnly = true;input.autocomplete = 'off';input.spellcheck = false;input.value = verified;input.id = 'eyf-manual-link-' + code;label.htmlFor = input.id;input.setAttribute('aria-label', 'Enlace completo de verificación ' + code);manual.append(label,input);
          }
          const copy = element('button', '', protectedRecord?'Copiar enlace de verificación':'Copiar código'); copy.type = 'button'; copy.dataset.action = 'copy';copy.dataset.unavailable=String(protectedRecord&&!verified); copy.disabled = !!activeOperation || protectedRecord&&!verified; copy.setAttribute('aria-label', (protectedRecord?'Copiar enlace de verificación ':'Copiar código ') + code); copy.onclick = () => void copyCode(code,verified,manual,protectedRecord); actions.append(copy);
          if (entry.pending === false) {
            const url = verified;
            if (url) { const link = element('a', 'eyf-library-verify', 'Abrir verificación'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label', 'Abrir verificación del código ' + code); actions.append(link); }
            else actions.append(element('span', 'eyf-library-verify-note', protectedRecord?'Enlace privado no disponible. Actualiza la biblioteca.':'Verificación no disponible: revisa la URL del verificador.'));
          }
          item.append(data, actions);if(manual)item.append(manual); list.append(item);
        }
      });
      return details;
    }
    let conversionPromise;
    function conversion() {
      if (global.EyfFileConversion) return Promise.resolve(global.EyfFileConversion);
      if (!conversionPromise) conversionPromise = new Promise((resolve, reject) => {
        const tag = doc.createElement('script'); tag.src = 'conversion-archivos.js?v=1';
        tag.onload = () => global.EyfFileConversion ? resolve(global.EyfFileConversion) : reject(Error('El conversor no está disponible.'));
        tag.onerror = () => { tag.remove(); reject(Error('No se pudo cargar el conversor. Actualiza la página.')); };
        doc.head.append(tag);
      }).catch(error => { conversionPromise = null; throw error; });
      return conversionPromise;
    }
    async function download(entry, button, format) {
      if (activeOperation) return;
      let client, provider;
      try { client = requireBridge(); provider = requireCrypto(); }
      catch (error) { setStatus(error && error.message || 'No se pudo abrir la biblioteca.', 'error'); return; }
      operation('download');
      const controller = new global.AbortController();
      let cancelled = false, rejectCancellation;
      const cancellation = new Promise((_, reject) => { rejectCancellation = reject; });
      waitingControls.hidden = false;
      checkWait.hidden = true;
      checkWait.onclick = () => { if (typeof client.checkPublicationNow === 'function') client.checkPublicationNow(); };
      cancelWait.onclick = () => { cancelled = true; controller.abort(); if (typeof client.cancel === 'function') client.cancel(); rejectCancellation(new Error('Espera cancelada. No se descargaron archivos; puedes continuar el lote desde la biblioteca.')); };
      try {
        setStatus(entry.pending ? 'Recuperando el mismo lote, sin generar nuevos códigos ni números Rgi…' : 'Comprobando el registro y preparando tu archivo…');
        if (typeof client.resumeArchived !== 'function') throw new Error('Falta la comprobación de publicación. Actualiza el generador.');
        await Promise.race([client.resumeArchived(entry.meta, entry.branch, entry.draft ? { metadataEnvelope: entry.draft.metadataEnvelope, artifactEnvelope: entry.draft.artifactEnvelope } : undefined, { signal: controller.signal }), cancellation]);
        if (cancelled) return;
        const envelope = await client.readLibraryFile(entry.meta.file.path);
        const bytes = new Uint8Array(await provider.decrypt(envelope));
        if (cancelled) return;
        if (bytes.byteLength !== entry.meta.file.size || await digest(bytes) !== entry.meta.file.sha256) throw new Error('El archivo no coincide con el original. No se descargó.');
        if (cancelled) return;
        let blob = new global.Blob([bytes], { type: entry.meta.file.mime });
        let filename = safeName(entry.meta.file.name);
        if (format) {
          setStatus('Convirtiendo el archivo en este equipo…');
          const converter = await conversion();
          blob = format === 'pdf' ? await converter.toPDF(blob) : await converter.toPowerPoint(blob, (n, total) => setStatus('Convirtiendo página ' + n + ' de ' + total + '…'));
          filename = filename.replace(/\.(pptx|pdf)$/i, '') + '.' + format;
        }
        const url = global.URL.createObjectURL(blob), link = doc.createElement('a');
        link.href = url; link.download = filename; link.hidden = true; doc.body.append(link); link.click(); link.remove();
        global.setTimeout(() => global.URL.revokeObjectURL(url), 2000);
        await markPublished(entry.meta.lote);
        setStatus('Archivo descargado desde tu biblioteca. Se conservaron sus códigos y números de registro.');
      } catch (error) { setStatus(error && error.message || 'No se pudo recuperar el archivo. Intenta de nuevo.', 'error'); }
      finally { operation(null); waitingControls.hidden = true; cancelWait.onclick = null; checkWait.onclick = null; }
    }
    function confirmDeletion(entry) {
      const meta = entry.meta, client = bridge(); deleteDetails.replaceChildren();
      for (const [label, value] of [['Lote', meta.lote], ['Curso', meta.course || 'Certificados de formación'], ['Archivo', safeName(meta.file.name)], ['Certificados', Object.keys(meta.batch.registros).length], ['Fecha', formatDate(meta.creado)], ['Repositorio', client && client.CONFIG && client.CONFIG.owner && client.CONFIG.repo ? client.CONFIG.owner + '/' + client.CONFIG.repo : 'Repositorio conectado']]) {
        const row = element('div'); row.append(element('dt', '', label), element('dd', '', String(value))); deleteDetails.append(row);
      }
      return new Promise(resolve => {
        const finish = answer => { deleteDialog.oncancel = null; deleteConfirm.onclick = null; deleteCancel.onclick = null; deleteDialog.close(); resolve(answer); };
        deleteConfirm.onclick = () => finish(true); deleteCancel.onclick = () => finish(false);
        deleteDialog.oncancel = event => { event.preventDefault(); finish(false); };
        deleteDialog.showModal(); deleteCancel.focus();
      });
    }
    async function remove(entry, button) {
      if (activeOperation || entry.pending !== false) return;
      operation('confirm-delete'); let confirmed = false;
      try {
        confirmed = await confirmDeletion(entry);
        if (!confirmed) return;
        requireCrypto(); const client = requireBridge();
        if (typeof client.deleteLibrary !== 'function') throw new Error('La eliminación todavía no está disponible. Actualiza el generador.');
        operation('delete'); ++refreshTicket;
        setStatus('Eliminando la copia protegida y su ficha de la biblioteca…');
        const outcome = await client.deleteLibrary(entry.meta, { metadataSha: entry.metadataSha, onProgress: progress => {
          const message = typeof progress === 'string' ? progress : progress && progress.message;
          if (message) setStatus(String(message));
        } });
        if (!outcome || outcome.removed !== true) throw new Error('Todavía no se confirmó la eliminación. La copia sigue visible; actualiza la biblioteca antes de intentar otra vez.');
        deletedLots.add(entry.meta.lote);
        await markPublished(entry.meta.lote);
        entries = entries.filter(item => item.meta.lote !== entry.meta.lote); render();
        setStatus('Copia y ficha eliminadas de la biblioteca. Los certificados siguen siendo verificables.');
      } catch (error) { setStatus(error && error.message || 'No se pudo eliminar la copia. Sigue disponible en la biblioteca; vuelve a intentarlo.', 'error'); }
      finally { operation(null); if (confirmed && deletedLots.has(entry.meta.lote)) refreshButton.focus(); else if (button && button.isConnected) button.focus(); }
    }
    function render(append = false) {
      const previousCount = append ? results.querySelectorAll('.eyf-library-card').length : 0;
      if (!append) results.replaceChildren();
      const matchesEntries = entries.filter(matches), visible = matchesEntries.slice(0, visibleLimit), count = visible.reduce((sum, entry) => sum + Object.keys(entry.meta.batch.registros).length, 0), total = matchesEntries.reduce((sum, entry) => sum + Object.keys(entry.meta.batch.registros).length, 0);
      if (countNode) countNode.textContent = unavailable ? 'Consulta no disponible' : 'Mostrando ' + visible.length + ' de ' + matchesEntries.length + (matchesEntries.length === 1 ? ' emisión' : ' emisiones') + ' · ' + count + ' de ' + total + (total === 1 ? ' certificado' : ' certificados');
      if (moreButton) { moreButton.hidden = unavailable || visible.length >= matchesEntries.length; if (!moreButton.hidden) { const next = Math.min(200, matchesEntries.length - visible.length); moreButton.textContent = 'Ver ' + next + (next === 1 ? ' emisión más' : ' emisiones más'); } }
      if (!visible.length) {
        const empty = element('div', 'eyf-library-empty');
        empty.dataset.state = unavailable ? 'unavailable' : entries.length ? 'no-matches' : 'empty';
        empty.append(element('strong', '', unavailable ? 'Biblioteca temporalmente no disponible' : entries.length ? 'No encontramos coincidencias' : 'Tu biblioteca comienza con la próxima emisión'),
          element('span', '', unavailable ? 'No pudimos cargar tus emisiones. Reintenta la consulta; esto no significa que se hayan eliminado archivos.' : entries.length ? 'Prueba con un nombre, curso, fecha, código o Rgi diferente.' : 'Los próximos certificados se guardarán cifrados aquí. Las emisiones anteriores sin archivo archivado no aparecen todavía.'));
        if (unavailable) { const retry = element('button', '', 'Reintentar consulta'); retry.id = 'eyf-library-retry'; retry.type = 'button'; retry.dataset.action = 'retry'; retry.disabled = !!activeOperation; retry.onclick = () => void refresh(); empty.append(retry); }
        results.append(empty); return;
      }
      for (const entry of visible.slice(previousCount)) {
        const meta = entry.meta, card = element('article', 'eyf-library-card'), fileType = /\.pdf$/i.test(meta.file.name) ? 'PDF' : 'PowerPoint'; card.dataset.lote = meta.lote;
        const badge = element('span', 'eyf-library-badge', entry.pending ? 'Pendiente de publicación' : 'Guardado en línea'); badge.dataset.pending = String(entry.pending);
        card.append(badge, element('h3', '', meta.course || 'Certificados de formación'));
        const rows = Object.values(meta.batch.registros), names = rows.map(row => row.n);
        card.append(element('p', '', formatDate(meta.creado) + ' · Lote ' + meta.lote + ' · ' + rows.length + (rows.length === 1 ? ' certificado' : ' certificados')));
        const namesText = names.slice(0, 4).join(' · ') + (names.length > 4 ? ' · +' + (names.length - 4) + ' personas' : '');
        card.append(element('p', 'eyf-library-names', namesText));
        card.append(element('p', 'eyf-library-filename', 'Archivo: ' + safeName(meta.file.name)), certificateDetails(entry));
        if (fileType === 'PDF' && entry.pending === false) card.append(element('p', 'eyf-library-verify-note', 'Al convertir a PowerPoint, cada página se guarda como imagen.'));
        const footer = element('footer');
        footer.append(element('span', '', fileType + ' · ' + Math.max(1, Math.round(meta.file.size / 1024)) + ' KB'));
        const button = element('button', '', entry.pending ? 'Continuar y descargar' : 'Descargar ' + (fileType === 'PDF' ? 'PDF' : 'PowerPoint'));
        button.type = 'button'; button.dataset.action = entry.pending ? 'resume' : 'download'; button.disabled = !!activeOperation; button.onclick = () => void download(entry, button);
        const actions = element('div', 'eyf-library-file-actions'); actions.append(button);
        if (entry.pending === false) {
          const alternate = fileType === 'PDF' ? 'pptx' : 'pdf';
          const convert = element('button', '', 'Descargar ' + (alternate === 'pdf' ? 'PDF' : 'PowerPoint'));
          convert.type = 'button'; convert.dataset.action = 'convert'; convert.disabled = !!activeOperation;
          convert.title = alternate === 'pptx' ? 'Cada página se convierte en una diapositiva como imagen.' : 'Convierte una copia del PowerPoint a PDF.';
          convert.onclick = () => void download(entry, convert, alternate); actions.append(convert);
          const removeButton = element('button', '', 'Eliminar'); removeButton.type = 'button'; removeButton.dataset.action = 'delete'; removeButton.disabled = !!activeOperation;
          removeButton.setAttribute('aria-label', 'Eliminar de la biblioteca el lote ' + meta.lote); removeButton.onclick = () => void remove(entry, removeButton); actions.append(removeButton);
        }
        footer.append(actions); card.append(footer); results.append(card);
      }
    }
    function mount() {
      if (dialog) return dialog;
      if (!doc.body) return null;
      if (!doc.getElementById('eyf-library-style')) { const style = doc.createElement('style'); style.id = 'eyf-library-style'; style.textContent = CSS; doc.head.append(style); }
      dialog = element('dialog'); dialog.id = 'eyf-library-dialog'; dialog.setAttribute('aria-labelledby', 'eyf-library-title');
      const header = element('div', 'eyf-library-head'), heading = element('div'), title = element('h2', '', 'Biblioteca de certificados'); title.id = 'eyf-library-title';
      heading.append(title, element('p', '', 'Busca tus emisiones y vuelve a descargar sus archivos desde cualquier equipo. Tu clave protege el índice y los documentos.'));
      const headActions = element('div'); headActions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;';
      const lockButton = element('button', '', 'Bloquear'); lockButton.type = 'button'; lockButton.id = 'eyf-library-lock'; lockButton.onclick = () => global.location.reload();
      const closeButton = element('button', '', 'Cerrar'); closeButton.type = 'button'; closeButton.id = 'eyf-library-close'; closeButton.onclick = close;
      headActions.append(lockButton, closeButton); header.append(heading, headActions); dialog.append(header);
      const toolbar = element('div', 'eyf-library-toolbar'), searchField = element('div', 'eyf-library-field'), searchLabel = element('label', '', 'Buscar certificados');
      searchLabel.htmlFor = 'eyf-library-search'; searchInput = element('input'); searchInput.id = 'eyf-library-search'; searchInput.type = 'search'; searchInput.placeholder = 'Nombre, curso, código, Rgi o fecha'; searchInput.autocomplete = 'off'; searchInput.oninput = () => { visibleLimit = 200; render(); }; searchField.append(searchLabel, searchInput);
      const filterField = element('div', 'eyf-library-field'), filterLabel = element('label', '', 'Estado'); filterLabel.htmlFor = 'eyf-library-filter';
      filterInput = element('select'); filterInput.id = 'eyf-library-filter';
      for (const [value, label] of [['all', 'Todas las emisiones'], ['published', 'Guardadas en línea'], ['pending', 'Por continuar']]) { const option = element('option', '', label); option.value = value; filterInput.append(option); }
      filterInput.onchange = () => { visibleLimit = 200; render(); }; filterField.append(filterLabel, filterInput);
      refreshButton = element('button', '', 'Actualizar'); refreshButton.type = 'button'; refreshButton.id = 'eyf-library-refresh'; refreshButton.onclick = () => void refresh();
      toolbar.append(searchField, filterField, refreshButton); dialog.append(toolbar);
      statusNode = element('p'); statusNode.id = 'eyf-library-status'; statusNode.setAttribute('role', 'status'); statusNode.setAttribute('aria-live', 'polite'); dialog.append(statusNode);
      waitingControls = element('div'); waitingControls.id = 'eyf-library-wait'; waitingControls.hidden = true; waitingControls.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px;';
      checkWait = element('button', '', 'Comprobar ahora'); checkWait.type = 'button'; checkWait.id = 'eyf-library-check';
      cancelWait = element('button', '', 'Cancelar espera'); cancelWait.type = 'button'; cancelWait.id = 'eyf-library-cancel'; waitingControls.append(checkWait); dialog.append(waitingControls);
      countNode = element('p'); countNode.id = 'eyf-library-count'; countNode.setAttribute('role', 'status'); countNode.setAttribute('aria-live', 'polite'); countNode.setAttribute('aria-atomic', 'true'); dialog.append(countNode);
      results = element('div'); results.id = 'eyf-library-results'; dialog.append(results);
      moreButton = element('button', '', 'Ver 200 emisiones más'); moreButton.id = 'eyf-library-more'; moreButton.type = 'button'; moreButton.hidden = true; moreButton.setAttribute('aria-controls', results.id);
      moreButton.onclick = () => {
        if (activeOperation || moreButton.hidden) return;
        const previous = results.querySelectorAll('.eyf-library-card').length; visibleLimit += 200; render(true);
        const heading = results.querySelectorAll('.eyf-library-card h3')[previous]; if (heading) { heading.tabIndex = -1; heading.focus(); }
      }; dialog.append(moreButton);
      dialog.append(element('p', 'eyf-library-safety', 'Solo se muestran archivos que tu clave puede abrir. La descarga comprueba la publicación y la integridad del original. Bloquear vuelve a solicitar tu clave y elimina el acceso de esta página.'));
      doc.body.append(dialog);
      deleteDialog = element('dialog'); deleteDialog.id = 'eyf-library-delete-dialog'; deleteDialog.setAttribute('aria-labelledby', 'eyf-library-delete-title'); deleteDialog.setAttribute('aria-describedby', 'eyf-library-delete-description');
      const deleteTitle = element('h2', '', 'Eliminar de la biblioteca'); deleteTitle.id = 'eyf-library-delete-title';
      const description = element('p', '', 'Se eliminarán la copia del archivo y su ficha de la biblioteca. Los certificados seguirán siendo verificables. GitHub conserva versiones anteriores en el historial.'); description.id = 'eyf-library-delete-description';
      deleteDetails = element('dl'); const deleteActions = element('div', 'eyf-library-delete-actions');
      deleteCancel = element('button', '', 'Conservar archivo'); deleteCancel.type = 'button'; deleteCancel.id = 'eyf-library-delete-cancel';
      deleteConfirm = element('button', '', 'Eliminar copia'); deleteConfirm.type = 'button'; deleteConfirm.id = 'eyf-library-delete-confirm';
      deleteActions.append(deleteCancel, deleteConfirm); deleteDialog.append(deleteTitle, description, deleteDetails, deleteActions); doc.body.append(deleteDialog);
      const button = element('button', '', 'Biblioteca'); button.type = 'button'; button.id = 'eyf-library-open'; button.onclick = () => void open();
      (doc.querySelector('.brandbar') || doc.body).append(button); render();
      return dialog;
    }
    async function open() { mount(); visibleLimit = 200; render(); if (!dialog.open) dialog.showModal(); searchInput.focus(); await refresh(); }
    function close() { if (dialog && dialog.open) dialog.close(); }
    function pendingCount() { return entries.filter(entry => entry.pending).length; }
    return Object.freeze({ mount, begin, archive, refresh, markPublished, open, close, pendingCount });
  }
  const library = create(); global.EyfLibrary = Object.freeze({ ...library, create });
  if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', () => library.mount(), { once: true });
  else library.mount();
})(window);
