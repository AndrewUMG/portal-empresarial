-- 81_pilotos_acceso_piloto.sql
-- Pilotos y Envíos, segunda etapa: el rol «Piloto» (creado por Viáticos) puede abrir el módulo.
-- Lo que ve y hace cada cuenta lo decide `pil_pilotos.acceso_portal`, que habilita el administrador piloto por piloto;
-- sin esa marca la cuenta entra al módulo pero no tiene función (el servidor responde 403).
-- Idempotente: no repite la concesión.
-- Reversa:
--   DELETE rp FROM `rol_permisos` rp JOIN `roles` r ON r.`id` = rp.`rol_id` JOIN `permisos` p ON p.`id` = rp.`permiso_id`
--   WHERE r.`nombre` = 'Piloto' AND p.`codigo` = 'pilotos.ver';

SET NAMES utf8mb4;

INSERT INTO `rol_permisos` (`rol_id`, `permiso_id`)
SELECT r.`id`, p.`id`
FROM `roles` r
JOIN `permisos` p ON p.`codigo` = 'pilotos.ver'
WHERE r.`nombre` = 'Piloto'
  AND NOT EXISTS (SELECT 1 FROM `rol_permisos` x WHERE x.`rol_id` = r.`id` AND x.`permiso_id` = p.`id`);
