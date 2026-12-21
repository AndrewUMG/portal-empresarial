// public/modules/pilotos/js/views/solicitudes.js
// Solicitudes de tarea: lista por estado, formulario según el tipo, detalle con historial y las acciones que cada persona puede hacer.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, area, select, casilla, validar } from '../components/campos.js';
import { abrirHoja } from '../components/modal.js';
import { titulo, chip, doble, tabla, aviso } from './piezas.js';
import { boton, vacio, cargando } from './estados.js';
import { hoyISO, diaMes, diaSemana, mayuscula, fechaHora } from '../utils/formato.js';
import { sinRebote } from '../utils/dom.js';
import { abrirResultado, abrirReasignar } from './resultados.js';

const ESTADOS = {
  por_revisar: ['Por revisar', 'atencion'], devuelta: ['Devuelta', 'alerta'], asignada: ['Asignada', 'info'], en_ruta: ['En ruta', 'info'],
  completada: ['Completada', 'exito'], no_completada: ['No completada', 'alerta'], cancelada: ['Cancelada', 'neutro']
};
const FILTROS = [['abiertas', 'Abiertas'], ['por_revisar', 'Por revisar'], ['devuelta', 'Devueltas'], ['asignada,en_ruta', 'Asignadas'], ['completada,no_completada', 'Cerradas'], ['cancelada', 'Canceladas'], ['', 'Todas']];

const estado = { filtro: 'abiertas', sede: '', texto: '', pagina: 1 };

export const chipEstado = (e) => chip(...(ESTADOS[e] || [e, 'neutro']));
const fechaCorta = (f) => `${mayuscula(diaSemana(f))} ${diaMes(f)}`;
export const puedeCrear = (persona) => persona.administrador || ['encargado', 'departamento'].includes(persona.funcion);

function filaTarea(t) {
  return doble(`${t.tipo} · ${t.lugar}`, `${t.zona}${t.departamento ? ` · ${t.departamento}` : ' · Encargado de pilotos'}`);
}

/* ---------- Formulario ---------- */
// `tarea` se pasa al editar; `base` al crear a partir de otra (recoger devolución).
export async function abrirFormulario(ctx, { tarea, base, alGuardar }) {
  const cat = await api.catalogos();
  const persona = ctx.persona;
  const esEncargado = persona.administrador || persona.funcion === 'encargado';
  const sedes = cat.sedes.filter(s => persona.sedes.includes(s.id));
  // Sin sedes no hay a dónde enviar la solicitud: se avisa en vez de dejar el botón sin respuesta.
  if (!sedes.length) {
    window.toast?.error('Falta configurar una sede', persona.administrador ? 'Primero crea una sede en Administración → Sedes.' : 'No tienes una sede asignada. Pide al administrador que te la asigne.');
    return;
  }
  const origen = tarea || base || {};
  const sede = select('Sede', sedes.map(s => ({ valor: s.id, texto: s.nombre })), { vacio: null, valor: origen.sede_id || sedes[0].id, obligatorio: true });
  const depto = select('Departamento que lo pide', [], { vacio: 'Ninguno: lo pide la sede', ayuda: 'Elige el departamento si la solicitud es de uno; si no, déjalo así.' });
  const tipo = select('Tipo de tarea', cat.tipos.filter(t => t.activo || (tarea && t.id === tarea.tipo_id)).map(t => ({ valor: t.id, texto: t.nombre })), { valor: origen.tipo_id || '', obligatorio: true });
  const fecha = linea('Fecha', { tipo: 'date', obligatorio: true, valor: origen.fecha && origen.fecha >= hoyISO() ? origen.fecha : hoyISO() });
  fecha.control.min = hoyISO();
  const hora = linea('Hora límite', { tipo: 'time', valor: origen.hora_limite || '' });
  const urgente = casilla('Urgente', Boolean(origen.urgente));
  const punto = select('Punto de recolección', [], { obligatorio: true });
  const entregar = linea('Entregar en', { max: 120, valor: origen.entregar_en || '', ayuda: 'Si lo dejas vacío, se entrega en la sede que atiende.' });
  const lugar = linea('Lugar o cliente', { obligatorio: true, max: 120, valor: origen.lugar || '' });
  const zona = select('Zona o municipio', [], { obligatorio: true });
  const direccion = linea('Dirección', { obligatorio: true, max: 200, valor: origen.direccion || '' });
  const contacto = linea('Contacto', { max: 80, valor: origen.contacto || '' });
  const telefono = linea('Teléfono', { max: 30, tipo: 'tel', modo: 'tel', valor: origen.telefono || '' });
  const origenSede = linea('Origen', { obligatorio: true, max: 120, valor: origen.origen || '' });
  const monto = linea('Monto', { tipo: 'number', modo: 'decimal', valor: origen.monto ?? '' });
  const motivoDev = select('Motivo de la devolución', cat.motivosDevolucion.map(m => ({ valor: m.id, texto: m.nombre })), { valor: origen.motivo_devolucion_id || '', obligatorio: true });
  const numeroOrden = linea('Número de orden', { max: 40, valor: origen.numero_orden || '' });
  const instrucciones = area('Instrucciones', { max: 600, valor: origen.instrucciones || '', filas: 3 });
  const piloto = select('Asignar a un piloto ahora', [], { vacio: 'Dejar por revisar' });
  let pilotos = [];

  const tipoActual = () => cat.tipos.find(t => String(t.id) === tipo.valor()) || {};
  const sedeActual = () => cat.sedes.find(s => String(s.id) === sede.valor());
  const alternar = (campo, visible) => { campo.el.hidden = !visible; };

  function refrescar() {
    const t = tipoActual();
    const s = sedeActual();
    const idsDepto = cat.sedeDepartamentos.filter(x => String(x.sede_id) === sede.valor()).map(x => x.departamento_id);
    depto.opciones(cat.departamentos.filter(d => idsDepto.includes(d.id)).map(d => ({ valor: d.id, texto: d.nombre })), origen.departamento_id || depto.valor());
    zona.opciones(cat.zonas.filter(z => s && z.pais === s.pais).map(z => ({ valor: z.id, texto: z.nombre })), zona.valor() || origen.zona_id || '');
    punto.opciones(cat.puntos.filter(p => s && p.pais === s.pais).map(p => ({ valor: p.id, texto: p.nombre })), punto.valor() || origen.punto_id || '');
    alternar(punto, Boolean(t.usa_punto)); alternar(entregar, Boolean(t.usa_punto));
    alternar(lugar, !t.usa_punto); alternar(zona, !t.usa_punto); alternar(direccion, !t.usa_punto);
    alternar(origenSede, Boolean(t.usa_origen)); alternar(monto, Boolean(t.usa_monto)); alternar(motivoDev, Boolean(t.es_devolucion));
    alternar(depto, esEncargado);
    alternar(piloto, esEncargado && !tarea);
    secciones.forEach(({ caja, campos }) => { caja.hidden = campos.every(c => c.el.hidden); });
    if (esEncargado && !tarea) {
      const ofrecidos = pilotos.filter(p => String(p.sede_id) === sede.valor() && p.activo && (!p.externo || (p.contratado || []).includes(fecha.valor())));
      piloto.opciones(ofrecidos.map(p => ({ valor: p.id, texto: `${p.nombre}${p.externo ? ' (externo)' : ''}` })), piloto.valor());
    }
  }
  if (esEncargado && !tarea) pilotos = [...await api.pilotos(), ...await api.externos()];
  [sede, tipo, fecha].forEach(c => c.control.addEventListener('change', refrescar));
  // Cada bloque se rotula con lo que se llena en él; el que no aplica al tipo elegido se oculta.
  const bloque = (nombre, simbolo, campos) => {
    const caja = h('section', { class: 'plt-seccion' }, h('h3', { class: 'plt-seccion-titulo' }, icono(simbolo), nombre), h('div', { class: 'plt-grid-form' }, campos.map(c => c.el)));
    return { caja, campos };
  };
  const secciones = [
    bloque('Tarea', 'clipboard-outline', [sede, depto, tipo, fecha, hora, urgente]),
    bloque('Destino', 'location-outline', [punto, entregar, lugar, zona, direccion, origenSede]),
    bloque('Contacto', 'call-outline', [contacto, telefono]),
    bloque('Detalles', 'document-text-outline', [monto, motivoDev, numeroOrden, instrucciones]),
    bloque('Asignación', 'person-outline', [piloto])
  ];
  refrescar();
  if (origen.departamento_id) depto.poner(origen.departamento_id);
  const cuerpo = h('div', { class: 'plt-form-secciones' }, secciones.map(x => x.caja));
  abrirHoja({
    titulo: tarea ? `Editar solicitud #${tarea.id}` : (base ? 'Recoger devolución' : 'Nueva solicitud'), contenido: cuerpo, ancho: 'lg', alta: true,
    acciones: [{
      texto: tarea ? 'Guardar cambios' : 'Enviar solicitud', textoOcupado: 'Guardando…',
      alHacerClic: async () => {
        const t = tipoActual();
        const ok = validar([[tipo, 'Elige el tipo.'], [fecha, 'Elige la fecha.'],
          [punto, 'Elige el punto.', !t.usa_punto || Boolean(punto.valor())], [lugar, 'Escribe el lugar o cliente.', Boolean(t.usa_punto) || Boolean(lugar.valor())],
          [zona, 'Elige la zona.', Boolean(t.usa_punto) || Boolean(zona.valor())], [direccion, 'Escribe la dirección.', Boolean(t.usa_punto) || Boolean(direccion.valor())],
          [origenSede, 'Indica el origen.', !t.usa_origen || Boolean(origenSede.valor())], [motivoDev, 'Elige el motivo.', !t.es_devolucion || Boolean(motivoDev.valor())]]);
        if (!ok) return false;
        const datos = {
          sedeId: Number(sede.valor()), departamentoId: depto.valor() || null, tipoId: Number(tipo.valor()), fecha: fecha.valor(), horaLimite: hora.valor(), urgente: urgente.valor(),
          puntoId: punto.valor() || null, entregarEn: entregar.valor(), lugar: lugar.valor(), zonaId: zona.valor() || null, direccion: direccion.valor(), contacto: contacto.valor(),
          telefono: telefono.valor(), origen: origenSede.valor(), monto: monto.valor(), motivoDevolucionId: motivoDev.valor() || null, numeroOrden: numeroOrden.valor(),
          instrucciones: instrucciones.valor(), pilotoId: piloto.valor() || null, entregaOriginalId: base ? base.id : (tarea ? tarea.entrega_original_id : null)
        };
        if (tarea) await api.editarTarea(tarea.id, { ...datos, version: tarea.version }); else await api.crearTarea(datos);
        ctx.aviso(tarea ? 'Cambios guardados.' : 'Solicitud enviada.');
        await alGuardar();
      }
    }]
  });
}

/* ---------- Detalle y acciones ---------- */
function pedirMotivo(titulo, texto, obligatorio, enviar) {
  const motivo = area('Motivo', { max: 300, obligatorio, filas: 3 });
  abrirHoja({ titulo, contenido: h('div', {}, h('p', { class: 'plt-tenue', text: texto }), motivo.el), acciones: [{ texto: 'Confirmar', tipo: 'peligro',
    alHacerClic: async () => { if (!validar([[motivo, 'Escribe el motivo.', !obligatorio || Boolean(motivo.valor())]])) return false; await enviar(motivo.valor()); } }] });
}

export async function elegirAsignacion(ctx, t, alTerminar) {
  const sedeId = t.sede_id;
  const [internos, externos] = await Promise.all([api.pilotos(sedeId), api.externos(sedeId)]);
  const fecha = linea('Fecha', { tipo: 'date', valor: t.fecha }); fecha.control.min = hoyISO();
  const piloto = select('Piloto', [], { obligatorio: true });
  const pintar = () => piloto.opciones([...internos, ...externos].filter(p => p.activo && (!p.externo || (p.contratado || []).includes(fecha.valor())))
    .map(p => ({ valor: p.id, texto: `${p.nombre}${p.externo ? ' (externo)' : ''}${p.abiertas ? ` · ${p.abiertas} abiertas` : ''}` })), t.piloto_id || piloto.valor());
  fecha.control.addEventListener('change', pintar); pintar();
  abrirHoja({ titulo: t.piloto_id ? 'Reasignar tarea' : 'Asignar tarea', subtitulo: `${t.tipo} · ${t.lugar}`, contenido: h('div', { class: 'plt-formulario-hoja' }, piloto.el, fecha.el,
    t.piloto_sugerido ? aviso(`El departamento sugirió a ${t.piloto_sugerido}.`) : null),
  acciones: [{ texto: 'Asignar', alHacerClic: async () => {
    if (!validar([[piloto, 'Elige un piloto.']])) return false;
    await api.accionTarea(t.id, 'asignar', { pilotoId: Number(piloto.valor()), fecha: fecha.valor(), version: t.version });
    ctx.aviso('Tarea asignada.'); await alTerminar();
  } }] });
}

function elegirSede(ctx, t, cat, alTerminar) {
  const otras = cat.sedes.filter(s => s.id !== t.sede_id && s.pais === t.pais && s.activo);
  const sede = select('Sede que la atenderá', otras.map(s => ({ valor: s.id, texto: s.nombre })), { obligatorio: true });
  abrirHoja({ titulo: 'Pasar a otra sede', contenido: h('div', {}, aviso('Desde ese momento la ve el encargado de la otra sede.'), sede.el),
    acciones: [{ texto: 'Pasar', alHacerClic: async () => {
      if (!validar([[sede, 'Elige la sede.']])) return false;
      await api.accionTarea(t.id, 'pasar-sede', { sedeId: Number(sede.valor()), version: t.version });
      ctx.aviso('Solicitud pasada a otra sede.'); await alTerminar();
    } }] });
}

export async function abrirDetalle(ctx, id, alCambiar) {
  const t = await api.tarea(id);
  const p = t.permisos;
  const cierra = async () => { await alCambiar(); };
  const dato = (etiqueta, valor) => (valor ? h('div', { class: 'plt-dato' }, h('dt', { text: etiqueta }), h('dd', { text: valor })) : null);
  const hojaDetalle = abrirHoja({
    titulo: `Solicitud #${t.id}`, subtitulo: `${t.tipo} · ${t.sede}`, ancho: 'lg', alta: true, cancelar: 'Cerrar',
    contenido: h('div', { class: 'plt-detalle' },
      h('div', { class: 'plt-chips' }, chipEstado(t.estado), t.urgente ? chip('Urgente', 'alerta') : null, t.intento > 1 ? chip(`Intento ${t.intento}`, 'atencion') : null),
      h('dl', { class: 'plt-datos' }, [
        dato('Fecha', `${fechaCorta(t.fecha)}${t.hora_limite ? ` · antes de las ${t.hora_limite}` : ''}`), dato('Lugar', t.lugar), dato('Dirección', `${t.direccion} (${t.zona})`),
        dato('Contacto', [t.contacto, t.telefono].filter(Boolean).join(' · ')), dato('Departamento', t.departamento || 'Encargado de pilotos'),
        dato('Origen', t.origen), dato('Entregar en', t.entregar_en), dato('Número de orden', t.numero_orden), dato('Motivo de devolución', t.motivo_devolucion),
        dato('Monto', t.monto === null ? '' : String(t.monto)), dato('Piloto', t.piloto), dato('Piloto sugerido', t.piloto_sugerido), dato('Instrucciones', t.instrucciones),
        dato('Solicitó', `${t.creado_por_nombre} · ${fechaHora(t.creado_en)}`),
        dato('Resultado', t.res_fecha ? `${t.estado === 'completada' ? 'Completada' : 'No completada'}${t.res_motivo ? ` (${t.res_motivo})` : ''} · ${t.res_usuario} · ${fechaHora(t.res_fecha)}` : ''),
        dato('Quién recibió', t.res_recibe), dato('Monto cobrado', t.res_monto === null || t.res_monto === undefined ? '' : String(t.res_monto)), dato('Nota del resultado', t.res_nota),
        dato('Vehículo', t.vehiculo_placa), dato('Reasignación', t.reasignada ? 'Ya tiene una reasignación vigente.' : '')]),
      h('h4', { class: 'plt-subtitulo', text: 'Historial' }),
      h('ol', { class: 'plt-historial' }, t.historial.map(x => h('li', {}, h('strong', { text: x.usuario }), h('span', { text: x.accion }), h('time', { text: fechaHora(x.fecha) }))))),
    acciones: []
  });
  // Los botones de acción van en el pie, según lo que la persona puede hacer ahora.
  const pie = hojaDetalle.el.querySelector('.modal-footer');
  const cerrarYSeguir = (fn) => async () => { hojaDetalle.cerrar(); await fn(); };
  const cat = (p.pasarASede || t.tipo === 'Entrega a cliente') ? await api.catalogos() : null;
  const acciones = [
    p.editar && ['Editar', 'ghost', () => abrirFormulario(ctx, { tarea: t, alGuardar: cierra })],
    p.asignar && [t.piloto_id ? 'Reasignar' : 'Asignar', 'primary', () => elegirAsignacion(ctx, t, cierra)],
    p.devolver && ['Devolver', 'ghost', () => pedirMotivo('Devolver al departamento', 'Dile qué debe corregir.', true, async (motivo) => { await api.accionTarea(t.id, 'devolver', { motivo, version: t.version }); ctx.aviso('Solicitud devuelta.'); await cierra(); })],
    p.quitarPiloto && ['Quitar piloto', 'ghost', () => pedirMotivo('Quitar al piloto', 'La tarea vuelve a revisión.', false, async (motivo) => { await api.accionTarea(t.id, 'quitar-piloto', { motivo, version: t.version }); ctx.aviso('Piloto quitado.'); await cierra(); })],
    p.pasarASede && ['Pasar a otra sede', 'ghost', () => elegirSede(ctx, t, cat, cierra)],
    p.resultado && ['Registrar resultado', 'primary', () => abrirResultado(ctx, t, cierra)],
    p.corregir && ['Corregir resultado', 'ghost', () => abrirResultado(ctx, t, cierra)],
    p.reasignar && ['Reasignar', 'primary', () => abrirReasignar(ctx, t, cierra)],
    p.cancelar && ['Cancelar solicitud', 'danger', () => pedirMotivo('Cancelar la solicitud', 'La cancelación es definitiva.', true, async (motivo) => { await api.accionTarea(t.id, 'cancelar', { motivo, version: t.version }); ctx.aviso('Solicitud cancelada.'); await cierra(); })]
  ].filter(Boolean);
  acciones.forEach(([texto, tipo, fn]) => pie.insertBefore(h('button', { class: `btn ${tipo === 'primary' ? 'btn--primary' : (tipo === 'danger' ? 'btn--danger' : 'btn--ghost')}`, type: 'button', text: texto, onclick: cerrarYSeguir(fn) }), pie.firstChild));
  return hojaDetalle;
}

/* ---------- Lista ---------- */
export async function mostrarSolicitudes(cont, persona, ctxBase) {
  const ctx = { ...ctxBase, persona };
  const datos = await api.catalogos();
  const sedes = datos.sedes.filter(s => persona.sedes.includes(s.id));
  let resultado = { filas: [], total: 0, porPagina: 50 };
  const zona = h('div', { class: 'plt-zona' });
  const cuerpo = h('div', {});

  const cargar = async () => {
    montar(cuerpo, cargando());
    resultado = await api.tareas({ estado: estado.filtro, sede: estado.sede, q: estado.texto, pagina: estado.pagina });
    pintarLista();
  };
  const refrescar = async () => { await cargar(); };

  function pintarLista() {
    const { filas, total, porPagina } = resultado;
    if (!filas.length) { montar(cuerpo, vacio({ icono: 'file-tray-outline', titulo: 'No hay solicitudes aquí', texto: estado.texto ? 'Prueba con otra búsqueda.' : 'Cuando haya solicitudes en este estado, aparecerán aquí.' })); return; }
    const paginas = Math.ceil(total / porPagina);
    montar(cuerpo, ...tabla('Solicitudes', [
      ['Tarea', filaTarea], ['Fecha', t => doble(fechaCorta(t.fecha), t.hora_limite ? `antes de ${t.hora_limite}` : '')], ['Estado', t => h('div', { class: 'plt-chips' }, chipEstado(t.estado), t.urgente ? chip('Urgente', 'alerta') : null)],
      ['Piloto', t => t.piloto || t.piloto_sugerido ? doble(t.piloto || '—', !t.piloto && t.piloto_sugerido ? `Sugerido: ${t.piloto_sugerido}` : '') : '—']
    ], filas, {
      abrir: t => abrirDetalle(ctx, t.id, refrescar),
      acciones: t => [boton('Ver', () => abrirDetalle(ctx, t.id, refrescar), false)],
      tarjeta: t => [h('div', { class: 'plt-tarjeta-cab' }, filaTarea(t), chipEstado(t.estado)),
        h('p', { class: 'plt-tenue', text: `${fechaCorta(t.fecha)}${t.hora_limite ? ` · antes de ${t.hora_limite}` : ''}${t.piloto ? ` · ${t.piloto}` : ''}` })]
    }), paginas > 1 ? h('div', { class: 'plt-paginas' },
      boton('Anterior', () => { estado.pagina--; cargar(); }, false, { disabled: estado.pagina <= 1 }),
      h('span', { text: `Página ${estado.pagina} de ${paginas} · ${total} solicitudes` }),
      boton('Siguiente', () => { estado.pagina++; cargar(); }, false, { disabled: estado.pagina >= paginas })) : null);
  }

  const busqueda = linea('Buscar solicitud', { placeholder: 'Buscar por lugar, contacto, orden o número', valor: estado.texto, max: 60 });
  busqueda.el.classList.add('plt-busqueda'); busqueda.el.querySelector('label').classList.add('plt-oculto');
  busqueda.control.addEventListener('input', sinRebote(() => { estado.texto = busqueda.valor(); estado.pagina = 1; cargar(); }, 350));
  const filtros = () => h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'Estado' }, FILTROS.map(([valor, texto]) => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(valor === estado.filtro), class: `plt-filtro${valor === estado.filtro ? ' plt-filtro--activo' : ''}`,
    onclick: () => { estado.filtro = valor; estado.pagina = 1; pintarEncabezado(); cargar(); }
  }, texto)));
  const filtroSede = () => (sedes.length < 2 ? null : h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'Sede' }, [{ id: '', nombre: 'Todas mis sedes' }, ...sedes].map(s => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(String(s.id) === estado.sede), class: `plt-filtro${String(s.id) === estado.sede ? ' plt-filtro--activo' : ''}`,
    onclick: () => { estado.sede = String(s.id); estado.pagina = 1; pintarEncabezado(); cargar(); }
  }, s.nombre))));
  function pintarEncabezado() {
    montar(zona, titulo('Solicitudes', persona.funcion === 'departamento' ? 'Las tareas que pides para tu departamento.' : 'Todas las solicitudes de tus sedes.',
      puedeCrear(persona) ? boton('Nueva solicitud', () => abrirFormulario(ctx, { alGuardar: refrescar }), true) : null),
    h('div', { class: 'plt-barra' }, busqueda.el, filtros(), filtroSede()));
  }
  pintarEncabezado();
  montar(cont, zona, cuerpo);
  await cargar();
  return {};
}
