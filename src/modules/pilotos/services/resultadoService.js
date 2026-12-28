// src/modules/pilotos/services/resultadoService.js
// Salida y regreso de la ruta, resultados de las tareas, reasignación de una no completada y hoja de ruta.
// En la primera etapa los pilotos no usan el portal: lo registra el encargado, y el departamento el resultado de sus tareas.
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional } = require('../../../core/utils/validar');
const tareas = require('../repositories/tareaRepository');
const personal = require('../repositories/personalRepository');
const movimientos = require('../repositories/movimientoRepository');
const catalogo = require('../repositories/catalogoRepository');
const alcance = require('./alcanceService');
const tareaService = require('./tareaService');
const { fechaValida, horaValida } = require('../fechas');
const { FUNCION, PILOTO } = require('../constantes');

const VENTANA_DESHACER = 15; // minutos para deshacer una salida o un regreso
const CONFLICTO = 'Otra persona cambió esta tarea. Recarga para ver lo último.';
const limpio = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

class ResultadoService {
  // `propio`: el piloto con acceso puede marcar su propia salida y regreso, solo el mismo día.
  async _gestor(usuario, pilotoId, propio = false) {
    const persona = await alcance.persona(usuario);
    const piloto = await personal.obtener(pilotoId);
    if (!piloto || !persona.sedes.includes(piloto.sede_id)) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    if (propio && persona.funcion === PILOTO) {
      if (persona.pilotoId !== pilotoId) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
      return piloto;
    }
    if (!(persona.administrador || (persona.funcion === FUNCION.ENCARGADO))) throw new ErrorDeNegocio('Esto lo hace el encargado de la sede o el administrador.', 403);
    return piloto;
  }

  // La salida pasa a «En ruta» las tareas asignadas de ese día.
  async salida(usuario, pilotoId, fecha) {
    const piloto = await this._gestor(usuario, pilotoId, true);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    if (dia !== await personal.hoy()) throw new ErrorDeNegocio('La salida se registra el mismo día de la ruta.', 409);
    if (await tareas.salidaAbierta(pilotoId, dia)) throw new ErrorDeNegocio('Este piloto ya tiene una salida abierta.', 409);
    await db.transaccion(async (tx) => {
      const lista = (await tareas.tareasDeRuta(tx, pilotoId, dia)).filter(t => t.estado === 'asignada');
      if (!lista.length) throw new ErrorDeNegocio('No hay tareas asignadas que salgan a ruta.', 409);
      await tareas.abrirSalida(tx, pilotoId, dia, usuario.id);
      for (const t of lista) {
        await tareas.cambiarEstadoMasivo(tx, t.id, 'en_ruta');
        await tareas.registrar(tx, t.id, usuario.id, `Salió a ruta con ${piloto.nombre}.`);
      }
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: piloto.sede_id, entidad: 'salidas', entidadId: pilotoId, accion: `Registró la salida de ${piloto.nombre} (${dia}).` });
    });
    return { pilotoId, fecha: dia };
  }

  // Lo que quedó sin resultado vuelve a «Asignada»: el encargado lo cierra o lo reasigna.
  async regreso(usuario, pilotoId, fecha) {
    const piloto = await this._gestor(usuario, pilotoId, true);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    if (dia !== await personal.hoy() && (await alcance.persona(usuario)).funcion === PILOTO) throw new ErrorDeNegocio('El regreso se registra el mismo día de la ruta.', 409);
    const salida = await tareas.salidaAbierta(pilotoId, dia);
    if (!salida) throw new ErrorDeNegocio('Este piloto no tiene una salida abierta.', 409);
    let pendientes = 0;
    await db.transaccion(async (tx) => {
      await tareas.cerrarSalida(tx, salida.id, usuario.id);
      for (const t of (await tareas.tareasDeRuta(tx, pilotoId, dia)).filter(x => x.estado === 'en_ruta')) {
        pendientes++;
        await tareas.cambiarEstadoMasivo(tx, t.id, 'asignada');
        await tareas.registrar(tx, t.id, usuario.id, 'El piloto regresó sin resultado; vuelve a Asignada.');
      }
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: piloto.sede_id, entidad: 'salidas', entidadId: pilotoId, accion: `Registró el regreso de ${piloto.nombre} (${dia}).` });
    });
    return { pilotoId, fecha: dia, pendientes };
  }

  // Deshacer la salida: las tareas «En ruta» vuelven a «Asignada». Solo la última salida, sin resultados y dentro de la ventana.
  async deshacerSalida(usuario, pilotoId, fecha) {
    const piloto = await this._gestor(usuario, pilotoId);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    const ultima = await tareas.ultimaSalida(pilotoId, dia);
    if (!ultima || !Number(ultima.abierta)) throw new ErrorDeNegocio('No hay una salida abierta para deshacer.', 409);
    if (Number(ultima.minutos) > VENTANA_DESHACER) throw new ErrorDeNegocio(`Solo se puede deshacer dentro de los primeros ${VENTANA_DESHACER} minutos.`, 409);
    await db.transaccion(async (tx) => {
      if (await tareas.conResultado(tx, pilotoId, dia)) throw new ErrorDeNegocio('Ya hay resultados registrados; no se puede deshacer la salida.', 409);
      for (const t of await tareas.enRutaDeRuta(tx, pilotoId, dia)) {
        await tareas.cambiarEstadoMasivo(tx, t.id, 'asignada');
        await tareas.registrar(tx, t.id, usuario.id, 'Se deshizo la salida; vuelve a Asignada.');
      }
      await tareas.borrarSalida(tx, ultima.id);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: piloto.sede_id, entidad: 'salidas', entidadId: pilotoId, accion: `Deshizo la salida de ${piloto.nombre} (${dia}).` });
    });
    return { pilotoId, fecha: dia };
  }

  // Deshacer el regreso: reabre la última salida y las tareas «Asignada» vuelven a «En ruta».
  async deshacerRegreso(usuario, pilotoId, fecha) {
    const piloto = await this._gestor(usuario, pilotoId);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    const ultima = await tareas.ultimaSalida(pilotoId, dia);
    if (!ultima || Number(ultima.abierta)) throw new ErrorDeNegocio('No hay un regreso para deshacer.', 409);
    if (Number(ultima.minutos) > VENTANA_DESHACER) throw new ErrorDeNegocio(`Solo se puede deshacer dentro de los primeros ${VENTANA_DESHACER} minutos.`, 409);
    await db.transaccion(async (tx) => {
      await tareas.reabrirSalida(tx, ultima.id);
      for (const t of await tareas.asignadasDeRuta(tx, pilotoId, dia)) {
        await tareas.cambiarEstadoMasivo(tx, t.id, 'en_ruta');
        await tareas.registrar(tx, t.id, usuario.id, 'Se deshizo el regreso; vuelve a En ruta.');
      }
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: piloto.sede_id, entidad: 'salidas', entidadId: pilotoId, accion: `Deshizo el regreso de ${piloto.nombre} (${dia}).` });
    });
    return { pilotoId, fecha: dia };
  }

  // Uno o varios resultados (regreso de ruta). Todo o nada.
  async resultados(usuario, lista) {
    if (!Array.isArray(lista) || !lista.length || lista.length > 50) throw new ErrorDeNegocio('Envía de 1 a 50 resultados.', 400);
    const persona = await alcance.persona(usuario);
    const hoy = await personal.hoy();
    const preparados = [];
    for (const r of lista) {
      const id = idObligatorio(r.id, 'Tarea');
      const t = await tareas.obtener(id);
      if (!t || !persona.sedes.includes(t.sede_id)) throw new ErrorDeNegocio('La tarea ya no existe.', 404);
      const permisos = tareaService._permisos(persona, t, hoy, usuario.id);
      const correccion = ['completada', 'no_completada'].includes(t.estado);
      if (!(correccion ? permisos.corregir : permisos.resultado)) throw new ErrorDeNegocio(`La tarea #${id} no admite resultado ahora.`, 403);
      if (!['completada', 'no_completada'].includes(r.estado)) throw new ErrorDeNegocio('El resultado es «completada» o «no completada».', 400);
      if (r.estado === 'completada' && t.reasignada) throw new ErrorDeNegocio(`La tarea #${id} ya fue reasignada: cancela la reasignación para corregirla.`, 409);
      let motivoId = null;
      if (r.estado === 'no_completada') {
        const m = await tareas.motivoActivo(idObligatorio(r.motivoId, 'Motivo'));
        if (!m) throw new ErrorDeNegocio('Elige el motivo por el que no se completó.', 400);
        motivoId = m.id;
      }
      const recibe = limpio(r.recibe); const nota = limpio(r.nota);
      if (recibe.length > 80 || nota.length > 400) throw new ErrorDeNegocio('Quién recibe admite 80 caracteres y la nota 400.', 400);
      let monto = null;
      if (r.monto !== undefined && r.monto !== null && r.monto !== '') {
        monto = Number(r.monto);
        if (!t.usa_monto || !Number.isFinite(monto) || monto < 0 || monto > 9999999999.99) throw new ErrorDeNegocio('El monto no es válido para esta tarea.', 400);
        monto = Math.round(monto * 100) / 100;
      }
      const version = r.version === undefined ? t.version : Number(r.version);
      if (version !== t.version) throw new ErrorDeNegocio(CONFLICTO, 409);
      preparados.push({ t, estado: r.estado, motivoId, recibe: recibe || null, nota: nota || null, monto, correccion });
    }
    await db.transaccion(async (tx) => {
      for (const p of preparados) {
        const ruta = p.t.piloto_id ? await tareas.ruta(p.t.piloto_id, p.t.fecha) : null;
        const cambios = { estado: p.estado, res_fecha: new Date(), res_usuario_id: usuario.id, res_recibe: p.recibe, res_monto: p.monto, res_motivo_id: p.motivoId, res_nota: p.nota };
        // El vehículo del momento queda en la tarea; una corrección conserva el que ya tenía.
        if (!p.correccion && ruta && ruta.vehiculo_id) cambios.vehiculo_id = ruta.vehiculo_id;
        if (!(await tareas.actualizar(tx, p.t.id, p.t.version, cambios))) throw new ErrorDeNegocio(CONFLICTO, 409);
        await tareas.registrar(tx, p.t.id, usuario.id, `${p.correccion ? 'Corrigió el resultado a' : 'Registró'} ${p.estado === 'completada' ? 'completada' : 'no completada'}.`);
      }
    });
    return { guardadas: preparados.length };
  }

  // Crea otro intento de una no completada; solo una reasignación vigente por tarea.
  async reasignar(usuario, id, datos) {
    const persona = await alcance.persona(usuario);
    const t = await tareas.obtener(id);
    if (!t || !persona.sedes.includes(t.sede_id)) throw new ErrorDeNegocio('La tarea ya no existe.', 404);
    if (!tareaService._permisos(persona, t, await personal.hoy(), usuario.id).reasignar) throw new ErrorDeNegocio('Esta tarea no se puede reasignar.', 403);
    const hoy = await personal.hoy();
    const fecha = fechaValida(datos.fecha, 'Elige la fecha.');
    if (fecha < hoy) throw new ErrorDeNegocio('La fecha es de hoy en adelante.', 400);
    const pilotoId = idOpcional(datos.pilotoId);
    if (pilotoId) {
      const p = await personal.obtener(pilotoId);
      if (!p || !p.activo || p.sede_id !== t.sede_id) throw new ErrorDeNegocio('Elige un piloto activo de la misma sede.', 400);
      if (p.externo && !(await personal.estaContratado(pilotoId, fecha))) throw new ErrorDeNegocio(`${p.nombre} no está contratado ese día.`, 409);
    }
    const instrucciones = limpio(datos.instrucciones ?? t.instrucciones) || null;
    if (instrucciones && instrucciones.length > 600) throw new ErrorDeNegocio('Las instrucciones admiten hasta 600 caracteres.', 400);
    const nuevaId = await db.transaccion(async (tx) => {
      const vigente = await tx.query("SELECT COUNT(*) AS n FROM pil_tareas WHERE tarea_origen_id = ? AND estado <> 'cancelada' FOR UPDATE", [id], 'pilotos_tareas:vigente');
      if (vigente[0].n) throw new ErrorDeNegocio('Esta tarea ya tiene una reasignación vigente.', 409);
      const orden = pilotoId ? await tareas.siguienteOrden(pilotoId, fecha) : 0;
      const nueva = await tareas.reasignar(tx, t, { fecha, horaLimite: horaValida(datos.horaLimite, 'La hora límite no es válida (HH:MM).'), urgente: datos.urgente ? 1 : 0, instrucciones, pilotoId, orden });
      await tareas.registrar(tx, id, usuario.id, `Reasignó la tarea: nueva solicitud #${nueva}.`);
      await tareas.registrar(tx, nueva, usuario.id, `Reasignación de la solicitud #${id} (intento ${t.intento + 1}).`);
      return nueva;
    });
    return { id: nuevaId };
  }

  async hoja(usuario, pilotoId, fecha) {
    const persona = await alcance.persona(usuario);
    const piloto = await personal.obtener(pilotoId);
    if (!piloto || !persona.sedes.includes(piloto.sede_id) || ![FUNCION.ENCARGADO, FUNCION.GERENTE].includes(persona.funcion) && !persona.administrador) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    const ruta = await tareas.ruta(pilotoId, dia);
    let vehiculo = null;
    if (ruta && ruta.vehiculo_id) {
      const filas = await db.query('SELECT nombre, placa FROM pil_vehiculos WHERE id = ?', [ruta.vehiculo_id], 'pilotos_tareas:hoja_vehiculo');
      vehiculo = filas[0] || null;
    }
    return { piloto: { id: piloto.id, nombre: piloto.nombre, telefono: piloto.telefono }, fecha: dia, recomendacion: ruta ? ruta.recomendacion : null, vehiculo, tareas: await tareas.hoja(pilotoId, dia) };
  }
}

module.exports = new ResultadoService();
