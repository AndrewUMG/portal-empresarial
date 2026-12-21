// src/modules/pilotos/services/vehiculosService.js
// Vehículos de la empresa (de una sede) y propios (de un piloto). Se desactivan, no se borran.
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional } = require('../../../core/utils/validar');
const vehiculos = require('../repositories/vehiculoRepository');
const personal = require('../repositories/personalRepository');
const catalogo = require('../repositories/catalogoRepository');
const movimientos = require('../repositories/movimientoRepository');
const alcance = require('./alcanceService');

const si = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);
const FORMATO_PLACA = /^[A-Z0-9][A-Z0-9 -]{1,14}$/;

class VehiculosService {
  async listar(usuario, consulta) {
    const persona = await alcance.persona(usuario);
    alcance.exigirConsultaDePersonal(persona);
    const pedida = idOpcional(consulta.sede);
    return vehiculos.listar(alcance.recortar(persona, pedida ? [pedida] : null));
  }

  async _datos(datos, actual) {
    const mezcla = { ...(actual ? { nombre: actual.nombre, tipoVehiculoId: actual.tipo_vehiculo_id, placa: actual.placa, enTaller: actual.en_taller, activo: actual.activo } : {}), ...datos };
    const placa = String(mezcla.placa ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!FORMATO_PLACA.test(placa)) throw new ErrorDeNegocio('Escribe la placa (letras, números, espacio o guion; hasta 15 caracteres).', 400);
    const nombre = String(mezcla.nombre ?? '').replace(/\s+/g, ' ').trim() || null;
    if (nombre && nombre.length > 60) throw new ErrorDeNegocio('La descripción admite hasta 60 caracteres.', 400);
    const tipoVehiculoId = idObligatorio(mezcla.tipoVehiculoId, 'Tipo de vehículo');
    const tipo = await catalogo.obtener('tipos-vehiculo', tipoVehiculoId);
    if (!tipo || (!tipo.activo && (!actual || actual.tipo_vehiculo_id !== tipoVehiculoId))) throw new ErrorDeNegocio('Elige un tipo de vehículo activo.', 400);
    return { nombre, placa, tipoVehiculoId, enTaller: si(mezcla.enTaller), activo: mezcla.activo === undefined ? 1 : si(mezcla.activo) };
  }

  async crear(usuario, datos) {
    const persona = await alcance.persona(usuario);
    let sedeId = null; let propietarioPilotoId = null; let sedeDeGestion;
    if (datos.propietarioPilotoId) {
      propietarioPilotoId = idObligatorio(datos.propietarioPilotoId, 'Piloto');
      const piloto = await personal.obtener(propietarioPilotoId);
      if (!piloto || !piloto.activo) throw new ErrorDeNegocio('Elige un piloto activo.', 400);
      sedeDeGestion = piloto.sede_id;
    } else {
      sedeId = sedeDeGestion = idObligatorio(datos.sedeId, 'Sede');
      const activas = (await catalogo.listar('sedes', { soloActivos: true })).map(s => s.id);
      if (!activas.includes(sedeId)) throw new ErrorDeNegocio('Elige una sede activa.', 400);
    }
    alcance.exigirGestionDeSede(persona, sedeDeGestion);
    const d = { ...(await this._datos(datos, null)), sedeId, propietarioPilotoId };
    if (d.activo && await vehiculos.placaEnUso(d.placa)) throw new ErrorDeNegocio(`Ya hay un vehículo activo con la placa ${d.placa}.`, 409);
    const id = await db.transaccion(async (tx) => {
      const nuevo = await vehiculos.crear(tx, d);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: sedeDeGestion, entidad: 'vehiculos', entidadId: nuevo, accion: `Registró el vehículo ${d.placa}.` });
      return nuevo;
    });
    return { id };
  }

  async actualizar(usuario, id, datos) {
    const persona = await alcance.persona(usuario);
    const actual = await vehiculos.obtener(id);
    if (!actual) throw new ErrorDeNegocio('El vehículo ya no existe.', 404);
    alcance.exigirGestionDeSede(persona, actual.sede_efectiva);
    const d = await this._datos(datos, actual);
    if (d.activo && (!actual.activo || d.placa !== actual.placa) && await vehiculos.placaEnUso(d.placa, id)) throw new ErrorDeNegocio(`Ya hay un vehículo activo con la placa ${d.placa}.`, 409);
    if (actual.activo && !d.activo && actual.rutas_futuras) throw new ErrorDeNegocio('El vehículo está en rutas de hoy en adelante: cámbialo en esas rutas antes de desactivarlo.', 409);
    let accion = `Editó el vehículo ${d.placa}.`;
    if (actual.activo !== d.activo) accion = `${d.activo ? 'Activó' : 'Desactivó'} el vehículo ${d.placa}.`;
    else if (actual.en_taller !== d.enTaller) accion = `${d.enTaller ? 'Mandó al taller' : 'Sacó del taller'} el vehículo ${d.placa}.`;
    await db.transaccion(async (tx) => {
      await vehiculos.actualizar(tx, id, d);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: actual.sede_efectiva, entidad: 'vehiculos', entidadId: id, accion });
    });
    return { id };
  }
}

module.exports = new VehiculosService();
