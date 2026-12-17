// src/modules/tickets/services/flujoService.js
// Cambios de estado. Cada uno comprueba la regla (reglas.ACCIONES) y escribe solo si el ticket sigue como se vio.
const db = require('../../../config/database');
const calendarioService = require('../../../core/calendario/calendarioService');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional, validarTelefono } = require('../../../core/utils/validar');
const catalogo = require('../repositories/catalogoRepository');
const tickets = require('../repositories/ticketRepository');
const colaboracion = require('../repositories/colaboracionRepository');
const reporte = require('../repositories/reporteRepository');
const ticketService = require('./ticketService');
const alcance = require('./alcanceService');
const archivos = require('./archivoService');
const avisos = require('./avisosService');
const reglas = require('../reglas');
const parametros = require('../parametros');
const { PERMISO, ESTADO, EN_MANOS_DE_IT, PRIORIDADES, MODALIDADES, CALIFICACIONES, MINUTOS_PASE, MINUTOS_TRABAJO } = require('../constantes');

const { obligatorio, anydeskValido, noExiste, CLAVE } = ticketService;

const NO_PUEDES = 'No puedes hacer eso en este momento. Actualiza la pantalla: el ticket pudo cambiar.';
const SIN_CLAVE = 'No se pudo identificar el envío. Recarga la página e inténtalo de nuevo.';
const CAMBIO = 'El ticket cambió mientras lo veías. Actualiza la pantalla e inténtalo de nuevo.';

const opcional = (valor, max = 1000) => String(valor ?? '').trim().slice(0, max) || null;
const fecha = (valor) => (/^\d{4}-\d{2}-\d{2}$/.test(String(valor)) && !Number.isNaN(Date.parse(valor)) ? valor : null);
const duracion = (minutos) => (minutos < 60 ? `${minutos} minutos` : `${minutos / 60} ${minutos === 60 ? 'hora' : 'horas'}`);
const corta = (fechaHora) => `${fechaHora.slice(8, 10)}/${fechaHora.slice(5, 7)} ${fechaHora.slice(11, 16)}`;

class FlujoService {
  // Aplica un cambio: regla, escritura condicionada, historial y aviso. `preparar(ctx)` devuelve lo que cambia.
  async _aplicar(usuario, id, accion, preparar) {
    const { ticket, relacion, config, pase, apoyos } = await ticketService.cargar(usuario, id);
    if (!reglas.permite(accion, relacion, ticket.estado)) throw new ErrorDeNegocio(NO_PUEDES, 409);
    const cfg = await calendarioService.cargar();
    const plan = await preparar({ ticket, relacion, config, pase, apoyos, cfg, ahora: reglas.ahora() });
    await db.transaccion(async (tx) => {
      const hechas = await tickets.actualizarSi(tx, id, { estado: ticket.estado, tecnicoId: ticket.tecnico_id }, plan.campos || {});
      if (!hechas) throw new ErrorDeNegocio(CAMBIO, 409);
      if (plan.antes) await plan.antes(tx);
      await this._soltarColaboracion(tx, ticket, plan.campos || {});
      for (const evento of plan.eventos || []) await tickets.insertarEvento(tx, { ticketId: id, usuarioId: usuario.id, ...evento });
    });
    for (const aviso of [plan.aviso, ...(plan.avisos || [])].filter(Boolean)) {
      await avisos.cambio({
        ticketId: id, actorId: usuario.id, ...aviso,
        involucrados: [usuario.id, ticket.solicitante_id, ticket.tecnico_id, plan.campos && plan.campos.tecnico_id]
      });
    }
    // Quien suelta o traspasa un ticket puede dejar de verlo.
    try {
      return await ticketService.detalle(usuario, id);
    } catch (error) {
      if (error.status === 404) return { ticket: { id }, acciones: [] };
      throw error;
    }
  }

  // Plazos con otra prioridad, contados desde el alta y sin perder el tiempo que el reloj estuvo detenido.
  async _plazosCon(cfg, ticket, categoria, prioridad) {
    const { venceTomar, venceResolver } = reglas.plazos(cfg, ticket.creado_en, categoria, prioridad);
    const { vence, abiertaDesde } = reglas.conPausas(cfg, venceResolver, await reporte.pausas([ticket.id]));
    const minutosRestantes = ticket.estado === ESTADO.EN_ESPERA && abiertaDesde ? reglas.minutosAlDetener(cfg, abiertaDesde, vence) : null;
    return { venceTomar, venceResolver: vence, minutosRestantes };
  }

  // Si el ticket cambia de manos o deja de estar con IT, la solicitud pendiente ya no aplica.
  async _soltarColaboracion(tx, ticket, campos) {
    const cambiaTecnico = 'tecnico_id' in campos && campos.tecnico_id !== ticket.tecnico_id;
    const sale = campos.estado && !EN_MANOS_DE_IT.includes(campos.estado);
    const ahora = reglas.ahora();
    if (cambiaTecnico || sale) await colaboracion.anularPendientes(tx, ticket.id, ahora);
    // Quien pasa a responder deja de ser apoyo; un ticket que vuelve a la bandeja se queda sin apoyos.
    if (cambiaTecnico) await colaboracion.terminarApoyos(tx, ticket.id, ahora, campos.tecnico_id);
  }

  // Un compañero del equipo que hoy puede recibir trabajo.
  async _companero(idCrudo, ticket) {
    const id = idObligatorio(idCrudo, 'Compañero');
    const destino = (await catalogo.equipo()).find(t => t.id === id);
    if (!destino) throw new ErrorDeNegocio('Esa persona no está en el equipo IT.', 400);
    if (destino.id === ticket.tecnico_id) throw new ErrorDeNegocio('Esa persona ya responde por este ticket.', 400);
    if (Number(destino.ausente)) throw new ErrorDeNegocio(`${destino.nombre} está ausente. Elige a otra persona.`, 400);
    return destino;
  }

  pasar(usuario, id, datos) {
    return this._aplicar(usuario, id, 'pasar', async ({ ticket, cfg, ahora }) => {
      const destino = await this._companero(datos.tecnicoId, ticket);
      const motivo = obligatorio(datos.motivo, 500, 'Escribe por qué lo pasas.');
      const venceEn = reglas.sumarMinutos(cfg, ahora, MINUTOS_PASE);
      return {
        antes: async (tx) => {
          if (await colaboracion.hayPendiente(tx, ticket.id)) throw new ErrorDeNegocio(CAMBIO, 409);
          await colaboracion.insertarPase(tx, { ticketId: ticket.id, de: usuario.id, para: destino.id, motivo, venceEn });
        },
        eventos: [{ tipo: 'pase', texto: `Pidió pasar el ticket a ${destino.nombre}: ${motivo}`, interno: true }],
        aviso: { tipo: 'ticket_pase', destinatarios: [destino.id], mensaje: `${usuario.nombre} te quiere pasar ${ticket.correlativo}: «${ticket.asunto}».` }
      };
    });
  }

  aceptarPase(usuario, id) {
    return this._aplicar(usuario, id, 'aceptar_pase', async ({ ticket, pase, ahora }) => ({
      campos: { tecnico_id: usuario.id },
      antes: async (tx) => {
        if (!(await colaboracion.resolverPase(tx, pase.id, 'aceptado', ahora))) throw new ErrorDeNegocio(CAMBIO, 409);
        await tickets.pasarVisita(tx, ticket.id, usuario.id);
      },
      eventos: [{ tipo: 'asignacion', texto: `Aceptó el ticket que le pasó ${pase.de}.` }],
      aviso: { tipo: 'ticket_pase_respuesta', destinatarios: [pase.de_usuario_id], mensaje: `${usuario.nombre} aceptó ${ticket.correlativo}.` },
      avisos: [{ tipo: 'ticket_tomado', destinatarios: await this._seguidores(ticket), mensaje: `${usuario.nombre} ahora atiende tu ticket ${ticket.correlativo}.` }]
    }));
  }

  rechazarPase(usuario, id, datos) {
    return this._aplicar(usuario, id, 'rechazar_pase', async ({ ticket, pase, ahora }) => {
      const motivo = obligatorio(datos.motivo, 500, 'Escribe por qué no puedes recibirlo.');
      return {
        antes: async (tx) => {
          if (!(await colaboracion.resolverPase(tx, pase.id, 'rechazado', ahora, motivo))) throw new ErrorDeNegocio(CAMBIO, 409);
        },
        eventos: [{ tipo: 'pase', texto: `No puede recibir el ticket: ${motivo}`, interno: true }],
        aviso: { tipo: 'ticket_pase_respuesta', nivel: 'alerta', destinatarios: [pase.de_usuario_id], mensaje: `${usuario.nombre} no puede recibir ${ticket.correlativo}: ${motivo}` }
      };
    });
  }

  retirarPase(usuario, id) {
    return this._aplicar(usuario, id, 'retirar_pase', async ({ ticket, pase, ahora }) => ({
      antes: async (tx) => {
        if (!(await colaboracion.resolverPase(tx, pase.id, 'retirado', ahora))) throw new ErrorDeNegocio(CAMBIO, 409);
      },
      eventos: [{ tipo: 'pase', texto: `Retiró la solicitud enviada a ${pase.para}.`, interno: true }],
      aviso: { tipo: 'ticket_pase_respuesta', destinatarios: [pase.para_usuario_id], mensaje: `${usuario.nombre} retiró la solicitud de ${ticket.correlativo}.` }
    }));
  }

  sumarApoyo(usuario, id, datos) {
    return this._aplicar(usuario, id, 'sumar_apoyo', async ({ ticket }) => {
      const destino = await this._companero(datos.tecnicoId, ticket);
      const nota = opcional(datos.nota, 500);
      return {
        antes: async (tx) => {
          if (await colaboracion.estaApoyando(tx, ticket.id, destino.id)) throw new ErrorDeNegocio('Esa persona ya está apoyando.', 400);
          await colaboracion.insertarApoyo(tx, ticket.id, destino.id, usuario.id);
        },
        eventos: [{ tipo: 'apoyo', texto: `Sumó a ${destino.nombre} como apoyo.${nota ? ` ${nota}` : ''}`, interno: true }],
        aviso: { tipo: 'ticket_apoyo', destinatarios: [destino.id], mensaje: `Te sumaron como apoyo en ${ticket.correlativo}: «${ticket.asunto}».` }
      };
    });
  }

  salirApoyo(usuario, id, datos) {
    return this._aplicar(usuario, id, 'salir_apoyo', async ({ ticket, ahora }) => {
      const motivo = obligatorio(datos.motivo, 500, 'Escribe por qué sales del apoyo.');
      return {
        antes: tx => colaboracion.terminarApoyos(tx, ticket.id, ahora, usuario.id, motivo),
        eventos: [{ tipo: 'apoyo', texto: `Salió del apoyo: ${motivo}`, interno: true }],
        aviso: { tipo: 'ticket_apoyo', destinatarios: [ticket.tecnico_id], mensaje: `${usuario.nombre} salió del apoyo en ${ticket.correlativo}: ${motivo}` }
      };
    });
  }

  registrarTrabajo(usuario, id, datos) {
    return this._aplicar(usuario, id, 'registrar_trabajo', async ({ ticket }) => {
      const hecho = obligatorio(datos.texto, 1000, 'Escribe qué hiciste.');
      const minutos = Number(datos.minutos);
      if (!MINUTOS_TRABAJO.includes(minutos)) throw new ErrorDeNegocio('Elige cuánto tiempo le dedicaste.', 400);
      return {
        eventos: [{ tipo: 'trabajo', texto: `${hecho} · ${duracion(minutos)}`, datos: { minutos }, interno: true }],
        aviso: { tipo: 'ticket_apoyo', destinatarios: [ticket.tecnico_id], mensaje: `${usuario.nombre} registró trabajo en ${ticket.correlativo}.` }
      };
    });
  }

  // Quien reportó y quienes pulsaron «A mí también».
  async _seguidores(ticket) {
    return [ticket.solicitante_id, ...(await tickets.afectados(ticket.id))];
  }

  // Detiene el reloj (espera o resuelto) y lo vuelve a echar a andar.
  _reanudarCampos({ ticket, cfg, ahora }) {
    return { vence_resolver: reglas.reanudarPlazo(cfg, ahora, ticket.vence_resolver, ticket.minutos_restantes), minutos_restantes: null };
  }

  tomar(usuario, id) {
    return this._aplicar(usuario, id, 'tomar', async ({ ticket, ahora }) => ({
      campos: { estado: ESTADO.EN_ATENCION, tecnico_id: usuario.id, tomado_en: ticket.tomado_en || ahora },
      eventos: [{ tipo: 'toma', texto: 'Tomó el ticket.' }],
      aviso: { tipo: 'ticket_tomado', destinatarios: await this._seguidores(ticket), mensaje: `${usuario.nombre} tomó tu ticket ${ticket.correlativo}.` }
    }));
  }

  asignar(usuario, id, datos) {
    return this._aplicar(usuario, id, 'asignar', async ({ ticket, ahora }) => {
      const destino = await catalogo.tecnico(idObligatorio(datos.tecnicoId, 'Técnico'));
      if (!destino || !destino.activo) throw new ErrorDeNegocio('Esa persona no está en el equipo IT.', 400);
      if (destino.usuario_id === ticket.tecnico_id) throw new ErrorDeNegocio('Ya lo tiene esa persona.', 400);
      const nota = opcional(datos.nota);
      return {
        campos: {
          estado: ticket.estado === ESTADO.NUEVO ? ESTADO.EN_ATENCION : ticket.estado,
          tecnico_id: destino.usuario_id, tomado_en: ticket.tomado_en || ahora
        },
        antes: tx => tickets.pasarVisita(tx, ticket.id, destino.usuario_id),
        eventos: [{ tipo: 'asignacion', texto: `Asignó el ticket a ${destino.nombre}.` }, ...(nota ? [{ tipo: 'comentario', texto: nota, interno: true }] : [])],
        aviso: { tipo: 'ticket_asignado', destinatarios: [destino.usuario_id], mensaje: `Te asignaron ${ticket.correlativo}: «${ticket.asunto}».` }
      };
    });
  }

  devolver(usuario, id, datos) {
    return this._aplicar(usuario, id, 'devolver', async ({ ticket }) => {
      const motivo = obligatorio(datos.motivo, 500, 'Escribe por qué lo devuelves.');
      return {
        campos: { estado: ESTADO.NUEVO, tecnico_id: null },
        antes: tx => tickets.terminarVisita(tx, ticket.id, 'cancelada'),
        eventos: [{ tipo: 'devolucion', texto: 'Devolvió el ticket a la bandeja.' }, { tipo: 'comentario', texto: motivo, interno: true }],
        aviso: { tipo: 'ticket_devuelto', destinatarios: await avisos.equipoParaNuevo(ticket.prioridad), mensaje: `${ticket.correlativo} volvió a la bandeja: «${ticket.asunto}».` }
      };
    });
  }

  programarVisita(usuario, id, datos) {
    return this._aplicar(usuario, id, 'programar_visita', async ({ ticket, cfg, ahora }) => {
      if (ticket.atencion === 'remota') throw new ErrorDeNegocio('Esa sede se atiende de forma remota: no se programan visitas.', 400);
      const cuando = `${String(datos.fecha || '')} ${String(datos.hora || '')}:00`;
      const error = reglas.errorDeVisita(cfg, ahora, cuando);
      if (error) throw new ErrorDeNegocio(error, 400);
      const cambio = ticket.estado === ESTADO.VISITA;
      const mensaje = opcional(datos.mensaje, 500);
      return {
        campos: { estado: ESTADO.VISITA },
        antes: async (tx) => {
          await tickets.terminarVisita(tx, ticket.id, 'cancelada');
          await tickets.insertarVisita(tx, ticket.id, ticket.tecnico_id, cuando);
        },
        eventos: [
          { tipo: 'visita', texto: `${cambio ? 'Cambió la visita' : 'Programó la visita'} para el ${corta(cuando)}.` },
          ...(mensaje ? [{ tipo: 'comentario', texto: mensaje }] : [])
        ],
        aviso: { tipo: 'ticket_visita', destinatarios: await this._seguidores(ticket), mensaje: `Visita ${cambio ? 'cambiada' : 'programada'} para ${ticket.correlativo}: ${corta(cuando)}.` }
      };
    });
  }

  visitaNoHecha(usuario, id, datos) {
    return this._aplicar(usuario, id, 'visita_no_hecha', async ({ ticket }) => {
      const motivo = await catalogo.elemento(idObligatorio(datos.motivoId, 'Motivo'), 'motivo_sin_visita');
      if (!motivo) throw new ErrorDeNegocio('Elige un motivo.', 400);
      const detalle = opcional(datos.detalle, 500);
      return {
        campos: { estado: ESTADO.EN_ATENCION },
        antes: tx => tickets.terminarVisita(tx, ticket.id, 'no_hecha', motivo.id),
        eventos: [{ tipo: 'visita', texto: `No se pudo hacer la visita: ${motivo.texto}.${detalle ? ` ${detalle}` : ''}` }],
        aviso: { tipo: 'ticket_visita', destinatarios: await this._seguidores(ticket), mensaje: `No se pudo hacer la visita de ${ticket.correlativo}: ${motivo.texto}.` }
      };
    });
  }

  otraFecha(usuario, id, datos) {
    return this._aplicar(usuario, id, 'otra_fecha', async ({ ticket }) => ({
      campos: { estado: ESTADO.EN_ATENCION },
      antes: tx => tickets.terminarVisita(tx, ticket.id, 'cancelada'),
      eventos: [{ tipo: 'otra_fecha', texto: `Pidió otra fecha: ${obligatorio(datos.texto, 500, 'Escribe cuándo puedes.')}` }],
      aviso: { tipo: 'ticket_otra_fecha', destinatarios: [ticket.tecnico_id], mensaje: `${usuario.nombre} pide otra fecha para ${ticket.correlativo}.` }
    }));
  }

  ponerEnEspera(usuario, id, datos) {
    return this._aplicar(usuario, id, 'espera', async ({ ticket, cfg, ahora }) => {
      const motivo = await catalogo.elemento(idObligatorio(datos.motivoId, 'Motivo'), 'motivo_espera');
      if (!motivo) throw new ErrorDeNegocio('Elige qué se está esperando.', 400);
      const mensaje = obligatorio(datos.mensaje, 500, 'Escribe un mensaje para quien reportó.');
      return {
        campos: {
          estado: ESTADO.EN_ESPERA, espera_motivo_id: motivo.id, espera_revisar: fecha(datos.revisar),
          minutos_restantes: reglas.minutosAlDetener(cfg, ahora, ticket.vence_resolver)
        },
        antes: tx => tickets.concluirVisita(tx, ticket.id, ahora),
        eventos: [{ tipo: 'espera', texto: `En espera (${motivo.texto}): ${mensaje}` }],
        aviso: { tipo: 'ticket_espera', destinatarios: await this._seguidores(ticket), mensaje: `${ticket.correlativo} quedó en espera: ${mensaje}` }
      };
    });
  }

  reanudar(usuario, id) {
    return this._aplicar(usuario, id, 'reanudar', async (ctx) => ({
      campos: { estado: ESTADO.EN_ATENCION, espera_motivo_id: null, espera_revisar: null, ...this._reanudarCampos(ctx) },
      eventos: [{ tipo: 'reanudacion', texto: 'Reanudó la atención.' }],
      aviso: { tipo: 'ticket_reanudado', destinatarios: await this._seguidores(ctx.ticket), mensaje: `Se reanudó la atención de ${ctx.ticket.correlativo}.` }
    }));
  }

  responder(usuario, id, datos) {
    return this._aplicar(usuario, id, 'responder', async (ctx) => ({
      campos: { estado: ESTADO.EN_ATENCION, espera_motivo_id: null, espera_revisar: null, ...this._reanudarCampos(ctx) },
      eventos: [{ tipo: 'comentario', texto: obligatorio(datos.texto, 1000, 'Escribe tu respuesta.') }, { tipo: 'reanudacion', texto: 'Se reanudó con la respuesta.' }],
      aviso: { tipo: 'ticket_respuesta', destinatarios: [ctx.ticket.tecnico_id], mensaje: `${usuario.nombre} respondió en ${ctx.ticket.correlativo}.` }
    }));
  }

  async resolver(usuario, id, datos, files, { idempotencyKey } = {}) {
    if (!CLAVE.test(String(idempotencyKey || ''))) throw new ErrorDeNegocio(SIN_CLAVE, 400);
    const llave = `tkt-resolver:${usuario.id}:${id}:${idempotencyKey}`;
    // Antes de subir nada, que la persona pueda resolverlo.
    const { ticket: actual, relacion, config } = await ticketService.cargar(usuario, id);
    if (await tickets.resultadoDe(llave)) return ticketService.detalle(usuario, id);
    if (!reglas.permite('resolver', relacion, actual.estado)) throw new ErrorDeNegocio(NO_PUEDES, 409);
    if (!MODALIDADES.includes(datos.modalidad)) throw new ErrorDeNegocio('Indica cómo se atendió.', 400);
    const solucion = obligatorio(datos.solucion, 4000, 'Escribe qué se hizo.');
    const causaId = idOpcional(datos.causaId, 'Causa');
    if (causaId && !(await catalogo.elemento(causaId, 'causa'))) throw new ErrorDeNegocio('Esa causa ya no está disponible.', 400);
    archivos.validar(files, { max: config.fotos_por_envio });
    const subidos = await archivos.subir(files);
    try {
      return await this._aplicar(usuario, id, 'resolver', async ({ ticket, cfg, ahora }) => ({
        campos: {
          estado: ESTADO.RESUELTO, modalidad: datos.modalidad, solucion, causa_id: causaId, repuestos: opcional(datos.repuestos, 255),
          resuelto_en: ahora, minutos_restantes: reglas.minutosAlDetener(cfg, ahora, ticket.vence_resolver)
        },
        antes: async (tx) => {
          await tickets.concluirVisita(tx, ticket.id, ahora, datos.modalidad === 'presencial');
          const evento = await tickets.insertarEvento(tx, { ticketId: ticket.id, usuarioId: usuario.id, tipo: 'solucion', texto: `Resolvió: ${solucion}` });
          await tickets.insertarArchivos(tx, ticket.id, evento, 'solucion', subidos, usuario.id);
          await tickets.registrarOperacion(tx, llave, 'tickets.resolver', { ticketId: ticket.id });
        },
        aviso: { tipo: 'ticket_resuelto', destinatarios: await this._seguidores(ticket), mensaje: `${ticket.correlativo} quedó resuelto. Confirma que ya funciona.` }
      }));
    } catch (error) {
      await archivos.descartar(subidos);
      throw error;
    }
  }

  // En pantalla llega el dibujo de la firma; en papel, la foto o el PDF de la hoja firmada.
  async firmar(usuario, id, datos, files, { idempotencyKey } = {}) {
    if (!CLAVE.test(String(idempotencyKey || ''))) throw new ErrorDeNegocio(SIN_CLAVE, 400);
    const llave = `tkt-firmar:${usuario.id}:${id}:${idempotencyKey}`;
    const { ticket: actual, relacion } = await ticketService.cargar(usuario, id);
    if (await tickets.resultadoDe(llave)) return ticketService.detalle(usuario, id);
    if (!reglas.permite('firmar', relacion, actual.estado)) throw new ErrorDeNegocio(NO_PUEDES, 409);
    const enPapel = datos.medio === 'papel';
    const nombre = obligatorio(datos.nombre, 150, 'Escribe el nombre de quien firma.');
    const lista = archivos.validar(files, { max: 1, conPdf: enPapel });
    if (!lista.length) throw new ErrorDeNegocio(enPapel ? 'Agrega la foto de la hoja firmada.' : 'Falta la firma.', 400);
    if (!enPapel && lista[0].mimetype !== 'image/png') throw new ErrorDeNegocio('La firma no llegó bien. Vuelve a firmar.', 400);
    const subidos = await archivos.subir(lista);
    try {
      return await this._aplicar(usuario, id, 'firmar', async ({ ticket, ahora }) => ({
        campos: { estado: ESTADO.CERRADO, cerrado_en: ahora, firmado_en: ahora, firma_nombre: nombre, firma_url: enPapel ? null : subidos[0].url },
        antes: async (tx) => {
          const evento = await tickets.insertarEvento(tx, {
            ticketId: ticket.id, usuarioId: usuario.id, tipo: 'cierre',
            texto: enPapel ? `Subió la orden firmada en papel por ${nombre}.` : `${nombre} firmó de conformidad en pantalla.`
          });
          if (enPapel) await tickets.insertarArchivos(tx, ticket.id, evento, 'orden_firmada', subidos, usuario.id);
          await tickets.registrarOperacion(tx, llave, 'tickets.firmar', { ticketId: ticket.id });
        },
        aviso: { tipo: 'ticket_cerrado', destinatarios: [ticket.solicitante_id, ticket.tecnico_id], mensaje: `${ticket.correlativo} quedó cerrado con la firma de ${nombre}.` }
      }));
    } catch (error) {
      await archivos.descartar(subidos);
      throw error;
    }
  }

  confirmar(usuario, id, datos) {
    return this._aplicar(usuario, id, 'confirmar', async ({ ticket, ahora }) => {
      const calificacion = CALIFICACIONES.includes(datos.calificacion) ? datos.calificacion : null;
      const comentario = opcional(datos.comentario, 500);
      return {
        campos: { estado: ESTADO.CERRADO, cerrado_en: ahora, calificacion },
        eventos: [{ tipo: 'cierre', texto: `Confirmó la solución.${comentario ? ` ${comentario}` : ''}` }],
        aviso: { tipo: 'ticket_cerrado', destinatarios: [ticket.tecnico_id], mensaje: `${usuario.nombre} confirmó ${ticket.correlativo}.` }
      };
    });
  }

  sigueFallando(usuario, id, datos) {
    return this._volverAAbrir(usuario, id, 'sigue_fallando', datos, 'Sigue fallando');
  }

  reabrir(usuario, id, datos) {
    return this._volverAAbrir(usuario, id, 'reabrir', datos, 'Reabrió el ticket');
  }

  // Vuelve a su técnico; si ya no está en el equipo, a la bandeja.
  _volverAAbrir(usuario, id, accion, datos, prefijo) {
    return this._aplicar(usuario, id, accion, async (ctx) => {
      const { ticket } = ctx;
      const motivo = obligatorio(datos.texto, 500, 'Cuenta qué pasa ahora.');
      const tecnico = ticket.tecnico_id ? await catalogo.tecnico(ticket.tecnico_id) : null;
      const sigue = Boolean(tecnico && tecnico.activo);
      return {
        campos: {
          estado: sigue ? ESTADO.EN_ATENCION : ESTADO.NUEVO, tecnico_id: sigue ? ticket.tecnico_id : null,
          resuelto_en: null, cerrado_en: null, calificacion: null, firma_url: null, firma_nombre: null, firmado_en: null, reaperturas: ticket.reaperturas + 1, ...this._reanudarCampos(ctx)
        },
        eventos: [{ tipo: 'reapertura', texto: `${prefijo}: ${motivo}` }],
        aviso: {
          tipo: 'ticket_reabierto', nivel: 'alerta', destinatarios: sigue ? [ticket.tecnico_id] : await avisos.equipoParaNuevo(ticket.prioridad),
          mensaje: `${ticket.correlativo} sigue fallando: «${ticket.asunto}».`
        }
      };
    });
  }

  anular(usuario, id, datos) {
    return this._aplicar(usuario, id, 'anular', async ({ ticket }) => {
      const motivo = obligatorio(datos.motivo, 500, 'Escribe el motivo.');
      return {
        campos: { estado: ESTADO.ANULADO },
        antes: tx => tickets.terminarVisita(tx, ticket.id, 'cancelada'),
        eventos: [{ tipo: 'anulacion', texto: `Anuló el ticket: ${motivo}` }],
        aviso: { tipo: 'ticket_anulado', destinatarios: [ticket.solicitante_id, ticket.tecnico_id], mensaje: `${ticket.correlativo} fue anulado: ${motivo}` }
      };
    });
  }

  duplicado(usuario, id, datos) {
    return this._aplicar(usuario, id, 'duplicado', async ({ ticket }) => {
      const principal = await tickets.porCorrelativo(String(datos.correlativo || '').trim().toUpperCase());
      if (!principal || principal.id === ticket.id || principal.estado === ESTADO.ANULADO) throw new ErrorDeNegocio('Elige un ticket principal válido.', 400);
      return {
        campos: { estado: ESTADO.ANULADO, duplicado_de: principal.id },
        antes: async (tx) => {
          await tickets.terminarVisita(tx, ticket.id, 'cancelada');
          if (ticket.solicitante_id) await tickets.agregarAfectado(tx, principal.id, ticket.solicitante_id);
        },
        eventos: [{ tipo: 'duplicado', texto: `Es el mismo problema que ${principal.correlativo}.` }],
        aviso: { tipo: 'ticket_anulado', destinatarios: [ticket.solicitante_id], mensaje: `Tu ticket ${ticket.correlativo} se unió a ${principal.correlativo}.` }
      };
    });
  }

  prioridad(usuario, id, datos) {
    return this._aplicar(usuario, id, 'prioridad', async ({ ticket, cfg }) => {
      if (!PRIORIDADES.includes(datos.prioridad) || datos.prioridad === ticket.prioridad) throw new ErrorDeNegocio('Elige otra prioridad.', 400);
      const motivo = obligatorio(datos.motivo, 500, 'Escribe por qué cambia.');
      const prioridades = await catalogo.prioridades();
      const fila = prioridades.find(p => p.codigo === datos.prioridad);
      const antes = prioridades.find(p => p.codigo === ticket.prioridad);
      const categoria = await catalogo.categoria(ticket.categoria_id) || { tipo: ticket.tipo };
      const { venceTomar, venceResolver, minutosRestantes } = await this._plazosCon(cfg, ticket, categoria, fila);
      return {
        campos: {
          prioridad: fila.codigo, vence_tomar: venceTomar, vence_resolver: venceResolver,
          minutos_restantes: minutosRestantes
        },
        eventos: [{ tipo: 'prioridad', texto: `Cambió la prioridad${antes ? ` de ${antes.nombre}` : ''} a ${fila.nombre}: ${motivo}` }],
        aviso: {
          tipo: 'ticket_comentario', destinatarios: [ticket.solicitante_id],
          mensaje: `${ticket.correlativo} ahora es de prioridad ${fila.nombre.toLowerCase()}: ${motivo}`
        }
      };
    });
  }

  aprobar(usuario, id, datos) {
    return this._aplicar(usuario, id, 'aprobar', async ({ ticket }) => {
      const comentario = opcional(datos.comentario, 500);
      return {
        campos: { estado: ESTADO.NUEVO },
        eventos: [{ tipo: 'aprobacion', texto: `Aprobó la compra.${comentario ? ` ${comentario}` : ''}` }],
        aviso: {
          tipo: 'ticket_aprobado', destinatarios: [ticket.solicitante_id, ...(await avisos.equipoParaNuevo(null))],
          mensaje: `Compra aprobada ${ticket.correlativo}: «${ticket.asunto}».`
        }
      };
    });
  }

  rechazar(usuario, id, datos) {
    return this._aplicar(usuario, id, 'rechazar', async ({ ticket }) => {
      const motivo = obligatorio(datos.motivo, 500, 'Escribe por qué se rechaza.');
      return {
        campos: { estado: ESTADO.ANULADO },
        eventos: [{ tipo: 'rechazo', texto: `Rechazó la compra: ${motivo}` }],
        aviso: { tipo: 'ticket_rechazado', destinatarios: [ticket.solicitante_id], mensaje: `Compra rechazada ${ticket.correlativo}: ${motivo}` }
      };
    });
  }

  async comentar(usuario, id, datos, files, { idempotencyKey } = {}) {
    if (!CLAVE.test(String(idempotencyKey || ''))) throw new ErrorDeNegocio(SIN_CLAVE, 400);
    const llave = `tkt-comentar:${usuario.id}:${idempotencyKey}`;
    const { ticket, relacion, config } = await ticketService.cargar(usuario, id);
    if (await tickets.resultadoDe(llave)) return ticketService.detalle(usuario, id);
    if (!reglas.permite('comentar', relacion, ticket.estado)) throw new ErrorDeNegocio(NO_PUEDES, 409);
    const equipo = relacion.equipo || relacion.coordina;
    const interno = equipo && (datos.interno === true || datos.interno === 'true' || datos.interno === '1');
    const mensaje = opcional(datos.texto, 2000);
    if (!mensaje && !(files || []).length) throw new ErrorDeNegocio('Escribe un mensaje o agrega una foto.', 400);
    archivos.validar(files, { max: config.fotos_por_envio, conPdf: equipo });
    const subidos = await archivos.subir(files);
    try {
      await db.transaccion(async (tx) => {
        const evento = await tickets.insertarEvento(tx, { ticketId: id, usuarioId: usuario.id, tipo: 'comentario', texto: mensaje, interno });
        await tickets.insertarArchivos(tx, id, evento, 'seguimiento', subidos, usuario.id);
        await tickets.registrarOperacion(tx, llave, 'tickets.comentar', { ticketId: id });
      });
    } catch (error) {
      await archivos.descartar(subidos);
      if (error && error.code === 'ER_DUP_ENTRY') return ticketService.detalle(usuario, id);
      throw error;
    }
    // Una nota interna solo avisa al técnico; el resto, también a quien reportó.
    const avisarSolicitante = usuario.id === ticket.solicitante_id || (await parametros.valores()).aviso_respuestas;
    const destinatarios = interno ? [ticket.tecnico_id] : [ticket.tecnico_id, avisarSolicitante ? ticket.solicitante_id : null];
    await avisos.cambio({
      ticketId: id, actorId: usuario.id, tipo: 'ticket_comentario', destinatarios, involucrados: [usuario.id],
      mensaje: `${usuario.nombre} escribió en ${ticket.correlativo}.`
    });
    return ticketService.detalle(usuario, id);
  }

  // «A mí también»: se suma a una falla abierta en lugar de reportarla otra vez.
  async aMiTambien(usuario, id) {
    if (!alcance.tiene(usuario, PERMISO.REPORTAR)) throw new ErrorDeNegocio('No tienes permiso para reportar.', 403);
    const ticket = await tickets.obtener(id);
    if (!ticket || !(await tickets.admiteAfectados(id))) throw noExiste();
    if (ticket.solicitante_id !== usuario.id && !(await tickets.esAfectado(id, usuario.id))) {
      // La segunda persona sube un nivel, salvo que IT ya haya corregido la prioridad.
      const cfg = await calendarioService.cargar();
      const subir = !ticket.varios_afectados && ticket.prioridad === ticket.prioridad_inicial && ticket.prioridad !== 'urgente';
      const nueva = subir ? (await catalogo.prioridades()).find(p => p.codigo === reglas.subirNivel(ticket.prioridad)) : null;
      const nuevos = nueva ? await this._plazosCon(cfg, ticket, { tipo: 'falla' }, nueva) : null;
      await db.transaccion(async (tx) => {
        await tickets.agregarAfectado(tx, id, usuario.id);
        const campos = { varios_afectados: 1 };
        if (nuevos) {
          Object.assign(campos, { prioridad: nueva.codigo, vence_tomar: nuevos.venceTomar, vence_resolver: nuevos.venceResolver });
          if (ticket.estado === ESTADO.EN_ESPERA) campos.minutos_restantes = nuevos.minutosRestantes;
        }
        await tickets.actualizarSi(tx, id, { estado: ticket.estado, tecnicoId: ticket.tecnico_id }, campos);
        await tickets.insertarEvento(tx, { ticketId: id, usuarioId: usuario.id, tipo: 'afectado', texto: 'Indicó que también le pasa.' });
      });
      await avisos.cambio({
        ticketId: id, actorId: usuario.id, tipo: 'ticket_comentario', involucrados: [usuario.id],
        destinatarios: ticket.tecnico_id ? [ticket.tecnico_id] : await avisos.equipoParaNuevo(nueva ? nueva.codigo : ticket.prioridad),
        nivel: nueva && nueva.codigo === 'urgente' ? 'alerta' : 'info', mensaje: `${ticket.correlativo} afecta a más personas${nueva ? ` y subió a ${nueva.nombre.toUpperCase()}` : ''}.`
      });
    }
    return ticketService.detalle(usuario, id);
  }

  async contacto(usuario, id, datos) {
    const { ticket, relacion } = await ticketService.cargar(usuario, id);
    if (!relacion.solicitante && !relacion.equipo) throw new ErrorDeNegocio(NO_PUEDES, 403);
    if ([ESTADO.CERRADO, ESTADO.ANULADO].includes(ticket.estado)) throw new ErrorDeNegocio(NO_PUEDES, 409);
    const telefono = obligatorio(datos.telefono, 30, 'Escribe un teléfono.');
    validarTelefono(telefono);
    const campos = { telefono, anydesk: anydeskValido(datos.anydesk), ubicacion: opcional(datos.ubicacion, 160) };
    await db.transaccion(async (tx) => {
      await tickets.actualizarSi(tx, id, { estado: ticket.estado, tecnicoId: ticket.tecnico_id }, campos);
      if (relacion.solicitante) {
        await catalogo.guardarPerfil(tx, usuario.id, { sedeId: ticket.sede_id, areaId: ticket.area_id, ...campos });
      }
    });
    return ticketService.detalle(usuario, id);
  }
}

module.exports = new FlujoService();
