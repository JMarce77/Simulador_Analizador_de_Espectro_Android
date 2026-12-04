(function (global) {
  'use strict';

  // Controles fisicos del panel que no son teclas de menu (manual 3.2 "Means of Input").
  // Las funciones de cada control viven en FSH4Menus; aqui solo se conectan los eventos.

  // Arranque simulado. El manual confirma que el equipo arranca ("boots", pag. 25),
  // pero no describe la pantalla ni la duracion: textos y tiempo son una aproximacion.
  const DURACION_ARRANQUE_MS = 3500;
  const PASOS_ARRANQUE = [
    { desde: 0, texto: 'Booting...' },
    { desde: 0.25, texto: 'Loading firmware...' },
    { desde: 0.6, texto: 'Initializing hardware...' },
    { desde: 0.85, texto: 'Starting Spectrum Analyzer...' }
  ];

  // Rueda: grados de giro por cada paso (muesca)
  const GRADOS_POR_PASO = 15;
  const NUM_HOYUELOS = 12;

  let arrancando = false;

  function menus() {
    return global.FSH4Menus || null;
  }

  function encendido() {
    return !global.FSH4Estado || global.FSH4Estado.obtener().encendido !== false;
  }

  function clic() {
    if (global.FSH4Audio && typeof global.FSH4Audio.clicTecla === 'function') {
      global.FSH4Audio.clicTecla();
    }
  }

  // ---------- Arranque ----------
  function arrancar() {
    const display = document.getElementById('fsh4-display');
    const barra = document.getElementById('boot-bar-fill');
    const estadoTxt = document.getElementById('boot-status');
    if (!display) return;

    arrancando = true;
    display.classList.add('booting');
    const inicio = performance.now();

    function paso(ahora) {
      const fraccion = Math.min(1, (ahora - inicio) / DURACION_ARRANQUE_MS);
      if (barra) barra.style.width = `${(fraccion * 100).toFixed(1)}%`;
      if (estadoTxt) {
        const actual = PASOS_ARRANQUE.filter((p) => p.desde <= fraccion).pop();
        if (actual && estadoTxt.textContent !== actual.texto) estadoTxt.textContent = actual.texto;
      }
      if (fraccion < 1) {
        requestAnimationFrame(paso);
      } else {
        arrancando = false;
        display.classList.remove('booting');
        if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
      }
    }
    requestAnimationFrame(paso);
  }

  // Mientras arranca no responde ninguna tecla (tampoco POWER)
  function bloquearTeclasDuranteArranque() {
    const panel = document.querySelector('.keypad-deck');
    if (!panel) return;
    panel.addEventListener('click', (ev) => {
      if (!arrancando) return;
      ev.stopPropagation();
      ev.preventDefault();
    }, true);
  }

  // Clic sonoro en cualquier tecla; con el equipo apagado solo suena POWER
  function iniciarSonidoTeclas() {
    const panel = document.querySelector('.keypad-deck');
    if (!panel) return;
    panel.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.hw-btn');
      if (!btn) return;
      if (encendido() || btn.id === 'btn-power') clic();
    });
  }

  // ---------- POWER ----------
  function iniciarPower() {
    const btnPower = document.getElementById('btn-power');
    if (!btnPower) return;
    btnPower.setAttribute('aria-pressed', 'true');
    btnPower.addEventListener('click', () => {
      const m = menus();
      if (!m) return;
      const estabaEncendido = encendido();
      m.alternarEncendido();
      if (!estabaEncendido) arrancar();
    });
  }

  // ---------- Teclado alfanumerico, unidades, BACK / CANCEL / ENTER (manual 3.2.1-3.2.2) ----------
  function conectar(id, accion) {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', accion);
  }

  function iniciarTeclado() {
    document.querySelectorAll('.numpad-matrix .btn-num').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = menus();
        if (m) m.escribir(btn.dataset.key);
      });
    });

    // Las teclas de unidad confirman el valor con esa unidad
    document.querySelectorAll('.numpad-matrix .btn-unit').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = menus();
        if (m) m.confirmar(btn.dataset.key);
      });
    });

    conectar('btn-enter', () => { const m = menus(); if (m) m.confirmar(); });
    conectar('btn-back', () => { const m = menus(); if (m) m.borrar(); });
    conectar('btn-cancel', () => { const m = menus(); if (m) m.cancelar(); });
  }

  // ---------- Cursores (manual 3.2.4) ----------
  function iniciarCursores() {
    conectar('btn-arrow-up', () => { const m = menus(); if (m) m.moverVertical(1); });
    conectar('btn-arrow-down', () => { const m = menus(); if (m) m.moverVertical(-1); });
    conectar('btn-arrow-left', () => { const m = menus(); if (m) m.moverDireccion(-1); });
    conectar('btn-arrow-right', () => { const m = menus(); if (m) m.moverDireccion(1); });
  }

  // ---------- Captura de pantalla (manual 3.6) ----------
  function iniciarCaptura() {
    conectar('btn-screenshot', () => { const m = menus(); if (m) m.capturarPantalla(); });
  }

  // ---------- Rueda giratoria (manual 3.2.3) ----------
  // Derecha = subir valor / bajar en menus; izquierda = al reves. Pulsar el centro = ENTER.
  function iniciarRueda() {
    const rueda = document.getElementById('rotary-wheel');
    if (!rueda) return;
    const centro = rueda.querySelector('.rotary-center-cap');

    // Hoyuelos de agarre: giran con la rueda y hacen visible el giro
    for (let i = 0; i < NUM_HOYUELOS; i++) {
      const ang = (i / NUM_HOYUELOS) * Math.PI * 2;
      const d = document.createElement('span');
      d.className = 'rotary-dimple';
      d.style.left = `calc(50% + ${(Math.cos(ang) * 29).toFixed(2)}px - 2.5px)`;
      d.style.top = `calc(50% + ${(Math.sin(ang) * 29).toFixed(2)}px - 2.5px)`;
      rueda.appendChild(d);
    }

    let angulo = 0;
    function girarVisual(grados) {
      angulo += grados;
      rueda.style.transform = `rotate(${angulo}deg)`;
    }

    function pasoRueda(dir) {
      if (arrancando) return;
      const m = menus();
      if (!m) return;
      if (encendido()) clic();
      m.ajustarPaso(dir);
    }

    // Arrastre circular con raton o dedo
    let arrastrando = false;
    let anguloPrevio = 0;
    let acumulado = 0;

    function anguloPuntero(ev) {
      const r = rueda.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      return Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI;
    }

    rueda.addEventListener('pointerdown', (ev) => {
      if (centro && ev.target.closest('.rotary-center-cap')) return;
      arrastrando = true;
      acumulado = 0;
      anguloPrevio = anguloPuntero(ev);
      rueda.classList.add('dragging');
      rueda.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });

    rueda.addEventListener('pointermove', (ev) => {
      if (!arrastrando) return;
      const ang = anguloPuntero(ev);
      let delta = ang - anguloPrevio;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      anguloPrevio = ang;
      girarVisual(delta);
      acumulado += delta;
      while (acumulado >= GRADOS_POR_PASO) { acumulado -= GRADOS_POR_PASO; pasoRueda(1); }
      while (acumulado <= -GRADOS_POR_PASO) { acumulado += GRADOS_POR_PASO; pasoRueda(-1); }
    });

    function soltar(ev) {
      if (!arrastrando) return;
      arrastrando = false;
      rueda.classList.remove('dragging');
      if (rueda.hasPointerCapture(ev.pointerId)) rueda.releasePointerCapture(ev.pointerId);
    }
    rueda.addEventListener('pointerup', soltar);
    rueda.addEventListener('pointercancel', soltar);

    // Rueda del raton sobre el mando: arriba = girar a la derecha
    rueda.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const dir = ev.deltaY < 0 ? 1 : -1;
      girarVisual(dir * GRADOS_POR_PASO);
      pasoRueda(dir);
    }, { passive: false });

    // Teclado cuando la rueda tiene el foco
    rueda.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        girarVisual(GRADOS_POR_PASO);
        pasoRueda(1);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        girarVisual(-GRADOS_POR_PASO);
        pasoRueda(-1);
      } else if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        const m = menus();
        if (m && !arrancando) { if (encendido()) clic(); m.confirmar(); }
      }
    });

    // Pulsar el centro de la rueda = ENTER (manual 3.2.3)
    if (centro) {
      centro.addEventListener('click', () => {
        const m = menus();
        if (!m || arrancando) return;
        if (encendido()) clic();
        m.confirmar();
      });
    }
  }

  function iniciarControles() {
    bloquearTeclasDuranteArranque();
    iniciarSonidoTeclas();
    iniciarPower();
    iniciarTeclado();
    iniciarCursores();
    iniciarCaptura();
    iniciarRueda();
  }

  global.FSH4Controles = {
    iniciar: iniciarControles,
    estaArrancando: () => arrancando
  };
})(window);
