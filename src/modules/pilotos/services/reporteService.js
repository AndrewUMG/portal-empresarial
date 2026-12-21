// src/modules/pilotos/services/reporteService.js
// Reportes: una sola respuesta con todo lo que cada persona puede ver. El piloto no tiene reportes.
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idOpcional } = require('../../../core/utils/validar');
const reportes = require('../repositories/reporteRepository');
const personal = require('../repositories/personalRepository');
const alcance = require('./alcanceService');
const { fechaValida, sumar } = require('../fechas');
const { FUNCION } = require('../constantes');

const MAX_DIAS = 366;
const USOS = ['empresa', 'propio', 'externo', 'sin_definir'];
const dias = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;
const num = (filas, ...campos) => filas.map(f => { const o = { ...f }; campos.forEach(c => { o[c] = Number(o[c] || 0); }); return o; });

function totales(r) {
  const ok = r.completada || 0; const no = r.no_completada || 0;
  const total = Object.values(r).reduce((s, n) => s + n, 0);
  return { total, completadas: ok, noCompletadas: no, canceladas: r.cancelada || 0, abiertas: (r.por_revisar || 0) + (r.devuelta || 0) + (r.asignada || 0) + (r.en_ruta || 0),
    porcentajeCompletadas: ok + no ? Math.round((ok / (ok + no)) * 1000) / 10 : null };
}

class ReporteService {
  async generar(usuario, q) {
    const persona = await alcance.persona(usuario);
    if (!persona.administrador && (!persona.funcion || persona.funcion === 'piloto')) throw new ErrorDeNegocio('No tienes una función activa en el módulo.', 403);
    const desde = fechaValida(q.desde, 'Elige la fecha inicial.');
    const hasta = fechaValida(q.hasta, 'Elige la fecha final.');
    if (hasta < desde) throw new ErrorDeNegocio('La fecha final no puede ser anterior a la inicial.', 400);
    if (dias(desde, hasta) > MAX_DIAS) throw new ErrorDeNegocio('El periodo puede tener hasta un año.', 400);
    const pedidas = String(q.sedes || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
    const sedes = alcance.recortar(persona, pedidas.length ? pedidas : null);
    if (!sedes.length) throw new ErrorDeNegocio('No tienes sedes para este reporte.', 403);
    const tipoPiloto = ['interno', 'externo'].includes(q.tipo_piloto) ? q.tipo_piloto : null;
    const uso = USOS.includes(q.uso) ? q.uso : null;
    const f = {
      sedes, desde, hasta, tipoPiloto, piloto: idOpcional(q.piloto), tipo: idOpcional(q.tipo),
      // El departamento solo ve su departamento.
      departamento: persona.funcion === FUNCION.DEPARTAMENTO ? persona.departamentoId : idOpcional(q.depto)
    };
    // En un periodo en curso se compara contra los mismos días del anterior.
    const hoy = await personal.hoy();
    const hastaEfectivo = hasta > hoy ? hoy : hasta;
    const n = hastaEfectivo >= desde ? dias(desde, hastaEfectivo) : 0;
    const actual = { ...f, hasta: hastaEfectivo < desde ? desde : hastaEfectivo };
    const previo = { ...f, desde: sumar(desde, -n), hasta: sumar(desde, -1) };
    const [res, resComparable, resPrevio, zonas, pilotos, tipos, sedesFilas, rutas] = await Promise.all([
      reportes.resumen(f), n && hastaEfectivo !== hasta ? reportes.resumen(actual) : null, n ? reportes.resumen(previo) : {}, reportes.zonas(f), reportes.pilotos(f), reportes.tipos(f), reportes.sedes(f), reportes.vehiculos(f)
    ]);
    const detalle = num(rutas.filter(r => (!uso || r.uso === uso) && (!q.vehiculo || String(r.vehiculo_id) === String(q.vehiculo))), 'tareas');
    const porUso = Object.fromEntries(USOS.map(u => [u, detalle.filter(r => r.uso === u).length]));
    const porVehiculo = {};
    detalle.filter(r => r.vehiculo_id).forEach((r) => {
      const k = r.vehiculo_id;
      porVehiculo[k] = porVehiculo[k] || { vehiculo: r.vehiculo, placa: r.placa, uso: r.uso, rutas: 0, tareas: 0 };
      porVehiculo[k].rutas += 1; porVehiculo[k].tareas += r.tareas;
    });
    return {
      periodo: { desde, hasta, comparaCon: n ? { desde: previo.desde, hasta: previo.hasta } : null },
      resumen: totales(res), comparable: resComparable ? totales(resComparable) : null, anterior: n ? totales(resPrevio) : null,
      zonas: num(zonas, 'visitas', 'completadas'), pilotos: num(pilotos, 'tareas', 'dias', 'completadas', 'no_completadas'), tipos: num(tipos, 'tareas'), sedes: num(sedesFilas, 'tareas'),
      vehiculos: { rutas: detalle.length, porUso, porVehiculo: Object.values(porVehiculo).sort((a, b) => b.rutas - a.rutas), detalle }
    };
  }
}

module.exports = new ReporteService();
