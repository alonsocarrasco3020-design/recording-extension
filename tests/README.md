# Pruebas

`llamada-meet.js` prueba la extensión de Chrome de punta a punta con una llamada de Meet simulada (`meet-falso.html`).
Carga la extensión en Chromium, graba unos 20 s y cambia la URL a mitad de la llamada (Chrome avisa `loading` sin
recargar, como hace Meet). Después cuelga y revisa el audio descargado. Pasa si se cumple todo esto:

1. Hay un solo archivo de audio.
2. El archivo se abre y se decodifica sin errores.
3. Dura toda la llamada.
4. Tiene a los demás (tono de 440 Hz) y tu micrófono (tono de 880 Hz).

En la simulación, el audio de los demás llega por una conexión que escapa del registro de `page-audio.js`, y la página
lo reproduce con `<audio>`. Así pasó en la llamada real de Meet del 2026-12-03.

## Requisitos

- Node 18 o más nuevo, y `npm install` dentro de `tests/`.
- Un Chromium de Playwright: `npx playwright-core install chromium`. Si no está la versión exacta, la prueba usa la más
  nueva que encuentre en la caché de Playwright. También puedes indicar otro con `CHROME_PATH`.
- `ffmpeg` y `ffprobe` en el `PATH`.

## Uso

```bash
cd tests && npm install
```

```bash
node tests/llamada-meet.js
```

Con un argumento prueba otra versión, como carpeta o como ZIP:

```bash
node tests/llamada-meet.js ruta/a/otra-version.zip
```

Los ZIP no se suben al repositorio y su historia empieza en la 0.7.1, así que un clon no trae la 0.7.0. Con el
ZIP de la 0.7.0 la prueba debe fallar; sin ese ZIP, esa comparación no se puede repetir en un clon.

Termina con código 0 si pasó, 1 si falló y 2 si la prueba no pudo correr. El audio descargado queda en una carpeta
temporal, y la prueba muestra la ruta al final.
