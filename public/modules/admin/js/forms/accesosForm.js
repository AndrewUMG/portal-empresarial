// Accesos adicionales de una persona: lo que da su rol sale fijo y lo marcado aquí se le suma solo a ella.
import { $$ } from '../utils/dom.js';
import { escapeHtml } from '../utils/formato.js';
import { abrirModal, mostrarErrorModal } from '../components/modal.js';
import { obtenerAccesos, guardarAccesos } from '../api/adminApi.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function moduloHtml(grupo, porRol, adicionales) {
  const abierto = grupo.permisos.some(p => adicionales.has(p.id));
  return `
    <details class="accesos-modulo" data-modulo="${escapeHtml(grupo.id)}"${abierto ? ' open' : ''}>
      <summary>
        <ion-icon name="chevron-forward-outline"></ion-icon>
        <span class="accesos-nombre">${escapeHtml(grupo.nombre)}</span>
        <span class="accesos-resumen"></span>
        <span class="accesos-marca" hidden></span>
      </summary>
      <div class="accesos-permisos">
        ${grupo.permisos.map(p => `
          <label class="permiso-item" title="${escapeHtml(p.descripcion || '')}">
            <input type="checkbox" class="chk-acceso" value="${p.id}" data-ver="${p.codigo === `${grupo.id}.ver`}"
              ${porRol.has(p.id) ? 'checked disabled data-rol="true"' : (adicionales.has(p.id) ? 'checked' : '')}>
            <span>${escapeHtml(p.nombre)}</span>
            ${porRol.has(p.id) ? '<span class="accesos-origen">Por su rol</span>' : ''}
          </label>
        `).join('')}
      </div>
    </details>`;
}

export async function abrirModalAccesos(usuario, alGuardar) {
  const { overlay, cerrar } = abrirModal({
    title: `Accesos adicionales — ${usuario.nombre}`,
    bodyHtml: '<p class="form-nota">Cargando…</p>',
    footerHtml: '<span class="accesos-pie" aria-live="polite"></span><button class="btn btn--ghost" id="btn-cerrar">Cancelar</button><button class="btn btn--primary" id="btn-guardar" disabled>Guardar</button>',
    size: 'lg'
  });
  overlay.querySelector('#btn-cerrar').addEventListener('click', cerrar);
  const cuerpo = overlay.querySelector('.modal-body');

  let datos;
  try {
    datos = await obtenerAccesos(usuario.id);
  } catch (error) {
    cuerpo.innerHTML = '';
    mostrarErrorModal(overlay, error.message);
    return;
  }

  const porRol = new Set(datos.porRol);
  const adicionales = new Set(datos.adicionales.filter(id => !porRol.has(id)));
  cuerpo.innerHTML = `
    <p class="accesos-aviso">Rol: <strong>${escapeHtml(datos.usuario.rolNombre)}</strong>. Los permisos de su rol ya están incluidos y no se quitan aquí. Lo que marques se suma solo para esta persona.</p>
    ${datos.grupos.map(g => moduloHtml(g, porRol, adicionales)).join('')}`;

  const extrasMarcados = (raiz) => $$('.chk-acceso', raiz).filter(c => c.checked && !c.dataset.rol);

  function refrescar() {
    $$('.accesos-modulo', cuerpo).forEach(modulo => {
      const delRol = $$('.chk-acceso[data-rol]', modulo).length;
      const extras = extrasMarcados(modulo).length;
      modulo.querySelector('.accesos-resumen').textContent = delRol ? `${delRol} por su rol` : (extras ? 'Nada por su rol' : 'Sin acceso');
      const marca = modulo.querySelector('.accesos-marca');
      marca.hidden = !extras;
      marca.textContent = plural(extras, 'adicional', 'adicionales');
    });
    const total = extrasMarcados(cuerpo).length;
    overlay.querySelector('.accesos-pie').textContent = total ? plural(total, 'acceso adicional', 'accesos adicionales') : 'Sin accesos adicionales';
  }

  cuerpo.addEventListener('change', (e) => {
    const casilla = e.target.closest('.chk-acceso');
    if (!casilla) return;
    const delModulo = $$('.chk-acceso', casilla.closest('.accesos-modulo'));
    const ver = delModulo.find(c => c.dataset.ver === 'true');
    // Sin «ver» el módulo no abre: marcar otro permiso lo marca, y quitarlo quita los demás adicionales.
    if (ver && casilla !== ver && casilla.checked && !ver.checked) ver.checked = true;
    if (casilla === ver && !casilla.checked) delModulo.forEach(c => { if (!c.dataset.rol) c.checked = false; });
    refrescar();
  });
  refrescar();

  const btn = overlay.querySelector('#btn-guardar');
  btn.disabled = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await guardarAccesos(usuario.id, extrasMarcados(cuerpo).map(c => Number(c.value)));
      window.toast.success('Accesos guardados', datos.usuario.nombre);
      cerrar();
      alGuardar();
    } catch (error) {
      mostrarErrorModal(overlay, error.message);
      btn.disabled = false;
    }
  });
}
