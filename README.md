# Meeting recorder

Extensión para grabar el audio y guardar la transcripción (subtítulos) de reuniones de Google Meet y Microsoft Teams (web). El audio se guarda solo al colgar; la transcripción pregunta antes.

| Carpeta | Navegador | Qué hace |
|---|---|---|
| `chrome/` | Chrome (MV3) | Subtítulos → `.txt` y audio → `.webm` |
| `firefox/` | Firefox (MV3) | Subtítulos → `.txt` y audio → `.webm` |
| `dist/` | — | ZIPs para publicar, textos de la ficha y política de privacidad |

Qué se guarda en cada plataforma (igual en Chrome y Firefox):

| Plataforma | Audio (`.webm`) | Subtítulos (`.txt`) |
|---|---|---|
| Google Meet | Solo, desde que entras a la llamada | Se activan solos |
| Microsoft Teams (web) | Solo, desde que entras a la llamada | Hay que activarlos a mano: Más > Idioma y voz > Subtítulos en directo |

El audio incluye a los demás y tu micrófono. Teams de escritorio no es compatible.

Cada carpeta tiene su propio README con la instalación. `content.js`, `page-audio.js`, `webm-duration.js` y `popup.*` son **idénticos** en las dos carpetas: si cambias uno, cópialo a la otra. Cambian el manifest y `background.js`: el service worker de Chrome no tiene `URL.createObjectURL`, así que Chrome descarga el `.txt` con una URL `data:` y arma el audio en un documento offscreen (`chrome/offscreen.*`). Los ZIP de la 0.7.0 están en `dist/` (también quedan los de versiones anteriores).

Versiones (2026-12-18): Chrome Web Store y Firefox tienen publicada la 0.7.1; en Firefox la 0.7.2 está subida, en espera de aprobación de Mozilla. La 0.7.2 corrige la duración del `.webm` en Firefox, que la 0.7.1 no alcanzaba a agregar. La 0.7.1 agrega la duración al `.webm` con `webm-duration.js`: MediaRecorder lo graba sin ella y los reproductores no mostraban el largo ni dejaban adelantar.

Pendientes y avance: `TAREAS.md` (formato estándar de `calendar`; reglas en `CLAUDE.local.md`). Publicación: `dist/PUBLICAR.md`.
