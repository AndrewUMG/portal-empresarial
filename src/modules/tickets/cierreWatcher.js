// src/modules/tickets/cierreWatcher.js
// Cierra los tickets resueltos que nadie confirmó y avisa a IT de los plazos: sin tomar, por vencer y vencido.
// Revisa al arrancar y cada 5 minutos (el plazo para tomar un urgente es de 30).
const db = require('../../config/database');
const calendarioService = require('../../core/calendario/calendarioService');
const tickets = require('./repositories/ticketRepository');
const catalogo = require('./repositories/catalogoRepository');
const configRepository = require('./repositories/configRepository');
const colaboracion = require('./repositories/colaboracionRepository');
const ticketService = require('./services/ticketService');
const avisos = require('./services/avisosService');
const parametros = require('./parametros');
const reglas = require('./reglas');
const { ESTADO } = require('./constantes');

const INTERVALO_MS = 5 * 60 * 1000;
// Alto a propósito: un plazo fuera de la lista se quedaría sin aviso.
const MAX_ABIERTOS = 5000;

// Un ticket que falla no deja sin atender a los demás.
async function porCada(filas, etiqueta, accion) {
  for (const fila of filas) {
    try { await accion(fila); } catch (error) { console.error(`[CierreTickets] ${etiqueta} ${fila.correlativo}:`, error.message); }
  }
}

// Devuelve cuántos cerró. `ahora` se puede fijar para probarlo.
async function cerrarVencidos(ahora = reglas.ahora()) {
  const [cfg, config, resueltos] = await Promise.all([calendarioService.cargar(), parametros.valores(), tickets.resueltos()]);
  let cerrados = 0;
  await porCada(resueltos, 'No se pudo cerrar', async (t) => {
    if (reglas.aMs(ahora) < reglas.aMs(reglas.venceConfirmacion(cfg, t.resuelto_en, config.dias_cierre_automatico))) return;
    const hecho = await db.transaccion(async (tx) => {
      const filas = await tickets.actualizarSi(tx, t.id, { estado: ESTADO.RESUELTO, tecnicoId: t.tecnico_id }, { estado: ESTADO.CERRADO, cerrado_en: ahora });
      if (filas) await tickets.insertarEvento(tx, { ticketId: t.id, tipo: 'cierre', texto: 'Se cerró solo: no hubo respuesta en el plazo.' });
      return filas > 0;
    });
    if (!hecho) return;
    cerrados += 1;
    await avisos.cambio({
      ticketId: t.id, tipo: 'ticket_cerrado', destinatarios: [t.solicitante_id], involucrados: [t.tecnico_id],
      mensaje: `${t.correlativo} se cerró. Si el problema sigue, puedes reabrirlo.`
    });
  });
  return cerrados;
}

// Devuelve cuántos avisos salieron. Cada plazo se avisa una sola vez.
async function avisarPlazos(ahora = reglas.ahora()) {
  const [config, filas, equipo] = await Promise.all([
    parametros.valores(), tickets.listar({ estados: [ESTADO.NUEVO, ESTADO.EN_ATENCION, ESTADO.VISITA], limite: MAX_ABIERTOS }), catalogo.equipo()
  ]);
  const coordinan = equipo.filter(e => e.coordina).map(e => e.id);
  let enviados = 0;
  await porCada(await ticketService._conSemaforo(filas, config, ahora), 'No se pudo avisar de', async (t) => {
    const s = t.semaforo;
    if (!s || !s.vence) return;
    const sinTomar = t.estado === ESTADO.NUEVO;
    let aviso = null;
    if (sinTomar && s.situacion === 'vencido') {
      const destinatarios = t.prioridad === 'urgente' ? [...(await avisos.equipoParaNuevo('urgente')), ...coordinan] : coordinan;
      aviso = { columna: 'aviso_tomar', tipo: 'ticket_sin_tomar', nivel: 'alerta', destinatarios, mensaje: `${t.correlativo} sigue sin tomar: «${t.asunto}».` };
    } else if (!sinTomar && s.situacion === 'por_vencer') {
      aviso = { columna: 'aviso_por_vencer', tipo: 'ticket_por_vencer', destinatarios: [t.tecnico_id], mensaje: `${t.correlativo} está por vencer: «${t.asunto}».` };
    } else if (!sinTomar && s.situacion === 'vencido') {
      aviso = { columna: 'aviso_vencido', tipo: 'ticket_vencido', nivel: 'alerta', destinatarios: [t.tecnico_id, ...coordinan], mensaje: `${t.correlativo} venció: «${t.asunto}».` };
    }
    if (!aviso || !(await tickets.marcarAviso(t.id, aviso.columna, s.vence))) return;
    const { columna, ...envio } = aviso;
    await avisos.cambio({ ticketId: t.id, involucrados: [t.tecnico_id], ...envio });
    enviados += 1;
  });
  return enviados;
}

// Una solicitud de pase sin respuesta vence: el ticket sigue con quien la envió y coordinación se entera.
async function vencerPases(ahora = reglas.ahora()) {
  const [filas, equipo] = await Promise.all([colaboracion.pasesVencidos(ahora), catalogo.equipo()]);
  const coordinan = equipo.filter(e => e.coordina).map(e => e.id);
  let vencidos = 0;
  await porCada(filas, 'No se pudo vencer el pase de', async (p) => {
    const hecho = await db.transaccion(async (tx) => {
      if (!(await colaboracion.resolverPase(tx, p.id, 'vencido', ahora))) return false;
      await tickets.insertarEvento(tx, { ticketId: p.ticket_id, tipo: 'pase', texto: `${p.para} no respondió a tiempo: la solicitud venció.`, interno: true });
      return true;
    });
    if (!hecho) return;
    vencidos += 1;
    await avisos.cambio({
      ticketId: p.ticket_id, tipo: 'ticket_pase_respuesta', nivel: 'alerta', destinatarios: [p.de_usuario_id, ...coordinan],
      mensaje: `${p.para} no respondió: ${p.correlativo} sigue con quien lo ofreció.`
    });
  });
  return vencidos;
}

// Un solo resumen por día hábil, a partir de las 8:00.
async function resumenDiario(ahora = reglas.ahora()) {
  const [config, cfg] = await Promise.all([parametros.valores(), calendarioService.cargar()]);
  const hoy = ahora.slice(0, 10);
  if (!config.aviso_resumen || ahora.slice(11, 13) < '08' || !reglas.esDiaLaboral(cfg, hoy)) return false;
  const [anterior] = await catalogo.parametros(`${parametros.PREFIJO}resumen_enviado`);
  if (anterior && anterior.valor === hoy) return false;
  await configRepository.guardarParametro(`${parametros.PREFIJO}resumen_enviado`, hoy);
  const [equipo, filas] = await Promise.all([catalogo.equipo(), tickets.listar({ estados: [ESTADO.NUEVO, ESTADO.EN_ATENCION, ESTADO.VISITA], limite: MAX_ABIERTOS })]);
  const lista = await ticketService._conSemaforo(filas, config, ahora);
  const sinTomar = lista.filter(t => t.estado === ESTADO.NUEVO).length;
  const vencidos = lista.filter(t => t.semaforo && t.semaforo.situacion === 'vencido').length;
  for (const t of equipo.filter(e => !e.ausente)) {
    await avisos.resumen([t.id], `Resumen de hoy: ${sinTomar} sin tomar, ${vencidos} vencidos y ${t.visitas_hoy} visitas tuyas.`);
  }
  return true;
}

// Cada paso va por separado: si uno falla, los siguientes igual corren.
async function paso(nombre, accion) {
  try { return await accion(); } catch (error) {
    console.error(`[CierreTickets] No se pudo ${nombre}:`, error.message);
    return null;
  }
}

async function revisar() {
  const n = await paso('cerrar', () => cerrarVencidos());
  if (n) console.log(`[CierreTickets] Cerrados por falta de respuesta: ${n}.`);
  await paso('avisar los plazos', () => avisarPlazos());
  await paso('vencer los pases', () => vencerPases());
  await paso('enviar el resumen', () => resumenDiario());
}

function iniciar() {
  db.listo.then(revisar, () => {});
  setInterval(revisar, INTERVALO_MS);
}

module.exports = { iniciar, revisar, cerrarVencidos, avisarPlazos, vencerPases, resumenDiario };
