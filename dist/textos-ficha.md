# Textos para la ficha de Firefox Add-ons (addons.mozilla.org)

Versión 0.6.1 · ZIP: `meeting-transcript-saver-firefox-0.6.1.zip`

## Nombre
Meeting Transcript Saver

## Resumen (máx. 250 caracteres)
Graba el audio y guarda los subtítulos de tus reuniones de Google Meet y Microsoft Teams (web). Todo queda en tu computador, en Descargas/reuniones.

## Descripción
Meeting Transcript Saver guarda lo que pasa en tus reuniones de Google Meet y Microsoft Teams (versión web), sin enviar nada a ningún servidor.

- **Audio:** desde que entras a la llamada graba el audio de la reunión, con los demás participantes y tu micrófono, en un archivo .webm. El ícono muestra "REC" mientras graba. Al colgar se guarda solo en Descargas/reuniones. También puedes guardarlo antes desde el popup.
- **Subtítulos:** guarda los subtítulos en vivo en un archivo .txt con la hora y el nombre de quien habla. En Meet se activan solos; en Teams hay que activarlos a mano (Más > Idioma y voz > Subtítulos en directo).
- **No se pierde nada si algo se cae:** el audio se va guardando en el disco mientras grabas. Si Firefox se cierra en plena llamada, lo grabado se descarga al volver a abrirlo. Las transcripciones quedan en el popup durante 14 días.
- **Analizar (opcional):** si tienes instalado el programa local "calendar", el botón "Analizar" le envía la transcripción y ese programa abre Claude Code, en la app de escritorio de Claude, con el análisis listo para empezar. Al confirmarlo, el texto (nunca el audio) se envía a Anthropic con tu propia cuenta de Claude. Sin ese programa, el botón solo muestra un aviso.

Importante: la extensión depende de cómo Meet y Teams arman su página; puede dejar de funcionar si la cambian. Teams de escritorio no es compatible. Avisa a los participantes: grabar una reunión puede requerir su consentimiento según el país.

## Categorías
Productividad (Other: Herramientas de oficina / Social y comunicación)

## Etiquetas
reuniones, grabadora, transcripción, google meet, microsoft teams

## Idioma por defecto
Español

## Licencia
Todos los derechos reservados (o la que prefieras)

## Política de privacidad
Pegar el contenido de `politica-de-privacidad.md`.

## Notas para el revisor
El código no está minificado ni empaquetado: lo que se ve en el ZIP es el código fuente.

Permisos:
- **storage:** guardar las transcripciones recientes (14 días) para recuperarlas si se cierra la pestaña.
- **unlimitedStorage:** el audio se escribe por trozos en IndexedDB mientras dura la llamada (unos 22 MB por hora) para no tenerlo en RAM y poder recuperarlo si Firefox se cae. Se borra apenas se descarga el archivo.
- **downloads:** guardar el audio (.webm) y la transcripción (.txt) en Descargas/reuniones.
- **nativeMessaging:** solo cuando el usuario pulsa "Analizar", se envía la transcripción al programa local `cl.alonso.calendar`, instalado aparte por el usuario. Ese programa abre una sesión de Claude Code (`claude://code/new`) con el pedido de análisis; la transcripción va a Anthropic solo cuando el usuario la confirma ahí, con su propia cuenta. La extensión no se conecta a ningún servidor. Sin el programa, la función queda desactivada.
- **Permisos de host (meet.google.com, teams.microsoft.com, teams.live.com):** detectar el inicio y el fin de la llamada, leer los subtítulos que la reunión muestra en pantalla y grabar el audio de la llamada.

Cómo se graba el audio: Firefox no tiene `tabCapture`, así que `page-audio.js` corre en el mundo de la página (`world: "MAIN"`, `document_start`) y envuelve algunos métodos de `RTCPeerConnection.prototype` (`setLocalDescription`, `setRemoteDescription`, `addTrack`, `addTransceiver` y `createOffer`) solo para registrar las conexiones de la reunión. Mezcla sus pistas de audio con Web Audio, sin reproducirlas por los parlantes, y las graba con `MediaRecorder`. No modifica lo que se envía ni lo que se recibe en la llamada.

Para probar: entrar a una llamada de Google Meet (meet.google.com/new), hablar unos segundos y colgar. Aparecen `audio-<fecha>.webm` y, si hubo subtítulos, el aviso para descargar el .txt.
