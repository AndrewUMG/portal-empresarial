// public/modules/pilotos/js/views/piezas.js
// Piezas que comparten las pantallas de Administración: chips, interruptor, tabla con tarjetas y hojas de formulario.
import { h, icono } from '../utils/dom.js';
import { abrirHoja } from '../components/modal.js';
import { boton } from './estados.js';

export const chip = (texto, tipo = 'neutro') => h('span', { class: `plt-chip plt-chip--${tipo}`, text: texto });
export const chipActivo = (activo) => chip(activo ? 'Activo' : 'Inactivo', activo ? 'exito' : 'neutro');
export const aviso = (texto, tipo = 'info') => h('div', { class: `plt-aviso plt-aviso--${tipo}` },
  icono(tipo === 'peligro' || tipo === 'atencion' ? 'warning-outline' : 'information-circle-outline'), h('span', { text: texto }));
export const doble = (principal, detalle) => h('div', { class: 'plt-doble' }, h('strong', { text: principal || '—' }), detalle ? h('small', { text: detalle }) : null);
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function interruptor(marcado, etiqueta, alCambiar, { deshabilitado = false } = {}) {
  const input = h('input', { type: 'checkbox', role: 'switch', 'aria-label': etiqueta, checked: marcado, disabled: deshabilitado });
  if (alCambiar) input.addEventListener('change', () => alCambiar(input.checked, input));
  return h('label', { class: 'plt-interruptor' }, input, h('span', { class: 'plt-interruptor-pista', 'aria-hidden': 'true' }));
}

export const botonIcono = (nombre, etiqueta, alHacerClic) =>
  h('button', { type: 'button', class: 'plt-icono-boton', 'aria-label': etiqueta, title: etiqueta, onclick: alHacerClic }, icono(nombre));

// Cabecera de cada sección: título, explicación y la acción principal.
export const cabecera = (titulo, texto, ...acciones) => h('div', { class: 'plt-panel-cab' },
  h('div', {}, h('h2', { text: titulo }), texto ? h('p', { text: texto }) : null),
  acciones.length ? h('div', { class: 'plt-botones' }, acciones) : null);

// Título de pantalla (igual al de Administración): h1, explicación y la acción principal a la derecha.
export const titulo = (texto, detalle, ...acciones) => h('div', { class: 'plt-pagina-titulo' },
  h('div', {}, h('h1', { text: texto }), detalle ? h('p', { text: detalle }) : null),
  acciones.length ? h('div', { class: 'plt-botones plt-botones--titulo' }, acciones) : null);

// Tabla en la computadora y tarjetas en el celular, de las mismas filas.
// columnas: [[título, celda(f)]] · tarjeta(f): contenido de la tarjeta · acciones(f): botones de la fila · inactiva(f)
export function tabla(etiqueta, columnas, filas, { acciones, tarjeta, inactiva = () => false, abrir = null }) {
  return [
    h('div', { class: 'plt-tabla-contenedor', role: 'region', 'aria-label': etiqueta, tabindex: '0' }, h('table', { class: 'plt-tabla' },
      h('thead', {}, h('tr', {}, columnas.map(c => h('th', { scope: 'col', text: c[0] })), h('th', { scope: 'col' }, h('span', { class: 'plt-oculto', text: 'Acciones' })))),
      h('tbody', {}, filas.map(f => h('tr', { class: `${inactiva(f) ? 'plt-fila-inactiva' : ''}${abrir ? ' plt-fila-clic' : ''}`.trim(), onclick: abrir ? (e) => { if (!e.target.closest('button, a')) abrir(f); } : null },
        columnas.map(c => h('td', {}, c[1](f))), h('td', { class: 'plt-celda-accion' }, h('div', { class: 'plt-botones' }, acciones(f)))))))),
    h('ul', { class: 'plt-tarjetas', 'aria-label': etiqueta }, filas.map(f => h('li', { class: `plt-tarjeta${inactiva(f) ? ' plt-tarjeta--inactiva' : ''}${abrir ? ' plt-tarjeta--clic' : ''}`, tabindex: abrir ? '0' : null, role: abrir ? 'button' : null,
      onclick: abrir ? (e) => { if (!e.target.closest('button, a')) abrir(f); } : null, onkeydown: abrir ? (e) => { if (e.key === 'Enter') abrir(f); } : null },
      tarjeta(f), h('div', { class: 'plt-botones' }, acciones(f)))))
  ];
}

// Hoja con formulario: el error del servidor aparece dentro de la hoja.
export function hoja(titulo, contenido, texto, guardar, extra = {}) {
  return abrirHoja({
    titulo, contenido: h('div', { class: 'plt-formulario-hoja' }, contenido), ...extra,
    acciones: [{ texto, textoOcupado: 'Guardando…', alHacerClic: guardar }]
  });
}

export const botonNuevo = (texto, alHacerClic) => boton(texto, alHacerClic, true);

// Chips de país (con punto si algo falta). paises: [{codigo, nombre}]
export function filtroPaises(paises, activo, alElegir, { marcar = () => false, todos = false } = {}) {
  const lista = todos ? [{ codigo: '', nombre: 'Todos' }, ...paises] : paises;
  return h('div', { class: 'plt-chips', role: 'tablist', 'aria-label': 'País' }, lista.map(p => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(p.codigo === activo), class: `plt-filtro${p.codigo === activo ? ' plt-filtro--activo' : ''}`,
    onclick: () => alElegir(p.codigo)
  }, p.nombre, marcar(p.codigo) ? h('span', { class: 'plt-punto', title: 'Falta configurar' }) : null)));
}

// Un grupo de casillas (fieldset) que `validar` puede marcar como un campo más.
export const grupoComoCampo = (grupo) => ({
  el: grupo, control: grupo.querySelector('input:not(:disabled)') || grupo, valor: () => 'x',
  error: (texto) => grupo.classList.toggle('plt-campo--error', Boolean(texto))
});
