// src/modules/admin/repositories/permisoSupervisarSql.js
// Condición SQL compartida: "el rol tiene vales.supervisar" (la fuente de verdad de quién supervisa).
const { tienePermisoSql } = require('../../../core/permissions/permisosUsuarioSql');

const CON_PERMISO_SUPERVISAR = (rolColumna) =>
  `EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id WHERE rp.rol_id = ${rolColumna} AND p.codigo = 'vales.supervisar')`;

// La misma pregunta para una persona: cuenta también sus accesos adicionales.
const CON_PERMISO_SUPERVISAR_USUARIO = (u) => tienePermisoSql(u, 'vales.supervisar');

module.exports = { CON_PERMISO_SUPERVISAR, CON_PERMISO_SUPERVISAR_USUARIO };
