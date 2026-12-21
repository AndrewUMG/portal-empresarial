// public/modules/pilotos/js/views/asignacion.js
// Asignación del día: por revisar a la izquierda, una tarjeta por piloto con su ruta, orden sugerido, recomendación y vehículo.
// El gerente solo mira. Una licencia que no corresponde al vehículo avisa, pero no impide guardarlo.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { area } from '../components/campos.js';
import { abrirHoja } from '../components/modal.js';
import { cabecera, chip, doble, aviso, plural } from './piezas.js';
import { boton, vacio, cargando } from './estados.js';
import { hoyISO, sumarDias, diaMes, diaSemana, mayuscula } from '../utils/formato.js';
import { chipEstado, abrirDetalle } from './solicitudes.js';
import { abrirResultado, abrirHojaDeRuta } from './resultados.js';

const vista = { sede: '', fecha: '' };
const NIVEL = { rojo: 'alerta', amarillo: 'atencion', verde: 'exito' };

export async function mostrarAsignacion(cont, persona, base) {
  const ctx = { ...base, persona };
  const cat = await api.catalogos();
  const sedes = cat.sedes.filter(s => persona.sedes.includes(s.id));
  if (!sedes.length) { montar(cont, vacio({ icono: 'business-outline', titulo: 'Sin sedes asignadas', texto: 'Pide a quien administra el módulo que te asigne una sede.' })); return {}; }
  if (!sedes.some(s => String(s.id) === vista.sede)) vista.sede = String(sedes[0].id);
  vista.fecha = vista.fecha || hoyISO();
  const gestiona = persona.administrador || (persona.funcion === 'encargado' && persona.sedes.includes(Number(vista.sede)));
  const zona = h('div', {});
  const cuerpo = h('div', {});

  const cargar = async () => {
    montar(cuerpo, cargando());
    const datos = await api.asignacion(vista.sede, vista.fecha);
    pintar(datos);
  };

  function encabezado() {
    const sedesChips = sedes.length < 2 ? null : h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'Sede' }, sedes.map(s => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(String(s.id) === vista.sede), class: `plt-filtro${String(s.id) === vista.sede ? ' plt-filtro--activo' : ''}`,
      onclick: () => { vista.sede = String(s.id); encabezado(); cargar(); }
    }, s.nombre)));
    const entrada = h('input', { type: 'date', class: 'plt-fecha', value: vista.fecha, 'aria-label': 'Día' });
    entrada.addEventListener('change', () => { if (entrada.value) { vista.fecha = entrada.value; encabezado(); cargar(); } });
    const mover = (n) => () => { vista.fecha = sumarDias(vista.fecha, n); encabezado(); cargar(); };
    montar(zona, cabecera('Asignación', gestiona ? 'Asigna tareas, ordena la ruta de cada piloto y define su vehículo.' : 'Así está organizado el día en tus sedes.'),
      h('div', { class: 'plt-dia-barra' },
        boton('‹', mover(-1), false, { 'aria-label': 'Día anterior' }), entrada, boton('›', mover(1), false, { 'aria-label': 'Día siguiente' }),
        boton('Hoy', () => { vista.fecha = hoyISO(); encabezado(); cargar(); }, false),
        h('strong', { class: 'plt-dia-texto', text: `${mayuscula(diaSemana(vista.fecha))} ${diaMes(vista.fecha)}` })), sedesChips);
  }

  function tareaEnRuta(t, i, lista, p, moverTarea) {
    const abierta = ['asignada', 'en_ruta'].includes(t.estado);
    return h('li', { class: 'plt-ruta-tarea' },
      h('span', { class: 'plt-orden', text: abierta ? String(i + 1) : '✓' }),
      h('button', { type: 'button', class: 'plt-enlace', onclick: () => abrirDetalle(ctx, t.id, cargar) }, doble(`${t.tipo} · ${t.lugar}`, `${t.zona}${t.hora_limite ? ` · antes de ${t.hora_limite}` : ''}`)),
      chipEstado(t.estado),
      gestiona && abierta && t.fecha <= hoyISO() ? boton('Resultado', () => abrirResultado(ctx, t, cargar), false) : null,
      gestiona && abierta ? h('span', { class: 'plt-botones' },
        h('button', { type: 'button', class: 'plt-icono-boton', 'aria-label': 'Subir', disabled: i === 0, onclick: () => moverTarea(i, -1) }, icono('chevron-up-outline')),
        h('button', { type: 'button', class: 'plt-icono-boton', 'aria-label': 'Bajar', disabled: i === lista.length - 1, onclick: () => moverTarea(i, 1) }, icono('chevron-down-outline'))) : null);
  }

  function tarjetaPiloto(p) {
    let orden = p.tareas.filter(t => ['asignada', 'en_ruta'].includes(t.estado));
    const cerradas = p.tareas.filter(t => !['asignada', 'en_ruta'].includes(t.estado));
    let sucio = false;
    const lista = h('ol', { class: 'plt-ruta' });
    const recom = area('Recomendación para el piloto', { max: 300, valor: p.recomendacion || '', filas: 2, placeholder: 'Ej.: salir temprano; el cobro es primero.' });
    recom.control.disabled = !gestiona;
    const guardar = boton('Guardar orden', async () => {
      try {
        await api.ordenarRuta(p.id, vista.fecha, { ids: orden.map(t => t.id), recomendacion: recom.valor() });
        ctx.aviso('Ruta guardada.'); await cargar();
      } catch (e) { window.toast?.error('No se pudo guardar', e.message); if (e.status === 409) await cargar(); }
    }, true, { hidden: true });
    const pintarLista = () => {
      montar(lista, [...orden, ...cerradas].map((t, i) => tareaEnRuta(t, i, orden, p, (idx, d) => {
        const j = idx + d; [orden[idx], orden[j]] = [orden[j], orden[idx]]; sucio = true; guardar.hidden = false; pintarLista();
      })));
    };
    recom.control.addEventListener('input', () => { guardar.hidden = false; });
    pintarLista();
    const v = p.vehiculo;
    const abierta = p.salidas.find(s => !s.hora_regreso);
    const esHoy = vista.fecha === hoyISO();
    const registrar = async (fn, mensaje) => { try { await fn(); ctx.aviso(mensaje); await cargar(); } catch (e) { window.toast?.error('No se pudo registrar', e.message); await cargar().catch(() => {}); } };
    const salidaBtn = gestiona && esHoy && !abierta && orden.some(t => t.estado === 'asignada') ? boton('Registrar salida', () => registrar(() => api.salida(p.id, vista.fecha), 'Salida registrada.'), false) : null;
    const regresoBtn = gestiona && abierta ? boton('Registrar regreso', () => registrar(() => api.regreso(p.id, vista.fecha), 'Regreso registrado.'), false) : null;
    return h('section', { class: 'plt-card plt-piloto-tarjeta' },
      h('div', { class: 'plt-piloto-cab' }, doble(p.nombre, `${plural(orden.length, 'tarea abierta', 'tareas abiertas')}${p.externo ? ' · Externo' : ''}`),
        gestiona ? boton(v ? 'Cambiar vehículo' : 'Elegir vehículo', () => elegirVehiculo(p), false) : null),
      p.salidas.length ? h('p', { class: 'plt-tenue', text: p.salidas.map(s => `Salida ${s.hora_salida || '—'} · ${s.hora_regreso ? `regreso ${s.hora_regreso}` : 'en ruta'}`).join(' | ') }) : null,
      h('div', { class: 'plt-botones' }, salidaBtn, regresoBtn, p.tareas.length ? boton('Hoja de ruta', () => abrirHojaDeRuta(p, vista.fecha), false) : null),
      h('div', { class: 'plt-vehiculo' }, icono('car-outline'), v ? h('span', {}, `${v.nombre} · ${v.placa}${v.propio ? ' (propio)' : ''} `, chip(v.aviso.mensaje, NIVEL[v.aviso.nivel])) : h('span', { class: 'plt-tenue', text: 'Sin vehículo definido' })),
      p.tareas.length ? lista : h('p', { class: 'plt-tenue', text: 'Sin tareas este día.' }),
      p.tareas.length ? recom.el : null, guardar);
  }

  function elegirVehiculo(p) {
    const contenido = h('div', { class: 'plt-formulario-hoja' }, cargando());
    const dlg = abrirHoja({ titulo: `Vehículo de ${p.nombre}`, subtitulo: `${mayuscula(diaSemana(vista.fecha))} ${diaMes(vista.fecha)}`, contenido, acciones: [] });
    api.vehiculosDisponibles(p.id, vista.fecha).then((lista) => {
      const elegir = async (id) => {
        try { const r = await api.vehiculoDeRuta(p.id, vista.fecha, id); dlg.cerrar(); ctx.aviso(r.aviso && r.aviso.nivel !== 'verde' ? `Guardado. Ojo: ${r.aviso.mensaje}` : 'Vehículo definido.'); await cargar(); }
        catch (e) { dlg.mostrarError(e.message); }
      };
      montar(contenido, !lista.length ? vacio({ icono: 'car-outline', titulo: 'No hay vehículos', texto: 'Registra uno en Administración → Vehículos.' }) : h('ul', { class: 'plt-lista-elegir' }, lista.map(v => {
        const bloqueado = v.enTaller || v.enUso;
        return h('li', {}, h('button', { type: 'button', class: 'plt-opcion', disabled: bloqueado, onclick: () => elegir(v.id) },
          doble(`${v.nombre} · ${v.placa}`, `${v.tipo}${v.propio ? ' · propio' : ''}`),
          bloqueado ? chip(v.enTaller ? 'En taller' : 'En otra ruta ese día', 'neutro') : chip(v.aviso.mensaje, NIVEL[v.aviso.nivel])));
      })), p.vehiculo ? boton('Quitar vehículo', () => elegir(null), false) : null);
    }).catch(e => dlg.mostrarError(e.message));
  }

  function pintar(datos) {
    const pendientes = h('section', { class: 'plt-card plt-pendientes' }, h('h3', { text: `Por revisar (${datos.porRevisar.length})` }),
      datos.porRevisar.length ? h('ul', { class: 'plt-lista-elegir' }, datos.porRevisar.map(t => h('li', {}, h('button', { type: 'button', class: 'plt-opcion', onclick: () => abrirDetalle(ctx, t.id, cargar) },
        doble(`${t.tipo} · ${t.lugar}`, `${t.zona} · ${diaMes(t.fecha)}${t.departamento ? ` · ${t.departamento}` : ''}`), t.urgente ? chip('Urgente', 'alerta') : null)))) : h('p', { class: 'plt-tenue', text: 'No hay solicitudes esperando.' }));
    montar(cuerpo, h('div', { class: 'plt-asignacion' }, pendientes,
      h('div', { class: 'plt-pilotos' }, datos.pilotos.length ? datos.pilotos.map(tarjetaPiloto) : vacio({ icono: 'people-outline', titulo: 'No hay pilotos disponibles este día', texto: 'Registra pilotos o contrata externos para esta fecha.' }))));
  }

  encabezado();
  montar(cont, zona, cuerpo);
  await cargar();
  return {};
}
