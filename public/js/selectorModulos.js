// public/js/selectorModulos.js
// Selector de módulos en el teléfono: cuadrícula o lista, orden propio por arrastre y respuesta al tocar.
// En pantallas anchas no cambia nada: se muestra el orden del catálogo y las tarjetas de siempre.
(function () {
  const TELEFONO = window.matchMedia('(max-width: 599.98px)');
  const ESPERA_ARRASTRE_MS = 200;
  const TOLERANCIA_PX = 8;
  const MARGEN_DESPLAZAR_PX = 90;

  function iniciar({ contenedor, userId }) {
    const clave = `portal:selector:${userId}`;
    const tarjetas = () => [...contenedor.querySelectorAll('.module-card')];
    const originales = tarjetas().map(t => t.dataset.modulo);
    const botonOrganizar = document.getElementById('organizar-abrir');
    const botonesVista = [...document.querySelectorAll('[data-vista]')];
    let organizando = false;
    let arrastre = null;

    const leer = () => {
      try { return JSON.parse(localStorage.getItem(clave)) || {}; } catch { return {}; }
    };
    const guardar = (cambios) => {
      // Sin almacenamiento (modo privado) el cambio vale hasta recargar.
      try { localStorage.setItem(clave, JSON.stringify({ ...leer(), ...cambios })); } catch { /* sin memoria */ }
    };

    function aplicarOrden(orden) {
      // Un módulo que no está en lo guardado (nuevo) queda al final, en el orden del catálogo.
      const lugar = (id) => { const i = orden.indexOf(id); return i === -1 ? orden.length + originales.indexOf(id) : i; };
      tarjetas().sort((a, b) => lugar(a.dataset.modulo) - lugar(b.dataset.modulo)).forEach(t => contenedor.appendChild(t));
    }

    function aplicarVista(vista) {
      contenedor.classList.toggle('vista-lista', vista === 'lista');
      botonesVista.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === vista)));
    }

    const guardarOrden = () => guardar({ orden: tarjetas().map(t => t.dataset.modulo) });

    function organizar(activo) {
      soltar();
      organizando = activo;
      document.body.classList.toggle('is-organizando', activo);
      window.scrollTo({ top: 0 });
    }

    function sincronizar() {
      organizar(false);
      botonOrganizar.hidden = originales.length < 2;
      aplicarOrden(TELEFONO.matches ? (leer().orden || []) : originales);
    }

    function levantar() {
      const { tarjeta, x, y } = arrastre;
      const caja = tarjeta.getBoundingClientRect();
      const copia = tarjeta.cloneNode(true);
      // Deja de contar como tarjeta: quien guarda el orden solo mira las originales.
      copia.classList.replace('module-card', 'module-card--copia');
      copia.style.width = `${caja.width}px`;
      copia.style.height = `${caja.height}px`;
      contenedor.appendChild(copia);
      Object.assign(arrastre, { copia, dx: x - caja.left, dy: y - caja.top, activo: true });
      tarjeta.classList.add('is-hueco');
      mover(x, y);
      navigator.vibrate?.(15);
    }

    function mover(x, y) {
      const { copia, dx, dy, tarjeta } = arrastre;
      copia.style.transform = `translate(${x - dx}px, ${y - dy}px) scale(1.06)`;
      const destino = document.elementFromPoint(x, y)?.closest('.module-card');
      if (destino && destino !== tarjeta && contenedor.contains(destino)) {
        const lista = tarjetas();
        const antes = lista.indexOf(destino) < lista.indexOf(tarjeta);
        contenedor.insertBefore(tarjeta, antes ? destino : destino.nextSibling);
      }
      if (y > window.innerHeight - MARGEN_DESPLAZAR_PX) window.scrollBy(0, 8);
      else if (y < MARGEN_DESPLAZAR_PX) window.scrollBy(0, -8);
    }

    function soltar() {
      if (!arrastre) return;
      clearTimeout(arrastre.espera);
      if (arrastre.activo) {
        arrastre.copia.remove();
        arrastre.tarjeta.classList.remove('is-hueco');
        guardarOrden();
      }
      arrastre = null;
    }

    contenedor.addEventListener('pointerdown', (e) => {
      const tarjeta = e.target.closest('.module-card');
      if (!organizando || !tarjeta || arrastre || e.button !== 0) return;
      arrastre = { tarjeta, x: e.clientX, y: e.clientY, id: e.pointerId, activo: false };
      // Con el dedo se espera un instante para que deslizar la página no mueva nada.
      if (e.pointerType === 'mouse') levantar();
      else arrastre.espera = setTimeout(levantar, ESPERA_ARRASTRE_MS);
    });
    document.addEventListener('pointermove', (e) => {
      if (!arrastre || e.pointerId !== arrastre.id) return;
      if (arrastre.activo) mover(e.clientX, e.clientY);
      else if (Math.hypot(e.clientX - arrastre.x, e.clientY - arrastre.y) > TOLERANCIA_PX) soltar();
    });
    document.addEventListener('pointerup', soltar);
    document.addEventListener('pointercancel', soltar);
    // Solo mientras se arrastra se frena el desplazamiento del dedo.
    contenedor.addEventListener('touchmove', (e) => { if (arrastre?.activo) e.preventDefault(); }, { passive: false });
    contenedor.addEventListener('contextmenu', (e) => { if (organizando) e.preventDefault(); });

    contenedor.addEventListener('click', (e) => {
      const tarjeta = e.target.closest('.module-card');
      if (!tarjeta) return;
      if (organizando) { e.preventDefault(); return; }
      if (!TELEFONO.matches || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (contenedor.querySelector('.is-abriendo')) { e.preventDefault(); return; }
      tarjeta.classList.add('is-abriendo');
    });
    // Al volver con «Atrás» la página puede salir de la memoria con el giro puesto.
    window.addEventListener('pageshow', () => tarjetas().forEach(t => t.classList.remove('is-abriendo')));

    // Teclado: en modo organizar las flechas mueven la tarjeta enfocada.
    contenedor.addEventListener('keydown', (e) => {
      const tarjeta = e.target.closest('.module-card');
      const paso = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!organizando || !tarjeta || !paso) return;
      e.preventDefault();
      const lista = tarjetas();
      const vecina = lista[lista.indexOf(tarjeta) + paso];
      if (!vecina) return;
      contenedor.insertBefore(tarjeta, paso < 0 ? vecina : vecina.nextSibling);
      tarjeta.focus();
      guardarOrden();
    });

    botonesVista.forEach(b => b.addEventListener('click', () => { aplicarVista(b.dataset.vista); guardar({ vista: b.dataset.vista }); }));
    botonOrganizar.addEventListener('click', () => organizar(true));
    document.getElementById('organizar-listo').addEventListener('click', () => organizar(false));
    document.getElementById('organizar-original').addEventListener('click', () => {
      aplicarOrden(originales);
      guardar({ orden: [] });
    });
    TELEFONO.addEventListener('change', sincronizar);

    aplicarVista(leer().vista === 'lista' ? 'lista' : 'cuadricula');
    sincronizar();
  }

  window.selectorModulos = { iniciar };
}());
