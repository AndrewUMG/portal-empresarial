// src/modules/pilotos/controllers/pilotosController.js
// HTTP de Pilotos y Envíos. Solo traduce la petición; las reglas viven en los servicios. La identidad sale de `req.user`.
const alcance = require('../services/alcanceService');
const configService = require('../services/configService');
const usuariosService = require('../services/usuariosService');
const personalService = require('../services/personalService');
const vehiculosService = require('../services/vehiculosService');
const tareaService = require('../services/tareaService');
const reporteService = require('../services/reporteService');
const resultadoService = require('../services/resultadoService');
const rutaService = require('../services/rutaService');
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
  pilotos: accion(200, req => personalService.listar(req.user, comoObjeto(req.query), false)),
  externos: accion(200, req => personalService.listar(req.user, comoObjeto(req.query), true)),
  crearPiloto: accion(201, req => personalService.crear(req.user, comoObjeto(req.body))),
  accesoPiloto: accion(200, req => personalService.acceso(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  editarPiloto: accion(200, req => personalService.actualizar(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  contratar: accion(201, req => personalService.contratar(req.user, comoObjeto(req.body))),
  quitarContratacion: accion(200, req => personalService.quitarContratacion(req.user, idObligatorio(req.params.id), req.params.fecha)),
  vehiculos: accion(200, req => vehiculosService.listar(req.user, comoObjeto(req.query))),
  crearVehiculo: accion(201, req => vehiculosService.crear(req.user, comoObjeto(req.body))),
  editarVehiculo: accion(200, req => vehiculosService.actualizar(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  tareas: accion(200, req => tareaService.listar(req.user, comoObjeto(req.query))),
  tarea: accion(200, req => tareaService.obtener(req.user, idObligatorio(req.params.id))),
  crearTarea: accion(201, req => tareaService.crear(req.user, comoObjeto(req.body))),
  editarTarea: accion(200, req => tareaService.editar(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  asignarTarea: accion(200, req => tareaService.asignar(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  devolverTarea: accion(200, req => tareaService.devolver(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  cancelarTarea: accion(200, req => tareaService.cancelar(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  quitarPilotoTarea: accion(200, req => tareaService.quitarPiloto(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  pasarTareaASede: accion(200, req => tareaService.pasarASede(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  miRuta: accion(200, req => rutaService.miRuta(req.user, comoObjeto(req.query))),
  tablero: accion(200, req => rutaService.tablero(req.user, comoObjeto(req.query))),
  ordenarRuta: accion(200, req => rutaService.ordenar(req.user, idObligatorio(req.params.piloto), req.params.fecha, comoObjeto(req.body))),
  vehiculosDisponibles: accion(200, req => rutaService.disponibles(req.user, comoObjeto(req.query))),
  vehiculoDeRuta: accion(200, req => rutaService.vehiculo(req.user, idObligatorio(req.params.piloto), req.params.fecha, comoObjeto(req.body))),
  salidaRuta: accion(200, req => resultadoService.salida(req.user, idObligatorio(req.params.piloto), req.params.fecha)),
  regresoRuta: accion(200, req => resultadoService.regreso(req.user, idObligatorio(req.params.piloto), req.params.fecha)),
  deshacerSalidaRuta: accion(200, req => resultadoService.deshacerSalida(req.user, idObligatorio(req.params.piloto), req.params.fecha)),
  deshacerRegresoRuta: accion(200, req => resultadoService.deshacerRegreso(req.user, idObligatorio(req.params.piloto), req.params.fecha)),
  resultados: accion(200, req => resultadoService.resultados(req.user, req.body && req.body.resultados)),
  reasignarTarea: accion(201, req => resultadoService.reasignar(req.user, idObligatorio(req.params.id), comoObjeto(req.body))),
  hojaDeRuta: accion(200, req => resultadoService.hoja(req.user, idObligatorio(req.params.piloto), req.params.fecha)),
  reportes: accion(200, req => reporteService.generar(req.user, comoObjeto(req.query))),
  movimientos: accion(200, req => movimientoService.listar(req.user, comoObjeto(req.query)))
};
