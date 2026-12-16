// src/modules/tickets/repositories/colaboracionRepository.js
// Solicitudes de pase y compañeros de apoyo de un ticket.
const db = require('../../../config/database');

class ColaboracionRepository {
  // La última solicitud: dice si hay una pendiente o si la anterior fue rechazada.
  async ultimoPase(ticketId) {
    const filas = await db.query(
      `SELECT p.id, p.de_usuario_id, p.para_usuario_id, p.motivo, p.estado, p.respuesta, p.vence_en, d.nombre AS de, u.nombre AS para
       FROM ticket_pases p JOIN usuarios d ON d.id = p.de_usuario_id JOIN usuarios u ON u.id = p.para_usuario_id
       WHERE p.ticket_id = ? ORDER BY p.id DESC LIMIT 1`, [ticketId], 'tickets_pases:ultimo');
    return filas[0] || null;
  }

  // Dentro de la transacción: la fila del ticket ya está bloqueada, así no entran dos solicitudes a la vez.
  async hayPendiente(tx, ticketId) {
    const filas = await tx.query("SELECT id FROM ticket_pases WHERE ticket_id = ? AND estado = 'pendiente'", [ticketId], 'tickets_pases:pendiente');
    return filas.length > 0;
  }

  insertarPase(tx, { ticketId, de, para, motivo, venceEn }) {
    return tx.query('INSERT INTO ticket_pases (ticket_id, de_usuario_id, para_usuario_id, motivo, vence_en) VALUES (?, ?, ?, ?, ?)',
      [ticketId, de, para, motivo, venceEn], 'tickets_pases:nuevo');
  }

  // Devuelve 0 si alguien la resolvió antes.
  async resolverPase(tx, id, estado, ahora, respuesta = null) {
    const r = await tx.query("UPDATE ticket_pases SET estado = ?, respuesta = ?, resuelto_en = ? WHERE id = ? AND estado = 'pendiente'",
      [estado, respuesta, ahora, id], 'tickets_pases:resolver');
    return r.affectedRows;
  }

  anularPendientes(tx, ticketId, ahora) {
    return tx.query("UPDATE ticket_pases SET estado = 'anulado', resuelto_en = ? WHERE ticket_id = ? AND estado = 'pendiente'",
      [ahora, ticketId], 'tickets_pases:anular');
  }

  // Las que esperan mi respuesta.
  pasesPara(usuarioId) {
    return db.query(
      `SELECT p.id, p.ticket_id, p.motivo, p.vence_en, d.nombre AS de, t.correlativo, t.asunto, t.prioridad, t.vence_resolver,
         (SELECT COUNT(*) FROM tickets k WHERE k.tecnico_id = p.para_usuario_id AND k.estado IN ('en_atencion','visita_programada','en_espera')) AS abiertos
       FROM ticket_pases p JOIN tickets t ON t.id = p.ticket_id JOIN usuarios d ON d.id = p.de_usuario_id
       WHERE p.para_usuario_id = ? AND p.estado = 'pendiente' AND t.tecnico_id = p.de_usuario_id ORDER BY p.id`,
      [usuarioId], 'tickets_pases:para');
  }

  pasesVencidos(ahora) {
    return db.query(
      `SELECT p.id, p.ticket_id, p.de_usuario_id, t.correlativo, t.asunto, u.nombre AS para
       FROM ticket_pases p JOIN tickets t ON t.id = p.ticket_id JOIN usuarios u ON u.id = p.para_usuario_id
       WHERE p.estado = 'pendiente' AND p.vence_en <= ? LIMIT 200`, [ahora], 'tickets_pases:vencidos');
  }

  apoyos(ticketId) {
    return db.query(
      `SELECT a.usuario_id AS id, u.nombre FROM ticket_apoyos a JOIN usuarios u ON u.id = a.usuario_id
       WHERE a.ticket_id = ? AND a.hasta IS NULL ORDER BY a.id`, [ticketId], 'tickets_apoyos:activos');
  }

  // Todos los que participaron, aunque ya hayan salido (orden de soporte y reporte).
  participaciones(ticketIds) {
    if (!ticketIds.length) return [];
    return db.query(
      `SELECT DISTINCT a.ticket_id, a.usuario_id, u.nombre FROM ticket_apoyos a JOIN usuarios u ON u.id = a.usuario_id
       WHERE a.ticket_id IN (?) ORDER BY u.nombre`, [ticketIds], 'tickets_apoyos:participaciones');
  }

  async estaApoyando(tx, ticketId, usuarioId) {
    const filas = await tx.query('SELECT id FROM ticket_apoyos WHERE ticket_id = ? AND usuario_id = ? AND hasta IS NULL', [ticketId, usuarioId], 'tickets_apoyos:esta');
    return filas.length > 0;
  }

  insertarApoyo(tx, ticketId, usuarioId, agregadoPor) {
    return tx.query('INSERT INTO ticket_apoyos (ticket_id, usuario_id, agregado_por) VALUES (?, ?, ?)', [ticketId, usuarioId, agregadoPor], 'tickets_apoyos:nuevo');
  }

  // Sin `usuarioId` termina el de todos.
  terminarApoyos(tx, ticketId, ahora, usuarioId = null, motivo = null) {
    return tx.query(`UPDATE ticket_apoyos SET hasta = ?, motivo_salida = ? WHERE ticket_id = ? AND hasta IS NULL${usuarioId ? ' AND usuario_id = ?' : ''}`,
      [ahora, motivo, ticketId, ...(usuarioId ? [usuarioId] : [])], 'tickets_apoyos:terminar');
  }
}

module.exports = new ColaboracionRepository();
