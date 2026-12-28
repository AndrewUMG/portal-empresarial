// public/modules/pilotos/js/views/usuarios.js
// Usuarios y funciones: a una persona con cuenta del portal se le da una función, sus sedes y, si pide por un departamento, cuál.
// Las cuentas y los permisos se manejan en Administración Central; aquí solo se ve si falta el permiso.
import { h, montar, sinRebote } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, select, casilla, nota, validar } from '../components/campos.js';
import { cabecera, chip, chipActivo, doble, tabla, hoja, botonNuevo, grupoComoCampo } from './piezas.js';
import { boton, vacio } from './estados.js';

const FUNCIONES = [
  ['encargado', 'Encargado', 'Atiende las tareas de su sede'],
  ['departamento', 'Departamento', 'Pide tareas por su departamento'],
  ['gerente', 'Gerente', 'Ve y supervisa varias sedes']
];
const nombreFuncion = (f) => (FUNCIONES.find(x => x[0] === f) || [f, f])[1];

export function pintarUsuarios(panel, ctx) {
  const { datos } = ctx;
  const activas = datos.sedes.filter(s => s.activo);
  const nombreSedes = (u) => (u.todas_sedes ? 'Todas las sedes' : u.sedes.map(id => (datos.sedes.find(s => s.id === id) || {}).nombre).filter(Boolean).join(', ') || '—');

  function formulario(usuario) {
    let elegido = usuario ? { id: usuario.usuario_id, nombre: usuario.nombre } : null;
    const buscar = usuario ? null : linea('Usuario del portal', { obligatorio: true, placeholder: 'Buscar por nombre o correo…', max: 150 });
    const sugerencias = h('div', { class: 'plt-sugerencias', hidden: true });
    if (buscar) {
      const consultar = sinRebote(async () => {
        const q = buscar.valor();
        if (q.length < 2) { sugerencias.hidden = true; return; }
        const encontrados = await api.candidatos(q).catch(() => []);
        sugerencias.replaceChildren(...(encontrados.length
          ? encontrados.map(p => h('button', { type: 'button', class: 'plt-sugerencia', text: `${p.nombre} · ${p.rol}`, onclick: () => { elegido = p; buscar.poner(p.nombre); sugerencias.hidden = true; } }))
          : [h('p', { class: 'plt-sugerencia', text: 'Nadie más con ese nombre (o ya tiene función).' })]));
        sugerencias.hidden = false;
      });
      buscar.control.addEventListener('input', () => { elegido = null; consultar(); });
    }
    let funcion = usuario ? usuario.funcion : 'encargado';
    const segmentos = h('div', { class: 'plt-campo', role: 'radiogroup', 'aria-label': 'Función' }, h('label', { text: 'Función *' }),
      h('div', { class: 'plt-segmentos plt-segmentos--fijo' }, FUNCIONES.map(([v, t]) => h('label', { class: 'plt-segmento' },
        h('input', { type: 'radio', name: 'funcion', value: v, checked: v === funcion, onchange: () => { funcion = v; ajustar(); } }), h('span', { text: t })))),
      h('p', { class: 'plt-tenue', id: 'plt-funcion-ayuda' }));
    const departamento = select('Departamento', datos.departamentos.filter(d => d.activo || (usuario && d.id === usuario.departamento_id)).map(d => ({ valor: d.id, texto: d.nombre })), { obligatorio: true, vacio: 'Elige el departamento', valor: usuario && usuario.departamento_id ? usuario.departamento_id : '' });
    const todas = casilla('Todas las sedes (incluye las que se creen después)', Boolean(usuario && usuario.todas_sedes));
    const sedes = activas.map(s => ({ s, c: casilla(s.nombre, Boolean(usuario && usuario.sedes.includes(s.id))) }));
    const grupoSedes = h('fieldset', { class: 'plt-campo' }, h('legend', { text: 'Sedes *' }), h('div', { class: 'plt-formulario-hoja' }, todas.el, sedes.map(x => x.c.el)));
    const puesto = linea('Puesto (opcional)', { max: 60, valor: usuario ? usuario.puesto || '' : '' });
    const activo = usuario ? casilla('Persona activa en el módulo', Boolean(usuario.activo)) : null;
    const ayuda = () => segmentos.querySelector('#plt-funcion-ayuda');
    function ajustar() {
      ayuda().textContent = (FUNCIONES.find(f => f[0] === funcion) || [])[2] || '';
      departamento.el.hidden = funcion !== 'departamento';
      todas.el.hidden = funcion !== 'gerente';
      if (funcion !== 'gerente') todas.control.checked = false;
      sedes.forEach(x => { x.c.control.disabled = todas.valor(); });
    }
    todas.control.addEventListener('change', ajustar);
    const contenido = [buscar && buscar.el, sugerencias, usuario ? h('p', { class: 'plt-tenue', text: `${usuario.email} · rol ${usuario.rol}` }) : null, segmentos, departamento.el, grupoSedes, puesto.el, activo && activo.el,
      nota('Si su rol no tiene permiso para el módulo, la persona no podrá entrar. Eso se corrige en Administración Central → Roles.')];
    const hojaUsuario = hoja(usuario ? usuario.nombre : 'Dar acceso a un usuario', contenido, 'Guardar', async () => {
      const marcadas = sedes.filter(x => x.c.valor()).map(x => x.s.id);
      const reglas = [
        ...(buscar ? [[buscar, 'Elige a la persona en la lista.', Boolean(elegido)]] : []),
        ...(funcion === 'departamento' ? [[departamento, 'Elige el departamento.']] : []),
        [grupoComoCampo(grupoSedes), 'Elige al menos una sede.', todas.valor() || marcadas.length > 0]
      ];
      if (!validar(reglas)) return false;
      await api.guardarUsuario(elegido.id, {
        funcion, departamentoId: funcion === 'departamento' ? Number(departamento.valor()) : null,
        todasSedes: funcion === 'gerente' && todas.valor(), sedes: todas.valor() ? [] : marcadas, puesto: puesto.valor(), activo: activo ? activo.valor() : true
      });
      await ctx.recargar(usuario ? 'Cambios guardados.' : `${elegido.nombre} ya tiene acceso al módulo.`);
      return true;
    });
    ajustar();
    return hojaUsuario;
  }

  montar(panel,
    cabecera('Usuarios y funciones', 'Quién usa el módulo, con qué función y en qué sedes.', botonNuevo('Dar acceso a un usuario', () => formulario(null))),
    datos.usuarios.length
      ? tabla('Usuarios del módulo', [
        ['Persona', u => doble(u.nombre, u.puesto || u.rol)],
        ['Función', u => h('div', { class: 'plt-fila-chips' }, chip(nombreFuncion(u.funcion), 'info'), u.departamento ? chip(u.departamento) : null)],
        ['Sedes', u => nombreSedes(u)],
        ['Estado', u => h('div', { class: 'plt-fila-chips' }, chipActivo(u.activo), !u.acceso && u.activo ? chip('Falta permiso', 'atencion') : null)]
      ], datos.usuarios, {
        inactiva: u => !u.activo,
        acciones: u => [boton('Editar', () => formulario(u), false, { 'aria-label': `Editar a ${u.nombre}` })],
        tarjeta: u => [
          h('div', { class: 'plt-tarjeta-fila' }, doble(u.nombre, u.puesto || u.rol), chipActivo(u.activo)),
          h('div', { class: 'plt-fila-chips' }, chip(nombreFuncion(u.funcion), 'info'), u.departamento ? chip(u.departamento) : null, !u.acceso && u.activo ? chip('Falta permiso', 'atencion') : null),
          h('p', { class: 'plt-tenue', text: nombreSedes(u) })
        ]
      })
      : vacio({ icono: 'person-outline', titulo: 'Nadie tiene función todavía', texto: 'Da acceso a las personas que usarán el módulo: encargados, departamentos y gerentes.', acciones: [botonNuevo('Dar acceso a un usuario', () => formulario(null))] }));
}
