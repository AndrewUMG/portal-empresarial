// src/core/permissions/permisosUsuarioSql.js
// Un permiso le llega a una persona por su rol o como acceso adicional propio; toda consulta «quién puede» pasa por aquí.

// Condición: el usuario `u` (alias de `usuarios`) tiene el permiso de id `permisoId` (columna SQL).
const concedido = (u, permisoId) =>
  `(EXISTS (SELECT 1 FROM rol_permisos rpc WHERE rpc.rol_id = ${u}.rol_id AND rpc.permiso_id = ${permisoId})
    OR EXISTS (SELECT 1 FROM usuario_permisos upc WHERE upc.usuario_id = ${u}.id AND upc.permiso_id = ${permisoId}))`;

// Igual, por código de permiso. `codigo` es una constante del código, nunca un dato del navegador.
const tienePermisoSql = (u, codigo) =>
  `EXISTS (SELECT 1 FROM permisos pc WHERE pc.codigo = '${codigo}' AND ${concedido(u, 'pc.id')})`;

module.exports = { concedido, tienePermisoSql };
