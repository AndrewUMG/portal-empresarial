#!/usr/bin/env node
// scripts/vales/caja-negra-buzon-periodo.js
// Caja negra: «Pendientes» muestra todo el trabajo del taller y del diseñador; los períodos filtran y avisan cuántos quedan fuera.
// Solo HTTP real contra un servidor en desarrollo o test; usa la base únicamente para preparar las cuentas.
//   BASE_URL=http://127.0.0.1:3030 node scripts/vales/caja-negra-buzon-periodo.js
// Base DESECHABLE: crea vales y cambia la clave de las cuentas que usa.
const path = require('path');
const crypto = require('crypto');
const RAIZ = path.join(__dirname, '..', '..');
const mysql = require(path.join(RAIZ, 'node_modules/mysql2/promise'));
const bcrypt = require(path.join(RAIZ, 'node_modules/bcryptjs'));
const sharp = require(path.join(RAIZ, 'node_modules/sharp'));
const { PDFDocument } = require(path.join(RAIZ, 'node_modules/pdf-lib'));
const config = require(path.join(RAIZ, 'src/config/env'));
if (!['development', 'test'].includes(config.nodeEnv)) { console.error('Solo en desarrollo o pruebas.'); process.exit(1); }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3030';
const CLAVE = `Cn-${crypto.randomBytes(9).toString('base64url')}7!`;

let ok = 0, mal = 0;
const chk = (nombre, condicion, detalle = '') => { condicion ? ok++ : mal++; console.log(`${condicion ? 'OK   ' : 'FALLA'} ${nombre}${condicion ? '' : `  -> ${detalle}`}`); };

const iso = (d) => d.toISOString().slice(0, 10);
const dia = (anio, mes, d) => new Date(Date.UTC(anio, mes, d));
const habil = (d) => { while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1); return d; };
const ahora = new Date();
const HOY = dia(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
const [A, M, D] = [HOY.getUTCFullYear(), HOY.getUTCMonth(), HOY.getUTCDate()];
const LEJOS = iso(habil(dia(A, M + 1, 12)));           // entrega en el mes siguiente: el caso reportado
const CERCA = iso(habil(dia(A, M, D + 8)));
const lunes = D - ((HOY.getUTCDay() + 6) % 7);
const PERIODOS = {
  'pendientes': 'ventana=todo',
  'hoy': `ventana=rango&desde=${iso(HOY)}&hasta=${iso(HOY)}`,
  'esta semana': `ventana=rango&desde=${iso(dia(A, M, lunes))}&hasta=${iso(dia(A, M, lunes + 6))}`,
  'este mes': `ventana=mes&fecha=${iso(HOY)}`,
  'mes de entrega': `ventana=mes&fecha=${LEJOS}`,
  'dos meses después': `ventana=mes&fecha=${iso(dia(A, M + 2, 1))}`
};

async function sesion(usuario) {
  const res = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: usuario.email, password: CLAVE }) });
  if (res.status !== 200) throw new Error(`login ${usuario.papel}: ${res.status} ${await res.text()}`);
  const cookie = res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const pedir = async (metodo, ruta, cuerpo) => {
    const esFormulario = cuerpo instanceof FormData;
    const r = await fetch(BASE + ruta, { method: metodo, headers: { Cookie: cookie, ...(esFormulario || !cuerpo ? {} : { 'Content-Type': 'application/json' }) }, body: esFormulario ? cuerpo : cuerpo && JSON.stringify(cuerpo) });
    return { status: r.status, datos: await r.json().catch(() => ({})) };
  };
  return { ...usuario, pedir };
}

// Ejecuta un paso del flujo y lo cuenta como prueba: si falla, lo demás no tiene sentido.
async function paso(quien, nombre, ruta, cuerpo) {
  const r = await quien.pedir('POST', ruta, cuerpo);
  chk(`paso: ${nombre}`, r.status < 300, `${r.status} ${JSON.stringify(r.datos).slice(0, 200)}`);
  if (r.status >= 300) throw new Error(`No se pudo ${nombre}`);
  return r.datos;
}

// El supervisor debe abrir el vale («Ver») antes de autorizarlo.
async function autorizar(jefe, vale, nombre) {
  await paso(jefe, `el supervisor revisa ${nombre}`, `/api/vales/${vale.id}/visto`, {});
  await paso(jefe, `el supervisor autoriza ${nombre}`, `/api/vales/${vale.id}/autorizar-creacion`);
}

async function buzon(quien, periodo, extra = '') {
  const r = await quien.pedir('GET', `/api/vales?${PERIODOS[periodo]}${extra}`);
  if (r.status !== 200) throw new Error(`buzón ${quien.papel}: ${r.status} ${JSON.stringify(r.datos)}`);
  return r.datos;
}
const esta = (datos, vale) => datos.vales.some(v => v.id === vale.id);

// El vale (entrega el mes siguiente) sale en «Pendientes» y en su mes. En los períodos anteriores solo si espera al taller
// (`fijo`); si no sale, el aviso debe contarlo y la cuenta cuadrar con «Pendientes».
async function seVe(quien, vale, momento, fijo = false) {
  const todo = await buzon(quien, 'pendientes');
  const errores = [];
  if (!esta(todo, vale)) errores.push('no está en Pendientes');
  if (todo.pendientesOcultos) errores.push('Pendientes anuncia ocultos');
  for (const periodo of Object.keys(PERIODOS).filter(p => p !== 'pendientes')) {
    const datos = await buzon(quien, periodo);
    const despues = ['mes de entrega', 'dos meses después'].includes(periodo);
    if (esta(datos, vale) !== (fijo || despues)) errores.push(`${periodo}: ${esta(datos, vale) ? 'sale' : 'no sale'}`);
    if (datos.total + (datos.pendientesOcultos || 0) !== todo.total) errores.push(`${periodo}: ${datos.total}+${datos.pendientesOcultos || 0} no suma ${todo.total}`);
  }
  chk(`${quien.papel}: Pendientes, períodos y aviso — ${momento}`, !errores.length, errores.join('; '));
}
async function noSeVe(quien, vale, momento) {
  const sobran = [];
  for (const periodo of Object.keys(PERIODOS)) if (esta(await buzon(quien, periodo), vale)) sobran.push(periodo);
  chk(`${quien.papel} no lo ve — ${momento}`, !sobran.length, `se ve en: ${sobran.join(', ')}`);
}
async function contador(quien, clave, vale, momento) {
  const todos = await buzon(quien, 'pendientes');
  const filtrado = await buzon(quien, 'pendientes', `&filtroContador=${clave}`);
  chk(`${quien.papel}: tarjeta «${clave}» lo cuenta y lo filtra — ${momento}`, todos.contadores[clave] >= 1 && esta(filtrado, vale), `contador=${todos.contadores[clave]}`);
}

(async () => {
  const db = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, database: config.db.database });
  const una = async (sql, p = []) => (await db.query(sql, p))[0];
  const [asesor] = await una('SELECT u.id, u.email, a.tienda_id FROM usuarios u JOIN asesores a ON a.usuario_id = u.id WHERE u.rol_id = 2 AND u.activo = 1 ORDER BY u.id LIMIT 1');
  const [supervisor] = await una(`SELECT u.id, u.email FROM usuarios u
    WHERE u.activo = 1 AND EXISTS (SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id = rp.permiso_id WHERE rp.rol_id = u.rol_id AND p.codigo = 'vales.supervisar')
      AND (EXISTS (SELECT 1 FROM asesor_supervisores x WHERE x.asesor_id = ? AND x.supervisor_id = u.id)
        OR EXISTS (SELECT 1 FROM supervisor_tiendas st WHERE st.usuario_id = u.id AND st.tienda_id = ?)) ORDER BY u.id LIMIT 1`, [asesor.id, asesor.tienda_id]);
  // Dos talleres con encargado y diseñador: el del caso y uno ajeno que no debe ver nada.
  const talleres = await una(`SELECT t.id, t.nombre, t.encargado_id, MIN(td.usuario_id) AS disenador_id FROM talleres t
    JOIN taller_disenadores td ON td.taller_id = t.id JOIN usuarios u ON u.id = td.usuario_id AND u.rol_id = 6 AND u.activo = 1
    WHERE t.activo = 1 AND t.encargado_id IS NOT NULL GROUP BY t.id, t.nombre, t.encargado_id ORDER BY t.id`);
  const cuenta = async (id) => (await una('SELECT id, email FROM usuarios WHERE id = ?', [id]))[0];

  const preparar = async (usuario, papel) => {
    await db.query('UPDATE usuarios SET password_hash = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [bcrypt.hashSync(CLAVE, 10), usuario.id]);
    await db.query('DELETE FROM sesiones_activas WHERE usuario_id = ?', [usuario.id]);
    return sesion({ ...usuario, papel });
  };
  const vendedor = await preparar(asesor, 'asesor');
  const jefe = await preparar(supervisor, 'supervisor');

  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#2563eb' } }).png().toBuffer();
  const documento = await PDFDocument.create(); documento.addPage([200, 200]);
  const pdf = Buffer.from(await documento.save());
  let taller = null;
  const formulario = (entrega) => {
    const f = new FormData();
    const evento = new Date(`${entrega}T00:00:00Z`); evento.setUTCDate(evento.getUTCDate() + 5);
    Object.entries({ clienteNombre: 'Cliente de prueba', clienteTelefono: '+502 12345678', clienteCorreo: 'prueba@example.com', producto: 'Medalla', material: 'Metal', cantidad: '10', cotizacion: '100',
      fechaEntrega: entrega, fechaEvento: iso(evento), talleresIds: JSON.stringify([taller.id]), idempotencyKey: crypto.randomUUID() }).forEach(([k, v]) => f.append(k, v));
    f.append('imagenes', new Blob([png], { type: 'image/png' }), 'referencia.png');
    return f;
  };

  // Primer taller que la tienda del asesor puede elegir.
  let primero = null;
  for (const t of talleres) {
    taller = t;
    const r = await vendedor.pedir('POST', '/api/vales', formulario(LEJOS));
    if (r.status === 201) { primero = r.datos; break; }
    console.log(`(taller ${t.nombre} no disponible: ${r.datos.error || r.status})`);
  }
  if (!primero) throw new Error('No se pudo crear el vale de prueba en ningún taller.');
  const ajeno = talleres.find(t => t.id !== taller.id && t.encargado_id !== taller.encargado_id);
  console.log(`Taller: ${taller.nombre}; entrega ${LEJOS}; hoy ${iso(HOY)}\n`);

  const encargado = await preparar(await cuenta(taller.encargado_id), 'encargado');
  const disenador = await preparar(await cuenta(taller.disenador_id), 'diseñador');
  const otroEncargado = ajeno ? await preparar(await cuenta(ajeno.encargado_id), 'encargado de otro taller') : null;
  const otroDisenador = ajeno && ajeno.disenador_id !== taller.disenador_id ? await preparar(await cuenta(ajeno.disenador_id), 'diseñador de otro taller') : null;
  const asesorAntes = esta(await buzon(vendedor, 'este mes'), primero);

  // --- Camino completo del vale del mes siguiente ---
  const r = (accion) => `/api/vales/${primero.id}/${accion}`;
  await autorizar(jefe, primero, 'el vale');
  await seVe(encargado, primero, 'por verificar', true);
  await contador(encargado, 'porAsignar', primero, 'por verificar');
  if (otroEncargado) await noSeVe(otroEncargado, primero, 'no es de su taller');

  await paso(encargado, 'el encargado verifica los adjuntos (botón del sobre)', r('verificar-adjuntos'), {});
  await seVe(encargado, primero, 'pendiente de asignación (caso reportado)');
  await contador(encargado, 'porAsignar', primero, 'pendiente de asignación');
  await noSeVe(disenador, primero, 'todavía sin asignar');

  await paso(encargado, 'el encargado asigna al diseñador', r('asignar'), { disenadorId: taller.disenador_id });
  await seVe(encargado, primero, 'asignado');
  await seVe(disenador, primero, 'asignado');
  await contador(encargado, 'asignadosDisenadores', primero, 'asignado');
  await contador(disenador, 'asignados', primero, 'asignado');
  if (otroDisenador) await noSeVe(otroDisenador, primero, 'no está asignado a esa persona');

  await paso(disenador, 'el diseñador comienza', r('comenzar'), {});
  await seVe(disenador, primero, 'en proceso');
  await seVe(encargado, primero, 'en proceso');
  await paso(disenador, 'el diseñador pausa', r('pausar'), {});
  await seVe(disenador, primero, 'en pausa');
  await seVe(encargado, primero, 'en pausa');
  await paso(disenador, 'el diseñador reanuda', r('reanudar'), {});

  const propuesta = () => { const f = new FormData(); f.append('idempotencyKey', crypto.randomUUID()); f.append('propuesta', new Blob([pdf], { type: 'application/pdf' }), 'propuesta.pdf'); return f; };
  await paso(disenador, 'el diseñador entrega la propuesta', r('entregar'), propuesta());
  await seVe(encargado, primero, 'en revisión');
  await seVe(disenador, primero, 'en revisión');
  await contador(encargado, 'porRevisar', primero, 'en revisión');
  await contador(disenador, 'enRevision', primero, 'en revisión');

  await paso(encargado, 'el encargado devuelve la propuesta', r('revisar'), { aprobar: false, disenadorReasignadoId: taller.disenador_id });
  await seVe(encargado, primero, 'devuelto al diseñador');
  await seVe(disenador, primero, 'devuelto al diseñador');
  const fila = (await buzon(disenador, 'pendientes')).vales.find(v => v.id === primero.id);
  if (fila && fila.estado_taller === 'ASIGNADO') await paso(disenador, 'el diseñador vuelve a comenzar', r('comenzar'), {});
  await paso(disenador, 'el diseñador entrega de nuevo', r('entregar'), propuesta());
  await paso(encargado, 'el encargado aprueba', r('revisar'), { aprobar: true });
  await noSeVe(encargado, primero, 'ya aprobado: sale del Buzón');
  await noSeVe(disenador, primero, 'ya aprobado: sale del Buzón');
  for (const quien of [encargado, disenador]) {
    const hecho = await buzon(quien, 'mes de entrega', '&vista=trabajo');
    const antes = await buzon(quien, 'este mes', '&vista=trabajo');
    chk(`${quien.papel}: «Trabajo realizado» sigue filtrando por fecha de entrega`, esta(hecho, primero) && !esta(antes, primero), `mes de entrega=${esta(hecho, primero)}, este mes=${esta(antes, primero)}`);
  }

  // --- Vale rechazado por adjuntos, también del mes siguiente ---
  const segundo = await paso(vendedor, 'el asesor crea un segundo vale', '/api/vales', formulario(LEJOS));
  await autorizar(jefe, segundo, 'el segundo');
  await paso(encargado, 'el encargado rechaza los adjuntos', `/api/vales/${segundo.id}/rechazar-adjuntos`, { mensaje: 'Faltan los adjuntos.' });
  await seVe(encargado, segundo, 'adjuntos rechazados');
  await paso(vendedor, 'el asesor responde', `/api/vales/${segundo.id}/responder-adjuntos`, { mensaje: 'Ya los envié.', tallerId: taller.id });
  await seVe(encargado, segundo, 'adjuntos respondidos', true);

  // --- Un vale con entrega en el período actual no cambia ---
  if (CERCA.slice(0, 7) === iso(HOY).slice(0, 7)) {
    const tercero = await paso(vendedor, 'el asesor crea un vale de este mes', '/api/vales', formulario(CERCA));
    await autorizar(jefe, tercero, 'el tercero');
    await paso(encargado, 'el encargado verifica el tercero', `/api/vales/${tercero.id}/verificar-adjuntos`, {});
    const mes = await buzon(encargado, 'este mes');
    chk('el vale de este mes se ve como antes, sin duplicarse', mes.vales.filter(v => v.id === tercero.id).length === 1);
    chk('no hay filas repetidas en el Buzón', new Set(mes.vales.map(v => v.id)).size === mes.vales.length);
  }

  // --- Lo que no debe cambiar ---
  chk('el Buzón del asesor sigue filtrando por período', esta(await buzon(vendedor, 'este mes'), segundo) === asesorAntes && esta(await buzon(vendedor, 'mes de entrega'), segundo));
  const conFiltro = await buzon(encargado, 'este mes', '&filtroContador=porAsignar');
  const sinFiltro = await buzon(encargado, 'pendientes', '&filtroContador=porAsignar');
  chk('con una tarjeta activa el aviso cuenta solo lo de esa tarjeta', conFiltro.total + (conFiltro.pendientesOcultos || 0) === sinFiltro.total);
  chk('el asesor no recibe el aviso', !(await buzon(vendedor, 'este mes')).pendientesOcultos);
  chk('«Trabajo realizado» no recibe el aviso', !(await buzon(encargado, 'este mes', '&vista=trabajo')).pendientesOcultos);
  const malo = await encargado.pedir('GET', '/api/vales?ventana=semanas');
  chk('un período inválido sigue respondiendo 400', malo.status === 400, `status ${malo.status}`);

  await db.query('DELETE FROM sesiones_activas');
  await db.end();
  console.log(`\n${ok} correctas, ${mal} con falla`);
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); console.log(`\n${ok} correctas, ${mal} con falla`); process.exit(1); });
