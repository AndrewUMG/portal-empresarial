# Pilotos y Envíos (`pilotos`)

Tareas de reparto de la empresa: los departamentos piden entregas, cobros, recogidas y devoluciones; el encargado de cada sede las asigna a pilotos, define su vehículo y orden de ruta, registra salida, regreso y resultado. Los gerentes supervisan. Reportes por sede, piloto, zona, tipo y vehículo.

**Estado:** mockup aprobado (2026-12-21). Fase 1 hecha en la rama `module/pilotos-y-envios`: migración `pilotos_nucleo` (todas las tablas), permisos, API de configuración y movimientos. Faltan las pantallas y las fases 2 a 5 (`plan_implementacion.md`).

## Dónde está todo

| Qué | Dónde |
|---|---|
| Especificación (reglas, flujos, tablas, API, reportes, pruebas de aceptación) | `documentacion/modulo-pilotos-especificacion.md` (v9) |
| Prototipo de pantallas y hoja de ruta | `documentacion/prototipo-pilotos.html` |
| Plan, decisiones y adaptación al portal | `plan_implementacion.md` |

La spec y el prototipo son la fuente de las reglas de negocio. Si el comportamiento cambia, se actualiza esa documentación junto con el código.

## Resumen de reglas

- Estados de una tarea: Por revisar, Devuelta, Asignada, En ruta, Completada, No completada, Cancelada.
- Solo el encargado asigna; el piloto que propone el departamento es una sugerencia.
- Una tarea no completada se reasigna creando una tarea nueva (`intento + 1`), sin reabrir la anterior.
- Una licencia vencida o que no corresponde al vehículo genera una alerta, no bloquea.
- Sin foto, firma ni comprobante de entrega.
- Los pilotos no usan el portal en la etapa 1; trabajan con la hoja de ruta. El acceso se habilita piloto por piloto después.
- Los datos se separan por sede y se validan en el servidor.

## Decisión del dueño sobre la spec

Se **elimina «dejar a cargo»** (persona a cargo cuando falta el encargado): sin `pil_encargos`, sin `a_cargo` en historial ni movimientos. Una ausencia se cubre dando la función de encargado a otra persona con su propia cuenta.

## Permisos y funciones

- Portal: `pilotos.ver` (entrar al módulo) y `pilotos.administrar` (configurar y ver todas las sedes). La migración se los da al Administrador; `pilotos.ver` se da a los demás roles en Administración Central → Roles.
- Módulo: la función de cada persona (`encargado`, `departamento`, `gerente`) y sus sedes están en `pil_usuarios` y `pil_usuario_sede`; deciden qué puede hacer según la tabla de la spec §2. El administrador no se guarda: se deduce del permiso.
- Un usuario con función pero sin `pilotos.ver` en su rol aparece con «Falta permiso» en Usuarios y funciones.

## Configuración (API)

Bajo `/api/pilotos`, todo en el servidor según función y sedes:

| Ruta | Uso |
|---|---|
| `GET /yo`, `GET /catalogos` | Función, sedes y listas activas para los formularios (solo las sedes de la persona) |
| `GET /config`, `GET /config/resumen` | Todo lo configurable y los pendientes (solo administrador) |
| `POST /config/:catalogo`, `PUT /config/:catalogo/:id` | `sedes`, `departamentos`, `zonas`, `motivos`, `motivos-devolucion`, `tipos`, `tipos-vehiculo`, `puntos-recoleccion`. Nada se borra: se desactiva |
| `PUT /config/sedes/:id/departamentos`, `PUT /config/departamentos/:id/sedes` | Matriz de departamentos por sede, en las dos vistas |
| `PUT /config/tipos-vehiculo/:id/licencias` | Licencias que acepta un tipo de vehículo en un país |
| `GET /config/usuarios`, `/candidatos`, `PUT /config/usuarios/:id` | Función y sedes de cuentas ya existentes |
| `GET /movimientos` | Cambios de configuración (administrador: todos; encargado y gerente: sus sedes) |

Reglas que impone el servidor: una sede solo en países de `paises` con moneda; no cambia de país si tiene tareas; cada sede conserva al menos un departamento; un departamento con usuarios activos en una sede no se quita de ella; debe haber siempre un tipo de tarea activo para recoger producto y otro para devolución; un punto de recolección usa una zona de su mismo país.

## Operación de la sede (API, fase 2)

Encargado y administrador gestionan; el gerente solo consulta; el departamento no entra. Siempre dentro de las sedes de la persona.

| Ruta | Uso |
|---|---|
| `GET /pilotos?sede`, `POST /pilotos`, `PUT /pilotos/:id` | Pilotos internos con licencias (reemplazo completo) y vehículos propios; la situación de licencia sale calculada: vigente, por vencer (30 días o menos), vencida o sin licencia |
| `GET /pilotos/externos?sede` | Directorio con los días contratados de hoy en adelante |
| `POST /pilotos/externos/contratar` | `{pilotoId}` o ficha nueva `{sedeId, nombre, telefono, licencias}`, más `desde` y `hasta` (1 a 31 días, desde hoy) |
| `DELETE /pilotos/externos/:id/contratacion/:fecha` | Solo días futuros y sin tareas |
| `GET /vehiculos?sede`, `POST /vehiculos`, `PUT /vehiculos/:id` | De la empresa (`sedeId`) o propios (`propietarioPilotoId`); taller y activo |

Reglas: una licencia vencida no bloquea, solo se marca; con tareas abiertas un piloto no cambia de sede ni se desactiva; la placa es única entre vehículos activos; un vehículo con rutas de hoy en adelante no se desactiva. Teléfono y número de licencia solo los reciben encargado, gerente y administrador. Pantallas: Administración → «Operación de la sede» (Pilotos, Externos, Vehículos).

## Pruebas

Sin pruebas automáticas en el portal: las fases 1 a 5 se verificaron con una base MySQL descartable (esquema, semillas y migraciones), repitiendo la migración y recorriendo la API con administrador, departamento y gerente.

## Solicitudes y asignación (API, fase 3)

- `GET/POST /tareas`, `GET/PUT /tareas/:id`: lista (filtros `estado`, `sede`, `q`, `pagina`), crear, detalle con historial y editar. El departamento solo ve y edita lo suyo; el gerente solo consulta.
- `POST /tareas/:id/asignar|devolver|cancelar|quitar-piloto|pasar-sede`: todas exigen `version` (409 si otra persona cambió la tarea); devolver y cancelar exigen motivo.
- `GET /asignacion?sede&fecha`: tablero del día (pilotos con su ruta, recomendación, vehículo y las por revisar).
- `PUT /rutas/:piloto/:fecha/orden` (orden y recomendación) y `PUT /rutas/:piloto/:fecha/vehiculo`; `GET /vehiculos/disponibles`. El vehículo no puede estar en taller ni en la ruta de otro piloto ese día; la licencia que no corresponde avisa pero no bloquea.
- Pendiente de pantalla: proponer piloto sugerido desde el formulario (la API ya lo acepta con `pilotoSugeridoId`).

## Salida, regreso y resultados (API, fase 4)

- `POST /rutas/:piloto/:fecha/salida`: solo el día de la ruta; pasa las asignadas a «En ruta»; una sola salida abierta por piloto. `POST .../regreso`: cierra la salida y lo que no tiene resultado vuelve a «Asignada».
- Deshacer: `POST .../deshacer-salida` (tareas «En ruta» vuelven a «Asignada» y se borra la salida; no si ya hay resultados) y `POST .../deshacer-regreso` (reabre la última salida y las «Asignada» vuelven a «En ruta»). Solo la última salida del día y dentro de 15 minutos (`VENTANA_DESHACER` en `resultadoService`); queda en el historial y en Movimientos.
- Pantalla de Asignación: el orden de la ruta y la recomendación se guardan solos (con «Deshacer» del último cambio); salida y regreso piden confirmación y ofrecen «Deshacer» 15 segundos. El formulario de solicitud va por secciones rotuladas (Tarea, Destino, Contacto, Detalles, Asignación); la que no aplica al tipo elegido se oculta.
- `POST /resultados` `{resultados:[{id, estado, motivoId, recibe, monto, nota, version}]}`: de 1 a 50, todo o nada. «No completada» exige motivo del catálogo; el monto solo en tipos que lo usan; guarda el vehículo de la ruta (una corrección conserva el anterior). No se pide foto ni firma.
- `POST /tareas/:id/reasignar`: crea otra solicitud (intento + 1, `tarea_origen_id`, creador original) de una no completada; una sola reasignación vigente; la pide quien creó la solicitud o el encargado.
- `GET /rutas/:piloto/:fecha/hoja`: datos de la hoja de ruta; la pantalla la imprime.
- Primera etapa: los pilotos no usan el portal; salida, regreso y resultados los registra el encargado (el departamento, el resultado de sus tareas). El acceso del piloto es la fase 7.

## Acceso de pilotos y «Mi ruta» (fase 7, segunda etapa)

- El administrador habilita el acceso piloto por piloto: `PUT /pilotos/:id/acceso` con `{habilitado, usuarioId}` (`pil_pilotos.usuario_id` y `acceso_portal`). Solo pilotos internos y activos; la cuenta debe ser activa, no administrar el módulo, no tener función en el módulo, no estar ligada a otro piloto y su rol debe incluir `pilotos.ver`. La migración `pilotos_acceso_piloto` le da `pilotos.ver` al rol Piloto (el de Viáticos). Quitar el acceso conserva la cuenta ligada y todo el historial.
- La función `piloto` no se guarda: `alcanceService.persona` la deduce de `acceso_portal` cuando la cuenta no tiene función en el módulo. Las sedes son solo la de su ficha y `pilotoId` sale de la sesión, nunca del navegador.
- Qué puede el piloto: ver solo las tareas asignadas a él (`GET /tareas`, `GET /tareas/:id`, otras dan 404), `GET /mi-ruta?fecha` (su ruta, vehículo, recomendación y salidas; hoy y mañana en la pantalla), marcar su propia salida y regreso el mismo día y registrar el resultado de sus tareas. No corrige resultados, no crea, edita, asigna ni reasigna, y no ve tablero, reportes, movimientos, pilotos, vehículos ni configuración. Si regresa con tareas sin resultado, vuelven a «Asignada» y el encargado las cierra.
- Pantalla `#/mi-ruta` (para teléfono): día, vehículo con aviso de licencia, recomendación, «Marcar salida / Marcar regreso» con confirmación y tarjetas por tarea con contacto (el teléfono se marca con un toque) y «Registrar resultado». El piloto no tiene «Deshacer»; eso lo hace el encargado.
- En Administración → Pilotos, el administrador ve «Con acceso» en la lista y, al editar un piloto, el bloque «Acceso al portal» para buscar la cuenta, habilitar o quitar el acceso. Los movimientos registran cada cambio.

## Reportes (API, fase 5)

- `GET /reportes?desde&hasta&sedes=1,4&depto&piloto&tipo_piloto&tipo&vehiculo&uso`: todo en una respuesta (resumen, comparación con el periodo anterior, zonas, carga por piloto, tipos, sedes y vehículos). El periodo usa la fecha programada y admite hasta un año.
- Zonas: solo completadas y no completadas (hubo visita). Carga y tipos: asignadas, en ruta, completadas y no completadas. `% completadas = completadas ÷ (completadas + no completadas)`. Vehículos: una ruta por piloto, día y vehículo; con primera salida y último regreso.
- Alcance: el departamento solo ve su departamento; encargado y gerente, sus sedes; el administrador, todas. Quien no tiene función en el módulo recibe 403.
- La pantalla exporta cada tabla a CSV (se abre en Excel).
