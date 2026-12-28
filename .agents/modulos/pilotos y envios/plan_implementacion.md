# Pilotos y Envíos: plan de implementación

Fuente: `documentacion/modulo-pilotos-especificacion.md` (v9) y `documentacion/prototipo-pilotos.html`. La spec manda en reglas de negocio, flujos, tablas `pil_*`, API y reportes; este plan solo la adapta al portal. Cuando haya duda, gana la spec.

## 1. Decisiones del dueño (2026-12-18)

- Los esquemas `pil_*`, las hojas de ruta, los documentos y las tablas del prototipo se mantienen como están.
- **Se elimina «dejar a cargo»** (el encargado que falta deja a otra persona con su cuenta). No se construye:
  - tabla `pil_encargos`;
  - columnas `a_cargo` de `pil_historial` y `pil_movimientos`;
  - regla de ausencia, botón `cargo`, avisos en Asignación y endpoints `PUT/DELETE /pilotos/encargo`;
  - la columna «a cargo» de Movimientos.
  Si un encargado falta, se le da la función de encargado a otra persona con su propia cuenta (así se evita compartir cuentas).
- Todo lo demás se adapta al portal: diseño, colores, componentes, escritorio y celular.
- Lo que ya existe en el portal se reutiliza y no se duplica.

## 2. Qué se reutiliza del portal

| Necesidad | Se reutiliza | Se crea |
|---|---|---|
| Inicio de sesión, usuario | `authenticateJWT`, `req.user`, `usuarios` | Nada |
| Países, moneda y símbolo | `paises` (+ `moneda_simbolo`, `moneda_codigo`, migración 51) | **No se crea `pil_paises`.** Las columnas `pais` de `pil_*` referencian `paises.codigo` |
| Permisos y menú | `permisos`, `rol_permisos`, `MODULOS`, `requirePermission` | Permisos `pilotos.*`; función y sedes del usuario en `pil_usuarios` / `pil_usuario_sede` |
| Avisos al usuario | `src/core/notifications` | Solo si el negocio lo pide (pendiente 2 de la spec) |
| Archivos, idempotencia | `src/core/files`, `idempotency` | Nada (el módulo no guarda fotos ni firmas) |
| Estilos | `public/css/global.css`, Ionicons, `.btn` | CSS propio mínimo del módulo |
| Tiempo real | `socketManager.sendToModule('pilotos', …)` | `events.js` |

**Por confirmar (licencias):** Viáticos ya carga las reglas de licencia por país (GT, SV, HN, NI, CR, PA, BZ). Para no volver a capturarlas, `pil_tipo_vehiculo_licencia` puede sembrarse **una sola vez** a partir de esas reglas (`viaticos_reglas_licencia`), sin cambiar el esquema de la spec. Esto cubre buena parte de los pendientes 4 y 5.

## 3. Mapa spec → código del portal

```text
src/modules/pilotos/
  controllers/   HTTP solamente
  services/      reglas de la spec §1 (estados, vehículos, licencias, contrataciones, orden, reasignación)
  repositories/  SQL parametrizado de la spec §3 y los reportes de §5
  routes.js      API de §4 bajo /api/pilotos (requireAuth + pilotos.ver)
  events.js      tiempo real
public/modules/pilotos/
  index.html, css/styles.css, js/ (módulos ES, con marcadores importmap)
database/migrations/80_pilotos_nucleo.sql   idempotente, aditiva (78 y 79 ya los usa Tickets IT)
```

- Permisos: solo `pilotos.ver` (entrar) y `pilotos.administrar` (configurar y ver todas las sedes). La migración se los da al Administrador; `pilotos.ver` se asigna a los demás roles en Administración → Roles.
- La **función** (`encargado`, `departamento`, `gerente`) y las **sedes** salen de `pil_usuarios` y `pil_usuario_sede`; decide qué puede hacer cada persona (tabla de la spec §2), como `coordina` en Tickets IT. El administrador no se guarda: se deduce de `pilotos.administrar`. El servidor las cruza en cada consulta; nunca confía en la sede que manda el navegador.
- Los estados de la tarea se guardan con palabras completas (`por_revisar`, `devuelta`, `asignada`, `en_ruta`, `completada`, `no_completada`, `cancelada`) en lugar de los códigos de la spec.
- Fecha de hoy con zona `America/Guatemala`, no UTC.
- Errores con `responderError`, ids con `idObligatorio`, 403 y no 401 para errores de negocio.
- Registrar el módulo en `MODULOS` con un color desaturado, distinto de los diez actuales. Propuesta: `#8A4B3C` (terracota oscuro) e ícono `navigate-outline`. Se confirma en el mockup.
- Documentar en `CLAUDE.md` §9.

## 4. Del prototipo HTML al portal (diseño y responsive)

El prototipo ya usa la misma base visual del portal (azul `#2563EB`, tinta `#1B2130`, Inter y Outfit, sidebar oscuro). Hay que alinear estos puntos:

| Prototipo | En el portal |
|---|---|
| Un solo HTML de ~490 líneas con `<script>` y `<style>` en línea | Archivos separados y JS en módulos ES. La CSP bloquea scripts y manejadores en línea. |
| Colores en hexadecimal propios (`--c4: #7c3aed`, naranja suelto, barra azul-naranja) | Tokens de `global.css`. Sin violeta saturado (`reglas_disenoUI.md` §6). |
| Botones, campos y diálogos propios | `.btn`, `.btn--primary`, `.btn--ghost`, `.btn--danger` y los componentes de `global.css`. |
| Íconos SVG en línea | Ionicons (`<ion-icon>`). |
| Cabecera propia con selector «Ver como», «Sede» y «Restablecer ejemplo» | Cabecera y shell del portal (`.app-header` completo arriba, sidebar debajo). «Ver como» y «Restablecer ejemplo» desaparecen; la función viene de la sesión. El selector de sede se queda para quien tenga varias. |
| `localStorage`, `seed`, `mig*` | API real. |
| Hoja de ruta con `document.write` y `onload=print()` | Vista de impresión propia con `@media print` y botón «Imprimir», sin script en línea. Mantiene el contenido y el formato de la hoja del prototipo. |
| Menú lateral que en celular pasa a pestañas horizontales con scroll | Navegación inferior o menú desplegable en celular, según el mockup. |
| Tablas que solo hacen scroll horizontal | Escritorio: tabla con encabezado fijo y columnas clave ancladas, como Buzón de Vales. Celular: cada fila se vuelve una tarjeta. |
| Diálogos `<dialog>` | Se conservan, como hoja a pantalla completa en celular. |

### Reglas de responsive y UX para todas las pantallas
- Escritorio de 1366×768 y celular de 360 px son los dos tamaños de referencia; también tableta.
- Objetivos táctiles de al menos 44 px, campos de 16 px (sin zoom en iPhone) y teclado numérico donde corresponda.
- «Mi ruta» (etapa 2) se diseña **primero para celular**: acciones grandes, un pulgar, sin tabla.
- Estados vacío, cargando y error en cada pantalla. Con 0 pilotos, 1 piloto o 50 tareas.
- Texto largo (nombres, direcciones, instrucciones) y datos extremos probados antes de cerrar cada fase.
- Foco visible, contraste AA, `prefers-reduced-motion`, estados con texto y no solo color (ya lo hace el prototipo: punto + palabra).
- Estados siempre con palabras completas, sin abreviar.

## 5. Fases (etapas de la spec §8.5)

Cada fase: rama única `module/pilotos-y-envios` con commits por cambio, pruebas de caja negra del flujo completo y revisión en el navegador antes de seguir.

0. **Mockup en Figma** (escritorio y celular, con estados vacío, cargando y error) y aprobación del dueño. Sin esto no se escribe código de pantalla.
1. **Hecha (2026-12-21, sin commit):** migración 80 con todas las tablas `pil_*`, semillas y permisos; módulo registrado; API de configuración (sedes, departamentos por sede, usuarios y funciones, zonas, tipos de tarea, puntos, motivos, tipos de vehículo y licencias), resumen y movimientos. Pantallas de configuración hechas (commit aparte).
2. **Hecha (2026-12-21):** pilotos, licencias, vehículos y pilotos externos (API y pantallas de «Operación de la sede»). Falta ligar el vehículo a la ruta y la alerta de licencia contra el tipo de vehículo, que llegan en la fase 3 (hecha).
3. Solicitudes, asignación, orden sugerido y vehículo por ruta.
4. Hoja de ruta, salida, regreso, resultados y reasignación. **Hecha (2026-12-21).**
5. Reportes, movimientos y exportación. **Hecha (2026-12-21).**
6. **Hecha en local (2026-12-21):** prueba con una sola sede, sin cuentas de piloto. Los casos de aceptación de la spec §7 se corrieron contra la API en una base temporal, con las funciones encargado, departamento y gerente; resultado y pendientes en `documentacion/pruebas_aceptacion.md`. Falta la prueba con datos reales en staging y la apertura al resto de las sedes, que decide el dueño.
7. **Hecha en local (2026-12-21):** «Mi ruta» y acceso de pilotos, uno por uno, que habilita el administrador. Pruebas en `documentacion/pruebas_aceptacion.md`. Falta probarlo con pilotos reales en staging y la decisión del negocio sobre cuándo abrirlo; el uso sin señal (spec §6, punto 13) sigue abierto.

El alcance inicial es de las fases 0 a 5.

## 6. Pendientes

- Los 13 puntos de la spec §6 siguen abiertos; ninguno impide empezar.
- Las licencias de Guatemala se sembraron con las del prototipo; las de los demás países las define el administrador (no se sembró desde Viáticos: sus reglas son por placa, no por tipo de vehículo).
- Lista de departamentos por sede, para los datos iniciales.
- Aprobar nombre `pilotos`, ruta `/modules/pilotos`, color e ícono.

## 7. Configuración del módulo (revisada el 2026-12-18)

Se revisó contra la especificación y contra cómo ya lo resuelven Tickets IT y Proyectos. El mockup se rehízo con estas reglas.

### 7.1 Dónde vive cada cosa

- **Administración Central** (ya existente) crea cuentas, roles y permisos. El módulo **no crea usuarios**: «Usuarios y funciones» elige a una persona que ya tiene cuenta y le da una función (`pil_usuarios`), sedes y, si aplica, departamento. Es el mismo patrón del equipo IT de Tickets IT.
- **Permisos del portal** (`rol_permisos`): `pilotos.ver` abre el módulo y `pilotos.administrar` abre la configuración. La función de `pil_usuarios` (departamento, encargado, gerente) decide lo demás según la tabla de la especificación §2, resuelto en el servicio. Si el rol de la persona no tiene `pilotos.ver`, la pantalla lo avisa («Falta permiso») y se corrige en Roles; el módulo no toca `rol_permisos`.
- El administrador del portal no se lista en «Usuarios y funciones»: su función `adm` se deduce del permiso, no se guarda.
- Todo cambio de configuración escribe en `pil_movimientos` (regla 5 de la especificación). No hay pantalla de historial aparte: el Resumen enlaza a Movimientos.
- Nada se borra: se desactiva (regla 6). Siempre debe quedar al menos un departamento por sede.

### 7.2 Pantallas (menú Administración, con subnavegación agrupada)

| Grupo | Sección | Quién | Tablas |
|---|---|---|---|
| Operación de la sede | Pilotos, Externos, Vehículos | Encargado (su sede) y administrador; el gerente las ve en solo consulta desde «Pilotos y vehículos» | `pil_pilotos`, `pil_licencias`, `pil_contrataciones`, `pil_vehiculos` |
| Configuración del módulo | Resumen | Administrador | solo lecturas calculadas |
| | Sedes | Administrador | `pil_sedes` (moneda sale de `paises`, solo lectura) |
| | Departamentos | Administrador | `pil_departamentos`, `pil_sede_departamento` |
| | Usuarios y funciones | Administrador | `pil_usuarios`, `pil_usuario_sede` |
| | Zonas | Administrador | `pil_zonas` |
| | Tipos de tarea | Administrador | `pil_tipos` (casillas `usa_monto`, `usa_origen`, `usa_punto`, `es_devolucion`) |
| | Puntos de recolección | Administrador | `pil_puntos_recoleccion` |
| | Motivos | Administrador | `pil_motivos`, `pil_motivos_devolucion` |
| | Tipos de vehículo y licencias | Administrador | `pil_tipos_vehiculo`, `pil_tipo_vehiculo_licencia` |

Cambios frente a la primera versión del mockup: se quitó la doble navegación (siete pestañas con «Catálogos» dentro de otra lista); Pilotos, Externos y Vehículos pasaron a su propio grupo porque los opera el encargado, no solo el administrador; se agregaron Resumen, Zonas, Tipos de tarea y Motivos, que faltaban; y los diálogos de usuario, piloto, vehículo y sede.

### 7.3 Puntos que el diseño obliga a resolver al programar

1. **Acceso del piloto al portal** (`pil_pilotos.acceso_portal`): activarlo exige ligar `usuario_id` a una cuenta con rol Piloto. El interruptor solo lo ve activo el administrador y, al encenderlo, pide elegir esa cuenta.
2. **Quitar un departamento de una sede** se bloquea si hay usuarios activos ahí; la pantalla marca esas celdas con candado.
3. **Tipo de licencia** (`pil_licencias.tipo`) se elige de los tipos del país de la sede, que salen de `pil_tipo_vehiculo_licencia`; un país sin configurar solo exige licencia vigente.
4. **Nombre «departamento»**: el portal ya tiene una tabla `departamentos` geográfica (con `subdivisiones`). `pil_departamentos` son áreas de la empresa y no se mezclan; en pantalla se llaman «Departamentos solicitantes».
5. **Países**: las sedes solo pueden usar países de `paises` con moneda definida.
6. **Resumen**: los pendientes (país sin zonas, sede sin encargado, país sin licencias) se calculan con consultas, no se guardan.
7. **Celular**: el encargado administra Pilotos, Externos y Vehículos desde el teléfono; sedes, usuarios y catálogos son solo de escritorio (el celular lo avisa).
