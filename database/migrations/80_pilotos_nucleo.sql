-- pilotos_nucleo.sql
-- Script de migración para una base YA EN PRODUCCIÓN (no forma parte de schema.sql ni seed.sql).
--
-- Qué agrega (módulo «Pilotos y Envíos»):
--   1. Configuración editable desde el módulo: sedes, departamentos solicitantes (y cuáles usa cada sede), zonas,
--      puntos de recolección, tipos de tarea, motivos, tipos de vehículo y las licencias que acepta cada uno por país.
--   2. Personas: función de cada usuario dentro del módulo, sus sedes, pilotos (internos y externos), contrataciones
--      por día, licencias y vehículos (de la empresa o propios).
--   3. Operación: rutas por piloto y día, salidas y regresos, tareas, su historial y los movimientos de configuración.
--   4. Permisos `pilotos.*` (solo para Administrador; el resto se asigna en Administración → Roles).
--   5. Semillas editables: solo se cargan si la lista está vacía, así que lo que el administrador edite no se pisa.
--
-- El país se identifica por `paises.codigo` (GT, HN…); la moneda sale de `paises`. Los estados se guardan con palabras
-- completas. La función «administrador» no se guarda: se deduce del permiso `pilotos.administrar`.
--
-- Cómo se aplica (es idempotente: repetirlo no cambia nada ni duplica filas):
--   Automáticamente al iniciar el servidor en staging y producción; en desarrollo: npm run migrate.
--
-- Reversa (solo si hace falta deshacerlo; borra los datos cargados):
--   DELETE rp FROM `rol_permisos` rp JOIN `permisos` p ON p.`id` = rp.`permiso_id` WHERE p.`modulo` = 'pilotos';
--   DELETE FROM `permisos` WHERE `modulo` = 'pilotos';
--   DROP TABLE IF EXISTS `pil_historial`, `pil_tareas`, `pil_movimientos`, `pil_salidas`, `pil_rutas`, `pil_vehiculos`,
--     `pil_tipo_vehiculo_licencia`, `pil_tipos_vehiculo`, `pil_licencias`, `pil_contrataciones`, `pil_pilotos`,
--     `pil_usuario_sede`, `pil_usuarios`, `pil_tipos`, `pil_motivos_devolucion`, `pil_puntos_recoleccion`, `pil_motivos`,
--     `pil_zonas`, `pil_sede_departamento`, `pil_departamentos`, `pil_sedes`;

SET NAMES utf8mb4;

-- 1. Configuración

CREATE TABLE IF NOT EXISTS `pil_sedes` (
  `id`     INT AUTO_INCREMENT PRIMARY KEY,
  `nombre` VARCHAR(80) NOT NULL,
  `pais`   VARCHAR(2)  NOT NULL,
  `activo` TINYINT(1)  NOT NULL DEFAULT 1,
  UNIQUE KEY `uq_pil_sede` (`pais`, `nombre`),
  FOREIGN KEY (`pais`) REFERENCES `paises` (`codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Áreas de la empresa que piden tareas (Compras, Cobros…); no tienen relación con la tabla geográfica `departamentos`.
CREATE TABLE IF NOT EXISTS `pil_departamentos` (
  `id`     INT AUTO_INCREMENT PRIMARY KEY,
  `nombre` VARCHAR(80) NOT NULL UNIQUE,
  `activo` TINYINT(1)  NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_sede_departamento` (
  `sede_id`         INT NOT NULL,
  `departamento_id` INT NOT NULL,
  PRIMARY KEY (`sede_id`, `departamento_id`),
  FOREIGN KEY (`sede_id`)         REFERENCES `pil_sedes` (`id`)         ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`departamento_id`) REFERENCES `pil_departamentos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_zonas` (
  `id`     INT AUTO_INCREMENT PRIMARY KEY,
  `nombre` VARCHAR(80) NOT NULL,
  `pais`   VARCHAR(2)  NOT NULL,
  `activo` TINYINT(1)  NOT NULL DEFAULT 1,
  UNIQUE KEY `uq_pil_zona` (`pais`, `nombre`),
  FOREIGN KEY (`pais`) REFERENCES `paises` (`codigo`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Motivos de una tarea no completada.
CREATE TABLE IF NOT EXISTS `pil_motivos` (
  `id`     INT AUTO_INCREMENT PRIMARY KEY,
  `nombre` VARCHAR(80) NOT NULL UNIQUE,
  `activo` TINYINT(1)  NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_motivos_devolucion` (
  `id`     INT AUTO_INCREMENT PRIMARY KEY,
  `nombre` VARCHAR(80) NOT NULL UNIQUE,
  `activo` TINYINT(1)  NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_puntos_recoleccion` (
  `id`        INT AUTO_INCREMENT PRIMARY KEY,
  `nombre`    VARCHAR(80)  NOT NULL,
  `pais`      VARCHAR(2)   NOT NULL,
  `zona_id`   INT          NOT NULL,
  `direccion` VARCHAR(200) NOT NULL,
  `activo`    TINYINT(1)   NOT NULL DEFAULT 1,
  UNIQUE KEY `uq_pil_punto` (`pais`, `nombre`),
  FOREIGN KEY (`pais`)    REFERENCES `paises` (`codigo`)  ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`zona_id`) REFERENCES `pil_zonas` (`id`)   ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Las casillas dicen qué campos pide la solicitud: monto (cobro, depósito, compra), origen (traslado),
-- punto de recolección y si es una recolección de devolución.
CREATE TABLE IF NOT EXISTS `pil_tipos` (
  `id`            INT AUTO_INCREMENT PRIMARY KEY,
  `nombre`        VARCHAR(80) NOT NULL UNIQUE,
  `usa_monto`     TINYINT(1)  NOT NULL DEFAULT 0,
  `usa_origen`    TINYINT(1)  NOT NULL DEFAULT 0,
  `usa_punto`     TINYINT(1)  NOT NULL DEFAULT 0,
  `es_devolucion` TINYINT(1)  NOT NULL DEFAULT 0,
  `activo`        TINYINT(1)  NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Personas

-- Función de cada usuario del portal dentro del módulo. El administrador no se lista aquí.
-- `departamento_id` es obligatorio si la función es «departamento»; `todas_sedes` solo aplica a gerentes.
CREATE TABLE IF NOT EXISTS `pil_usuarios` (
  `usuario_id`      INT NOT NULL PRIMARY KEY,
  `funcion`         ENUM('encargado','departamento','gerente') NOT NULL,
  `departamento_id` INT DEFAULT NULL,
  `todas_sedes`     TINYINT(1) NOT NULL DEFAULT 0,
  `puesto`          VARCHAR(60) DEFAULT NULL,
  `activo`          TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (`usuario_id`)      REFERENCES `usuarios` (`id`)          ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`departamento_id`) REFERENCES `pil_departamentos` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_usuario_sede` (
  `usuario_id` INT NOT NULL,
  `sede_id`    INT NOT NULL,
  PRIMARY KEY (`usuario_id`, `sede_id`),
  FOREIGN KEY (`usuario_id`) REFERENCES `pil_usuarios` (`usuario_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`sede_id`)    REFERENCES `pil_sedes` (`id`)            ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- `usuario_id` queda vacío mientras el piloto no tenga cuenta; `acceso_portal` solo lo enciende el administrador
-- y exige una cuenta ligada.
CREATE TABLE IF NOT EXISTS `pil_pilotos` (
  `id`            INT AUTO_INCREMENT PRIMARY KEY,
  `usuario_id`    INT DEFAULT NULL,
  `acceso_portal` TINYINT(1) NOT NULL DEFAULT 0,
  `sede_id`       INT NOT NULL,
  `nombre`        VARCHAR(120) NOT NULL,
  `externo`       TINYINT(1) NOT NULL DEFAULT 0,
  `telefono`      VARCHAR(30) DEFAULT NULL,
  `activo`        TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY `uq_pil_piloto_usuario` (`usuario_id`),
  INDEX `idx_pil_pilotos_sede` (`sede_id`, `activo`),
  FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)  ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`sede_id`)    REFERENCES `pil_sedes` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Días en que está contratado cada piloto externo (una fila por día).
CREATE TABLE IF NOT EXISTS `pil_contrataciones` (
  `piloto_id`      INT NOT NULL,
  `fecha`          DATE NOT NULL,
  `contratado_por` INT NOT NULL,
  `contratado_en`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`piloto_id`, `fecha`),
  FOREIGN KEY (`piloto_id`)      REFERENCES `pil_pilotos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`contratado_por`) REFERENCES `usuarios` (`id`)    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_licencias` (
  `id`        INT AUTO_INCREMENT PRIMARY KEY,
  `piloto_id` INT NOT NULL,
  `tipo`      VARCHAR(20) NOT NULL,
  `numero`    VARCHAR(30) NOT NULL,
  `vence`     DATE NOT NULL,
  UNIQUE KEY `uq_pil_licencia` (`piloto_id`, `tipo`, `numero`),
  FOREIGN KEY (`piloto_id`) REFERENCES `pil_pilotos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_tipos_vehiculo` (
  `id`     INT AUTO_INCREMENT PRIMARY KEY,
  `nombre` VARCHAR(60) NOT NULL UNIQUE,
  `activo` TINYINT(1)  NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Un país sin filas para un tipo de vehículo solo exige licencia vigente.
CREATE TABLE IF NOT EXISTS `pil_tipo_vehiculo_licencia` (
  `tipo_vehiculo_id` INT NOT NULL,
  `pais`             VARCHAR(2)  NOT NULL,
  `tipo_licencia`    VARCHAR(20) NOT NULL,
  PRIMARY KEY (`tipo_vehiculo_id`, `pais`, `tipo_licencia`),
  FOREIGN KEY (`tipo_vehiculo_id`) REFERENCES `pil_tipos_vehiculo` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`pais`)             REFERENCES `paises` (`codigo`)         ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Vehículo de la empresa (`sede_id`) o propio de un piloto (`propietario_piloto_id`), nunca ambos.
-- Sus claves no usan ON UPDATE CASCADE porque MySQL no lo permite en columnas de un CHECK.
-- La placa única entre activos y que un vehículo no tenga dos rutas el mismo día se validan en el servicio.
CREATE TABLE IF NOT EXISTS `pil_vehiculos` (
  `id`                    INT AUTO_INCREMENT PRIMARY KEY,
  `nombre`                VARCHAR(60) DEFAULT NULL,
  `tipo_vehiculo_id`      INT NOT NULL,
  `placa`                 VARCHAR(15) NOT NULL,
  `sede_id`               INT DEFAULT NULL,
  `propietario_piloto_id` INT DEFAULT NULL,
  `en_taller`             TINYINT(1) NOT NULL DEFAULT 0,
  `activo`                TINYINT(1) NOT NULL DEFAULT 1,
  INDEX `idx_pil_vehiculos_placa` (`placa`),
  FOREIGN KEY (`tipo_vehiculo_id`)      REFERENCES `pil_tipos_vehiculo` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`sede_id`)               REFERENCES `pil_sedes` (`id`)          ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (`propietario_piloto_id`) REFERENCES `pil_pilotos` (`id`)        ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK ((`sede_id` IS NULL AND `propietario_piloto_id` IS NOT NULL) OR (`sede_id` IS NOT NULL AND `propietario_piloto_id` IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Operación

-- Vehículo que usa cada piloto cada día.
CREATE TABLE IF NOT EXISTS `pil_rutas` (
  `piloto_id`      INT NOT NULL,
  `fecha`          DATE NOT NULL,
  `vehiculo_id`    INT DEFAULT NULL,
  `recomendacion`  VARCHAR(300) DEFAULT NULL,
  `asignado_por`   INT DEFAULT NULL,
  `asignado_en`    DATETIME DEFAULT NULL,
  PRIMARY KEY (`piloto_id`, `fecha`),
  INDEX `idx_pil_ruta_vehiculo` (`vehiculo_id`, `fecha`),
  FOREIGN KEY (`piloto_id`)   REFERENCES `pil_pilotos` (`id`)   ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`vehiculo_id`) REFERENCES `pil_vehiculos` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Puede haber varias salidas por piloto y día; solo una abierta a la vez (lo valida el servicio).
CREATE TABLE IF NOT EXISTS `pil_salidas` (
  `id`           INT AUTO_INCREMENT PRIMARY KEY,
  `piloto_id`    INT NOT NULL,
  `fecha`        DATE NOT NULL,
  `hora_salida`  DATETIME DEFAULT NULL,
  `salida_por`   INT DEFAULT NULL,
  `hora_regreso` DATETIME DEFAULT NULL,
  `regreso_por`  INT DEFAULT NULL,
  INDEX `idx_pil_salidas` (`piloto_id`, `fecha`),
  FOREIGN KEY (`piloto_id`) REFERENCES `pil_pilotos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cambios que no pertenecen a una tarea. `sede_id` vacío = general, solo lo ve el administrador.
CREATE TABLE IF NOT EXISTS `pil_movimientos` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `fecha`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `usuario_id` INT NOT NULL,
  `sede_id`    INT DEFAULT NULL,
  `entidad`    VARCHAR(30)  NOT NULL,
  `entidad_id` INT DEFAULT NULL,
  `accion`     VARCHAR(400) NOT NULL,
  INDEX `idx_pil_mov` (`sede_id`, `fecha`),
  FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)  ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`sede_id`)    REFERENCES `pil_sedes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- `departamento_id` vacío = la pidió un encargado. En «recoger producto» `lugar`, `zona_id` y `direccion` se copian
-- del punto para que un cambio posterior no altere el historial. `vehiculo_id` se copia de la ruta al cerrar.
-- Una sola reasignación vigente por `tarea_origen_id` y la zona del mismo país que la sede se validan en el servicio.
-- `version` evita que dos personas se pisen: se guarda solo si coincide.
CREATE TABLE IF NOT EXISTS `pil_tareas` (
  `id`                    INT AUTO_INCREMENT PRIMARY KEY,
  `tipo_id`               INT NOT NULL,
  `sede_id`               INT NOT NULL,
  `departamento_id`       INT DEFAULT NULL,
  `zona_id`               INT NOT NULL,
  `fecha`                 DATE NOT NULL,
  `hora_limite`           TIME DEFAULT NULL,
  `urgente`               TINYINT(1) NOT NULL DEFAULT 0,
  `punto_id`              INT DEFAULT NULL,
  `entregar_en`           VARCHAR(120) DEFAULT NULL,
  `numero_orden`          VARCHAR(40) DEFAULT NULL,
  `origen`                VARCHAR(120) DEFAULT NULL,
  `lugar`                 VARCHAR(120) NOT NULL,
  `direccion`             VARCHAR(200) NOT NULL,
  `contacto`              VARCHAR(80) DEFAULT NULL,
  `telefono`              VARCHAR(30) DEFAULT NULL,
  `instrucciones`         VARCHAR(600) DEFAULT NULL,
  `monto`                 DECIMAL(12,2) DEFAULT NULL,
  `piloto_sugerido_id`    INT DEFAULT NULL,
  `piloto_id`             INT DEFAULT NULL,
  `orden`                 INT NOT NULL DEFAULT 0,
  `estado`                ENUM('por_revisar','devuelta','asignada','en_ruta','completada','no_completada','cancelada') NOT NULL DEFAULT 'por_revisar',
  `intento`               INT NOT NULL DEFAULT 1,
  `tarea_origen_id`       INT DEFAULT NULL,
  `motivo_devolucion_id`  INT DEFAULT NULL,
  `entrega_original_id`   INT DEFAULT NULL,
  `vehiculo_id`           INT DEFAULT NULL,
  `res_fecha`             DATETIME DEFAULT NULL,
  `res_usuario_id`        INT DEFAULT NULL,
  `res_recibe`            VARCHAR(80) DEFAULT NULL,
  `res_monto`             DECIMAL(12,2) DEFAULT NULL,
  `res_motivo_id`         INT DEFAULT NULL,
  `res_nota`              VARCHAR(400) DEFAULT NULL,
  `creado_por`            INT NOT NULL,
  `creado_en`             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `version`               INT NOT NULL DEFAULT 1,
  INDEX `idx_pil_tareas_ruta`   (`piloto_id`, `fecha`, `orden`),
  INDEX `idx_pil_tareas_estado` (`sede_id`, `estado`, `fecha`),
  INDEX `idx_pil_tareas_depto`  (`departamento_id`, `fecha`),
  INDEX `idx_pil_tareas_origen` (`tarea_origen_id`),
  FOREIGN KEY (`tipo_id`)              REFERENCES `pil_tipos` (`id`)              ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`sede_id`)              REFERENCES `pil_sedes` (`id`)              ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`departamento_id`)      REFERENCES `pil_departamentos` (`id`)      ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`zona_id`)              REFERENCES `pil_zonas` (`id`)              ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (`punto_id`)             REFERENCES `pil_puntos_recoleccion` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`piloto_sugerido_id`)   REFERENCES `pil_pilotos` (`id`)            ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`piloto_id`)            REFERENCES `pil_pilotos` (`id`)            ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`tarea_origen_id`)      REFERENCES `pil_tareas` (`id`)             ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`motivo_devolucion_id`) REFERENCES `pil_motivos_devolucion` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`entrega_original_id`)  REFERENCES `pil_tareas` (`id`)             ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`vehiculo_id`)          REFERENCES `pil_vehiculos` (`id`)          ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`res_motivo_id`)        REFERENCES `pil_motivos` (`id`)            ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (`creado_por`)           REFERENCES `usuarios` (`id`)               ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pil_historial` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `tarea_id`   INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `fecha`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `accion`     VARCHAR(400) NOT NULL,
  INDEX `idx_pil_historial_tarea` (`tarea_id`, `fecha`),
  FOREIGN KEY (`tarea_id`)   REFERENCES `pil_tareas` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)   ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Permisos

INSERT INTO `permisos` (`codigo`, `nombre`, `modulo`, `descripcion`)
SELECT n.`codigo`, n.`nombre`, 'pilotos', n.`descripcion`
FROM (
  SELECT 'pilotos.ver' AS `codigo`, 'Ver Pilotos y Envíos' AS `nombre`, 'Permite entrar al módulo; lo que hace cada persona depende de su función en el módulo' AS `descripcion`
  UNION ALL SELECT 'pilotos.administrar', 'Administrar Pilotos y Envíos', 'Permite configurar sedes, usuarios y listas, y ver todas las sedes'
) n
WHERE NOT EXISTS (SELECT 1 FROM `permisos` p WHERE p.`codigo` = n.`codigo`);

INSERT INTO `rol_permisos` (`rol_id`, `permiso_id`)
SELECT r.`id`, p.`id`
FROM `roles` r
JOIN `permisos` p ON p.`modulo` = 'pilotos'
WHERE r.`nombre` = 'Administrador'
  AND NOT EXISTS (SELECT 1 FROM `rol_permisos` x WHERE x.`rol_id` = r.`id` AND x.`permiso_id` = p.`id`);

-- 5. Semillas editables (solo si la lista está vacía)

INSERT INTO `pil_departamentos` (`nombre`)
SELECT n.`nombre`
FROM (
  SELECT 'Compras' AS `nombre`
  UNION ALL SELECT 'Despacho'
  UNION ALL SELECT 'Cobros'
  UNION ALL SELECT 'Administración'
) n
WHERE NOT EXISTS (SELECT 1 FROM `pil_departamentos` x);

INSERT INTO `pil_tipos` (`nombre`, `usa_monto`, `usa_origen`, `usa_punto`, `es_devolucion`)
SELECT n.`nombre`, n.`usa_monto`, n.`usa_origen`, n.`usa_punto`, n.`es_devolucion`
FROM (
  SELECT 'Entrega a cliente' AS `nombre`, 0 AS `usa_monto`, 0 AS `usa_origen`, 0 AS `usa_punto`, 0 AS `es_devolucion`
  UNION ALL SELECT 'Cobro a cliente', 1, 0, 0, 0
  UNION ALL SELECT 'Depósito en banco', 1, 0, 0, 0
  UNION ALL SELECT 'Compra o recolección', 1, 0, 0, 0
  UNION ALL SELECT 'Traslado entre tiendas', 0, 1, 0, 0
  UNION ALL SELECT 'Mensajería', 0, 0, 0, 0
  UNION ALL SELECT 'Recoger producto', 0, 0, 1, 0
  UNION ALL SELECT 'Recoger devolución', 0, 0, 0, 1
) n
WHERE NOT EXISTS (SELECT 1 FROM `pil_tipos` x);

INSERT INTO `pil_motivos` (`nombre`)
SELECT n.`nombre`
FROM (
  SELECT 'Cliente ausente' AS `nombre`
  UNION ALL SELECT 'Dirección incorrecta'
  UNION ALL SELECT 'Lugar cerrado'
  UNION ALL SELECT 'No tenían el pago listo'
  UNION ALL SELECT 'Mercadería incompleta'
  UNION ALL SELECT 'Falta de tiempo en ruta'
  UNION ALL SELECT 'Desperfecto del vehículo'
) n
WHERE NOT EXISTS (SELECT 1 FROM `pil_motivos` x);

INSERT INTO `pil_motivos_devolucion` (`nombre`)
SELECT n.`nombre`
FROM (
  SELECT 'Garantía' AS `nombre`
  UNION ALL SELECT 'Producto dañado'
  UNION ALL SELECT 'Producto equivocado'
  UNION ALL SELECT 'Cantidad incorrecta'
) n
WHERE NOT EXISTS (SELECT 1 FROM `pil_motivos_devolucion` x);

INSERT INTO `pil_tipos_vehiculo` (`nombre`)
SELECT n.`nombre`
FROM (
  SELECT 'Motocicleta' AS `nombre`
  UNION ALL SELECT 'Automóvil'
  UNION ALL SELECT 'Panel'
  UNION ALL SELECT 'Pickup'
  UNION ALL SELECT 'Camión'
) n
WHERE NOT EXISTS (SELECT 1 FROM `pil_tipos_vehiculo` x);

-- Licencias de Guatemala (las de los demás países las define el administrador).
INSERT INTO `pil_tipo_vehiculo_licencia` (`tipo_vehiculo_id`, `pais`, `tipo_licencia`)
SELECT v.`id`, 'GT', n.`licencia`
FROM (
  SELECT 'Motocicleta' AS `tipo`, 'M' AS `licencia`
  UNION ALL SELECT 'Automóvil', 'A' UNION ALL SELECT 'Automóvil', 'B' UNION ALL SELECT 'Automóvil', 'C'
  UNION ALL SELECT 'Panel', 'A' UNION ALL SELECT 'Panel', 'B' UNION ALL SELECT 'Panel', 'C'
  UNION ALL SELECT 'Pickup', 'A' UNION ALL SELECT 'Pickup', 'B' UNION ALL SELECT 'Pickup', 'C'
  UNION ALL SELECT 'Camión', 'A'
) n
JOIN `pil_tipos_vehiculo` v ON v.`nombre` = n.`tipo`
WHERE EXISTS (SELECT 1 FROM `paises` WHERE `codigo` = 'GT')
  AND NOT EXISTS (SELECT 1 FROM `pil_tipo_vehiculo_licencia` x);

-- Zonas: ciudad de Guatemala y municipios cercanos, y las ciudades principales de cada país; «Interior del país» en todos.
INSERT INTO `pil_zonas` (`nombre`, `pais`)
SELECT n.`nombre`, n.`pais`
FROM (
  SELECT 'Zona 1' AS `nombre`, 'GT' AS `pais` UNION ALL SELECT 'Zona 2', 'GT' UNION ALL SELECT 'Zona 3', 'GT'
  UNION ALL SELECT 'Zona 4', 'GT' UNION ALL SELECT 'Zona 5', 'GT' UNION ALL SELECT 'Zona 6', 'GT'
  UNION ALL SELECT 'Zona 7', 'GT' UNION ALL SELECT 'Zona 8', 'GT' UNION ALL SELECT 'Zona 9', 'GT'
  UNION ALL SELECT 'Zona 10', 'GT' UNION ALL SELECT 'Zona 11', 'GT' UNION ALL SELECT 'Zona 12', 'GT'
  UNION ALL SELECT 'Zona 13', 'GT' UNION ALL SELECT 'Zona 14', 'GT' UNION ALL SELECT 'Zona 15', 'GT'
  UNION ALL SELECT 'Zona 16', 'GT' UNION ALL SELECT 'Zona 17', 'GT' UNION ALL SELECT 'Zona 18', 'GT'
  UNION ALL SELECT 'Zona 19', 'GT' UNION ALL SELECT 'Zona 21', 'GT' UNION ALL SELECT 'Zona 24', 'GT'
  UNION ALL SELECT 'Zona 25', 'GT'
  UNION ALL SELECT 'Amatitlán', 'GT' UNION ALL SELECT 'Chinautla', 'GT' UNION ALL SELECT 'Chuarrancho', 'GT'
  UNION ALL SELECT 'Fraijanes', 'GT' UNION ALL SELECT 'Mixco', 'GT' UNION ALL SELECT 'Palencia', 'GT'
  UNION ALL SELECT 'San José del Golfo', 'GT' UNION ALL SELECT 'San José Pinula', 'GT'
  UNION ALL SELECT 'San Juan Sacatepéquez', 'GT' UNION ALL SELECT 'San Miguel Petapa', 'GT'
  UNION ALL SELECT 'San Pedro Ayampuc', 'GT' UNION ALL SELECT 'San Pedro Sacatepéquez', 'GT'
  UNION ALL SELECT 'San Raymundo', 'GT' UNION ALL SELECT 'Santa Catarina Pinula', 'GT'
  UNION ALL SELECT 'Villa Canales', 'GT' UNION ALL SELECT 'Villa Nueva', 'GT'
  UNION ALL SELECT 'Tegucigalpa', 'HN' UNION ALL SELECT 'Comayagüela', 'HN' UNION ALL SELECT 'San Pedro Sula', 'HN'
  UNION ALL SELECT 'Choloma', 'HN' UNION ALL SELECT 'Villanueva', 'HN' UNION ALL SELECT 'Comayagua', 'HN'
  UNION ALL SELECT 'El Progreso', 'HN' UNION ALL SELECT 'La Ceiba', 'HN'
  UNION ALL SELECT 'San Salvador', 'SV' UNION ALL SELECT 'Santa Tecla', 'SV' UNION ALL SELECT 'Soyapango', 'SV'
  UNION ALL SELECT 'Mejicanos', 'SV' UNION ALL SELECT 'Antiguo Cuscatlán', 'SV' UNION ALL SELECT 'Apopa', 'SV'
  UNION ALL SELECT 'Ilopango', 'SV' UNION ALL SELECT 'Santa Ana', 'SV' UNION ALL SELECT 'San Miguel', 'SV'
  UNION ALL SELECT 'Managua', 'NI' UNION ALL SELECT 'Ciudad Sandino', 'NI' UNION ALL SELECT 'Tipitapa', 'NI'
  UNION ALL SELECT 'Ticuantepe', 'NI' UNION ALL SELECT 'Masaya', 'NI' UNION ALL SELECT 'Granada', 'NI'
  UNION ALL SELECT 'León', 'NI'
  UNION ALL SELECT 'San José', 'CR' UNION ALL SELECT 'Escazú', 'CR' UNION ALL SELECT 'Desamparados', 'CR'
  UNION ALL SELECT 'Curridabat', 'CR' UNION ALL SELECT 'Goicoechea', 'CR' UNION ALL SELECT 'Tibás', 'CR'
  UNION ALL SELECT 'Alajuela', 'CR' UNION ALL SELECT 'Heredia', 'CR' UNION ALL SELECT 'Cartago', 'CR'
  UNION ALL SELECT 'Interior del país', 'GT' UNION ALL SELECT 'Interior del país', 'HN'
  UNION ALL SELECT 'Interior del país', 'SV' UNION ALL SELECT 'Interior del país', 'NI'
  UNION ALL SELECT 'Interior del país', 'CR'
) n
JOIN `paises` p ON p.`codigo` = n.`pais`
WHERE NOT EXISTS (SELECT 1 FROM `pil_zonas` x);
