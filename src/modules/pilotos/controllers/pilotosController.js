// src/modules/pilotos/controllers/pilotosController.js
// HTTP de Pilotos y Envíos. Solo traduce la petición; las reglas viven en los servicios. La identidad sale de `req.user`.
const alcance = require('../services/alcanceService');
const configService = require('../services/configService');
const usuariosService = require('../services/usuariosService');
const movimientoService = require('../services/movimientoService');
const { responderError } = require('../../../core/utils/erroresHttp');
const { idObligatorio } = require('../../../core/utils/validar');

const comoObjeto = (valor) => (valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {});

const accion = (estado, fn) => async (req, res) => {
  try {
    return res.status(estado).json(await fn(req));
  } catch (error) {
    return responderError(res, error, 400);
  }
};

module.exports = {
  yo: accion(200, req => alcance.persona(req.user)),
  catalogos: accion(200, req => configService.catalogos(req.user)),
  vista: accion(200, req => configService.vista(req.user)),
  resumen: accion(200, req => configService.resumen(req.user)),
  crearElemento: accion(201, req => configService.crear(req.user, req.params.catalogo, comoObjeto(req.body))),
  editarElemento: accion(200, req => configService.actualizar(req.user, req.params.catalogo, idObligatorio(req.params.id), comoObjeto(req.body))),
  departamentosDeSede: accion(200, req => configService.departamentosDeSede(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  sedesDeDepartamento: accion(200, req => configService.sedesDeDepartamento(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  licenciasDeTipo: accion(200, req => configService.licenciasDeTipo(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  usuarios: accion(200, req => usuariosService.listar(req.user)),
  candidatos: accion(200, req => usuariosService.candidatos(req.user, comoObjeto(req.query))),
  guardarUsuario: accion(200, req => usuariosService.guardar(req.user, idObligatorio(req.params.usuarioId), comoObjeto(req.body))),
  movimientos: accion(200, req => movimientoService.listar(req.user, comoObjeto(req.query)))
};
