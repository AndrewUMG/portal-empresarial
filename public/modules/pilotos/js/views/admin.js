// public/modules/pilotos/js/views/admin.js
// Administración: menú de secciones a la izquierda (lista desplegable en el celular) y la sección abierta a la derecha.
// Cada sección recibe el panel y un contexto con los datos, `recargar` (vuelve a pedir y repinta) y `hacer` (acción con aviso de error).
import { h, icono, montar } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { sinAcceso } from './estados.js';
import { pintarResumen } from './resumen.js';
import { pintarSedes } from './sedes.js';
import { pintarDepartamentos } from './departamentos.js';
import { pintarUsuarios } from './usuarios.js';
import { pintarZonas, pintarTipos, pintarPuntos, pintarMotivos, pintarVehiculos as pintarLicencias } from './catalogos.js';
import { pintarPilotos, pintarExternos, pintarVehiculosSede } from './operacion.js';

// grupo 'operacion': encargado (gestiona) y gerente (consulta) de sus sedes; 'config': solo el administrador.
export const SECCIONES = [
  { id: 'resumen', grupo: 'config', texto: 'Resumen', icono: 'speedometer-outline', pintar: pintarResumen },
  { id: 'pilotos', grupo: 'operacion', texto: 'Pilotos', icono: 'person-circle-outline', pintar: pintarPilotos },
  { id: 'externos', grupo: 'operacion', texto: 'Externos', icono: 'swap-horizontal-outline', pintar: pintarExternos },
  { id: 'vehiculos', grupo: 'operacion', texto: 'Vehículos', icono: 'car-outline', pintar: pintarVehiculosSede },
  { id: 'sedes', grupo: 'config', texto: 'Sedes', icono: 'business-outline', pintar: pintarSedes },
  { id: 'departamentos', grupo: 'config', texto: 'Departamentos', icono: 'people-circle-outline', pintar: pintarDepartamentos },
  { id: 'usuarios', grupo: 'config', texto: 'Usuarios y funciones', icono: 'person-outline', pintar: pintarUsuarios },
  { id: 'zonas', grupo: 'config', texto: 'Zonas', icono: 'map-outline', pintar: pintarZonas },
  { id: 'tipos', grupo: 'config', texto: 'Tipos de tarea', icono: 'list-outline', pintar: pintarTipos },
  { id: 'puntos', grupo: 'config', texto: 'Puntos de recolección', icono: 'location-outline', pintar: pintarPuntos },
  { id: 'motivos', grupo: 'config', texto: 'Motivos', icono: 'chatbox-ellipses-outline', pintar: pintarMotivos },
  { id: 'licencias', grupo: 'config', texto: 'Tipos de vehículo y licencias', icono: 'construct-outline', pintar: pintarLicencias }
];
const GRUPOS = [['operacion', 'Operación de la sede'], ['config', 'Configuración del módulo']];

export async function mostrarAdmin(cont, persona, idSeccion) {
  const operador = persona.administrador || ['encargado', 'gerente'].includes(persona.funcion);
  if (!operador) return sinAcceso(cont);
  const visibles = SECCIONES.filter(s => (s.grupo === 'config' ? persona.administrador : true));
  const seccion = visibles.find(s => s.id === idSeccion) || visibles.find(s => s.id === (persona.administrador ? 'resumen' : 'pilotos'));
  // La configuración completa solo la pide el administrador; la operación usa las listas activas de su alcance.
  const cargar = () => (seccion.grupo === 'config' ? api.config() : api.catalogos());
  let datos = await cargar();
  const panel = h('div', { class: 'plt-panel' });

  const menu = h('nav', { class: 'plt-subnav', 'aria-label': 'Secciones de Administración' },
    GRUPOS.filter(([g]) => visibles.some(s => s.grupo === g)).map(([g, titulo]) => [
      h('div', { class: 'plt-subnav-grupo' }, h('strong', { text: titulo })),
      visibles.filter(s => s.grupo === g).map(s => h('a', { href: `#/admin/${s.id}`, 'aria-current': s.id === seccion.id ? 'page' : null }, icono(s.icono), h('span', { text: s.texto })))
    ]));
  const lista = h('select', { class: 'plt-select-filtro', 'aria-label': 'Sección' },
    GRUPOS.filter(([g]) => visibles.some(s => s.grupo === g)).map(([g, titulo]) => h('optgroup', { label: titulo },
      visibles.filter(s => s.grupo === g).map(s => h('option', { value: s.id, text: s.texto, selected: s.id === seccion.id })))));
  lista.addEventListener('change', () => { window.location.hash = `#/admin/${lista.value}`; });
  const movil = h('div', { class: 'plt-subnav-movil' }, lista);

  const contexto = {
    get datos() { return datos; },
    persona,
    irA: (id) => { window.location.hash = `#/admin/${id}`; },
    aviso: (mensaje = 'Cambios guardados.') => window.toast?.success('Listo', mensaje),
    // Vuelve a pedir los datos y repinta la sección sin salir de ella.
    async recargar(mensaje) {
      datos = await cargar();
      await seccion.pintar(panel, contexto);
      if (mensaje) contexto.aviso(mensaje);
    },
    // Para lo que se hace con un clic, sin hoja: el error se avisa arriba.
    async hacer(operacion, mensaje) {
      try { await operacion(); await contexto.recargar(mensaje); } catch (error) { window.toast?.error('No se pudo guardar', error.message); await contexto.recargar().catch(() => {}); }
    }
  };

  montar(cont, h('div', { class: 'plt-pagina-titulo' }, h('div', {}, h('h1', { text: 'Administración' }), h('p', { text: persona.administrador ? 'Configura sedes, personas y listas del módulo.' : 'Pilotos, externos y vehículos de tus sedes.' }))),
    movil, h('div', { class: 'plt-admin' }, menu, panel));
  await seccion.pintar(panel, contexto);
  return {};
}
