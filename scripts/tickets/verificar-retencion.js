// scripts/tickets/verificar-retencion.js
// Verifica la conservación de archivos de Tickets IT por HTTP contra las rutas reales, con un almacén simulado: qué se
// elimina y qué no, qué queda en el registro, qué ve cada persona y la vista previa antes de reducir el plazo.
//
// Uso (base DESECHABLE con las migraciones aplicadas; crea sus propios usuarios de prueba):
//   node --require ./scripts/security/stub-storage.js scripts/tickets/verificar-retencion.js
const express = require('express');
const multer = require('multer');
const db = require('../../src/config/database');
const { requirePermission } = require('../../src/core/permissions/permissionMiddleware');
const rutas = require('../../src/modules/tickets/routes');
const retencion = require('../../src/modules/tickets/services/retencionService');

let buenas = 0;
let malas = 0;
const prueba = (nombre, condicion, detalle = '') => {
  condicion ? buenas++ : malas++;
  console.log(`  ${condicion ? 'OK   ' : 'FALLA'} ${nombre}${condicion ? '' : `  -> ${detalle}`}`);
};
const ver = (x) => JSON.stringify(x).slice(0, 260);

const REPORTA = ['tickets.ver', 'tickets.reportar'];
const TECNICO = [...REPORTA, 'tickets.atender', 'tickets.coordinar', 'tickets.configurar'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function levantar() {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: Number(req.headers['x-usuario']), nombre: `Prueba ${req.headers['x-usuario']}`, permissions: (req.headers['x-permisos'] || '').split(',').filter(Boolean) };
    next();
  });
  app.use('/api/tickets', requirePermission('tickets.ver'), rutas);
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof multer.MulterError) return res.status(400).json({ error: 'Archivo no válido.' });
    console.error(err);
    return res.status(500).json({ error: 'interno' });
  });
  return new Promise(resolver => { const s = app.listen(0, '127.0.0.1', () => resolver(s)); });
}

// Almacén simulado: anota lo que se le pide borrar y puede fallar o no borrar, como fuera de producción.
function almacen({ falla = () => false, borra = true } = {}) {
  const borrados = [];
  return {
    borrados,
    async eliminar(url) {
      if (falla(url)) throw new Error('Storage caído');
      if (borra) borrados.push(url);
      return borra;
    }
  };
}

async function main() {
  await db.listo;
  const [{ id: rolId }] = await db.query('SELECT id FROM roles ORDER BY id LIMIT 1', [], 'tr:rol');
  const marca = `tr${Date.now()}`;
  const nuevo = async (nombre) => (await db.query("INSERT INTO usuarios (nombre, email, password_hash, rol_id, activo) VALUES (?, ?, 'x', ?, 1)",
    [nombre, `${nombre.replace(/\W/g, '')}.${marca}@prueba.local`, rolId], 'tr:usuario')).insertId;
  const R = await nuevo('Reporta');
  const T = await nuevo('Tecnica');
  await db.query('INSERT INTO ticket_tecnicos (usuario_id, coordina, avisar_nuevos, activo) VALUES (?, 1, 1, 1)', [T], 'tr:equipo');
  const [{ id: sede }] = await db.query("SELECT id FROM ticket_sedes WHERE nombre = 'Edificio MT'", [], 'tr:sede');
  const [{ id: area }] = await db.query('SELECT id FROM ticket_areas WHERE sede_id = ? ORDER BY orden LIMIT 1', [sede], 'tr:area');
  const [{ id: categoria }] = await db.query("SELECT id FROM ticket_categorias WHERE nombre = 'Computadora'", [], 'tr:cat');
  const [{ id: causa }] = await db.query("SELECT id FROM ticket_listas WHERE lista = 'causa' ORDER BY orden LIMIT 1", [], 'tr:causa');
  await db.query("DELETE FROM parametros_sistema WHERE clave = 'tickets.meses_retencion_archivos'", [], 'tr:limpiar');

  const servidor = await levantar();
  const base = `http://127.0.0.1:${servidor.address().port}/api/tickets`;
  const como = (usuario, permisos) => async (metodo, ruta, cuerpo, adjuntos) => {
    const cab = { 'x-usuario': String(usuario), 'x-permisos': permisos.join(',') };
    let body;
    if (adjuntos !== undefined) {
      const f = new FormData();
      for (const [k, v] of Object.entries(cuerpo || {})) f.append(k, String(v));
      adjuntos.forEach((nombre) => f.append('fotos', new Blob([PNG], { type: 'image/png' }), nombre));
      body = f;
    } else if (cuerpo !== undefined) { cab['content-type'] = 'application/json'; body = JSON.stringify(cuerpo); }
    const res = await fetch(base + ruta, { method: metodo, headers: cab, body });
    return { status: res.status, datos: await res.json().catch(() => null) };
  };
  const rep = como(R, REPORTA);
  const tec = como(T, TECNICO);

  let n = 0;
  const clave = () => `tr-${marca}-${++n}`;
  // Ticket con foto del reporte y foto en un comentario, tomado por la técnica.
  async function ticket() {
    const r = await rep('POST', '', { categoriaId: categoria, sedeId: sede, areaId: area, asunto: 'No enciende', descripcion: 'No enciende.', impacto: 'no_puedo_trabajar', telefono: '+502 55551234', idempotencyKey: clave() }, ['reporte.png']);
    if (r.status !== 201) throw new Error(`reportar: ${ver(r)}`);
    const id = r.datos.ticket.id;
    await tec('POST', `/${id}/tomar`);
    await tec('POST', `/${id}/comentarios`, { texto: 'Adjunto evidencia', idempotencyKey: clave() }, ['avance.png']);
    return id;
  }
  async function cerrar(id, medio) {
    const s = await tec('POST', `/${id}/resolver`, { idempotencyKey: clave(), modalidad: 'presencial', solucion: 'Cable cambiado', causaId: causa });
    if (s.status !== 200) throw new Error(`resolver: ${ver(s)}`);
    const f = await tec('POST', `/${id}/firma`, { idempotencyKey: clave(), medio, nombre: 'Ana López' }, [medio === 'papel' ? 'hoja-firmada.png' : 'firma.png']);
    if (f.status !== 200) throw new Error(`firmar: ${ver(f)}`);
  }
  // Mueve el final del ticket al pasado.
  const envejecer = async (id, meses) => {
    await db.query('UPDATE tickets SET cerrado_en = IF(cerrado_en IS NULL, NULL, DATE_SUB(NOW(), INTERVAL ? MONTH)), actualizado_en = DATE_SUB(NOW(), INTERVAL ? MONTH) WHERE id = ?', [meses, meses, id], 'tr:envejecer');
    await db.query('UPDATE ticket_eventos SET creado_en = DATE_SUB(NOW(), INTERVAL ? MONTH) WHERE ticket_id = ?', [meses, id], 'tr:envejecer_eventos');
  };
  const filas = (id) => db.query('SELECT id, etapa, url, nombre, purgado_en FROM ticket_archivos WHERE ticket_id = ? ORDER BY id', [id], 'tr:archivos');
  const purgados = async (id) => (await filas(id)).filter(f => f.purgado_en).length;

  console.log('\nPreparación');
  const viejo = await ticket(); await cerrar(viejo, 'pantalla');
  const papel = await ticket(); await cerrar(papel, 'papel');
  const reciente = await ticket(); await cerrar(reciente, 'pantalla');
  const abierto = await ticket();
  const anulado = await ticket();
  const a = await tec('POST', `/${anulado}/anular`, { motivo: 'Era una prueba' });
  prueba('Anula un ticket', a.status === 200, ver(a));
  for (const id of [viejo, papel, abierto, anulado]) await envejecer(id, 13);
  await envejecer(reciente, 11);
  const [{ firma_url: firma }] = await db.query('SELECT firma_url FROM tickets WHERE id = ?', [viejo], 'tr:firma');
  prueba('La firma en pantalla queda guardada', Boolean(firma));

  console.log('\nAntes de eliminar');
  let r = await rep('GET', `/${viejo}`);
  prueba('El ticket cerrado dice hasta cuándo están los archivos', /^\d{4}-\d{2}-\d{2}$/.test(r.datos.ticket.archivos_hasta || '') && r.datos.archivos.every(f => f.url), ver(r.datos.ticket.archivos_hasta));
  r = await rep('GET', `/${abierto}`);
  prueba('Un ticket abierto no muestra fecha límite', r.datos.ticket.archivos_hasta === null, ver(r.datos.ticket.archivos_hasta));

  console.log('\nVista previa');
  r = await tec('GET', '/config');
  prueba('El plazo por defecto es 12 meses', r.datos.parametros.meses_retencion_archivos === 12, ver(r.datos.parametros));
  r = await tec('GET', '/config/retencion?meses=12');
  prueba('Con 12 meses: 6 archivos de 3 tickets', r.status === 200 && r.datos.archivos === 6 && r.datos.tickets === 3, ver(r.datos));
  r = await tec('GET', '/config/retencion?meses=10');
  prueba('Con 10 meses entra también el de hace 11', r.datos.archivos === 8 && r.datos.tickets === 4, ver(r.datos));
  r = await tec('GET', '/config/retencion?meses=0');
  prueba('Con 0 no se eliminaría nada', r.datos.archivos === 0, ver(r.datos));
  for (const malo of ['', '-1', '121', '1.5', 'doce']) {
    r = await tec('GET', `/config/retencion?meses=${malo}`);
    prueba(`Plazo inválido «${malo}»: 400`, r.status === 400, ver(r));
  }
  r = await rep('GET', '/config/retencion?meses=1');
  prueba('Quien no configura recibe 403', r.status === 403, ver(r));

  console.log('\nLo que no debe borrar');
  r = await tec('POST', '/config/reglas', { meses_retencion_archivos: 0 });
  let caja = almacen();
  let res = await retencion.ejecutar({ almacen: caja });
  prueba('Con 0 (conservar siempre) no se borra nada', r.status === 200 && res.purgados === 0 && caja.borrados.length === 0, ver(res));
  await tec('POST', '/config/reglas', { meses_retencion_archivos: 12 });
  res = await retencion.ejecutar({ almacen: almacen({ borra: false }) });
  prueba('Si el almacén no borra (fuera de producción), no se marca nada', res.purgados === 0 && (await purgados(viejo)) === 0, ver(res));
  const [primero] = await filas(viejo);
  caja = almacen({ falla: (url) => url === primero.url });
  res = await retencion.ejecutar({ almacen: caja });
  prueba('Si un archivo falla, los demás sí se eliminan', res.fallidos === 1 && res.purgados === 5 && (await purgados(viejo)) === 1, ver(res));

  console.log('\nEliminación');
  caja = almacen();
  res = await retencion.ejecutar({ almacen: caja });
  prueba('El que falló se reintenta después', res.purgados === 1 && res.fallidos === 0 && (await purgados(viejo)) === 2, ver(res));
  prueba('Del ticket cerrado se eliminan reporte y avance', (await purgados(viejo)) === 2);
  prueba('Del anulado también', (await purgados(anulado)) === 2);
  const enPapel = await filas(papel);
  prueba('La orden firmada en papel se conserva', enPapel.filter(f => f.etapa === 'orden_firmada' && !f.purgado_en).length === 1 && (await purgados(papel)) === 2, ver(enPapel.map(f => [f.etapa, f.purgado_en])));
  prueba('El de 11 meses se conserva', (await purgados(reciente)) === 0);
  prueba('El abierto se conserva aunque sea viejo', (await purgados(abierto)) === 0);
  const [despues] = await db.query('SELECT firma_url, firma_nombre FROM tickets WHERE id = ?', [viejo], 'tr:firma2');
  prueba('La firma en pantalla no se toca', despues.firma_url === firma && despues.firma_nombre === 'Ana López', ver(despues));
  res = await retencion.ejecutar({ almacen: (caja = almacen()) });
  prueba('Repetir no vuelve a borrar', res.purgados === 0 && caja.borrados.length === 0, ver(res));

  console.log('\nEl registro después de eliminar');
  const registro = await filas(viejo);
  prueba('Las filas siguen con nombre y dirección para auditoría', registro.length === 2 && registro.every(f => f.nombre && f.url && f.purgado_en), ver(registro));
  r = await rep('GET', `/${viejo}`);
  prueba('La pantalla recibe nombre, quién lo subió y fecha, sin dirección',
    r.datos.archivos.length === 2 && r.datos.archivos.every(f => f.url === null && f.nombre && f.subido_por && f.purgado_en), ver(r.datos.archivos));
  prueba('Ya no hay fecha límite que mostrar', r.datos.ticket.archivos_hasta === null, ver(r.datos.ticket.archivos_hasta));
  const avisos = r.datos.eventos.filter(e => e.tipo === 'retencion');
  prueba('El seguimiento anota la eliminación', avisos.length >= 1 && /por antigüedad/.test(avisos[0].texto), ver(avisos));
  prueba('El historial anterior sigue completo', r.datos.eventos.some(e => e.tipo === 'cierre') && r.datos.eventos.some(e => e.texto === 'Adjunto evidencia'), ver(r.datos.eventos.map(e => e.tipo)));
  r = await tec('GET', `/${anulado}`);
  prueba('El anulado conserva su motivo', r.datos.eventos.some(e => e.tipo === 'anulacion'), ver(r.datos.eventos.map(e => e.tipo)));
  const pdf = await fetch(`${base}/${viejo}/orden`, { headers: { 'x-usuario': String(T), 'x-permisos': TECNICO.join(',') } });
  prueba('La orden en PDF se sigue generando', pdf.status === 200 && /pdf/.test(pdf.headers.get('content-type') || ''), `status ${pdf.status}`);

  await db.query("DELETE FROM parametros_sistema WHERE clave = 'tickets.meses_retencion_archivos'", [], 'tr:limpiar');
  servidor.close();
  console.log(`\n${buenas} correctas, ${malas} con falla`);
  process.exit(malas ? 1 : 0);
}

main().catch((e) => { console.error('ERROR', e.message); console.log(`\n${buenas} correctas, ${malas} con falla`); process.exit(1); });
