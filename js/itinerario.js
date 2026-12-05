/* Itinerario de aprendizaje (window.FSH4Itinerario).
 *
 * Ordena los escenarios del catálogo en niveles, de menos a más: del manejo básico del
 * analizador a los retos sin guía. El progreso se guarda en el navegador (clave propia,
 * aparte de la sesión del simulador) y no se borra con PRESET ni al restaurar escenarios.
 *
 * Cada escenario se practica en uno de tres modos, con cada vez menos ayuda:
 *   guiado  todos los pasos a la vista y la tecla que toca, resaltada;
 *   pistas  solo el objetivo; el botón «Pista» va desvelando el paso siguiente (primero qué
 *           ajustar y después con qué teclas) y cada pista queda anotada;
 *   examen  solo la descripción del escenario, con cronómetro y sin ayudas; al entregar se
 *           corrige cada paso.
 *
 * Un escenario cuenta como superado cuando la guía pasa de tener pasos pendientes a estar
 * completa con las teclas del analizador (en examen, al entregarlo completo). No cuenta si se
 * ha completado con «Hazlo por mí» / «Configurar analizador»: hay que deshacer la
 * configuración (por ejemplo, PRESET) y hacerla uno mismo. De cada escenario se guarda el
 * mejor resultado: examen mejor que pistas y que guiado; con menos pistas o menos tiempo,
 * mejor.
 *
 * Los niveles no se bloquean: el itinerario recomienda el primero sin superar, pero se puede
 * practicar cualquier escenario en cualquier orden.
 */
(function (global) {
  'use strict';

  const NIVELES = [
    {
      id: 'basico', titulo: 'Manejo básico',
      objetivo: 'Encender el equipo, centrar una señal con FREQ y SPAN, ajustar el nivel de referencia con AMPT y leerla con el marcador.',
      escenarios: ['wcdma-2100', 'laboratorio-libre']
    },
    {
      id: 'espectro', titulo: 'Leer el espectro',
      objetivo: 'Recorrer una banda con varias señales, distinguir portadoras de ruido y elegir RBW y nivel de referencia para verlas bien.',
      escenarios: ['emplazamiento-multibanda', 'ruido-fuente-conmutada']
    },
    {
      id: 'medidas', titulo: 'Medidas del modo Spectrum',
      objetivo: 'Usar las medidas del analizador: Zero Span con ráfagas TDMA, demodulación AM y FM, y búsqueda de espurias.',
      escenarios: ['gsm-tdma', 'am-profundidad', 'fm-pmr446', 'bts-espurias']
    },
    {
      id: 'cables', titulo: 'Cables y analizador de redes',
      objetivo: 'Calibrar con el kit, medir pérdidas de retorno e inserción (S11 y S21) y localizar fallos con Distance-to-Fault.',
      escenarios: ['latiguillo-bueno', 'latiguillo-rg58', 'latiguillo-aplastado', 'cable-agua']
    },
    {
      id: 'smith', titulo: 'Carta de Smith',
      objetivo: 'Leer impedancias en la carta de Smith: patrones de calibración, cargas inductivas y capacitivas, antenas, filtros y sistemas de 75 Ω.',
      escenarios: ['smith-patrones', 'smith-rl-serie', 'smith-rc-serie', 'smith-rc-paralelo', 'smith-antena', 'smith-cable-75', 'smith-tdt-75', 'smith-filtro']
    },
    {
      id: 'diagnostico', titulo: 'Diagnóstico real',
      objetivo: 'Encontrar la causa de un problema del emplazamiento: interferencias externas, intermodulación pasiva y averías en cable y antena.',
      escenarios: ['tdt-amplificador', 'repetidor-ilegal-900', 'inhibidor', 'tdt-canal48-lte700', 'srd-868', 'fwa-3500', 'pim-900', 'cable-danado']
    },
    {
      id: 'retos', titulo: 'Retos',
      objetivo: 'Problemas de adaptación y calibración para resolver con lo aprendido.',
      escenarios: ['smith-red-l', 'smith-adaptador']
    }
  ];


  const CLAVE = 'fsh4-itinerario';
  const INTERVALO_MS = 500;
  const MODOS = ['guiado', 'pistas', 'examen'];
  const RANGO_MODO = { guiado: 1, pistas: 2, examen: 3 };

  // Almacén: el del navegador; en las pruebas automáticas, uno en memoria
  function almacenMemoria() {
    const datos = {};
    return { getItem: (k) => (k in datos ? datos[k] : null), setItem: (k, v) => { datos[k] = String(v); }, removeItem: (k) => { delete datos[k]; } };
  }
  let almacen = null;
  if (global.FSH4_PRUEBAS) almacen = almacenMemoria();
  else { try { almacen = global.localStorage; } catch (err) { almacen = null; } }

  // superados: { idEscenario: { fecha, modo, pistas, segundos } } (el mejor resultado)
  let superados = {};
  // preguntas: { idEscenario: { aciertos, total, fecha } } (el mejor resultado de las preguntas de comprobación)
  let preguntas = {};
  let modo = 'guiado';

  function depurarResultado(v) {
    if (typeof v === 'string') return { fecha: v, modo: 'guiado', pistas: 0, segundos: null };   // formato 1
    if (!v || typeof v !== 'object' || typeof v.fecha !== 'string') return null;
    return {
      fecha: v.fecha,
      modo: MODOS.indexOf(v.modo) >= 0 ? v.modo : 'guiado',
      pistas: Number.isFinite(v.pistas) ? v.pistas : 0,
      segundos: Number.isFinite(v.segundos) ? v.segundos : null
    };
  }

  function cargar() {
    superados = {};
    preguntas = {};
    modo = 'guiado';
    try {
      const d = JSON.parse((almacen && almacen.getItem(CLAVE)) || '{}');
      if (d && d.superados && typeof d.superados === 'object') {
        Object.keys(d.superados).forEach((k) => { const r = depurarResultado(d.superados[k]); if (r) superados[k] = r; });
      }
      if (d && d.preguntas && typeof d.preguntas === 'object') {
        Object.keys(d.preguntas).forEach((k) => {
          const r = d.preguntas[k];
          if (r && Number.isInteger(r.aciertos) && Number.isInteger(r.total) && r.total > 0) preguntas[k] = { aciertos: r.aciertos, total: r.total, fecha: String(r.fecha || '') };
        });
      }
      if (d && MODOS.indexOf(d.modo) >= 0) modo = d.modo;
    } catch (err) { superados = {}; preguntas = {}; }
  }
  function guardar() {
    try { if (almacen) almacen.setItem(CLAVE, JSON.stringify({ version: 2, modo, superados, preguntas })); } catch (err) { /* sin espacio: el progreso dura la sesión */ }
  }

  // ---------- Consultas ----------
  function nivelDe(idEscenario) {
    const i = NIVELES.findIndex((n) => n.escenarios.indexOf(idEscenario) >= 0);
    return i < 0 ? null : i;
  }
  function superado(idEscenario) { return Object.prototype.hasOwnProperty.call(superados, idEscenario); }
  function resultado(idEscenario) { return superado(idEscenario) ? Object.assign({}, superados[idEscenario]) : null; }

  function niveles() {
    return NIVELES.map((n, i) => {
      const hechos = n.escenarios.filter(superado).length;
      const enExamen = n.escenarios.filter((id) => superado(id) && superados[id].modo === 'examen').length;
      return { indice: i, id: n.id, titulo: n.titulo, objetivo: n.objetivo, escenarios: n.escenarios.slice(), hechos, enExamen, total: n.escenarios.length, superado: hechos === n.escenarios.length };
    });
  }

  // Primer nivel sin superar (el último si están todos)
  function nivelRecomendado() {
    const i = niveles().findIndex((n) => !n.superado);
    return i < 0 ? NIVELES.length - 1 : i;
  }

  function resumen() {
    const total = NIVELES.reduce((s, n) => s + n.escenarios.length, 0);
    const hechos = NIVELES.reduce((s, n) => s + n.escenarios.filter(superado).length, 0);
    return { hechos, total, nivelesSuperados: niveles().filter((n) => n.superado).length, niveles: NIVELES.length };
  }

  // ¿El resultado nuevo es mejor que el guardado?
  function mejor(nuevo, viejo) {
    if (!viejo) return true;
    if (RANGO_MODO[nuevo.modo] !== RANGO_MODO[viejo.modo]) return RANGO_MODO[nuevo.modo] > RANGO_MODO[viejo.modo];
    if (nuevo.modo === 'pistas') return nuevo.pistas < viejo.pistas;
    if (nuevo.modo === 'examen') return viejo.segundos == null || nuevo.segundos < viejo.segundos;
    return false;
  }
  function registrar(id, datos) {
    const r = Object.assign({ fecha: new Date().toISOString(), pistas: 0, segundos: null }, datos);
    if (mejor(r, superados[id])) { superados[id] = r; guardar(); }
  }

  // ---------- Intento en curso ----------
  // Un intento empieza al elegir un escenario o al cambiar de modo.
  //   vistoIncompleto: la guía ha tenido pasos pendientes desde que empezó
  //   ayudado: se ha usado «Hazlo por mí» y no se ha deshecho la configuración
  //   reveladas: { índice del paso: 1 = qué ajustar, 2 = también las teclas } (modo pistas)
  //   inicio / entrega: del examen (ms); trampa: se usó «Hazlo por mí» durante el examen
  const intento = {};
  function nuevoIntento(id) {
    Object.assign(intento, {
      id, modo, vistoIncompleto: false, ayudado: false, registrado: false,
      reveladas: {}, pistas: 0, inicio: null, entrega: null, trampa: false
    });
  }
  nuevoIntento(null);

  function guiaActual() {
    const gen = global.FSH4Generador;
    if (!gen) return null;
    try { return { id: gen.infoEscenario().id, pasos: gen.guia() || [] }; } catch (err) { return null; }
  }

  function comprobar() {
    const g = guiaActual();
    if (!g) return;
    if (g.id !== intento.id) nuevoIntento(g.id);
    if (nivelDe(g.id) === null || !g.pasos.length) return;
    const completo = g.pasos.every((p) => p.hecho);
    if (!completo) {
      intento.vistoIncompleto = true;
      intento.ayudado = false;   // se ha deshecho lo que configuró el simulador
      return;
    }
    // En examen se corrige al entregar, no al completar
    if (modo === 'examen' || intento.registrado || !intento.vistoIncompleto || intento.ayudado) return;
    intento.registrado = true;
    registrar(g.id, { modo, pistas: modo === 'pistas' ? intento.pistas : 0 });
  }

  function alAplicarSugerencia() {
    intento.ayudado = true;
    intento.vistoIncompleto = false;
    if (modo === 'examen' && intento.inicio && !intento.entrega) intento.trampa = true;
  }

  function fijarModo(m) {
    if (MODOS.indexOf(m) < 0 || m === modo) return;
    modo = m;
    guardar();
    nuevoIntento(intento.id);
  }

  // ---------- Pistas ----------
  // Desvela un poco más del primer paso pendiente: primero qué ajustar, después las teclas
  function pista() {
    comprobar();
    const g = guiaActual();
    if (!g || modo !== 'pistas') return null;
    const i = g.pasos.findIndex((p) => !p.hecho);
    if (i < 0) return null;
    const nivel = intento.reveladas[i] || 0;
    if (nivel >= 2) return { indice: i, nivel };
    intento.reveladas[i] = nivel + 1;
    intento.pistas += 1;
    return { indice: i, nivel: nivel + 1 };
  }

  // ---------- Examen ----------
  // Empieza desde los ajustes por defecto (PRESET) y pone en marcha el cronómetro
  function empezarExamen() {
    comprobar();
    if (modo !== 'examen') return;
    nuevoIntento(intento.id);
    const preset = global.document && document.getElementById('btn-preset');
    if (preset) preset.click();
    intento.inicio = Date.now();
    comprobar();
  }

  function segundosExamen() {
    if (!intento.inicio) return 0;
    return Math.round((((intento.entrega && intento.entrega.fin) || Date.now()) - intento.inicio) / 1000);
  }

  // Corrige el examen: cada paso de la guía, hecho o no
  function entregarExamen() {
    comprobar();
    const g = guiaActual();
    if (!g || modo !== 'examen' || !intento.inicio || intento.entrega) return intento.entrega;
    const fin = Date.now();
    const pasos = g.pasos.map((p) => ({ que: p.que, como: p.como, hecho: !!p.hecho }));
    const hechos = pasos.filter((p) => p.hecho).length;
    const aprobado = hechos === pasos.length && intento.vistoIncompleto && !intento.ayudado && !intento.trampa;
    intento.entrega = { fin, pasos, hechos, total: pasos.length, aprobado, anulado: intento.trampa, segundos: Math.round((fin - intento.inicio) / 1000) };
    if (aprobado && nivelDe(g.id) !== null) {
      intento.registrado = true;
      registrar(g.id, { modo: 'examen', segundos: intento.entrega.segundos });
    }
    return intento.entrega;
  }

  // Estado del escenario activo para la práctica
  function estadoActual() {
    comprobar();
    return {
      id: intento.id,
      nivel: nivelDe(intento.id),
      modo,
      superado: superado(intento.id),
      resultado: resultado(intento.id),
      recienSuperado: intento.registrado,
      ayudado: intento.ayudado,
      pistas: intento.pistas,
      reveladas: Object.assign({}, intento.reveladas),
      examen: { empezado: !!intento.inicio, entrega: intento.entrega, segundos: segundosExamen(), trampa: intento.trampa }
    };
  }

  // Preguntas de comprobación: se guarda el mejor número de aciertos
  function registrarPreguntas(id, aciertos, total) {
    if (!id || !Number.isInteger(aciertos) || !Number.isInteger(total) || total <= 0) return;
    const viejo = preguntas[id];
    if (viejo && viejo.total === total && viejo.aciertos >= aciertos) return;
    preguntas[id] = { aciertos, total, fecha: new Date().toISOString() };
    guardar();
  }
  function resultadoPreguntas(id) { return preguntas[id] ? Object.assign({}, preguntas[id]) : null; }

  function reiniciar() {
    superados = {};
    preguntas = {};
    intento.registrado = false;
    guardar();
  }

  // Cambia con cualquier avance (para que la ayuda sepa cuándo volver a pintar)
  function firma() {
    return JSON.stringify([superados, preguntas, modo, intento.id, intento.ayudado, intento.registrado, intento.reveladas,
      !!intento.inicio, !!intento.entrega, intento.trampa]);
  }

  cargar();
  if (global.addEventListener) global.addEventListener('fsh4-sugerencia-aplicada', alAplicarSugerencia);
  if (global.setInterval) global.setInterval(() => { try { comprobar(); } catch (err) { /* nunca rompe el simulador */ } }, INTERVALO_MS);

  global.FSH4Itinerario = {
    NIVELES,
    MODOS,
    niveles,
    nivelDe,
    nivelRecomendado,
    superado,
    resultado,
    registrarPreguntas,
    resultadoPreguntas,
    resumen,
    modo: () => modo,
    fijarModo,
    pista,
    empezarExamen,
    entregarExamen,
    reintentar: () => nuevoIntento(intento.id),
    estadoActual,
    comprobar,
    reiniciar,
    firma,
    // Pruebas: otro almacén (vuelve a leer el progreso de él)
    usarAlmacen: (a) => { almacen = a || almacenMemoria(); cargar(); nuevoIntento(intento.id); }
  };
})(window);
