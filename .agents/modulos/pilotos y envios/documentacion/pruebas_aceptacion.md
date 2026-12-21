# Pruebas de aceptación: fases 6 y 7

Corridas el 2026-12-21 contra la API, en una base MySQL temporal creada para la prueba (nunca la base del `.env`). Los scripts no están en el repositorio: el proyecto no tiene suite de pruebas. Lo que sigue es el resultado y cómo repetirlo a mano.

## Preparación

- Sedes Central y Mixco (Guatemala) y San Pedro Sula (Honduras); Mixco sin Cobros ni Administración.
- Usuarios: un departamento (Compras), otro (Despacho), un asistente (Administración), un encargado y un gerente, todos de prueba.
- Los pilotos no tienen cuenta: el encargado registra salida, regreso y resultados.

## Casos de la spec §7 cubiertos

| Caso | Resultado |
|---|---|
| Solicitud con piloto sugerido llega a «Por revisar»; el encargado elige otro | Correcto |
| Un departamento no lee ni cierra tareas de otro, tampoco por la API | Correcto |
| El encargado de una sede no ve tareas, pilotos, vehículos, tablero ni reportes de otra | Correcto |
| Un asistente de una sede no solicita ni ve tareas de otra | Correcto |
| Administración crea una recolección en Fábrica y el encargado la ve con punto, entrega y orden | Correcto |
| El encargado crea y asigna en el mismo paso | Correcto |
| Un departamento que envía `pilotoId` no logra asignar | Correcto |
| Gerente con dos sedes ve solo esas; con todas ve una sede nueva sin editar su usuario | Correcto |
| El gerente no crea, asigna ni registra resultados | Correcto |
| Una sede sin Cobros rechaza solicitudes de Cobros | Correcto |
| No se quita un departamento de una sede con usuarios activos | Correcto |
| Dos reasignaciones a la vez: solo se crea una | Correcto |
| Devolución desde una entrega completada guarda la referencia | Correcto |
| Dos encargados cambian el piloto a la vez: uno gana y el otro recibe conflicto | Correcto |
| Salida y regreso con resultados mezclados, vehículo, orden y recomendación | Correcto |
| Reportes por periodo, comparación y filtros por alcance | Correcto |

## Observaciones

- Una tarea completada se puede corregir a «No completada» y entonces se reasigna: es la regla vigente, no un error.
- Falta probar con datos reales en staging, impresión real de la hoja de ruta, y el teléfono en los diálogos de resultado, reasignación y vehículo.

## Fase 7: acceso de pilotos y «Mi ruta» (69 comprobaciones)

| Caso | Resultado |
|---|---|
| Una cuenta con rol Piloto sin ligar entra al módulo sin función y recibe 403 en todo | Correcto |
| Solo el administrador habilita; no se habilita a externos, administradores, cuentas con función, cuentas ya ligadas, cuentas inexistentes ni pilotos desactivados | Correcto |
| Una cuenta ligada a un piloto no recibe una función del módulo | Correcto |
| El piloto con acceso ve y lista solo sus tareas; las de otro o sin piloto dan 404, aunque pida el filtro de otro piloto | Correcto |
| El piloto no crea, edita, asigna, cancela, devuelve, ordena, cambia vehículo, reasigna, ve tablero, reportes, movimientos, pilotos, vehículos, configuración, usuarios ni hoja de ruta, ni se habilita a sí mismo | Correcto |
| Salida y regreso solo propios y del mismo día; segunda salida abierta 409; regreso sin salida 409 | Correcto |
| Resultado de sus tareas sí; de tareas ajenas no; «No completada» exige motivo; no corrige un resultado | Correcto |
| Regreso con una tarea pendiente la devuelve a «Asignada» y el encargado la cierra | Correcto |
| Quitar el acceso o desactivar al piloto le cierra «Mi ruta»; quitarlo dos veces es inocuo y reactivar conserva la cuenta | Correcto |
| Movimientos registran el acceso, la salida y el regreso | Correcto |

Revisado en el navegador con una cuenta de piloto de prueba: el menú muestra solo «Mi ruta» y la pantalla se ve bien en 390 px y en escritorio; en Administración → Pilotos se ve el bloque «Acceso al portal».

## Regresión completa

Con la base limpia se corrieron todas las fases en orden: configuración, operación de la sede, solicitudes y asignación, salida y resultados, reportes, aceptación y fase 7. Todo correcto, salvo una expectativa vieja de una prueba de la fase 4 (una completada corregida a «No completada» sí se reasigna).
