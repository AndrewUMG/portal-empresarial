// src/modules/tickets/constantes.js
const PERMISO = Object.freeze({
  VER: 'tickets.ver', REPORTAR: 'tickets.reportar', ATENDER: 'tickets.atender', COORDINAR: 'tickets.coordinar',
  APROBAR: 'tickets.aprobar', REPORTES: 'tickets.reportes', CONFIGURAR: 'tickets.configurar'
});

const ESTADO = Object.freeze({
  POR_APROBAR: 'por_aprobar', NUEVO: 'nuevo', EN_ATENCION: 'en_atencion', VISITA: 'visita_programada',
  EN_ESPERA: 'en_espera', RESUELTO: 'resuelto', CERRADO: 'cerrado', ANULADO: 'anulado'
});

const NOMBRE_ESTADO = Object.freeze({
  por_aprobar: 'Por aprobar', nuevo: 'Nuevo', en_atencion: 'En atención', visita_programada: 'Visita programada',
  en_espera: 'En espera', resuelto: 'Resuelto', cerrado: 'Cerrado', anulado: 'Anulado'
});

// Estados en los que un técnico lo tiene entre manos, y todos los que todavía no terminan.
const EN_MANOS_DE_IT = [ESTADO.EN_ATENCION, ESTADO.VISITA, ESTADO.EN_ESPERA];
const ABIERTOS = [ESTADO.POR_APROBAR, ESTADO.NUEVO, ...EN_MANOS_DE_IT];

// Qué se detiene por una falla: junto con si hay otra forma de trabajar decide la prioridad.
const DETIENE = ['clientes', 'produccion', 'mi_trabajo', 'nada'];
const PRIORIDADES = ['urgente', 'alta', 'media', 'baja'];
const CANALES = ['portal', 'llamada', 'mensaje', 'en_persona'];
const MODALIDADES = ['remoto', 'presencial', 'telefono'];
const CALIFICACIONES = ['buena', 'regular', 'mala'];

// Horas laborales que tiene un compañero para aceptar o rechazar un ticket que le pasan.
const MINUTOS_PASE = 4 * 60;
// Tiempos que se pueden registrar como apoyo.
const MINUTOS_TRABAJO = [15, 30, 60, 120, 240];

module.exports = { MINUTOS_PASE, MINUTOS_TRABAJO, PERMISO, ESTADO, NOMBRE_ESTADO, EN_MANOS_DE_IT, ABIERTOS, DETIENE, PRIORIDADES, CANALES, MODALIDADES, CALIFICACIONES };
