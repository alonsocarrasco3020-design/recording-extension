// Corre en el mundo de la página (world: MAIN) antes que los scripts de Meet/Teams.
// Mismo archivo en Chrome y Firefox. Firefox no tiene tabCapture y en Chrome exige un clic en la extensión:
// en vez de capturar la pestaña, se registran las RTCPeerConnection de la reunión y se mezclan con Web Audio las pistas de audio que llegan (los demás) y las que se envían (tu
// micrófono, solo mientras de verdad se envía: si te silencias, Meet/Teams lo quitan o lo desactivan).
// Además se toman los MediaStream que la página reproduce (<audio>/<video> o Web Audio): si una conexión se
// escapa del registro (por ejemplo, una reconexión), el sonido de los demás igual llega por ahí.
// La mezcla se graba con MediaRecorder y los trozos se mandan a content.js por postMessage.
(() => {
  const TAG = '__meeting_audio__';
  const CHUNK_MS = 5000;
  const DIAG_MS = 15000; // Cada cuánto se escribe en la consola qué se está grabando.
  const peers = new Set();
  const played = new Set(); // MediaStream que la página reproduce.

  // Toda RTCPeerConnection real pasa por alguno de estos métodos: así se registra sin reemplazar el constructor.
  const proto = window.RTCPeerConnection?.prototype;
  if (!proto) return;
  for (const name of ['setLocalDescription', 'setRemoteDescription', 'addTrack', 'addTransceiver', 'createOffer']) {
    const original = proto[name];
    if (typeof original !== 'function') continue;
    proto[name] = function (...args) {
      peers.add(this);
      return original.apply(this, args);
    };
  }

  // Lo que la página reproduce: srcObject de <audio>/<video> y createMediaStreamSource de Web Audio.
  const srcObject = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject');
  if (srcObject?.set) {
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
      ...srcObject,
      set(value) {
        if (value instanceof MediaStream) played.add(value);
        srcObject.set.call(this, value);
      }
    });
  }
  // Tu micrófono solo se graba mientras se envía: sus pistas no se toman desde lo que se reproduce
  // (la vista previa de Meet puede seguir con el micrófono aunque estés silenciado).
  const ownTracks = new WeakSet();
  const gum = navigator.mediaDevices?.getUserMedia;
  if (gum) {
    navigator.mediaDevices.getUserMedia = async function (...args) {
      const stream = await gum.apply(this, args);
      for (const t of stream.getTracks()) ownTracks.add(t);
      return stream;
    };
  }
  const createSource = window.AudioContext?.prototype.createMediaStreamSource;
  if (createSource) {
    AudioContext.prototype.createMediaStreamSource = function (stream) {
      if (stream instanceof MediaStream) played.add(stream);
      return createSource.call(this, stream);
    };
  }

  let ctx = null;
  let dest = null;
  let recorder = null;
  let syncTimer = null;
  const sources = new Map(); // track -> { node, sink }

  const post = (msg) => window.postMessage({ [TAG]: 'from-page', ...msg }, location.origin);

  // Pista -> de dónde salió ('recibe', 'envía' o 'reproduce'), para el diagnóstico.
  function wantedTracks() {
    const tracks = new Map();
    for (const pc of peers) {
      if (pc.signalingState === 'closed') {
        peers.delete(pc);
        continue;
      }
      for (const r of pc.getReceivers()) if (r.track?.kind === 'audio') tracks.set(r.track, 'recibe');
      for (const s of pc.getSenders()) if (s.track?.kind === 'audio') tracks.set(s.track, 'envía');
    }
    for (const stream of played) {
      const audio = stream.getAudioTracks();
      if (audio.length && audio.every((t) => t.readyState === 'ended')) played.delete(stream);
      for (const t of audio) if (!tracks.has(t) && !ownTracks.has(t)) tracks.set(t, 'reproduce');
    }
    for (const t of tracks.keys()) if (t.readyState !== 'live') tracks.delete(t);
    return tracks;
  }

  function diagnose() {
    const conns = [...peers].map((pc) => `${pc.connectionState}(recibe ${pc.getReceivers().filter((r) => r.track?.kind === 'audio').length}, envía ${pc.getSenders().filter((s) => s.track?.kind === 'audio').length})`);
    const tracks = [...sources.values()].map(({ origin, track }) => `${origin}:${track.muted ? 'muda' : 'activa'}${track.enabled ? '' : '(apagada)'}`);
    console.log(`[MAR] audio diag: conexiones=[${conns.join(', ')}] reproduce=${played.size} grabando=[${tracks.join(', ')}] contexto=${ctx?.state}`);
  }

  function sync() {
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const wanted = wantedTracks();
    for (const [track, src] of sources) {
      if (!wanted.has(track)) {
        release(src);
        sources.delete(track);
      }
    }
    for (const [track, origin] of wanted) {
      if (sources.has(track)) continue;
      try {
        const stream = new MediaStream([track]);
        const node = createSource.call(ctx, stream);
        node.connect(dest); // Solo a la grabación, no a los parlantes.
        // Chrome entrega silencio a Web Audio si una pista remota no está también en un elemento <audio>.
        // Este va silenciado: no suena dos veces.
        const sink = new Audio();
        sink.muted = true;
        srcObject.set.call(sink, stream); // Sin pasar por el registro de lo que reproduce la página.
        sink.play().catch(() => {});
        sources.set(track, { node, sink, origin, track });
        console.log('[MAR] audio: pista agregada', origin, track.label);
      } catch (err) {
        console.log('[MAR] audio: no se pudo agregar una pista', err);
      }
    }
  }

  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function start(id) {
    if (recorder) return;
    ctx = new AudioContext();
    dest = ctx.createMediaStreamDestination();
    sync();
    let ticks = 0;
    syncTimer = setInterval(() => {
      sync();
      if (++ticks % (DIAG_MS / 1000) === 0) diagnose();
    }, 1000);

    const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m));
    // 48 kbps en Opus basta para voz: ~22 MB por hora.
    recorder = new MediaRecorder(dest.stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48000 });
    const mime = recorder.mimeType || mimeType || 'audio/webm';
    let seq = 0;
    // Los trozos se codifican en orden: cada uno espera al anterior para no desordenarlos.
    let queue = Promise.resolve();
    recorder.ondataavailable = (e) => {
      if (!e.data.size) return;
      const n = seq++;
      queue = queue.then(async () => post({ type: 'chunk', id, seq: n, mime, data: await toBase64(e.data) }));
    };
    recorder.onstop = () => {
      queue = queue.then(() => post({ type: 'stopped', id }));
      cleanup();
    };
    recorder.start(CHUNK_MS);
    console.log('[MAR] audio: grabando', mime);
    post({ type: 'started', id, mime });
  }

  function release({ node, sink }) {
    node.disconnect();
    sink.pause();
    srcObject.set.call(sink, null);
  }

  function cleanup() {
    clearInterval(syncTimer);
    for (const src of sources.values()) release(src);
    sources.clear();
    ctx?.close().catch(() => {});
    ctx = dest = recorder = null;
  }

  function stop() {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.[TAG] !== 'to-page') return;
    if (e.data.type === 'start') start(String(e.data.id));
    if (e.data.type === 'stop') stop();
  });
})();
