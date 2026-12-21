// src/modules/pilotos/services/rutaService.js
// Asignación del día: tablero por piloto, orden sugerido de la ruta, recomendación y vehículo del día.
// Una licencia que no corresponde al vehículo avisa pero no impide guardar.
const db = require('../../../config/database');
const { ErrorDeNegocio } = require('../../../core/utils/erroresHttp');
const { idObligatorio, idOpcional } = require('../../../core/utils/validar');
const tareas = require('../repositories/tareaRepository');
const personal = require('../repositories/personalRepository');
const vehiculos = require('../repositories/vehiculoRepository');
const catalogo = require('../repositories/catalogoRepository');
const movimientos = require('../repositories/movimientoRepository');
const alcance = require('./alcanceService');
const { fechaValida } = require('../fechas');
const { FUNCION, PILOTO } = require('../constantes');

const AVISO_DIAS = 30;

// Rojo: sin licencia, vencida o de otro tipo; amarillo: vence pronto; verde: en orden.
function avisoDeLicencia(licencias, aceptadas) {
  if (!licencias.length) return { nivel: 'rojo', mensaje: 'No tiene licencia registrada.' };
  const vigentes = licencias.filter(l => l.dias >= 0);
  if (!vigentes.length) return { nivel: 'rojo', mensaje: 'Su licencia está vencida.' };
  const sirven = aceptadas.length ? vigentes.filter(l => aceptadas.includes(l.tipo)) : vigentes;
  if (!sirven.length) return { nivel: 'rojo', mensaje: `Su licencia no corresponde a este vehículo. Se necesita: ${aceptadas.join(', ')}.` };
  const mejor = Math.max(...sirven.map(l => l.dias));
  if (mejor <= AVISO_DIAS) return { nivel: 'amarillo', mensaje: `Su licencia vence en ${mejor} ${mejor === 1 ? 'día' : 'días'}.` };
  return { nivel: 'verde', mensaje: 'Licencia en orden.' };
}

class RutaService {
  async _persona(usuario) {
    const persona = await alcance.persona(usuario);
    if (!persona.administrador && ![FUNCION.ENCARGADO, FUNCION.GERENTE].includes(persona.funcion)) throw new ErrorDeNegocio('No tienes acceso a la asignación.', 403);
    return persona;
  }

  _exigirGestion(persona, sedeId) {
    if (!(persona.administrador || (persona.funcion === FUNCION.ENCARGADO && persona.sedes.includes(sedeId)))) {
      throw new ErrorDeNegocio('Esto lo hace el encargado de la sede o el administrador.', 403);
    }
  }

  async _avisos(pilotoId, vehiculo, pais) {
    const [licencias, aceptadas] = await Promise.all([tareas.licenciasDe(pilotoId), tareas.aceptadasPor(vehiculo.tipo_vehiculo_id, pais)]);
    return avisoDeLicencia(licencias, aceptadas.map(a => a.tipo_licencia));
  }

  // «Mi ruta»: lo del piloto con acceso, de un día (hoy por defecto). Nunca lee un piloto que mande el navegador.
  async miRuta(usuario, consulta) {
    const persona = await alcance.persona(usuario);
    if (persona.funcion !== PILOTO) throw new ErrorDeNegocio('Esta pantalla es para pilotos con acceso.', 403);
    const hoy = await personal.hoy();
    const fecha = fechaValida(consulta.fecha || hoy, 'La fecha no es válida.');
    const piloto = await personal.obtener(persona.pilotoId);
    const sede = await catalogo.obtener('sedes', piloto.sede_id);
    const [lista, ruta, salidas] = await Promise.all([
      tareas.tareasDelDia(piloto.sede_id, fecha), tareas.ruta(piloto.id, fecha), tareas.salidasDelDia(piloto.sede_id, fecha)
    ]);
    const v = ruta && ruta.vehiculo_id ? await vehiculos.obtener(ruta.vehiculo_id) : null;
    return {
      piloto: { id: piloto.id, nombre: piloto.nombre, sede: sede.nombre }, fecha, hoy,
      recomendacion: ruta ? ruta.recomendacion : null,
      vehiculo: v ? { placa: v.placa, nombre: v.nombre, tipo: v.tipo, aviso: await this._avisos(piloto.id, v, sede.pais) } : null,
      salidas: salidas.filter(s => s.piloto_id === piloto.id),
      tareas: lista.filter(t => t.piloto_id === piloto.id)
    };
  }

  // Tablero de un día en una sede: cada piloto disponible con su ruta y tareas.
  async tablero(usuario, consulta) {
    const persona = await this._persona(usuario);
    const sedeId = idObligatorio(consulta.sede, 'Sede');
    if (!persona.sedes.includes(sedeId)) throw new ErrorDeNegocio('Esa sede no es de tu alcance.', 403);
    const fecha = fechaValida(consulta.fecha || await personal.hoy(), 'La fecha no es válida.');
    const sede = await catalogo.obtener('sedes', sedeId);
    const [pilotos, lista, rutas, cola, salidas] = await Promise.all([
      tareas.pilotosDelDia(sedeId, fecha), tareas.tareasDelDia(sedeId, fecha), tareas.rutas(sedeId, fecha),
      tareas.listar({ sedes: [sedeId], departamentoId: null, desde: null, hasta: null, estados: ['por_revisar'], pagina: 1 }),
      tareas.salidasDelDia(sedeId, fecha)
    ]);
    const salida = [];
    for (const p of pilotos) {
      const ruta = rutas.find(r => r.piloto_id === p.id) || {};
      const v = ruta.vehiculo_id ? await vehiculos.obtener(ruta.vehiculo_id) : null;
      salida.push({
        ...p, recomendacion: ruta.recomendacion || null,
        vehiculo: v ? { id: v.id, placa: v.placa, nombre: v.nombre, tipo: v.tipo, propio: Boolean(v.propietario_piloto_id), aviso: await this._avisos(p.id, v, sede.pais) } : null,
        salidas: salidas.filter(s => s.piloto_id === p.id),
        tareas: lista.filter(t => t.piloto_id === p.id)
      });
    }
    // Las por revisar de cualquier fecha de la sede: el encargado decide qué hacer con cada una.
    return { sedeId, fecha, pilotos: salida, porRevisar: cola.filas };
  }

  // Cambia el orden de las tareas abiertas de una ruta y guarda la recomendación del encargado.
  async ordenar(usuario, pilotoId, fecha, datos) {
    const persona = await this._persona(usuario);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    const piloto = await personal.obtener(pilotoId);
    if (!piloto) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    this._exigirGestion(persona, piloto.sede_id);
    const ids = Array.isArray(datos.ids) ? datos.ids.map(v => idObligatorio(v, 'Tarea')) : [];
    const actuales = (await tareas.abiertasDeRuta(pilotoId, dia)).map(a => a.id);
    if (ids.length !== actuales.length || new Set(ids).size !== ids.length || ids.some(i => !actuales.includes(i))) {
      throw new ErrorDeNegocio('La ruta cambió mientras la ordenabas. Recarga e inténtalo de nuevo.', 409);
    }
    const recomendacion = String(datos.recomendacion ?? '').replace(/\s+/g, ' ').trim();
    if (recomendacion.length > 300) throw new ErrorDeNegocio('La recomendación admite hasta 300 caracteres.', 400);
    const ruta = await tareas.ruta(pilotoId, dia);
    await db.transaccion(async (tx) => {
      for (let i = 0; i < ids.length; i++) await tareas.ponerOrden(tx, ids[i], i + 1);
      await tareas.guardarRuta(tx, pilotoId, dia, { vehiculoId: ruta ? ruta.vehiculo_id : null, recomendacion: recomendacion || null }, usuario.id);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: piloto.sede_id, entidad: 'rutas', entidadId: pilotoId, accion: `Ordenó la ruta de ${piloto.nombre} del ${dia}.` });
    });
    return { pilotoId, fecha: dia };
  }

  // Vehículos que se pueden dar a un piloto un día, con su estado y el aviso de licencia.
  async disponibles(usuario, consulta) {
    const persona = await this._persona(usuario);
    const pilotoId = idObligatorio(consulta.piloto, 'Piloto');
    const fecha = fechaValida(consulta.fecha, 'La fecha no es válida.');
    const piloto = await personal.obtener(pilotoId);
    if (!piloto || !persona.sedes.includes(piloto.sede_id)) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    const sede = await catalogo.obtener('sedes', piloto.sede_id);
    const todos = (await vehiculos.listar([piloto.sede_id])).filter(v => v.activo && (v.sede_id === piloto.sede_id || v.propietario_piloto_id === pilotoId));
    const salida = [];
    for (const v of todos) {
      salida.push({
        id: v.id, placa: v.placa, nombre: v.nombre, tipo: v.tipo, propio: Boolean(v.propietario_piloto_id), enTaller: Boolean(v.en_taller),
        enUso: v.propietario_piloto_id ? false : await tareas.vehiculoEnUso(v.id, fecha, pilotoId),
        aviso: await this._avisos(pilotoId, v, sede.pais)
      });
    }
    return salida;
  }

  async vehiculo(usuario, pilotoId, fecha, datos) {
    const persona = await this._persona(usuario);
    const dia = fechaValida(fecha, 'La fecha no es válida.');
    const piloto = await personal.obtener(pilotoId);
    if (!piloto) throw new ErrorDeNegocio('El piloto ya no existe.', 404);
    this._exigirGestion(persona, piloto.sede_id);
    const vehiculoId = idOpcional(datos.vehiculoId);
    let aviso = null;
    let placa = null;
    if (vehiculoId) {
      const v = await vehiculos.obtener(vehiculoId);
      const delPiloto = Boolean(v) && v.propietario_piloto_id === pilotoId;
      if (!v || !v.activo || !(delPiloto || v.sede_id === piloto.sede_id)) throw new ErrorDeNegocio('Elige un vehículo activo de la sede o propio del piloto.', 400);
      if (v.en_taller) throw new ErrorDeNegocio('Ese vehículo está en el taller.', 409);
      if (!delPiloto && await tareas.vehiculoEnUso(vehiculoId, dia, pilotoId)) throw new ErrorDeNegocio('Ese vehículo ya está en la ruta de otro piloto ese día.', 409);
      const sede = await catalogo.obtener('sedes', piloto.sede_id);
      aviso = await this._avisos(pilotoId, v, sede.pais);
      placa = v.placa;
    }
    const ruta = await tareas.ruta(pilotoId, dia);
    await db.transaccion(async (tx) => {
      await tareas.guardarRuta(tx, pilotoId, dia, { vehiculoId, recomendacion: ruta ? ruta.recomendacion : null }, usuario.id);
      await movimientos.registrar(tx, { usuarioId: usuario.id, sedeId: piloto.sede_id, entidad: 'rutas', entidadId: pilotoId,
        accion: vehiculoId ? `Definió el vehículo ${placa} para ${piloto.nombre} el ${dia}.` : `Quitó el vehículo de ${piloto.nombre} el ${dia}.` });
    });
    return { pilotoId, fecha: dia, vehiculoId, aviso };
  }
}

module.exports = new RutaService();
