// src/modules/tickets/retencionWatcher.js
// Aplica la conservación de los archivos de Tickets IT: al arrancar (con el pool ya conectado) y luego cada 24 horas.
const db = require('../../config/database');
const config = require('../../config/env');
const retencionService = require('./services/retencionService');

const INTERVALO_MS = 24 * 60 * 60 * 1000;

async function purgar() {
  try {
    const { purgados } = await retencionService.ejecutar();
    if (purgados) console.log(`[RetencionTickets] Archivos eliminados: ${purgados}.`);
  } catch (error) {
    console.error('[RetencionTickets] No se pudo purgar:', error.message);
  }
}

function iniciar() {
  // Borra archivos de forma irreversible: solo en producción.
  if (config.nodeEnv !== 'production') {
    console.log(`[RetencionTickets] Desactivada (NODE_ENV=${config.nodeEnv}).`);
    return;
  }
  db.listo.then(purgar, () => {});
  setInterval(purgar, INTERVALO_MS);
}

module.exports = { iniciar, purgar };
