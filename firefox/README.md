# Meeting Transcript Saver (Firefox)

Versión de Firefox de Meeting Transcript Saver: guarda los **subtítulos** de reuniones de Google Meet y Microsoft Teams (web) como `.txt` y además **graba el audio** de la llamada. Funciona igual que la versión de Chrome (`../chrome`).

## Probar en Firefox
1. Abre `about:debugging#/runtime/this-firefox`.
2. **Cargar complemento temporal…** → elige `manifest.json` de esta carpeta.
3. Entra a una llamada de Meet o Teams. En Meet los subtítulos se activan solos; en Teams actívalos a mano (Más > Idioma y voz > Subtítulos en directo).
4. El audio se graba solo desde que entras a la llamada (el ícono muestra **REC**) y al colgar se guarda en `Descargas/reuniones/audio-<fecha>.webm`. Con **Guardar audio** en el popup lo guardas antes de colgar (y deja de grabar).
5. Al terminar la llamada aparece un aviso para descargar el `.txt` en `Descargas/reuniones/`. También puedes bajarlo antes con **Descargar .txt** en el popup, o después desde "Transcripciones guardadas".

Un complemento temporal se quita al cerrar Firefox. Para dejarlo instalado hay que firmarlo en addons.mozilla.org.

## Cómo funciona
- `content.js` lee los subtítulos que la reunión muestra en pantalla y une las correcciones de Meet para no duplicar líneas.
- Se copian a `storage.local` cada ~3 s (una entrada por reunión y día, 14 días de vida).
- Al terminar la llamada `content.js` muestra un aviso; si aceptas, `background.js` genera el archivo y lo descarga en `Descargas/reuniones/`.
- Los selectores del DOM de Meet y Teams no son una API pública y pueden cambiar sin aviso.
- Audio: Firefox no tiene `tabCapture`, así que `page-audio.js` corre en el mundo de la página (`world: MAIN`, antes que Meet/Teams) y registra sus `RTCPeerConnection`. Cada segundo mezcla con Web Audio las pistas que llegan (los demás) y la que se envía (tu micrófono, tal como se envía: al silenciarte Meet/Teams lo cortan o lo apagan, así que no debería grabarse; compruébalo en la primera llamada) y las graba con `MediaRecorder` (Opus, 48 kbps, ~22 MB por hora). También toma lo que la página reproduce (`<audio>`/`<video>` y Web Audio), salvo tu micrófono: en la llamada real del 2026-12-03 en Meet no se grabó a los demás, y así llegan aunque una conexión se escape del registro. Cada 15 s escribe en la consola `[MAR] audio diag:` qué está grabando. Los trozos de 5 s pasan por `content.js` al background, que los escribe al tiro en IndexedDB (en el disco, dentro del perfil de Firefox; por eso el permiso `unlimitedStorage`): la RAM no crece con la duración de la reunión. Al colgar o al cerrar la pestaña arma un solo archivo y lo borra de la base (se pierden como mucho los últimos 5 s); si recargas, cuando pasa 1 min sin trozos. Antes de descargar revisa que el .webm se pueda abrir y, si una parte quedó sin cabecera, le pone la del primer trozo; si no se puede, lo descarga igual con `-danado` en el nombre.
- Si Firefox o la extensión se caen en plena llamada, lo grabado sigue en IndexedDB: se descarga solo al volver a abrir Firefox, o cuando la grabación lleva 1 minuto sin trozos nuevos.
- Avisa a los participantes: grabar una reunión puede requerir consentimiento según la jurisdicción.
