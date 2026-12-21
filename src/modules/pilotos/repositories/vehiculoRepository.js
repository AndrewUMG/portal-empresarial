// src/modules/pilotos/repositories/vehiculoRepository.js
// Vehículos de la empresa (de una sede) y propios (de un piloto).
const db = require('../../../config/database');

const marcas = (lista) => lista.map(() => '?').join(',');
const BASE = `SELECT v.id, v.nombre, v.placa, v.tipo_vehiculo_id, tv.nombre AS tipo, v.sede_id, v.propietario_piloto_id,
                     v.en_taller, v.activo, COALESCE(v.sede_id, pp.sede_id) AS sede_efectiva, pp.nombre AS propietario,
                     (SELECT COUNT(*) FROM pil_rutas r WHERE r.vehiculo_id = v.id AND r.fecha >= CURDATE()) AS rutas_futuras
              FROM pil_vehiculos v JOIN pil_tipos_vehiculo tv ON tv.id = v.tipo_vehiculo_id
              LEFT JOIN pil_pilotos pp ON pp.id = v.propietario_piloto_id`;

class VehiculoRepository {
  async listar(sedes) {
    if (!sedes.length) return [];
    const filas = await db.query(`${BASE} WHERE COALESCE(v.sede_id, pp.sede_id) IN (${marcas(sedes)}) ORDER BY v.activo DESC, v.placa`, sedes, 'pilotos_vehiculos:listar');
    return filas;
  }

  async obtener(id) {
    const filas = await db.query(`${BASE} WHERE v.id = ?`, [id], 'pilotos_vehiculos:obtener');
    return filas[0] || null;
  }

  // La placa es única entre los vehículos activos.
  async placaEnUso(placa, exceptoId) {
    const filas = await db.query('SELECT id FROM pil_vehiculos WHERE placa = ? AND activo = 1 AND id <> ?', [placa, exceptoId || 0], 'pilotos_vehiculos:placa');
    return filas.length > 0;
  }

  async crear(tx, d) {
    const r = await tx.query(
      'INSERT INTO pil_vehiculos (nombre, tipo_vehiculo_id, placa, sede_id, propietario_piloto_id, en_taller, activo) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [d.nombre, d.tipoVehiculoId, d.placa, d.sedeId, d.propietarioPilotoId, d.enTaller, d.activo], 'pilotos_vehiculos:crear');
    return r.insertId;
  }

  actualizar(tx, id, d) {
    return tx.query('UPDATE pil_vehiculos SET nombre = ?, tipo_vehiculo_id = ?, placa = ?, en_taller = ?, activo = ? WHERE id = ?',
      [d.nombre, d.tipoVehiculoId, d.placa, d.enTaller, d.activo, id], 'pilotos_vehiculos:actualizar');
  }
}

module.exports = new VehiculoRepository();
