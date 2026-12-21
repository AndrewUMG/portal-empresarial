// public/modules/pilotos/js/views/departamentos.js
// Departamentos solicitantes: qué departamentos pueden pedir tareas en cada sede.
// «Por sede» sirve para configurar una sede; «Por departamento», para saber dónde se usa un departamento.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, select, casilla, nota, validar } from '../components/campos.js';
import { cabecera, chip, interruptor, hoja, botonNuevo, aviso, plural } from './piezas.js';
import { boton, vacio } from './estados.js';

let vista = 'sede';
let seleccion = { sede: null, dep: null };
let busqueda = '';

export function pintarDepartamentos(panel, ctx) {
  const { datos } = ctx;
  const activas = datos.sedes.filter(s => s.activo);
  const deps = datos.departamentos;
  const depsActivos = deps.filter(d => d.activo);
  const enlazado = (sedeId, depId) => datos.sedeDepartamentos.some(r => r.sede_id === sedeId && r.departamento_id === depId);
  const depsDeSede = (sedeId) => depsActivos.filter(d => enlazado(sedeId, d.id)).map(d => d.id);
  const sedesDeDep = (depId) => activas.filter(s => enlazado(s.id, depId)).map(s => s.id);
  // Personas activas que pidieron tareas por ese departamento en esa sede: bloquean quitarlo.
  const ocupantes = (sedeId, depId) => datos.usuarios.filter(u => u.activo && u.funcion === 'departamento' && u.departamento_id === depId && u.sedes.includes(sedeId));
  let abierto = false;

  const lista = vista === 'sede' ? activas : deps;
  const idSel = vista === 'sede' ? 'sede' : 'dep';
  if (!lista.some(x => x.id === seleccion[idSel])) seleccion[idSel] = lista.length ? lista[0].id : null;

  function formularioDepartamento(dep) {
    const nombre = linea('Nombre del departamento', { obligatorio: true, max: 80, valor: dep ? dep.nombre : '' });
    const activo = dep ? casilla('Departamento activo', Boolean(dep.activo)) : null;
    const sedes = dep ? [] : activas.map(s => ({ s, c: casilla(s.nombre, true) }));
    const lugares = dep ? null : h('fieldset', { class: 'plt-campo' }, h('legend', { text: 'Sedes donde puede pedir tareas' }), h('div', { class: 'plt-formulario-hoja' }, sedes.map(x => x.c.el)));
    hoja(dep ? `Editar ${dep.nombre}` : 'Nuevo departamento', [nombre.el, activo && activo.el, lugares], dep ? 'Guardar' : 'Crear departamento', async () => {
      if (!validar([[nombre, 'Escribe el nombre.']])) return false;
      if (dep) {
        await api.editarElemento('departamentos', dep.id, { nombre: nombre.valor(), activo: activo.valor() });
        await ctx.recargar('Departamento guardado.');
        return true;
      }
      const { id } = await api.crearElemento('departamentos', { nombre: nombre.valor() });
      const elegidas = sedes.filter(x => x.c.valor()).map(x => x.s.id);
      try {
        if (elegidas.length) await api.sedesDeDepartamento(id, elegidas);
        await ctx.recargar('Departamento creado.');
      } catch (error) {
        await ctx.recargar();
        window.toast?.error('Departamento creado sin sedes', error.message);
      }
      seleccion.dep = id;
      return true;
    });
  }

  const cambiarSede = (sedeId, nuevos) => ctx.hacer(() => api.departamentosDeSede(sedeId, nuevos), 'Departamentos de la sede guardados.');
  const cambiarDep = (depId, nuevas) => ctx.hacer(() => api.sedesDeDepartamento(depId, nuevas), 'Sedes del departamento guardadas.');

  function copiarDe(sede) {
    const otras = activas.filter(s => s.id !== sede.id);
    const origen = select('Copiar de la sede', otras.map(s => ({ valor: s.id, texto: `${s.nombre} (${plural(depsDeSede(s.id).length, 'departamento', 'departamentos')})` })), { obligatorio: true, vacio: 'Elige una sede' });
    hoja(`Copiar departamentos a ${sede.nombre}`, [origen.el, nota('Se reemplaza la lista actual. Los departamentos con usuarios activos en esta sede se conservan.')], 'Copiar', async () => {
      if (!validar([[origen, 'Elige la sede de origen.']])) return false;
      const conservar = depsDeSede(sede.id).filter(id => ocupantes(sede.id, id).length);
      const nuevos = [...new Set([...depsDeSede(Number(origen.valor())), ...conservar])];
      await api.departamentosDeSede(sede.id, nuevos);
      await ctx.recargar('Departamentos copiados.');
      return true;
    });
  }

  function detalleDeSede(sede) {
    const activos = depsDeSede(sede.id);
    return h('div', { class: 'plt-md-detalle' },
      h('div', { class: 'plt-md-cab' }, h('div', {}, h('h3', { text: sede.nombre }), h('p', { text: `${activos.length} de ${depsActivos.length} departamentos activos` })),
        otrasSedes(sede) ? boton('Copiar de otra sede', () => copiarDe(sede), false) : null),
      depsActivos.length ? depsActivos.map(d => {
        const bloqueo = ocupantes(sede.id, d.id);
        return h('div', { class: 'plt-md-fila' },
          h('div', { class: 'plt-doble' }, h('strong', { text: d.nombre }), bloqueo.length ? h('small', { text: `Con usuarios activos: ${bloqueo.map(u => u.nombre).join(', ')}` }) : null),
          bloqueo.length ? icono('lock-closed-outline') : null,
          interruptor(activos.includes(d.id), `${d.nombre} en ${sede.nombre}`, (marcado) => cambiarSede(sede.id, marcado ? [...activos, d.id] : activos.filter(id => id !== d.id)), { deshabilitado: bloqueo.length > 0 }));
      }) : h('div', { class: 'plt-md-fila' }, h('span', { class: 'plt-tenue', text: 'No hay departamentos activos. Crea uno con «Nuevo departamento».' })),
      h('div', { class: 'plt-md-pie', text: 'Un departamento con usuarios activos en la sede no se puede quitar hasta cambiar a esas personas.' }));
  }
  const otrasSedes = (sede) => activas.some(s => s.id !== sede.id);

  function detalleDeDep(dep) {
    const donde = sedesDeDep(dep.id);
    return h('div', { class: 'plt-md-detalle' },
      h('div', { class: 'plt-md-cab' }, h('div', {}, h('h3', { text: dep.nombre }), h('p', { text: dep.activo ? `Usado en ${donde.length} de ${activas.length} sedes` : 'Departamento inactivo' })),
        boton('Editar', () => formularioDepartamento(dep), false)),
      !dep.activo ? h('div', { class: 'plt-md-fila' }, h('span', { class: 'plt-tenue', text: 'Actívalo en «Editar» para asignarlo a sedes.' }))
        : activas.map(s => {
          const bloqueo = ocupantes(s.id, dep.id);
          return h('div', { class: 'plt-md-fila' },
            h('div', { class: 'plt-doble' }, h('strong', { text: s.nombre }), bloqueo.length ? h('small', { text: `Con usuarios activos: ${bloqueo.map(u => u.nombre).join(', ')}` }) : null),
            bloqueo.length ? icono('lock-closed-outline') : null,
            interruptor(donde.includes(s.id), `${dep.nombre} en ${s.nombre}`, (marcado) => cambiarDep(dep.id, marcado ? [...donde, s.id] : donde.filter(id => id !== s.id)), { deshabilitado: bloqueo.length > 0 }));
        }));
  }

  function pintar() {
    const q = busqueda.trim().toLowerCase();
    const filtrada = lista.filter(x => !q || x.nombre.toLowerCase().includes(q));
    const buscador = h('input', { type: 'search', placeholder: vista === 'sede' ? 'Buscar sede…' : 'Buscar departamento…', 'aria-label': 'Buscar', value: busqueda });
    buscador.addEventListener('input', () => { busqueda = buscador.value; pintarLista(); });
    const cuerpoLista = h('div', { class: 'plt-md-scroll' });
    const elegir = (id) => { seleccion[idSel] = id; abierto = true; pintar(); };

    function pintarLista() {
      const q2 = busqueda.trim().toLowerCase();
      cuerpoLista.replaceChildren(...lista.filter(x => !q2 || x.nombre.toLowerCase().includes(q2)).map(x => {
        const n = vista === 'sede' ? depsDeSede(x.id).length : sedesDeDep(x.id).length;
        const total = vista === 'sede' ? depsActivos.length : activas.length;
        const falta = vista === 'sede' ? n === 0 : (x.activo && n === 0);
        return h('button', { type: 'button', class: 'plt-md-item', 'aria-current': String(x.id === seleccion[idSel]), onclick: () => elegir(x.id) },
          h('span', {}, x.nombre, !x.activo ? h('small', { text: 'Inactivo' }) : null),
          h('span', { class: `plt-md-cuenta${falta ? ' plt-md-cuenta--alerta' : ''}` }, falta ? icono('warning-outline') : null, `${n} de ${total}`));
      }));
      if (!cuerpoLista.children.length) cuerpoLista.append(h('p', { class: 'plt-tenue', style: 'padding:14px', text: 'Nada coincide con la búsqueda.' }));
    }
    pintarLista();

    const actual = lista.find(x => x.id === seleccion[idSel]);
    const volver = h('button', { type: 'button', class: 'btn btn--ghost plt-md-volver', onclick: () => { abierto = false; pintar(); } }, icono('chevron-back-outline'), 'Volver');
    const detalle = actual ? (vista === 'sede' ? detalleDeSede(actual) : detalleDeDep(actual)) : vacio({ icono: 'people-circle-outline', titulo: 'Nada que mostrar', texto: vista === 'sede' ? 'Crea una sede primero.' : 'Crea un departamento.' });
    detalle.prepend(volver);

    const pestanas = h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'Vista' }, [['sede', 'Por sede'], ['dep', 'Por departamento']].map(([v, t]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(v === vista), class: `plt-filtro${v === vista ? ' plt-filtro--activo' : ''}`,
      onclick: () => { vista = v; busqueda = ''; abierto = false; pintarDepartamentos(panel, ctx); }
    }, t)));
    const sinAsignar = depsActivos.length && !activas.length;
    montar(panel,
      cabecera('Departamentos', 'Qué departamentos pueden pedir tareas en cada sede.', botonNuevo('Nuevo departamento', () => formularioDepartamento(null))),
      pestanas,
      sinAsignar ? aviso('Crea una sede para poder asignar departamentos.', 'atencion') : null,
      h('div', { class: `plt-md${abierto ? ' plt-md--detalle' : ''}` }, h('div', { class: 'plt-md-lista' }, buscador, cuerpoLista, h('div', { class: 'plt-md-pie', text: vista === 'sede' ? `${activas.length} sedes activas` : `${deps.length} departamentos` })), detalle));
  }
  pintar();
}
