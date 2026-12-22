const $ = (id) => document.getElementById(id);
const els = {
  pill: $('pill'), platform: $('platform'), contextText: $('context-text'),
  lines: $('lines'), note: $('transcript-note'), download: $('download'),
  status: $('status')
};

const PLATFORMS = { meet: 'Google Meet', teams: 'Microsoft Teams' };
let tab = null;

const send = (msg) => chrome.runtime.sendMessage({ target: 'background', ...msg });

function setStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.classList.toggle('error', isError);
}

async function renderContext() {
  const url = tab?.url ?? '';
  const platform = url.includes('meet.google.com') ? 'meet' : url.includes('teams.') ? 'teams' : null;
  const info = platform ? await chrome.tabs.sendMessage(tab.id, { type: 'get-state' }).catch(() => null) : null;

  els.platform.textContent = platform ? PLATFORMS[platform] : 'Otra pestaña';
  els.platform.classList.toggle('live', !!info?.inCall);
  els.pill.textContent = info?.inCall ? 'En llamada' : 'Listo';
  els.contextText.textContent = info?.inCall
    ? 'Llamada en curso'
    : platform ? 'Sin llamada activa' : 'Abre una reunión de Meet o Teams';

    if (info) {
    els.lines.textContent = `${info.lines} ${info.lines === 1 ? 'línea' : 'líneas'}`;
    els.download.disabled = info.lines === 0;
    els.note.textContent = platform === 'teams' && !info.lines
      ? 'Activa subtítulos en directo en Teams'
      : 'Al terminar la llamada te preguntará si descargarla';
  } else {
    els.lines.textContent = '0 líneas';
    els.download.disabled = true;
  }

  const audio = info?.audio;
  const stop = $('audio-stop');
  stop.disabled = !audio?.recording;
  if (audio?.recording) {
    const secs = Math.floor((Date.now() - audio.since) / 1000);
    const mmss = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    $('audio-state').textContent = `Audio: grabando · ${mmss}`;
    $('audio-note').textContent = `${(audio.bytes / 1048576).toFixed(1)} MB · se guarda al colgar`;
  } else {
    $('audio-state').textContent = 'Audio: sin grabar';
    $('audio-note').textContent = 'Se graba solo durante la llamada y se guarda al colgar';
  }
}

$('audio-stop').addEventListener('click', async () => {
  $('audio-stop').disabled = true;
  await chrome.tabs.sendMessage(tab.id, { type: 'stop-audio' }).catch(() => null);
  setStatus('Guardando el audio en Descargas/reuniones…');
});

async function renderSaved() {
  const all = await chrome.storage.local.get(null);
  const items = Object.entries(all)
    .filter(([key, v]) => key.startsWith('transcript:') && v?.entries?.length)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, 5);

  $('saved-card').hidden = items.length === 0;
  $('saved-list').replaceChildren(
    ...items.map(([key, saved]) => {
      const row = document.createElement('li');

      const info = document.createElement('span');
      const when = new Date(saved.entries[0].t).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });
      const count = document.createElement('small');
      count.textContent = `${saved.entries.length} ${saved.entries.length === 1 ? 'línea' : 'líneas'}`;
      info.append(`${PLATFORMS[saved.platform] ?? 'Reunión'} · ${when}`, count);

      const download = document.createElement('button');
      download.type = 'button';
      download.className = 'secondary';
      download.textContent = 'Descargar';
      download.addEventListener('click', async () => {
        const res = await send({ type: 'download-saved', key });
        setStatus(res.ok ? 'Transcripción guardada en Descargas/reuniones' : res.error, !res.ok);
      });

      const analyze = document.createElement('button');
      analyze.type = 'button';
      analyze.className = 'secondary';
      analyze.textContent = 'Analizar';
      analyze.title = 'Enviar a calendar para analizarla con Claude';
      analyze.addEventListener('click', async () => {
        analyze.disabled = true;
        const res = await send({ type: 'analyze-saved', key });
        analyze.disabled = false;
        setStatus(res.ok ? 'Se abrió Claude con el análisis listo para empezar: presiona Enter.' : res.error, !res.ok);
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Borrar transcripción');
      remove.addEventListener('click', () => send({ type: 'delete-saved', key }));

      row.append(info, download, analyze, remove);
      return row;
    })
  );
}

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') renderSaved();
});

els.download.addEventListener('click', async () => {
  const res = await send({ type: 'save-transcript', tabId: tab.id });
  if (!res.ok) return setStatus(res.error, true);
  setStatus(res.result ? 'Transcripción guardada en Descargas/reuniones' : 'Aún no hay subtítulos', !res.result);
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await renderContext();
  renderSaved();
  setInterval(renderContext, 2000);
})();
