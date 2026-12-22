#!/usr/bin/env node
// Prueba de punta a punta de la extensión de Chrome con una llamada de Meet simulada (meet-falso.html).
// Carga la extensión en Chromium, graba ~20 s, cambia la URL a mitad de la llamada (Chrome avisa "loading"
// sin recargar la página, como hace Meet), cuelga y revisa el audio que la extensión descargó:
//   1. Un solo archivo de audio (antes, el aviso "loading" partía la grabación).
//   2. Que se abra y se decodifique sin errores.
//   3. Que dure lo que duró la llamada.
//   4. Que tenga a los demás (tono de 440 Hz) y tu micrófono (tono de 880 Hz).
//
// Uso:  node tests/llamada-meet.js [carpeta de la extensión o .zip]   (por defecto: chrome/)
// Necesita: npm install (en tests/), un Chromium de Playwright y ffmpeg/ffprobe en el PATH. Ver tests/README.md.
// Termina con código 0 si pasó y 1 si falló.

const { chromium } = require('playwright-core');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CALL_MS = 20000; // Duración de la llamada simulada.
const SWITCH_MS = 8000; // Momento en que cambia la URL.
const MIN_DB = -20; // Volumen medio mínimo de cada tono para contar como presente.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function prepareExtension(arg) {
  const target = path.resolve(arg || path.join(__dirname, '..', 'chrome'));
  if (!target.endsWith('.zip')) return target;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mar-ext-'));
  execFileSync('unzip', ['-q', target, '-d', dir]);
  return dir;
}

// Volumen medio (dB) del archivo, o de una banda de frecuencia si se da `freq`.
function meanVolume(file, freq) {
  const filter = freq ? `bandpass=f=${freq}:width_type=h:w=30,volumedetect` : 'volumedetect';
  const out = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', filter, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const m = out.match(/mean_volume:\s*(-?[\d.]+) dB/);
  return m ? Number(m[1]) : null;
}

function inspect(file) {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const decode = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' });
  return {
    duration: Number(probe.stdout.trim()) || null,
    errors: (probe.stderr + decode.stderr).trim(),
    others: meanVolume(file, 440),
    mine: meanVolume(file, 880),
  };
}

// Chromium a usar: CHROME_PATH, el que espera esta versión de Playwright o, si no está, el más nuevo que
// Playwright haya instalado antes (en su caché: ~/Library/Caches/ms-playwright, ~/.cache/ms-playwright…).
function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const expected = chromium.executablePath();
  if (fs.existsSync(expected)) return expected;
  const match = expected.match(/^(.*)[\\/]chromium-(\d+)[\\/](.*)$/);
  if (match) {
    const [, cache, , rest] = match;
    const builds = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)) : [];
    builds.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
    for (const b of builds) {
      const exe = path.join(cache, b, rest);
      if (fs.existsSync(exe)) return exe;
    }
  }
  throw new Error('No hay Chromium de Playwright. Corre "npx playwright-core install chromium" o define CHROME_PATH.');
}

async function runCall(extDir, outDir) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mar-profile-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: findChromium(),
    headless: true,
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--autoplay-policy=no-user-gesture-required',
      // Chromium oculta la IP local de WebRTC tras un nombre .local (mDNS), y no todas las redes lo resuelven.
      // Sin esto, la conexión simulada puede quedar en "new" y el audio de los demás (440 Hz) no llega.
      '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  });
  try {
    let [sw] = ctx.serviceWorkers();
    sw ??= await ctx.waitForEvent('serviceworker');
    const extId = sw.url().split('/')[2];

    // Las descargas no pasan por Playwright: se anotan y después se leen sus URL blob: desde la extensión.
    await sw.evaluate(() => {
      self.__downloads = [];
      chrome.downloads.download = async (opts) => {
        self.__downloads.push(opts);
        return 1000 + self.__downloads.length;
      };
    });

    const html = fs.readFileSync(path.join(__dirname, 'meet-falso.html'), 'utf8');
    await ctx.route('https://meet.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const page = await ctx.newPage();
    const logs = [];
    page.on('console', (m) => m.text().includes('[MAR] audio') && logs.push(m.text()));
    await page.goto('https://meet.google.com/abc-defg-hij');
    await page.waitForFunction(() => window.READY, null, { timeout: 15000 });

    await sleep(SWITCH_MS);
    // Cambio de URL sin recargar: Chrome manda tabs.onUpdated con status "loading".
    await page.evaluate(() => {
      history.pushState({}, '', location.pathname + '?r=1');
      location.hash = 'x';
    });
    await sleep(CALL_MS - SWITCH_MS);
    await page.evaluate(() => document.getElementById('leave').remove()); // Cuelga.
    await sleep(6000);

    const downloads = (await sw.evaluate(() => self.__downloads)).filter((d) => /audio-.*\.(webm|ogg)$/.test(d.filename));
    const reader = await ctx.newPage();
    await reader.goto(`chrome-extension://${extId}/manifest.json`);
    const files = [];
    for (const [i, d] of downloads.entries()) {
      const b64 = await reader.evaluate(async (url) => {
        const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
        let s = '';
        for (let j = 0; j < buf.length; j += 0x8000) s += String.fromCharCode(...buf.subarray(j, j + 0x8000));
        return btoa(s);
      }, d.url);
      const file = path.join(outDir, `${i}-${path.basename(d.filename)}`);
      fs.writeFileSync(file, Buffer.from(b64, 'base64'));
      files.push({ file, name: d.filename });
    }
    return { files, logs };
  } finally {
    await ctx.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

(async () => {
  const extDir = prepareExtension(process.argv[2]);
  const version = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8')).version;
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mar-audio-'));
  console.log(`Extensión ${version} (${extDir})`);
  console.log(`Llamada simulada de ${CALL_MS / 1000} s, con cambio de URL a los ${SWITCH_MS / 1000} s…`);

  const { files } = await runCall(extDir, outDir);
  const checks = [];
  const check = (ok, text) => checks.push({ ok, text });

  check(files.length === 1, `Un solo archivo de audio (descargó ${files.length})`);
  for (const { file, name } of files) {
    const r = inspect(file);
    const label = path.basename(name);
    check(!r.errors, `${label}: se abre sin errores${r.errors ? ` (${r.errors.split('\n')[0]})` : ''}`);
    if (files.length === 1) {
      check(r.duration !== null && r.duration >= (CALL_MS - 5000) / 1000, `${label}: dura toda la llamada (${r.duration ?? '?'} s)`);
    }
    check(r.others !== null && r.others > MIN_DB, `${label}: tiene a los demás, 440 Hz (${r.others ?? '?'} dB)`);
    check(r.mine !== null && r.mine > MIN_DB, `${label}: tiene tu micrófono, 880 Hz (${r.mine ?? '?'} dB)`);
  }

  for (const c of checks) console.log(`${c.ok ? '  ✔' : '  ✘'} ${c.text}`);
  const passed = checks.every((c) => c.ok);
  console.log(passed ? 'PASÓ' : 'FALLÓ');
  console.log(`Audio descargado en: ${outDir}`);
  process.exit(passed ? 0 : 1);
})().catch((err) => {
  console.error('Error al correr la prueba:', err);
  process.exit(2);
});
