// src/modules/pilotos/repositories/personalRepository.js
// Pilotos (internos y externos), sus licencias, contrataciones y vehículos propios. Todo el SQL de «Operación de la sede».
const db = require('../../../config/database');

const marcas = (lista) => lista.map(() => '?').join(',');
const ABIERTAS = "('por_revisar','devuelta','asignada','en_ruta')";

class PersonalRepository {
  async hoy() {
    const [{ hoy }] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy", [], 'pilotos_personal:hoy');
    return hoy;
  }

  async listar({ sedes, externo }) {
    if (!sedes.length) return [];
    return db.query(
      `SELECT p.id, p.sede_id, s.nombre AS sede, p.nombre, p.externo, p.telefono, p.activo, p.acceso_portal, p.usuario_id,
              u.nombre AS usuario_nombre, u.email AS usuario_email,
              (SELECT COUNT(*) FROM pil_tareas t WHERE t.piloto_id = p.id AND t.estado IN ${ABIERTAS}) AS abiertas
       FROM pil_pilotos p JOIN pil_sedes s ON s.id = p.sede_id LEFT JOIN usuarios u ON u.id = p.usuario_id
       WHERE p.externo = ? AND p.sede_id IN (${marcas(sedes)})
       ORDER BY p.activo DESC, p.nombre`, [externo ? 1 : 0, ...sedes], 'pilotos_personal:listar');
  }

  async obtener(id) {
    const filas = await db.query(
      `SELECT p.id, p.sede_id, p.nombre, p.externo, p.telefono, p.activo, p.usuario_id, p.acceso_portal,
              (SELECT COUNT(*) FROM pil_tareas t WHERE t.piloto_id = p.id AND t.estado IN ${ABIERTAS}) AS abiertas
       FROM pil_pilotos p WHERE p.id = ?`, [id], 'pilotos_personal:obtener');
    return filas[0] || null;
  }

  // El piloto ligado a una cuenta del portal, si existe.
  async deUsuario(usuarioId) {
    const filas = await db.query(
      'SELECT id, sede_id, nombre, externo, activo, acceso_portal FROM pil_pilotos WHERE usuario_id = ?', [usuarioId], 'pilotos_personal:de_usuario');
    return filas[0] || null;
  }

  fijarAcceso(tx, id, { usuarioId, acceso }) {
    return tx.query('UPDATE pil_pilotos SET usuario_id = ?, acceso_portal = ? WHERE id = ?', [usuarioId, acceso, id], 'pilotos_personal:fijar_acceso');
  }

  licenciasDe(ids) {
    if (!ids.length) return [];
    return db.query(
      `SELECT id, piloto_id, tipo, numero, DATE_FORMAT(vence, '%Y-%m-%d') AS vence, DATEDIFF(vence, CURDATE()) AS dias
       FROM pil_licencias WHERE piloto_id IN (${marcas(ids)}) ORDER BY vence DESC`, ids, 'pilotos_personal:licencias');
  }

  vehiculosPropios(ids) {
    if (!ids.length) return [];
    return db.query(
      `SELECT v.id, v.propietario_piloto_id AS piloto_id, v.nombre, v.placa, v.activo, v.en_taller, v.tipo_vehiculo_id, tv.nombre AS tipo
       FROM pil_vehiculos v JOIN pil_tipos_vehiculo tv ON tv.id = v.tipo_vehiculo_id
       WHERE v.propietario_piloto_id IN (${marcas(ids)}) ORDER BY v.activo DESC, v.placa`, ids, 'pilotos_personal:vehiculos_propios');
  }

  // Días contratados de hoy en adelante.
  contrataciones(ids) {
    if (!ids.length) return [];
    return db.query(
      `SELECT piloto_id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha FROM pil_contrataciones
       WHERE piloto_id IN (${marcas(ids)}) AND fecha >= CURDATE() ORDER BY fecha`, ids, 'pilotos_personal:contrataciones');
  }

  async totalContratado(ids) {
    if (!ids.length) return [];
    return db.query(
      `SELECT piloto_id, COUNT(*) AS dias FROM pil_contrataciones WHERE piloto_id IN (${marcas(ids)}) GROUP BY piloto_id`, ids, 'pilotos_personal:total_contratado');
  }

  async crear(tx, { sedeId, nombre, telefono, externo }) {
    const r = await tx.query('INSERT INTO pil_pilotos (sede_id, nombre, telefono, externo) VALUES (?, ?, ?, ?)',
      [sedeId, nombre, telefono, externo ? 1 : 0], 'pilotos_personal:crear');
    return r.insertId;
  }

  actualizar(tx, id, { sedeId, nombre, telefono, activo }) {
    return tx.query('UPDATE pil_pilotos SET sede_id = ?, nombre = ?, telefono = ?, activo = ? WHERE id = ?',
      [sedeId, nombre, telefono, activo, id], 'pilotos_personal:actualizar');
  }

  async reemplazarLicencias(tx, id, licencias) {
    await tx.query('DELETE FROM pil_licencias WHERE piloto_id = ?', [id], 'pilotos_personal:lic_borrar');
    for (const l of licencias) {
      await tx.query('INSERT INTO pil_licencias (piloto_id, tipo, numero, vence) VALUES (?, ?, ?, ?)', [id, l.tipo, l.numero, l.vence], 'pilotos_personal:lic_agregar');
    }
  }

  contratar(tx, pilotoId, fecha, usuarioId) {
    return tx.query('INSERT IGNORE INTO pil_contrataciones (piloto_id, fecha, contratado_por) VALUES (?, ?, ?)', [pilotoId, fecha, usuarioId], 'pilotos_personal:contratar');
  }

  async tareasDelDia(pilotoId, fecha) {
    const [{ n }] = await db.query("SELECT COUNT(*) AS n FROM pil_tareas WHERE piloto_id = ? AND fecha = ? AND estado <> 'cancelada'", [pilotoId, fecha], 'pilotos_personal:tareas_dia');
    return n;
  }

  async estaContratado(pilotoId, fecha) {
    const filas = await db.query('SELECT 1 FROM pil_contrataciones WHERE piloto_id = ? AND fecha = ?', [pilotoId, fecha], 'pilotos_personal:esta_contratado');
    return filas.length > 0;
  }

  quitarContratacion(tx, pilotoId, fecha) {
    return tx.query('DELETE FROM pil_contrataciones WHERE piloto_id = ? AND fecha = ?', [pilotoId, fecha], 'pilotos_personal:quitar_contratacion');
  }
}

module.exports = new PersonalRepository();
