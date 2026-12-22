// Documento offscreen (solo Chrome): arma el archivo de audio desde IndexedDB y devuelve una URL blob:.
// background.js no puede hacerlo porque el service worker no tiene URL.createObjectURL.
// Lee la misma base "audio" que escribe background.js (mismo origen de la extensión).
const MAX_LIFE_MS = 10 * 60 * 1000; // Por si el service worker se apaga antes de pedir que se libere.

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('audio', 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function makeUrl(id, mime) {
  const db = await openDb();
  try {
    const parts = await new Promise((resolve, reject) => {
      const req = db
        .transaction('chunks', 'readonly')
        .objectStore('chunks')
        .getAll(IDBKeyRange.bound([id, 0], [id, Infinity]));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!parts.length) throw new Error('La grabación no tiene audio');
    let blob = new Blob(parts, { type: mime });
    let ok = true;
    if (mime.includes('webm')) {
      // Cabecera guardada aparte por background.js: arregla una parte que quedó sin ella.
      const head = await new Promise((resolve, reject) => {
        const req = db.transaction('chunks', 'readonly').objectStore('chunks').get(['head', id]);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
      const res = prepareWebm(head ? new Uint8Array(head) : null, new Uint8Array(await blob.arrayBuffer()));
      blob = new Blob([res.buf], { type: mime });
      ok = res.ok;
      console.log('[MAR] audio: archivo', ok ? 'válido' : 'dañado', res.repaired ? '(reparado: se le puso la cabecera)' : '');
    }
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), MAX_LIFE_MS);
    return { url, ok };
  } finally {
    db.close();
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== 'offscreen') return;
  if (msg.type === 'revoke') {
    URL.revokeObjectURL(msg.url);
    return;
  }
  if (msg.type === 'make-url') {
    makeUrl(msg.id, msg.mime).then(
      ({ url, ok }) => sendResponse({ url, ok }),
      (err) => sendResponse({ error: err.message })
    );
    return true;
  }
});
