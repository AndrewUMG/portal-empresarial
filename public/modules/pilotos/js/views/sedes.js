// public/modules/pilotos/js/views/sedes.js
// Sedes: nombre, país (de ahí salen moneda, zonas y licencias) y departamentos que pueden pedir tareas.
import { h, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, select, casilla, nota, validar } from '../components/campos.js';
import { cabecera, chip, chipActivo, doble, tabla, hoja, botonNuevo, plural, grupoComoCampo } from './piezas.js';
import { boton, vacio } from './estados.js';

const encargadosDe = (datos, sedeId) => datos.usuarios.filter(u => u.activo && u.funcion === 'encargado' && u.sedes.includes(sedeId)).map(u => u.nombre);
const departamentosDe = (datos, sedeId) => {
  const activos = new Set(datos.departamentos.filter(d => d.activo).map(d => d.id));
  return datos.sedeDepartamentos.filter(r => r.sede_id === sedeId && activos.has(r.departamento_id)).length;
};

export function pintarSedes(panel, ctx) {
  const { datos } = ctx;
  const pais = (codigo) => datos.paises.find(p => p.codigo === codigo) || { nombre: codigo, moneda_codigo: '' };
  const opcionesPais = datos.paises.map(p => ({ valor: p.codigo, texto: `${p.nombre} (${p.moneda_codigo})` }));

  function formulario(sede) {
    const nombre = linea('Nombre de la sede', { obligatorio: true, max: 80, valor: sede ? sede.nombre : '' });
    const campoPais = select('País', opcionesPais, { obligatorio: true, vacio: 'Elige el país', valor: sede ? sede.pais : '', ayuda: 'De él salen la moneda, las zonas y las licencias.' });
    const activo = sede ? casilla('Sede activa', Boolean(sede.activo)) : null;
    const departamentos = sede ? [] : datos.departamentos.filter(d => d.activo).map(d => ({ d, c: casilla(d.nombre, true) }));
    const lista = sede ? null : h('fieldset', { class: 'plt-campo' }, h('legend', { text: 'Departamentos que pueden pedir tareas *' }), h('div', { class: 'plt-formulario-hoja' }, departamentos.map(x => x.c.el)));
    const contenido = [nombre.el, campoPais.el, activo && activo.el, lista, sede ? null : nota('Podrás cambiar los departamentos después en la sección Departamentos.')];
    hoja(sede ? `Editar ${sede.nombre}` : 'Nueva sede', contenido, sede ? 'Guardar' : 'Crear sede', async () => {
      const elegidos = departamentos.filter(x => x.c.valor()).map(x => x.d.id);
      if (!validar([[nombre, 'Escribe el nombre.'], [campoPais, 'Elige el país.'], ...(lista ? [[grupoComoCampo(lista), 'Elige al menos un departamento.', elegidos.length > 0]] : [])])) return false;
      const cuerpo = { nombre: nombre.valor(), pais: campoPais.valor(), ...(activo ? { activo: activo.valor() } : {}) };
      if (sede) {
        await api.editarElemento('sedes', sede.id, cuerpo);
        await ctx.recargar('Sede guardada.');
        return true;
      }
      const { id } = await api.crearElemento('sedes', cuerpo);
      try {
        await api.departamentosDeSede(id, elegidos);
        await ctx.recargar('Sede creada.');
      } catch (error) {
        await ctx.recargar();
        window.toast?.error('Sede creada sin departamentos', `${error.message} Actívalos en la sección Departamentos.`);
      }
      return true;
    }, { subtitulo: sede ? 'Si ya tiene tareas, el país no se puede cambiar.' : undefined });
  }

  montar(panel,
    cabecera('Sedes', 'Cada sede pertenece a un país. Nada se elimina: se desactiva.', botonNuevo('Nueva sede', () => formulario(null))),
    datos.sedes.length
      ? tabla('Sedes', [
        ['Sede', s => doble(s.nombre, `${pais(s.pais).nombre} · ${pais(s.pais).moneda_codigo}`)],
        ['Departamentos', s => (departamentosDe(datos, s.id) ? plural(departamentosDe(datos, s.id), 'departamento', 'departamentos') : chip('Sin departamentos', 'atencion'))],
        ['Encargados', s => (encargadosDe(datos, s.id).join(', ') || chip('Sin encargado', 'atencion'))],
        ['Estado', s => chipActivo(s.activo)]
      ], datos.sedes, {
        inactiva: s => !s.activo,
        acciones: s => [boton('Editar', () => formulario(s), false, { 'aria-label': `Editar ${s.nombre}` })],
        tarjeta: s => [
          h('div', { class: 'plt-tarjeta-fila' }, doble(s.nombre, `${pais(s.pais).nombre} · ${pais(s.pais).moneda_codigo}`), chipActivo(s.activo)),
          h('p', { class: 'plt-tenue', text: `${plural(departamentosDe(datos, s.id), 'departamento', 'departamentos')} · ${encargadosDe(datos, s.id).join(', ') || 'sin encargado'}` })
        ]
      })
      : vacio({ icono: 'business-outline', titulo: 'Aún no hay sedes', texto: 'Crea la primera sede para empezar a configurar el módulo.', acciones: [botonNuevo('Nueva sede', () => formulario(null))] }));
}
