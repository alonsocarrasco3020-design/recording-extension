// Revisa y arregla el .webm que arma MediaRecorder antes de descargarlo:
// - Si el archivo no empieza con su cabecera (se cortó la grabación y esta parte quedó sin ella), se le pone la
//   cabecera del primer trozo y se parte desde el primer Cluster completo. Sin esto, ningún reproductor lo abre.
// - Agrega la duración. Chrome y Firefox lo graban como transmisión en vivo,
// sin el campo Duration: muchos reproductores no muestran el largo total ni dejan adelantar.
// La duración se saca del propio archivo (último Cluster + último bloque), no del reloj.
// Si el archivo no tiene la forma esperada, se devuelve tal cual: nunca se pierde la grabación.
// Este archivo es idéntico en chrome/ y firefox/.

const EBML = {
  header: 0x1a45dfa3,
  tracks: 0x1654ae6b,
  segment: 0x18538067,
  info: 0x1549a966,
  seekHead: 0x114d9b74,
  cues: 0x1c53bb6b,
  cluster: 0x1f43b675,
  timecodeScale: 0x2ad7b1,
  duration: 0x4489,
  timecode: 0xe7,
  simpleBlock: 0xa3,
  blockGroup: 0xa0,
  block: 0xa1,
};
const FRAME_MS = 20; // Un bloque de Opus dura 20 ms: el último también cuenta.

// Lee un número de largo variable (EBML vint). Con keepMarker se lee un ID; sin él, un tamaño.
function readVint(buf, pos, keepMarker) {
  const first = buf[pos];
  if (first === undefined || first === 0) return null;
  let len = 1;
  while (!(first & (0x80 >> (len - 1)))) len++;
  if (pos + len > buf.length) return null;
  let value = keepMarker ? first : first & (0xff >> len);
  let unknown = value === (0xff >> len);
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[pos + i];
    if (buf[pos + i] !== 0xff) unknown = false;
  }
  return { value, len, unknown: !keepMarker && unknown };
}

function readElement(buf, pos) {
  const id = readVint(buf, pos, true);
  if (!id) return null;
  const size = readVint(buf, pos + id.len, false);
  if (!size) return null;
  const dataStart = pos + id.len + size.len;
  return { id: id.value, start: pos, sizePos: pos + id.len, sizeLen: size.len, dataStart, size: size.unknown ? null : size.value };
}

function readUint(buf, start, len) {
  let v = 0;
  for (let i = 0; i < len; i++) v = v * 256 + buf[start + i];
  return v;
}

// Último instante con audio, en unidades de TimecodeScale (por defecto, milisegundos).
function lastTimecode(buf, from, end) {
  let clusterTc = 0;
  let last = null;
  const block = (start) => {
    const track = readVint(buf, start, false);
    if (!track) return;
    const rel = (buf[start + track.len] << 24) >> 16 | buf[start + track.len + 1]; // int16 con signo
    last = Math.max(last ?? 0, clusterTc + rel);
  };
  let pos = from;
  while (pos < end) {
    const el = readElement(buf, pos);
    if (!el) break;
    if (el.id === EBML.cluster) {
      pos = el.dataStart; // Se entra al Cluster: sus hijos se recorren en este mismo ciclo.
      continue;
    }
    if (el.size === null) break;
    if (el.id === EBML.timecode) clusterTc = readUint(buf, el.dataStart, el.size);
    else if (el.id === EBML.simpleBlock) block(el.dataStart);
    else if (el.id === EBML.blockGroup) {
      const inner = readElement(buf, el.dataStart);
      if (inner?.id === EBML.block) block(inner.dataStart);
    }
    pos = el.dataStart + el.size;
  }
  return last;
}

function encodeSize(value, len) {
  const out = new Uint8Array(len);
  for (let i = len - 1; i >= 0; i--) {
    out[i] = value % 256;
    value = Math.floor(value / 256);
  }
  out[0] |= 0x80 >> (len - 1);
  return out;
}

// Recibe el archivo entero y devuelve uno nuevo con la duración, o el mismo si no se pudo.
function fixWebmDuration(buf) {
  try {
    const header = readElement(buf, 0);
    if (!header || header.size === null) return buf;
    const segment = readElement(buf, header.dataStart + header.size);
    if (segment?.id !== EBML.segment) return buf;

    // Hijos del Segment hasta el primer Cluster: ahí está Info.
    let info = null;
    let pos = segment.dataStart;
    while (pos < buf.length) {
      const el = readElement(buf, pos);
      if (!el || el.id === EBML.cluster) break;
      // Con SeekHead o Cues, agrandar Info correría posiciones guardadas: mejor no tocar.
      // Firefox escribe un SeekHead vacío (tamaño 0): no guarda posiciones, así que no molesta.
      const hasPositions = (el.id === EBML.seekHead && el.size !== 0) || el.id === EBML.cues;
      if (hasPositions || el.size === null) return buf;
      if (el.id === EBML.info) info = el;
      pos = el.dataStart + el.size;
    }
    if (!info) return buf;

    let scale = 1e6;
    let durationEl = null;
    for (let p = info.dataStart; p < info.dataStart + info.size; ) {
      const el = readElement(buf, p);
      if (!el || el.size === null) return buf;
      if (el.id === EBML.timecodeScale) scale = readUint(buf, el.dataStart, el.size);
      if (el.id === EBML.duration) durationEl = el;
      p = el.dataStart + el.size;
    }

    const last = lastTimecode(buf, pos, buf.length);
    if (last === null) return buf;
    const duration = last + (FRAME_MS * 1e6) / scale;

    // Ya trae duración de 8 bytes: solo se reemplaza el valor.
    if (durationEl?.size === 8) {
      const out = buf.slice();
      new DataView(out.buffer).setFloat64(durationEl.dataStart, duration);
      return out;
    }
    if (durationEl) return buf;

    // Se agrega Duration (ID 0x4489, tamaño 8, float64) al final de Info.
    const extra = new Uint8Array(11);
    extra.set([0x44, 0x89, 0x88]);
    new DataView(extra.buffer).setFloat64(3, duration);
    const newInfoSize = info.size + extra.length;
    if (newInfoSize >= 2 ** (7 * info.sizeLen) - 1) return buf;

    const infoEnd = info.dataStart + info.size;
    const out = new Uint8Array(buf.length + extra.length);
    out.set(buf.subarray(0, infoEnd));
    out.set(extra, infoEnd);
    out.set(buf.subarray(infoEnd), infoEnd + extra.length);
    out.set(encodeSize(newInfoSize, info.sizeLen), info.sizePos);
    // Si el Segment tiene tamaño conocido, crece lo mismo.
    if (segment.size !== null) {
      const newSegSize = segment.size + extra.length;
      if (newSegSize >= 2 ** (7 * segment.sizeLen) - 1) return buf;
      out.set(encodeSize(newSegSize, segment.sizeLen), segment.sizePos);
    }
    return out;
  } catch (err) {
    console.warn('[MAR] audio: no se pudo agregar la duración', err);
    return buf;
  }
}

// Posición del primer Cluster si el archivo tiene cabecera completa (EBML + Segment + Tracks); si no, null.
function webmHeaderEnd(buf) {
  const header = readElement(buf, 0);
  if (header?.id !== EBML.header || header.size === null) return null;
  const segment = readElement(buf, header.dataStart + header.size);
  if (segment?.id !== EBML.segment) return null;
  let tracks = false;
  for (let pos = segment.dataStart; pos < buf.length; ) {
    const el = readElement(buf, pos);
    if (!el || (el.size === null && el.id !== EBML.cluster)) return null;
    if (el.id === EBML.cluster) return tracks ? pos : null;
    if (el.id === EBML.tracks) tracks = true;
    pos = el.dataStart + el.size;
  }
  return null;
}

// Primer Cluster de verdad en bytes sueltos: el ID seguido de un Timecode.
function findCluster(buf) {
  for (let i = 0; i + 4 < buf.length; i++) {
    if (buf[i] !== 0x1f || buf[i + 1] !== 0x43 || buf[i + 2] !== 0xb6 || buf[i + 3] !== 0x75) continue;
    const el = readElement(buf, i);
    if (el && readElement(buf, el.dataStart)?.id === EBML.timecode) return i;
  }
  return null;
}

// Se puede reproducir: tiene cabecera y al menos un bloque de audio.
function isPlayableWebm(buf) {
  try {
    const end = webmHeaderEnd(buf);
    return end !== null && lastTimecode(buf, end, buf.length) !== null;
  } catch {
    return false;
  }
}

// head: primer trozo de la grabación (trae la cabecera), o null. body: el archivo armado.
// Devuelve { buf, ok, repaired }. Si no se puede arreglar, buf es el original: nunca se pierde lo grabado.
function prepareWebm(head, body) {
  let buf = body;
  let repaired = false;
  if (!isPlayableWebm(body) && head) {
    try {
      const headerEnd = webmHeaderEnd(head);
      const cluster = findCluster(body);
      if (headerEnd !== null && cluster !== null) {
        const out = new Uint8Array(headerEnd + body.length - cluster);
        out.set(head.subarray(0, headerEnd));
        out.set(body.subarray(cluster), headerEnd);
        if (isPlayableWebm(out)) {
          buf = out;
          repaired = true;
        }
      }
    } catch (err) {
      console.warn('[MAR] audio: no se pudo reparar el archivo', err);
    }
  }
  const ok = isPlayableWebm(buf);
  return { buf: ok ? fixWebmDuration(buf) : buf, ok, repaired };
}

if (typeof module !== 'undefined') module.exports = { fixWebmDuration, prepareWebm, isPlayableWebm };
