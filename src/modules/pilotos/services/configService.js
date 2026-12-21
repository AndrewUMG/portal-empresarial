// src/modules/pilotos/services/configService.js
// Configuración del módulo: sedes, departamentos, zonas, tipos, motivos, puntos y licencias por tipo de vehículo.
// Solo el administrador. Nada se borra: se desactiva. Cada cambio queda en Movimientos.
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio } = require('../../../core/utils/validar');
const catalogo = require('../repositories/catalogoRepository');
const usuarios = require('../repositories/usuarioRepository');
const movimientos = require('../repositories/movimientoRepository');
const alcance = require('./alcanceService');

const { CATALOGOS } = catalogo;
const si = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

function texto(valor, max, mensaje) {
  const limpio = String(valor ?? '').replace(/\s+/g, ' ').trim();
  if (!limpio || limpio.length > max) throw new ErrorDeNegocio(mensaje, 400);
  return limpio;
}

function lista(valor, mensaje) {
  if (!Array.isArray(valor)) throw new ErrorDeNegocio(mensaje, 400);
  return [...new Set(valor.map(v => idObligatorio(v)))];
}

class ConfigService {
  async _administra(usuario) {
    const persona = await alcance.persona(usuario);
    if (!persona.administrador) throw new ErrorDeNegocio('La configuración la usa el administrador del módulo.', 403);
    return persona;
  }

  _clave(clave) {
    if (!Object.prototype.hasOwnProperty.call(CATALOGOS, clave)) throw new ErrorDeNegocio('Esa lista no existe.', 404);
    return clave;
  }

  async _paisValido(codigo) {
    const pais = await catalogo.pais(String(codigo || '').toUpperCase());
    if (!pais) throw new ErrorDeNegocio('Elige un país con moneda definida.', 400);
    return pais.codigo;
  }

  // Listas activas para los formularios; cada persona ve solo las sedes de su alcance.
  async catalogos(usuario) {
    const persona = await alcance.persona(usuario);
    const [sedes, departamentos, zonas, tipos, motivos, motivosDevolucion, tiposVehiculo, puntos, relacion, licencias, paises] = await Promise.all([
      catalogo.listar('sedes', { soloActivos: true }), catalogo.listar('departamentos', { soloActivos: true }),
      catalogo.listar('zonas', { soloActivos: true }), catalogo.listar('tipos', { soloActivos: true }),
      catalogo.listar('motivos', { soloActivos: true }), catalogo.listar('motivos-devolucion', { soloActivos: true }),
      catalogo.listar('tipos-vehiculo', { soloActivos: true }), catalogo.listar('puntos-recoleccion', { soloActivos: true }),
      catalogo.sedeDepartamentos(), catalogo.licencias(), catalogo.paises()
    ]);
    const mias = sedes.filter(s => persona.sedes.includes(s.id));
    const ids = mias.map(s => s.id);
    return {
      sedes: mias, departamentos, zonas, tipos, motivos, motivosDevolucion, tiposVehiculo, puntos, paises,
      sedeDepartamentos: relacion.filter(r => ids.includes(r.sede_id)),
      licencias
    };
  }

  // Todo lo configurable, con lo desactivado, para las pantallas de Administración.
  async vista(usuario) {
    await this._administra(usuario);
    const [sedes, departamentos, zonas, tipos, motivos, motivosDevolucion, tiposVehiculo, puntos, relacion, licencias, paises, personas] = await Promise.all([
      catalogo.listar('sedes'), catalogo.listar('departamentos'), catalogo.listar('zonas'), catalogo.listar('tipos'),
      catalogo.listar('motivos'), catalogo.listar('motivos-devolucion'), catalogo.listar('tipos-vehiculo'),
      catalogo.listar('puntos-recoleccion'), catalogo.sedeDepartamentos(), catalogo.licencias(), catalogo.paises(), usuarios.listar()
    ]);
    return { sedes, departamentos, zonas, tipos, motivos, motivosDevolucion, tiposVehiculo, puntos, sedeDepartamentos: relacion, licencias, paises, usuarios: personas };
  }

  async resumen(usuario) {
    await this._administra(usuario);
    const [pendientes, conteos, personas, recientes] = await Promise.all([
      catalogo.pendientes(), catalogo.conteos(), usuarios.listar(), movimientos.listar({ sedes: null, pagina: 1 })
    ]);
    return {
      pendientes: { ...pendientes, usuariosSinPermiso: personas.filter(p => p.activo && !p.acceso).map(p => ({ id: p.usuario_id, nombre: p.nombre })) },
      conteos,
      recientes: recientes.filas.slice(0, 5)
    };
  }

  async crear(usuario, clave, datos) {
    await this._administra(usuario);
    this._clave(clave);
    const normal = await this._normalizar(clave, datos, null);
    const id = await this._guardar(usuario, clave, normal, null, null);
    return { id };
  }

  async actualizar(usuario, clave, id, datos) {
    await this._administra(usuario);
    this._clave(clave);
    const actual = await catalogo.obtener(clave, id);
    if (!actual) throw new ErrorDeNegocio(`${CATALOGOS[clave].etiqueta} ya no existe.`, 404);
    const normal = await this._normalizar(clave, datos, actual);
    await this._reglasDeCambio(clave, actual, normal);
    await this._guardar(usuario, clave, normal, id, actual);
    return { id };
  }

  async _normalizar(clave, datos, actual) {
    const mezcla = { ...(actual || {}), ...datos };
    const max = clave === 'tipos-vehiculo' ? 60 : 80;
    const salida = { nombre: texto(mezcla.nombre, max, `Escribe el nombre (hasta ${max} caracteres).`) };
    if (CATALOGOS[clave].campos.includes('pais')) salida.pais = await this._paisValido(mezcla.pais);
    if (clave === 'tipos') for (const k of ['usa_monto', 'usa_origen', 'usa_punto', 'es_devolucion']) salida[k] = si(mezcla[k]);
    if (clave === 'puntos-recoleccion') {
      salida.direccion = texto(mezcla.direccion, 200, 'Escribe la dirección (hasta 200 caracteres).');
      salida.zona_id = idObligatorio(mezcla.zona_id, 'Zona');
      const zona = await catalogo.obtener('zonas', salida.zona_id);
      if (!zona || !zona.activo || zona.pais !== salida.pais) throw new ErrorDeNegocio('Elige una zona activa del mismo país del punto.', 400);
    }
    salida.activo = datos.activo === undefined ? (actual ? actual.activo : 1) : si(datos.activo);
    return salida;
  }

  async _reglasDeCambio(clave, actual, nuevo) {
    const desactiva = actual.activo && !nuevo.activo;
    if (clave === 'sedes') {
      if (nuevo.pais !== actual.pais && await catalogo.tareasDe('sede_id', actual.id, false)) {
        throw new ErrorDeNegocio('La sede ya tiene tareas: no puede cambiar de país.', 409);
      }
      if (desactiva && await catalogo.tareasDe('sede_id', actual.id, true)) throw new ErrorDeNegocio('La sede tiene tareas abiertas. Ciérralas antes de desactivarla.', 409);
    }
    if (clave === 'departamentos' && desactiva) {
      const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM pil_usuarios WHERE departamento_id = ? AND activo = 1', [actual.id], 'pilotos_config:depto_usuarios');
      if (n) throw new ErrorDeNegocio('Hay usuarios activos en ese departamento. Cámbialos o desactívalos primero.', 409);
    }
    if (clave === 'zonas' && desactiva && await catalogo.tareasDe('zona_id', actual.id, true)) {
      throw new ErrorDeNegocio('Hay tareas abiertas en esa zona.', 409);
    }
    if (clave === 'tipos') {
      if (desactiva && await catalogo.tareasDe('tipo_id', actual.id, true)) throw new ErrorDeNegocio('Hay tareas abiertas de ese tipo. Ciérralas antes de desactivarlo.', 409);
      // Sin al menos un tipo con punto y uno de devolución, esas solicitudes no se podrían crear.
      for (const bandera of ['usa_punto', 'es_devolucion']) {
        const dejaDeCumplir = actual.activo && actual[bandera] && (!nuevo.activo || !nuevo[bandera]);
        if (dejaDeCumplir && !(await catalogo.activosConBandera(bandera, actual.id))) {
          throw new ErrorDeNegocio('Debe quedar al menos un tipo activo para recoger producto y otro para recoger devolución.', 409);
        }
      }
    }
  }

  async _guardar(usuario, clave, normal, id, actual) {
    const etiqueta = CATALOGOS[clave].etiqueta.replace(/^(El|La) /, '').toLowerCase();
    return db.transaccion(async (tx) => {
      const idFinal = id || await catalogo.crear(tx, clave, normal);
      if (id) await catalogo.actualizar(tx, clave, id, normal);
      let accion = `Creó ${etiqueta} «${normal.nombre}».`;
      if (actual) {
        if (actual.activo !== normal.activo) accion = `${normal.activo ? 'Activó' : 'Desactivó'} ${etiqueta} «${normal.nombre}».`;
        else accion = `Editó ${etiqueta} «${actual.nombre}».`;
      }
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: clave === 'sedes' ? idFinal : null, entidad: clave, entidadId: idFinal, accion });
      return idFinal;
    });
  }

  // Cambia los departamentos de una sede; toda la lista a la vez.
  async departamentosDeSede(usuario, sedeId, datos) {
    await this._administra(usuario);
    const sede = await catalogo.obtener('sedes', sedeId);
    if (!sede) throw new ErrorDeNegocio('La sede ya no existe.', 404);
    const nuevos = lista(datos.departamentos, 'Indica los departamentos de la sede.');
    if (!nuevos.length) throw new ErrorDeNegocio('Cada sede necesita al menos un departamento.', 400);
    const activos = (await catalogo.listar('departamentos', { soloActivos: true })).map(d => d.id);
    if (nuevos.some(id => !activos.includes(id))) throw new ErrorDeNegocio('Uno de los departamentos ya no está activo.', 400);
    const actuales = await catalogo.departamentosDeSede(sedeId);
    const quitar = actuales.filter(id => !nuevos.includes(id));
    const agregar = nuevos.filter(id => !actuales.includes(id));
    for (const id of quitar) await this._puedeQuitar(sede, id);
    await db.transaccion(async (tx) => {
      for (const id of quitar) await catalogo.quitarDepartamento(tx, sedeId, id);
      for (const id of agregar) await catalogo.agregarDepartamento(tx, sedeId, id);
      if (quitar.length || agregar.length) {
        await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId, entidad: 'sede_departamento', entidadId: sedeId,
          accion: `Cambió los departamentos de la sede «${sede.nombre}»: ${agregar.length} activados, ${quitar.length} quitados.` });
      }
    });
    return catalogo.departamentosDeSede(sedeId);
  }

  // La misma matriz vista por departamento: en qué sedes se usa.
  async sedesDeDepartamento(usuario, departamentoId, datos) {
    await this._administra(usuario);
    const dep = await catalogo.obtener('departamentos', departamentoId);
    if (!dep) throw new ErrorDeNegocio('El departamento ya no existe.', 404);
    if (!dep.activo) throw new ErrorDeNegocio('Activa el departamento antes de asignarlo a sedes.', 409);
    const nuevas = lista(datos.sedes, 'Indica las sedes del departamento.');
    const sedes = await catalogo.listar('sedes');
    if (nuevas.some(id => !sedes.some(s => s.id === id && s.activo))) throw new ErrorDeNegocio('Una de las sedes ya no está activa.', 400);
    const relacion = await catalogo.sedeDepartamentos();
    const actuales = relacion.filter(r => r.departamento_id === departamentoId).map(r => r.sede_id);
    const quitar = actuales.filter(id => !nuevas.includes(id));
    const agregar = nuevas.filter(id => !actuales.includes(id));
    for (const sedeId of quitar) {
      const sede = sedes.find(s => s.id === sedeId);
      const otras = relacion.filter(r => r.sede_id === sedeId && r.departamento_id !== departamentoId);
      if (!otras.length) throw new ErrorDeNegocio(`La sede «${sede.nombre}» se quedaría sin departamentos.`, 409);
      await this._puedeQuitar(sede, departamentoId);
    }
    await db.transaccion(async (tx) => {
      for (const sedeId of quitar) await catalogo.quitarDepartamento(tx, sedeId, departamentoId);
      for (const sedeId of agregar) await catalogo.agregarDepartamento(tx, sedeId, departamentoId);
      if (quitar.length || agregar.length) {
        await movimientos.registrar(tx, { usuarioId: usuario.id, entidad: 'sede_departamento', entidadId: departamentoId,
          accion: `Cambió las sedes del departamento «${dep.nombre}»: ${agregar.length} activadas, ${quitar.length} quitadas.` });
      }
    });
    return (await catalogo.sedeDepartamentos()).filter(r => r.departamento_id === departamentoId).map(r => r.sede_id);
  }

  async _puedeQuitar(sede, departamentoId) {
    const personas = await catalogo.usuariosDelDepartamento(sede.id, departamentoId);
    if (personas.length) {
      throw new ErrorDeNegocio(`En «${sede.nombre}» hay usuarios activos de ese departamento (${personas.slice(0, 3).join(', ')}). Cámbialos primero.`, 409);
    }
    if (await catalogo.tareasDe('departamento_id', departamentoId, true)) {
      const [{ n }] = await db.query(
        "SELECT COUNT(*) AS n FROM pil_tareas WHERE sede_id = ? AND departamento_id = ? AND estado IN ('por_revisar','devuelta','asignada','en_ruta')",
        [sede.id, departamentoId], 'pilotos_config:tareas_depto_sede');
      if (n) throw new ErrorDeNegocio(`En «${sede.nombre}» hay tareas abiertas de ese departamento.`, 409);
    }
  }

  // Licencias que acepta un tipo de vehículo en un país; sin ninguna, el país solo exige licencia vigente.
  async licenciasDeTipo(usuario, tipoId, datos) {
    await this._administra(usuario);
    const tipo = await catalogo.obtener('tipos-vehiculo', tipoId);
    if (!tipo) throw new ErrorDeNegocio('El tipo de vehículo ya no existe.', 404);
    const pais = await this._paisValido(datos.pais);
    if (!Array.isArray(datos.tipos)) throw new ErrorDeNegocio('Indica las licencias que acepta.', 400);
    const tipos = [...new Set(datos.tipos.map(t => String(t || '').replace(/\s+/g, ' ').trim().toUpperCase()).filter(Boolean))];
    if (tipos.some(t => t.length > 20)) throw new ErrorDeNegocio('Un tipo de licencia es demasiado largo (hasta 20 caracteres).', 400);
    await db.transaccion(async (tx) => {
      await catalogo.reemplazarLicencias(tx, tipoId, pais, tipos);
      await movimientos.registrar(tx, { usuarioId: usuario.id, entidad: 'tipos-vehiculo', entidadId: tipoId,
        accion: `Definió las licencias de «${tipo.nombre}» en ${pais}: ${tipos.length ? tipos.join(', ') : 'sin licencia específica'}.` });
    });
    return tipos;
  }
}

module.exports = new ConfigService();
