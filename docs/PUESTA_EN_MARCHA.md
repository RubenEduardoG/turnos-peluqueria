# K-len · Puesta en marcha y Play Store

Orden recomendado. Cada paso dice dónde se hace. Nada de esto requiere programar.

> Reglas de siempre: **nunca** compartas la clave `service_role` de Supabase, la clave
> privada VAPID ni el keystore de Android. No van en la app ni en el repositorio.

> **Sin dominio propio por ahora:** la app vive en `https://k-len.pages.dev`, la dirección gratis
> de Cloudflare Pages. Cuando compres `k-len.com.ar`, lo agregás como dominio del mismo proyecto,
> cambiás `APP_URL` en `web/config.js`, las URL de Supabase y la dirección en el panel de plataforma.
> La app de Play Store queda atada a la dirección con la que se armó: para pasarla al dominio nuevo
> se publica una actualización desde PWABuilder con el host nuevo (manteniendo la misma clave de firma).

## 1. Supabase (base de datos y cuentas)

1. Crear un **proyecto nuevo** para K-len (no uses el de Canchita). Región: São Paulo.
2. **Database → Extensions**: habilitar `pg_cron` y `pg_net`.
3. **SQL Editor**: pegar y ejecutar, en este orden:
   `sql/001` → `002` → `003` → `004` → `005` → `006` → `007` → `008` → `009` → `010` → `011` → `013` → `014` → `015` → `016` → `017` → `018` → `019`.
   (El `012` va después de publicar la función de avisos, paso 3.)
4. **Authentication → Providers → Email**: activado, con **Confirm email** encendido
   y largo mínimo de contraseña **8**.
5. **Authentication → URL Configuration**:
   - Site URL: `https://k-len.pages.dev`
   - Redirect URLs: `https://k-len.pages.dev/**`
6. **Emails** (para "Olvidé mi contraseña" y confirmar cuentas): el envío gratis de Supabase
   sólo llega a los miembros de tu equipo. Antes de abrir al público, conectá un SMTP propio
   en **Authentication → Emails → SMTP** (por ejemplo Resend o Brevo, que tienen plan gratis).
7. **Project Settings → API**: copiá la *Project URL* y la clave **anon public**.

## 2. Claves para notificaciones (VAPID)

En tu computadora (con Node instalado):

```
npx web-push generate-vapid-keys
```

Te da una clave **pública** y una **privada**. La pública va en `web/config.js`;
la privada, sólo en los secretos de la función (paso 3).

## 3. Función de avisos push

1. **Edge Functions → Deploy a new function → Via editor**, nombre `enviar-avisos`,
   pegar el contenido de `supabase/functions/enviar-avisos/index.ts`.
   Desactivar **Enforce JWT verification** (la llama el cron con su propio secreto).
2. **Edge Functions → Secrets**:
   - `AVISOS_SECRETO`: una clave larga que inventes (por ejemplo 40 letras y números).
   - `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`: las del paso 2.
   - `VAPID_SUBJECT`: `mailto:tu-email@dominio`.
3. Abrí `sql/012_avisos_push.sql`, reemplazá `TU-PROYECTO` y `TU-SECRETO`
   **en el editor de Supabase** (no en el repositorio) y ejecutalo.

## 4. Configurar la app

Editá `web/config.js`:

```js
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'la clave anon public',
APP_URL: 'https://k-len.pages.dev',
VAPID_PUBLIC_KEY: 'la clave pública VAPID',
CONTACTO_EMAIL: 'tu email de contacto',
```

## 5. Publicar en Cloudflare Pages

1. **Workers & Pages → Create → Pages → Upload assets**, proyecto `klen`.
2. Subí el **contenido** de la carpeta `web/` (o el zip `klen-web.zip`).
3. Si el nombre `k-len` está tomado, elegí otro (por ejemplo `klen-app`) y usá esa dirección en todos lados.
4. Verificá: abrí `https://k-len.pages.dev/sw.js` y fijate que aparezca la `VERSION` nueva.
5. Cada vez que publiques cambios, subí `VERSION` en `web/sw.js` para que los celulares
   tomen la versión nueva.

Direcciones:
- `/` → la app (buscador, Mis turnos)
- `/#/barberia-martin` → página de cada negocio
- `/negocios/` → página de venta para dueños
- `/#/entrar` → panel del negocio · `/#/plataforma` → tu panel

## 6. Hacerte dueño de la plataforma

1. Registrate en `https://k-len.pages.dev/#/registro` con tu email (podés crear tu propio negocio de prueba).
2. En Supabase → **Authentication → Users**, copiá tu *User UID*.
3. En el SQL Editor:
   ```sql
   insert into public.platform_admins (user_id) values ('TU-USER-UID');
   select public.super_configurar('https://k-len.pages.dev');  -- o desde el panel
   ```
   Si da "NO_AUTORIZADO", ejecutá directamente:
   `update public.platform_settings set app_url = 'https://k-len.pages.dev';`
4. Entrá a `https://k-len.pages.dev/#/plataforma`: ahí aprobás, renovás y suspendés negocios.

## 7. Play Store

Todo lo de Play Store (textos de la ficha, formularios de Google, ícono, gráfico destacado,
capturas y opciones de PWABuilder) está en **`play-store/FICHA_PLAY_STORE.md`** y en la
carpeta `play-store/`. Resumen:

1. Con la web ya publicada en `https://k-len.pages.dev`, generá el `.aab` en pwabuilder.com.
2. Subilo a **Prueba cerrada** y completá la ficha y "Contenido de la app".
3. Pegá la huella SHA-256 en `web/.well-known/assetlinks.json` y volvé a publicar la web.
4. 12 testers durante 14 días y después producción.

## 8. Antes de abrir al público

- [ ] SMTP propio configurado (paso 1.6)
- [ ] Probar en un celular real: reservar, cancelar, recibir la notificación de reserva
- [ ] Probar en iPhone: agregar a inicio y activar avisos
- [ ] Precios del plan en `web/negocios/index.html` (hoy dicen `$ [precio]`)
- [ ] `CONTACTO_EMAIL` en `web/config.js`
- [ ] Cuenta de revisor para Google con un negocio de prueba aprobado
- [ ] Respaldo semanal y "mantener activo" de GitHub Actions apuntando al proyecto nuevo
