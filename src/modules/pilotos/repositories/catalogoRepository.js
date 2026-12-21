// src/modules/pilotos/repositories/catalogoRepository.js
// Listas de configuración. Los nombres de tabla y columna salen de CATALOGOS (código propio); los valores van parametrizados.
const db = require('../../../config/database');

const CATALOGOS = Object.freeze({
  sedes:                { tabla: 'pil_sedes', campos: ['nombre', 'pais'], orden: 'pais, nombre', etiqueta: 'La sede' },
  departamentos:        { tabla: 'pil_departamentos', campos: ['nombre'], orden: 'nombre', etiqueta: 'El departamento' },
  zonas:                { tabla: 'pil_zonas', campos: ['nombre', 'pais'], orden: 'pais, nombre', etiqueta: 'La zona' },
  motivos:              { tabla: 'pil_motivos', campos: ['nombre'], orden: 'nombre', etiqueta: 'El motivo' },
  'motivos-devolucion': { tabla: 'pil_motivos_devolucion', campos: ['nombre'], orden: 'nombre', etiqueta: 'El motivo' },
  tipos:                { tabla: 'pil_tipos', campos: ['nombre', 'usa_monto', 'usa_origen', 'usa_punto', 'es_devolucion'], orden: 'nombre', etiqueta: 'El tipo de tarea' },
  'tipos-vehiculo':     { tabla: 'pil_tipos_vehiculo', campos: ['nombre'], orden: 'nombre', etiqueta: 'El tipo de vehículo' },
  'puntos-recoleccion': { tabla: 'pil_puntos_recoleccion', campos: ['nombre', 'pais', 'zona_id', 'direccion'], orden: 'pais, nombre', etiqueta: 'El punto' }
});

class CatalogoRepository {
  listar(clave, { soloActivos = false } = {}) {
    const c = CATALOGOS[clave];
    return db.query(`SELECT * FROM ${c.tabla} ${soloActivos ? 'WHERE activo = 1' : ''} ORDER BY ${c.orden}`, [], `pilotos_catalogo:${clave}`);
  }

  async obtener(clave, id) {
    const filas = await db.query(`SELECT * FROM ${CATALOGOS[clave].tabla} WHERE id = ?`, [id], `pilotos_catalogo:${clave}:uno`);
    return filas[0] || null;
  }

  async crear(tx, clave, datos) {
    const { tabla, campos } = CATALOGOS[clave];
    const r = await tx.query(
      `INSERT INTO ${tabla} (${campos.join(', ')}) VALUES (${campos.map(() => '?').join(', ')})`,
      campos.map(k => datos[k]), `pilotos_catalogo:${clave}:crear`);
    return r.insertId;
  }

  actualizar(tx, clave, id, datos) {
    const { tabla, campos } = CATALOGOS[clave];
    const columnas = [...campos, 'activo'];
    return tx.query(
      `UPDATE ${tabla} SET ${columnas.map(k => `${k} = ?`).join(', ')} WHERE id = ?`,
      [...columnas.map(k => datos[k]), id], `pilotos_catalogo:${clave}:actualizar`);
  }

  // Países con moneda definida: una sede solo puede estar en uno de ellos.
  paises() {
    return db.query(
      'SELECT codigo, nombre, moneda_codigo, moneda_simbolo FROM paises WHERE moneda_codigo IS NOT NULL ORDER BY nombre', [], 'pilotos_catalogo:paises');
  }

  async pais(codigo) {
    const filas = await db.query('SELECT codigo, nombre, moneda_codigo FROM paises WHERE codigo = ?', [codigo], 'pilotos_catalogo:pais');
    return filas[0] || null;
  }

  // ¿Cuántas tareas abiertas o con historia dependen de este elemento?
  async tareasDe(columna, id, soloAbiertas) {
    const permitidas = ['tipo_id', 'sede_id', 'zona_id', 'departamento_id'];
    if (!permitidas.includes(columna)) throw new Error('Columna no permitida.');
    const filtro = soloAbiertas ? "AND estado IN ('por_revisar','devuelta','asignada','en_ruta')" : '';
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM pil_tareas WHERE ${columna} = ? ${filtro}`, [id], 'pilotos_catalogo:tareas');
    return n;
  }

  async activosConBandera(bandera, exceptoId) {
    const banderas = ['usa_punto', 'es_devolucion'];
    if (!banderas.includes(bandera)) throw new Error('Bandera no permitida.');
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM pil_tipos WHERE ${bandera} = 1 AND activo = 1 AND id <> ?`, [exceptoId || 0], 'pilotos_catalogo:bandera');
    return n;
  }

  // Departamentos activos por sede (la matriz «Por sede» y «Por departamento»).
  sedeDepartamentos() {
    return db.query('SELECT sede_id, departamento_id FROM pil_sede_departamento', [], 'pilotos_catalogo:sede_departamento');
  }

  async departamentosDeSede(sedeId) {
    const filas = await db.query('SELECT departamento_id FROM pil_sede_departamento WHERE sede_id = ?', [sedeId], 'pilotos_catalogo:deps_sede');
    return filas.map(f => f.departamento_id);
  }

  // Usuarios activos con función «departamento» que trabajan en esa sede para ese departamento.
  async usuariosDelDepartamento(sedeId, departamentoId) {
    const filas = await db.query(
      `SELECT u.nombre FROM pil_usuarios pu JOIN usuarios u ON u.id = pu.usuario_id
       JOIN pil_usuario_sede us ON us.usuario_id = pu.usuario_id AND us.sede_id = ?
       WHERE pu.funcion = 'departamento' AND pu.departamento_id = ? AND pu.activo = 1 AND u.activo = 1`,
      [sedeId, departamentoId], 'pilotos_catalogo:usuarios_depto');
    return filas.map(f => f.nombre);
  }

  agregarDepartamento(tx, sedeId, departamentoId) {
    return tx.query('INSERT IGNORE INTO pil_sede_departamento (sede_id, departamento_id) VALUES (?, ?)', [sedeId, departamentoId], 'pilotos_catalogo:dep_agregar');
  }

  quitarDepartamento(tx, sedeId, departamentoId) {
    return tx.query('DELETE FROM pil_sede_departamento WHERE sede_id = ? AND departamento_id = ?', [sedeId, departamentoId], 'pilotos_catalogo:dep_quitar');
  }

  // Licencias que acepta cada tipo de vehículo, por país.
  licencias() {
    return db.query('SELECT tipo_vehiculo_id, pais, tipo_licencia FROM pil_tipo_vehiculo_licencia ORDER BY tipo_licencia', [], 'pilotos_catalogo:licencias');
  }

  async reemplazarLicencias(tx, tipoVehiculoId, pais, tipos) {
    await tx.query('DELETE FROM pil_tipo_vehiculo_licencia WHERE tipo_vehiculo_id = ? AND pais = ?', [tipoVehiculoId, pais], 'pilotos_catalogo:lic_borrar');
    for (const t of tipos) {
      await tx.query('INSERT INTO pil_tipo_vehiculo_licencia (tipo_vehiculo_id, pais, tipo_licencia) VALUES (?, ?, ?)', [tipoVehiculoId, pais, t], 'pilotos_catalogo:lic_agregar');
    }
  }
  // Lo que falta configurar, calculado al momento (no se guarda).
  async pendientes() {
    const q = (sql, tag) => db.query(sql, [], `pilotos_catalogo:pend_${tag}`);
    const [sinEncargado, sinDepartamentos, paisesSinZonas, paisesSinLicencias] = await Promise.all([
      q(`SELECT s.id, s.nombre FROM pil_sedes s WHERE s.activo = 1 AND NOT EXISTS (
           SELECT 1 FROM pil_usuarios pu JOIN pil_usuario_sede us ON us.usuario_id = pu.usuario_id
           WHERE us.sede_id = s.id AND pu.funcion = 'encargado' AND pu.activo = 1) ORDER BY s.nombre`, 'encargado'),
      q(`SELECT s.id, s.nombre FROM pil_sedes s WHERE s.activo = 1 AND NOT EXISTS (
           SELECT 1 FROM pil_sede_departamento sd JOIN pil_departamentos d ON d.id = sd.departamento_id
           WHERE sd.sede_id = s.id AND d.activo = 1) ORDER BY s.nombre`, 'departamentos'),
      q(`SELECT DISTINCT p.codigo, p.nombre FROM pil_sedes s JOIN paises p ON p.codigo = s.pais
         WHERE s.activo = 1 AND NOT EXISTS (SELECT 1 FROM pil_zonas z WHERE z.pais = s.pais AND z.activo = 1) ORDER BY p.nombre`, 'zonas'),
      q(`SELECT DISTINCT p.codigo, p.nombre FROM pil_sedes s JOIN paises p ON p.codigo = s.pais
         WHERE s.activo = 1 AND NOT EXISTS (SELECT 1 FROM pil_tipo_vehiculo_licencia l WHERE l.pais = s.pais) ORDER BY p.nombre`, 'licencias')
    ]);
    return { sinEncargado, sinDepartamentos, paisesSinZonas, paisesSinLicencias };
  }

  async conteos() {
    const [fila] = await db.query(
      `SELECT (SELECT COUNT(*) FROM pil_sedes WHERE activo = 1) AS sedes,
              (SELECT COUNT(*) FROM pil_departamentos WHERE activo = 1) AS departamentos,
              (SELECT COUNT(*) FROM pil_usuarios WHERE activo = 1) AS usuarios,
              (SELECT COUNT(*) FROM pil_zonas WHERE activo = 1) AS zonas,
              (SELECT COUNT(*) FROM pil_tipos WHERE activo = 1) AS tipos,
              (SELECT COUNT(*) FROM pil_puntos_recoleccion WHERE activo = 1) AS puntos,
              (SELECT COUNT(*) FROM pil_motivos WHERE activo = 1) + (SELECT COUNT(*) FROM pil_motivos_devolucion WHERE activo = 1) AS motivos,
              (SELECT COUNT(*) FROM pil_tipos_vehiculo WHERE activo = 1) AS tipos_vehiculo`, [], 'pilotos_catalogo:conteos');
    return fila;
  }
}

module.exports = new CatalogoRepository();
module.exports.CATALOGOS = CATALOGOS;
