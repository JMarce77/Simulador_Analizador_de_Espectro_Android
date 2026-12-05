(function (global) {
  'use strict';

  const estadoInicial = {
    encendido: true,
    dialogo: null,             // asistente de calibracion en pantalla: { titulo, lineas, error } (manual 9.2.1.3)
    modo: 'SPECTRUM',          // modo de medida (tecla MODE, manual cap. 13): SPECTRUM | NA | DTF | PM | RX | IA | MAPS | DIGMOD
    ajustesModos: null,        // ajustes propios de cada modo (los crea modos.js)
    modoOperacion: 'Channel Power',
    estandarActivo: '3GPP WCDMA',
    referenciaDbm: -15.0,
    refPosicion: 10,           // linea de la reticula con el nivel de referencia: 0 (abajo) a 10 (arriba) (manual 5.2.2.1)
    atenuacionDb: 5,
    attModo: 'Auto Low Distortion', // 'Auto Low Distortion' | 'Auto Low Noise' | 'Manual' (manual 5.2.2.5)
    atenuacionManual: false,   // true -> punto rojo en "Att:" (manual 5.2.2.5)
    preamp: false,             // preamplificador de 20 dB, apagado por defecto (manual 5.2.2.6)
    impedanciaOhm: 50,         // 50 o 75 ohm (manual 5.2.2.7)
    refOffsetDb: 0,            // distinto de 0 -> punto rojo en "Ref:" (manual 5.2.2.4)
    unidadEje: 'dBm',          // unidad del eje vertical (manual 5.2.2.3)
    funcDemod: '',             // demodulador del marcador: '', 'AM' o 'FM' (manual 5.2.6.8)
    demodTiempoMs: 1000,       // tiempo de demodulacion en el marcador: 100 ms a 500 s
    demodVolumenPct: 50,       // volumen de la demodulacion: 0 a 100 %
    transductorPrimario: '',   // factor de transductor primario (manual 5.4): '' = ninguno
    transductorSecundario: '', // factor secundario, solo en dB (manual 5.4)
    displayLineActiva: false,  // display line (manual 5.2.7)
    displayLineDbm: -50,
    limiteSupDbm: null,        // umbral superior (manual 5.2.8.1); null = sin limite
    limiteInfDbm: null,        // umbral inferior
    limitesOn: true,           // Limits On/Off
    audioBeep: true,           // Options > Audio Beep (manual 5.2.8.2)
    limiteResultado: null,     // 'Pass' | 'Fail' | null
    rangoVerticalDb: 100.0,    // 100 dB = 10 dB por division por defecto (manual 5.2.2.2)
    rbw: '30 kHz',
    vbw: '300 kHz',
    rbwAuto: false,            // RBW acoplado al span (manual 5.2.3.1)
    vbwAuto: false,            // VBW acoplado al RBW (manual 5.2.3.2)
    detectorAuto: false,       // detector segun modo de traza (manual 5.2.5.2)
    autoTiempoBarrido: false,
    tiempoBarridoMs: 300,
    modoBarrido: 'Continuous',
    modoTraza: 'Clear/Write',
    triggerFuente: 'Free Run',
    triggerVideoPct: 50,
    triggerDelayMs: 0,           // retardo del disparo (manual 5.1.4.4)
    detector: 'RMS',
    potenciaDbm: -3.7,
    unidadPotencia: 'dBm',
    anchoCanalMhz: 3.84,
    frecuenciaCentroGhz: 2.1,
    spanMhz: 10,
    cfStepMhz: null,
    cfStepModo: '0.1 x Span', // '0.1 x Span' | '=Center' | 'Manual' (manual 5.2.1.2)
    freqOffsetMhz: 0,
    vistaFrecuencia: 'center', // 'center' (Center/Span) | 'startstop' (Start/Stop) (manual 5.2.1.4)
    menuActivo: 'Channel Power',
    marcadores: null,
    marcadorActivoId: null,
    verListaMarcadores: true,  // View List (manual 5.2.6.2)
    spanAnteriorMhz: null,     // span y centro antes de Full Span, para Last Span (manual 5.2.1.5)
    centroAnteriorGhz: null,
    spanCero: false,           // Zero Span: dominio del tiempo en la frecuencia central (manual 5.2.1.5)
    // Medidas de Spectrum (js/medidas.js, manual 5.1)
    obwPct: 99,                // Occupied BW: % de potencia (manual 5.1.3.4)
    aclrTx: 1,                 // ACLR: canales de transmision (manual 5.1.5.2)
    aclrAdj: 2,                // ACLR: canales adyacentes / alternos a cada lado
    aclrEspMhz: 5,             // ACLR: separacion entre centros de canal (manual 5.1.5.2)
    semLista: true,            // SEM: tabla de resultados (View List, manual 5.1.6.3)
    aclrRelativo: true,        // ACLR: Power Display relativo (dBc) o absoluto (manual 5.1.5.4)
    aclrLimites: false,        // ACLR: Check Channel Limits (manual 5.1.5.6)
    harmN: 2,                  // Harmonic Distortion: numero de armonicos, 2 a 6 (manual 5.1.7.1)
    spgmHold: false,           // Spectrogram: Hold (manual 5.1.11.1)
    spgmRefDbm: 30,            // Spectrogram Settings: nivel de referencia de los colores (manual 5.1.11.3)
    spgmRangoDb: 150,          // Spectrogram Settings: rango de niveles de los colores (manual 5.1.11.3)
    tdmaBurstMs: 0.5428,       // TDMA Power: longitud de rafaga (manual 5.1.4.2)
    amUmbralDbm: -80,          // AM Modulation Depth: umbral de la portadora (manual 5.1.8.1)
    espPortIniMhz: 2110,       // Spurious Emission: banda de la portadora (manual 5.1.9.1)
    espPortFinMhz: 2170,
    espLista: true,            // Spurious Emission: tabla de resultados (View List)
    busquedaLimitesOn: false,  // Search Limits (manual 5.2.6.7)
    busquedaInfGhz: null,      // null = inicio del span
    busquedaSupGhz: null,      // null = fin del span
    funcNoiseId: null,         // Marker Function > Noise (manual 5.2.6.8): id del marcador
    funcCountId: null,         // Marker Function > Frequency Count: id del marcador
    funcCountRes: 'Low',       // Frequency Count Resolution
    ndbActivo: false,          // Marker Function > n dB Down
    ndbDb: 3,                  // valor por defecto: 3 dB
    trazaActiva: 1,
    mostrarTrace2: false,
    mostrarMemoria: false,
    trazaMemoria: null,
    traceMath: 'Off',
    ultimaTrazaCapturada: null,
    subdesplegable: null,
    estadoBarridoTexto: '',
    datasetsGuardados: []
  };

  function clonarEstadoInicial() {
    return Object.assign({}, estadoInicial, { datasetsGuardados: [] });
  }

  const estadoFSH4 = clonarEstadoInicial();

  function obtenerEstado() {
    return estadoFSH4;
  }

  function actualizarEstado(cambios) {
    if (!cambios || typeof cambios !== 'object') return estadoFSH4;
    Object.assign(estadoFSH4, cambios);
    return estadoFSH4;
  }

  function restablecerEstado() {
    const datasetsPrevios = Array.isArray(estadoFSH4.datasetsGuardados)
      ? estadoFSH4.datasetsGuardados.slice()
      : [];
    Object.keys(estadoFSH4).forEach((clave) => {
      delete estadoFSH4[clave];
    });
    Object.assign(estadoFSH4, clonarEstadoInicial(), {
      datasetsGuardados: datasetsPrevios
    });
    return estadoFSH4;
  }

  global.FSH4Estado = {
    obtener: obtenerEstado,
    actualizar: actualizarEstado,
    restablecer: restablecerEstado
  };
})(window);
