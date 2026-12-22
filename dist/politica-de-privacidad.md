# Política de privacidad — Meeting Transcript Saver

Última actualización: 17 de noviembre de 2026

## Qué datos procesa la extensión
- **Audio** de las reuniones de Google Meet y Microsoft Teams (web) en las que participas, desde que entras a la llamada hasta que cuelgas. Incluye a los demás participantes y tu micrófono tal como se envía a la llamada.
- **Subtítulos** que Google Meet o Microsoft Teams muestran en pantalla durante la llamada, con la hora y el nombre de quien habla.
- **Datos básicos de la reunión** (título de la pestaña, plataforma, hora de inicio y fin) para nombrar y ordenar los archivos.

## Dónde se guardan
- El audio y la transcripción se descargan **solo en tu computador**, en la carpeta Descargas/reuniones.
- Mientras dura la llamada, el audio se va guardando en el almacenamiento local de la extensión (IndexedDB, dentro de tu perfil de Firefox) para no perderlo si Firefox se cierra. Se borra apenas se descarga el archivo.
- Las transcripciones recientes se guardan también en el almacenamiento local de la extensión para que puedas recuperarlas desde el popup. Se eliminan automáticamente a los 14 días o cuando tú las borras.

## Qué se envía y a quién
- La extensión **no envía** audio, subtítulos ni ningún otro dato a servidores propios ni de terceros. No usa analítica, publicidad ni rastreo.
- **Botón "Analizar" (opcional):** solo cuando lo pulsas, se usa Claude Code, la herramienta de Anthropic, con tu propia cuenta de Claude:
  1. La extensión envía la transcripción y los datos básicos de la reunión a un programa instalado en tu computador ("calendar"). Ese programa la guarda en su propia carpeta.
  2. Ese programa abre una sesión nueva de Claude Code en la app de escritorio de Claude, con el pedido de análisis ya escrito. No se envía nada a Anthropic hasta que tú lo confirmas (presionando Enter).
  3. Al confirmar, el texto de la transcripción se envía a los servidores de Anthropic para que Claude lo analice, igual que cualquier conversación con Claude. Ese tratamiento se rige por los términos y la política de privacidad de tu cuenta de Claude, no por esta política.

  El audio nunca se envía; solo el texto de la transcripción. Si no tienes el programa "calendar" instalado, la extensión no envía nada.
- No se venden ni se transfieren datos a terceros.

## Consentimiento de los participantes
Grabar una reunión puede requerir el consentimiento de los participantes según la ley de tu país. Eres responsable de informarles y obtenerlo.

## Contacto
Dudas sobre esta política: alonso.carrasco.3020@gmail.com
