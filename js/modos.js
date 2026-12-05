(function (global) {
  'use strict';

  // ===================================================================================
  // Modos de medida del R&S FSH4 (tecla MODE, manual cap. 13)
  //   SPECTRUM  Analizador de espectro (menus.js)
  //   NA        Analizador de redes (escalar / vectorial / voltimetro vectorial)
  //   DTF       Distance to Fault (cable y antena)
  //   PM        Medidor de potencia (interno)
  //   RX        Receptor (frecuencia fija / barrido de canales)
  //   IA        Analizador de interferencias (espectro, espectrograma, modo diferencia)
  //   MAPS      Mapas (triangulacion, geoetiquetado, interiores)
  //   DIGMOD    Analizador de modulacion digital (WCDMA, CDMA2000, EV-DO, LTE, NB-IoT, TD-LTE, TD-SCDMA, GSM)
  //
  // Todas las medidas se calculan con el modelo de señal de senal.js (FSH4Senal): emisores,
  // cable con reflexiones y DUT. Un generador de señales o de interferencias solo tiene que
  // registrar un escenario (FSH4Senal.registrarEscenario / seleccionarEscenario) y todos los
  // modos lo veran.
  // ===================================================================================

  const S = () => global.FSH4Senal;
  const E = () => global.FSH4Estado;
  const G = () => global.FSH4Grafica;
  const M = () => global.FSH4Menus;

  const FUENTE = '"Liberation Sans Narrow", "Arial Narrow", "Roboto Condensed", Arial, sans-serif';

  const NOMBRES = {
    SPECTRUM: 'Spectrum',
    NA: 'Network Analyzer',
    DTF: 'Distance-to-Fault',
    PM: 'Power Meter',
    RX: 'Receiver',
    IA: 'Interference Analyzer',
    MAPS: 'Maps',
    DIGMOD: 'Digital Modulation'
  };

  const MENU_RAIZ = {
    NA: 'NA_MEAS', DTF: 'DTF_MEAS', PM: 'PM_MEAS', RX: 'RX_MEAS', IA: 'IA_MEAS', MAPS: 'MAPS_MEAS', DIGMOD: 'DM_MEAS'
  };

  // Menu que abre cada tecla fisica en cada modo. Las teclas que faltan no tienen funcion en ese modo.
  const TECLAS = {
    NA: { MEASURE: 'NA_MEAS', FREQ: 'FREQ', SPAN: 'SPAN', AMPT: 'MOD_AMPT', BW: 'NA_BW', SWEEP: 'SWEEP', TRACE: 'TRACE', LINES: 'LINES', MARKER: 'MARKER', MKR: 'MKR' },
    DTF: { MEASURE: 'DTF_MEAS', FREQ: 'FREQ', SPAN: 'SPAN', AMPT: 'MOD_AMPT', SWEEP: 'SWEEP', TRACE: 'TRACE', LINES: 'LINES', MARKER: 'MARKER', MKR: 'MKR' },
    PM: { MEASURE: 'PM_MEAS', FREQ: 'PM_FREQ', AMPT: 'PM_AMPT', SWEEP: 'PM_SWEEP' },
    RX: { MEASURE: 'RX_MEAS', FREQ: 'RX_FREQ', SPAN: 'SPAN', AMPT: 'AMPT', BW: 'RX_BW', SWEEP: 'RX_SWEEP', TRACE: 'TRACE', LINES: 'LINES', MARKER: 'MARKER', MKR: 'MKR' },
    IA: { MEASURE: 'IA_MEAS', FREQ: 'FREQ', SPAN: 'SPAN', AMPT: 'AMPT', BW: 'BW', SWEEP: 'SWEEP', TRACE: 'TRACE', LINES: 'LINES', MARKER: 'MARKER', MKR: 'MKR' },
    MAPS: { MEASURE: 'MAPS_MEAS', FREQ: 'FREQ', SPAN: 'SPAN', AMPT: 'AMPT', BW: 'BW' },
    DIGMOD: { MEASURE: 'DM_MEAS', FREQ: 'FREQ', SPAN: 'SPAN', AMPT: 'AMPT' }
  };

  // ---------- Ajustes por modo ----------
  // Cada modo guarda sus propios ajustes de frecuencia, nivel, ancho de banda, trazas y marcadores:
  // al volver a un modo se recupera como se dejo.
  const CAMPOS_COMUNES = [
    'modoOperacion', 'estandarActivo', 'frecuenciaCentroGhz', 'spanMhz', 'anchoCanalMhz', 'referenciaDbm', 'refPosicion',
    'rangoVerticalDb', 'unidadEje', 'rbw', 'vbw', 'rbwAuto', 'vbwAuto', 'detector', 'detectorAuto', 'tiempoBarridoMs',
    'autoTiempoBarrido', 'modoBarrido', 'modoTraza', 'marcadores', 'marcadorActivoId', 'mostrarLimitesCanal', 'vistaFrecuencia',
    'freqOffsetMhz', 'limiteSupDbm', 'limiteInfDbm', 'displayLineActiva', 'displayLineDbm', 'trazaMemoria', 'mostrarMemoria',
    'traceMath', 'mostrarTrace2', 'ultimaTrazaCapturada', 'unidadPotencia', 'ndbActivo', 'funcNoiseId', 'funcCountId', 'funcDemod', 'busquedaLimitesOn',
    'preamp', 'attModo', 'atenuacionDb', 'atenuacionManual', 'spanCero'
  ];

  const BASE_COMUN = {
    marcadores: null, marcadorActivoId: null, modoTraza: 'Clear/Write', mostrarMemoria: false, trazaMemoria: null,
    traceMath: 'Off', mostrarTrace2: false, ultimaTrazaCapturada: null, limiteSupDbm: null, limiteInfDbm: null,
    displayLineActiva: false, freqOffsetMhz: 0, vistaFrecuencia: 'center', refPosicion: 10, unidadEje: 'dBm',
    estandarActivo: '', mostrarLimitesCanal: false, modoBarrido: 'Continuous', ndbActivo: false, funcNoiseId: null, funcDemod: '',
    funcCountId: null, busquedaLimitesOn: false, preamp: false, attModo: 'Auto Low Distortion', atenuacionManual: false,
    spanCero: false
  };

  const DEF_COMUNES = {
    SPECTRUM: { modoOperacion: 'Spectrum', frecuenciaCentroGhz: 2.1, spanMhz: 10, referenciaDbm: -20, rangoVerticalDb: 100, rbw: '30 kHz', vbw: '300 kHz', rbwAuto: true, vbwAuto: true, detector: 'Auto Peak', detectorAuto: true, autoTiempoBarrido: true, tiempoBarridoMs: 20 },
    NA: { modoOperacion: 'Network Analyzer', frecuenciaCentroGhz: 2.14, spanMhz: 200, referenciaDbm: 10, rangoVerticalDb: 100, rbw: '10 kHz', vbw: '10 kHz', rbwAuto: false, vbwAuto: false, detector: 'Sample', detectorAuto: false, autoTiempoBarrido: false, tiempoBarridoMs: 100 },
    DTF: { modoOperacion: 'Distance to Fault', frecuenciaCentroGhz: 2.1, spanMhz: 400, referenciaDbm: 0, rangoVerticalDb: 50, rbw: '10 kHz', vbw: '10 kHz', rbwAuto: false, vbwAuto: false, detector: 'Sample', detectorAuto: false, autoTiempoBarrido: false, tiempoBarridoMs: 100 },
    PM: { modoOperacion: 'Power Meter', frecuenciaCentroGhz: 2.1, anchoCanalMhz: 3.84, spanMhz: 10, referenciaDbm: 0, rangoVerticalDb: 100 },
    RX: { modoOperacion: 'Receiver', frecuenciaCentroGhz: 2.1, spanMhz: 40, referenciaDbm: -20, rangoVerticalDb: 100, rbw: '120 kHz', vbw: '1 MHz', rbwAuto: false, vbwAuto: false, detector: 'Max Peak', detectorAuto: false, autoTiempoBarrido: false, tiempoBarridoMs: 100 },
    IA: { modoOperacion: 'Interference Analyzer', frecuenciaCentroGhz: 2.1, spanMhz: 20, referenciaDbm: -10, rangoVerticalDb: 100, rbw: '100 kHz', vbw: '300 kHz', rbwAuto: false, vbwAuto: false, detector: 'Auto Peak', detectorAuto: true, autoTiempoBarrido: true, tiempoBarridoMs: 20 },
    MAPS: { modoOperacion: 'Maps', frecuenciaCentroGhz: 2.1, spanMhz: 10, referenciaDbm: -20, rangoVerticalDb: 100, rbw: '1 MHz', vbw: '1 MHz' },
    DIGMOD: { modoOperacion: 'Digital Modulation', frecuenciaCentroGhz: 2.1, spanMhz: 10, referenciaDbm: 0, rangoVerticalDb: 100, rbw: '30 kHz', vbw: '300 kHz', rbwAuto: false, vbwAuto: false, detector: 'RMS', detectorAuto: false, anchoCanalMhz: 3.84 }
  };

  const DEF_CFG = {
    SPECTRUM: {},
    NA: { medida: 'Vector', resultado: 'S21', formato: 'Magnitude', calibrado: false, calMetodo: '', calInicioHz: 0, calFinHz: 0, textosS: false, tgAttDb: 0, tgPotencia: 'High', medBw: '10 kHz', trazaSel: 1, vswrTop: 6, rhoTop: 1, gdTop: 100, elTop: 50, calKit: 'FSH-Z29', smithMkr: 'R + jX', zRefOhm: 50, offsetP1M: 0, offsetP2M: 0, zoomFactor: '2x', zoomX: 0, zoomY: 0, zoomOn: false },
    DTF: { submodo: 'DTF', formato: 'Magnitude', cable: 'LCF12-50J', longitudM: 40, calibrado: false, calGuardada: false, umbralDb: -30, usrFreqMhz: 1000, usrVel: 0.85, usrPerd: 10, vswrTop: 2, rhoTop: 0.5, tgAttDb: 0, tgPotencia: 'High' },
    PM: { unidad: 'dBm', refDbm: 0, offsetDb: 0, tiempoMs: 100, cero: false, rfAtt: 'Auto', freqModo: 'Frequency' },
    RX: { submodo: 'Fixed', rbw: '120 kHz', detector: 'Peak', tiempoMs: 100, inicioMhz: 2080, finMhz: 2120, pasoMhz: 1, isotropica: false },
    IA: { vista: 'Spectrogram' },
    MAPS: { medida: 'Geotagging', zoom: 14 },
    DIGMOD: { estandar: '3GPP WCDMA BTS', resultado: 'Result Summary', evmDb: false, errPpm: false, antena: 'SISO', potenciaRel: false }
  };

  const U = global.FSH4Util;   // formatos y conversiones comunes (js/utilidades.js)
  const clon = U.clonar;

  function ajustes(estado) {
    if (!estado.ajustesModos || typeof estado.ajustesModos !== 'object') estado.ajustesModos = {};
    Object.keys(DEF_CFG).forEach((m) => {
      if (!estado.ajustesModos[m]) estado.ajustesModos[m] = { cfg: clon(DEF_CFG[m]), comunes: null };
      // Campos nuevos que no tuviera un dataset antiguo
      Object.keys(DEF_CFG[m]).forEach((k) => {
        if (estado.ajustesModos[m].cfg[k] === undefined) estado.ajustesModos[m].cfg[k] = clon(DEF_CFG[m][k]);
      });
    });
    return estado.ajustesModos;
  }

  function cfgDe(estado, modo) {
    return ajustes(estado)[modo || estado.modo || 'SPECTRUM'].cfg;
  }

  function copiarComunes(estado) {
    const o = {};
    CAMPOS_COMUNES.forEach((k) => { if (estado[k] !== undefined) o[k] = clon(estado[k]); });
    return o;
  }

  function modoDe(estado) {
    return estado && estado.modo && NOMBRES[estado.modo] ? estado.modo : 'SPECTRUM';
  }

  function esModoPropio(estado) {
    return modoDe(estado) !== 'SPECTRUM';
  }

  // El espectrograma del IA tiene su propio historial (ver crearEspectrograma)

  function activar(modo, extraCfg) {
    if (!NOMBRES[modo]) modo = 'SPECTRUM';        // un modo desconocido (sesion antigua o danada)
    const est = E().obtener();
    const anterior = modoDe(est);
    const aj = ajustes(est);
    if (anterior !== modo) {
      aj[anterior].comunes = copiarComunes(est);
      const guardado = aj[modo].comunes;
      const nuevos = guardado ? clon(guardado) : Object.assign({}, BASE_COMUN, DEF_COMUNES[modo]);
      E().actualizar(Object.assign(nuevos, { modo: modo, subdesplegable: null, estadoBarridoTexto: '' }));
    }
    if (extraCfg) Object.assign(aj[modo].cfg, extraCfg);
    if (modo === 'DIGMOD') {
      const info = INFO_DM[aj.DIGMOD.cfg.estandar] || INFO_DM['3GPP WCDMA BTS'];
      E().actualizar({ estandarActivo: aj.DIGMOD.cfg.estandar, anchoCanalMhz: info.bwMhz });
    }
    espectrogramaIA.limpiar();
    if (G()) G().reiniciarTrazas();
    M().aplicarMenu(M().menuRaiz(E().obtener()));
  }

  // Encendido y PRESET: todos los modos vuelven a sus valores por defecto
  function reiniciar() {
    if (!E()) return;
    E().actualizar({ modo: 'SPECTRUM', ajustesModos: null });
    espectrogramaIA.limpiar();
  }

  function menuRaiz(estado) {
    return MENU_RAIZ[modoDe(estado)] || 'SPECTRUM';
  }

  function resolverTecla(tecla, estado) {
    const modo = modoDe(estado);
    if (modo === 'SPECTRUM' || ['MODE', 'SAVE_RECALL', 'USER', 'SETUP'].indexOf(tecla) >= 0) return tecla;
    if (modo === 'DTF' && tecla === 'AMPT' && cfgDe(estado, 'DTF').submodo === 'Spectrum') return 'AMPT';
    if (modo === 'DTF' && tecla === 'BW' && cfgDe(estado, 'DTF').submodo === 'Spectrum') return 'BW';
    const destino = (TECLAS[modo] || {})[tecla];
    if (destino) return destino;
    E().actualizar({ estadoBarridoTexto: 'Key not available in this mode' });
    return '';
  }

  // ---------- Utilidades ----------
  const acotar = U.acotar;
  function log10(x) { return Math.log(x) / Math.LN10; }
  function dbDeLin(x) { return 20 * log10(Math.max(x, 1e-9)); }
  const marca = U.marca;
  function gauss(rnd) {
    const u = Math.max(rnd(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  }
  function semilla() { return G() && typeof G().semillaActual === 'function' ? G().semillaActual() : 0; }
  function aleatorio(extra) { return S().crearAleatorio(((semilla() * 7919) ^ (extra || 0)) >>> 0); }

  const rangoHz = U.rangoFisicoHz;
  const fmtFreqHz = U.frecuenciaHz;

  function fmtVatios(mw) {
    const w = mw / 1000;
    const esc = [[1, 'W'], [1e-3, 'mW'], [1e-6, 'µW'], [1e-9, 'nW'], [1e-12, 'pW']];
    for (let i = 0; i < esc.length; i++) {
      if (w >= esc[i][0] || i === esc.length - 1) return { valor: (w / esc[i][0]).toFixed(w / esc[i][0] >= 100 ? 1 : 2), unidad: esc[i][1] };
    }
    return { valor: '0', unidad: 'W' };
  }

  // Conversion de las teclas de unidad (manual 3.2.2): ENTER toma la unidad mas pequeña (Hz, ns)
  const aMhz = U.teclaAMhz;
  const aDb = U.teclaConSigno;
  const aMs = U.teclaAMs;

  // Parametro numerico generico para la linea de entrada
  function parametro(def) {
    const dec = def.dec === undefined ? 1 : def.dec;
    const guardar = (estado, v) => def.escribir(estado, Number(acotar(v, def.min, def.max).toFixed(dec)));
    return {
      etiqueta: def.etiqueta,
      valor: (estado) => def.fmt(def.leer(estado), estado),
      confirmar: (raw, unidad, estado) => guardar(estado, def.conv ? def.conv(raw, unidad) : raw),
      paso: (dir, porCursor, estado) => {
        const p = porCursor && def.pasoCursor ? def.pasoCursor : def.paso;
        guardar(estado, def.leer(estado) + (dir > 0 ? p : -p));
      }
    };
  }

  function cfgParam(modo, campo, def) {
    return parametro(Object.assign({
      leer: (e) => Number(cfgDe(e, modo)[campo]),
      escribir: (e, v) => { cfgDe(e, modo)[campo] = v; }
    }, def));
  }

  // ===================================================================================
  // Dibujo comun
  // ===================================================================================
  function texto(ctx, t, x, y, opc) {
    const o = opc || {};
    ctx.fillStyle = o.color || '#e6edf7';
    ctx.font = `${o.peso || 600} ${o.tam || 8}px ${FUENTE}`;
    ctx.textAlign = o.alin || 'left';
    ctx.textBaseline = o.base || 'middle';
    ctx.fillText(t, x, y);
  }

  function marco(ctx, g) {
    ctx.strokeStyle = '#607594';
    ctx.lineWidth = 0.85;
    ctx.strokeRect(Math.round(g.padLeft) + 0.5, Math.round(g.padTop) + 0.5, Math.round(g.plotW), Math.round(g.plotH));
  }

  // Panel con reticula y una traza: valores entre sup y sup - rango
  // offsetEtiq: diferencia entre la unidad del eje y dBm (unidad, Ref Offset, transductor)
  function panelTraza(ctx, r, valores, sup, rango, color, dec, filas, offsetEtiq) {
    const nf = filas || 5;
    const off = Number(offsetEtiq) || 0;
    ctx.save();
    ctx.strokeStyle = '#3f5068';
    ctx.lineWidth = 0.6;
    for (let i = 1; i < 10; i++) {
      const x = Math.round(r.x + (r.w / 10) * i) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke();
    }
    for (let j = 0; j <= nf; j++) {
      const y = Math.round(r.y + (r.h / nf) * j) + 0.5;
      if (j > 0 && j < nf) { ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke(); }
      texto(ctx, (sup + off - (rango / nf) * j).toFixed(dec), r.x - 4, y, { alin: 'right', tam: 7.4, peso: 500 });
    }
    ctx.strokeStyle = '#607594';
    ctx.strokeRect(Math.round(r.x) + 0.5, Math.round(r.y) + 0.5, Math.round(r.w), Math.round(r.h));
    const pts = valores.map((v, i) => ({
      x: r.x + (i / (valores.length - 1)) * r.w,
      y: r.y + acotar((sup - v) / rango, 0.01, 0.99) * r.h
    }));
    G().dibujarLineaTraza(ctx, pts, color, 1.05, 1);
    ctx.restore();
  }

  function tabla(ctx, g, titulo, filas, opc) {
    const o = opc || {};
    const x0 = g.padLeft - 26;
    const ancho = g.plotW + 26;
    let y = g.padTop + 4;
    ctx.fillStyle = '#0b1a33';
    ctx.fillRect(x0, y, ancho, 13);
    texto(ctx, titulo, x0 + 5, y + 6.8, { tam: 8.6, peso: 700, color: '#f8fafc' });
    if (o.estado) texto(ctx, o.estado, x0 + ancho - 5, y + 6.8, { tam: 8.4, peso: 700, alin: 'right', color: o.colorEstado || '#4ade80' });
    y += 17;
    const alto = o.alto || 12.2;
    filas.forEach((f, i) => {
      if (i % 2 === 0) { ctx.fillStyle = 'rgba(30, 41, 59, 0.55)'; ctx.fillRect(x0, y - 1, ancho, alto); }
      texto(ctx, f[0], x0 + 6, y + alto / 2 - 0.5, { tam: 8, peso: 500, color: '#cbd5e1' });
      texto(ctx, f[1], x0 + ancho * 0.62, y + alto / 2 - 0.5, { tam: 8.4, peso: 700, alin: 'right', color: f[2] || '#fde047' });
      if (f[3]) texto(ctx, f[3], x0 + ancho * 0.64, y + alto / 2 - 0.5, { tam: 7.6, peso: 500, color: '#94a3b8' });
      y += alto;
    });
  }

  function aviso(ctx, g, lineas) {
    marco(ctx, g);
    lineas.forEach((l, i) => {
      texto(ctx, l, g.padLeft + g.plotW / 2, g.padTop + g.plotH / 2 - (lineas.length - 1) * 7 + i * 14,
        { alin: 'center', tam: i === 0 ? 10 : 8, peso: i === 0 ? 700 : 500, color: i === 0 ? '#fde047' : '#cbd5e1' });
    });
  }

  // ===================================================================================
  // Formatos de reflexion / transmision (NA y DTF)
  // ===================================================================================
  function valorFormato(formato, g) {
    const m = Math.max(1e-6, g);
    switch (formato) {
      case 'VSWR': { const r = Math.min(0.999, m); return Math.min(100, (1 + r) / (1 - r)); }
      case 'Reflection Coefficient': return Math.min(1, m);
      case 'Cable Loss': return dbDeLin(m) / 2;
      default: return dbDeLin(m);
    }
  }

  function ejeFormato(estado, formato, cfg) {
    const ref = Number(estado.referenciaDbm) || 0;
    const rango = Number(estado.rangoVerticalDb) || 100;
    const pos = Number.isFinite(Number(estado.refPosicion)) ? Number(estado.refPosicion) : 10;
    switch (formato) {
      case 'VSWR': return { superior: cfg.vswrTop, rango: cfg.vswrTop - 1, unidad: '', decimales: cfg.vswrTop <= 2 ? 2 : 1, refPos: 10 };
      case 'Reflection Coefficient': return { superior: cfg.rhoTop, rango: cfg.rhoTop, unidad: 'ρ', decimales: 2, refPos: 10 };
      case 'Phase': return { superior: 180, rango: 360, unidad: '°', decimales: 0, refPos: 5 };
      case 'Group Delay': return { superior: cfg.gdTop, rango: cfg.gdTop, unidad: 'ns', decimales: 0, refPos: 10 };
      case 'Electrical Length': return { superior: cfg.elTop, rango: cfg.elTop, unidad: 'm', decimales: 1, refPos: 10 };
      default: return { superior: ref + ((10 - pos) / 10) * rango, rango: rango, unidad: 'dB', decimales: 1, refPos: pos };
    }
  }

  // ===================================================================================
  // Analizador de redes (NA)
  // ===================================================================================
  const NOMBRES_RESULTADO = {
    S11: ['Reflection Port 1', 'S11'],
    S21: ['Transmission Fwd', 'S21'],
    S22: ['Reflection Port 2', 'S22'],
    S12: ['Transmission Rev', 'S12']
  };
  function nombreResultado(cfg) {
    const n = NOMBRES_RESULTADO[cfg.resultado] || NOMBRES_RESULTADO.S21;
    return cfg.textosS ? n[1] : n[0];
  }
  function esReflexion(cfg) { return cfg.resultado === 'S11' || cfg.resultado === 'S22'; }

  function calValida(cfg, r) {
    return cfg.calibrado && r.inicio >= cfg.calInicioHz - 1 && r.fin <= cfg.calFinHz + 1;
  }

  // Parametro S complejo medido, con errores sistematicos si no hay calibracion y ruido del receptor
  function medirS(fHz, cfg, cal, rnd, medBwHz) {
    const refl = esReflexion(cfg);
    // Con un estandar del kit roscado en el puerto se mide el estandar, no el DUT
    const d = S().respuestaEstandar(fHz, cfg.resultado === 'S22' ? 2 : 1) || S().dutComplejo(fHz);
    let s = refl ? (cfg.resultado === 'S22' && d.s22 ? d.s22 : d.s11) : d.s21;
    // Error de seguimiento y directividad (sin calibrar, unos ±1.5 dB y 20 dB de directividad)
    const kTrack = cal ? 0.004 : 0.16;
    const kFase = cal ? 0.004 : 0.3;
    const amp = 1 + kTrack * Math.sin(2 * Math.PI * fHz / 41e6 + 0.7);
    const fe = kFase * Math.sin(2 * Math.PI * fHz / 29e6);
    s = { re: amp * (s.re * Math.cos(fe) - s.im * Math.sin(fe)), im: amp * (s.re * Math.sin(fe) + s.im * Math.cos(fe)) };
    if (refl) {
      const dir = cal ? 0.003 : 0.1;
      const ph = 2 * Math.PI * fHz * 2.2e-9;
      s = { re: s.re + dir * Math.cos(ph), im: s.im + dir * Math.sin(ph) };
    }
    // Ruido del receptor: depende de la potencia del generador y del ancho de banda de medida
    const suelo = (refl ? -75 : -100) + cfg.tgAttDb + (cfg.tgPotencia === 'Low' ? 10 : 0) + 10 * log10(Math.max(10, medBwHz) / 10e3);
    const sigma = Math.pow(10, suelo / 20) / Math.SQRT2;
    return conOffsetLongitud({ re: s.re + sigma * gauss(rnd), im: s.im + sigma * gauss(rnd) }, fHz, cfg);
  }

  // Offset Length Port 1/2 (manual 9.2.1.3): el FSH descuenta la longitud electrica de un cable o
  // adaptador añadido tras la calibracion. En reflexion la onda lo recorre dos veces (ida y vuelta);
  // en transmision, una vez el de cada puerto. Solo con medidas vectoriales (afecta a la fase).
  function conOffsetLongitud(s, fHz, cfg) {
    if (cfg.medida === 'Scalar') return s;
    const l1 = Number(cfg.offsetP1M) || 0;
    const l2 = Number(cfg.offsetP2M) || 0;
    const camino = cfg.resultado === 'S11' ? 2 * l1 : cfg.resultado === 'S22' ? 2 * l2 : l1 + l2;
    if (!camino) return s;
    const ph = (2 * Math.PI * fHz * camino) / S().C_LUZ;
    return { re: s.re * Math.cos(ph) - s.im * Math.sin(ph), im: s.re * Math.sin(ph) + s.im * Math.cos(ph) };
  }

  function trazaNa(estado, n, sem) {
    const cfg = cfgDe(estado, 'NA');
    const r = rangoHz(estado);
    const cal = calValida(cfg, r);
    const rnd = S().crearAleatorio((sem * 2654435761) >>> 0);
    const bw = S().parsearHz(cfg.medBw, 10e3);
    const paso = (r.fin - r.inicio) / (n - 1);
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = medirS(r.inicio + i * paso, cfg, cal, rnd, bw);
    return { s: out, inicio: r.inicio, paso: paso };
  }

  function fase(c) { return Math.atan2(c.im, c.re); }
  function modulo(c) { return Math.hypot(c.re, c.im); }

  function retardoGrupoNs(s, paso, i) {
    const a = s[Math.max(0, i - 1)];
    const b = s[Math.min(s.length - 1, i + 1)];
    let dphi = fase(b) - fase(a);
    while (dphi > Math.PI) dphi -= 2 * Math.PI;
    while (dphi < -Math.PI) dphi += 2 * Math.PI;
    const df = paso * (Math.min(s.length - 1, i + 1) - Math.max(0, i - 1));
    return df > 0 ? (-dphi / (2 * Math.PI * df)) * 1e9 : 0;
  }

  function nivelesNa(estado, sem, n) {
    const cfg = cfgDe(estado, 'NA');
    const t = trazaNa(estado, n, sem);
    const escalar = cfg.medida === 'Scalar';
    return t.s.map((c, i) => {
      switch (cfg.formato) {
        case 'Phase': return escalar ? 0 : fase(c) * 180 / Math.PI;
        case 'Group Delay': return retardoGrupoNs(t.s, t.paso, i);
        case 'Electrical Length': return retardoGrupoNs(t.s, t.paso, i) * 1e-9 * S().C_LUZ;
        default: return valorFormato(cfg.formato, modulo(c));
      }
    });
  }

  // ---------- Carta de Smith (manual 9.5.1.1) ----------
  // Formatos de marcador de la carta de Smith (MARKER > Marker Mode)
  const FORMATOS_MKR_SMITH = ['dB Mag + Phase', 'Lin Mag + Phase', 'Real + Imag', 'R + jX', 'G + jB', '(R + jX)/Z0', '(G + jB)/Z0'];
  const ZOOMS_SMITH = ['2x', '4x', '8x'];

  // Impedancia de referencia: el punto de adaptacion del centro de la carta (1 mΩ a 10 kΩ)
  function zRef(cfg) {
    const z = Number(cfg.zRefOhm);
    return z > 0 ? z : 50;
  }
  function aMetros(v, unidad) {
    const u = String(unidad || '').toUpperCase();
    return u.includes('MHZ') ? v / 1e3 : u.includes('KHZ') ? v / 1e6 : v;
  }
  function fmtLongitud(m) {
    const v = Number(m) || 0;
    return v !== 0 && Math.abs(v) < 1 ? `${(v * 1000).toFixed(2)} mm` : `${v.toFixed(3)} m`;
  }
  function formatoMkrSmith(cfg) {
    return FORMATOS_MKR_SMITH.indexOf(cfg.smithMkr) >= 0 ? cfg.smithMkr : 'R + jX';
  }

  // El FSH mide el coeficiente de reflexion en su sistema de 50 Ω: Z = 50·(1+Γ)/(1-Γ)
  function impedanciaDeGamma(c) {
    const den = (1 - c.re) * (1 - c.re) + c.im * c.im;
    if (den < 1e-12) return { re: 1e12, im: 0 };
    return { re: 50 * (1 - c.re * c.re - c.im * c.im) / den, im: 50 * 2 * c.im / den };
  }
  // Γ referido a otra impedancia de referencia: (Z - Zref) / (Z + Zref)
  function gammaRef(c, z0) {
    if (z0 === 50) return c;
    const z = impedanciaDeGamma(c);
    const nr = z.re - z0;
    const dr = z.re + z0;
    const d = dr * dr + z.im * z.im;
    return { re: (nr * dr + z.im * z.im) / d, im: (z.im * dr - nr * z.im) / d };
  }
  function inverso(c) {
    const d = c.re * c.re + c.im * c.im;
    return d > 0 ? { re: c.re / d, im: -c.im / d } : { re: 1e12, im: 0 };
  }

  // Numero con prefijo SI (p, n, µ, m, k, M) y unidad
  function conPrefijo(v, unidad, dec) {
    const a = Math.abs(v);
    const pref = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
    const p = pref.find((x) => a >= x[0] * 0.9995) || pref[pref.length - 1];
    return `${(v / p[0]).toFixed(dec === undefined ? 2 : dec)} ${p[1]}${unidad}`;
  }
  function complejoTxt(re, im, fmt) {
    return `${fmt(re)} ${im < 0 ? '-' : '+'} j${fmt(Math.abs(im))}`;
  }

  // Texto del marcador en la carta de Smith segun el Marker Mode
  function valorMkrSmith(cfg, c, fHz) {
    const z0 = zRef(cfg);
    const g = gammaRef(c, z0);
    const w = 2 * Math.PI * fHz;
    const angulo = `${(fase(g) * 180 / Math.PI).toFixed(2)}°`;
    switch (formatoMkrSmith(cfg)) {
      case 'dB Mag + Phase': return `${dbDeLin(modulo(g)).toFixed(2)} dB  ${angulo}`;
      case 'Lin Mag + Phase': return `${(modulo(g) * 100).toFixed(2)} %  ${angulo}`;
      case 'Real + Imag': return complejoTxt(g.re, g.im, (v) => v.toFixed(4));
      case 'G + jB': {
        // Parte imaginaria convertida en capacidad (B > 0) o inductancia (B < 0)
        const y = inverso(impedanciaDeGamma(c));
        const lc = Math.abs(y.im) < 1e-3 * Math.max(Math.abs(y.re), 1e-4) ? ''
          : y.im >= 0 ? `  ${conPrefijo(y.im / w, 'F')}` : `  ${conPrefijo(1 / (w * -y.im), 'H')}`;
        return `${complejoTxt(y.re, y.im, (v) => conPrefijo(v, 'S'))}${lc}`;
      }
      case '(R + jX)/Z0': {
        const z = impedanciaDeGamma(c);
        return complejoTxt(z.re / z0, z.im / z0, (v) => v.toFixed(3));
      }
      case '(G + jB)/Z0': {
        const y = inverso(impedanciaDeGamma(c));
        return complejoTxt(y.re * z0, y.im * z0, (v) => v.toFixed(3));
      }
      default: {
        // R + jX: la reactancia se convierte en inductancia (X > 0) o capacidad (X < 0)
        const z = impedanciaDeGamma(c);
        // Con una reactancia despreciable (punto sobre el eje real) no se da L ni C
        const lc = Math.abs(z.im) < 1e-3 * Math.max(Math.abs(z.re), 1) ? ''
          : z.im >= 0 ? `  ${conPrefijo(z.im / w, 'H')}` : `  ${conPrefijo(1 / (w * -z.im), 'F')}`;
        return `${complejoTxt(z.re, z.im, (v) => conPrefijo(v, 'Ω'))}${lc}`;
      }
    }
  }

  // Zoom (TRACE > Zoom): factor 2x/4x/8x; Move X/Y de -50 % a +50 % desde el centro de la carta
  // (+50 % es el borde derecho o inferior). u y v son el centro de la ventana en el plano Γ.
  function zoomSmith(cfg) {
    const f = parseInt(cfg.zoomFactor, 10);
    return {
      factor: ZOOMS_SMITH.indexOf(`${f}x`) >= 0 ? f : 2,
      u: acotar(Number(cfg.zoomX) || 0, -50, 50) / 50,
      v: -acotar(Number(cfg.zoomY) || 0, -50, 50) / 50,
      activo: !!cfg.zoomOn
    };
  }
  function menuZoomAbierto() {
    const Mn = global.FSH4Menus;
    return !!(Mn && Mn.api && Mn.api.menuActual() === 'NA_ZOOM');
  }

  function marcadoresSmith(estado) {
    return (Array.isArray(estado.marcadores) ? estado.marcadores : []).slice(0, 6);
  }

  // Traza de la carta como |Γ| en dB: la usan Peak/Minimum (tecla MKR) y la busqueda del marcador
  function nivelesSmith(estado, sem, n) {
    const z0 = zRef(cfgDe(estado, 'NA'));
    return trazaNa(estado, n, sem).s.map((c) => dbDeLin(modulo(gammaRef(c, z0))));
  }

  // Lineas de la lista de marcadores: "M1: 2.14 GHz  48.0 Ω + j21.0 Ω  1.56 nH"; los delta
  // indican la distancia en frecuencia al primer marcador normal
  function lineasMkrSmith(estado, traza) {
    const cfg = cfgDe(estado, 'NA');
    const t = traza || trazaNa(estado, 631, semilla());
    const marcs = marcadoresSmith(estado);
    const ref = marcs.find((m) => m.tipo !== 'D');
    const idx = (m) => acotar(Math.round(Number(m.indice) || 0), 0, 630);
    return marcs.map((m) => {
      const f = t.inicio + idx(m) * t.paso;
      const freq = m.tipo === 'D' && ref ? `Δ${fmtFreqHz(f - (t.inicio + idx(ref) * t.paso))}` : fmtFreqHz(f);
      return `${m.tipo === 'D' ? 'D' : 'M'}${m.id}: ${freq}  ${valorMkrSmith(cfg, t.s[idx(m)], f)}`;
    });
  }

  function dibujarSmith(ctx, g, estado) {
    const cfg = cfgDe(estado, 'NA');
    const z0 = zRef(cfg);
    const marcs = marcadoresSmith(estado);
    const FILA = 9;
    const altoLista = marcs.length ? marcs.length * FILA + 4 : 0;
    const top = g.padTop + altoLista;
    const alto = g.plotH - altoLista;
    const cx = g.padLeft + g.plotW / 2;
    const cy = top + alto / 2;
    const R = Math.max(10, Math.min(g.plotW, alto) / 2 - 4);
    const zm = zoomSmith(cfg);
    const k = zm.activo ? zm.factor : 1;
    const u0 = zm.activo ? zm.u : 0;
    const v0 = zm.activo ? zm.v : 0;
    const px = (re) => cx + (re - u0) * R * k;
    const py = (im) => cy - (im - v0) * R * k;
    const t = trazaNa(estado, 631, semilla());

    ctx.save();
    // Con zoom, todo queda recortado al cuadrado de la carta
    ctx.beginPath(); ctx.rect(cx - R - 3, cy - R - 3, 2 * R + 6, 2 * R + 6); ctx.clip();
    ctx.strokeStyle = '#3f5068';
    ctx.lineWidth = 0.6;
    const circulo = (re, im, rad) => { ctx.beginPath(); ctx.arc(px(re), py(im), rad * R * k, 0, 2 * Math.PI); ctx.stroke(); };
    circulo(0, 0, 1);
    ctx.beginPath(); ctx.moveTo(px(-1), py(0)); ctx.lineTo(px(1), py(0)); ctx.stroke();
    // Circulos de resistencia constante y arcos de reactancia constante (normalizados a Z0)
    [0.2, 0.5, 1, 2, 5].forEach((r) => circulo(r / (1 + r), 0, 1 / (1 + r)));
    ctx.save();
    ctx.beginPath(); ctx.arc(px(0), py(0), R * k, 0, 2 * Math.PI); ctx.clip();
    [0.2, 0.5, 1, 2, 5].forEach((x) => { circulo(1, 1 / x, 1 / x); circulo(1, -1 / x, 1 / x); });
    ctx.restore();
    // Rotulos de resistencia normalizada sobre el eje real
    if (!zm.activo) {
      [0.2, 0.5, 1, 2, 5].forEach((r) => texto(ctx, String(r), px((r - 1) / (r + 1)) + 1.5, py(0) - 4, { tam: 6, color: '#64748b' }));
    }

    // Traza
    const pts = t.s.map((c) => {
      const gr = gammaRef(c, z0);
      return { x: px(acotar(gr.re, -1.2, 1.2)), y: py(acotar(gr.im, -1.2, 1.2)) };
    });
    G().dibujarLineaTraza(ctx, pts, '#fde047', 1.05, 1);

    // Marcadores sobre la traza (la frecuencia sale de su indice, como en Spectrum)
    marcs.forEach((m) => {
      const i = acotar(Math.round(Number(m.indice) || 0), 0, 630);
      const p = pts[i];
      const activo = m.id === estado.marcadorActivoId;
      ctx.fillStyle = activo ? '#f87171' : '#38bdf8';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 3, p.y - 5); ctx.lineTo(p.x + 3, p.y - 5); ctx.closePath(); ctx.fill();
      texto(ctx, `${m.tipo === 'D' ? 'D' : 'M'}${m.id}`, p.x, p.y - 9, { tam: 6.6, alin: 'center', color: ctx.fillStyle });
    });

    // Ventana del zoom mientras se ajusta (menu Zoom abierto y zoom aun sin activar)
    if (!zm.activo && menuZoomAbierto()) {
      const lado = 2 / zm.factor;
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1;
      ctx.strokeRect(px(zm.u - lado / 2), py(zm.v + lado / 2), lado * R, lado * R);
    }
    ctx.restore();

    // Lista de marcadores encima de la carta, con el formato de Marker Mode
    lineasMkrSmith(estado, t).forEach((l, n) => {
      texto(ctx, l, g.padLeft + 4, g.padTop + 5 + n * FILA,
        { tam: 7.4, color: marcs[n].id === estado.marcadorActivoId ? '#e6edf7' : '#cbd5e1' });
    });
    const extra = [z0 !== 50 ? `Z0 ${conPrefijo(z0, 'Ω', z0 >= 1 && z0 < 1000 ? 1 : 3)}` : '', zm.activo ? `Zoom ${zm.factor}x` : ''].filter(Boolean).join('  ');
    texto(ctx, nombreResultado(cfg), g.padLeft + g.plotW - 4, top + 6, { tam: 7.6, alin: 'right', color: '#94a3b8' });
    if (extra) texto(ctx, extra, g.padLeft + g.plotW - 4, top + 15, { tam: 7.2, alin: 'right', color: '#fbbf24' });
  }

  function dibujarMagFase(ctx, g, estado) {
    const t = trazaNa(estado, 631, semilla());
    const eje = ejeFormato(estado, 'Magnitude', cfgDe(estado, 'NA'));
    const alto = (g.plotH - 10) / 2;
    panelTraza(ctx, { x: g.padLeft, y: g.padTop, w: g.plotW, h: alto }, t.s.map((c) => dbDeLin(modulo(c))), eje.superior, eje.rango, '#fde047', 0, 5);
    panelTraza(ctx, { x: g.padLeft, y: g.padTop + alto + 10, w: g.plotW, h: alto }, t.s.map((c) => fase(c) * 180 / Math.PI), 180, 360, '#4ade80', 0, 4);
    texto(ctx, 'Magnitude (dB)', g.padLeft + 4, g.padTop + 7, { tam: 7.2, color: '#fde047' });
    texto(ctx, 'Phase (°)', g.padLeft + 4, g.padTop + alto + 17, { tam: 7.2, color: '#4ade80' });
    pieFrecuencias(ctx, g, t.inicio, t.inicio + 630 * t.paso);
  }

  function pieFrecuencias(ctx, g, f1, f2) {
    const y = g.padTop + g.plotH + 6.5;
    texto(ctx, fmtFreqHz(f1), g.padLeft, y, { tam: 7.4, peso: 500 });
    texto(ctx, fmtFreqHz((f1 + f2) / 2), g.padLeft + g.plotW / 2, y, { tam: 7.4, peso: 500, alin: 'center' });
    texto(ctx, fmtFreqHz(f2), g.padLeft + g.plotW, y, { tam: 7.4, peso: 500, alin: 'right' });
  }

  function dibujarVoltimetro(ctx, g, estado) {
    const cfg = cfgDe(estado, 'NA');
    const f = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const rnd = aleatorio(17);
    const c = medirS(f, cfg, calValida(cfg, { inicio: f, fin: f }), rnd, S().parsearHz(cfg.medBw, 10e3));
    marco(ctx, g);
    texto(ctx, `Vector Voltmeter — ${nombreResultado(cfg)}`, g.padLeft + 6, g.padTop + 10, { tam: 8.4, color: '#94a3b8' });
    texto(ctx, `${dbDeLin(modulo(c)).toFixed(2)} dB`, g.padLeft + g.plotW / 2, g.padTop + g.plotH * 0.38, { tam: 26, peso: 700, alin: 'center', color: '#fde047' });
    texto(ctx, `${(fase(c) * 180 / Math.PI).toFixed(1)} °`, g.padLeft + g.plotW / 2, g.padTop + g.plotH * 0.66, { tam: 22, peso: 700, alin: 'center', color: '#4ade80' });
    texto(ctx, `Freq: ${fmtFreqHz(f)}`, g.padLeft + g.plotW / 2, g.padTop + g.plotH - 10, { tam: 8.4, alin: 'center' });
  }

  const fuenteNa = {
    clave: (estado) => JSON.stringify(cfgDe(estado, 'NA')),
    niveles: (estado, sem, n) => nivelesNa(estado, sem, n),
    ejeY: (estado) => ejeFormato(estado, cfgDe(estado, 'NA').formato, cfgDe(estado, 'NA'))
  };

  // ===================================================================================
  // Distance to Fault (DTF)
  // ===================================================================================
  function modeloCable(cfg) {
    if (cfg.cable === 'Usuario') {
      return { nombre: 'User Model', velocidad: cfg.usrVel, perdida1GHz: cfg.usrPerd * Math.sqrt(1000 / Math.max(1, cfg.usrFreqMhz)) };
    }
    if (!cfg.cable) return { nombre: 'No Cable Model', velocidad: 1, perdida1GHz: 0 };
    return S().modelosCable[cfg.cable] || S().modelosCable['LCF12-50J'];
  }
  function perdidaPorM(modelo, fHz) { return (modelo.perdida1GHz / 100) * Math.sqrt(Math.max(fHz, 1e6) / 1e9); }

  // Reflexiones tal como las ve el equipo: la distancia depende del modelo de cable elegido
  // (velocidad de propagacion) y la amplitud se compensa con la perdida de ese modelo.
  function reflexionesDtf(estado) {
    const cfg = cfgDe(estado, 'DTF');
    const esc = S().escenario();
    const cab = esc.cable;
    const real = S().modelosCable[cab.modelo] || S().modelosCable['LCF12-50J'];
    const sel = modeloCable(cfg);
    const r = rangoHz(estado);
    const aReal = perdidaPorM(real, r.centro);
    const aSel = perdidaPorM(sel, r.centro);
    // Con el BPF-1 insertado, el filtro aparece como una reflexion mas y tapa la antena fuera de banda
    const est = S().respuestaEstandar(r.centro, 1);
    const lista = est ? [{ nombre: S().conexionCal().estandar, x: 0, mag: Math.hypot(est.s11.re, est.s11.im) }] : S().reflexionesCable(cab, r.inicio, r.fin).map((ref) => {
      const x = ref.distM * sel.velocidad / real.velocidad;
      const mag = Math.pow(10, -ref.rlDb / 20) * Math.pow(10, -(2 * aReal * ref.distM) / 20) * Math.pow(10, (2 * aSel * x) / 20);
      return { nombre: ref.nombre, x: x, mag: mag };
    });
    if (!cfg.calibrado) lista.push({ nombre: 'Uncal (port match)', x: 0, mag: 0.12 });
    return { lista: lista, resolucion: (S().C_LUZ * sel.velocidad) / (2 * r.span), modelo: sel };
  }

  function nivelesDtf(estado, sem, n) {
    const cfg = cfgDe(estado, 'DTF');
    const rnd = S().crearAleatorio((sem * 2246822519) >>> 0);
    const suelo = Math.pow(10, ((cfg.calibrado ? -62 : -45) + cfg.tgAttDb + (cfg.tgPotencia === 'Low' ? 10 : 0)) / 20);
    if (cfg.submodo === 'Reflection') {
      const r = rangoHz(estado);
      const paso = (r.fin - r.inicio) / (n - 1);
      const out = new Array(n);
      for (let i = 0; i < n; i++) {
        const f = r.inicio + i * paso;
        const est = S().respuestaEstandar(f, 1);
        const gm = est ? est.s11 : S().gammaCable(f);
        let re = gm.re;
        let im = gm.im;
        if (!cfg.calibrado) {
          const ph = 2 * Math.PI * f * 2.2e-9;
          re += 0.1 * Math.cos(ph);
          im += 0.1 * Math.sin(ph);
        }
        re += suelo * gauss(rnd) / Math.SQRT2;
        im += suelo * gauss(rnd) / Math.SQRT2;
        out[i] = valorFormato(cfg.formato, Math.hypot(re, im));
      }
      return out;
    }
    const d = reflexionesDtf(estado);
    const L = Math.max(1, cfg.longitudM);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = (L * i) / (n - 1);
      let suma = 0;
      d.lista.forEach((ref) => {
        const u = (x - ref.x) / d.resolucion;
        const sx = Math.abs(u) < 1e-9 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
        suma += ref.mag * sx * sx;
      });
      const ruido = suelo * Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))) / Math.SQRT2;
      out[i] = valorFormato(cfg.formato, suma + ruido);
    }
    return out;
  }

  function listaDtf(estado) {
    const cfg = cfgDe(estado, 'DTF');
    const d = reflexionesDtf(estado);
    return d.lista
      .filter((r) => r.x <= cfg.longitudM && dbDeLin(r.mag) >= cfg.umbralDb)
      .sort((a, b) => a.x - b.x);
  }

  const fuenteDtf = {
    clave: (estado) => JSON.stringify(cfgDe(estado, 'DTF')),
    niveles: (estado, sem, n) => nivelesDtf(estado, sem, n),
    ejeY: (estado) => ejeFormato(estado, cfgDe(estado, 'DTF').formato, cfgDe(estado, 'DTF')),
    ejeX: (estado) => {
      const L = Math.max(1, cfgDe(estado, 'DTF').longitudM);
      return { inicio: 0, fin: L, unidad: 'm', fmt: (v) => `${Number(v).toFixed(L >= 100 ? 0 : 1)} m` };
    }
  };
  const fuenteDtfReflexion = {
    clave: fuenteDtf.clave,
    niveles: fuenteDtf.niveles,
    ejeY: fuenteDtf.ejeY
  };

  // ===================================================================================
  // Medidor de potencia (PM)
  // ===================================================================================
  function lecturaPm(estado) {
    const cfg = cfgDe(estado, 'PM');
    const f = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const bw = Math.max(1e3, (Number(estado.anchoCanalMhz) || 3.84) * 1e6);
    const senal = S().potenciaBanda(f - bw / 2, f + bw / 2);
    const nivelPrevio = S().mwADbm(senal);
    const att = cfg.rfAtt === 'Man 0 dB' ? 0 : (nivelPrevio > -20 ? 10 : 0);
    const ruido = S().dbmAMw(S().danlDbmHz({ atenuacionDb: att, preamp: !!estado.preamp }, f) + 10 * log10(bw));
    const rnd = aleatorio(91);
    // Fluctuacion estadistica: 1/sqrt(BW * T) sobre la parte de ruido; la portadora apenas varia
    const k = 1 / Math.sqrt(Math.max(1, bw * cfg.tiempoMs / 1000));
    const totalMw = Math.max(1e-15, senal * (1 + 0.0015 * gauss(rnd)) + ruido * (1 + 3 * k * gauss(rnd)) - (cfg.cero ? 0 : -ruido * 0.02));
    const dbm = S().mwADbm(totalMw) + (Number(cfg.offsetDb) || 0);
    return { dbm: dbm, att: att, f: f, bw: bw };
  }

  function textoPm(cfg, dbm) {
    if (cfg.unidad === 'W') return fmtVatios(S().dbmAMw(dbm));
    if (cfg.unidad === 'dB Rel') return { valor: (dbm - cfg.refDbm).toFixed(2), unidad: 'dB' };
    return { valor: dbm.toFixed(2), unidad: 'dBm' };
  }

  function dibujarPm(ctx, g, estado) {
    const cfg = cfgDe(estado, 'PM');
    const l = lecturaPm(estado);
    const t = textoPm(cfg, l.dbm);
    marco(ctx, g);
    texto(ctx, 'Power', g.padLeft + 6, g.padTop + 10, { tam: 8.6, color: '#94a3b8' });
    if (cfg.unidad === 'dB Rel') texto(ctx, `Ref: ${cfg.refDbm.toFixed(2)} dBm`, g.padLeft + g.plotW - 6, g.padTop + 10, { tam: 8.2, alin: 'right', color: '#94a3b8' });
    texto(ctx, t.valor, g.padLeft + g.plotW * 0.62, g.padTop + g.plotH * 0.36, { tam: 34, peso: 700, alin: 'right', color: '#fde047' });
    texto(ctx, t.unidad, g.padLeft + g.plotW * 0.65, g.padTop + g.plotH * 0.38, { tam: 16, peso: 700, color: '#fde047' });
    // Barra analogica de -70 a +20 dBm
    const bx = g.padLeft + 14;
    const bw = g.plotW - 28;
    const by = g.padTop + g.plotH * 0.6;
    const frac = acotar((l.dbm + 70) / 90, 0, 1);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, by, bw, 10);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx, by, bw * frac, 10);
    ctx.strokeStyle = '#607594';
    ctx.strokeRect(bx + 0.5, by + 0.5, bw, 10);
    for (let v = -70; v <= 20; v += 10) {
      const x = bx + ((v + 70) / 90) * bw;
      ctx.beginPath(); ctx.moveTo(x, by + 10); ctx.lineTo(x, by + 14); ctx.stroke();
      texto(ctx, String(v), x, by + 20, { tam: 7, peso: 500, alin: 'center' });
    }
    const lineas = [
      `Freq: ${fmtFreqHz(l.f)}`,
      `Channel BW: ${fmtFreqHz(l.bw)}`,
      `Meas Time: ${cfg.tiempoMs} ms   Offset: ${Number(cfg.offsetDb).toFixed(1)} dB   RF Att: ${l.att} dB${estado.preamp ? '  Preamp' : ''}`
    ];
    lineas.forEach((s, i) => texto(ctx, s, g.padLeft + 6, g.padTop + g.plotH - 30 + i * 11, { tam: 8, peso: 500 }));
    if (!cfg.cero) texto(ctx, 'Zero recommended', g.padLeft + g.plotW - 6, g.padTop + g.plotH - 8, { tam: 7.6, alin: 'right', color: '#f87171' });
  }

  // ===================================================================================
  // Receptor (RX)
  // ===================================================================================
  const RBW_RX = ['200 Hz', '9 kHz', '120 kHz', '1 MHz'];
  const DET_RX = ['Peak', 'Average', 'RMS', 'Quasi Peak'];

  // Nivel con detector a partir de muestras del filtro: Peak = maximo, RMS = media en potencia,
  // Average = media de la envolvente, Quasi Peak = aproximacion entre Average y Peak.
  function nivelRx(estado, fHz, rbwHz, detector, tiempoMs, rnd) {
    const p = S().potenciaEnRbw(fHz, rbwHz);
    const ruido = S().dbmAMw(S().danlDbmHz(estado, fHz) + 10 * log10(rbwHz * S().ENBW_GAUSS));
    const n = acotar(Math.round((tiempoMs / 1000) * rbwHz), 1, 300);
    let max = 0;
    let suma = 0;
    let sumaV = 0;
    for (let k = 0; k < n; k++) {
      const v = p.cw + (p.ruidosa + ruido) * -Math.log(Math.max(rnd(), 1e-12));
      if (v > max) max = v;
      suma += v;
      sumaV += Math.sqrt(v);
    }
    const rms = suma / n;
    const avg = Math.pow(sumaV / n, 2);
    if (detector === 'Peak') return S().mwADbm(max);
    if (detector === 'RMS') return S().mwADbm(rms);
    if (detector === 'Average') return S().mwADbm(avg);
    const a = S().mwADbm(avg);
    return a + 0.6 * (S().mwADbm(max) - a);
  }

  function canalesRx(cfg) {
    const paso = Math.max(0.001, cfg.pasoMhz);
    const total = Math.min(631, Math.floor((cfg.finMhz - cfg.inicioMhz) / paso + 1e-9) + 1);
    const lista = [];
    for (let i = 0; i < Math.max(1, total); i++) lista.push((cfg.inicioMhz + i * paso) * 1e6);
    return lista;
  }

  function nivelesRxScan(estado, sem, n) {
    const cfg = cfgDe(estado, 'RX');
    const rnd = S().crearAleatorio((sem * 40503 + 11) >>> 0);
    const rbw = S().parsearHz(cfg.rbw, 120e3);
    const canales = canalesRx(cfg);
    const niveles = canales.map((f) => nivelRx(estado, f, rbw, cfg.detector, Math.min(cfg.tiempoMs, 20), rnd));
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = niveles[Math.min(canales.length - 1, Math.floor((i / n) * canales.length))];
    return out;
  }

  function dibujarRxFijo(ctx, g, estado) {
    const cfg = cfgDe(estado, 'RX');
    const f = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const rbw = S().parsearHz(cfg.rbw, 120e3);
    const nivel = nivelRx(estado, f, rbw, cfg.detector, cfg.tiempoMs, aleatorio(53));
    const unidad = estado.unidadEje || 'dBm';
    const off = { 'dBm': 0, 'dBµV': 107, 'dBmV': 47 }[unidad] || 0;
    marco(ctx, g);
    texto(ctx, `Fixed Frequency — ${cfg.detector}`, g.padLeft + 6, g.padTop + 10, { tam: 8.6, color: '#94a3b8' });
    texto(ctx, `${(nivel + off).toFixed(1)}`, g.padLeft + g.plotW * 0.6, g.padTop + g.plotH * 0.36, { tam: 32, peso: 700, alin: 'right', color: '#fde047' });
    texto(ctx, unidad, g.padLeft + g.plotW * 0.63, g.padTop + g.plotH * 0.38, { tam: 15, peso: 700, color: '#fde047' });
    const ref = Number(estado.referenciaDbm) || 0;
    const rango = Number(estado.rangoVerticalDb) || 100;
    const bx = g.padLeft + 14;
    const bw = g.plotW - 28;
    const by = g.padTop + g.plotH * 0.6;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, by, bw, 10);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx, by, bw * acotar((nivel - (ref - rango)) / rango, 0, 1), 10);
    ctx.strokeStyle = '#607594';
    ctx.strokeRect(bx + 0.5, by + 0.5, bw, 10);
    for (let i = 0; i <= 5; i++) {
      const x = bx + (i / 5) * bw;
      ctx.beginPath(); ctx.moveTo(x, by + 10); ctx.lineTo(x, by + 14); ctx.stroke();
      texto(ctx, (ref - rango + (rango / 5) * i + off).toFixed(0), x, by + 20, { tam: 7, peso: 500, alin: 'center' });
    }
    texto(ctx, `Freq: ${fmtFreqHz(f)}    RBW: ${cfg.rbw}    Meas Time: ${cfg.tiempoMs} ms`, g.padLeft + 6, g.padTop + g.plotH - 10, { tam: 8, peso: 500 });
  }

  const fuenteRxScan = {
    clave: (estado) => JSON.stringify(cfgDe(estado, 'RX')),
    niveles: (estado, sem, n) => nivelesRxScan(estado, sem, n),
    ejeX: (estado) => {
      const cfg = cfgDe(estado, 'RX');
      return { inicio: cfg.inicioMhz / 1000, fin: cfg.finMhz / 1000, fmt: G().formatearFrecuenciaCorta };
    }
  };

  // ===================================================================================
  // Analizador de interferencias (IA): espectrograma
  // ===================================================================================
  // Escala: azul oscuro - azul - cian - verde - amarillo - rojo
  const PALETA_ESPECTROGRAMA = [[2, 6, 40], [20, 40, 170], [0, 170, 220], [40, 200, 80], [250, 220, 40], [230, 40, 30]];
  function rgbNivel(t) {
    const pal = PALETA_ESPECTROGRAMA;
    const x = acotar(t, 0, 1) * (pal.length - 1);
    const i = Math.min(pal.length - 2, Math.floor(x));
    const k = x - i;
    return pal[i].map((v, j) => Math.round(v + (pal[i + 1][j] - v) * k));
  }
  // Tabla de 256 colores (RGB seguidos) para pintar el espectrograma pixel a pixel
  const LUT_ESPECTROGRAMA = (function () {
    const lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) lut.set(rgbNivel(i / 255), i * 3);
    return lut;
  })();

  // Espectrograma (manual 5.1.11 y cap. 7): arriba la traza y debajo una linea de color por
  // barrido, la mas reciente arriba. Cada pantalla que lo usa crea el suyo con su historial:
  //   - se añade una linea por barrido salvo en Hold,
  //   - se borra al cambiar un ajuste de medida (frecuencia, span, RBW...) o con Clear.
  // El FSH guarda 1024 barridos; aqui se guardan los que caben en pantalla (200).
  function crearEspectrograma(opciones) {
    const o = opciones || {};
    let historial = [];
    let ultimaSemilla = -1;
    let ultimaClave = '';
    // Imagen del historial (un pixel por punto de traza y por barrido) en un canvas aparte;
    // se rehace solo si cambia el historial o la escala de colores
    let versionHistorial = 0;
    let lienzo = null;
    let claveImagen = '';
    const claveDe = (e) => JSON.stringify([e.frecuenciaCentroGhz, e.spanMhz, e.rbw, e.vbw, e.detector, S().idEscenario()]);
    function limpiar() { historial = []; ultimaSemilla = -1; versionHistorial++; }
    function imagenHistorial(filas, inferior, rango) {
      const cols = historial.length ? historial[0].length : 1;
      const clave = `${versionHistorial}|${filas}|${cols}|${inferior}|${rango}`;
      if (lienzo && clave === claveImagen) return lienzo;
      if (!lienzo) lienzo = document.createElement('canvas');
      if (lienzo.width !== cols || lienzo.height !== filas) { lienzo.width = cols; lienzo.height = filas; }
      const cx = lienzo.getContext('2d');
      const img = cx.createImageData(cols, filas);
      const px = img.data;
      const escala = 255 / rango;
      for (let r = 0; r < filas; r++) {
        const fila = historial[r];
        let o = r * cols * 4;
        for (let c = 0; c < cols; c++, o += 4) {
          let k = Math.round(((fila[c] !== undefined ? fila[c] : -Infinity) - inferior) * escala);
          k = k < 0 ? 0 : (k > 255 ? 255 : (k === k ? k : 0));
          const l = k * 3;
          px[o] = LUT_ESPECTROGRAMA[l]; px[o + 1] = LUT_ESPECTROGRAMA[l + 1]; px[o + 2] = LUT_ESPECTROGRAMA[l + 2]; px[o + 3] = 255;
        }
      }
      cx.putImageData(img, 0, 0);
      claveImagen = clave;
      return lienzo;
    }
    function dibujar(ctx, g, estado) {
      const traza = G().capturarTrazaActual();
      const clave = claveDe(estado);
      if (clave !== ultimaClave) { ultimaClave = clave; historial = []; versionHistorial++; }
      const sem = semilla();
      const enHold = typeof o.hold === 'function' && o.hold(estado);
      if (sem !== ultimaSemilla) {
        ultimaSemilla = sem;
        if (!enHold) {
          historial.unshift(traza.slice());
          if (historial.length > 200) historial.length = 200;
          versionHistorial++;
        }
      }
      const ref = Number(estado.referenciaDbm) || -20;
      const rango = Number(estado.rangoVerticalDb) || 100;
      const sup = ref + ((10 - (Number(estado.refPosicion) || 10)) / 10) * rango;
      const altoEsp = Math.round(g.plotH * 0.38);
      const rectTraza = { x: g.padLeft, y: g.padTop, w: g.plotW, h: altoEsp };
      panelTraza(ctx, rectTraza, traza, sup, rango, '#fde047', 0, 4, U.offsetNivelDb(estado));
      lineasPanel(ctx, rectTraza, traza, sup, rango, estado);
      const y0 = g.padTop + altoEsp + 4;
      const altoW = g.plotH - altoEsp - 4;
      const filaH = 1.6;
      const filas = Math.min(historial.length, Math.floor(altoW / filaH));
      if (filas > 0) {
        // Los colores tienen su propia escala (Spectrogram Settings, manual 5.1.11.3): el Ref Level
        // de AMPT no les afecta, ni la escala del espectrograma a la traza de arriba
        const s = escalaEspectrograma(estado);
        const imagen = imagenHistorial(filas, s.ref - s.rango, s.rango);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(imagen, g.padLeft, y0, g.plotW, filas * filaH);
        ctx.restore();
      }
      ctx.strokeStyle = '#607594';
      ctx.strokeRect(Math.round(g.padLeft) + 0.5, Math.round(y0) + 0.5, Math.round(g.plotW), Math.round(altoW));
      texto(ctx, enHold ? 'Spectrogram (Hold)' : 'Spectrogram', g.padLeft + 4, y0 + 7, { tam: 7.2, color: enHold ? '#fbbf24' : '#f8fafc' });
      texto(ctx, `${historial.length} sweeps`, g.padLeft + g.plotW - 4, y0 + 7, { tam: 7.2, alin: 'right', color: '#f8fafc' });
      const r = rangoHz(estado);
      pieFrecuencias(ctx, g, r.inicio, r.fin);
    }
    return {
      limpiar,
      lineas: () => historial.length,
      fuente: { clave: o.clave || (() => 'spectrogram'), dibujar }
    };
  }

  // Escala de colores del espectrograma (manual 5.1.11.3): por defecto 30 dBm y 150 dB
  function escalaEspectrograma(estado) {
    const ref = Number(estado.spgmRefDbm);
    const rango = Number(estado.spgmRangoDb);
    return { ref: Number.isFinite(ref) ? ref : 30, rango: rango > 0 ? rango : 150 };
  }

  // Display line y limit lines en la traza de arriba del espectrograma. El manual no dice si el
  // FSH4 las muestra en esta vista (comportamiento supuesto): esa ventana es una traza de
  // espectro como la del modo Spectrum, así que se dibujan y comprueban igual (manual 5.2.7 y 5.2.8)
  function lineasPanel(ctx, r, valores, sup, rango, estado) {
    const yDe = (v) => (v <= sup && v >= sup - rango ? Math.round(r.y + ((sup - v) / rango) * r.h) + 0.5 : null);
    const linea = (y, color) => {
      if (y === null) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(r.x + 1, y); ctx.lineTo(r.x + r.w - 1, y); ctx.stroke();
    };
    const chequeo = G().comprobarLimites(estado, valores);
    ctx.save();
    if (estado.limitesOn !== false) [estado.limiteSupDbm, estado.limiteInfDbm].forEach((n) => { if (typeof n === 'number') linea(yDe(n), '#ef4444'); });
    if (chequeo) {
      // Tramos de la traza que violan el limite, en rojo (mismas coordenadas que panelTraza)
      const yTraza = (v) => r.y + acotar((sup - v) / rango, 0.01, 0.99) * r.h;
      const xTraza = (i) => r.x + (i / (valores.length - 1)) * r.w;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 1; i < valores.length; i++) {
        if (chequeo.viola[i] || chequeo.viola[i - 1]) { ctx.moveTo(xTraza(i - 1), yTraza(valores[i - 1])); ctx.lineTo(xTraza(i), yTraza(valores[i])); }
      }
      ctx.stroke();
    }
    if (estado.displayLineActiva) linea(yDe(Number(estado.displayLineDbm)), '#3b82f6');
    estado.limiteResultado = chequeo ? (chequeo.fallo ? 'Fail' : 'Pass') : null;
    const rotulos = [];
    if (estado.displayLineActiva) rotulos.push([`Display Line: ${(Number(estado.displayLineDbm) + U.offsetNivelDb(estado)).toFixed(1)} ${U.unidadNivel(estado)}`, '#93c5fd']);
    if (chequeo) rotulos.push([`Limit Check: ${chequeo.fallo ? 'Fail' : 'Pass'}`, chequeo.fallo ? '#fca5a5' : '#86efac']);
    rotulos.forEach(([t, color], i) => {
      const y = r.y + r.h - 7 - (rotulos.length - 1 - i) * 10;
      ctx.font = `600 7px ${FUENTE}`;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(r.x + 3, y - 5, ctx.measureText(t).width + 8, 10);
      texto(ctx, t, r.x + 7, y, { tam: 7, color });
    });
    ctx.restore();
  }

  const espectrogramaIA = crearEspectrograma({ clave: () => 'IA-spectrogram' });
  const fuenteEspectrograma = espectrogramaIA.fuente;
  // ===================================================================================
  // Mapas
  // ===================================================================================
  function dibujarMapas(ctx, g, estado) {
    const cfg = cfgDe(estado, 'MAPS');
    marco(ctx, g);
    ctx.save();
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 0.6;
    const paso = 12 + (cfg.zoom - 10) * 2;
    for (let x = g.padLeft; x < g.padLeft + g.plotW; x += paso) { ctx.beginPath(); ctx.moveTo(x, g.padTop); ctx.lineTo(x, g.padTop + g.plotH); ctx.stroke(); }
    for (let y = g.padTop; y < g.padTop + g.plotH; y += paso) { ctx.beginPath(); ctx.moveTo(g.padLeft, y); ctx.lineTo(g.padLeft + g.plotW, y); ctx.stroke(); }
    ctx.restore();
    const f = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const nivel = nivelRx(estado, f, 1e6, 'RMS', 50, aleatorio(7));
    texto(ctx, `Maps — ${cfg.medida}`, g.padLeft + 6, g.padTop + 10, { tam: 8.6, color: '#94a3b8' });
    texto(ctx, 'No Map Loaded', g.padLeft + g.plotW / 2, g.padTop + g.plotH * 0.42, { tam: 12, peso: 700, alin: 'center', color: '#fde047' });
    texto(ctx, 'GPS: No Receiver Connected', g.padLeft + g.plotW / 2, g.padTop + g.plotH * 0.42 + 16, { tam: 8.4, alin: 'center' });
    texto(ctx, `Level @ ${fmtFreqHz(f)}: ${nivel.toFixed(1)} dBm`, g.padLeft + 6, g.padTop + g.plotH - 10, { tam: 8 });
    texto(ctx, `Zoom: ${cfg.zoom}`, g.padLeft + g.plotW - 6, g.padTop + g.plotH - 10, { tam: 8, alin: 'right' });
  }

  // ===================================================================================
  // Analizador de modulacion digital (DIGMOD)
  // ===================================================================================
  const ESTANDARES_DM = ['3GPP WCDMA BTS', 'CDMA2000 BTS', '1xEV-DO BTS', 'LTE FDD BTS', 'LTE FDD NB-IoT', 'TD LTE BTS', 'TD-SCDMA BTS', 'GSM/EDGE BTS'];
  // claves: textos que puede llevar "estandar" en los emisores del escenario
  const INFO_DM = {
    '3GPP WCDMA BTS': { claves: ['WCDMA'], bwMhz: 3.84, span: 10, sinrMin: 0, mod: 'QPSK', familia: 'WCDMA', limiteEvm: 17.5 },
    'CDMA2000 BTS': { claves: ['CDMA2000'], bwMhz: 1.2288, span: 5, sinrMin: 0, mod: 'QPSK', familia: 'CDMA', limiteEvm: 30 },
    '1xEV-DO BTS': { claves: ['EV-DO', '1XEV'], bwMhz: 1.2288, span: 5, sinrMin: 0, mod: '8PSK', familia: 'CDMA', limiteEvm: 30 },
    'LTE FDD BTS': { claves: ['LTE FDD'], bwMhz: 10, span: 20, sinrMin: -3, mod: '64QAM', familia: 'LTE', limiteEvm: 8 },
    'LTE FDD NB-IoT': { claves: ['NB-IOT'], bwMhz: 0.18, span: 1, sinrMin: -6, mod: 'QPSK', familia: 'NBIOT', limiteEvm: 17.5 },
    'TD LTE BTS': { claves: ['LTE TDD', 'TD LTE', 'TD-LTE'], bwMhz: 20, span: 30, sinrMin: -3, mod: '64QAM', familia: 'LTE', limiteEvm: 8 },
    'TD-SCDMA BTS': { claves: ['TD-SCDMA'], bwMhz: 1.28, span: 5, sinrMin: -3, mod: 'QPSK', familia: 'TDSCDMA', limiteEvm: 17.5 },
    'GSM/EDGE BTS': { claves: ['GSM', 'EDGE'], bwMhz: 0.2, span: 1, sinrMin: 6, mod: 'GMSK', familia: 'GSM', limiteEvm: 7 }
  };

  function coincide(est, claves) {
    const s = String(est || '').toUpperCase();
    return claves.some((k) => s.indexOf(k) >= 0);
  }

  // Busca en el escenario la portadora del estandar en la frecuencia sintonizada y calcula sus metricas.
  function metricasDM(estado) {
    const cfg = cfgDe(estado, 'DIGMOD');
    const info = INFO_DM[cfg.estandar] || INFO_DM['3GPP WCDMA BTS'];
    const f = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const esc = S().escenarioEfectivo();
    const candidatos = esc.emisores.filter((e) => !e.apagado && coincide(e.estandar, info.claves) &&
      Math.abs(e.fcHz - f) <= Math.max(e.tipo === 'cw' ? 0 : e.anchoHz, info.bwMhz * 1e6) / 4);
    const em = candidatos[0];
    const bw = em && em.anchoHz ? em.anchoHz : info.bwMhz * 1e6;
    const total = S().potenciaBanda(f - bw / 2, f + bw / 2);
    const ruido = S().dbmAMw(S().danlDbmHz(estado, f) + 10 * log10(bw));
    const base = { info: info, cfg: cfg, f: f, bw: bw, potenciaCanal: S().mwADbm(total + ruido) };
    if (!em) return Object.assign(base, { sync: false });
    const propia = S().potenciaBanda(f - bw / 2, f + bw / 2, { emisores: [em] });
    const interf = Math.max(0, total - propia);
    const sinr = propia / (interf + ruido);
    const sinrDb = 10 * log10(sinr);
    if (sinrDb < info.sinrMin) return Object.assign(base, { sync: false, sinrDb: sinrDb });
    const rnd = aleatorio(301);
    const evmTx = (em.evmPct || 2.5) / 100;
    const evm = Math.sqrt(evmTx * evmTx + 1 / sinr) * (1 + 0.03 * gauss(rnd));
    const errHz = (em.fcHz + (em.errorFreqHz !== undefined ? em.errorFreqHz : 11.0)) - f + 1.5 * gauss(rnd);
    return Object.assign(base, {
      sync: true, em: em, potencia: S().mwADbm(propia), sinrDb: sinrDb, evm: evm, errHz: errHz,
      rssi: S().mwADbm(total + ruido)
    });
  }

  function fmtEvm(cfg, evm) {
    return cfg.evmDb ? `${dbDeLin(evm).toFixed(1)} dB` : `${(evm * 100).toFixed(2)} %`;
  }
  function fmtErr(cfg, errHz, f) {
    return cfg.errPpm ? `${(errHz / f * 1e6).toFixed(4)} ppm` : `${errHz.toFixed(1)} Hz`;
  }

  function filasResumen(m) {
    const cfg = m.cfg;
    const dbm = (v) => `${v.toFixed(1)} dBm`;
    const filas = [
      ['Center Freq', fmtFreqHz(m.f)],
      ['Channel Power', dbm(m.potenciaCanal)]
    ];
    if (!m.sync) return filas;
    filas.push(['Carrier Freq Error', fmtErr(cfg, m.errHz, m.f)]);
    const em = m.em;
    switch (m.info.familia) {
      case 'WCDMA': {
        const cpich = m.potencia + (em.cpichDb !== undefined ? em.cpichDb : -10);
        filas.push(['Scrambling Code', String(em.codigo !== undefined ? em.codigo : 0)]);
        filas.push(['CPICH Power', cfg.potenciaRel ? `${(cpich - m.potencia).toFixed(1)} dB` : dbm(cpich)]);
        filas.push(['CPICH Ec/Io', `${(cpich - m.rssi).toFixed(1)} dB`]);
        filas.push(['EVM rms', fmtEvm(cfg, m.evm)]);
        filas.push(['Peak Code Domain Err', `${(dbDeLin(m.evm) - 15).toFixed(1)} dB`]);
        break;
      }
      case 'CDMA':
        filas.push(['PN Offset', String(em.pn !== undefined ? em.pn : 0)]);
        filas.push(['Pilot Power', dbm(m.potencia - 7)]);
        filas.push(['Rho', (1 / (1 + m.evm * m.evm)).toFixed(4)]);
        filas.push(['EVM rms', fmtEvm(cfg, m.evm)]);
        break;
      case 'LTE': {
        const nRb = em.nRb || Math.max(6, Math.round((m.bw * 0.9) / 180e3));
        const rsrp = m.potencia - 10 * log10(12 * nRb);
        filas.push(['Cell ID', String(em.cellId !== undefined ? em.cellId : 1)]);
        filas.push(['RSRP', dbm(rsrp)]);
        filas.push(['RSRQ', `${(10 * log10(nRb) + rsrp - m.rssi).toFixed(1)} dB`]);
        filas.push(['SINR', `${m.sinrDb.toFixed(1)} dB`]);
        filas.push(['EVM (PDSCH)', fmtEvm(cfg, m.evm)]);
        filas.push(['Antenna', cfg.antena]);
        break;
      }
      case 'NBIOT': {
        const nrsrp = m.potencia - 10 * log10(12);
        filas.push(['NCell ID', String(em.cellId !== undefined ? em.cellId : 1)]);
        filas.push(['NRSRP', dbm(nrsrp)]);
        filas.push(['NRSRQ', `${(nrsrp - m.rssi).toFixed(1)} dB`]);
        filas.push(['EVM', fmtEvm(cfg, m.evm)]);
        break;
      }
      case 'TDSCDMA':
        filas.push(['Sync DL Code', String(em.codigo !== undefined ? em.codigo : 0)]);
        filas.push(['P-CCPCH RSCP', dbm(m.potencia - 3)]);
        filas.push(['EVM', fmtEvm(cfg, m.evm)]);
        break;
      case 'GSM':
        filas.push(['BSIC', String(em.bsic !== undefined ? em.bsic : 23)]);
        filas.push(['Burst Power', dbm(m.potencia)]);
        filas.push(['Phase Error rms', `${(Math.asin(Math.min(1, m.evm / Math.SQRT2)) * 180 / Math.PI).toFixed(2)} °`]);
        filas.push(['EVM (8PSK)', fmtEvm(cfg, m.evm)]);
        break;
      default:
        filas.push(['EVM', fmtEvm(cfg, m.evm)]);
    }
    filas.push(['SINR', `${m.sinrDb.toFixed(1)} dB`]);
    return filas.filter((f, i, arr) => arr.findIndex((o) => o[0] === f[0]) === i);
  }

  // Canales de codigo WCDMA (SF 128): CPICH, P-CCPCH, PICH y canales de trafico
  function canalesCodigo(em) {
    if (em && Array.isArray(em.codigos)) return em.codigos;
    return [
      { codigo: 0, nombre: 'CPICH', rel: -10 },
      { codigo: 1, nombre: 'P-CCPCH', rel: -12 },
      { codigo: 3, nombre: 'S-CCPCH', rel: -15 },
      { codigo: 16, nombre: 'PICH', rel: -15 },
      { codigo: 40, nombre: 'DPCH', rel: -16 },
      { codigo: 41, nombre: 'DPCH', rel: -17 },
      { codigo: 64, nombre: 'DPCH', rel: -18 },
      { codigo: 90, nombre: 'HS-PDSCH', rel: -13 },
      { codigo: 91, nombre: 'HS-PDSCH', rel: -13 }
    ];
  }

  function dibujarCdp(ctx, g, m) {
    const canales = canalesCodigo(m.em);
    const rnd = aleatorio(77);
    const inactivo = dbDeLin(m.evm) - 21;
    const valores = [];
    for (let c = 0; c < 128; c++) {
      const ch = canales.find((k) => k.codigo === c);
      valores.push(ch ? ch.rel + 0.1 * gauss(rnd) : inactivo + 2 * gauss(rnd));
    }
    const r = { x: g.padLeft, y: g.padTop + 14, w: g.plotW, h: g.plotH - 14 };
    const sup = 0;
    const rango = 50;
    ctx.strokeStyle = '#3f5068';
    ctx.lineWidth = 0.6;
    for (let j = 0; j <= 5; j++) {
      const y = Math.round(r.y + (r.h / 5) * j) + 0.5;
      if (j > 0 && j < 5) { ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke(); }
      texto(ctx, String(sup - 10 * j), r.x - 4, y, { alin: 'right', tam: 7.4, peso: 500 });
    }
    ctx.strokeStyle = '#607594';
    ctx.strokeRect(Math.round(r.x) + 0.5, Math.round(r.y) + 0.5, Math.round(r.w), Math.round(r.h));
    const bw = r.w / 128;
    valores.forEach((v, c) => {
      const h = acotar((v - (sup - rango)) / rango, 0, 1) * r.h;
      const activo = canales.some((k) => k.codigo === c);
      ctx.fillStyle = activo ? '#fde047' : '#38bdf8';
      ctx.fillRect(r.x + c * bw + 0.2, r.y + r.h - h, Math.max(0.8, bw - 0.4), h);
    });
    texto(ctx, 'Code Domain Power (SF 128, dB rel. total)', g.padLeft, g.padTop + 6, { tam: 7.8, color: '#94a3b8' });
    texto(ctx, '0', r.x, g.padTop + g.plotH + 6.5, { tam: 7.4, peso: 500 });
    texto(ctx, '127', r.x + r.w, g.padTop + g.plotH + 6.5, { tam: 7.4, peso: 500, alin: 'right' });
  }

  function dibujarConstelacion(ctx, g, m) {
    const cx = g.padLeft + g.plotW / 2;
    const cy = g.padTop + g.plotH / 2;
    const R = Math.min(g.plotW, g.plotH) / 2 - 8;
    ctx.strokeStyle = '#3f5068';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(cx - R, cy - R, 2 * R, 2 * R);
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    const mod = m.info.mod;
    let ideales = [];
    if (mod === 'QPSK') ideales = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map((p) => [p[0] / Math.SQRT2, p[1] / Math.SQRT2]);
    else if (mod === '8PSK' || mod === 'GMSK') {
      const k = mod === 'GMSK' ? 16 : 8;
      for (let i = 0; i < k; i++) ideales.push([Math.cos((2 * Math.PI * i) / k + Math.PI / 8), Math.sin((2 * Math.PI * i) / k + Math.PI / 8)]);
    } else {
      const lv = [-7, -5, -3, -1, 1, 3, 5, 7];
      const norm = Math.sqrt(42);
      lv.forEach((a) => lv.forEach((b) => ideales.push([a / norm, b / norm])));
    }
    const rnd = aleatorio(505);
    const sigma = m.evm / Math.SQRT2;
    ctx.fillStyle = '#fde047';
    const escala = R * (mod === '64QAM' ? 0.9 / (7 / Math.sqrt(42)) : 0.8);
    for (let i = 0; i < 700; i++) {
      const p = ideales[Math.floor(rnd() * ideales.length)];
      const x = cx + (p[0] + sigma * gauss(rnd)) * escala;
      const y = cy - (p[1] + sigma * gauss(rnd)) * escala;
      ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
    }
    texto(ctx, `Constellation (${mod})`, g.padLeft + 2, g.padTop + 8, { tam: 7.8, color: '#94a3b8' });
    texto(ctx, `EVM: ${fmtEvm(m.cfg, m.evm)}`, g.padLeft + g.plotW - 2, g.padTop + 8, { tam: 7.8, alin: 'right' });
  }

  function dibujarDm(ctx, g, estado) {
    const m = metricasDM(estado);
    const cfg = m.cfg;
    const titulo = `${cfg.estandar} — ${cfg.resultado}`;
    const estadoSync = m.sync ? 'Sync OK' : 'Sync Not Found';
    const colorSync = m.sync ? '#4ade80' : '#f87171';
    if (cfg.resultado === 'Result Summary' || !m.sync) {
      const filas = filasResumen(m);
      if (!m.sync) {
        filas.push(['', '']);
        filas.push(['No ' + cfg.estandar.replace(' BTS', '') + ' carrier at this frequency', '', '#f87171']);
        if (Number.isFinite(m.sinrDb)) filas.push(['SINR', `${m.sinrDb.toFixed(1)} dB`, '#f87171']);
      }
      tabla(ctx, g, titulo, filas, { estado: estadoSync, colorEstado: colorSync });
      return;
    }
    switch (cfg.resultado) {
      case 'Constellation':
        dibujarConstelacion(ctx, g, m);
        break;
      case 'Code Domain Power':
        dibujarCdp(ctx, g, m);
        break;
      case 'CDP Table': {
        const canales = canalesCodigo(m.em);
        tabla(ctx, g, titulo, canales.map((c) => [`${c.nombre}  (code ${c.codigo})`, `${(m.potencia + c.rel).toFixed(1)} dBm`, null, `${c.rel.toFixed(1)} dB`]), { estado: estadoSync, alto: 11 });
        break;
      }
      case 'Scrambling Codes':
      case 'BTS Scanner': {
        const esc = S().escenarioEfectivo();
        const r = rangoHz(estado);
        const lista = esc.emisores.filter((e) => !e.apagado && coincide(e.estandar, m.info.claves) && e.fcHz >= r.inicio - 5e6 && e.fcHz <= r.fin + 5e6);
        tabla(ctx, g, titulo, lista.map((e) => [
          m.info.familia === 'WCDMA' ? `SC ${e.codigo !== undefined ? e.codigo : 0}` : `Cell ID ${e.cellId !== undefined ? e.cellId : 1}`,
          `${S().mwADbm(S().potenciaBanda(e.fcHz - e.anchoHz / 2, e.fcHz + e.anchoHz / 2, { emisores: [e] })).toFixed(1)} dBm`,
          null, fmtFreqHz(e.fcHz)
        ]), { estado: `${lista.length} found` });
        break;
      }
      case 'Limits': {
        const evmPct = m.evm * 100;
        const okEvm = evmPct <= m.info.limiteEvm;
        const ppm = Math.abs(m.errHz / m.f * 1e6);
        const okErr = ppm <= 0.05;
        tabla(ctx, g, titulo, [
          ['EVM', `${evmPct.toFixed(2)} %`, okEvm ? '#4ade80' : '#f87171', `Limit ${m.info.limiteEvm} %  ${okEvm ? 'Pass' : 'Fail'}`],
          ['Carrier Freq Error', `${ppm.toFixed(4)} ppm`, okErr ? '#4ade80' : '#f87171', `Limit 0.05 ppm  ${okErr ? 'Pass' : 'Fail'}`]
        ], { estado: okEvm && okErr ? 'PASS' : 'FAIL', colorEstado: okEvm && okErr ? '#4ade80' : '#f87171' });
        break;
      }
      default:
        aviso(ctx, g, [cfg.resultado, 'Result display not available in this version']);
    }
  }

  // ===================================================================================
  // Fuente de la traza de cada modo (la usa grafica.js)
  // ===================================================================================
  function fuenteTraza(estado) {
    if (!S() || !E()) return null;
    const modo = modoDe(estado);
    switch (modo) {
      case 'NA': {
        const cfg = cfgDe(estado, 'NA');
        if (cfg.medida === 'Vector Voltmeter') return { clave: () => 'NA-vvm', dibujar: dibujarVoltimetro };
        if (cfg.formato === 'Smith Chart') return { clave: (e) => `NA-smith-${zRef(cfgDe(e, 'NA'))}`, dibujar: dibujarSmith, niveles: nivelesSmith };
        if (cfg.formato === 'Magnitude + Phase') return { clave: () => 'NA-magfase', dibujar: dibujarMagFase };
        return fuenteNa;
      }
      case 'DTF': {
        const sub = cfgDe(estado, 'DTF').submodo;
        if (sub === 'Spectrum') return null;
        return sub === 'Reflection' ? fuenteDtfReflexion : fuenteDtf;
      }
      case 'PM': return { clave: () => 'PM', dibujar: dibujarPm };
      case 'RX': return cfgDe(estado, 'RX').submodo === 'Scan' ? fuenteRxScan : { clave: () => 'RX-fixed', dibujar: dibujarRxFijo };
      case 'IA': return cfgDe(estado, 'IA').vista === 'Spectrogram' ? fuenteEspectrograma : null;
      case 'MAPS': return { clave: () => 'MAPS', dibujar: dibujarMapas };
      case 'DIGMOD': return cfgDe(estado, 'DIGMOD').resultado === 'Spectrum Overview' ? null : { clave: () => 'DM', dibujar: dibujarDm };
      // Spectrum: Zero Span y espectrograma los aporta js/medidas.js
      default: return global.FSH4Medidas ? global.FSH4Medidas.fuente(estado) : null;
    }
  }

  // ---------- Cabecera, pie y barra superior ----------
  function barraSuperior(estado) {
    const modo = modoDe(estado);
    if (modo === 'SPECTRUM') return null;
    const cfg = cfgDe(estado, modo);
    switch (modo) {
      case 'NA': return { modo: NOMBRES.NA, estandar: `${cfg.medida} · ${nombreResultado(cfg)}` };
      case 'DTF': return { modo: NOMBRES.DTF, estandar: `${cfg.submodo} · ${modeloCable(cfg).nombre}` };
      case 'RX': return { modo: NOMBRES.RX, estandar: cfg.submodo === 'Scan' ? 'Freq Scan' : 'Fixed Freq' };
      case 'IA': return { modo: NOMBRES.IA, estandar: cfg.vista };
      case 'MAPS': return { modo: NOMBRES.MAPS, estandar: cfg.medida };
      case 'DIGMOD': return { modo: NOMBRES.DIGMOD, estandar: cfg.estandar };
      default: return { modo: NOMBRES[modo], estandar: '' };
    }
  }

  function cabecera(estado) {
    const modo = modoDe(estado);
    const att = `Att: ${Number(estado.atenuacionDb) || 0} dB${estado.preamp ? ' Preamp' : ''}`;
    const refDb = `Ref: ${Number(estado.referenciaDbm).toFixed(1)} dB`;
    const cfg = cfgDe(estado, modo);
    switch (modo) {
      case 'NA': {
        const cal = calValida(cfg, rangoHz(estado));
        return [refDb, `TG Att: ${cfg.tgAttDb} dB`, `Meas BW: ${cfg.medBw}`, `TG: ${cfg.tgPotencia}`, `${cal ? 'Cal: ' + cfg.calMetodo : 'Uncal'}`,
          `Format: ${cfg.formato}`, `Trace: ${estado.modoTraza}`, `${nombreResultado(cfg)}`];
      }
      case 'DTF': {
        if (cfg.submodo === 'Spectrum') return null;
        const m = modeloCable(cfg);
        return [refDb, `TG Att: ${cfg.tgAttDb} dB`, `Cable: ${cfg.cable || 'none'}`, `Vel: ${m.velocidad.toFixed(2)}`, cfg.calibrado ? 'Cal: Full 1-Port' : 'Uncal',
          `Format: ${cfg.formato}`, `Trace: ${estado.modoTraza}`, `Length: ${cfg.longitudM} m`];
      }
      case 'PM':
        return [`Unit: ${cfg.unidad}`, `RF Att: ${cfg.rfAtt}`, `Ch BW: ${Number(estado.anchoCanalMhz)} MHz`, `Offset: ${Number(cfg.offsetDb).toFixed(1)} dB`,
          `MT: ${cfg.tiempoMs} ms`, cfg.cero ? 'Zero: OK' : 'Zero: -', '', ''];
      case 'RX':
        return [`Ref: ${Number(estado.referenciaDbm).toFixed(1)} dBm`, att, `RBW: ${cfg.rbw}`, `Det: ${cfg.detector}`, `MT: ${cfg.tiempoMs} ms`,
          cfg.submodo === 'Scan' ? `Trace: ${estado.modoTraza}` : 'Fixed Freq', cfg.submodo === 'Scan' ? `Step: ${cfg.pasoMhz} MHz` : '', cfg.isotropica ? 'Isotropic' : ''];
      case 'MAPS':
        return [`Ref: ${Number(estado.referenciaDbm).toFixed(1)} dBm`, att, `Mode: ${cfg.medida}`, 'GPS: off', `Zoom: ${cfg.zoom}`, '', '', ''];
      case 'DIGMOD':
        // Spectrum Overview: misma pantalla que el modo Spectrum (manual 11.2)
        if (cfg.resultado === 'Spectrum Overview') return null;
        return [`Ref: ${Number(estado.referenciaDbm).toFixed(1)} dBm`, att, `Std: ${cfg.estandar.replace(' BTS', '')}`, `Result: ${cfg.resultado}`,
          cfg.estandar.indexOf('LTE') >= 0 ? `Ant: ${cfg.antena}` : '', '', '', ''];
      default:
        return null;
    }
  }

  function pie(estado) {
    const modo = modoDe(estado);
    const f = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const cfg = cfgDe(estado, modo);
    switch (modo) {
      case 'PM': return [`Freq: ${fmtFreqHz(f)}`, `Ch BW: ${fmtFreqHz((Number(estado.anchoCanalMhz) || 0) * 1e6)}`];
      case 'RX':
        return cfg.submodo === 'Scan'
          ? [`Start: ${fmtFreqHz(cfg.inicioMhz * 1e6)}`, `Stop: ${fmtFreqHz(cfg.finMhz * 1e6)}`]
          : [`Freq: ${fmtFreqHz(f)}`, `RBW: ${cfg.rbw}`];
      case 'DTF':
        return cfg.submodo === 'DTF' ? [`Center: ${fmtFreqHz(f)}`, `Span: ${fmtFreqHz(rangoHz(estado).span)}`] : null;
      case 'DIGMOD':
        if (cfg.resultado === 'Spectrum Overview') return null;
        return [`Center: ${fmtFreqHz(f)}`, cfg.estandar];
      case 'MAPS':
        return [`Center: ${fmtFreqHz(f)}`, `Zoom ${cfg.zoom}`];
      default: return modo === 'SPECTRUM' && global.FSH4Medidas ? global.FSH4Medidas.pie(estado) : null;
    }
  }

  // ===================================================================================
  // Menus, softkeys, desplegables y parametros
  // ===================================================================================
  function opcionesMarcadas(lista, actual) {
    return lista.map((o) => `${marca(o === actual)} ${o}`);
  }
  function sinMarca(op) { return String(op).replace(/^\[[X ]\]\s*/, ''); }
  function refrescarTrazas() { if (G()) G().reiniciarTrazas(); }

  // ---------- Asistente de calibracion con el kit R&S FSH-Z28 / FSH-Z29 (manual 9.2.1.3) ----------
  // Primero confirma el kit elegido en "Select Calkit"; despues pide cada estandar en su puerto
  // y solo lo mide (Continue) si es el que esta roscado. Lo conectado se elige en el generador.
  function nombreKit(cfg) { return (S().KITS_CAL[cfg.calKit] || S().KITS_CAL['FSH-Z29']).nombre; }
  function abrirSelectorKit(cfg, api) {
    const nombres = Object.keys(S().KITS_CAL).map((k) => S().KITS_CAL[k].nombre);
    api.abrirSub('CAL_KIT', 'Select Calkit', opcionesMarcadas(nombres, nombreKit(cfg)), '');
  }
  const P1 = (e) => ({ estandar: e, puerto: 1 });
  const P2 = (e) => ({ estandar: e, puerto: 2 });
  const THRU = { estandar: 'Through', puerto: 0 };
  function pasosCalibracion(metodo) {
    if (metodo === 'Full 2-Port') return [P1('Open'), P2('Open'), P1('Short'), P2('Short'), P1('Load'), P2('Load'), THRU];
    if (metodo === 'Normalize Transmission') return [THRU];
    if (metodo === 'Normalize Reflection') return [P1('Short')];
    if (metodo === 'Normalize Refl + Trans') return [P1('Short'), THRU];
    return [P1('Open'), P1('Short'), P1('Load')];   // Full 1-Port Port 1 y DTF
  }
  function textoPaso(p) {
    if (p.estandar === 'Through') return 'Connect a "Through" from port 1 to port 2';
    return `Connect the "${p.estandar}"${p.estandar === 'Load' ? ' (50 \u03a9)' : ''} to port ${p.puerto}`;
  }
  let asistente = null;   // { modo, metodo, pasos, i (-1: confirmar el kit), inicioHz, finHz }
  function asistenteActivo() { return !!asistente && !!E().obtener().dialogo; }
  function mostrarDialogo(error) {
    const a = asistente;
    const cfgNa = cfgDe(E().obtener(), 'NA');
    const kit = nombreKit(cfgNa);
    const lineas = a.i < 0
      ? [`Calibration kit: ${kit}`, 'Press "Continue" to confirm the kit,', 'or "Cancel" and use Select Calkit.']
      : [`Step ${a.i + 1} of ${a.pasos.length}: ${textoPaso(a.pasos[a.i])}.`, 'Then press "Continue".', `Calibration kit: ${kit}`];
    const k = S().KITS_CAL[cfgNa.calKit];
    if (k && a.finHz > k.maxHz + 1) lineas.push(`Warning: ${kit} is specified up to ${(k.maxHz / 1e9).toFixed(1)} GHz`);
    E().actualizar({ dialogo: { titulo: a.modo === 'DTF' ? 'Calibrate (Open, Short, Load)' : a.metodo, lineas, error: error || '' } });
  }
  function iniciarAsistente(modo, metodo, estado, api) {
    const r = rangoHz(estado);
    asistente = { modo, metodo, pasos: pasosCalibracion(modo === 'DTF' ? '' : metodo), i: -1, inicioHz: r.inicio, finHz: r.fin };
    api.aplicarMenu('CAL_WIZ');
    mostrarDialogo('');
  }
  function cerrarAsistente(api, menu) {
    asistente = null;
    E().actualizar({ dialogo: null });
    api.aplicarMenu(menu);
  }
  function cancelarAsistente(api) {
    const menu = asistente && asistente.modo === 'DTF' ? 'DTF_MEAS' : 'NA_MEAS';
    cerrarAsistente(api, menu);
    api.mensaje('Calibration Aborted');
  }
  // Mensaje si el estandar pedido no es el conectado (vacio si es el correcto)
  function errorConexion(p) {
    const k = S().conexionCal();
    const kitFis = S().KITS_CAL[k.kit].nombre;
    const kitCfg = nombreKit(cfgDe(E().obtener(), 'NA'));
    const nombre = p.estandar === 'Through' ? 'Through' : `${p.estandar.toUpperCase()} of the ${kitCfg}`;
    const dondeTxt = p.estandar === 'Through' ? 'between port 1 and port 2' : `to port ${p.puerto}`;
    if (k.estandar !== p.estandar || (p.estandar !== 'Through' && k.puerto !== p.puerto)) return `Error: connect the ${nombre} ${dondeTxt}`;
    if (p.estandar !== 'Through' && kitFis !== kitCfg) return `Error: ${kitFis} connected, but Calkit is ${kitCfg}`;
    return '';
  }
  function continuarAsistente(estado, api) {
    if (!asistenteActivo()) { cerrarAsistente(api, 'NA_MEAS'); return; }
    const a = asistente;
    if (a.i >= 0) {
      const err = errorConexion(a.pasos[a.i]);
      if (err) { mostrarDialogo(err); return; }
    }
    a.i += 1;
    if (a.i < a.pasos.length) { mostrarDialogo(''); return; }
    // Todos los estandares medidos: calibracion terminada
    if (a.modo === 'DTF') {
      const cfg = cfgDe(estado, 'DTF');
      cfg.calibrado = true;
      cfg.calGuardada = true;
      cerrarAsistente(api, 'DTF_MEAS');
      api.mensaje('Open, Short, Load: Calibration Done');
    } else {
      const cfg = cfgDe(estado, 'NA');
      Object.assign(cfg, { calibrado: true, calMetodo: a.metodo.replace('Normalize ', 'Norm '), calInicioHz: a.inicioHz, calFinHz: a.finHz });
      cerrarAsistente(api, 'NA_MEAS');
      api.mensaje(`${a.metodo}: Calibration Done`);
    }
    refrescarTrazas();
  }

  const menus = {
    MODE: { titulo: 'Mode', softkeys: ['Spectrum', 'Network\nAnalyzer', 'DigMod\nAnalyzer', 'Distance\nto Fault', 'Power\nMeter', 'Receiver /\nInterf.'], activaIndice: 0 },
    MOD_AMPT: { titulo: 'Amplitude', softkeys: ['Ref', 'Range', 'Unit', 'Ref Pos', 'RF Att', 'TG\nSettings'], activaIndice: 0, parametroExt: 'modRef' },
    NA_MEAS: { titulo: 'Network Analyzer', softkeys: ['Meas\nMode', 'Calibration', 'Result\nDisplay', 'Format', 'Select\nTrace', 'Option'], activaIndice: 0 },
    // TRACE > Zoom de la carta de Smith (manual 9.5.1.1)
    // Asistente de calibracion (manual 9.2.1.3): confirma el kit y pide cada estandar
    CAL_WIZ: { titulo: 'Calibration', softkeys: ['', '', '', '', 'Cancel', 'Continue'], activaIndice: 5 },
    NA_ZOOM: { titulo: 'Zoom', softkeys: ['Zoom\nFactor', 'Move X', 'Move Y', 'Zoom\nActive', '', ''], activaIndice: 0 },
    NA_BW: { titulo: 'Bandwidth', softkeys: ['Meas\nBW', '', '', '', '', ''], activaIndice: 0 },
    DTF_MEAS: { titulo: 'Distance to Fault', softkeys: ['Meas\nMode', 'Calibrate', 'Format', 'Cable\nConfig', 'Cable\nLength', 'View DTF\nList'], activaIndice: 0 },
    PM_MEAS: { titulo: 'Power Meter', softkeys: ['', 'Freq', 'Unit', 'Zero', '►Ref', 'Channel\nBW'], activaIndice: 1 },
    PM_FREQ: { titulo: 'Frequency', softkeys: ['Freq', '', '', '', '', 'Freq\nMode'], activaIndice: 0, parametroExt: 'frecuenciaCentroGhz' },
    PM_AMPT: { titulo: 'Amplitude', softkeys: ['Unit', 'Offset', 'RF Att/\nAmp', '', '', ''], activaIndice: 0 },
    PM_SWEEP: { titulo: 'Sweep', softkeys: ['Meas\nTime', '', '', '', '', ''], activaIndice: 0, parametroExt: 'pmTiempo' },
    RX_MEAS: { titulo: 'Receiver', softkeys: ['Fixed\nFreq', 'Freq\nScan', 'Detector', 'Isotropic\nAntenna', '', ''], activaIndice: 0 },
    RX_FREQ: { titulo: 'Frequency', softkeys: ['Freq', 'Scan\nStart', 'Scan\nStop', 'Scan\nStep', '', ''], activaIndice: 0, parametroExt: 'frecuenciaCentroGhz' },
    RX_BW: { titulo: 'Bandwidth', softkeys: ['RBW', '', '', '', '', ''], activaIndice: 0 },
    RX_SWEEP: { titulo: 'Sweep', softkeys: ['Meas\nTime', '', '', '', '', ''], activaIndice: 0, parametroExt: 'rxTiempo' },
    IA_MEAS: { titulo: 'Interference Analyzer', softkeys: ['Spectrum', 'Spectro-\ngram', 'Diff\nMode', 'Store\nRef', 'Clear\nHistory', 'Spgm\nSettings'], activaIndice: 1 },
    MAPS_MEAS: { titulo: 'Maps', softkeys: ['Meas\nMode', 'GPS\nPosition', 'Zoom In', 'Zoom Out', 'Settings', 'Map'], activaIndice: 0 },
    DM_MEAS: { titulo: 'Digital Modulation', softkeys: ['Result\nDisplay', 'Display\nSettings', 'Level\nAdjust', 'Signal\nSettings', 'Power\nSettings', 'Antenna\nSettings'], activaIndice: 0 }
  };

  function formatosNa(cfg) {
    if (cfg.medida === 'Scalar') return esReflexion(cfg) ? ['Magnitude', 'VSWR', 'Reflection Coefficient', 'Cable Loss'] : ['Magnitude'];
    return esReflexion(cfg)
      ? ['Magnitude', 'Phase', 'Magnitude + Phase', 'VSWR', 'Reflection Coefficient', 'Smith Chart', 'Cable Loss', 'Group Delay', 'Electrical Length']
      : ['Magnitude', 'Phase', 'Magnitude + Phase', 'Group Delay', 'Electrical Length'];   // Smith: solo reflexion (manual 9.5.1)
  }

  function resultadosNa(cfg) {
    const claves = cfg.medida === 'Scalar' ? ['S11', 'S21'] : ['S11', 'S21', 'S22', 'S12'];
    return claves.map((k) => `${marca(cfg.resultado === k)} ${cfg.textosS ? NOMBRES_RESULTADO[k][1] : NOMBRES_RESULTADO[k][0]}`);
  }

  function resultadosDm(cfg) {
    const info = INFO_DM[cfg.estandar] || INFO_DM['3GPP WCDMA BTS'];
    if (info.familia === 'WCDMA') return ['Result Summary', 'Spectrum Overview', 'Isotropic Antenna', 'Scrambling Codes', 'Code Domain Power', 'CDP Table', 'Limits'];
    if (info.familia === 'LTE') return ['Result Summary', 'Spectrum Overview', 'Constellation', 'Resource Allocations', 'BTS Scanner', 'Isotropic Antenna', 'Limits'];
    return ['Result Summary', 'Spectrum Overview', 'Constellation', 'Limits'];
  }

  // Rangos del eje en NA/DTF (manual cap. 13, menu AMPT de DTF)
  const RANGOS_DB = ['Auto Scale', '150 dB', '130 dB', '120 dB', '100 dB', '50 dB', '30 dB', '20 dB', '10 dB', '5 dB', '3 dB', '2 dB', '1 dB', 'Manual Range...'];
  const RANGOS_VSWR = ['1 - 1.5', '1 - 2', '1 - 6', '1 - 10', '1 - 20'];
  const RANGOS_RHO = ['0 - 1', '0 - 0.5', '0 - 0.2', '0 - 0.1'];

  function cfgEje(estado) {
    const modo = modoDe(estado);
    return cfgDe(estado, modo === 'DTF' ? 'DTF' : 'NA');
  }

  function autoEscala(estado) {
    const t = G().capturarTrazaActual();
    let max = -Infinity;
    let min = Infinity;
    t.forEach((v) => { if (v > max) max = v; if (v < min) min = v; });
    const ref = Math.ceil((max + 2) / 5) * 5;
    const necesario = (ref - min) * 1.1;
    const opciones = [1, 2, 3, 5, 10, 20, 30, 50, 100, 120, 130, 150];
    const rango = opciones.find((o) => o >= necesario) || 150;
    E().actualizar({ referenciaDbm: ref, rangoVerticalDb: rango, refPosicion: 10, estadoBarridoTexto: 'Auto Scale' });
  }

  const softkeys = {
    CAL_WIZ: (idx, estado, api) => {
      if (idx === 4) cancelarAsistente(api);
      else if (idx === 5) continuarAsistente(estado, api);
    },
    NA_ZOOM: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'NA');
      if (idx === 0) api.abrirSub('NA_ZFACT', 'Zoom Factor', opcionesMarcadas(ZOOMS_SMITH, `${zoomSmith(cfg).factor}x`), '');
      else if (idx === 1) api.abrirCampo('naZoomX');
      else if (idx === 2) api.abrirCampo('naZoomY');
      else if (idx === 3) {
        cfg.zoomOn = !cfg.zoomOn;
        api.mensaje(cfg.zoomOn ? `Zoom ${zoomSmith(cfg).factor}x` : 'Zoom Off');
      }
    },
    MODE: (idx, estado, api) => {
      if (idx === 0) activar('SPECTRUM');
      else if (idx === 1) activar('NA');
      else if (idx === 2) api.abrirSub('MODE_DM', 'DigMod Analyzer', ESTANDARES_DM, modoDe(estado) === 'DIGMOD' ? cfgDe(estado, 'DIGMOD').estandar : '');
      else if (idx === 3) activar('DTF');
      else if (idx === 4) activar('PM');
      else if (idx === 5) api.abrirSub('MODE_RI', 'Receiver / Interference', ['Receiver Mode', 'Interference Analyzer', 'Maps'], '');
    },

    MOD_AMPT: (idx, estado, api) => {
      const cfg = cfgEje(estado);
      const formato = cfg.formato;
      if (idx === 0) {
        api.abrirCampo('modRef');
      } else if (idx === 1) {
        if (formato === 'VSWR') api.abrirSub('MOD_RANGO_VSWR', 'Range', RANGOS_VSWR, `1 - ${cfg.vswrTop}`);
        else if (formato === 'Reflection Coefficient') api.abrirSub('MOD_RANGO_RHO', 'Range', RANGOS_RHO, `0 - ${cfg.rhoTop}`);
        else if (['Phase', 'Group Delay', 'Electrical Length'].indexOf(formato) >= 0) api.mensaje(`Range fixed for ${formato}`);
        else api.abrirSub('MOD_RANGO', 'Range', RANGOS_DB, `${Number(estado.rangoVerticalDb)} dB`);
      } else if (idx === 2) {
        api.mensaje(`Unit set by format (${formato})`);
      } else if (idx === 3) {
        api.abrirCampo('modRefPos');
      } else if (idx === 4) {
        api.abrirCampo('atenuacionDb');
      } else if (idx === 5) {
        api.abrirSub('MOD_TG', 'TG Settings', ['TG Attenuation...', `${marca(cfg.tgPotencia === 'High')} TG Power High`, `${marca(cfg.tgPotencia === 'Low')} TG Power Low`], '');
      }
    },

    NA_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'NA');
      if (idx === 0) api.abrirSub('NA_MODO', 'Meas Mode', opcionesMarcadas(['Scalar', 'Vector', 'Vector Voltmeter'], cfg.medida), '');
      else if (idx === 1) {
        const lista = cfg.medida === 'Scalar'
          ? ['Normalize Transmission', 'Normalize Reflection', 'Normalize Refl + Trans']
          : ['Full 2-Port', 'Full 1-Port Port 1', 'Normalize Transmission', 'Normalize Reflection',
            `Offset Length Port 1: ${fmtLongitud(cfg.offsetP1M)}`, `Offset Length Port 2: ${fmtLongitud(cfg.offsetP2M)}`];
        api.abrirSub('NA_CAL', 'Calibration', lista.concat([`Select Calkit [${nombreKit(cfg)}]`, 'Delete Calibration']), '');
      } else if (idx === 2) api.abrirSub('NA_RES', 'Result Display', resultadosNa(cfg), '');
      else if (idx === 3) api.abrirSub('NA_FMT', 'Format', opcionesMarcadas(formatosNa(cfg), cfg.formato), '');
      else if (idx === 4) api.abrirSub('NA_TRAZA', 'Select Trace', opcionesMarcadas(['Trace 1', 'Trace 2'], `Trace ${cfg.trazaSel}`), '');
      else if (idx === 5) api.abrirSub('NA_OPC', 'Option', [`${marca(!cfg.textosS)} Menu Texts Standard`, `${marca(cfg.textosS)} Menu Texts S-Parameters`], '');
    },

    NA_BW: (idx, estado, api) => {
      if (idx === 0) api.abrirSub('NA_MEDBW', 'Meas BW', opcionesMarcadas(['100 Hz', '1 kHz', '10 kHz', '100 kHz'], cfgDe(estado, 'NA').medBw), '');
    },

    DTF_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'DTF');
      if (idx === 0) api.abrirSub('DTF_MODO', 'Meas Mode', opcionesMarcadas(['DTF', 'Reflection', 'Spectrum', 'Port', 'Waveguide'], cfg.submodo), '');
      else if (idx === 1) api.abrirSub('DTF_CAL', 'Calibrate', ['Calibrate (Open, Short, Load)', 'Restore Calibration', `Select Calkit [${nombreKit(cfgDe(estado, 'NA'))}]`], '');
      else if (idx === 2) api.abrirSub('DTF_FMT', 'Format', opcionesMarcadas(['Magnitude', 'VSWR', 'Reflection Coefficient', 'Cable Loss'], cfg.formato), '');
      else if (idx === 3) api.abrirSub('DTF_CABLE', 'Cable Config', ['Select Cable Model...', 'Deselect Cable Model', 'Define User Model...', `${marca(cfg.cable === 'Usuario')} User Model`, 'Cutoff Frequency...'], '');
      else if (idx === 4) api.abrirCampo('dtfLongitud');
      else if (idx === 5) abrirListaDtf(estado, api);
    },

    PM_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'PM');
      if (idx === 1) api.abrirCampo('frecuenciaCentroGhz');
      else if (idx === 2) api.abrirSub('PM_UNIDAD', 'Unit', opcionesMarcadas(['dBm', 'W', 'dB Rel'], cfg.unidad), '');
      else if (idx === 3) { cfg.cero = true; api.mensaje('Zeroing... Zero OK'); }
      else if (idx === 4) {
        const l = lecturaPm(estado);
        cfg.refDbm = Number(l.dbm.toFixed(2));
        cfg.unidad = 'dB Rel';
        api.mensaje(`Reference: ${cfg.refDbm.toFixed(2)} dBm`);
      } else if (idx === 5) api.abrirCampo('anchoCanalMhz');
    },

    PM_FREQ: (idx, estado, api) => {
      if (idx === 0) api.abrirCampo('frecuenciaCentroGhz');
      else if (idx === 5) api.abrirSub('PM_FMODO', 'Freq Mode', opcionesMarcadas(['Frequency', 'Channel Table'], cfgDe(estado, 'PM').freqModo), '');
    },

    PM_AMPT: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'PM');
      if (idx === 0) api.abrirSub('PM_UNIDAD', 'Unit', opcionesMarcadas(['dBm', 'W', 'dB Rel'], cfg.unidad), '');
      else if (idx === 1) api.abrirCampo('pmOffset');
      else if (idx === 2) api.abrirSub('PM_ATT', 'RF Att/Amp', [`${marca(cfg.rfAtt === 'Man 0 dB')} Man 0 dB`, `${marca(cfg.rfAtt === 'Auto')} Auto`, `${marca(estado.preamp)} Preamp On`, `${marca(!estado.preamp)} Preamp Off`], '');
    },

    PM_SWEEP: (idx, estado, api) => { if (idx === 0) api.abrirCampo('pmTiempo'); },

    RX_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'RX');
      if (idx === 0) { cfg.submodo = 'Fixed'; refrescarTrazas(); api.abrirCampo('frecuenciaCentroGhz'); }
      else if (idx === 1) { cfg.submodo = 'Scan'; refrescarTrazas(); api.mensaje(`Scan: ${canalesRx(cfg).length} channels`); }
      else if (idx === 2) api.abrirSub('RX_DET', 'Detector', opcionesMarcadas(DET_RX, cfg.detector), '');
      else if (idx === 3) { cfg.isotropica = !cfg.isotropica; api.mensaje(cfg.isotropica ? 'Isotropic Antenna: not connected' : 'Isotropic Antenna Off'); }
    },

    RX_FREQ: (idx, estado, api) => {
      const p = ['frecuenciaCentroGhz', 'rxInicio', 'rxFin', 'rxPaso'][idx];
      if (p) api.abrirCampo(p);
    },

    RX_BW: (idx, estado, api) => {
      if (idx === 0) api.abrirSub('RX_RBW', 'RBW', opcionesMarcadas(RBW_RX, cfgDe(estado, 'RX').rbw), '');
    },

    RX_SWEEP: (idx, estado, api) => { if (idx === 0) api.abrirCampo('rxTiempo'); },

    IA_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'IA');
      if (idx === 0) { cfg.vista = 'Spectrum'; refrescarTrazas(); }
      else if (idx === 1) { cfg.vista = 'Spectrogram'; refrescarTrazas(); }
      else if (idx === 2) {
        // Modo diferencia: traza actual menos la de referencia (memoria)
        if (estado.traceMath === 'Trace-Memory') {
          api.actualizar({ traceMath: 'Off' });
          api.mensaje('Diff Mode Off');
        } else {
          if (!Array.isArray(estado.trazaMemoria)) api.actualizar({ trazaMemoria: G().capturarTrazaActual().slice() });
          cfg.vista = 'Spectrum';
          api.actualizar({ traceMath: 'Trace-Memory', mostrarMemoria: false });
          api.mensaje('Diff Mode: Trace - Reference');
        }
        refrescarTrazas();
      } else if (idx === 3) {
        api.actualizar({ trazaMemoria: G().capturarTrazaActual().slice() });
        api.mensaje('Reference Stored');
      } else if (idx === 4) {
        espectrogramaIA.limpiar();
        api.mensaje('Spectrogram Cleared');
      } else if (idx === 5) abrirAjustesEspectrograma(api);
    },

    MAPS_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'MAPS');
      if (idx === 0) api.abrirSub('MAPS_MODO', 'Meas Mode', opcionesMarcadas(['Triangulation', 'Geotagging', 'Indoor Mapping'], cfg.medida), '');
      else if (idx === 1) api.mensaje('GPS: No Receiver Connected');
      else if (idx === 2) cfg.zoom = Math.min(18, cfg.zoom + 1);
      else if (idx === 3) cfg.zoom = Math.max(1, cfg.zoom - 1);
      else if (idx === 4) api.abrirSub('INFO', 'Settings', ['Map: none loaded', 'GPS: off', 'Antenna: none'], '');
      else if (idx === 5) api.mensaje('No Map Loaded (use R&S InstrumentView)');
    },

    DM_MEAS: (idx, estado, api) => {
      const cfg = cfgDe(estado, 'DIGMOD');
      const info = INFO_DM[cfg.estandar];
      if (idx === 0) api.abrirSub('DM_RES', 'Result Display', opcionesMarcadas(resultadosDm(cfg), cfg.resultado), '');
      else if (idx === 1) {
        api.abrirSub('DM_DISP', 'Display Settings', [`${marca(!cfg.evmDb)} EVM in %`, `${marca(cfg.evmDb)} EVM in dB`,
          `${marca(!cfg.errPpm)} Carrier Freq Error in Hz`, `${marca(cfg.errPpm)} Carrier Freq Error in ppm`], '');
      } else if (idx === 2) {
        const m = metricasDM(estado);
        const ref = acotar(Math.ceil(m.potenciaCanal + 10), -80, 30);
        api.actualizar({ referenciaDbm: ref });
        api.mensaje(`Level Adjusted: Ref ${ref} dBm`);
      } else if (idx === 3) {
        const filas = info.familia === 'LTE'
          ? [`Channel BW: ${info.bwMhz} MHz`, 'Cyclic Prefix: Auto', 'Cell ID: Auto', `Modulation: ${info.mod}`]
          : info.familia === 'WCDMA'
            ? ['Scrambling Code: Auto', 'Antenna Diversity: Off', 'S-CCPCH: Auto']
            : [`Channel BW: ${info.bwMhz} MHz`, 'Code / Cell: Auto'];
        api.abrirSub('INFO', 'Signal Settings', filas, '');
      } else if (idx === 4) {
        if (info.familia !== 'WCDMA') api.mensaje('Power Settings: WCDMA only');
        else api.abrirSub('DM_POT', 'Power Settings', [`${marca(!cfg.potenciaRel)} Absolute (dBm)`, `${marca(cfg.potenciaRel)} Relative to Total`], '');
      } else if (idx === 5) {
        if (info.familia !== 'LTE') api.mensaje('Antenna Settings: LTE only');
        else api.abrirSub('DM_ANT', 'Antenna Settings', opcionesMarcadas(['SISO', 'MIMO 2x2', 'MIMO 4x4'], cfg.antena), '');
      }
    }
  };

  function abrirListaDtf(estado, api) {
    const cfg = cfgDe(estado, 'DTF');
    const lista = listaDtf(estado);
    const filas = lista.length
      ? lista.map((r, i) => `${i + 1}: ${r.x.toFixed(2)} m   RL ${(-dbDeLin(r.mag)).toFixed(1)} dB   VSWR ${valorFormato('VSWR', r.mag).toFixed(2)}`)
      : ['No peaks above threshold'];
    api.abrirSub('DTF_LISTA', `DTF List (Threshold ${cfg.umbralDb} dB)`, filas.concat(['Threshold...', 'Exit']), '');
  }

  // Spectrogram Settings (manual 5.1.11.3): referencia y rango de la escala de colores
  const AJUSTES_SPGM = ['Spectrogram Reference Level', 'Spectrogram Level Range'];
  function abrirAjustesEspectrograma(api) { api.abrirSub('SPGM_SET', 'Spectrogram Settings', AJUSTES_SPGM, ''); }

  const submenus = {
    SPGM_SET: (op, sub, estado, api) => api.abrirCampo(op === AJUSTES_SPGM[1] ? 'spgmRango' : 'spgmRef'),
    MODE_DM: (op) => {
      const info = INFO_DM[op];
      const est = E().obtener();
      const yaEnDm = modoDe(est) === 'DIGMOD';
      activar('DIGMOD', { estandar: op, resultado: 'Result Summary' });
      E().actualizar({ estandarActivo: op, anchoCanalMhz: info.bwMhz, spanMhz: yaEnDm ? E().obtener().spanMhz : info.span });
    },
    MODE_RI: (op) => {
      if (op === 'Receiver Mode') activar('RX');
      else if (op === 'Interference Analyzer') activar('IA');
      else activar('MAPS');
    },
    MOD_RANGO: (op, sub, estado, api) => {
      if (op === 'Auto Scale') autoEscala(estado);
      else if (op === 'Manual Range...') api.abrirCampo('rangoVerticalDb');
      else api.actualizar({ rangoVerticalDb: parseFloat(op) });
    },
    MOD_RANGO_VSWR: (op, sub, estado) => { cfgEje(estado).vswrTop = parseFloat(op.split('-')[1]); },
    MOD_RANGO_RHO: (op, sub, estado) => { cfgEje(estado).rhoTop = parseFloat(op.split('-')[1]); },
    MOD_TG: (op, sub, estado, api) => {
      const cfg = cfgEje(estado);
      if (op === 'TG Attenuation...') api.abrirCampo('tgAtt');
      else cfg.tgPotencia = sinMarca(op).indexOf('High') >= 0 ? 'High' : 'Low';
      refrescarTrazas();
    },
    NA_MODO: (op, sub, estado) => {
      const cfg = cfgDe(estado, 'NA');
      cfg.medida = sinMarca(op);
      if (formatosNa(cfg).indexOf(cfg.formato) < 0) cfg.formato = 'Magnitude';
      if (cfg.medida === 'Scalar' && (cfg.resultado === 'S22' || cfg.resultado === 'S12')) cfg.resultado = 'S11';
      refrescarTrazas();
    },
    NA_CAL: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'NA');
      if (/^Offset Length Port/.test(op)) {
        api.abrirCampo(/Port 2/.test(op) ? 'naOff2' : 'naOff1');
        return;
      }
      if (/^Select Calkit/.test(op)) { abrirSelectorKit(cfg, api); return; }
      if (op === 'Delete Calibration') {
        cfg.calibrado = false;
        cfg.calMetodo = '';
        api.mensaje('Calibration Deleted');
        refrescarTrazas();
        return;
      }
      iniciarAsistente('NA', op, estado, api);
    },
    CAL_KIT: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'NA');
      const id = Object.keys(S().KITS_CAL).find((k) => S().KITS_CAL[k].nombre === sinMarca(op));
      if (id) cfg.calKit = id;
      api.mensaje(`Calkit: ${nombreKit(cfg)}`);
    },
    NA_RES: (op, sub, estado) => {
      const cfg = cfgDe(estado, 'NA');
      const t = sinMarca(op);
      Object.keys(NOMBRES_RESULTADO).forEach((k) => {
        if (NOMBRES_RESULTADO[k].indexOf(t) >= 0) cfg.resultado = k;
      });
      if (formatosNa(cfg).indexOf(cfg.formato) < 0) cfg.formato = 'Magnitude';
      refrescarTrazas();
    },
    NA_FMT: (op, sub, estado) => {
      const cfg = cfgDe(estado, 'NA');
      cfg.formato = sinMarca(op);
      refrescarTrazas();
    },
    NA_TRAZA: (op, sub, estado, api) => {
      cfgDe(estado, 'NA').trazaSel = sinMarca(op) === 'Trace 2' ? 2 : 1;
      api.mensaje(`${sinMarca(op)} selected`);
    },
    NA_OPC: (op, sub, estado) => { cfgDe(estado, 'NA').textosS = sinMarca(op).indexOf('S-Parameters') >= 0; },
    NA_ZFACT: (op, sub, estado) => { cfgDe(estado, 'NA').zoomFactor = sinMarca(op); },
    NA_MKR_MODO: (op, sub, estado, api) => {
      if (/^Ref Impedance/.test(op)) api.abrirCampo('naZref');
      else cfgDe(estado, 'NA').smithMkr = sinMarca(op);
    },
    NA_MEDBW: (op, sub, estado) => { cfgDe(estado, 'NA').medBw = sinMarca(op); refrescarTrazas(); },
    DTF_MODO: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'DTF');
      const t = sinMarca(op);
      if (t === 'Port' || t === 'Waveguide') { api.mensaje(`${t}: not available`); return; }
      cfg.submodo = t;
      refrescarTrazas();
    },
    DTF_CAL: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'DTF');
      if (/^Select Calkit/.test(op)) { abrirSelectorKit(cfgDe(estado, 'NA'), api); return; }
      if (op.indexOf('Restore') === 0) {
        cfg.calibrado = cfg.calGuardada;
        api.mensaje(cfg.calGuardada ? 'Calibration Restored' : 'No Calibration Stored');
        refrescarTrazas();
        return;
      }
      iniciarAsistente('DTF', op, estado, api);
    },
    DTF_FMT: (op, sub, estado) => { cfgDe(estado, 'DTF').formato = sinMarca(op); refrescarTrazas(); },
    DTF_CABLE: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'DTF');
      if (op === 'Select Cable Model...') {
        const ids = Object.keys(S().modelosCable).filter((k) => k !== 'Usuario');
        api.abrirSub('DTF_MODELO', 'Cable Model', ids.map((k) => `${marca(cfg.cable === k)} ${k}`), '');
      } else if (op === 'Deselect Cable Model') {
        cfg.cable = null;
        api.mensaje('Cable Model Deselected');
      } else if (op === 'Define User Model...') {
        api.abrirSub('DTF_USR', 'User Model', ['Frequency...', 'Velocity...', 'Loss...'], '');
      } else if (sinMarca(op) === 'User Model') {
        cfg.cable = cfg.cable === 'Usuario' ? 'LCF12-50J' : 'Usuario';
      } else {
        api.mensaje('Cutoff Frequency: waveguide only');
      }
      refrescarTrazas();
    },
    DTF_MODELO: (op, sub, estado) => { cfgDe(estado, 'DTF').cable = sinMarca(op); refrescarTrazas(); },
    DTF_USR: (op, sub, estado, api) => {
      api.abrirCampo(op === 'Frequency...' ? 'dtfUsrFreq' : op === 'Velocity...' ? 'dtfUsrVel' : 'dtfUsrPerd');
    },
    DTF_LISTA: (op, sub, estado, api) => {
      if (op === 'Threshold...') api.abrirCampo('dtfUmbral');
      else if (op !== 'Exit') abrirListaDtf(estado, api);
    },
    PM_UNIDAD: (op, sub, estado) => { cfgDe(estado, 'PM').unidad = sinMarca(op); },
    PM_FMODO: (op, sub, estado, api) => {
      const t = sinMarca(op);
      if (t === 'Channel Table') api.mensaje('No Channel Table Loaded');
      else cfgDe(estado, 'PM').freqModo = t;
    },
    PM_ATT: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'PM');
      const t = sinMarca(op);
      if (t === 'Preamp On') api.actualizar({ preamp: true });
      else if (t === 'Preamp Off') api.actualizar({ preamp: false });
      else cfg.rfAtt = t;
    },
    RX_DET: (op, sub, estado) => { cfgDe(estado, 'RX').detector = sinMarca(op); refrescarTrazas(); },
    RX_RBW: (op, sub, estado) => { cfgDe(estado, 'RX').rbw = sinMarca(op); refrescarTrazas(); },
    MAPS_MODO: (op, sub, estado) => { cfgDe(estado, 'MAPS').medida = sinMarca(op); },
    DM_RES: (op, sub, estado, api) => {
      const cfg = cfgDe(estado, 'DIGMOD');
      cfg.resultado = sinMarca(op);
      if (cfg.resultado === 'Isotropic Antenna') api.mensaje('Isotropic Antenna: not connected');
      refrescarTrazas();
    },
    DM_DISP: (op, sub, estado) => {
      const cfg = cfgDe(estado, 'DIGMOD');
      const t = sinMarca(op);
      if (t.indexOf('EVM') === 0) cfg.evmDb = t.indexOf('dB') > 0;
      else cfg.errPpm = t.indexOf('ppm') > 0;
    },
    DM_POT: (op, sub, estado) => { cfgDe(estado, 'DIGMOD').potenciaRel = sinMarca(op).indexOf('Relative') === 0; },
    DM_ANT: (op, sub, estado) => { cfgDe(estado, 'DIGMOD').antena = sinMarca(op); }
  };

  const parametros = {
    spgmRef: parametro({
      etiqueta: 'Spectrogram Ref Level:', min: -150, max: 30, paso: 1, pasoCursor: 10, dec: 1, conv: aDb,
      leer: (e) => escalaEspectrograma(e).ref, escribir: (e, v) => E().actualizar({ spgmRefDbm: v }), fmt: (v) => `${v} dBm`
    }),
    spgmRango: parametro({
      etiqueta: 'Spectrogram Level Range:', min: 10, max: 200, paso: 1, pasoCursor: 10, dec: 0,
      leer: (e) => escalaEspectrograma(e).rango, escribir: (e, v) => E().actualizar({ spgmRangoDb: v }), fmt: (v) => `${v} dB`
    }),
    modRef: {
      etiqueta: 'Ref:',
      valor: (estado) => {
        const cfg = cfgEje(estado);
        if (cfg.formato === 'VSWR') return `VSWR ${cfg.vswrTop}`;
        if (cfg.formato === 'Reflection Coefficient') return `${cfg.rhoTop} ρ`;
        return `${Number(estado.referenciaDbm).toFixed(1)} dB`;
      },
      confirmar: (raw, unidad, estado) => {
        const cfg = cfgEje(estado);
        if (cfg.formato === 'VSWR') cfg.vswrTop = acotar(Math.abs(raw), 1.1, 100);
        else if (cfg.formato === 'Reflection Coefficient') cfg.rhoTop = acotar(Math.abs(raw), 0.01, 1);
        else E().actualizar({ referenciaDbm: Number(acotar(aDb(raw, unidad), -200, 100).toFixed(1)) });
      },
      paso: (dir, porCursor, estado) => {
        const cfg = cfgEje(estado);
        if (cfg.formato === 'VSWR') cfg.vswrTop = Number(acotar(cfg.vswrTop + dir * 0.5, 1.5, 100).toFixed(1));
        else if (cfg.formato === 'Reflection Coefficient') cfg.rhoTop = Number(acotar(cfg.rhoTop + dir * 0.05, 0.05, 1).toFixed(2));
        else E().actualizar({ referenciaDbm: Number(acotar(Number(estado.referenciaDbm) + dir * (porCursor ? 10 : 1), -200, 100).toFixed(1)) });
      }
    },
    modRefPos: parametro({
      etiqueta: 'Ref Position:', min: 0, max: 10, paso: 1, dec: 0,
      leer: (e) => Number(e.refPosicion), escribir: (e, v) => E().actualizar({ refPosicion: v }), fmt: (v) => String(v)
    }),
    tgAtt: parametro({
      etiqueta: 'TG Att:', min: 0, max: 40, paso: 1, pasoCursor: 10, dec: 0,
      leer: (e) => cfgEje(e).tgAttDb, escribir: (e, v) => { cfgEje(e).tgAttDb = v; }, fmt: (v) => `${v} dB`
    }),
    // Impedancia de referencia de la carta de Smith: tecla (m) = mΩ, (µ) = µΩ (manual 9.5.1.1)
    naZref: cfgParam('NA', 'zRefOhm', {
      etiqueta: 'Ref Impedance:', min: 0.001, max: 10000, paso: 1, pasoCursor: 10, dec: 3,
      conv: (v, unidad) => { const u = String(unidad || '').toUpperCase(); return u.includes('MHZ') ? v / 1e3 : u.includes('KHZ') ? v / 1e6 : v; },
      fmt: (v) => `${v} Ω`
    }),
    // Longitud electrica de un accesorio (manual 9.2.1.3): ENTER o GHz = m, (m) = mm
    naOff1: cfgParam('NA', 'offsetP1M', { etiqueta: 'Offset Length Port 1:', min: 0, max: 100, paso: 0.001, pasoCursor: 0.01, dec: 6, conv: aMetros, fmt: fmtLongitud }),
    naOff2: cfgParam('NA', 'offsetP2M', { etiqueta: 'Offset Length Port 2:', min: 0, max: 100, paso: 0.001, pasoCursor: 0.01, dec: 6, conv: aMetros, fmt: fmtLongitud }),
    naZoomX: cfgParam('NA', 'zoomX', { etiqueta: 'Move X:', min: -50, max: 50, paso: 1, pasoCursor: 10, dec: 0, fmt: (v) => `${v} %` }),
    naZoomY: cfgParam('NA', 'zoomY', { etiqueta: 'Move Y:', min: -50, max: 50, paso: 1, pasoCursor: 10, dec: 0, fmt: (v) => `${v} %` }),
    dtfLongitud: cfgParam('DTF', 'longitudM', { etiqueta: 'Cable Length:', min: 3, max: 1500, paso: 1, pasoCursor: 10, dec: 1, fmt: (v) => `${v} m` }),
    dtfUmbral: cfgParam('DTF', 'umbralDb', { etiqueta: 'Threshold:', min: -80, max: 0, paso: 1, pasoCursor: 10, dec: 1, conv: aDb, fmt: (v) => `${v} dB` }),
    dtfUsrFreq: cfgParam('DTF', 'usrFreqMhz', { etiqueta: 'Frequency:', min: 1, max: 3600, paso: 10, pasoCursor: 100, dec: 3, conv: aMhz, fmt: (v) => `${v} MHz` }),
    dtfUsrVel: cfgParam('DTF', 'usrVel', { etiqueta: 'Velocity:', min: 0.5, max: 1, paso: 0.01, dec: 3, fmt: (v) => String(v) }),
    dtfUsrPerd: cfgParam('DTF', 'usrPerd', { etiqueta: 'Loss:', min: 0, max: 100, paso: 0.1, pasoCursor: 1, dec: 2, fmt: (v) => `${v} dB/100m` }),
    pmOffset: cfgParam('PM', 'offsetDb', { etiqueta: 'Offset:', min: -100, max: 100, paso: 0.1, pasoCursor: 1, dec: 2, conv: aDb, fmt: (v) => `${v} dB` }),
    pmTiempo: cfgParam('PM', 'tiempoMs', { etiqueta: 'Meas Time:', min: 10, max: 10000, paso: 10, pasoCursor: 100, dec: 0, conv: aMs, fmt: (v) => `${v} ms` }),
    rxTiempo: cfgParam('RX', 'tiempoMs', { etiqueta: 'Meas Time:', min: 1, max: 10000, paso: 10, pasoCursor: 100, dec: 0, conv: aMs, fmt: (v) => `${v} ms` }),
    rxInicio: cfgParam('RX', 'inicioMhz', { etiqueta: 'Scan Start:', min: 0.1, max: 3600, paso: 1, pasoCursor: 10, dec: 4, conv: aMhz, fmt: (v) => fmtFreqHz(v * 1e6) }),
    rxFin: cfgParam('RX', 'finMhz', { etiqueta: 'Scan Stop:', min: 0.1, max: 3600, paso: 1, pasoCursor: 10, dec: 4, conv: aMhz, fmt: (v) => fmtFreqHz(v * 1e6) }),
    rxPaso: cfgParam('RX', 'pasoMhz', { etiqueta: 'Scan Step:', min: 0.001, max: 1000, paso: 0.1, pasoCursor: 1, dec: 4, conv: aMhz, fmt: (v) => fmtFreqHz(v * 1e6) })
  };

  // Con la carta de Smith, MARKER ofrece Marker Mode (en lugar de Marker Function) y TRACE ofrece
  // Zoom (en lugar de Detector, que no se usa en el analizador de redes). Manual 9.5.1.1.
  function sustitutoSoftkey(menu, idx, estado) {
    if (modoDe(estado) !== 'NA') return null;
    const cfg = cfgDe(estado, 'NA');
    if (cfg.formato !== 'Smith Chart' || cfg.medida === 'Vector Voltmeter') return null;
    if (menu === 'MARKER' && idx === 5) {
      return {
        etiqueta: 'Marker\nMode',
        accion: (e, api) => {
          const c = cfgDe(e, 'NA');
          api.abrirSub('NA_MKR_MODO', 'Marker Mode',
            opcionesMarcadas(FORMATOS_MKR_SMITH, formatoMkrSmith(c)).concat([`Ref Impedance: ${conPrefijo(zRef(c), 'Ω', 3)}`]), '');
        }
      };
    }
    if (menu === 'TRACE' && idx === 1) return { etiqueta: 'Zoom', accion: (e, api) => api.aplicarMenu('NA_ZOOM') };
    return null;
  }

  // ---------- Registro en menus.js ----------
  if (global.FSH4Menus && typeof global.FSH4Menus.extender === 'function') {
    global.FSH4Menus.extender({ menus: menus, softkeys: softkeys, submenus: submenus, parametros: parametros, sustituto: sustitutoSoftkey });
  }

  global.FSH4Modos = {
    NOMBRES: NOMBRES,
    ESTANDARES_DM: ESTANDARES_DM,
    activar: activar,
    reiniciar: reiniciar,
    menuRaiz: menuRaiz,
    pasosCalibracion: pasosCalibracion,
    asistenteCal: () => (asistenteActivo() ? { modo: asistente.modo, metodo: asistente.metodo, paso: asistente.i, pasos: asistente.pasos.slice() } : null),
    resolverTecla: resolverTecla,
    crearEspectrograma: crearEspectrograma,
    abrirAjustesEspectrograma: abrirAjustesEspectrograma,
    esModoPropio: esModoPropio,
    fuenteTraza: fuenteTraza,
    barraSuperior: barraSuperior,
    cabecera: cabecera,
    pie: pie,
    ajustes: (estado) => ajustes(estado || E().obtener()),
    metricasDM: (estado) => metricasDM(estado || E().obtener()),
    lecturaPm: (estado) => lecturaPm(estado || E().obtener()),
    // Carta de Smith: lista de marcadores, formato de un punto y conversiones (para pruebas)
    lineasMkrSmith: (estado) => lineasMkrSmith(estado || E().obtener()),
    valorMkrSmith: valorMkrSmith,
    gammaRef: gammaRef,
    FORMATOS_MKR_SMITH: FORMATOS_MKR_SMITH,
    listaDtf: (estado) => listaDtf(estado || E().obtener())
  };
})(window);
