// src/modules/pilotos/routes.js
// El montaje exige `pilotos.ver`; qué puede cada persona lo deciden los servicios según su función y sus sedes.
const express = require('express');
const c = require('./controllers/pilotosController');

const router = express.Router();

router.get('/yo', c.yo);
router.get('/catalogos', c.catalogos);
router.get('/movimientos', c.movimientos);

router.get('/pilotos', c.pilotos);
router.get('/pilotos/externos', c.externos);
router.post('/pilotos/externos/contratar', c.contratar);
router.delete('/pilotos/externos/:id/contratacion/:fecha', c.quitarContratacion);
router.post('/pilotos', c.crearPiloto);
router.put('/pilotos/:id/acceso', c.accesoPiloto);
router.put('/pilotos/:id', c.editarPiloto);
router.get('/vehiculos', c.vehiculos);
router.post('/vehiculos', c.crearVehiculo);
router.put('/vehiculos/:id', c.editarVehiculo);

router.get('/tareas', c.tareas);
router.post('/tareas', c.crearTarea);
router.get('/tareas/:id', c.tarea);
router.put('/tareas/:id', c.editarTarea);
router.post('/tareas/:id/asignar', c.asignarTarea);
router.post('/tareas/:id/devolver', c.devolverTarea);
router.post('/tareas/:id/cancelar', c.cancelarTarea);
router.post('/tareas/:id/quitar-piloto', c.quitarPilotoTarea);
router.post('/tareas/:id/pasar-sede', c.pasarTareaASede);
router.get('/asignacion', c.tablero);
router.get('/mi-ruta', c.miRuta);
router.get('/vehiculos/disponibles', c.vehiculosDisponibles);
router.put('/rutas/:piloto/:fecha/orden', c.ordenarRuta);
router.put('/rutas/:piloto/:fecha/vehiculo', c.vehiculoDeRuta);

router.post('/tareas/:id/reasignar', c.reasignarTarea);
router.post('/resultados', c.resultados);
router.post('/rutas/:piloto/:fecha/salida', c.salidaRuta);
router.post('/rutas/:piloto/:fecha/regreso', c.regresoRuta);
router.post('/rutas/:piloto/:fecha/deshacer-salida', c.deshacerSalidaRuta);
router.post('/rutas/:piloto/:fecha/deshacer-regreso', c.deshacerRegresoRuta);
router.get('/rutas/:piloto/:fecha/hoja', c.hojaDeRuta);

router.get('/reportes', c.reportes);

router.get('/config', c.vista);
router.get('/config/resumen', c.resumen);
router.get('/config/usuarios', c.usuarios);
router.get('/config/usuarios/candidatos', c.candidatos);
router.put('/config/usuarios/:usuarioId', c.guardarUsuario);
router.put('/config/sedes/:id/departamentos', c.departamentosDeSede);
router.put('/config/departamentos/:id/sedes', c.sedesDeDepartamento);
router.put('/config/tipos-vehiculo/:id/licencias', c.licenciasDeTipo);
router.post('/config/:catalogo', c.crearElemento);
router.put('/config/:catalogo/:id', c.editarElemento);

module.exports = router;
