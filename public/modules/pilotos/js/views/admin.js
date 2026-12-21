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
import { pintarZonas, pintarTipos, pintarPuntos, pintarMotivos, pintarVehiculos } from './catalogos.js';

export const SECCIONES = [
  { id: 'resumen', texto: 'Resumen', icono: 'speedometer-outline', pintar: pintarResumen },
  { id: 'sedes', texto: 'Sedes', icono: 'business-outline', pintar: pintarSedes },
  { id: 'departamentos', texto: 'Departamentos', icono: 'people-circle-outline', pintar: pintarDepartamentos },
  { id: 'usuarios', texto: 'Usuarios y funciones', icono: 'person-outline', pintar: pintarUsuarios },
  { id: 'zonas', texto: 'Zonas', icono: 'map-outline', pintar: pintarZonas },
  { id: 'tipos', texto: 'Tipos de tarea', icono: 'list-outline', pintar: pintarTipos },
  { id: 'puntos', texto: 'Puntos de recolección', icono: 'location-outline', pintar: pintarPuntos },
  { id: 'motivos', texto: 'Motivos', icono: 'chatbox-ellipses-outline', pintar: pintarMotivos },
  { id: 'vehiculos', texto: 'Tipos de vehículo y licencias', icono: 'car-outline', pintar: pintarVehiculos }
];

export async function mostrarAdmin(cont, persona, idSeccion) {
  if (!persona.administrador) return sinAcceso(cont);
  const seccion = SECCIONES.find(s => s.id === idSeccion) || SECCIONES[0];
  let datos = await api.config();
  const panel = h('div', { class: 'plt-panel' });

  const menu = h('nav', { class: 'plt-subnav', 'aria-label': 'Secciones de Administración' },
    h('div', { class: 'plt-subnav-grupo' }, h('strong', { text: 'Configuración del módulo' })),
    SECCIONES.map(s => h('a', { href: `#/admin/${s.id}`, 'aria-current': s.id === seccion.id ? 'page' : null }, icono(s.icono), h('span', { text: s.texto }))));
  const lista = h('select', { class: 'plt-select-filtro', 'aria-label': 'Sección' },
    SECCIONES.map(s => h('option', { value: s.id, text: s.texto, selected: s.id === seccion.id })));
  lista.addEventListener('change', () => { window.location.hash = `#/admin/${lista.value}`; });
  const movil = h('div', { class: 'plt-subnav-movil' }, lista);

  const contexto = {
    get datos() { return datos; },
    persona,
    irA: (id) => { window.location.hash = `#/admin/${id}`; },
    aviso: (mensaje = 'Cambios guardados.') => window.toast?.success('Listo', mensaje),
    // Vuelve a pedir la configuración y repinta la sección sin salir de ella.
    async recargar(mensaje) {
      datos = await api.config();
      await seccion.pintar(panel, contexto);
      if (mensaje) contexto.aviso(mensaje);
    },
    // Para lo que se hace con un clic, sin hoja: el error se avisa arriba.
    async hacer(operacion, mensaje) {
      try { await operacion(); await contexto.recargar(mensaje); } catch (error) { window.toast?.error('No se pudo guardar', error.message); await contexto.recargar().catch(() => {}); }
    }
  };

  montar(cont, h('div', { class: 'plt-pagina-titulo' }, h('div', {}, h('h1', { text: 'Administración' }), h('p', { text: 'Configura sedes, personas y listas del módulo.' }))),
    movil, h('div', { class: 'plt-admin' }, menu, panel));
  await seccion.pintar(panel, contexto);
  return {};
}
