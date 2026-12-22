// Subtítulos guardados en chrome.storage.local con claves "transcript:…" (las escribe content.js).
// Al terminar una llamada content.js pregunta si descargar el .txt; también se puede bajar desde el popup.
const TRANSCRIPT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function formatTranscript(entries) {
  return entries
    .map((e) => {
      const time = new Date(e.t).toLocaleTimeString('es', { hour12: false });
      return `[${time}] ${e.speaker ? `${e.speaker}: ` : ''}${e.text}`;
    })
    .join('\n');
}

// Un nombre por reunión (según su primera línea): si se vuelve a descargar ampliada, reemplaza al archivo anterior.
function transcriptFilename(entries) {
  const stamp = new Date(entries[0].t).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return `reuniones/transcripcion-${stamp}.txt`;
}

// El service worker de Chrome no tiene URL.createObjectURL: se descarga con una URL data:.
async function downloadText(text, filename) {
  const url = `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
  await chrome.downloads.download({ url, filename, saveAs: false, conflictAction: 'overwrite' });
}

async function saveTranscript(tabId) {
  const res = await chrome.tabs.sendMessage(tabId, { type: 'get-transcript' });
  if (!res?.entries?.length) return false;
  await downloadText(formatTranscript(res.entries), transcriptFilename(res.entries));
  return true;
}

async function downloadEntries(entries) {
  if (!entries?.length) throw new Error('Aún no hay subtítulos');
  await downloadText(formatTranscript(entries), transcriptFilename(entries));
}

async function downloadSavedTranscript(key) {
  const saved = (await chrome.storage.local.get(key))[key];
  if (!saved?.entries?.length) throw new Error('Esa transcripción ya no existe');
  await downloadText(formatTranscript(saved.entries), transcriptFilename(saved.entries));
}

// ---------- Análisis en el proyecto calendar ----------
// Se envía al host nativo cl.alonso.calendar (calendar/bin/host.py), que guarda la transcripción y lanza el
// abre la app de Claude con el prompt de análisis (falta presionar Enter).
const NATIVE_HOST = 'cl.alonso.calendar';

function meetingInfo(entries, extra = {}) {
  const last = entries[entries.length - 1];
  return {
    title: extra.label ?? '',
    platform: extra.platform ?? '',
    start: entries[0].t,
    end: last.u ?? last.t,
    participants: [...new Set(entries.map((e) => e.speaker).filter(Boolean))]
  };
}

async function analyzeEntries(entries, extra) {
  if (!entries?.length) throw new Error('Aún no hay subtítulos');
  let res;
  try {
    res = await chrome.runtime.sendNativeMessage(NATIVE_HOST, {
      type: 'analyze',
      text: formatTranscript(entries),
      meeting: meetingInfo(entries, extra)
    });
  } catch (err) {
    throw new Error(`No se pudo contactar a calendar (${err.message}). ¿Está instalado el host nativo?`);
  }
  if (!res?.ok) throw new Error(res?.error || 'calendar no respondió');
  return res.name;
}

async function analyzeSavedTranscript(key) {
  const saved = (await chrome.storage.local.get(key))[key];
  if (!saved?.entries?.length) throw new Error('Esa transcripción ya no existe');
  return analyzeEntries(saved.entries, saved);
}

async function pruneTranscripts() {
  const all = await chrome.storage.local.get(null);
  const stale = Object.entries(all)
    .filter(([key, v]) => key.startsWith('transcript:') && Date.now() - (v?.updatedAt ?? 0) > TRANSCRIPT_TTL_MS)
    .map(([key]) => key);
  if (stale.length) await chrome.storage.local.remove(stale);
}

chrome.runtime.onInstalled.addListener(pruneTranscripts);
chrome.runtime.onStartup.addListener(pruneTranscripts);

// ---------- Audio ----------
// content.js reenvía los trozos de 5 s que graba page-audio.js. Cada trozo se escribe al tiro en IndexedDB
// (en el disco, dentro del perfil de Chrome): la RAM no crece con la duración de la reunión y, si Chrome
// o la extensión se caen, lo grabado sigue ahí. Al terminar (o si la pestaña se cierra o queda 1 min sin trozos) se arma
// un solo archivo en Descargas/reuniones/ y se borra de la base.
// Base "audio": "recordings" (id -> { id, tabId, start, mime, updatedAt }) y "chunks" ([id, seq] -> bytes).
const ORPHAN_MS = 60 * 1000; // Una grabación activa manda un trozo cada 5 s: sin trozos en 1 min, quedó huérfana.

let dbPromise = null;
function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('audio', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('recordings', { keyPath: 'id' });
      req.result.createObjectStore('chunks');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const reqDone = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function tx(stores, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let result;
    Promise.resolve(fn(t)).then((r) => (result = r), reject);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const chunkRange = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);
// Cabecera de cada grabación, en la misma tabla ("chunks") con otra llave. Dura 1 día: si la grabación se corta
// y sigue llegando audio, la parte nueva se arma con esta cabecera para que se pueda reproducir.
const HEAD_DAYS_MS = 24 * 60 * 60 * 1000;
const headKey = (id) => ['head', id];
const headRange = IDBKeyRange.bound(['head', ''], ['head', '\uffff']);

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function setRecBadge(tabId, on) {
  if (tabId === undefined) return;
  chrome.action.setBadgeText({ tabId, text: on ? 'REC' : '' }).catch(() => {});
  if (on) chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' }).catch(() => {});
}

// Las escrituras y los cierres van en fila: un cierre siempre ve todos los trozos que llegaron antes.
let queue = Promise.resolve();
const enqueue = (fn) => {
  const p = queue.then(fn);
  queue = p.catch((err) => console.warn('[MAR] audio:', err));
  return p;
};

const badged = new Set();

function addAudioChunk(msg, tabId) {
  const bytes = base64ToBytes(msg.data);
  return enqueue(() =>
    tx(['recordings', 'chunks'], 'readwrite', async (t) => {
      const recs = t.objectStore('recordings');
      const rec = (await reqDone(recs.get(msg.id))) ?? { id: msg.id, tabId, start: msg.start || Date.now(), mime: msg.mime };
      rec.updatedAt = Date.now();
      recs.put(rec);
      t.objectStore('chunks').put(bytes.buffer, [msg.id, msg.seq]);
      // El primer trozo trae la cabecera del .webm: se guarda aparte por si la grabación se corta en partes.
      if (msg.seq === 0) t.objectStore('chunks').put(bytes.buffer, headKey(msg.id));
    }).then(() => {
      if (!badged.has(msg.id)) {
        badged.add(msg.id);
        setRecBadge(tabId, true);
      }
    })
  );
}

async function finishAudioNow(id) {
  // Solo se cuentan los trozos: el archivo lo arma offscreen.js, que lee la misma base.
  const { rec, count } = await tx(['recordings', 'chunks'], 'readonly', async (t) => {
    const rec = await reqDone(t.objectStore('recordings').get(id));
    const count = rec ? await reqDone(t.objectStore('chunks').count(chunkRange(id))) : 0;
    return { rec, count };
  });
  if (!rec) return false;
  badged.delete(id);
  setRecBadge(rec.tabId, false);

  if (count) {
    const ext = rec.mime?.includes('ogg') ? 'ogg' : 'webm';
    const stamp = new Date(rec.start).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    await downloadAudio(id, rec.mime || 'audio/webm', (suffix) => `reuniones/audio-${stamp}${suffix}.${ext}`);
  }
  // Solo se borra cuando la descarga ya partió: si falla, la grabación sigue en la base para reintentar.
  await tx(['recordings', 'chunks'], 'readwrite', (t) => {
    t.objectStore('chunks').delete(chunkRange(id));
    t.objectStore('recordings').delete(id);
  });
  return count > 0;
}

const finishAudio = (id) => enqueue(() => finishAudioNow(id));

const listRecordings = () => tx(['recordings'], 'readonly', (t) => reqDone(t.objectStore('recordings').getAll()));

async function finishTabAudio(tabId) {
  const recs = await listRecordings();
  await Promise.all(recs.filter((r) => r.tabId === tabId).map((r) => finishAudio(r.id)));
}

// Grabaciones que quedaron a medias (Chrome o la extensión se cerraron en plena llamada): se descargan
// con lo que alcanzó a guardarse. Al abrir Chrome todas son huérfanas; si no, las que llevan 1 min sin trozos.
async function recoverAudio(all = false) {
  const recs = await listRecordings();
  const stale = recs.filter((r) => all || Date.now() - (r.updatedAt ?? 0) > ORPHAN_MS);
  for (const r of stale) {
    console.log('[MAR] audio: recuperando grabación', r.id);
    await finishAudio(r.id);
  }
}

// El id de cada grabación es el momento en que partió (Date.now()).
const dropOldHeads = () =>
  tx(['chunks'], 'readwrite', async (t) => {
    const store = t.objectStore('chunks');
    for (const key of await reqDone(store.getAllKeys(headRange))) {
      if (Date.now() - Number(key[1]) > HEAD_DAYS_MS) store.delete(key);
    }
  });

chrome.runtime.onStartup.addListener(() => recoverAudio(true).catch((e) => console.warn('[MAR] audio:', e)));
recoverAudio()
  .then(dropOldHeads)
  .catch((e) => console.warn('[MAR] audio:', e));

chrome.tabs.onRemoved.addListener((tabId) => finishTabAudio(tabId).catch(() => {}));
// Meet puede avisar "loading" en plena llamada sin recargar la página (lo más probable en la llamada del
// 2026-12-03, con mala red): cerrar ahí cortaba la grabación en partes sin cabecera. Si la página de verdad se recargó, ya no llegan trozos y la grabación queda huérfana:
// se descarga al pasar ORPHAN_MS. Si el service worker se apaga antes, lo hace al volver (recoverAudio).
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.status === 'loading') setTimeout(() => recoverAudio().catch(() => {}), ORPHAN_MS + 5000);
});

// El service worker de Chrome no tiene URL.createObjectURL y una URL data: de decenas de MB es frágil:
// el archivo se arma en un documento offscreen (offscreen.js), que devuelve una URL blob: para descargarla.
// El documento se cierra cuando ya no queda ninguna descarga de audio en curso.
const pendingAudio = new Map(); // downloadId -> url blob:
let buildingAudio = 0; // Archivos que se están armando: el documento no se cierra mientras tanto.

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['BLOBS'],
      justification: 'Armar el archivo de audio grabado para descargarlo'
    });
  } catch (err) {
    if (!String(err.message).includes('single offscreen')) throw err; // Otro llamado ya lo creó.
  }
}

// filename(suffix): el sufijo es '-danado' si el archivo no quedó reproducible (se descarga igual).
async function downloadAudio(id, mime, filename) {
  buildingAudio++;
  let url = null;
  try {
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'make-url', id, mime });
    if (!res?.url) throw new Error(res?.error || 'No se pudo armar el audio');
    url = res.url;
    const name = filename(res.ok === false ? '-danado' : '');
    const downloadId = await chrome.downloads.download({ url, filename: name, saveAs: false, conflictAction: 'uniquify' });
    pendingAudio.set(downloadId, url);
    url = null;
  } finally {
    buildingAudio--;
    if (url) releaseAudioUrl(url);
  }
}

function releaseAudioUrl(url) {
  chrome.runtime.sendMessage({ target: 'offscreen', type: 'revoke', url }).catch(() => {});
  if (!pendingAudio.size && !buildingAudio) chrome.offscreen.closeDocument().catch(() => {});
}

chrome.downloads.onChanged.addListener(({ id, state }) => {
  if (!pendingAudio.has(id) || !state || state.current === 'in_progress') return;
  const url = pendingAudio.get(id);
  pendingAudio.delete(id);
  releaseAudioUrl(url);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target !== 'background') return;

  const run = async () => {
    switch (msg.type) {
      case 'save-transcript': return saveTranscript(msg.tabId);
      case 'download-saved': return downloadSavedTranscript(msg.key);
      case 'delete-saved': return chrome.storage.local.remove(msg.key);
      case 'download-transcript': return downloadEntries(msg.entries);
      case 'analyze-transcript': return analyzeEntries(msg.entries, msg.meeting);
      case 'analyze-saved': return analyzeSavedTranscript(msg.key);
      case 'audio-chunk': return addAudioChunk(msg, sender.tab?.id);
      case 'audio-finish': return finishAudio(msg.id);
      case 'call-started':
      case 'call-ended': return null;
    }
  };

  run().then(
    (result) => sendResponse({ ok: true, result }),
    (err) => sendResponse({ ok: false, error: err.message })
  );
  return true;
});
