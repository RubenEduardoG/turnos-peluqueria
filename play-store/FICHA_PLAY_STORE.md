# K-len · Todo para Play Store

Copiá y pegá cada campo en Play Console. Los datos marcados con **[COMPLETAR]** los tenés que poner vos.

---

## 1. Datos de la app (Crear app)

| Campo | Valor |
|---|---|
| Nombre de la app | `K-len: turnos online` |
| Idioma predeterminado | Español (Latinoamérica) – es-419 |
| App o juego | App |
| Gratis o pago | Gratis |
| Package (lo pone PWABuilder) | `ar.com.klen.app` |
| Nombre del desarrollador (Play Console → Configuración → Página del desarrollador) | `RG Desarrollos` |

## 2. Ficha de Play Store

**Nombre (máx. 30):**
```
K-len: turnos online
```

**Descripción breve (máx. 80):**
```
Reservá turnos en barberías, uñas, masajes y más. Sin crear cuenta.
```

**Descripción completa (máx. 4000):**
```
K-len es la forma más fácil de sacar turno en los negocios de tu barrio: barberías, peluquerías, uñas, estética, masajes, spa, consultorios, kinesiología, entrenamiento, clases, mascotas y cualquier negocio que trabaje con agenda.

PARA RESERVAR
• Buscá el negocio o entrá desde su enlace o su QR.
• Elegí el servicio, con quién y el horario: sólo ves los horarios libres.
• Confirmá con tu nombre y teléfono. No hace falta crear una cuenta.
• En "Mis turnos" podés cambiar el horario o cancelar sin llamar a nadie.
• ¿Querés venir antes? Activá el aviso y, si alguien cancela, te ofrecemos el horario primero.

PARA NEGOCIOS
• Tu propia página de reservas, con tu logo, tu portada, tu estilo y tus colores.
• Tu enlace y tu QR para Instagram, WhatsApp Business y el mostrador.
• Agenda del día con varios profesionales, cada uno con sus servicios y horarios.
• Aviso al celular por cada reserva, cambio o cancelación.
• Cargá en segundos los turnos que te piden por WhatsApp y mandá la confirmación con un toque.
• Lista de espera automática: si alguien cancela, el horario se ofrece solo.
• "Bloquear y avisar": ante un imprevisto, cada cliente recibe un mensaje personal.
• Cobrá al terminar cada turno (efectivo, transferencia, Mercado Pago, tarjeta) y mirá cuánta plata entró en el día, la semana o el mes.
• Panel protegido con email y contraseña.

Primer mes gratis para negocios. Después, $40.000 por mes con un profesional incluido y $20.000 por cada profesional extra, en pesos y sin comisiones por turno.

Hecho en Argentina.
```

**Recursos gráficos** (en esta carpeta):
- Ícono de la app: `icono-512.png` (512×512)
- Gráfico destacado: `grafico-destacado-1024x500.png`
- Capturas de teléfono: `capturas/captura-01.png` … `captura-08.png` (1080×1920). Subí las 8.

**Categoría:** Empresa (Business) · **Etiquetas:** Reservas, Productividad
**Email de contacto:** rubengutierrez3@hotmail.com
**Sitio web:** `https://k-len.pages.dev/negocios/`
**Política de privacidad:** `https://k-len.pages.dev/#/privacidad`

## 3. Contenido de la app (Panel → Contenido de la app)

### Política de privacidad
`https://k-len.pages.dev/#/privacidad`

### Acceso a la app
Elegí **"Toda la funcionalidad o parte de ella está restringida"** y agregá una cuenta para el revisor de Google:
- Nombre: `Panel del negocio`
- Usuario: [COMPLETAR, por ejemplo revisor@tuemail.com]
- Contraseña: [COMPLETAR]
- Instrucciones: `Abrir la app, tocar "Entrar al panel de mi negocio" e ingresar con el email y la contraseña. Para reservar como cliente no hace falta cuenta: buscar "demo" en el inicio.`

> Antes de enviar: creá esa cuenta en la app, con un negocio de prueba **aprobado** desde tu panel de plataforma, con servicios y horarios cargados.

### Anuncios
**No**, la app no contiene anuncios.

### Clasificación de contenido
Categoría: **Utilidad, productividad, comunicación u otro**. Respondé **No** a todo (violencia, sexo, lenguaje, drogas, apuestas), con estas excepciones:
- ¿Los usuarios pueden interactuar o intercambiar contenido? **Sí**: los negocios publican su nombre, fotos y descripción, que ven los clientes.
- ¿Comparte la ubicación del usuario? **No**.
- ¿Permite compras digitales? **No**.

### Público objetivo
**18 años o más.** La app no está dirigida a menores.

### Apps de noticias
No.

### Seguridad de los datos
- ¿Recopila o comparte datos del usuario? **Sí, recopila**. **No comparte** con terceros.
- ¿Los datos se cifran en tránsito? **Sí**.
- ¿Los usuarios pueden pedir que se borren? **Sí** → `https://k-len.pages.dev/#/eliminar-cuenta`

| Tipo de dato | ¿Recopila? | Uso | ¿Opcional? |
|---|---|---|---|
| Información personal → Nombre | Sí | Funcionalidad de la app | Obligatorio para reservar |
| Información personal → Teléfono | Sí | Funcionalidad de la app, comunicaciones | Obligatorio para reservar |
| Información personal → Email | Sí (sólo negocios) | Administración de la cuenta | Obligatorio para negocios |
| Fotos y videos → Fotos | Sí (sólo negocios) | Funcionalidad de la app | Opcional |
| Información financiera → Historial de compras | Sí (cobros que registra el negocio) | Funcionalidad de la app | Opcional |
| Mensajes, ubicación, contactos, salud, actividad | No | — | — |

Ningún dato se usa para publicidad ni se vende.

### Eliminación de cuenta
- URL: `https://k-len.pages.dev/#/eliminar-cuenta`
- Dentro de la app: Panel → Negocio → "Eliminar mi cuenta y mi negocio".

### Permisos
Sólo notificaciones (para avisar reservas y turnos liberados).

## 4. Empaquetar con PWABuilder

En https://www.pwabuilder.com → poné `https://k-len.pages.dev` → **Package for stores → Android → Options**:

| Opción | Valor |
|---|---|
| Package ID | `ar.com.klen.app` |
| App name | `K-len: turnos online` |
| Short name / Launcher name | `K-len` |
| App version | `1.0.0` · Version code `1` |
| Host | `k-len.pages.dev` |
| Start URL | `/?fuente=app` |
| Theme color / Status bar | `#1A1530` |
| Background / Splash color | `#1A1530` |
| Icon | `https://k-len.pages.dev/icons/icon-512.png` |
| Maskable icon | `https://k-len.pages.dev/icons/maskable-512.png` |
| Display mode | Standalone |
| Notifications | **Enable** (delegación de notificaciones) |
| Fallback behavior | Custom Tabs |
| Signing key | **Create new** → guardá el `.keystore` y las contraseñas en un lugar seguro. Nunca lo compartas ni lo subas al repositorio. |

Descargá el zip: trae el `.aab` para subir y un `assetlinks.json`.

## 5. Vincular el dominio con la app (sin esto aparece la barra del navegador)

1. Subí el `.aab` a **Pruebas → Prueba cerrada** en Play Console.
2. En **Configuración → Integridad de la app → Firma de apps**, copiá la **huella SHA-256 del certificado de la clave de firma**.
3. Abrí `web/.well-known/assetlinks.json` y reemplazá `REEMPLAZAR_CON_LA_HUELLA_SHA256_DE_PLAY_CONSOLE` por esa huella. Si el `assetlinks.json` de PWABuilder trae otra huella, agregala también a la lista (separadas por coma, entre comillas).
4. Volvé a publicar `web/` en Cloudflare y comprobá que abra `https://k-len.pages.dev/.well-known/assetlinks.json`.

## 6. Prueba cerrada y producción

- Cuentas personales nuevas: **12 testers durante 14 días seguidos** en prueba cerrada antes de pedir producción.
- Pasales el enlace de la prueba y pediles que la usen de verdad (reservar, cancelar, activar avisos).
- Después: **Producción → Crear versión** con el mismo `.aab` y enviá a revisión.

## 7. Para regenerar capturas
`node play-store/generar_capturas.js` (usa la app con datos de ejemplo).
