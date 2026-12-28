// public/modules/tickets/js/views/avisosTelefono.js
// Ofrece activar los avisos del teléfono: a IT al entrar, a quien reporta al enviar su primer ticket. Se pregunta una sola vez.
import { state } from '../state.js';
import { h, icono, montar } from '../utils/dom.js';
import { abrirHoja } from '../components/modal.js';
import { boton } from './estados.js';

const AL_ACTIVAR = '/api/notificaciones/push/preferencias';
const SIN_AVISOS = ['inactivo', 'ios', 'bloqueado'];
const DESPUES = 'Puedes cambiarlo cuando quieras en Menú › Avisos en el teléfono.';

const enTelefono = () => window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;
const clave = () => `tickets:avisos:${state.user.id}`;
const yaPreguntado = () => { try { return localStorage.getItem(clave()) === '1'; } catch (e) { return false; } };
const recordar = () => { try { localStorage.setItem(clave(), '1'); } catch (e) { /* se volverá a preguntar */ } };

const estado = async () => (enTelefono() && window.pushDispositivo ? window.pushDispositivo.estado() : 'deshabilitado');

// Activa este teléfono y marca las casillas de Celular: sin eso no llegaría ningún aviso.
async function activar() {
  const resultado = await window.pushDispositivo.activar();
  if (resultado === 'activo') {
    await fetch(AL_ACTIVAR, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ modulo: 'tickets', todas: true, canal: 'movil', activo: true })
    }).then((r) => { if (!r.ok) throw new Error('Quedó activo, pero no se marcaron los avisos. Revísalos en el menú.'); });
  }
  return resultado;
}

const pasos = (lista) => h('ol', { class: 'tkt-pasos' }, lista.map(p => h('li', { text: p })));

function activado() {
  abrirHoja({
    titulo: 'Este teléfono ya recibe avisos', cancelar: 'Listo',
    contenido: h('p', { text: `Quedaron marcados los avisos de Tickets IT en «Celular». ${DESPUES}` }),
    acciones: [{ texto: 'Elegir qué avisos recibir', tipo: 'secundario', alHacerClic: async () => { setTimeout(() => window.notificacionesAjustes?.abrir('tickets'), 0); } }]
  });
}

function bloqueados() {
  abrirHoja({
    titulo: 'Los avisos están bloqueados', cancelar: 'Entendido',
    contenido: [pasos(['Toca el candado junto a la dirección.', 'En Notificaciones elige «Permitir».', 'Recarga la página.']), h('p', { class: 'tkt-tenue', text: 'En iPhone: Ajustes › Notificaciones › el portal.' })]
  });
}

function instalarPrimero() {
  abrirHoja({
    titulo: 'En iPhone, primero instala el portal', cancelar: 'Entendido',
    contenido: [pasos(['En Safari toca el botón Compartir.', 'Elige «Agregar a pantalla de inicio».', 'Abre el portal desde ese ícono y vuelve a Tickets IT.']), h('p', { class: 'tkt-tenue', text: 'Necesita iOS 16.4 o más reciente.' })]
  });
}

const trasActivar = (resultado) => {
  if (resultado === 'activo') setTimeout(activado, 0);
  else if (resultado === 'bloqueado') setTimeout(bloqueados, 0);
};

function pedir(situacion) {
  if (situacion === 'ios') return instalarPrimero();
  if (situacion === 'bloqueado') return bloqueados();
  return abrirHoja({
    titulo: 'Activa los avisos en este teléfono', cancelar: 'Ahora no',
    contenido: [
      h('p', { text: 'Así te enteras al instante de un ticket nuevo, uno urgente o uno que te quieren pasar, aunque tengas el portal cerrado.' }),
      h('p', { class: 'tkt-tenue', text: `El teléfono te preguntará: elige «Permitir». ${DESPUES}` })
    ],
    acciones: [{ texto: 'Activar avisos', alHacerClic: async () => { trasActivar(await activar()); } }]
  });
}

// Primera entrada de IT o de quien aprueba compras.
export async function ofrecerAlEntrar() {
  const situacion = await estado();
  if (!SIN_AVISOS.includes(situacion) || yaPreguntado() || document.querySelector('.modal-overlay')) return;
  recordar();
  pedir(situacion);
}

// La cinta de la bandeja mientras este teléfono no reciba avisos.
export async function cintaSinAvisos(zona) {
  const situacion = await estado();
  montar(zona, SIN_AVISOS.includes(situacion)
    ? h('div', { class: 'tkt-aviso tkt-aviso--atencion tkt-aviso--accion' }, icono('notifications-off-outline'), h('span', { text: 'Este teléfono no recibe avisos de tickets.' }), boton('Activar', () => pedir(situacion), false))
    : null);
}

// Quien reporta: una sola pregunta bajo la confirmación de envío.
export async function preguntaTrasReportar(zona) {
  const situacion = await estado();
  if (!['inactivo', 'ios'].includes(situacion) || yaPreguntado()) return;
  recordar();
  const cerrar = () => montar(zona, null);
  montar(zona, h('section', { class: 'tkt-card tkt-pregunta-avisos' },
    h('h2', { text: '¿Te avisamos cuando lo atiendan?' }),
    h('p', { text: 'Te llegará al teléfono cuando alguien tome tu ticket, programe una visita o lo resuelva.' }),
    h('div', { class: 'tkt-botones' },
      boton('Sí, avisarme', async () => {
        if (situacion === 'ios') { cerrar(); instalarPrimero(); return; }
        try { trasActivar(await activar()); cerrar(); } catch (error) { window.toast?.error('No se pudo activar', error.message); }
      }),
      boton('No, gracias', cerrar, false)),
    h('p', { class: 'tkt-tenue', text: `Se pregunta una sola vez. ${DESPUES}` })));
}
