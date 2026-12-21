// public/modules/pilotos/js/components/deshacer.js
// Aviso flotante con «Deshacer» durante unos segundos tras una acción que se puede revertir.
import { h, icono } from '../utils/dom.js';

let actual = null;

export function ofrecerDeshacer(texto, deshacer, { segundos = 15 } = {}) {
  actual?.quitar();
  let temporizador = null;
  const quitar = () => { clearTimeout(temporizador); caja.remove(); if (actual && actual.caja === caja) actual = null; };
  const boton = h('button', { type: 'button', class: 'btn btn--sm btn--ghost plt-deshacer-boton' }, icono('arrow-undo-outline'), 'Deshacer');
  boton.addEventListener('click', async () => {
    boton.disabled = true;
    try { await deshacer(); } catch (e) { window.toast?.error('No se pudo deshacer', e.message); }
    quitar();
  });
  const caja = h('div', { class: 'plt-deshacer', role: 'status' }, h('span', { text: texto }), boton);
  document.body.append(caja);
  temporizador = setTimeout(quitar, segundos * 1000);
  actual = { caja, quitar };
  return quitar;
}
