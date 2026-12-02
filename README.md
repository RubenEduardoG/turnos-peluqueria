# Turnos para negocios con agenda

Plataforma de turnos online para cualquier negocio que trabaje con turnos (negocios, peluquerías, uñas, estética, masajes, consultorios, tatuadores y más), armada con la misma forma de trabajo que Canchita: PWA sin build, Supabase con RLS y funciones *security definer*, migraciones numeradas, pruebas antes de cada versión y un zip para Cloudflare Pages.

Cada negocio se registra, la plataforma la activa por mes pago y obtiene su página `/#/<slug>` con su logo y sus colores, uno o más profesionales y su panel. Los clientes reservan sin crear cuenta, eligen profesional, cambian su horario solos y pueden pedir que les avisen si se libera un turno antes.

> **Estado:** etapa 0 terminada (base de datos). Próxima: etapa 1, la PWA en `web/`. La carpeta `demo/` es una maqueta navegable de las pantallas.

## Estructura

```
sql/                         migraciones numeradas; se pegan EN ORDEN en el editor SQL de Supabase
  001_esquema.sql            negocios, miembros, profesionales, servicios, horarios, clientes, agenda…
  002_nucleo.sql             roles (is_member / is_owner), disponibilidad por profesional, formatos
  003_lista_espera.sql       horarios liberados, ofertas, cascada, vencimientos
  004_storage.sql            bucket `negocios` (logos, fotos, galería)      ← se prueba en Supabase
  005_funciones_cliente.sql  negocio_bundle, reservar, mis turnos, ofertas
  006_funciones_panel.sql    registro, panel del día, turnos, bloqueos, bloquear y avisar, seña, estadísticas
  007_plataforma.sql         tu panel: negocios, activar, renovar, suspender
  008_seguridad.sql          RLS y permisos
  009_tareas_programadas.sql pg_cron                                        ← se prueba en Supabase
  010_equipo_servicios.sql  qué servicios hace cada profesional, altas, pausas y fotos
  011_caja.sql               cobrar turnos y resumen de la plata que ingresó
  012_avisos_push.sql        cron que manda los push (se prueba en Supabase)
  013_eliminar_cuenta.sql    eliminar cuenta y negocio (requisito de Google Play)
  014_abono.sql              abono por profesional, precios y avisos de vencimiento
  015_tablero.sql            tablero de la plataforma: resumen, actividad y rendimiento por negocio
  016_avisos_plataforma.sql  aviso por email al administrador cuando se registra un negocio, con enlace para aceptarlo
  017_permanente.sql         negocios habilitados en forma permanente (sin vencimiento ni abono)
  018_config_publica.sql     clave pública de las notificaciones guardada en la base
  019_quitar_avisos.sql      apagar las notificaciones de un celular
test/
  correr_pruebas.sh          base limpia + shim + migraciones + pruebas + concurrencia
  supabase_shim.sql          simula auth.uid() y los roles de Supabase
  pruebas.sql                85 comprobaciones de flujos completos
  concurrencia.pgbench       30 reservas simultáneas
demo/                        maqueta navegable (datos de ejemplo)
```

## Rubros

Cada negocio elige su rubro al registrarse (`barberia`, `peluqueria`, `unas`, `estetica`, `cejas_pestanas`, `masajes`, `spa`, `depilacion`, `maquillaje`, `tatuajes`, `salud`, `psicologia`, `nutricion`, `kinesiologia`, `entrenamiento`, `clases`, `mascotas`, `otro`). El rubro define cómo se llama a quien atiende (`staff_label`: Barbero, Masajista, Manicura…), que el dueño puede cambiar. Todo lo demás funciona igual para cualquier rubro.

## Roles (igual que Canchita)

| Quién | Cómo | Puede |
| --- | --- | --- |
| Público | sin cuenta | Sólo funciones públicas: portada, horarios libres, reservar, sus turnos con su enlace. Nunca ve teléfonos |
| Profesional | `shop_members.role = 'professional'` y `professionals.user_id` | Ve su agenda y su caja, marca vino/faltó en sus turnos |
| Dueño | `shop_members.role = 'owner'` | Todo lo de su negocio |
| Plataforma | `platform_admins` | `is_member` / `is_owner` le dan acceso a todo; activa y suspende negocios |

Funciones de permisos: `is_platform_admin()`, `is_member(shop)`, `is_owner(shop)`, `my_shop_id()`, `my_professional_id()`. Las negocios se crean sólo con `registrar_negocio`.

## Cero turnos superpuestos

```sql
exclude using gist (professional_id with =, occupied with &&)
  where (status in ('pending','confirmed','completed','no_show','active'))
```

Turnos, bloqueos, vacaciones y retenciones viven en `agenda`. Dos profesionales pueden atender a la misma hora; un profesional nunca tiene dos cosas a la vez. Probado con 30 reservas simultáneas: entra 1.

## Instalación en Supabase

1. Extensiones: `btree_gist` y `pg_cron` (Integrations → Cron).
2. Pegar `sql/001` … `sql/011`, `013` y `014` en orden (012 después de la función de avisos) en el editor SQL.
3. Auth con email y contraseña. El correo que trae Supabase sólo sirve para pruebas: desactivar "Confirm email" (cada negocio igual queda pendiente hasta que la actives) o configurar un SMTP propio, que además hace falta para "olvidé mi contraseña".
4. Tu usuario: `insert into platform_admins (user_id) values ('<tu id>');`
5. Dirección de la app: `update platform_settings set app_url = 'https://tu-dominio';`
6. Site URL y Redirect URLs de Auth con el dominio, como en Canchita.

## Pruebas

```bash
bash test/correr_pruebas.sh        # con PGHOST/PGPORT/PGUSER si hace falta
```

Cubre registro, aprobación, vencimiento y suspensión; seguridad de anon; disponibilidad y servicios por profesional; reservas, seña y fidelidad; lista de espera con cascada; propuesta, reprogramación, bloqueos de un profesional o de toda el negocio y vacaciones; panel del día para dueño y para profesional; bloquear y avisar; aislamiento entre negocios; límite de días; estadísticas por profesional; concurrencia.

## Códigos de error

| Código | Qué mostrar |
| --- | --- |
| `NEGOCIO_INEXISTENTE` | Esa negocio no existe |
| `RESERVAS_DESHABILITADAS` | Esta negocio no está tomando turnos online por el momento |
| `PROFESIONAL_REQUERIDO` · `PROFESIONAL_NO_DISPONIBLE` | Elegí un profesional |
| `HORARIO_NO_DISPONIBLE` | Ese horario ya no está disponible, elegí otro |
| `FALTA_CONSENTIMIENTO` · `NOMBRE_INVALIDO` · `TELEFONO_INVALIDO` · `EMAIL_INVALIDO` · `NOTA_DEMASIADO_LARGA` | Revisá el dato |
| `SERVICIO_NO_DISPONIBLE` | El servicio no está disponible |
| `BLOQUEADO_POR_AUSENCIAS` | Escribinos por WhatsApp para reservar |
| `LIMITE_DE_TURNOS` | Ya tenés el máximo de turnos reservados |
| `ENLACE_INVALIDO` · `TURNO_NO_MODIFICABLE` | El enlace no es válido / ese turno ya no se puede modificar |
| `FUERA_DE_PLAZO_CANCELACION` · `FUERA_DE_PLAZO_REPROGRAMACION` | Fuera de plazo: escribinos por WhatsApp |
| `NECESITA_NOTIFICACIONES` | Para recibir avisos de adelanto, activá las notificaciones |
| `OFERTA_NO_DISPONIBLE` · `OFERTA_VENCIDA` | La oferta ya no está disponible |
| `YA_TENES_NEGOCIO` · `DIRECCION_INVALIDA` · `DIRECCION_EN_USO` · `DIRECCION_RESERVADA` | (registro) Elegí otra dirección |
| `HORARIO_OCUPADO` · `FUERA_DE_HORARIO` · `HORARIO_MUY_CERCANO` · `HAY_TURNOS_EN_CONFLICTO` · `RANGO_INVALIDO` · `RANGO_SUPERPUESTO` · `OPCION_INVALIDA` · `PLANTILLA_INVALIDA` · `FALTA_DIRECCION_APP` · `ESTADO_INVALIDO` · `TURNO_AUN_NO_EMPEZO` · `TURNO_INEXISTENTE` · `SIN_SENA` | (panel) |
| `NO_AUTORIZADO` · `FECHA_INVALIDA` | (panel / plataforma) |

## Reglas

- Sin contraseñas ni tarjetas en la app; la seña va por link de Mercado Pago y el dueño la marca como recibida.
- Los teléfonos de los clientes nunca salen por funciones públicas.
- La clave `service_role` y el keystore de Android nunca van al repo ni a `config.js`.
- Repo público: antes de usar datos reales, mover `respaldo-semanal.yml` a un repo privado o desactivarlo.

## App real (carpeta `web/`)

PWA sin build, lista para Cloudflare Pages y Play Store (TWA):

```
web/
  index.html  styles.css  config.js     ← config.js: URL y clave anon de Supabase, VAPID pública
  app.js        cliente: inicio con buscador, página de cada negocio, reservar, Mis turnos, ofertas
  panel.js      panel del negocio (email + contraseña), turno a mano, cobrar, bloquear y avisar,
                Mi negocio (enlace, QR, fotos, equipo, servicios, horarios), Números y Plataforma
  sw.js         service worker (subir VERSION en cada publicación) + notificaciones
  manifest.webmanifest  icons/  .well-known/assetlinks.json  _headers  negocios/ (página de venta)
supabase/functions/enviar-avisos   Edge Function que manda los push de notification_queue
sql/012_avisos_push.sql            cron que la llama cada minuto
```

Pruebas de la app con Supabase simulado: `node test/web/probar_app.js` (con `SHOTS=/tmp/s` guarda capturas).
Guía paso a paso para publicarla: [docs/PUESTA_EN_MARCHA.md](docs/PUESTA_EN_MARCHA.md).
