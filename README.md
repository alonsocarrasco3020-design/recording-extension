# Meeting Transcript Saver

Extensión de navegador para Google Meet y Microsoft Teams (web). Graba el audio de la llamada (los demás y tu
micrófono) y guarda los subtítulos como transcripción con hora y nombre de quien habla. Todo queda en tu computador.

- Chrome: [Chrome Web Store](https://chromewebstore.google.com/detail/pohpngagedlajcjcpkdjapnfmaddjdgo)
- Firefox: [addons.mozilla.org](https://addons.mozilla.org/addon/efb40576d6e34ddb9424/)

## Qué guarda

| Plataforma | Audio (`.webm`) | Subtítulos (`.txt`) |
|---|---|---|
| Google Meet | Solo, desde que entras a la llamada | Se activan solos |
| Microsoft Teams (web) | Solo, desde que entras a la llamada | Hay que activarlos a mano: Más > Idioma y voz > Subtítulos en directo |

El audio se descarga al colgar. La transcripción pregunta antes de descargarse. Teams de escritorio no es compatible.

El botón **Analizar** es opcional. Envía la transcripción a un programa local que no está en este repositorio
(Native Messaging). Sin ese programa, todo lo demás funciona igual.

## Carpetas

| Carpeta | Qué tiene |
|---|---|
| `chrome/` | Extensión para Chrome (Manifest V3). Instalación en `chrome/README.md` |
| `firefox/` | Extensión para Firefox (Manifest V3). Instalación en `firefox/README.md` |
| `tests/` | Prueba de punta a punta con una llamada de Meet simulada |
| `dist/` | Política de privacidad y datos de la ficha de Firefox |

`content.js`, `page-audio.js`, `webm-duration.js` y `popup.*` son idénticos en `chrome/` y `firefox/`. Si cambias
uno, cópialo a la otra carpeta. El manifest y `background.js` son distintos en cada navegador.

`publicar-chrome.sh` y `publicar-firefox.sh` suben una versión nueva a cada tienda. Necesitan claves de las tiendas
que no están en el repositorio.

## Pruebas

`tests/llamada-meet.js` carga la extensión de Chrome en Chromium y simula una llamada de Meet. A mitad de la
llamada cambia la URL, como hace Meet, y al final revisa el audio descargado:

- un solo archivo,
- que se abra sin errores y dure toda la llamada,
- que tenga a los demás y tu micrófono.

Cubre solo Chrome con un Meet simulado. No prueba Firefox ni Teams.

```bash
cd tests && npm ci && node llamada-meet.js
```

Requisitos y opciones: [tests/README.md](tests/README.md).

## Versiones

| Navegador | En la tienda | En este repositorio |
|---|---|---|
| Chrome | 0.7.1 | 0.7.1 |
| Firefox | 0.7.2 | 0.7.2 |

Datos de la tienda revisados el 2026-12-22.

## Licencia

© 2026. Todos los derechos reservados.
