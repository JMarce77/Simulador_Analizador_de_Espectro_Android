(function (global) {
  'use strict';

  // Formatos y conversiones comunes (js/utilidades.js)
  const U = global.FSH4Util;
  const formatearFrecuenciaCorta = U.frecuenciaCorta;
  const formatearFrecuenciaMarcador = U.frecuenciaMarcador;
  const formatearDeltaFrecuencia = U.deltaFrecuencia;
  // Offset de la unidad del eje respecto a dBm + Ref Offset (manual 5.2.2.3 y 5.2.2.4)
  const offsetVisualDb = U.offsetNivelDb;
  let semillaBarrido = 0;
  let temporizadorBarrido = null;
  let barridoPausado = false;   // las pruebas detienen el barrido continuo para ser reproducibles
  let ultimaListaMarcadores = [];

  const PUNTOS_TRAZA = 631; // la traza del FSH tiene 631 pixeles (manual 5.2.1.2)

  // ---------- Fuente de la traza ----------
  // En modo Spectrum la traza sale del modelo de señal (FSH4Senal.barrido).
  // Otros modos (analizador de redes, DTF...) pueden aportar su propia traza y ejes
  // a traves de FSH4Modos.fuenteTraza(estado).
  function fuenteModo(estado) {
    return global.FSH4Modos && typeof global.FSH4Modos.fuenteTraza === 'function'
      ? global.FSH4Modos.fuenteTraza(estado)
      : null;
  }

  const rangoFisicoHz = U.rangoFisicoHz;

  function barridoNuevo(estado, semilla) {
    const fuente = fuenteModo(estado);
    if (fuente && typeof fuente.niveles === 'function') {
      const niveles = fuente.niveles(estado, semilla, PUNTOS_TRAZA);
      // Fuentes propias de otros modos (redes, DTF...) quedan sin transductor
      if (estado.modo && estado.modo !== 'SPECTRUM') return niveles;
      if (estado.spanCero) {
        const fc = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
        return conTransductor(estado, niveles, fc, fc);
      }
      const r = rangoFisicoHz(estado);
      return conTransductor(estado, niveles, r.inicio, r.fin);
    }
    if (!global.FSH4Senal) return new Array(PUNTOS_TRAZA).fill(-100);
    const r = rangoFisicoHz(estado);
    return conTransductor(estado, global.FSH4Senal.barrido(estado, r.inicio, r.fin, PUNTOS_TRAZA, (semilla * 7919 + 104729) >>> 0), r.inicio, r.fin);
  }

  // Transductor (manual 5.4): corrige la traza punto a punto; en Zero Span, con el factor de la
  // frecuencia central. El espectrograma dibuja esta misma traza ya corregida.
  function conTransductor(estado, niveles, inicioHz, finHz) {
    const T = global.FSH4Transductores;
    if (!T || !T.activo(estado)) return niveles;
    return T.aplicar(estado, niveles, inicioHz, finHz);
  }

  // Lo que cambia los datos medidos (no incluye Ref Level ni el modo de traza)
  function claveAjustes(estado) {
    const fuente = fuenteModo(estado);
    return JSON.stringify([
      estado.modo || 'SPECTRUM', fuente && fuente.clave ? fuente.clave(estado) : '',
      estado.frecuenciaCentroGhz, estado.spanMhz, estado.rbw, estado.vbw, estado.detector,
      estado.atenuacionDb, !!estado.preamp, estado.modoBarrido,
      // El SWT cambia las muestras por pixel (detectores) y lo que se ve de las rafagas
      estado.tiempoBarridoMs,
      global.FSH4Senal ? global.FSH4Senal.version() : 0,
      estado.transductorPrimario || '', estado.transductorSecundario || '',
      global.FSH4Transductores ? global.FSH4Transductores.version() : 0
    ]);
  }

  // Cache del barrido y de la traza con su modo (Clear/Write, Max Hold, Min Hold, Average, View)
  const cache = { clave: null, semilla: -1, modoTraza: null, crudo: null, traza: null, cuenta: 0 };

  function reiniciarTrazas() {
    cache.clave = null;
  }

  // Combina el barrido nuevo con la traza acumulada segun el modo de traza (manual 5.2.5.1)
  function acumular(modoTraza, nuevo) {
    if (!cache.traza || cache.traza.length !== nuevo.length || modoTraza === 'Clear/Write') {
      cache.traza = nuevo.slice();
      cache.cuenta = 1;
      return;
    }
    if (modoTraza === 'Max Hold') {
      cache.traza = cache.traza.map((v, i) => Math.max(v, nuevo[i]));
    } else if (modoTraza === 'Min Hold') {
      cache.traza = cache.traza.map((v, i) => Math.min(v, nuevo[i]));
    } else if (modoTraza === 'Average') {
      // Promedio en potencia sobre los ultimos ~10 barridos
      const k = Math.min(cache.cuenta + 1, 10);
      cache.traza = cache.traza.map((v, i) => {
        const lin = (Math.pow(10, v / 10) * (k - 1) + Math.pow(10, nuevo[i] / 10)) / k;
        return 10 * Math.log10(lin);
      });
    }
    cache.cuenta += 1;
  }

  function calcularTraza(estado) {
    const modoTraza = estado.modoTraza || 'Clear/Write';

    // View: congela la traza (tambien la de un dataset recuperado)
    if (modoTraza === 'View' && Array.isArray(estado.ultimaTrazaCapturada) &&
        estado.ultimaTrazaCapturada.length === PUNTOS_TRAZA) {
      return estado.ultimaTrazaCapturada.slice();
    }

    const clave = claveAjustes(estado);
    if (cache.clave !== clave) {
      // Ajustes cambiados: barrido nuevo y se reinicia la acumulacion
      cache.clave = clave;
      cache.semilla = semillaBarrido;
      cache.modoTraza = modoTraza;
      cache.crudo = barridoNuevo(estado, semillaBarrido);
      cache.traza = cache.crudo.slice();
      cache.cuenta = 1;
    } else if (cache.modoTraza !== modoTraza) {
      cache.modoTraza = modoTraza;
      cache.traza = cache.crudo.slice();
      cache.cuenta = 1;
    } else if (cache.semilla !== semillaBarrido) {
      // Barrido nuevo del temporizador
      cache.semilla = semillaBarrido;
      cache.crudo = barridoNuevo(estado, semillaBarrido);
      acumular(modoTraza, cache.crudo);
    }

    // Auto Peak: minimo de cada pixel del ultimo barrido, para dibujar el ancho del ruido.
    // Solo en Clear/Write (con Max Hold, Average... la traza acumulada es una sola linea).
    cache.minimos = modoTraza === 'Clear/Write' && cache.crudo && Array.isArray(cache.crudo.minimos)
      ? cache.crudo.minimos : null;

    let resultado = cache.traza.slice();

    if (Array.isArray(estado.trazaMemoria) && estado.trazaMemoria.length === resultado.length) {
      if (estado.traceMath === 'Trace-Memory') {
        resultado = resultado.map((v, idx) => -40 + (v - estado.trazaMemoria[idx]));
      } else if (estado.traceMath === 'Memory-Trace') {
        resultado = resultado.map((v, idx) => -40 + (estado.trazaMemoria[idx] - v));
      }
    }

    if (estado && typeof estado === 'object') {
      estado.ultimaTrazaCapturada = resultado.slice();
    }

    return resultado;
  }

  // Ultimo barrido sin acumular (para la traza 2)
  function trazaCruda(estado) {
    calcularTraza(estado);
    return cache.crudo ? cache.crudo.slice() : null;
  }

  // Texto con unidad -> MHz (sin unidad se toma MHz). Un numero se devuelve tal cual.
  function parsearFrecuenciaMhz(texto, defectoMhz) {
    if (typeof texto === 'number' && !Number.isNaN(texto)) return texto;
    const f = U.leerFrecuencia(texto);
    if (!f) return defectoMhz;
    const val = f.v;
    const unidad = f.u || 'mhz';
    if (unidad === 'ghz') return val * 1000;
    if (unidad === 'khz') return val / 1000;
    if (unidad === 'hz') return val / 1e6;
    return val;
  }

  // Potencia de canal integrando la traza como hace el analizador:
  // P = suma(p_i) * (separacion entre puntos) / (ancho equivalente de ruido del RBW)
  function calcularPotenciaCanalDbm(estado, nivelesExistentes) {
    const niveles = Array.isArray(nivelesExistentes) ? nivelesExistentes : calcularTraza(estado);
    if (!niveles.length) return -100;
    const chBwHz = Math.max(1, (Number(estado.anchoCanalMhz) || 3.84) * 1e6);
    const r = rangoFisicoHz(estado);
    const spanHz = Math.max(1, r.fin - r.inicio);
    const rbwHz = Math.max(1, parsearFrecuenciaMhz(estado.rbw, 0.03) * 1e6);
    const centroHz = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    const pasoHz = spanHz / (niveles.length - 1);
    const enbw = (global.FSH4Senal ? global.FSH4Senal.ENBW_GAUSS : 1.0645) * rbwHz;

    let sumaLin = 0;
    for (let i = 0; i < niveles.length; i++) {
      const f = r.inicio + i * pasoHz;
      if (Math.abs(f - centroHz) <= chBwHz / 2) sumaLin += Math.pow(10, niveles[i] / 10);
    }
    if (sumaLin <= 0) return -100;
    return Number((10 * Math.log10((sumaLin * pasoHz) / enbw)).toFixed(1));
  }
  function obtenerEstadisticasTraza(nivelesDb) {
    let maxIdx = 315;
    let maxVal = -Infinity;
    let minVal = Infinity;
    for (let i = 0; i < nivelesDb.length; i++) {
      const v = nivelesDb[i];
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
      if (v < minVal) {
        minVal = v;
      }
    }
    return { maxIdx, maxVal, minVal };
  }

  // Comprobacion de limites (manual 5.2.8.2): falla solo si la senal SUPERA el limite;
  // si es igual, pasa. Devuelve null si no hay limites activos.
  function comprobarLimites(estado, nivelesDb) {
    if (estado.limitesOn === false) return null;
    const haySup = typeof estado.limiteSupDbm === 'number';
    const hayInf = typeof estado.limiteInfDbm === 'number';
    if (!haySup && !hayInf) return null;
    const viola = new Array(nivelesDb.length);
    let fallo = false;
    for (let i = 0; i < nivelesDb.length; i++) {
      const v = nivelesDb[i];
      const malo = (haySup && v > estado.limiteSupDbm) || (hayInf && v < estado.limiteInfDbm);
      viola[i] = malo;
      if (malo) fallo = true;
    }
    return { fallo, viola };
  }

  // Densidad de ruido en dBm/Hz en el pixel del marcador (manual 5.2.6.8): media en potencia
  // del pixel del marcador y 4 a cada lado, corregida por el detector (Max/Auto Peak leen el
  // ruido por encima de su media) y referida al ancho de banda de ruido del filtro RBW.
  function densidadRuidoDbmHz(estado, niveles, indice, inicioHz, finHz) {
    const n = niveles.length;
    let suma = 0;
    let cuenta = 0;
    for (let k = -4; k <= 4; k++) {
      const i = indice + k;
      if (i < 0 || i >= n) continue;
      suma += Math.pow(10, niveles[i] / 10);
      cuenta++;
    }
    if (!cuenta) return null;
    const S = global.FSH4Senal;
    const rbwHz = Math.max(1, parsearFrecuenciaMhz(estado.rbw, 0.03) * 1e6);
    const enbwHz = rbwHz * (S ? S.ENBW_GAUSS : 1.0645);
    const mediaDet = S && Number.isFinite(inicioHz) ? S.mediaDetectorRuido(estado, inicioHz, finHz, n) : 1;
    return 10 * Math.log10(suma / cuenta / mediaDet) - 10 * Math.log10(enbwHz);
  }

  // Contador de frecuencia (manual 5.2.6.8): se para en el marcador y mide la frecuencia con la
  // referencia interna, con resolucion de 0.1 Hz (Low) o 0.1 mHz (High). Solo es exacto con un
  // tono al menos 20 dB por encima del ruido; con menos S/N el ruido mueve la lectura.
  // ruido01 es un numero en [0, 1) que cambia con cada barrido (para la dispersion).
  function contarFrecuenciaHz(estado, fMarcadorHz, pasoHz, ruido01) {
    const S = global.FSH4Senal;
    const rbwHz = Math.max(1, parsearFrecuenciaMhz(estado.rbw, 0.03) * 1e6);
    const res = estado.funcCountRes === 'High' ? 1e-4 : 0.1;
    const redondear = (f) => Math.round(f / res) * res;
    const dispersion = (sigmaHz) => sigmaHz * 2 * (ruido01 - 0.5);
    if (!S) return redondear(fMarcadorHz);
    // El tono mas fuerte que cae dentro del filtro en la posicion del marcador
    const ventana = Math.max(rbwHz, pasoHz);
    const esc = S.escenarioMedido(estado);
    let tono = null;
    esc.emisores.forEach((em) => {
      if (em.apagado || em.tipo !== 'cw' || !(em.fcHz > 0)) return;
      if (Math.abs(em.fcHz - fMarcadorHz) > ventana) return;
      if (!tono || em.potenciaDbm > tono.potenciaDbm) tono = em;
    });
    const ruidoDbm = S.danlDbmHz(estado, fMarcadorHz) + 10 * Math.log10(rbwHz * S.ENBW_GAUSS);
    if (!tono) {
      // Solo ruido o señal modulada: la lectura salta dentro del filtro
      return redondear(fMarcadorHz + dispersion(rbwHz / 2));
    }
    const snDb = tono.potenciaDbm - ruidoDbm;
    if (snDb >= 20) return redondear(tono.fcHz);
    // Por debajo de 20 dB de S/N el error crece con el ruido (amplitud relativa del ruido)
    return redondear(tono.fcHz + dispersion((rbwHz / 2) * Math.pow(10, -snDb / 20)));
  }

  // Cruce del umbral a partir de un pixel, hacia la izquierda (paso -1) o la derecha (+1).
  // Devuelve un indice fraccionario o null si la traza no llega a cruzarlo.
  function cruceUmbral(niveles, desde, paso, umbral, porArriba) {
    for (let i = desde + paso; i >= 0 && i < niveles.length; i += paso) {
      const cur = niveles[i];
      const llegado = porArriba ? cur >= umbral : cur <= umbral;
      if (llegado) {
        const prev = niveles[i - paso];
        const den = prev - cur;
        const frac = den === 0 ? 0 : (prev - umbral) / den;
        return (i - paso) + paso * Math.max(0, Math.min(1, frac));
      }
    }
    return null;
  }

  function obtenerListaMarcadores(estado) {
    if (Array.isArray(estado.marcadores)) {
      return estado.marcadores;
    }
    if (estado.marcador && estado.marcador.activo) {
      const lista = [{ id: 1, tipo: 'M', indice: estado.marcador.indice || 315 }];
      if (estado.marcador.deltaActivo) {
        lista.push({ id: 2, tipo: 'D', indice: estado.marcador.deltaIndice || 255 });
      }
      return lista;
    }
    return [];
  }

  function dibujarLineaTraza(ctx, coords, color, ancho, alfa) {
    ctx.save();
    if (typeof alfa === 'number') {
      ctx.globalAlpha = alfa;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = ancho;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < coords.length; i++) {
      if (i === 0) ctx.moveTo(coords[i].x, coords[i].y);
      else ctx.lineTo(coords[i].x, coords[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Texto del aviso de sobrecarga: 'RF OVLD' (mezclador comprimido) o 'IF OVLD' (señal por encima
  // del nivel de referencia), o null. Solo en el modo Spectrum, que es el que usa el modelo de señal.
  function indicadorSobrecarga(estado) {
    if (!global.FSH4Senal || (estado.modo || 'SPECTRUM') !== 'SPECTRUM') return null;
    const r = rangoFisicoHz(estado);
    const s = global.FSH4Senal.sobrecarga(estado, r.inicio, r.fin);
    if (s.rf) return 'RF OVLD';
    if (s.if) return 'IF OVLD';
    return null;
  }

  function dibujarPantalla() {
    const canvas = document.getElementById('spectrumCanvas');
    const container = document.getElementById('grid-container');
    if (!canvas || !container) return;

    const estado = global.FSH4Estado ? global.FSH4Estado.obtener() : {
      referenciaDbm: -15.0,
      anchoCanalMhz: 3.84,
      spanMhz: 10,
      frecuenciaCentroGhz: 2.1,
      potenciaDbm: -3.7
    };

    // Ref Position (manual 5.2.2.1): linea de la reticula (0 abajo, 10 arriba) donde esta el Ref Level.
    // refDbm es el nivel de la linea superior, que es el que usan todas las conversiones nivel -> y.
    // Otros modos pueden aportar sus ejes (analizador de redes, DTF...) o dibujar su propia pantalla
    const fuente = fuenteModo(estado);
    const ejeY = fuente && typeof fuente.ejeY === 'function' ? fuente.ejeY(estado) : null;
    const ejeX = fuente && typeof fuente.ejeX === 'function' ? fuente.ejeX(estado) : null;

    const rangoTotalDb = ejeY ? ejeY.rango : (Number(estado.rangoVerticalDb) || 100.0);
    const refPos = ejeY ? (Number.isFinite(ejeY.refPos) ? Math.max(0, Math.min(10, ejeY.refPos)) : 10) : (Number.isFinite(Number(estado.refPosicion)) ? Math.max(0, Math.min(10, Number(estado.refPosicion))) : 10);
    const refDbm = ejeY ? ejeY.superior : Number(estado.referenciaDbm) + ((10 - refPos) / 10) * rangoTotalDb;
    const decimalesY = ejeY && Number.isFinite(ejeY.decimales) ? ejeY.decimales : 1;
    const chBwMhz = Math.max(0.01, Number(estado.anchoCanalMhz));
    const spanMhz = Math.max(0.01, Number(estado.spanMhz));
    const centerGhz = Number(estado.frecuenciaCentroGhz) || 2.1;
    const unidadEje = ejeY ? ejeY.unidad : U.unidadNivel(estado);
    const offsetVisual = ejeY ? 0 : offsetVisualDb(estado);
    const fmtX = ejeX && typeof ejeX.fmt === 'function' ? ejeX.fmt : formatearFrecuenciaCorta;

    const ctx = canvas.getContext('2d', { alpha: false });
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));

    const dpr = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));
    const targetW = w * dpr;
    const targetH = h * dpr;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const padLeft = 36;
    const padRight = 7;
    // Lista de marcadores encima del diagrama (manual 5.2.6.1 y 5.2.6.2): dos marcadores por fila.
    // Con View List desactivado solo se muestran los marcadores 1 y 2.
    const marcadoresEnLista = (fuente && typeof fuente.dibujar === 'function')
      ? []
      : obtenerListaMarcadores(estado).filter((m) => estado.verListaMarcadores !== false || m.id <= 2);
    const FILA_LISTA = 10;
    const altoLista = marcadoresEnLista.length ? Math.ceil(marcadoresEnLista.length / 2) * FILA_LISTA + 3 : 0;
    // Tabla de resultados de la medida activa (ACLR, SEM, armonicos), debajo de la lista de marcadores
    const Med = global.FSH4Medidas;
    const altoMedida = Med && !(fuente && typeof fuente.dibujar === 'function') ? Med.altoTabla(estado) : 0;
    const padTop = 7 + altoLista + altoMedida;
    const padBottom = 15;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;

    ctx.fillStyle = '#010610';
    ctx.fillRect(0, 0, w, h);

    // Modos con pantalla propia (medidor de potencia, receptor, resultados de modulacion...)
    if (fuente && typeof fuente.dibujar === 'function') {
      fuente.dibujar(ctx, { w, h, padLeft, padTop, plotW, plotH }, estado);
    } else {

    // 10 divisiones verticales: con 100 dB son 10 dB por division (manual 5.2.2.2)
    const cols = 10;
    const rows = 10;
    const pasoFilaDb = rangoTotalDb / rows;
    const filaRef = rows - refPos;

    ctx.strokeStyle = '#3f5068';
    ctx.lineWidth = 0.65;

    for (let i = 1; i < cols; i++) {
      const x = Math.round(padLeft + (plotW / cols) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
      ctx.stroke();
    }

    ctx.fillStyle = '#e6edf7';
    ctx.font = '500 8.2px "Liberation Sans Narrow", "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let j = 0; j <= rows; j++) {
      const y = Math.round(padTop + (plotH / rows) * j) + 0.5;
      if (j > 0 && j < rows) {
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();
      }

      // La linea del Ref Level lleva el triangulo en lugar del valor
      if (j !== filaRef && j <= rows) {
        const valorFila = refDbm - pasoFilaDb * j;
        ctx.fillText((valorFila + offsetVisual).toFixed(decimalesY), padLeft - 4.5, y);
      }
    }

    ctx.strokeStyle = '#607594';
    ctx.lineWidth = 0.85;
    ctx.strokeRect(
      Math.round(padLeft) + 0.5,
      Math.round(padTop) + 0.5,
      Math.round(plotW),
      Math.round(plotH)
    );

    const refY = Math.round(padTop + (plotH / rows) * filaRef) + 0.5;
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(padLeft - 0.5, refY);
    ctx.lineTo(padLeft - 5.5, refY - 3);
    ctx.lineTo(padLeft - 5.5, refY + 3);
    ctx.closePath();
    ctx.fill();

    const relacionCanal = Math.max(0.02, Math.min(0.95, chBwMhz / spanMhz));
    const chHalfSpan = relacionCanal / 2;
    const chLeftX = Math.round(padLeft + plotW * (0.5 - chHalfSpan)) + 0.5;
    const chRightX = Math.round(padLeft + plotW * (0.5 + chHalfSpan)) + 0.5;

    if (estado.modoOperacion === 'Channel Power' && estado.mostrarLimitesCanal !== false) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 0.85;
      [chLeftX, chRightX].forEach((cx) => {
        ctx.beginPath();
        ctx.moveTo(cx, padTop + 1);
        ctx.lineTo(cx, padTop + plotH - 1);
        ctx.stroke();
      });
    }

    const spanGhz = spanMhz / 1000;
    const offsetGhz = (Number(estado.freqOffsetMhz) || 0) / 1000;
    const startGhzFis = Math.max(0.0001, centerGhz - spanGhz / 2);
    const stopGhzFis = Math.min(3.6, centerGhz + spanGhz / 2);
    // Eje X: frecuencia (con Freq Offset) o el que aporte el modo (p. ej. distancia en DTF)
    const startGhz = ejeX ? ejeX.inicio : startGhzFis + offsetGhz;
    const centerDisplayGhz = ejeX ? (ejeX.inicio + ejeX.fin) / 2 : centerGhz + offsetGhz;
    const stopGhz = ejeX ? ejeX.fin : stopGhzFis + offsetGhz;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 7.6px "Liberation Sans Narrow", "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
    ctx.textBaseline = 'top';
    const labelY = padTop + plotH + 2.5;

    ctx.textAlign = 'left';
    ctx.fillText(fmtX(startGhz), padLeft, labelY);

    ctx.textAlign = 'center';
    ctx.fillText(fmtX(centerDisplayGhz), padLeft + plotW / 2, labelY);

    ctx.textAlign = 'right';
    ctx.fillText(fmtX(stopGhz), padLeft + plotW, labelY);

    function nivelesACoords(nivelesArray) {
      const pts = new Array(nivelesArray.length);
      for (let i = 0; i < nivelesArray.length; i++) {
        const normX = i / (nivelesArray.length - 1);
        const x = padLeft + normX * plotW;
        const levelDb = nivelesArray[i];
        const normY = (refDbm - levelDb) / rangoTotalDb;
        const y = padTop + Math.max(0.015, Math.min(0.985, normY)) * plotH;
        pts[i] = { x, y, levelDb, normX };
      }
      return pts;
    }

    // Posicion vertical de un nivel en dBm; null si queda fuera de la pantalla
    function yDeNivel(levelDb) {
      const normY = (refDbm - levelDb) / rangoTotalDb;
      if (normY < 0 || normY > 1) return null;
      return padTop + normY * plotH;
    }

    if (estado.mostrarMemoria && Array.isArray(estado.trazaMemoria) && estado.trazaMemoria.length === 631) {
      const memCoords = nivelesACoords(estado.trazaMemoria);
      dibujarLineaTraza(ctx, memCoords, '#f8fafc', 0.95, 0.9);
    }

    if (estado.mostrarTrace2) {
      // Traza 2: ultimo barrido sin acumular (Clear/Write)
      const t2Niveles = trazaCruda(estado);
      const t2Coords = t2Niveles ? nivelesACoords(t2Niveles) : [];
      dibujarLineaTraza(ctx, t2Coords, '#4ade80', 0.9, 0.85);
    }

    const nivelesDb = calcularTraza(estado);
    const tracePoints = nivelesDb.length;
    const coords = nivelesACoords(nivelesDb);

    // Auto Peak (manual 5.2.5.2): en cada pixel se ven el maximo y el minimo, unidos en zigzag;
    // con ruido la traza se ensancha tanto como fluctua la señal.
    const minimos = cache.minimos && cache.minimos.length === tracePoints &&
      (!estado.traceMath || estado.traceMath === 'Off') && estado.modoTraza !== 'View'
      ? nivelesACoords(cache.minimos) : null;
    const trazo = minimos
      ? coords.reduce((acc, c, i) => { acc.push(c, { x: c.x, y: minimos[i].y }); return acc; }, [])
      : coords;
    dibujarLineaTraza(ctx, trazo, '#fde047', 2.1, 0.22);
    dibujarLineaTraza(ctx, trazo, '#fde047', 1.05, 1.0);

    // Limit lines (manual 5.2.8): lineas rojas; la traza se pinta de rojo donde viola el limite
    const chequeo = comprobarLimites(estado, nivelesDb);
    if (estado.limitesOn !== false) {
      [estado.limiteSupDbm, estado.limiteInfDbm].forEach((nivel) => {
        if (typeof nivel !== 'number') return;
        const y = yDeNivel(nivel);
        if (y === null) return;
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(padLeft + 1, Math.round(y) + 0.5);
        ctx.lineTo(padLeft + plotW - 1, Math.round(y) + 0.5);
        ctx.stroke();
        ctx.restore();
      });
    }
    if (chequeo) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 1; i < coords.length; i++) {
        if (chequeo.viola[i] || chequeo.viola[i - 1]) {
          ctx.moveTo(coords[i - 1].x, coords[i - 1].y);
          ctx.lineTo(coords[i].x, coords[i].y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    if (estado && typeof estado === 'object') {
      estado.limiteResultado = chequeo ? (chequeo.fallo ? 'Fail' : 'Pass') : null;
    }

    // Display line (manual 5.2.7): linea azul horizontal, sin comprobacion de limites
    if (estado.displayLineActiva) {
      const yDl = yDeNivel(Number(estado.displayLineDbm));
      if (yDl !== null) {
        ctx.save();
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(padLeft + 1, Math.round(yDl) + 0.5);
        ctx.lineTo(padLeft + plotW - 1, Math.round(yDl) + 0.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Search Limits (manual 5.2.6.7): dos lineas verticales rojas del rango de busqueda
    if (estado.busquedaLimitesOn) {
      [typeof estado.busquedaInfGhz === 'number' ? estado.busquedaInfGhz : startGhz,
       typeof estado.busquedaSupGhz === 'number' ? estado.busquedaSupGhz : stopGhz].forEach((f) => {
        const normX = (f - startGhz) / (stopGhz - startGhz);
        if (!(normX >= 0 && normX <= 1)) return;
        const x = Math.round(padLeft + normX * plotW) + 0.5;
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, padTop + 1);
        ctx.lineTo(x, padTop + plotH - 1);
        ctx.stroke();
        ctx.restore();
      });
    }

    if (estado.triggerFuente === 'Trace Video') {
      const pct = Math.max(5, Math.min(95, Number(estado.triggerVideoPct) || 50));
      const trigY = padTop + (1 - pct / 100) * plotH;
      ctx.save();
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 0.85;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(padLeft + 1, trigY);
      ctx.lineTo(padLeft + plotW - 1, trigY);
      ctx.stroke();
      ctx.restore();
    }

    // Lineas, mascara y tabla de la medida activa (js/medidas.js)
    if (Med) {
      const rf = rangoFisicoHz(estado);
      Med.dibujar(ctx, {
        w, padLeft, padTop, plotW, plotH, tablaY: 1 + altoLista, tablaH: altoMedida,
        xDeHz: (fHz) => padLeft + ((fHz - rf.inicio) / Math.max(1, rf.fin - rf.inicio)) * plotW,
        yDeNivel: (nivel, acotado) => {
          const normY = (refDbm - nivel) / rangoTotalDb;
          if (!acotado && (normY < 0 || normY > 1)) return null;
          return padTop + Math.max(0, Math.min(1, normY)) * plotH;
        }
      }, estado, nivelesDb);
    }

    const listaMarcadores = obtenerListaMarcadores(estado);
    const m1 = listaMarcadores.find((m) => m.id === 1) || listaMarcadores[0];
    const idxActivo = Number(estado.marcadorActivoId) || (m1 ? m1.id : 1);

    // Etiqueta de un marcador: roja la del marcador activo, blanca las demas (manual 5.2.6.1)
    const FUENTE_LISTA = '700 7.8px "Liberation Sans Narrow", "Arial Narrow", Arial, sans-serif';
    function etiquetaMarcador(texto, xc, yc, activo) {
      ctx.fillStyle = activo ? '#dc2626' : '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(xc, yc, 8, 4.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = activo ? '#ffffff' : '#0f172a';
      ctx.font = FUENTE_LISTA;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(texto, xc, yc + 0.3);
    }

    if (listaMarcadores.length > 0) {
      const entradas = [];

      ctx.save();
      listaMarcadores.forEach((m, pos) => {
        const idx = Math.max(0, Math.min(tracePoints - 1, Number(m.indice) || 0));
        const pt = coords[idx];
        const freqGhz = startGhz + pt.normX * (stopGhz - startGhz);
        const esDelta = m.tipo === 'D' && m.id > 1 && m1;
        const esSeleccionado = m.id === idxActivo;
        const esDeltaM = m.tipo === 'D' && m.id > 1 && m1;
        const contado = estado.funcCountId === m.id && !esDeltaM && !ejeX;
        // Con el contador de frecuencia el simbolo cambia de M1 a C (manual 5.2.6.8)
        const etiqueta = contado ? 'C' : `${m.tipo === 'D' ? 'D' : 'M'}${m.id}`;

        // Marcador: linea azul continua; delta marker: linea azul discontinua (manual 5.2.6.1)
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = esSeleccionado ? 1.0 : 0.8;
        ctx.setLineDash(esDelta ? [2, 2] : []);
        ctx.beginPath();
        ctx.moveTo(pt.x, padTop + 1);
        ctx.lineTo(pt.x, padTop + plotH - 1);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
        ctx.fill();

        etiquetaMarcador(etiqueta, pt.x, padTop + 7 + pos * 10, esSeleccionado);

        // Lista desactivada: solo los marcadores 1 y 2 (manual 5.2.6.2)
        if (!(estado.verListaMarcadores !== false || m.id <= 2)) return;

        let fTxt;
        let nTxt;
        if (esDelta) {
          // Delta marker: frecuencia y nivel relativos a M1; el nivel siempre en dB
          const idx1 = Math.max(0, Math.min(tracePoints - 1, Number(m1.indice) || 0));
          const pt1 = coords[idx1];
          const freq1Ghz = startGhz + pt1.normX * (stopGhz - startGhz);
          const dif = freqGhz - freq1Ghz;
          fTxt = ejeX ? `${dif < 0 ? '-' : ''}${fmtX(Math.abs(dif))}` : formatearFrecuenciaMarcador(dif);
          nTxt = `${(pt.levelDb - pt1.levelDb).toFixed(2)} dB`;
          if (estado.funcNoiseId === m.id) {
            const dens = densidadRuidoDbmHz(estado, nivelesDb, idx, startGhz * 1e9, stopGhz * 1e9);
            if (dens !== null) nTxt = `${(dens - pt1.levelDb).toFixed(2)} dBc/Hz`;
          }
        } else {
          if (contado) {
            // Lectura del contador en MHz con la resolucion elegida (0.1 Hz o 0.1 mHz)
            const pasoHz = ((stopGhz - startGhz) * 1e9) / Math.max(1, tracePoints - 1);
            const ruido01 = Math.abs(pt.levelDb * 1000.37) % 1;
            const fHz = contarFrecuenciaHz(estado, freqGhz * 1e9, pasoHz, ruido01);
            fTxt = `${(fHz / 1e6).toFixed(estado.funcCountRes === 'High' ? 10 : 7)} MHz`;
          } else {
            fTxt = ejeX ? fmtX(freqGhz) : formatearFrecuenciaMarcador(freqGhz);
          }
          nTxt = `${(pt.levelDb + offsetVisual).toFixed(2)} ${unidadEje}`;
          if (estado.funcNoiseId === m.id) {
            const dens = densidadRuidoDbmHz(estado, nivelesDb, idx, startGhz * 1e9, stopGhz * 1e9);
            if (dens !== null) nTxt = `${dens.toFixed(2)} dBm/Hz`;
          }
        }
        entradas.push({ etiqueta, fTxt, nTxt, activo: esSeleccionado, orden: m.id });
      });

      // Lista de marcadores encima del diagrama: dos por fila, ordenados por numero
      entradas.sort((a, b) => a.orden - b.orden);
      ultimaListaMarcadores = entradas.map((e) => ({ etiqueta: e.etiqueta, frecuencia: e.fTxt, nivel: e.nTxt, activo: e.activo }));
      if (entradas.length) {
        ctx.fillStyle = '#0b2447';
        ctx.fillRect(1, 1, w - 2, altoLista);
        const colW = (w - 4) / 2;
        // Separa "947.4603 MHz" en numero y unidad
        const partir = (txt) => {
          const k = txt.lastIndexOf(' ');
          return k > 0 ? [txt.slice(0, k), txt.slice(k + 1)] : [txt, ''];
        };
        // Columnas compactas: cada una mide lo que su texto mas largo, y siguen alineadas entre filas
        ctx.font = FUENTE_LISTA;
        const partes = entradas.map((e) => ({ f: partir(e.fTxt), n: partir(e.nTxt) }));
        const ancho = (sel) => Math.max(...partes.map((p) => ctx.measureText(sel(p)).width));
        const wFreq = ancho((p) => p.f[0]);
        const wUnidadF = ancho((p) => p.f[1]);
        const wNivel = ancho((p) => p.n[0]);
        const xFreq = 22 + wFreq;                 // borde derecho del numero de frecuencia
        const xUnidadF = xFreq + 3;
        const xNivel = xUnidadF + wUnidadF + 8 + wNivel;
        const xUnidadN = xNivel + 3;
        entradas.forEach((e, i) => {
          const x0 = 3 + (i % 2) * colW;
          const yc = 2.5 + Math.floor(i / 2) * FILA_LISTA + FILA_LISTA / 2;
          etiquetaMarcador(e.etiqueta, x0 + 9, yc, e.activo);
          const p = partes[i];
          ctx.fillStyle = '#f8fafc';
          ctx.font = FUENTE_LISTA;
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'right';
          ctx.fillText(p.f[0], x0 + xFreq, yc);
          ctx.fillText(p.n[0], x0 + xNivel, yc);
          ctx.textAlign = 'left';
          ctx.fillText(p.f[1], x0 + xUnidadF, yc);
          ctx.fillText(p.n[1], x0 + xUnidadN, yc);
        });
      }
      ctx.restore();
    }
    // n dB Down (manual 5.2.6.8): dos marcadores temporales a izquierda y derecha de M1
    let filaNdb = null;
    if (estado.ndbActivo && m1) {
      const n = Number(estado.ndbDb) || 3;
      const idx1 = Math.max(0, Math.min(tracePoints - 1, Number(m1.indice) || 0));
      const nivel1 = nivelesDb[idx1];
      const umbral = nivel1 - n;
      const porArriba = n < 0;
      const izq = cruceUmbral(nivelesDb, idx1, -1, umbral, porArriba);
      const der = cruceUmbral(nivelesDb, idx1, 1, umbral, porArriba);
      [izq, der].forEach((ix) => {
        if (ix === null) return;
        const x = Math.round(padLeft + (ix / (tracePoints - 1)) * plotW) + 0.5;
        ctx.save();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(x, padTop + 1);
        ctx.lineTo(x, padTop + plotH - 1);
        ctx.stroke();
        ctx.restore();
      });
      let bwTxt = '---';
      if (izq !== null && der !== null) {
        bwTxt = fmtX(((der - izq) / (tracePoints - 1)) * (stopGhz - startGhz));
      }
      filaNdb = { texto: `${n < 0 ? 'n dB Up' : 'n dB Down'}: ${Math.abs(n).toFixed(1)} dB  BW: ${bwTxt}`, color: '#fde68a' };
    }

    // Tabla de posicion de la display line y mensaje Pass/Fail (manual 5.2.7 y 5.2.8.2)
    {
      const filas = [];
      if (filaNdb) filas.push(filaNdb);
      // Demodulador del marcador (manual 5.2.6.8)
      if (!ejeY && (estado.funcDemod === 'AM' || estado.funcDemod === 'FM') && global.FSH4Demodulador && global.FSH4Demodulador.disponible(estado)) {
        const tiempo = estado.spanCero ? 'continuous' : `${Number(estado.demodTiempoMs) / 1000 >= 1 ? +(Number(estado.demodTiempoMs) / 1000).toFixed(1) + ' s' : Number(estado.demodTiempoMs) + ' ms'}`;
        filas.push({ texto: `${estado.funcDemod} Demod  Vol ${Number(estado.demodVolumenPct)} %  Time ${tiempo}`, color: '#a5f3fc' });
      }
      // Nombre del transductor activo (manual 5.4)
      if (!ejeY && global.FSH4Transductores && global.FSH4Transductores.activo(estado)) {
        filas.push({ texto: `TDF: ${global.FSH4Transductores.rotulo(estado)}`, color: '#fde047' });
      }
      if (estado.displayLineActiva) {
        filas.push({
          texto: `Display Line: ${(Number(estado.displayLineDbm) + offsetVisual).toFixed(1)} ${unidadEje}`,
          color: '#93c5fd'
        });
      }
      if (chequeo) {
        filas.push({
          texto: `Limit Check: ${chequeo.fallo ? 'Fail' : 'Pass'}`,
          color: chequeo.fallo ? '#fca5a5' : '#86efac'
        });
      }
      if (filas.length) {
        ctx.save();
        ctx.font = '600 7px "Liberation Sans Narrow", "Arial Narrow", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const filaH = 10;
        const baseY = padTop + plotH - 4 - filas.length * filaH;
        filas.forEach((f, i) => {
          const anchoTxt = ctx.measureText(f.texto).width + 8;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.fillRect(padLeft + 4, baseY + i * filaH, anchoTxt, filaH - 1);
          ctx.fillStyle = f.color;
          ctx.fillText(f.texto, padLeft + 8, baseY + i * filaH + filaH / 2 - 0.5);
        });
        ctx.restore();
      }
    }
    } // fin de la pantalla de traza (modos sin pantalla propia)

    // Aviso de sobrecarga en el diagrama (solo en el analizador de espectro)
    const ovl = indicadorSobrecarga(estado);
    if (ovl) {
      ctx.save();
      ctx.font = 'bold 7.2px Arial, sans-serif';
      const anchoOvl = ctx.measureText(ovl).width + 8;
      ctx.fillStyle = 'rgba(185, 28, 28, 0.95)';
      ctx.fillRect(padLeft + 3, padTop + 3, anchoOvl, 10.5);
      ctx.fillStyle = '#fee2e2';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ovl, padLeft + 7, padTop + 8.4);
      ctx.restore();
    }

    if (estado.estadoBarridoTexto || estado.modoBarrido === 'Single') {
      const badge = estado.estadoBarridoTexto || 'Single Sweep (Hold)';
      ctx.save();
      ctx.fillStyle = 'rgba(20, 83, 45, 0.92)';
      ctx.fillRect(padLeft + plotW - (badge.length * 4.2 + 10), padTop + 3, badge.length * 4.2 + 8, 10.5);
      ctx.fillStyle = '#dcfce7';
      ctx.font = 'bold 6.8px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, padLeft + plotW - 6, padTop + 8.4);
      ctx.restore();
    }

    if (estado.subdesplegable && Array.isArray(estado.subdesplegable.opciones)) {
      const sub = estado.subdesplegable;
      const itemH = 11;
      const headerH = 11;
      ctx.font = '500 7px Arial, sans-serif';
      const boxW = Math.max(78, ...sub.opciones.map((op) => Math.ceil(ctx.measureText(op).width) + 12));
      const boxH = headerH + sub.opciones.length * itemH + 2;
      const boxX = padLeft + plotW - boxW - 4;
      const boxY = padTop + plotH - boxH - 4;

      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(boxX + 1, boxY + 1, boxW - 2, headerH - 1);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 7px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(sub.titulo || 'Menu', boxX + 5, boxY + headerH / 2 + 0.5);

      const rectsOpciones = [];
      sub.opciones.forEach((op, idxOp) => {
        const yOp = boxY + headerH + idxOp * itemH;
        const esSel = idxOp === Number(sub.indiceSeleccionado);

        if (esSel) {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(boxX + 1, yOp, boxW - 2, itemH);
        } else if (idxOp % 2 === 1) {
          ctx.fillStyle = '#172033';
          ctx.fillRect(boxX + 1, yOp, boxW - 2, itemH);
        }

        ctx.fillStyle = esSel ? '#ffffff' : '#e2e8f0';
        ctx.font = (esSel ? 'bold ' : '500 ') + '7px Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(op, boxX + 5, yOp + itemH / 2 + 0.5);

        rectsOpciones.push({ idx: idxOp, x: boxX, y: yOp, w: boxW, h: itemH });
      });

      canvas._subdesplegableRects = rectsOpciones;
      ctx.restore();
    } else {
      canvas._subdesplegableRects = null;
    }

    if (estado.dialogo) dibujarDialogo(ctx, estado.dialogo, w, h);

    if (!canvas._clickSubdesplegableBound) {
      canvas._clickSubdesplegableBound = true;
      canvas.addEventListener('click', function (ev) {
        const rects = canvas._subdesplegableRects;
        if (!Array.isArray(rects) || !rects.length || !global.FSH4Menus) return;
        const r = canvas.getBoundingClientRect();
        const xClick = ev.clientX - r.left;
        const yClick = ev.clientY - r.top;
        const hit = rects.find(
          (item) => xClick >= item.x && xClick <= item.x + item.w && yClick >= item.y && yClick <= item.y + item.h
        );
        if (hit && typeof global.FSH4Menus.seleccionarOpcionDesplegable === 'function') {
          global.FSH4Menus.seleccionarOpcionDesplegable(hit.idx);
        }
      });
    }

    ctx.restore();
  }

  // Cuadro de dialogo del asistente de calibracion, centrado sobre el diagrama
  function dibujarDialogo(ctx, d, w, h) {
    const lineas = (d.lineas || []).slice();
    ctx.save();
    ctx.font = '500 7px Arial, sans-serif';
    const anchoTxt = Math.max(ctx.measureText(d.titulo || '').width + 10, ...lineas.concat(d.error ? [d.error] : []).map((t) => ctx.measureText(t).width));
    const boxW = Math.min(w - 20, Math.max(150, anchoTxt + 16));
    const boxH = 15 + lineas.length * 10 + (d.error ? 13 : 0) + 6;
    const x = Math.round((w - boxW) / 2);
    const y = Math.round((h - boxH) / 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    ctx.fillRect(x, y, boxW, boxH);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x + 0.5, y + 0.5, boxW - 1, boxH - 1);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(x + 1, y + 1, boxW - 2, 11);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 7px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.titulo || 'Calibration', x + 6, y + 6.8);
    ctx.font = '500 7px Arial, sans-serif';
    lineas.forEach((t, i) => {
      ctx.fillStyle = /^Warning/.test(t) ? '#fbbf24' : '#e2e8f0';
      ctx.fillText(t, x + 8, y + 20 + i * 10);
    });
    if (d.error) {
      const ye = y + 20 + lineas.length * 10 + 2;
      ctx.fillStyle = 'rgba(185, 28, 28, 0.95)';
      ctx.fillRect(x + 5, ye - 5.5, boxW - 10, 11);
      ctx.fillStyle = '#fee2e2';
      ctx.font = 'bold 6.8px Arial, sans-serif';
      ctx.fillText(d.error, x + 9, ye);
    }
    ctx.restore();
  }

  // ---------- Dibujo protegido ----------
  // Un error al dibujar (p. ej. en la pantalla de un modo) no debe congelar el simulador:
  // se reinicia el contexto del canvas (la pila de save() queda vacia), se muestra el error
  // en la pantalla y se registra en la consola una sola vez por mensaje distinto.
  let errorDibujo = null;         // { mensaje, pila, veces }

  function renderSpectrumDisplay() {
    try {
      dibujarPantalla();
    } catch (e) {
      const mensaje = (e && e.message) || String(e);
      if (!errorDibujo || errorDibujo.mensaje !== mensaje) {
        errorDibujo = { mensaje, pila: (e && e.stack) || '', veces: 0 };
        if (global.console) global.console.error('FSH4: error al dibujar la pantalla', e);
      }
      errorDibujo.veces += 1;
      pintarAvisoError(mensaje);
    }
  }

  function pintarAvisoError(mensaje) {
    const canvas = document.getElementById('spectrumCanvas');
    if (!canvas) return;
    try {
      canvas.width = canvas.width;   // reinicia estado, transformacion y pila del contexto
      const ctx = canvas.getContext('2d', { alpha: false });
      const dpr = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = canvas.width / dpr;
      ctx.fillStyle = '#010610';
      ctx.fillRect(0, 0, w, canvas.height / dpr);
      ctx.fillStyle = '#f87171';
      ctx.font = '600 10px "Liberation Sans Narrow", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Display error', w / 2, 40);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '400 9px "Liberation Sans Narrow", Arial, sans-serif';
      ctx.fillText(String(mensaje).slice(0, 90), w / 2, 56);
      ctx.restore();
    } catch (e2) {
      // Si ni siquiera se puede avisar, no hay nada mas que hacer aqui
    }
  }

  // Numeracion de capturas "Screenshot####" desde 0000 (manual 3.6)
  let contadorCapturas = 0;

  function descargarCapturaPng(formato) {
    const esJpg = String(formato || '').toUpperCase() === 'JPG';
    const mime = esJpg ? 'image/jpeg' : 'image/png';
    const display = document.getElementById('fsh4-display');
    const spectrumCanvas = document.getElementById('spectrumCanvas');
    if (!display || !spectrumCanvas) return false;

    const dRect = display.getBoundingClientRect();
    const w = Math.max(1, Math.round(dRect.width));
    const h = Math.max(1, Math.round(dRect.height));
    const scale = 2;

    const out = document.createElement('canvas');
    out.width = w * scale;
    out.height = h * scale;
    const ctx = out.getContext('2d');
    if (!ctx) return false;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#020814';
    ctx.fillRect(0, 0, w, h);

    function relBox(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left - dRect.left, y: r.top - dRect.top, w: r.width, h: r.height };
    }

    function texto(el) {
      return el ? el.textContent.trim() : '';
    }

    const fontInst = '"Liberation Sans Narrow", "Arial Narrow", "Roboto Condensed", Arial, sans-serif';

    // 1. Topbar
    const topbar = display.querySelector('.lcd-topbar');
    const tb = relBox(topbar);
    if (tb) {
      ctx.fillStyle = '#040e20';
      ctx.fillRect(tb.x, tb.y, tb.w, tb.h);
      ctx.strokeStyle = '#162e52';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tb.x, tb.y + tb.h - 0.5);
      ctx.lineTo(tb.x + tb.w, tb.y + tb.h - 0.5);
      ctx.stroke();

      const modoTxt = texto(topbar.querySelector('div > span:first-child'));
      const stdTxt = texto(topbar.querySelector('.std-name'));
      ctx.font = `500 10px ${fontInst}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#48c9f8';
      ctx.fillText(modoTxt, tb.x + 6, tb.y + tb.h / 2);
      const modoW = ctx.measureText(modoTxt).width;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(stdTxt, tb.x + 16 + modoW, tb.y + tb.h / 2);

      const sysSpans = topbar.querySelectorAll('.sys-info > span');
      const fechaHora = `${texto(sysSpans[0])}  ${texto(sysSpans[1])}`.trim();
      ctx.font = `400 9.5px ${fontInst}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(fechaHora, tb.x + tb.w - 28, tb.y + tb.h / 2);

      const batX = tb.x + tb.w - 22;
      const batY = tb.y + (tb.h - 8) / 2;
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(batX + 0.5, batY + 0.5, 14, 7);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(batX + 2, batY + 2, 10, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(batX + 15, batY + 2, 2, 4);
    }

    // 2. Cabecera hardware RF
    const hwHeader = display.querySelector('.lcd-hw-header');
    const hb = relBox(hwHeader);
    if (hb) {
      ctx.fillStyle = '#f4f6f9';
      ctx.fillRect(hb.x, hb.y, hb.w, hb.h);
      ctx.strokeStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(hb.x, hb.y + hb.h - 0.5);
      ctx.lineTo(hb.x + hb.w, hb.y + hb.h - 0.5);
      ctx.stroke();

      // Rombo R/S
      const cxLogo = hb.x + 15;
      const cyLogo = hb.y + hb.h / 2;
      ctx.save();
      ctx.translate(cxLogo, cyLogo);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = '#16347a';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-6, -6, 12, 12);
      ctx.restore();
      ctx.fillStyle = '#16347a';
      ctx.font = `700 6px ${fontInst}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('R/S', cxLogo, cyLogo + 0.5);

      const cols = hwHeader.querySelectorAll(':scope > div');
      const r1Y = hb.y + hb.h * 0.29;
      const r2Y = hb.y + hb.h * 0.72;
      ctx.font = `500 9px ${fontInst}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0b1220';

      if (cols[1]) {
        const c1 = relBox(cols[1]);
        // Ref y Att pueden llevar punto rojo (span .red-dot dentro del texto)
        const dibujarLineaHw = (id, y) => {
          const el = document.getElementById(id);
          let x = c1.x;
          if (el && el.querySelector('.red-dot')) {
            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.arc(x + 2.5, y, 2.2, 0, Math.PI * 2);
            ctx.fill();
            x += 7;
          }
          ctx.fillStyle = '#0b1220';
          ctx.fillText(texto(el), x, y);
        };
        dibujarLineaHw('hw-ref', r1Y);
        dibujarLineaHw('hw-att', r2Y);
      }
      if (cols[2]) {
        const c2 = relBox(cols[2]);
        const dotRbw = document.getElementById('dot-rbw');
        let offX = 0;
        if (dotRbw && dotRbw.style.visibility !== 'hidden') {
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.arc(c2.x + 2.5, r1Y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          offX = 7;
        }
        ctx.fillStyle = '#0b1220';
        ctx.fillText(texto(document.getElementById('hw-rbw')), c2.x + offX, r1Y);
        ctx.fillText(texto(document.getElementById('hw-vbw')), c2.x, r2Y);
      }
      if (cols[3]) {
        const c3 = relBox(cols[3]);
        const dotSwt = document.getElementById('dot-swt');
        let xLine1 = c3.x;
        if (dotSwt && dotSwt.style.visibility !== 'hidden') {
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.arc(xLine1 + 2.5, r1Y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          xLine1 += 7;
        }
        ctx.fillStyle = '#0b1220';
        const swtTxt = texto(document.getElementById('hw-swt'));
        ctx.fillText(swtTxt, xLine1, r1Y);
        xLine1 += ctx.measureText(swtTxt).width + 8;
        ctx.fillText(texto(document.getElementById('hw-trace')), xLine1, r1Y);

        let xLine2 = c3.x;
        const trigTxt = texto(document.getElementById('hw-trig'));
        ctx.fillText(trigTxt, xLine2, r2Y);
        xLine2 += ctx.measureText(trigTxt).width + 8;
        const dotDet = document.getElementById('dot-detect');
        if (dotDet && dotDet.style.visibility !== 'hidden') {
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.arc(xLine2 + 2.5, r2Y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          xLine2 += 7;
        }
        ctx.fillStyle = '#0b1220';
        ctx.fillText(texto(document.getElementById('hw-detect')), xLine2, r2Y);
      }
    }

    // 3. Banner azul de potencia
    const banner = display.querySelector('.lcd-power-banner');
    const pb = relBox(banner);
    if (pb && pb.w > 0 && pb.h > 0) {
      const grad = ctx.createLinearGradient(0, pb.y, 0, pb.y + pb.h);
      grad.addColorStop(0, '#0b3888');
      grad.addColorStop(1, '#07255e');
      ctx.fillStyle = grad;
      ctx.fillRect(pb.x, pb.y, pb.w, pb.h);

      const pillEl = banner.querySelector('.power-pill');
      const unitEl = banner.querySelector('.power-unit');
      const bwEl = banner.querySelector('.ch-bw-info');

      ctx.fillStyle = '#ffffff';
      ctx.font = `500 13px ${fontInst}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('Power:', pb.x + 8, pb.y + pb.h / 2);

      const pillBox = relBox(pillEl);
      if (pillBox) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(pillBox.x, pillBox.y, pillBox.w, pillBox.h, 8);
        ctx.fill();
        ctx.fillStyle = '#071020';
        ctx.font = `600 13.5px ${fontInst}`;
        ctx.textAlign = 'center';
        ctx.fillText(texto(pillEl), pillBox.x + pillBox.w / 2, pillBox.y + pillBox.h / 2 + 0.5);
      }

      const unitBox = relBox(unitEl);
      if (unitBox) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `500 12px ${fontInst}`;
        ctx.textAlign = 'left';
        ctx.fillText(texto(unitEl), unitBox.x, pb.y + pb.h / 2);
      }

      ctx.fillStyle = '#e0f2fe';
      ctx.font = `400 9.5px ${fontInst}`;
      ctx.textAlign = 'right';
      ctx.fillText(texto(bwEl), pb.x + pb.w - 8, pb.y + pb.h / 2);
    }

    // 4. Canvas del espectro + overlay de entrada
    const grid = relBox(document.getElementById('grid-container'));
    if (grid) {
      ctx.drawImage(spectrumCanvas, grid.x, grid.y, grid.w, grid.h);
    }

    const overlay = display.querySelector('.lcd-input-overlay');
    if (overlay && overlay.style.display !== 'none') {
      const ob = relBox(overlay);
      if (ob && ob.w > 0) {
        ctx.fillStyle = '#c8102e';
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 3);
        ctx.fill();
        ctx.stroke();

        const lbl = overlay.querySelector('span');
        const valEl = overlay.querySelector('.lcd-input-value');
        ctx.fillStyle = '#ffffff';
        ctx.font = `500 9.5px ${fontInst}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(texto(lbl), ob.x + 7, ob.y + ob.h / 2);

        const vb = relBox(valEl);
        if (vb) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(vb.x, vb.y, vb.w, vb.h, 6);
          ctx.fill();
          ctx.fillStyle = '#09111e';
          ctx.font = `600 9.5px ${fontInst}`;
          ctx.textAlign = 'center';
          ctx.fillText(texto(valEl), vb.x + vb.w / 2, vb.y + vb.h / 2);
        }
      }
    }

    // 5. Pie de frecuencia
    const footer = display.querySelector('.lcd-freq-footer');
    const fb = relBox(footer);
    if (fb) {
      ctx.fillStyle = '#010610';
      ctx.fillRect(fb.x, fb.y, fb.w, fb.h);
      ctx.strokeStyle = '#162234';
      ctx.beginPath();
      ctx.moveTo(fb.x, fb.y + 0.5);
      ctx.lineTo(fb.x + fb.w, fb.y + 0.5);
      ctx.stroke();

      const fSpans = footer.querySelectorAll('span');
      ctx.fillStyle = '#f1f5f9';
      ctx.font = `500 9.5px ${fontInst}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(texto(fSpans[0]), fb.x + 8, fb.y + fb.h / 2);
      ctx.textAlign = 'right';
      ctx.fillText(texto(fSpans[1]), fb.x + fb.w - 8, fb.y + fb.h / 2);
    }

    // 6. Barra de softkeys
    const skBar = display.querySelector('.lcd-softkey-bar');
    const sb = relBox(skBar);
    if (sb) {
      ctx.fillStyle = '#070a10';
      ctx.fillRect(sb.x, sb.y, sb.w, sb.h);

      skBar.querySelectorAll('.softkey-tab').forEach((tab) => {
        const tbBox = relBox(tab);
        if (!tbBox) return;
        const activa = tab.classList.contains('active-red');
        const g = ctx.createLinearGradient(0, tbBox.y, 0, tbBox.y + tbBox.h);
        if (activa) {
          g.addColorStop(0, '#dc143c');
          g.addColorStop(1, '#990f2b');
        } else {
          g.addColorStop(0, '#4b525e');
          g.addColorStop(1, '#262a31');
        }
        ctx.fillStyle = g;
        ctx.strokeStyle = activa ? '#fb7185' : '#646b78';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tbBox.x + 0.5, tbBox.y + 0.5, tbBox.w - 1, tbBox.h - 1, 2);
        ctx.fill();
        ctx.stroke();

        const lineas = tab.innerText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        ctx.fillStyle = activa ? '#ffffff' : '#f1f5f9';
        ctx.font = `500 8.5px ${fontInst}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (lineas.length <= 1) {
          ctx.fillText(lineas[0] || '', tbBox.x + tbBox.w / 2, tbBox.y + tbBox.h / 2);
        } else {
          ctx.fillText(lineas[0], tbBox.x + tbBox.w / 2, tbBox.y + tbBox.h / 2 - 4.5);
          ctx.fillText(lineas[1], tbBox.x + tbBox.w / 2, tbBox.y + tbBox.h / 2 + 4.5);
        }
      });
    }

    const nombreArchivo = `Screenshot${String(contadorCapturas).padStart(4, '0')}.${esJpg ? 'jpg' : 'png'}`;
    contadorCapturas += 1;

    function dispararDescarga(url, esObjectUrl) {
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (esObjectUrl) {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }

    if (out.toBlob) {
      out.toBlob((blob) => {
        if (blob) {
          dispararDescarga(URL.createObjectURL(blob), true);
        } else {
          dispararDescarga(out.toDataURL(mime, 0.92), false);
        }
      }, mime, 0.92);
    } else {
      dispararDescarga(out.toDataURL(mime, 0.92), false);
    }

    return true;
  }

  function programarBarridoContinuo() {
    if (temporizadorBarrido) {
      clearTimeout(temporizadorBarrido);
    }
    const estado = global.FSH4Estado ? global.FSH4Estado.obtener() : null;
    const swtMs = estado ? Number(estado.tiempoBarridoMs) || 300 : 300;
    // Un barrido nuevo cada SWT, como el equipo (con un minimo para no saturar el navegador).
    // Tope de 3 s: el equipo dibuja los barridos largos poco a poco y aqui se dibujan enteros.
    const esperaMs = Math.max(220, Math.min(3000, swtMs));

    temporizadorBarrido = setTimeout(() => {
      // finally: el siguiente barrido se programa aunque algo falle en este
      try {
        const est = global.FSH4Estado ? global.FSH4Estado.obtener() : null;
        if (!barridoPausado && est && est.encendido !== false && est.modoBarrido !== 'Single' && est.modoTraza !== 'View') {
          semillaBarrido = (semillaBarrido + 1) % 100000;
          renderSpectrumDisplay();
          // Los resultados numericos (Power, Occ BW, Tx Power, THD...) siguen a cada barrido
          if (global.FSH4Menus && typeof global.FSH4Menus.refrescar === 'function') global.FSH4Menus.refrescar();
          // Pitido en cada barrido que viola un limite (manual 5.2.8.2)
          if (est.limiteResultado === 'Fail' && est.audioBeep !== false && global.FSH4Audio &&
              typeof global.FSH4Audio.pitidoLimite === 'function') {
            global.FSH4Audio.pitidoLimite();
          }
        }
      } catch (e) {
        if (global.console) global.console.error('FSH4: error en el barrido continuo', e);
      } finally {
        programarBarridoContinuo();
      }
    }, esperaMs);
  }

  programarBarridoContinuo();

  window.addEventListener('resize', renderSpectrumDisplay);

  global.FSH4Grafica = {
    renderizar: renderSpectrumDisplay,
    descargarCapturaPng: descargarCapturaPng,
    indicadorSobrecarga: indicadorSobrecarga,
    comprobarLimites: comprobarLimites,
    obtenerPicoIndice: function () {
      const estado = global.FSH4Estado ? global.FSH4Estado.obtener() : {
        referenciaDbm: -15.0,
        anchoCanalMhz: 3.84,
        spanMhz: 10
      };
      return obtenerEstadisticasTraza(calcularTraza(estado)).maxIdx;
    },
    obtenerEstadisticas: function () {
      const estado = global.FSH4Estado ? global.FSH4Estado.obtener() : {
        referenciaDbm: -15.0,
        anchoCanalMhz: 3.84,
        spanMhz: 10
      };
      return obtenerEstadisticasTraza(calcularTraza(estado));
    },
    capturarTrazaActual: function () {
      const estado = global.FSH4Estado ? global.FSH4Estado.obtener() : {
        referenciaDbm: -15.0,
        anchoCanalMhz: 3.84,
        spanMhz: 10
      };
      return calcularTraza(estado);
    },
    calcularPotenciaCanal: function (estadoOpc) {
      const estado = estadoOpc || (global.FSH4Estado ? global.FSH4Estado.obtener() : {
        referenciaDbm: -15.0,
        anchoCanalMhz: 3.84,
        spanMhz: 10,
        rbw: '30 kHz'
      });
      return calcularPotenciaCanalDbm(estado);
    },
    // Para los modos de medida (modos.js)
    trazaCruda: function () {
      return global.FSH4Estado ? trazaCruda(global.FSH4Estado.obtener()) : null;
    },
    reiniciarTrazas: reiniciarTrazas,
    semillaActual: function () { return semillaBarrido; },
    // Para las pruebas automaticas (tests/)
    fijarSemilla: function (n) { semillaBarrido = Number(n) || 0; reiniciarTrazas(); },
    // Lo mismo que hace el temporizador: barrido nuevo que se acumula (Max Hold, Average...)
    siguienteBarrido: function () { semillaBarrido = (semillaBarrido + 1) % 100000; },
    pausarBarrido: function (pausa) { barridoPausado = pausa !== false; },
    listaMarcadores: function () { return ultimaListaMarcadores.slice(); },
    ultimoErrorDibujo: function () { return errorDibujo ? Object.assign({}, errorDibujo) : null; },
    limpiarErrorDibujo: function () { errorDibujo = null; },
    formatearFrecuenciaMarcador: formatearFrecuenciaMarcador,
    dibujarLineaTraza: dibujarLineaTraza,
    formatearFrecuenciaCorta: formatearFrecuenciaCorta,
    PUNTOS_TRAZA: PUNTOS_TRAZA
  };
})(window);
