-- Tickets IT: conservación de archivos. Anota cuándo se eliminó del Storage cada archivo; la fila se conserva.
-- Es idempotente: repetirlo no cambia nada.
--
-- Para deshacer (se pierde la fecha de eliminación; los archivos borrados no vuelven):
--   ALTER TABLE `ticket_archivos` DROP COLUMN `purgado_en`;

SET NAMES utf8mb4;

SET @sql = (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE `ticket_archivos` ADD COLUMN `purgado_en` DATETIME DEFAULT NULL',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_archivos' AND COLUMN_NAME = 'purgado_en');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
