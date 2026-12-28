// src/modules/pilotos/services/personalService.js
// Pilotos de la sede y pilotos externos: ficha, licencias, vehículos propios y contrataciones por día.
// Una licencia vencida no impide nada: solo se marca (rojo) o se avisa (amarillo, 30 días o menos).
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional, validarTelefono } = require('../../../core/utils/validar');
const personal = require('../repositories/personalRepository');
const usuariosRepo = require('../repositories/usuarioRepository');
const catalogo = require('../repositories/catalogoRepository');
const movimientos = require('../repositories/movimientoRepository');
const alcance = require('./alcanceService');
const { fechaValida, sumar } = require('../fechas');

const AVISO_DIAS = 30;
const MAX_CONTRATACION = 31;
const si = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

// Mejor situación entre las licencias de la persona.
function situacionLicencia(licencias) {
  if (!licencias.length) return 'sin_licencia';
  const mejor = Math.max(...licencias.map(l => l.dias));
  if (mejor < 0) return 'vencida';
  return mejor <= AVISO_DIAS ? 'por_vencer' : 'vigente';
}

function licenciasLimpias(entrada) {
  if (entrada === undefined) return null;
  if (!Array.isArray(entrada) || entrada.length > 10) throw new ErrorDeNegocio('Registra hasta 10 licencias.', 400);
  const vistas = new Set();
  return entrada.map((l) => {
    const tipo = String(l && l.tipo || '').replace(/\s+/g, ' ').trim().toUpperCase();
    const numero = String(l && l.numero || '').replace(/\s+/g, ' ').trim();
    if (!tipo || tipo.length > 20) throw new ErrorDeNegocio('Cada licencia necesita su tipo (hasta 20 caracteres).', 400);
    if (!numero || numero.length > 30) throw new ErrorDeNegocio('Cada licencia necesita su número (hasta 30 caracteres).', 400);
    const vence = fechaValida(l && l.vence, 'Cada licencia necesita su fecha de vencimiento.');
    const clave = `${tipo}|${numero}`;
    if (vistas.has(clave)) throw new ErrorDeNegocio(`La licencia ${tipo} ${numero} está repetida.`, 400);
    vistas.add(clave);
    return { tipo, numero, vence };
  });
}

class PersonalService {
  async _persona(usuario) {
    const persona = await alcance.persona(usuario);
    alcance.exigirConsultaDePersonal(persona);
    return persona;
  }

  async _sedesActivas(sedeId, ids) {
    const activas = (await catalogo.listar('sedes', { soloActivos: true })).map(s => s.id);
    if (!activas.includes(sedeId) || (ids && !ids.includes(sedeId))) throw new ErrorDeNegocio('Elige una sede activa de las tuyas.', 400);
  }

  async _armar(filas) {
    const ids = filas.map(f => f.id);
    const [licencias, vehiculos, contratos, totales] = await Promise.all([
      personal.licenciasDe(ids), personal.vehiculosPropios(ids), personal.contrataciones(ids), personal.totalContratado(ids)
    ]);
    return filas.map(f => {
      const lic = licencias.filter(l => l.piloto_id === f.id).map(({ piloto_id, ...resto }) => resto);
      const dias = contratos.filter(c => c.piloto_id === f.id).map(c => c.fecha);
      return {
        ...f,
        licencias: lic,
        situacionLicencia: situacionLicencia(lic),
        vehiculos: vehiculos.filter(v => v.piloto_id === f.id).map(({ piloto_id, ...resto }) => resto),
        ...(f.externo ? { contratado: dias, diasContratados: (totales.find(t => t.piloto_id === f.id) || { dias: 0 }).dias } : {})
      };
    });
  }

  async listar(usuario, consulta, externo) {
    const persona = await this._persona(usuario);
    const pedida = idOpcional(consulta.sede);
    const sedes = alcance.recortar(persona, pedida ? [pedida] : null);
    return this._armar(await personal.listar({ sedes, externo }));
  }

  _ficha(datos, actual) {
    const mezcla = { ...(actual || {}), ...datos };
    const nombre = String(mezcla.nombre ?? '').replace(/\s+/g, ' ').trim();
    if (!nombre || nombre.length > 120) throw new ErrorDeNegocio('Escribe el nombre (hasta 120 caracteres).', 400);
    const telefono = String(mezcla.telefono ?? '').trim() || null;
    validarTelefono(telefono);
    return { nombre, telefono };
  }

  async crear(usuario, datos) {
    const persona = await this._persona(usuario);
    const sedeId = idObligatorio(datos.sedeId, 'Sede');
    alcance.exigirGestionDeSede(persona, sedeId);
    await this._sedesActivas(sedeId, persona.sedes);
    const ficha = this._ficha(datos, null);
    const licencias = licenciasLimpias(datos.licencias) || [];
    const id = await db.transaccion(async (tx) => {
      const nuevo = await personal.crear(tx, { sedeId, ...ficha, externo: false });
      await personal.reemplazarLicencias(tx, nuevo, licencias);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId, entidad: 'pilotos', entidadId: nuevo, accion: `Registró al piloto ${ficha.nombre}.` });
      return nuevo;
    });
    return { id };
  }

  async actualizar(usuario, id, datos) {
    const persona = await this._persona(usuario);
    const actual = await personal.obtener(id);
    if (!actual) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    alcance.exigirGestionDeSede(persona, actual.sede_id);
    const sedeId = datos.sedeId === undefined ? actual.sede_id : idObligatorio(datos.sedeId, 'Sede');
    const activo = datos.activo === undefined ? actual.activo : si(datos.activo);
    if (sedeId !== actual.sede_id) {
      alcance.exigirGestionDeSede(persona, sedeId);
      await this._sedesActivas(sedeId, persona.sedes);
    }
    // Con tareas abiertas no puede cambiar de sede ni desactivarse.
    if (actual.abiertas && (sedeId !== actual.sede_id || (actual.activo && !activo))) {
      throw new ErrorDeNegocio('El piloto tiene tareas abiertas: ciérralas o reasígnalas antes de cambiarlo de sede o desactivarlo.', 409);
    }
    const ficha = this._ficha(datos, actual);
    const licencias = licenciasLimpias(datos.licencias);
    await db.transaccion(async (tx) => {
      await personal.actualizar(tx, id, { sedeId, ...ficha, activo });
      if (licencias) await personal.reemplazarLicencias(tx, id, licencias);
      const verbo = actual.activo !== activo ? (activo ? 'Activó' : 'Desactivó') : 'Editó';
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId, entidad: 'pilotos', entidadId: id,
        accion: `${verbo} al ${actual.externo ? 'piloto externo' : 'piloto'} ${ficha.nombre}.` });
    });
    return { id };
  }

  // Habilita o quita el acceso al portal de un piloto interno, ligándolo a una cuenta. Solo el administrador.
  async acceso(usuario, id, datos) {
    const persona = await alcance.persona(usuario);
    if (!persona.administrador) throw new ErrorDeNegocio('El acceso de los pilotos lo habilita el administrador.', 403);
    const p = await personal.obtener(id);
    if (!p) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    if (p.externo) throw new ErrorDeNegocio('Los pilotos externos no tienen acceso al portal.', 409);
    const habilitar = si(datos.habilitado);
    let usuarioId = p.usuario_id;
    if (habilitar) {
      if (!p.activo) throw new ErrorDeNegocio('Ese piloto está desactivado.', 409);
      usuarioId = idOpcional(datos.usuarioId, 'Cuenta') || p.usuario_id;
      if (!usuarioId) throw new ErrorDeNegocio('Elige la cuenta del portal de este piloto.', 400);
      const cuenta = await usuariosRepo.cuenta(usuarioId);
      if (!cuenta || !cuenta.activo) throw new ErrorDeNegocio('Esa cuenta no existe o está desactivada.', 400);
      if (cuenta.administra) throw new ErrorDeNegocio('Esa persona administra el módulo; no entra como piloto.', 409);
      if (!cuenta.puede_entrar) throw new ErrorDeNegocio('El rol de esa cuenta no puede abrir el módulo. Usa una cuenta con el rol Piloto.', 409);
      if (await usuariosRepo.ficha(usuarioId)) throw new ErrorDeNegocio('Esa cuenta ya tiene una función en el módulo.', 409);
      const otro = await personal.deUsuario(usuarioId);
      if (otro && otro.id !== id) throw new ErrorDeNegocio(`Esa cuenta ya está ligada al piloto ${otro.nombre}.`, 409);
    } else if (!p.acceso_portal) {
      return { id, acceso: false };
    }
    await db.transaccion(async (tx) => {
      await personal.fijarAcceso(tx, id, { usuarioId, acceso: habilitar });
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: p.sede_id, entidad: 'pilotos', entidadId: id,
        accion: `${habilitar ? 'Habilitó' : 'Quitó'} el acceso al portal de ${p.nombre}.` });
    });
    return { id, acceso: Boolean(habilitar) };
  }

  // Contrata a un piloto externo, nuevo o ya registrado, de `desde` a `hasta` (1 a 31 días).
  async contratar(usuario, datos) {
    const persona = await this._persona(usuario);
    const hoy = await personal.hoy();
    const desde = fechaValida(datos.desde, 'Elige desde qué día.');
    const hasta = fechaValida(datos.hasta || datos.desde, 'Elige hasta qué día.');
    if (desde < hoy) throw new ErrorDeNegocio('La contratación empieza hoy o después.', 400);
    if (hasta < desde) throw new ErrorDeNegocio('La fecha final no puede ser antes de la inicial.', 400);
    const dias = Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;
    if (dias > MAX_CONTRATACION) throw new ErrorDeNegocio(`Cada contratación es de 1 a ${MAX_CONTRATACION} días.`, 400);
    const fechas = Array.from({ length: dias }, (_, i) => sumar(desde, i));

    let pilotoId = idOpcional(datos.pilotoId);
    let sedeId; let nombre;
    if (pilotoId) {
      const p = await personal.obtener(pilotoId);
      if (!p || !p.externo) throw new ErrorDeNegocio('Ese piloto externo no existe.', 404);
      if (!p.activo) throw new ErrorDeNegocio('Ese piloto externo está desactivado.', 409);
      sedeId = p.sede_id; nombre = p.nombre;
      alcance.exigirGestionDeSede(persona, sedeId);
    } else {
      sedeId = idObligatorio(datos.sedeId, 'Sede');
      alcance.exigirGestionDeSede(persona, sedeId);
      await this._sedesActivas(sedeId, persona.sedes);
      nombre = this._ficha(datos, null).nombre;
    }
    const ficha = pilotoId ? null : this._ficha(datos, null);
    const licencias = pilotoId ? null : (licenciasLimpias(datos.licencias) || []);
    pilotoId = await db.transaccion(async (tx) => {
      const id = pilotoId || await personal.crear(tx, { sedeId, ...ficha, externo: true });
      if (licencias) await personal.reemplazarLicencias(tx, id, licencias);
      for (const f of fechas) await personal.contratar(tx, id, f, usuario.id);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId, entidad: 'pilotos', entidadId: id,
        accion: `Contrató a ${nombre} ${dias === 1 ? `el ${desde}` : `del ${desde} al ${hasta}`}.` });
      return id;
    });
    return { id: pilotoId, dias };
  }

  async quitarContratacion(usuario, pilotoId, fecha) {
    const persona = await this._persona(usuario);
    const dia = fechaValida(fecha, 'Elige el día.');
    const p = await personal.obtener(pilotoId);
    if (!p || !p.externo) throw new ErrorDeNegocio('Ese piloto externo no existe.', 404);
    alcance.exigirGestionDeSede(persona, p.sede_id);
    if (dia < await personal.hoy()) throw new ErrorDeNegocio('Ese día ya pasó.', 409);
    if (!(await personal.estaContratado(pilotoId, dia))) throw new ErrorDeNegocio('Ese día no estaba contratado.', 404);
    if (await personal.tareasDelDia(pilotoId, dia)) throw new ErrorDeNegocio('Tiene tareas ese día: pásalas a otro piloto antes de quitar la contratación.', 409);
    await db.transaccion(async (tx) => {
      await personal.quitarContratacion(tx, pilotoId, dia);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: p.sede_id, entidad: 'pilotos', entidadId: pilotoId, accion: `Quitó la contratación de ${p.nombre} del ${dia}.` });
    });
    return { id: pilotoId };
  }
}

module.exports = new PersonalService();
