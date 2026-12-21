// src/modules/pilotos/repositories/usuarioRepository.js
// Función de cada usuario del portal dentro del módulo y las sedes donde trabaja.
const db = require('../../../config/database');

class UsuarioRepository {
  async ficha(usuarioId) {
    const filas = await db.query(
      'SELECT usuario_id, funcion, departamento_id, todas_sedes, puesto, activo FROM pil_usuarios WHERE usuario_id = ?', [usuarioId], 'pilotos_usuarios:ficha');
    return filas[0] || null;
  }

  async sedesDe(usuarioId) {
    const filas = await db.query('SELECT sede_id FROM pil_usuario_sede WHERE usuario_id = ?', [usuarioId], 'pilotos_usuarios:sedes');
    return filas.map(f => f.sede_id);
  }

  async idsSedesActivas() {
    const filas = await db.query('SELECT id FROM pil_sedes WHERE activo = 1', [], 'pilotos_usuarios:sedes_activas');
    return filas.map(f => f.id);
  }

  // «acceso» dice si el rol de la persona incluye pilotos.ver; sin él no puede abrir el módulo.
  async listar() {
    const filas = await db.query(
      `SELECT pu.usuario_id, u.nombre, u.email, r.nombre AS rol, pu.funcion, pu.departamento_id, d.nombre AS departamento,
              pu.todas_sedes, pu.puesto, pu.activo, u.activo AS cuenta_activa,
              EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id
                      WHERE rp.rol_id = u.rol_id AND p.codigo = 'pilotos.ver') AS acceso
       FROM pil_usuarios pu JOIN usuarios u ON u.id = pu.usuario_id JOIN roles r ON r.id = u.rol_id
       LEFT JOIN pil_departamentos d ON d.id = pu.departamento_id
       ORDER BY u.nombre`, [], 'pilotos_usuarios:listar');
    const sedes = await db.query('SELECT usuario_id, sede_id FROM pil_usuario_sede', [], 'pilotos_usuarios:todas_sedes');
    return filas.map(f => ({
      ...f,
      sedes: sedes.filter(s => s.usuario_id === f.usuario_id).map(s => s.sede_id)
    }));
  }

  // Cuentas activas que aún no tienen función en el módulo; el administrador del módulo no se lista.
  candidatos(texto) {
    return db.query(
      `SELECT u.id, u.nombre, u.email, r.nombre AS rol
       FROM usuarios u JOIN roles r ON r.id = u.rol_id
       WHERE u.activo = 1 AND (u.nombre LIKE ? OR u.email LIKE ?)
         AND NOT EXISTS (SELECT 1 FROM pil_usuarios pu WHERE pu.usuario_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id
                         WHERE rp.rol_id = u.rol_id AND p.codigo = 'pilotos.administrar')
       ORDER BY u.nombre LIMIT 20`, [`%${texto}%`, `%${texto}%`], 'pilotos_usuarios:candidatos');
  }

  // Cuentas activas sin función en el módulo ni piloto ligado, para habilitar el acceso de un piloto.
  candidatosPiloto(texto) {
    return db.query(
      `SELECT u.id, u.nombre, u.email, r.nombre AS rol,
              EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id
                      WHERE rp.rol_id = u.rol_id AND p.codigo = 'pilotos.ver') AS acceso
       FROM usuarios u JOIN roles r ON r.id = u.rol_id
       WHERE u.activo = 1 AND (u.nombre LIKE ? OR u.email LIKE ?)
         AND NOT EXISTS (SELECT 1 FROM pil_usuarios pu WHERE pu.usuario_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM pil_pilotos pp WHERE pp.usuario_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id
                         WHERE rp.rol_id = u.rol_id AND p.codigo = 'pilotos.administrar')
       ORDER BY u.nombre LIMIT 20`, [`%${texto}%`, `%${texto}%`], 'pilotos_usuarios:candidatos_piloto');
  }

  async cuenta(usuarioId) {
    const filas = await db.query(
      `SELECT u.id, u.nombre, u.activo,
              EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id
                      WHERE rp.rol_id = u.rol_id AND p.codigo = 'pilotos.ver') AS puede_entrar,
              EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id
                      WHERE rp.rol_id = u.rol_id AND p.codigo = 'pilotos.administrar') AS administra
       FROM usuarios u WHERE u.id = ?`, [usuarioId], 'pilotos_usuarios:cuenta');
    return filas[0] || null;
  }

  async guardar(tx, { usuarioId, funcion, departamentoId, todasSedes, puesto, activo, sedes }) {
    await tx.query(
      `INSERT INTO pil_usuarios (usuario_id, funcion, departamento_id, todas_sedes, puesto, activo) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE funcion = VALUES(funcion), departamento_id = VALUES(departamento_id),
         todas_sedes = VALUES(todas_sedes), puesto = VALUES(puesto), activo = VALUES(activo)`,
      [usuarioId, funcion, departamentoId, todasSedes, puesto, activo], 'pilotos_usuarios:guardar');
    await tx.query('DELETE FROM pil_usuario_sede WHERE usuario_id = ?', [usuarioId], 'pilotos_usuarios:sedes_borrar');
    for (const sedeId of sedes) {
      await tx.query('INSERT INTO pil_usuario_sede (usuario_id, sede_id) VALUES (?, ?)', [usuarioId, sedeId], 'pilotos_usuarios:sedes_agregar');
    }
  }
}

module.exports = new UsuarioRepository();
