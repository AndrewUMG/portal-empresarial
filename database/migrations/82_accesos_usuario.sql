-- accesos_usuario.sql
-- Accesos adicionales: permisos que se suman a una persona en particular, además de los de su rol.
-- Los otorga quien administra roles, desde Administración Central → Usuarios. Solo suman; nunca quitan.
-- Idempotente: solo crea la tabla si no existe.
-- Reversa: DROP TABLE IF EXISTS `usuario_permisos`;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `usuario_permisos` (
  `usuario_id`   INT NOT NULL,
  `permiso_id`   INT NOT NULL,
  `otorgado_por` INT DEFAULT NULL,
  `otorgado_en`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`usuario_id`, `permiso_id`),
  FOREIGN KEY (`usuario_id`)   REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`permiso_id`)   REFERENCES `permisos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`otorgado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
