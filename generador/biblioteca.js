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
  .eyf-library-toolbar{display:grid;grid-template-columns:minmax(220px,1fr) 180px auto;gap:12px;align-items:end;margin-bottom:16px}.eyf-library-field label{display:block;font-size:12px;font-weight:600;margin-bottom:6px}.eyf-library-field input,.eyf-library-field select{width:100%;height:42px;margin:0!important;border:1px solid #cbd8e0!important;border-radius:9px!important;padding:9px 12px!important;background:#fff!important;color:#163246!important;font:14px EyfSans,system-ui!important}
  #eyf-library-status{font-size:13px;color:#657987;margin:8px 0 16px;min-height:20px}#eyf-library-status[data-kind=error]{color:#b42318}#eyf-library-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}#eyf-library-wait[hidden]{display:none!important}
  .eyf-library-card{border:1px solid #dde6eb;background:#fff;border-radius:14px;padding:20px;min-width:0}.eyf-library-card h3{margin:10px 0 7px;color:#102e42;font:600 17px/1.35 EyfSans,system-ui;overflow-wrap:anywhere}.eyf-library-badge{display:inline-flex;padding:4px 8px;background:#e8f3ec;color:#276346;border-radius:5px;font-size:10px;font-weight:600;letter-spacing:.4px;text-transform:uppercase}.eyf-library-badge[data-pending=true]{background:#fff1d8;color:#805b17}.eyf-library-card p{font-size:12px;color:#657987;margin:6px 0;overflow-wrap:anywhere}.eyf-library-names{color:#35576b!important;line-height:1.6}.eyf-library-card footer{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #e4ebef;padding-top:14px;margin-top:14px}.eyf-library-card footer span{font-size:11px;color:#657987}.eyf-library-empty{grid-column:1/-1;text-align:center;padding:45px 20px;border:1px dashed #bacbd5;border-radius:14px;color:#657987;background:#fff}.eyf-library-empty strong{display:block;color:#163246;font-size:17px;margin-bottom:7px}.eyf-library-safety{font-size:11px;color:#657987;border-top:1px solid #dce6eb;margin:22px 0 0;padding-top:14px}
  #eyf-library-dialog :focus-visible{outline:3px solid #789cac!important;outline-offset:3px}
  @media(max-width:650px){#eyf-library-dialog{padding:20px;width:94vw;border-radius:16px;max-height:92dvh}.eyf-library-head{gap:10px}.eyf-library-head h2{font-size:23px!important}.eyf-library-head p{font-size:12px}#eyf-library-results{grid-template-columns:1fr}.eyf-library-toolbar{grid-template-columns:1fr auto}.eyf-library-field:first-child{grid-column:1/-1}.eyf-library-card{padding:17px}.eyf-library-card footer{flex-wrap:wrap}}
  `;

  function create(options = {}) {
    const doc = options.document || global.document;
    const bridge = () => options.bridge || global.CertBridge;
    const cryptoProvider = () => options.crypto || global.EyfVaultCrypto;
    const idb = options.indexedDB === undefined ? global.indexedDB : options.indexedDB;
    let dialog, results, statusNode, searchInput, filterInput, refreshButton, waitingControls, cancelWait, checkWait;
    let entries = [], refreshTicket = 0, databasePromise, activeDownload = false;

    function setStatus(message, kind = 'info') {
      if (statusNode) { statusNode.textContent = message; statusNode.dataset.kind = kind; }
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
      entries = entries.map(entry => entry.meta.lote === lote ? { ...entry, pending: false, branch: null, draft: null } : entry);
      if (results) render();
    }
    async function readEntries(list, provider, pending = false) {
      const client = requireBridge(), loaded = []; let cursor = 0, failed = 0;
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => {
        while (cursor < list.length) {
          const item = list[cursor++];
          try {
            if (!item || !/^[a-f0-9]{40}$/i.test(item.sha || '') || !/^biblioteca\/entradas\/[A-Z0-9]{4}\.eyf$/.test(item.path || '')) throw new Error('Entrada no válida');
            const envelope = await client.readLibraryBlob(item.sha);
            const meta = validateMetadata(JSON.parse(decoder.decode(await provider.decrypt(envelope))));
            if (item.path !== 'biblioteca/entradas/' + meta.lote + '.eyf') throw new Error('Código diferente');
            loaded.push({ meta, pending, branch: item.branch || null });
          } catch (_) { failed++; }
        }
      }));
      return { loaded, failed };
    }
    async function refresh() {
      mount(); const ticket = ++refreshTicket;
      refreshButton.disabled = true; setStatus('Consultando tu biblioteca protegida…');
      try {
        const provider = requireCrypto(), client = requireBridge();
        const cloud = await readEntries(await client.listLibrary(), provider);
        let pending = { loaded: [], failed: 0 }, pendingUnavailable = false;
        if (typeof client.listPendingLibrary === 'function') {
          try { pending = await readEntries(await client.listPendingLibrary(), provider, true); }
          catch (_) { pendingUnavailable = true; }
        }
        let drafts = [];
        try { drafts = await journal('all'); } catch (_) { /* Dispositivo sin almacenamiento local. */ }
        const local = []; let localFailures = 0;
        for (const draft of drafts || []) {
          try {
            const meta = validateMetadata(JSON.parse(decoder.decode(await provider.decrypt(draft.metadataEnvelope))));
            if (draft.lote !== meta.lote || !draft.branch || !draft.artifactEnvelope) throw new Error('Borrador incompatible');
            local.push({ meta, pending: true, branch: draft.branch, draft });
          } catch (_) { localFailures++; }
        }
        if (ticket !== refreshTicket) return;
        // La nube publicada tiene prioridad sobre una recuperación local o una rama antigua.
        const unique = new Map();
        for (const entry of [...local, ...pending.loaded, ...cloud.loaded]) {
          const old = unique.get(entry.meta.lote);
          unique.set(entry.meta.lote, old && old.draft && entry.pending ? { ...entry, draft: old.draft } : entry);
        }
        entries = [...unique.values()].sort((a, b) => String(b.meta.creado).localeCompare(String(a.meta.creado)));
        render();
        const failures = cloud.failed + pending.failed + localFailures;
        setStatus(failures
          ? `${entries.length} emisiones disponibles. ${failures} entradas no se pudieron abrir con esta clave o están dañadas.`
          : `${entries.length} emisiones disponibles${pendingUnavailable ? '. No se pudieron consultar las emisiones pendientes; vuelve a actualizar.' : '. Tus archivos permanecen cifrados en línea.'}`, failures ? 'error' : 'info');
      } catch (error) {
        if (ticket === refreshTicket) { entries = []; render(); setStatus(error && error.message || 'No se pudo consultar la biblioteca. Revisa la conexión y vuelve a intentar.', 'error'); }
      } finally { if (ticket === refreshTicket) refreshButton.disabled = false; }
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
    async function download(entry, button) {
      if (activeDownload) { setStatus('Ya hay una recuperación en curso. Espera o cancela la espera actual.'); return; }
      let client, provider;
      try { client = requireBridge(); provider = requireCrypto(); }
      catch (error) { setStatus(error && error.message || 'No se pudo abrir la biblioteca.', 'error'); return; }
      button.disabled = true; activeDownload = true;
      const controller = new global.AbortController();
      let cancelled = false, rejectCancellation;
      const cancellation = new Promise((_, reject) => { rejectCancellation = reject; });
      waitingControls.hidden = false;
      checkWait.hidden = typeof client.checkPublicationNow !== 'function';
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
        const blob = new global.Blob([bytes], { type: entry.meta.file.mime });
        const url = global.URL.createObjectURL(blob), link = doc.createElement('a');
        link.href = url; link.download = safeName(entry.meta.file.name); link.hidden = true; doc.body.append(link); link.click(); link.remove();
        global.setTimeout(() => global.URL.revokeObjectURL(url), 2000);
        await markPublished(entry.meta.lote);
        setStatus('Archivo descargado desde tu biblioteca. Se conservaron sus códigos y números de registro.');
      } catch (error) { setStatus(error && error.message || 'No se pudo recuperar el archivo. Intenta de nuevo.', 'error'); }
      finally { button.disabled = false; activeDownload = false; waitingControls.hidden = true; cancelWait.onclick = null; checkWait.onclick = null; }
    }
    function render() {
      results.replaceChildren();
      const visible = entries.filter(matches);
      if (!visible.length) {
        const empty = element('div', 'eyf-library-empty');
        empty.append(element('strong', '', entries.length ? 'No encontramos coincidencias' : 'Tu biblioteca comienza con la próxima emisión'),
          element('span', '', entries.length ? 'Prueba con un nombre, curso, fecha, código o Rgi diferente.' : 'Los próximos certificados se guardarán cifrados aquí. Las emisiones anteriores sin archivo archivado no aparecen todavía.'));
        results.append(empty); return;
      }
      for (const entry of visible.slice(0, 200)) {
        const meta = entry.meta, card = element('article', 'eyf-library-card'); card.dataset.lote = meta.lote;
        const badge = element('span', 'eyf-library-badge', entry.pending ? 'Pendiente de publicación' : 'Guardado en línea'); badge.dataset.pending = String(entry.pending);
        card.append(badge, element('h3', '', meta.course || 'Certificados de formación'));
        const rows = Object.values(meta.batch.registros), names = rows.map(row => row.n);
        card.append(element('p', '', formatDate(meta.creado) + ' · Lote ' + meta.lote + ' · ' + rows.length + (rows.length === 1 ? ' certificado' : ' certificados')));
        const namesText = names.slice(0, 4).join(' · ') + (names.length > 4 ? ' · +' + (names.length - 4) + ' personas' : '');
        card.append(element('p', 'eyf-library-names', namesText));
        const footer = element('footer'), fileType = /\.pdf$/i.test(meta.file.name) ? 'PDF' : 'PowerPoint';
        footer.append(element('span', '', fileType + ' · ' + Math.max(1, Math.round(meta.file.size / 1024)) + ' KB'));
        const button = element('button', '', entry.pending ? 'Continuar y descargar' : 'Descargar ' + (fileType === 'PDF' ? 'PDF' : 'PowerPoint'));
        button.type = 'button'; button.dataset.action = entry.pending ? 'resume' : 'download'; button.onclick = () => void download(entry, button);
        footer.append(button); card.append(footer); results.append(card);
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
      searchLabel.htmlFor = 'eyf-library-search'; searchInput = element('input'); searchInput.id = 'eyf-library-search'; searchInput.type = 'search'; searchInput.placeholder = 'Nombre, curso, código, Rgi o fecha'; searchInput.autocomplete = 'off'; searchInput.oninput = render; searchField.append(searchLabel, searchInput);
      const filterField = element('div', 'eyf-library-field'), filterLabel = element('label', '', 'Estado'); filterLabel.htmlFor = 'eyf-library-filter';
      filterInput = element('select'); filterInput.id = 'eyf-library-filter';
      for (const [value, label] of [['all', 'Todas las emisiones'], ['published', 'Guardadas en línea'], ['pending', 'Por continuar']]) { const option = element('option', '', label); option.value = value; filterInput.append(option); }
      filterInput.onchange = render; filterField.append(filterLabel, filterInput);
      refreshButton = element('button', '', 'Actualizar'); refreshButton.type = 'button'; refreshButton.id = 'eyf-library-refresh'; refreshButton.onclick = () => void refresh();
      toolbar.append(searchField, filterField, refreshButton); dialog.append(toolbar);
      statusNode = element('p'); statusNode.id = 'eyf-library-status'; statusNode.setAttribute('role', 'status'); statusNode.setAttribute('aria-live', 'polite'); dialog.append(statusNode);
      waitingControls = element('div'); waitingControls.id = 'eyf-library-wait'; waitingControls.hidden = true; waitingControls.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px;';
      checkWait = element('button', '', 'Comprobar ahora'); checkWait.type = 'button'; checkWait.id = 'eyf-library-check';
      cancelWait = element('button', '', 'Cancelar espera'); cancelWait.type = 'button'; cancelWait.id = 'eyf-library-cancel'; waitingControls.append(checkWait, cancelWait); dialog.append(waitingControls);
      results = element('div'); results.id = 'eyf-library-results'; dialog.append(results);
      dialog.append(element('p', 'eyf-library-safety', 'Solo se muestran archivos que tu clave puede abrir. La descarga comprueba la publicación y la integridad del original. Bloquear vuelve a solicitar tu clave y elimina el acceso de esta página.'));
      doc.body.append(dialog);
      const button = element('button', '', 'Biblioteca'); button.type = 'button'; button.id = 'eyf-library-open'; button.onclick = () => void open();
      (doc.querySelector('.brandbar') || doc.body).append(button); render();
      return dialog;
    }
    async function open() { mount(); if (!dialog.open) dialog.showModal(); searchInput.focus(); await refresh(); }
    function close() { if (dialog && dialog.open) dialog.close(); }
    function pendingCount() { return entries.filter(entry => entry.pending).length; }
    return Object.freeze({ mount, begin, archive, refresh, markPublished, open, close, pendingCount });
  }
  const library = create(); global.EyfLibrary = Object.freeze({ ...library, create });
  if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', () => library.mount(), { once: true });
  else library.mount();
})(window);
