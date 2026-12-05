/* Utilidades comunes del simulador (window.FSH4Util).
 * Se carga antes que el resto de modulos. Solo funciones puras: no tocan el estado ni el DOM. */
(function (global) {
  'use strict';

  // Version del simulador: la misma que "version" en package.json (lo comprueba tests\ejecutar.ps1)
  const VERSION = '1.4.2';

  // ---------- Generales ----------
  function acotar(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function clonar(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  // Casilla de las opciones de los desplegables: "[X] Opcion" / "[ ] Opcion"
  function marca(v) { return v ? '[X]' : '[ ]'; }

  // ---------- Niveles ----------
  function dbmAMw(dbm) { return Math.pow(10, dbm / 10); }
  function mwADbm(mw) { return 10 * Math.log10(Math.max(mw, 1e-30)); }

  // Unidades del eje vertical respecto a dBm. En 50 ohm: dBuV = dBm + 107, dBmV = dBm + 47;
  // en 75 ohm los niveles en tension suben 10*log10(75/50) = 1.76 dB (manual 5.2.2.3 y 5.2.2.7)
  const OFFSET_UNIDAD_DB = { 'dBm': 0, 'dBµV': 107, 'dBmV': 47 };

  // Diferencia entre el nivel mostrado y el nivel en dBm: unidad del eje + Ref Offset (manual 5.2.2.4)
  // Con un transductor activo (manual 5.4) se suma su desplazamiento del nivel de referencia, y con
  // un factor de antena la unidad pasa a ser dBµV/m (dBµV en 50 ohm + factor de antena).
  function offsetNivelDb(estado) {
    const T = global.FSH4Transductores;
    const desplaz = T ? T.desplazamientoDb(estado) : 0;
    const ref = Number(estado.refOffsetDb) || 0;
    if (T && T.unidad(estado) === 'dBµV/m') return OFFSET_UNIDAD_DB['dBµV'] + desplaz + ref;
    const unidad = estado.unidadEje || 'dBm';
    const extra75 = unidad !== 'dBm' && Number(estado.impedanciaOhm) === 75 ? 1.76 : 0;
    return (OFFSET_UNIDAD_DB[unidad] || 0) + extra75 + desplaz + ref;
  }

  // Unidad de los niveles en pantalla: la del transductor (dBµV/m) o la elegida en AMPT > Unit
  function unidadNivel(estado) {
    const T = global.FSH4Transductores;
    return (T && T.unidad(estado)) || estado.unidadEje || 'dBm';
  }

  // ---------- Frecuencias: lectura ----------
  // "30 kHz" -> { v: 30, u: 'khz' }; sin unidad u = null; texto no valido -> null
  function leerFrecuencia(texto) {
    const m = String(texto || '').trim().match(/^(-?\d+(?:\.\d+)?)\s*(ghz|mhz|khz|hz)?/i);
    return m ? { v: parseFloat(m[1]), u: m[2] ? m[2].toLowerCase() : null } : null;
  }

  // Texto con unidad -> Hz (sin unidad se toma Hz). Un numero se devuelve tal cual.
  function parsearHz(texto, defecto) {
    if (typeof texto === 'number') return texto;
    const f = leerFrecuencia(texto);
    if (!f) return defecto;
    const u = f.u || 'hz';
    return u === 'ghz' ? f.v * 1e9 : u === 'mhz' ? f.v * 1e6 : u === 'khz' ? f.v * 1e3 : f.v;
  }

  // Rango de frecuencias fisico del barrido (sin Freq Offset), limitado a 100 kHz - 3.6 GHz
  function rangoFisicoHz(estado) {
    const span = Math.max(10, (Number(estado.spanMhz) || 10) * 1e6);
    const centro = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    return { inicio: Math.max(1e5, centro - span / 2), fin: Math.min(3.6e9, centro + span / 2), centro, span };
  }

  // ---------- Frecuencias y tiempos: formato ----------
  // Cada contexto de la pantalla usa su propia precision; por eso hay varias funciones.
  function limpiarCeros(num, decimales) {
    return String(Number(num.toFixed(decimales)));
  }

  // Etiquetas de los ejes y del espectrograma: 2.1 GHz, 897.5 MHz (valor absoluto)
  function frecuenciaCorta(valorGhz) {
    const hz = Math.abs(Number(valorGhz) || 0) * 1e9;
    if (hz >= 1e9) return `${Number((hz / 1e9).toFixed(4))} GHz`;
    if (hz >= 1e6) return `${Number((hz / 1e6).toFixed(3))} MHz`;
    if (hz >= 1e3) return `${Number((hz / 1e3).toFixed(2))} kHz`;
    return `${Math.round(hz)} Hz`;
  }

  // Lista de marcadores con la resolucion del equipo, 100 Hz (manual 5.2.6.1):
  // 4.6970254 GHz, 106.4286 MHz, -189.3214 MHz
  function frecuenciaMarcador(valorGhz) {
    const hz = (Number(valorGhz) || 0) * 1e9;
    const a = Math.abs(hz);
    if (a >= 1e9) return `${(hz / 1e9).toFixed(7)} GHz`;
    if (a >= 1e6) return `${(hz / 1e6).toFixed(4)} MHz`;
    if (a >= 1e3) return `${(hz / 1e3).toFixed(1)} kHz`;
    return `${hz.toFixed(0)} Hz`;
  }

  // Diferencia de frecuencia con signo: +1.25 MHz, -300 kHz
  function deltaFrecuencia(deltaMhz) {
    const hz = Math.abs(Number(deltaMhz) || 0) * 1e6;
    const signo = deltaMhz < 0 ? '-' : '+';
    if (hz >= 1e9) return `${signo}${Number((hz / 1e9).toFixed(4))} GHz`;
    if (hz >= 1e6) return `${signo}${Number((hz / 1e6).toFixed(3))} MHz`;
    if (hz >= 1e3) return `${signo}${Number((hz / 1e3).toFixed(2))} kHz`;
    return `${signo}${Math.round(hz)} Hz`;
  }

  // Campos de entrada y pie de Spectrum (Center, Start, Stop...): hasta 1 Hz de resolucion
  function frecuenciaGhz(valorGhz) {
    const hz = Math.abs(valorGhz) * 1e9;
    if (hz >= 1e9) return `${limpiarCeros(valorGhz, 6)} GHz`;
    if (hz >= 1e6) return `${limpiarCeros(valorGhz * 1e3, 6)} MHz`;
    if (hz >= 1e3) return `${limpiarCeros(valorGhz * 1e6, 3)} kHz`;
    return `${Math.round(valorGhz * 1e9)} Hz`;
  }

  // Span, Ch BW, CF Step, Freq Offset (valor en MHz)
  function frecuenciaMhz(valorMhz) {
    const hz = Math.abs(valorMhz) * 1e6;
    if (hz >= 1e9) return `${limpiarCeros(valorMhz / 1e3, 6)} GHz`;
    if (hz >= 1e6) return `${limpiarCeros(valorMhz, 6)} MHz`;
    if (hz >= 1e3) return `${limpiarCeros(valorMhz * 1e3, 3)} kHz`;
    return `${Math.round(valorMhz * 1e6)} Hz`;
  }

  // Pantallas y pies de los modos de medida (valor en Hz)
  function frecuenciaHz(hz) {
    const a = Math.abs(hz);
    if (a >= 1e9) return `${Number((hz / 1e9).toFixed(6))} GHz`;
    if (a >= 1e6) return `${Number((hz / 1e6).toFixed(4))} MHz`;
    if (a >= 1e3) return `${Number((hz / 1e3).toFixed(3))} kHz`;
    return `${Number(hz.toFixed(1))} Hz`;
  }

  // Anchos de banda RBW/VBW: "30 kHz", "1 MHz"
  function anchoBanda(hz) {
    if (hz >= 1e6) return `${Number((hz / 1e6).toFixed(3))} MHz`;
    if (hz >= 1e3) return `${Number((hz / 1e3).toFixed(3))} kHz`;
    return `${Math.round(hz)} Hz`;
  }

  // Panel del generador de escenarios: siempre en MHz
  function frecuenciaEnMhz(hz) {
    const v = hz / 1e6;
    return `${Number(v.toFixed(v >= 1000 ? 2 : 3))} MHz`;
  }

  // Sweep Time: "300 ms", "1.5 s"
  function tiempoBarrido(ms) {
    const val = Math.max(0.2, Number(ms) || 20);
    if (val >= 1000) return `${limpiarCeros(val / 1000, 3)} s`;
    return `${limpiarCeros(val, 1)} ms`;
  }

  // ---------- Teclas de unidad del teclado (manual 3.2.2) ----------
  // Teclas: 'GHz/-dBm', 'MHz/dBm', 'kHz', 'Hz' y ENTER (sin unidad).
  // Con ENTER los valores de unidad variable (frecuencia, tiempo) toman la unidad mas pequeña:
  // Hz para frecuencias y ns para tiempos.
  function nombreTecla(unidad) {
    return String(unidad || 'HZ').toUpperCase();
  }

  function teclaAGhz(num, unidad) {
    const u = nombreTecla(unidad);
    if (u.includes('GHZ')) return num;
    if (u.includes('MHZ')) return num / 1000;
    if (u.includes('KHZ')) return num / 1e6;
    return num / 1e9;
  }

  function teclaAMhz(num, unidad) {
    const u = nombreTecla(unidad);
    if (u.includes('GHZ')) return num * 1000;
    if (u.includes('MHZ')) return num;
    if (u.includes('KHZ')) return num / 1000;
    return num / 1e6;
  }

  // Leyendas de tiempo de las teclas: GHz = s, MHz = ms, kHz = µs, Hz = ns
  function teclaAMs(num, unidad) {
    const u = nombreTecla(unidad);
    if (u.includes('GHZ')) return num * 1000;
    if (u.includes('MHZ')) return num;
    if (u.includes('KHZ')) return num / 1000;
    return num / 1e6;
  }

  // La tecla 'GHz/-dBm' hace negativo un nivel tecleado
  function teclaConSigno(num, unidad) {
    return nombreTecla(unidad).includes('-DBM') ? -Math.abs(num) : num;
  }

  global.FSH4Util = {
    VERSION,
    acotar, clonar, marca,
    dbmAMw, mwADbm, offsetNivelDb, unidadNivel, OFFSET_UNIDAD_DB,
    leerFrecuencia, parsearHz, rangoFisicoHz,
    limpiarCeros, frecuenciaCorta, frecuenciaMarcador, deltaFrecuencia, frecuenciaGhz, frecuenciaMhz,
    frecuenciaHz, anchoBanda, frecuenciaEnMhz, tiempoBarrido,
    teclaAGhz, teclaAMhz, teclaAMs, teclaConSigno
  };
})(window);
