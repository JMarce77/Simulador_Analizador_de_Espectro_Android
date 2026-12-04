/* Demodulador AM / FM del FSH4 (manual 5.2.6.8, "Demodulating Signals"; window.FSH4Demodulador).
 *
 * El FSH4 demodula la señal en la frecuencia del marcador y la saca por el altavoz:
 *  - AM: convierte la tension de video (la envolvente a la salida del filtro RBW) en sonido; por
 *    eso conviene poner el Ref Level cerca del nivel de la señal.
 *  - FM: discriminador de frecuencia sobre la señal que pasa por el RBW.
 * En el dominio de la frecuencia el barrido se para en el marcador el tiempo de demodulacion
 * (100 ms a 500 s) y luego termina el barrido; en el dominio del tiempo demodula sin parar.
 *
 * analizar() describe lo que se oiria como una lista de componentes (sin audio, para las
 * pruebas); el reproductor los sintetiza con Web Audio en bloques de 0.2 s.
 *   tono    { fHz, amp }                      seno de fHz (bandas laterales AM, tono FM, batidos)
 *   pulsos  { amp, gate }                     envolvente de una señal a rafagas (zumbido de GSM)
 *   ruido   { amp, anchoHz, gate, invertido } soplido (ruido, señales digitales, FM sin portadora)
 * amp es relativa al fondo de escala (1 = saturacion). Estimado: la hoja de datos no da el
 * nivel ni el ancho de banda de audio.
 */
(function (global) {
  'use strict';

  const S = () => global.FSH4Senal;
  const U = global.FSH4Util;
  const AUDIO_MIN_HZ = 20;
  const AUDIO_MAX_HZ = 16000;
  const RAFAGA_RAPIDA_S = 0.25;   // por debajo, la rafaga se oye (zumbido); por encima, se ve como corte
  const AMP_RUIDO_AM = 0.52;      // desviacion de la envolvente de Rayleigh respecto a su media
  const AMP_RUIDO_FM = 0.6;       // soplido del discriminador sin portadora

  function disponible(estado) {
    return !!estado && ['SPECTRUM', 'IA'].indexOf(estado.modo || 'SPECTRUM') >= 0;
  }

  // Frecuencia del marcador activo (Zero Span: la frecuencia central)
  function frecuenciaMarcadorHz(estado) {
    const fc = (Number(estado.frecuenciaCentroGhz) || 2.1) * 1e9;
    if (estado.spanCero) return fc;
    const lista = Array.isArray(estado.marcadores) ? estado.marcadores : [];
    if (!lista.length) return null;
    const m = lista.find((x) => x.id === estado.marcadorActivoId) || lista[lista.length - 1];
    const r = U.rangoFisicoHz(estado);
    const n = (global.FSH4Grafica && global.FSH4Grafica.PUNTOS_TRAZA) || 631;
    return r.inicio + ((Number(m.indice) || 0) / (n - 1)) * (r.fin - r.inicio);
  }

  const dentroAudio = (f) => f >= AUDIO_MIN_HZ && f <= AUDIO_MAX_HZ;

  // Emisores en el instante t; las rafagas rapidas se quitan y se guardan como "puerta" para
  // sintetizarlas muestra a muestra (las lentas ya apagan la señal en ese instante)
  function emisoresConPuerta(t) {
    const raw = S().escenario();
    const puertas = {};
    const mod = Object.assign({}, raw, {
      emisores: raw.emisores.map((em) => {
        const int = em.intermitente;
        if (!int || !(Number(int.periodoS) < RAFAGA_RAPIDA_S)) return em;
        puertas[em.nombre] = int;
        return Object.assign({}, em, { intermitente: null });
      })
    });
    const ef = S().escenarioEfectivo(mod, t).emisores;
    const puertaDe = (em) => puertas[em.nombre] || puertas[em.fmDe] || puertas[em.armonicoDe] || puertas[em.bandaLateralDe] || null;
    return ef.filter((em) => !em.apagado && em.fcHz > 0).map((em) => ({ em, gate: puertaDe(em) }));
  }

  function analizar(estado, opciones) {
    const o = opciones || {};
    const modo = o.modo || estado.funcDemod;
    if (!S() || !disponible(estado) || (modo !== 'AM' && modo !== 'FM')) return null;
    const fHz = Number.isFinite(o.fHz) ? o.fHz : frecuenciaMarcadorHz(estado);
    if (!Number.isFinite(fHz)) return null;
    const t = Number.isFinite(o.t) ? o.t : S().tiempoS();
    const rbw = S().parsearHz(estado.rbw, 3e3);
    const ruidoMw = S().dbmAMw(S().danlDbmHz(estado, fHz)) * rbw * S().ENBW_GAUSS;

    // Lo que pasa por el filtro RBW: tonos (agrupando las rayas de una misma señal FM, que tiene
    // envolvente constante) y parte ruidosa de cada emisor
    const tonos = {};
    const ruidos = [];
    let totalMw = ruidoMw;
    const originales = {};
    S().escenario().emisores.forEach((em) => { originales[em.nombre] = em; });
    emisoresConPuerta(t).forEach(({ em, gate }) => {
      const p = S().potenciaEnRbw(fHz, rbw, { emisores: [em] });
      totalMw += p.cw + p.ruidosa;
      if (p.cw > ruidoMw * 1e-3) {
        const clave = em.fmDe || em.nombre;
        let g = tonos[clave];
        if (!g) {
          // Una señal FM se agrupa con su portadora original (aunque J0 se anule, la frecuencia
          // central y la modulacion son las del emisor del generador)
          const madre = em.fmDe ? (originales[em.fmDe] || em) : em;
          g = tonos[clave] = { nombre: clave, mw: 0, fHz: madre.fcHz, gate, fm: em.fmDe ? madre.fm || null : null };
        }
        g.mw += p.cw;
        if (!g.gate && gate) g.gate = gate;
      }
      if (p.ruidosa > ruidoMw * 1e-3) {
        ruidos.push({ nombre: em.nombre, mw: p.ruidosa, anchoHz: Math.max(1, Math.min(rbw, em.anchoHz || rbw)), gate });
      }
    });
    const listaTonos = Object.keys(tonos).map((k) => tonos[k]).sort((a, b) => b.mw - a.mw);
    const componentes = [];
    const resumen = [];

    if (modo === 'AM') {
      // Envolvente referida al Ref Level: una señal en el Ref Level llega al fondo de escala
      const vRef = Math.sqrt(S().dbmAMw(Number(estado.referenciaDbm)));
      const dom = listaTonos[0];
      if (dom) {
        if (dom.gate) componentes.push({ tipo: 'pulsos', amp: Math.sqrt(dom.mw) / vRef, gate: dom.gate, origen: dom.nombre });
        // Batido de la portadora dominante con cada raya: bandas laterales AM, dos portadoras...
        listaTonos.slice(1).forEach((g) => {
          const df = Math.abs(g.fHz - dom.fHz);
          if (dentroAudio(df)) {
            componentes.push({ tipo: 'tono', fHz: df, amp: Math.sqrt(g.mw) / vRef, gate: g.gate || dom.gate, origen: g.nombre });
            resumen.push(`${g.nombre} ${Math.round(df)} Hz`);
          }
        });
      }
      ruidos.forEach((r) => {
        componentes.push({ tipo: 'ruido', amp: AMP_RUIDO_AM * Math.sqrt(r.mw) / vRef, anchoHz: Math.min(AUDIO_MAX_HZ, r.anchoHz / 2), gate: r.gate, origen: r.nombre });
        if (r.gate) componentes.push({ tipo: 'pulsos', amp: Math.sqrt(r.mw) / vRef, gate: r.gate, origen: r.nombre });
      });
      componentes.push({ tipo: 'ruido', amp: AMP_RUIDO_AM * Math.sqrt(ruidoMw) / vRef, anchoHz: Math.min(AUDIO_MAX_HZ, rbw / 2), origen: 'ruido del receptor' });
    } else {
      // FM: manda la señal mas fuerte del RBW; el ruido del discriminador baja con su C/N
      const fondo = rbw / 2;
      const domTono = listaTonos[0];
      const domRuido = ruidos.slice().sort((a, b) => b.mw - a.mw)[0];
      if (domTono && (!domRuido || domTono.mw >= domRuido.mw)) {
        const resto = totalMw - domTono.mw;
        const cn = domTono.mw / Math.max(resto, 1e-30);
        const silencio = AMP_RUIDO_FM / Math.sqrt(1 + cn);
        componentes.push({ tipo: 'ruido', amp: silencio, anchoHz: Math.min(AUDIO_MAX_HZ, rbw / 2), gate: domTono.gate, origen: 'ruido (C/N)' });
        // Sin portadora (rafaga apagada) el discriminador sopla a fondo
        if (domTono.gate) componentes.push({ tipo: 'ruido', amp: AMP_RUIDO_FM, anchoHz: Math.min(AUDIO_MAX_HZ, rbw / 2), gate: domTono.gate, invertido: true, origen: 'sin portadora' });
        if (domTono.fm) {
          const fmHz = Math.abs(Number(domTono.fm.fmHz) || 0);
          const amp = Math.min(1, Math.abs(Number(domTono.fm.desvioHz) || 0) / fondo);
          if (dentroAudio(fmHz)) {
            componentes.push({ tipo: 'tono', fHz: fmHz, amp, gate: domTono.gate, origen: domTono.nombre });
            resumen.push(`${domTono.nombre} ${Math.round(fmHz)} Hz`);
          }
        }
        // Una raya mas debil modula en frecuencia a la dominante: desviacion (Ai/Ad)·Δf. Dos rayas
        // simetricas (bandas laterales de AM) se anulan: la AM pura no tiene FM; queda |Au - Al|.
        const porDf = {};
        listaTonos.slice(1).forEach((g) => {
          const df = Math.abs(g.fHz - domTono.fHz);
          if (!dentroAudio(df)) return;
          const k = Math.round(df);
          const e = porDf[k] || (porDf[k] = { df, arriba: 0, abajo: 0, gate: null, origen: g.nombre });
          if (g.fHz > domTono.fHz) e.arriba += Math.sqrt(g.mw); else e.abajo += Math.sqrt(g.mw);
          e.gate = e.gate || g.gate;
        });
        Object.keys(porDf).forEach((k) => {
          const e = porDf[k];
          const amp = Math.min(1, ((Math.abs(e.arriba - e.abajo) / Math.sqrt(domTono.mw)) * e.df) / fondo);
          if (amp > 1e-3) componentes.push({ tipo: 'tono', fHz: e.df, amp, gate: e.gate || domTono.gate, origen: e.origen });
        });
      } else {
        componentes.push({ tipo: 'ruido', amp: AMP_RUIDO_FM, anchoHz: Math.min(AUDIO_MAX_HZ, rbw / 2), gate: domRuido ? domRuido.gate : null, origen: domRuido ? domRuido.nombre : 'ruido del receptor' });
        if (domRuido && domRuido.gate) componentes.push({ tipo: 'ruido', amp: AMP_RUIDO_FM, anchoHz: Math.min(AUDIO_MAX_HZ, rbw / 2), gate: domRuido.gate, invertido: true, origen: 'ruido del receptor' });
      }
    }
    return {
      modo, fHz, rbwHz: rbw, t,
      nivelDbm: S().mwADbm(totalMw),
      componentes: componentes.filter((c) => c.amp > 1e-4),
      resumen
    };
  }

  // Amplitud (0..1) de los tonos de una frecuencia dada (pruebas y lectura)
  function amplitudTono(analisis, fHz, tolHz) {
    if (!analisis) return 0;
    return analisis.componentes.filter((c) => c.tipo === 'tono' && Math.abs(c.fHz - fHz) <= (tolHz || 5))
      .reduce((s, c) => s + c.amp, 0);
  }
  function amplitudRuido(analisis) {
    if (!analisis) return 0;
    return analisis.componentes.filter((c) => c.tipo === 'ruido' && !c.invertido).reduce((s, c) => s + c.amp, 0);
  }

  // ---------- Sintesis de audio (Web Audio) ----------
  const BLOQUE_S = 0.2;
  const ADELANTO_S = 0.35;
  let reproduciendo = false;
  let proximoInicio = 0;        // tiempo del AudioContext del proximo bloque
  let ganancia = null;
  let estadoFiltros = {};
  let paso = 0;
  let inicioDemod = 0;          // instante (tiempo de audio) en que empezo la demodulacion

  function abierta(gate, t, invertido) {
    if (!gate) return !invertido;
    const on = S().enRafaga(gate, t);
    return invertido ? !on : on;
  }

  // Ventana de escucha en el dominio de la frecuencia: Time de demodulacion y luego el resto
  // del barrido (SWT) en silencio. En Zero Span, continuo.
  function escuchando(estado, tAudio) {
    if (estado.spanCero) return true;
    const tDemod = Math.max(0.1, (Number(estado.demodTiempoMs) || 1000) / 1000);
    const swt = Math.max(0.001, (Number(estado.tiempoBarridoMs) || 100) / 1000);
    const ciclo = tDemod + swt;
    return ((tAudio - inicioDemod) % ciclo) < tDemod;
  }

  function sintetizar(ctx, an, estado, tSim0, tAudio0) {
    const sr = ctx.sampleRate;
    const n = Math.round(BLOQUE_S * sr);
    const buf = ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    const comps = an ? an.componentes : [];
    comps.forEach((c, k) => {
      const clave = `${k}|${c.tipo}|${c.origen}`;
      let st = estadoFiltros[clave] || 0;
      const a = c.tipo === 'ruido' ? 1 - Math.exp((-2 * Math.PI * Math.min(c.anchoHz, sr / 2.2)) / sr) : 0;
      const duty = c.gate ? Math.max(0, Math.min(1, Number(c.gate.ciclo) || 0)) : 0;
      for (let i = 0; i < n; i++) {
        const t = tSim0 + i / sr;
        const g = abierta(c.gate, t, c.invertido) ? 1 : 0;
        if (c.tipo === 'tono') d[i] += c.amp * g * Math.sin(2 * Math.PI * c.fHz * t);
        else if (c.tipo === 'pulsos') d[i] += c.amp * (g - duty);
        else {
          st += a * ((Math.random() * 2 - 1) * 1.7 - st);
          d[i] += c.amp * g * st * 2.2;
        }
      }
      estadoFiltros[clave] = st;
    });
    // Volumen, ventana de escucha y recorte suave (la saturacion suena distorsionada)
    const vol = Math.max(0, Math.min(100, Number(estado.demodVolumenPct))) / 100;
    for (let i = 0; i < n; i++) {
      const on = escuchando(estado, tAudio0 + i / sr) ? 1 : 0;
      d[i] = on * vol * 0.35 * Math.tanh(d[i]);
    }
    return buf;
  }

  function debeSonar(estado) {
    return !!estado && estado.encendido !== false && (estado.funcDemod === 'AM' || estado.funcDemod === 'FM') &&
      disponible(estado) && frecuenciaMarcadorHz(estado) !== null;
  }

  function tick() {
    const E = global.FSH4Estado;
    const A = global.FSH4Audio;
    if (!E || !A || !A.contexto) return;
    const estado = E.obtener();
    if (!debeSonar(estado) || !A.estaHabilitado()) { parar(); return; }
    const ctx = A.contexto();
    if (!ctx) return;
    if (!reproduciendo) {
      reproduciendo = true;
      ganancia = ctx.createGain();
      ganancia.connect(ctx.destination);
      proximoInicio = ctx.currentTime + 0.05;
      inicioDemod = proximoInicio;
      estadoFiltros = {};
    }
    while (proximoInicio < ctx.currentTime + ADELANTO_S) {
      const tSim = S().tiempoS() + (proximoInicio - ctx.currentTime);
      const an = analizar(estado, { t: tSim });
      const fuente = ctx.createBufferSource();
      fuente.buffer = sintetizar(ctx, an, estado, tSim, proximoInicio);
      fuente.connect(ganancia);
      fuente.start(Math.max(proximoInicio, ctx.currentTime));
      proximoInicio += BLOQUE_S;
    }
    paso += 1;
  }

  function parar() {
    if (!reproduciendo) return;
    reproduciendo = false;
    try { if (ganancia) ganancia.disconnect(); } catch (e) { /* ya desconectado */ }
    ganancia = null;
  }

  if (global.setInterval && !global.FSH4_PRUEBAS) global.setInterval(tick, 100);

  global.FSH4Demodulador = {
    analizar,
    frecuenciaMarcadorHz,
    amplitudTono,
    amplitudRuido,
    disponible,
    sonando: () => reproduciendo
  };
})(window);
