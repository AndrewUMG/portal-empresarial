// src/modules/tickets/repositories/retencionRepository.js
// SQL de la conservación de archivos. La orden firmada en papel nunca entra; la firma en pantalla vive en `tickets.firma_url`.
const db = require('../../../config/database');
const { ESTADO } = require('../constantes');

// Cuándo terminó el ticket: el cierre o, en los anulados, el hecho que lo anuló.
const FIN = `COALESCE(t.cerrado_en,
  (SELECT MAX(e.creado_en) FROM ticket_eventos e WHERE e.ticket_id = t.id AND e.tipo IN ('anulacion', 'duplicado', 'rechazo')),
  t.actualizado_en)`;
const PURGABLE = "f.purgado_en IS NULL AND f.etapa <> 'orden_firmada'";
const VENCIDOS = `FROM ticket_archivos f JOIN tickets t ON t.id = f.ticket_id
  WHERE ${PURGABLE} AND t.estado IN (?) AND ${FIN} <= DATE_SUB(?, INTERVAL ? MONTH)`;
const TERMINADOS = [ESTADO.CERRADO, ESTADO.ANULADO];

class RetencionRepository {
  vencidos(meses, ahora, desdeId, limite) {
    return db.query(`SELECT f.id, f.ticket_id, f.url ${VENCIDOS} AND f.id > ? ORDER BY f.id LIMIT ${Number(limite)}`,
      [TERMINADOS, ahora, meses, desdeId], 'tickets:retencion_vencidos');
  }

  async contarVencidos(meses, ahora) {
    const [fila] = await db.query(`SELECT COUNT(*) AS archivos, COUNT(DISTINCT f.ticket_id) AS tickets ${VENCIDOS}`,
      [TERMINADOS, ahora, meses], 'tickets:retencion_contar');
    return { archivos: Number(fila.archivos), tickets: Number(fila.tickets) };
  }

  marcarPurgados(tx, ids, ahora) {
    return tx.query('UPDATE ticket_archivos SET purgado_en = ? WHERE id IN (?) AND purgado_en IS NULL', [ahora, ids], 'tickets:retencion_marcar');
  }

  // Último día en que un ticket terminado conserva sus archivos (AAAA-MM-DD); null si no le queda nada que eliminar.
  async disponibleHasta(ticketId, meses) {
    const [fila] = await db.query(
      `SELECT DATE_FORMAT(DATE_ADD(${FIN}, INTERVAL ? MONTH), '%Y-%m-%d') AS hasta FROM tickets t
       WHERE t.id = ? AND t.estado IN (?) AND EXISTS (SELECT 1 FROM ticket_archivos f WHERE f.ticket_id = t.id AND ${PURGABLE})`,
      [meses, ticketId, TERMINADOS], 'tickets:retencion_hasta');
    return fila ? fila.hasta : null;
  }
}

module.exports = new RetencionRepository();
