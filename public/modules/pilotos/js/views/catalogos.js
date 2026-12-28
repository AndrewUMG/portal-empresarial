// public/modules/pilotos/js/views/catalogos.js
// Listas que configura el administrador: zonas, tipos de tarea, puntos de recolección, motivos y tipos de vehículo con sus licencias.
import { h, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, select, casilla, nota, validar } from '../components/campos.js';
import { cabecera, chip, chipActivo, doble, tabla, hoja, botonNuevo, filtroPaises, aviso } from './piezas.js';
import { boton, vacio } from './estados.js';

const alternar = (ctx, catalogo, fila, texto) => boton(fila.activo ? 'Desactivar' : 'Activar',
  () => ctx.hacer(() => api.editarElemento(catalogo, fila.id, { activo: !fila.activo }), texto), false, { 'aria-label': `${fila.activo ? 'Desactivar' : 'Activar'} ${fila.nombre}` });

// Formulario de una lista con solo nombre; `extra` agrega campos propios.
function formularioNombre(ctx, { catalogo, singular, fila, titulo, maximo = 80 }) {
  const nombre = linea(`Nombre ${singular}`, { obligatorio: true, max: maximo, valor: fila ? fila.nombre : '' });
  hoja(fila ? `Editar ${fila.nombre}` : titulo, [nombre.el], 'Guardar', async () => {
    if (!validar([[nombre, 'Escribe el nombre.']])) return false;
    if (fila) await api.editarElemento(catalogo, fila.id, { nombre: nombre.valor() });
    else await api.crearElemento(catalogo, { nombre: nombre.valor() });
    await ctx.recargar('Cambios guardados.');
    return true;
  });
}

/* ---------- Zonas ---------- */
let paisZonas = '';
let busquedaZonas = '';

export function pintarZonas(panel, ctx) {
  const { datos } = ctx;
  const paisesConSede = datos.paises.filter(p => datos.sedes.some(s => s.pais === p.codigo));
  const paises = paisesConSede.length ? paisesConSede : datos.paises;
  if (!paises.some(p => p.codigo === paisZonas)) paisZonas = paises.length ? paises[0].codigo : '';
  const sinZonas = (codigo) => !datos.zonas.some(z => z.pais === codigo && z.activo);

  function formulario(zona) {
    const nombre = linea('Nombre de la zona', { obligatorio: true, max: 80, valor: zona ? zona.nombre : '' });
    const pais = select('País', datos.paises.map(p => ({ valor: p.codigo, texto: p.nombre })), { obligatorio: true, vacio: 'Elige el país', valor: zona ? zona.pais : paisZonas });
    hoja(zona ? `Editar ${zona.nombre}` : 'Nueva zona', [nombre.el, pais.el], 'Guardar', async () => {
      if (!validar([[nombre, 'Escribe el nombre.'], [pais, 'Elige el país.']])) return false;
      const cuerpo = { nombre: nombre.valor(), pais: pais.valor() };
      if (zona) await api.editarElemento('zonas', zona.id, cuerpo); else await api.crearElemento('zonas', cuerpo);
      paisZonas = cuerpo.pais;
      await ctx.recargar('Zona guardada.');
      return true;
    });
  }

  const q = busquedaZonas.trim().toLowerCase();
  const filas = datos.zonas.filter(z => z.pais === paisZonas && (!q || z.nombre.toLowerCase().includes(q)));
  const buscador = h('input', { type: 'search', class: 'plt-buscador', placeholder: 'Buscar zona…', 'aria-label': 'Buscar zona', value: busquedaZonas });
  buscador.addEventListener('input', () => { busquedaZonas = buscador.value; pintarZonas(panel, ctx); const nuevo = panel.querySelector('.plt-buscador'); nuevo.focus(); nuevo.setSelectionRange(nuevo.value.length, nuevo.value.length); });
  montar(panel,
    cabecera('Zonas', 'Departamentos o regiones de cada país; se usan en los puntos de recolección y en las rutas.', botonNuevo('Nueva zona', () => formulario(null))),
    filtroPaises(paises, paisZonas, (c) => { paisZonas = c; busquedaZonas = ''; pintarZonas(panel, ctx); }, { marcar: sinZonas }),
    h('div', { class: 'plt-filtros' }, buscador),
    filas.length
      ? tabla('Zonas', [['Zona', z => z.nombre], ['Estado', z => chipActivo(z.activo)]], filas, {
        inactiva: z => !z.activo,
        acciones: z => [boton('Editar', () => formulario(z), false, { 'aria-label': `Editar ${z.nombre}` }), alternar(ctx, 'zonas', z, z.activo ? 'Zona desactivada.' : 'Zona activada.')],
        tarjeta: z => h('div', { class: 'plt-tarjeta-fila' }, h('strong', { text: z.nombre }), chipActivo(z.activo))
      })
      : vacio({ icono: 'map-outline', titulo: q ? 'Ninguna zona coincide' : 'Este país no tiene zonas', texto: q ? 'Prueba con otro nombre.' : 'Agrega al menos una para poder usar sedes de este país.', acciones: q ? [] : [botonNuevo('Nueva zona', () => formulario(null))] }));
}

/* ---------- Tipos de tarea ---------- */
const BANDERAS = [
  ['usa_monto', 'Pide un monto', 'Se indica cuánto se cobra, se deposita o se paga.'],
  ['usa_origen', 'Pide la sede de origen', 'Sirve para traslados entre sedes.'],
  ['usa_punto', 'Recoge en un punto de recolección', 'Se elige uno de los puntos configurados.'],
  ['es_devolucion', 'Es una devolución', 'Pide el motivo de devolución.']
];

export function pintarTipos(panel, ctx) {
  const { datos } = ctx;
  function formulario(tipo) {
    const nombre = linea('Nombre del tipo de tarea', { obligatorio: true, max: 80, valor: tipo ? tipo.nombre : '' });
    const casillas = BANDERAS.map(([k, t, ayuda]) => ({ k, c: casilla(t, Boolean(tipo && tipo[k])), ayuda }));
    const activo = tipo ? casilla('Tipo activo', Boolean(tipo.activo)) : null;
    hoja(tipo ? `Editar ${tipo.nombre}` : 'Nuevo tipo de tarea', [nombre.el, h('fieldset', { class: 'plt-campo' }, h('legend', { text: 'Qué pide este tipo al crear la tarea' }),
      h('div', { class: 'plt-formulario-hoja' }, casillas.map(x => h('div', {}, x.c.el, h('p', { class: 'plt-tenue', text: x.ayuda }))))), activo && activo.el,
    nota('Debe quedar al menos un tipo activo que recoja en un punto y otro que sea devolución.')], 'Guardar', async () => {
      if (!validar([[nombre, 'Escribe el nombre.']])) return false;
      const cuerpo = { nombre: nombre.valor(), ...Object.fromEntries(casillas.map(x => [x.k, x.c.valor()])), ...(activo ? { activo: activo.valor() } : {}) };
      if (tipo) await api.editarElemento('tipos', tipo.id, cuerpo); else await api.crearElemento('tipos', cuerpo);
      await ctx.recargar('Tipo guardado.');
      return true;
    });
  }
  const banderas = (t) => h('div', { class: 'plt-fila-chips' }, BANDERAS.filter(([k]) => t[k]).map(([, texto]) => chip(texto, 'info')));
  montar(panel,
    cabecera('Tipos de tarea', 'Lo que se puede pedir a un piloto y qué datos pide cada tipo.', botonNuevo('Nuevo tipo', () => formulario(null))),
    tabla('Tipos de tarea', [['Tipo', t => t.nombre], ['Datos que pide', t => banderas(t)], ['Estado', t => chipActivo(t.activo)]], datos.tipos, {
      inactiva: t => !t.activo,
      acciones: t => [boton('Editar', () => formulario(t), false, { 'aria-label': `Editar ${t.nombre}` }), alternar(ctx, 'tipos', t, t.activo ? 'Tipo desactivado.' : 'Tipo activado.')],
      tarjeta: t => [h('div', { class: 'plt-tarjeta-fila' }, h('strong', { text: t.nombre }), chipActivo(t.activo)), banderas(t)]
    }));
}

/* ---------- Puntos de recolección ---------- */
let paisPuntos = '';

export function pintarPuntos(panel, ctx) {
  const { datos } = ctx;
  const paises = datos.paises.filter(p => datos.sedes.some(s => s.pais === p.codigo) || datos.puntos.some(x => x.pais === p.codigo));
  const lista = paises.length ? paises : datos.paises;
  if (!lista.some(p => p.codigo === paisPuntos)) paisPuntos = lista.length ? lista[0].codigo : '';
  const nombreZona = (id) => (datos.zonas.find(z => z.id === id) || {}).nombre || '—';

  function formulario(punto) {
    const nombre = linea('Nombre del punto', { obligatorio: true, max: 80, valor: punto ? punto.nombre : '' });
    const pais = select('País', datos.paises.map(p => ({ valor: p.codigo, texto: p.nombre })), { obligatorio: true, vacio: 'Elige el país', valor: punto ? punto.pais : paisPuntos });
    const zona = select('Zona', [], { obligatorio: true, vacio: 'Elige la zona' });
    const llenarZonas = (elegida = '') => zona.opciones(datos.zonas.filter(z => z.pais === pais.valor() && (z.activo || z.id === Number(elegida))).map(z => ({ valor: z.id, texto: z.nombre })), elegida);
    llenarZonas(punto ? punto.zona_id : '');
    pais.control.addEventListener('change', () => llenarZonas());
    const direccion = linea('Dirección', { obligatorio: true, max: 200, valor: punto ? punto.direccion : '' });
    const activo = punto ? casilla('Punto activo', Boolean(punto.activo)) : null;
    hoja(punto ? `Editar ${punto.nombre}` : 'Nuevo punto de recolección', [nombre.el, h('div', { class: 'plt-rejilla' }, pais.el, zona.el), direccion.el, activo && activo.el], 'Guardar', async () => {
      if (!validar([[nombre, 'Escribe el nombre.'], [pais, 'Elige el país.'], [zona, 'Elige la zona.'], [direccion, 'Escribe la dirección.']])) return false;
      const cuerpo = { nombre: nombre.valor(), pais: pais.valor(), zona_id: Number(zona.valor()), direccion: direccion.valor(), ...(activo ? { activo: activo.valor() } : {}) };
      if (punto) await api.editarElemento('puntos-recoleccion', punto.id, cuerpo); else await api.crearElemento('puntos-recoleccion', cuerpo);
      paisPuntos = cuerpo.pais;
      await ctx.recargar('Punto guardado.');
      return true;
    });
  }

  const filas = datos.puntos.filter(p => p.pais === paisPuntos);
  montar(panel,
    cabecera('Puntos de recolección', 'Lugares frecuentes donde un piloto recoge producto. Cada punto pertenece a un país y a una zona.', botonNuevo('Nuevo punto', () => formulario(null))),
    filtroPaises(lista, paisPuntos, (c) => { paisPuntos = c; pintarPuntos(panel, ctx); }),
    filas.length
      ? tabla('Puntos de recolección', [['Punto', p => doble(p.nombre, p.direccion)], ['Zona', p => nombreZona(p.zona_id)], ['Estado', p => chipActivo(p.activo)]], filas, {
        inactiva: p => !p.activo,
        acciones: p => [boton('Editar', () => formulario(p), false, { 'aria-label': `Editar ${p.nombre}` }), alternar(ctx, 'puntos-recoleccion', p, p.activo ? 'Punto desactivado.' : 'Punto activado.')],
        tarjeta: p => [h('div', { class: 'plt-tarjeta-fila' }, doble(p.nombre, p.direccion), chipActivo(p.activo)), h('p', { class: 'plt-tenue', text: `Zona: ${nombreZona(p.zona_id)}` })]
      })
      : vacio({ icono: 'location-outline', titulo: 'Este país no tiene puntos', texto: 'Agrega los lugares donde se recoge producto con frecuencia.', acciones: [botonNuevo('Nuevo punto', () => formulario(null))] }));
}

/* ---------- Motivos ---------- */
export function pintarMotivos(panel, ctx) {
  const { datos } = ctx;
  const bloque = (titulo, ayuda, catalogo, filas, singular) => h('section', { class: 'plt-card' },
    h('div', { class: 'plt-panel-cab' }, h('div', {}, h('h2', { text: titulo }), h('p', { text: ayuda })),
      boton('Agregar', () => formularioNombre(ctx, { catalogo, singular, titulo: `Nuevo motivo` }), false)),
    filas.length
      ? h('ul', { class: 'plt-lista-editable' }, filas.map(f => h('li', { class: f.activo ? '' : 'plt-inactivo' },
        h('span', { text: f.nombre }), f.activo ? null : chip('Inactivo'),
        boton('Editar', () => formularioNombre(ctx, { catalogo, singular, fila: f }), false, { 'aria-label': `Editar ${f.nombre}` }),
        alternar(ctx, catalogo, f, f.activo ? 'Motivo desactivado.' : 'Motivo activado.'))))
      : h('p', { class: 'plt-tenue', text: 'Todavía no hay motivos.' }));
  montar(panel,
    cabecera('Motivos', 'Las opciones que aparecen cuando una tarea no se logra completar o se devuelve.'),
    h('div', { class: 'plt-dos' },
      bloque('Tarea no completada', 'Qué pasó cuando el piloto no pudo terminar.', 'motivos', datos.motivos, 'del motivo'),
      bloque('Devolución', 'Por qué se recoge una devolución.', 'motivos-devolucion', datos.motivosDevolucion, 'del motivo')));
}

/* ---------- Tipos de vehículo y licencias ---------- */
let paisLicencias = '';

export function pintarVehiculos(panel, ctx) {
  const { datos } = ctx;
  const paises = datos.paises.filter(p => datos.sedes.some(s => s.pais === p.codigo));
  const lista = paises.length ? paises : datos.paises;
  if (!lista.some(p => p.codigo === paisLicencias)) paisLicencias = lista.length ? lista[0].codigo : '';
  const licenciasDe = (tipoId) => datos.licencias.filter(l => l.tipo_vehiculo_id === tipoId && l.pais === paisLicencias).map(l => l.tipo_licencia);
  const sinLicencias = (codigo) => datos.tiposVehiculo.some(t => t.activo) && !datos.licencias.some(l => l.pais === codigo);

  function licencias(tipo) {
    const entrada = linea('Licencias que acepta en este país', { max: 120, valor: licenciasDe(tipo.id).join(', '), placeholder: 'Ej. M, A, B', ayuda: 'Sepáralas con comas. Si lo dejas vacío, solo se exige licencia vigente.' });
    hoja(`Licencias de ${tipo.nombre}`, [entrada.el], 'Guardar', async () => {
      const tipos = entrada.valor().split(',').map(t => t.trim()).filter(Boolean);
      await api.licenciasDeTipo(tipo.id, paisLicencias, tipos);
      await ctx.recargar('Licencias guardadas.');
      return true;
    }, { subtitulo: (datos.paises.find(p => p.codigo === paisLicencias) || {}).nombre });
  }
  const chipsLic = (t) => (licenciasDe(t.id).length ? h('div', { class: 'plt-fila-chips' }, licenciasDe(t.id).map(l => chip(l, 'info'))) : h('span', { class: 'plt-tenue', text: 'Solo licencia vigente' }));

  montar(panel,
    cabecera('Tipos de vehículo y licencias', 'Qué licencia necesita cada tipo de vehículo en cada país.', botonNuevo('Nuevo tipo de vehículo', () => formularioNombre(ctx, { catalogo: 'tipos-vehiculo', singular: 'del tipo de vehículo', titulo: 'Nuevo tipo de vehículo', maximo: 60 }))),
    filtroPaises(lista, paisLicencias, (c) => { paisLicencias = c; pintarVehiculos(panel, ctx); }, { marcar: sinLicencias }),
    datos.tiposVehiculo.length
      ? tabla('Tipos de vehículo', [['Tipo de vehículo', t => t.nombre], ['Licencias que acepta', t => chipsLic(t)], ['Estado', t => chipActivo(t.activo)]], datos.tiposVehiculo, {
        inactiva: t => !t.activo,
        acciones: t => [boton('Licencias', () => licencias(t), false, { 'aria-label': `Licencias de ${t.nombre}` }),
          boton('Renombrar', () => formularioNombre(ctx, { catalogo: 'tipos-vehiculo', singular: 'del tipo de vehículo', fila: t, maximo: 60 }), false, { 'aria-label': `Renombrar ${t.nombre}` }),
          alternar(ctx, 'tipos-vehiculo', t, t.activo ? 'Tipo desactivado.' : 'Tipo activado.')],
        tarjeta: t => [h('div', { class: 'plt-tarjeta-fila' }, h('strong', { text: t.nombre }), chipActivo(t.activo)), chipsLic(t)]
      })
      : vacio({ icono: 'car-outline', titulo: 'Aún no hay tipos de vehículo', acciones: [] }),
    aviso('Las licencias dependen de cada país: cambia de país arriba para definirlas.', 'info'));
}
