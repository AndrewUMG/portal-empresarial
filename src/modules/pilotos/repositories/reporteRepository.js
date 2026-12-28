// src/modules/pilotos/repositories/reporteRepository.js
// Consultas de reportes. El periodo usa la fecha programada; todas filtran por las sedes permitidas.
const db = require('../../../config/database');

const marcas = (lista) => lista.map(() => '?').join(',');
const CON_VISITA = "('completada','no_completada')";
const CON_CARGA = "('asignada','en_ruta','completada','no_completada')";

// `f`: { sedes, desde, hasta, departamento, piloto, tipoPiloto, tipo }
function filtros(f, estados) {
  const donde = [`t.sede_id IN (${marcas(f.sedes)})`, 't.fecha BETWEEN ? AND ?', `t.estado IN ${estados}`];
  const params = [...f.sedes, f.desde, f.hasta];
  if (f.departamento) { donde.push('t.departamento_id = ?'); params.push(f.departamento); }
  if (f.piloto) { donde.push('t.piloto_id = ?'); params.push(f.piloto); }
  if (f.tipo) { donde.push('t.tipo_id = ?'); params.push(f.tipo); }
  if (f.tipoPiloto) { donde.push('t.piloto_id IN (SELECT id FROM pil_pilotos WHERE externo = ?)'); params.push(f.tipoPiloto === 'externo' ? 1 : 0); }
  return { donde: donde.join(' AND '), params };
}

class ReporteRepository {
  async resumen(f) {
    const { donde, params } = filtros(f, "('por_revisar','devuelta','asignada','en_ruta','completada','no_completada','cancelada')");
    const filas = await db.query(`SELECT t.estado, COUNT(*) AS n FROM pil_tareas t WHERE ${donde} GROUP BY t.estado`, params, 'pilotos_reportes:resumen');
    return Object.fromEntries(filas.map(x => [x.estado, Number(x.n)]));
  }

  zonas(f) {
    const { donde, params } = filtros(f, CON_VISITA);
    return db.query(
      `SELECT z.nombre, z.pais, COUNT(*) AS visitas, SUM(t.estado = 'completada') AS completadas
       FROM pil_tareas t JOIN pil_zonas z ON z.id = t.zona_id WHERE ${donde} GROUP BY z.id, z.nombre, z.pais ORDER BY visitas DESC, z.nombre LIMIT 50`, params, 'pilotos_reportes:zonas');
  }

  pilotos(f) {
    const { donde, params } = filtros(f, CON_CARGA);
    return db.query(
      `SELECT p.nombre, p.externo, COUNT(*) AS tareas, COUNT(DISTINCT t.fecha) AS dias, SUM(t.estado = 'completada') AS completadas, SUM(t.estado = 'no_completada') AS no_completadas
       FROM pil_tareas t JOIN pil_pilotos p ON p.id = t.piloto_id WHERE ${donde} GROUP BY p.id, p.nombre, p.externo ORDER BY tareas DESC, p.nombre`, params, 'pilotos_reportes:pilotos');
  }

  tipos(f) {
    const { donde, params } = filtros(f, CON_CARGA);
    return db.query(`SELECT k.nombre, COUNT(*) AS tareas FROM pil_tareas t JOIN pil_tipos k ON k.id = t.tipo_id WHERE ${donde} GROUP BY k.id, k.nombre ORDER BY tareas DESC, k.nombre`, params, 'pilotos_reportes:tipos');
  }

  sedes(f) {
    const { donde, params } = filtros(f, CON_CARGA);
    return db.query(`SELECT s.nombre, s.pais, COUNT(*) AS tareas FROM pil_tareas t JOIN pil_sedes s ON s.id = t.sede_id WHERE ${donde} GROUP BY s.id, s.nombre, s.pais ORDER BY tareas DESC, s.nombre`, params, 'pilotos_reportes:sedes');
  }

  // Una fila por piloto, día y vehículo; cada fila es una ruta.
  vehiculos(f) {
    const { donde, params } = filtros(f, CON_CARGA);
    return db.query(
      `SELECT DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha, p.nombre AS piloto, s.nombre AS sede, s.pais, v.id AS vehiculo_id, v.nombre AS vehiculo, v.placa,
              CASE WHEN v.id IS NULL THEN 'sin_definir' WHEN v.propietario_piloto_id IS NULL THEN 'empresa' WHEN p.externo = 1 THEN 'externo' ELSE 'propio' END AS uso,
              COUNT(*) AS tareas, TIME_FORMAT(MIN(sa.salida), '%H:%i') AS salida, TIME_FORMAT(MAX(sa.regreso), '%H:%i') AS regreso
       FROM pil_tareas t
       JOIN pil_pilotos p ON p.id = t.piloto_id JOIN pil_sedes s ON s.id = t.sede_id
       LEFT JOIN pil_rutas r ON r.piloto_id = t.piloto_id AND r.fecha = t.fecha
       LEFT JOIN pil_vehiculos v ON v.id = COALESCE(t.vehiculo_id, r.vehiculo_id)
       LEFT JOIN (SELECT piloto_id, fecha, MIN(hora_salida) AS salida, MAX(hora_regreso) AS regreso FROM pil_salidas GROUP BY piloto_id, fecha) sa ON sa.piloto_id = t.piloto_id AND sa.fecha = t.fecha
       WHERE ${donde}
       GROUP BY t.fecha, p.id, p.nombre, p.externo, s.id, s.nombre, s.pais, v.id, v.nombre, v.placa, v.propietario_piloto_id
       ORDER BY t.fecha DESC, p.nombre LIMIT 1000`, params, 'pilotos_reportes:vehiculos');
  }
}

module.exports = new ReporteRepository();
