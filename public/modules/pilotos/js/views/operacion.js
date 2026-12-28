// public/modules/pilotos/js/views/operacion.js
// Operación de la sede: pilotos, pilotos externos y vehículos. El encargado (y el administrador) los gestionan; el gerente solo consulta.
// Una licencia vencida no bloquea nada: se marca en rojo, y en amarillo si vence en 30 días o menos.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, select, casilla, nota, validar } from '../components/campos.js';
import { confirmar, cerrarHojas } from '../components/modal.js';
import { cabecera, chip, chipActivo, doble, tabla, hoja, botonNuevo, aviso, plural } from './piezas.js';
import { boton, vacio, cargando } from './estados.js';
import { hoyISO, diaMes, diaSemana, mayuscula } from '../utils/formato.js';

let sedeFiltro = '';

const puedeGestionar = (persona, sedeId) => persona.administrador || (persona.funcion === 'encargado' && persona.sedes.includes(sedeId));
const puedeAlguna = (persona, sedes) => persona.administrador || (persona.funcion === 'encargado' && sedes.length > 0);

// Filtro de sede: solo aparece si la persona tiene más de una.
function filtroSede(sedes, alElegir) {
  if (sedes.length < 2) return null;
  const lista = [{ id: '', nombre: 'Todas mis sedes' }, ...sedes];
  return h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'Sede' }, lista.map(s => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(String(s.id) === String(sedeFiltro)), class: `plt-filtro${String(s.id) === String(sedeFiltro) ? ' plt-filtro--activo' : ''}`,
    onclick: () => { sedeFiltro = String(s.id); alElegir(); }
  }, s.nombre)));
}

const chipLicencia = (p) => {
  const d = p.licencias.reduce((mejor, l) => Math.max(mejor, l.dias), -Infinity);
  if (p.situacionLicencia === 'sin_licencia') return chip('Sin licencia', 'alerta');
  if (p.situacionLicencia === 'vencida') return chip('Licencia vencida', 'alerta');
  if (p.situacionLicencia === 'por_vencer') return chip(`Vence en ${d} ${d === 1 ? 'día' : 'días'}`, 'atencion');
  return chip('Licencia vigente', 'exito');
};
const tiposLicencia = (p) => (p.licencias.length ? p.licencias.map(l => l.tipo).join(', ') : '—');
const sedeDe = (ctx, id) => (ctx.datos.sedes.find(s => s.id === id) || {}).nombre || '';

/* ---------- Acceso al portal (segunda etapa): solo el administrador, piloto por piloto ---------- */
function bloqueAcceso(ctx, piloto) {
  const caja = h('div', { class: 'plt-campo' }, h('label', { text: 'Acceso al portal' }));
  const terminar = async (mensaje) => { cerrarHojas(); await ctx.recargar(mensaje); };
  if (piloto.acceso_portal) {
    caja.append(h('p', { text: `Entra con la cuenta de ${piloto.usuario_nombre} (${piloto.usuario_email}) y ve solo su ruta.` }),
      boton('Quitar acceso', async () => {
        if (!await confirmar({ titulo: `Quitar el acceso de ${piloto.nombre}`, mensaje: 'Ya no podrá entrar a «Mi ruta». Sus tareas y su historial se conservan.', aceptar: 'Quitar acceso', peligro: true })) return;
        try { await api.accesoPiloto(piloto.id, { habilitado: false }); await terminar('Acceso quitado.'); } catch (e) { window.toast?.error('No se pudo', e.message); }
      }, false));
    return caja;
  }
  const buscar = linea('Buscar la cuenta (nombre o correo)', { max: 60 });
  const cuentas = select('Cuenta del portal', [], { vacio: 'Escribe al menos 2 letras' });
  const habilitar = async (usuarioId) => {
    try { await api.accesoPiloto(piloto.id, { habilitado: true, ...(usuarioId ? { usuarioId } : {}) }); await terminar('Acceso habilitado.'); } catch (e) { window.toast?.error('No se pudo', e.message); }
  };
  let espera = null;
  buscar.control.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(async () => {
      const q = buscar.valor().trim();
      if (q.length < 2) { cuentas.opciones([], ''); return; }
      const lista = await api.candidatosPiloto(q).catch(() => []);
      cuentas.opciones(lista.map(c => ({ valor: c.id, texto: `${c.nombre} · ${c.email}${c.acceso ? '' : ' (su rol no abre el módulo)'}` })), '');
    }, 300);
  });
  caja.append(h('p', { class: 'plt-tenue', text: 'Sin acceso: el piloto trabaja con la hoja de ruta y el encargado registra todo. Para habilitarlo, usa una cuenta con el rol Piloto.' }),
    ...(piloto.usuario_id ? [h('p', { text: `Cuenta ligada: ${piloto.usuario_nombre} (${piloto.usuario_email}).` })] : [buscar.el, cuentas.el]),
    boton('Habilitar acceso', () => {
      if (!piloto.usuario_id && !cuentas.valor()) { window.toast?.error('Falta la cuenta', 'Busca y elige la cuenta del piloto.'); return; }
      return habilitar(piloto.usuario_id ? null : Number(cuentas.valor()));
    }, false));
  return caja;
}

/* ---------- Formulario del piloto (interno o externo) ---------- */
function formularioPiloto(ctx, { piloto, externo, sedes }) {
  const nombre = linea('Nombre completo', { obligatorio: true, max: 120, valor: piloto ? piloto.nombre : '' });
  const telefono = linea('Teléfono', { max: 30, tipo: 'tel', modo: 'tel', valor: piloto ? piloto.telefono || '' : '', placeholder: '+502 12345678' });
  const campoSede = select('Sede', sedes.map(s => ({ valor: s.id, texto: s.nombre })), { obligatorio: true, vacio: null, valor: piloto ? piloto.sede_id : (sedeFiltro || (sedes[0] && sedes[0].id)) });
  const activo = piloto ? casilla(externo ? 'Piloto externo activo' : 'Piloto activo', Boolean(piloto.activo)) : null;

  // Licencias: una fila por licencia.
  const filas = [];
  const zonaLic = h('div', { class: 'plt-formulario-hoja' });
  function agregarLicencia(l = {}) {
    const tipo = linea('Tipo', { max: 20, valor: l.tipo || '', placeholder: 'Ej. M' });
    const numero = linea('Número', { max: 30, valor: l.numero || '' });
    const vence = linea('Vence', { tipo: 'date', valor: l.vence || '' });
    const fila = h('div', { class: 'plt-lic-fila' }, tipo.el, numero.el, vence.el,
      h('button', { type: 'button', class: 'plt-icono-boton', 'aria-label': 'Quitar licencia', title: 'Quitar licencia', onclick: () => { filas.splice(filas.indexOf(registro), 1); fila.remove(); } }, icono('trash-outline')));
    const registro = { tipo, numero, vence, fila };
    filas.push(registro);
    zonaLic.append(fila);
  }
  (piloto ? piloto.licencias : []).forEach(agregarLicencia);
  const bloqueLic = h('fieldset', { class: 'plt-campo' }, h('legend', { text: 'Licencias' }), zonaLic,
    h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => agregarLicencia() }, icono('add-outline'), ' Agregar licencia'));

  // Vehículos propios: se editan aparte, pero se ven aquí.
  const vehiculos = piloto && piloto.vehiculos.length
    ? h('ul', { class: 'plt-lista-editable' }, piloto.vehiculos.map(v => h('li', { class: v.activo ? '' : 'plt-inactivo' }, h('span', { text: `${v.tipo} · ${v.placa}${v.nombre ? ` · ${v.nombre}` : ''}` }), v.activo ? null : chip('Inactivo'))))
    : null;
  const bloqueVeh = piloto ? h('div', { class: 'plt-campo' }, h('label', { text: 'Vehículos propios' }), vehiculos || h('p', { class: 'plt-tenue', text: 'No tiene vehículos propios.' }),
    h('p', { class: 'plt-tenue', text: 'Se agregan y editan en la sección Vehículos.' })) : nota('Después de guardar podrás agregar sus vehículos propios en la sección Vehículos.');

  const acceso = piloto && !externo && ctx.persona.administrador && piloto.activo ? bloqueAcceso(ctx, piloto) : null;
  hoja(piloto ? piloto.nombre : (externo ? 'Nuevo piloto externo' : 'Nuevo piloto'), [nombre.el, telefono.el, campoSede.el, bloqueLic, bloqueVeh, acceso, activo && activo.el,
    externo ? nota('El número de licencia y el teléfono solo los ven el encargado, el gerente de la sede y el administrador.') : null],
  'Guardar', async () => {
    if (!validar([[nombre, 'Escribe el nombre.']])) return false;
    const licencias = filas.map(f => ({ tipo: f.tipo.valor(), numero: f.numero.valor(), vence: f.vence.valor() }));
    if (licencias.some(l => !l.tipo || !l.numero || !l.vence)) throw new Error('Cada licencia necesita tipo, número y fecha de vencimiento.');
    const cuerpo = { nombre: nombre.valor(), telefono: telefono.valor(), sedeId: Number(campoSede.valor()), licencias, ...(activo ? { activo: activo.valor() } : {}) };
    if (piloto) await api.editarPiloto(piloto.id, cuerpo); else await api.crearPiloto(cuerpo);
    await ctx.recargar('Piloto guardado.');
    return true;
  }, { ancho: 'lg' });
}

/* ---------- Pilotos ---------- */
export async function pintarPilotos(panel, ctx) {
  montar(panel, cargando());
  const sedes = ctx.datos.sedes;
  const persona = ctx.persona;
  const lista = await api.pilotos(sedeFiltro);
  const gestiona = (p) => puedeGestionar(persona, p.sede_id);
  const muchas = sedes.length > 1;

  const sedeDelPiloto = (p) => (muchas ? p.sede : null);
  const acciones = (p) => (gestiona(p) ? [boton('Editar', () => formularioPiloto(ctx, { piloto: p, externo: false, sedes }), false, { 'aria-label': `Editar a ${p.nombre}` })] : []);
  const chipsLic = (p) => h('div', { class: 'plt-fila-chips' }, tiposLicencia(p) === '—' ? null : chip(tiposLicencia(p), 'info'), chipLicencia(p));
  const nuevo = puedeAlguna(persona, sedes) ? botonNuevo('Nuevo piloto', () => formularioPiloto(ctx, { externo: false, sedes })) : null;

  montar(panel,
    cabecera('Pilotos', 'Pilotos de la empresa por sede, con sus licencias y vehículos propios.', nuevo),
    filtroSede(sedes, () => pintarPilotos(panel, ctx)),
    lista.length
      ? tabla('Pilotos', [
        ['Piloto', p => doble(p.nombre, [sedeDelPiloto(p), p.telefono].filter(Boolean).join(' · '))],
        ['Licencias', p => chipsLic(p)],
        ['Vehículos propios', p => (p.vehiculos.filter(v => v.activo).length ? p.vehiculos.filter(v => v.activo).map(v => v.placa).join(', ') : '—')],
        ['Estado', p => h('div', { class: 'plt-fila-chips' }, chipActivo(p.activo), p.acceso_portal ? chip('Con acceso', 'info') : null)]
      ], lista, {
        inactiva: p => !p.activo, acciones,
        tarjeta: p => [
          h('div', { class: 'plt-tarjeta-fila' }, doble(p.nombre, [sedeDelPiloto(p), p.telefono].filter(Boolean).join(' · ')), chipActivo(p.activo)),
          chipsLic(p),
          p.vehiculos.some(v => v.activo) ? h('p', { class: 'plt-tenue', text: `Vehículos: ${p.vehiculos.filter(v => v.activo).map(v => v.placa).join(', ')}` }) : null
        ]
      })
      : vacio({ icono: 'person-circle-outline', titulo: 'Todavía no hay pilotos', texto: 'Registra a los pilotos de la sede para poder asignarles tareas.', acciones: nuevo ? [nuevo] : [] }));
}

/* ---------- Externos ---------- */
function etiquetaDia(fecha) {
  if (fecha === hoyISO()) return 'Hoy';
  return `${mayuscula(diaSemana(fecha))} ${diaMes(fecha)}`;
}

function formularioContratar(ctx, { piloto, externos, sedes }) {
  const sedeInicial = piloto ? piloto.sede_id : (Number(sedeFiltro) || (sedes[0] && sedes[0].id));
  const campoSede = select('Sede', sedes.map(s => ({ valor: s.id, texto: s.nombre })), { obligatorio: true, vacio: null, valor: sedeInicial });
  const elegir = select('Piloto externo', [], { vacio: null });
  const nombre = linea('Nombre completo', { obligatorio: true, max: 120 });
  const telefono = linea('Teléfono', { max: 30, tipo: 'tel', modo: 'tel', placeholder: '+502 12345678' });
  const datosNuevo = h('div', { class: 'plt-formulario-hoja' }, nombre.el, telefono.el);
  const desde = linea('Desde', { tipo: 'date', valor: hoyISO(), obligatorio: true });
  const hasta = linea('Hasta', { tipo: 'date', valor: hoyISO(), obligatorio: true });
  const llenar = (preferido) => {
    const de = externos.filter(e => e.sede_id === Number(campoSede.valor()) && e.activo);
    elegir.opciones([{ valor: 'nuevo', texto: 'Nuevo piloto externo' }, ...de.map(e => ({ valor: e.id, texto: e.nombre }))], preferido || 'nuevo');
    datosNuevo.hidden = elegir.valor() !== 'nuevo';
  };
  llenar(piloto ? piloto.id : '');
  campoSede.control.addEventListener('change', () => llenar());
  elegir.control.addEventListener('change', () => { datosNuevo.hidden = elegir.valor() !== 'nuevo'; });
  if (piloto) { campoSede.control.disabled = true; elegir.control.disabled = true; }
  desde.control.addEventListener('change', () => { if (hasta.valor() < desde.valor()) hasta.poner(desde.valor()); });

  hoja(piloto ? `Contratar a ${piloto.nombre}` : 'Contratar piloto externo', [campoSede.el, elegir.el, datosNuevo, h('div', { class: 'plt-rejilla' }, desde.el, hasta.el),
    nota('Cada contratación es de 1 a 31 días. Solo aparece en el tablero los días contratados.')], 'Contratar', async () => {
    const nuevo = elegir.valor() === 'nuevo';
    if (!validar([[desde, 'Elige desde qué día.'], [hasta, 'Elige hasta qué día.'], ...(nuevo ? [[nombre, 'Escribe el nombre.']] : [])])) return false;
    const cuerpo = { desde: desde.valor(), hasta: hasta.valor(), ...(nuevo ? { sedeId: Number(campoSede.valor()), nombre: nombre.valor(), telefono: telefono.valor() } : { pilotoId: Number(elegir.valor()) }) };
    const r = await api.contratar(cuerpo);
    await ctx.recargar(`Contratado por ${plural(r.dias, 'día', 'días')}.`);
    return true;
  });
}

function diasContratados(ctx, p, gestiona) {
  hoja(`Días de ${p.nombre}`, [p.contratado.length
    ? h('ul', { class: 'plt-lista-editable' }, p.contratado.map(f => h('li', {}, h('span', { text: etiquetaDia(f) }), gestiona
      ? boton('Quitar', async () => {
        if (!(await confirmar({ titulo: `¿Quitar el ${etiquetaDia(f)}?`, mensaje: 'Si tiene tareas ese día, antes hay que pasarlas a otro piloto.', aceptar: 'Quitar', peligro: true }))) return;
        try { await api.quitarContratacion(p.id, f); await ctx.recargar('Día quitado.'); } catch (error) { window.toast?.error('No se pudo quitar', error.message); }
      }, false) : null)))
    : h('p', { class: 'plt-tenue', text: 'No tiene días contratados de hoy en adelante.' })], 'Cerrar', async () => true, { cancelar: null });
}

export async function pintarExternos(panel, ctx) {
  montar(panel, cargando());
  const sedes = ctx.datos.sedes;
  const persona = ctx.persona;
  const lista = await api.externos(sedeFiltro);
  const gestiona = (p) => puedeGestionar(persona, p.sede_id);
  const hoy = hoyISO();
  const contratos = (p) => {
    const hoyOn = p.contratado.includes(hoy);
    if (!p.contratado.length) return chip('Sin días próximos');
    return h('div', { class: 'plt-fila-chips' }, hoyOn ? chip('Hoy', 'exito') : null, chip(plural(p.contratado.filter(f => f !== hoy).length, 'día próximo', 'días próximos'), 'info'));
  };
  const acciones = (p) => [
    boton('Días', () => diasContratados(ctx, p, gestiona(p)), false),
    ...(gestiona(p) ? [boton('Contratar', () => formularioContratar(ctx, { piloto: p, externos: lista, sedes }), false), boton('Editar', () => formularioPiloto(ctx, { piloto: p, externo: true, sedes }), false, { 'aria-label': `Editar a ${p.nombre}` })] : [])
  ];
  const nuevo = puedeAlguna(persona, sedes) ? botonNuevo('Contratar piloto externo', () => formularioContratar(ctx, { externos: lista, sedes })) : null;
  montar(panel,
    cabecera('Pilotos externos', 'Personas ajenas a la empresa que prestan servicio por día. Su ficha se conserva para volver a contratarlas.', nuevo),
    filtroSede(sedes, () => pintarExternos(panel, ctx)),
    lista.length
      ? tabla('Pilotos externos', [
        ['Piloto', p => doble(p.nombre, [sedes.length > 1 ? p.sede : null, p.telefono].filter(Boolean).join(' · '))],
        ['Contratado', p => contratos(p)],
        ['Licencias', p => h('div', { class: 'plt-fila-chips' }, chip(tiposLicencia(p), 'info'), chipLicencia(p))],
        ['Días en total', p => String(p.diasContratados)],
        ['Estado', p => chipActivo(p.activo)]
      ], lista, {
        inactiva: p => !p.activo, acciones,
        tarjeta: p => [h('div', { class: 'plt-tarjeta-fila' }, doble(p.nombre, [sedes.length > 1 ? p.sede : null, p.telefono].filter(Boolean).join(' · ')), chipActivo(p.activo)),
          contratos(p), chipLicencia(p)]
      })
      : vacio({ icono: 'swap-horizontal-outline', titulo: 'Aún no hay pilotos externos', texto: 'Cuando contrates a uno, su ficha quedará aquí para volver a contratarlo.', acciones: nuevo ? [nuevo] : [] }));
}

/* ---------- Vehículos ---------- */
async function formularioVehiculo(ctx, { vehiculo, sedes }) {
  const { tiposVehiculo } = ctx.datos;
  const nombre = linea('Descripción', { max: 60, valor: vehiculo ? vehiculo.nombre || '' : '', placeholder: 'Ej. Moto roja' });
  const tipo = select('Tipo de vehículo', tiposVehiculo.map(t => ({ valor: t.id, texto: t.nombre })), { obligatorio: true, vacio: 'Elige el tipo', valor: vehiculo ? vehiculo.tipo_vehiculo_id : '' });
  const placa = linea('Placa', { obligatorio: true, max: 15, valor: vehiculo ? vehiculo.placa : '' });
  let duenio = null;
  let campoSede = null; let campoPiloto = null; let modo = null;
  if (!vehiculo) {
    const pilotos = [...(await api.pilotos('')), ...(await api.externos(''))].filter(p => p.activo && puedeGestionar(ctx.persona, p.sede_id));
    modo = select('¿De quién es?', [{ valor: 'empresa', texto: 'De la empresa' }, { valor: 'piloto', texto: 'Propio de un piloto' }], { vacio: null, valor: 'empresa' });
    campoSede = select('Sede', sedes.map(s => ({ valor: s.id, texto: s.nombre })), { vacio: null, valor: Number(sedeFiltro) || (sedes[0] && sedes[0].id) });
    campoPiloto = select('Piloto', pilotos.map(p => ({ valor: p.id, texto: `${p.nombre}${p.externo ? ' (externo)' : ''}` })), { vacio: 'Elige el piloto' });
    const alternar = () => { campoSede.el.hidden = modo.valor() !== 'empresa'; campoPiloto.el.hidden = modo.valor() !== 'piloto'; };
    modo.control.addEventListener('change', alternar);
    alternar();
    duenio = [modo.el, campoSede.el, campoPiloto.el];
  } else {
    duenio = h('p', { class: 'plt-tenue', text: vehiculo.propietario_piloto_id ? `Propio de ${vehiculo.propietario}.` : `De la empresa · ${sedeDe(ctx, vehiculo.sede_id) || ''}` });
  }
  const taller = vehiculo ? casilla('En taller (no se puede asignar)', Boolean(vehiculo.en_taller)) : null;
  const activo = vehiculo ? casilla('Vehículo activo', Boolean(vehiculo.activo)) : null;
  hoja(vehiculo ? `${vehiculo.placa}` : 'Nuevo vehículo', [duenio, tipo.el, placa.el, nombre.el, taller && taller.el, activo && activo.el], 'Guardar', async () => {
    const piloto = modo && modo.valor() === 'piloto';
    if (!validar([[tipo, 'Elige el tipo.'], [placa, 'Escribe la placa.'], ...(piloto ? [[campoPiloto, 'Elige el piloto.']] : [])])) return false;
    const cuerpo = { nombre: nombre.valor(), tipoVehiculoId: Number(tipo.valor()), placa: placa.valor(), ...(taller ? { enTaller: taller.valor(), activo: activo.valor() } : {}) };
    if (vehiculo) await api.editarVehiculo(vehiculo.id, cuerpo);
    else await api.crearVehiculo({ ...cuerpo, ...(piloto ? { propietarioPilotoId: Number(campoPiloto.valor()) } : { sedeId: Number(campoSede.valor()) }) });
    await ctx.recargar('Vehículo guardado.');
    return true;
  });
}

export async function pintarVehiculosSede(panel, ctx) {
  montar(panel, cargando());
  const sedes = ctx.datos.sedes;
  const persona = ctx.persona;
  const lista = await api.vehiculos(sedeFiltro);
  const gestiona = (v) => puedeGestionar(persona, v.sede_efectiva);
  const duenio = (v) => (v.propietario_piloto_id ? `Propio de ${v.propietario}` : `Empresa${sedes.length > 1 ? ` · ${sedeDe(ctx, v.sede_id)}` : ''}`);
  const estado = (v) => h('div', { class: 'plt-fila-chips' }, chipActivo(v.activo), v.en_taller ? chip('En taller', 'atencion') : null);
  const acciones = (v) => (gestiona(v) ? [
    boton('Editar', () => formularioVehiculo(ctx, { vehiculo: v, sedes }), false, { 'aria-label': `Editar ${v.placa}` }),
    v.activo ? boton(v.en_taller ? 'Sacar del taller' : 'A taller', () => ctx.hacer(() => api.editarVehiculo(v.id, { enTaller: !v.en_taller }), v.en_taller ? 'Vehículo disponible.' : 'Vehículo en taller.'), false) : null
  ].filter(Boolean) : []);
  const nuevo = puedeAlguna(persona, sedes) ? botonNuevo('Nuevo vehículo', () => formularioVehiculo(ctx, { sedes })) : null;
  montar(panel,
    cabecera('Vehículos', 'Los de la empresa y los propios de cada piloto. Un vehículo en taller no se puede asignar.', nuevo),
    filtroSede(sedes, () => pintarVehiculosSede(panel, ctx)),
    lista.length
      ? tabla('Vehículos', [
        ['Vehículo', v => doble(v.placa, v.nombre)], ['Tipo', v => v.tipo], ['De quién es', v => duenio(v)], ['Estado', v => estado(v)]
      ], lista, {
        inactiva: v => !v.activo, acciones,
        tarjeta: v => [h('div', { class: 'plt-tarjeta-fila' }, doble(v.placa, v.nombre), estado(v)), h('p', { class: 'plt-tenue', text: `${v.tipo} · ${duenio(v)}` })]
      })
      : vacio({ icono: 'car-outline', titulo: 'Todavía no hay vehículos', texto: 'Registra los vehículos de la empresa y los propios de los pilotos.', acciones: nuevo ? [nuevo] : [] }));
}
