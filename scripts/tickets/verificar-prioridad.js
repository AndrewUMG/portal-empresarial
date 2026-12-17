// scripts/tickets/verificar-prioridad.js
// Verifica por HTTP la prioridad automática de las fallas (importancia de la categoría y área crítica), que no se pueda
// forzar desde el reporte, la configuración de las marcas, la corrección de IT, «A mí también» y el Reporte IT.
//
// Uso (base DESECHABLE recién migrada; crea sus propios usuarios de prueba y cambia marcas de la configuración):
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
const TECNICO = [...REPORTA, 'tickets.atender', 'tickets.coordinar', 'tickets.reportes', 'tickets.configurar'];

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
  const O2 = await nuevo('Tercera');
  const T = await nuevo('Tecnica');
  await db.query('INSERT INTO ticket_tecnicos (usuario_id, coordina, avisar_nuevos, activo) VALUES (?, 1, 1, 1)', [T], 'tpr:equipo');
  const [{ id: sede }] = await db.query("SELECT id FROM ticket_sedes WHERE nombre = 'Edificio MT'", [], 'tpr:sede');
  const areaDe = async (nombre) => (await db.query('SELECT id FROM ticket_areas WHERE sede_id = ? AND nombre = ?', [sede, nombre], 'tpr:area'))[0].id;
  const ventas = await areaDe('Ventas');
  const protextil = await areaDe('Protextil');
  const catDe = async (nombre) => (await db.query('SELECT id FROM ticket_categorias WHERE nombre = ?', [nombre], 'tpr:cat'))[0].id;
  const internet = await catDe('Internet y red');
  const computadora = await catDe('Computadora');
  const telefono = await catDe('Teléfono');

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
  const tercera = como(O2, REPORTA);
  const tec = como(T, TECNICO);

  let n = 0;
  const reportar = (categoriaId, areaId, extra = {}) => rep('POST', '', {
    categoriaId, sedeId: sede, areaId, asunto: 'No funciona', descripcion: 'No funciona.', telefono: '+502 55551234',
    idempotencyKey: `tpr-${marca}-${++n}`, ...extra
  });
  const prioridadDe = async (categoriaId, areaId, extra) => {
    const r = await reportar(categoriaId, areaId, extra);
    return r.status === 201 ? { ...r.datos.ticket } : { error: `${r.status} ${ver(r.datos)}` };
  };

  console.log('\nMarcas de arranque');
  let r = await tec('GET', '/config');
  const cat = (nombre) => r.datos.categorias.find(c => c.nombre === nombre);
  const sedeCfg = () => r.datos.sedes.find(s => s.id === sede);
  prueba('Categorías críticas y menores puestas', cat('Internet y red').importancia === 'critica' && cat('Programas y sistemas').importancia === 'critica' && cat('Teléfono').importancia === 'menor' && cat('Computadora').importancia === 'normal', ver(r.datos.categorias.map(c => [c.nombre, c.importancia])));
  prueba('Áreas críticas: Ventas y Producción', sedeCfg().areas.filter(a => a.critica).map(a => a.nombre).join() === 'Ventas,Producción', ver(sedeCfg().areas));

  console.log('\nPrioridad automática');
  for (const [nombre, c, a, esperada] of [
    ['crítica en área crítica', internet, ventas, 'alta'], ['crítica en área normal', internet, protextil, 'media'],
    ['normal en área crítica', computadora, ventas, 'media'], ['menor en área crítica', telefono, ventas, 'baja']
  ]) {
    const t = await prioridadDe(c, a);
    prueba(`Categoría ${nombre}: ${esperada}`, t.prioridad === esperada && t.prioridad_inicial === esperada, ver(t));
  }
  let t = await prioridadDe(computadora, protextil, { variosAfectados: true, prioridad: 'urgente', impacto: 'no_puedo_trabajar', detiene: 'clientes' });
  prueba('Nada de lo que envíe quien reporta la sube', t.prioridad === 'media' && !t.varios_afectados, ver(t));
  r = await reportar(internet, undefined);
  prueba('Una falla sin área se rechaza', r.status === 400 && /área/.test(r.datos.error), ver(r));
  r = await rep('GET', `/plazo?categoriaId=${internet}`);
  prueba('El plazo de una falla no se anuncia antes de enviar', r.status === 200 && !r.datos.prioridad && !r.datos.venceTomar, ver(r));

  console.log('\nConfiguración de las marcas');
  r = await rep('POST', '/config/categorias', { id: computadora, nombre: 'Computadora', importancia: 'critica' });
  prueba('Quien reporta no puede cambiar la importancia', r.status === 403, ver(r));
  r = await tec('POST', '/config/categorias', { id: computadora, nombre: 'Computadora', importancia: 'critica' });
  t = await prioridadDe(computadora, ventas);
  prueba('Al marcarla crítica, en Ventas sale alta', r.status === 200 && t.prioridad === 'alta', ver(t));
  r = await tec('POST', '/config/categorias', { id: computadora, nombre: 'Computadora', importancia: 'enorme' });
  prueba('Un valor inventado no cambia la marca', r.status === 200 && r.datos.categorias.find(c => c.id === computadora).importancia === 'critica', ver(r.status));
  r = await tec('GET', '/config');
  const areas = sedeCfg().areas.map(a => (a.nombre === 'Protextil' ? { ...a, critica: true } : a));
  r = await tec('POST', '/config/sedes', { id: sede, nombre: 'Edificio MT', atencion: 'presencial', areas });
  t = await prioridadDe(internet, protextil);
  prueba('Al marcar Protextil como crítica, sale alta', r.status === 200 && t.prioridad === 'alta', ver(t));
  r = await tec('POST', '/config/sedes', { id: sede, nombre: 'Edificio MT', atencion: 'presencial', areas: areas.map(a => a.nombre) });
  prueba('Guardar sin las marcas las conserva', r.datos.sedes.find(s => s.id === sede).areas.filter(a => a.critica).length === 3, ver(r.datos.sedes.find(s => s.id === sede)));
  await tec('POST', '/config/categorias', { id: computadora, nombre: 'Computadora', importancia: 'normal' });

  console.log('\nIT corrige');
  const antes = await tec('GET', '/reporte');
  const fila = (x, area) => (x.datos.prioridades || []).find(p => p.nombre.startsWith(`${area} ·`)) || { fallas: 0, altas: 0, bajadas: 0 };
  const alta = (await prioridadDe(internet, ventas)).id;
  r = await rep('POST', `/${alta}/prioridad`, { prioridad: 'urgente', motivo: 'quiero antes' });
  prueba('Quien reportó no puede cambiar la prioridad', r.status === 409 || r.status === 403, ver(r));
  await tec('POST', `/${alta}/tomar`);
  r = await tec('POST', `/${alta}/prioridad`, { prioridad: 'media', motivo: 'Hay red de invitados.' });
  prueba('IT la baja y ve por qué salió', r.status === 200 && r.datos.ticket.prioridad === 'media' && r.datos.ticket.prioridad_inicial === 'alta' && r.datos.ticket.importancia === 'critica' && r.datos.ticket.area_critica === 1, ver(r.datos.ticket));
  r = await rep('GET', `/${alta}`);
  prueba('Quien reportó ve el cambio y el motivo', r.datos.eventos.some(e => e.tipo === 'prioridad' && /de Alta a Media: Hay red de invitados\./.test(e.texto)), ver(r.datos.eventos));
  const [aviso] = await db.query('SELECT mensaje FROM notificaciones WHERE usuario_id = ? AND referencia_id = ? ORDER BY id DESC LIMIT 1', [R, alta], 'tpr:aviso');
  prueba('Y le llega el aviso', Boolean(aviso) && /prioridad media/.test(aviso.mensaje), ver(aviso));

  console.log('\n«A mí también»');
  r = await otra('POST', `/${alta}/a-mi-tambien`);
  prueba('Lo que IT ya corrigió no vuelve a subir', r.status === 200 && r.datos.ticket.prioridad === 'media', ver(r.datos.ticket || r));
  const otro = (await prioridadDe(computadora, protextil)).id;
  r = await otra('POST', `/${otro}/a-mi-tambien`);
  prueba('La segunda persona sube un nivel', r.status === 200 && r.datos.ticket.prioridad === 'alta', ver(r.datos.ticket || r));
  r = await tercera('POST', `/${otro}/a-mi-tambien`);
  prueba('La tercera ya no lo vuelve a subir', r.status === 200 && r.datos.ticket.prioridad === 'alta', ver(r.datos.ticket || r));

  console.log('\nReporte IT');
  r = await tec('GET', '/reporte');
  const a = fila(antes, 'Ventas');
  const f = fila(r, 'Ventas');
  prueba('Cuenta lo que salió alto y lo que IT bajó en Ventas', f.altas - a.altas === 1 && f.bajadas - a.bajadas === 1, ver({ a, f }));

  servidor.close();
  console.log(`\n${buenas} correctas, ${malas} con falla`);
  process.exit(malas ? 1 : 0);
}

main().catch((e) => { console.error('ERROR', e.message); console.log(`\n${buenas} correctas, ${malas} con falla`); process.exit(1); });
