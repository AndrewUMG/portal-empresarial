-- Tickets IT: la prioridad de una falla sale de hechos (qué se detiene y si hay otra forma de trabajar). Se guarda
-- además la prioridad inicial para saber cuántas corrige IT. Es idempotente: repetirlo no cambia nada.
--
-- Para deshacer (se pierden esas respuestas; la prioridad de cada ticket queda como está):
--   ALTER TABLE `tickets` DROP COLUMN `detiene`, DROP COLUMN `hay_alternativa`, DROP COLUMN `prioridad_inicial`;

SET NAMES utf8mb4;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN `detiene` VARCHAR(20) DEFAULT NULL',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'detiene');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN `hay_alternativa` TINYINT(1) DEFAULT NULL',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'hay_alternativa');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `tickets` ADD COLUMN `prioridad_inicial` VARCHAR(10) DEFAULT NULL',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'prioridad_inicial');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
