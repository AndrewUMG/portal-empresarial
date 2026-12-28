import { state } from '../state.js';
import { $, $$ } from '../utils/dom.js';
import { escapeHtml } from '../utils/formato.js';
import { ROL_ADMINISTRADOR, ROL_ASESOR } from '../config/roles.js';
import { crearMenuCascada, crearFiltroTiendas, construirArbolRoles } from '../components/menuCascada.js';
import { resolverTiendaIds, valorVigente } from '/js/filtroCascada.js';
import { listarUsuariosRaw, listarTiendas, listarRolesRaw, toggleActivoUsuario as apiToggleActivoUsuario, desbloquearUsuario as apiDesbloquearUsuario, listarDominiosCorreo } from '../api/adminApi.js';
import { renderDominiosCorreo } from './dominiosCorreo.js';
import { abrirModalUsuario } from '../forms/usuarioForm.js';
import { abrirModalAccesos } from '../forms/accesosForm.js';
import { abrirModalSupervisionAsesor } from '../actions/supervisionAsesor.js';

// Catálogos livianos para los filtros de tienda/rol — se cargan una sola vez
// (independiente de qué pestaña los pida primero) y se reusan.
export async function asegurarCatalogosFiltro() {
  if (state.catalogoTiendas.length && state.catalogoRoles.length) return;
  const [tiendasData, rolesRaw] = await Promise.all([
    listarTiendas(),
    listarRolesRaw()
  ]);
  state.catalogoTiendas = tiendasData.tiendas;
  state.catalogoRoles = rolesRaw.data.roles;
}

export async function cargarUsuarios() {
  const [{ res, data }, dominios] = await Promise.all([listarUsuariosRaw(), listarDominiosCorreo().catch(() => null), asegurarCatalogosFiltro()]);
  if (!res.ok) throw new Error(data.error || 'No se pudo completar la acción. Inténtalo de nuevo.');
  state.usuariosResumen = data.resumen;
  state.usuarios = data.usuarios;
  state.dominiosCorreo = dominios;
  // Bloquear o editar a alguien no devuelve la tabla al principio.
  const desplazado = document.querySelector('.usuarios-vista .tabla-wrapper')?.scrollTop || 0;
  renderUsuarios();
  if (desplazado) $('.usuarios-vista .tabla-wrapper').scrollTop = desplazado;
}

// Renderiza el cascarón (toolbar + filtros + tabla vacía) UNA sola vez;
// el filtro de búsqueda solo repinta el <tbody> (renderFilasUsuarios) para
// no perder el foco del input de búsqueda en cada tecla — reconstruir todo
// el panel_content en cada input, con un <input> nuevo, dejaba al anterior
// desmontado a media escritura y solo se veía el primer carácter tecleado.
export function renderUsuarios() {
  const r = state.usuariosResumen;
  state.filtroTiendaUsuarios = valorVigente(state.filtroTiendaUsuarios, v => resolverTiendaIds(v, state.catalogoTiendas));
  $('#panel-content').innerHTML = `
    <div class="usuarios-vista">
    <div class="panel-toolbar">
      <div class="usuarios-titulo">
        <h2>Gestionar Usuarios</h2>
        <p>${r.total} usuarios · ${r.activos} activos · ${r.inactivos} inactivos · ${r.rolesEnUso} roles en uso</p>
        <button type="button" class="filtro-bloqueadas" id="btn-bloqueadas" hidden><ion-icon name="lock-closed-outline"></ion-icon><span></span><strong></strong></button>
      </div>
      <button class="btn btn--primary" id="btn-nuevo-usuario"><ion-icon name="add-outline"></ion-icon> Nuevo Usuario</button>
    </div>
    <div class="panel-toolbar-acciones usuarios-filtros">
      <input type="text" id="buscar-usuarios" placeholder="Buscar por nombre, correo o rol..." value="${escapeHtml(state.busquedaUsuarios)}">
      <div id="filtro-tienda-usuarios-cont"></div>
      <div id="filtro-rol-usuarios-cont"></div>
    </div>
    <section class="dominios-card" id="dominios-correo" aria-label="Dominios de correo permitidos"></section>
    <div class="tabla-wrapper">
      <table class="data-table sticky-header">
        <thead><tr><th>Nombre</th><th>Correo electrónico</th><th>Rol</th><th>Países asignados</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody id="usuarios-tbody"></tbody>
      </table>
    </div>
    </div>
  `;
  renderDominiosCorreo($('#dominios-correo'));
  renderFilasUsuarios();
  $('#btn-bloqueadas').addEventListener('click', () => { state.soloBloqueadas = !state.soloBloqueadas; renderFilasUsuarios(); });
  $('#filtro-tienda-usuarios-cont').appendChild(crearFiltroTiendas({
    tiendas: state.catalogoTiendas,
    valorActual: state.filtroTiendaUsuarios,
    onSeleccionar: (valor) => { state.filtroTiendaUsuarios = String(valor); renderFilasUsuarios(); }
  }).elemento);
  $('#filtro-rol-usuarios-cont').appendChild(crearMenuCascada({
    arbol: [{ tipo: 'hoja', valor: '', etiqueta: 'Todos los roles' }, ...construirArbolRoles(state.catalogoRoles)],
    valorActual: state.filtroRolUsuarios,
    etiquetaVacio: 'Todos los roles',
    ariaLabel: 'Filtrar por rol',
    mensajeVacio: 'No hay roles disponibles.',
    onSeleccionar: (valor) => { state.filtroRolUsuarios = String(valor); renderFilasUsuarios(); }
  }).elemento);
  $('#buscar-usuarios').addEventListener('input', (e) => { state.busquedaUsuarios = e.target.value; renderFilasUsuarios(); });
  $('#btn-nuevo-usuario').addEventListener('click', () => abrirModalUsuario(null));
}

export function renderFilasUsuarios() {
  const filtro = state.busquedaUsuarios.trim().toLowerCase();
  const tiendasFiltro = new Set(resolverTiendaIds(state.filtroTiendaUsuarios, state.catalogoTiendas));
  const bloqueadas = state.usuarios.filter(estaBloqueado).length;
  // Sin bloqueadas el filtro se apaga solo: si no, la tabla quedaría vacía y sin botón para salir.
  if (!bloqueadas) state.soloBloqueadas = false;
  pintarFiltroBloqueadas(bloqueadas);

  const filas = state.usuarios.filter(u => {
    if (state.soloBloqueadas && !estaBloqueado(u)) return false;
    const coincideBusqueda = !filtro ||
      u.nombre.toLowerCase().includes(filtro) ||
      u.email.toLowerCase().includes(filtro) ||
      (u.rol_nombre || '').toLowerCase().includes(filtro);
    const coincideTienda = !state.filtroTiendaUsuarios || tiendasFiltro.has(Number(u.tienda_id));
    const coincideRol = !state.filtroRolUsuarios || String(u.rol_id) === state.filtroRolUsuarios;
    return coincideBusqueda && coincideTienda && coincideRol;
  });

  const tbody = $('#usuarios-tbody');
  // Otorgar accesos equivale a administrar roles.
  const otorgaAccesos = state.user.rolId === ROL_ADMINISTRADOR || (state.user.permissions || []).includes('admin.roles.gestionar');
  if (!filas.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="tabla-vacia"><div class="buzon-vacio"><ion-icon name="people-outline"></ion-icon><p>No hay usuarios que coincidan con la búsqueda.</p></div></td></tr>`;
  } else {
    tbody.innerHTML = filas.map(u => `
      <tr${estaBloqueado(u) ? ' class="fila-bloqueada"' : ''}>
        <td data-label="Nombre">${escapeHtml(u.nombre)}</td>
        <td data-label="Correo">${escapeHtml(u.email)}</td>
        <td data-label="Rol">${escapeHtml(u.rol_nombre)}${u.accesos_adicionales ? ` <span class="accesos-marca" title="Permisos sumados a los de su rol">+${u.accesos_adicionales} ${u.accesos_adicionales === 1 ? 'acceso' : 'accesos'}</span>` : ''}${u.tienda_nombre ? `<div class="tabla-secundaria">${escapeHtml(u.tienda_nombre)}</div>` : ''}</td>
        <td data-label="Países">${u.paises_asignados ? escapeHtml(u.paises_asignados) : '-'}</td>
        <td data-label="Estado" class="estado-cell">${insigniaEstado(u)}</td>
        <td data-label="Acciones" class="acciones-cell" data-usuario-id="${u.id}"></td>
      </tr>
    `).join('');
    filas.forEach(u => {
      // El Administrador aparece en la lista pero sin ninguna acción
      // disponible sobre él.
      if (Number(u.rol_id) === ROL_ADMINISTRADOR) return;
      const celda = tbody.querySelector(`[data-usuario-id="${u.id}"]`);
      if (estaBloqueado(u)) {
        const btnDesbloquear = document.createElement('button');
        btnDesbloquear.type = 'button';
        btnDesbloquear.className = 'btn-desbloquear';
        btnDesbloquear.setAttribute('aria-label', `Desbloquear la cuenta de ${u.nombre}`);
        btnDesbloquear.innerHTML = '<ion-icon name="lock-open-outline"></ion-icon> Desbloquear';
        btnDesbloquear.addEventListener('click', () => desbloquearCuenta(u, btnDesbloquear));
        celda.closest('tr').querySelector('.estado-cell').appendChild(btnDesbloquear);
      }

      const btnEditar = document.createElement('button');
      btnEditar.className = 'btn-icon';
      btnEditar.title = 'Editar';
      btnEditar.innerHTML = '<ion-icon name="create-outline"></ion-icon>';
      btnEditar.addEventListener('click', () => abrirModalUsuario(u));
      celda.appendChild(btnEditar);

      if (otorgaAccesos) {
        const btnAccesos = document.createElement('button');
        btnAccesos.className = 'btn-icon';
        btnAccesos.title = 'Accesos adicionales';
        btnAccesos.setAttribute('aria-label', `Accesos adicionales de ${u.nombre}`);
        btnAccesos.innerHTML = '<ion-icon name="key-outline"></ion-icon>';
        btnAccesos.addEventListener('click', () => abrirModalAccesos(u, cargarUsuarios));
        celda.appendChild(btnAccesos);
      }

      if (Number(u.rol_id) === ROL_ASESOR) {
        const btnSupervision = document.createElement('button');
        btnSupervision.className = 'btn-icon';
        btnSupervision.title = 'Supervisión especial';
        btnSupervision.innerHTML = '<ion-icon name="shield-checkmark-outline"></ion-icon>';
        btnSupervision.addEventListener('click', () => abrirModalSupervisionAsesor(u));
        celda.appendChild(btnSupervision);
      }

      const btnToggle = document.createElement('button');
      btnToggle.className = `btn-icon candado-estado ${u.activo ? 'candado-activo' : 'candado-inactivo'}`;
      btnToggle.title = u.activo ? 'Usuario activo — clic para desactivar' : 'Usuario inactivo — clic para activar';
      btnToggle.setAttribute('aria-label', btnToggle.title);
      btnToggle.innerHTML = `<ion-icon name="power-outline"></ion-icon>`;
      btnToggle.addEventListener('click', () => toggleActivoUsuario(u));
      celda.appendChild(btnToggle);
    });
  }
}

function estaBloqueado(u) {
  return Boolean(u.bloqueado && u.activo);
}

function pintarFiltroBloqueadas(total) {
  const boton = $('#btn-bloqueadas');
  boton.hidden = !total;
  boton.setAttribute('aria-pressed', String(Boolean(state.soloBloqueadas)));
  boton.querySelector('span').textContent = total === 1 ? '1 cuenta bloqueada' : `${total} cuentas bloqueadas`;
  boton.querySelector('strong').textContent = state.soloBloqueadas ? 'Ver todos' : 'Ver';
}

function insigniaEstado(u) {
  if (!u.activo) return '<span class="badge badge-inactivo">Inactivo</span>';
  if (u.bloqueado) return '<span class="badge badge-bloqueada" title="Bloqueada por intentos"><ion-icon name="lock-closed-outline"></ion-icon> Bloqueada</span>';
  return '<span class="badge badge-activo">Activo</span>';
}

async function desbloquearCuenta(u, boton) {
  boton.disabled = true;
  try {
    await apiDesbloquearUsuario(u.id);
    window.toast.success('Cuenta desbloqueada', `${u.nombre} ya puede entrar con su contraseña.`);
    await cargarUsuarios();
  } catch (error) {
    boton.disabled = false;
    window.toast.error('No se pudo desbloquear', error.message);
  }
}

export async function toggleActivoUsuario(u) {
  if (u.activo && u.id === state.user.id) {
    window.toast.error('No permitido', 'No puedes desactivar tu propia cuenta.');
    return;
  }
  if (u.activo && !confirm(`¿Desactivar a ${u.nombre}?`)) return;
  try {
    await apiToggleActivoUsuario(u.id, !u.activo);
    window.toast.success(u.activo ? 'Usuario desactivado' : 'Usuario activado', u.nombre);
    cargarUsuarios();
  } catch (error) {
    window.toast.error('No se pudo actualizar', error.message);
  }
}
