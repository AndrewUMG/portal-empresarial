// public/modules/pilotos/js/views/miRuta.js
// «Mi ruta»: la pantalla del piloto con acceso, pensada para el teléfono. Solo ve lo suyo; el servidor lo vuelve a exigir.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { confirmar } from '../components/modal.js';
import { chip, aviso, plural, titulo } from './piezas.js';
import { boton, vacio } from './estados.js';
import { chipEstado } from './solicitudes.js';
import { abrirResultado } from './resultados.js';
import { hoyISO, sumarDias, diaMes, diaSemana, mayuscula } from '../utils/formato.js';

const ABIERTA = ['asignada', 'en_ruta'];

export async function mostrarMiRuta(cont, persona, ctx) {
  const vista = { fecha: hoyISO() };

  const dato = (nombre, texto) => (texto ? h('li', {}, icono(nombre), h('span', { text: texto })) : null);

  function tarea(t, i, hoy) {
    const abierta = ABIERTA.includes(t.estado);
    const puedeCerrar = abierta && t.fecha <= hoy;
    const telefono = t.telefono ? h('a', { class: 'plt-mi-telefono', href: `tel:${t.telefono.replace(/[^\d+]/g, '')}` }, icono('call-outline'), ` ${t.telefono}`) : null;
    return h('li', { class: `plt-mi-tarea${abierta ? '' : ' plt-mi-tarea--cerrada'}` },
      h('div', { class: 'plt-mi-cab' },
        h('span', { class: `plt-orden${abierta ? '' : t.estado === 'completada' ? ' plt-orden--ok' : ' plt-orden--no'}`, 'aria-hidden': 'true', text: abierta ? String(i + 1) : (t.estado === 'completada' ? '✓' : '✕') }),
        h('div', { class: 'plt-mi-titulo' }, h('strong', { text: t.lugar }), h('small', { text: t.tipo })),
        chipEstado(t.estado)),
      h('ul', { class: 'plt-mi-datos' },
        dato('location-outline', [t.direccion, t.zona].filter(Boolean).join(' · ')),
        dato('time-outline', t.hora_limite ? `Antes de ${t.hora_limite}` : ''),
        dato('person-outline', t.contacto),
        dato('document-text-outline', t.numero_orden ? `Orden ${t.numero_orden}` : ''),
        dato('cash-outline', t.monto !== null && t.monto !== undefined ? `Monto ${t.monto}` : ''),
        dato('information-circle-outline', t.instrucciones)),
      telefono,
      t.urgente && abierta ? chip('Urgente', 'alerta') : null,
      puedeCerrar ? boton('Registrar resultado', () => abrirResultado(ctx, t, cargar), true, { class: 'btn btn--primary plt-mi-resultado' }) : null);
  }

  async function cargar() {
    const d = await api.miRuta(vista.fecha);
    const abierta = d.salidas.find(s => !s.hora_regreso);
    const esHoy = d.fecha === d.hoy;
    const asignadas = d.tareas.filter(t => t.estado === 'asignada').length;
    const abiertas = d.tareas.filter(t => ABIERTA.includes(t.estado));
    const salida = esHoy && !abierta && asignadas ? boton('Marcar salida', async () => {
      if (!await confirmar({ titulo: 'Marcar tu salida', mensaje: `${plural(asignadas, 'tarea pasa', 'tareas pasan')} a «En ruta» y queda guardada la hora de salida.`, aceptar: 'Marcar salida' })) return;
      try { await api.salida(d.piloto.id, d.fecha); ctx.aviso('Salida registrada.'); } catch (e) { window.toast?.error('No se pudo', e.message); }
      await cargar();
    }, true, { class: 'btn btn--primary plt-mi-gran' }) : null;
    const regreso = esHoy && abierta ? boton('Marcar regreso', async () => {
      const pend = abiertas.length;
      if (!await confirmar({ titulo: 'Marcar tu regreso', mensaje: pend ? `Te quedan ${plural(pend, 'tarea', 'tareas')} sin resultado: volverán a «Asignada» y el encargado las cierra o las reasigna.` : 'Queda guardada la hora de regreso.', aceptar: 'Marcar regreso' })) return;
      try { await api.regreso(d.piloto.id, d.fecha); ctx.aviso('Regreso registrado.'); } catch (e) { window.toast?.error('No se pudo', e.message); }
      await cargar();
    }, true, { class: 'btn btn--primary plt-mi-gran' }) : null;
    const dias = h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'Día' }, [d.hoy, sumarDias(d.hoy, 1)].map((f, i) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(f === d.fecha), class: `plt-filtro${f === d.fecha ? ' plt-filtro--activo' : ''}`,
      onclick: () => { vista.fecha = f; cargar(); }
    }, i === 0 ? 'Hoy' : 'Mañana')));
    const tratadas = abierta ? `salí a las ${abierta.hora_salida}, sigues en ruta` : (d.salidas.length ? `último regreso ${d.salidas[d.salidas.length - 1].hora_regreso}` : '');
    montar(cont,
      titulo('Mi ruta', `${mayuscula(diaSemana(d.fecha))} ${diaMes(d.fecha)} · ${d.piloto.sede}`),
      dias,
      d.vehiculo ? h('div', { class: 'plt-vehiculo' }, icono('car-outline'), h('span', { text: `${d.vehiculo.nombre || d.vehiculo.tipo} · ${d.vehiculo.placa}` })) : null,
      d.vehiculo && d.vehiculo.aviso && d.vehiculo.aviso.nivel !== 'verde' ? aviso(d.vehiculo.aviso.mensaje, d.vehiculo.aviso.nivel === 'rojo' ? 'alerta' : 'atencion') : null,
      d.recomendacion ? aviso(`Recomendación del encargado: ${d.recomendacion}`) : null,
      tratadas ? h('p', { class: 'plt-salidas' }, icono('time-outline'), ` ${tratadas}`) : null,
      salida, regreso,
      d.tareas.length
        ? h('ol', { class: 'plt-mi-lista' }, [...abiertas, ...d.tareas.filter(t => !ABIERTA.includes(t.estado))].map((t, i) => tarea(t, i, d.hoy)))
        : vacio({ icono: 'checkmark-done-outline', titulo: 'Sin tareas este día', texto: 'Cuando el encargado te asigne una tarea aparecerá aquí.' }));
  }

  await cargar();
  return vista;
}
