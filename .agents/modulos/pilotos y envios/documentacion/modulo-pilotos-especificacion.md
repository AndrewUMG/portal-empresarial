# Módulo de pilotos y envíos: especificación para TI

Acompaña al prototipo `prototipo-pilotos.html`. El prototipo define pantallas, reglas y cálculos; guarda datos solo en el navegador y **no tiene inicio de sesión ni seguridad**. Para producción hay que conectarlo a los usuarios, la base de datos y el servidor del portal.

> **Versión 9 (16 dic 2026).** El gerente solo supervisa y ya no crea solicitudes. Agrega los departamentos activos por sede y el registro de la persona a cargo cuando falta el encargado. Reemplaza a las versiones previas.

## 1. Flujo de una tarea

| Estado | Clave | Pasa a | Quién |
|---|---|---|---|
| Por revisar | `sol` | Asignada, Devuelta, Cancelada | Encargado (el departamento puede editar o cancelar la suya) |
| Devuelta | `dev` | Por revisar, Cancelada | Departamento que la pidió o encargado |
| Asignada | `asi` | En ruta, Completada, No completada, Por revisar (quitar piloto), Cancelada | Encargado. La salida a ruta la marca el encargado o el piloto con acceso |
| En ruta | `rut` | Completada, No completada, Asignada (al reasignar, o si el piloto regresa sin resultado), Por revisar, Cancelada | Piloto con acceso, encargado o departamento |
| Completada | `ok` | Corrección del resultado | Encargado o departamento |
| No completada | `no` | Corrección; o reasignar, que crea una tarea nueva | Corrige: encargado o departamento. Reasigna: quien creó la solicitud o el encargado |
| Cancelada | `can` | Final | |

Reglas:

1. El piloto que propone el departamento es una **sugerencia**. Solo el encargado asigna, con una excepción: la reasignación de una tarea no completada (regla 3).
2. Devolver y cancelar exigen motivo. «No completada» exige un motivo del catálogo.
3. Una tarea no completada la puede **reasignar** quien creó la solicitud, el encargado de la sede o el administrador, a otra fecha, a otro piloto o a ambos. Se elige el piloto directamente o se deja «Que el encargado decida», y entonces queda por revisar.
   - No reabre la tarea: crea otra con `tarea_origen_id` e `intento + 1`, para que cada visita cuente en los reportes.
   - Solo puede existir una reasignación vigente por tarea. Si se cancela, se puede volver a reasignar. Si el nuevo intento falla, se reasigna ese intento, y conserva al creador original.
   - La fecha es de hoy en adelante y el piloto debe estar disponible ese día (los externos, contratados).
   - Una tarea ya reasignada no se puede corregir a «Completada» mientras su reasignación siga vigente.
   - El tablero y la lista avisan de las no completadas de los últimos 7 días sin reasignar.
4. Reasignar una tarea que estaba en ruta la regresa a «Asignada» y la coloca al final de la ruta del nuevo piloto.
5. Todo cambio queda registrado con usuario y hora del servidor: los de una tarea en su historial, y los demás (vehículos, rutas, salidas, regresos, contrataciones, catálogos, usuarios) en el registro de movimientos. Los registros no se editan ni se borran.
   - **No se pide foto, firma ni comprobante de entrega.** El resultado es completada o no completada; quién recibió y la nota son opcionales.
6. Los catálogos se desactivan, no se borran, para conservar los reportes.

### Sedes

7. Cada sede tiene nombre y país (Guatemala, Honduras, El Salvador, Nicaragua o Costa Rica). El nombre no se repite dentro del mismo país. Una sede con tareas no cambia de país.
   El país define las zonas o municipios, la moneda de los montos (Q, L, $, C$, ₡) y las licencias aceptadas.
8. Cada tarea, piloto y vehículo de la empresa pertenece a una sede. Un usuario puede trabajar en varias sedes y una sede puede tener varios encargados.
9. Una tarea solo se asigna a pilotos de su misma sede.
    - **Departamentos por sede.** No todas las sedes tienen los mismos departamentos. Existe un catálogo general y el administrador marca cuáles usa cada sede (al menos uno).
    - Solo se puede solicitar a nombre de un departamento activo en la sede de la tarea. Un departamento nuevo del catálogo no queda activo en ninguna sede hasta que se marque.
    - Un usuario de departamento solo puede tener sedes donde su departamento esté activo. No se puede quitar un departamento de una sede mientras tenga usuarios activos ahí.
    - Al quitarlo, sus tareas anteriores se conservan y siguen en los reportes.
10. El encargado puede pasar una tarea a otra sede mientras no tenga piloto; desde ese momento la ve el encargado de la otra sede.
11. Un piloto con tareas abiertas no puede cambiar de sede ni desactivarse.

### Licencias y vehículos

12. Un piloto puede tener varias licencias (tipo, número y vencimiento) y varios vehículos propios (tipo, descripción y placa).
13. El encargado define **un vehículo por piloto y día**: uno propio del piloto o uno de la empresa de la misma sede.
14. Un vehículo de la empresa no se puede dar a dos pilotos el mismo día ni usar si está en taller.
15. Al registrar un resultado se guarda el vehículo en la tarea. Si el vehículo cambia a medio día, lo ya cerrado conserva el anterior.
16. Una licencia vencida, inexistente o que no corresponde al vehículo **no impide la asignación: genera una alerta**. Se muestra en una ventana al elegir el vehículo y queda en rojo en la fila del piloto. Si vence en 30 días o menos, el aviso es amarillo.
17. Cada tipo de vehículo define qué licencias acepta **en cada país**. Valores iniciales para Guatemala: motocicleta M; automóvil, panel y pickup A, B o C; camión A. **Deben confirmarse con el área legal:** la licencia C es para conducir sin recibir remuneración, por lo que podría corresponder exigir B a pilotos contratados. Los demás países están sin configurar: mientras sea así, solo se revisa que el piloto tenga una licencia vigente.

### Pilotos externos

18. Un piloto externo es ajeno a la empresa y presta servicio por día. Su ficha (nombre, teléfono, licencias y vehículos) queda en el directorio de la sede.
19. Solo aparece en el tablero y se le pueden asignar tareas en las fechas en que está contratado. Los departamentos no pueden sugerirlo.
20. Volver a contratarlo usa la misma ficha y conserva su historial. Cada contratación es de 1 a 31 días.
21. No se puede quitar la contratación de un día en el que tiene tareas, ni mover una tarea suya a un día no contratado.
22. Puede usar su vehículo o uno de la empresa. Al contratarlo se propone su propio vehículo.
23. No tiene usuario del portal: trabaja con hoja de ruta y el encargado o el departamento registran el resultado.

### Recoger producto

24. Es un tipo de tarea propio. Se elige dónde se recoge de una lista de **puntos de recolección** (inicialmente Munditrofeos, sede central, y Fábrica) y se indica dónde se entrega; por defecto, la sede que atiende. La orden de trabajo es **opcional**.
25. Cada punto guarda país, zona y dirección, y al elegirlo se llenan solos. Solo se ofrecen los puntos del mismo país que la sede. El administrador los mantiene.
26. En los reportes cuenta como una tarea y como una visita a la zona **donde se recoge**; la entrega no suma otra visita.

### Recoger devolución

   Es un tipo de tarea para recoger con el cliente un producto ya entregado, por garantía u otro motivo (lista editable: garantía, producto dañado, producto equivocado, cantidad incorrecta).

   - Se indica el cliente y su dirección, el motivo, dónde se entrega el producto (por defecto, Fábrica) y, si se tiene, la orden de trabajo.
   - Desde una entrega completada, el botón «Recoger devolución» copia los datos del cliente y guarda la referencia a esa entrega en `entrega_original_id`. También se puede crear sin referencia.
   - Sigue el flujo normal: revisión, asignación y resultado. En reportes cuenta como visita a la zona del cliente.

### Quién solicita

27. Crean solicitudes los usuarios de los departamentos activos en cada sede y los encargados. Los gerentes y los pilotos no crean solicitudes.
28. El encargado puede solicitar a nombre propio («Encargado de pilotos») o de un departamento, y asignar el piloto en el mismo paso. Si no lo asigna, queda por revisar. Si la dirige a una sede que no maneja, la asigna el encargado de esa sede.
29. «Administración» es el departamento de cada sede formado por gerentes y asistentes. Los **asistentes** tienen la función de departamento y solicitan tareas para su sede. Los **gerentes** tienen su propia función, de supervisión (reglas 33 a 35). Una sede sin asistentes puede no usar este departamento. No confundirlo con la función de administrador del portal (`adm`).

### Orden sugerido de la ruta

30. El encargado de la sede o el administrador ordena las tareas de cada ruta y puede escribir una recomendación para el piloto (máximo 300 caracteres), una por piloto y día.
31. El orden es una sugerencia: el piloto lo ve numerado en su celular y en la hoja de ruta, pero puede marcar las tareas en otro orden.
32. Una tarea nueva entra al final, salvo que se suelte en una posición. Solo se reordenan las tareas sin resultado.

### Gerentes

33. Un gerente tiene asignada una sede, varias o todas. «Todas» incluye las sedes que se creen después.
34. En sus sedes ve todo: solicitudes, asignaciones, rutas, pilotos, vehículos, reportes y los movimientos de pilotos, encargados, usuarios y otros gerentes.
35. Es una función **solo de supervisión**: revisa, pero no crea solicitudes, no asigna, no registra resultados, no reasigna y no modifica catálogos. No sustituye al encargado.

### Ausencia del encargado

- Cuando un encargado falta, deja a una persona a cargo, que hace su trabajo **con la cuenta del encargado**.
- Antes de ausentarse, el encargado registra el nombre de esa persona y las fechas. Durante ese periodo, cada movimiento se guarda como «Encargado (a cargo: Persona)» y las pantallas de Asignación muestran el aviso.
- El encargo termina solo en la fecha final, o antes si se presiona «Terminar ahora».
- **Punto a revisar por TI:** compartir la cuenta da acceso a todas las herramientas del portal que tenga el encargado, no solo a este módulo, y puede chocar con la verificación en dos pasos. La alternativa, sin cambiar el módulo, es dar a la persona la función de encargado en esa sede con su propia cuenta y retirarla al terminar.

### Acceso de los pilotos, salida y regreso

36. **Primera etapa: los pilotos no usan el portal.** Trabajan con la hoja de ruta. El encargado registra la salida y, al regreso, la hora y el resultado de cada tarea. El usuario que pidió la tarea también puede registrar su resultado.
37. **Segunda etapa:** el administrador habilita el acceso piloto por piloto (`acceso_portal`, apagado por defecto). No requiere cambios de código. Los pilotos externos no tienen acceso.
38. El piloto con acceso marca **cuándo inicia la ruta y cuándo regresa a la sede**, además del resultado de sus tareas. El encargado conserva la posibilidad de registrar todo.
39. Se guardan hora de salida, hora de regreso y quién registró cada una. Un piloto puede tener varias salidas en un día, pero solo una abierta. El regreso no puede ser anterior a la salida.
40. Se puede regresar con tareas sin resultado: vuelven a «Asignada» y el encargado las cierra o las reasigna a otro piloto.

## 2. Permisos

Se validan **en el servidor**, no solo ocultando botones.

«Su sede» significa cualquiera de las sedes asignadas al usuario.

| Acción | Departamento | Encargado | Gerente | Piloto con acceso | Administrador |
|---|---|---|---|---|---|
| Crear solicitud | De su departamento, en su sede | A nombre propio o de un departamento activo en la sede de la tarea | No | No | Sí |
| Ver tareas | De su departamento, en su sede | Todas las de su sede | Todas las de su sede | Solo las asignadas a él | Todas |
| Editar o cancelar | Mientras esté por revisar o devuelta | De su sede, hasta que tenga resultado | No | No | Sí |
| Asignar, reasignar, ordenar, devolver | No | En su sede | No | No | Sí |
| Definir vehículo de la ruta | No | En su sede | No, solo lo ve | No, solo lo ve | Sí |
| Registrar salida y regreso | No | En su sede | No | Los suyos, el mismo día | Sí |
| Contratar pilotos externos | No | En su sede | No | No | Sí |
| Registrar resultado | De sus tareas | De su sede | No | De las suyas | Sí |
| Corregir resultado | De sus tareas | De su sede | No | No | Sí |
| Reasignar una no completada | Solo las que esa persona creó | De su sede | No | No | Sí |
| Registrar persona a cargo | No | De sí mismo | No | No | No |
| Movimientos | No | De su sede | De su sede | No | Todos |
| Reportes | De su departamento, en su sede | De su sede | De su sede | No | Todas las sedes |
| Pilotos, externos, licencias y vehículos | No | De su sede | Solo consulta, de su sede | No | Sí |
| Habilitar acceso de pilotos | No | No | No | No | Sí |
| Sedes, usuarios y listas | No | No | No | No | Sí |

**Separación por sede.** Solo el administrador, y el gerente que tenga asignadas todas, ven los pilotos y vehículos de todas las sedes. El servidor debe filtrar por las sedes del usuario en todas las consultas, incluidas las listas para elegir piloto o vehículo, los reportes y la exportación. Las sedes que pida el navegador se cruzan siempre con las permitidas.

El número de licencia y el teléfono del piloto externo son datos personales: solo los leen el encargado y el gerente de la sede, y el administrador. No aparecen en la hoja de ruta, los reportes ni la exportación, y la API no debe enviarlos a otros usuarios.

## 3. Modelo de datos

SQL estándar; ajustar el autonumérico y los tipos al motor del portal. `usuarios` es la tabla que ya exista.

```sql
CREATE TABLE pil_paises (codigo CHAR(2) PRIMARY KEY, nombre VARCHAR(40) NOT NULL UNIQUE, moneda CHAR(3) NOT NULL, simbolo VARCHAR(4) NOT NULL);
INSERT INTO pil_paises VALUES ('GT','Guatemala','GTQ','Q');
INSERT INTO pil_paises VALUES ('HN','Honduras','HNL','L');
INSERT INTO pil_paises VALUES ('SV','El Salvador','USD','$');
INSERT INTO pil_paises VALUES ('NI','Nicaragua','NIO','C$');
INSERT INTO pil_paises VALUES ('CR','Costa Rica','CRC','₡');
CREATE TABLE pil_sedes (
  id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL, pais CHAR(2) NOT NULL REFERENCES pil_paises(codigo),
  activo SMALLINT NOT NULL DEFAULT 1, UNIQUE (pais, nombre));
CREATE TABLE pil_departamentos (id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL UNIQUE, activo SMALLINT NOT NULL DEFAULT 1);
CREATE TABLE pil_sede_departamento (
  sede_id INT NOT NULL REFERENCES pil_sedes(id), departamento_id INT NOT NULL REFERENCES pil_departamentos(id),
  PRIMARY KEY (sede_id, departamento_id));
CREATE TABLE pil_zonas (
  id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL, pais CHAR(2) NOT NULL REFERENCES pil_paises(codigo),
  activo SMALLINT NOT NULL DEFAULT 1, UNIQUE (pais, nombre));
CREATE TABLE pil_motivos       (id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL UNIQUE, activo SMALLINT NOT NULL DEFAULT 1);
CREATE TABLE pil_puntos_recoleccion (
  id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL, pais CHAR(2) NOT NULL REFERENCES pil_paises(codigo),
  zona_id INT NOT NULL REFERENCES pil_zonas(id), direccion VARCHAR(200) NOT NULL,
  activo SMALLINT NOT NULL DEFAULT 1, UNIQUE (pais, nombre));
CREATE TABLE pil_motivos_devolucion (id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL UNIQUE, activo SMALLINT NOT NULL DEFAULT 1);
CREATE TABLE pil_tipos (
  id INT PRIMARY KEY, nombre VARCHAR(80) NOT NULL UNIQUE,
  usa_monto SMALLINT NOT NULL DEFAULT 0,   -- cobro, depósito, compra
  usa_origen SMALLINT NOT NULL DEFAULT 0,  -- traslado
  usa_punto SMALLINT NOT NULL DEFAULT 0,   -- recoger producto
  es_devolucion SMALLINT NOT NULL DEFAULT 0,
  activo SMALLINT NOT NULL DEFAULT 1);

-- Función de cada usuario del portal dentro del módulo
CREATE TABLE pil_usuarios (
  usuario_id INT PRIMARY KEY, funcion CHAR(3) NOT NULL CHECK (funcion IN ('adm','enc','ger','dep')),
  departamento_id INT NULL REFERENCES pil_departamentos(id),  -- obligatorio si funcion = 'dep'
  todas_sedes SMALLINT NOT NULL DEFAULT 0,  -- solo para gerentes; si es 1 no usa pil_usuario_sede
  puesto VARCHAR(60),  -- informativo, por ejemplo asistente
  activo SMALLINT NOT NULL DEFAULT 1);
CREATE TABLE pil_usuario_sede (
  usuario_id INT NOT NULL REFERENCES pil_usuarios(usuario_id), sede_id INT NOT NULL REFERENCES pil_sedes(id),
  PRIMARY KEY (usuario_id, sede_id));

CREATE TABLE pil_pilotos (
  id INT PRIMARY KEY, usuario_id INT NULL,  -- NULL mientras no tenga cuenta
  acceso_portal SMALLINT NOT NULL DEFAULT 0,  -- lo habilita el administrador
  sede_id INT NOT NULL REFERENCES pil_sedes(id),
  nombre VARCHAR(120) NOT NULL, externo SMALLINT NOT NULL DEFAULT 0, telefono VARCHAR(30),
  activo SMALLINT NOT NULL DEFAULT 1);

-- Días en que está contratado cada piloto externo (una fila por día)
CREATE TABLE pil_contrataciones (
  piloto_id INT NOT NULL REFERENCES pil_pilotos(id), fecha DATE NOT NULL,
  contratado_por INT NOT NULL, contratado_en TIMESTAMP NOT NULL,
  PRIMARY KEY (piloto_id, fecha));

CREATE TABLE pil_licencias (
  id INT PRIMARY KEY, piloto_id INT NOT NULL REFERENCES pil_pilotos(id),
  tipo VARCHAR(20) NOT NULL,
  numero VARCHAR(30) NOT NULL, vence DATE NOT NULL, UNIQUE (piloto_id, tipo, numero));

CREATE TABLE pil_tipos_vehiculo (id INT PRIMARY KEY, nombre VARCHAR(60) NOT NULL UNIQUE, activo SMALLINT NOT NULL DEFAULT 1);
CREATE TABLE pil_tipo_vehiculo_licencia (
  tipo_vehiculo_id INT NOT NULL REFERENCES pil_tipos_vehiculo(id),
  pais CHAR(2) NOT NULL REFERENCES pil_paises(codigo), tipo_licencia VARCHAR(20) NOT NULL,
  PRIMARY KEY (tipo_vehiculo_id, pais, tipo_licencia));

-- Vehículos de la empresa (sede_id) y propios (propietario_piloto_id) en la misma tabla
CREATE TABLE pil_vehiculos (
  id INT PRIMARY KEY, nombre VARCHAR(60), tipo_vehiculo_id INT NOT NULL REFERENCES pil_tipos_vehiculo(id),
  placa VARCHAR(15) NOT NULL,
  sede_id INT NULL REFERENCES pil_sedes(id), propietario_piloto_id INT NULL REFERENCES pil_pilotos(id),
  en_taller SMALLINT NOT NULL DEFAULT 0, activo SMALLINT NOT NULL DEFAULT 1,
  CHECK ((sede_id IS NULL AND propietario_piloto_id IS NOT NULL) OR (sede_id IS NOT NULL AND propietario_piloto_id IS NULL)));

-- Vehículo que usa cada piloto cada día
CREATE TABLE pil_rutas (
  piloto_id INT NOT NULL REFERENCES pil_pilotos(id), fecha DATE NOT NULL,
  vehiculo_id INT NULL REFERENCES pil_vehiculos(id),
  recomendacion VARCHAR(300),
  asignado_por INT NULL, asignado_en TIMESTAMP NULL,
  PRIMARY KEY (piloto_id, fecha));
CREATE INDEX ix_pil_ruta_veh ON pil_rutas (vehiculo_id, fecha);

-- Salidas y regresos; puede haber varias por piloto y día
CREATE TABLE pil_salidas (
  id INT PRIMARY KEY, piloto_id INT NOT NULL REFERENCES pil_pilotos(id), fecha DATE NOT NULL,
  hora_salida TIMESTAMP NULL, salida_por INT NULL, hora_regreso TIMESTAMP NULL, regreso_por INT NULL);
CREATE INDEX ix_pil_salidas ON pil_salidas (piloto_id, fecha);

-- Persona a cargo mientras falta el encargado
CREATE TABLE pil_encargos (
  id INT PRIMARY KEY, usuario_id INT NOT NULL REFERENCES pil_usuarios(usuario_id),
  persona VARCHAR(120) NOT NULL, desde DATE NOT NULL, hasta DATE NOT NULL, CHECK (hasta >= desde));

-- Movimientos que no pertenecen a una tarea
CREATE TABLE pil_movimientos (
  id INT PRIMARY KEY, fecha TIMESTAMP NOT NULL, usuario_id INT NOT NULL, a_cargo VARCHAR(120),
  sede_id INT NULL REFERENCES pil_sedes(id),  -- NULL = general, solo lo ve el administrador
  entidad VARCHAR(30) NOT NULL, entidad_id INT NULL, accion VARCHAR(400) NOT NULL);
CREATE INDEX ix_pil_mov ON pil_movimientos (sede_id, fecha);

CREATE TABLE pil_tareas (
  id INT PRIMARY KEY,
  tipo_id INT NOT NULL REFERENCES pil_tipos(id),
  sede_id INT NOT NULL REFERENCES pil_sedes(id),
  departamento_id INT NULL REFERENCES pil_departamentos(id),  -- NULL = la pidió un encargado
  zona_id INT NOT NULL REFERENCES pil_zonas(id),
  fecha DATE NOT NULL, hora_limite TIME NULL, urgente SMALLINT NOT NULL DEFAULT 0,
  punto_id INT NULL REFERENCES pil_puntos_recoleccion(id), entregar_en VARCHAR(120), numero_orden VARCHAR(40),
  origen VARCHAR(120), lugar VARCHAR(120) NOT NULL, direccion VARCHAR(200) NOT NULL,
  contacto VARCHAR(80), telefono VARCHAR(30), instrucciones VARCHAR(600), monto DECIMAL(12,2),
  piloto_sugerido_id INT NULL REFERENCES pil_pilotos(id),
  piloto_id INT NULL REFERENCES pil_pilotos(id), orden INT NOT NULL DEFAULT 0,
  estado CHAR(3) NOT NULL DEFAULT 'sol' CHECK (estado IN ('sol','dev','asi','rut','ok','no','can')),
  intento INT NOT NULL DEFAULT 1, tarea_origen_id INT NULL REFERENCES pil_tareas(id),
  motivo_devolucion_id INT NULL REFERENCES pil_motivos_devolucion(id), entrega_original_id INT NULL REFERENCES pil_tareas(id),
  vehiculo_id INT NULL REFERENCES pil_vehiculos(id),  -- se copia de la ruta al cerrar
  res_fecha TIMESTAMP NULL, res_usuario_id INT NULL, res_recibe VARCHAR(80), res_monto DECIMAL(12,2),
  res_motivo_id INT NULL REFERENCES pil_motivos(id), res_nota VARCHAR(400),
  creado_por INT NOT NULL, creado_en TIMESTAMP NOT NULL, version INT NOT NULL DEFAULT 1);
CREATE INDEX ix_pil_ruta   ON pil_tareas (piloto_id, fecha, orden);
CREATE INDEX ix_pil_estado ON pil_tareas (sede_id, estado, fecha);
CREATE INDEX ix_pil_depto  ON pil_tareas (departamento_id, fecha);

CREATE TABLE pil_historial (
  id INT PRIMARY KEY, tarea_id INT NOT NULL REFERENCES pil_tareas(id),
  usuario_id INT NOT NULL, a_cargo VARCHAR(120),  -- copia del nombre si había persona a cargo
  fecha TIMESTAMP NOT NULL, accion VARCHAR(400) NOT NULL);
```

Notas:

- Solo una reasignación vigente por tarea: validarlo en la misma transacción, o con un índice único filtrado sobre `tarea_origen_id` para las que no estén canceladas (disponible en Azure SQL y PostgreSQL).
- En Azure SQL usar `DATETIME2` en lugar de `TIMESTAMP`.
- `creado_por` decide quién puede reasignar; en una reasignación se copia el de la tarea original y quién la hizo queda en el historial.
- El prototipo decide si pide monto u origen por el nombre del tipo. En producción se usan `usa_monto` y `usa_origen`.
- Validar en el servidor que la zona de la tarea sea del mismo país que su sede, y que el piloto externo tenga contratación para la fecha de la tarea.
- Si se suman montos de varios países, agrupar por moneda. El reporte actual no suma montos.
- En «Recoger producto», `lugar`, `zona_id` y `direccion` se copian del punto al crear la tarea, para que un cambio posterior del punto no altere el historial.
- La vista «Movimientos» une `pil_historial` (con la sede de la tarea) y `pil_movimientos`, ordenados por fecha.
- Solo una salida abierta por piloto: validarlo en la misma transacción.
- Si solo se conoce la hora de regreso, `hora_salida` puede quedar vacía.
- La placa debe ser única entre los vehículos activos.
- Validar en una transacción que el vehículo de la empresa no tenga ese día otra ruta con tareas. No usar un índice único sobre `(vehiculo_id, fecha)`: una ruta que se quedó sin tareas libera el vehículo.
- La hoja de ruta, al imprimirse, toma vehículo y placa de `pil_rutas`.
- `version` evita que dos personas se sobrescriban: el cambio se guarda solo si la versión coincide; si no, se responde 409 y se recarga.

## 4. API propuesta

| Método y ruta | Uso |
|---|---|
| `GET /pilotos/tareas?sede&fecha&estado&depto&piloto&q&pagina` | Listas y tablero |
| `POST /pilotos/tareas` | Crear solicitud; `piloto_id` opcional, solo si la crea un encargado de esa sede |
| `PUT /pilotos/tareas/{id}` | Editar; si estaba devuelta, la reenvía |
| `POST /pilotos/tareas/{id}/asignar` | `{piloto_id, fecha, version}`; también reasigna |
| `POST /pilotos/tareas/{id}/devolver`, `/cancelar` | `{motivo}` |
| `POST /pilotos/tareas/{id}/quitar-piloto` | Sin cuerpo |
| `POST /pilotos/tareas/{id}/reasignar` | `{fecha, piloto_id opcional, hora_limite, urgente, instrucciones}`; devuelve la tarea nueva |
| `PUT /pilotos/rutas/{piloto}/{fecha}/orden` | `{ids: [en orden], recomendacion}`; solo encargado de la sede o administrador |
| `PUT /pilotos/rutas/{piloto}/{fecha}/vehiculo` | `{vehiculo_id}`; responde con los avisos de licencia |
| `GET /pilotos/vehiculos/disponibles?piloto&fecha` | Propios y de la empresa; indica cuáles están en uso o en taller |
| `POST /pilotos/rutas/{piloto}/salida` | Registra la salida con la hora del servidor y pasa las asignadas a «En ruta» |
| `POST /pilotos/rutas/{piloto}/regreso` | Registra el regreso con la hora del servidor; lo usa el piloto con acceso |
| `PUT /pilotos/rutas/{piloto}/{fecha}/regreso` | `{hora_salida, hora_regreso, resultados: [...]}`; lo usa el encargado, en una sola transacción |
| `PUT /pilotos/encargo`, `DELETE /pilotos/encargo` | `{persona, desde, hasta}`; siempre sobre el encargado de la sesión |
| `PUT /pilotos/pilotos/{id}/acceso` | `{habilitado}`; solo administrador |
| `GET /pilotos/movimientos?desde&hasta&sedes&funcion&q&pagina` | Registro de movimientos |
| `POST /pilotos/resultados` | `[{id, estado, recibe, monto, motivo_id, nota}]`; uno o varios (regreso de ruta) |
| `GET /pilotos/rutas/{piloto}/{fecha}/hoja` | Hoja de ruta imprimible |
| `GET /pilotos/reportes?desde&hasta&sedes=1,4,7&depto&piloto&tipo_piloto&tipo&vehiculo&uso` | Todos los reportes en una respuesta |
| `GET/POST/PUT /pilotos/pilotos` | Piloto con sus licencias y vehículos propios |
| `GET /pilotos/externos?sede` | Directorio con días contratados y resultados |
| `POST /pilotos/externos/contratar` | `{piloto_id o datos nuevos, desde, hasta}` |
| `DELETE /pilotos/externos/{piloto}/contratacion/{fecha}` | Solo si no tiene tareas ese día |
| `GET/POST/PUT /pilotos/vehiculos`, `/sedes`, `/usuarios` | Administración |
| `GET/POST/PUT /pilotos/puntos-recoleccion` | Puntos de recolección por país |
| `GET/POST/PUT /pilotos/catalogos/{nombre}` | Listas |

## 5. Cómo se calculan los reportes

- El periodo usa la **fecha programada**. La semana va de lunes a domingo.
- **Zonas más visitadas:** estados `ok` y `no`, porque en ambos el piloto hizo la visita. En traslados cuenta la zona de destino.
- **Carga por piloto y tipos:** estados `asi`, `rut`, `ok` y `no`. Cada tarea vale uno, sin ponderar distancia ni duración.
- **Vehículos:** se cuentan rutas, es decir, combinaciones de piloto, día y vehículo que tuvieron tareas. Si un piloto cambió de vehículo a medio día, cuentan dos.
- **Sedes:** se elige una, varias o todas las permitidas al usuario, también por país completo. Con sedes de más de un país, la zona lleva el código del país, porque hay nombres repetidos (por ejemplo, Santa Ana).
- **Pilotos externos:** se incluyen en la carga de trabajo, identificados, y se pueden filtrar.
- **Uso propio, de la empresa o de piloto externo:** porcentaje de rutas con cada clase de vehículo; las rutas sin vehículo se muestran como «Sin definir».
- **Salida y regreso:** el detalle de asignaciones de vehículos muestra la primera salida y el último regreso del día.
- **Tareas por sede:** la sede de la tarea, no la sede actual del piloto.
- **% completadas:** `ok / (ok + no)`.
- **Comparación:** en un periodo en curso se compara contra los mismos días del periodo anterior.

```sql
-- En todas: agregar AND t.sede_id IN (sedes elegidas que el usuario tenga permitidas)
-- Zonas más visitadas (y filtros de depto, piloto y tipo)
SELECT z.nombre, z.pais, COUNT(*) AS visitas, SUM(CASE WHEN t.estado='ok' THEN 1 ELSE 0 END) AS completadas
FROM pil_tareas t JOIN pil_zonas z ON z.id = t.zona_id
WHERE t.fecha BETWEEN :desde AND :hasta AND t.estado IN ('ok','no')
GROUP BY z.id, z.nombre, z.pais ORDER BY visitas DESC;

-- Carga de trabajo por piloto
SELECT p.nombre, p.externo, COUNT(*) AS tareas, COUNT(DISTINCT t.fecha) AS dias,
       SUM(CASE WHEN t.estado='ok' THEN 1 ELSE 0 END) AS completadas,
       SUM(CASE WHEN t.estado='no' THEN 1 ELSE 0 END) AS no_completadas
FROM pil_tareas t JOIN pil_pilotos p ON p.id = t.piloto_id
WHERE t.fecha BETWEEN :desde AND :hasta AND t.estado IN ('asi','rut','ok','no')
GROUP BY p.id, p.nombre, p.externo ORDER BY tareas DESC;

-- Tipos de envío más repetidos
SELECT k.nombre, COUNT(*) AS tareas
FROM pil_tareas t JOIN pil_tipos k ON k.id = t.tipo_id
WHERE t.fecha BETWEEN :desde AND :hasta AND t.estado IN ('asi','rut','ok','no')
GROUP BY k.nombre ORDER BY tareas DESC;

-- Asignaciones de vehículos; agrupando este resultado por vehículo salen las rutas de cada uno
SELECT t.fecha, p.nombre AS piloto, s.nombre AS sede, s.pais, v.nombre AS vehiculo, v.placa,
       CASE WHEN v.id IS NULL THEN 'Sin definir' WHEN v.propietario_piloto_id IS NULL THEN 'Empresa' WHEN p.externo = 1 THEN 'Externo' ELSE 'Propio' END AS uso,
       COUNT(*) AS tareas
FROM pil_tareas t
JOIN pil_pilotos p ON p.id = t.piloto_id
JOIN pil_sedes s ON s.id = t.sede_id
LEFT JOIN pil_rutas r ON r.piloto_id = t.piloto_id AND r.fecha = t.fecha
LEFT JOIN pil_vehiculos v ON v.id = COALESCE(t.vehiculo_id, r.vehiculo_id)
WHERE t.fecha BETWEEN :desde AND :hasta AND t.estado IN ('asi','rut','ok','no')
GROUP BY t.fecha, p.id, p.nombre, p.externo, s.id, s.nombre, s.pais, v.id, v.nombre, v.placa, v.propietario_piloto_id
ORDER BY t.fecha DESC, p.nombre;

-- Tareas por sede
SELECT s.nombre, s.pais, COUNT(*) AS tareas
FROM pil_tareas t JOIN pil_sedes s ON s.id = t.sede_id
WHERE t.fecha BETWEEN :desde AND :hasta AND t.estado IN ('asi','rut','ok','no')
GROUP BY s.id, s.nombre, s.pais ORDER BY tareas DESC;
```

## 6. Decisiones

### Confirmadas por el negocio (16 dic 2026)

- Los pilotos tendrán cuenta en el portal, pero se habilitará después de comprobar la utilidad de la herramienta.
- Una licencia vencida no impide la asignación; solo muestra una alerta.
- No se exige foto, firma ni comprobante de entrega.
- La orden de trabajo es opcional.
- Existe la función de gerente, con una, varias o todas las sedes, solo para supervisar.
- Si falta el encargado, deja a alguien a cargo que usa su cuenta.
- Cada sede usa solo algunos de los departamentos.

### Pendientes

Ninguna impide empezar la etapa 1. Mientras no se respondan, aplica lo que hace el prototipo.

1. ¿El piloto o quien registra el resultado puede cerrar un cobro por un monto menor al solicitado sin autorización? El prototipo lo permite.
2. ¿Se avisará a alguien por correo, WhatsApp o notificación al asignar o no completar una tarea? No está incluido.
3. ¿Los departamentos ven solo sus reportes? Así funciona hoy.
4. ¿Qué licencia se exige para panel, pickup y automóvil: B, o también C? Confirmarlo con el área legal.
5. ¿Qué licencias acepta cada tipo de vehículo en Honduras, El Salvador, Nicaragua y Costa Rica?
6. ¿Dos pilotos pueden compartir un vehículo el mismo día en turnos distintos? El prototipo no lo permite.
7. ¿Un encargado puede pedir prestado un piloto o vehículo de otra sede? Hoy hay que cambiarlo de sede.
8. ¿Un piloto externo se puede contratar en más de una sede? Hoy cada sede tiene su propio directorio.
9. ¿Se registrará la tarifa diaria y el pago de los pilotos externos? El prototipo guarda los días contratados, no los montos.
10. ¿Se registrará kilometraje o combustible, sobre todo si se reembolsa el uso del vehículo propio? La hoja de ruta trae el espacio para anotar kilómetros, pero el sistema no los guarda.
11. ¿«Recoger producto» debe validar la orden de trabajo contra el sistema de órdenes? Hoy es texto libre.
12. ¿Qué departamentos usa cada sede? Se necesita la lista para cargar los datos iniciales.
13. Antes de la segunda etapa: ¿qué pasa si el piloto no tiene señal? El prototipo no resuelve el uso sin conexión.

## 7. Pruebas de aceptación

- Una solicitud de Compras con piloto sugerido llega a «Por revisar»; el encargado elige otro piloto y queda en su ruta.
- Un usuario de Cobros no puede leer ni cerrar una tarea de Despacho, tampoco llamando directo a la API.
- Nadie puede guardar «No completada» sin motivo.
- El encargado registra el regreso de una hoja de ruta con resultados mezclados en un solo paso.
- En cada periodo, la suma de los pilotos es igual a la suma de los tipos.
- El encargado de una sede no ve tareas, pilotos ni vehículos de otra, tampoco llamando directo a la API.
- Una tarea enviada a otra sede desaparece del tablero de la primera y aparece en el de la segunda.
- Un vehículo de la empresa en uso o en taller no se puede asignar a otro piloto ese día.
- Asignar una motocicleta a un piloto sin licencia M, o con licencia vencida, muestra la alerta **y la asignación se guarda**.
- Cambiar el vehículo a medio día no modifica las tareas ya cerradas y el reporte muestra ambos vehículos.
- Un piloto externo contratado para hoy aparece hoy en el tablero y mañana no; su ficha sigue en el directorio.
- Un usuario que solicita por la API el reporte de una sede ajena no recibe datos de ella.
- El reporte de dos sedes es igual a la suma de los reportes de cada una.
- Una tarea de Honduras ofrece solo zonas de Honduras y muestra los montos en lempiras.
- Un usuario de Administración crea una recolección en Fábrica y la ve el encargado de su sede con punto, entrega y número de orden.
- Un encargado crea una solicitud, la asigna en el mismo paso y aparece en la ruta del piloto.
- Un usuario de departamento que envía `piloto_id` por la API no logra asignar la tarea.
- El encargado cambia el orden y escribe una recomendación; el piloto ve ambos y aun así puede cerrar primero la tercera tarea.
- Un asistente de una sede no puede solicitar ni ver tareas de otra.
- Un gerente con dos sedes ve tareas, rutas, movimientos y reportes de ambas, y de ninguna otra.
- Un gerente con todas las sedes ve una sede nueva sin que nadie edite su usuario.
- Un gerente no logra crear solicitudes, asignar, registrar resultados ni cambiar vehículos, tampoco llamando directo a la API.
- Con una persona a cargo, los movimientos muestran ambos nombres; al día siguiente de la fecha final, solo el del encargado.
- Una sede sin Cobros no ofrece ese departamento al solicitar, y la API rechaza una solicitud de Cobros en ella.
- No se puede quitar un departamento de una sede si tiene usuarios activos ahí.
- Un piloto sin acceso habilitado no puede entrar al módulo; al habilitarlo ve solo su ruta.
- El encargado registra salida y regreso de un piloto sin cuenta; aparecen en la lista, en movimientos y en el reporte.
- Un piloto con acceso marca salida y regreso con una tarea sin resultado; la tarea vuelve a «Asignada» y el encargado la cierra.
- No se aceptan dos salidas abiertas del mismo piloto ni un regreso anterior a la salida.
- Quien creó una tarea no completada la reasigna a otro piloto y otra fecha; un colega del mismo departamento no puede, tampoco por la API.
- Dos personas reasignan la misma tarea a la vez: solo se crea una.
- Desde una entrega completada se crea una devolución con los datos del cliente y la referencia a la entrega.
- La suma de tareas por sede es igual a la suma por piloto.
- Dos encargados cambian el piloto de la misma tarea a la vez y el segundo recibe aviso de conflicto.

## 8. Integración al portal (Node.js, HTML y Azure)

Esta sección está escrita para el equipo y para el Claude con el que desarrollan el portal. **Lo que sigue es una propuesta: prevalecen las convenciones que ya tenga el código del portal.**

### 8.1 Revisar antes de programar

| Qué revisar en el portal | Por qué importa |
|---|---|
| Framework de servidor (Express, Fastify, Azure Functions u otro) y si usa `import` o `require` | Define cómo se registran las rutas |
| Base de datos en Azure (Azure SQL, PostgreSQL, MySQL o Cosmos DB) y librería de acceso | El SQL de la sección 3 es para bases relacionales; con Cosmos DB hay que rediseñar el modelo |
| Inicio de sesión (Microsoft Entra ID u otro) y cómo se obtiene el usuario en cada petición | El módulo no crea su propio inicio de sesión |
| Cómo se crean cuentas y se asignan funciones a los usuarios | Los pilotos recibirán cuenta en la segunda etapa; gerentes y encargados la necesitan desde el inicio |
| Cómo se organizan los módulos, menús, estilos y migraciones existentes | Para que el módulo se vea y funcione como el resto |
| Entornos de prueba y producción, y cómo se publica | Para no probar sobre datos reales |

### 8.2 Estructura sugerida

```text
modulos/pilotos/
  rutas.js          rutas HTTP de la sección 4
  permisos.js       sedes y funciones del usuario (sección 2)
  reglas.js         estados, vehículos, licencias, contrataciones y orden (sección 1)
  datos.js          consultas a la base de datos
  reportes.js       cálculos de la sección 5
  migraciones/      tablas de la sección 3
  publico/          HTML, CSS y JS de las pantallas
  pruebas/          casos de la sección 7
```

### 8.3 Del prototipo al módulo

- Reutilizar: pantallas, textos, hoja de ruta, reglas y cálculos.
- Reemplazar: `localStorage` por llamadas a la API, y los datos de ejemplo por los reales.
- Eliminar: el selector «Ver como» (el usuario sale de la sesión), «Restablecer ejemplo» y las funciones `seed` y `mig*`.
- Conservar la función `e()` para escapar texto, o usar `textContent`, en todo dato que escriba una persona.

### 8.4 Seguridad

- Validar función y sedes del usuario **en el servidor y en cada ruta**; nunca confiar en la sede que envía el navegador.
- Usar consultas con parámetros, nunca SQL armado con texto.
- Guardar conexiones y secretos en la configuración de la aplicación o en Azure Key Vault, no en el código.
- Cambios de estado, asignación de vehículo y orden de ruta: en transacción y con control de `version`.
- Guardar fechas y horas con criterio único. Los cinco países usan UTC-6 sin horario de verano, pero los servidores de Azure trabajan en UTC: calcular «hoy» con la zona horaria `America/Guatemala`.

### 8.5 Etapas

1. Tablas, catálogos, sedes, usuarios y permisos, con sus pruebas. Incluye gerentes y registro de movimientos desde el inicio.
2. Pilotos, licencias, vehículos y pilotos externos.
3. Solicitudes, asignación, orden sugerido y vehículo por ruta.
4. Hoja de ruta, salida, regreso, resultados y reasignación, operados por encargado y usuarios.
5. Reportes, movimientos y exportación.
6. Prueba con una sola sede **sin cuentas de piloto**, corrección y apertura al resto.
7. Cuando el negocio lo apruebe: pantalla «Mi ruta» y acceso de los pilotos, uno por uno.

### 8.6 Instrucción inicial para Claude

```text
Vamos a agregar al portal el módulo «Pilotos y envíos».
Lee completos modulo-pilotos-especificacion.md y prototipo-pilotos.html.
Después revisa el código del portal y responde los puntos de la sección 8.1
citando los archivos donde lo encontraste. No escribas código todavía.
Propón cómo adaptar la sección 8.2 a las convenciones del portal, indica
conflictos con tablas o rutas existentes y espera mi aprobación.
Luego trabaja una etapa de la sección 8.5 a la vez, con pruebas, en una rama
aparte y sin tocar la base de datos de producción.
```

## 9. Pantallas

El prototipo imita el portal a partir de capturas. **En la integración, usar los componentes, colores, tipografías e iconos del propio portal**, no los del prototipo. El módulo debe aparecer como una tarjeta más en «Tus herramientas».

| Menú | Quién | Contenido |
|---|---|---|
| Por revisar | Encargado, administrador; gerente en consulta | Tabla de solicitudes nuevas; asignar, devolver o aceptar las sugerencias |
| Asignadas a pilotos | Encargado, administrador; gerente en consulta | Lista de pilotos del día. Cada fila muestra avance, vehículo y acciones, y se despliega para ver sus tareas en orden |
| Solicitudes | Todos menos pilotos; gerente en consulta | Tabla con búsqueda y filtros |
| Reportes | Todos menos pilotos | Sección 5 |
| Movimientos | Encargado, gerente, administrador | Quién hizo qué, cuándo y en qué sede; filtros por fecha, función y texto |
| Administración | Encargado, administrador | Catálogos según permisos |
| Pilotos y vehículos | Gerente | Consulta de pilotos, externos y vehículos |
| Mi ruta | Piloto con acceso (segunda etapa) | Sus tareas, inicio de ruta y regreso, para celular |

### Tarjetas que filtran

Cada tarjeta muestra una cantidad y, al presionarla, aplica su filtro. Al presionarla otra vez, lo quita.

| Pantalla | Tarjeta | Criterio |
|---|---|---|
| Asignación | Por revisar | Estado `sol` en la sede |
| Asignación | Asignadas | Tareas con piloto en la fecha elegida |
| Asignación | Sin vehículo definido | Rutas de la fecha elegida con tareas abiertas y sin vehículo. Cuenta rutas, no tareas |
| Asignación | Sin resultado | Estados `asi` y `rut` con fecha anterior a hoy |
| Asignación | No completadas sin reasignar | Estado `no`, últimos 7 días, sin reasignación vigente |
| Solicitudes | Por revisar, Devueltas, Asignadas, En ruta | Por estado |
| Solicitudes | No completadas | Las de los últimos 7 días que **ese usuario puede reasignar** |
| Solicitudes | Sin resultado | Igual que en Asignación |
| Movimientos | Encargados, Usuarios, Pilotos, Gerentes, Administradores | Función de quien hizo el movimiento |

El gerente ve en «No completadas» todas las de sus sedes, sin el botón de reasignar.

### Pasos del estado

1 Solicitada, 2 Asignada, 3 En ruta, 4 Resultado. Verde: paso cumplido. Azul: paso pendiente actual. Rojo: devuelta, no completada o con atraso, con los días de atraso en texto.
