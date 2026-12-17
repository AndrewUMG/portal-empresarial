// scripts/tickets/verificar-prioridad.js
// Verifica por HTTP cómo se decide la prioridad de una falla (por hechos), la corrección de IT con aviso a quien reportó,
// «A mí también» y las prioridades corregidas por área del Reporte IT.
//
// Uso (base DESECHABLE con las migraciones aplicadas; crea sus propios usuarios de prueba):
//   node --require ./scripts/security/stub-storage.js scripts/tickets/verificar-prioridad.js
const express = require('express');
const db = require('../../src/config/database');
const { requirePermission } = require('../../src/core/permissions/permissionMiddleware');
const rutas = require('../../src/modules/tickets/routes');

let buenas = 0;
let malas = 0;
const prueba = (nombre, condicion, detalle = '') => {
  condicion ? buenas++ : malas++;
  console.log(`  ${condicion ? 'OK   ' : 'FALLA'} ${nombre}${condicion ? '' : `  -> ${detalle}`}`);
};
const ver = (x) => JSON.stringify(x).slice(0, 260);

const REPORTA = ['tickets.ver', 'tickets.reportar'];
const TECNICO = [...REPORTA, 'tickets.atender', 'tickets.coordinar', 'tickets.reportes'];

async function levantar() {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: Number(req.headers['x-usuario']), nombre: `Prueba ${req.headers['x-usuario']}`, permissions: (req.headers['x-permisos'] || '').split(',').filter(Boolean) };
    next();
  });
  app.use('/api/tickets', requirePermission('tickets.ver'), rutas);
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error(err);
    return res.status(500).json({ error: 'interno' });
  });
  return new Promise(resolver => { const s = app.listen(0, '127.0.0.1', () => resolver(s)); });
}

async function main() {
  await db.listo;
  const [{ id: rolId }] = await db.query('SELECT id FROM roles ORDER BY id LIMIT 1', [], 'tpr:rol');
  const marca = `tpr${Date.now()}`;
  const nuevo = async (nombre) => (await db.query("INSERT INTO usuarios (nombre, email, password_hash, rol_id, activo) VALUES (?, ?, 'x', ?, 1)",
    [nombre, `${nombre.replace(/\W/g, '')}.${marca}@prueba.local`, rolId], 'tpr:usuario')).insertId;
  const R = await nuevo('Reporta');
  const O = await nuevo('Otra');
  const T = await nuevo('Tecnica');
  await db.query('INSERT INTO ticket_tecnicos (usuario_id, coordina, avisar_nuevos, activo) VALUES (?, 1, 1, 1)', [T], 'tpr:equipo');
  const [{ id: sede }] = await db.query("SELECT id FROM ticket_sedes WHERE nombre = 'Edificio MT'", [], 'tpr:sede');
  const [{ id: area }] = await db.query('SELECT id FROM ticket_areas WHERE sede_id = ? ORDER BY orden LIMIT 1', [sede], 'tpr:area');
  const [{ id: categoria }] = await db.query("SELECT id FROM ticket_categorias WHERE nombre = 'Computadora'", [], 'tpr:cat');

  const servidor = await levantar();
  const base = `http://127.0.0.1:${servidor.address().port}/api/tickets`;
  const como = (usuario, permisos) => async (metodo, ruta, cuerpo) => {
    const cab = { 'x-usuario': String(usuario), 'x-permisos': permisos.join(',') };
    if (cuerpo !== undefined) cab['content-type'] = 'application/json';
    const res = await fetch(base + ruta, { method: metodo, headers: cab, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    return { status: res.status, datos: await res.json().catch(() => null) };
  };
  const rep = como(R, REPORTA);
  const otra = como(O, REPORTA);
  const tec = como(T, TECNICO);
  const antesReporte = await tec('GET', '/reporte');
  const fila = (r) => (r.datos.prioridades || []).find(p => /Edificio MT/.test(p.nombre) && p.nombre.includes('·')) || { fallas: 0, altas: 0, bajadas: 0 };
  const previo = fila(antesReporte);

  let n = 0;
  const reportar = (extra) => rep('POST', '', {
    categoriaId: categoria, sedeId: sede, areaId: area, asunto: 'No enciende', descripcion: 'No enciende.', telefono: '+502 55551234',
    idempotencyKey: `tpr-${marca}-${++n}`, ...extra
  });

  console.log('\nLo que se pregunta');
  let r = await reportar({ impacto: 'no_puedo_trabajar' });
  prueba('La pregunta anterior ya no basta', r.status === 400 && /detiene/.test(r.datos.error), ver(r));
  r = await reportar({ detiene: 'clientes' });
  prueba('Falta responder si hay otra forma: 400', r.status === 400 && /otra forma/.test(r.datos.error), ver(r));
  r = await reportar({ detiene: 'todo', alternativa: 'no' });
  prueba('Una respuesta inventada se rechaza', r.status === 400, ver(r));

  console.log('\nPrioridad que sale de cada respuesta');
  const creados = {};
  for (const [detiene, alternativa, varios, esperada] of [
    ['clientes', 'si', false, 'media'], ['clientes', 'no', false, 'alta'], ['clientes', 'no', true, 'urgente'],
    ['produccion', 'si', false, 'media'], ['produccion', 'no', false, 'alta'],
    ['mi_trabajo', 'si', false, 'baja'], ['mi_trabajo', 'no', false, 'media'], ['mi_trabajo', 'no', true, 'alta'],
    ['nada', 'si', false, 'baja'], ['nada', 'no', false, 'baja']
  ]) {
    r = await reportar({ detiene, alternativa, variosAfectados: varios });
    const t = r.datos.ticket || {};
    prueba(`${detiene}, otra forma ${alternativa}${varios ? ', varias personas' : ''}: ${esperada}`,
      r.status === 201 && t.prioridad === esperada && t.prioridad_inicial === esperada && t.detiene === detiene && t.hay_alternativa === Number(alternativa === 'si'), ver(r.datos));
    creados[`${detiene}/${alternativa}/${varios}`] = t.id;
  }
  r = await rep('GET', `/plazo?categoriaId=${categoria}&detiene=nada`);
  prueba('El aviso previo espera las dos respuestas', r.status === 200 && !r.datos.venceTomar, ver(r));
  r = await rep('GET', `/plazo?categoriaId=${categoria}&detiene=clientes&alternativa=no`);
  prueba('…y con las dos dice para cuándo', r.status === 200 && Boolean(r.datos.venceTomar), ver(r));

  console.log('\nIT corrige');
  const alta = creados['clientes/no/false'];
  r = await rep('POST', `/${alta}/prioridad`, { prioridad: 'urgente', motivo: 'quiero antes' });
  prueba('Quien reportó no puede cambiar la prioridad', r.status === 409 || r.status === 403, ver(r));
  r = await tec('POST', `/${alta}/prioridad`, { prioridad: 'media', motivo: '' });
  prueba('Sin motivo no se cambia', r.status === 400, ver(r));
  await tec('POST', `/${alta}/tomar`);
  r = await tec('POST', `/${alta}/prioridad`, { prioridad: 'media', motivo: 'Puedes usar la de recepción.' });
  prueba('IT la baja a media y se conserva la inicial', r.status === 200 && r.datos.ticket.prioridad === 'media' && r.datos.ticket.prioridad_inicial === 'alta', ver(r.datos.ticket));
  r = await rep('GET', `/${alta}`);
  const evento = r.datos.eventos.find(e => e.tipo === 'prioridad');
  prueba('Quien reportó ve el cambio y el motivo', Boolean(evento) && /de Alta a Media: Puedes usar la de recepción\./.test(evento.texto), ver(evento));
  const [aviso] = await db.query("SELECT mensaje FROM notificaciones WHERE usuario_id = ? AND referencia_id = ? ORDER BY id DESC LIMIT 1", [R, alta], 'tpr:aviso');
  prueba('Y le llega el aviso con el motivo', Boolean(aviso) && /prioridad media: Puedes usar la de recepción/.test(aviso.mensaje), ver(aviso));

  console.log('\n«A mí también»');
  const sinOtra = creados['produccion/no/false'];
  r = await otra('POST', `/${sinOtra}/a-mi-tambien`);
  prueba('Si no había otra forma de trabajar, sube a urgente', r.status === 200 && r.datos.ticket.prioridad === 'urgente', ver(r.datos.ticket || r));
  r = await otra('POST', `/${alta}/a-mi-tambien`);
  prueba('Lo que IT ya bajó no vuelve a subir', r.status === 200 && r.datos.ticket.prioridad === 'media', ver(r.datos.ticket || r));

  console.log('\nReporte IT');
  r = await tec('GET', '/reporte');
  const f = fila(r);
  // De los diez: salen altas o urgentes clientes/no, clientes/no/varios, produccion/no y mi_trabajo/no/varios.
  prueba('Cuenta fallas, las que salieron altas y las que IT bajó, por área',
    f.fallas - previo.fallas === 10 && f.altas - previo.altas === 4 && f.bajadas - previo.bajadas === 1 && f.porciento === Math.round(f.bajadas * 100 / f.altas), ver({ previo, f }));
  r = await rep('GET', '/reporte');
  prueba('Quien solo reporta no ve el reporte', r.status === 403, ver(r));

  servidor.close();
  console.log(`\n${buenas} correctas, ${malas} con falla`);
  process.exit(malas ? 1 : 0);
}

main().catch((e) => { console.error('ERROR', e.message); console.log(`\n${buenas} correctas, ${malas} con falla`); process.exit(1); });
