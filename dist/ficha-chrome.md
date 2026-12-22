# Ficha de Chrome Web Store — versión 0.7.0

Se edita a mano: Claude in Chrome no puede usar el panel (ver `PUBLICAR.md`, «La ficha se edita a mano»).

**AVISO:** En cada pestaña pulsa **Guardar borrador**. No pulses «Enviar para revisión»: lo hace `./publicar-chrome.sh`.

## Links

- **Privacidad** (urgente: sin esto Google puede rechazar la 0.7.0):
  https://chrome.google.com/webstore/devconsole/0d7f1c0f-fc64-4ca2-bd1b-885872278be1/pohpngagedlajcjcpkdjapnfmaddjdgo/edit/privacy
- **Ficha de Play Store** (descripción):
  https://chrome.google.com/webstore/devconsole/0d7f1c0f-fc64-4ca2-bd1b-885872278be1/pohpngagedlajcjcpkdjapnfmaddjdgo/edit

Si un link no abre la pestaña correcta, usa el menú de la izquierda del panel.

## Tarea 1: Pestaña Privacidad

1. Abre el link de **Privacidad**.
2. Busca la sección **Justificación de permisos**. Hay un cuadro por permiso.
3. Pega cada texto en su cuadro. Los marcados **NUEVO** seguro están vacíos. Los demás, revísalos y cámbialos solo si
   están vacíos o dicen otra cosa.
4. Pulsa **Guardar borrador**.

**unlimitedStorage** (NUEVO):

```text
El audio de la llamada se guarda por partes en IndexedDB mientras dura la reunión (unos 22 MB por hora). Así no ocupa la memoria RAM y se puede recuperar si Chrome se cierra en plena llamada. Se borra apenas se descarga el archivo.
```

**offscreen** (NUEVO):

```text
El service worker de Chrome no puede usar MediaRecorder ni Web Audio. Un documento offscreen arma el archivo de audio de la llamada y se cierra al terminar la grabación. No muestra nada ni se conecta a ningún servidor.
```

**storage:**

```text
Guarda las transcripciones recientes de las reuniones para que no se pierdan si se cierra la pestaña o se recarga la página. Se borran solas a los 14 días o cuando el usuario las elimina. No se envía nada fuera del computador.
```

**downloads:**

```text
Guarda en la carpeta Descargas/reuniones del usuario la grabación de audio (.webm), al colgar la llamada o cuando el usuario la guarda desde el popup, y la transcripción (.txt), cuando el usuario acepta descargarla.
```

**nativeMessaging:**

```text
Se usa solo cuando el usuario pulsa "Descargar y analizar" al terminar una reunión, o "Analizar" en el popup. En ese momento la extensión envía la transcripción de esa reunión (texto de los subtítulos, nombres de los participantes, título y horario) a una aplicación de escritorio complementaria instalada por el usuario en su propio equipo. Esa aplicación guarda la transcripción localmente y abre el asistente de análisis. La extensión no envía nada a servidores externos y no usa este permiso en ningún otro momento. Sin esa aplicación, el botón solo muestra un aviso.
```

**Permisos de host** (meet.google.com, teams.microsoft.com, teams.live.com, teams.cloud.microsoft):

```text
Los patrones meet.google.com, teams.microsoft.com, teams.live.com y teams.cloud.microsoft se usan solo para dos content scripts: (1) content.js detecta cuándo empieza y termina la llamada y lee los subtítulos que la reunión muestra en pantalla, para guardarlos como transcripción; (2) page-audio.js registra las conexiones de audio de la reunión para grabar lo que se escucha y el micrófono del usuario, sin modificar lo que se envía o se recibe. La extensión no accede a ningún otro sitio ni envía datos fuera del computador del usuario.
```

**Propósito único** (si está vacío):

```text
Grabar el audio y los subtítulos de reuniones de Google Meet y Microsoft Teams (versión web) y guardarlos como archivos en el computador del usuario. La extensión graba el audio de la llamada (los demás participantes y el micrófono del usuario) desde que entra a la reunión, y guarda los subtítulos en vivo que la propia reunión muestra en pantalla. Todo se guarda localmente, en Descargas/reuniones.
```

**Código remoto:** «No, no uso código remoto».

## Tarea 2: Ficha de Play Store (descripción)

1. Abre el link de **Ficha de Play Store**.
2. Reemplaza el texto del cuadro **Descripción** por el de abajo.
3. Pulsa **Guardar borrador**.

```text
Meeting Transcript Saver guarda lo que pasa en tus reuniones de Google Meet y Microsoft Teams (versión web), sin enviar nada a ningún servidor.

• Audio: desde que entras a la llamada graba el audio de la reunión, con los demás participantes y tu micrófono, en un archivo .webm. El ícono muestra "REC" mientras graba. Al colgar se guarda solo en Descargas/reuniones. También puedes guardarlo antes desde el popup.
• Subtítulos: guarda los subtítulos en vivo en un archivo .txt con la hora y el nombre de quien habla. En Meet se activan solos; en Teams hay que activarlos a mano (Más > Idioma y voz > Subtítulos en directo).
• No se pierde nada si algo se cae: el audio se va guardando en el disco mientras grabas. Si Chrome se cierra en plena llamada, lo grabado se descarga al volver a abrirlo. Las transcripciones quedan en el popup durante 14 días.
• Analizar (opcional): si tienes instalado el programa local "calendar", el botón "Analizar" le envía la transcripción y ese programa abre Claude Code, en la app de escritorio de Claude, con el análisis listo para empezar. Al confirmarlo, el texto (nunca el audio) se envía a Anthropic con tu propia cuenta de Claude. Sin ese programa, el botón solo muestra un aviso.

Importante: la extensión depende de cómo Meet y Teams arman su página; puede dejar de funcionar si la cambian. Teams de escritorio no es compatible. Avisa a los participantes: grabar una reunión puede requerir su consentimiento según el país.
```

## Después

La 0.7.0 ya está subida como borrador (2026-12-01). Corre `./publicar-chrome.sh --solo-enviar` para enviarla a revisión.
