/* Bus virtual RF: un generador externo (RIGOL DG5508 en otra página del mismo origen) envía sus
 * portadoras por el BroadcastChannel 'rf_lab_bus' y llegan a la entrada RF IN del FSH4.
 *
 * Las portadoras entran en el motor de señal como emisores CW (senal.js las suma a las del
 * generador de escenarios SG-8, como si hubiera un combinador delante del FSH4), así que se ven
 * en todos los modos y medidas, con el filtro RBW, el ruido, la atenuación y el preamplificador.
 *
 * Mensaje esperado: { source: 'RIGOL_DG5508_PRO', connected: bool, signals: [{ freqHz, powerDbm }] }
 * Si pasan más de 500 ms sin mensajes, el generador se da por desconectado.
 *
 * BroadcastChannel solo comunica páginas del mismo origen abiertas en el mismo navegador. */
(function (global) {
  'use strict';

  const CANAL = 'rf_lab_bus';
  const FUENTE = 'RIGOL_DG5508_PRO';
  const NOMBRE = 'RIGOL DG5508';
  const CADUCIDAD_MS = 500;
  const MAX_PORTADORAS = 64;

  // Estado del enlace (también como window.externalRfInput, el nombre del código original)
  const entrada = {
    connected: false,
    lastUpdate: 0,
    cableLossDb: 0.5,   // atenuación del latiguillo coaxial del generador (dB)
    signals: []
  };
  let reloj = () => Date.now();
  let firma = '';

  // Portadoras válidas del mensaje: frecuencia positiva y potencia finita
  function limpiar(senales) {
    if (!Array.isArray(senales)) return [];
    return senales
      .filter((s) => s && Number(s.freqHz) > 0 && Number.isFinite(Number(s.powerDbm)))
      .slice(0, MAX_PORTADORAS)
      .map((s) => ({ freqHz: Number(s.freqHz), powerDbm: Number(s.powerDbm) }));
  }

  function activo() {
    return entrada.connected && entrada.signals.length > 0 && reloj() - entrada.lastUpdate <= CADUCIDAD_MS;
  }

  // Avisa al motor (y redibuja) solo si cambia lo que llega a RF IN
  function revisar() {
    const ahora = activo() ? JSON.stringify([entrada.cableLossDb, entrada.signals]) : '';
    if (ahora !== firma) {
      firma = ahora;
      if (global.FSH4Senal && global.FSH4Senal.notificarCambio) global.FSH4Senal.notificarCambio();
      if (global.FSH4Grafica && global.FSH4Grafica.reiniciarTrazas) global.FSH4Grafica.reiniciarTrazas();
    }
    pintarIndicador();
  }

  function recibir(data) {
    if (!data || data.source !== FUENTE) return false;
    entrada.connected = !!data.connected;
    entrada.lastUpdate = reloj();
    entrada.signals = limpiar(data.signals);
    revisar();
    return true;
  }

  // Emisores CW para el motor de señal (lista vacía si el generador no emite)
  function emisores() {
    if (!activo()) return [];
    return entrada.signals.map((s, i) => ({
      nombre: `${NOMBRE} portadora ${i + 1}`,
      tipo: 'cw',
      origen: NOMBRE,
      fcHz: s.freqHz,
      anchoHz: 0,
      potenciaDbm: s.powerDbm - (Number(entrada.cableLossDb) || 0),
      externa: true
    }));
  }

  // ---------- Indicador en pantalla (solo cuando el generador ha dado señales de vida) ----------
  let indicador = null;
  function pintarIndicador() {
    if (typeof document === 'undefined' || !document.body) return;
    const vivo = reloj() - entrada.lastUpdate <= CADUCIDAD_MS;
    if (!indicador) {
      if (!vivo) return;
      indicador = document.createElement('div');
      indicador.id = 'fsh4-ext-gen-badge';
      indicador.className = 'rf-externo';
      indicador.setAttribute('role', 'status');
      document.body.appendChild(indicador);
    }
    indicador.hidden = !vivo;
    const emite = activo();
    indicador.classList.toggle('emite', emite);
    indicador.textContent = emite
      ? `RF IN: ${NOMBRE} (${entrada.signals.length} ${entrada.signals.length === 1 ? 'portadora' : 'portadoras'})`
      : `RF IN: ${NOMBRE} en standby (OFF)`;
  }

  // ---------- Canal ----------
  let canal = null;
  if (typeof global.BroadcastChannel === 'function') {
    try {
      canal = new global.BroadcastChannel(CANAL);
      canal.onmessage = (ev) => recibir(ev.data);
    } catch (e) {
      canal = null;   // origen opaco (file://) u otro impedimento: sin bus
    }
  }
  // Desconexión automática si dejan de llegar mensajes
  global.setInterval(() => { if (firma || indicador) revisar(); }, 250);

  global.externalRfInput = entrada;
  global.FSH4RfExterno = {
    recibir,
    emisores,
    activo,
    disponible: () => !!canal,
    estado: () => ({ conectado: entrada.connected, portadoras: entrada.signals.slice(), perdidaCableDb: entrada.cableLossDb, activo: activo() }),
    // Pruebas: reloj simulado
    usarReloj: (fn) => { reloj = typeof fn === 'function' ? fn : () => Date.now(); revisar(); }
  };
})(window);
