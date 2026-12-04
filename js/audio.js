(function (global) {
  'use strict';

  let audioCtx = null;
  // Las pruebas automaticas pulsan teclas sin una persona delante: sin sonido
  let habilitado = !global.FSH4_PRUEBAS;
  let huboInteraccion = false;
  let ultimoPitidoMs = 0;

  function marcarInteraccion() {
    huboInteraccion = true;
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  if (global.document) {
    ['pointerdown', 'keydown', 'click'].forEach((ev) => {
      global.document.addEventListener(ev, marcarInteraccion, { capture: true, passive: true });
    });
  }

  function asegurarContexto() {
    if (!habilitado || !huboInteraccion) return null;
    const AudioContextClass = global.AudioContext || global.webkitAudioContext;
    if (!AudioContextClass) return null;

    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
      return null;
    }
    return audioCtx;
  }

  function reproducirClicTecla() {
    const ctx = asegurarContexto();
    if (!ctx) return;

    const ahora = ctx.currentTime;
    const osc = ctx.createOscillator();
    const ganancia = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, ahora);
    osc.frequency.exponentialRampToValueAtTime(240, ahora + 0.025);

    ganancia.gain.setValueAtTime(0.04, ahora);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.025);

    osc.connect(ganancia);
    ganancia.connect(ctx.destination);

    osc.start(ahora);
    osc.stop(ahora + 0.03);
  }

  // Pitido de violacion de limite (manual 5.2.8.2, Options > Audio Beep)
  function reproducirPitidoLimite() {
    const ctx = asegurarContexto();
    if (!ctx) return;
    const t = Date.now();
    if (t - ultimoPitidoMs < 250) return;
    ultimoPitidoMs = t;

    const ahora = ctx.currentTime;
    const osc = ctx.createOscillator();
    const ganancia = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1800, ahora);
    ganancia.gain.setValueAtTime(0.03, ahora);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.12);
    osc.connect(ganancia);
    ganancia.connect(ctx.destination);
    osc.start(ahora);
    osc.stop(ahora + 0.13);
  }

  function setHabilitado(valor) {
    habilitado = Boolean(valor);
  }

  function estaHabilitado() {
    return habilitado;
  }

  global.FSH4Audio = {
    // Contexto de audio listo para sonar (null sin interaccion previa o con el audio apagado)
    contexto: asegurarContexto,
    clicTecla: reproducirClicTecla,
    pitidoLimite: reproducirPitidoLimite,
    setHabilitado: setHabilitado,
    estaHabilitado: estaHabilitado
  };
})(window);
