// src/modules/tickets/services/retencionService.js
// Regla de conservación: pasado el plazo (`meses_retencion_archivos`, 0 = conservar siempre) desde que el ticket se cerró o
// se anuló, sus archivos se borran de Storage. El ticket, el historial y los datos de cada archivo se quedan.
// Primero Storage y luego la base: si algo falla, el siguiente ciclo reintenta.
const db = require('../../../config/database');
const supabaseStorage = require('../../../core/files/supabaseStorage');
const retencion = require('../repositories/retencionRepository');
const tickets = require('../repositories/ticketRepository');
const parametros = require('../parametros');
const reglas = require('../reglas');

const LOTE = 50;

// `almacen` y `ahora` se pueden sustituir para probarlo sin tocar Storage.
async function ejecutar({ almacen = supabaseStorage.tickets, ahora = reglas.ahora() } = {}) {
  const resultado = { purgados: 0, fallidos: 0 };
  const meses = (await parametros.valores()).meses_retencion_archivos;
  if (!meses) return resultado;
  let desdeId = 0;
  for (;;) {
    const lote = await retencion.vencidos(meses, ahora, desdeId, LOTE);
    if (!lote.length) return resultado;
    desdeId = lote[lote.length - 1].id;
    const porTicket = new Map();
    for (const archivo of lote) {
      try {
        // Sin borrado real no se marca nada: el registro no puede decir que se eliminó algo que sigue ahí.
        if (!(await almacen.eliminar(archivo.url))) { resultado.fallidos++; continue; }
        porTicket.set(archivo.ticket_id, [...(porTicket.get(archivo.ticket_id) || []), archivo.id]);
      } catch (error) {
        resultado.fallidos++;
        console.error(`[RetencionTickets] Archivo ${archivo.id}: no se pudo eliminar, se reintenta: ${error.message}`);
      }
    }
    for (const [ticketId, ids] of porTicket) {
      await db.transaccion(async (tx) => {
        await retencion.marcarPurgados(tx, ids, ahora);
        await tickets.insertarEvento(tx, {
          ticketId, tipo: 'retencion',
          texto: ids.length === 1 ? 'Se eliminó 1 archivo por antigüedad.' : `Se eliminaron ${ids.length} archivos por antigüedad.`
        });
      });
      resultado.purgados += ids.length;
    }
  }
}

module.exports = { ejecutar, LOTE };
