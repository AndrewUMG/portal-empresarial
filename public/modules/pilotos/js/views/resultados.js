// public/modules/pilotos/js/views/resultados.js
// Resultado de una tarea, reasignación de una no completada y hoja de ruta imprimible.
import { h, icono } from '../utils/dom.js';
import * as api from '../api/pilotosApi.js';
import { linea, area, select, casilla, validar } from '../components/campos.js';
import { abrirHoja } from '../components/modal.js';
import { aviso } from './piezas.js';
import { hoyISO, diaMes, diaSemana, mayuscula } from '../utils/formato.js';

// Completada o no completada; si no se completó, el motivo es obligatorio. Corrige un resultado ya guardado.
export async function abrirResultado(ctx, t, alTerminar) {
  const cat = await api.catalogos();
  const correccion = ['completada', 'no_completada'].includes(t.estado);
  const estado = select('Resultado', [{ valor: 'completada', texto: 'Completada' }, { valor: 'no_completada', texto: 'No completada' }], { vacio: null, valor: correccion ? t.estado : 'completada', obligatorio: true });
  const motivo = select('Motivo', cat.motivos.map(m => ({ valor: m.id, texto: m.nombre })), { valor: t.res_motivo_id || '', obligatorio: true });
  const recibe = linea('Quién recibió', { max: 80, valor: t.res_recibe || '' });
  const monto = linea('Monto', { tipo: 'number', modo: 'decimal', valor: t.res_monto ?? t.monto ?? '' });
  const nota = area('Nota', { max: 400, valor: t.res_nota || '', filas: 2 });
  const refrescar = () => { motivo.el.hidden = estado.valor() !== 'no_completada'; monto.el.hidden = !t.usa_monto; };
  estado.control.addEventListener('change', refrescar); refrescar();
  abrirHoja({
    titulo: correccion ? 'Corregir resultado' : 'Registrar resultado', subtitulo: `${t.tipo} · ${t.lugar}`,
    contenido: h('div', { class: 'plt-formulario-hoja' }, estado.el, motivo.el, recibe.el, monto.el, nota.el),
    acciones: [{ texto: 'Guardar resultado', alHacerClic: async () => {
      if (!validar([[motivo, 'Elige el motivo.', estado.valor() !== 'no_completada' || Boolean(motivo.valor())]])) return false;
      await api.resultados([{ id: t.id, estado: estado.valor(), motivoId: motivo.valor() || null, recibe: recibe.valor(), monto: monto.valor(), nota: nota.valor(), version: t.version }]);
      ctx.aviso('Resultado guardado.'); await alTerminar();
    } }]
  });
}

// Otro intento: crea una solicitud nueva ligada a la original.
export async function abrirReasignar(ctx, t, alTerminar) {
  const [internos, externos] = await Promise.all([api.pilotos(t.sede_id).catch(() => []), api.externos(t.sede_id).catch(() => [])]);
  const fecha = linea('Fecha', { tipo: 'date', obligatorio: true, valor: hoyISO() }); fecha.control.min = hoyISO();
  const piloto = select('Piloto', [], { vacio: 'Que el encargado decida' });
  const hora = linea('Hora límite', { tipo: 'time', valor: t.hora_limite || '' });
  const urgente = casilla('Urgente', Boolean(t.urgente));
  const instrucciones = area('Instrucciones', { max: 600, valor: t.instrucciones || '', filas: 2 });
  const pintar = () => piloto.opciones([...internos, ...externos].filter(p => p.activo && (!p.externo || (p.contratado || []).includes(fecha.valor())))
    .map(p => ({ valor: p.id, texto: `${p.nombre}${p.externo ? ' (externo)' : ''}` })), piloto.valor());
  fecha.control.addEventListener('change', pintar); pintar();
  abrirHoja({
    titulo: 'Reasignar tarea no completada', subtitulo: `${t.tipo} · ${t.lugar}`,
    contenido: h('div', { class: 'plt-formulario-hoja' }, aviso('Se crea una solicitud nueva (intento siguiente); la original queda como está.'), fecha.el, piloto.el, hora.el, urgente.el, instrucciones.el),
    acciones: [{ texto: 'Reasignar', alHacerClic: async () => {
      if (!validar([[fecha, 'Elige la fecha.']])) return false;
      await api.reasignarTarea(t.id, { fecha: fecha.valor(), pilotoId: piloto.valor() || null, horaLimite: hora.valor(), urgente: urgente.valor(), instrucciones: instrucciones.valor() });
      ctx.aviso('Tarea reasignada.'); await alTerminar();
    } }]
  });
}

// Hoja de ruta lista para imprimir (la impresión toma solo esta hoja).
export async function abrirHojaDeRuta(piloto, fecha) {
  const d = await api.hojaDeRuta(piloto.id, fecha);
  const filas = d.tareas.map((t, i) => h('li', { class: 'plt-hoja-fila' },
    h('span', { class: 'plt-orden', text: String(i + 1) }),
    h('div', {}, h('strong', { text: `${t.tipo} · ${t.lugar}` }), h('p', { text: `${t.direccion} (${t.zona})` }),
      h('p', { class: 'plt-tenue', text: [t.contacto, t.telefono, t.hora_limite ? `antes de ${t.hora_limite}` : '', t.numero_orden ? `orden ${t.numero_orden}` : '', t.monto !== null ? `monto ${t.monto}` : ''].filter(Boolean).join(' · ') }),
      t.instrucciones ? h('p', { text: t.instrucciones }) : null)));
  const contenido = h('div', { class: 'plt-hoja-imprimir' },
    h('h2', { text: `Hoja de ruta · ${d.piloto.nombre}` }),
    h('p', { text: `${mayuscula(diaSemana(d.fecha))} ${diaMes(d.fecha)} · Vehículo: ${d.vehiculo ? `${d.vehiculo.nombre} ${d.vehiculo.placa}` : 'sin definir'}` }),
    d.recomendacion ? h('p', { class: 'plt-recomendacion' }, h('strong', { text: 'Recomendación: ' }), d.recomendacion) : null,
    filas.length ? h('ol', { class: 'plt-hoja-lista' }, filas) : h('p', { text: 'Sin tareas.' }));
  abrirHoja({ titulo: 'Hoja de ruta', contenido, ancho: 'lg', cancelar: 'Cerrar', acciones: [{ texto: 'Imprimir', alHacerClic: async () => { document.body.classList.add('plt-imprimiendo'); window.print(); document.body.classList.remove('plt-imprimiendo'); return false; } }] });
}
