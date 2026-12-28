// src/modules/admin/repositories/accesoRepository.js
const db = require('../../../config/database');

class AccesoRepository {
  async listarIds(usuarioId) {
    const filas = await db.query('SELECT permiso_id FROM usuario_permisos WHERE usuario_id = ?', [usuarioId], 'usuario_permiso:list');
    return filas.map(f => f.permiso_id);
  }

  // Deja exactamente `permisoIds`, conservando quién y cuándo otorgó los que ya estaban.
  async reemplazar(usuarioId, permisoIds, otorgadoPor) {
    return db.transaccion(async (tx) => {
      if (!permisoIds.length) {
        await tx.query('DELETE FROM usuario_permisos WHERE usuario_id = ?', [usuarioId], 'usuario_permiso:delete_todos');
        return;
      }
      await tx.query('DELETE FROM usuario_permisos WHERE usuario_id = ? AND permiso_id NOT IN (?)', [usuarioId, permisoIds], 'usuario_permiso:quitar');
      const placeholders = permisoIds.map(() => '(?, ?, ?)').join(', ');
      const params = permisoIds.flatMap(id => [usuarioId, id, otorgadoPor]);
      await tx.query(`INSERT IGNORE INTO usuario_permisos (usuario_id, permiso_id, otorgado_por) VALUES ${placeholders}`, params, 'usuario_permiso:insertar');
    });
  }
}

module.exports = new AccesoRepository();
