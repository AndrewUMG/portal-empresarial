// src/modules/pilotos/services/movimientoService.js
// Registro de movimientos. Administrador: todos, incluidos los generales. Encargado y gerente: los de sus sedes.
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const movimientos = require('../repositories/movimientoRepository');
const alcance = require('./alcanceService');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fecha = (v) => (FECHA.test(String(v || '')) && !Number.isNaN(Date.parse(v)) ? String(v) : null);

class MovimientoService {
  async listar(usuario, consulta) {
    const persona = await alcance.persona(usuario);
    if (!persona.veMovimientos) throw new ErrorDeNegocio('No tienes acceso a los movimientos.', 403);
    const pedidas = String(consulta.sedes || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
    const sedes = persona.administrador && !pedidas.length ? null : alcance.recortar(persona, pedidas);
    const pagina = Math.max(1, parseInt(consulta.pagina, 10) || 1);
    return movimientos.listar({
      sedes, desde: fecha(consulta.desde), hasta: fecha(consulta.hasta),
      texto: String(consulta.q || '').trim().slice(0, 60) || null, pagina
    });
  }
}

module.exports = new MovimientoService();
