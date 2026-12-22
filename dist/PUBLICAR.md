# Publicar la extensión de Firefox con la API de Mozilla

El script `publicar-firefox.sh` sube la versión de `firefox/` a addons.mozilla.org. También envía los textos de `dist/amo-metadata.json`: nombre, resumen, descripción, categoría, etiquetas, notas para el revisor y notas de la versión.

La API no envía la política de privacidad. Esa se pega a mano en la web (Tarea 3).

---

## Tarea 1: Crear las claves de la API (una sola vez)

**AVISO:** Las claves dan acceso para publicar en tu cuenta. No las escribas en ningún archivo del proyecto. No las pegues en el chat.

1. Abre `addons.mozilla.org/developers/addon/api/key/` en Firefox.
2. Inicia sesión con tu cuenta de Mozilla.
3. Haz clic en **Generar nuevas credenciales**.
4. Deja la página abierta. Muestra el **Emisor JWT** y el **Secreto JWT**.

## Tarea 2: Guardar las claves en el Llavero de macOS (una sola vez)

**NOTA:** Cada comando pide la clave. Pega la clave cuando la pida. La clave no queda en el historial de la terminal.

1. Abre la Terminal.
2. Escribe este comando y pega el **Emisor JWT** cuando lo pida:

```bash
security add-generic-password -s amo-api-key -a "$USER" -w
```

3. Escribe este comando y pega el **Secreto JWT** cuando lo pida:

```bash
security add-generic-password -s amo-api-secret -a "$USER" -w
```

4. Cierra la página de las claves.

## Tarea 3: Publicar una versión nueva

**PRECAUCIÓN:** Antes de publicar, prueba la extensión en una llamada real.

1. Si cambiaste el código, sube el número de `"version"` en `firefox/manifest.json`. Mozilla rechaza una versión que ya existe.
2. Si cambiaste los textos de la ficha, actualiza `dist/amo-metadata.json`.
3. Cambia las `release_notes` de `dist/amo-metadata.json` por los cambios de esta versión.
4. Abre la Terminal en la carpeta `recording-extension`.
5. Escribe este comando:

```bash
./publicar-firefox.sh
```

6. Espera el mensaje **Listo**.
7. Si la política de privacidad cambió, abre la página de la ficha en addons.mozilla.org.
8. Haz clic en **Administrar la política de privacidad**.
9. Copia todo el texto de `dist/politica-de-privacidad.md` en el campo.
10. Guarda los cambios.

**Resultado:** La versión queda en la fila de revisión de Mozilla. La revisión puede tardar desde unas horas hasta varios días. Mozilla te avisa por correo.

## Si el comando falla

- **"Faltan las claves de la API de Mozilla":** haz la Tarea 2.
- **Error 401 o "Unauthorized":** las claves están mal o vencieron. Haz la Tarea 1 y la Tarea 2 otra vez. Antes, borra las claves antiguas con `security delete-generic-password -s amo-api-key` y `security delete-generic-password -s amo-api-secret`.
- **"Version already exists":** haz el paso 1 de la Tarea 3.
- **Error en un campo de `amo-metadata.json`** (por ejemplo `default_locale` o `categories`): avísame con el mensaje de error. Si quieres publicar igual, quita ese campo del archivo y corre el comando otra vez.

---

# Publicar la extensión de Chrome con la API de Chrome Web Store

El script `publicar-chrome.sh` empaqueta `chrome/`, sube el ZIP a Chrome Web Store (API v2) y lo envía a revisión.

**NOTA:** La ficha ya existe y el registro ya está pagado. Los ID ya están en el script:

- **ID de la ficha:** `pohpngagedlajcjcpkdjapnfmaddjdgo`
- **ID del editor:** `0d7f1c0f-fc64-4ca2-bd1b-885872278be1`

Las credenciales OAuth ya están en el Llavero (2026-12-01). Las Tareas C2 y C3 solo se repiten si se pierden.

## Tarea C2: Crear las credenciales OAuth (una sola vez)

Proyecto de Google Cloud: `meetings-recorder` (`meetings-recorder-515616`).

1. Activa la API: `console.cloud.google.com/apis/library/chromewebstore.googleapis.com?project=meetings-recorder-515616`
2. Abre **Google Auth Platform** (`console.cloud.google.com/auth/overview`) y haz clic en **Comenzar**:
   - Nombre de la app y correo de asistencia: los tuyos.
   - Público: **Externo**.
3. En **Información de la marca → Dominio de la app**:
   - Página principal: `https://chromewebstore.google.com/detail/pohpngagedlajcjcpkdjapnfmaddjdgo`
   - Política de privacidad: `https://gist.github.com/alonsocarrasco3020-design/649018b81643714584cf110987310ce7`
   - Dominios autorizados: `google.com` y `github.com` (los dominios de las dos URL). Sin ellos sale «Falta el dominio…» y no se puede publicar. Guarda.
4. En **Público**, haz clic en **Publicar app**. Sin las URL del paso 3, Google no lo permite.

   **AVISO:** Si la app queda en modo Prueba, el refresh token vence a los 7 días.
5. En **Clientes → Crear cliente**: tipo **Aplicación web**, URI de redirección `https://developers.google.com/oauthplayground`. Copia el **ID de cliente** y el **Secreto**.
6. Abre `developers.google.com/oauthplayground`. En el engranaje, marca **Use your own OAuth credentials** y pega los dos valores.
7. En **Input your own scopes** escribe `https://www.googleapis.com/auth/chromewebstore`. Haz clic en **Authorize APIs**. Si sale "app no verificada": **Configuración avanzada → Ir a…**.
8. Haz clic en **Exchange authorization code for tokens**. Copia el **Refresh token**.

## Tarea C3: Guardar las claves en el Llavero (una sola vez)

**NOTA:** Cada comando pide el valor dos veces (la segunda para confirmar). No queda en el historial.

```bash
security add-generic-password -s cws-client-id -a "$USER" -w
```

```bash
security add-generic-password -s cws-client-secret -a "$USER" -w
```

```bash
security add-generic-password -s cws-refresh-token -a "$USER" -w
```

## Tarea C4: Publicar una versión nueva

1. Sube el número de `"version"` en `chrome/manifest.json`. Google rechaza una versión repetida.
2. Abre la Terminal en la carpeta `recording-extension` y escribe:

```bash
./publicar-chrome.sh
```

3. Espera el mensaje **Listo**.

**Resultado:** La versión queda en revisión de Google. Se publica sola al aprobarse.

**Si la versión agrega permisos:** el panel solo muestra los cuadros de justificación de los permisos del paquete
subido. Entonces publica en dos pasos:

1. `./publicar-chrome.sh --solo-subir` sube el paquete como borrador, sin enviarlo.
2. Recarga la pestaña **Privacidad**, completa los cuadros nuevos y pulsa **Guardar borrador**.
3. `./publicar-chrome.sh --solo-enviar` envía el borrador a revisión, sin subir nada.

## La ficha se edita a mano

La API solo sube el paquete y lo envía a revisión. La descripción, las capturas y las justificaciones de permisos
(pestaña **Privacidad**) se cambian en el panel del desarrollador.

**AVISO:** Claude in Chrome no sirve para el panel. Chrome no deja que ninguna extensión lea, haga clic ni capture
pantalla en las páginas de la Web Store (`chrome.google.com/webstore`, error «The extensions gallery cannot be
scripted»). Probado el 2026-12-01.

Tampoco sirven las otras vías de Claude (probadas el 2026-12-01):
- El navegador de la app de Claude no abre `chrome.google.com` («the Chrome Web Store only works in a full browser»).
- El control del computador solo puede mirar los navegadores (Firefox, Chrome, Safari), no hacer clic ni escribir.

Claude prepara los textos en `ficha-chrome.md` y tú los pegas.

Antes de publicar una versión con permisos nuevos, agrega su justificación en **Privacidad** (links y textos de la 0.7.0: `ficha-chrome.md`). Sin ella, Google
puede rechazar la versión.
