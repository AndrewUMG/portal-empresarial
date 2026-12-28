// public/modules/pilotos/js/api/pilotosApi.js
// Un fetch por ruta de /api/pilotos. El error conserva el estado y el mensaje del servidor.
const BASE = '/api/pilotos';

async function pedir(url, opciones) {
  let res;
  try {
    res = await fetch(url, opciones);
  } catch (e) {
    const error = new Error('No hay conexión. Revisa tu señal e inténtalo de nuevo.');
    error.sinConexion = true;
    throw error;
  }
  const datos = await res.json().catch(() => null);
  if (!res.ok || datos === null) {
    const error = new Error((datos && datos.error) || 'Algo salió mal. Inténtalo de nuevo en unos minutos.');
    error.status = res.status;
    throw error;
  }
  return datos;
}

const enJson = (metodo, cuerpo) => ({ method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
const consulta = (params) => {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, v); });
  const texto = q.toString();
  return texto ? `?${texto}` : '';
};

export const sessionCheck = () => fetch('/api/auth.php?action=session_check').then(r => r.json());
export const logout = () => fetch('/api/auth.php?action=logout');

export const yo = () => pedir(`${BASE}/yo`);
export const movimientos = (params) => pedir(`${BASE}/movimientos${consulta(params)}`);

export const config = () => pedir(`${BASE}/config`);
export const resumen = () => pedir(`${BASE}/config/resumen`);
export const candidatos = (q) => pedir(`${BASE}/config/usuarios/candidatos${consulta({ q })}`);
export const guardarUsuario = (usuarioId, datos) => pedir(`${BASE}/config/usuarios/${usuarioId}`, enJson('PUT', datos));
export const crearElemento = (catalogo, datos) => pedir(`${BASE}/config/${catalogo}`, enJson('POST', datos));
export const editarElemento = (catalogo, id, datos) => pedir(`${BASE}/config/${catalogo}/${id}`, enJson('PUT', datos));
export const departamentosDeSede = (sedeId, departamentos) => pedir(`${BASE}/config/sedes/${sedeId}/departamentos`, enJson('PUT', { departamentos }));
export const sedesDeDepartamento = (departamentoId, sedes) => pedir(`${BASE}/config/departamentos/${departamentoId}/sedes`, enJson('PUT', { sedes }));
export const licenciasDeTipo = (tipoId, pais, tipos) => pedir(`${BASE}/config/tipos-vehiculo/${tipoId}/licencias`, enJson('PUT', { pais, tipos }));

export const catalogos = () => pedir(`${BASE}/catalogos`);
export const pilotos = (sede) => pedir(`${BASE}/pilotos${consulta({ sede })}`);
export const externos = (sede) => pedir(`${BASE}/pilotos/externos${consulta({ sede })}`);
export const crearPiloto = (datos) => pedir(`${BASE}/pilotos`, enJson('POST', datos));
export const accesoPiloto = (id, datos) => pedir(`${BASE}/pilotos/${id}/acceso`, enJson('PUT', datos));
export const candidatosPiloto = (q) => pedir(`${BASE}/config/usuarios/candidatos${consulta({ q, para: 'piloto' })}`);
export const miRuta = (fecha) => pedir(`${BASE}/mi-ruta${consulta({ fecha })}`);
export const editarPiloto = (id, datos) => pedir(`${BASE}/pilotos/${id}`, enJson('PUT', datos));
export const contratar = (datos) => pedir(`${BASE}/pilotos/externos/contratar`, enJson('POST', datos));
export const quitarContratacion = (id, fecha) => pedir(`${BASE}/pilotos/externos/${id}/contratacion/${fecha}`, { method: 'DELETE' });
export const vehiculos = (sede) => pedir(`${BASE}/vehiculos${consulta({ sede })}`);
export const crearVehiculo = (datos) => pedir(`${BASE}/vehiculos`, enJson('POST', datos));
export const editarVehiculo = (id, datos) => pedir(`${BASE}/vehiculos/${id}`, enJson('PUT', datos));

// Solicitudes, asignación y rutas (fase 3)
export const tareas = (params) => pedir(`${BASE}/tareas${consulta(params)}`);
export const tarea = (id) => pedir(`${BASE}/tareas/${id}`);
export const crearTarea = (datos) => pedir(`${BASE}/tareas`, enJson('POST', datos));
export const editarTarea = (id, datos) => pedir(`${BASE}/tareas/${id}`, enJson('PUT', datos));
export const accionTarea = (id, accion, datos) => pedir(`${BASE}/tareas/${id}/${accion}`, enJson('POST', datos));
export const asignacion = (sede, fecha) => pedir(`${BASE}/asignacion${consulta({ sede, fecha })}`);
export const ordenarRuta = (pilotoId, fecha, datos) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/orden`, enJson('PUT', datos));
export const vehiculosDisponibles = (piloto, fecha) => pedir(`${BASE}/vehiculos/disponibles${consulta({ piloto, fecha })}`);
export const vehiculoDeRuta = (pilotoId, fecha, vehiculoId) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/vehiculo`, enJson('PUT', { vehiculoId }));

// Salida, regreso, resultados y hoja de ruta (fase 4)
export const salida = (pilotoId, fecha) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/salida`, enJson('POST', {}));
export const regreso = (pilotoId, fecha) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/regreso`, enJson('POST', {}));
export const deshacerSalida = (pilotoId, fecha) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/deshacer-salida`, enJson('POST', {}));
export const deshacerRegreso = (pilotoId, fecha) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/deshacer-regreso`, enJson('POST', {}));
export const resultados = (lista) => pedir(`${BASE}/resultados`, enJson('POST', { resultados: lista }));
export const reasignarTarea = (id, datos) => pedir(`${BASE}/tareas/${id}/reasignar`, enJson('POST', datos));
export const hojaDeRuta = (pilotoId, fecha) => pedir(`${BASE}/rutas/${pilotoId}/${fecha}/hoja`);

// Reportes (fase 5)
export const reportes = (params) => pedir(`${BASE}/reportes${consulta(params)}`);
