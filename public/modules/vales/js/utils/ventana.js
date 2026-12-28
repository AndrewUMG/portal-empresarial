import { state } from '../state.js';
import { ROL, rolVista } from '../config/roles.js';
import { hoyMedianoche, isoLocal, parseIsoLocal, primerDiaDelMes, sumarDiaLocal } from './fechas.js';
import { lunesDeSemana } from '../components/barraPeriodoReportes.js';

// «Pendientes» existe solo en el Buzón de quien trabaja en un taller; Trabajo realizado conserva su propio período.
export const usaPendientes = () => state.vista === 'buzon' && [ROL.ENCARGADO_DISENO, ROL.DISENADOR].includes(rolVista(state.user));

export function ventanaActiva() {
  if (!usaPendientes()) return state.ventana;
  return state.ventanaBuzon || { tipo: 'todo', fecha: isoLocal(hoyMedianoche()), desde: '', hasta: '' };
}

// Traduce el período elegido en la barra a los parámetros que entiende el servidor (solo «mes» y «rango»):
// Hoy y Día viajan como un rango de un solo día, Semana como un rango de lunes a domingo.
export function aplicarVentanaAQuery(qs) {
  const { tipo, fecha, desde, hasta } = ventanaActiva();
  if (tipo === 'todo') { qs.set('ventana', 'todo'); return; }
  const f = (tipo === 'hoy' ? null : parseIsoLocal(fecha)) || hoyMedianoche();
  if (tipo === 'mes') {
    qs.set('ventana', 'mes');
    qs.set('fecha', isoLocal(primerDiaDelMes(f)));
    return;
  }
  let d = isoLocal(f);
  let h = d;
  if (tipo === 'semana') { const lunes = lunesDeSemana(f); d = isoLocal(lunes); h = isoLocal(sumarDiaLocal(lunes, 6)); }
  else if (tipo === 'rango') { d = desde; h = hasta; }
  qs.set('ventana', 'rango');
  qs.set('desde', d);
  qs.set('hasta', h);
}
