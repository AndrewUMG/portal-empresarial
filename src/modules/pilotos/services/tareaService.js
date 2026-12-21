// src/modules/pilotos/services/tareaService.js
// Solicitudes: crear, editar, devolver, cancelar, pasar a otra sede, asignar y quitar piloto.
// Quién puede qué sale de la función de la persona y de sus sedes; el servidor nunca confía en lo que mande el navegador.
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional } = require('../../../core/utils/validar');
const tareas = require('../repositories/tareaRepository');
const personal = require('../repositories/personalRepository');
const catalogo = require('../repositories/catalogoRepository');
const alcance = require('./alcanceService');
const { fechaValida, horaValida } = require('../fechas');
const { FUNCION, PILOTO } = require('../constantes');

const ABIERTAS = ['por_revisar', 'devuelta', 'asignada', 'en_ruta'];
const ESTADOS = ['por_revisar', 'devuelta', 'asignada', 'en_ruta', 'completada', 'no_completada', 'cancelada'];
const si = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);
const limpio = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const CONFLICTO = 'Otra persona cambió esta tarea. Recarga para ver lo último.';

function texto(valor, max, mensaje, obligatorio = false) {
  const t = limpio(valor);
  if (!t) { if (obligatorio) throw new ErrorDeNegocio(mensaje, 400); return null; }
  if (t.length > max) throw new ErrorDeNegocio(mensaje, 400);
  return t;
}

class TareaService {
  async _persona(usuario) {
    const persona = await alcance.persona(usuario);
    if (!persona.administrador && !persona.funcion) throw new ErrorDeNegocio('No tienes una función activa en el módulo.', 403);
    return persona;
  }

  _esEncargadoDe(persona, sedeId) {
    return persona.administrador || (persona.funcion === FUNCION.ENCARGADO && persona.sedes.includes(sedeId));
  }

  // Un departamento solo ve lo de su departamento; los demás, lo de sus sedes.
  _puedeVer(persona, t) {
    if (!persona.sedes.includes(t.sede_id)) return false;
    // El piloto con acceso solo ve lo asignado a él.
    if (persona.funcion === PILOTO) return t.piloto_id === persona.pilotoId;
    return persona.funcion !== FUNCION.DEPARTAMENTO || t.departamento_id === persona.departamentoId;
  }

  async _cargar(persona, id) {
    const t = await tareas.obtener(id);
    if (!t || !this._puedeVer(persona, t)) throw new ErrorDeNegocio('La tarea ya no existe.', 404);
    return t;
  }

  async listar(usuario, consulta) {
    const persona = await this._persona(usuario);
    const pedida = idOpcional(consulta.sede);
    const estados = String(consulta.estado || '').split(',').filter(e => e === 'abiertas' || ESTADOS.includes(e)).flatMap(e => (e === 'abiertas' ? ABIERTAS : [e]));
    const desde = consulta.desde ? fechaValida(consulta.desde, 'La fecha inicial no es válida.') : null;
    const hasta = consulta.hasta ? fechaValida(consulta.hasta, 'La fecha final no es válida.') : null;
    return tareas.listar({
      sedes: alcance.recortar(persona, pedida ? [pedida] : null),
      departamentoId: persona.funcion === FUNCION.DEPARTAMENTO ? persona.departamentoId : null,
      desde, hasta, estados, departamento: idOpcional(consulta.depto), piloto: persona.funcion === PILOTO ? persona.pilotoId : idOpcional(consulta.piloto),
      texto: limpio(consulta.q).slice(0, 60) || null, pagina: Math.max(1, parseInt(consulta.pagina, 10) || 1)
    });
  }

  async obtener(usuario, id) {
    const persona = await this._persona(usuario);
    const t = await this._cargar(persona, id);
    return { ...t, historial: await tareas.historial(id), permisos: this._permisos(persona, t, await personal.hoy(), usuario.id) };
  }

  // Lo que esta persona puede hacer con la tarea ahora; la pantalla solo muestra esos botones.
  _permisos(persona, t, hoy = '9999-12-31', usuarioId = null) {
    const encargado = this._esEncargadoDe(persona, t.sede_id);
    const propia = persona.funcion === FUNCION.DEPARTAMENTO && t.departamento_id === persona.departamentoId;
    const abierta = ABIERTAS.includes(t.estado);
    const propiaEditable = propia && ['por_revisar', 'devuelta'].includes(t.estado);
    const delPiloto = persona.funcion === PILOTO && t.piloto_id === persona.pilotoId;
    return {
      editar: (encargado && abierta) || propiaEditable,
      asignar: encargado && ['por_revisar', 'asignada', 'en_ruta'].includes(t.estado),
      devolver: encargado && t.estado === 'por_revisar',
      cancelar: (encargado && abierta) || propiaEditable,
      quitarPiloto: encargado && ['asignada', 'en_ruta'].includes(t.estado),
      pasarASede: encargado && ['por_revisar', 'devuelta'].includes(t.estado),
      // El resultado se registra desde el día de la tarea; el departamento solo en las suyas.
      resultado: (encargado || propia || delPiloto) && ['asignada', 'en_ruta'].includes(t.estado) && t.fecha <= hoy,
      corregir: (encargado || propia) && ['completada', 'no_completada'].includes(t.estado),
      reasignar: t.estado === 'no_completada' && !t.reasignada && (encargado || t.creado_por === usuarioId)
    };
  }

  // Piloto de la misma sede, activo y, si es externo, contratado ese día.
  async _pilotoDisponible(pilotoId, sedeId, fecha) {
    const p = await personal.obtener(pilotoId);
    if (!p || !p.activo || p.sede_id !== sedeId) throw new ErrorDeNegocio('Elige un piloto activo de la misma sede.', 400);
    if (p.externo && !(await personal.estaContratado(pilotoId, fecha))) throw new ErrorDeNegocio(`${p.nombre} no está contratado ese día.`, 409);
    return p;
  }

  _aEntrada(t) {
    return {
      tipoId: t.tipo_id, fecha: t.fecha, horaLimite: t.hora_limite, urgente: t.urgente, puntoId: t.punto_id, entregarEn: t.entregar_en, numeroOrden: t.numero_orden,
      origen: t.origen, lugar: t.lugar, direccion: t.direccion, zonaId: t.zona_id, contacto: t.contacto, telefono: t.telefono, instrucciones: t.instrucciones, monto: t.monto,
      pilotoSugeridoId: t.piloto_sugerido_id, motivoDevolucionId: t.motivo_devolucion_id, entregaOriginalId: t.entrega_original_id
    };
  }

  // Valida y normaliza los campos de una solicitud según el tipo de tarea.
  async _campos(datos, sede, actual) {
    const mezcla = { ...(actual ? this._aEntrada(actual) : {}), ...datos };
    const tipo = await catalogo.obtener('tipos', idObligatorio(mezcla.tipoId, 'Tipo de tarea'));
    if (!tipo || (!tipo.activo && (!actual || actual.tipo_id !== tipo.id))) throw new ErrorDeNegocio('Elige un tipo de tarea activo.', 400);
    const fecha = fechaValida(mezcla.fecha, 'Elige la fecha.');
    if (fecha < await personal.hoy() && (!actual || actual.fecha !== fecha)) throw new ErrorDeNegocio('La fecha es de hoy en adelante.', 400);
    const c = {
      tipo_id: tipo.id, sede_id: sede.id, fecha, hora_limite: horaValida(mezcla.horaLimite, 'La hora límite no es válida (HH:MM).'),
      urgente: si(mezcla.urgente), numero_orden: texto(mezcla.numeroOrden, 40, 'El número de orden admite hasta 40 caracteres.'),
      contacto: texto(mezcla.contacto, 80, 'El contacto admite hasta 80 caracteres.'), telefono: texto(mezcla.telefono, 30, 'El teléfono admite hasta 30 caracteres.'),
      instrucciones: texto(mezcla.instrucciones, 600, 'Las instrucciones admiten hasta 600 caracteres.'),
      punto_id: null, entregar_en: null, origen: null, monto: null, motivo_devolucion_id: null, entrega_original_id: null
    };
    if (tipo.usa_punto) {
      const punto = await catalogo.obtener('puntos-recoleccion', idObligatorio(mezcla.puntoId, 'Punto de recolección'));
      if (!punto || !punto.activo || punto.pais !== sede.pais) throw new ErrorDeNegocio('Elige un punto de recolección activo de este país.', 400);
      // Lo del punto se copia a la tarea: si el punto cambia después, el historial no se altera.
      Object.assign(c, { punto_id: punto.id, lugar: punto.nombre, zona_id: punto.zona_id, direccion: punto.direccion, entregar_en: texto(mezcla.entregarEn, 120, 'Indica dónde se entrega (hasta 120 caracteres).') || sede.nombre });
    } else {
      const zona = await catalogo.obtener('zonas', idObligatorio(mezcla.zonaId, 'Zona'));
      if (!zona || (!zona.activo && (!actual || actual.zona_id !== zona.id)) || zona.pais !== sede.pais) throw new ErrorDeNegocio('Elige una zona activa del país de la sede.', 400);
      Object.assign(c, {
        zona_id: zona.id,
        lugar: texto(mezcla.lugar, 120, 'Escribe el lugar o cliente (hasta 120 caracteres).', true),
        direccion: texto(mezcla.direccion, 200, 'Escribe la dirección (hasta 200 caracteres).', true)
      });
    }
    if (tipo.usa_origen) c.origen = texto(mezcla.origen, 120, 'Indica el origen (hasta 120 caracteres).', true);
    if (tipo.usa_monto && mezcla.monto !== undefined && mezcla.monto !== null && mezcla.monto !== '') {
      const m = Number(mezcla.monto);
      if (!Number.isFinite(m) || m < 0 || m > 9999999999.99) throw new ErrorDeNegocio('El monto no es válido.', 400);
      c.monto = Math.round(m * 100) / 100;
    }
    if (tipo.es_devolucion) {
      const motivo = await catalogo.obtener('motivos-devolucion', idObligatorio(mezcla.motivoDevolucionId, 'Motivo de la devolución'));
      if (!motivo || (!motivo.activo && (!actual || actual.motivo_devolucion_id !== motivo.id))) throw new ErrorDeNegocio('Elige un motivo de devolución activo.', 400);
      c.motivo_devolucion_id = motivo.id;
      const original = idOpcional(mezcla.entregaOriginalId);
      if (original) {
        const previa = await tareas.obtener(original);
        if (!previa || previa.sede_id !== sede.id || previa.estado !== 'completada') throw new ErrorDeNegocio('La entrega original debe estar completada y ser de esta sede.', 400);
        c.entrega_original_id = original;
      }
    }
    c.piloto_sugerido_id = null;
    const sugerido = idOpcional(mezcla.pilotoSugeridoId);
    if (sugerido) { await this._pilotoDisponible(sugerido, sede.id, fecha); c.piloto_sugerido_id = sugerido; }
    return c;
  }

  async crear(usuario, datos) {
    const persona = await this._persona(usuario);
    if (!persona.administrador && ![FUNCION.ENCARGADO, FUNCION.DEPARTAMENTO].includes(persona.funcion)) throw new ErrorDeNegocio('Quien supervisa no crea solicitudes.', 403);
    const sedeId = idObligatorio(datos.sedeId, 'Sede');
    const sede = await catalogo.obtener('sedes', sedeId);
    if (!sede || !sede.activo || !persona.sedes.includes(sedeId)) throw new ErrorDeNegocio('Elige una sede activa de las tuyas.', 400);
    // El departamento pide siempre por el suyo; el encargado, a nombre propio o de un departamento activo en la sede.
    const departamentoId = persona.funcion === FUNCION.DEPARTAMENTO ? persona.departamentoId : idOpcional(datos.departamentoId);
    if (departamentoId) {
      const dep = await catalogo.obtener('departamentos', departamentoId);
      if (!dep || !dep.activo || !(await catalogo.departamentosDeSede(sedeId)).includes(departamentoId)) throw new ErrorDeNegocio('Ese departamento no está activo en esta sede.', 400);
    } else if (persona.funcion === FUNCION.DEPARTAMENTO) throw new ErrorDeNegocio('Tu usuario no tiene departamento asignado.', 403);
    const campos = { ...(await this._campos(datos, sede, null)), departamento_id: departamentoId };
    const pilotoId = idOpcional(datos.pilotoId);
    if (pilotoId && !this._esEncargadoDe(persona, sedeId)) throw new ErrorDeNegocio('Solo el encargado asigna piloto al crear.', 403);
    if (pilotoId) await this._pilotoDisponible(pilotoId, sedeId, campos.fecha);
    const id = await db.transaccion(async (tx) => {
      const orden = pilotoId ? await tareas.siguienteOrden(pilotoId, campos.fecha) : 0;
      const nuevo = await tareas.crear(tx, campos, usuario.id, pilotoId ? 'asignada' : 'por_revisar', pilotoId, orden);
      await tareas.registrar(tx, nuevo, usuario.id, pilotoId ? 'Creó la solicitud y la asignó.' : 'Creó la solicitud.');
      return nuevo;
    });
    return { id };
  }

  _version(datos, t) {
    const v = Number(datos.version);
    if (!Number.isInteger(v) || v < 1) throw new ErrorDeNegocio('Falta la versión de la tarea; recarga la pantalla.', 400);
    if (v !== t.version) throw new ErrorDeNegocio(CONFLICTO, 409);
    return v;
  }

  async editar(usuario, id, datos) {
    const persona = await this._persona(usuario);
    const t = await this._cargar(persona, id);
    if (!this._permisos(persona, t).editar) throw new ErrorDeNegocio('Esta tarea ya no se puede editar.', 403);
    const sede = await catalogo.obtener('sedes', t.sede_id);
    const campos = await this._campos(datos, sede, t);
    const cambioDia = campos.fecha !== t.fecha;
    // Cambiar el día de una tarea asignada exige que el piloto esté disponible ese día.
    if (t.piloto_id && cambioDia) await this._pilotoDisponible(t.piloto_id, t.sede_id, campos.fecha);
    const cambios = { ...campos };
    // Una devuelta que se edita vuelve a revisión.
    if (t.estado === 'devuelta') cambios.estado = 'por_revisar';
    if (t.piloto_id && cambioDia) cambios.orden = await tareas.siguienteOrden(t.piloto_id, campos.fecha);
    const version = this._version(datos, t);
    await db.transaccion(async (tx) => {
      if (!(await tareas.actualizar(tx, id, version, cambios))) throw new ErrorDeNegocio(CONFLICTO, 409);
      await tareas.registrar(tx, id, usuario.id, t.estado === 'devuelta' ? 'Corrigió y volvió a enviar la solicitud.' : 'Editó la solicitud.');
    });
    return { id };
  }

  async _cambiarEstado(usuario, id, datos, { permiso, estado, limpiaPiloto = false, historial, motivoObligatorio = false }) {
    const persona = await this._persona(usuario);
    const t = await this._cargar(persona, id);
    if (!this._permisos(persona, t)[permiso]) throw new ErrorDeNegocio('No puedes hacer esto con la tarea en su estado actual.', 403);
    const motivo = texto(datos.motivo, 300, 'El motivo admite hasta 300 caracteres.', motivoObligatorio);
    const cambios = { estado, ...(limpiaPiloto ? { piloto_id: null, orden: 0 } : {}) };
    const version = this._version(datos, t);
    await db.transaccion(async (tx) => {
      if (!(await tareas.actualizar(tx, id, version, cambios))) throw new ErrorDeNegocio(CONFLICTO, 409);
      await tareas.registrar(tx, id, usuario.id, `${historial}${motivo ? `: ${motivo}` : '.'}`);
    });
    return { id };
  }

  devolver(usuario, id, datos) { return this._cambiarEstado(usuario, id, datos, { permiso: 'devolver', estado: 'devuelta', historial: 'Devolvió la solicitud al departamento', motivoObligatorio: true }); }
  cancelar(usuario, id, datos) { return this._cambiarEstado(usuario, id, datos, { permiso: 'cancelar', estado: 'cancelada', limpiaPiloto: true, historial: 'Canceló la solicitud', motivoObligatorio: true }); }
  quitarPiloto(usuario, id, datos) { return this._cambiarEstado(usuario, id, datos, { permiso: 'quitarPiloto', estado: 'por_revisar', limpiaPiloto: true, historial: 'Quitó al piloto; la solicitud vuelve a revisión' }); }

  // Asigna o reasigna a otro piloto (y, si hace falta, otro día). Entra al final de la ruta.
  async asignar(usuario, id, datos) {
    const persona = await this._persona(usuario);
    const t = await this._cargar(persona, id);
    if (!this._permisos(persona, t).asignar) throw new ErrorDeNegocio('Esta tarea ya no se puede asignar.', 403);
    const pilotoId = idObligatorio(datos.pilotoId, 'Piloto');
    const fecha = datos.fecha ? fechaValida(datos.fecha, 'La fecha no es válida.') : t.fecha;
    if (fecha !== t.fecha && fecha < await personal.hoy()) throw new ErrorDeNegocio('La fecha es de hoy en adelante.', 400);
    const piloto = await this._pilotoDisponible(pilotoId, t.sede_id, fecha);
    if (pilotoId === t.piloto_id && fecha === t.fecha) throw new ErrorDeNegocio('Esa tarea ya está con ese piloto ese día.', 409);
    const version = this._version(datos, t);
    await db.transaccion(async (tx) => {
      const orden = await tareas.siguienteOrden(pilotoId, fecha);
      if (!(await tareas.actualizar(tx, id, version, { piloto_id: pilotoId, fecha, orden, estado: 'asignada' }))) throw new ErrorDeNegocio(CONFLICTO, 409);
      await tareas.registrar(tx, id, usuario.id, `${t.piloto_id ? 'Reasignó' : 'Asignó'} la tarea a ${piloto.nombre} para el ${fecha}.`);
    });
    return { id };
  }

  // Pasa la tarea a otra sede del mismo país mientras no tenga piloto; desde ese momento la ve el encargado de la otra sede.
  async pasarASede(usuario, id, datos) {
    const persona = await this._persona(usuario);
    const t = await this._cargar(persona, id);
    if (!this._permisos(persona, t).pasarASede) throw new ErrorDeNegocio('Esta tarea ya no se puede pasar a otra sede.', 403);
    const destinoId = idObligatorio(datos.sedeId, 'Sede');
    const destino = await catalogo.obtener('sedes', destinoId);
    if (!destino || !destino.activo || destinoId === t.sede_id) throw new ErrorDeNegocio('Elige otra sede activa.', 400);
    if (destino.pais !== t.pais) throw new ErrorDeNegocio('Solo se puede pasar a una sede del mismo país.', 400);
    if (t.departamento_id && !(await catalogo.departamentosDeSede(destinoId)).includes(t.departamento_id)) throw new ErrorDeNegocio(`${t.departamento} no está activo en ${destino.nombre}.`, 409);
    const version = this._version(datos, t);
    await db.transaccion(async (tx) => {
      if (!(await tareas.actualizar(tx, id, version, { sede_id: destinoId, piloto_sugerido_id: null }))) throw new ErrorDeNegocio(CONFLICTO, 409);
      await tareas.registrar(tx, id, usuario.id, `Pasó la solicitud de ${t.sede} a ${destino.nombre}.`);
    });
    return { id };
  }
}

module.exports = new TareaService();
module.exports.ABIERTAS = ABIERTAS;

