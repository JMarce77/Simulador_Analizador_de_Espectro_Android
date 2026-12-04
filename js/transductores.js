/* Transductores del FSH4 (manual 5.4, window.FSH4Transductores).
 *
 * Un transductor es una tabla de factores (frecuencia, valor) con una unidad:
 *   dB       corrige perdidas o ganancias (cable, atenuador) sin cambiar la unidad del eje
 *   dBµV/m   factor de antena: el nivel pasa a ser intensidad de campo electrico
 * Se pueden activar dos: el primario (cualquier unidad) y el secundario (solo dB); el FSH4 los
 * suma. Fuera del rango definido el factor vale 0 (manual 5.4.3). El nivel de referencia se
 * desplaza con el valor maximo del transductor para que la traza siga en la reticula (5.4.2).
 *
 * El FSH4 interpola con un "spline modificado"; aqui se interpola linealmente en dB frente al
 * logaritmo de la frecuencia (las tablas tienen puntos suficientes para que no se note).
 * Los transductores no estan disponibles con el generador de seguimiento ni con los sensores de
 * potencia: solo se aplican en los modos Spectrum e Interference Analyzer.
 */
(function (global) {
  'use strict';

  const UNIDADES = ['dB', 'dBµV/m'];
  const MHZ = 1e6;
  let version = 0;

  // Factor de antena de una antena de ganancia G (dBi) en 50 Ω: AF = 20·log10(f/MHz) - G - 29.79 dB/m
  function factorAntena(fHz, gananciaDbi) {
    return 20 * Math.log10(fHz / MHZ) - gananciaDbi - 29.79;
  }

  // Tabla de factores de antena de f1 a f2 con n puntos repartidos en logaritmo
  function tablaAntena(f1Hz, f2Hz, n, ganancia) {
    const puntos = [];
    for (let i = 0; i < n; i++) {
      const f = f1Hz * Math.pow(f2Hz / f1Hz, i / (n - 1));
      const g = typeof ganancia === 'function' ? ganancia(f, i) : ganancia;
      puntos.push([Math.round(f), Number(factorAntena(f, g).toFixed(2))]);
    }
    return puntos;
  }

  // Transductores de ejemplo en la memoria del equipo (valores tipicos aproximados)
  const catalogo = {
    // Antena log-periodica tipo HL223 (el ejemplo del manual, 200 a 1300 MHz): unos 5.5 dBi
    // con un rizado de ±0.5 dB a lo largo de la banda
    'HL223': {
      unidad: 'dBµV/m',
      descripcion: 'Antena log-periódica 200-1300 MHz (valores típicos)',
      puntos: tablaAntena(200 * MHZ, 1300 * MHZ, 23, (f, i) => 5.5 + 0.5 * Math.sin(i * 1.3))
    },
    // Compensacion de un cable RG-213 de 10 m (perdida ~ raiz de f, 26 dB/100 m a 1 GHz)
    'CABLE-RG213-10M': {
      unidad: 'dB',
      descripcion: 'Pérdida de 10 m de RG-213 (compensación)',
      puntos: [1, 10, 30, 100, 300, 500, 1000, 1500, 2000, 2500, 3000, 3600]
        .map((m) => [m * MHZ, Number((0.26 * 10 * Math.sqrt(m / 1000)).toFixed(2))])
    },
    // Atenuador externo de 20 dB delante de la entrada RF
    'ATT-20DB': {
      unidad: 'dB',
      descripcion: 'Atenuador externo de 20 dB (compensación)',
      puntos: [[9e3, 20], [8e9, 20]]
    }
  };

  function validar(def) {
    if (!def || UNIDADES.indexOf(def.unidad) < 0 || !Array.isArray(def.puntos) || def.puntos.length < 1) return false;
    if (def.puntos.length > 1000) return false;   // hasta 1000 valores de referencia (manual 5.4)
    return def.puntos.every((p) => Array.isArray(p) && p[0] > 0 && Number.isFinite(Number(p[1])));
  }

  // Añade o sustituye un transductor (lo que hace R&S InstrumentView al transferirlo)
  function registrar(nombre, def) {
    if (!nombre || !validar(def)) return false;
    const puntos = def.puntos.map((p) => [Number(p[0]), Number(p[1])]).sort((a, b) => a[0] - b[0]);
    catalogo[nombre] = { unidad: def.unidad, descripcion: def.descripcion || '', puntos };
    version += 1;
    return true;
  }

  function obtener(nombre) {
    return nombre && catalogo[nombre] ? catalogo[nombre] : null;
  }

  // Nombres disponibles; con unidad, solo los de esa unidad (el secundario ha de ser dB)
  function lista(unidad) {
    return Object.keys(catalogo).filter((k) => !unidad || catalogo[k].unidad === unidad).sort();
  }

  // Valor (dB) de un transductor en fHz: interpolacion en log f; 0 fuera del rango definido
  function valorDb(nombre, fHz) {
    const t = obtener(nombre);
    if (!t) return 0;
    const p = t.puntos;
    if (!(fHz >= p[0][0] && fHz <= p[p.length - 1][0])) return 0;
    if (p.length === 1) return p[0][1];
    let i = 1;
    while (i < p.length - 1 && p[i][0] < fHz) i++;
    const [f1, v1] = p[i - 1];
    const [f2, v2] = p[i];
    if (f2 === f1) return v2;
    const x = Math.log(fHz / f1) / Math.log(f2 / f1);
    return v1 + (v2 - v1) * Math.max(0, Math.min(1, x));
  }

  // ---------- Transductor activo segun el estado del analizador ----------
  // Modos con barrido de espectro: Spectrum e Interference Analyzer. No con el generador de
  // seguimiento (analizador de redes, DTF) ni con los sensores de potencia (manual 5.4).
  const MODOS = ['SPECTRUM', 'IA'];
  function disponible(estado) {
    return !!estado && MODOS.indexOf(estado.modo || 'SPECTRUM') >= 0;
  }
  function activo(estado) {
    if (!disponible(estado)) return false;
    return !!(obtener(estado.transductorPrimario) || obtener(secundario(estado)));
  }
  function primario(estado) {
    return obtener(estado.transductorPrimario) ? estado.transductorPrimario : '';
  }
  function secundario(estado) {
    const t = obtener(estado.transductorSecundario);
    return t && t.unidad === 'dB' ? estado.transductorSecundario : '';
  }

  // Unidad que impone el transductor al eje (null si no cambia la unidad)
  function unidad(estado) {
    if (!activo(estado)) return null;
    const t = obtener(primario(estado));
    return t && t.unidad !== 'dB' ? t.unidad : null;
  }

  // Transductor total (primario + secundario) en fHz
  function totalDb(estado, fHz) {
    if (!activo(estado)) return 0;
    return valorDb(primario(estado), fHz) + valorDb(secundario(estado), fHz);
  }

  // Desplazamiento del nivel de referencia: el valor del transductor total de mayor modulo,
  // con su signo (manual 5.4.2). Se evalua en todos los puntos de las dos tablas.
  function desplazamientoDb(estado) {
    if (!activo(estado)) return 0;
    const fs = [];
    [primario(estado), secundario(estado)].forEach((n) => { const t = obtener(n); if (t) t.puntos.forEach((p) => fs.push(p[0])); });
    let mejor = 0;
    fs.forEach((f) => { const v = totalDb(estado, f); if (Math.abs(v) > Math.abs(mejor)) mejor = v; });
    return mejor;
  }

  // Corrige una traza (dBm) que va de inicioHz a finHz. Se guarda en la escala interna: cada
  // punto sube T(f) y baja el desplazamiento, que vuelve a sumarse en la unidad del eje
  // (FSH4Util.offsetNivelDb). Con inicio = fin (Zero Span) el factor es el de la frecuencia central.
  function aplicar(estado, niveles, inicioHz, finHz) {
    if (!activo(estado) || !Array.isArray(niveles)) return niveles;
    const d = desplazamientoDb(estado);
    const n = niveles.length;
    const paso = n > 1 ? (finHz - inicioHz) / (n - 1) : 0;
    const salida = niveles.slice();
    for (let i = 0; i < n; i++) salida[i] = niveles[i] + totalDb(estado, inicioHz + i * paso) - d;
    if (Array.isArray(niveles.minimos)) {
      salida.minimos = niveles.minimos.map((v, i) => v + totalDb(estado, inicioHz + i * paso) - d);
    }
    return salida;
  }

  // Texto para la pantalla: "HL223 + CABLE-RG213-10M"
  function rotulo(estado) {
    if (!activo(estado)) return '';
    return [primario(estado), secundario(estado)].filter(Boolean).join(' + ');
  }

  global.FSH4Transductores = {
    UNIDADES,
    factorAntena,
    tablaAntena,
    registrar,
    obtener,
    lista,
    valorDb,
    disponible,
    activo,
    unidad,
    totalDb,
    desplazamientoDb,
    aplicar,
    rotulo,
    version: () => version
  };
})(window);
