// public/modules/pilotos/js/views/estados.js
// Pantallas de mensaje: cargando, vacío, error y sin acceso.
import { h, icono, montar } from '../utils/dom.js';

export const enlace = (texto, href, primario = true) => h('a', { class: `btn ${primario ? 'btn--primary' : 'btn--ghost'}`, href, text: texto });
export const boton = (texto, alHacerClic, primario = true, extra = {}) =>
  h('button', { class: `btn ${primario ? 'btn--primary' : 'btn--ghost'}`, type: 'button', onclick: alHacerClic, ...extra }, texto);

export function pantallaMensaje({ icono: nombre = 'information-circle-outline', titulo, texto, acciones = [], tono = '' }) {
  return h('section', { class: 'plt-card plt-mensaje' },
    h('div', { class: `plt-mensaje-icono ${tono ? `plt-mensaje-icono--${tono}` : ''}`.trim() }, icono(nombre)),
    h('h2', { class: 'plt-mensaje-titulo', text: titulo }),
    texto ? h('p', { class: 'plt-mensaje-texto', text: texto }) : null,
    acciones.length ? h('div', { class: 'plt-mensaje-acciones' }, acciones) : null);
}

export const vacio = ({ icono: nombre = 'file-tray-outline', titulo, texto, acciones = [] }) =>
  h('div', { class: 'plt-vacio' }, icono(nombre), h('h3', { text: titulo }), texto ? h('p', { text: texto }) : null, acciones.length ? h('div', { class: 'plt-mensaje-acciones' }, acciones) : null);

export const cargando = () => h('div', { class: 'plt-cargando', role: 'status' },
  h('div', { class: 'plt-esqueleto', 'aria-hidden': 'true' }, [1, 2, 3, 4].map(() => h('span'))), h('p', { text: 'Cargando…' }));

export function sinAcceso(cont) {
  montar(cont, pantallaMensaje({ icono: 'lock-closed-outline', tono: 'peligro', titulo: 'No tienes acceso a esta sección', texto: 'Si lo necesitas, pídelo a quien administra el módulo.' }));
  return {};
}

export function mostrarError(cont, error, reintentar) {
  montar(cont, pantallaMensaje({
    icono: error && error.sinConexion ? 'cloud-offline-outline' : 'alert-circle-outline', tono: 'peligro',
    titulo: 'No se pudo cargar la información', texto: (error && error.message) || 'Revisa tu conexión e inténtalo de nuevo.',
    acciones: reintentar ? [boton('Reintentar', reintentar)] : []
  }));
}
