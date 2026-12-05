(function (global) {
  'use strict';

  // Formatos y conversiones comunes (js/utilidades.js)
  const U = global.FSH4Util;
  const formatearFrecuenciaGhz = U.frecuenciaGhz;
  const formatearFrecuenciaMhz = U.frecuenciaMhz;
  const formatearTiempoBarrido = U.tiempoBarrido;
  const formatearHz = U.anchoBanda;
  const parsearHz = (texto) => U.parsearHz(String(texto || ''), 0);
  const offsetUnidad = U.offsetNivelDb;
  const conSignoDeTecla = U.teclaConSigno;

  // ---------- Menus de softkeys del modo Spectrum ----------
  // Cada menu es una lista de teclas identificadas por nombre (id):
  //   texto           rotulo de la softkey ('\n' = segunda linea)
  //   accion(e, idx)  que hace al pulsarla; devuelve true si ya ha cambiado de menu
  //   conservaSub     no cierra el desplegable abierto (la propia tecla lo gestiona)
  //   sinImplementar  nombre de una funcion que el simulador aun no tiene: solo avisa
  // 'antes(e)' se ejecuta antes de la accion de cualquier tecla del menu.
  // Los modos de medida (modos.js) añaden sus propios menus con FSH4Menus.extender().
  const tecla = (id, texto, accion, opciones) => Object.assign({ id, texto, accion }, opciones);
  const vacia = () => tecla('vacia', '', null);
  const sinImplementar = (id, texto, nombre) => tecla(id, texto, null, { sinImplementar: nombre });
  const conSub = { conservaSub: true };

  function abrirCampo(parametro) {
    parametroSeleccionado = parametro;
    campoAbierto = true;
  }

  function irAMenu(clave) {
    aplicarMenu(clave);
    return true;
  }

  // MEAS > Meas Mode: lista de medidas del modo Spectrum (js/medidas.js, manual 5.1)
  function abrirMeasMode(e) {
    if (global.FSH4Medidas) global.FSH4Medidas.abrirMeasMode(e, api);
  }

  function cambiarEstandar(cfg) {
    // El estandar fija span, RBW, VBW, SWT y detector (manual 5.1.2.1): se desacoplan
    global.FSH4Estado.actualizar(Object.assign({}, cfg));
  }

  const marca = U.marca;

  const definicionesMenus = {
    SPECTRUM: {
      titulo: 'Spectrum',
      activaIndice: 1,
      parametro: 'frecuenciaCentroGhz',
      teclas: [
        tecla('medir', 'Meas\nMode', abrirMeasMode, conSub),
        tecla('centro', 'Center\nFreq', () => abrirCampo('frecuenciaCentroGhz')),
        tecla('span', 'Span', () => abrirCampo('spanMhz')),
        tecla('refLevel', 'Ref\nLevel', () => abrirCampo('referenciaDbm')),
        tecla('rbw', 'RBW', (e) => abrirSubdesplegable('RBW', 'RBW', opcionesRbw, e.rbw), conSub),
        tecla('modo', 'Mode', () => irAMenu('MODE'))
      ]
    },
    CH_POWER: {
      titulo: 'Channel Power',
      activaIndice: 3,
      parametro: 'anchoCanalMhz',
      teclas: [
        tecla('medir', 'Meas\nMode', abrirMeasMode, conSub),
        tecla('estandar', 'Standard', () => irAMenu('STANDARD')),
        tecla('ajusteNivel', 'Level\nAdjust', (e) => global.FSH4Estado.actualizar(ejecutarAjusteNivelAutomatico(e))),
        tecla('anchoCanal', 'Channel\nBW', () => abrirCampo('anchoCanalMhz')),
        tecla('unidadPotencia', 'Power\nUnit', (e) => {
          const unidades = ['dBm', 'dBm/Hz', 'mW'];
          const actualIdx = unidades.indexOf(e.unidadPotencia || 'dBm');
          global.FSH4Estado.actualizar({ unidadPotencia: unidades[(actualIdx + 1) % unidades.length] });
        }),
        tecla('lineasCanal', 'Power\nDisplay', (e) => {
          const visible = e.mostrarLimitesCanal !== false;
          global.FSH4Estado.actualizar({ mostrarLimitesCanal: !visible, estadoBarridoTexto: visible ? 'Ch Lines Off' : '' });
        })
      ]
    },
    STANDARD: {
      titulo: 'Standard',
      activaIndice: 0,
      teclas: [
        tecla('wcdma', '3GPP\nWCDMA', () => cambiarEstandar({ estandarActivo: '3GPP WCDMA', anchoCanalMhz: 3.84, spanMhz: 10 })),
        tecla('gsm', 'GSM', () => cambiarEstandar({ estandarActivo: 'GSM', anchoCanalMhz: 0.2, spanMhz: 1 })),
        tecla('cdma2000', 'CDMA2000', () => cambiarEstandar({ estandarActivo: 'CDMA2000', anchoCanalMhz: 1.23, spanMhz: 5 })),
        tecla('lteFdd', 'LTE FDD', () => cambiarEstandar({ estandarActivo: 'LTE FDD', anchoCanalMhz: 10, spanMhz: 20 })),
        tecla('lteTdd', 'LTE TDD', () => cambiarEstandar({ estandarActivo: 'LTE TDD', anchoCanalMhz: 10, spanMhz: 20 })),
        tecla('usuario', 'User Std', () => cambiarEstandar({ estandarActivo: 'User Std', anchoCanalMhz: 5, spanMhz: 15 }))
      ]
    },
    AMPT: {
      titulo: 'Level Adjust',
      activaIndice: 0,
      parametro: 'referenciaDbm',
      campoAlEntrar: true,   // AMPT abre directamente el Ref Level (manual 5.2.2.1)
      antes: () => { parametroSeleccionado = 'referenciaDbm'; },
      teclas: [
        tecla('refLevel', 'Ref Level', () => { campoAbierto = true; }),
        // Display Range y Ref Position (manual 5.2.2.1 y 5.2.2.2)
        tecla('rango', 'Range / Ref Pos', (e) => {
          const rango = Number(e.rangoVerticalDb) || 100;
          const opciones = rangosFijosDb.map((r) => `${marca(rango === r)} ${r} dB`);
          opciones.push(`${marca(!rangosFijosDb.includes(rango))} Manual Range: ${rango} dB`);
          opciones.push(`Ref Position: ${Number(e.refPosicion)}`);
          abrirSubdesplegable('RANGE_REF_POS', 'Range / Ref Pos', opciones, '');
        }, conSub),
        // Unit del eje vertical (manual 5.2.2.3)
        // Con un factor de antena la unidad es la del transductor (manual 5.4.1)
        tecla('unidad', 'Unit', (e) => {
          const T = global.FSH4Transductores;
          const forzada = T && T.unidad(e);
          if (forzada) abrirSubdesplegable('UNIT', 'Unit', [forzada], forzada);
          else abrirSubdesplegable('UNIT', 'Unit', opcionesUnidades, e.unidadEje || 'dBm');
        }, conSub),
        tecla('refOffset', 'Ref Offset', () => abrirCampo('refOffsetDb')),
        // RF Att / Amp / Imp (manual 5.2.2.5 a 5.2.2.7)
        tecla('rfAtt', 'RF Att / Amp / Imp', (e) => {
          const modo = e.attModo || 'Auto Low Distortion';
          const imp = Number(e.impedanciaOhm) === 75 ? 75 : 50;
          abrirSubdesplegable('RF_ATT', 'RF Att / Amp / Imp', [
            `${marca(modo === 'Auto Low Distortion')} Auto Low Distortion`,
            `${marca(modo === 'Auto Low Noise')} Auto Low Noise`,
            `${marca(modo === 'Manual')} Manual: ${Number(e.atenuacionDb) || 0} dB`,
            `${marca(e.preamp)} Preamp On`,
            `${marca(!e.preamp)} Preamp Off`,
            `${marca(imp === 50)} 50 Ω`,
            `${marca(imp === 75)} 75 Ω`
          ], '');
        }, conSub),
        // Transducer (manual 5.4): factor primario y secundario (este, solo en dB)
        tecla('transductor', 'Transducer', (e) => {
          const T = global.FSH4Transductores;
          if (T && !T.disponible(e)) { global.FSH4Estado.actualizar({ estadoBarridoTexto: 'Transducer not available in this mode' }); return; }
          const pri = T && T.obtener(e.transductorPrimario) ? e.transductorPrimario : '';
          const sec = T && T.obtener(e.transductorSecundario) ? e.transductorSecundario : '';
          abrirSubdesplegable('TRANSDUCER', 'Transducer', [
            `${marca(!!pri)} Select Primary Transducer${pri ? ': ' + pri : ''}`,
            `${marca(!!sec)} Select Secondary Transducer${sec ? ': ' + sec : ''}`
          ], '');
        }, conSub)
      ]
    },
    BW: {
      titulo: 'Channel BW',
      activaIndice: 0,
      parametro: 'anchoCanalMhz',
      antes: () => { parametroSeleccionado = 'anchoCanalMhz'; },
      teclas: [
        tecla('anchoCanal', 'Channel\nBW', () => { campoAbierto = true; }),
        tecla('rbw', 'RBW', (e) => abrirSubdesplegable('RBW', 'RBW', opcionesRbw, e.rbw), conSub),
        tecla('vbw', 'VBW', (e) => abrirSubdesplegable('VBW', 'VBW', opcionesVbw, e.vbw), conSub),
        // Auto RBW / Auto VBW: acopla RBW al span y VBW al RBW (manual 5.2.3.1-5.2.3.2)
        tecla('autoBw', 'Auto BW', () => global.FSH4Estado.actualizar({ rbwAuto: true, vbwAuto: true })),
        sinImplementar('tipoFiltro', 'Filter\nType', 'Filter Type'),
        sinImplementar('acoplamiento', 'Coupling', 'Coupling')
      ]
    },
    FREQ: {
      titulo: 'Frequency',
      activaIndice: 0,
      parametro: 'frecuenciaCentroGhz',
      campoAlEntrar: true,   // FREQ abre directamente su campo (manual 5.2.1.1)
      teclas: [
        tecla('centro', 'Center\nFreq', () => abrirCampo('frecuenciaCentroGhz')),
        // Start Freq / Stop Freq (manual 5.2.1.4)
        tecla('inicio', 'Start\nFreq', () => abrirCampo('freqInicioGhz')),
        tecla('fin', 'Stop\nFreq', () => abrirCampo('freqFinGhz')),
        // CF Step Size (manual 5.2.1.2)
        tecla('pasoCentro', 'CF Step\nSize', (e) => {
          const modo = e.cfStepModo || '0.1 x Span';
          abrirSubdesplegable('CF_STEP', 'CF Step Size', [
            `${marca(modo === '0.1 x Span')} 0.1 x Span`,
            `${marca(modo === '=Center')} =Center`,
            `${marca(modo === 'Manual')} Manual...`
          ], '');
        }, conSub),
        tecla('offset', 'Freq\nOffset', () => abrirCampo('freqOffsetMhz')),
        tecla('seguimiento', 'Signal\nTrack', null)
      ]
    },
    SPAN: {
      titulo: 'Span',
      activaIndice: 0,
      parametro: 'spanMhz',
      campoAlEntrar: true,   // manual 5.2.1.5
      antes: () => { parametroSeleccionado = 'spanMhz'; },
      teclas: [
        tecla('span', 'Span', () => { campoAbierto = true; }),
        // Full Span: todo el rango de frecuencias del equipo (manual 5.2.1.5)
        tecla('spanCompleto', 'Full Span', (e) => {
          campoAbierto = false;
          if (Number(e.spanMhz) !== SPAN_COMPLETO_MHZ) {
            cambiarSpan(e, { spanMhz: SPAN_COMPLETO_MHZ, frecuenciaCentroGhz: SPAN_COMPLETO_MHZ / 2000 }, true);
          }
        }),
        // Zero Span: dominio del tiempo en la frecuencia central (manual 5.2.1.5)
        tecla('spanCero', 'Zero\nSpan', (e) => {
          campoAbierto = false;
          activarSpanCero(e);
        }),
        // Last Span: vuelve al span anterior a Full Span (manual 5.2.1.5)
        tecla('spanAnterior', 'Last Span', (e) => {
          campoAbierto = false;
          if (Number(e.spanAnteriorMhz) > 0) {
            const cambios = { spanMhz: Number(e.spanAnteriorMhz) };
            if (Number(e.centroAnteriorGhz) > 0) cambios.frecuenciaCentroGhz = Number(e.centroAnteriorGhz);
            cambiarSpan(e, cambios, false);
          }
        }),
        sinImplementar('zoom', 'Zoom', 'Zoom'),
        sinImplementar('mas', 'More', 'More')
      ]
    },
    SWEEP: {
      titulo: 'Sweep',
      activaIndice: 0,
      parametro: 'tiempoBarridoMs',
      antes: () => { parametroSeleccionado = 'tiempoBarridoMs'; },
      teclas: [
        tecla('swtAuto', 'Auto SWP\nTime', () => {
          campoAbierto = false;
          global.FSH4Estado.actualizar({ autoTiempoBarrido: true });
        }),
        tecla('swtManual', 'Manual\nSWP Time', () => {
          // El campo muestra el valor actual; lo que se teclee lo sustituye (manual 3.2.2)
          campoAbierto = true;
          global.FSH4Estado.actualizar({ autoTiempoBarrido: false });
          limpiarBuffer();
        }),
        tecla('continuo', 'Cont\nSweep', () => global.FSH4Estado.actualizar({ modoBarrido: 'Continuous', estadoBarridoTexto: '' })),
        tecla('unico', 'Single\nSweep', () => global.FSH4Estado.actualizar({ modoBarrido: 'Single', estadoBarridoTexto: 'Single Sweep (Hold)' })),
        // Fuente de disparo, retardo y nivel del disparo de video (manual 5.1.4.4 y 5.2.4)
        tecla('disparo', 'Trigger', (e) => abrirSubdesplegable('TRIGGER', 'Trigger', [
          ...fuentesTrigger.map((f) => `${marca(e.triggerFuente === f)} ${f}`),
          `Trigger Delay: ${formatearTiempoBarrido(Number(e.triggerDelayMs) || 0)}`,
          `Video Level: ${Number(e.triggerVideoPct) || 50} %`
        ], ''), conSub),
        sinImplementar('mas', 'More', 'More')
      ]
    },
    TRACE: {
      titulo: 'Trace',
      activaIndice: 0,
      teclas: [
        tecla('modoTraza', 'Trace\nMode', (e) => abrirSubdesplegable('TRACE_MODE', 'Trace Mode', modosTraza, e.modoTraza), conSub),
        tecla('detector', 'Detector', (e) => abrirSubdesplegable('DETECTOR', 'Detector', detectoresTraza, e.detector), conSub),
        tecla('mostrar', 'Show', (e) => {
          global.FSH4Estado.actualizar({
            mostrarTrace2: !e.mostrarTrace2,
            mostrarMemoria: Array.isArray(e.trazaMemoria) ? !e.mostrarMemoria : false
          });
        }),
        tecla('aMemoria', 'Trace ->\nMemory', () => {
          const traza = global.FSH4Grafica && typeof global.FSH4Grafica.capturarTrazaActual === 'function'
            ? global.FSH4Grafica.capturarTrazaActual()
            : null;
          if (traza) {
            global.FSH4Estado.actualizar({ trazaMemoria: traza, mostrarMemoria: true, estadoBarridoTexto: 'Trace -> Memory' });
          }
        }),
        tecla('elegirTraza', 'Select\nTrace', (e) => {
          const activa = e.trazaActiva === 2 ? 1 : 2;
          global.FSH4Estado.actualizar({ trazaActiva: activa, estadoBarridoTexto: `Active Trace ${activa}` });
        }),
        tecla('matematicas', 'Trace\nMath', (e) => {
          const actualIdx = modosTraceMath.indexOf(e.traceMath);
          const siguiente = modosTraceMath[(actualIdx + 1) % modosTraceMath.length];
          global.FSH4Estado.actualizar({ traceMath: siguiente, estadoBarridoTexto: siguiente === 'Off' ? '' : `Math: ${siguiente}` });
        })
      ]
    },
    SAVE_RECALL: {
      titulo: 'Save / Recall',
      activaIndice: 0,
      teclas: [
        tecla('guardar', 'Save', (e) => guardarDatasetActual(e)),
        tecla('recuperar', 'Recall', (e) => restaurarDataset(e)),
        tecla('pantalla', 'Recall\nScreen', () => global.FSH4Estado.actualizar({ estadoBarridoTexto: 'Screenshot Saved (.png)' })),
        tecla('ficheros', 'File\nManager', (e) => {
          const count = Array.isArray(e.datasetsGuardados) ? e.datasetsGuardados.length : 0;
          global.FSH4Estado.actualizar({ estadoBarridoTexto: `\\Public\\Datasets (${count})` });
        }),
        tecla('borrar', 'Delete\nDataset', (e) => {
          const lista = Array.isArray(e.datasetsGuardados) ? e.datasetsGuardados.slice() : [];
          if (lista.length > 0) {
            const borrado = lista.pop();
            indiceRecallActual = Math.max(0, lista.length - 1);
            global.FSH4Estado.actualizar({ datasetsGuardados: lista, estadoBarridoTexto: `Deleted ${borrado.nombre}` });
          } else {
            global.FSH4Estado.actualizar({ estadoBarridoTexto: 'No Datasets to Del' });
          }
        }),
        tecla('salir', 'Exit', (e) => irAMenu(menuRaiz(e)))
      ]
    },
    USER: {
      titulo: 'User',
      activaIndice: 0,
      teclas: [
        tecla('pref1', 'User-Pref\n1', (e, idx) => cargarUserPref(idx)),
        tecla('pref2', 'User-Pref\n2', (e, idx) => cargarUserPref(idx)),
        tecla('pref3', 'User-Pref\n3', (e, idx) => cargarUserPref(idx)),
        tecla('pref4', 'User-Pref\n4', (e, idx) => cargarUserPref(idx)),
        // EMF (manual cap. 12): requiere la opcion R&S FSH-K105 y un Meas Set de InstrumentView
        tecla('emf', 'EMF', () => global.FSH4Estado.actualizar({ estadoBarridoTexto: 'EMF: Option FSH-K105 required' })),
        // Wizard (manual 4.2.1): necesita un Meas Set creado con R&S InstrumentView
        tecla('asistente', 'Wizard', () => global.FSH4Estado.actualizar({ estadoBarridoTexto: 'Wizard: No Meas Set loaded' }))
      ]
    },
    MARKER: {
      titulo: 'Marker',
      activaIndice: 0,
      parametro: 'marcadorFreq',
      teclas: [
        // Select Marker: pasa al siguiente marcador y abre su campo (manual 5.2.6.4)
        tecla('elegir', 'Select\nMarker', (e) => {
          if (!hayMarcadores(e)) return;
          const lista = e.marcadores;
          const pos = lista.findIndex((m) => m.id === e.marcadorActivoId);
          global.FSH4Estado.actualizar({ marcadorActivoId: lista[(pos + 1) % lista.length].id });
          abrirCampo('marcadorFreq');
        }),
        tecla('nuevo', 'New\nMarker', (e) => { nuevoMarcador(e); abrirCampo('marcadorFreq'); }),
        // Marker Type: delta <-> normal (M1 siempre es normal)
        tecla('tipo', 'Marker\nType', (e) => {
          const m = marcadorActivo(e);
          if (m && m.id > 1) {
            m.tipo = m.tipo === 'D' ? 'M' : 'D';
            global.FSH4Estado.actualizar({ marcadores: e.marcadores });
          }
        }),
        tecla('borrar', 'Delete\nMarker', (e) => {
          if (hayMarcadores(e)) {
            abrirSubdesplegable('MKR_DEL', 'Delete Marker', ['Delete Selected', 'Delete All Delta', 'Delete All'], 'Delete Selected');
          }
        }, conSub),
        tecla('lista', 'View\nList', (e) => global.FSH4Estado.actualizar({ verListaMarcadores: e.verListaMarcadores === false })),
        tecla('funcion', 'Marker\nFunction', (e) => {
          if (!hayMarcadores(e)) return;
          abrirSubdesplegable('MKR_FUNC', 'Marker Function', [
            `${marca(e.funcNoiseId)} Noise`,
            `${marca(e.funcCountId)} Frequency Count`,
            `Frequency Count Resolution: ${e.funcCountRes || 'Low'}`,
            `${marca(e.ndbActivo)} n dB Down`,
            // Demodulacion en el marcador con el altavoz (manual 5.2.6.8, "Demodulating Signals")
            `${marca(e.funcDemod === 'AM')} AM Demodulation`,
            `${marca(e.funcDemod === 'FM')} FM Demodulation`,
            `Time...: ${formatearTiempoBarrido(Number(e.demodTiempoMs) || 1000)}`,
            `Volume...: ${Number.isFinite(Number(e.demodVolumenPct)) ? Number(e.demodVolumenPct) : 50} %`
          ], '');
        }, conSub)
      ]
    },
    // Manual 5.2.6.5: funciones de posicionado automatico (tecla MKR)
    MKR: {
      titulo: 'Marker To',
      activaIndice: 0,
      antes: (e) => { asegurarEstadoMarcador(e); },
      teclas: [
        tecla('pico', 'Set to\nPeak', (e) => moverMarcadorAuto(e, 'peak')),
        tecla('siguientePico', 'Set to\nNext Peak', (e) => moverMarcadorAuto(e, 'next')),
        tecla('minimo', 'Set to\nMinimum', (e) => moverMarcadorAuto(e, 'min')),
        // Marker -> Center solo tiene sentido con eje de frecuencia de Spectrum
        tecla('aCentro', 'Mkr ->\nCenter', (e) => {
          if (ejeMarcador(e).propio) return;
          const f = frecuenciaDeIndiceGhz(e, Number(marcadorDeMkr(e).indice) || 0);
          global.FSH4Estado.actualizar({ frecuenciaCentroGhz: Number(f.toFixed(6)) });
        }),
        tecla('limites', 'Search\nLimits', (e) => {
          abrirSubdesplegable('MKR_SEARCH', 'Search Limits',
            [`${marca(e.busquedaLimitesOn)} Search Limits On/Off`, 'Lower Limit', 'Upper Limit'], '');
        }, conSub),
        vacia()
      ]
    },
    // Manual 3.3-3.5: Instrument Setup, Measurement Setup y User Preference
    SETUP: {
      titulo: 'Setup',
      activaIndice: 0,
      teclas: [
        // Instrument Setup (manual 3.5): ajustes independientes del modo; detalle en la Quick Start Guide
        tecla('instrumento', 'Instrument\nSetup', (e) => {
          abrirSubdesplegable('INFO', 'Instrument Setup', [
            'Model: R&S FSH4',
            'Firmware: V3.60',
            `Datasets: ${Array.isArray(e.datasetsGuardados) ? e.datasetsGuardados.length : 0}`
          ], '');
        }, conSub),
        // Measurement Setup (manual 3.4): resumen de la configuracion actual
        tecla('medida', 'Measure\nSetup', (e) => {
          abrirSubdesplegable('INFO', 'Measurement Setup', [
            `Mode: ${e.modoOperacion}`,
            `Center: ${formatearFrecuenciaGhz(Number(e.frecuenciaCentroGhz))}`,
            `Span: ${formatearFrecuenciaMhz(Number(e.spanMhz))}`,
            `Ref Level: ${formatearNivel(e.referenciaDbm, e)}`,
            `Range: ${Number(e.rangoVerticalDb)} dB  Ref Pos: ${Number(e.refPosicion)}`,
            `RF Att: ${Number(e.atenuacionDb) || 0} dB (${e.attModo})`,
            `Preamp: ${e.preamp ? 'On' : 'Off'}  Impedance: ${Number(e.impedanciaOhm)} Ω`,
            `RBW: ${e.rbw}${e.rbwAuto ? ' (Auto)' : ''}`,
            `VBW: ${e.vbw}${e.vbwAuto ? ' (Auto)' : ''}`,
            `Sweep Time: ${formatearTiempoBarrido(e.tiempoBarridoMs)}${e.autoTiempoBarrido ? ' (Auto)' : ''}`,
            `Trace: ${e.modoTraza}`,
            `Detector: ${e.detector}`,
            `Trigger: ${e.triggerFuente}`
          ], '');
        }, conSub),
        // User Preference (manual 3.6, 3.9.1.4 y 3.9.2.3)
        tecla('preferencias', 'User\nPreference', () => abrirPreferenciasUsuario(), conSub),
        vacia(),
        vacia(),
        vacia()
      ]
    },
    // Manual 5.2.7 y 5.2.8: display line y limit lines
    LINES: {
      titulo: 'Lines',
      activaIndice: 0,
      parametro: 'displayLineDbm',
      antes: (e) => {
        if (e.estadoBarridoTexto === 'No Limit Files') global.FSH4Estado.actualizar({ estadoBarridoTexto: '' });
      },
      teclas: [
        // Display Line (5.2.7): se muestra y abre el campo de entrada.
        // Una segunda pulsacion con la linea activa la apaga (comportamiento no descrito en el manual).
        tecla('lineaPantalla', 'Display\nLine', (e) => {
          if (e.displayLineActiva && parametroSeleccionado === 'displayLineDbm' && !campoAbierto) {
            global.FSH4Estado.actualizar({ displayLineActiva: false });
            return;
          }
          abrirCampo('displayLineDbm');
          if (!e.displayLineActiva) {
            global.FSH4Estado.actualizar({ displayLineActiva: true, displayLineDbm: nivelPorDefectoLinea(e, 'displayLineDbm') });
          }
        }),
        tecla('limiteSup', 'Upper\nLimit', () => abrirSubdesplegable('LIMIT_SUP', 'Upper Limit', opcionesLimite, 'Threshold'), conSub),
        tecla('limiteInf', 'Lower\nLimit', () => abrirSubdesplegable('LIMIT_INF', 'Lower Limit', opcionesLimite, 'Threshold'), conSub),
        tecla('limitesOnOff', 'Limits\nOn/Off', (e) => global.FSH4Estado.actualizar({ limitesOn: e.limitesOn === false })),
        tecla('opciones', 'Options', (e) => {
          const op = e.audioBeep === false ? '[ ] Audio Beep' : '[X] Audio Beep';
          abrirSubdesplegable('LINES_OPT', 'Options', [op], op);
        }, conSub),
        vacia()
      ]
    }
  };

  // Tabla de menus por clave; 'softkeys' (rotulos) se deriva de 'teclas'.
  // Los menus de los modos llegan solo con 'softkeys' y su manejador en ext.softkeys.
  const menusPorTecla = {};
  Object.keys(definicionesMenus).forEach((clave) => {
    const def = definicionesMenus[clave];
    menusPorTecla[clave] = Object.assign({}, def, { softkeys: def.teclas.map((t) => t.texto) });
  });

  // Span de pantalla completa del FSH4 (9 kHz a 3.6 GHz)
  const SPAN_COMPLETO_MHZ = 3600;

  // Last Span restaura "el span que habia justo antes de mostrar todo el rango" (manual 5.2.1.5).
  // Como Full Span tambien mueve el centro, se restaura el centro anterior (supuesto).
  // Zero Span: las medidas que necesitan un span (Channel Power, OBW, ACLR...) vuelven a Spectrum
  function activarSpanCero(e) {
    const cambios = { spanCero: true, vistaFrecuencia: 'center' };
    const Med = global.FSH4Medidas;
    if (Med && Med.necesitaSpan(e.modoOperacion)) Object.assign(cambios, { modoOperacion: 'Spectrum', mostrarLimitesCanal: false, estandarActivo: '' });
    global.FSH4Estado.actualizar(cambios);
  }

  function cambiarSpan(estado, cambios, guardarAnterior) {
    const base = { vistaFrecuencia: 'center', spanCero: false };
    // TDMA Power se mide en el dominio del tiempo: con un span vuelve a Spectrum
    if (estado.modoOperacion === 'TDMA Power') Object.assign(base, { modoOperacion: 'Spectrum', estandarActivo: '' });
    if (guardarAnterior) {
      base.spanAnteriorMhz = Number(estado.spanMhz);
      base.centroAnteriorGhz = Number(estado.frecuenciaCentroGhz);
    }
    global.FSH4Estado.actualizar(Object.assign(base, cambios));
  }

  function cargarUserPref(idx) {
    const ds = datasetsTeclaUsuario[idx];
    if (ds) {
      aplicarDataset(ds);
      // El dataset fija el modo: se muestra su menu (Channel Power o Spectrum)
      return irAMenu(menuRaiz(global.FSH4Estado.obtener()));
    }
    global.FSH4Estado.actualizar({ estadoBarridoTexto: 'No Dataset Assigned' });
    return false;
  }

  function abrirPreferenciasUsuario() {
    const opciones = [
      `Capture Screen Format: ${preferenciasUsuario.capturaFormato}`,
      `${marca(preferenciasUsuario.capturaDataset)} Capture Dataset`
    ];
    datasetsTeclaUsuario.forEach((ds, i) => {
      opciones.push(`User-Pref ${i + 1}: ${ds ? ds.nombre : '(none)'}`);
    });
    // Preset definido por el usuario (manual 3.3)
    const pd = preferenciasUsuario.presetDataset;
    opciones.push(`Preset Dataset: ${pd ? pd.nombre : '(none)'}`);
    opciones.push(`Preset Mode: ${preferenciasUsuario.presetModo}`);
    abrirSubdesplegable('USER_PREF', 'User Preference', opciones, '');
  }

  function hayMarcadores(estado) {
    return Array.isArray(estado.marcadores) && estado.marcadores.length > 0;
  }

  // New Marker: el primero en el maximo; los siguientes, delta en el siguiente maximo (manual 5.2.6.3)
  function nuevoMarcador(estado) {
    if (!hayMarcadores(estado)) {
      global.FSH4Estado.actualizar({
        marcadores: [{ id: 1, tipo: 'M', indice: obtenerPicoPorDefecto() }],
        marcadorActivoId: 1
      });
      return;
    }
    if (estado.marcadores.length >= 6) return;
    const lista = estado.marcadores;
    const usados = new Set(lista.map((m) => m.id));
    let nuevoId = 2;
    while (usados.has(nuevoId)) nuevoId++;
    const m1 = lista.find((m) => m.id === 1) || lista[0];
    const ocupados = new Set(lista.map((m) => Number(m.indice)));
    let cand = Number(m1.indice) || 0;
    for (let k = 0; k < 60; k++) {
      const sig = indiceAutomatico('next', cand);
      if (sig === cand) break;
      cand = sig;
      if (!ocupados.has(cand)) break;
    }
    if (ocupados.has(cand)) cand = Math.max(0, Math.min(630, cand + 20));
    lista.push({ id: nuevoId, tipo: 'D', indice: cand });
    global.FSH4Estado.actualizar({ marcadores: lista, marcadorActivoId: nuevoId });
  }

  // Marcador sobre el que actuan las funciones de la tecla MKR
  function marcadorDeMkr(estado) {
    const lista = asegurarEstadoMarcador(estado);
    const activoId = Number(estado.marcadorActivoId) || lista[lista.length - 1].id;
    return lista.find((m) => m.id === activoId) || lista[lista.length - 1];
  }

  function moverMarcadorAuto(estado, modo) {
    const m = marcadorDeMkr(estado);
    m.indice = indiceAutomatico(modo, Number(m.indice) || 0);
    global.FSH4Estado.actualizar({ marcadores: estado.marcadores, marcadorActivoId: m.id });
  }

  // Tecla USER (manual 3.9.2.3): cada softkey "User-Pref n" carga al instante el dataset
  // que tiene asignado. La asignacion se cambia en SETUP > User Preference.
  // De inicio se dejan asignados datasets de ejemplo. null = sin dataset asignado.
  const comunDatasetUsuario = {
    modoOperacion: 'Channel Power',
    rbw: '30 kHz',
    vbw: '300 kHz',
    detector: 'RMS',
    modoTraza: 'Clear/Write',
    tiempoBarridoMs: 300,
    triggerFuente: 'Free Run'
  };
  const datasetsEjemploUsuario = [
    Object.assign({}, comunDatasetUsuario, { nombre: 'UserPref1.set', estandarActivo: '3GPP WCDMA', frecuenciaCentroGhz: 2.1, spanMhz: 10, anchoCanalMhz: 3.84, referenciaDbm: -15.0 }),
    Object.assign({}, comunDatasetUsuario, { nombre: 'UserPref2.set', estandarActivo: 'User Std', frecuenciaCentroGhz: 0.91, spanMhz: 20, anchoCanalMhz: 5.0, referenciaDbm: -20.0 }),
    Object.assign({}, comunDatasetUsuario, { nombre: 'UserPref3.set', estandarActivo: 'LTE FDD', frecuenciaCentroGhz: 2.4, spanMhz: 40, anchoCanalMhz: 10.0, referenciaDbm: -10.0 }),
    Object.assign({}, comunDatasetUsuario, { nombre: 'UserPref4.set', estandarActivo: 'CDMA2000', frecuenciaCentroGhz: 1.8, spanMhz: 5, anchoCanalMhz: 1.25, referenciaDbm: -25.0 })
  ];
  const datasetsTeclaUsuario = datasetsEjemploUsuario.slice();
  // Asignacion en curso (SETUP > User Preference > User-Pref n)
  let userPrefEnEdicion = -1;
  let candidatosUserPref = [];


  // Unidades del eje vertical (manual 5.2.2.3); la conversion desde dBm esta en FSH4Util.offsetNivelDb
  const opcionesUnidades = Object.keys(U.OFFSET_UNIDAD_DB);

  // Nivel (dBm) de la linea superior de la reticula segun Ref Level y Ref Position (manual 5.2.2.1)
  function nivelSuperior(estado) {
    const ref = Number(estado.referenciaDbm);
    const rango = Number(estado.rangoVerticalDb) || 100;
    const pos = Number.isFinite(Number(estado.refPosicion)) ? Number(estado.refPosicion) : 10;
    return ref + ((10 - pos) / 10) * rango;
  }

  // Display Range (manual 5.2.2.2). El manual no enumera los rangos fijos: se ofrecen 100/50/20/10 dB.
  const rangosFijosDb = [100, 50, 20, 10];

  // Atenuacion automatica segun Ref Level (tabla del manual 5.2.2.5, pag. 113).
  // Columnas: [Low Noise sin preamp, Low Distortion sin preamp, Low Noise con preamp, Low Distortion con preamp]
  const tablaAtenuacion = [
    { hasta: -30, att: [0, 0, 0, 0] },
    { hasta: -25, att: [0, 0, 0, 5] },
    { hasta: -20, att: [0, 0, 0, 10] },
    { hasta: -15, att: [0, 5, 5, 15] },
    { hasta: -10, att: [0, 10, 10, 20] },
    { hasta: -5, att: [5, 15, 15, 25] },
    { hasta: 0, att: [10, 20, 20, 30] },
    { hasta: 5, att: [15, 25, 25, 35] },
    { hasta: 10, att: [20, 30, 30, 40] },
    { hasta: 15, att: [25, 35, 35, 40] },
    { hasta: 20, att: [30, 40, 40, 40] },
    { hasta: 25, att: [35, 40, 40, 40] },
    { hasta: 30, att: [40, 40, 40, 40] }
  ];

  function atenuacionAutomatica(estado) {
    const ref = Math.round(Number(estado.referenciaDbm));
    const fila = tablaAtenuacion.find((f) => ref <= f.hasta) || tablaAtenuacion[tablaAtenuacion.length - 1];
    const col = (estado.preamp ? 2 : 0) + (estado.attModo === 'Auto Low Noise' ? 0 : 1);
    return fila.att[col];
  }

  const fuentesTrigger = ['Free Run', 'Trace Video', 'External Rise', 'External Fall'];
  const modosTraza = ['Clear/Write', 'Average', 'Max Hold', 'Min Hold', 'View'];
  const detectoresTraza = ['Auto Peak', 'Max Peak', 'Min Peak', 'Sample', 'RMS'];
  const modosTraceMath = ['Off', 'Trace-Memory', 'Memory-Trace'];
  // RBW y VBW de 1 Hz a 3 MHz en secuencia 1-3-10 (manual 5.2.3.1 y 5.2.3.2)
  const opcionesRbw = ['1 Hz', '3 Hz', '10 Hz', '30 Hz', '100 Hz', '300 Hz', '1 kHz', '3 kHz', '10 kHz', '30 kHz', '100 kHz', '300 kHz', '1 MHz', '3 MHz'];
  const opcionesVbw = opcionesRbw.slice();
  // Secuencia 1-3-10 de RBW de 1 Hz a 3 MHz (manual 5.2.3.1)
  const pasosRbwHz = [1, 3, 10, 30, 100, 300, 1e3, 3e3, 10e3, 30e3, 100e3, 300e3, 1e6, 3e6];
  // Canal minimo 833 Hz (manual 5.1.2.3). Span = 1.2 x Ch BW por defecto; maximo 10 x Ch BW (5.1.2.4)
  const CH_BW_MIN_MHZ = 0.000833;
  const FACTOR_SPAN_CANAL = 1.2;
  const FACTOR_SPAN_CANAL_MAX = 10;

  // Lineas (manual 5.2.7-5.2.8)
  const etiquetasLineas = {
    displayLineDbm: 'Display Line:',
    limiteSupDbm: 'Upper Limit:',
    limiteInfDbm: 'Lower Limit:'
  };
  const opcionesLimite = ['Load From File...', 'Threshold', 'Unselect Limit'];
  // Con 100 dB de rango cada pixel equivale a 0.3 dB (manual 5.2.7): ~300 pasos verticales
  const PIXELES_VERTICALES = 300;

  function esParametroLinea(p) {
    return Object.prototype.hasOwnProperty.call(etiquetasLineas, p);
  }

  function nivelPorDefectoLinea(estado, parametro) {
    const ref = nivelSuperior(estado);
    const rango = Number(estado.rangoVerticalDb) || 100;
    const fraccion = parametro === 'limiteSupDbm' ? 0.2 : parametro === 'limiteInfDbm' ? 0.8 : 0.5;
    return Number((ref - rango * fraccion).toFixed(1));
  }

  function nivelLinea(estado, parametro) {
    const v = estado[parametro];
    return typeof v === 'number' ? v : nivelPorDefectoLinea(estado, parametro);
  }

  // ---------- Extensiones de los modos de medida (modos.js) ----------
  // Cada modo registra sus menus, la accion de cada softkey, sus desplegables y sus parametros
  // de entrada numerica. Si un menu, desplegable o parametro esta registrado aqui, tiene prioridad.
  // sustituto(menu, idx, estado): un modo puede cambiar una softkey de un menu comun
  // (p. ej. Marker Mode y Zoom con la carta de Smith); devuelve { etiqueta, accion } o null
  const ext = { softkeys: {}, submenus: {}, parametros: {}, sustituto: null };

  function extender(def) {
    if (!def) return;
    if (def.menus) Object.assign(menusPorTecla, def.menus);
    if (def.softkeys) Object.assign(ext.softkeys, def.softkeys);
    if (def.submenus) Object.assign(ext.submenus, def.submenus);
    if (def.parametros) Object.assign(ext.parametros, def.parametros);
    if (typeof def.sustituto === 'function') ext.sustituto = def.sustituto;
  }

  function sustitutoSoftkey(menu, idx, estado) {
    return ext.sustituto && estado ? ext.sustituto(menu, idx, estado) : null;
  }

  function parametroExt(nombre) {
    return Object.prototype.hasOwnProperty.call(ext.parametros, nombre) ? ext.parametros[nombre] : null;
  }

  // Funciones que los modos pueden usar desde sus manejadores
  const api = {
    obtener: () => global.FSH4Estado.obtener(),
    actualizar: (cambios) => global.FSH4Estado.actualizar(cambios),
    abrirSub: (tipo, titulo, opciones, actual) => abrirSubdesplegable(tipo, titulo, opciones, actual || ''),
    abrirCampo: (parametro) => { parametroSeleccionado = parametro; campoAbierto = true; },
    cerrarCampo: () => { campoAbierto = false; limpiarBuffer(); },
    aplicarMenu: (clave) => aplicarMenu(clave),
    mensaje: (texto) => global.FSH4Estado.actualizar({ estadoBarridoTexto: texto }),
    marca: (v) => (v ? '[X]' : '[ ]'),
    parametroActual: () => parametroSeleccionado,
    campoAbierto: () => campoAbierto,
    menuActual: () => menuActualKey,
    formatearFrecuenciaGhz: (v) => formatearFrecuenciaGhz(v),
    formatearFrecuenciaMhz: (v) => formatearFrecuenciaMhz(v),
    formatearNivel: (dbm, e) => formatearNivel(dbm, e),
    ajusteNivel: (e) => ejecutarAjusteNivelAutomatico(e)
  };

  function modos() {
    return global.FSH4Modos || null;
  }

  // Preferencias de usuario (SETUP > User Preference). Se conservan tras PRESET.
  const preferenciasUsuario = {
    capturaFormato: 'PNG',   // Capture Screen Format: PNG | JPG (manual 3.6)
    capturaDataset: false,   // Capture Dataset: la tecla de captura guarda tambien un dataset (manual 3.9.1.4)
    presetDataset: null,     // Preset Dataset: dataset que carga PRESET (manual 3.3)
    presetModo: 'Default'    // Preset Mode: 'Default' (fabrica) | 'User Defined' (Preset Dataset)
  };

  let menuActualKey = 'CH_POWER';
  let parametroSeleccionado = 'anchoCanalMhz';
  let bufferEntrada = '';
  let cursorPos = 0;
  let campoAbierto = false;
  let indiceRecallActual = 0;

  function estaEncendido() {
    return !global.FSH4Estado || global.FSH4Estado.obtener().encendido !== false;
  }

  // ---------- Buffer de entrada con cursor (manual 3.2.4: izq/der mueven el cursor) ----------
  function limpiarBuffer() {
    bufferEntrada = '';
    cursorPos = 0;
  }

  function bufferConCursor() {
    return bufferEntrada.slice(0, cursorPos) + '|' + bufferEntrada.slice(cursorPos);
  }

  function obtenerPicoPorDefecto() {
    if (global.FSH4Grafica && typeof global.FSH4Grafica.obtenerPicoIndice === 'function') {
      return global.FSH4Grafica.obtenerPicoIndice();
    }
    return 315;
  }

  // Frecuencia (GHz) de un punto de la traza; misma formula que el dibujo
  function rangoFrecuenciaGhz(estado) {
    const spanGhz = (Number(estado.spanMhz) || 10) / 1000;
    const centro = Number(estado.frecuenciaCentroGhz) || 2.1;
    const off = (Number(estado.freqOffsetMhz) || 0) / 1000;
    return {
      inicio: Math.max(0.0001, centro - spanGhz / 2) + off,
      fin: Math.min(3.6, centro + spanGhz / 2) + off
    };
  }

  // Start/Stop (manual 5.2.1.4). valorGhz es la frecuencia mostrada (incluye Freq Offset).
  // Se recalculan centro y span y el pie pasa a "Start"/"Stop". Stop se limita a 3.6 GHz.
  function fijarInicioFin(estado, esInicio, valorGhz) {
    const off = (Number(estado.freqOffsetMhz) || 0) / 1000;
    const spanGhz = (Number(estado.spanMhz) || 10) / 1000;
    const centro = Number(estado.frecuenciaCentroGhz) || 2.1;
    const SPAN_MIN_GHZ = 1e-8; // 10 Hz (manual 5.2.1.5)
    let inicio = Math.max(0, centro - spanGhz / 2);
    let fin = Math.min(3.6, centro + spanGhz / 2);
    const v = Math.max(0, Math.min(3.6, valorGhz - off));
    if (esInicio) {
      inicio = v;
      if (fin - inicio < SPAN_MIN_GHZ) fin = Math.min(3.6, inicio + spanGhz);
      if (fin - inicio < SPAN_MIN_GHZ) inicio = fin - SPAN_MIN_GHZ;
    } else {
      fin = v;
      if (fin - inicio < SPAN_MIN_GHZ) inicio = Math.max(0, fin - spanGhz);
      if (fin - inicio < SPAN_MIN_GHZ) fin = inicio + SPAN_MIN_GHZ;
    }
    global.FSH4Estado.actualizar({
      frecuenciaCentroGhz: Number(((inicio + fin) / 2).toFixed(9)),
      spanMhz: Number(((fin - inicio) * 1000).toFixed(6)),
      vistaFrecuencia: 'startstop'
    });
  }

  function frecuenciaDeIndiceGhz(estado, indice) {
    const r = rangoFrecuenciaGhz(estado);
    return r.inicio + (indice / 630) * (r.fin - r.inicio);
  }

  function indiceDeFrecuenciaGhz(estado, freqGhz) {
    const r = rangoFrecuenciaGhz(estado);
    const ancho = r.fin - r.inicio;
    if (ancho <= 0) return 0;
    return Math.max(0, Math.min(630, Math.round(((freqGhz - r.inicio) / ancho) * 630)));
  }

  // Eje X de los marcadores: frecuencia en Spectrum o el eje propio del modo
  // (DTF en metros, scan del receptor...). unidad 'GHz' = frecuencia.
  function ejeMarcador(estado) {
    const M = modos();
    const fuente = M && M.esModoPropio(estado) ? M.fuenteTraza(estado) : null;
    const ex = fuente && typeof fuente.ejeX === 'function' ? fuente.ejeX(estado) : null;
    if (ex) return { inicio: ex.inicio, fin: ex.fin, unidad: ex.unidad || 'GHz', fmt: ex.fmt || null, propio: true };
    const r = rangoFrecuenciaGhz(estado);
    return { inicio: r.inicio, fin: r.fin, unidad: 'GHz', fmt: null, propio: false };
  }

  function valorDeIndiceMarcador(estado, indice) {
    const e = ejeMarcador(estado);
    return e.inicio + (indice / 630) * (e.fin - e.inicio);
  }

  function indiceDeValorMarcador(estado, valor) {
    const e = ejeMarcador(estado);
    const ancho = e.fin - e.inicio;
    if (ancho <= 0) return 0;
    return Math.max(0, Math.min(630, Math.round(((valor - e.inicio) / ancho) * 630)));
  }

  // Rango de indices donde actuan Peak/Next Peak/Minimum (manual 5.2.6.7)
  function rangoBusqueda(estado) {
    if (!estado.busquedaLimitesOn) return [0, 630];
    const r = rangoFrecuenciaGhz(estado);
    const inf = typeof estado.busquedaInfGhz === 'number' ? estado.busquedaInfGhz : r.inicio;
    const sup = typeof estado.busquedaSupGhz === 'number' ? estado.busquedaSupGhz : r.fin;
    const a = indiceDeFrecuenciaGhz(estado, Math.min(inf, sup));
    const b = indiceDeFrecuenciaGhz(estado, Math.max(inf, sup));
    return [a, b];
  }

  function marcadorActivo(estado) {
    const lista = Array.isArray(estado.marcadores) ? estado.marcadores : [];
    if (!lista.length) return null;
    return lista.find((m) => m.id === estado.marcadorActivoId) || lista[lista.length - 1];
  }

  // Borrado de marcadores (manual 5.2.6.6)
  function borrarMarcadores(estado, modo) {
    let lista = Array.isArray(estado.marcadores) ? estado.marcadores.slice() : [];
    const activo = marcadorActivo(estado);
    if (modo === 'Delete All') {
      lista = [];
    } else if (modo === 'Delete All Delta') {
      lista = lista.filter((m) => m.tipo !== 'D');
    } else if (modo === 'Delete Selected' && activo) {
      // Si se borra M1 tambien se borran los delta, que son relativos a el
      lista = activo.id === 1
        ? lista.filter((m) => m.id !== 1 && m.tipo !== 'D')
        : lista.filter((m) => m.id !== activo.id);
    }
    const existe = (id) => lista.some((m) => m.id === id);
    global.FSH4Estado.actualizar({
      marcadores: lista,
      marcadorActivoId: lista.length ? lista[lista.length - 1].id : null,
      funcNoiseId: existe(estado.funcNoiseId) ? estado.funcNoiseId : null,
      funcCountId: existe(estado.funcCountId) ? estado.funcCountId : null,
      ndbActivo: existe(1) ? estado.ndbActivo : false
    });
  }

  // Posicionado automatico del marcador activo (manual 5.2.6.5)
  function indiceAutomatico(modo, indiceActual, estadoOpc) {
    const lim = rangoBusqueda(estadoOpc || (global.FSH4Estado ? global.FSH4Estado.obtener() : {}));
    const niveles = global.FSH4Grafica && typeof global.FSH4Grafica.capturarTrazaActual === 'function'
      ? global.FSH4Grafica.capturarTrazaActual()
      : null;
    if (!Array.isArray(niveles) || !niveles.length) return indiceActual;
    const n = niveles.length;
    if (modo === 'peak' || modo === 'min') {
      let mejor = lim[0];
      for (let i = lim[0] + 1; i <= lim[1]; i++) {
        if (modo === 'peak' ? niveles[i] > niveles[mejor] : niveles[i] < niveles[mejor]) mejor = i;
      }
      return mejor;
    }
    // Next Peak: maximo local mas alto por debajo del nivel actual (o igual en otra posicion)
    const nivelActual = niveles[Math.max(0, Math.min(n - 1, indiceActual))];
    let mejor = -1;
    for (let i = Math.max(1, lim[0]); i <= Math.min(n - 2, lim[1]); i++) {
      if (i === indiceActual) continue;
      if (!(niveles[i] >= niveles[i - 1] && niveles[i] > niveles[i + 1])) continue;
      if (niveles[i] > nivelActual) continue;
      if (mejor < 0 || niveles[i] > niveles[mejor]) mejor = i;
    }
    return mejor < 0 ? indiceActual : mejor;
  }

  // ---------- Acoplamientos automaticos (manual 5.2.3 y 5.2.4.1) ----------
  // Supuesto de diseño: el manual no da la razon span/RBW exacta; se usa ~100 puntos de RBW por span.
  function calcularRbwAutoHz(spanMhz) {
    const objetivo = Math.max(1, (Number(spanMhz) * 1e6) / 100);
    let elegido = pasosRbwHz[0];
    pasosRbwHz.forEach((p) => {
      if (p <= objetivo) elegido = p;
    });
    return elegido;
  }

  // SWT minimo: 20 ms por cada 600 MHz de span (manual 5.2.4.1) y
  // crece con 1/RBW^2 (RBW/3 -> SWT x9, manual 5.2.3.1).
  // Limites del SWT (manual 5.2.4.1): con span > 0, 20 ms por cada 600 MHz de span como minimo;
  // en Zero Span, de 200 us a 1000 s
  const SWT_MAX_MS = 1e6;
  function swtMinimoMs(estado) {
    if (estado && estado.spanCero) return 0.2;
    const spanMhz = Math.max(0, Number(estado && estado.spanMhz) || 0);
    return Math.max(20, (spanMhz / 600) * 20);
  }

  function calcularTiempoBarridoAutoMs(estado) {
    const spanMhz = Math.max(0.01, Number(estado.spanMhz) || 10);
    const rbwHz = Math.max(1, parsearHz(estado.rbw) || 30e3);
    const porSpan = (spanMhz / 600) * 20;
    const porRbw = 2.5 * ((spanMhz * 1e6) / (rbwHz * rbwHz)) * 1000;
    // Tope de 1000 s (manual 5.2.3.1: el SWT maximo permitido)
    return Number(Math.min(SWT_MAX_MS, Math.max(20, porSpan, porRbw)).toFixed(1));
  }

  // Los marcadores conservan su frecuencia (o distancia, en DTF) al cambiar el span o el centro:
  // con menos span se separan en pantalla. Se guardan como pixel (0..630, manual 5.2.6.8),
  // asi que se recolocan cuando cambia el eje. m.valor guarda el valor exacto para que
  // acercar y alejar varias veces no acumule el redondeo al pixel; si queda fuera, va al borde.
  // Solo con la misma lista de marcadores y el mismo modo: al recuperar un dataset o volver
  // a otro modo llegan marcadores y eje juntos, y no hay que moverlos.
  let ejeAnteriorMarcadores = null;
  function seguirMarcadores(estado) {
    const eje = ejeMarcador(estado);
    const firma = [estado.modo || 'SPECTRUM', !!estado.spanCero, eje.unidad].join('|');
    const lista = Array.isArray(estado.marcadores) ? estado.marcadores : null;
    const prev = ejeAnteriorMarcadores;
    ejeAnteriorMarcadores = { inicio: eje.inicio, fin: eje.fin, firma, lista };
    if (!prev || !lista || !lista.length || prev.lista !== lista || prev.firma !== firma) return;
    if (prev.inicio === eje.inicio && prev.fin === eje.fin) return;
    const anchoPrev = prev.fin - prev.inicio;
    const ancho = eje.fin - eje.inicio;
    if (!(anchoPrev > 0) || !(ancho > 0)) return;
    const indiceEn = (ini, an, v) => Math.max(0, Math.min(630, Math.round(((v - ini) / an) * 630)));
    lista.forEach((m) => {
      if (typeof m.indice !== 'number') return;
      const exacto = typeof m.valor === 'number' && indiceEn(prev.inicio, anchoPrev, m.valor) === m.indice;
      const v = exacto ? m.valor : prev.inicio + (m.indice / 630) * anchoPrev;
      m.valor = v;
      m.indice = indiceEn(eje.inicio, ancho, v);
    });
  }

  function aplicarAcoplamientos(estado) {
    if (estado.rbwAuto) {
      estado.rbw = formatearHz(calcularRbwAutoHz(estado.spanMhz));
    }
    if (estado.vbwAuto) {
      estado.vbw = estado.rbw;
    }
    if (estado.autoTiempoBarrido) {
      estado.tiempoBarridoMs = calcularTiempoBarridoAutoMs(estado);
    }
    // RF Att acoplada al Ref Level salvo en modo Manual (manual 5.2.2.5)
    if (estado.attModo !== 'Manual') {
      estado.atenuacionDb = atenuacionAutomatica(estado);
      estado.atenuacionManual = false;
    }
  }

  function acotarSpanPorCanal(spanMhz, chMhz) {
    return Math.max(FACTOR_SPAN_CANAL * chMhz, Math.min(FACTOR_SPAN_CANAL_MAX * chMhz, spanMhz));
  }

  // ---------- Niveles con unidad ----------
  function formatearNivel(dbm, estado) {
    const unidad = U.unidadNivel(estado);
    return `${(Number(dbm) + offsetUnidad(estado)).toFixed(1)} ${unidad}`;
  }

  function asegurarEstadoBarrido(estado) {
    if (typeof estado.autoTiempoBarrido !== 'boolean') estado.autoTiempoBarrido = false;
    if (!Number(estado.tiempoBarridoMs)) estado.tiempoBarridoMs = 300;
    if (!estado.modoOperacion) estado.modoOperacion = 'Channel Power';
    if (typeof estado.estandarActivo !== 'string') estado.estandarActivo = '3GPP WCDMA';
    if (!estado.rbw) estado.rbw = '30 kHz';
    if (!estado.vbw) estado.vbw = '300 kHz';
    if (typeof estado.atenuacionDb !== 'number') estado.atenuacionDb = 5;
    if (!estado.attModo) estado.attModo = 'Auto Low Distortion';
    if (typeof estado.preamp !== 'boolean') estado.preamp = false;
    if (Number(estado.impedanciaOhm) !== 75) estado.impedanciaOhm = 50;
    if (!Number.isFinite(Number(estado.refPosicion))) estado.refPosicion = 10;
    if (!estado.cfStepModo) estado.cfStepModo = '0.1 x Span';
    if (estado.vistaFrecuencia !== 'startstop') estado.vistaFrecuencia = 'center';
    if (!estado.unidadPotencia) estado.unidadPotencia = 'dBm';
    if (!estado.unidadEje) estado.unidadEje = 'dBm';
    if (typeof estado.refOffsetDb !== 'number') estado.refOffsetDb = 0;
    if (!estado.modoBarrido) estado.modoBarrido = 'Continuous';
    if (!estado.triggerFuente) estado.triggerFuente = 'Free Run';
    if (!Number(estado.rangoVerticalDb)) estado.rangoVerticalDb = 100.0;
    if (!estado.modoTraza) estado.modoTraza = 'Clear/Write';
    if (!estado.detector) estado.detector = 'RMS';
    if (!estado.traceMath) estado.traceMath = 'Off';
    if (!Array.isArray(estado.datasetsGuardados)) estado.datasetsGuardados = [];
  }

  function asegurarEstadoMarcador(estado) {
    if (!Array.isArray(estado.marcadores)) {
      if (estado.marcador && estado.marcador.activo) {
        const listaMigrada = [{ id: 1, tipo: 'M', indice: Number(estado.marcador.indice) || obtenerPicoPorDefecto() }];
        if (estado.marcador.deltaActivo) {
          listaMigrada.push({ id: 2, tipo: 'D', indice: Number(estado.marcador.deltaIndice) || 255 });
        }
        estado.marcadores = listaMigrada;
        estado.marcadorActivoId = listaMigrada[listaMigrada.length - 1].id;
      } else {
        const pico = obtenerPicoPorDefecto();
        estado.marcadores = [{ id: 1, tipo: 'M', indice: pico }];
        estado.marcadorActivoId = 1;
      }
    }

    if (!estado.marcadores.length) {
      const pico = obtenerPicoPorDefecto();
      estado.marcadores.push({ id: 1, tipo: 'M', indice: pico });
      estado.marcadorActivoId = 1;
    }

    if (!estado.marcadores.some((m) => m.id === estado.marcadorActivoId)) {
      estado.marcadorActivoId = estado.marcadores[estado.marcadores.length - 1].id;
    }

    return estado.marcadores;
  }

  function abrirSubdesplegable(tipo, titulo, opciones, valorActual) {
    if (!global.FSH4Estado) return;
    const idxInicial = Math.max(0, opciones.indexOf(valorActual));
    global.FSH4Estado.actualizar({
      subdesplegable: {
        tipo,
        titulo,
        opciones: opciones.slice(),
        indiceSeleccionado: idxInicial
      }
    });
  }

  // Lista de datasets para asignar a User-Pref n: ninguno, los de ejemplo y los guardados
  // Lista de datasets para el Preset Dataset: ninguno, los de ejemplo y los guardados
  let candidatosPreset = [];
  function abrirSelectorPreset() {
    const estado = global.FSH4Estado.obtener();
    const guardados = Array.isArray(estado.datasetsGuardados) ? estado.datasetsGuardados : [];
    candidatosPreset = [null].concat(datasetsEjemploUsuario, guardados);
    const actual = preferenciasUsuario.presetDataset;
    abrirSubdesplegable('PRESET_DS', 'Preset Dataset', candidatosPreset.map((ds) => (ds ? ds.nombre : '(none)')),
      actual ? actual.nombre : '(none)');
  }

  function abrirSelectorUserPref(indiceTecla) {
    const estado = global.FSH4Estado.obtener();
    const guardados = Array.isArray(estado.datasetsGuardados) ? estado.datasetsGuardados : [];
    userPrefEnEdicion = indiceTecla;
    candidatosUserPref = [null].concat(datasetsEjemploUsuario, guardados);
    const nombres = candidatosUserPref.map((ds) => (ds ? ds.nombre : '(none)'));
    const actual = datasetsTeclaUsuario[indiceTecla];
    abrirSubdesplegable('USER_PREF_DS', `User-Pref ${indiceTecla + 1}`, nombres, actual ? actual.nombre : '(none)');
  }

  // ---------- Desplegables del modo Spectrum ----------
  // Un manejador por tipo de desplegable: recibe la opcion elegida (texto) y el desplegable.
  // Cada manejador decide si cierra el desplegable o abre otro / un campo de entrada.
  const cerrarSub = (extra) => global.FSH4Estado.actualizar(Object.assign({ subdesplegable: null }, extra));

  // Activa un transductor ("Nombre (unidad)") o lo quita con "(None)". El FSH4 muestra su nombre
  // en pantalla y desplaza el nivel de referencia con el valor maximo (manual 5.4 y 5.4.2).
  function elegirTransductor(campo, op) {
    const nombre = op === '(None)' ? '' : String(op).replace(/ \([^)]*\)$/, '');
    const T = global.FSH4Transductores;
    const e = global.FSH4Estado.obtener();
    const antes = Object.assign({}, e);
    const patch = { [campo]: nombre };
    const despues = Object.assign({}, e, patch);
    // El Ref Level interno se mantiene: la reticula se desplaza con el transductor
    const aviso = nombre && T ? `Transducer: ${nombre}` : (T && T.activo(antes) && !T.activo(despues) ? 'Transducer Off' : '');
    patch.estadoBarridoTexto = aviso;
    cerrarSub(patch);
  }

  function manejadorLimite(param) {
    return (op) => {
      if (op === 'Threshold') {
        abrirCampo(param);
        cerrarSub();
      } else if (op === 'Unselect Limit') {
        cerrarSub({ [param]: null });
      } else {
        // La carga de archivos .abslim/.rellim requiere R&S InstrumentView (manual 5.2.8)
        cerrarSub({ estadoBarridoTexto: 'No Limit Files' });
      }
    };
  }

  const submenusBase = {
    // Detector automatico segun modo de traza (manual 5.2.5.2)
    TRACE_MODE: (op) => {
      const patch = { modoTraza: op, detectorAuto: true };
      if (op === 'Max Hold') patch.detector = 'Max Peak';
      else if (op === 'Min Hold') patch.detector = 'Min Peak';
      else if (op === 'Average') patch.detector = 'Sample';
      else if (op === 'Clear/Write') patch.detector = 'Auto Peak';
      cerrarSub(patch);
    },
    // Seleccion manual: el detector deja de depender del modo de traza
    // El SWT automatico no depende del detector (manual 5.2.4.1: el mas corto posible para el span
    // y el RBW): con RMS la traza solo se estabiliza al subir el SWT a mano (manual 5.2.5.2).
    DETECTOR: (op) => {
      const e = global.FSH4Estado.obtener();
      const aviso = op === 'RMS' && e.autoTiempoBarrido && !e.spanCero
        ? 'RMS: increase SWT (SWEEP > Manual SWP Time) for a stable trace' : '';
      cerrarSub({ detector: op, detectorAuto: false, estadoBarridoTexto: aviso });
    },
    TRIGGER: (op) => {
      const limpio = String(op).replace(/^\[[ X]\]\s*/, '');
      if (limpio.indexOf('Trigger Delay') === 0) { abrirCampo('triggerDelayMs'); cerrarSub(); }
      else if (limpio.indexOf('Video Level') === 0) { abrirCampo('triggerVideoPct'); cerrarSub(); }
      else cerrarSub({ triggerFuente: limpio });
    },
    RBW: (op) => cerrarSub({ rbw: op, rbwAuto: false }),
    VBW: (op) => cerrarSub({ vbw: op, vbwAuto: false }),
    UNIT: (op) => {
      // Con un factor de antena activo no se puede elegir otra unidad (manual 5.4.1)
      const T = global.FSH4Transductores;
      if (T && T.unidad(global.FSH4Estado.obtener())) cerrarSub();
      else cerrarSub({ unidadEje: op });
    },
    // Transductores (manual 5.4): el primario puede ser de cualquier unidad; el secundario, solo dB
    TRANSDUCER: (op) => {
      const T = global.FSH4Transductores;
      const e = global.FSH4Estado.obtener();
      if (!T) { cerrarSub(); return; }
      const sec = op.indexOf('Secondary') >= 0;
      const nombres = ['(None)'].concat(T.lista(sec ? 'dB' : null));
      const actual = (sec ? e.transductorSecundario : e.transductorPrimario) || '(None)';
      abrirSubdesplegable(sec ? 'TRANSD_SEC' : 'TRANSD_PRI', sec ? 'Secondary Transducer (dB)' : 'Primary Transducer',
        nombres.map((n) => (n === '(None)' ? n : `${n} (${T.obtener(n).unidad})`)),
        actual === '(None)' ? actual : `${actual} (${(T.obtener(actual) || {}).unidad})`);
    },
    TRANSD_PRI: (op) => elegirTransductor('transductorPrimario', op),
    TRANSD_SEC: (op) => elegirTransductor('transductorSecundario', op),
    LIMIT_SUP: manejadorLimite('limiteSupDbm'),
    LIMIT_INF: manejadorLimite('limiteInfDbm'),
    MKR_FUNC: (op) => {
      const e = global.FSH4Estado.obtener();
      const act = marcadorActivo(e);
      const patch = {};
      const demod = op.match(/\] (AM|FM) Demodulation/);
      if (demod) {
        // Seleccionar de nuevo el demodulador activo lo apaga. Al encenderlo, el FSH4 apaga el
        // Noise Marker y el contador de frecuencia (manual 5.2.6.8)
        const nuevo = e.funcDemod === demod[1] ? '' : demod[1];
        patch.funcDemod = nuevo;
        if (nuevo) { patch.funcNoiseId = null; patch.funcCountId = null; }
        patch.estadoBarridoTexto = nuevo ? `${nuevo} Demodulation On` : 'Demodulation Off';
      } else if (op.indexOf('Time...') === 0) {
        abrirCampo('demodTiempoMs');
      } else if (op.indexOf('Volume...') === 0) {
        abrirCampo('demodVolumenPct');
      } else if (op.indexOf('Noise') >= 0) {
        // Seleccionar de nuevo una funcion activa la desactiva (manual 5.2.6.8)
        patch.funcNoiseId = e.funcNoiseId ? null : (act ? act.id : null);
        if (patch.funcNoiseId) patch.funcDemod = '';
      } else if (op.indexOf('Frequency Count Resolution') === 0) {
        patch.funcCountRes = e.funcCountRes === 'High' ? 'Low' : 'High';
      } else if (op.indexOf('Frequency Count') >= 0) {
        patch.funcCountId = e.funcCountId ? null : (act ? act.id : null);
        if (patch.funcCountId) patch.funcDemod = '';
      } else if (op.indexOf('n dB Down') >= 0) {
        if (e.ndbActivo && campoAbierto && parametroSeleccionado === 'ndbDown') {
          patch.ndbActivo = false;
          campoAbierto = false;
        } else {
          // Activa (3 dB por defecto) y abre el campo para ajustar n
          patch.ndbActivo = true;
          abrirCampo('ndbDown');
        }
      }
      cerrarSub(patch);
    },
    MKR_SEARCH: (op) => {
      const e = global.FSH4Estado.obtener();
      if (op.indexOf('Search Limits On/Off') >= 0) {
        cerrarSub({ busquedaLimitesOn: !e.busquedaLimitesOn });
      } else {
        abrirCampo(op === 'Lower Limit' ? 'busquedaInfGhz' : 'busquedaSupGhz');
        cerrarSub();
      }
    },
    MKR_DEL: (op) => {
      cerrarSub();
      borrarMarcadores(global.FSH4Estado.obtener(), op);
    },
    LINES_OPT: () => cerrarSub({ audioBeep: global.FSH4Estado.obtener().audioBeep === false }),
    USER_PREF: (op) => {
      const mUser = op.match(/^User-Pref (\d+):/);
      if (mUser) {
        // Asignar dataset a la tecla (manual 3.9.2.3): lista de datasets disponibles
        abrirSelectorUserPref(Number(mUser[1]) - 1);
        return;
      }
      if (op.indexOf('Preset Dataset') === 0) {
        abrirSelectorPreset();
        return;
      }
      if (op.indexOf('Preset Mode') === 0) {
        abrirSubdesplegable('PRESET_MODE', 'Preset Mode', ['Default', 'User Defined'], preferenciasUsuario.presetModo);
        return;
      }
      if (op.indexOf('Capture Screen Format') === 0) {
        preferenciasUsuario.capturaFormato = preferenciasUsuario.capturaFormato === 'PNG' ? 'JPG' : 'PNG';
      } else if (op.indexOf('Capture Dataset') >= 0) {
        preferenciasUsuario.capturaDataset = !preferenciasUsuario.capturaDataset;
      }
      cerrarSub();
    },
    PRESET_DS: (op, sub) => {
      const idx = sub.opciones.indexOf(op);
      preferenciasUsuario.presetDataset = idx > 0 ? candidatosPreset[idx] : null;
      cerrarSub({ estadoBarridoTexto: `Preset Dataset: ${idx > 0 ? op : 'none'}` });
    },
    PRESET_MODE: (op) => {
      preferenciasUsuario.presetModo = op === 'User Defined' ? 'User Defined' : 'Default';
      cerrarSub({ estadoBarridoTexto: `Preset Mode: ${preferenciasUsuario.presetModo}` });
    },
    USER_PREF_DS: (op, sub) => {
      const idx = sub.opciones.indexOf(op);
      if (userPrefEnEdicion >= 0 && idx >= 0) {
        datasetsTeclaUsuario[userPrefEnEdicion] = candidatosUserPref[idx] || null;
      }
      const n = userPrefEnEdicion + 1;
      userPrefEnEdicion = -1;
      cerrarSub({ estadoBarridoTexto: idx > 0 ? `User-Pref ${n}: ${op}` : `User-Pref ${n}: none` });
    },
    // RF Att / Amp / Imp (manual 5.2.2.5 a 5.2.2.7)
    RF_ATT: (op) => {
      const patch = {};
      if (op.indexOf('Auto Low Distortion') >= 0) {
        patch.attModo = 'Auto Low Distortion';
      } else if (op.indexOf('Auto Low Noise') >= 0) {
        patch.attModo = 'Auto Low Noise';
      } else if (op.indexOf('Manual') >= 0) {
        // Abre el campo de entrada: 0 a 40 dB en pasos de 5 dB
        patch.attModo = 'Manual';
        patch.atenuacionManual = true;
        abrirCampo('atenuacionDb');
      } else if (op.indexOf('Preamp On') >= 0) {
        patch.preamp = true;
      } else if (op.indexOf('Preamp Off') >= 0) {
        patch.preamp = false;
      } else if (op.indexOf('75') >= 0) {
        patch.impedanciaOhm = 75;
      } else if (op.indexOf('50') >= 0) {
        patch.impedanciaOhm = 50;
      }
      cerrarSub(patch);
    },
    // Display Range y Ref Position (manual 5.2.2.1 y 5.2.2.2)
    RANGE_REF_POS: (op) => {
      const fijo = rangosFijosDb.find((r) => op.indexOf(`] ${r} dB`) >= 0);
      if (fijo) {
        cerrarSub({ rangoVerticalDb: fijo });
        return;
      }
      if (op.indexOf('Manual Range') >= 0) abrirCampo('rangoVerticalDb');
      else if (op.indexOf('Ref Position') >= 0) abrirCampo('refPosicion');
      cerrarSub();
    },
    // CF Step Size (manual 5.2.1.2)
    CF_STEP: (op) => {
      if (op.indexOf('Manual') >= 0) {
        abrirCampo('cfStepMhz');
        cerrarSub({ cfStepModo: 'Manual' });
      } else {
        parametroSeleccionado = 'frecuenciaCentroGhz';
        cerrarSub({ cfStepModo: op.indexOf('Center') >= 0 ? '=Center' : '0.1 x Span' });
      }
    }
  };

  function aplicarOpcionSubdesplegable(sub, opcionElegida) {
    if (!global.FSH4Estado || !sub || !opcionElegida) return;
    if (ext.submenus[sub.tipo]) {
      // Desplegable de un modo: se cierra y el manejador puede abrir otro
      cerrarSub();
      ext.submenus[sub.tipo](opcionElegida, sub, global.FSH4Estado.obtener(), api);
      return;
    }
    const manejador = submenusBase[sub.tipo];
    if (manejador) manejador(opcionElegida, sub);
    else cerrarSub();   // desplegables solo informativos (INFO)
  }

  function obtenerPestanasSoftkey() {
    return Array.from(document.querySelectorAll('.lcd-softkey-bar .softkey-tab'));
  }

  function obtenerBotonesFisicosF() {
    return Array.from(document.querySelectorAll('.f-keys-row .btn-fkey'));
  }

  // Centro mostrado = centro + Freq Offset (manual 5.2.1.3)
  function centroMostradoGhz(estado) {
    return Number(estado.frecuenciaCentroGhz) + (Number(estado.freqOffsetMhz) || 0) / 1000;
  }

  // Conversion de lo tecleado segun la tecla de unidad (manual 3.2.2)
  const conversiones = { GHz: U.teclaAGhz, MHz: U.teclaAMhz, ms: U.teclaAMs };
  // ---------- Campos numericos del modo Spectrum ----------
  // Cada campo define:
  //   etiqueta            texto del campo de entrada (o funcion del estado)
  //   magnitud            'GHz' | 'MHz' | 'ms': como se convierte lo tecleado (val); sin ella, val = raw
  //   valor(e)            valor mostrado en el campo cuando no se esta tecleando
  //   confirmar(val, raw, unidad, e)   aplica un valor tecleado
  //   paso(dir, porCursor, e)          rueda (1 paso) o cursores arriba/abajo; false = no hay que refrescar
  // Los modos de medida registran campos con la misma idea (FSH4Menus.extender({ parametros })).
  const pasoAnchoCanal = (direccion, porCursor, estado) => {
    const esCanalPower = estado.modoOperacion === 'Channel Power';
    const pasoBw = Math.max(0.001, Number(estado.anchoCanalMhz) * 0.05);
    const maxCh = esCanalPower ? 3600 / FACTOR_SPAN_CANAL : Number(estado.spanMhz);
    const nuevo = Math.max(CH_BW_MIN_MHZ, Math.min(maxCh, Number(estado.anchoCanalMhz) + direccion * pasoBw));
    const patch = { anchoCanalMhz: Number(nuevo.toFixed(6)) };
    if (esCanalPower) patch.spanMhz = Number((FACTOR_SPAN_CANAL * nuevo).toFixed(6));
    global.FSH4Estado.actualizar(patch);
  };

  function campoLinea(parametro) {
    return {
      etiqueta: etiquetasLineas[parametro],
      valor: (e) => formatearNivel(nivelLinea(e, parametro), e),
      confirmar: (val, raw, unidad, e) => {
        let v = conSignoDeTecla(raw, unidad) - offsetUnidad(e);
        const ref = nivelSuperior(e);
        const rango = Number(e.rangoVerticalDb) || 100;
        if (parametro === 'displayLineDbm') {
          // Redondeo a la resolucion vertical de la pantalla (manual 5.2.7)
          const res = rango / PIXELES_VERTICALES;
          v = Math.max(ref - rango, Math.min(ref, v));
          v = ref - Math.round((ref - v) / res) * res;
          global.FSH4Estado.actualizar({ displayLineDbm: Number(v.toFixed(2)), displayLineActiva: true });
        } else {
          v = Math.max(-150, Math.min(40, v));
          global.FSH4Estado.actualizar({ [parametro]: Number(v.toFixed(2)) });
        }
      },
      // Rueda: 1 pixel; cursores: 10 % del rango (manual 5.2.7)
      paso: (direccion, porCursor, e) => {
        const activa = parametro === 'displayLineDbm' ? e.displayLineActiva === true : typeof e[parametro] === 'number';
        if (!activa) return false;
        const ref = nivelSuperior(e);
        const rango = Number(e.rangoVerticalDb) || 100;
        const paso = porCursor ? rango * 0.1 : rango / PIXELES_VERTICALES;
        let nuevo = Number(e[parametro]) + direccion * paso;
        if (parametro === 'displayLineDbm') nuevo = Math.max(ref - rango, Math.min(ref, nuevo));
        else nuevo = Math.max(-150, Math.min(40, nuevo));
        global.FSH4Estado.actualizar({ [parametro]: Number(nuevo.toFixed(2)) });
      }
    };
  }

  function campoLimiteBusqueda(esInf) {
    return {
      etiqueta: esInf ? 'Search Lower:' : 'Search Upper:',
      magnitud: 'GHz',
      valor: (e) => {
        const r = rangoFrecuenciaGhz(e);
        const clave = esInf ? 'busquedaInfGhz' : 'busquedaSupGhz';
        return formatearFrecuenciaGhz(typeof e[clave] === 'number' ? e[clave] : (esInf ? r.inicio : r.fin));
      },
      // val en GHz; el limite inferior no puede quedar por encima del superior
      confirmar: (val, raw, unidad, e) => {
        const r = rangoFrecuenciaGhz(e);
        const v = Math.max(0.0001, Math.min(3.6, val));
        let inf = typeof e.busquedaInfGhz === 'number' ? e.busquedaInfGhz : r.inicio;
        let sup = typeof e.busquedaSupGhz === 'number' ? e.busquedaSupGhz : r.fin;
        if (esInf) inf = v; else sup = v;
        if (inf > sup) { const t = inf; inf = sup; sup = t; }
        global.FSH4Estado.actualizar({ busquedaInfGhz: Number(inf.toFixed(9)), busquedaSupGhz: Number(sup.toFixed(9)) });
      }
    };
  }

  function campoInicioFin(esInicio) {
    return {
      etiqueta: esInicio ? 'Start:' : 'Stop:',
      magnitud: 'GHz',
      valor: (e) => formatearFrecuenciaGhz(esInicio ? rangoFrecuenciaGhz(e).inicio : rangoFrecuenciaGhz(e).fin),
      confirmar: (val, raw, unidad, e) => fijarInicioFin(e, esInicio, val),
      paso: (direccion, porCursor, e) => {
        const spanGhz = Number(e.spanMhz) / 1000;
        const paso = porCursor ? spanGhz * 0.1 : spanGhz / 630;
        const r = rangoFrecuenciaGhz(e);
        fijarInicioFin(e, esInicio, (esInicio ? r.inicio : r.fin) + direccion * paso);
      }
    };
  }

  const parametrosBase = {
    frecuenciaCentroGhz: {
      etiqueta: 'Center:',
      magnitud: 'GHz',
      valor: (e) => formatearFrecuenciaGhz(centroMostradoGhz(e)),
      // Se teclea el centro mostrado (con Freq Offset); internamente se guarda el centro fisico
      confirmar: (val, raw, unidad, e) => {
        const fisico = val - (Number(e.freqOffsetMhz) || 0) / 1000;
        const clamped = Math.max(0.0001, Math.min(3.6, fisico));
        global.FSH4Estado.actualizar({ frecuenciaCentroGhz: Number(clamped.toFixed(9)), vistaFrecuencia: 'center' });
      },
      // Paso (manual 5.2.1.2): por defecto rueda = 1 pixel (span/630), cursores = 10 % del span.
      // Con "=Center" o "Manual" el paso es el centro o el CF Step definido.
      paso: (direccion, porCursor, e) => {
        const spanGhz = Number(e.spanMhz) / 1000;
        let pasoGhz;
        if (e.cfStepModo === '=Center') pasoGhz = Number(e.frecuenciaCentroGhz);
        else if (e.cfStepModo === 'Manual' && Number(e.cfStepMhz) > 0) pasoGhz = Number(e.cfStepMhz) / 1000;
        else pasoGhz = porCursor ? spanGhz * 0.1 : spanGhz / 630;
        pasoGhz = Math.max(1e-9, pasoGhz);
        const nuevo = Math.max(0.0001, Math.min(3.6, Number(e.frecuenciaCentroGhz) + direccion * pasoGhz));
        global.FSH4Estado.actualizar({ frecuenciaCentroGhz: Number(nuevo.toFixed(9)), vistaFrecuencia: 'center' });
      }
    },
    freqInicioGhz: campoInicioFin(true),
    freqFinGhz: campoInicioFin(false),
    atenuacionDb: {
      etiqueta: 'RF Att:',
      valor: (e) => `${Number(e.atenuacionDb)} dB`,
      // Manual: 0 a 40 dB en pasos de 5 dB; punto rojo en "Att:" (manual 5.2.2.5)
      confirmar: (val, raw) => {
        const att = Math.max(0, Math.min(40, Math.round(raw / 5) * 5));
        global.FSH4Estado.actualizar({ atenuacionDb: att, attModo: 'Manual', atenuacionManual: true });
      },
      paso: (direccion, porCursor, e) => {
        const att = Math.max(0, Math.min(40, (Number(e.atenuacionDb) || 0) + direccion * 5));
        global.FSH4Estado.actualizar({ atenuacionDb: att, attModo: 'Manual', atenuacionManual: true });
      }
    },
    rangoVerticalDb: {
      etiqueta: 'Range:',
      valor: (e) => `${Number(e.rangoVerticalDb)} dB`,
      // Manual Range (manual 5.2.2.2). Supuesto: de 1 a 200 dB
      confirmar: (val, raw) => {
        const rango = Math.max(1, Math.min(200, Math.abs(raw)));
        global.FSH4Estado.actualizar({ rangoVerticalDb: Number(rango.toFixed(1)) });
      },
      paso: (direccion, porCursor, e) => {
        const actual = Number(e.rangoVerticalDb) || 100;
        const paso = actual > 20 ? 10 : 1;
        global.FSH4Estado.actualizar({ rangoVerticalDb: Math.max(1, Math.min(200, actual + direccion * paso)) });
      }
    },
    refPosicion: {
      etiqueta: 'Ref Position:',
      valor: (e) => String(Number(e.refPosicion)),
      // 0 = linea inferior, 10 = linea superior (manual 5.2.2.1)
      confirmar: (val, raw) => global.FSH4Estado.actualizar({ refPosicion: Math.max(0, Math.min(10, Math.round(raw))) }),
      paso: (direccion, porCursor, e) => {
        global.FSH4Estado.actualizar({ refPosicion: Math.max(0, Math.min(10, (Number(e.refPosicion) || 0) + direccion)) });
      }
    },
    spanMhz: {
      etiqueta: 'Span:',
      magnitud: 'MHz',
      valor: (e) => (e.spanCero ? '0 Hz' : formatearFrecuenciaMhz(Number(e.spanMhz))),
      confirmar: (val, raw, unidad, e) => {
        // Un span de 0 Hz es Zero Span (manual 5.2.1.5)
        if (!(val > 0)) { activarSpanCero(e); return; }
        let spanNuevo = Math.max(0.00001, Math.min(3600, val));
        if (e.modoOperacion === 'Channel Power') spanNuevo = acotarSpanPorCanal(spanNuevo, Number(e.anchoCanalMhz));
        const cambios = { spanMhz: Number(spanNuevo.toFixed(6)), vistaFrecuencia: 'center', spanCero: false };
        // TDMA Power se mide en el dominio del tiempo: con un span vuelve a Spectrum
        if (e.modoOperacion === 'TDMA Power' && spanNuevo > 0) Object.assign(cambios, { modoOperacion: 'Spectrum', estandarActivo: '' });
        global.FSH4Estado.actualizar(cambios);
      },
      paso: (direccion, porCursor, e) => {
        if (e.spanCero) return;
        const pasoSpan = Math.max(0.001, Number(e.spanMhz) * 0.1);
        let nuevo = Math.max(0.00001, Math.min(3600, Number(e.spanMhz) + direccion * pasoSpan));
        if (e.modoOperacion === 'Channel Power') nuevo = acotarSpanPorCanal(nuevo, Number(e.anchoCanalMhz));
        global.FSH4Estado.actualizar({ spanMhz: Number(nuevo.toFixed(6)), vistaFrecuencia: 'center' });
      }
    },
    referenciaDbm: {
      etiqueta: 'Ref Level:',
      valor: (e) => formatearNivel(e.referenciaDbm, e),
      // El valor tecleado esta en la unidad del eje; se convierte a dBm internamente
      confirmar: (val, raw, unidad, e) => {
        const valorRef = conSignoDeTecla(raw, unidad) - offsetUnidad(e);
        const clamped = Math.max(-80, Math.min(30, valorRef));
        global.FSH4Estado.actualizar({ referenciaDbm: Number(clamped.toFixed(1)) });
      },
      paso: (direccion, porCursor, e) => {
        const nuevo = Math.max(-80, Math.min(30, Number(e.referenciaDbm) + direccion * 1.0));
        global.FSH4Estado.actualizar({ referenciaDbm: Number(nuevo.toFixed(1)) });
      }
    },
    displayLineDbm: campoLinea('displayLineDbm'),
    limiteSupDbm: campoLinea('limiteSupDbm'),
    limiteInfDbm: campoLinea('limiteInfDbm'),
    ndbDown: {
      etiqueta: 'n dB Down:',
      valor: (e) => `${Number(e.ndbDb).toFixed(1)} dB`,
      // Positivo: marcadores temporales por debajo de M1; negativo: n dB up (manual 5.2.6.8)
      confirmar: (val, raw, unidad) => {
        let n = conSignoDeTecla(raw, unidad);
        n = Math.max(-100, Math.min(100, n));
        if (Math.abs(n) < 0.1) n = n < 0 ? -0.1 : 0.1;
        global.FSH4Estado.actualizar({ ndbDb: Number(n.toFixed(1)) });
        parametroSeleccionado = 'marcadorFreq';
      }
    },
    busquedaInfGhz: campoLimiteBusqueda(true),
    busquedaSupGhz: campoLimiteBusqueda(false),
    marcadorFreq: {
      etiqueta: () => {
        const m = global.FSH4Estado ? marcadorActivo(global.FSH4Estado.obtener()) : null;
        return m ? `${m.tipo === 'D' ? 'D' : 'M'}${m.id}:` : 'Marker:';
      },
      magnitud: 'GHz',
      valor: (e) => {
        const m = marcadorActivo(e);
        if (!m) return '';
        const eje = ejeMarcador(e);
        const f = valorDeIndiceMarcador(e, Number(m.indice) || 0);
        const m1 = (e.marcadores || []).find((x) => x.id === 1);
        const esDelta = m.tipo === 'D' && m.id > 1 && m1;
        if (eje.fmt) {
          // Eje propio del modo (p. ej. distancia en DTF)
          if (esDelta) {
            const d = f - valorDeIndiceMarcador(e, Number(m1.indice) || 0);
            return `${d < 0 ? '-' : '+'}${eje.fmt(Math.abs(d))}`;
          }
          return eje.fmt(f);
        }
        if (esDelta) {
          // Delta: frecuencia relativa a M1 (manual 5.2.6.1)
          const dMhz = (f - valorDeIndiceMarcador(e, Number(m1.indice) || 0)) * 1000;
          return `${dMhz >= 0 ? '+' : ''}${formatearFrecuenciaMhz(dMhz)}`;
        }
        return formatearFrecuenciaGhz(f);
      },
      confirmar: (val, raw, unidad, e) => {
        const m = marcadorActivo(e);
        if (!m) return;
        // En frecuencia val esta en GHz; en un eje propio que no es frecuencia (metros en DTF)
        // el numero tecleado ya esta en la unidad del eje. Delta: relativo a M1.
        const eje = ejeMarcador(e);
        const v = eje.unidad === 'GHz' ? val : raw;
        const m1 = (e.marcadores || []).find((x) => x.id === 1);
        const esDelta = m.tipo === 'D' && m.id > 1 && m1;
        const objetivo = esDelta ? valorDeIndiceMarcador(e, Number(m1.indice) || 0) + v : v;
        m.indice = indiceDeValorMarcador(e, objetivo);
        global.FSH4Estado.actualizar({ marcadores: e.marcadores });
      }
    },
    refOffsetDb: {
      etiqueta: 'Ref Offset:',
      valor: (e) => `${Number(e.refOffsetDb).toFixed(1)} dB`,
      // Perdida = positivo, ganancia = negativo (manual 5.2.2.4)
      confirmar: (val, raw, unidad) => {
        const clamped = Math.max(-100, Math.min(100, conSignoDeTecla(raw, unidad)));
        global.FSH4Estado.actualizar({ refOffsetDb: Number(clamped.toFixed(1)) });
      },
      paso: (direccion, porCursor, e) => {
        const nuevo = Math.max(-100, Math.min(100, Number(e.refOffsetDb) + direccion * 1.0));
        global.FSH4Estado.actualizar({ refOffsetDb: Number(nuevo.toFixed(1)) });
      }
    },
    tiempoBarridoMs: {
      etiqueta: 'Sweep Time:',
      magnitud: 'ms',
      valor: (e) => formatearTiempoBarrido(Number(e.tiempoBarridoMs)),
      confirmar: (val, raw, unidad, e) => {
        const clamped = Math.max(swtMinimoMs(e), Math.min(SWT_MAX_MS, val));
        // Si el valor se sale de los limites se avisa: con ENTER el numero va en ns (manual 3.2.2)
        // y "500 + ENTER" acaba en el minimo sin que se note por que.
        let aviso = '';
        if (clamped !== val) {
          const u = String(unidad || '').toUpperCase();
          const nombreU = u.includes('GHZ') ? 's' : u.includes('MHZ') ? 'ms' : u.includes('KHZ') ? 'µs' : 'ns';
          const limite = val < clamped ? 'min' : 'max';
          aviso = `SWT ${raw} ${nombreU} -> ${limite} ${formatearTiempoBarrido(clamped)}`;
          if (!u.includes('HZ')) aviso += ' (ENTER = ns, use MHz = ms)';
        }
        global.FSH4Estado.actualizar({ tiempoBarridoMs: Number(clamped.toFixed(2)), autoTiempoBarrido: false, estadoBarridoTexto: aviso });
      },
      paso: (direccion, porCursor, e) => {
        const actual = Number(e.tiempoBarridoMs) || 20;
        // Paso del 20 %, como minimo 5 ms (o el 20 % del valor por debajo de 25 ms en Zero Span)
        const paso = actual >= 25 ? Math.max(5, actual * 0.2) : Math.max(0.05, actual * 0.2);
        const nuevo = Math.max(swtMinimoMs(e), Math.min(SWT_MAX_MS, actual + direccion * paso));
        global.FSH4Estado.actualizar({ tiempoBarridoMs: Number(nuevo.toFixed(2)), autoTiempoBarrido: false });
      }
    },
    // Demodulacion (manual 5.2.6.8): tiempo de escucha en el marcador, de 100 ms a 500 s
    demodTiempoMs: {
      etiqueta: 'Demod Time:',
      magnitud: 'ms',
      valor: (e) => formatearTiempoBarrido(Number(e.demodTiempoMs) || 1000),
      confirmar: (val, raw, unidad) => {
        const v = Math.max(100, Math.min(500000, val));
        const u = String(unidad || '').toUpperCase();
        const aviso = v !== val ? `Demod Time ${raw} -> ${formatearTiempoBarrido(v)}${u.includes('HZ') ? '' : ' (ENTER = ns, use MHz = ms)'}` : '';
        global.FSH4Estado.actualizar({ demodTiempoMs: Number(v.toFixed(1)), estadoBarridoTexto: aviso });
      },
      paso: (direccion, porCursor, e) => {
        const actual = Number(e.demodTiempoMs) || 1000;
        const nuevo = direccion > 0 ? actual * 2 : actual / 2;
        global.FSH4Estado.actualizar({ demodTiempoMs: Math.max(100, Math.min(500000, Math.round(nuevo))) });
      }
    },
    // Volumen de la demodulacion: 0 a 100 %
    demodVolumenPct: {
      etiqueta: 'Volume:',
      valor: (e) => `${Number.isFinite(Number(e.demodVolumenPct)) ? Number(e.demodVolumenPct) : 50} %`,
      confirmar: (val) => global.FSH4Estado.actualizar({ demodVolumenPct: Math.round(Math.max(0, Math.min(100, val))) }),
      paso: (direccion, porCursor, e) => global.FSH4Estado.actualizar({
        demodVolumenPct: Math.max(0, Math.min(100, (Number.isFinite(Number(e.demodVolumenPct)) ? Number(e.demodVolumenPct) : 50) + direccion * 10))
      })
    },
    // Retardo del disparo (manual 5.1.4.4): desplaza el barrido respecto al flanco
    triggerDelayMs: {
      etiqueta: 'Trigger Delay:',
      magnitud: 'ms',
      valor: (e) => formatearTiempoBarrido(Number(e.triggerDelayMs) || 0),
      confirmar: (val) => global.FSH4Estado.actualizar({ triggerDelayMs: Number(Math.max(-1000, Math.min(100000, val)).toFixed(4)) }),
      paso: (direccion, porCursor, e) => {
        const swt = Number(e.tiempoBarridoMs) || 1;
        global.FSH4Estado.actualizar({ triggerDelayMs: Number(((Number(e.triggerDelayMs) || 0) + direccion * swt / 50).toFixed(4)) });
      }
    },
    // Nivel del disparo de video en % del eje vertical (manual 5.1.4.4: 50 % por defecto)
    triggerVideoPct: {
      etiqueta: 'Video Level:',
      valor: (e) => `${Number(e.triggerVideoPct) || 50} %`,
      confirmar: (val) => global.FSH4Estado.actualizar({ triggerVideoPct: Math.round(Math.max(5, Math.min(95, val))) }),
      paso: (direccion, porCursor, e) => global.FSH4Estado.actualizar({ triggerVideoPct: Math.max(5, Math.min(95, (Number(e.triggerVideoPct) || 50) + direccion * 5)) })
    },
    cfStepMhz: {
      etiqueta: 'CF Step:',
      magnitud: 'MHz',
      valor: (e) => formatearFrecuenciaMhz(Number(e.cfStepMhz) || 0),
      confirmar: (val) => {
        const clamped = Math.max(0.000001, Math.min(3600, val));
        global.FSH4Estado.actualizar({ cfStepMhz: Number(clamped.toFixed(6)), cfStepModo: 'Manual' });
        parametroSeleccionado = 'frecuenciaCentroGhz';
      },
      paso: (direccion, porCursor, e) => {
        const actual = Number(e.cfStepMhz) || Number(e.spanMhz) * 0.1;
        const nuevo = Math.max(0.000001, Math.min(3600, actual * (direccion > 0 ? 2 : 0.5)));
        global.FSH4Estado.actualizar({ cfStepMhz: Number(nuevo.toFixed(6)), cfStepModo: 'Manual' });
      }
    },
    freqOffsetMhz: {
      etiqueta: 'Freq Offs:',
      magnitud: 'MHz',
      valor: (e) => formatearFrecuenciaMhz(Number(e.freqOffsetMhz)),
      // Positivo hasta 100 GHz; el negativo no puede dejar el Start por debajo de 0 Hz (manual 5.2.1.3)
      confirmar: (val, raw, unidad, e) => {
        const inicioFisicoMhz = Math.max(0, Number(e.frecuenciaCentroGhz) * 1000 - Number(e.spanMhz) / 2);
        const clamped = Math.max(-inicioFisicoMhz, Math.min(100000, val));
        global.FSH4Estado.actualizar({ freqOffsetMhz: Number(clamped.toFixed(6)) });
      },
      paso: (direccion, porCursor, e) => {
        const paso = porCursor ? Number(e.spanMhz) * 0.1 : Number(e.spanMhz) / 630;
        const inicioFisicoMhz = Math.max(0, Number(e.frecuenciaCentroGhz) * 1000 - Number(e.spanMhz) / 2);
        const nuevo = Math.max(-inicioFisicoMhz, Math.min(100000, (Number(e.freqOffsetMhz) || 0) + direccion * paso));
        global.FSH4Estado.actualizar({ freqOffsetMhz: Number(nuevo.toFixed(6)) });
      }
    },
    anchoCanalMhz: {
      etiqueta: 'Ch BW:',
      magnitud: 'MHz',
      valor: (e) => formatearFrecuenciaMhz(Number(e.anchoCanalMhz)),
      // Channel BW: el span se fija a 1.2 x Ch BW (manual 5.1.2.3)
      confirmar: (val, raw, unidad, e) => {
        const maxCh = 3600 / FACTOR_SPAN_CANAL;
        const chNuevo = Math.max(CH_BW_MIN_MHZ, Math.min(maxCh, val));
        const patch = { anchoCanalMhz: Number(chNuevo.toFixed(6)) };
        if (e.modoOperacion === 'Channel Power') {
          patch.spanMhz = Number((FACTOR_SPAN_CANAL * chNuevo).toFixed(6));
        } else {
          patch.anchoCanalMhz = Math.min(patch.anchoCanalMhz, Number(e.spanMhz));
        }
        global.FSH4Estado.actualizar(patch);
      },
      paso: pasoAnchoCanal
    }
  };

  // Campo del modo Spectrum; un nombre desconocido se trata como Ch BW (campo por defecto)
  function campoBase(nombre) {
    return Object.prototype.hasOwnProperty.call(parametrosBase, nombre) ? parametrosBase[nombre] : parametrosBase.anchoCanalMhz;
  }

  function obtenerEtiqueta(parametro) {
    const pe = parametroExt(parametro);
    if (pe) return pe.etiqueta;
    const et = campoBase(parametro).etiqueta;
    return typeof et === 'function' ? et() : et;
  }

  function formatearEntrada(parametro, estado) {
    if (bufferEntrada.length > 0) {
      return { etiqueta: obtenerEtiqueta(parametro), valor: bufferConCursor() };
    }
    const pe = parametroExt(parametro);
    if (pe) return { etiqueta: pe.etiqueta, valor: pe.valor(estado) };
    return { etiqueta: obtenerEtiqueta(parametro), valor: campoBase(parametro).valor(estado) };
  }

  function formatearLecturaPotencia(potenciaDbm, estado) {
    const unidad = estado.unidadPotencia || 'dBm';
    if (unidad === 'dBm/Hz') {
      const bwHz = Math.max(1, (Number(estado.anchoCanalMhz) || 3.84) * 1e6);
      const densidad = potenciaDbm - 10 * Math.log10(bwHz);
      return { valor: densidad.toFixed(1), unidad: 'dBm/Hz' };
    }
    if (unidad === 'mW') {
      const mw = Math.pow(10, potenciaDbm / 10);
      const valor = mw >= 100 ? mw.toFixed(1) : mw >= 1 ? mw.toFixed(2) : mw.toFixed(3);
      return { valor, unidad: 'mW' };
    }
    return { valor: Number(potenciaDbm).toFixed(1), unidad: 'dBm' };
  }

  function refrescarPantalla() {
    if (!global.FSH4Estado) return;
    const estado = global.FSH4Estado.obtener();
    asegurarEstadoBarrido(estado);

    const encendido = estado.encendido !== false;
    const displayEl = document.getElementById('fsh4-display');
    if (displayEl) {
      displayEl.classList.toggle('powered-off', !encendido);
    }
    const powerBtn = document.getElementById('btn-power');
    if (powerBtn) {
      powerBtn.classList.toggle('standby', !encendido);
      powerBtn.setAttribute('aria-pressed', encendido ? 'true' : 'false');
    }
    if (!encendido) return;

    aplicarAcoplamientos(estado);
    seguirMarcadores(estado);

    if (estado.modoOperacion === 'Channel Power' && global.FSH4Grafica && typeof global.FSH4Grafica.calcularPotenciaCanal === 'function') {
      estado.potenciaDbm = global.FSH4Grafica.calcularPotenciaCanal(estado);
    }

    const entrada = formatearEntrada(parametroSeleccionado, estado);

    const M = modos();
    const topLeftSpan = document.querySelector('.lcd-topbar > div > span:first-child');
    const stdSpan = document.querySelector('.lcd-topbar .std-name');
    const barraModo = M && typeof M.barraSuperior === 'function' ? M.barraSuperior(estado) : null;
    if (topLeftSpan) {
      topLeftSpan.textContent = barraModo ? barraModo.modo : (estado.modoOperacion || 'Spectrum');
    }
    if (stdSpan) {
      stdSpan.textContent = barraModo ? (barraModo.estandar || '') : (estado.estandarActivo || '');
    }

    const propio = !!(M && M.esModoPropio(estado));
    const bannerMedida = !propio && global.FSH4Medidas ? global.FSH4Medidas.banner(estado) : null;
    const powerBanner = document.querySelector('.lcd-power-banner');
    if (powerBanner) {
      powerBanner.style.display = !propio && ((!estado.spanCero && estado.modoOperacion === 'Channel Power') || bannerMedida) ? '' : 'none';
    }

    // Puntos rojos: solo cuando el parametro NO esta acoplado/automatico (manual 5.2.2.4, 5.2.2.5, 5.2.3, 5.2.4.1)
    const puntoRojo = '<span class="red-dot"></span>';
    const hwRef = document.getElementById('hw-ref');
    if (hwRef) {
      const conOffset = Number(estado.refOffsetDb) !== 0;
      hwRef.innerHTML = `${conOffset ? puntoRojo : ''}Ref: ${formatearNivel(estado.referenciaDbm, estado)}`;
    }

    const hwAtt = document.getElementById('hw-att');
    if (hwAtt) {
      // Estado del preamplificador en la cabecera de hardware (manual 5.2.2.5)
      hwAtt.innerHTML = `${estado.atenuacionManual ? puntoRojo : ''}Att: ${Number(estado.atenuacionDb) || 0} dB${estado.preamp ? ' Preamp' : ''}`;
    }

    const hwRbw = document.getElementById('hw-rbw');
    if (hwRbw) hwRbw.textContent = `RBW: ${estado.rbw || '30 kHz'}`;

    const hwVbw = document.getElementById('hw-vbw');
    if (hwVbw) hwVbw.textContent = `VBW: ${estado.vbw || '300 kHz'}`;

    const hwSwt = document.getElementById('hw-swt');
    if (hwSwt) hwSwt.textContent = `SWT: ${formatearTiempoBarrido(estado.tiempoBarridoMs)}`;

    const dotRbw = document.getElementById('dot-rbw');
    if (dotRbw) dotRbw.style.visibility = estado.rbwAuto ? 'hidden' : 'visible';

    const dotSwt = document.getElementById('dot-swt');
    if (dotSwt) dotSwt.style.visibility = estado.autoTiempoBarrido ? 'hidden' : 'visible';

    const dotDetect = document.getElementById('dot-detect');
    if (dotDetect) dotDetect.style.visibility = estado.detectorAuto ? 'hidden' : 'visible';

    const hwTrace = document.getElementById('hw-trace');
    if (hwTrace) hwTrace.textContent = `Trace: ${estado.modoTraza}`;

    const hwTrig = document.getElementById('hw-trig');
    if (hwTrig) hwTrig.textContent = `Trig: ${estado.triggerFuente}`;

    const hwDetect = document.getElementById('hw-detect');
    if (hwDetect) hwDetect.textContent = `Detect: ${estado.detector}`;

    // Cabecera de hardware propia de cada modo (6 campos: Ref, Att, RBW, VBW, SWT y Trace/Trig/Detect)
    const cabModo = M && typeof M.cabecera === 'function' ? M.cabecera(estado) : null;
    if (cabModo) {
      ['hw-ref', 'hw-att', 'hw-rbw', 'hw-vbw', 'hw-swt', 'hw-trace', 'hw-trig', 'hw-detect'].forEach((id, i) => {
        const el = document.getElementById(id);
        if (el) el.textContent = cabModo[i] || '';
      });
      ['dot-rbw', 'dot-swt', 'dot-detect'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.style.visibility = 'hidden';
      });
    }

    const lecturaPot = formatearLecturaPotencia(Number(estado.potenciaDbm), estado);
    const powerPill = document.querySelector('.power-pill');
    if (powerPill) {
      powerPill.textContent = lecturaPot.valor;
    }
    const powerUnit = document.querySelector('.power-unit');
    if (powerUnit) {
      powerUnit.textContent = lecturaPot.unidad;
    }

    const chBwInfo = document.querySelector('.ch-bw-info');
    if (chBwInfo) {
      chBwInfo.innerHTML = `Channel BW: &nbsp;&nbsp; ${formatearFrecuenciaMhz(Number(estado.anchoCanalMhz))}`;
    }
    const powerLabel = document.querySelector('.power-label');
    if (powerLabel) powerLabel.textContent = bannerMedida ? bannerMedida.etiqueta : 'Power:';
    if (bannerMedida) {
      if (powerPill) powerPill.textContent = bannerMedida.valor;
      if (powerUnit) powerUnit.textContent = bannerMedida.unidad;
      if (chBwInfo) {
        chBwInfo.textContent = bannerMedida.derecha || '';
        chBwInfo.classList.toggle('alerta', !!bannerMedida.alerta);
      }
    } else if (chBwInfo) {
      chBwInfo.classList.remove('alerta');
    }

    const inputOverlay = document.querySelector('.lcd-input-overlay');
    const inputLabel = document.querySelector('.lcd-input-overlay span');
    const inputValue = document.querySelector('.lcd-input-value');
    if (inputOverlay) {
      inputOverlay.style.display = (campoAbierto || bufferEntrada.length > 0) ? '' : 'none';
    }
    if (inputLabel && inputValue) {
      inputLabel.textContent = entrada.etiqueta;
      inputValue.textContent = entrada.valor;
    }

    const freqFooterSpans = document.querySelectorAll('.lcd-freq-footer span');
    if (freqFooterSpans.length >= 2) {
      if (estado.vistaFrecuencia === 'startstop') {
        // Con Start/Stop el pie cambia de "Center"/"Span" a "Start"/"Stop" (manual 5.2.1.4)
        const r = rangoFrecuenciaGhz(estado);
        freqFooterSpans[0].textContent = `Start: ${formatearFrecuenciaGhz(r.inicio)}`;
        freqFooterSpans[1].textContent = `Stop: ${formatearFrecuenciaGhz(r.fin)}`;
      } else {
        freqFooterSpans[0].textContent = `Center: ${formatearFrecuenciaGhz(centroMostradoGhz(estado))}`;
        freqFooterSpans[1].textContent = `Span: ${formatearFrecuenciaMhz(Number(estado.spanMhz))}`;
      }
      // Punto rojo en la frecuencia cuando hay Freq Offset (manual 5.2.1.3)
      freqFooterSpans[0].classList.toggle('con-offset', Number(estado.freqOffsetMhz) !== 0);
      const pieModo = M && typeof M.pie === 'function' ? M.pie(estado) : null;
      if (pieModo) {
        freqFooterSpans[0].textContent = pieModo[0] || '';
        freqFooterSpans[1].textContent = pieModo[1] || '';
        freqFooterSpans[0].classList.remove('con-offset');
      }
    }
  }

  // Con una lista de seleccion abierta las cifras no van a ningun campo: se elige con la
  // rueda, los cursores o ENTER (si no, quedarian ocultas y el siguiente ENTER las aplicaria)
  function hayDesplegableAbierto() {
    return !!(global.FSH4Estado && global.FSH4Estado.obtener().subdesplegable);
  }

  function escribirCaracter(car) {
    if (!car || !estaEncendido() || hayDesplegableAbierto()) return;
    if (car === '.' && bufferEntrada.includes('.')) return;
    if (car === '-' && bufferEntrada.length > 0) return;
    bufferEntrada = bufferEntrada.slice(0, cursorPos) + car + bufferEntrada.slice(cursorPos);
    cursorPos += 1;
    refrescarPantalla();
  }

  // BACK: borra el caracter anterior al cursor (manual 3.2.1)
  function borrarCaracter() {
    if (!estaEncendido() || hayDesplegableAbierto() || !bufferEntrada.length || cursorPos <= 0) return;
    bufferEntrada = bufferEntrada.slice(0, cursorPos - 1) + bufferEntrada.slice(cursorPos);
    cursorPos -= 1;
    refrescarPantalla();
  }

  function cancelarEntrada() {
    if (!estaEncendido()) return;
    if (global.FSH4Estado) {
      const estado = global.FSH4Estado.obtener();
      if (estado.subdesplegable) {
        global.FSH4Estado.actualizar({ subdesplegable: null });
        refrescarPantalla();
        if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
        return;
      }
    }
    limpiarBuffer();
    campoAbierto = false;
    refrescarPantalla();
    if (global.FSH4Grafica) {
      global.FSH4Grafica.renderizar();
    }
  }

  function confirmarEntrada(unidad) {
    if (!global.FSH4Estado || !estaEncendido()) return;
    const estado = global.FSH4Estado.obtener();

    if (estado.subdesplegable) {
      const sub = estado.subdesplegable;
      const elegida = sub.opciones[sub.indiceSeleccionado];
      aplicarOpcionSubdesplegable(sub, elegida);
      refrescarPantalla();
      if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
      return;
    }

    if (!bufferEntrada.length) {
      campoAbierto = false;
      refrescarPantalla();
      return;
    }

    const raw = parseFloat(bufferEntrada);
    limpiarBuffer();
    campoAbierto = false;
    if (Number.isNaN(raw)) {
      refrescarPantalla();
      return;
    }

    const peConf = parametroExt(parametroSeleccionado);
    if (peConf) {
      // Parametro de un modo: convierte y aplica su propia funcion
      peConf.confirmar(raw, unidad, estado, api);
    } else {
      const campo = campoBase(parametroSeleccionado);
      const convertir = conversiones[campo.magnitud];
      campo.confirmar(convertir ? convertir(raw, unidad) : raw, raw, unidad, estado);
    }

    refrescarPantalla();
    if (global.FSH4Grafica) {
      global.FSH4Grafica.renderizar();
    }
  }

  function ejecutarAjusteNivelAutomatico(estado) {
    const stats = global.FSH4Grafica && typeof global.FSH4Grafica.obtenerEstadisticas === 'function'
      ? global.FSH4Grafica.obtenerEstadisticas()
      : { maxVal: -25.4, minVal: -87.0 };

    const refOptima = Math.max(-80, Math.min(30, Math.ceil(stats.maxVal + 10)));
    return {
      referenciaDbm: Number(refOptima.toFixed(1)),
      rangoVerticalDb: 100.0,
      refPosicion: 10,
      estadoBarridoTexto: estado.modoBarrido === 'Single' ? 'Single Sweep (Hold)' : 'Level Adjusted'
    };
  }

  // Otros ajustes que el dataset guarda tal cual: Zero Span, eje, lineas y limites, trazas y
  // ajustes de las medidas. Un dataset antiguo que no los traiga deja los actuales.
  const CAMPOS_EXTRA_DATASET = [
    'spanCero', 'unidadEje', 'refOffsetDb', 'cfStepModo', 'cfStepMhz', 'modoBarrido', 'triggerVideoPct',
    'displayLineActiva', 'displayLineDbm', 'limiteSupDbm', 'limiteInfDbm', 'limitesOn', 'audioBeep',
    'mostrarTrace2', 'mostrarMemoria', 'trazaMemoria', 'traceMath', 'verListaMarcadores', 'ndbActivo', 'ndbDb',
    'obwPct', 'aclrTx', 'aclrAdj', 'aclrEspMhz', 'aclrRelativo', 'aclrLimites', 'semLista', 'harmN',
    'spgmHold', 'spgmRefDbm', 'spgmRangoDb', 'tdmaBurstMs', 'amUmbralDbm', 'espPortIniMhz', 'espPortFinMhz', 'espLista',
    // Los datasets guardan los transductores activos y los vuelven a activar (manual 5.4.4)
    'transductorPrimario', 'transductorSecundario'
  ];

  // Tope de datasets: cada uno guarda su traza y todos se conservan en el navegador
  // (localStorage, unos 5 MB), que dejaria de guardar la sesion si se llenara
  const MAX_DATASETS = 100;

  function guardarDatasetActual(estado) {
    const lista = Array.isArray(estado.datasetsGuardados) ? estado.datasetsGuardados.slice() : [];
    if (lista.length >= MAX_DATASETS) {
      global.FSH4Estado.actualizar({ estadoBarridoTexto: `Memory full: ${MAX_DATASETS} datasets (delete one)` });
      return;
    }
    const numero = String(lista.length + 1).padStart(3, '0');
    const nombre = `Dataset${numero}.set`;
    const traza = global.FSH4Grafica && typeof global.FSH4Grafica.capturarTrazaActual === 'function'
      ? global.FSH4Grafica.capturarTrazaActual()
      : null;

    const snapshot = {
      nombre,
      ruta: `\\Public\\Datasets\\${nombre}`,
      fechaHora: new Date().toISOString(),
      modo: estado.modo || 'SPECTRUM',
      ajustesModos: estado.ajustesModos ? JSON.parse(JSON.stringify(estado.ajustesModos)) : undefined,
      frecuenciaCentroGhz: Number(estado.frecuenciaCentroGhz),
      spanMhz: Number(estado.spanMhz),
      anchoCanalMhz: Number(estado.anchoCanalMhz),
      referenciaDbm: Number(estado.referenciaDbm),
      refPosicion: Number(estado.refPosicion),
      rangoVerticalDb: Number(estado.rangoVerticalDb),
      attModo: estado.attModo,
      atenuacionDb: Number(estado.atenuacionDb),
      preamp: !!estado.preamp,
      impedanciaOhm: Number(estado.impedanciaOhm),
      freqOffsetMhz: Number(estado.freqOffsetMhz) || 0,
      vistaFrecuencia: estado.vistaFrecuencia,
      potenciaDbm: Number(estado.potenciaDbm),
      modoOperacion: estado.modoOperacion,
      estandarActivo: estado.estandarActivo,
      rbw: estado.rbw,
      vbw: estado.vbw,
      rbwAuto: !!estado.rbwAuto,
      vbwAuto: !!estado.vbwAuto,
      detectorAuto: !!estado.detectorAuto,
      autoTiempoBarrido: !!estado.autoTiempoBarrido,
      modoTraza: estado.modoTraza,
      detector: estado.detector,
      tiempoBarridoMs: Number(estado.tiempoBarridoMs),
      triggerFuente: estado.triggerFuente,
      triggerDelayMs: Number(estado.triggerDelayMs) || 0,
      marcadores: Array.isArray(estado.marcadores) ? estado.marcadores.map((m) => Object.assign({}, m)) : null,
      marcadorActivoId: estado.marcadorActivoId,
      traza: traza ? traza.slice() : null
    };
    CAMPOS_EXTRA_DATASET.forEach((k) => {
      if (estado[k] === undefined) return;
      // La traza de memoria solo hace falta si se ve o se usa en Trace Math
      if (k === 'trazaMemoria' && !(estado.mostrarMemoria || (estado.traceMath && estado.traceMath !== 'Off'))) return;
      snapshot[k] = Array.isArray(estado[k]) ? estado[k].slice() : estado[k];
    });

    lista.push(snapshot);
    indiceRecallActual = lista.length - 1;
    global.FSH4Estado.actualizar({
      datasetsGuardados: lista,
      estadoBarridoTexto: `Saved ${nombre}`
    });
  }

  function restaurarDataset(estado) {
    const lista = Array.isArray(estado.datasetsGuardados) ? estado.datasetsGuardados : [];
    if (!lista.length) {
      global.FSH4Estado.actualizar({ estadoBarridoTexto: 'No Datasets' });
      return;
    }

    if (indiceRecallActual < 0 || indiceRecallActual >= lista.length) {
      indiceRecallActual = lista.length - 1;
    }

    const ds = lista[indiceRecallActual];
    indiceRecallActual = (indiceRecallActual - 1 + lista.length) % lista.length;
    aplicarDataset(ds);
  }

  // Carga en el equipo los ajustes guardados en un dataset.
  // Los campos que el dataset no trae se dejan como estan (marcadores, traza).
  function aplicarDataset(ds) {
    const patch = {
      frecuenciaCentroGhz: ds.frecuenciaCentroGhz,
      spanMhz: ds.spanMhz,
      anchoCanalMhz: ds.anchoCanalMhz,
      referenciaDbm: ds.referenciaDbm,
      refPosicion: ds.refPosicion,
      rangoVerticalDb: ds.rangoVerticalDb,
      attModo: ds.attModo,
      atenuacionDb: ds.atenuacionDb,
      atenuacionManual: ds.attModo === undefined ? undefined : ds.attModo === 'Manual',
      preamp: ds.preamp,
      impedanciaOhm: ds.impedanciaOhm,
      freqOffsetMhz: ds.freqOffsetMhz,
      vistaFrecuencia: ds.vistaFrecuencia,
      potenciaDbm: ds.potenciaDbm,
      modo: ds.modo || 'SPECTRUM',
      ajustesModos: ds.ajustesModos ? JSON.parse(JSON.stringify(ds.ajustesModos)) : undefined,
      modoOperacion: ds.modoOperacion,
      estandarActivo: typeof ds.estandarActivo === 'string' ? ds.estandarActivo : '',
      rbw: ds.rbw || '30 kHz',
      vbw: ds.vbw || '300 kHz',
      rbwAuto: !!ds.rbwAuto,
      vbwAuto: !!ds.vbwAuto,
      detectorAuto: !!ds.detectorAuto,
      autoTiempoBarrido: !!ds.autoTiempoBarrido,
      modoTraza: ds.modoTraza || 'Clear/Write',
      detector: ds.detector || 'Auto Peak',
      tiempoBarridoMs: ds.tiempoBarridoMs || 20,
      triggerFuente: ds.triggerFuente || 'Free Run',
      triggerDelayMs: Number(ds.triggerDelayMs) || 0,
      marcadores: Array.isArray(ds.marcadores) ? ds.marcadores.map((m) => Object.assign({}, m)) : undefined,
      marcadorActivoId: ds.marcadorActivoId,
      ultimaTrazaCapturada: Array.isArray(ds.traza) ? ds.traza.slice() : null,
      estadoBarridoTexto: `Recalled ${ds.nombre}`
    };
    CAMPOS_EXTRA_DATASET.forEach((k) => {
      if (ds[k] !== undefined) patch[k] = Array.isArray(ds[k]) ? ds[k].slice() : ds[k];
    });
    if (ds.mostrarMemoria && !Array.isArray(ds.trazaMemoria)) patch.mostrarMemoria = false;
    Object.keys(patch).forEach((k) => {
      if (patch[k] === undefined) delete patch[k];
    });
    global.FSH4Estado.actualizar(patch);
  }

  function ajustarParametroPorPaso(direccion, porCursor) {
    if (!global.FSH4Estado || !direccion || !estaEncendido()) return;
    const estado = global.FSH4Estado.obtener();
    asegurarEstadoBarrido(estado);

    // Desplegable abierto: la rueda recorre sus opciones
    if (estado.subdesplegable && Array.isArray(estado.subdesplegable.opciones) && estado.subdesplegable.opciones.length) {
      const total = estado.subdesplegable.opciones.length;
      const actual = Number(estado.subdesplegable.indiceSeleccionado) || 0;
      const siguiente = (actual + (direccion > 0 ? 1 : -1) + total) % total;
      global.FSH4Estado.actualizar({
        subdesplegable: Object.assign({}, estado.subdesplegable, { indiceSeleccionado: siguiente })
      });
      refrescarPantalla();
      if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
      return;
    }

    limpiarBuffer();

    if (menuActualKey === 'MARKER' || menuActualKey === 'MKR') {
      // En los menus de marcador la rueda mueve el marcador activo:
      // rueda = un pixel; cursores = 10 % del span (manual 5.2.6.2)
      if (!hayMarcadores(estado)) return;
      const lista = estado.marcadores;
      const activoId = Number(estado.marcadorActivoId) || lista[lista.length - 1].id;
      const mActual = lista.find((m) => m.id === activoId) || lista[lista.length - 1];
      const pasoPuntos = porCursor ? 63 : 1;
      mActual.indice = Math.max(0, Math.min(630, Number(mActual.indice) + direccion * pasoPuntos));
      global.FSH4Estado.actualizar({ marcadores: lista, marcadorActivoId: mActual.id });
    } else {
      const pePaso = parametroExt(parametroSeleccionado);
      if (pePaso) {
        if (typeof pePaso.paso === 'function') pePaso.paso(direccion, !!porCursor, estado, api);
      } else {
        const campo = campoBase(parametroSeleccionado);
        const paso = campo.paso || pasoAnchoCanal;
        if (paso(direccion, porCursor, estado) === false) return;
      }
    }

    refrescarPantalla();
    if (global.FSH4Grafica) {
      global.FSH4Grafica.renderizar();
    }
  }

  // Cursores izquierda/derecha (manual 3.2.4): mueven el cursor dentro del campo de entrada.
  // No modifican valores; para ello estan arriba/abajo y la rueda.
  function moverDireccion(direccion) {
    if (!global.FSH4Estado || !direccion || !estaEncendido()) return;
    if (bufferEntrada.length > 0) {
      cursorPos = Math.max(0, Math.min(bufferEntrada.length, cursorPos + (direccion > 0 ? 1 : -1)));
      refrescarPantalla();
    }
  }

  function moverVertical(direccion) {
    if (!global.FSH4Estado || !direccion || !estaEncendido()) return;
    const estado = global.FSH4Estado.obtener();
    if (estado.subdesplegable && Array.isArray(estado.subdesplegable.opciones) && estado.subdesplegable.opciones.length) {
      ajustarParametroPorPaso(-direccion);
      return;
    }
    ajustarParametroPorPaso(direccion, true);
  }

  // Al abrir la pagina el equipo esta apagado, como uno real sobre la mesa: hay que pulsar
  // POWER, y al encenderlo arranca con la configuracion de fabrica.
  function apagarAlCargar() {
    if (!global.FSH4Estado) return;
    limpiarBuffer();
    campoAbierto = false;
    global.FSH4Estado.actualizar({ encendido: false, subdesplegable: null });
    refrescarPantalla();
  }

  function alternarEncendido() {
    if (!global.FSH4Estado) return;
    const estado = global.FSH4Estado.obtener();
    const nuevoEstado = !(estado.encendido !== false);
    if (!nuevoEstado) {
      limpiarBuffer();
      campoAbierto = false;
      global.FSH4Estado.actualizar({
        encendido: false,
        subdesplegable: null
      });
      refrescarPantalla();
    } else {
      // Configuracion de fabrica: todo vuelve al estado por defecto (los datasets
      // guardados se conservan, como en la memoria del equipo)
      global.FSH4Estado.restablecer();
      limpiarBuffer();
      campoAbierto = false;
      global.FSH4Estado.actualizar({
        encendido: true,
        modo: 'SPECTRUM',
        modoOperacion: 'Spectrum',
        estandarActivo: '',
        referenciaDbm: -20.0,
        refOffsetDb: 0,
        unidadEje: 'dBm',
        attModo: 'Auto Low Distortion',
        atenuacionManual: false,
        preamp: false,
        rangoVerticalDb: 100.0,
        refPosicion: 10,
        vistaFrecuencia: 'center',
        freqOffsetMhz: 0,
        cfStepModo: '0.1 x Span',
        rbw: '1 MHz',
        vbw: '1 MHz',
        rbwAuto: true,
        vbwAuto: true,
        detectorAuto: true,
        autoTiempoBarrido: true,
        tiempoBarridoMs: 20,
        modoBarrido: 'Continuous',
        modoTraza: 'Clear/Write',
        triggerFuente: 'Free Run',
        triggerDelayMs: 0,
        detector: 'Auto Peak',
        frecuenciaCentroGhz: 1.8,
        spanMhz: 100,
        mostrarLimitesCanal: false,
        mostrarTrace2: false,
        mostrarMemoria: false,
        traceMath: 'Off',
        marcadores: null,
        marcadorActivoId: null,
        ultimaTrazaCapturada: null,
        subdesplegable: null,
        estadoBarridoTexto: ''
      });
      parametroSeleccionado = 'frecuenciaCentroGhz';
      if (modos()) modos().reiniciar();
      aplicarMenu('SPECTRUM');
    }
  }

  function capturarPantalla() {
    if (!global.FSH4Estado || !estaEncendido()) return;
    const formato = preferenciasUsuario.capturaFormato;
    const ok = global.FSH4Grafica && typeof global.FSH4Grafica.descargarCapturaPng === 'function'
      ? global.FSH4Grafica.descargarCapturaPng(formato)
      : false;
    // Con "Capture Dataset" activo se guarda tambien un dataset (manual 3.9.1.4)
    const conDataset = ok && preferenciasUsuario.capturaDataset;
    if (conDataset) guardarDatasetActual(global.FSH4Estado.obtener());
    global.FSH4Estado.actualizar({
      estadoBarridoTexto: ok
        ? `Screenshot Saved (.${formato.toLowerCase()})${conDataset ? ' + Dataset' : ''}`
        : 'Screenshot Error'
    });
    refrescarPantalla();
    if (global.FSH4Grafica) {
      global.FSH4Grafica.renderizar();
    }
  }

  function actualizarPestanasActivas(indiceActivo) {
    const tabs = obtenerPestanasSoftkey();
    tabs.forEach((tab, idx) => {
      tab.classList.toggle('active-red', idx === indiceActivo);
    });
  }

  function avisoSinImplementar(nombre) {
    global.FSH4Estado.actualizar({ estadoBarridoTexto: `${nombre}: not implemented in simulator` });
  }

  function ejecutarSoftkey(idx) {
    if (!estaEncendido()) return;
    const def = menusPorTecla[menuActualKey];
    if (!def) return;

    def.activaIndice = idx;
    actualizarPestanasActivas(idx);

    if (!global.FSH4Estado) return;
    const estado = global.FSH4Estado.obtener();
    asegurarEstadoBarrido(estado);

    // Menu de un modo de medida: su manejador decide que hace la softkey
    if (ext.softkeys[menuActualKey]) {
      if (estado.subdesplegable) global.FSH4Estado.actualizar({ subdesplegable: null });
      campoAbierto = false;
      limpiarBuffer();
      ext.softkeys[menuActualKey](idx, global.FSH4Estado.obtener(), api);
      refrescarPantalla();
      if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
      return;
    }

    const sust = sustitutoSoftkey(menuActualKey, idx, estado);
    if (sust) {
      if (estado.subdesplegable) global.FSH4Estado.actualizar({ subdesplegable: null });
      campoAbierto = false;
      limpiarBuffer();
      sust.accion(global.FSH4Estado.obtener(), api);
      refrescarPantalla();
      if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
      return;
    }

    const t = Array.isArray(def.teclas) ? def.teclas[idx] : null;
    if (!(t && t.conservaSub) && estado.subdesplegable) {
      global.FSH4Estado.actualizar({ subdesplegable: null });
    }

    if (t && t.sinImplementar) {
      campoAbierto = false;
      limpiarBuffer();
      avisoSinImplementar(t.sinImplementar);
    } else {
      if (def.antes) def.antes(estado);
      // true: la accion ya ha cambiado de menu (y refrescado la pantalla)
      if (t && t.accion && t.accion(estado, idx) === true) return;
    }

    refrescarPantalla();
    if (global.FSH4Grafica) {
      global.FSH4Grafica.renderizar();
    }
  }

  function aplicarMenu(nombreMenu) {
    if (!estaEncendido()) return;
    const def = menusPorTecla[nombreMenu];
    if (!def) return;

    menuActualKey = nombreMenu;
    limpiarBuffer();
    campoAbierto = false;
    // Salir del asistente de calibracion por otra tecla lo cancela
    if (nombreMenu !== 'CAL_WIZ' && global.FSH4Estado && global.FSH4Estado.obtener().dialogo) global.FSH4Estado.actualizar({ dialogo: null });
    const parametrosDeSubmenu = ['marcadorFreq', 'ndbDown', 'busquedaInfGhz', 'busquedaSupGhz',
      'freqInicioGhz', 'freqFinGhz', 'cfStepMhz', 'freqOffsetMhz', 'atenuacionDb', 'rangoVerticalDb', 'refPosicion', 'refOffsetDb'];
    if (def.parametro) {
      parametroSeleccionado = def.parametro;
    } else if (esParametroLinea(parametroSeleccionado) || parametrosDeSubmenu.includes(parametroSeleccionado) || parametroExt(parametroSeleccionado)) {
      parametroSeleccionado = 'anchoCanalMhz';
    }
    // Menus de los modos con un parametro principal (p. ej. FREQ de Power Meter)
    if (def.parametroExt) {
      parametroSeleccionado = def.parametroExt;
      def.activaIndice = def.indiceParametro || 0;
      campoAbierto = true;
    }
    // FREQ, SPAN y AMPT abren directamente su campo de entrada (manual 5.2.1.1, 5.2.1.5 y 5.2.2.1)
    if (def.campoAlEntrar) {
      def.activaIndice = 0;
      campoAbierto = true;
    }

    if (global.FSH4Estado) {
      const estado = global.FSH4Estado.obtener();
      if (estado.subdesplegable) {
        global.FSH4Estado.actualizar({ subdesplegable: null });
      }
      if (nombreMenu === 'MARKER' && !(Array.isArray(estado.marcadores) && estado.marcadores.length)) {
        // Sin marcadores: se activa M1 en el maximo y se abre su campo (manual 5.2.6.2)
        global.FSH4Estado.actualizar({
          marcadores: [{ id: 1, tipo: 'M', indice: obtenerPicoPorDefecto() }],
          marcadorActivoId: 1
        });
        campoAbierto = true;
      }
    }

    const tabs = obtenerPestanasSoftkey();
    const estadoMenu = global.FSH4Estado ? global.FSH4Estado.obtener() : null;
    tabs.forEach((tab, idx) => {
      const sust = sustitutoSoftkey(nombreMenu, idx, estadoMenu);
      const texto = (sust ? sust.etiqueta : def.softkeys[idx]) || '';
      tab.innerHTML = texto.replace('\n', '<br>');
    });
    actualizarPestanasActivas(def.activaIndice);

    if (global.FSH4Estado) {
      global.FSH4Estado.actualizar({ menuActivo: def.titulo });
    }
    refrescarPantalla();
    if (global.FSH4Grafica) {
      global.FSH4Grafica.renderizar();
    }
  }

  function buscarBotonPorTextoOId(idBtn, etiqueta) {
    return (
      document.getElementById(idBtn) ||
      document.querySelector(`.hw-btn[data-key="${etiqueta}"]`) ||
      Array.from(document.querySelectorAll('.hw-btn')).find(
        (btn) => btn.textContent.trim().toUpperCase() === etiqueta.toUpperCase()
      )
    );
  }

  function iniciarMenus() {
    aplicarMenu('CH_POWER');

    // btn-save y btn-std no existen en la carcasa: se eliminan de la lista
    const botonesMenu = [
      { id: 'btn-meas', key: 'MEASURE', label: 'MEAS' },
      { id: 'btn-ampt', key: 'AMPT', label: 'AMPT' },
      { id: 'btn-bw', key: 'BW', label: 'BW' },
      { id: 'btn-freq', key: 'FREQ', label: 'FREQ' },
      { id: 'btn-span', key: 'SPAN', label: 'SPAN' },
      { id: 'btn-sweep', key: 'SWEEP', label: 'SWEEP' },
      { id: 'btn-trace', key: 'TRACE', label: 'TRACE' },
      { id: 'btn-lines', key: 'LINES', label: 'LINES' },
      { id: 'btn-save-recall', key: 'SAVE_RECALL', label: 'SAVE/RECALL' },
      { id: 'btn-mode', key: 'MODE', label: 'MODE' },
      { id: 'btn-user', key: 'USER', label: 'USER' },
      { id: 'btn-setup', key: 'SETUP', label: 'SETUP' },
      { id: 'btn-mkr', key: 'MKR', label: 'MKR' },
      { id: 'btn-marker', key: 'MARKER', label: 'MARKER' }
    ];

    botonesMenu.forEach((item) => {
      const btn = buscarBotonPorTextoOId(item.id, item.label);
      if (btn) {
        btn.addEventListener('click', () => {
          if (!estaEncendido()) return;
          const M = modos();
          let destino = M && global.FSH4Estado ? M.resolverTecla(item.key, global.FSH4Estado.obtener()) : item.key;
          // Spectrum: MEAS abre el menu de la medida activa (su primera softkey es Meas Mode)
          if (destino === 'MEASURE') destino = menuRaiz(global.FSH4Estado.obtener());
          if (destino === '') {
            // Tecla sin funcion en este modo: se queda el menu actual con el aviso
            refrescarPantalla();
            if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
            return;
          }
          aplicarMenu(destino || item.key);
        });
      }
    });

    const tabs = obtenerPestanasSoftkey();
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => ejecutarSoftkey(idx));
    });

    const fButtons = obtenerBotonesFisicosF();
    fButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => ejecutarSoftkey(idx));
    });

    const btnPreset = document.getElementById('btn-preset');
    if (btnPreset && global.FSH4Estado) {
      btnPreset.addEventListener('click', () => {
        if (!estaEncendido()) return;
        // Manual 3.3: el preset devuelve todos los ajustes a su estado por defecto, y ese
        // estado por defecto es el del modo de funcionamiento activo (no se sale del modo).
        // Con Preset Mode "User Defined" se cargan ademas los ajustes del Preset Dataset.
        const modoGuardado = global.FSH4Estado.obtener().modo;
        const modoActual = modos() && modos().NOMBRES[modoGuardado] ? modoGuardado : 'SPECTRUM';
        global.FSH4Estado.restablecer();
        if (modos()) modos().reiniciar();
        limpiarBuffer();
        campoAbierto = false;
        parametroSeleccionado = 'anchoCanalMhz';
        const dsPreset = preferenciasUsuario.presetModo === 'User Defined' ? preferenciasUsuario.presetDataset : null;
        if (dsPreset) {
          aplicarDataset(dsPreset);
          global.FSH4Estado.actualizar({ estadoBarridoTexto: `Preset: ${dsPreset.nombre}` });
          aplicarMenu(menuRaiz(global.FSH4Estado.obtener()));
        } else if (modoActual !== 'SPECTRUM' && modos()) {
          modos().activar(modoActual);
        } else {
          aplicarMenu('CH_POWER');
        }
      });
    }
  }

  // Menu principal del modo activo (Spectrum: SPECTRUM o CH_POWER segun la medida)
  function menuRaiz(estado) {
    const M = modos();
    if (M && M.esModoPropio(estado)) return M.menuRaiz(estado);
    const Med = global.FSH4Medidas;
    const menuMedida = Med ? Med.menuDe(estado.modoOperacion) : null;
    if (menuMedida) return menuMedida;
    return estado.modoOperacion === 'Channel Power' ? 'CH_POWER' : 'SPECTRUM';
  }

  global.FSH4Menus = {
    extender: extender,
    api: api,
    menuRaiz: menuRaiz,
    iniciar: iniciarMenus,
    aplicarMenu: aplicarMenu,
    // Preferencias de usuario y datasets de las teclas USER (persistencia entre sesiones)
    preferencias: () => JSON.parse(JSON.stringify({ usuario: preferenciasUsuario, teclasUsuario: datasetsTeclaUsuario })),
    fijarPreferencias: (p) => {
      if (!p || typeof p !== 'object') return;
      if (p.usuario && typeof p.usuario === 'object') {
        ['capturaFormato', 'capturaDataset', 'presetDataset', 'presetModo'].forEach((k) => {
          if (k in p.usuario) preferenciasUsuario[k] = p.usuario[k];
        });
      }
      if (Array.isArray(p.teclasUsuario)) {
        p.teclasUsuario.forEach((ds, i) => { if (i < datasetsTeclaUsuario.length) datasetsTeclaUsuario[i] = ds || null; });
      }
      indiceRecallActual = 0;
    },
    restablecerPreferencias: () => {
      Object.assign(preferenciasUsuario, { capturaFormato: 'PNG', capturaDataset: false, presetDataset: null, presetModo: 'Default' });
      datasetsEjemploUsuario.forEach((ds, i) => { datasetsTeclaUsuario[i] = ds; });
      indiceRecallActual = 0;
    },
    refrescar: refrescarPantalla,
    ajustarPaso: ajustarParametroPorPaso,
    moverVertical: moverVertical,
    moverDireccion: moverDireccion,
    alternarEncendido: alternarEncendido,
    apagarAlCargar: apagarAlCargar,
    capturarPantalla: capturarPantalla,
    escribir: escribirCaracter,
    borrar: borrarCaracter,
    cancelar: cancelarEntrada,
    confirmar: confirmarEntrada,
    seleccionarOpcionDesplegable: function (idx) {
      if (!global.FSH4Estado || !estaEncendido()) return;
      const estado = global.FSH4Estado.obtener();
      if (!estado.subdesplegable || !Array.isArray(estado.subdesplegable.opciones)) return;
      const opcion = estado.subdesplegable.opciones[idx];
      if (!opcion) return;
      aplicarOpcionSubdesplegable(estado.subdesplegable, opcion);
      refrescarPantalla();
      if (global.FSH4Grafica) global.FSH4Grafica.renderizar();
    }
  };
})(window);
