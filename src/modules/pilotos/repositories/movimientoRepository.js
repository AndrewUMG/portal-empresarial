// src/modules/pilotos/repositories/movimientoRepository.js
// Cambios que no pertenecen a una tarea (configuración, personas, contrataciones).
const db = require('../../../config/database');

const POR_PAGINA = 50;

class MovimientoRepository {
  registrar(tx, { usuarioId, sedeId = null, entidad, entidadId = null, accion }) {
    return tx.query(
      'INSERT INTO pil_movimientos (usuario_id, sede_id, entidad, entidad_id, accion) VALUES (?, ?, ?, ?, ?)',
      [usuarioId, sedeId, entidad, entidadId, String(accion).slice(0, 400)], 'pilotos_movimientos:registrar');
  }

  // `sedes` null = todas (administrador), incluidos los generales; una lista = solo esas sedes.
  async listar({ sedes, desde, hasta, texto, pagina }) {
    const donde = [];
    const params = [];
    if (sedes) {
      if (!sedes.length) return { filas: [], total: 0 };
      donde.push(`m.sede_id IN (${sedes.map(() => '?').join(',')})`);
      params.push(...sedes);
    }
    if (desde) { donde.push('m.fecha >= ?'); params.push(`${desde} 00:00:00`); }
    if (hasta) { donde.push('m.fecha <= ?'); params.push(`${hasta} 23:59:59`); }
    if (texto) { donde.push('(m.accion LIKE ? OR u.nombre LIKE ?)'); params.push(`%${texto}%`, `%${texto}%`); }
    const filtro = donde.length ? `WHERE ${donde.join(' AND ')}` : '';
    const [{ total }] = await db.query(
      `SELECT COUNT(*) AS total FROM pil_movimientos m JOIN usuarios u ON u.id = m.usuario_id ${filtro}`, params, 'pilotos_movimientos:total');
    const filas = await db.query(
      `SELECT m.id, m.fecha, m.entidad, m.entidad_id, m.accion, m.sede_id, s.nombre AS sede, u.nombre AS usuario
       FROM pil_movimientos m JOIN usuarios u ON u.id = m.usuario_id LEFT JOIN pil_sedes s ON s.id = m.sede_id
       ${filtro} ORDER BY m.fecha DESC, m.id DESC LIMIT ? OFFSET ?`,
      [...params, POR_PAGINA, (pagina - 1) * POR_PAGINA], 'pilotos_movimientos:listar');
    return { filas, total, porPagina: POR_PAGINA };
  }
}

module.exports = new MovimientoRepository();
