// public/modules/pilotos/js/views/reportes.js
// Reportes del periodo: tarjetas, zonas, carga por piloto, tipos, sedes y vehículos. Se exportan a CSV (abre en Excel).
import { h, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, select } from '../components/campos.js';
import { titulo, tabla, doble, chip, plural } from './piezas.js';
import { boton, vacio, cargando } from './estados.js';
import { hoyISO, sumarDias } from '../utils/formato.js';

const USO = { empresa: 'Empresa', propio: 'Propio', externo: 'Externo', sin_definir: 'Sin definir' };
const filtro = { desde: '', hasta: '', sede: '', tipoPiloto: '', tipo: '', depto: '' };

// Semana en curso: lunes a domingo.
function semana() {
  const hoy = hoyISO();
  const dia = new Date(`${hoy}T00:00:00Z`).getUTCDay();
  const lunes = sumarDias(hoy, -((dia + 6) % 7));
  return [lunes, sumarDias(lunes, 6)];
}

const celdaCsv = (v) => { const t = String(v ?? ''); return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
function descargar(nombre, columnas, filas) {
  const texto = `\ufeff${[columnas.map(c => c[0]).join(','), ...filas.map(f => columnas.map(c => celdaCsv(c[1](f))).join(','))].join('\r\n')}`;
  const enlace = h('a', { href: URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' })), download: nombre });
  document.body.appendChild(enlace); enlace.click(); enlace.remove();
}

const tarjeta = (titulo, valor, detalle) => h('div', { class: 'plt-card plt-metrica' }, h('small', { text: titulo }), h('strong', { text: String(valor) }), detalle ? h('span', { class: 'plt-tenue', text: detalle }) : null);

function seccion(titulo, columnas, filas, archivo, vacioTexto) {
  return h('section', { class: 'plt-card plt-reporte' },
    h('div', { class: 'plt-panel-cab' }, h('h3', { text: titulo }), filas.length ? boton('Exportar CSV', () => descargar(archivo, columnas, filas), false) : null),
    filas.length ? tabla(titulo, columnas.map(([t, fn]) => [t, f => String(fn(f) ?? '')]), filas, { acciones: () => [], tarjeta: f => h('div', {}, columnas.map(([t, fn]) => h('p', {}, h('strong', { text: `${t}: ` }), String(fn(f) ?? '')))) }) : h('p', { class: 'plt-tenue', text: vacioTexto || 'Sin datos en este periodo.' }));
}

export async function mostrarReportes(cont, persona) {
  const cat = await api.catalogos();
  const sedes = cat.sedes.filter(s => persona.sedes.includes(s.id));
  if (!filtro.desde) [filtro.desde, filtro.hasta] = semana();
  const zona = h('div', { class: 'plt-zona' });
  const cuerpo = h('div', {});

  const cargar = async () => {
    montar(cuerpo, cargando());
    try { pintar(await api.reportes({ desde: filtro.desde, hasta: filtro.hasta, sedes: filtro.sede, tipo_piloto: filtro.tipoPiloto, tipo: filtro.tipo, depto: filtro.depto })); }
    catch (e) { montar(cuerpo, vacio({ icono: 'alert-circle-outline', titulo: 'No se pudo generar el reporte', texto: e.message })); }
  };

  const desde = linea('Desde', { tipo: 'date', valor: filtro.desde });
  const hasta = linea('Hasta', { tipo: 'date', valor: filtro.hasta });
  const sede = select('Sede', sedes.map(s => ({ valor: s.id, texto: s.nombre })), { vacio: 'Todas', valor: filtro.sede });
  const tipoPiloto = select('Tipo de piloto', [{ valor: 'interno', texto: 'De la empresa' }, { valor: 'externo', texto: 'Externos' }], { vacio: 'Todos', valor: filtro.tipoPiloto });
  const tipo = select('Tipo de tarea', cat.tipos.map(t => ({ valor: t.id, texto: t.nombre })), { vacio: 'Todos', valor: filtro.tipo });
  const depto = select('Departamento', cat.departamentos.map(d => ({ valor: d.id, texto: d.nombre })), { vacio: 'Todos', valor: filtro.depto });
  const aplicar = () => {
    Object.assign(filtro, { desde: desde.valor(), hasta: hasta.valor(), sede: sede.valor(), tipoPiloto: tipoPiloto.valor(), tipo: tipo.valor(), depto: depto.valor() });
    cargar();
  };
  const esDepto = persona.funcion === 'departamento';
  montar(zona, titulo('Reportes', 'Tareas, zonas, pilotos y vehículos del periodo. El periodo usa la fecha programada.'),
    h('div', { class: 'plt-card plt-barra' },
      h('div', { class: 'plt-filtros-reporte' }, desde.el, hasta.el, sedes.length > 1 ? sede.el : null, tipoPiloto.el, tipo.el, esDepto ? null : depto.el),
      h('div', { class: 'plt-botones plt-botones--filtro' }, boton('Esta semana', () => { [desde.control.value, hasta.control.value] = semana(); aplicar(); }, false), boton('Ver reporte', aplicar, true))));

  function pintar(d) {
    const r = d.resumen; const base = d.comparable || r;
    const comp = (valor, previo) => (d.anterior && previo !== null && previo !== undefined ? `Periodo anterior: ${previo}` : '');
    montar(cuerpo, h('div', { class: 'plt-metricas' },
      tarjeta('Tareas', r.total, comp(r.total, d.anterior && d.anterior.total)),
      tarjeta('Completadas', r.completadas, comp(0, d.anterior && d.anterior.completadas)),
      tarjeta('No completadas', r.noCompletadas, comp(0, d.anterior && d.anterior.noCompletadas)),
      tarjeta('% completadas', r.porcentajeCompletadas === null ? '—' : `${r.porcentajeCompletadas}%`, d.anterior && d.anterior.porcentajeCompletadas !== null ? `Periodo anterior: ${d.anterior.porcentajeCompletadas}%` : 'completadas ÷ (completadas + no completadas)'),
      tarjeta('Abiertas', r.abiertas, `${plural(r.canceladas, 'cancelada', 'canceladas')}`)),
    d.periodo.comparaCon ? h('p', { class: 'plt-tenue', text: `Comparación con ${d.periodo.comparaCon.desde} a ${d.periodo.comparaCon.hasta}${d.comparable ? ` · mismos días del periodo en curso: ${d.comparable.total} tareas` : ''}.` }) : null,
    seccion('Zonas más visitadas', [['Zona', f => `${f.nombre}${sedes.length > 1 || new Set(d.zonas.map(z => z.pais)).size > 1 ? ` (${f.pais})` : ''}`], ['Visitas', f => f.visitas], ['Completadas', f => f.completadas]], d.zonas, 'zonas.csv', 'Cuentan las tareas completadas y no completadas.'),
    seccion('Carga de trabajo por piloto', [['Piloto', f => `${f.nombre}${f.externo ? ' (externo)' : ''}`], ['Tareas', f => f.tareas], ['Días', f => f.dias], ['Completadas', f => f.completadas], ['No completadas', f => f.no_completadas]], d.pilotos, 'pilotos.csv'),
    seccion('Tipos de envío', [['Tipo', f => f.nombre], ['Tareas', f => f.tareas]], d.tipos, 'tipos.csv'),
    d.sedes.length > 1 ? seccion('Tareas por sede', [['Sede', f => `${f.nombre} (${f.pais})`], ['Tareas', f => f.tareas]], d.sedes, 'sedes.csv') : null,
    h('section', { class: 'plt-card plt-reporte' }, h('h3', { text: 'Uso de vehículos' }),
      h('div', { class: 'plt-chips' }, Object.entries(USO).map(([k, t]) => chip(`${t}: ${d.vehiculos.porUso[k]} ${d.vehiculos.porUso[k] === 1 ? 'ruta' : 'rutas'}`, k === 'sin_definir' && d.vehiculos.porUso[k] ? 'atencion' : 'neutro')))),
    seccion('Rutas por vehículo', [['Vehículo', f => `${f.vehiculo} · ${f.placa}`], ['Uso', f => USO[f.uso]], ['Rutas', f => f.rutas], ['Tareas', f => f.tareas]], d.vehiculos.porVehiculo, 'rutas_por_vehiculo.csv'),
    seccion('Detalle de asignaciones de vehículos', [['Fecha', f => f.fecha], ['Piloto', f => f.piloto], ['Sede', f => f.sede], ['Vehículo', f => (f.vehiculo ? `${f.vehiculo} · ${f.placa}` : 'Sin definir')], ['Uso', f => USO[f.uso]], ['Tareas', f => f.tareas], ['Salida', f => f.salida || ''], ['Regreso', f => f.regreso || '']], d.vehiculos.detalle, 'asignaciones_vehiculos.csv'));
  }
  montar(cont, zona, cuerpo);
  await cargar();
  return {};
}
