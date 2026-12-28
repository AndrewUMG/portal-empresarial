// public/modules/pilotos/js/app.js
// Orquestador de Pilotos y Envíos: sesión, menú y rutas (#/mi-ruta, #/solicitudes, #/asignacion, #/admin/<sección>, #/movimientos).
import { state } from './state.js';
import { $, montar } from './utils/dom.js';
import { iniciales } from './utils/formato.js';
import * as api from './api/pilotosApi.js';
import { seguirAltoEncabezado, wireAccountMenu, wireSidebar, ajustarMenu, marcarActivo } from './layout/shell.js';
import { mostrarAdmin } from './views/admin.js';
import { mostrarSolicitudes } from './views/solicitudes.js';
import { mostrarReportes } from './views/reportes.js';
import { mostrarAsignacion } from './views/asignacion.js';
import { mostrarMovimientos } from './views/movimientos.js';
import { mostrarMiRuta } from './views/miRuta.js';
import { cargando, mostrarError, sinAcceso, pantallaMensaje } from './views/estados.js';
import { cerrarHojas } from './components/modal.js';

const inicio = () => (state.persona.funcion === 'piloto' ? 'mi-ruta' : state.persona.funcion === 'departamento' ? 'solicitudes' : (state.persona.administrador || ['encargado', 'gerente'].includes(state.persona.funcion) ? 'asignacion' : (state.persona.veMovimientos ? 'movimientos' : 'pendiente')));

// #/admin/sedes → { nombre: 'admin', seccion: 'sedes' }
function leerRuta() {
  const [nombre = '', seccion = ''] = window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  return { nombre: nombre || inicio(), seccion };
}

async function abrir() {
  const { nombre, seccion } = leerRuta();
  if (state.vista && state.vista.liberar) state.vista.liberar();
  state.vista = null;
  const cont = $('#panel-content');
  const persona = state.persona;
  window.scrollTo({ top: 0 });
  marcarActivo(nombre);
  montar(cont, cargando());
  try {
    let vista;
    const base = { aviso: (mensaje = 'Cambios guardados.') => window.toast?.success('Listo', mensaje) };
    if (nombre === 'mi-ruta') vista = persona.funcion === 'piloto' ? await mostrarMiRuta(cont, persona, base) : sinAcceso(cont);
    else if (nombre === 'solicitudes') vista = (persona.funcion && persona.funcion !== 'piloto') || persona.administrador ? await mostrarSolicitudes(cont, persona, base) : sinAcceso(cont);
    else if (nombre === 'asignacion') vista = persona.administrador || ['encargado', 'gerente'].includes(persona.funcion) ? await mostrarAsignacion(cont, persona, base) : sinAcceso(cont);
    else if (nombre === 'reportes') vista = (persona.funcion && persona.funcion !== 'piloto') || persona.administrador ? await mostrarReportes(cont, persona) : sinAcceso(cont);
    else if (nombre === 'admin') vista = await mostrarAdmin(cont, persona, seccion);
    else if (nombre === 'movimientos') vista = persona.veMovimientos ? await mostrarMovimientos(cont) : sinAcceso(cont);
    else if (nombre === 'pendiente') {
      montar(cont, pantallaMensaje({ icono: 'construct-outline', titulo: 'Tus pantallas llegan pronto', texto: 'Las pantallas para pedir y atender envíos se están construyendo. Mientras tanto, quien administra el módulo ya puede configurarlo.' }));
    } else { window.location.hash = `#/${inicio()}`; return; }
    state.vista = vista || {};
  } catch (error) {
    mostrarError(cont, error, abrir);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const datos = await api.sessionCheck();
    if (!datos.autenticado) { window.location.href = '/login/?expired=true'; return; }
    state.user = datos.user;
    if (!(state.user.permissions || []).includes('pilotos.ver')) { window.location.href = '/dashboard/'; return; }
    $('#user-display-name').textContent = state.user.nombre;
    $('#user-display-role').textContent = state.user.rolNombre;
    $('#account-dropdown-name').textContent = state.user.nombre;
    $('#account-dropdown-role').textContent = state.user.rolNombre;
    $('#account-avatar').textContent = iniciales(state.user.nombre);
  } catch (error) {
    window.location.href = '/login/?error=conexion';
    return;
  }
  seguirAltoEncabezado();
  wireAccountMenu();
  wireSidebar();
  $('#logout-btn').addEventListener('click', async () => {
    try { await api.logout(); } catch (error) { /* redirige de todas formas */ }
    window.location.href = '/login/';
  });
  try {
    state.persona = await api.yo();
  } catch (error) {
    mostrarError($('#panel-content'), error, () => window.location.reload());
    return;
  }
  ajustarMenu(state.persona);
  window.addEventListener('hashchange', () => { cerrarHojas(); abrir(); });
  await abrir();
});
