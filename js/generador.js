(function (global) {
  'use strict';

  // ===================================================================================
  // Generador de escenarios RF
  //
  // Catalogo de situaciones reales en emplazamientos de telefonia movil en España:
  //   - Referencia: señales de la propia estacion base, sin problemas.
  //   - Interferencias externas: amplificadores de TDT, repetidores ilegales, inhibidores,
  //     TDT en el canal 48 junto a LTE 700, alarmas SRD de 868 MHz, radioenlaces en 3.5 GHz.
  //   - Problemas del emplazamiento: PIM, agua en conectores, cable dañado, ruido de fuentes
  //     conmutadas.
  //
  // Bandas en España (DL / UL):
  //   B28 700: 758-788 / 703-733 MHz       B20 800: 791-821 / 832-862 MHz
  //   B8  900: 925-960 / 880-915 MHz       B3 1800: 1805-1880 / 1710-1785 MHz
  //   B1 2100: 2110-2170 / 1920-1980 MHz   B7 2600: 2620-2690 / 2500-2570 MHz
  //   n78 3.5 GHz: 3400-3800 MHz (TDD)
  //
  // Cada escenario se registra en FSH4Senal; el panel permite elegirlo, encender y apagar
  // cada señal, cambiar su potencia y frecuencia, añadir señales propias y editar el cable.
  // ===================================================================================

  const S = () => global.FSH4Senal;
  const MHZ = 1e6;

  // ---------- Fabricas de señales ----------
  function lte(nombre, fcMhz, bwMhz, p, extra) {
    return Object.assign({
      nombre, tipo: 'banda', estandar: 'LTE FDD', origen: 'BTS', fcHz: fcMhz * MHZ, anchoHz: bwMhz * 0.9 * MHZ,
      nRb: Math.round(bwMhz * 5), potenciaDbm: p, aclrDbc: -50, evmPct: 2.4, cellId: 1
    }, extra || {});
  }
  function wcdma(nombre, fcMhz, p, codigo, extra) {
    return Object.assign({
      nombre, tipo: 'banda', estandar: '3GPP WCDMA', origen: 'BTS', fcHz: fcMhz * MHZ, anchoHz: 3.84 * MHZ,
      potenciaDbm: p, aclrDbc: -50, evmPct: 3.0, codigo: codigo
    }, extra || {});
  }
  function gsm(nombre, fcMhz, p, bsic, extra) {
    return Object.assign({
      nombre, tipo: 'banda', estandar: 'GSM', origen: 'BTS', fcHz: fcMhz * MHZ, anchoHz: 0.2 * MHZ,
      potenciaDbm: p, aclrDbc: -32, evmPct: 1.8, bsic: bsic
    }, extra || {});
  }
  function nbiot(nombre, fcMhz, p, extra) {
    return Object.assign({
      nombre, tipo: 'banda', estandar: 'NB-IoT', origen: 'BTS', fcHz: fcMhz * MHZ, anchoHz: 0.18 * MHZ,
      potenciaDbm: p, aclrDbc: -40, evmPct: 4, cellId: 7
    }, extra || {});
  }
  function dvbt(nombre, fcMhz, p, extra) {
    return Object.assign({
      nombre, tipo: 'banda', estandar: 'DVB-T', origen: 'Interferencia', fcHz: fcMhz * MHZ, anchoHz: 7.61 * MHZ,
      potenciaDbm: p, aclrDbc: -38
    }, extra || {});
  }
  function cw(nombre, fcMhz, p, extra) {
    return Object.assign({ nombre, tipo: 'cw', origen: 'Interferencia', fcHz: fcMhz * MHZ, anchoHz: 0, potenciaDbm: p }, extra || {});
  }
  function ruido(nombre, fcMhz, bwMhz, p, extra) {
    return Object.assign({ nombre, tipo: 'ruido', origen: 'Interferencia', fcHz: fcMhz * MHZ, anchoHz: bwMhz * MHZ, potenciaDbm: p }, extra || {});
  }

  // Cable y DUT por defecto
  function cableBueno(modelo, longitudM) {
    return {
      modelo: modelo || 'LCF12-50J',
      longitudM: longitudM || 35,
      reflexiones: [
        { nombre: 'Conector equipo', distM: 0.3, rlDb: 32 },
        { nombre: 'Latiguillo / conector', distM: 3.2, rlDb: 30 },
        { nombre: 'Antena', distM: longitudM || 35, rlDb: 19 }
      ]
    };
  }
  // Carga de un puerto para la carta de Smith (FSH4Senal: dut.tipo 'carga'); extra: linea, red, fObjetivoMhz
  function dutCarga(nombre, carga, extra) {
    return Object.assign({ nombre, tipo: 'carga', carga: Object.assign({ modelo: 'serie', rOhm: 50, lNh: 0, cPf: 0, f0Mhz: 1000, q: 5 }, carga), linea: null, red: null }, extra || {});
  }
  // Latiguillo de dos puertos entre el puerto 1 y el 2 (FSH4Senal: dut.tipo 'latiguillo')
  function dutLatiguillo(nombre, lat) {
    return { nombre, tipo: 'latiguillo', latiguillo: Object.assign({ longitudM: 2, z0Ohm: 50, vf: 0.82, perdidaDbM: 0.11, conectorPf: 0.08, falloDistM: 0, falloPf: 0 }, lat) };
  }
  const NA_TRANSMISION = { resultado: 'S21', formato: 'Magnitude', calMetodo: 'Full 2-Port' };
  function dutFiltro() {
    return { nombre: 'Filtro TX 2.1 GHz', fcHz: 2.14e9, anchoHz: 60e6, orden: 5, perdidaDb: 0.8, rlBandaDb: 20 };
  }

  // Portadoras de una estacion multibanda tipica (niveles en el puerto de medida del acoplador)
  function portadorasEmplazamiento() {
    return [
      lte('LTE 800 (B20) DL', 806, 10, -18, { cellId: 101 }),
      nbiot('NB-IoT 800 (banda de guarda)', 810.8, -40, { cellId: 101 }),
      gsm('GSM 900 BCCH', 947.4, -22, 23),
      gsm('GSM 900 TCH', 949.0, -25, 23, { fluctuacionDb: 2 }),
      lte('LTE 1800 (B3) DL', 1815, 20, -15, { cellId: 202 }),
      wcdma('UMTS 2100 portadora 1', 2112.6, -12, 123),
      wcdma('UMTS 2100 portadora 2', 2117.6, -14, 124),
      lte('LTE 2600 (B7) DL', 2655, 20, -16, { cellId: 303 })
    ];
  }

  // ---------- Catalogo ----------
  // sugerencia: como configurar el analizador para verlo (modo, frecuencia, span, RBW, nivel, preamp)
  const ID_LIBRE = 'laboratorio-libre';
  const CATALOGO = [
    {
      id: ID_LIBRE, categoria: 'Práctica libre', nombre: 'Laboratorio libre (crea tus señales)',
      descripcion: 'Escenario para practicar sin guion: en la pestaña Señales crea las señales que quieras (tipo, frecuencia, potencia, ancho y comportamiento), cámbialas y observa cómo se ven en el analizador. Empieza con un tono de prueba de 1 GHz con armónicos (2 y 3 GHz) que puedes borrar.',
      comoVerlo: 'Elige la señal que quieres ver: sigue la guía para configurar tú el FSH4 o pulsa "Configurar analizador".',
      sugerencia: null,   // se calcula a partir de la señal elegida
      crear: () => ({
        emisores: [cw('Tono de prueba', 1000, -30, { origen: 'Generador', armonicosDbc: [-30, -40] })],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'wcdma-2100', categoria: 'Referencia', nombre: 'Señal de prueba WCDMA 2.1 GHz',
      descripcion: 'Una portadora WCDMA de -3.7 dBm a 2.1 GHz, cable de 35 m en buen estado y filtro de transmisión para el analizador de redes.',
      comoVerlo: 'Spectrum > Channel Power con el estándar 3GPP WCDMA.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 2.1, spanMhz: 10, rbw: '30 kHz', refDbm: -10 },
      crear: () => ({
        emisores: [wcdma('Portadora WCDMA', 2100, -3.7, 0, { evmPct: 3.2, origen: 'BTS' })],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'emplazamiento-multibanda', categoria: 'Referencia', nombre: 'Emplazamiento multibanda sin incidencias',
      descripcion: 'Estación con LTE 800, NB-IoT, GSM 900, LTE 1800, dos portadoras UMTS 2100 y LTE 2600. Sirve de referencia para comparar con los escenarios con problemas.',
      comoVerlo: 'Spectrum con span completo; DigMod con cada estándar (LTE 806 MHz, UMTS 2112.6 MHz, GSM 947.4 MHz, NB-IoT 810.8 MHz).',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 1.75, spanMhz: 2000, rbw: '1 MHz', refDbm: 0 },
      crear: () => ({ emisores: portadorasEmplazamiento(), cable: cableBueno('LCF12-50J', 35), dut: dutFiltro() })
    },
    {
      id: 'tdt-amplificador', categoria: 'Interferencia externa', nombre: 'Amplificador de TDT sin filtro LTE (UL 800)',
      descripcion: 'Un amplificador de antena colectiva de TDT en un edificio cercano, sin filtro LTE, se satura y radia ruido de banda ancha entre 810 y 870 MHz. Eleva el ruido en el enlace ascendente de la banda 20 (832-862 MHz) y degrada la cobertura de los móviles.',
      comoVerlo: 'Interference Analyzer centrado en 840 MHz: el suelo de ruido de 832-862 MHz está unos 20 dB por encima de lo normal. Apaga la señal "Ruido amplificador TDT" para comparar.',
      sugerencia: { modo: 'IA', freqGhz: 0.84, spanMhz: 80, rbw: '100 kHz', refDbm: -40, preamp: true },
      crear: () => ({
        emisores: [
          lte('LTE 800 (B20) DL', 806, 10, -20, { cellId: 101 }),
          lte('Móviles LTE 800 (UL)', 847, 10, -92, { estandar: 'LTE UL', origen: 'Usuarios', fluctuacionDb: 3 }),
          ruido('Ruido amplificador TDT', 840, 60, -64, { fluctuacionDb: 1.5, azimutDeg: 75 }),
          dvbt('TDT canal 47 (re-radiado)', 682, -45, { azimutDeg: 75 })
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'repetidor-ilegal-900', categoria: 'Interferencia externa', nombre: 'Repetidor ilegal oscilando (UL 900)',
      descripcion: 'Un repetidor bidireccional comprado por internet e instalado sin control oscila: emite una portadora inestable que se mueve en el UL de GSM 900 (880-915 MHz), además de ruido amplificado en toda la banda.',
      comoVerlo: 'Interference Analyzer centrado en 897.5 MHz: en el espectrograma se ve la oscilación desplazándose. Con Max Hold en Spectrum se ve el ancho que barre.',
      sugerencia: { modo: 'IA', freqGhz: 0.8975, spanMhz: 50, rbw: '30 kHz', refDbm: -30, preamp: true },
      crear: () => ({
        emisores: [
          gsm('GSM 900 BCCH', 947.4, -22, 23),
          cw('Oscilación del repetidor', 897.3, -38, { deriva: { amplitudHz: 400e3, periodoS: 4 }, fluctuacionDb: 3, azimutDeg: 140 }),
          ruido('Ruido amplificado del repetidor', 897.5, 35, -72, { fluctuacionDb: 1, azimutDeg: 140 }),
          gsm('Móvil GSM (UL)', 902.4, -85, 23, { origen: 'Usuarios', intermitente: { periodoS: 2.3, ciclo: 0.5 } })
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'inhibidor', categoria: 'Interferencia externa', nombre: 'Inhibidor de frecuencias (jammer) intermitente',
      descripcion: 'Un inhibidor portátil (p. ej. en un vehículo que pasa o en un centro penitenciario cercano) emite ruido en los enlaces descendentes de 900, 1800 y 2100 MHz de forma intermitente. Los terminales pierden la sincronización.',
      comoVerlo: 'Interference Analyzer en 2.14 GHz con espectrograma: aparecen bloques de ruido periódicos. En DigMod WCDMA a 2112.6 MHz se pasa de Sync OK a Sync Not Found cuando el inhibidor emite.',
      sugerencia: { modo: 'IA', freqGhz: 2.14, spanMhz: 80, rbw: '300 kHz', refDbm: 0 },
      crear: () => {
        const ciclo = { periodoS: 12, ciclo: 0.4 };
        return {
          emisores: [
            wcdma('UMTS 2100 portadora 1', 2112.6, -12, 123),
            wcdma('UMTS 2100 portadora 2', 2117.6, -14, 124),
            gsm('GSM 900 BCCH', 947.4, -22, 23),
            lte('LTE 1800 (B3) DL', 1815, 20, -15, { cellId: 202 }),
            ruido('Inhibidor 900 MHz', 942.5, 35, 0, { intermitente: ciclo, azimutDeg: 220 }),
            ruido('Inhibidor 1800 MHz', 1842.5, 75, 1, { intermitente: ciclo, azimutDeg: 220 }),
            ruido('Inhibidor 2100 MHz', 2140, 60, 2, { intermitente: ciclo, azimutDeg: 220 })
          ],
          cable: cableBueno('LCF12-50J', 35),
          dut: dutFiltro()
        };
      }
    },
    {
      id: 'tdt-canal48-lte700', categoria: 'Interferencia externa', nombre: 'TDT canal 48 junto a LTE 700 (UL B28)',
      descripcion: 'Tras el segundo dividendo digital la TDT termina en el canal 48 (686-694 MHz). Un centro emisor cercano y potente fuga emisiones fuera de banda que caen en el UL de la banda 28 (703-733 MHz).',
      comoVerlo: 'Spectrum centrado en 705 MHz con RBW 30 kHz: el hombro del múltiplex de TDT entra en el inicio del UL de 703 MHz.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 0.705, spanMhz: 50, rbw: '30 kHz', refDbm: 0 },
      crear: () => ({
        emisores: [
          dvbt('TDT canal 48', 690, -6, { aclrDbc: -36, azimutDeg: 310 }),
          dvbt('TDT canal 45', 666, -12, { azimutDeg: 310 }),
          lte('Móviles LTE 700 (UL)', 718, 10, -90, { estandar: 'LTE UL', origen: 'Usuarios', fluctuacionDb: 3 }),
          lte('LTE 700 (B28) DL', 773, 10, -20, { cellId: 404 })
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'srd-868', categoria: 'Interferencia externa', nombre: 'Alarmas y telemetría SRD 868 MHz (UL 800)',
      descripcion: 'Equipos de corto alcance (alarmas, contadores, telemetría LoRa) en 863-870 MHz, junto al borde superior del UL de la banda 20. Un transmisor cercano emite ráfagas cortas con espurias que entran en 852-862 MHz.',
      comoVerlo: 'Interference Analyzer en 860 MHz: ráfagas periódicas en 868.3 MHz y su ruido de conmutación hacia el UL.',
      sugerencia: { modo: 'IA', freqGhz: 0.86, spanMhz: 30, rbw: '30 kHz', refDbm: -20, preamp: true },
      crear: () => {
        const rafaga = { periodoS: 3, ciclo: 0.18 };
        return {
          emisores: [
            lte('Móviles LTE 800 (UL)', 847, 10, -92, { estandar: 'LTE UL', origen: 'Usuarios', fluctuacionDb: 3 }),
            ruido('Ráfaga SRD 868.3 MHz', 868.3, 0.15, -28, { intermitente: rafaga, azimutDeg: 100 }),
            ruido('Espurias de conmutación SRD', 864, 9, -78, { intermitente: rafaga, azimutDeg: 100 }),
            ruido('Telemetría LoRa 868.1 MHz', 868.1, 0.125, -60, { intermitente: { periodoS: 7, ciclo: 0.1, desfaseS: 2 }, azimutDeg: 260 })
          ],
          cable: cableBueno('LCF12-50J', 35),
          dut: dutFiltro()
        };
      }
    },
    {
      id: 'fwa-3500', categoria: 'Interferencia externa', nombre: 'Radioenlace antiguo en 3.5 GHz (5G n78)',
      descripcion: 'Un radioenlace de acceso fijo inalámbrico (FWA/WiMAX) antiguo, que debería haberse apagado tras la reordenación de la banda de 3.5 GHz, sigue emitiendo dentro de la portadora 5G NR del operador.',
      comoVerlo: 'Spectrum en 3.5 GHz con span 150 MHz: una portadora estrecha y estable sobresale dentro de la portadora NR de 100 MHz.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 3.5, spanMhz: 150, rbw: '300 kHz', refDbm: -10 },
      crear: () => ({
        emisores: [
          { nombre: '5G NR n78 (TDD)', tipo: 'banda', estandar: 'NR', origen: 'BTS', fcHz: 3.5e9, anchoHz: 98e6, potenciaDbm: -14, aclrDbc: -45, fluctuacionDb: 1 },
          ruido('Radioenlace FWA 3.47 GHz', 3470, 3.5, -38, { origen: 'Interferencia', azimutDeg: 35 })
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'pim-900', categoria: 'Problema del emplazamiento', nombre: 'Intermodulación pasiva (PIM) en 900 MHz',
      descripcion: 'Un conector flojo u oxidado, o un objeto metálico cerca de la antena, mezcla dos portadoras GSM 900 de transmisión (935.4 y 959.6 MHz). El producto de 3.er orden 2f1-f2 cae en 911.2 MHz y el de 5.º orden en 887.0 MHz, dentro del UL. Si apagas una de las dos portadoras, la PIM desaparece; si subes su potencia, la IM3 sube 3 dB por cada dB.',
      comoVerlo: 'Spectrum centrado en 897.5 MHz, RBW 30 kHz y preamplificador: se ven los productos de PIM en 911.2 MHz y, más débil, en 887.0 MHz (mejor con la traza en Average).',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 0.8975, spanMhz: 40, rbw: '30 kHz', refDbm: -50, preamp: true },
      crear: () => ({
        emisores: [
          gsm('GSM 900 portadora f1', 935.4, -15, 23),
          gsm('GSM 900 portadora f2', 959.6, -15, 41),
          { nombre: 'PIM IM3 (2·f1 - f2)', tipo: 'banda', origen: 'Emplazamiento', fcHz: 911.2e6, anchoHz: 0.6e6, potenciaDbm: -88, fluctuacionDb: 2,
            pim: { a: 'GSM 900 portadora f1', b: 'GSM 900 portadora f2', m: 2, n: 1, baseDbm: -88, refA: -15, refB: -15 } },
          { nombre: 'PIM IM5 (3·f1 - 2·f2)', tipo: 'banda', origen: 'Emplazamiento', fcHz: 887.0e6, anchoHz: 1.0e6, potenciaDbm: -94, fluctuacionDb: 2,
            pim: { a: 'GSM 900 portadora f1', b: 'GSM 900 portadora f2', m: 3, n: 2, baseDbm: -94, refA: -15, refB: -15 } }
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'cable-agua', categoria: 'Problema del emplazamiento', nombre: 'Agua en un conector del cable',
      descripcion: 'Entrada de agua en un conector intermedio del cable de 7/8" de 45 m (mala impermeabilización con cinta y masilla). Aparece una reflexión fuerte a 22 m y la antena también está algo desadaptada.',
      comoVerlo: 'Distance to Fault: picos a 22 m (RL 11 dB) y 45 m. Con el modelo de cable equivocado las distancias salen mal.',
      sugerencia: { modo: 'DTF', freqGhz: 2.14, spanMhz: 400, dtf: { cable: 'LCF78-50JA', longitudM: 50, calibrado: true } },
      crear: () => ({
        emisores: portadorasEmplazamiento(),
        cable: {
          modelo: 'LCF78-50JA',
          longitudM: 45,
          reflexiones: [
            { nombre: 'Conector equipo', distM: 0.4, rlDb: 30 },
            { nombre: 'Latiguillo / conector', distM: 2.5, rlDb: 28 },
            { nombre: 'Conector con agua', distM: 22, rlDb: 11 },
            { nombre: 'Antena', distM: 45, rlDb: 17 }
          ]
        },
        dut: dutFiltro()
      })
    },
    {
      id: 'cable-danado', categoria: 'Problema del emplazamiento', nombre: 'Latiguillo dañado, cable aplastado y antena averiada',
      descripcion: 'Un latiguillo doblado por debajo de su radio mínimo de curvatura, el cable principal aplastado por una abrazadera a 18 m y una antena con el dipolo dañado (VSWR 2.3).',
      comoVerlo: 'Distance to Fault con formato VSWR: tres picos a 1.6 m, 18 m y 30 m; el de la antena supera VSWR 2.',
      sugerencia: { modo: 'DTF', freqGhz: 2.14, spanMhz: 400, dtf: { cable: 'LCF12-50J', longitudM: 35, calibrado: true } },
      crear: () => ({
        emisores: portadorasEmplazamiento(),
        cable: {
          modelo: 'LCF12-50J',
          longitudM: 30,
          reflexiones: [
            { nombre: 'Conector equipo', distM: 0.3, rlDb: 32 },
            { nombre: 'Latiguillo doblado', distM: 1.6, rlDb: 15 },
            { nombre: 'Cable aplastado', distM: 18, rlDb: 21 },
            { nombre: 'Antena', distM: 30, rlDb: 8 }
          ]
        },
        dut: dutFiltro()
      })
    },
    {
      id: 'ruido-fuente-conmutada', categoria: 'Problema del emplazamiento', nombre: 'Ruido de fuentes conmutadas / iluminación LED',
      descripcion: 'Un rectificador averiado o los drivers de la iluminación LED de la caseta generan un peine de espurias cada 2.4 MHz y ruido de banda ancha que entra por el cableado en el UL de 700 y 800 MHz.',
      comoVerlo: 'Spectrum de 690 a 870 MHz con preamplificador y RBW 100 kHz: peine de rayas que decrece con la frecuencia sobre un suelo elevado.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 0.78, spanMhz: 180, rbw: '100 kHz', refDbm: -40, preamp: true },
      crear: () => {
        const emisores = [
          lte('LTE 700 (B28) DL', 773, 10, -20, { cellId: 404 }),
          lte('LTE 800 (B20) DL', 806, 10, -20, { cellId: 101 }),
          ruido('Ruido de banda ancha (fuente conmutada)', 760, 140, -80, { origen: 'Emplazamiento', fluctuacionDb: 2 })
        ];
        for (let k = 0; k < 70; k++) {
          const f = 696 + k * 2.4;
          emisores.push(cw(`Espuria ${f.toFixed(1)} MHz`, f, -96 - k * 0.22, { origen: 'Emplazamiento', grupo: 'Peine de espurias' }));
        }
        return { emisores, cable: cableBueno('LCF12-50J', 35), dut: dutFiltro() };
      }
    },
    {
      id: 'gsm-tdma', categoria: 'Medidas guiadas', nombre: 'Móvil GSM 900 transmitiendo en una ranura (TDMA)',
      descripcion: 'Un móvil GSM en el banco de pruebas (a través de un atenuador) transmite en una sola de las 8 ranuras de cada trama: ráfagas de 577 µs cada 4.615 ms. En el espectro la señal aparece a trozos; en el dominio del tiempo se ve cada ráfaga.',
      comoVerlo: 'MEAS > Meas Mode > TDMA Power en 902.4 MHz: Zero Span, barrido de 1 ms y disparo de vídeo (SWEEP > Trigger). La potencia de la ráfaga es de unos -20 dBm; con Free Run la ráfaga aparece en cualquier sitio. En Spectrum, Max Hold completa la señal.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 0.9024, spanMhz: 1, rbw: '1 MHz', refDbm: -10, medida: 'TDMA Power' },
      crear: () => ({
        emisores: [
          gsm('Móvil GSM 900 (ranura 2)', 902.4, -20, 23, { origen: 'Usuarios', estandar: 'GSM UL', intermitente: { periodoS: 4.615e-3, ciclo: 0.125, desfaseS: 1.2e-3 } }),
          gsm('GSM 900 BCCH', 947.4, -45, 23)
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'am-profundidad', categoria: 'Medidas guiadas', nombre: 'Transmisor AM de banda aérea: profundidad de modulación',
      descripcion: 'Un transmisor de banda aérea (AM) en 125 MHz, en pruebas en el taller, modulado con un tono de 1 kHz al 60 %. Las bandas laterales quedan a ±1 kHz y unos 10.5 dB por debajo de la portadora.',
      comoVerlo: 'MEAS > Meas Mode > AM Modulation Depth con span de 5 kHz y RBW de 100 Hz: el FSH pone M1 en la portadora y D2/D3 en las bandas laterales y calcula la profundidad (60 %). Con Adjust Settings se centra y ajusta solo.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 0.125, spanMhz: 0.005, rbw: '100 Hz', refDbm: -20, medida: 'AM Modulation Depth' },
      crear: () => ({
        emisores: [cw('Transmisor AM 125 MHz', 125, -25, { origen: 'Generador', am: { fmHz: 1000, profundidadPct: 60 } })],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'fm-pmr446', categoria: 'Medidas guiadas', nombre: 'Walkie-talkie PMR446 en FM: demodulación y rayas de Bessel',
      descripcion: 'Un walkie-talkie PMR446 (canal 1, 446.00625 MHz) transmite en FM de banda estrecha con un tono de 1 kHz y ±2.5 kHz de desviación (índice β = 2.5). El espectro son rayas cada 1 kHz con amplitudes de Bessel J_n(β); el ancho de Carson, 2·(Δf + fm) = 7 kHz, contiene casi toda la potencia.',
      comoVerlo: 'Con span de 20 kHz y RBW de 100 Hz se ven las rayas. Para oírlo, sube el RBW a 30 kHz (que pase toda la señal), pon un marcador en la portadora y elige MARKER > Marker Function > FM Demodulation: suena el tono de 1 kHz. Con AM Demodulation no se oye nada, porque la envolvente de una señal FM es constante. Si en Señales pones la desviación en 2.405 kHz (β = 2.405), la portadora desaparece.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 0.44600625, spanMhz: 0.02, rbw: '100 Hz', refDbm: -20 },
      crear: () => ({
        emisores: [cw('Walkie PMR446 canal 1', 446.00625, -30, { origen: 'Generador', fm: { fmHz: 1000, desvioHz: 2500 } })],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    {
      id: 'bts-espurias', categoria: 'Medidas guiadas', nombre: 'Estación base UMTS con una espuria fuera de límites',
      descripcion: 'Medida de espurias de una estación base UMTS 2100 de 43 dBm a través de un acoplador de 30 dB y un filtro de rechazo de 40 dB para la portadora. El oscilador local fuga en 1950 MHz con -8 dBm en el conector de la estación y supera el límite de -13 dBm de la categoría A. Las espurias del reloj (245.76 MHz) y del convertidor (2457.6 MHz) están dentro del límite.',
      comoVerlo: 'MEAS > Meas Mode > Spurious Emission con Ref Offset de 30 dB (AMPT): barrido de 9 kHz a 3.6 GHz por tramos con RBW de 1 kHz a 1 MHz, banda de la portadora (2110-2170 MHz ± 12.5 MHz) excluida y una tabla con el pico de cada tramo. El tramo de 1 GHz a 2097.5 MHz falla.',
      sugerencia: { modo: 'SPECTRUM', freqGhz: 1.8000045, spanMhz: 3599.991, rbw: '1 MHz', refDbm: -30, refOffsetDb: 30, medida: 'Spurious Emission' },
      crear: () => ({
        emisores: [
          wcdma('UMTS 2100 (tras el filtro de rechazo)', 2140, -27, 123),
          cw('Fuga del oscilador local', 1950, -38, { origen: 'BTS' }),
          cw('Armónico del reloj de 61.44 MHz', 245.76, -66, { origen: 'BTS' }),
          cw('Espuria del convertidor', 2457.6, -55, { origen: 'BTS' })
        ],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutFiltro()
      })
    },
    // ---------- Carta de Smith (analizador de redes, manual 9.5.1.1) ----------
    {
      id: 'smith-patrones', categoria: 'Carta de Smith', nombre: 'Patrones de calibración: corto, abierto y carga',
      descripcion: 'En el puerto 1 hay un patrón de calibración (corto, abierto o carga de 50 Ω) como los del kit R&S FSH-Z28, con 5.27 mm de longitud eléctrica. Sin calibrar, los errores de seguimiento y de directividad del puerto mueven los puntos y la traza se sale del círculo; calibrado, el corto queda en el extremo izquierdo, el abierto en el derecho y la carga en el centro.',
      comoVerlo: 'Network Analyzer en S11 (Reflection Port 1) con formato Smith Chart. Mira primero el patrón sin calibrar (Uncal) y después MEAS › Calibration › Full 1-Port Port 1. Cambia de patrón en la pestaña DUT del generador y lee cada punto con MARKER › Marker Mode › Real + Imag (Γ = -1, +1 y 0).',
      sugerencia: { modo: 'NA', freqGhz: 1.8, spanMhz: 3400, na: { calibrar: false } },
      crear: () => ({
        emisores: [],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutCarga('Patrón de calibración', { modelo: 'corto' }, { linea: { longitudM: 0.00527, z0Ohm: 50, vf: 1, perdidaDbM: 0 } })
      })
    },
    {
      id: 'smith-rl-serie', categoria: 'Carta de Smith', nombre: 'Carga inductiva: 50 Ω + 10 nH en serie',
      descripcion: 'Una resistencia de 50 Ω con una bobina de 10 nH en serie (por ejemplo, una carga con un hilo largo). La parte real es siempre 50 Ω: la traza recorre el círculo de r = 1 por la mitad superior de la carta (reactancia inductiva) y sube al aumentar la frecuencia, porque X = 2πfL.',
      comoVerlo: 'S11 en Smith Chart, calibrado. Con el marcador en R + jX (MARKER › Marker Mode) la reactancia se convierte en inductancia: a cualquier frecuencia leerás unos 10 nH. Mueve el marcador para comprobarlo.',
      sugerencia: { modo: 'NA', freqGhz: 1.75, spanMhz: 2500 },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutCarga('Carga 50 Ω + 10 nH', { modelo: 'serie', rOhm: 50, lNh: 10, cPf: 0 }) })
    },
    {
      id: 'smith-rc-serie', categoria: 'Carta de Smith', nombre: 'Carga capacitiva: 50 Ω + 2 pF en serie',
      descripcion: 'Una resistencia de 50 Ω con un condensador de 2 pF en serie (un acoplamiento de continua). La traza recorre el círculo de r = 1 por la mitad inferior (reactancia capacitiva) y se acerca al centro al subir la frecuencia, porque X = -1/(2πfC).',
      comoVerlo: 'S11 en Smith Chart, calibrado, con el marcador en R + jX: la reactancia se convierte en capacidad y leerás unos 2 pF en todo el barrido.',
      sugerencia: { modo: 'NA', freqGhz: 1.75, spanMhz: 2500 },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutCarga('Carga 50 Ω + 2 pF', { modelo: 'serie', rOhm: 50, lNh: 0, cPf: 2 }) })
    },
    {
      id: 'smith-rc-paralelo', categoria: 'Carta de Smith', nombre: 'Carga en paralelo: 100 Ω ∥ 1 pF (admitancia)',
      descripcion: 'Una resistencia de 100 Ω con un condensador de 1 pF en paralelo (una entrada de alta impedancia). En impedancia (R + jX) los dos valores cambian con la frecuencia; en admitancia (G + jB) la conductancia es fija (10 mS) y la susceptancia da una capacidad constante de 1 pF. La traza sigue el círculo de conductancia constante g = 0.5.',
      comoVerlo: 'S11 en Smith Chart, calibrado. Compara MARKER › Marker Mode › R + jX con G + jB y con (G + jB)/Z0: con elementos en paralelo se lee mejor la admitancia.',
      sugerencia: { modo: 'NA', freqGhz: 1.75, spanMhz: 2500 },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutCarga('Carga 100 Ω ∥ 1 pF', { modelo: 'paralelo', rOhm: 100, lNh: 0, cPf: 1 }) })
    },
    {
      id: 'smith-antena', categoria: 'Carta de Smith', nombre: 'Antena de 2.14 GHz: resonancia y adaptación',
      descripcion: 'Una antena de 2.14 GHz con 15 cm de latiguillo. Cerca de la resonancia la traza hace un bucle que pasa junto al centro de la carta (42 Ω, ROE de 1.2); lejos de ella se va hacia el borde. El latiguillo hace girar todo el bucle.',
      comoVerlo: 'S11 en Smith Chart, calibrado. MKR › Set to Minimum busca la mejor adaptación; con Marker Mode en dB Mag + Phase lees la pérdida de retorno. Con TRACE › Zoom (4x u 8x) amplías el centro. Compara con los formatos VSWR y Magnitude.',
      sugerencia: { modo: 'NA', freqGhz: 2.14, spanMhz: 600 },
      crear: () => ({
        emisores: [],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutCarga('Antena 2.14 GHz', { modelo: 'resonante', rOhm: 42, f0Mhz: 2140, q: 6 }, { linea: { longitudM: 0.15, z0Ohm: 50, vf: 0.83, perdidaDbM: 0.4 } })
      })
    },
    {
      id: 'smith-cable-75', categoria: 'Carta de Smith', nombre: 'Cable de 75 Ω con una carga desadaptada',
      descripcion: 'Un cable coaxial de 75 Ω y 10 m (de TV) termina en una carga de 100 Ω. Medido en el sistema de 50 Ω del FSH, la traza da vueltas en espiral alrededor del punto de 75 Ω (no del centro): cada vuelta es media longitud de onda de cable, y la espiral se cierra al subir la frecuencia porque el cable pierde más.',
      comoVerlo: 'S11 en Smith Chart, calibrado. Pon MARKER › Marker Mode › Ref Impedance en 75 Ω: la espiral queda centrada en la carta. Con el formato Electrical Length se mide la longitud eléctrica del cable.',
      sugerencia: { modo: 'NA', freqGhz: 0.5, spanMhz: 800 },
      crear: () => ({
        emisores: [],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutCarga('Cable 75 Ω + carga 100 Ω', { modelo: 'serie', rOhm: 100, lNh: 0, cPf: 0 }, { linea: { longitudM: 10, z0Ohm: 75, vf: 0.82, perdidaDbM: 0.2 } })
      })
    },
    {
      id: 'smith-tdt-75', categoria: 'Carta de Smith', nombre: 'Entrada de un amplificador de TDT (sistema de 75 Ω)',
      descripcion: 'La entrada de un amplificador de antena colectiva de TDT, diseñada para 75 Ω, en la banda de 470 a 790 MHz. Medida con la referencia de 50 Ω parece desadaptada (ROE de 1.5); con la referencia en 75 Ω queda cerca del centro, que es como trabaja en la instalación.',
      comoVerlo: 'S11 en Smith Chart, calibrado. Mide con Ref Impedance en 50 Ω y después en 75 Ω (MARKER › Marker Mode › Ref Impedance). Con dB Mag + Phase compara la pérdida de retorno en los dos casos.',
      sugerencia: { modo: 'NA', freqGhz: 0.63, spanMhz: 320 },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutCarga('Entrada TDT 75 Ω', { modelo: 'serie', rOhm: 75, lNh: 3, cPf: 0 }, { linea: { longitudM: 0.04, z0Ohm: 75, vf: 0.66, perdidaDbM: 0 } }) })
    },
    {
      id: 'smith-filtro', categoria: 'Carta de Smith', nombre: 'Filtro paso banda: reflexión dentro y fuera de banda',
      descripcion: 'El filtro de transmisión de 2.14 GHz (60 MHz de ancho, 5 polos) visto en reflexión. Dentro de la banda de paso la traza pasa cerca del centro (adaptado, unos 20 dB de pérdida de retorno); fuera de ella se va al borde de la carta: el filtro refleja todo lo que no deja pasar.',
      comoVerlo: 'S11 en Smith Chart, calibrado. Pon marcadores delta (MARKER › New Marker › Marker Type) en los bordes de la zona adaptada para leer su ancho. También puedes usar el BPF-1 de la pestaña Antena / BPF como DUT y sintonizarlo.',
      sugerencia: { modo: 'NA', freqGhz: 2.14, spanMhz: 200 },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutFiltro() })
    },
    {
      id: 'smith-red-l', categoria: 'Carta de Smith', nombre: 'Reto: adapta una carga de 25 - j20 Ω con una red L',
      descripcion: 'Una carga de 25 - j20 Ω a 1 GHz (25 Ω con 7.96 pF en serie) con una red L de adaptación: una bobina en serie hacia la carga y un condensador en paralelo en el puerto. Empiezan en 0 (sin red). La bobina mueve el punto por un círculo de resistencia constante y el condensador por uno de conductancia constante. Ajústalos en la pestaña DUT hasta llevar el punto de 1 GHz al centro de la carta.',
      comoVerlo: 'S11 en Smith Chart, calibrado, con el marcador a 1 GHz (MARKER › teclea 1 GHz). Sube primero la bobina hasta cortar el círculo g = 1 (unos 7 nH) y después el condensador (unos 3 pF). Lo tienes cuando la ROE en 1 GHz baja de 1.1.',
      sugerencia: { modo: 'NA', freqGhz: 1, spanMhz: 600 },
      crear: () => ({
        emisores: [],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutCarga('Carga 25 - j20 Ω con red L', { modelo: 'serie', rOhm: 25, lNh: 0, cPf: 7.958 }, { red: { lsNh: 0, cpPf: 0 }, fObjetivoMhz: 1000 })
      })
    },
    {
      id: 'smith-adaptador', categoria: 'Carta de Smith', nombre: 'Adaptador de 3 cm después de calibrar (Offset Length)',
      descripcion: 'Se calibró en el puerto y después se puso un adaptador N-SMA de 3 cm (dieléctrico de PTFE, factor de velocidad 0.7) delante de una carga de 100 Ω. El adaptador hace girar la traza en sentido horario, tanto más cuanto mayor es la frecuencia: una carga resistiva aparece como un arco en vez de un punto.',
      comoVerlo: 'S11 en Smith Chart, calibrado. La longitud eléctrica del adaptador es 3 cm / 0.7 = 42.9 mm. Introdúcela en MEAS › Calibration › Offset Length Port 1 (teclea 42.9 y la tecla (m) para mm): el arco se recoge en un punto en 100 Ω (r = 2).',
      sugerencia: { modo: 'NA', freqGhz: 1.8, spanMhz: 3400 },
      crear: () => ({
        emisores: [],
        cable: cableBueno('LCF12-50J', 35),
        dut: dutCarga('Adaptador 3 cm + carga 100 Ω', { modelo: 'serie', rOhm: 100, lNh: 0, cPf: 0 }, { linea: { longitudM: 0.03, z0Ohm: 50, vf: 0.7, perdidaDbM: 0 } })
      })
    },
    {
      id: 'latiguillo-bueno', categoria: 'Latiguillos', nombre: 'Latiguillo de 2 m de 1/2" superflexible en buen estado',
      descripcion: 'Un latiguillo de 2 m de cable de 1/2" superflexible (factor de velocidad 0.82, unos 0.11 dB/m a 1 GHz) con conectores N, conectado entre el puerto 1 y el puerto 2 del FSH4. Es la referencia de un latiguillo sano: poca pérdida de inserción, que crece con la raíz de la frecuencia, y buena adaptación en los dos extremos.',
      comoVerlo: 'S21 (Transmission Fwd) en Magnitude, calibrado Full 2-Port: la pérdida de inserción es de unos 0.25 dB a 1 GHz y de unos 0.4 dB a 3 GHz. Con el formato Phase la fase cae en línea recta; Group Delay da unos 8.1 ns y Electrical Length unos 2.44 m (2 m / 0.82). En Reflection Port 1 la pérdida de retorno pasa de 25 dB.',
      sugerencia: { modo: 'NA', freqGhz: 1.8, spanMhz: 3400, refDbm: 0, rangoDb: 2, na: NA_TRANSMISION },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutLatiguillo('Latiguillo 1/2" superflexible 2 m', {}) })
    },
    {
      id: 'latiguillo-rg58', categoria: 'Latiguillos', nombre: 'Latiguillo de 5 m de RG-58: demasiada pérdida en alta frecuencia',
      descripcion: 'Alguien ha puesto 5 m de RG-58 (cable fino, factor de velocidad 0.66, unos 0.66 dB/m a 1 GHz) como latiguillo de una antena. Está bien adaptado, pero pierde mucho y cada vez más al subir la frecuencia: a 2 GHz se come más de 4 dB de la señal.',
      comoVerlo: 'S21 (Transmission Fwd) en Magnitude, calibrado Full 2-Port. Pon marcadores a 900 MHz, 1.8 GHz y 2.6 GHz y compara la pérdida (unos 3.2, 4.4 y 5.3 dB). Compáralo con el escenario del latiguillo de 1/2": la pérdida crece con la raíz de la frecuencia y con la longitud.',
      sugerencia: { modo: 'NA', freqGhz: 1.8, spanMhz: 3400, refDbm: 0, rangoDb: 10, na: NA_TRANSMISION },
      crear: () => ({ emisores: [], cable: cableBueno('LCF12-50J', 35), dut: dutLatiguillo('Latiguillo RG-58 5 m', { longitudM: 5, vf: 0.66, perdidaDbM: 0.66, conectorPf: 0.1 }) })
    },
    {
      id: 'latiguillo-aplastado', categoria: 'Latiguillos', nombre: 'Latiguillo aplastado a 0.7 m de un conector',
      descripcion: 'El latiguillo de 2 m de 1/2" quedó pisado por una escalera a 0.7 m del conector del puerto 1. El aplastamiento acerca el vivo a la malla y se comporta como un condensador en paralelo: refleja parte de la señal, sobre todo en alta frecuencia. La pérdida de retorno baja y aparece un rizado cuyo periodo depende de la distancia entre el golpe y el conector.',
      comoVerlo: 'S11 (Reflection Port 1) en Magnitude, calibrado Full 2-Port: la pérdida de retorno baja hacia 15 dB en alta frecuencia y riza (el golpe interfiere con los dos conectores, a 0.7 y a 1.3 m). S22 tiene la misma magnitud (el latiguillo es recíproco y casi sin pérdidas) y en S21 el efecto es mucho menor. Para localizarlo, pasa a Distance to Fault con el latiguillo en el puerto 1 y una carga de 50 Ω al final: Select Cable Model › SCF12-50J y Cable Length 3 m; el pico sale a 0.7 m.',
      sugerencia: { modo: 'NA', freqGhz: 1.8, spanMhz: 3400, refDbm: 0, rangoDb: 50, na: { resultado: 'S11', formato: 'Magnitude', calMetodo: 'Full 2-Port' } },
      crear: () => ({
        emisores: [],
        // El mismo latiguillo visto en Distance to Fault, con la carga de 50 Ω en el extremo
        cable: { modelo: 'SCF12-50J', longitudM: 2, reflexiones: [{ nombre: 'Aplastamiento', distM: 0.7, rlDb: 16 }, { nombre: 'Conector del extremo', distM: 2, rlDb: 28 }] },
        dut: dutLatiguillo('Latiguillo 1/2" aplastado', { falloDistM: 0.7, falloPf: 0.5 })
      })
    }
  ];

  function entradaCatalogo(id) {
    return CATALOGO.find((c) => c.id === id) || null;
  }

  function construir(entrada) {
    const def = entrada.crear();
    return Object.assign({ nombre: entrada.nombre, categoria: entrada.categoria }, def);
  }

  function registrarCatalogo() {
    CATALOGO.forEach((c) => S().registrarEscenario(c.id, construir(c)));
  }

  function restaurar(id) {
    const c = entradaCatalogo(id);
    if (!c) return;
    S().registrarEscenario(id, construir(c));
  }

  function seleccionar(id) {
    if (!S().seleccionarEscenario(id)) return false;
    refrescarAnalizador();
    return true;
  }

  function refrescarAnalizador() {
    if (global.FSH4Grafica) {
      global.FSH4Grafica.reiniciarTrazas();
      global.FSH4Grafica.renderizar();
    }
    if (global.FSH4Menus) global.FSH4Menus.refrescar();
  }

  function cambio() {
    S().notificarCambio();
    refrescarAnalizador();
  }

  // Configura el analizador como indica la sugerencia del escenario
  function aplicarSugerencia(sug) {
    const E = global.FSH4Estado;
    const Mo = global.FSH4Modos;
    const Me = global.FSH4Menus;
    if (!E || !Mo || !Me || !sug) return 'Analizador no disponible';
    if (E.obtener().encendido === false) return 'Enciende el analizador (tecla POWER)';
    // El itinerario de aprendizaje no cuenta un escenario configurado por el simulador
    if (global.dispatchEvent) global.dispatchEvent(new Event('fsh4-sugerencia-aplicada'));
    const modo = sug.modo || 'SPECTRUM';
    // Se quita el kit de calibracion: el DUT o el cable del escenario vuelve al puerto
    if (S().conexionCal().estandar) S().fijarConexionCal({ estandar: '' });
    if (modo === 'DIGMOD') Mo.activar('DIGMOD', { estandar: sug.estandar || '3GPP WCDMA BTS', resultado: 'Result Summary' });
    else if (modo === 'DTF') Mo.activar('DTF', Object.assign({ submodo: 'DTF', formato: 'Magnitude' }, sug.dtf || {}));
    else if (modo === 'NA') Mo.activar('NA', Object.assign({ medida: 'Vector', resultado: 'S11', formato: 'Smith Chart' }, configNa(sug)));
    else Mo.activar(modo);
    const cambios = { frecuenciaCentroGhz: sug.freqGhz, spanMhz: sug.spanMhz, vistaFrecuencia: 'center', freqOffsetMhz: 0, estadoBarridoTexto: '' };
    if (sug.rbw) Object.assign(cambios, { rbw: sug.rbw, rbwAuto: false });
    if (typeof sug.refDbm === 'number') Object.assign(cambios, { referenciaDbm: sug.refDbm, refPosicion: 10, rangoVerticalDb: sug.rangoDb || (modo === 'DTF' ? 50 : 100) });
    cambios.preamp = !!sug.preamp;
    // Ref Offset: atenuacion o acoplador entre el equipo y el analizador (0 dB si no se indica)
    cambios.refOffsetDb = typeof sug.refOffsetDb === 'number' ? sug.refOffsetDb : 0;
    if (modo === 'SPECTRUM') Object.assign(cambios, { modoOperacion: 'Spectrum', estandarActivo: '', modoTraza: 'Clear/Write', mostrarLimitesCanal: false, spanCero: false });
    // Escala de colores del espectrograma (Spectrogram Settings, manual 5.1.11.3): la misma que la
    // de la traza para que los colores aprovechen el rango de las señales del escenario
    if (modo === 'IA') Object.assign(cambios, { traceMath: 'Off' }, escalaSpgm(sug));
    E.actualizar(cambios);
    // Calibracion del puerto 1 con el span ya puesto (salvo en el escenario de los patrones)
    if (modo === 'NA') {
      const na = Mo.ajustes().NA.cfg;
      const r = global.FSH4Util.rangoFisicoHz(E.obtener());
      if (!sug.na || sug.na.calibrar !== false) Object.assign(na, { calibrado: true, calMetodo: metodoCalNa(sug), calInicioHz: r.inicio, calFinHz: r.fin });
      else Object.assign(na, { calibrado: false, calMetodo: '' });
    }
    if (modo === 'SPECTRUM' && sug.medida && global.FSH4Medidas) {
      // Medida de MEAS > Meas Mode; despues se vuelven a aplicar el centro y el Ref Level
      global.FSH4Medidas.activar(sug.medida);
      const tras = { frecuenciaCentroGhz: sug.freqGhz };
      if (typeof sug.refDbm === 'number') Object.assign(tras, { referenciaDbm: sug.refDbm });
      if (sug.medida !== 'Spurious Emission') E.actualizar(tras);
      else if (typeof sug.refDbm === 'number') E.actualizar({ referenciaDbm: sug.refDbm });
    } else if (modo === 'SPECTRUM') Me.aplicarMenu('SPECTRUM');
    else Me.aplicarMenu(Me.menuRaiz(E.obtener()));
    // Con la salida del generador cortada no se vería nada: se enciende (el estado del
    // generador se guarda en cada dispositivo y podía haberse quedado en RF OFF)
    const rfEncendida = !S().salidaRf() && S().escenario().emisores.length > 0;
    if (rfEncendida) S().fijarSalidaRf(true);
    refrescarAnalizador();
    if (rfEncendida) pintar();   // la tecla RF ON/OFF del panel
    const avisos = avisosEscenario();
    return `Analizador configurado${rfEncendida ? ' y salida RF encendida' : ''}.${avisos.length ? ` Atención: ${avisos.join('; ')}.` : ''}`;
  }

  // Diferencias con el escenario del catálogo que cambian lo que se ve en pantalla. Se guardan
  // entre sesiones en cada dispositivo, así que la misma sugerencia puede dar otra traza.
  function avisosEscenario() {
    const avisos = [];
    const esc = S().escenario();
    const entrada = entradaCatalogo(S().idEscenario());
    const apagadas = esc.emisores.filter((em) => em.apagado && !em.pim).map((em) => `«${em.nombre}»`);
    if (apagadas.length) avisos.push(`${apagadas.length === 1 ? 'la señal' : 'las señales'} ${apagadas.join(', ')} ${apagadas.length === 1 ? 'está apagada' : 'están apagadas'}`);
    if (entrada && !entrada.importado && S().idEscenario() !== ID_LIBRE
      && JSON.stringify(definicion(esc)) !== JSON.stringify(definicion(construir(entrada)))) {
      avisos.push('el escenario tiene cambios respecto al original (pulsa «Restaurar escenario» para verlo como es)');
    }
    const cad = S().cadenaRx();
    if (cad.yagi) avisos.push('la recepción es por la antena Yagi (Antena / BPF)');
    if (!cad.bypass) avisos.push('el filtro BPF-1 está activado (Antena / BPF)');
    return avisos;
  }

  // ===================================================================================
  // Ficheros de escenario (JSON) y estado guardado entre sesiones
  // ===================================================================================
  const FORMATO_ESCENARIO = 'fsh4-escenario';
  const TIPOS_EMISOR = ['cw', 'banda', 'ruido'];
  const copia = (o) => JSON.parse(JSON.stringify(o));
  const definicion = (esc) => ({ emisores: esc.emisores, cable: esc.cable || null, dut: esc.dut || null });

  // Ajustes del analizador de redes que pide un escenario: los de la carta de Smith por defecto
  // Calibracion que pide el escenario: Full 1-Port (carta de Smith) o Full 2-Port (latiguillos)
  function metodoCalNa(sug) { return (sug.na && sug.na.calMetodo) || 'Full 1-Port Port 1'; }
  function configNa(sug) {
    const na = Object.assign({}, sug.na || {});
    delete na.calibrar;
    delete na.calMetodo;
    return Object.assign({ zRefOhm: 50, zoomOn: false, offsetP1M: 0, offsetP2M: 0 }, na);
  }

  // Escenario actual (con los cambios hechos en el panel) listo para guardar en un fichero
  function exportarEscenario() {
    const id = S().idEscenario();
    const c = entradaCatalogo(id) || {};
    return copia({
      formato: FORMATO_ESCENARIO,
      version: 1,
      nombre: c.nombre || S().escenario().nombre || id,
      descripcion: c.descripcion || '',
      comoVerlo: c.comoVerlo || '',
      sugerencia: c.sugerencia || null,
      escenario: definicion(S().escenario())
    });
  }

  // Limites de un escenario importado: lo que el simulador puede dibujar con sentido
  const MAX_EMISORES = 200;
  const MAX_REFLEXIONES = 50;
  const esNumero = (v) => typeof v === 'number' && Number.isFinite(v);
  const enRango = (v, min, max) => esNumero(v) && v >= min && v <= max;

  // Devuelve un texto con el problema, o '' si el fichero es valido
  function validarEscenario(d) {
    if (!d || typeof d !== 'object') return 'el fichero no contiene un objeto JSON';
    if (d.formato !== FORMATO_ESCENARIO) return `no es un escenario del simulador (formato "${d.formato || '?'}")`;
    if (typeof d.nombre !== 'string' || !d.nombre.trim()) return 'falta el nombre del escenario';
    const esc = d.escenario;
    if (!esc || !Array.isArray(esc.emisores)) return 'falta la lista de señales (escenario.emisores)';
    if (esc.emisores.length > MAX_EMISORES) return `demasiadas señales (${esc.emisores.length}; máximo ${MAX_EMISORES})`;
    for (let i = 0; i < esc.emisores.length; i += 1) {
      const em = esc.emisores[i];
      const n = `señal ${i + 1}`;
      if (!em || typeof em !== 'object') return `${n}: no es un objeto`;
      if (typeof em.nombre !== 'string') return `${n}: falta el nombre`;
      if (TIPOS_EMISOR.indexOf(em.tipo) < 0) return `${n} (${em.nombre}): tipo "${em.tipo}" no válido (cw, banda o ruido)`;
      if (!(esNumero(em.fcHz) && em.fcHz > 0 && em.fcHz <= 8e9)) return `${n} (${em.nombre}): frecuencia fcHz no válida (número de 1 Hz a 8 GHz)`;
      if (!enRango(em.potenciaDbm, -200, 40)) return `${n} (${em.nombre}): potencia no válida (número de -200 a +40 dBm)`;
      if (em.tipo !== 'cw' && !(esNumero(em.anchoHz) && em.anchoHz > 0 && em.anchoHz <= 8e9)) return `${n} (${em.nombre}): falta el ancho de banda (anchoHz, número de hasta 8 GHz)`;
      if (em.aclrDbc !== undefined && !enRango(em.aclrDbc, -150, 0)) return `${n} (${em.nombre}): aclrDbc no válido (número de -150 a 0 dBc)`;
      if (em.bordeHz !== undefined && !(esNumero(em.bordeHz) && em.bordeHz >= 0)) return `${n} (${em.nombre}): bordeHz no válido`;
    }
    if (esc.cable) {
      if (typeof esc.cable !== 'object' || !S().modelosCable[esc.cable.modelo]) return `modelo de cable desconocido: ${esc.cable && esc.cable.modelo}`;
      if (!(esNumero(esc.cable.longitudM) && esc.cable.longitudM > 0) || !Array.isArray(esc.cable.reflexiones)) return 'datos del cable incompletos';
      if (esc.cable.reflexiones.length > MAX_REFLEXIONES) return `demasiadas reflexiones en el cable (máximo ${MAX_REFLEXIONES})`;
      for (let i = 0; i < esc.cable.reflexiones.length; i += 1) {
        const r = esc.cable.reflexiones[i];
        if (!r || !enRango(r.distM, 0, 1500) || !(esNumero(r.rlDb) && r.rlDb > 0 && r.rlDb < 80)) return `reflexión ${i + 1} del cable no válida (distM 0-1500 m, rlDb 0-80 dB)`;
      }
    }
    const dut = esc.dut;
    if (dut && dut.tipo === 'carga') {
      const c = dut.carga;
      if (!c || !S().MODELOS_CARGA[c.modelo]) return `modelo de carga desconocido: ${c && c.modelo}`;
      const malos = ['rOhm', 'lNh', 'cPf', 'f0Mhz', 'q'].filter((k) => c[k] !== undefined && !enRango(c[k], 0, 1e7));
      if (malos.length) return `valores de la carga no válidos: ${malos.join(', ')}`;
      if (dut.linea && !(enRango(dut.linea.longitudM, 0, 1000) && enRango(dut.linea.z0Ohm, 1, 1000) && enRango(dut.linea.vf, 0.1, 1))) return 'línea del DUT no válida (longitudM 0-1000 m, z0Ohm 1-1000 Ω, vf 0.1-1)';
      if (dut.red && !(enRango(dut.red.lsNh, 0, 1e5) && enRango(dut.red.cpPf, 0, 1e5))) return 'red de adaptación del DUT no válida';
    }
    if (dut && dut.tipo === 'latiguillo') {
      const l = dut.latiguillo;
      if (!l || !(enRango(l.longitudM, 0.01, 1000) && enRango(l.z0Ohm, 1, 1000) && enRango(l.vf, 0.1, 1) && enRango(l.perdidaDbM, 0, 100))) return 'latiguillo no válido (longitudM 0.01-1000 m, z0Ohm 1-1000 Ω, vf 0.1-1, perdidaDbM 0-100)';
      if (!['conectorPf', 'falloDistM', 'falloPf'].every((k) => l[k] === undefined || enRango(l[k], 0, 1000))) return 'conectores o fallo del latiguillo no válidos';
    }
    const sug = d.sugerencia;
    if (sug && !(NOMBRE_MODO[sug.modo] && esNumero(sug.freqGhz) && sug.freqGhz > 0 && esNumero(sug.spanMhz) && sug.spanMhz > 0)) return 'sugerencia de configuración no válida';
    return '';
  }

  // Id del escenario importado: sale del nombre; si otro escenario importado con otro nombre
  // ya tiene ese id ("Mi prueba" y "mi-prueba!"), se le añade -2, -3...
  function idImportado(nombre) {
    const base = String(nombre).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'escenario';
    return `importado-${base}`;
  }

  function idLibre(nombre) {
    const base = idImportado(nombre);
    const ocupado = (id) => CATALOGO.some((c) => c.id === id && !(c.importado && c.original && c.original.nombre === nombre));
    let id = base;
    for (let k = 2; ocupado(id); k += 1) id = `${base}-${k}`;
    return id;
  }

  // Añade (o sustituye) un escenario importado en el catalogo, sin seleccionarlo
  function registrarImportado(d) {
    const id = idLibre(d.nombre);
    const def = copia(d.escenario);
    if (!def.dut) def.dut = dutFiltro();
    const enCatalogo = CATALOGO.some((c) => c.id !== id && c.nombre === d.nombre);
    const entrada = {
      id, categoria: 'Importado', importado: true,
      nombre: enCatalogo ? `${d.nombre} (importado)` : d.nombre,
      descripcion: d.descripcion || 'Escenario importado de un fichero.',
      comoVerlo: d.comoVerlo || 'Sin indicaciones: configura el analizador libremente.',
      sugerencia: d.sugerencia || null,
      original: copia(d),
      crear: () => copia(def)
    };
    const i = CATALOGO.findIndex((c) => c.id === id);
    if (i >= 0) CATALOGO[i] = entrada; else CATALOGO.push(entrada);
    S().registrarEscenario(id, construir(entrada));
    return id;
  }

  // Importa un escenario desde un objeto o desde el texto del fichero
  function importarEscenario(datos) {
    let d = datos;
    if (typeof datos === 'string') {
      try { d = JSON.parse(datos); } catch (err) { return { ok: false, mensaje: 'El fichero no es JSON válido' }; }
    }
    const error = validarEscenario(d);
    if (error) return { ok: false, mensaje: `No se puede importar: ${error}` };
    const id = registrarImportado(d);
    seleccionar(id);
    return { ok: true, id, mensaje: `Escenario importado: ${entradaCatalogo(id).nombre}` };
  }

  // Importa y deja el resultado a la vista en la pestaña Escenario
  function importarYAvisar(datos) {
    const r = importarEscenario(datos);
    mensajePanel = r.mensaje;
    pestanaActiva = 'escenario';
    return r;
  }

  function quitarImportado(id) {
    const i = CATALOGO.findIndex((c) => c.id === id && c.importado);
    if (i < 0) return false;
    CATALOGO.splice(i, 1);
    if (S().idEscenario() === id) seleccionar(CATALOGO[0].id);
    return true;
  }

  // Estado del generador para guardarlo entre sesiones: escenario elegido, escenarios
  // importados y solo los escenarios del catalogo que se han modificado en el panel.
  function exportarEstado() {
    const todos = S().escenarios();
    const modificados = {};
    CATALOGO.forEach((c) => {
      const actual = todos[c.id];
      if (!actual) return;
      const def = JSON.stringify(definicion(actual));
      if (def !== JSON.stringify(definicion(construir(c)))) modificados[c.id] = JSON.parse(def);
    });
    return {
      id: S().idEscenario(),
      objetivoLibre,
      importados: CATALOGO.filter((c) => c.importado).map((c) => c.original),
      modificados,
      salidaRf: S().salidaRf(),
      cadenaRx: cadenaGuardable(),
      transductorYagi: global.FSH4Transductores ? global.FSH4Transductores.obtener(NOMBRE_TRANSDUCTOR_YAGI) : null
    };
  }

  function importarEstado(g) {
    if (!g || typeof g !== 'object') return;
    (Array.isArray(g.importados) ? g.importados : []).forEach((d) => { if (!validarEscenario(d)) registrarImportado(d); });
    Object.keys(g.modificados || {}).forEach((id) => {
      const c = entradaCatalogo(id);
      const def = g.modificados[id];
      if (c && def && Array.isArray(def.emisores)) {
        S().registrarEscenario(id, Object.assign({ nombre: c.nombre, categoria: c.categoria }, construir(c), copia(def)));
      }
    });
    if (Number.isInteger(g.objetivoLibre)) objetivoLibre = g.objetivoLibre;
    if (typeof g.salidaRf === 'boolean') S().fijarSalidaRf(g.salidaRf);
    if (g.cadenaRx && typeof g.cadenaRx === 'object') S().fijarCadenaRx(g.cadenaRx);
    if (g.transductorYagi && global.FSH4Transductores) global.FSH4Transductores.registrar(NOMBRE_TRANSDUCTOR_YAGI, g.transductorYagi);
    if (g.id && entradaCatalogo(g.id)) S().seleccionarEscenario(g.id);
    refrescarAnalizador();
    pintar();
  }

  // Ajustes de la cadena de recepcion que se guardan (sin los valores calculados)
  function cadenaGuardable() {
    const c = S().cadenaRx();
    const out = {};
    ['yagi', 'gananciaDbi', 'apuntamientoDeg', 'fbDb', 'sllDb', 'bypass', 'f0Hz', 'anchoHz', 'tipo', 'orden', 'rizadoDb', 'comoDut'].forEach((k) => { out[k] = c[k]; });
    return out;
  }

  function descargarEscenario() {
    const d = exportarEscenario();
    const nombre = `fsh4-escenario-${idImportado(d.nombre).replace(/^importado-/, '')}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    const a = el('a', { href: url, download: nombre });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `Guardado en ${nombre}`;
  }

  function elegirFicheroEscenario() {
    const input = el('input', { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const lector = new FileReader();
      lector.onload = () => { importarYAvisar(String(lector.result)); pintar(); };
      lector.readAsText(f);
    });
    input.click();
  }

  // ===================================================================================
  // Guia paso a paso: los mismos ajustes de la sugerencia, pero para hacerlos uno mismo
  // con las teclas del analizador. Cada paso sabe comprobar si ya esta hecho.
  // ===================================================================================
  const NOMBRE_MODO = { SPECTRUM: 'Spectrum', IA: 'Interference Analyzer', DTF: 'Distance to Fault', DIGMOD: 'DigMod Analyzer', NA: 'Network Analyzer' };
  const TECLAS_MODO = {
    SPECTRUM: 'MODE › Spectrum',
    IA: 'MODE › Receiver / Interf. › Interference Analyzer',
    DTF: 'MODE › Distance to Fault',
    DIGMOD: 'MODE › DigMod Analyzer › elige el estándar',
    NA: 'MODE › Network Analyzer'
  };
  const RBW_HZ = [['1 kHz', 1e3], ['3 kHz', 3e3], ['10 kHz', 10e3], ['30 kHz', 30e3], ['100 kHz', 100e3], ['300 kHz', 300e3], ['1 MHz', 1e6]];
  const numero = (v) => String(Number(Number(v).toFixed(4)));
  const casi = (a, b, tol) => Math.abs(Number(a) - b) <= tol;

  function frecuenciaParaTeclear(ghz) {
    return ghz >= 1 ? { n: numero(ghz), u: 'GHz' } : { n: numero(ghz * 1e3), u: 'MHz' };
  }
  function spanParaTeclear(mhz) {
    if (mhz >= 1000) return { n: numero(mhz / 1e3), u: 'GHz' };
    if (mhz >= 1) return { n: numero(mhz), u: 'MHz' };
    return { n: numero(mhz * 1e3), u: 'kHz' };
  }

  // Escala de colores del espectrograma para un escenario: la de la traza sugerida
  function escalaSpgm(sug) {
    return typeof sug.refDbm === 'number' ? { spgmRefDbm: sug.refDbm, spgmRangoDb: sug.rangoDb || 100 } : {};
  }

  function pasosGuia(sug) {
    if (!sug) return [];
    const dtf = () => global.FSH4Modos.ajustes().DTF.cfg;
    const enModo = (e) => e.modo === sug.modo;
    const pasos = [{
      que: `Modo ${NOMBRE_MODO[sug.modo] || sug.modo}`,
      como: TECLAS_MODO[sug.modo] || 'MODE',
      hecho: enModo
    }];
    if (sug.modo === 'DTF' && sug.dtf) {
      if (sug.dtf.cable) {
        pasos.push({
          que: `Modelo de cable ${sug.dtf.cable}`,
          como: `MEAS › Cable Config › Select Cable Model... › ${sug.dtf.cable}`,
          hecho: (e) => enModo(e) && dtf().cable === sug.dtf.cable
        });
      }
      if (sug.dtf.longitudM) {
        pasos.push({
          que: `Longitud del cable ${sug.dtf.longitudM} m`,
          como: `MEAS › Cable Length › teclea ${sug.dtf.longitudM} › ENTER`,
          hecho: (e) => enModo(e) && casi(dtf().longitudM, sug.dtf.longitudM, 0.05)
        });
      }
    }
    // Analizador de redes: reflexion vectorial en la carta de Smith (manual 9.5.1.1)
    const na = () => global.FSH4Modos.ajustes().NA.cfg;
    if (sug.modo === 'NA') {
      pasos.push({ que: 'Medida vectorial', como: 'MEAS › Meas Mode › Vector', hecho: (e) => enModo(e) && na().medida === 'Vector' });
      const res = (sug.na && sug.na.resultado) || 'S11';
      const fmt = (sug.na && sug.na.formato) || 'Smith Chart';
      const RES = { S11: ['Reflexión en el puerto 1 (S11)', 'Reflection Port 1'], S21: ['Transmisión del puerto 1 al 2 (S21)', 'Transmission Fwd'], S22: ['Reflexión en el puerto 2 (S22)', 'Reflection Port 2'], S12: ['Transmisión del puerto 2 al 1 (S12)', 'Transmission Rev'] };
      pasos.push({ que: RES[res][0], como: `MEAS › Result Display › ${RES[res][1]}`, hecho: (e) => enModo(e) && na().resultado === res });
      pasos.push({ que: fmt === 'Smith Chart' ? 'Formato carta de Smith' : `Formato ${fmt}`, como: `MEAS › Format › ${fmt}`, hecho: (e) => enModo(e) && na().formato === fmt });
    }
    // Una medida de MEAS > Meas Mode ajusta ella misma span, RBW, detector... (manual 5.1)
    if (sug.medida) {
      pasos.push({
        que: `Medida ${sug.medida}`,
        como: `MEAS › Meas Mode › ${sug.medida}`,
        hecho: (e) => enModo(e) && e.modoOperacion === sug.medida
      });
    }
    const f = frecuenciaParaTeclear(sug.freqGhz);
    if (sug.medida !== 'Spurious Emission') {
      pasos.push({
        que: `Frecuencia central ${f.n} ${f.u}`,
        como: `FREQ › teclea ${f.n} › tecla ${f.u}`,
        hecho: (e) => enModo(e) && casi(e.frecuenciaCentroGhz, sug.freqGhz, 1e-6)
      });
    }
    const s = spanParaTeclear(sug.spanMhz);
    if (!sug.medida) {
      pasos.push({
        que: `Span ${s.n} ${s.u}`,
        como: `SPAN › teclea ${s.n} › tecla ${s.u}`,
        hecho: (e) => enModo(e) && casi(e.spanMhz, sug.spanMhz, 1e-6)
      });
    }
    if (typeof sug.refOffsetDb === 'number' && sug.refOffsetDb !== 0) {
      pasos.push({
        que: `Ref Offset ${sug.refOffsetDb} dB (acoplador)`,
        como: `AMPT › Ref Offset › teclea ${sug.refOffsetDb} › ENTER`,
        hecho: (e) => enModo(e) && casi(Number(e.refOffsetDb) || 0, sug.refOffsetDb, 0.05)
      });
    }
    if (sug.rbw && !sug.medida) {
      pasos.push({
        que: `RBW ${sug.rbw}`,
        como: `BW › RBW › ${sug.rbw}`,
        hecho: (e) => enModo(e) && e.rbw === sug.rbw
      });
    }
    if (typeof sug.refDbm === 'number') {
      const r = sug.refDbm;
      const uRef = sug.modo === 'NA' || sug.modo === 'DTF' ? 'dB' : 'dBm';
      pasos.push({
        que: `Nivel de referencia ${r} ${uRef}`,
        como: r < 0 ? `AMPT › teclea ${-r} › tecla GHz/−dBm (negativo)` : `AMPT › teclea ${r} › tecla MHz/dBm`,
        hecho: (e) => enModo(e) && casi(e.referenciaDbm, r, 0.05)
      });
    }
    if (sug.rangoDb) {
      pasos.push({
        que: `Rango vertical ${sug.rangoDb} dB`,
        como: `AMPT › Range › ${sug.rangoDb} dB`,
        hecho: (e) => enModo(e) && Number(e.rangoVerticalDb) === sug.rangoDb
      });
    }
    if (sug.modo === 'IA' && typeof sug.refDbm === 'number') {
      const sp = escalaSpgm(sug);
      pasos.push({
        que: `Colores del espectrograma: referencia ${sp.spgmRefDbm} dBm y rango ${sp.spgmRangoDb} dB`,
        como: `MEAS › Spgm Settings › Spectrogram Reference Level (${sp.spgmRefDbm < 0 ? `teclea ${-sp.spgmRefDbm} › tecla GHz/−dBm` : `teclea ${sp.spgmRefDbm} › tecla MHz/dBm`}) y Spectrogram Level Range (teclea ${sp.spgmRangoDb} › ENTER)`,
        hecho: (e) => enModo(e) && casi(e.spgmRefDbm, sp.spgmRefDbm, 0.05) && casi(e.spgmRangoDb, sp.spgmRangoDb, 0.5)
      });
    }
    if (sug.preamp) {
      pasos.push({
        que: 'Preamplificador encendido',
        como: 'AMPT › RF Att / Amp / Imp › Preamp On',
        hecho: (e) => enModo(e) && !!e.preamp
      });
    }
    if (sug.modo === 'NA' && !(sug.na && sug.na.calibrar === false)) {
      const metodo = metodoCalNa(sug);
      const dosPuertos = metodo === 'Full 2-Port';
      pasos.push({
        que: dosPuertos ? 'Calibración Full 2-Port (con el span ya puesto)' : 'Calibración del puerto 1 (con el span ya puesto)',
        como: `MEAS › Calibration › ${metodo} › Continue`,
        nota: dosPuertos
          ? 'Rosca en el generador (pestaña Kit Cal) el Open, el Short y el Load en el puerto 1 y en el 2, y al final el Through, pulsando Continue en cada paso.'
          : 'Rosca en el generador (pestaña Kit Cal) el Open, el Short y el Load que pida el FSH4 y pulsa Continue en cada paso.',
        hecho: (e) => enModo(e) && !!na().calibrado && (!dosPuertos || na().calMetodo === 'Full 2-Port')
      });
      pasos.push({
        que: dosPuertos ? 'Latiguillo conectado entre el puerto 1 y el 2' : 'DUT conectado de nuevo en el puerto 1',
        como: 'Generador › Kit Cal › DUT / cable del escenario',
        hecho: (e) => enModo(e) && !!na().calibrado && !S().conexionCal().estandar
      });
    }
    if (sug.modo === 'DTF' && sug.dtf && sug.dtf.calibrado) {
      pasos.push({
        que: 'Calibración del puerto (con el span ya puesto)',
        como: 'MEAS › Calibrate › Calibrate (Open, Short, Load) › Continue',
        nota: 'Rosca en el generador (pestaña Kit Cal) el Open, el Short y el Load que pida el FSH4 y pulsa Continue en cada paso.',
        hecho: (e) => enModo(e) && !!dtf().calibrado
      });
      pasos.push({
        que: 'Cable conectado de nuevo en el puerto 1',
        como: 'Generador › Kit Cal › DUT / cable del escenario',
        hecho: (e) => enModo(e) && !!dtf().calibrado && !S().conexionCal().estandar
      });
    }
    return pasos;
  }

  // Evalua la guia contra el estado actual del analizador
  function evaluarGuia(sug) {
    const e = global.FSH4Estado ? global.FSH4Estado.obtener() : null;
    return pasosGuia(sug).map((p) => {
      let hecho = false;
      try { hecho = !!(e && p.hecho(e)); } catch (err) { hecho = false; }
      return { que: p.que, como: p.como, nota: p.nota || '', hecho };
    });
  }

  // Laboratorio libre: ajustes razonables para ver una señal concreta en Spectrum
  function sugerenciaParaSenal(em) {
    if (!em) return null;
    const anchoMhz = (em.anchoHz || 0) / MHZ + (em.deriva ? 2 * em.deriva.amplitudHz / MHZ : 0);
    const spans = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
    const spanMhz = spans.find((v) => v >= anchoMhz * 2.5) || 1000;
    let rbw = RBW_HZ[0][0];
    RBW_HZ.forEach(([t, hz]) => { if (hz <= spanMhz * MHZ / 200) rbw = t; });
    const p = Number(em.potenciaDbm) || 0;
    return {
      modo: 'SPECTRUM',
      freqGhz: Number((em.fcHz / 1e9).toFixed(7)),
      spanMhz,
      rbw,
      refDbm: Math.max(-80, Math.min(20, Math.ceil((p + 5) / 10) * 10)),
      preamp: p < -70
    };
  }

  // ===================================================================================
  // Panel
  // ===================================================================================
  const TIPOS_NUEVA = {
    'cw': { etiqueta: 'Portadora CW (tono)', bw: false },
    'lte10': { etiqueta: 'Portadora LTE 10 MHz', bw: false },
    'lte20': { etiqueta: 'Portadora LTE 20 MHz', bw: false },
    'wcdma': { etiqueta: 'Portadora UMTS (WCDMA)', bw: false },
    'gsm': { etiqueta: 'Portadora GSM', bw: false },
    'nbiot': { etiqueta: 'Portadora NB-IoT', bw: false },
    'dvbt': { etiqueta: 'Múltiplex TDT (DVB-T)', bw: false },
    'ruido': { etiqueta: 'Ruido de banda ancha', bw: true }
  };

  let panel = null;
  let contador = 1;

  function el(tag, attrs, hijos) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (hijos || []).forEach((h) => { if (h) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }

  const fmtMhz = global.FSH4Util.frecuenciaEnMhz;

  // El panel tiene la altura del analizador y se alinea con el: se recalcula al abrirlo
  // y al cambiar el tamaño de la ventana (la carcasa se escala para caber en ella). Se usa la
  // medida final de la carcasa (FSH4Carcasa): se anima al abrir y cerrar los paneles.
  function ajustarAlAnalizador() {
    if (!panel) return;
    // Zona del panel según la pantalla: junto a la carcasa, hoja inferior (móvil) o todo el alto
    const C = global.FSH4Carcasa;
    if (C && C.zonaPanel) {
      const z = C.zonaPanel();
      panel.style.top = `${z.top}px`;
      panel.style.height = `${z.height}px`;
      return;
    }
    const carcasa = document.getElementById('rs-fsh4-chassis');
    const r = carcasa && carcasa.getBoundingClientRect();
    if (!r || r.height < 100) return;
    panel.style.top = `${Math.max(0, r.top)}px`;
    panel.style.height = `${Math.min(window.innerHeight, r.height)}px`;
  }

  function construirPanel() {
    if (panel || !global.document || !document.body) return;
    panel = el('aside', { class: 'gen-panel', id: 'gen-panel', 'aria-label': 'Generador de escenarios RF' });
    const pestana = el('button', {
      class: 'gen-tab', type: 'button', title: 'Generador de escenarios RF', text: 'GENERADOR RF',
      onclick: () => { ajustarAlAnalizador(); panel.classList.toggle('abierto'); }
    });
    const cuerpo = el('div', { class: 'gen-body' });
    // Las pestañas solo se desplazan en vertical: si al arrastrar la barra se selecciona texto,
    // el navegador podria correr el contenido de lado y dejarlo descolocado
    cuerpo.addEventListener('scroll', (ev) => {
      const t = ev.target;
      if (t.classList && t.classList.contains('gen-pagina') && t.scrollLeft) t.scrollLeft = 0;
    }, true);
    panel.appendChild(pestana);
    panel.appendChild(cuerpo);
    // Tornillos del frontal en las cuatro esquinas
    ['si', 'sd', 'ii', 'id'].forEach((pos) => panel.appendChild(el('span', { class: `gen-tornillo ${pos}`, 'aria-hidden': 'true' })));
    document.body.appendChild(panel);
    pintar();
    ajustarAlAnalizador();
    // Despues del ajuste de escala de la carcasa (registrado antes en la pagina)
    global.addEventListener('resize', ajustarAlAnalizador);
    global.addEventListener('load', ajustarAlAnalizador);
    global.addEventListener('fsh4-carcasa', ajustarAlAnalizador);
    global.setInterval(vigilarGuia, 400);
  }

  // Pestaña visible del panel: 'escenario' | 'senales' | 'cable'
  let pestanaActiva = 'escenario';
  let guiaAbierta = false;     // guia paso a paso a la vista
  let objetivoLibre = 0;       // indice de la señal a ver en el laboratorio libre
  let mensajePanel = '';       // aviso para la proxima vez que se pinte el panel (importar, exportar)

  function pintar() {
    if (!panel) return;
    const cuerpo = panel.querySelector('.gen-body');
    // Al volver a pintar se conserva el scroll de la pestaña abierta (si no, salta arriba)
    const paginaPrevia = cuerpo.querySelector('.gen-pagina.activa');
    const scrollPrevio = paginaPrevia ? { clave: paginaPrevia.dataset.pagina, top: paginaPrevia.scrollTop } : null;
    const scrollCuerpo = cuerpo.scrollTop;   // en el móvil se desplaza toda la hoja, no la pestaña
    cuerpo.innerHTML = '';
    const id = S().idEscenario();
    const entrada = entradaCatalogo(id);
    const esc = S().escenario();
    if (pestanaActiva === 'cable' && !esc.cable) pestanaActiva = 'escenario';
    const hayCarga = !!(esc.dut && (esc.dut.tipo === 'carga' || esc.dut.tipo === 'latiguillo'));
    if (pestanaActiva === 'dut' && !hayCarga) pestanaActiva = 'escenario';

    // Placa frontal del equipo (siempre visible): modelo, margen de frecuencias y cierre
    cuerpo.appendChild(el('div', { class: 'gen-titulo' }, [
      el('span', { class: 'gen-placa' }, [
        el('b', { class: 'gen-modelo', text: 'SG-8' }),
        el('span', { class: 'gen-modelo-txt', text: 'RF SCENARIO GENERATOR' }),
        el('span', { class: 'gen-modelo-rango', text: '9 kHz … 8 GHz' })
      ]),
      el('button', { class: 'gen-cerrar', type: 'button', title: 'Cerrar', 'aria-label': 'Cerrar el generador', text: '×', onclick: () => panel.classList.remove('abierto') })
    ]));
    // Display del equipo: lectura de frecuencia y nivel de la señal principal
    cuerpo.appendChild(el('div', { class: 'gen-display', 'aria-live': 'polite' }, [
      el('div', { class: 'gen-lectura' }, [el('span', { class: 'gen-lectura-etq', text: 'FREQ' }), el('span', { class: 'gen-lectura-val', 'data-lectura': 'freq' })]),
      el('div', { class: 'gen-lectura' }, [el('span', { class: 'gen-lectura-etq', text: 'LEVEL' }), el('span', { class: 'gen-lectura-val', 'data-lectura': 'nivel' })]),
      el('div', { class: 'gen-lectura-pie', 'data-lectura': 'pie' })
    ]));
    const sel = el('select', { class: 'gen-select', title: 'Escenario', onchange: (ev) => { seleccionar(ev.target.value); pintar(); } });
    const NOMBRES_CATEGORIA = {
      'Práctica libre': 'Práctica libre',
      'Referencia': 'Referencia',
      'Interferencia externa': 'Interferencias externas',
      'Problema del emplazamiento': 'Problemas del emplazamiento',
      'Medidas guiadas': 'Medidas guiadas',
      'Carta de Smith': 'Carta de Smith (analizador de redes)',
      'Latiguillos': 'Latiguillos (analizador de redes)',
      'Importado': 'Importados de fichero'
    };
    Object.keys(NOMBRES_CATEGORIA).forEach((cat) => {
      const grupo = el('optgroup', { label: NOMBRES_CATEGORIA[cat] });
      CATALOGO.filter((c) => c.categoria === cat).forEach((c) => {
        const o = el('option', { value: c.id, text: c.nombre });
        if (c.id === id) o.selected = true;
        grupo.appendChild(o);
      });
      if (grupo.children.length) sel.appendChild(grupo);
    });
    cuerpo.appendChild(sel);

    // Ficheros de escenario y datos guardados del simulador
    const P = global.FSH4Persistencia;
    cuerpo.appendChild(el('div', { class: 'gen-ficheros' }, [
      el('button', {
        class: 'gen-enlace', type: 'button', text: '⭳ Exportar', title: 'Guarda el escenario actual, con tus cambios, en un fichero JSON',
        onclick: () => { mensajePanel = descargarEscenario(); pestanaActiva = 'escenario'; pintar(); }
      }),
      el('button', {
        class: 'gen-enlace', type: 'button', text: '⭱ Importar', title: 'Abre un escenario guardado en un fichero JSON',
        onclick: elegirFicheroEscenario
      }),
      P ? el('button', {
        class: 'gen-enlace peligro', type: 'button', text: '⟲ Borrar lo guardado',
        title: 'El simulador recuerda entre sesiones los ajustes del analizador, los datasets y los escenarios. Esto lo borra todo y vuelve al estado inicial.',
        onclick: () => {
          if (global.confirm('¿Borrar todo lo guardado (ajustes, datasets y escenarios modificados o importados) y volver al estado inicial?')) P.borrar();
        }
      }) : null
    ]));

    // Pestañas: el contenido se reparte para que quepa en la altura del analizador
    const pestanas = [
      ['escenario', 'Escenario'],
      ['senales', `Señales (${esc.emisores.length})`],
      esc.cable ? ['cable', 'Cable'] : null,
      hayCarga ? ['dut', 'DUT'] : null,
      ['recepcion', 'Antena / BPF'],
      ['kit', 'Kit Cal']
    ].filter(Boolean);
    const barra = el('div', { class: 'gen-pestanas', role: 'tablist' });
    const paginas = {};
    pestanas.forEach(([clave, texto]) => {
      const b = el('button', {
        class: `gen-pestana${clave === pestanaActiva ? ' activa' : ''}`, type: 'button', role: 'tab', text: texto,
        onclick: () => { pestanaActiva = clave; pintar(); }
      });
      barra.appendChild(b);
      paginas[clave] = el('div', { class: `gen-pagina${clave === pestanaActiva ? ' activa' : ''}`, role: 'tabpanel', 'data-pagina': clave });
    });
    cuerpo.appendChild(barra);

    // Escenario: descripcion y configuracion del analizador (automatica o guiada)
    const pe = paginas.escenario;
    if (entrada) {
      pe.appendChild(el('p', { class: 'gen-desc', text: entrada.descripcion }));
      pe.appendChild(el('p', { class: 'gen-como' }, [el('b', { text: 'Cómo verlo: ' }), entrada.comoVerlo]));
    }
    if (id === ID_LIBRE) {
      const visibles = esc.emisores.map((em, i) => ({ em, i })).filter((x) => !x.em.pim);
      if (!visibles.length) {
        pe.appendChild(el('p', { class: 'gen-meta', text: 'No hay señales: añade una en la pestaña Señales.' }));
      } else {
        if (!visibles.some((x) => x.i === objetivoLibre)) objetivoLibre = visibles[0].i;
        const selObj = el('select', { class: 'gen-select gen-objetivo', title: 'Señal que quieres ver', onchange: (ev) => { objetivoLibre = Number(ev.target.value); pintar(); } });
        visibles.forEach((x) => {
          const o = el('option', { value: String(x.i), text: `${x.em.nombre} · ${fmtMhz(x.em.fcHz)} · ${x.em.potenciaDbm} dBm` });
          if (x.i === objetivoLibre) o.selected = true;
          selObj.appendChild(o);
        });
        pe.appendChild(el('label', { class: 'gen-campo' }, ['Señal a ver', selObj]));
      }
    }
    const sug = sugerenciaActual();
    const estadoMsg = el('div', { class: `gen-msg${/^No se puede|no es JSON/.test(mensajePanel) ? ' error' : ''}`, text: mensajePanel });
    mensajePanel = '';
    pe.appendChild(el('div', { class: 'gen-botones' }, [
      sug ? el('button', { class: 'gen-btn principal', type: 'button', text: 'Configurar analizador', title: 'El simulador pone el FSH4 en la configuración sugerida', onclick: () => { mensajePanel = aplicarSugerencia(sug); pintar(); } }) : null,
      sug ? el('button', {
        class: `gen-btn gen-btn-guia${guiaAbierta ? ' activa' : ''}`, type: 'button', text: guiaAbierta ? 'Ocultar guía' : 'Configurarlo yo (guía)',
        title: 'Muestra los pasos para configurar tú el FSH4 con sus teclas',
        onclick: () => { guiaAbierta = !guiaAbierta; pintar(); }
      }) : null,
      entrada ? el('button', { class: 'gen-btn', type: 'button', text: id === ID_LIBRE ? 'Empezar de cero' : 'Restaurar escenario', onclick: () => { restaurar(id); refrescarAnalizador(); pintar(); } }) : null,
      entrada && entrada.importado ? el('button', {
        class: 'gen-btn', type: 'button', text: 'Quitar importado', title: 'Quita este escenario de la lista (el fichero no se borra)',
        onclick: () => { quitarImportado(id); mensajePanel = `Quitado: ${entrada.nombre}`; pintar(); }
      }) : null
    ]));
    pe.appendChild(estadoMsg);
    if (sug && guiaAbierta) pe.appendChild(el('ol', { class: 'gen-guia' }));

    // Señales
    const lista = el('div', { class: 'gen-lista' });
    const grupos = {};
    esc.emisores.forEach((em, i) => {
      if (em.grupo) {
        if (!grupos[em.grupo]) { grupos[em.grupo] = []; lista.appendChild(filaGrupo(em.grupo, esc)); }
        grupos[em.grupo].push(i);
        return;
      }
      lista.appendChild(filaSenal(em, i, esc));
    });
    paginas.senales.appendChild(lista);
    paginas.senales.appendChild(formNueva(esc));

    // Cable y antena
    if (esc.cable) paginas.cable.appendChild(seccionCable(esc));
    if (hayCarga) paginas.dut.appendChild(esc.dut.tipo === 'latiguillo' ? seccionLatiguillo(esc.dut) : seccionDut(esc.dut));
    paginas.recepcion.appendChild(seccionRecepcion());
    paginas.kit.appendChild(seccionKit());

    pestanas.forEach(([clave]) => cuerpo.appendChild(paginas[clave]));

    // Esquema de conexion: generador -> [Yagi] -> BPF-1 -> cable -> entrada RF del FSH4
    const cad = S().cadenaRx();
    const cableTxt = esc.cable
      ? `${Number(esc.cable.longitudM)} m · ${(S().modelosCable[esc.cable.modelo] || {}).nombre || esc.cable.modelo}`
      : 'latiguillo 50 Ω';
    const bpfTxt = cad.bypass ? 'BYPASS' : `${fmtMhzCorto(cad.f0Hz)} / ${fmtMhzCorto(cad.anchoHz)}`;
    const partes = ['SG-8 RF OUT', cad.yagi ? `Yagi ${cad.gananciaDbi} dBi apuntando a ${fmtGrados(cad.apuntamientoDeg)}` : null, `BPF-1 ${bpfTxt}`, cableTxt, 'FSH4 RF IN'].filter(Boolean);
    cuerpo.appendChild(el('div', { class: 'gen-esquema', 'aria-label': `Conexión: ${partes.join(', ')}` }, [
      el('span', { class: 'gen-bloque' }, [el('b', { text: 'SG-8' }), el('small', { text: 'RF OUT' })]),
      cad.yagi ? el('span', { class: 'gen-bloque gen-bloque-yagi', title: 'Antena Yagi de recepción' }, [el('b', { text: 'YAGI' }), el('small', { 'data-lectura': 'yagi', text: `${cad.gananciaDbi} dBi · ${fmtGrados(cad.apuntamientoDeg)}` })]) : null,
      el('span', { class: `gen-bloque gen-bloque-bpf${cad.bypass ? ' bypass' : ''}`, title: 'Filtro paso banda sintonizable' }, [el('b', { text: 'BPF-1' }), el('small', { 'data-lectura': 'bpf', text: bpfTxt })]),
      el('span', { class: 'gen-cable' }, [el('i'), el('small', { text: cableTxt })]),
      el('span', { class: 'gen-bloque gen-bloque-fsh4' }, [el('b', { text: 'FSH4' }), el('small', { 'data-lectura': 'fsh4', text: 'RF IN 50 Ω' })])
    ]));

    // Pie del equipo: LED de RF ON, tecla del filtro y conector de salida N hacia el FSH4
    cuerpo.appendChild(el('div', { class: 'gen-frontal' }, [
      el('button', {
        class: 'gen-tecla-rf', type: 'button', 'aria-pressed': S().salidaRf() ? 'true' : 'false',
        title: 'Corta o da la salida de RF de todas las señales (cada señal conserva su casilla)',
        onclick: () => { S().fijarSalidaRf(!S().salidaRf()); refrescarAnalizador(); pintar(); }
      }, [el('i', { class: 'gen-led' }), el('span', { text: 'RF ON/OFF' })]),
      el('button', {
        class: `gen-tecla-rf gen-tecla-bpf${cad.bypass ? '' : ' filtro-in'}`, type: 'button', 'aria-pressed': cad.bypass ? 'false' : 'true',
        title: 'Inserta el filtro BPF-1 en la cadena o lo puentea (BYPASS)',
        onclick: () => { S().fijarCadenaRx({ bypass: !S().cadenaRx().bypass }); refrescarAnalizador(); pintar(); }
      }, [el('i', { class: 'gen-led gen-led-bpf' }), el('span', { text: cad.bypass ? 'BPF BYPASS' : 'BPF IN' })]),
      el('span', { class: 'gen-conector' }, [el('i', { class: 'gen-conector-n' }), el('span', { text: 'RF OUT 50 Ω' })])
    ]));
    if (scrollPrevio && scrollPrevio.clave === pestanaActiva && paginas[pestanaActiva]) paginas[pestanaActiva].scrollTop = scrollPrevio.top;
    if (scrollCuerpo) cuerpo.scrollTop = scrollCuerpo;
    actualizarGuia();
    pintarLectura();
  }

  // Lectura del display: la señal activa de mas nivel; se refresca sola porque los
  // cambios de las filas de señales no vuelven a pintar el panel
  function pintarLectura() {
    if (!panel) return;
    const freq = panel.querySelector('[data-lectura="freq"]');
    if (!freq) return;
    const esc = S().escenario();
    const activos = esc.emisores.filter((em) => !em.apagado && !em.pim);
    const principal = activos.reduce((a, b) => (!a || Number(b.potenciaDbm) > Number(a.potenciaDbm) ? b : a), null);
    const salida = S().salidaRf();
    const nivel = panel.querySelector('[data-lectura="nivel"]');
    const pie = panel.querySelector('[data-lectura="pie"]');
    if (principal) {
      const ghz = Number(principal.fcHz) / 1e9;
      freq.textContent = ghz >= 1 ? `${ghz.toFixed(6)} GHz` : `${(ghz * 1000).toFixed(4)} MHz`;
      nivel.textContent = `${Number(principal.potenciaDbm).toFixed(1)} dBm`;
      // Con RF OFF el display sigue mostrando el ajuste, como un generador real
      pie.textContent = salida
        ? `${principal.nombre} · ${activos.length}/${esc.emisores.length} ON`
        : `RF OFF · ${principal.nombre}`;
    } else {
      freq.textContent = '---.------';
      nivel.textContent = '---.- dBm';
      pie.textContent = `RF OFF · 0/${esc.emisores.length} ON`;
    }
    panel.classList.toggle('rf-on', !!principal && salida);
    panel.classList.toggle('rf-off', !salida);
    const tecla = panel.querySelector('.gen-tecla-rf');
    if (tecla) tecla.setAttribute('aria-pressed', salida ? 'true' : 'false');
    // Estado del analizador en el esquema de conexion
    const fsh4 = panel.querySelector('[data-lectura="fsh4"]');
    const encendido = !global.FSH4Estado || global.FSH4Estado.obtener().encendido !== false;
    if (fsh4) {
      fsh4.textContent = encendido ? textoConexionPuerto() : 'OFF';
      fsh4.parentNode.classList.toggle('apagado', !encendido);
    }
  }

  // Sugerencia del escenario actual; en el laboratorio libre, la de la señal elegida
  function sugerenciaActual() {
    const id = S().idEscenario();
    if (id === ID_LIBRE) return sugerenciaParaSenal(S().escenario().emisores[objetivoLibre]);
    const c = entradaCatalogo(id);
    return c ? c.sugerencia : null;
  }

  // Marca los pasos hechos y el siguiente. Se llama al pintar y periodicamente mientras
  // la guia esta a la vista, para seguir lo que se hace con las teclas del analizador.
  function actualizarGuia() {
    if (!panel) return;
    const ol = panel.querySelector('.gen-guia');
    if (!ol) return;
    const pasos = evaluarGuia(sugerenciaActual());
    const firma = pasos.map((p) => `${p.que}|${p.hecho ? 1 : 0}`).join(';');
    if (ol.dataset.firma === firma) return;
    ol.dataset.firma = firma;
    ol.innerHTML = '';
    const siguiente = pasos.findIndex((p) => !p.hecho);
    pasos.forEach((p, i) => {
      const cls = p.hecho ? ' hecho' : i === siguiente ? ' siguiente' : '';
      ol.appendChild(el('li', { class: `gen-paso${cls}` }, [
        el('span', { class: 'gen-paso-que', text: p.que }),
        el('span', { class: 'gen-paso-como', text: p.como }),
        p.nota && i === siguiente ? el('span', { class: 'gen-paso-como', text: p.nota }) : null
      ]));
    });
    ol.appendChild(el('li', {
      class: `gen-guia-fin${siguiente < 0 ? ' hecho' : ''}`,
      text: siguiente < 0 ? '✓ Analizador configurado: ya puedes ver el escenario.' : `${pasos.length - pasos.filter((p) => !p.hecho).length} de ${pasos.length} pasos hechos`
    }));
  }

  function vigilarGuia() {
    try {
      if (panel && panel.classList.contains('abierto')) pintarLectura();
      if (panel && guiaAbierta && pestanaActiva === 'escenario' && panel.classList.contains('abierto')) actualizarGuia();
    } catch (err) { /* la guia nunca debe romper el simulador */ }
  }
  function etiquetaOrigen(em) {
    const o = em.origen || 'Interferencia';
    const cls = o === 'BTS' ? 'bts' : o === 'Usuarios' ? 'ue' : o === 'Emplazamiento' ? 'emp' : o === 'Generador' ? 'gen' : 'int';
    return el('span', { class: `gen-tag ${cls}`, text: o === 'Interferencia' ? 'Interf.' : o === 'Emplazamiento' ? 'Emplaz.' : o });
  }

  function tiempoLegible(s) {
    if (s < 1e-3) return `${+(s * 1e6).toFixed(1)} µs`;
    if (s < 1) return `${+(s * 1e3).toFixed(3)} ms`;
    return `${+s.toFixed(2)} s`;
  }

  function comportamiento(em) {
    const t = [];
    if (em.intermitente) t.push(Number(em.intermitente.periodoS) < 0.1 ? `ráfagas de ${tiempoLegible(em.intermitente.periodoS * em.intermitente.ciclo)} cada ${tiempoLegible(em.intermitente.periodoS)}` : `intermitente ${em.intermitente.periodoS} s`);
    if (em.am) t.push(`AM ${em.am.profundidadPct} % con ${em.am.fmHz >= 1000 ? (em.am.fmHz / 1000) + ' kHz' : em.am.fmHz + ' Hz'}`);
    if (em.fm) t.push(`FM ±${+(em.fm.desvioHz / 1000).toFixed(3)} kHz con ${em.fm.fmHz >= 1000 ? (em.fm.fmHz / 1000) + ' kHz' : em.fm.fmHz + ' Hz'} (β ${(em.fm.desvioHz / em.fm.fmHz).toFixed(2)})`);
    if (em.deriva) t.push(`deriva ±${Math.round(em.deriva.amplitudHz / 1e3)} kHz`);
    if (em.fluctuacionDb) t.push(`fluctúa ±${em.fluctuacionDb} dB`);
    if (em.pim) t.push('depende de f1 y f2');
    if (Array.isArray(em.armonicosDbc) && em.armonicosDbc.length) t.push(`armónicos hasta H${em.armonicosDbc.length + 1}`);
    return t.join(' · ');
  }

  function filaSenal(em, i, esc) {
    const fila = el('div', { class: `gen-senal${em.apagado ? ' apagada' : ''}` });
    const chk = el('input', { type: 'checkbox', title: 'Encender / apagar' });
    chk.checked = !em.apagado;
    chk.addEventListener('change', () => { em.apagado = !chk.checked; fila.classList.toggle('apagada', em.apagado); cambio(); });
    const borrar = el('button', { class: 'gen-borrar', type: 'button', title: 'Quitar señal', text: '×', onclick: () => { esc.emisores.splice(i, 1); cambio(); pintar(); } });
    const tipo = em.tipo === 'cw' ? 'CW' : em.tipo === 'ruido' ? `Ruido ${fmtMhz(em.anchoHz)}` : `${em.estandar || 'Banda'} ${fmtMhz(em.anchoHz)}`;
    const extra = comportamiento(em);
    const meta = `${tipo}${extra ? ' · ' + extra : ''}`;
    fila.title = `${em.nombre}\n${meta}`;
    fila.appendChild(el('div', { class: 'gen-fila1' }, [
      chk,
      el('span', { class: 'gen-nombre', text: em.nombre }),
      el('span', { class: 'gen-meta', text: meta }),
      etiquetaOrigen(em),
      borrar
    ]));

    const derivado = !!em.pim;
    const freq = el('input', { type: 'number', step: '0.1', class: 'gen-num', title: 'Frecuencia central (MHz)' });
    freq.value = Number((em.fcHz / MHZ).toFixed(3));
    freq.disabled = derivado;
    freq.addEventListener('change', () => {
      const v = parseFloat(freq.value);
      if (Number.isFinite(v) && v > 0.1 && v < 3600) { em.fcHz = v * MHZ; cambio(); }
    });
    const pot = el('input', { type: 'number', step: '0.5', class: 'gen-num', title: 'Potencia en la entrada del analizador (dBm)' });
    pot.value = em.potenciaDbm;
    pot.disabled = derivado;
    const slider = el('input', { type: 'range', min: '-130', max: '10', step: '0.5', class: 'gen-slider', title: 'Potencia (dBm)' });
    slider.value = em.potenciaDbm;
    slider.disabled = derivado;
    const fijarPot = (v) => {
      if (!Number.isFinite(v)) return;
      em.potenciaDbm = Math.max(-150, Math.min(20, v));
      pot.value = em.potenciaDbm;
      slider.value = em.potenciaDbm;
      cambio();
    };
    pot.addEventListener('change', () => fijarPot(parseFloat(pot.value)));
    slider.addEventListener('input', () => fijarPot(parseFloat(slider.value)));
    fila.appendChild(el('div', { class: 'gen-fila2' }, [
      el('label', {}, [freq, el('span', { text: 'MHz' })]),
      el('label', {}, [pot, el('span', { text: 'dBm' })]),
      slider
    ]));
    // Modulacion del tono: profundidad AM o desviacion FM
    if (em.am || em.fm) {
      const esAm = !!em.am;
      const mod = el('input', {
        type: 'number', class: 'gen-num', step: esAm ? '5' : '0.005', min: '0', max: esAm ? '100' : '100',
        title: esAm ? 'Profundidad de modulación AM (%)' : 'Desviación de pico FM (kHz)', 'data-modulacion': String(i)
      });
      mod.value = esAm ? em.am.profundidadPct : +(em.fm.desvioHz / 1000).toFixed(4);
      mod.addEventListener('change', () => {
        const v = parseFloat(mod.value);
        if (!Number.isFinite(v) || v < 0) return;
        if (esAm) em.am.profundidadPct = Math.min(100, v);
        else em.fm.desvioHz = Math.min(100e3, v * 1000);
        cambio();
        pintar();
      });
      fila.appendChild(el('div', { class: 'gen-fila2' }, [el('label', {}, [el('span', { text: esAm ? 'Profundidad' : 'Desviación' }), mod, el('span', { text: esAm ? '%' : 'kHz' })])]));
    }
    // Direccion de llegada: solo cuenta con la antena Yagi
    if (S().cadenaRx().yagi && !derivado) {
      const az = el('input', { type: 'number', min: '0', max: '359', step: '1', class: 'gen-num gen-az', title: 'Azimut de llegada (°). Vacío en los móviles: llegan de todas partes', placeholder: em.origen === 'Usuarios' ? 'todas' : '0', 'data-azimut': String(i) });
      const tieneAz = em.azimutDeg !== undefined && em.azimutDeg !== null && em.azimutDeg !== '';
      if (tieneAz) az.value = em.azimutDeg;
      const ganancia = el('span', { class: 'gen-rel' });
      const pintarG = () => { ganancia.textContent = `${S().gananciaAntenaDbi(em).toFixed(1)} dBi`; };
      az.addEventListener('change', () => {
        const v = parseFloat(az.value);
        if (az.value === '') delete em.azimutDeg;
        else if (Number.isFinite(v)) em.azimutDeg = ((Math.round(v) % 360) + 360) % 360;
        if (em.azimutDeg !== undefined) az.value = em.azimutDeg;
        pintarG();
        cambio();
      });
      pintarG();
      fila.appendChild(el('div', { class: 'gen-fila2' }, [el('label', {}, [el('span', { text: 'Llega desde' }), az, el('span', { text: '°' })]), ganancia]));
    }
    return fila;
  }

  // Varias señales del mismo grupo (p. ej. un peine de espurias) se controlan juntas
  function filaGrupo(nombre, esc) {
    const fila = el('div', { class: 'gen-senal grupo' });
    const miembros = () => esc.emisores.filter((e) => e.grupo === nombre);
    const chk = el('input', { type: 'checkbox', title: 'Encender / apagar el grupo' });
    chk.checked = true;
    chk.addEventListener('change', () => { miembros().forEach((e) => { e.apagado = !chk.checked; }); fila.classList.toggle('apagada', !chk.checked); cambio(); });
    const ajuste = el('input', { type: 'range', min: '-30', max: '30', step: '1', value: '0', class: 'gen-slider', title: 'Variar el nivel de todo el grupo (dB)' });
    let previo = 0;
    ajuste.addEventListener('input', () => {
      const v = parseFloat(ajuste.value);
      miembros().forEach((e) => { e.potenciaDbm += v - previo; });
      previo = v;
      cambio();
    });
    fila.appendChild(el('div', { class: 'gen-fila1' }, [chk, el('span', { class: 'gen-nombre', text: nombre }), el('span', { class: 'gen-meta', text: '' }), el('span', { class: 'gen-tag emp', text: 'Emplaz.' })]));
    setTimeout(() => {
      const m = miembros();
      if (m.length) {
        chk.checked = !m[0].apagado;
        fila.classList.toggle('apagada', !!m[0].apagado);
        const meta = `${m.length} rayas CW de ${fmtMhz(m[0].fcHz)} a ${fmtMhz(m[m.length - 1].fcHz)}`;
        fila.querySelector('.gen-meta').textContent = meta;
        fila.title = `${nombre}\n${meta}`;
      }
    }, 0);
    fila.appendChild(el('div', { class: 'gen-fila2' }, [el('span', { class: 'gen-rel', text: 'Nivel relativo (dB)' }), ajuste]));
    return fila;
  }

  function formNueva(esc) {
    const caja = el('details', { class: 'gen-nueva' });
    caja.appendChild(el('summary', { text: '+ Añadir señal del generador' }));
    const tipo = el('select', { class: 'gen-select' });
    Object.keys(TIPOS_NUEVA).forEach((k) => tipo.appendChild(el('option', { value: k, text: TIPOS_NUEVA[k].etiqueta })));
    const freq = el('input', { type: 'number', step: '0.1', value: '1850', class: 'gen-num' });
    const bw = el('input', { type: 'number', step: '0.1', value: '5', class: 'gen-num' });
    const pot = el('input', { type: 'number', step: '0.5', value: '-40', class: 'gen-num' });
    const comp = el('select', { class: 'gen-select' });
    [['continua', 'Continua'], ['intermitente', 'Intermitente (ráfagas)'], ['deriva', 'Deriva de frecuencia (oscilación)'], ['fluctua', 'Nivel fluctuante'], ['armonicos', 'Con armónicos (2.º −30 dBc, 3.º −40 dBc)'], ['am', 'Modulación AM (50 %, tono de 1 kHz)'], ['tdma', 'Ráfagas TDMA (1 ranura de 8, como GSM)']]
      .forEach((o) => comp.appendChild(el('option', { value: o[0], text: o[1] })));
    const filaBw = el('label', { class: 'gen-campo' }, ['Ancho (MHz)', bw]);
    const actualizarBw = () => { filaBw.style.display = TIPOS_NUEVA[tipo.value].bw ? '' : 'none'; };
    tipo.addEventListener('change', actualizarBw);
    actualizarBw();
    const anadir = () => {
      const f = parseFloat(freq.value);
      const p = parseFloat(pot.value);
      if (!(f > 0.1 && f < 3600) || !Number.isFinite(p)) return;
      const nombre = `Generador ${contador++}: ${TIPOS_NUEVA[tipo.value].etiqueta}`;
      let em;
      switch (tipo.value) {
        case 'lte10': em = lte(nombre, f, 10, p, { cellId: 500 + contador }); break;
        case 'lte20': em = lte(nombre, f, 20, p, { cellId: 500 + contador }); break;
        case 'wcdma': em = wcdma(nombre, f, p, 200 + contador); break;
        case 'gsm': em = gsm(nombre, f, p, 10 + contador); break;
        case 'nbiot': em = nbiot(nombre, f, p); break;
        case 'dvbt': em = dvbt(nombre, f, p); break;
        case 'ruido': em = ruido(nombre, f, Math.max(0.01, parseFloat(bw.value) || 1), p); break;
        default: em = cw(nombre, f, p);
      }
      em.origen = 'Generador';
      if (comp.value === 'intermitente') em.intermitente = { periodoS: 4, ciclo: 0.3 };
      if (comp.value === 'deriva') em.deriva = { amplitudHz: 300e3, periodoS: 5 };
      if (comp.value === 'fluctua') em.fluctuacionDb = 4;
      if (comp.value === 'armonicos') em.armonicosDbc = [-30, -40];
      if (comp.value === 'am') em.am = { fmHz: 1000, profundidadPct: 50 };
      if (comp.value === 'tdma') em.intermitente = { periodoS: 4.615e-3, ciclo: 0.125 };
      esc.emisores.push(em);
      cambio();
      pintar();
    };
    caja.appendChild(el('div', { class: 'gen-form' }, [
      el('label', { class: 'gen-campo' }, ['Tipo', tipo]),
      el('label', { class: 'gen-campo' }, ['Frecuencia (MHz)', freq]),
      filaBw,
      el('label', { class: 'gen-campo' }, ['Potencia (dBm)', pot]),
      el('label', { class: 'gen-campo' }, ['Comportamiento', comp]),
      el('button', { class: 'gen-btn principal', type: 'button', text: 'Añadir', onclick: anadir })
    ]));
    return caja;
  }

  function seccionCable(esc) {
    const cab = esc.cable;
    const caja = el('div', { class: 'gen-cable' });
    caja.appendChild(el('h4', { text: 'Cable y antena (DTF / reflexión)' }));
    const modelo = el('select', { class: 'gen-select' });
    Object.keys(S().modelosCable).filter((k) => k !== 'Usuario').forEach((k) => {
      const o = el('option', { value: k, text: S().modelosCable[k].nombre });
      if (k === cab.modelo) o.selected = true;
      modelo.appendChild(o);
    });
    modelo.addEventListener('change', () => { cab.modelo = modelo.value; cambio(); });
    const longitud = el('input', { type: 'number', step: '0.5', class: 'gen-num' });
    longitud.value = cab.longitudM;
    longitud.addEventListener('change', () => {
      const v = parseFloat(longitud.value);
      if (!(v > 1 && v < 1500)) return;
      cab.longitudM = v;
      const ant = cab.reflexiones.find((r) => r.nombre === 'Antena');
      if (ant) ant.distM = v;
      cambio();
      pintar();
    });
    caja.appendChild(el('div', { class: 'gen-fila2' }, [
      el('label', { class: 'gen-campo' }, ['Cable real', modelo]),
      el('label', { class: 'gen-campo' }, ['Longitud (m)', longitud])
    ]));
    caja.appendChild(el('div', { class: 'gen-meta', text: 'Reflexiones (distancia y pérdida de retorno; RL bajo = fallo grave):' }));
    cab.reflexiones.forEach((r, i) => {
      const d = el('input', { type: 'number', step: '0.1', class: 'gen-num', value: r.distM });
      const rl = el('input', { type: 'number', step: '0.5', class: 'gen-num', value: r.rlDb });
      d.addEventListener('change', () => { const v = parseFloat(d.value); if (v >= 0 && v < 1500) { r.distM = v; cambio(); } });
      rl.addEventListener('change', () => { const v = parseFloat(rl.value); if (v > 0 && v < 80) { r.rlDb = v; cambio(); } });
      caja.appendChild(el('div', { class: 'gen-refl' }, [
        el('span', { class: 'gen-nombre', text: r.nombre }),
        el('label', {}, [d, el('span', { text: 'm' })]),
        el('label', {}, [rl, el('span', { text: 'dB' })]),
        el('button', { class: 'gen-borrar', type: 'button', title: 'Quitar', text: '×', onclick: () => { cab.reflexiones.splice(i, 1); cambio(); pintar(); } })
      ]));
    });
    caja.appendChild(el('button', {
      class: 'gen-btn', type: 'button', text: '+ Añadir fallo en el cable',
      onclick: () => { cab.reflexiones.push({ nombre: `Fallo ${cab.reflexiones.length}`, distM: Number((cab.longitudM / 2).toFixed(1)), rlDb: 15 }); cambio(); pintar(); }
    }));
    return caja;
  }

  function fmtMhzCorto(hz) {
    const m = hz / 1e6;
    return `${m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)} MHz`.replace(/\.0+ MHz$/, ' MHz');
  }

  // ---------- Apuntamiento de la Yagi: mando, diagrama polar y emisores ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const e = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
    return e;
  }
  const COLOR_ORIGEN = { BTS: '#4ade80', Usuarios: '#a5b4fc', Emplazamiento: '#fbbf24', Generador: '#38bdf8', Interferencia: '#f87171' };
  const fmtGrados = (a) => `${Math.round(a) % 360}°`;

  // Diagrama polar (norte arriba, azimut en sentido horario): lobulos de la Yagi girados con el
  // apuntamiento, anillos cada 10 dB y un punto por emisor en su direccion de llegada
  function dibujarPolar(svg) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const c = S().cadenaRx();
    const cx = 100;
    const cy = 100;
    const R = 78;
    const pt = (azDeg, r) => {
      const a = (azDeg * Math.PI) / 180;
      return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    };
    const radio = (db) => R * Math.max(0, (db + 40) / 40);
    [0, -10, -20, -30].forEach((db) => svg.appendChild(svgEl('circle', { cx, cy, r: radio(db), class: db === 0 ? 'gen-polar-anillo0' : 'gen-polar-anillo' })));
    for (let a = 0; a < 360; a += 30) {
      const [x, y] = pt(a, R);
      svg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: x, y2: y, class: 'gen-polar-radial' }));
    }
    [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach(([t, a]) => {
      const [x, y] = pt(a, R + 12);
      const txt = svgEl('text', { x, y: y + 3.5, class: 'gen-polar-rumbo', 'text-anchor': 'middle' });
      txt.textContent = t;
      svg.appendChild(txt);
    });
    let d = '';
    for (let a = 0; a <= 360; a += 2) {
      const [x, y] = pt(c.apuntamientoDeg + a, radio(S().diagramaDb(a)));
      d += `${a === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    svg.appendChild(svgEl('path', { d: `${d}Z`, class: 'gen-polar-lobulo' }));
    const [px, py] = pt(c.apuntamientoDeg, R);
    svg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: px, y2: py, class: 'gen-polar-eje' }));
    // Emisores con direccion (los moviles sin azimut llegan de todas partes y no se dibujan)
    const vistos = {};
    S().escenario().emisores.forEach((em) => {
      if (em.apagado || em.pim) return;
      const conAz = em.azimutDeg !== undefined && em.azimutDeg !== null && em.azimutDeg !== '';
      if (!conAz && em.origen === 'Usuarios') return;
      const az = conAz ? Number(em.azimutDeg) : 0;
      const clave = `${Math.round(az)}|${em.origen}`;
      const g = S().gananciaAntenaDbi(em);
      if (vistos[clave]) { vistos[clave].nombres.push(em.nombre); vistos[clave].titulo.textContent = `${vistos[clave].nombres.join(', ')}\n${fmtGrados(az)} · ${g.toFixed(1)} dBi`; return; }
      const [x, y] = pt(az, R + 4);
      const grupo = svgEl('g', { class: 'gen-polar-emisor' });
      grupo.appendChild(svgEl('circle', { cx: x, cy: y, r: 4.2, fill: COLOR_ORIGEN[em.origen] || COLOR_ORIGEN.Interferencia }));
      const titulo = svgEl('title');
      titulo.textContent = `${em.nombre}\n${fmtGrados(az)} · ${g.toFixed(1)} dBi`;
      grupo.appendChild(titulo);
      svg.appendChild(grupo);
      vistos[clave] = { nombres: [em.nombre], titulo };
    });
  }

  function seccionApuntamiento(c) {
    const caja = el('div', { class: 'gen-apunte' });
    const svg = svgEl('svg', { viewBox: '-14 -14 228 228', class: 'gen-polar', role: 'img', 'aria-label': 'Diagrama de radiación de la Yagi y direcciones de llegada' });
    const numero = el('input', { type: 'number', min: '0', max: '359', step: '1', class: 'gen-num', 'data-yagi': 'apunte' });
    const rueda = el('input', { type: 'range', min: '0', max: '359', step: '1', class: 'gen-slider', title: 'Girar la antena', 'data-yagi': 'rueda' });
    const datos = el('p', { class: 'gen-meta gen-bpf-datos', 'data-yagi': 'datos' });
    const pintarDatos = () => {
      const k = S().cadenaRx();
      numero.value = Math.round(k.apuntamientoDeg) % 360;
      rueda.value = numero.value;
      datos.textContent = `Haz a -3 dB ${k.anchoHazDeg.toFixed(0)}° · F/B ${k.fbDb} dB · lóbulos laterales -${k.sllDb} dB · media en 360° ${k.gananciaMediaDbi.toFixed(1)} dBi`;
      const esq = panel && panel.querySelector('[data-lectura="yagi"]');
      if (esq) esq.textContent = `${k.gananciaDbi} dBi · ${fmtGrados(k.apuntamientoDeg)}`;
      dibujarPolar(svg);
    };
    // Girar la antena actualiza el analizador al momento, sin volver a pintar el panel
    const girar = (v) => {
      if (!Number.isFinite(v)) return;
      S().fijarCadenaRx({ apuntamientoDeg: v });
      refrescarAnalizador();
      pintarDatos();
    };
    numero.addEventListener('change', () => girar(parseFloat(numero.value)));
    rueda.addEventListener('input', () => girar(parseFloat(rueda.value)));
    let arrastrando = false;
    const desdePuntero = (ev) => {
      const r = svg.getBoundingClientRect();
      const x = ev.clientX - (r.left + r.width / 2);
      const y = ev.clientY - (r.top + r.height / 2);
      girar((Math.atan2(x, -y) * 180) / Math.PI);
    };
    svg.addEventListener('pointerdown', (ev) => { arrastrando = true; if (svg.setPointerCapture) svg.setPointerCapture(ev.pointerId); desdePuntero(ev); });
    svg.addEventListener('pointermove', (ev) => { if (arrastrando) desdePuntero(ev); });
    svg.addEventListener('pointerup', () => { arrastrando = false; });
    svg.addEventListener('pointercancel', () => { arrastrando = false; });
    caja.appendChild(svg);
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Apuntamiento (°)', numero]));
    caja.appendChild(rueda);
    caja.appendChild(datos);
    caja.appendChild(el('p', { class: 'gen-meta', text: 'Arrastra sobre el diagrama o mueve el mando para girar la antena. Para localizar un interferente, busca el apuntamiento con el que su nivel es máximo; con el lóbulo trasero baja unos F/B dB.' }));
    pintarDatos();
    return caja;
  }

  // Transductor con el factor de antena de la Yagi (AF = 20·log f - G - 29.79), de 30 MHz a 6 GHz.
  // Es un fichero transferido: no cambia si despues se modifica la ganancia de la antena.
  const NOMBRE_TRANSDUCTOR_YAGI = 'YAGI-SG8';
  function transferirFactorAntena() {
    const T = global.FSH4Transductores;
    if (!T) return 'Transductores no disponibles';
    const g = S().cadenaRx().gananciaDbi;
    T.registrar(NOMBRE_TRANSDUCTOR_YAGI, {
      unidad: 'dBµV/m',
      descripcion: `Yagi del SG-8, ${g} dBi`,
      puntos: T.tablaAntena(30e6, 6e9, 60, g)
    });
    refrescarAnalizador();
    return `Transferido ${NOMBRE_TRANSDUCTOR_YAGI} (${g} dBi). En el FSH4: AMPT > Transducer > Select Primary Transducer.`;
  }

  // DUT de un puerto para el analizador de redes (carta de Smith): carga, linea y red L
  function seccionLatiguillo(d) {
    const caja = el('div', { class: 'gen-dut' });
    const l = d.latiguillo;
    const num = (campo, paso, min, max) => {
      const inp = el('input', { type: 'number', step: String(paso), min: String(min), max: String(max), class: 'gen-num', 'data-dut': campo });
      inp.value = Number(l[campo]) || 0;
      inp.addEventListener('change', () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v) && v >= min && v <= max) { l[campo] = v; cambio(); }
        pintar();
      });
      return inp;
    };
    caja.appendChild(el('h4', { text: `Latiguillo entre el puerto 1 y el 2: ${d.nombre}` }));
    caja.appendChild(el('div', { class: 'gen-fila2' }, [
      el('label', { class: 'gen-campo' }, ['Longitud (m)', num('longitudM', 0.01, 0.01, 1000)]),
      el('label', { class: 'gen-campo' }, ['Impedancia Z0 (Ω)', num('z0Ohm', 1, 1, 1000)])
    ]));
    caja.appendChild(el('div', { class: 'gen-fila2' }, [
      el('label', { class: 'gen-campo' }, ['Factor de velocidad', num('vf', 0.01, 0.1, 1)]),
      el('label', { class: 'gen-campo' }, ['Pérdida (dB/m a 1 GHz)', num('perdidaDbM', 0.01, 0, 100)])
    ]));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Conectores (pF parásitos, cada uno)', num('conectorPf', 0.01, 0, 1000)]));
    caja.appendChild(el('h4', { text: 'Aplastamiento o golpe (0 pF = sin fallo)' }));
    caja.appendChild(el('div', { class: 'gen-fila2' }, [
      el('label', { class: 'gen-campo' }, ['Distancia al puerto 1 (m)', num('falloDistM', 0.01, 0, 1000)]),
      el('label', { class: 'gen-campo' }, ['Capacidad (pF)', num('falloPf', 0.05, 0, 1000)])
    ]));
    // Lo que deberia medir el FSH4, para comprobar la medida
    const L = Number(l.longitudM) || 0;
    const vf = Number(l.vf) || 1;
    const tauNs = (L / (vf * S().C_LUZ)) * 1e9;
    const il = (fGhz) => -S().s21Db(fGhz * 1e9);
    caja.appendChild(el('p', { class: 'gen-meta', 'data-dut': 'lectura', text: `Longitud eléctrica ${(L / vf).toFixed(3)} m · retardo ${tauNs.toFixed(2)} ns · pérdida de inserción ${il(1).toFixed(2)} dB a 1 GHz y ${il(3).toFixed(2)} dB a 3 GHz` }));
    caja.appendChild(el('p', { class: 'gen-meta', text: 'Mídelo con el analizador de redes: S21 (Transmission Fwd) para la pérdida de inserción, la fase, el retardo de grupo y la longitud eléctrica; S11 y S22 para la adaptación de cada extremo. Calibra antes con Full 2-Port (pestaña Kit Cal).' }));
    return caja;
  }

  function seccionDut(d) {
    const caja = el('div', { class: 'gen-dut' });
    const c = d.carga;
    const aplicar = () => { cambio(); pintar(); };
    const num = (obj, campo, paso, min, max, attrs) => {
      const inp = el('input', Object.assign({ type: 'number', step: String(paso), min: String(min), max: String(max), class: 'gen-num', 'data-dut': campo }, attrs || {}));
      inp.value = Number(obj[campo]) || 0;
      inp.addEventListener('change', () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v) && v >= min && v <= max) { obj[campo] = v; aplicar(); } else pintar();
      });
      return inp;
    };
    caja.appendChild(el('h4', { text: `DUT en el puerto 1: ${d.nombre}` }));
    const modelo = el('select', { class: 'gen-select', 'data-dut': 'modelo' });
    Object.keys(S().MODELOS_CARGA).forEach((k) => {
      const o = el('option', { value: k, text: S().MODELOS_CARGA[k] });
      if (k === c.modelo) o.selected = true;
      modelo.appendChild(o);
    });
    modelo.addEventListener('change', () => { c.modelo = modelo.value; aplicar(); });
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Carga', modelo]));
    if (['serie', 'paralelo', 'resonante'].indexOf(c.modelo) >= 0) {
      caja.appendChild(el('label', { class: 'gen-campo' }, ['R (Ω)', num(c, 'rOhm', 1, 0, 100000)]));
    }
    if (c.modelo === 'serie' || c.modelo === 'paralelo') {
      caja.appendChild(el('label', { class: 'gen-campo' }, ['L (nH, 0 = sin bobina)', num(c, 'lNh', 0.1, 0, 100000)]));
      caja.appendChild(el('label', { class: 'gen-campo' }, ['C (pF, 0 = sin condensador)', num(c, 'cPf', 0.1, 0, 100000)]));
    }
    if (c.modelo === 'resonante') {
      caja.appendChild(el('label', { class: 'gen-campo' }, ['Resonancia f0 (MHz)', num(c, 'f0Mhz', 1, 1, 8000)]));
      caja.appendChild(el('label', { class: 'gen-campo' }, ['Factor de calidad Q', num(c, 'q', 0.5, 0.5, 200)]));
    }
    // Linea delante de la carga (cable, latiguillo o adaptador)
    const lin = el('input', { type: 'checkbox', 'data-dut': 'conLinea' });
    lin.checked = !!d.linea;
    lin.addEventListener('change', () => { d.linea = lin.checked ? { longitudM: 0.1, z0Ohm: 50, vf: 0.7, perdidaDbM: 0 } : null; aplicar(); });
    caja.appendChild(el('label', { class: 'gen-check' }, [lin, 'Línea delante de la carga (cable o adaptador)']));
    if (d.linea) {
      caja.appendChild(el('div', { class: 'gen-fila2' }, [
        el('label', { class: 'gen-campo' }, ['Longitud (m)', num(d.linea, 'longitudM', 0.001, 0, 1000)]),
        el('label', { class: 'gen-campo' }, ['Z0 (Ω)', num(d.linea, 'z0Ohm', 1, 1, 1000)])
      ]));
      caja.appendChild(el('div', { class: 'gen-fila2' }, [
        el('label', { class: 'gen-campo' }, ['Factor de velocidad', num(d.linea, 'vf', 0.01, 0.1, 1)]),
        el('label', { class: 'gen-campo' }, ['Pérdida (dB/m a 1 GHz)', num(d.linea, 'perdidaDbM', 0.01, 0, 10)])
      ]));
    }
    // Red L de adaptacion (en el puerto): bobina en serie hacia la carga y condensador en paralelo
    if (d.red) {
      caja.appendChild(el('h4', { text: 'Red L de adaptación' }));
      caja.appendChild(el('div', { class: 'gen-fila2' }, [
        el('label', { class: 'gen-campo' }, ['L serie (nH)', num(d.red, 'lsNh', 0.1, 0, 100000)]),
        el('label', { class: 'gen-campo' }, ['C paralelo (pF)', num(d.red, 'cpPf', 0.1, 0, 100000)])
      ]));
    }
    // Lectura: impedancia que ve el puerto a la frecuencia de interes
    const f = (Number(d.fObjetivoMhz) || 0) * 1e6 || ((global.FSH4Estado && Number(global.FSH4Estado.obtener().frecuenciaCentroGhz)) || 1) * 1e9;
    const z = S().zEntradaDut(d, f);
    const g = S().gammaDut(d, f);
    const m = Math.hypot(g.re, g.im);
    const roe = m < 1 ? (1 + m) / (1 - m) : Infinity;
    const zTxt = z.re >= 1e11 ? '∞ (abierto)' : `${z.re.toFixed(1)} ${z.im < 0 ? '-' : '+'} j${Math.abs(z.im).toFixed(1)} Ω`;
    caja.appendChild(el('p', { class: 'gen-meta', 'data-dut': 'lectura' }, [
      `A ${(f / 1e6).toFixed(1)} MHz el puerto ve Z = ${zTxt} · |Γ| = ${m.toFixed(3)} · ROE ${Number.isFinite(roe) ? roe.toFixed(2) : '∞'}`
    ]));
    if (d.red) {
      caja.appendChild(el('p', { class: d.red && roe < 1.1 ? 'gen-msg ok' : 'gen-meta', 'data-dut': 'reto', text: roe < 1.1 ? '¡Adaptada! La ROE a la frecuencia objetivo es menor de 1.1.' : 'Objetivo: ROE menor de 1.1 a la frecuencia objetivo.' }));
    }
    return caja;
  }

  // Cadena de recepcion: antena Yagi y filtro paso banda BPF-1 sintonizable
  // Kit de calibracion R&S FSH-Z28 / FSH-Z29 (manual 9.2.1.3): Open, Short y Load en una pieza
  // con conector N macho. Se rosca el extremo que pide el asistente de calibracion del FSH4.
  const NOMBRE_ESTANDAR = { Open: 'OPEN', Short: 'SHORT', Load: 'LOAD', Through: 'THROUGH' };
  function textoConexion() {
    const k = S().conexionCal();
    const kit = S().KITS_CAL[k.kit].nombre;
    if (!k.estandar) return 'Conectado: DUT / cable del escenario';
    if (k.estandar === 'Through') return `Conectado: Through entre el puerto 1 y el 2`;
    return `Conectado: ${kit} [${NOMBRE_ESTANDAR[k.estandar]}] en el puerto ${k.puerto}`;
  }
  function textoConexionPuerto() {
    const k = S().conexionCal();
    if (!k.estandar) return 'RF IN 50 Ω';
    if (k.estandar === 'Through') return 'P1 ↔ P2 THROUGH';
    return `P${k.puerto}: ${k.kit.replace('FSH-', '')} [${NOMBRE_ESTANDAR[k.estandar]}]`;
  }
  function seccionKit() {
    const k = S().conexionCal();
    const caja = el('div', { class: 'gen-kit' });
    const aplicar = (parcial) => { S().fijarConexionCal(parcial); refrescarAnalizador(); pintar(); };
    caja.appendChild(el('h4', { text: 'Kit de calibración (conector N macho)' }));
    const kit = el('select', { class: 'gen-select', 'data-kit': 'modelo', title: 'Kit de calibración combinado' });
    Object.keys(S().KITS_CAL).forEach((id) => {
      const d = S().KITS_CAL[id];
      const o = el('option', { value: id, text: `${d.nombre} · DC … ${(d.maxHz / 1e9).toFixed(1)} GHz` });
      if (id === k.kit) o.selected = true;
      kit.appendChild(o);
    });
    kit.addEventListener('change', () => aplicar({ kit: kit.value }));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Kit', kit]));
    const puerto = el('select', { class: 'gen-select', 'data-kit': 'puerto', title: 'Puerto del FSH4 donde se rosca el estándar' });
    [[1, 'Puerto 1 (RF IN)'], [2, 'Puerto 2 (generador de seguimiento)']].forEach(([v, t]) => {
      const o = el('option', { value: String(v), text: t });
      if (v === k.puerto) o.selected = true;
      puerto.appendChild(o);
    });
    puerto.addEventListener('change', () => aplicar({ puerto: Number(puerto.value) }));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Puerto', puerto]));
    const boton = (estandar, texto, clase, titulo) => el('button', {
      class: `gen-btn gen-kit-btn ${clase}${k.estandar === estandar ? ' conectado' : ''}`, type: 'button', 'data-estandar': estandar || 'dut',
      'aria-pressed': k.estandar === estandar ? 'true' : 'false', title: titulo, onclick: () => aplicar({ estandar })
    }, [el('i', { class: 'gen-kit-led' }), el('span', { text: texto })]);
    caja.appendChild(el('div', { class: 'gen-botones gen-kit-botones' }, [
      boton('Open', 'OPEN', 'kit-open', 'Rosca el extremo Open del kit (5.27 mm de offset) en el puerto elegido'),
      boton('Short', 'SHORT', 'kit-short', 'Rosca el extremo Short del kit (5.27 mm de offset) en el puerto elegido'),
      boton('Load', 'LOAD 50 Ω', 'kit-load', 'Rosca la carga de 50 Ω del kit en el puerto elegido'),
      boton('Through', 'THROUGH P1–P2', 'kit-thru', 'Latiguillo entre el puerto 1 y el puerto 2 (calibraciones de transmisión)'),
      boton('', 'DUT / cable del escenario', 'kit-dut', 'Quita el kit y vuelve a conectar el DUT o el cable del escenario')
    ]));
    caja.appendChild(el('div', { class: 'gen-msg', 'data-kit': 'estado', text: textoConexion() }));
    caja.appendChild(el('p', { class: 'gen-meta', text: 'En el FSH4: MEAS › Calibration (Network Analyzer) o MEAS › Calibrate (DTF). El asistente confirma el kit (Select Calkit) y pide cada estándar: rosca aquí el que pide y pulsa Continue. Al terminar, vuelve a conectar el DUT.' }));
    return caja;
  }

  function seccionRecepcion() {
    const c = S().cadenaRx();
    const caja = el('div', { class: 'gen-recepcion' });
    const aplicar = (parcial) => { S().fijarCadenaRx(parcial); refrescarAnalizador(); pintar(); };
    const num = (valor, paso, min, max, alCambiar, attrs) => {
      const inp = el('input', Object.assign({ type: 'number', step: String(paso), min: String(min), max: String(max), class: 'gen-num' }, attrs || {}));
      inp.value = valor;
      inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (Number.isFinite(v)) alCambiar(v); else pintar(); });
      return inp;
    };

    caja.appendChild(el('h4', { text: 'Antena de recepción' }));
    const ant = el('select', { class: 'gen-select', title: 'Qué hay delante del filtro' });
    [['directa', 'Conexión directa (latiguillo)'], ['yagi', 'Antena Yagi']].forEach(([v, t]) => {
      const o = el('option', { value: v, text: t });
      if ((v === 'yagi') === c.yagi) o.selected = true;
      ant.appendChild(o);
    });
    ant.addEventListener('change', () => aplicar({ yagi: ant.value === 'yagi' }));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Entrada', ant]));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Ganancia (dBi)',
      num(c.gananciaDbi, 0.5, 0, 20, (v) => aplicar({ gananciaDbi: v }), c.yagi ? {} : { disabled: 'disabled' })]));
    caja.appendChild(el('p', { class: 'gen-meta', text: 'Los niveles de las señales son los que daría una antena isotrópica (0 dBi): la Yagi les suma su ganancia en la dirección de la que llegan.' }));
    if (c.yagi) {
      // Factor de antena de la Yagi como transductor del FSH4 (como si se transfiriera con
      // R&S InstrumentView): con el, el analizador mide intensidad de campo en dBµV/m
      const msg = el('div', { class: 'gen-msg', 'data-yagi': 'transductor' });
      caja.appendChild(el('button', {
        class: 'gen-btn', type: 'button', text: 'Transferir factor de antena al FSH4',
        title: `Crea el transductor ${NOMBRE_TRANSDUCTOR_YAGI} (dBµV/m) con la ganancia actual. Actívalo en el FSH4: AMPT > Transducer > Select Primary Transducer.`,
        onclick: () => { msg.textContent = transferirFactorAntena(); }
      }));
      caja.appendChild(msg);
      caja.appendChild(seccionApuntamiento(c));
    }

    caja.appendChild(el('h4', { text: `Filtro paso banda BPF-1${c.bypass ? ' (BYPASS)' : ''}` }));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Centro f0 (MHz)',
      num(+(c.f0Hz / 1e6).toFixed(4), 0.1, 30, 6000, (v) => aplicar({ f0Hz: v * 1e6 }), { 'data-bpf': 'f0' })]));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Ancho a -3 dB (MHz)',
      num(+(c.anchoHz / 1e6).toFixed(4), 0.1, 0.1, 3000, (v) => aplicar({ anchoHz: v * 1e6 }), { 'data-bpf': 'bw' })]));
    const tipo = el('select', { class: 'gen-select', 'data-bpf': 'tipo' });
    S().TIPOS_FILTRO.forEach((t) => {
      const o = el('option', { value: t, text: t === 'Chebyshev' ? `Chebyshev (rizado ${c.rizadoDb} dB)` : t });
      if (t === c.tipo) o.selected = true;
      tipo.appendChild(o);
    });
    tipo.addEventListener('change', () => aplicar({ tipo: tipo.value }));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Respuesta', tipo]));
    const orden = el('select', { class: 'gen-select', 'data-bpf': 'orden' });
    for (let n = 2; n <= 8; n++) {
      const o = el('option', { value: String(n), text: `${n} cavidades` });
      if (n === c.orden) o.selected = true;
      orden.appendChild(o);
    }
    orden.addEventListener('change', () => aplicar({ orden: Number(orden.value) }));
    caja.appendChild(el('label', { class: 'gen-campo' }, ['Orden', orden]));

    // Lectura de la respuesta: perdida en el centro y rechazo a ±1 y ±2 anchos de banda
    const rech = (k) => Math.min(S().filtroDb(c.f0Hz + k * c.anchoHz), S().filtroDb(c.f0Hz - k * c.anchoHz));
    caja.appendChild(el('p', { class: 'gen-meta gen-bpf-datos', 'data-bpf': 'datos' }, [
      `Pérdida de inserción ${c.perdidaInsercionDb.toFixed(2)} dB · `,
      `a ±1 BW ${rech(1).toFixed(1)} dB · a ±2 BW ${rech(2).toFixed(1)} dB · rechazo máx. ${c.rechazoDb} dB`
    ]));
    const dut = el('input', { type: 'checkbox', 'data-bpf': 'dut' });
    dut.checked = c.comoDut;
    dut.addEventListener('change', () => aplicar({ comoDut: dut.checked }));
    caja.appendChild(el('label', { class: 'gen-check' }, [dut, 'Conectar el BPF-1 como DUT del analizador de redes (S21 / S11)']));
    caja.appendChild(el('p', { class: 'gen-meta', text: 'Con el filtro insertado, el DTF lo ve al final del cable: fuera de su banda refleja casi todo y tapa la antena.' }));
    caja.appendChild(el('button', {
      class: 'gen-btn', type: 'button', text: 'Valores iniciales', title: 'Sin Yagi, BPF-1 en BYPASS a 2140 MHz / 20 MHz',
      onclick: () => { S().reiniciarCadenaRx(); refrescarAnalizador(); pintar(); }
    }));
    return caja;
  }

  // ---------- Arranque ----------
  if (S()) {
    registrarCatalogo();
    S().seleccionarEscenario('wcdma-2100');
  }
  if (global.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', construirPanel);
    else construirPanel();
  }

  global.FSH4Generador = {
    catalogo: () => CATALOGO.map((c) => ({ id: c.id, categoria: c.categoria, nombre: c.nombre })),
    seleccionar: (id) => { const ok = seleccionar(id); pintar(); return ok; },
    restaurar: (id) => { restaurar(id || S().idEscenario()); refrescarAnalizador(); pintar(); },
    // Vuelve a crear todos los escenarios del catalogo desde cero (pruebas automaticas)
    restaurarTodo: () => {
      for (let i = CATALOGO.length - 1; i >= 0; i -= 1) if (CATALOGO[i].importado) CATALOGO.splice(i, 1);
      objetivoLibre = 0;
      S().fijarSalidaRf(true);
      S().fijarConexionCal({ kit: 'FSH-Z29', estandar: '', puerto: 1 });
      S().reiniciarCadenaRx();
      registrarCatalogo(); S().notificarCambio(); refrescarAnalizador(); pintar();
    },
    // Al abrir la pagina el generador arranca con la salida de RF apagada
    apagarSalidaRf: () => { S().fijarSalidaRf(false); refrescarAnalizador(); pintar(); },
    // Ficheros de escenario (JSON)
    exportarEscenario,
    importarEscenario: (d) => { const r = importarYAvisar(d); pintar(); return r; },
    quitarImportado: (id) => { const ok = quitarImportado(id); pintar(); return ok; },
    // Estado para guardarlo entre sesiones (lo usa FSH4Persistencia)
    exportarEstado,
    importarEstado,
    aplicarSugerencia: (id) => {
      if (!id || id === S().idEscenario()) { const s = sugerenciaActual(); return s ? aplicarSugerencia(s) : 'Sin sugerencia'; }
      const c = entradaCatalogo(id);
      return c && c.sugerencia ? aplicarSugerencia(c.sugerencia) : 'Sin sugerencia';
    },
    // Guia paso a paso del escenario actual: [{ que, como, hecho }]
    guia: () => evaluarGuia(sugerenciaActual()),
    sugerenciaActual: () => sugerenciaActual(),
    // Datos del escenario activo para el panel de Ayuda / Práctica
    infoEscenario: () => {
      const id = S().idEscenario();
      const c = entradaCatalogo(id) || {};
      return { id, nombre: c.nombre || S().escenario().nombre || id, categoria: c.categoria || '', descripcion: c.descripcion || '', comoVerlo: c.comoVerlo || '', haySugerencia: !!sugerenciaActual() };
    },
    elegirObjetivo: (i) => { objetivoLibre = i; pintar(); },
    mostrarGuia: (v) => { guiaAbierta = v !== false; pintar(); },
    escenario: () => S().escenario(),
    notificarCambio: cambio,
    pintarPanel: pintar
  };
})(window);
