#!/usr/bin/env node
// Desbloqueo de cuentas desde Administración. Solo contra una base DESECHABLE con las cuentas de users.sql.
// La clave del administrador no está en users.sql: el guion le pone una al azar en esa base.
//   BASE_URL=http://127.0.0.1:3070 node scripts/security/verificar-desbloqueo.js
const path = require('path');
const crypto = require('crypto');
const R = path.join(__dirname, '..', '..') + '/';
const mysql = require(R + 'node_modules/mysql2/promise');
const config = require(R + 'src/config/env');
const bcrypt = require(R + 'node_modules/bcryptjs');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3070';
let ok = 0, mal = 0;
const chk = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre} ${cond ? '' : detalle}`); };
const pedir = (metodo, ruta, cookie, cuerpo) => fetch(BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: cuerpo && JSON.stringify(cuerpo) });
const entrar = async (email, password) => {
  const r = await pedir('POST', '/api/auth/login', '', { email, password });
  return { estado: r.status, cookie: (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).join('; ') };
};

(async () => {
  if (!/pruebas|test|scratch|ci/.test(config.db.database)) throw new Error('Usa una base desechable (nombre con pruebas, test, scratch o ci).');
  const db = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, database: config.db.database });
  const [[victima]] = await db.query("SELECT id, nombre, email, rol_id FROM usuarios WHERE email = 'ventas1@grupopremia.com'");
  const bloquear = () => db.query('UPDATE usuarios SET bloqueado_hasta = NOW() + INTERVAL 15 MINUTE WHERE id = ?', [victima.id]);
  const bloqueado = async () => (await db.query('SELECT COALESCE(bloqueado_hasta > NOW(), 0) AS b FROM usuarios WHERE id = ?', [victima.id]))[0][0].b === 1;
  // Misma zona horaria que la aplicación: sin esto NOW() no coincide con las fechas de bloqueo.
  await db.query("SET time_zone = '-06:00'");
  const claveAdmin = crypto.randomBytes(12).toString('base64url');
  await db.query('UPDATE usuarios SET password_hash = ? WHERE id = 1', [bcrypt.hashSync(claveAdmin, 10)]);
  await db.query('DELETE FROM sesiones_activas');
  await db.query('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL');

  const admin = await entrar('admin@grupopremia.com', claveAdmin);
  chk('el administrador entra', admin.estado === 200, admin.estado);

  for (let i = 0; i < 5; i += 1) await entrar(victima.email, 'clave-incorrecta');
  chk('5 contraseñas malas bloquean la cuenta', await bloqueado());
  chk('bloqueada no entra ni con la clave correcta', (await entrar(victima.email, 'supervisor123')).estado === 401);

  const lista = await (await pedir('GET', '/api/admin/usuarios', admin.cookie)).json();
  const filas = Array.isArray(lista) ? lista : lista.usuarios;
  const fila = filas.find(u => u.id === victima.id);
  chk('la lista marca la cuenta como bloqueada', Boolean(fila && Number(fila.bloqueado) === 1), JSON.stringify(fila && fila.bloqueado));
  chk('la lista no expone fecha ni contador', fila && !('bloqueado_hasta' in fila) && !('intentos_fallidos' in fila) && !('password_hash' in fila));

  chk('sin sesión no se puede desbloquear', (await pedir('PATCH', `/api/admin/usuarios/${victima.id}/desbloquear`, '', {})).status === 401);
  chk('el administrador desbloquea: 200', (await pedir('PATCH', `/api/admin/usuarios/${victima.id}/desbloquear`, admin.cookie, {})).status === 200);
  chk('queda desbloqueada', !(await bloqueado()));
  const supervisor = await entrar(victima.email, 'supervisor123');
  chk('entra con su misma clave', supervisor.estado === 200, supervisor.estado);
  chk('sin permiso de gestionar usuarios: 403', (await pedir('PATCH', `/api/admin/usuarios/${victima.id}/desbloquear`, supervisor.cookie, {})).status === 403);
  chk('no se actúa sobre el Administrador', (await pedir('PATCH', '/api/admin/usuarios/1/desbloquear', admin.cookie, {})).status === 400);

  await db.query('DELETE FROM sesiones_activas WHERE usuario_id = ?', [victima.id]);
  await bloquear();
  const cambio = await pedir('PUT', `/api/admin/usuarios/${victima.id}`, admin.cookie, { nombre: victima.nombre, email: victima.email, password: 'clave-nueva-12345' });
  chk('cambiar la clave desde Administración: 200', cambio.status === 200, `${cambio.status} ${await cambio.text()}`);
  chk('cambiar la clave quita el bloqueo', !(await bloqueado()));
  chk('entra con la clave nueva', (await entrar(victima.email, 'clave-nueva-12345')).estado === 200);

  await db.end();
  console.log(`\n${ok} correctas, ${mal} fallas`);
  process.exit(mal ? 1 : 0);
})().catch((error) => { console.error(error.message); process.exit(1); });
