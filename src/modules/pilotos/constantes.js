// src/modules/pilotos/constantes.js
const PERMISO = Object.freeze({ VER: 'pilotos.ver', ADMINISTRAR: 'pilotos.administrar' });

// El administrador no se guarda: se deduce del permiso `pilotos.administrar`.
const FUNCION = Object.freeze({ ENCARGADO: 'encargado', DEPARTAMENTO: 'departamento', GERENTE: 'gerente' });

// El piloto con acceso no se guarda como función: se deduce de `pil_pilotos.acceso_portal` (segunda etapa).
const PILOTO = 'piloto';

// Estados de una tarea que todavía no terminan.
const ESTADOS_ABIERTOS = Object.freeze(['por_revisar', 'devuelta', 'asignada', 'en_ruta']);

module.exports = { PERMISO, FUNCION, PILOTO, ESTADOS_ABIERTOS };
