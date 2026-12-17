-- Tickets IT: la prioridad de una falla se calcula sola, con la importancia de la categoría y si el área es crítica.
-- Se guarda además la prioridad inicial para saber cuántas corrige IT. Es idempotente: los valores de arranque solo
-- se ponen al crear cada columna, así que repetirlo no pisa lo que se cambie en Configuración.
--
-- Para deshacer (se pierden las marcas; la prioridad de cada ticket queda como está):
--   ALTER TABLE `ticket_categorias` DROP COLUMN `importancia`;
--   ALTER TABLE `ticket_areas` DROP COLUMN `critica`;
--   ALTER TABLE `tickets` DROP COLUMN `prioridad_inicial`;

SET NAMES utf8mb4;

SET @falta_importancia = (SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_categorias' AND COLUMN_NAME = 'importancia');
SET @sql = IF(@falta_importancia, 'ALTER TABLE `ticket_categorias` ADD COLUMN `importancia` VARCHAR(10) NOT NULL DEFAULT ''normal''', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `ticket_categorias` SET `importancia` = 'critica' WHERE @falta_importancia AND `nombre` IN ('Internet y red', 'Programas y sistemas');
UPDATE `ticket_categorias` SET `importancia` = 'menor' WHERE @falta_importancia AND `nombre` IN ('Teléfono', 'Cámaras y accesos', 'Otro');

SET @falta_critica = (SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_areas' AND COLUMN_NAME = 'critica');
SET @sql = IF(@falta_critica, 'ALTER TABLE `ticket_areas` ADD COLUMN `critica` TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `ticket_areas` SET `critica` = 1 WHERE @falta_critica AND `nombre` IN ('Ventas', 'Producción', 'Sala de ventas');

SET @falta_prioridad_inicial = (SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tickets' AND COLUMN_NAME = 'prioridad_inicial');
SET @sql = IF(@falta_prioridad_inicial, 'ALTER TABLE `tickets` ADD COLUMN `prioridad_inicial` VARCHAR(10) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
