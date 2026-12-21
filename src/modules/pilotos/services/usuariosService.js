// src/modules/pilotos/services/usuariosService.js
// «Usuarios y funciones»: a una persona que ya tiene cuenta se le da una función, sedes y, si aplica, departamento.
// Las cuentas y los permisos del portal se manejan en Administración Central.
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional } = require('../../../core/utils/validar');
const catalogo = require('../repositories/catalogoRepository');
const usuarios = require('../repositories/usuarioRepository');
const personal = require('../repositories/personalRepository');
const movimientos = require('../repositories/movimientoRepository');
const alcance = require('./alcanceService');
const { FUNCION } = require('../constantes');

const si = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

class UsuariosService {
  async _administra(usuario) {
    const persona = await alcance.persona(usuario);
    if (!persona.administrador) throw new ErrorDeNegocio('Los usuarios del módulo los maneja el administrador.', 403);
  }

  async listar(usuario) {
    await this._administra(usuario);
    return usuarios.listar();
  }

  async candidatos(usuario, consulta) {
    await this._administra(usuario);
    const q = String(consulta.q || '').trim();
    if (q.length < 2) return [];
    return consulta.para === 'piloto' ? usuarios.candidatosPiloto(q) : usuarios.candidatos(q);
  }

  async guardar(usuario, usuarioId, datos) {
    await this._administra(usuario);
    const cuenta = await usuarios.cuenta(usuarioId);
    if (!cuenta || !cuenta.activo) throw new ErrorDeNegocio('Esa cuenta no existe o está desactivada.', 400);
    if (cuenta.administra) throw new ErrorDeNegocio('Esa persona ya administra el módulo por su rol; no necesita una función.', 409);

    const comoPiloto = await personal.deUsuario(usuarioId);
    if (comoPiloto) throw new ErrorDeNegocio(`Esa cuenta está ligada al piloto ${comoPiloto.nombre}; quítale el acceso antes de darle una función.`, 409);

    const funcion = String(datos.funcion || '');
    if (!Object.values(FUNCION).includes(funcion)) throw new ErrorDeNegocio('Elige la función: encargado, departamento o gerente.', 400);
    const todasSedes = funcion === FUNCION.GERENTE && si(datos.todasSedes) ? 1 : 0;
    const sedes = [...new Set((Array.isArray(datos.sedes) ? datos.sedes : []).map(v => idObligatorio(v, 'Sede')))];
    if (!todasSedes && !sedes.length) throw new ErrorDeNegocio('Elige al menos una sede.', 400);

    const activas = (await catalogo.listar('sedes', { soloActivos: true })).map(s => s.id);
    if (sedes.some(id => !activas.includes(id))) throw new ErrorDeNegocio('Una de las sedes ya no está activa.', 400);

    let departamentoId = null;
    if (funcion === FUNCION.DEPARTAMENTO) {
      departamentoId = idOpcional(datos.departamentoId, 'Departamento');
      if (!departamentoId) throw new ErrorDeNegocio('Elige el departamento de esta persona.', 400);
      const dep = await catalogo.obtener('departamentos', departamentoId);
      if (!dep || !dep.activo) throw new ErrorDeNegocio('Ese departamento ya no está activo.', 400);
      // El departamento debe poder pedir tareas en cada sede donde trabaja.
      for (const sedeId of sedes) {
        if (!(await catalogo.departamentosDeSede(sedeId)).includes(departamentoId)) {
          const sede = await catalogo.obtener('sedes', sedeId);
          throw new ErrorDeNegocio(`«${dep.nombre}» no está activo en la sede «${sede.nombre}». Actívalo en Departamentos.`, 409);
        }
      }
    }

    const puesto = String(datos.puesto ?? '').replace(/\s+/g, ' ').trim();
    if (puesto.length > 60) throw new ErrorDeNegocio('El puesto admite hasta 60 caracteres.', 400);
    const existente = await usuarios.ficha(usuarioId);
    const activo = datos.activo === undefined ? 1 : si(datos.activo);

    await db.transaccion(async (tx) => {
      await usuarios.guardar(tx, { usuarioId, funcion, departamentoId, todasSedes, puesto: puesto || null, activo, sedes: todasSedes ? [] : sedes });
      await movimientos.registrar(tx, {
        usuarioId: usuario.id, sedeId: sedes.length === 1 ? sedes[0] : null, entidad: 'usuarios', entidadId: usuarioId,
        accion: `${existente ? 'Cambió' : 'Dio acceso a'} ${cuenta.nombre} como ${funcion}${activo ? '' : ' (desactivado)'}.`
      });
    });
    return { usuarioId };
  }
}

module.exports = new UsuariosService();
