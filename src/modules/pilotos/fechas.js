// src/modules/pilotos/fechas.js
// Fechas «AAAA-MM-DD» y horas «HH:MM» que llegan del navegador.
const { ErrorDeNegocio } = require('../../core/utils/erroresHttp');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function fechaValida(valor, mensaje) {
  const t = String(valor || '');
  if (!FECHA.test(t) || Number.isNaN(Date.parse(`${t}T00:00:00Z`)) || new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) !== t) throw new ErrorDeNegocio(mensaje, 400);
  return t;
}

function horaValida(valor, mensaje) {
  const t = String(valor || '').trim();
  if (!t) return null;
  if (!HORA.test(t)) throw new ErrorDeNegocio(mensaje, 400);
  return t;
}

const sumar = (fecha, dias) => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);

module.exports = { fechaValida, horaValida, sumar };
