# Pruebas de aceptación: fase 6 (una sola sede, sin cuentas de piloto)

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
- Faltan las pruebas de «Mi ruta» y del acceso de pilotos: son de la fase 7.
- Falta probar con datos reales en staging, impresión real de la hoja de ruta, y el teléfono en los diálogos de resultado, reasignación y vehículo.
