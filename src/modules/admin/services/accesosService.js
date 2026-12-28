// src/modules/admin/services/accesosService.js
// Accesos adicionales: permisos que se suman a una persona sobre los de su rol.
const accesoRepository = require('../repositories/accesoRepository');
const usuarioAdminRepository = require('../repositories/usuarioAdminRepository');
const rolRepository = require('../repositories/rolRepository');
const permisoRepository = require('../repositories/permisoRepository');
const socketManager = require('../../../core/websocket/socketManager');
const { MODULOS } = require('../../../core/permissions/modulesCatalog');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { aEntero } = require('../../../core/utils/validar');

const ROL_ADMINISTRADOR = 1;
// Nunca por persona: nadie se vuelve administrador por esta vía.
const MODULO_RESERVADO = 'admin';

class AccesosService {
  async _contexto(usuarioId) {
    const usuario = await usuarioAdminRepository.obtenerPorId(usuarioId);
    if (!usuario) throw new ErrorDeNegocio('Usuario no encontrado.', 404);
    if (Number(usuario.rol_id) === ROL_ADMINISTRADOR) {
      throw new ErrorDeNegocio('Al Administrador no se le gestionan accesos adicionales.', 403);
    }
    const [rol, todos, porRol, adicionales] = await Promise.all([
      rolRepository.obtenerPorId(usuario.rol_id),
      permisoRepository.listarTodos(),
      rolRepository.listarPermisoIds(usuario.rol_id),
      accesoRepository.listarIds(usuarioId)
    ]);
    const asignables = todos.filter(p => p.modulo !== MODULO_RESERVADO);
    return { usuario, rol, asignables, porRol, adicionales };
  }

  async obtener(usuarioId) {
    const { usuario, rol, asignables, porRol, adicionales } = await this._contexto(usuarioId);
    const orden = MODULOS.map(m => m.id);
    const posicion = (id) => (orden.indexOf(id) + 1) || orden.length + 1;
    const grupos = [...new Set(asignables.map(p => p.modulo))]
      .sort((a, b) => posicion(a) - posicion(b))
      .map(id => ({
        id,
        nombre: (MODULOS.find(m => m.id === id) || {}).nombre || id,
        permisos: asignables.filter(p => p.modulo === id)
          .sort((a, b) => (b.codigo === `${id}.ver`) - (a.codigo === `${id}.ver`) || a.nombre.localeCompare(b.nombre))
          .map(p => ({ id: p.id, codigo: p.codigo, nombre: p.nombre, descripcion: p.descripcion }))
      }));
    return {
      usuario: { id: usuario.id, nombre: usuario.nombre, rolNombre: rol ? rol.nombre : '' },
      grupos,
      porRol,
      adicionales
    };
  }

  async guardar(actorId, usuarioId, permisoIds) {
    if (!Array.isArray(permisoIds)) throw new ErrorDeNegocio('La lista de permisos debe ser un arreglo.');
    const ids = [...new Set(permisoIds.map(aEntero))];
    const { asignables, porRol } = await this._contexto(usuarioId);
    const porId = new Map(asignables.map(p => [p.id, p]));
    if (ids.some(id => !porId.has(id))) throw new ErrorDeNegocio('Hay un permiso que no se puede otorgar por persona.');

    // Lo que ya da el rol no se guarda como adicional.
    const delRol = new Set(porRol);
    const extras = new Set(ids.filter(id => !delRol.has(id)));
    // Sin «ver» el módulo no abre: se agrega junto con cualquier otro permiso del mismo módulo.
    for (const id of [...extras]) {
      const ver = asignables.find(p => p.codigo === `${porId.get(id).modulo}.ver`);
      if (ver && !delRol.has(ver.id)) extras.add(ver.id);
    }

    await accesoRepository.reemplazar(usuarioId, [...extras], actorId);
    // Si está conectado, renueva su sesión sin pedirle que la cierre.
    socketManager.sendToUser(usuarioId, 'permisos_actualizados', {});
    return { adicionales: [...extras] };
  }
}

module.exports = new AccesosService();
