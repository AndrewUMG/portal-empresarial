// src/modules/pilotos/repositories/tareaRepository.js
// Tareas (solicitudes), su historial y las rutas por piloto y día. Todo el SQL de solicitudes y asignación.
const db = require('../../../config/database');

const marcas = (lista) => lista.map(() => '?').join(',');
const POR_PAGINA = 50;

// Las fechas salen como texto para no depender de la zona horaria del servidor.
const SELECCION = `SELECT t.id, t.tipo_id, ti.nombre AS tipo, ti.usa_monto, ti.usa_origen, ti.usa_punto, ti.es_devolucion,
  t.sede_id, s.nombre AS sede, s.pais, t.departamento_id, d.nombre AS departamento, t.zona_id, z.nombre AS zona,
  DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(t.hora_limite, '%H:%i') AS hora_limite, t.urgente,
  t.punto_id, t.entregar_en, t.numero_orden, t.origen, t.lugar, t.direccion, t.contacto, t.telefono, t.instrucciones, t.monto,
  t.piloto_sugerido_id, ps.nombre AS piloto_sugerido, t.piloto_id, p.nombre AS piloto, p.externo AS piloto_externo, t.orden, t.estado,
  t.intento, t.tarea_origen_id, t.motivo_devolucion_id, md.nombre AS motivo_devolucion, t.entrega_original_id, t.vehiculo_id,
  t.creado_por, u.nombre AS creado_por_nombre, DATE_FORMAT(t.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en, t.version
  FROM pil_tareas t JOIN pil_tipos ti ON ti.id = t.tipo_id JOIN pil_sedes s ON s.id = t.sede_id
  LEFT JOIN pil_departamentos d ON d.id = t.departamento_id JOIN pil_zonas z ON z.id = t.zona_id
  LEFT JOIN pil_pilotos p ON p.id = t.piloto_id LEFT JOIN pil_pilotos ps ON ps.id = t.piloto_sugerido_id
  LEFT JOIN pil_motivos_devolucion md ON md.id = t.motivo_devolucion_id JOIN usuarios u ON u.id = t.creado_por`;

const CAMPOS = ['tipo_id', 'sede_id', 'departamento_id', 'zona_id', 'fecha', 'hora_limite', 'urgente', 'punto_id', 'entregar_en', 'numero_orden',
  'origen', 'lugar', 'direccion', 'contacto', 'telefono', 'instrucciones', 'monto', 'piloto_sugerido_id', 'motivo_devolucion_id', 'entrega_original_id'];

class TareaRepository {
  // `alcance`: { sedes: [ids], departamentoId }. Un departamento solo ve lo de su departamento.
  async listar({ sedes, departamentoId, sedeId, desde, hasta, estados, departamento, piloto, texto, pagina }) {
    if (!sedes.length) return { filas: [], total: 0, porPagina: POR_PAGINA };
    const donde = [`t.sede_id IN (${marcas(sedes)})`];
    const params = [...sedes];
    const filtro = (sql, ...valores) => { donde.push(sql); params.push(...valores); };
    if (departamentoId) filtro('t.departamento_id = ?', departamentoId);
    if (sedeId) filtro('t.sede_id = ?', sedeId);
    if (desde) filtro('t.fecha >= ?', desde);
    if (hasta) filtro('t.fecha <= ?', hasta);
    if (estados.length) filtro(`t.estado IN (${marcas(estados)})`, ...estados);
    if (departamento) filtro('t.departamento_id = ?', departamento);
    if (piloto) filtro('t.piloto_id = ?', piloto);
    if (texto) filtro('(t.lugar LIKE ? OR t.direccion LIKE ? OR t.contacto LIKE ? OR t.numero_orden LIKE ? OR t.id = ?)', `%${texto}%`, `%${texto}%`, `%${texto}%`, `%${texto}%`, Number(texto) || 0);
    const where = `WHERE ${donde.join(' AND ')}`;
    const [{ total }] = await db.query(`SELECT COUNT(*) AS total FROM pil_tareas t ${where}`, params, 'pilotos_tareas:total');
    const filas = await db.query(`${SELECCION} ${where} ORDER BY t.fecha DESC, t.urgente DESC, t.id DESC LIMIT ? OFFSET ?`,
      [...params, POR_PAGINA, (pagina - 1) * POR_PAGINA], 'pilotos_tareas:listar');
    return { filas, total, porPagina: POR_PAGINA };
  }

  async obtener(id) {
    const filas = await db.query(`${SELECCION} WHERE t.id = ?`, [id], 'pilotos_tareas:obtener');
    return filas[0] || null;
  }

  historial(tareaId) {
    return db.query(
      `SELECT DATE_FORMAT(h.fecha, '%Y-%m-%d %H:%i:%s') AS fecha, u.nombre AS usuario, h.accion
       FROM pil_historial h JOIN usuarios u ON u.id = h.usuario_id WHERE h.tarea_id = ? ORDER BY h.fecha, h.id`, [tareaId], 'pilotos_tareas:historial');
  }

  registrar(tx, tareaId, usuarioId, accion) {
    return tx.query('INSERT INTO pil_historial (tarea_id, usuario_id, accion) VALUES (?, ?, ?)', [tareaId, usuarioId, String(accion).slice(0, 400)], 'pilotos_tareas:historial_agregar');
  }

  async crear(tx, datos, creadoPor, estado, pilotoId, orden) {
    const columnas = [...CAMPOS, 'piloto_id', 'orden', 'estado', 'creado_por'];
    const r = await tx.query(`INSERT INTO pil_tareas (${columnas.join(', ')}) VALUES (${marcas(columnas)})`,
      [...CAMPOS.map(c => (datos[c] === undefined ? null : datos[c])), pilotoId, orden, estado, creadoPor], 'pilotos_tareas:crear');
    return r.insertId;
  }

  // El cambio se guarda solo si nadie más modificó la tarea desde que se leyó.
  async actualizar(tx, id, version, cambios) {
    const columnas = Object.keys(cambios);
    const r = await tx.query(`UPDATE pil_tareas SET ${columnas.map(c => `${c} = ?`).join(', ')}, version = version + 1 WHERE id = ? AND version = ?`,
      [...columnas.map(c => cambios[c]), id, version], 'pilotos_tareas:actualizar');
    return r.affectedRows === 1;
  }

  async siguienteOrden(pilotoId, fecha) {
    const [{ n }] = await db.query("SELECT COALESCE(MAX(orden), 0) + 1 AS n FROM pil_tareas WHERE piloto_id = ? AND fecha = ? AND estado IN ('asignada','en_ruta')", [pilotoId, fecha], 'pilotos_tareas:siguiente_orden');
    return n;
  }

  // Tareas de los pilotos de una sede en un día (el tablero de Asignación).
  tareasDelDia(sedeId, fecha) {
    return db.query(`${SELECCION} WHERE t.sede_id = ? AND t.fecha = ? AND t.piloto_id IS NOT NULL AND t.estado <> 'cancelada' ORDER BY t.piloto_id, t.orden, t.id`,
      [sedeId, fecha], 'pilotos_tareas:del_dia');
  }

  rutas(sedeId, fecha) {
    return db.query(
      `SELECT r.piloto_id, r.vehiculo_id, r.recomendacion FROM pil_rutas r JOIN pil_pilotos p ON p.id = r.piloto_id
       WHERE p.sede_id = ? AND r.fecha = ?`, [sedeId, fecha], 'pilotos_tareas:rutas');
  }

  async ruta(pilotoId, fecha) {
    const filas = await db.query('SELECT piloto_id, vehiculo_id, recomendacion FROM pil_rutas WHERE piloto_id = ? AND fecha = ?', [pilotoId, fecha], 'pilotos_tareas:ruta');
    return filas[0] || null;
  }

  guardarRuta(tx, pilotoId, fecha, { vehiculoId, recomendacion }, usuarioId) {
    return tx.query(
      `INSERT INTO pil_rutas (piloto_id, fecha, vehiculo_id, recomendacion, asignado_por, asignado_en) VALUES (?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE vehiculo_id = VALUES(vehiculo_id), recomendacion = VALUES(recomendacion), asignado_por = VALUES(asignado_por), asignado_en = VALUES(asignado_en)`,
      [pilotoId, fecha, vehiculoId, recomendacion, usuarioId], 'pilotos_tareas:guardar_ruta');
  }

  async abiertasDeRuta(pilotoId, fecha) {
    return db.query("SELECT id, orden FROM pil_tareas WHERE piloto_id = ? AND fecha = ? AND estado IN ('asignada','en_ruta') ORDER BY orden, id", [pilotoId, fecha], 'pilotos_tareas:abiertas_ruta');
  }

  ponerOrden(tx, id, orden) {
    return tx.query('UPDATE pil_tareas SET orden = ? WHERE id = ?', [orden, id], 'pilotos_tareas:orden');
  }

  // Pilotos disponibles un día: internos activos y externos contratados ese día.
  pilotosDelDia(sedeId, fecha) {
    return db.query(
      `SELECT p.id, p.nombre, p.externo FROM pil_pilotos p
       WHERE p.sede_id = ? AND p.activo = 1 AND (p.externo = 0 OR EXISTS (SELECT 1 FROM pil_contrataciones c WHERE c.piloto_id = p.id AND c.fecha = ?))
       ORDER BY p.externo, p.nombre`, [sedeId, fecha], 'pilotos_tareas:pilotos_dia');
  }

  // ¿Otra ruta con tareas abiertas o cerradas usa ese vehículo ese día?
  async vehiculoEnUso(vehiculoId, fecha, exceptoPilotoId) {
    const filas = await db.query(
      `SELECT r.piloto_id FROM pil_rutas r WHERE r.vehiculo_id = ? AND r.fecha = ? AND r.piloto_id <> ?
         AND EXISTS (SELECT 1 FROM pil_tareas t WHERE t.piloto_id = r.piloto_id AND t.fecha = r.fecha AND t.estado <> 'cancelada')`,
      [vehiculoId, fecha, exceptoPilotoId], 'pilotos_tareas:vehiculo_uso');
    return filas.length > 0;
  }

  // Licencias vigentes de un piloto con su vencimiento (para avisar al elegir vehículo).
  licenciasDe(pilotoId) {
    return db.query("SELECT tipo, DATEDIFF(vence, CURDATE()) AS dias FROM pil_licencias WHERE piloto_id = ?", [pilotoId], 'pilotos_tareas:licencias');
  }

  aceptadasPor(tipoVehiculoId, pais) {
    return db.query('SELECT tipo_licencia FROM pil_tipo_vehiculo_licencia WHERE tipo_vehiculo_id = ? AND pais = ?', [tipoVehiculoId, pais], 'pilotos_tareas:aceptadas');
  }
}

module.exports = new TareaRepository();
