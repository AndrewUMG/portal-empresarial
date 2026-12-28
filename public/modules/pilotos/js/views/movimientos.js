// public/modules/pilotos/js/views/movimientos.js
// Registro de cambios: quién hizo qué y cuándo. El administrador ve todo; encargado y gerente, sus sedes.
import { h, montar, sinRebote } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { cabecera, doble, tabla } from './piezas.js';
import { boton, vacio, cargando } from './estados.js';
import { fechaHora } from '../utils/formato.js';

export async function mostrarMovimientos(cont) {
  const filtros = { q: '', desde: '', hasta: '' };
  let pagina = 1;
  let filas = [];
  let total = 0;
  let porPagina = 50;
  const zona = h('div', {});

  const buscador = h('input', { type: 'search', class: 'plt-buscador', placeholder: 'Buscar por persona o texto…', 'aria-label': 'Buscar movimientos' });
  const desde = h('input', { type: 'date', class: 'plt-select-filtro', 'aria-label': 'Desde' });
  const hasta = h('input', { type: 'date', class: 'plt-select-filtro', 'aria-label': 'Hasta' });
  const cargar = async (mas) => {
    if (!mas) pagina = 1;
    const r = await api.movimientos({ ...filtros, pagina });
    filas = mas ? [...filas, ...r.filas] : r.filas;
    total = r.total;
    porPagina = r.porPagina || porPagina;
    pintar();
  };
  const aplicar = sinRebote(() => { filtros.q = buscador.value.trim(); filtros.desde = desde.value; filtros.hasta = hasta.value; cargar(false).catch(e => window.toast?.error('No se pudo cargar', e.message)); }, 350);
  [buscador, desde, hasta].forEach(c => c.addEventListener('input', aplicar));

  function pintar() {
    montar(zona, filas.length
      ? [
        ...tabla('Movimientos', [['Fecha', m => fechaHora(m.fecha)], ['Persona', m => m.usuario], ['Sede', m => m.sede || 'General'], ['Movimiento', m => m.accion]], filas, {
          acciones: () => [],
          tarjeta: m => [h('div', { class: 'plt-tarjeta-fila' }, doble(m.usuario, m.sede || 'General'), h('span', { class: 'plt-tenue', text: fechaHora(m.fecha) })), h('p', { text: m.accion })]
        }),
        filas.length < total ? boton('Cargar más', async (e) => { e.target.disabled = true; pagina += 1; try { await cargar(true); } catch (err) { pagina -= 1; window.toast?.error('No se pudo cargar', err.message); e.target.disabled = false; } }, false, { class: 'btn btn--ghost plt-cargar-mas' }) : null,
        h('p', { class: 'plt-tenue', text: `${filas.length} de ${total} movimientos` })
      ]
      : vacio({ icono: 'time-outline', titulo: 'No hay movimientos', texto: 'Aquí aparecerán los cambios que se hagan en el módulo.' }));
  }

  montar(cont, h('div', { class: 'plt-pagina-titulo' }, h('div', {}, h('h1', { text: 'Movimientos' }), h('p', { text: 'Registro de los cambios del módulo.' }))),
    h('div', { class: 'plt-filtros plt-filtros--fechas' }, buscador,
      h('label', { class: 'plt-fecha-campo' }, h('span', { text: 'Desde' }), desde), h('label', { class: 'plt-fecha-campo' }, h('span', { text: 'Hasta' }), hasta)), zona);
  montar(zona, cargando());
  await cargar(false);
  return {};
}
