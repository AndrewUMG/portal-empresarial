// public/modules/pilotos/js/views/asignacion.js
// Asignación del día: por revisar a la izquierda, una tarjeta por piloto con su ruta, orden sugerido, recomendación y vehículo.
// El gerente solo mira. Una licencia que no corresponde al vehículo avisa, pero no impide guardarlo.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { area } from '../components/campos.js';
import { abrirHoja, confirmar } from '../components/modal.js';
import { ofrecerDeshacer } from '../components/deshacer.js';
import { titulo, chip, doble, plural } from './piezas.js';
import { boton, vacio, cargando } from './estados.js';
import { hoyISO, sumarDias, diaMes, diaSemana, mayuscula } from '../utils/formato.js';
import { chipEstado, abrirDetalle, elegirAsignacion } from './solicitudes.js';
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
  const zona = h('div', { class: 'plt-zona' });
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
    montar(zona, titulo('Asignación', gestiona ? 'Asigna tareas, ordena la ruta de cada piloto y define su vehículo.' : 'Así está organizado el día en tus sedes.'),
      h('div', { class: 'plt-card plt-barra plt-barra--dia' },
        h('div', { class: 'plt-dia-barra' },
          boton('‹', mover(-1), false, { 'aria-label': 'Día anterior' }), entrada, boton('›', mover(1), false, { 'aria-label': 'Día siguiente' }),
          boton('Hoy', () => { vista.fecha = hoyISO(); encabezado(); cargar(); }, false),
          h('strong', { class: 'plt-dia-texto', text: `${mayuscula(diaSemana(vista.fecha))} ${diaMes(vista.fecha)}` })), sedesChips));
  }

  function tareaEnRuta(t, i, lista, p, moverTarea) {
    const abierta = ['asignada', 'en_ruta'].includes(t.estado);
    return h('li', { class: 'plt-ruta-tarea' },
      h('span', { class: `plt-orden${abierta ? '' : t.estado === 'completada' ? ' plt-orden--ok' : ' plt-orden--no'}`, 'aria-hidden': 'true', text: abierta ? String(i + 1) : (t.estado === 'completada' ? '✓' : '✕') }),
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
    const fechaRuta = vista.fecha;
    const lista = h('ol', { class: 'plt-ruta' });
    const recom = area('Recomendación para el piloto', { max: 300, valor: p.recomendacion || '', filas: 2, placeholder: 'Ej.: salir temprano; el cobro es primero.' });
    recom.control.disabled = !gestiona;
    // El orden y la recomendación se guardan solos; «Deshacer» devuelve lo último guardado.
    const estadoGuardado = h('p', { class: 'plt-guardado', role: 'status', hidden: true });
    let guardado = { ids: orden.map(t => t.id), recom: p.recomendacion || '' };
    let temporizador = null;
    const mostrarEstado = (texto, deshacer) => {
      estadoGuardado.hidden = !texto;
      estadoGuardado.replaceChildren(...(texto ? [icono(deshacer ? 'checkmark-circle-outline' : 'sync-outline'), texto] : []));
      if (deshacer) {
        const volver = h('button', { type: 'button', class: 'plt-enlace-texto' }, 'Deshacer');
        volver.addEventListener('click', deshacer);
        estadoGuardado.append(volver);
      }
    };
    const guardarAhora = async () => {
      clearTimeout(temporizador);
      const actual = { ids: orden.map(t => t.id), recom: recom.valor() };
      if (actual.recom === guardado.recom && actual.ids.join() === guardado.ids.join()) return;
      const anterior = guardado;
      mostrarEstado('Guardando…');
      try {
        await api.ordenarRuta(p.id, fechaRuta, { ids: actual.ids, recomendacion: actual.recom });
        guardado = actual;
        mostrarEstado('Cambios guardados.', async () => {
          try { await api.ordenarRuta(p.id, fechaRuta, { ids: anterior.ids, recomendacion: anterior.recom }); await cargar(); ctx.aviso('Se deshizo el último cambio.'); }
          catch (e) { window.toast?.error('No se pudo deshacer', e.message); }
        });
      } catch (e) { mostrarEstado(''); window.toast?.error('No se pudo guardar', e.message); if (e.status === 409) await cargar(); }
    };
    const programar = (ms) => { clearTimeout(temporizador); temporizador = setTimeout(guardarAhora, ms); };
    const pintarLista = () => {
      montar(lista, [...orden, ...cerradas].map((t, i) => tareaEnRuta(t, i, orden, p, (idx, d) => {
        const j = idx + d; [orden[idx], orden[j]] = [orden[j], orden[idx]]; pintarLista(); programar(700);
      })));
    };
    recom.control.addEventListener('input', () => programar(1500));
    recom.control.addEventListener('change', guardarAhora);
    pintarLista();
    const v = p.vehiculo;
    const abierta = p.salidas.find(s => !s.hora_regreso);
    const esHoy = vista.fecha === hoyISO();
    const salidaBtn = gestiona && esHoy && !abierta && orden.some(t => t.estado === 'asignada') ? boton('Registrar salida', async () => {
      const n = orden.filter(t => t.estado === 'asignada').length;
      if (!await confirmar({ titulo: `Registrar la salida de ${p.nombre}`, mensaje: `${plural(n, 'tarea pasa', 'tareas pasan')} a «En ruta» y queda guardada la hora de salida. Podrás deshacerlo durante 15 minutos.`, aceptar: 'Registrar salida' })) return;
      try {
        await api.salida(p.id, vista.fecha); ctx.aviso('Salida registrada.'); await cargar();
        ofrecerDeshacer(`Salida de ${p.nombre} registrada.`, async () => { await api.deshacerSalida(p.id, vista.fecha); ctx.aviso('Se deshizo la salida.'); await cargar(); });
      } catch (e) { window.toast?.error('No se pudo registrar', e.message); await cargar().catch(() => {}); }
    }, false) : null;
    const regresoBtn = gestiona && abierta ? boton('Registrar regreso', async () => {
      const n = orden.filter(t => t.estado === 'en_ruta').length;
      if (!await confirmar({ titulo: `Registrar el regreso de ${p.nombre}`, mensaje: n ? `${plural(n, 'tarea sin resultado vuelve', 'tareas sin resultado vuelven')} a «Asignada». Antes puedes registrar sus resultados con el botón «Resultado». Podrás deshacerlo durante 15 minutos.` : 'Queda guardada la hora de regreso. Podrás deshacerlo durante 15 minutos.', aceptar: 'Registrar regreso' })) return;
      try {
        await api.regreso(p.id, vista.fecha); ctx.aviso('Regreso registrado.'); await cargar();
        ofrecerDeshacer(`Regreso de ${p.nombre} registrado.`, async () => { await api.deshacerRegreso(p.id, vista.fecha); ctx.aviso('Se deshizo el regreso.'); await cargar(); });
      } catch (e) { window.toast?.error('No se pudo registrar', e.message); await cargar().catch(() => {}); }
    }, false) : null;
    const cantidad = orden.length;
    return h('section', { class: 'plt-card plt-piloto-tarjeta' },
      h('div', { class: 'plt-piloto-cab' },
        h('div', { class: 'plt-piloto-id' }, h('span', { class: 'plt-avatar', 'aria-hidden': 'true', text: p.nombre.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase() }),
          doble(p.nombre, `${cantidad ? plural(cantidad, 'tarea abierta', 'tareas abiertas') : (p.tareas.length ? 'Todo cerrado' : 'Sin tareas')}${p.externo ? ' · Externo' : ''}`)),
        h('div', { class: 'plt-botones' }, salidaBtn, regresoBtn, p.tareas.length ? boton('Hoja de ruta', () => abrirHojaDeRuta(p, vista.fecha), false) : null)),
      h('div', { class: 'plt-vehiculo' }, icono('car-outline'),
        v ? h('span', { class: 'plt-vehiculo-dato' }, h('strong', { text: `${v.nombre} · ${v.placa}${v.propio ? ' (propio)' : ''}` }), chip(v.aviso.mensaje, NIVEL[v.aviso.nivel])) : h('span', { class: 'plt-tenue', text: 'Sin vehículo definido' }),
        gestiona ? boton(v ? 'Cambiar' : 'Elegir vehículo', () => elegirVehiculo(p), false, { class: 'btn btn--ghost plt-vehiculo-btn' }) : null),
      p.salidas.length ? h('p', { class: 'plt-salidas' }, icono('time-outline'), (p.salidas.length > 1 ? `${p.salidas.length} viajes · ` : '') + p.salidas.map((s, n) => `${p.salidas.length > 1 ? `Viaje ${n + 1}: ` : ''}salió ${s.hora_salida || '—'}, ${s.hora_regreso ? `regresó ${s.hora_regreso}` : 'sigue en ruta'}`).join(' · ')) : null,
      p.tareas.length ? lista : h('p', { class: 'plt-tenue plt-sin-tareas', text: gestiona ? 'Sin tareas este día. Asigna una desde "Por revisar".' : 'Sin tareas este día.' }),
      p.tareas.length ? recom.el : null, p.tareas.length ? estadoGuardado : null);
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
    // Primero lo urgente y lo más próximo; cada solicitud dice qué es, dónde y para cuándo, y se asigna desde ahí.
    const ordenadas = [...datos.porRevisar].sort((x, y) => (y.urgente - x.urgente) || String(x.fecha).localeCompare(String(y.fecha)));
    const hoy = hoyISO();
    const etiquetaFecha = (f) => (f === hoy ? 'Hoy' : f === sumarDias(hoy, 1) ? 'Mañana' : `${mayuscula(diaSemana(f))} ${diaMes(f)}`);
    const dato = (simbolo, texto) => h('span', { class: 'plt-pend-dato' }, icono(simbolo), texto);
    const solicitud = (t) => h('li', { class: `plt-pend${t.urgente ? ' plt-pend--urgente' : ''}` },
      h('button', { type: 'button', class: 'plt-pend-cuerpo', 'aria-label': `Ver ${t.tipo} · ${t.lugar}`, onclick: () => abrirDetalle(ctx, t.id, cargar) },
        h('span', { class: 'plt-pend-cab' }, h('strong', { class: 'plt-pend-titulo', text: t.tipo }), t.urgente ? chip('Urgente', 'alerta') : (t.fecha < hoy ? chip('Atrasada', 'atencion') : null)),
        h('span', { class: 'plt-pend-lugar', text: t.lugar }),
        h('span', { class: 'plt-pend-datos' }, dato('calendar-outline', etiquetaFecha(t.fecha)), t.zona ? dato('location-outline', t.zona) : null, t.departamento ? dato('people-outline', t.departamento) : null)),
      gestiona ? boton('Asignar', async () => { try { await elegirAsignacion(ctx, await api.tarea(t.id), cargar); } catch (e) { window.toast?.error('No se pudo abrir', e.message); } }, true, { class: 'btn btn--ghost btn--sm plt-pend-asignar' }) : null);
    const pendientes = h('details', { class: 'plt-card plt-pendientes', open: window.matchMedia('(min-width: 901px)').matches || (datos.porRevisar.length > 0 && datos.porRevisar.length < 3) },
      h('summary', {}, h('span', { class: 'plt-pendientes-icono', 'aria-hidden': 'true' }, icono('file-tray-full-outline')), h('span', { class: 'plt-pendientes-texto' }, h('h3', { text: 'Por revisar' }), h('small', { text: 'Esperan piloto' })), h('span', { class: `plt-contador${ordenadas.length ? '' : ' plt-contador--cero'}`, text: String(ordenadas.length) })),
      ordenadas.length ? h('ul', { class: 'plt-pendientes-lista' }, ordenadas.map(solicitud))
        : h('div', { class: 'plt-pendientes-vacio' }, icono('checkmark-done-outline'), h('strong', { text: 'Todo al día' }), h('span', { text: 'No hay solicitudes esperando piloto.' })));
    montar(cuerpo, h('div', { class: 'plt-asignacion' }, pendientes,
      h('div', { class: 'plt-pilotos' }, datos.pilotos.length ? datos.pilotos.map(tarjetaPiloto) : vacio({ icono: 'people-outline', titulo: 'No hay pilotos disponibles este día', texto: 'Registra pilotos o contrata externos para esta fecha.' }))));
  }

  encabezado();
  montar(cont, zona, cuerpo);
  await cargar();
  return {};
}
