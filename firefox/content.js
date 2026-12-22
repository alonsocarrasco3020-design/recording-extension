(() => {
  const isTeams = location.hostname.includes('teams.');
  const entries = [];
  const known = new WeakMap();
  let inCall = false;

  // Si la extensión se recarga o actualiza con la pestaña abierta, este script queda huérfano y sendMessage
  // lanza "Extension context invalidated": se ignora (la pestaña se arregla al recargarla).
  const send = (msg) => {
    try {
      return Promise.resolve(chrome.runtime.sendMessage({ target: 'background', ...msg })).catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
  };

  // ---------- Detección de llamada ----------

  const LEAVE_LABEL = /leave call|salir de la llamada|abandonar|dejar la llamada|colgar/i;

  function callActive() {
    if (isTeams) {
      return !!document.querySelector('#hangup-button, button[data-tid="hangup-button"]');
    }
    // Meet usa /abc-defg-hij y también /meet/abc-defg-hij.
    if (!/\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(location.pathname)) return false;
    return [...document.querySelectorAll('button[aria-label]')].some((b) =>
      LEAVE_LABEL.test(b.getAttribute('aria-label'))
    );
  }

  async function onCallStart() {
    console.log('[MAR] llamada detectada');
    hideEndPrompt();
    // Primero y sin esperar nada: no debe depender del background ni del almacenamiento.
    autoEnableCaptions();
    startAudio();
    await restoreTranscript();
    send({ type: 'call-started' }).catch(() => {});
  }

  function onCallEnd() {
    console.log('[MAR] llamada terminada');
    stopAudio();
    persist(true);
    if (entries.length) showEndPrompt();
  }

  // ---------- Audio ----------
  // page-audio.js (mundo de la página) graba la mezcla de la reunión y manda trozos por postMessage;
  // aquí se reenvían al background, que arma el archivo y lo descarga al terminar.

  const AUDIO_TAG = '__meeting_audio__';
  const audio = { id: null, since: 0, bytes: 0 };
  const toPage = (msg) => window.postMessage({ [AUDIO_TAG]: 'to-page', ...msg }, location.origin);

  function startAudio() {
    if (audio.id) return;
    audio.id = String(Date.now());
    audio.since = Date.now();
    audio.bytes = 0;
    toPage({ type: 'start', id: audio.id });
  }

  function stopAudio() {
    if (audio.id) toPage({ type: 'stop' });
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const data = e.data;
    if (data?.[AUDIO_TAG] !== 'from-page') return;
    const { type, id } = data;
    if (type === 'chunk') {
      audio.bytes += data.data.length * 0.75;
      send({ type: 'audio-chunk', id, seq: data.seq, mime: data.mime, data: data.data, start: Number(id) });
    } else if (type === 'stopped') {
      if (audio.id === id) audio.id = null;
      send({ type: 'audio-finish', id });
    }
  });

  // ---------- Aviso al terminar la llamada ----------
  // Pregunta si descargar el .txt. Vive en un shadow DOM para que el CSS de Meet/Teams no lo afecte.

  let endPrompt = null;
  let endPromptTimer = null;

  // Estimación aproximada para avisar antes de gastar: ~3,5 caracteres por token en español, más ~3 mil
  // tokens fijos (instrucciones y registro de proyectos). Sobre BIG_TOKENS el aviso la marca como muy larga.
  const BIG_TOKENS = 40000;
  const estimateTokens = (list) =>
    Math.round(list.reduce((n, e) => n + e.text.length + (e.speaker?.length ?? 0) + 12, 0) / 3.5) + 3000;
  const fmtTokens = (n) => (n >= 1000 ? `${Math.round(n / 1000)} mil` : String(n));

  function hideEndPrompt() {
    clearTimeout(endPromptTimer);
    endPrompt?.remove();
    endPrompt = null;
  }

  function showEndPrompt() {
    hideEndPrompt();
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        .card { font: 14px/1.4 system-ui, sans-serif; width: 340px; padding: 14px 16px; border-radius: 12px;
          background: #202124; color: #e8eaed; box-shadow: 0 4px 16px rgba(0,0,0,.4); }
        @media (prefers-color-scheme: light) { .card { background: #fff; color: #202124; border: 1px solid #dadce0; } }
        strong { display: block; margin-bottom: 2px; }
        small { display: block; opacity: .75; margin-bottom: 12px; }
        .row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
        button { font: inherit; padding: 6px 14px; border-radius: 16px; border: 1px solid #5f6368; cursor: pointer;
          background: transparent; color: inherit; }
        button.primary { background: #8ab4f8; border-color: #8ab4f8; color: #202124; }
        button:disabled { opacity: .6; cursor: default; }
      </style>
      <div class="card" role="dialog" aria-label="Transcripción de la reunión">
        <strong>La llamada terminó</strong>
        <small></small>
        <div class="row"><button class="no">No</button><button class="yes">Solo descargar</button><button class="primary analyze">Descargar y analizar</button></div>
      </div>`;
    const note = root.querySelector('small');
    const yes = root.querySelector('.yes');
    const no = root.querySelector('.no');
    const analyze = root.querySelector('.analyze');
    const buttons = [yes, no, analyze];
    const lines = `${entries.length} ${entries.length === 1 ? 'línea' : 'líneas'}`;
    const tokens = estimateTokens(entries);
    const big = tokens > BIG_TOKENS;
    note.textContent = big
      ? `⚠️ Transcripción muy larga (${lines}, ≈${fmtTokens(tokens)} tokens). Analizarla gasta bastante.`
      : `¿Qué hago con la transcripción? (${lines}, ≈${fmtTokens(tokens)} tokens)`;
    if (big) analyze.textContent = 'Analizar igual';

    const finish = (text) => {
      note.textContent = text;
      buttons.forEach((b) => (b.hidden = true));
      endPromptTimer = setTimeout(hideEndPrompt, 6000);
    };
    const fail = (text) => {
      note.textContent = text;
      buttons.forEach((b) => (b.disabled = false));
    };

    no.addEventListener('click', hideEndPrompt);
    yes.addEventListener('click', async () => {
      buttons.forEach((b) => (b.disabled = true));
      const res = await send({ type: 'download-transcript', entries });
      if (res?.ok) finish('Guardada en Descargas/reuniones');
      else fail(res?.error || 'No se pudo descargar. Usa el popup de la extensión.');
    });
    analyze.addEventListener('click', async () => {
      buttons.forEach((b) => (b.disabled = true));
      note.textContent = 'Enviando a calendar…';
      await send({ type: 'download-transcript', entries });
      const res = await send({
        type: 'analyze-transcript',
        entries,
        meeting: { platform: isTeams ? 'teams' : 'meet', label: document.title }
      });
      if (res?.ok) finish('Se abrió Claude con el análisis listo para empezar: presiona Enter.');
      else fail(res?.error || 'No se pudo enviar a calendar.');
    });

    document.documentElement.append(host);
    endPrompt = host;
  }

  // ---------- Guardado continuo de la transcripción ----------
  // Se copia a chrome.storage.local cada pocos segundos: si la pestaña se cierra o la página se recarga,
  // la transcripción sigue en el popup para descargarla. Una clave por reunión y día.

  const STORE_EVERY_MS = 3000;
  let storeKey = null;
  let dirty = false;
  let lastStore = 0;

  async function restoreTranscript() {
    const day = new Date().toISOString().slice(0, 10);
    const key = `transcript:${location.host}${isTeams ? '' : location.pathname}:${day}`;
    if (key === storeKey) return;
    storeKey = key;
    entries.length = 0;
    try {
      const saved = (await chrome.storage.local.get(key))[key];
      if (saved?.entries) entries.push(...saved.entries);
    } catch {
      // Contexto de la extensión invalidado (se recargó): se sigue en memoria.
    }
  }

  function persist(force = false) {
    if (!storeKey || !dirty) return;
    if (!force && Date.now() - lastStore < STORE_EVERY_MS) return;
    dirty = false;
    lastStore = Date.now();
    try {
      chrome.storage.local
        .set({
          [storeKey]: {
            platform: isTeams ? 'teams' : 'meet',
            label: document.title,
            updatedAt: Date.now(),
            entries
          }
        })
        .catch(() => {});
    } catch {
      // Contexto invalidado.
    }
  }

  window.addEventListener('pagehide', () => persist(true));

  // ---------- Subtítulos (experimental) ----------

  // Meet va alargando el subtítulo de quien habla y recorta el comienzo cuando es largo; según la versión
  // del navegador puede además redibujar el elemento en cada cambio. Por eso cada lectura se compara con
  // las últimas líneas del mismo hablante en vez de fiarse del elemento HTML.
  const RECENT_MS = 30000;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  // Devuelve false si `text` no continúa a `entry`, 'same' si no aporta nada, 'changed' si la amplió.
  // Meet reescribe mayúsculas, puntuación y las últimas palabras mientras reconoce la frase ("tocando" →
  // "tratando de"), así que se compara por palabras normalizadas y se deja pasar un cambio en las últimas.
  const TAIL_WORDS = 3;
  const words = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);

  function merge(entry, text) {
    const a = entry.text;
    if (a === text) return 'same';
    const aw = words(a);
    const bw = words(text);
    if (!aw.length || !bw.length) return false;

    // Versión más corta o igual de lo ya guardado: no aporta nada.
    const stable = aw.length <= 2 ? aw.length : Math.max(2, aw.length - TAIL_WORDS);
    if (bw.length < aw.length && bw.every((w, i) => w === aw[i])) return 'same';
    if (text.length >= 10 && a.includes(text)) return 'same';

    // Continúa (o corrige el final de) la frase guardada: la lectura más reciente manda.
    if (bw.length >= stable && aw.slice(0, stable).every((w, i) => w === bw[i])) {
      if (norm(a) === norm(text)) return 'same';
      entry.text = text;
      return 'changed';
    }

    // Meet recortó el comienzo: se busca el final de lo guardado dentro del texto nuevo.
    if (aw.length >= 4) {
      const tail = aw.slice(-4);
      for (let at = 0; at + 4 <= bw.length; at++) {
        if (tail.every((w, i) => w === bw[at + i])) {
          const rest = text.split(/\s+/).slice(at + 4);
          if (!rest.length) return 'same';
          entry.text = `${a} ${rest.join(' ')}`;
          return 'changed';
        }
      }
    }
    return false;
  }

  function upsert(el, speaker, rawText) {
    const text = norm(rawText);
    if (!text) return;
    const now = Date.now();

    const prev = known.get(el);
    if (prev?.speaker === speaker) {
      const result = merge(prev, text);
      if (result) {
        if (result === 'changed') dirty = true;
        prev.u = now;
        return;
      }
    }

    for (let i = entries.length - 1, seen = 0; i >= 0 && seen < 6; i--, seen++) {
      const entry = entries[i];
      if (now - (entry.u ?? entry.t) > RECENT_MS) break;
      if (entry.speaker !== speaker) continue;
      const result = merge(entry, text);
      if (result) {
        if (result === 'changed') dirty = true;
        entry.u = now;
        known.set(el, entry);
        return;
      }
    }

    const entry = { t: now, u: now, speaker, text };
    entries.push(entry);
    known.set(el, entry);
    dirty = true;
  }

  function meetBlocks(region) {
    let node = region;
    while (node.children.length === 1 && !node.querySelector(':scope > img')) node = node.children[0];
    if (node.querySelector(':scope > img')) return [node];
    return [...node.children];
  }

  // Meet no publica estos selectores: se prueban varias etiquetas posibles de la región de subtítulos.
  const CAPTION_REGION = [
    '[role="region"][aria-label*="aption" i]',
    '[role="region"][aria-label*="ubtítulo" i]',
    '[role="region"][aria-label*="ubtitulo" i]',
    '[aria-live][aria-label*="aption" i]',
    '[aria-live][aria-label*="ubtítulo" i]'
  ].join(',');

  let lastCaptionLog = 0;
  function logCaptions(region, blockCount) {
    if (Date.now() - lastCaptionLog < 10000) return;
    lastCaptionLog = Date.now();
    console.log(
      '[MAR] subtítulos:',
      region ? `región encontrada, ${blockCount} bloques, ${entries.length} líneas guardadas` : 'región NO encontrada'
    );
  }

  function readCaptions() {
    if (isTeams) {
      document.querySelectorAll('[data-tid="closed-caption-text"]').forEach((el) => {
        const item = el.closest('.ui-chat__item') || el.parentElement;
        const speaker = item?.querySelector('[data-tid="author"]')?.innerText.trim() || '';
        const text = el.innerText.trim();
        if (text) upsert(item || el, speaker, text);
      });
      return;
    }
    const region = document.querySelector(CAPTION_REGION);
    const blocks = region ? meetBlocks(region) : [];
    logCaptions(region, blocks.length);
    blocks.forEach((block) => {
      const lines = block.innerText.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length >= 2) upsert(block, lines[0], lines.slice(1).join(' '));
    });
  }

  function enableCaptions() {
    if (isTeams) return false; // En Teams se activan desde "Más > Idioma y voz > Subtítulos en directo".
    const buttons = [...document.querySelectorAll('button[aria-label]')];
    // 1) El botón que realmente enciende los subtítulos ("Activar subtítulos"). En el Meet actual está dentro
    //    de un mini menú que abre "Subtítulos y traducción"; en versiones antiguas estaba directo en la barra.
    const turnOn = buttons.find((b) => /turn on captions|activar (los )?subt/i.test(b.getAttribute('aria-label')));
    if (turnOn) {
      console.log('[MAR] activando subtítulos:', turnOn.getAttribute('aria-label'));
      turnOn.click();
      return true;
    }
    // 2) Si aún no está a la vista, se abre el menú. Devuelve false para que el bucle reintente y pulse (1).
    const opener = buttons.find(
      (b) => /^(subt[ií]tulos|captions?)\b/i.test(b.getAttribute('aria-label')) && b.getAttribute('aria-pressed') === 'false'
    );
    console.log('[MAR] abriendo menú de subtítulos:', opener ? opener.getAttribute('aria-label') : 'NO encontrado');
    opener?.click();
    return false;
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Al entrar a la llamada Meet puede tardar en mostrar la barra: se reintenta unos segundos.
  async function autoEnableCaptions() {
    console.log('[MAR] autoEnableCaptions v3');
    if (isTeams) return;
    for (let i = 0; i < 8; i++) {
      if (document.querySelector(CAPTION_REGION)) break;
      if (enableCaptions()) {
        await wait(1500);
        break;
      }
      await wait(1500);
    }
    await ensureCaptionLanguage().catch((e) => console.log('[MAR] idioma: error', e));
  }

  // ---------- Idioma de los subtítulos ----------
  // Se fija en Configuración > Subtítulos > "Idioma de la reunión" (el idioma en que se habla; no es traducción).
  // Los subtítulos dobles venían de "Subtítulos traducidos" (original + traducción): aquí se deja marcado
  // "Habilitar subtítulos" (sin traducción) y el idioma solo se cambia si no está ya en español.
  const LANG_OK = /espa[ñn]ol|spanish/i;
  const LANG_PREFERRED = [/(espa[ñn]ol|spanish).*(latino|m[eé]xico|chile)/i, LANG_OK];

  const visible = (el) => el.getClientRects().length > 0;
  const textOf = (el) => {
    const labelled = (el.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.innerText || '')
      .join(' ');
    const labels = [...(el.labels || [])].map((l) => l.innerText).join(' ');
    return `${el.getAttribute('aria-label') || ''} ${labelled} ${labels} ${el.innerText || ''}`.trim();
  };
  const findEl = (root, selector, re) =>
    [...root.querySelectorAll(selector)].find((el) => visible(el) && re.test(textOf(el)));

  async function waitFor(fn, timeout = 4000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const found = fn();
      if (found) return found;
      await wait(200);
    }
    return null;
  }

  function pressEscape() {
    const target = document.activeElement || document.body;
    for (const type of ['keydown', 'keyup']) {
      target.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
    }
  }

  let languageChecked = false;
  async function ensureCaptionLanguage() {
    if (isTeams || languageChecked) return;
    languageChecked = true;

    // 1) Más opciones (⋮) > Configuración
    const more = findEl(document, 'button[aria-label]', /^(más opciones|more options)/i);
    if (!more) return console.log('[MAR] idioma: no se encontró "Más opciones"');
    more.click();
    const settingsItem = await waitFor(() =>
      findEl(document, '[role="menuitem"], [role="menu"] li', /^\W*(configuración|settings|ajustes)\b/i)
    );
    if (!settingsItem) {
      pressEscape();
      return console.log('[MAR] idioma: no se encontró "Configuración" en el menú');
    }
    settingsItem.click();

    let dialog = null;
    try {
      // 2) Pestaña "Subtítulos" del diálogo
      const tab = await waitFor(() =>
        findEl(document, '[role="dialog"] [role="tab"], [role="dialog"] button', /^\W*(subt[ií]tulos|captions)\s*$/i)
      );
      if (!tab) return console.log('[MAR] idioma: no se encontró la pestaña "Subtítulos"');
      dialog = tab.closest('[role="dialog"]');
      tab.click();

      // 3) "Habilitar subtítulos" en vez de "Subtítulos traducidos", que duplica cada frase.
      const plain = await waitFor(() =>
        findEl(dialog, '[role="radio"], input[type="radio"]', /habilitar subt|enable captions|turn on captions/i)
      );
      const plainChecked = (r) => r.getAttribute('aria-checked') === 'true' || r.checked === true;
      if (plain && !plainChecked(plain)) {
        console.log('[MAR] idioma: quitando "Subtítulos traducidos"');
        plain.click();
        await wait(500);
      }

      // 4) Desplegable "Idioma de la reunión"
      const combo = await waitFor(() =>
        findEl(
          dialog,
          '[role="combobox"], [aria-haspopup="listbox"], [aria-haspopup="true"]',
          /idioma de la reuni|meeting language|idioma|language/i
        )
      );
      if (!combo) return console.log('[MAR] idioma: no se encontró "Idioma de la reunión"');
      const current = combo.innerText.trim();
      if (LANG_OK.test(current)) return console.log('[MAR] idioma: ya está en', current);
      if (combo.getAttribute('aria-disabled') === 'true' || combo.disabled) {
        return console.log('[MAR] idioma: el desplegable está desactivado');
      }

      combo.click();
      const options = await waitFor(() => {
        const list = [...document.querySelectorAll('[role="option"]')].filter(visible);
        return list.length ? list : null;
      });
      if (!options) return console.log('[MAR] idioma: no se abrió la lista de idiomas');
      let choice = null;
      for (const re of LANG_PREFERRED) {
        choice = options.find((o) => re.test(o.innerText));
        if (choice) break;
      }
      if (!choice) {
        pressEscape();
        return console.log('[MAR] idioma: no hay español en la lista');
      }
      console.log('[MAR] idioma: cambiando de', current, 'a', choice.innerText.trim());
      choice.click();
      await wait(500);
    } finally {
      // 5) Cerrar el diálogo
      const close = dialog && findEl(dialog, 'button[aria-label]', /^(cerrar|close)/i);
      if (close) close.click();
      else pressEscape();
    }
  }

  // ---------- Mensajes desde la extensión ----------

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    switch (msg.type) {
      case 'get-state':
        sendResponse({
          platform: isTeams ? 'teams' : 'meet',
          inCall,
          lines: entries.length,
          audio: { recording: !!audio.id, since: audio.since, bytes: audio.bytes }
        });
        break;
      case 'stop-audio':
        stopAudio();
        sendResponse({ ok: true });
        break;
      case 'get-transcript':
        sendResponse({ entries });
        break;
    }
  });

  // ---------- Ciclo ----------

  setInterval(() => {
    const active = callActive();
    if (active && !inCall) onCallStart();
    if (!active && inCall) onCallEnd();
    inCall = active;
    if (inCall) readCaptions();
    persist();
  }, 1000);
})();
