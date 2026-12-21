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
router.put('/pilotos/:id', c.editarPiloto);
router.get('/vehiculos', c.vehiculos);
router.post('/vehiculos', c.crearVehiculo);
router.put('/vehiculos/:id', c.editarVehiculo);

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
