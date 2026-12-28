// public/modules/pilotos/js/views/resumen.js
// Resumen: lo que falta configurar (con enlace directo), cuántos elementos hay y los últimos cambios.
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { cabecera, plural } from './piezas.js';
import { cuando } from '../utils/formato.js';

const AREAS = [
  ['sedes', 'Sedes', 'business-outline', 'sedes'], ['departamentos', 'Departamentos', 'people-circle-outline', 'departamentos'],
  ['usuarios', 'Usuarios', 'person-outline', 'usuarios'], ['zonas', 'Zonas', 'map-outline', 'zonas'],
  ['tipos', 'Tipos de tarea', 'list-outline', 'tipos'], ['puntos', 'Puntos de recolección', 'location-outline', 'puntos'],
  ['motivos', 'Motivos', 'chatbox-ellipses-outline', 'motivos'], ['tipos_vehiculo', 'Tipos de vehículo', 'car-outline', 'licencias']
];

export async function pintarResumen(panel) {
  const r = await api.resumen();
  const p = r.pendientes;
  const nombres = (lista) => lista.map(x => x.nombre).join(', ');
  const pendientes = [
    p.sinEncargado.length && [`${plural(p.sinEncargado.length, 'sede no tiene', 'sedes no tienen')} encargado: ${nombres(p.sinEncargado)}.`, 'usuarios', 'Asignar'],
    p.sinDepartamentos.length && [`${plural(p.sinDepartamentos.length, 'sede no tiene', 'sedes no tienen')} departamentos: ${nombres(p.sinDepartamentos)}.`, 'departamentos', 'Elegir'],
    p.paisesSinZonas.length && [`Sin zonas activas en: ${nombres(p.paisesSinZonas)}.`, 'zonas', 'Agregar'],
    p.paisesSinLicencias.length && [`Sin licencias por tipo de vehículo en: ${nombres(p.paisesSinLicencias)}.`, 'licencias', 'Definir'],
    p.usuariosSinPermiso.length && [`${plural(p.usuariosSinPermiso.length, 'persona tiene función pero su rol no tiene', 'personas tienen función pero su rol no tiene')} permiso para el módulo: ${nombres(p.usuariosSinPermiso)}. Se corrige en Administración Central → Roles.`, null, null]
  ].filter(Boolean);

  montar(panel,
    cabecera('Resumen', 'Lo que falta configurar y lo último que cambió.'),
    pendientes.length
      ? h('div', { class: 'plt-pendientes', role: 'list' }, pendientes.map(([texto, seccion, enlace]) => h('div', { class: 'plt-pendiente', role: 'listitem' },
        icono('warning-outline'), h('span', { text: texto }), seccion ? h('a', { href: `#/admin/${seccion}`, text: enlace }) : null)))
      : h('div', { class: 'plt-aviso plt-aviso--exito' }, icono('checkmark-circle-outline'), h('span', { text: 'Todo lo necesario está configurado.' })),
    h('div', { class: 'plt-areas' }, AREAS.map(([clave, texto, nombreIcono, seccion]) => h('a', { class: 'plt-area', href: `#/admin/${seccion}` },
      icono(nombreIcono), h('strong', { text: texto }), h('span', { text: String(r.conteos[clave] ?? 0) }), h('small', { text: 'activos' })))),
    h('section', { class: 'plt-card' }, h('h2', { text: 'Últimos cambios' }),
      r.recientes.length
        ? h('ul', { class: 'plt-lista-simple' }, r.recientes.map(m => h('li', {}, h('time', { text: cuando(m.fecha) }), h('span', { text: `${m.usuario}: ${m.accion}` }))))
        : h('p', { class: 'plt-tenue', text: 'Todavía no hay cambios registrados.' }),
      h('p', { class: 'plt-nota' }, h('a', { href: '#/movimientos', text: 'Ver todos los movimientos' }))));
}
