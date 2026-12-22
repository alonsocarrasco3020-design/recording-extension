# Meeting Transcript Saver (Chrome)

Extensión de Chrome (MV3) que **graba el audio** y guarda los **subtítulos** de reuniones de Google Meet y Microsoft Teams (web). Mismo funcionamiento que la versión de Firefox (`../firefox`).

## Instalación

1. Abre `chrome://extensions` y activa **Modo desarrollador**.
2. **Cargar descomprimida** → selecciona esta carpeta.
3. Tras cambiar código, pulsa el botón de recargar en la tarjeta de la extensión (y recarga la pestaña de la reunión para que tome el content script).

## Uso

- Entra a una llamada de **Meet**: los subtítulos se activan solos y, si el "Idioma de la reunión" no está en español, la extensión lo cambia en Configuración > Subtítulos. En **Teams** actívalos a mano (Más > Idioma y voz > Subtítulos en directo).
- Al **terminar la llamada** aparece un aviso en la página: "¿Descargar la transcripción?". Si aceptas, el `.txt` queda en `Descargas/reuniones/transcripcion-<fecha>.txt`.
- El **audio** se graba solo desde que entras a la llamada (el ícono muestra **REC**). Al colgar se guarda en `Descargas/reuniones/audio-<fecha>.webm`. Con **Guardar audio** en el popup lo guardas antes (y deja de grabar). En Teams sirve aunque los subtítulos no estén activados.
- El popup muestra cuántas líneas lleva la reunión, permite descargar el `.txt` antes de terminar y lista las transcripciones guardadas.

## Cómo funciona

- `content.js` detecta la llamada (botón de colgar), activa los subtítulos en Meet y lee en vivo los que la reunión muestra en pantalla (Meet: región "Captions"; Teams: `closed-caption-*`). Une las correcciones de Meet para no duplicar líneas.
- Se copian a `chrome.storage.local` cada ~3 s (una entrada por reunión y día, 14 días de vida). Si cierras la pestaña o se cae Chrome, la transcripción sigue en "Transcripciones guardadas" del popup. Lo único que se puede perder son los últimos segundos.
- Al terminar la llamada, `content.js` muestra un aviso (shadow DOM) con "Descargar .txt" / "No, gracias". Si aceptas, `background.js` genera y descarga el archivo; un mismo nombre por reunión, así que descargarlo otra vez lo reemplaza.
- Audio: `page-audio.js` corre en el mundo de la página (`world: MAIN`, antes que Meet/Teams) y registra sus `RTCPeerConnection`. Mezcla las pistas que llegan (los demás) y la que se envía (tu micrófono, solo mientras se envía) y las graba con `MediaRecorder` (Opus, 48 kbps, ~22 MB por hora). También toma lo que la página reproduce (`<audio>`/`<video>` y Web Audio), salvo tu micrófono: en la llamada real del 2026-12-03 en Meet no se grabó a los demás, y así llegan aunque una conexión se escape del registro. Cada 15 s escribe en la consola `[MAR] audio diag:` qué está grabando. No usa `tabCapture` porque exige un clic en la extensión en cada llamada.
- Los trozos de 5 s se escriben en IndexedDB (en el disco). Al colgar o al cerrar la pestaña, `offscreen.js` arma un solo archivo y `background.js` lo descarga. Si recargas la pestaña, se descarga cuando pasa 1 min sin trozos (un aviso `loading` de la pestaña ya no la cierra: Meet lo manda sin recargar y partía la grabación). Antes de descargar se revisa que el .webm se pueda abrir; si una parte quedó sin cabecera, se le pone la del primer trozo (guardada 1 día). Si no se puede arreglar, se descarga igual con `-danado` en el nombre. Si Chrome se cae, lo grabado se descarga al volver a abrirlo.
- Permisos: `storage`, `unlimitedStorage` (audio en IndexedDB), `downloads`, `offscreen` (armar el archivo de audio) y `nativeMessaging` (botón Analizar), más acceso a Meet y Teams.

## Limitaciones

- Los selectores del DOM de Meet y Teams no son una API pública y pueden cambiar sin aviso.
- Si cierras la pestaña sin colgar, no hay descarga automática: la transcripción queda en el popup.
- Teams de escritorio no es compatible (no es una pestaña de Chrome).
- Avisa a los participantes: grabar o transcribir una reunión puede requerir consentimiento según la jurisdicción.
