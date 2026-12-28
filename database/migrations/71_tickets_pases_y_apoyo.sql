-- Tickets IT: pasar un ticket a un compañero (con aceptación) y sumar compañeros de apoyo.
-- Es idempotente: repetirlo no cambia nada.
--
-- Para deshacer (borra las solicitudes y los apoyos registrados):
--   DROP TABLE IF EXISTS `ticket_apoyos`, `ticket_pases`;

SET NAMES utf8mb4;

-- Una solicitud de pase: el ticket sigue con `de_usuario_id` hasta que `para_usuario_id` la acepte.
CREATE TABLE IF NOT EXISTS `ticket_pases` (
  `id`              INT AUTO_INCREMENT PRIMARY KEY,
  `ticket_id`       INT NOT NULL,
  `de_usuario_id`   INT NOT NULL,
  `para_usuario_id` INT NOT NULL,
  `motivo`          VARCHAR(500) NOT NULL,
  `estado`          ENUM('pendiente','aceptado','rechazado','retirado','vencido','anulado') NOT NULL DEFAULT 'pendiente',
  `respuesta`       VARCHAR(500) DEFAULT NULL,
  `vence_en`        DATETIME NOT NULL,
  `creado_en`       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resuelto_en`     DATETIME DEFAULT NULL,
  KEY `idx_ticket_pases_ticket` (`ticket_id`, `estado`),
  KEY `idx_ticket_pases_para` (`para_usuario_id`, `estado`),
  FOREIGN KEY (`ticket_id`)       REFERENCES `tickets` (`id`)  ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`de_usuario_id`)   REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`para_usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- `hasta` NULL = sigue apoyando. Las filas cerradas son historial.
CREATE TABLE IF NOT EXISTS `ticket_apoyos` (
  `id`            INT AUTO_INCREMENT PRIMARY KEY,
  `ticket_id`     INT NOT NULL,
  `usuario_id`    INT NOT NULL,
  `agregado_por`  INT DEFAULT NULL,
  `desde`         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `hasta`         DATETIME DEFAULT NULL,
  `motivo_salida` VARCHAR(500) DEFAULT NULL,
  KEY `idx_ticket_apoyos_ticket` (`ticket_id`, `hasta`),
  KEY `idx_ticket_apoyos_usuario` (`usuario_id`, `hasta`),
  FOREIGN KEY (`ticket_id`)    REFERENCES `tickets` (`id`)  ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`usuario_id`)   REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (`agregado_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
