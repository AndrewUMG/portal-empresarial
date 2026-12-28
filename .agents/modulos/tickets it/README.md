# Tickets IT (`tickets`)

Reportes de fallas y solicitudes al equipo de IT en Guatemala: edificios con visita presencial y tiendas Trofex con apoyo remoto. Centroamérica queda fuera por ahora.

Diseño aprobado (Figma): `https://www.figma.com/design/cOTTAzNF8ukH7TKtpdjiMt`, páginas 0 a 5.

## Estado

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Base de datos, permisos, sedes y catálogos | Hecha |
| 2 | Servidor: reportar, ciclo de atención, aviso general y ausencias | Hecha |
| 3 | Pantallas: reportar, mis tickets, ficha, bandeja, agenda y compras; módulo visible en el portal | Hecha |
| 4 | Firma, orden en PDF y avisos de plazo (por vencer, vencido, urgente sin tomar) | Hecha |
| 5 | Reporte IT (pantalla, PDF y CSV para Excel) y configuración | Hecha |
| 6 | Pruebas por rol, seguridad, celular | Hecha en local (falta una revisión de código por otra persona) |

## Reglas de negocio

- **Quién:** todo el personal reporta (`tickets.ver`, `tickets.reportar`; cualquier rol nuevo nace con ambos, `core/permissions/permisosDeTodos.js`).
- **Equipo IT:** atender exige `tickets.atender` **y** estar en `ticket_tecnicos`. Quien tiene `coordina` también asigna, reasigna, anula y configura.
- **Anular:** quien reportó, solo mientras nadie lo trabaja; después, coordinación. Duplicado se marca sobre un ticket sin tomar.
- **Pasar un ticket:** quien responde puede pedir pasarlo a un compañero (en atención o con visita programada), con motivo. Sigue siendo suyo, y el plazo corre, hasta que la otra persona acepte; puede rechazar con motivo y quien envió, retirar la solicitud u ofrecerlo a otra persona. Una sola solicitud pendiente por ticket; vence a las 4 horas hábiles y avisa a coordinación. No se ofrece a quien está ausente. Coordinación sigue asignando directo (`asignar`), lo que anula la solicitud pendiente.
- **Apoyo:** quien responde o coordinación suman compañeros. El apoyo comenta y registra su trabajo (nota interna con el tiempo: 15 min a 4 h), puede salir con motivo y ve el ticket en «Míos» y su visita en la agenda; no resuelve, pausa ni cierra. Se conserva si el ticket se pasa; se termina si vuelve a la bandeja. Quien reportó no ve ni los apoyos ni las solicitudes.
- **Apoyo en documentos:** la orden de soporte los nombra y el Reporte IT cuenta «Apoyos» aparte, sin cambiar los promedios.
- **Avisos en el teléfono:** a IT y a quien aprueba compras se les ofrece al entrar la primera vez desde un teléfono; a quien reporta, al enviar su primer ticket. Se pregunta una vez por persona y dispositivo; al aceptar se marcan los avisos de Tickets en «Celular». Después: Menú › «Avisos en el teléfono» (`views/avisosTelefono.js`).
- **«A mí también»:** solo en fallas abiertas del último día. Quien se suma ve el avance, no el teléfono, la descripción, las fotos ni la conversación de quien reportó.
- **Visitas:** solo en sedes presenciales y en horario laboral. Si el ticket se resuelve o se pausa antes del día de la visita, o se resuelve por remoto o teléfono, la visita queda cancelada y no cuenta como hecha.
- **Cambio de prioridad:** el plazo nuevo se cuenta desde el alta y conserva las pausas que el ticket ya tuvo (espera o resuelto); vale igual cuando «A mí también» lo sube a urgente.
- **Listas:** los abiertos van por lo que vence antes; los cerrados y anulados, por lo último que se cerró. Un fallo en un ticket o en un paso del cierre automático no detiene los demás.
- **Compras de equipo:** las aprueba quien tiene `tickets.aprobar` (Gerente) antes de que IT las trabaje.
- **Estados:** por aprobar, nuevo, en atención, visita programada, en espera, resuelto, cerrado, anulado. Reabrir devuelve el ticket a «en atención».
- **Prioridad de una falla:** se calcula sola, sin preguntar nada a quien reporta, con la importancia de la categoría (crítica, normal o menor) y si el área es crítica: crítica en área crítica, alta; menor, baja; el resto, media. Se marcan en «Configuración → Categorías y plazos» y «Sedes y áreas». El área es obligatoria en una falla. Cuando se suma la segunda persona («A mí también») sube un nivel, salvo que IT ya la haya corregido. El formulario no anuncia el plazo de una falla antes de enviar. Script: `tickets_prioridad_por_hechos.sql`.
- **Corrección de la prioridad:** IT ve por qué salió esa prioridad y debe escribir un motivo; quien reportó ve el cambio y el motivo en el seguimiento y recibe el aviso. El Reporte IT muestra por área cuántas fallas salieron altas o urgentes y cuántas bajó IT (`tickets.prioridad_inicial`; los tickets anteriores no cuentan).
- **Plazos:** en horas hábiles del calendario del portal (tomar / resolver): urgente 30 min / 2 h, alta 1 h / 4 h, media 4 h / 8 h, baja 8 h / 16 h. Las solicitudes tienen 3 días hábiles; las compras, sin plazo. El reloj se detiene en espera y en resuelto.
- **Cierre:** quien reportó confirma o firma; sin respuesta se cierra solo a los 3 días hábiles. Puede reabrir durante 7 días; después reporta de nuevo y el ticket queda enlazado con el anterior (`relacionadoCon`).
- **Firma:** la toma el técnico del ticket o coordinación sobre un ticket resuelto, y lo cierra. En pantalla (se ofrece al resolver una atención presencial) o en papel: se imprime la orden y se sube la foto o el PDF de la hoja. Al reabrir, la firma anterior se descarta.
- **Conservación de archivos:** las fotos y adjuntos de un ticket cerrado o anulado (reporte, avances y comentarios) se eliminan del Storage al pasar el plazo de «Configuración → Reglas y avisos» (12 meses por defecto; 0 = conservar siempre), contado desde el cierre o la anulación. **Nunca** se eliminan la firma en pantalla ni la orden firmada en papel. El registro no se borra: la fila del archivo queda con nombre, quién lo subió y la fecha de eliminación (`ticket_archivos.purgado_en`), y el seguimiento anota cuántos se eliminaron. Reducir el plazo pide confirmación con la cantidad de archivos afectados. La limpieza corre cada 24 horas y solo en producción (`retencionWatcher`); si un archivo no se puede borrar, se reintenta en la siguiente. Columna: script `tickets_conservacion_archivos.sql`.
- **Orden de soporte:** PDF A4 vertical. La ven IT y quien reportó, desde que el ticket tiene técnico; no quien solo pulsó «A mí también».
- **Avisos de plazo:** se revisan cada 5 minutos y salen una vez por plazo. Sin tomar a tiempo: a coordinación (si es urgente, también al equipo presente). Por vencer: al técnico. Vencido: al técnico y a coordinación.
- **Aviso general:** se ve en «Mis tickets» y llega a la campana de todos, o de quienes pertenecen a la sede elegida.
- **Impresoras:** se siguen reportando en Incidencias.
- **Reporte IT:** tickets reportados en el periodo, sin anulados. Los tiempos van en horas hábiles, sin la espera ni el tiempo resuelto antes de reabrir; las compras no entran en los promedios. Lo ven IT, coordinación y quien tiene `tickets.reportes`. PDF A4 vertical; «Exportar Excel» entrega un CSV (el portal no tiene librería de Excel y su política de contenido no admite una externa).
- **Configuración:** quien tiene `tickets.configurar` o coordina. Nada se borra: personas, categorías, sedes, áreas y listas se apagan, y los tickets conservan lo que usaron. Siempre queda al menos quien coordine, una categoría, una sede y un motivo de espera y de visita no hecha.
- **Permisos:** la configuración solo los muestra; se cambian en Administración → Roles.
- **Avisos que se pueden apagar:** ticket nuevo, sin tomar, plazos, ticket tomado, visita, respuestas y resuelto. El resumen diario (8:00, días hábiles) nace apagado.
- **Correlativo:** `IT-2026-0001`, uno por año, lo asigna el servidor (`ticket_correlativos`).

Todo lo anterior es un valor inicial: sedes, áreas, categorías, plazos, listas y equipo se editan en la configuración del módulo.

## Antes de publicar

- Cargar los feriados de Guatemala en Administración → Horarios (si no, los plazos corren en días de asueto). El calendario es de todo el portal: afecta también a los demás módulos.
- Crear el bucket de Storage de Tickets y su variable de entorno en cada ambiente antes de desplegar.
- Al publicar, correr una vez `scripts/tickets/lanzamiento.sql`: apaga la categoría «Redes y cómputo» de Incidencias sin borrar historial.
- Sesión única del portal: con la computadora abierta, el técnico no puede entrar desde el celular. Pendiente de decisión del dueño.
- Confirmar las áreas sembradas y que las tiendas `MTC` y `MTS` corresponden al Edificio MT.

## Dónde vive

- Datos: `database/migrations/` (script `tickets_it_nucleo`).
- Servidor: `src/modules/tickets/`. Las reglas (quién puede qué, prioridad, plazos) están en `reglas.js`, sin base de datos.
- Pantallas: `public/modules/tickets/` (rutas `#/mis`, `#/reportar`, `#/ticket/:id`, `#/bandeja`, `#/agenda`, `#/compras`, `#/reporte`, `#/config`). El menú de cada persona sale de `persona` en `/formulario`. El armazón, las hojas, el visor de fotos y la base de estilos son copia de Incidencias, porque `/modules/<id>` solo se sirve a quien tiene permiso de ese módulo.

## API (`/api/tickets`, exige `tickets.ver`)

- Consultas: `GET /` (`vista=mios|bandeja|compras`), `/:id`, `/formulario`, `/resumen`, `/similares`, `/agenda`, `/personas`, `/plazo` (plazo de una solicitud antes de enviar), `/disponibilidad` (días y horario de un mes), `/:id/orden` (PDF).
- Reportar: `POST /` (con `idempotencyKey` y hasta 3 fotos en `fotos`).
- Acciones: `POST /:id/` + `tomar`, `asignar`, `devolver`, `visita`, `visita-no-hecha`, `otra-fecha`, `espera`, `reanudar`, `responder`, `resolver`, `confirmar`, `firma` (`medio=pantalla|papel`, `nombre`, un archivo en `fotos`), `sigue-fallando`, `reabrir`, `anular`, `duplicado`, `prioridad`, `aprobar`, `rechazar`, `contacto`, `a-mi-tambien`, `comentarios`. `resolver`, `firma` y `comentarios` exigen `idempotencyKey`.
- Pases y apoyo: `GET /pases` (las que esperan mi respuesta); `POST /:id/` + `pasar` (`tecnicoId`, `motivo`), `aceptar-pase`, `rechazar-pase` (`motivo`), `retirar-pase`, `apoyo` (`tecnicoId`, `nota`), `salir-apoyo` (`motivo`), `trabajo` (`texto`, `minutos`). Tablas `ticket_pases` y `ticket_apoyos` (script `tickets_pases_y_apoyo`).
- El detalle devuelve `acciones`: las pantallas muestran solo esos botones.
- Aviso general: `GET|POST /avisos`, `DELETE /avisos/:id`. Ausencias: `GET|POST /ausencias`, `DELETE /ausencias/:id`.

- Reporte: `GET /reporte`, `/reporte.pdf`, `/reporte.csv` (`desde`, `hasta`, `sedeId` o `remotas`, `categoriaId`, `tecnicoId`).
- Configuración: `GET /config`, `GET /config/retencion?meses=N` (cuántos archivos eliminaría ese plazo); `POST /config/` + `equipo`, `categorias`, `prioridades`, `sedes`, `listas`, `reglas`; `DELETE /config/equipo/:id`, `/config/listas/:id`.

## Comprobación

Sobre una base desechable con las migraciones aplicadas:

```
node --require ./scripts/security/stub-storage.js scripts/tickets/verificar-flujo.js
node --require ./scripts/security/stub-storage.js scripts/tickets/verificar-retencion.js
node --require ./scripts/security/stub-storage.js scripts/tickets/verificar-prioridad.js
```

Además del flujo, recorre todas las rutas del módulo sin `tickets.ver`, sobre un ticket ajeno y como quien solo reporta: una ruta nueva sin control hace fallar la comprobación.

Comprobado en el navegador (fase 6): las rutas piden sesión; las pantallas de IT niegan el acceso; el texto con código se muestra como texto; se rechazan archivos falsos, SVG o de más de 5 MB; sin red el reporte se conserva y «Reintentar» no lo duplica; nada se desborda a 390 px.
