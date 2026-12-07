(function (global) {
  'use strict';

  // =====================================================================
  // Modelo de señal RF: lo que "hay" en la entrada del analizador.
  //
  // Un escenario describe:
  //  - emisores: portadoras moduladas, tonos CW o ruido de banda ancha
  //  - cable:    linea de alimentacion con sus puntos de reflexion (DTF)
  //  - dut:      dispositivo bajo prueba para el analizador de redes
  //
  // Todos los modos de medida leen de aqui. Para simular una causistica
  // (interferencia externa o propia del emplazamiento) basta con registrar
  // un escenario nuevo con FSH4Senal.registrarEscenario(id, definicion).
  // =====================================================================

  const C_LUZ = 299792458;
  const ENBW_GAUSS = 1.0645; // ancho de banda equivalente de ruido / RBW de un filtro gaussiano

  // ---------- Matematicas ----------
  function erf(x) {
    // Abramowitz-Stegun 7.1.26 (error < 1.5e-7)
    const s = x < 0 ? -1 : 1;
    const a = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * a);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
    return s * y;
  }

  function phi(x) {
    return 0.5 * (1 + erf(x / Math.SQRT2));
  }
  function densidadNormal(z) {
    return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  }
  // Integral de phi: int_-inf^z phi(t) dt
  function integralPhi(z) {
    return z * phi(z) + densidadNormal(z);
  }
  // Integral de la cola: int_z^inf phi(-t) dt
  function integralCola(z) {
    return densidadNormal(z) - z * phi(-z);
  }

  const U = global.FSH4Util;   // formatos y conversiones comunes (js/utilidades.js)
  const dbmAMw = U.dbmAMw;
  const mwADbm = U.mwADbm;

  // Generador pseudoaleatorio reproducible (LCG)
  function crearAleatorio(semilla) {
    let s = (semilla >>> 0) || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return (s + 0.5) / 4294967296;
    };
  }

  // ---------- Escenarios ----------
  // Emisor: { nombre, tipo: 'banda' | 'cw' | 'ruido', fcHz, anchoHz, potenciaDbm,
  //           aclrDbc (fuga al canal adyacente, solo 'banda'), estandar, evmPct }
  const escenarios = {
    'wcdma-2100': {
      nombre: 'Estacion WCDMA 2.1 GHz',
      emisores: [
        { nombre: 'Portadora WCDMA', tipo: 'banda', estandar: '3GPP WCDMA', fcHz: 2.1e9, anchoHz: 3.84e6, potenciaDbm: -3.7, aclrDbc: -50, evmPct: 3.2 }
      ],
      // Cable de alimentacion: modelo, longitud y reflexiones (perdida de retorno en dB)
      cable: {
        modelo: 'LCF12-50J',
        longitudM: 35,
        reflexiones: [
          { nombre: 'Conector equipo', distM: 0.3, rlDb: 32 },
          { nombre: 'Latiguillo / conector', distM: 3.2, rlDb: 30 },
          { nombre: 'Antena', distM: 35, rlDb: 19 }
        ]
      },
      // DUT para el analizador de redes: filtro paso banda de la estacion
      dut: { nombre: 'Filtro TX 2.1 GHz', fcHz: 2.14e9, anchoHz: 60e6, orden: 5, perdidaDb: 0.8, rlBandaDb: 20 }
    }
  };

  let idActual = 'wcdma-2100';
  let version = 0; // cambia cada vez que se modifica el escenario (invalida barridos en cache)

  function escenario() {
    return escenarios[idActual];
  }

  // ---------- Variacion temporal de los emisores ----------
  // Propiedades opcionales de un emisor:
  //   intermitente: { periodoS, ciclo, desfaseS }  encendido durante 'ciclo' (0..1) de cada periodo
  //   deriva:       { amplitudHz, periodoS }      la frecuencia oscila (p. ej. repetidor que oscila)
  //   fluctuacionDb: n                             la potencia varia +-n dB lentamente
  //   pim: { a, b, m, n, baseDbm, refA, refB }     producto de intermodulacion m*fa - n*fb de los
  //        emisores llamados a y b: sigue su frecuencia, sube m*dPa + n*dPb dB y desaparece si
  //        cualquiera de los dos se apaga
  const relojInicio = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  // Reloj sustituible (pruebas): fijarReloj(() => segundos) o fijarReloj(null) para volver al real
  let relojFijo = null;
  function fijarReloj(fn) {
    relojFijo = typeof fn === 'function' ? fn : null;
    version += 1;
  }
  function tiempoS() {
    if (relojFijo) return relojFijo();
    const ahora = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    return (ahora - relojInicio) / 1000;
  }

  function esVariable(em) {
    return !!(em.intermitente || em.deriva || em.fluctuacionDb || em.pim);
  }

  //   armonicosDbc: [d2, d3, ...]                   armonicos en 2·f, 3·f... con d2, d3... dBc
  //        respecto a la portadora (distorsion del transmisor). Se generan como emisores extra
  //        que siguen a la portadora: si esta se apaga o cambia, sus armonicos tambien.
  function conArmonicos(emisores) {
    if (!emisores.some((em) => Array.isArray(em.armonicosDbc) && em.armonicosDbc.length)) return emisores;
    const lista = emisores.slice();
    emisores.forEach((em) => {
      if (!Array.isArray(em.armonicosDbc)) return;
      em.armonicosDbc.forEach((dbc, k) => {
        const orden = k + 2;
        if (!Number.isFinite(Number(dbc))) return;
        lista.push({
          nombre: `${em.nombre} (H${orden})`, tipo: em.tipo === 'cw' ? 'cw' : 'ruido', origen: em.origen,
          fcHz: em.fcHz * orden, anchoHz: (em.anchoHz || 0) * orden,
          potenciaDbm: em.potenciaDbm + Number(dbc), apagado: em.apagado, armonicoDe: em.nombre, azimutDeg: em.azimutDeg
        });
      });
    });
    return lista;
  }

  //   am: { fmHz, profundidadPct }                  modulacion AM con un tono de fmHz: dos bandas
  //        laterales en fc ± fm con 20·log10(m/2) dBc (m = profundidad / 100).
  function conModulacionAm(emisores) {
    if (!emisores.some((em) => em.am)) return emisores;
    const lista = emisores.slice();
    emisores.forEach((em) => {
      if (!em.am) return;
      const m = Math.max(0, Math.min(100, Number(em.am.profundidadPct) || 0)) / 100;
      const fm = Math.abs(Number(em.am.fmHz) || 0);
      if (!(m > 0 && fm > 0)) return;
      const p = em.potenciaDbm + 20 * Math.log10(m / 2);
      [-1, 1].forEach((lado) => lista.push({
        nombre: `${em.nombre} (AM ${lado < 0 ? 'LSB' : 'USB'})`, tipo: 'cw', origen: em.origen,
        fcHz: em.fcHz + lado * fm, anchoHz: 0, potenciaDbm: p, apagado: em.apagado, bandaLateralDe: em.nombre,
        azimutDeg: em.azimutDeg
      }));
    });
    return lista;
  }

  // Funcion de Bessel de primera especie J_n(x): (1/π)·∫0^π cos(nτ - x·sin τ) dτ (Simpson, 400 tramos)
  function besselJ(n, x) {
    const N = 400;
    const h = Math.PI / N;
    let s = 0;
    for (let i = 0; i <= N; i++) {
      const tau = i * h;
      const v = Math.cos(n * tau - x * Math.sin(tau));
      s += (i === 0 || i === N ? 1 : (i % 2 ? 4 : 2)) * v;
    }
    return (s * h) / 3 / Math.PI;
  }

  //   fm: { fmHz, desvioHz }                       modulacion FM con un tono de fmHz y desviacion de
  //        pico desvioHz: indice β = Δf/fm. El espectro son rayas en fc + n·fm con J_n(β)² de la
  //        potencia (la portadora, J_0(β)²: se anula con β = 2.405). Se toman las rayas hasta
  //        |n| = β + 4 (mas alla del ancho de Carson, 2·(Δf + fm)).
  function conModulacionFm(emisores) {
    if (!emisores.some((em) => em.fm)) return emisores;
    const lista = [];
    emisores.forEach((em) => {
      const fm = em.fm ? Math.abs(Number(em.fm.fmHz) || 0) : 0;
      const dev = em.fm ? Math.abs(Number(em.fm.desvioHz) || 0) : 0;
      if (!(fm > 0 && dev > 0)) { lista.push(em); return; }
      const beta = dev / fm;
      const nMax = Math.ceil(beta + 4);
      const comun = { tipo: 'cw', anchoHz: 0, origen: em.origen, apagado: em.apagado, fmDe: em.nombre, azimutDeg: em.azimutDeg, intermitente: em.intermitente };
      for (let n = -nMax; n <= nMax; n++) {
        const j = besselJ(Math.abs(n), beta) * (n < 0 && Math.abs(n) % 2 ? -1 : 1);
        const p = em.potenciaDbm + 20 * Math.log10(Math.max(Math.abs(j), 1e-10));
        if (n === 0) {
          // La propia portadora conserva su nombre y sus datos (lectura del generador, marcadores...)
          lista.push(Object.assign({}, em, { potenciaDbm: p, fmDe: em.nombre }));
        } else {
          lista.push(Object.assign({}, comun, { nombre: `${em.nombre} (FM ${n > 0 ? '+' : ''}${n})`, fcHz: em.fcHz + n * fm, potenciaDbm: p }));
        }
      }
    });
    return lista;
  }

  // Escenario con el estado de cada emisor en el instante t (por defecto, ahora)
  // (primero la variacion en el tiempo y despues las bandas laterales AM y los armonicos,
  // que siguen a su portadora)
  // Tecla RF ON/OFF del generador: con la salida cortada no llega ninguna señal al FSH4.
  // El cable y el DUT (DTF, Network Analyzer) no salen del generador y se mantienen.
  let salidaRf = true;
  function fijarSalidaRf(on) {
    salidaRf = !!on;
    version += 1;
  }

  // ---------- Cadena de recepcion: antena Yagi -> filtro paso banda BPF-1 -> cable -> FSH4 ----------
  // yagi: con la antena, cada emisor llega con la ganancia de la Yagi en su direccion de llegada
  //       (sus niveles son los que daria una antena isotropica de 0 dBi). Sin ella, conexion
  //       directa (latiguillo). Diagrama horizontal en diagramaDb; apuntamiento en grados (0-360,
  //       sentido horario como un azimut). Cada emisor llega desde azimutDeg (0 por defecto); los
  //       moviles (origen 'Usuarios') sin azimut llegan de todas partes: ganancia media del diagrama.
  // BPF-1: filtro de cavidades sintonizable. Respuesta Butterworth o Chebyshev de orden n con la
  //       transformacion paso bajo -> paso banda Ω = (f² - f0²) / (f·BW), BW a -3 dB. Perdida de
  //       insercion por el Q de las cavidades (Qu) y rechazo maximo limitado (fugas, acoplamientos).
  //       BYPASS: un rele lo puentea (por defecto, para no cambiar los escenarios).
  const TIPOS_FILTRO = ['Butterworth', 'Chebyshev'];
  const CADENA_INICIAL = {
    yagi: false, gananciaDbi: 11, apuntamientoDeg: 0, fbDb: 18, sllDb: 15,
    bypass: true, f0Hz: 2.14e9, anchoHz: 20e6, tipo: 'Butterworth', orden: 5, rizadoDb: 0.5,
    qu: 3000, rechazoDb: 80, perdidaConectoresDb: 0.2,
    comoDut: false
  };
  const cadena = Object.assign({}, CADENA_INICIAL);
  let cacheFiltro = null;

  const limitar = (v, a, b, def) => (Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : def);
  function fijarCadenaRx(parcial) {
    const p = parcial || {};
    ['yagi', 'bypass', 'comoDut'].forEach((k) => { if (typeof p[k] === 'boolean') cadena[k] = p[k]; });
    if (p.gananciaDbi !== undefined) cadena.gananciaDbi = limitar(p.gananciaDbi, 0, 20, cadena.gananciaDbi);
    if (Number.isFinite(Number(p.apuntamientoDeg))) cadena.apuntamientoDeg = normalizarAzimut(Number(p.apuntamientoDeg));
    if (p.fbDb !== undefined) cadena.fbDb = limitar(p.fbDb, 6, 35, cadena.fbDb);
    if (p.sllDb !== undefined) cadena.sllDb = limitar(p.sllDb, 6, 30, cadena.sllDb);
    if (p.f0Hz !== undefined) cadena.f0Hz = limitar(p.f0Hz, 30e6, 6e9, cadena.f0Hz);
    if (Number(p.anchoHz) > 0) cadena.anchoHz = Number(p.anchoHz);
    if (TIPOS_FILTRO.indexOf(p.tipo) >= 0) cadena.tipo = p.tipo;
    if (p.orden !== undefined) cadena.orden = Math.round(limitar(p.orden, 2, 8, cadena.orden));
    if (p.rizadoDb !== undefined) cadena.rizadoDb = limitar(p.rizadoDb, 0.01, 2, cadena.rizadoDb);
    if (p.qu !== undefined) cadena.qu = limitar(p.qu, 200, 20000, cadena.qu);
    if (p.rechazoDb !== undefined) cadena.rechazoDb = limitar(p.rechazoDb, 30, 120, cadena.rechazoDb);
    // Ancho de banda realizable con cavidades: 0.2 % a 50 % de f0 (y al menos 100 kHz)
    cadena.anchoHz = Math.min(0.5 * cadena.f0Hz, Math.max(100e3, 0.002 * cadena.f0Hz, cadena.anchoHz));
    cacheFiltro = null;
    version += 1;
    return cadenaRx();
  }
  function cadenaRx() {
    return Object.assign({}, cadena, { perdidaInsercionDb: perdidaInsercionDb(), anchoHazDeg: anchoHazDeg(), gananciaMediaDbi: gananciaMediaDbi() });
  }

  // ---------- Diagrama de radiacion horizontal de la Yagi ----------
  function normalizarAzimut(a) {
    const r = ((a % 360) + 360) % 360;
    return Math.round(r * 10) / 10 % 360;
  }
  // Ancho del haz a -3 dB a partir de la ganancia (Kraus: G ≈ 30000 / θ²; plano H ≈ plano E)
  function anchoHazDeg() {
    return Math.min(180, Math.sqrt(30000 / Math.pow(10, cadena.gananciaDbi / 10)));
  }
  // Ganancia relativa (dB, <= 0) a deltaDeg grados del eje:
  //  - lobulo principal parabolico en dB (-3 dB a ±θ3/2, como el modelo de 3GPP TR 36.814),
  //  - lobulos laterales a -SLL dB con nulos entre ellos, separados un ancho de haz,
  //  - lobulo trasero a -F/B dB centrado en 180°,
  //  - suelo de -40 dB (nulos reales, multitrayecto).
  function diagramaDb(deltaDeg) {
    const d = Math.abs(((((deltaDeg + 180) % 360) + 360) % 360) - 180);
    const t3 = anchoHazDeg();
    const principal = -12 * Math.pow(d / t3, 2);
    let lateral = -Infinity;
    if (d > t3 * 0.9) lateral = -cadena.sllDb - 2 * (d - t3) / t3 - 22 * Math.pow(Math.sin((Math.PI * (d - t3 * 0.9)) / (t3 * 0.9)), 2);
    const trasero = -cadena.fbDb - 12 * Math.pow((180 - d) / Math.max(t3 * 1.4, 1), 2);
    return Math.max(-40, principal, lateral, trasero);
  }
  // Ganancia media sobre 360° (emisores que llegan de todas partes), en dBi
  function gananciaMediaDbi() {
    let s = 0;
    for (let a = 0; a < 360; a += 1) s += Math.pow(10, diagramaDb(a + 0.5) / 10);
    return cadena.gananciaDbi + 10 * Math.log10(s / 360);
  }
  // Ganancia de la Yagi (dBi) para un emisor, segun de donde llega
  function gananciaAntenaDbi(em) {
    const az = Number(em.azimutDeg);
    const conAzimut = em.azimutDeg !== undefined && em.azimutDeg !== null && em.azimutDeg !== '' && Number.isFinite(az);
    if (!conAzimut && em.origen === 'Usuarios') return gananciaMediaDbi();
    return cadena.gananciaDbi + diagramaDb((conAzimut ? az : 0) - cadena.apuntamientoDeg);
  }
  function reiniciarCadenaRx() {
    Object.assign(cadena, CADENA_INICIAL);
    cacheFiltro = null;
    version += 1;
  }

  // Prototipo paso bajo normalizado (-3 dB en Ω = 1): polos y ganancia; se guarda hasta el proximo cambio
  function prototipoFiltro() {
    if (cacheFiltro) return cacheFiltro;
    const n = cadena.orden;
    const cheb = cadena.tipo === 'Chebyshev';
    const eps = Math.sqrt(Math.pow(10, cadena.rizadoDb / 10) - 1);
    const a = cheb ? Math.asinh(1 / eps) / n : 0;
    // Chebyshev: el rizado acaba en Ω = 1; el punto de -3 dB esta en cosh(acosh(1/ε)/n)
    const x3 = cheb ? Math.cosh(Math.acosh(1 / eps) / n) : 1;
    const polos = [];
    let kr = 1;
    let ki = 0;
    const gs = [];
    for (let k = 1; k <= n; k++) {
      const th = ((2 * k - 1) * Math.PI) / (2 * n);
      const pr = cheb ? -Math.sinh(a) * Math.sin(th) : -Math.sin(th);
      const pi = cheb ? Math.cosh(a) * Math.cos(th) : Math.cos(th);
      polos.push([pr, pi]);
      // K = prod(-p_k) (real por los pares conjugados)
      const nr = kr * -pr - ki * -pi;
      ki = kr * -pi + ki * -pr;
      kr = nr;
    }
    let K = kr;
    if (cheb && n % 2 === 0) K /= Math.sqrt(1 + eps * eps);
    // Coeficientes g_k del prototipo en escalera (perdida por disipacion de las cavidades)
    if (cheb) {
      const beta = Math.log(1 / Math.tanh(cadena.rizadoDb / 17.37));
      const gam = Math.sinh(beta / (2 * n));
      const ak = (k) => Math.sin(((2 * k - 1) * Math.PI) / (2 * n));
      const bk = (k) => gam * gam + Math.pow(Math.sin((k * Math.PI) / n), 2);
      gs.push((2 * ak(1)) / gam);
      for (let k = 2; k <= n; k++) gs.push((4 * ak(k - 1) * ak(k)) / (bk(k - 1) * gs[k - 2]));
    } else {
      for (let k = 1; k <= n; k++) gs.push(2 * Math.sin(((2 * k - 1) * Math.PI) / (2 * n)));
    }
    cacheFiltro = { polos, K, x3, sumaG: gs.reduce((s, g) => s + g, 0) };
    return cacheFiltro;
  }

  // Perdida de insercion en el centro (dB): 4.343·Σg·f0/(BW·Qu) mas los conectores.
  // Para Chebyshev el BW del prototipo es el del rizado (mas estrecho que el de -3 dB).
  function perdidaInsercionDb() {
    const pr = prototipoFiltro();
    const fbw = cadena.anchoHz / cadena.f0Hz / pr.x3;
    return (4.343 * pr.sumaG) / (fbw * cadena.qu) + cadena.perdidaConectoresDb;
  }

  // Respuesta compleja del filtro sin perdidas H(f) (|H| = 1 en el centro para Butterworth)
  function respuestaFiltro(fHz) {
    const pr = prototipoFiltro();
    const f = Math.max(Math.abs(fHz), 1);
    const om = ((f * f - cadena.f0Hz * cadena.f0Hz) / (f * cadena.anchoHz)) * pr.x3;
    // H(jΩ) = K / prod(jΩ - p_k)
    let re = 1;
    let im = 0;
    for (let i = 0; i < pr.polos.length; i++) {
      const fr = -pr.polos[i][0];
      const fi = om - pr.polos[i][1];
      const nr = re * fr - im * fi;
      im = re * fi + im * fr;
      re = nr;
    }
    const m2 = re * re + im * im;
    return { re: (pr.K * re) / m2, im: (-pr.K * im) / m2 };
  }

  // Transmision en potencia del BPF-1 (con perdidas y rechazo maximo), lineal
  function transmisionFiltro(fHz) {
    const h = respuestaFiltro(fHz);
    const piso = Math.pow(10, -cadena.rechazoDb / 10);
    return Math.pow(10, -perdidaInsercionDb() / 10) * (h.re * h.re + h.im * h.im + piso);
  }
  function filtroDb(fHz) {
    return 10 * Math.log10(transmisionFiltro(fHz));
  }

  // Ganancia media del filtro sobre el ancho ocupado de una señal (64 puntos)
  function transmisionMedia(f1, f2) {
    if (!(f2 > f1)) return transmisionFiltro(f1);
    const N = 64;
    let s = 0;
    for (let i = 0; i < N; i++) s += transmisionFiltro(f1 + ((i + 0.5) * (f2 - f1)) / N);
    return s / N;
  }

  // Aplica la Yagi y el BPF-1 a los emisores. Los tonos bajan con |H(f)|²; las señales anchas
  // guardan su ganancia media (rxG) y la forma del filtro se aplica punto a punto en
  // potenciaEnRbw y potenciaBanda (factor |H(f)|² / rxG), asi que el flanco recorta la señal.
  function conCadenaRx(emisores) {
    const filtrar = !cadena.bypass;
    if (!cadena.yagi && !filtrar) return emisores;
    const mediaYagi = cadena.yagi ? gananciaMediaDbi() : 0;
    return emisores.map((em) => {
      const g = !cadena.yagi ? 0 : (em.origen === 'Usuarios' && (em.azimutDeg === undefined || em.azimutDeg === null || em.azimutDeg === '')) ? mediaYagi : gananciaAntenaDbi(em);
      const c = Object.assign({}, em, { potenciaDbm: em.potenciaDbm + g });
      if (!filtrar || em.apagado) return c;
      if (em.tipo === 'cw') {
        c.potenciaDbm += 10 * Math.log10(transmisionFiltro(em.fcHz));
        return c;
      }
      const w = Math.max(1, em.anchoHz || 0);
      const media = transmisionMedia(em.fcHz - w / 2, em.fcHz + w / 2);
      c.potenciaDbm += 10 * Math.log10(media);
      c.rxG = media;
      return c;
    });
  }

  function escenarioEfectivo(esc, t) {
    const e = esc || escenario();
    if (entradaOcupada()) return Object.assign({}, e, { emisores: [] });
    // Generador externo del bus virtual (rf_externo.js): sus portadoras se suman en RF IN, como
    // con un combinador; no pasan por la cadena del SG-8 (Yagi, BPF) ni dependen de su RF ON/OFF
    const externos = global.FSH4RfExterno ? global.FSH4RfExterno.emisores() : [];
    if (!salidaRf) return Object.assign({}, e, { emisores: externos });
    const variados = variarEmisores(e, t);
    const finales = conCadenaRx(conArmonicos(conModulacionFm(conModulacionAm(variados))));
    if (externos.length) return Object.assign({}, e, { emisores: finales.concat(externos) });
    return finales === e.emisores ? e : Object.assign({}, e, { emisores: finales });
  }

  // Rafagas: intermitente = { periodoS, ciclo (fraccion encendida), desfaseS }.
  // El periodo puede ser de microsegundos (ranuras TDMA de GSM: 4.615 ms y 1/8 de ciclo).
  function enRafaga(int, t) {
    const per = Math.max(1e-6, Number(int.periodoS) || 1);
    const fase = (((t + (int.desfaseS || 0)) % per) + per) % per / per;
    return fase < int.ciclo;
  }
  // Ultimo flanco de subida (o de bajada) de una rafaga en o antes del instante t
  function ultimoFlanco(int, t, bajada) {
    const per = Math.max(1e-6, Number(int.periodoS) || 1);
    const desf = int.desfaseS || 0;
    let t0 = t - ((((t + desf) % per) + per) % per);          // inicio del periodo actual
    if (bajada) { t0 += int.ciclo * per; if (t0 > t) t0 -= per; }
    return t0;
  }

  function variarEmisores(e, t) {
    if (!e.emisores.some(esVariable)) return e.emisores;
    if (typeof t !== 'number') t = tiempoS();
    return e.emisores.map((em) => {
        if (!esVariable(em)) return em;
        const c = Object.assign({}, em);
        if (em.pim) {
          const a = e.emisores.find((x) => x.nombre === em.pim.a);
          const b = e.emisores.find((x) => x.nombre === em.pim.b);
          if (!a || !b || a.apagado || b.apagado) {
            c.apagado = true;
          } else {
            c.fcHz = em.pim.m * a.fcHz - em.pim.n * b.fcHz;
            c.potenciaDbm = em.pim.baseDbm + em.pim.m * (a.potenciaDbm - em.pim.refA) + em.pim.n * (b.potenciaDbm - em.pim.refB);
          }
        }
        if (em.intermitente && !enRafaga(em.intermitente, t)) c.apagado = true;
        if (em.deriva) c.fcHz = em.fcHz + em.deriva.amplitudHz * Math.sin((2 * Math.PI * t) / Math.max(0.1, em.deriva.periodoS));
        if (em.fluctuacionDb) c.potenciaDbm = c.potenciaDbm + em.fluctuacionDb * Math.sin((2 * Math.PI * t) / 5.3 + (em.fcHz % 7));
        return c;
    });
  }

  // Un cambio en el escenario (generador) invalida los barridos guardados
  function notificarCambio() {
    version += 1;
  }

  function registrarEscenario(id, def) {
    escenarios[id] = def;
    version += 1;
  }

  function seleccionarEscenario(id) {
    if (!escenarios[id]) return false;
    idActual = id;
    version += 1;
    return true;
  }

  // Segmentos de densidad espectral plana [a, b] Hz con densidad p (mW/Hz)
  function segmentosEmisor(e) {
    const pTotal = dbmAMw(e.potenciaDbm);
    if (e.tipo === 'cw') return [];
    const w = Math.max(1, e.anchoHz);
    const p = pTotal / w;
    const a = e.fcHz - w / 2;
    const b = e.fcHz + w / 2;
    // Borde suave (GSM, CDMA2000): el rectangulo se convoluciona con una gaussiana de
    // desviacion `borde` Hz. Conserva la potencia; la mitad cae fuera de [a, b].
    const borde = e.tipo === 'banda' ? bordeHz(e) : 0;
    const segs = [{ a, b, p, borde }];
    if (e.tipo === 'banda' && typeof e.aclrDbc === 'number') {
      // Fuga a los canales adyacentes (regeneracion espectral del amplificador): dos escalones
      // pegados al borde del canal, de un ancho de canal cada uno; el segundo, 15 dB mas bajo.
      // aclrDbc es el ACLR que mediria el analizador: la potencia en el canal adyacente (mismo
      // ancho, a la separacion de canales del estandar) respecto a la del canal. Como ese canal
      // no empieza en el borde, el escalon se ajusta para que reciba justo esa potencia.
      // Con borde suave, el faldon de la propia modulacion ya pone potencia en el canal
      // adyacente: el escalon solo aporta lo que falta (nada, si el faldon ya pasa de aclrDbc).
      const k2 = Math.pow(10, -15 / 10);
      const s = Math.max(w, Math.min(2 * w, separacionCanalHz(e)));
      const enAdyacente = (2 * w - s) + k2 * (s - w);              // Hz de escalon 1 equivalentes
      const enCanal = borde > 0 ? w - 2 * borde * integralCola(0) : w;
      const faldon = borde > 0 ? borde * (integralCola((s - w) / borde) - integralCola(s / borde)) : 0;
      const p1 = p * Math.max(0, Math.pow(10, e.aclrDbc / 10) * enCanal - faldon) / enAdyacente;
      if (p1 > 0) {
        const p2 = p1 * k2;
        segs.push({ a: b, b: b + w, p: p1, borde }, { a: a - w, b: a, p: p1, borde });
        segs.push({ a: b + w, b: b + 2 * w, p: p2, borde }, { a: a - 2 * w, b: a - w, p: p2, borde });
      }
    }
    return segs;
  }

  // Ancho de los bordes de la banda (desviacion de la gaussiana, Hz). Por defecto, abruptos.
  //  - GSM (GMSK, BT = 0.3): 20 kHz deja el 0.5 % de la potencia mas alla de ±125 kHz
  //    (ancho de banda ocupado del 99 %, unos 250 kHz).
  //  - CDMA2000 (filtro de banda base de IS-95/IS-2000): 30 kHz da unos -1 dB a 590 kHz del
  //    centro (fin de la banda de paso) y menos de -40 dB a 740 kHz (banda eliminada).
  // Un emisor puede fijarlo con bordeHz.
  const BORDE_ESTANDAR_HZ = { 'GSM': 20e3, 'CDMA2000': 30e3 };
  function bordeHz(e) {
    if (Number(e.bordeHz) >= 0 && e.bordeHz !== undefined && e.bordeHz !== null) return Number(e.bordeHz);
    return BORDE_ESTANDAR_HZ[e.estandar] || 0;
  }

  // Separacion entre centros de canales adyacentes: la del estandar respecto al ancho ocupado
  // (WCDMA 5 MHz para 3.84 MHz, LTE 10 MHz para 9 MHz...). Un emisor puede fijarla con espaciadoHz.
  const SEPARACION_RELATIVA = {
    '3GPP WCDMA': 5 / 3.84, 'LTE FDD': 1 / 0.9, 'LTE TDD': 1 / 0.9, 'NR': 100 / 98, 'GSM': 1,
    'NB-IoT': 0.2 / 0.18, 'DVB-T': 8 / 7.61, 'CDMA2000': 1.25 / 1.2288
  };
  function separacionCanalHz(e) {
    if (Number(e.espaciadoHz) > 0) return Number(e.espaciadoHz);
    const w = Math.max(1, e.anchoHz);
    return w * (SEPARACION_RELATIVA[e.estandar] || 1.3);              // 1.3: como User Std en ACLR
  }

  // Aporte (mW) del ruido de fase de una portadora a un RBW situado a d Hz de su borde.
  // Las señales anchas de densidad plana usan la convolucion del canal con L(f).
  function aporteRuidoFase(p, d, bn) {
    if (!p.medio) return p.mw * ruidoFaseLineal(d) * bn;
    const ancho = 2 * p.medio;
    return (p.mw / ancho) * bn * (ruidoFaseAcumulado(d) - ruidoFaseAcumulado(d + ancho));
  }

  // Escenario preparado para evaluar muchos puntos con el mismo RBW (un barrido):
  //  - tonos y segmentos de densidad calculados una sola vez,
  //  - descartado lo que no puede llegar a la ventana [inicioHz, finHz] (mas 8 sigma del filtro),
  //  - ruido de fase solo de las portadoras que asoman por encima de sueloMw - 30 dB en la
  //    ventana, cada una con la distancia a partir de la cual ya no se nota (dMax).
  // Con sueloMw = 0 no se descarta ruido de fase (resultado exacto en cualquier punto).
  function compilar(esc, rbwHz, inicioHz, finHz, sueloMw) {
    const sigma = rbwHz / (2 * Math.sqrt(2 * Math.LN2));
    const lo = Math.min(inicioHz, finHz) - 8 * sigma;
    const hi = Math.max(inicioHz, finHz) + 8 * sigma;
    const tonos = [];
    const segs = [];
    esc.emisores.forEach((em) => {
      if (em.apagado) return;
      if (em.tipo === 'cw') {
        if (em.fcHz >= lo && em.fcHz <= hi) tonos.push({ f: em.fcHz, mw: dbmAMw(em.potenciaDbm) });
        return;
      }
      segmentosEmisor(em).forEach((s) => {
        const m = 8 * (s.borde || 0);
        if (s.b + m >= lo && s.a - m <= hi) segs.push(em.rxG ? Object.assign(s, { rxG: em.rxG }) : s);
      });
    });
    const fase = [];
    if (esc.ruidoFase) {
      const bn = rbwHz * ENBW_GAUSS;
      const umbral = sueloMw > 0 ? sueloMw * 1e-3 : 0;
      esc.ruidoFase.forEach((p) => {
        let dMax = Infinity;
        if (umbral > 0) {
          // Rejilla logaritmica de mayor a menor: la primera distancia con aporte visible
          dMax = 0;
          for (let i = RF_PASOS; i >= 0; i--) {
            const x = Math.pow(10, RF_LOG_MIN + ((RF_LOG_MAX - RF_LOG_MIN) * i) / RF_PASOS);
            if (aporteRuidoFase(p, x, bn) > umbral) { dMax = x * 1.06; break; }
          }
        }
        // Distancia del borde de la portadora a la ventana
        const dVentana = Math.max(0, inicioHz - (p.fcHz + p.medio), (p.fcHz - p.medio) - finHz);
        if (dVentana <= dMax) fase.push({ fcHz: p.fcHz, medio: p.medio, mw: p.mw, dMax });
      });
    }
    return { compilado: true, rbwHz, sigma, tonos, segs, fase };
  }

  // Potencia (mW) que capta un filtro RBW gaussiano centrado en fHz.
  // Devuelve por separado la de tonos (determinista) y la de señales tipo ruido.
  // esc puede ser un escenario o uno ya compilado para ese RBW (barridos).
  function potenciaEnRbw(fHz, rbwHz, esc) {
    const c = esc && esc.compilado && esc.rbwHz === rbwHz
      ? esc : compilar(esc || escenarioEfectivo(), rbwHz, fHz, fHz, 0);
    const sigma = c.sigma;
    const dosS2 = 2 * sigma * sigma;
    const lim = 8 * sigma;
    let cw = 0;
    let ruidosa = 0;
    const tonos = c.tonos;
    for (let i = 0; i < tonos.length; i++) {
      const d = fHz - tonos[i].f;
      if (d < lim && d > -lim) cw += tonos[i].mw * Math.exp(-(d * d) / dosS2);
    }
    const segs = c.segs;
    const k = sigma * Math.sqrt(2 * Math.PI);
    let hf = -1; // |H(f)|² del BPF-1 en este punto (solo si alguna señal pasa por el filtro)
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      // Borde suave: la gaussiana del borde y la del RBW se suman en cuadratura
      const st = s.borde ? Math.sqrt(sigma * sigma + s.borde * s.borde) : sigma;
      const limS = s.borde ? 8 * st : lim;
      if (fHz < s.a - limS || fHz > s.b + limS) continue;
      let v = s.p * k * (phi((s.b - fHz) / st) - phi((s.a - fHz) / st));
      if (s.rxG) {
        if (hf < 0) hf = transmisionFiltro(fHz);
        v *= hf / s.rxG;
      }
      ruidosa += v;
    }
    // Ruido de fase (solo en el escenario medido): faldas alrededor de las portadoras fuertes.
    // Dentro del propio RBW manda la forma del filtro, asi que se cuenta a partir de 1 RBW.
    const fase = c.fase;
    if (fase.length) {
      const bn = rbwHz * ENBW_GAUSS;
      for (let i = 0; i < fase.length; i++) {
        const p = fase[i];
        const d = Math.abs(fHz - p.fcHz) - p.medio;
        if (d > rbwHz && d <= p.dMax) ruidosa += aporteRuidoFase(p, d, bn);
      }
    }
    return { cw, ruidosa };
  }

  // Potencia total (mW) de los emisores dentro de [f1, f2] Hz (integral exacta)
  function potenciaBanda(f1Hz, f2Hz, esc) {
    const e = esc || escenarioEfectivo();
    let total = 0;
    e.emisores.forEach((em) => {
      if (em.apagado) return;
      if (em.tipo === 'cw') {
        if (em.fcHz >= f1Hz && em.fcHz <= f2Hz) total += dbmAMw(em.potenciaDbm);
        return;
      }
      segmentosEmisor(em).forEach((s) => {
        if (em.rxG) {
          // Con el BPF-1: integral numerica de la densidad por la forma del filtro
          const g = s.borde || 0;
          const lo = Math.max(f1Hz, s.a - 10 * g);
          const hi = Math.min(f2Hz, s.b + 10 * g);
          if (!(hi > lo)) return;
          const N = 256;
          const paso = (hi - lo) / N;
          let suma = 0;
          for (let i = 0; i < N; i++) {
            const f = lo + (i + 0.5) * paso;
            const dens = g ? phi((f - s.a) / g) - phi((f - s.b) / g) : (f >= s.a && f <= s.b ? 1 : 0);
            suma += dens * transmisionFiltro(f);
          }
          total += (s.p * suma * paso) / em.rxG;
          return;
        }
        if (s.borde) {
          // Integral del rectangulo suavizado: p·[phi((f-a)/σ) - phi((f-b)/σ)] entre f1 y f2
          const g = s.borde;
          const I = (x) => integralPhi((x - s.a) / g) - integralPhi((x - s.b) / g);
          const hi = Math.min(f2Hz, s.b + 10 * g);
          const lo = Math.max(f1Hz, s.a - 10 * g);
          if (hi > lo) total += s.p * g * (I(hi) - I(lo));
          return;
        }
        const a = Math.max(s.a, f1Hz);
        const b = Math.min(s.b, f2Hz);
        if (b > a) total += s.p * (b - a);
      });
    });
    return total;
  }

  // Potencia total de todos los emisores (mW): lo que ve un sensor de banda ancha
  function potenciaTotal(esc) {
    return potenciaBanda(0, 1e12, esc);
  }

  // ===================================================================================
  // Imperfecciones del propio analizador. Cifras de la hoja de datos del R&S FSH4
  // (version 15.01, julio 2013); las marcadas "estimado" no figuran en ella. Ver docs/FIDELIDAD.md.
  // ===================================================================================

  // DANL tipico (dBm/Hz) con 0 dB de atenuacion: [hasta Hz, valor]. Hoja de datos, valores "typ.".
  // Por debajo de 100 kHz la hoja no da cifra con preamplificador: se usa la de sin preamplificador.
  const DANL_TIPICO = {
    sin: [[1e5, -118], [1e6, -125], [1e7, -144], [2e9, -146], [Infinity, -143]],
    con: [[1e5, -118], [1e6, -143], [1e7, -161], [1e9, -165], [2e9, -163], [Infinity, -159]]
  };
  // Intercepto de 3.er orden (dBm, en la entrada con 0 dB de atenuacion). Sin preamplificador,
  // valores tipicos; con preamplificador la hoja solo da el minimo garantizado.
  function toiDbm(fHz, preamp) {
    if (preamp) return fHz < 300e6 ? -15 : -12;
    return fHz < 300e6 ? 11 : 15;
  }
  // Intercepto de 2.o armonico (SHI, dBm), valores nominales de la hoja de datos
  function shiDbm(fHz, preamp) {
    if (preamp) return 0;
    if (fHz < 1.5e9) return 40;
    if (fHz < 3e9) return 30;
    return 20;
  }
  // Compresion de 1 dB en el mezclador (estimado: unos 12 dB por debajo del TOI). Con preamplificador
  // baja lo mismo que el TOI (27 dB).
  const P1DB_MEZCLADOR_DBM = 3;
  const P1DB_BAJADA_PREAMP_DB = 27;
  const MARGEN_AD_DB = 12;   // margen del convertidor A/D sobre el nivel de referencia (estimado)
  // Ruido de fase SSB (dBc/Hz) frente a la separacion a la portadora. 30 kHz, 100 kHz y 1 MHz
  // son los tipicos de la hoja de datos (a 500 MHz); 1 kHz, 10 kHz y 10 MHz son estimados.
  const RUIDO_FASE = [[1e3, -88], [1e4, -100], [3e4, -105], [1e5, -110], [1e6, -127], [1e7, -135]];
  const RUIDO_FASE_LOG = RUIDO_FASE.map(([f, l]) => [Math.log10(f), l]);

  function ruidoFaseDbcHz(desvioHz) {
    const x = Math.log10(Math.max(1, desvioHz));
    const t = RUIDO_FASE_LOG;
    if (x <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) {
      if (x <= t[i][0]) {
        const k = (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
        return t[i - 1][1] + k * (t[i][1] - t[i - 1][1]);
      }
    }
    return t[t.length - 1][1];
  }

  // Integral acumulada del ruido de fase, F(x) = ∫ de x a 100 MHz de L(f) df (en veces/Hz·Hz),
  // en una rejilla logaritmica. Sirve para la convolucion con una señal ancha de densidad plana.
  const RF_LOG_MIN = 0;
  const RF_LOG_MAX = 8;
  const RF_PASOS = 400;
  const RUIDO_FASE_ACUM = (function () {
    const xs = [];
    for (let i = 0; i <= RF_PASOS; i++) xs.push(Math.pow(10, RF_LOG_MIN + ((RF_LOG_MAX - RF_LOG_MIN) * i) / RF_PASOS));
    const acum = new Array(xs.length).fill(0);
    for (let i = xs.length - 2; i >= 0; i--) {
      const l1 = Math.pow(10, ruidoFaseDbcHz(xs[i]) / 10);
      const l2 = Math.pow(10, ruidoFaseDbcHz(xs[i + 1]) / 10);
      acum[i] = acum[i + 1] + 0.5 * (l1 + l2) * (xs[i + 1] - xs[i]);
    }
    return acum;
  })();
  // L(f) en veces (no dB) en la misma rejilla: evita un Math.pow por punto del barrido
  const RUIDO_FASE_LIN = (function () {
    const v = [];
    for (let i = 0; i <= RF_PASOS; i++) {
      v.push(Math.pow(10, ruidoFaseDbcHz(Math.pow(10, RF_LOG_MIN + ((RF_LOG_MAX - RF_LOG_MIN) * i) / RF_PASOS)) / 10));
    }
    return v;
  })();
  function interpolarRejilla(tabla, x, fuera) {
    const pos = ((Math.log10(Math.max(1, x)) - RF_LOG_MIN) / (RF_LOG_MAX - RF_LOG_MIN)) * RF_PASOS;
    if (pos >= RF_PASOS) return fuera;
    const i = Math.floor(pos);
    const k = pos - i;
    return tabla[i] * (1 - k) + tabla[i + 1] * k;
  }
  function ruidoFaseAcumulado(x) {
    return interpolarRejilla(RUIDO_FASE_ACUM, x, 0);
  }
  function ruidoFaseLineal(x) {
    return interpolarRejilla(RUIDO_FASE_LIN, x, RUIDO_FASE_LIN[RF_PASOS]);
  }

  function atenuacion(estado) {
    return Math.max(0, Number(estado && estado.atenuacionDb) || 0);
  }

  // Ruido propio del analizador (DANL) en dBm/Hz en fHz, segun atenuador y preamplificador.
  // Sin fHz se usa la frecuencia central.
  function danlDbmHz(estado, fHz) {
    const f = Number.isFinite(fHz) ? fHz : (Number(estado.frecuenciaCentroGhz) || 1) * 1e9;
    const tabla = estado.preamp ? DANL_TIPICO.con : DANL_TIPICO.sin;
    let base = tabla[tabla.length - 1][1];
    for (let i = 0; i < tabla.length; i++) if (f < tabla[i][0]) { base = tabla[i][1]; break; }
    return base + atenuacion(estado);
  }
  // El DANL mas bajo de toda la banda con estos ajustes (para descartar lo que queda por debajo)
  function danlMinimoDbmHz(estado) {
    const tabla = estado.preamp ? DANL_TIPICO.con : DANL_TIPICO.sin;
    return Math.min(...tabla.map((t) => t[1])) + atenuacion(estado);
  }

  // Nivel de entrada (dBm) con el que el analizador comprime 1 dB
  function p1dbEntradaDbm(estado) {
    return P1DB_MEZCLADOR_DBM - (estado.preamp ? P1DB_BAJADA_PREAMP_DB : 0) + atenuacion(estado);
  }
  // Compresion de ganancia (dB) para una potencia total de entrada; 1 dB justo en P1dB
  function compresionDb(totalDbm, estado) {
    return 10 * Math.log10(1 + 0.2589 * Math.pow(10, (totalDbm - p1dbEntradaDbm(estado)) / 10));
  }

  // Lo que ve la pantalla: los emisores mas los productos que genera el propio analizador
  // (armonicos H2/H3, intermodulacion de 3.er orden, regeneracion espectral de señales anchas),
  // todo comprimido segun la potencia total de entrada, y las portadoras cuyo ruido de fase cuenta.
  function conDistorsionPropia(esc, estado) {
    const att = atenuacion(estado);
    const pre = !!estado.preamp;
    const activos = esc.emisores.filter((em) => !em.apagado && em.fcHz > 0);
    if (!activos.length) return esc;
    const totalDbm = mwADbm(activos.reduce((s, em) => s + dbmAMw(em.potenciaDbm), 0));
    const comp = compresionDb(totalDbm, estado);
    // Solo las señales fuertes en el mezclador (> -60 dBm) generan productos apreciables
    const fuertes = activos.filter((em) => em.potenciaDbm - att > -60)
      .sort((a, b) => b.potenciaDbm - a.potenciaDbm).slice(0, 6);
    const extra = [];
    const producto = (nombre, fcHz, anchoHz, potenciaDbm, cw) => {
      if (fcHz <= 0 || potenciaDbm < -200) return;
      extra.push({ nombre, origen: 'Analizador', propio: true, tipo: cw ? 'cw' : 'ruido', fcHz, anchoHz: cw ? 0 : anchoHz, potenciaDbm });
    };
    const ancho = (em) => (em.tipo === 'cw' ? 0 : Math.max(1, em.anchoHz || 0));
    fuertes.forEach((a) => {
      const toi = toiDbm(a.fcHz, pre) + att;
      const shi = shiDbm(a.fcHz, pre) + att;
      const cw = a.tipo === 'cw';
      producto(`H2 analizador (${a.nombre})`, 2 * a.fcHz, 2 * ancho(a), 2 * a.potenciaDbm - shi, cw);
      producto(`H3 analizador (${a.nombre})`, 3 * a.fcHz, 3 * ancho(a), 3 * a.potenciaDbm - 2 * toi - 9.5, cw);
      fuertes.forEach((b) => {
        if (b === a) return;
        producto(`IM3 analizador (2·${a.nombre}-${b.nombre})`, 2 * a.fcHz - b.fcHz, 2 * ancho(a) + ancho(b),
          2 * a.potenciaDbm + b.potenciaDbm - 2 * toi, cw && b.tipo === 'cw');
      });
    });
    const emisores = esc.emisores.map((em) => {
      if (em.apagado) return em;
      const c = Object.assign({}, em, { potenciaDbm: em.potenciaDbm - comp });
      // Regeneracion espectral de una señal ancha en el propio analizador: se suma a la del transmisor
      if (em.tipo === 'banda' && fuertes.indexOf(em) >= 0) {
        const propia = 2 * (em.potenciaDbm - toiDbm(em.fcHz, pre) - att);
        const tx = typeof em.aclrDbc === 'number' ? Math.pow(10, em.aclrDbc / 10) : 0;
        c.aclrDbc = 10 * Math.log10(tx + Math.pow(10, propia / 10));
      }
      return c;
    });
    extra.forEach((p) => { p.potenciaDbm -= comp; });
    const todos = emisores.concat(extra);
    // Ruido de fase del oscilador local alrededor de las portadoras fuertes
    const ruidoFase = todos.filter((em) => !em.apagado && em.potenciaDbm > -80 && em.fcHz > 0)
      .sort((a, b) => b.potenciaDbm - a.potenciaDbm).slice(0, 8)
      .map((em) => ({ fcHz: em.fcHz, medio: em.tipo === 'cw' ? 0 : Math.max(1, em.anchoHz || 0) / 2, mw: dbmAMw(em.potenciaDbm) }));
    return Object.assign({}, esc, { emisores: todos, ruidoFase, compresionDb: comp });
  }

  // Escenario tal como lo mide el analizador con sus ajustes actuales (instante t)
  function escenarioMedido(estado, t) {
    return conDistorsionPropia(escenarioEfectivo(null, t), estado);
  }

  // Indicadores de sobrecarga (manual: "overload information" en el diagrama).
  //  rf: la potencia total de entrada comprime el mezclador (> P1dB - 3 dB, unos 0.5 dB)
  //  if: una señal en pantalla (o a menos de 5 MHz) supera el nivel de referencia en mas de
  //      MARGEN_AD_DB y satura el A/D: el RBW es digital, despues del convertidor, y por eso
  //      puede haber sobrecarga con la traza dentro del diagrama (manual 5.1.2.2 y 5.1.4.3).
  //      El margen del A/D no figura en la hoja de datos: 12 dB es una estimacion.
  function sobrecarga(estado, inicioHz, finHz) {
    const esc = escenarioEfectivo();
    const activos = esc.emisores.filter((em) => !em.apagado && em.fcHz > 0);
    const totalDbm = activos.length ? mwADbm(activos.reduce((s, em) => s + dbmAMw(em.potenciaDbm), 0)) : -Infinity;
    const ref = Number(estado.referenciaDbm);
    const margenHz = 5e6;
    const enPantalla = activos.filter((em) => {
      const medio = em.tipo === 'cw' ? 0 : (em.anchoHz || 0) / 2;
      return em.fcHz + medio >= inicioHz - margenHz && em.fcHz - medio <= finHz + margenHz;
    });
    return {
      rf: totalDbm > p1dbEntradaDbm(estado) - 3,
      if: Number.isFinite(ref) && enPantalla.some((em) => em.potenciaDbm > ref + MARGEN_AD_DB),
      totalDbm,
      mezcladorDbm: totalDbm - atenuacion(estado),
      compresionDb: Number.isFinite(totalDbm) ? compresionDb(totalDbm, estado) : 0
    };
  }

  const parsearHz = U.parsearHz;

  // Barrido de espectro: n puntos entre inicioHz y finHz (dBm por punto)
  // Simula filtro RBW, ruido, filtro de video (VBW) y detector.
  function barrido(estado, inicioHz, finHz, n, semilla) {
    const rnd = crearAleatorio(semilla);
    const rbw = Math.max(1, parsearHz(estado.rbw, 30e3));
    const vbw = Math.max(1, parsearHz(estado.vbw, 300e3));
    const bnDb = 10 * Math.log10(rbw * ENBW_GAUSS);
    const ruidoRbw = (f) => dbmAMw(danlDbmHz(estado, f) + bnDb);
    const detector = estado.detector || 'Auto Peak';
    const paso = n > 1 ? (finHz - inicioHz) / (n - 1) : 0;
    // Escenario compilado una vez para todo el barrido: solo lo que cae en el span
    // (las submuestras llegan medio paso mas alla de cada extremo). Las rafagas mas rapidas
    // que el barrido (ranuras TDMA) se ven encendidas o apagadas segun el instante de cada punto.
    const swtS = Math.max(1e-6, (Number(estado.tiempoBarridoMs) || 100) / 1000);
    const partido = partirRafagas(estado, rbw, inicioHz - Math.abs(paso) / 2, finHz + Math.abs(paso) / 2,
      dbmAMw(danlMinimoDbmHz(estado) + bnDb), (em) => Number(em.intermitente.periodoS) < swtS);
    const tInicio = tiempoS() - swtS;
    // Submuestras en frecuencia por pixel para no perder señales estrechas entre pixeles
    // (al menos 4: el pico de un tono no se pierde aunque caiga entre dos pixeles)
    const nSub = Math.max(4, Math.min(12, Math.ceil(Math.abs(paso) / (rbw / 2))));
    // Muestras de ruido independientes que el detector combina en un pixel (manual 5.2.5.2):
    // el barrido pasa SWT/631 en cada pixel y el ruido de la FI cambia cada ~1/RBW, asi que
    // hay unas SWT·RBW/631. Por eso RMS se estabiliza al subir el SWT y Max/Min Peak se separan.
    // Con VBW < RBW el filtro de video promedia antes: muestras de video de RBW/VBW
    // exponenciales, independientes cada ~1/VBW.
    // Ancho de banda estadistico de un filtro gaussiano, (∫|H|²)²/∫|H|⁴ = 1.505·RBW: es el que
    // fija cuantas muestras de potencia de ruido independientes caben en un tiempo dado.
    const { mVideo, nVideo } = muestrasDetector(rbw, vbw, swtS, n, nSub);
    const AUTO = detector === 'Auto Peak';
    const MAX = AUTO || detector === 'Max Peak' || detector === 'Quasi Peak';
    const MIN = detector === 'Min Peak';
    const SAMPLE = detector === 'Sample';
    const mitad = Math.floor(nSub / 2);
    // Ruido (media 1) que ve cada detector sobre nVideo muestras de video:
    //   max -> cuantil u^(1/N); min -> 1-(1-u)^(1/N); RMS -> Gamma(N·m)/(N·m); sample -> una muestra
    const ruidoMax = () => cuantilGammaMedia1(mVideo, Math.pow(rnd(), 1 / Math.max(1, nVideo)));
    const ruidoMin = () => cuantilGammaMedia1(mVideo, 1 - Math.pow(1 - rnd(), 1 / Math.max(1, nVideo)));
    const ruidoRms = () => cuantilGammaMedia1(mVideo * Math.max(1, nVideo), rnd());
    const ruidoSample = () => cuantilGammaMedia1(mVideo, rnd());

    const salida = new Array(n);
    const minimos = AUTO ? new Array(n) : null;
    for (let i = 0; i < n; i++) {
      const f0 = inicioHz + i * paso;
      const ruidoMw = ruidoRbw(f0);
      const activas = partido.activas(tInicio + (n > 1 ? (swtS * i) / (n - 1) : 0));
      let max = -Infinity;
      let min = Infinity;
      let suma = 0;
      for (let k = 0; k < nSub; k++) {
        if (SAMPLE && k !== mitad) continue;
        const fk = nSub === 1 ? f0 : f0 + paso * ((k + 0.5) / nSub - 0.5);
        const p = partido.potencia(fk, activas);
        const fluct = p.ruidosa + ruidoMw;
        if (MAX) max = Math.max(max, p.cw + fluct * ruidoMax());
        if (MIN || AUTO) min = Math.min(min, p.cw + fluct * ruidoMin());
        if (SAMPLE) suma = p.cw + fluct * ruidoSample();
        else if (!MAX && !MIN) suma += (p.cw + fluct * ruidoRms()) / nSub;  // RMS y Average
      }
      salida[i] = mwADbm(MAX ? max : MIN ? min : suma);
      if (AUTO) minimos[i] = mwADbm(min);
    }
    // Auto Peak muestra el maximo y el minimo de cada pixel: la traza (y los marcadores)
    // usan el maximo; el minimo va aparte para dibujar el ancho del ruido.
    if (AUTO) salida.minimos = minimos;
    return salida;
  }

  // Muestras de ruido que combina el detector (ver barrido): mVideo muestras de FI por muestra
  // de video y nVideo muestras de video por submuestra en frecuencia
  function muestrasDetector(rbw, vbw, swtS, n, nSub) {
    const tPixelS = swtS / Math.max(1, n);
    return {
      mVideo: Math.max(1, rbw / vbw),
      nVideo: Math.max(1, tPixelS * 1.505 * Math.min(rbw, vbw)) / nSub
    };
  }

  // Valor medio (en potencia lineal, ruido de media 1) que da el detector sobre ruido puro con
  // los ajustes actuales. El Noise Marker divide por el para corregir el detector (manual 5.2.6.8):
  // Max Peak y Auto Peak leen el ruido por encima de su media, Min Peak por debajo.
  function mediaDetectorRuido(estado, inicioHz, finHz, n) {
    const detector = estado.detector || 'Auto Peak';
    const max = detector === 'Auto Peak' || detector === 'Max Peak' || detector === 'Quasi Peak';
    const min = detector === 'Min Peak';
    if (!max && !min) return 1;                 // RMS, Average y Sample: la media es la del ruido
    const rbw = Math.max(1, parsearHz(estado.rbw, 30e3));
    const vbw = Math.max(1, parsearHz(estado.vbw, 300e3));
    const paso = n > 1 ? Math.abs(finHz - inicioHz) / (n - 1) : 0;
    const nSub = Math.max(4, Math.min(12, Math.ceil(paso / (rbw / 2))));
    const swtS = Math.max(1e-6, (Number(estado.tiempoBarridoMs) || 100) / 1000);
    const { mVideo, nVideo } = muestrasDetector(rbw, vbw, swtS, n, nSub);
    // El pixel toma el maximo (o el minimo) de nSub submuestras de nVideo muestras cada una:
    // media por cuadratura sobre la distribucion de ese extremo
    const nTotal = Math.max(1, nVideo) * nSub;
    const K = 400;
    let suma = 0;
    for (let k = 0; k < K; k++) {
      const u = (k + 0.5) / K;
      suma += cuantilGammaMedia1(mVideo, max ? Math.pow(u, 1 / nTotal) : 1 - Math.pow(1 - u, 1 / nTotal));
    }
    return suma / K;
  }

  // Cuantil p de Gamma(a)/a (media 1): ruido en potencia promediado sobre a muestras.
  // a = 1 es la exponencial exacta; si no, aproximacion de Wilson-Hilferty.
  function cuantilGammaMedia1(a, p) {
    const q = Math.min(1 - 1e-12, Math.max(1e-12, p));
    if (a <= 1.0001) return -Math.log(1 - q);
    const c = 1 / (9 * a);
    const v = 1 - c + normalInversa(q) * Math.sqrt(c);
    return v > 0 ? v * v * v : 0;
  }

  // Inversa de la normal estandar (Acklam, error < 1.2e-9)
  function normalInversa(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425;
    if (p < pl) {
      const q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - pl) {
      const q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  // Separa del escenario los emisores con rafagas que elige `elegir` (em -> bool): el resto se
  // compila una vez (con la distorsion propia del analizador) y cada rafaga aparte, para sumarla
  // solo en los instantes en que esta encendida. Sin rafagas elegidas equivale a escenarioMedido.
  //   activas(t)          indices de las rafagas encendidas en t
  //   potencia(f, activas) potencia en el RBW (como potenciaEnRbw)
  function partirRafagas(estado, rbw, inicioHz, finHz, sueloMw, elegir) {
    const base = escenario();
    const rafagas = base.emisores.filter((em) => !em.apagado && em.intermitente && elegir(em));
    const efectivo = escenarioEfectivo();
    let fijo;
    let partes = [];
    if (!rafagas.length) {
      fijo = compilar(conDistorsionPropia(efectivo, estado), rbw, inicioHz, finHz, sueloMw);
    } else {
      const nombres = new Set(rafagas.map((em) => em.nombre));
      const resto = efectivo.emisores.filter((em) => !nombres.has(em.nombre) && !nombres.has(em.armonicoDe) && !nombres.has(em.bandaLateralDe));
      fijo = compilar(conDistorsionPropia(Object.assign({}, efectivo, { emisores: resto }), estado), rbw, inicioHz, finHz, sueloMw);
      partes = rafagas.map((em) => ({
        int: em.intermitente,
        c: compilar(escenarioEfectivo({ emisores: [Object.assign({}, em, { intermitente: null })] }), rbw, inicioHz, finHz, sueloMw)
      }));
    }
    const ninguna = [];
    return {
      rafagas,
      activas: (t) => (partes.length ? partes.map((p, i) => (enRafaga(p.int, t) ? i : -1)).filter((i) => i >= 0) : ninguna),
      potencia: (f, activas) => {
        const p = potenciaEnRbw(f, rbw, fijo);
        if (!activas.length) return p;
        let cw = p.cw;
        let ruidosa = p.ruidosa;
        activas.forEach((i) => { const q = potenciaEnRbw(f, rbw, partes[i].c); cw += q.cw; ruidosa += q.ruidosa; });
        return { cw, ruidosa };
      }
    };
  }

  // Nivel (dBm) de la linea del disparo de video: triggerVideoPct % del eje vertical (manual 5.1.4.4)
  function nivelDisparoVideoDbm(estado) {
    const rango = Number(estado.rangoVerticalDb) || 100;
    const refPos = Number.isFinite(Number(estado.refPosicion)) ? Number(estado.refPosicion) : 10;
    const sup = Number(estado.referenciaDbm) + ((10 - refPos) / 10) * rango;
    const pct = Math.max(5, Math.min(95, Number(estado.triggerVideoPct) || 50));
    return sup - (1 - pct / 100) * rango;
  }

  // Zero span (manual 5.2.1.5): potencia en la frecuencia central a lo largo del tiempo.
  // n puntos repartidos en el sweep time; cada punto ve los emisores tal como estan en su
  // instante (rafagas, deriva, fluctuacion).
  //  - Free Run: el barrido termina en el instante actual.
  //  - Trace Video: empieza en el ultimo flanco de subida que cruza la linea de disparo.
  //  - External Rise / Fall: empieza en el ultimo flanco de la rafaga que se mide (la que mas
  //    potencia aporta en la frecuencia central), como si el equipo diera su señal de disparo.
  //  En todos los casos con disparo se suma el retardo (Trigger Delay). Sin flanco: Free Run.
  function barridoTiempo(estado, fHz, n, semilla) {
    const rnd = crearAleatorio(semilla);
    const rbw = Math.max(1, parsearHz(estado.rbw, 30e3));
    const vbw = Math.max(1, parsearHz(estado.vbw, 300e3));
    const ruidoMw = dbmAMw(danlDbmHz(estado, fHz) + 10 * Math.log10(rbw * ENBW_GAUSS));
    const mVideo = Math.max(1, Math.min(20, Math.round(rbw / vbw)));
    const swtS = Math.max(1e-6, (Number(estado.tiempoBarridoMs) || 100) / 1000);
    const ahora = tiempoS();
    // Si solo hay rafagas (sin deriva ni fluctuacion) se evalua rapido: parte fija + rafagas
    const otrasVariaciones = escenario().emisores.some((em) => !em.apagado && (em.deriva || em.fluctuacionDb || em.pim));
    const partido = otrasVariaciones ? null : partirRafagas(estado, rbw, fHz, fHz, 0, () => true);
    const potenciaEn = (t) => (partido ? partido.potencia(fHz, partido.activas(t)) : potenciaEnRbw(fHz, rbw, escenarioMedido(estado, t)));
    const nivelEn = (t) => { const p = potenciaEn(t); return mwADbm(p.cw + p.ruidosa + ruidoMw); };

    let inicio = ahora - swtS;
    const fuente = estado.triggerFuente || 'Free Run';
    const retardoS = (Number(estado.triggerDelayMs) || 0) / 1000;
    let flanco = null;
    if (fuente === 'Trace Video') {
      const umbral = nivelDisparoVideoDbm(estado);
      const dt = swtS / Math.max(1, n - 1);
      let despues = nivelEn(ahora);
      const maxPasos = partido ? 4000 : 600;          // evaluar el escenario completo cuesta mas
      for (let k = 1; k <= maxPasos && flanco === null; k++) {
        const t = ahora - k * dt;
        const v = nivelEn(t);
        if (v < umbral && despues >= umbral) flanco = t + dt;
        despues = v;
      }
    } else if (fuente === 'External Rise' || fuente === 'External Fall') {
      const candidatas = escenario().emisores.filter((em) => !em.apagado && em.intermitente);
      let mejor = null;
      candidatas.forEach((em) => {
        const p = potenciaEnRbw(fHz, rbw, escenarioEfectivo({ emisores: [Object.assign({}, em, { intermitente: null })] }));
        const v = p.cw + p.ruidosa;
        if (!mejor || v > mejor.v) mejor = { em, v };
      });
      if (mejor) flanco = ultimoFlanco(mejor.em.intermitente, ahora, fuente === 'External Fall');
    }
    if (flanco !== null) inicio = flanco + retardoS;

    const salida = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = inicio + (n > 1 ? (swtS * i) / (n - 1) : 0);
      const p = potenciaEn(t);
      let s = 0;
      for (let k = 0; k < mVideo; k++) s += -Math.log(rnd());
      salida[i] = mwADbm(p.cw + (p.ruidosa + ruidoMw) * (s / mVideo));
    }
    return salida;
  }

  // ---------- Analizador de redes: DUT (filtro paso banda tipo Butterworth) ----------
  // Con comoDut, el BPF-1 de la cadena de recepcion se conecta entre el generador de
  // seguimiento y la entrada RF (S21) o al puerto de reflexion (S11). En BYPASS el rele lo
  // puentea: se mide una linea casi transparente.
  const DUT_BPF = { nombre: 'BPF-1', bpf: true, rlBandaDb: 20, retardoNs: 1.5 };
  function dutActivo(esc) {
    if (cadena.comoDut) return DUT_BPF;
    return (esc || escenario()).dut;
  }
  function s11Bpf(fHz) {
    if (cadena.bypass) return Math.pow(10, -30 / 10);
    // Lo que el filtro sin perdidas no deja pasar se refleja; en banda, la adaptacion de 20 dB
    const h = respuestaFiltro(fHz);
    const t = Math.min(1, h.re * h.re + h.im * h.im);
    const gBanda = Math.pow(10, -DUT_BPF.rlBandaDb / 10);
    return Math.min(1, Math.max(gBanda, 1 - t) + gBanda * 0.3 * Math.sin(fHz / 7e6) ** 2);
  }

  // ---------- Analizador de redes: cargas de un puerto (escenarios de la carta de Smith) ----------
  // dut.tipo === 'carga': puerto -> red L de adaptacion (opcional) -> linea (cable o adaptador,
  // opcional) -> carga. La red L lleva un condensador en paralelo en el puerto y una bobina en serie
  // hacia la carga. La linea gira Γ en sentido horario: Γ_in = Γ_L·e^(-2γl), con perdidas que
  // crecen con la raiz de f. Es un dispositivo de un puerto: S21 = 0.
  const MODELOS_CARGA = {
    carga50: 'Carga 50 Ω (patrón)',
    corto: 'Cortocircuito (patrón)',
    abierto: 'Circuito abierto (patrón)',
    serie: 'R + L + C en serie',
    paralelo: 'R ∥ L ∥ C en paralelo',
    resonante: 'Antena resonante (R, f0, Q)'
  };
  const Z_ABIERTO = 1e12;
  const cx = (re, im) => ({ re, im });
  const cSuma = (a, b) => cx(a.re + b.re, a.im + b.im);
  const cMul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  function cDiv(a, b) {
    const d = b.re * b.re + b.im * b.im;
    return d > 0 ? cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d) : cx(Z_ABIERTO, 0);
  }
  const esAbierto = (z) => z.re >= Z_ABIERTO;
  const pos = (v) => Number(v) > 0;

  // Impedancia de la carga a la frecuencia fHz. L en nH y C en pF; 0 = ese componente no esta
  function zCarga(c, fHz) {
    const w = 2 * Math.PI * fHz;
    const R = Math.max(0, Number(c.rOhm) || 0);
    switch (c.modelo) {
      case 'corto': return cx(0, 0);
      case 'abierto': return cx(Z_ABIERTO, 0);
      case 'carga50': return cx(50, 0);
      case 'paralelo': {
        let y = cx(R > 0 ? 1 / R : 0, 0);
        if (pos(c.lNh)) y = cSuma(y, cx(0, -1 / (w * c.lNh * 1e-9)));
        if (pos(c.cPf)) y = cSuma(y, cx(0, w * c.cPf * 1e-12));
        return cDiv(cx(1, 0), y);
      }
      case 'resonante': {
        // RLC serie que resuena en f0 con factor de calidad Q: L = Q·R/ω0, C = 1/(ω0²·L)
        const w0 = 2 * Math.PI * (Number(c.f0Mhz) || 1000) * 1e6;
        const L = Math.max(0.1, Number(c.q) || 5) * Math.max(R, 1) / w0;
        return cx(R, w * L - 1 / (w * (1 / (w0 * w0 * L))));
      }
      default: {
        let x = 0;
        if (pos(c.lNh)) x += w * c.lNh * 1e-9;
        if (pos(c.cPf)) x -= 1 / (w * c.cPf * 1e-12);
        return cx(R, x);
      }
    }
  }
  function gammaDeZ(z, z0) {
    if (esAbierto(z)) return cx(1, 0);
    return cDiv(cx(z.re - z0, z.im), cx(z.re + z0, z.im));
  }
  function zDeGammaZ0(g, z0) {
    const den = cx(1 - g.re, -g.im);
    if (den.re * den.re + den.im * den.im < 1e-18) return cx(Z_ABIERTO, 0);
    return cMul(cx(z0, 0), cDiv(cx(1 + g.re, g.im), den));
  }
  // Linea delante de la carga: longitud (m), impedancia Z0, factor de velocidad y perdida en dB/m a 1 GHz
  function atravesLinea(z, lin, fHz) {
    if (!lin || !pos(lin.longitudM)) return z;
    const z0 = Number(lin.z0Ohm) || 50;
    const beta = (2 * Math.PI * fHz) / (C_LUZ * (Number(lin.vf) || 1));
    const alfa = ((Number(lin.perdidaDbM) || 0) * Math.sqrt(fHz / 1e9)) / 8.686;
    const a = Math.exp(-2 * alfa * lin.longitudM);
    const ph = -2 * beta * lin.longitudM;
    return zDeGammaZ0(cMul(gammaDeZ(z, z0), cx(a * Math.cos(ph), a * Math.sin(ph))), z0);
  }
  // Red L de adaptacion: bobina en serie (lsNh) hacia la carga y condensador en paralelo (cpPf) en el puerto
  function atravesRed(z, red, fHz) {
    if (!red) return z;
    const w = 2 * Math.PI * fHz;
    let zz = esAbierto(z) || !pos(red.lsNh) ? z : cx(z.re, z.im + w * red.lsNh * 1e-9);
    if (pos(red.cpPf)) {
      const yc = cx(0, w * red.cpPf * 1e-12);
      zz = cDiv(cx(1, 0), esAbierto(zz) ? yc : cSuma(cDiv(cx(1, 0), zz), yc));
    }
    return zz;
  }
  // Impedancia que ve el puerto del analizador y su coeficiente de reflexion en 50 Ω
  function zEntradaDut(d, fHz) {
    return atravesRed(atravesLinea(zCarga(d.carga || {}, fHz), d.linea, fHz), d.red, fHz);
  }
  function gammaDut(d, fHz) {
    return gammaDeZ(zEntradaDut(d, fHz), 50);
  }
  const esCarga = (d) => !!(d && d.tipo === 'carga');

  // ---------- Analizador de redes: latiguillo (cable de dos puertos entre el puerto 1 y el 2) ----------
  // dut.tipo === 'latiguillo', dut.latiguillo = { longitudM, z0Ohm, vf, perdidaDbM (dB/m a 1 GHz, crece
  // con la raiz de f), conectorPf (capacidad parasita de cada conector), falloDistM y falloPf (punto
  // aplastado: capacidad en paralelo; 0 = sin fallo) }. Se encadenan las matrices ABCD de conector,
  // tramos de linea, fallo y conector, y se pasan a parametros S en 50 Ω.
  const esLatiguillo = (d) => !!(d && d.tipo === 'latiguillo');
  const cResta = (a, b) => cx(a.re - b.re, a.im - b.im);
  function abcdMul(m, n) {
    return [
      cSuma(cMul(m[0], n[0]), cMul(m[1], n[2])), cSuma(cMul(m[0], n[1]), cMul(m[1], n[3])),
      cSuma(cMul(m[2], n[0]), cMul(m[3], n[2])), cSuma(cMul(m[2], n[1]), cMul(m[3], n[3]))
    ];
  }
  function abcdParalelo(cPf, fHz) {
    return [cx(1, 0), cx(0, 0), cx(0, 2 * Math.PI * fHz * (Number(cPf) || 0) * 1e-12), cx(1, 0)];
  }
  function abcdLinea(l, lat, fHz) {
    const z0 = Number(lat.z0Ohm) || 50;
    const a = (((Number(lat.perdidaDbM) || 0) * Math.sqrt(fHz / 1e9)) / 8.686) * l;
    const b = ((2 * Math.PI * fHz) / (C_LUZ * (Number(lat.vf) || 1))) * l;
    const ch = cx(Math.cosh(a) * Math.cos(b), Math.sinh(a) * Math.sin(b));
    const sh = cx(Math.sinh(a) * Math.cos(b), Math.cosh(a) * Math.sin(b));
    return [ch, cMul(cx(z0, 0), sh), cDiv(sh, cx(z0, 0)), ch];
  }
  function latiguilloComplejo(d, fHz) {
    const lat = d.latiguillo || {};
    const L = Math.max(0, Number(lat.longitudM) || 0);
    const dist = Math.min(L, Math.max(0, Number(lat.falloDistM) || 0));
    let m = abcdParalelo(lat.conectorPf, fHz);
    if (Number(lat.falloPf) > 0) {
      m = abcdMul(m, abcdLinea(dist, lat, fHz));
      m = abcdMul(m, abcdParalelo(lat.falloPf, fHz));
      m = abcdMul(m, abcdLinea(L - dist, lat, fHz));
    } else {
      m = abcdMul(m, abcdLinea(L, lat, fHz));
    }
    m = abcdMul(m, abcdParalelo(lat.conectorPf, fHz));
    const [A, B, C, D] = m;
    const b50 = cDiv(B, cx(50, 0));
    const c50 = cMul(C, cx(50, 0));
    const den = cSuma(cSuma(A, b50), cSuma(c50, D));
    return {
      s11: cDiv(cResta(cSuma(A, b50), cSuma(c50, D)), den),
      s22: cDiv(cResta(cSuma(b50, D), cSuma(A, c50)), den),
      s21: cDiv(cx(2, 0), den)
    };
  }

  const db20 = (c) => 20 * Math.log10(Math.max(1e-6, Math.hypot(c.re, c.im)));
  function s21Db(fHz, esc) {
    const d = dutActivo(esc);
    if (esCarga(d)) return -100;
    if (esLatiguillo(d)) return db20(latiguilloComplejo(d, fHz).s21);
    if (d && d.bpf) return cadena.bypass ? -0.1 : filtroDb(fHz);
    if (!d) return -100;
    const x = (2 * (fHz - d.fcHz)) / d.anchoHz;
    return -d.perdidaDb - 10 * Math.log10(1 + Math.pow(x * x, d.orden));
  }

  function s11Db(fHz, esc) {
    const d = dutActivo(esc);
    if (d && d.bpf) return 10 * Math.log10(s11Bpf(fHz));
    if (esCarga(d)) { const g = gammaDut(d, fHz); return 10 * Math.log10(Math.max(1e-12, g.re * g.re + g.im * g.im)); }
    if (esLatiguillo(d)) return db20(latiguilloComplejo(d, fHz).s11);
    if (!d) return 0;
    // Reflexion: lo que el filtro sin perdidas no deja pasar, mas un minimo de adaptacion en banda.
    // La perdida de insercion es disipativa: no se refleja.
    const t = Math.pow(10, (s21Db(fHz, esc) + d.perdidaDb) / 10);
    const gBanda = Math.pow(10, -d.rlBandaDb / 10);
    const g = Math.min(1, Math.max(gBanda, 1 - t) + gBanda * 0.3 * Math.sin(fHz / 7e6) ** 2);
    return 10 * Math.log10(g);
  }

  // ---------- Kits de calibracion R&S FSH-Z28 / FSH-Z29 (manual 9.2.1.3) ----------
  // Open, Short y Load en una sola pieza con conector N macho. El Open y el Short tienen
  // 5.27 mm de longitud electrica (offset); sus caracteristicas estan en el firmware del FSH.
  // FSH-Z28: DC a 8 GHz; FSH-Z29: DC a 3.6 GHz. Por encima de su margen el kit deja de estar
  // especificado: la carga se desadapta y el abierto y el corto pierden.
  const KITS_CAL = {
    'FSH-Z28': { nombre: 'R&S FSH-Z28', maxHz: 8e9, pedido: '1300.7804.03' },
    'FSH-Z29': { nombre: 'R&S FSH-Z29', maxHz: 3.6e9, pedido: '1300.7504.03' }
  };
  const ESTANDARES_CAL = ['Open', 'Short', 'Load', 'Through'];
  const OFFSET_KIT_M = 5.27e-3;
  const C_OPEN_F = 12e-15;          // capacidad de borde del abierto
  // Lo que esta roscado en los puertos del FSH4: estandar '' = el DUT o el cable del escenario.
  // Through: latiguillo entre el puerto 1 y el 2. El kit es una pieza: un estandar cada vez.
  const conexionCal = { kit: 'FSH-Z29', estandar: '', puerto: 1 };
  function fijarConexionCal(c) {
    if (c && KITS_CAL[c.kit]) conexionCal.kit = c.kit;
    if (c && (c.estandar === '' || ESTANDARES_CAL.indexOf(c.estandar) >= 0)) conexionCal.estandar = c.estandar;
    if (c && (c.puerto === 1 || c.puerto === 2)) conexionCal.puerto = c.puerto;
    version += 1;
  }
  // Con un estandar en el puerto 1 (la entrada RF) o el Through, no entra la señal del generador
  function entradaOcupada() {
    return !!conexionCal.estandar && (conexionCal.puerto === 1 || conexionCal.estandar === 'Through');
  }
  function rotar(c, ang) {
    return { re: c.re * Math.cos(ang) - c.im * Math.sin(ang), im: c.re * Math.sin(ang) + c.im * Math.cos(ang) };
  }
  // Coeficiente de reflexion de un estandar del kit visto en el conector del puerto
  function gammaEstandar(estandar, fHz, kitId) {
    const kit = KITS_CAL[kitId || conexionCal.kit] || KITS_CAL['FSH-Z29'];
    const fuera = fHz > kit.maxHz ? Math.min(1, (fHz - kit.maxHz) / kit.maxHz) : 0;
    const ida = (-4 * Math.PI * fHz * OFFSET_KIT_M) / C_LUZ;
    if (estandar === 'Open') {
      // Abierto con offset y capacidad de borde: gira un poco en sentido horario desde 1∠0°
      const fc = -2 * Math.atan(2 * Math.PI * fHz * C_OPEN_F * 50);
      const m = 1 - 0.002 - 0.08 * fuera;
      return rotar({ re: m, im: 0 }, ida + fc);
    }
    if (estandar === 'Short') return rotar({ re: -(1 - 0.002 - 0.08 * fuera), im: 0 }, ida);
    // Load (y la adaptacion de cada puerto con el Through): perdida de retorno > 40 dB en su margen
    const m = 0.006 + 0.004 * Math.sin(fHz / 450e6) ** 2 + 0.1 * fuera;
    return rotar({ re: m, im: 0 }, fHz / 300e6);
  }
  // Respuesta con un estandar conectado (null si esta el DUT): s11 = reflexion en el puerto medido
  function respuestaEstandar(fHz, puertoMedido) {
    const k = conexionCal;
    if (!k.estandar) return null;
    if (k.estandar === 'Through') {
      return { s11: gammaEstandar('Load', fHz), s21: rotar({ re: 0.998, im: 0 }, (-2 * Math.PI * fHz * 2 * OFFSET_KIT_M) / C_LUZ) };
    }
    // El puerto sin estandar queda al aire (el DUT se ha quitado para calibrar)
    const s11 = k.puerto === (puertoMedido || 1) ? gammaEstandar(k.estandar, fHz) : { re: 1, im: 0 };
    return { s11, s21: { re: 0, im: 0 } };
  }

  // Respuesta compleja del DUT (analizador de redes vectorial).
  // Butterworth de orden n llevado a paso banda: x = 2(f - fc)/BW, H(jx) = 1 / prod(jx - p_k),
  // con los polos p_k en el semicirculo izquierdo. |H|^2 = 1/(1 + x^2n), igual que s21Db.
  // Se suma el retardo de las lineas de entrada/salida del filtro (retardoNs, por defecto 1.5 ns).
  function dutComplejo(fHz, esc) {
    const d = dutActivo(esc);
    if (d && d.bpf) return bpfComplejo(fHz);
    if (esCarga(d)) return { s21: { re: 0, im: 0 }, s11: gammaDut(d, fHz) };
    if (esLatiguillo(d)) return latiguilloComplejo(d, fHz);
    if (!d) return { s21: { re: 0, im: 0 }, s11: { re: 1, im: 0 } };
    const n = d.orden;
    const x = (2 * (fHz - d.fcHz)) / d.anchoHz;
    let re = 1;
    let im = 0;
    for (let k = 1; k <= n; k++) {
      const ang = (Math.PI * (2 * k + n - 1)) / (2 * n);
      const pr = Math.cos(ang);
      const pi = Math.sin(ang);
      const fr = -pr;
      const fi = x - pi;
      // factor (jx - p_k) = fr + j fi; se multiplica el denominador acumulado
      const nr = re * fr - im * fi;
      const ni = re * fi + im * fr;
      re = nr;
      im = ni;
    }
    const mod2 = re * re + im * im;
    const il = Math.pow(10, -d.perdidaDb / 20);
    const tau = ((d.retardoNs || 1.5) * 1e-9);
    const fl = -2 * Math.PI * fHz * tau;
    // H = 1/den
    const hr = re / mod2;
    const hi = -im / mod2;
    const s21 = {
      re: il * (hr * Math.cos(fl) - hi * Math.sin(fl)),
      im: il * (hr * Math.sin(fl) + hi * Math.cos(fl))
    };
    // Reflexion: magnitud de s11Db y fase girada 90 grados respecto a la transmision (red sin perdidas)
    const gMag = Math.pow(10, s11Db(fHz, esc) / 20);
    const faseT = Math.atan2(s21.im, s21.re);
    const faseR = faseT + Math.PI / 2 + fl;
    const s11 = { re: gMag * Math.cos(faseR), im: gMag * Math.sin(faseR) };
    return { s21, s11 };
  }

  // Respuesta compleja del BPF-1 como DUT: H(f) con su perdida, mas el retardo de las lineas
  function bpfComplejo(fHz) {
    const tau = DUT_BPF.retardoNs * 1e-9;
    const fl = -2 * Math.PI * fHz * tau;
    let hr = Math.pow(10, -0.1 / 20);
    let hi = 0;
    if (!cadena.bypass) {
      const h = respuestaFiltro(fHz);
      const piso = Math.pow(10, -cadena.rechazoDb / 20);
      const il = Math.pow(10, -perdidaInsercionDb() / 20);
      const m = Math.hypot(h.re, h.im);
      // El rechazo maximo limita |S21| sin cambiar la fase
      const esc = m > 0 ? Math.sqrt(m * m + piso * piso) / m : 1;
      hr = il * h.re * esc;
      hi = il * h.im * esc;
    }
    const s21 = { re: hr * Math.cos(fl) - hi * Math.sin(fl), im: hr * Math.sin(fl) + hi * Math.cos(fl) };
    const gMag = Math.sqrt(s11Bpf(fHz));
    const faseR = Math.atan2(s21.im, s21.re) + Math.PI / 2 + fl;
    return { s21, s11: { re: gMag * Math.cos(faseR), im: gMag * Math.sin(faseR) } };
  }

  // ---------- Cable y antena: reflexion y DTF ----------
  // Con el BPF-1 insertado (sin BYPASS) entre la antena y el cable, la antena solo se ve dentro
  // de la banda del filtro (ida y vuelta: |S21|²) y el propio filtro refleja lo que no deja pasar.
  // Fuera de banda el DTF ve una reflexion casi total en el filtro, al final del cable.
  function reflexionesVistas(cab, f1Hz, f2Hz) {
    if (cadena.bypass) return cab.reflexiones;
    const ant = cab.reflexiones.find((r) => r.nombre === 'Antena');
    const posFiltro = Math.max(0, (ant ? ant.distM : Number(cab.longitudM) || 0) - 0.3);
    const N = f2Hz > f1Hz ? 64 : 1;
    let t = 0;
    let g = 0;
    for (let i = 0; i < N; i++) {
      const f = N === 1 ? f1Hz : f1Hz + ((i + 0.5) * (f2Hz - f1Hz)) / N;
      t += transmisionFiltro(f);
      g += Math.sqrt(s11Bpf(f));
    }
    t /= N;
    g /= N;
    const lista = cab.reflexiones.map((r) => (r.distM > posFiltro
      ? Object.assign({}, r, { rlDb: r.rlDb - 20 * Math.log10(Math.max(t, 1e-12)) })
      : r));
    lista.push({ nombre: 'BPF-1', distM: posFiltro, rlDb: -20 * Math.log10(Math.max(g, 1e-6)) });
    return lista;
  }
  // Modelos de cable (velocidad de propagacion y perdida a 1 GHz en dB/100 m; perdida ~ sqrt(f))
  const modelosCable = {
    'LCF12-50J': { nombre: 'LCF12-50J (1/2")', velocidad: 0.88, perdida1GHz: 10.9 },
    'LCF78-50JA': { nombre: 'LCF78-50JA (7/8")', velocidad: 0.89, perdida1GHz: 4.1 },
    'RG213': { nombre: 'RG-213', velocidad: 0.66, perdida1GHz: 26.0 },
    'SCF12-50J': { nombre: 'SCF12-50J (1/2" superflexible)', velocidad: 0.82, perdida1GHz: 11.0 },
    'Usuario': { nombre: 'Modelo de usuario', velocidad: 0.85, perdida1GHz: 10.0 }
  };

  function perdidaCableDbPorM(modeloId, fHz) {
    const m = modelosCable[modeloId] || modelosCable['LCF12-50J'];
    return (m.perdida1GHz / 100) * Math.sqrt(Math.max(fHz, 1e6) / 1e9);
  }

  // Coeficiente de reflexion complejo visto en el puerto a la frecuencia fHz
  function gammaCable(fHz, modeloId, esc) {
    const cab = (esc || escenario()).cable;
    const m = modelosCable[modeloId || cab.modelo] || modelosCable['LCF12-50J'];
    const alfa = perdidaCableDbPorM(modeloId || cab.modelo, fHz);
    let re = 0;
    let im = 0;
    reflexionesVistas(cab, fHz, fHz).forEach((r) => {
      const mag = Math.pow(10, -r.rlDb / 20) * Math.pow(10, -(2 * alfa * r.distM) / 20);
      const fase = (-4 * Math.PI * fHz * r.distM) / (C_LUZ * m.velocidad);
      re += mag * Math.cos(fase);
      im += mag * Math.sin(fase);
    });
    return { re, im };
  }

  // Perdida de retorno (dB, positiva) frente a la frecuencia
  function perdidaRetornoDb(fHz, modeloId, esc) {
    const g = gammaCable(fHz, modeloId, esc);
    const mag = Math.max(1e-5, Math.hypot(g.re, g.im));
    return -20 * Math.log10(mag);
  }

  // DTF: |Gamma| frente a la distancia, con la resolucion que da el span de barrido.
  // Cada reflexion aparece como un pico de anchura c*v/(2*span) (ventana tipo sinc^2).
  function dtfGamma(distanciasM, spanHz, fCentroHz, modeloId, esc) {
    const cab = (esc || escenario()).cable;
    const m = modelosCable[modeloId || cab.modelo] || modelosCable['LCF12-50J'];
    const res = (C_LUZ * m.velocidad) / (2 * Math.max(spanHz, 1e6));
    const alfa = perdidaCableDbPorM(modeloId || cab.modelo, fCentroHz);
    const refl = reflexionesVistas(cab, fCentroHz - spanHz / 2, fCentroHz + spanHz / 2);
    return distanciasM.map((x) => {
      let suma = 0;
      refl.forEach((r) => {
        const mag = Math.pow(10, -r.rlDb / 20) * Math.pow(10, -(2 * alfa * r.distM) / 20);
        const u = (x - r.distM) / res;
        const s = Math.abs(u) < 1e-9 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
        suma += mag * s * s;
      });
      return Math.max(suma, 1e-4);
    });
  }

  global.FSH4Senal = {
    // escenario
    escenario,
    escenarioEfectivo,
    notificarCambio,
    fijarSalidaRf,
    salidaRf: () => salidaRf,
    // cadena de recepcion: antena Yagi y filtro BPF-1
    cadenaRx,
    fijarCadenaRx,
    reiniciarCadenaRx,
    filtroDb,
    TIPOS_FILTRO,
    diagramaDb,
    gananciaAntenaDbi,
    tiempoS,
    fijarReloj,
    escenarios: () => escenarios,
    idEscenario: () => idActual,
    version: () => version,
    registrarEscenario,
    seleccionarEscenario,
    // espectro
    barrido,
    barridoTiempo,
    potenciaEnRbw,
    mediaDetectorRuido,
    potenciaBanda,
    potenciaTotal,
    danlDbmHz,
    // imperfecciones del analizador (hoja de datos)
    escenarioMedido,
    sobrecarga,
    nivelDisparoVideoDbm,
    enRafaga,
    besselJ,
    toiDbm,
    shiDbm,
    ruidoFaseDbcHz,
    p1dbEntradaDbm,
    compresionDb,
    parsearHz,
    ENBW_GAUSS,
    // redes y cable
    s21Db,
    s11Db,
    dutComplejo,
    // kits de calibracion
    KITS_CAL,
    ESTANDARES_CAL,
    OFFSET_KIT_M,
    conexionCal: () => Object.assign({}, conexionCal),
    fijarConexionCal,
    entradaOcupada,
    gammaEstandar,
    respuestaEstandar,
    MODELOS_CARGA,
    zCarga,
    zEntradaDut,
    gammaDut,
    latiguilloComplejo,
    gammaCable,
    modelosCable,
    perdidaCableDbPorM,
    perdidaRetornoDb,
    dtfGamma,
    reflexionesCable: reflexionesVistas,
    // utilidades
    dbmAMw,
    mwADbm,
    crearAleatorio,
    C_LUZ
  };
})(window);
