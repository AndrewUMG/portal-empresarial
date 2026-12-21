// src/modules/pilotos/services/alcanceService.js
// Quién es cada persona en el módulo y qué sedes puede ver. El servidor cruza siempre las sedes que pide el navegador con estas.
const usuarios = require('../repositories/usuarioRepository');
const personal = require('../repositories/personalRepository');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { PERMISO, FUNCION, PILOTO } = require('../constantes');

const tiene = (usuario, permiso) => (usuario.permissions || []).includes(permiso);

class AlcanceService {
  async persona(usuario) {
    const administrador = tiene(usuario, PERMISO.ADMINISTRAR);
    const ficha = administrador ? null : await usuarios.ficha(usuario.id);
    const vigente = Boolean(ficha && ficha.activo);
    // Sin función en el módulo, una cuenta ligada a un piloto con acceso habilitado entra como piloto (solo lo suyo).
    const piloto = !administrador && !vigente ? await personal.deUsuario(usuario.id) : null;
    const esPiloto = Boolean(piloto && piloto.activo && piloto.acceso_portal && !piloto.externo);
    const funcion = administrador ? 'administrador' : (vigente ? ficha.funcion : (esPiloto ? PILOTO : null));
    const todas = administrador || (vigente && ficha.funcion === FUNCION.GERENTE && Boolean(ficha.todas_sedes));
    let sedes = [];
    if (todas) sedes = await usuarios.idsSedesActivas();
    else if (vigente) sedes = await usuarios.sedesDe(usuario.id);
    else if (esPiloto) sedes = [piloto.sede_id];
    return {
      administrador,
      funcion,
      departamentoId: vigente ? ficha.departamento_id : null,
      pilotoId: esPiloto ? piloto.id : null,
      todasSedes: todas,
      sedes,
      // Los que supervisan o administran ven los movimientos y las listas de su alcance.
      veMovimientos: administrador || (vigente && [FUNCION.ENCARGADO, FUNCION.GERENTE].includes(ficha.funcion))
    };
  }

  // Pilotos, externos y vehículos: el departamento no los ve; el gerente solo consulta.
  exigirConsultaDePersonal(persona) {
    if (!persona.administrador && ![FUNCION.ENCARGADO, FUNCION.GERENTE].includes(persona.funcion)) {
      throw new ErrorDeNegocio('No tienes acceso a pilotos y vehículos.', 403);
    }
  }

  // Solo el administrador y el encargado de esa sede cambian pilotos, externos y vehículos.
  exigirGestionDeSede(persona, sedeId) {
    this.exigirConsultaDePersonal(persona);
    const puede = persona.administrador || (persona.funcion === FUNCION.ENCARGADO && persona.sedes.includes(sedeId));
    if (!puede) throw new ErrorDeNegocio('Solo el encargado de la sede o el administrador pueden hacer este cambio.', 403);
  }

  // Sedes que se piden, recortadas a las permitidas; sin pedido, todas las permitidas.
  recortar(persona, pedidas) {
    if (!pedidas || !pedidas.length) return persona.sedes;
    return persona.sedes.filter(id => pedidas.includes(id));
  }
}

module.exports = new AlcanceService();
module.exports.tiene = tiene;
