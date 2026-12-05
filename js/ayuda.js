/* Panel izquierdo de Ayuda y Práctica (window.FSH4Ayuda).
 *
 * Ayuda: explica el modo, el menú y cada softkey que hay en pantalla en ese momento, el
 *   desplegable o el campo de entrada abiertos y la tecla del frontal bajo el ratón. Cada
 *   explicación enlaza con su apartado del manual (el PDF del proyecto, en su página).
 *   Un buscador encuentra cualquier función aunque no esté en pantalla.
 * Práctica: los pasos para configurar el analizador en el escenario activo del generador,
 *   que se marcan solos al hacerlos con las teclas. El siguiente paso resalta la tecla o la
 *   softkey que hay que pulsar.
 *
 * El panel no cambia nada del analizador por sí mismo (salvo «Hazlo por mí»): solo lee el
 * estado cada 300 ms y, cuando algo cambia, actualiza solo los bloques distintos (sin borrar el
 * panel). La tecla bajo el ratón se explica en una franja fija al pie.
 */
(function (global) {
  'use strict';

  const T = () => global.FSH4AyudaTextos;
  const E = () => global.FSH4Estado;
  const Mn = () => global.FSH4Menus;
  const G = () => global.FSH4Generador;

  let panel = null;
  let pestana = 'ayuda';      // 'ayuda' | 'practica'
  let busqueda = '';
  let teclaRaton = null;      // id de la tecla del frontal bajo el ratón
  let resaltar = true;        // resaltar la tecla del siguiente paso
  let firma = '';
  let resaltadas = [];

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

  // ---------- Manual ----------
  // El PDF local (docs/) no está en el sitio publicado (GitHub Pages, app instalada desde la web):
  // allí los enlaces van a la misma edición en la web de Rohde & Schwarz.
  //   file:   (app de escritorio, página abierta desde el disco): siempre el local
  //   http(s): se comprueba una vez si el servidor tiene el local; si no, el del fabricante
  let manualWeb = false;
  function comprobarManual() {
    if (!/^https?:$/.test(global.location.protocol) || !global.fetch) return;
    global.fetch(encodeURI(T().PDF), { method: 'HEAD', cache: 'no-store' })
      .then((r) => r.ok && /pdf/i.test(r.headers.get('content-type') || 'pdf'))
      .catch(() => false)
      .then((hayLocal) => { if (!hayLocal) usarManualWeb(true); });
  }
  function usarManualWeb(web) {
    manualWeb = !!web;
    firma = '';
    actualizar();
  }
  function urlManual(pagina) {
    const base = manualWeb ? T().PDF_WEB : encodeURI(T().PDF);
    return pagina ? `${base}#page=${pagina}` : base;
  }
  const DONDE_MANUAL = () => (manualWeb ? ' · en la web de Rohde & Schwarz' : '');

  // Apartado del manual: titulo, pagina impresa y enlace al PDF en su pagina
  function seccion(num) {
    const s = T().SECCIONES[num];
    if (!s) return null;
    return { num, titulo: s[0], paginaPdf: s[1], pagina: s[1] - 2, url: urlManual(s[1]) };
  }
  function enlaceManual(num) {
    const s = seccion(num);
    if (!s) return num ? el('span', { class: 'ay-ref', text: `Manual ${num}` }) : null;
    return el('a', {
      class: 'ay-ref', href: s.url, target: '_blank', rel: 'noopener',
      title: `${s.titulo} (página ${s.pagina} del manual${DONDE_MANUAL()})`, text: `Manual ${s.num} · p. ${s.pagina}`
    });
  }

  // ---------- Contexto del analizador ----------
  // Etiqueta de una softkey tal como se ve: los saltos de linea pasan a espacios
  function etiquetaSoftkey(tab) {
    const d = document.createElement('div');
    d.innerHTML = tab.innerHTML.replace(/-<br\s*\/?>/gi, '').replace(/<br\s*\/?>/gi, ' ');
    return d.textContent.replace(/\s+/g, ' ').trim();
  }
  function pestanasSoftkey() {
    return Array.from(document.querySelectorAll('.lcd-softkey-bar .softkey-tab'));
  }

  function buscarSoftkey(menu, etiqueta) {
    const sk = T().SOFTKEYS;
    return sk[`${menu}|${etiqueta}`] || sk[etiqueta] || null;
  }

  // Lo que hay en pantalla: modo, menu, softkeys, desplegable y campo de entrada
  function contexto() {
    const est = E().obtener();
    const tx = T();
    const modo = tx.MODOS[est.modo] ? est.modo : 'SPECTRUM';
    const api = Mn() && Mn().api;
    const menu = api ? api.menuActual() : '';
    const infoMenu = tx.MENUS[`${modo}|${menu}`] || tx.MENUS[menu] || null;
    const softkeys = pestanasSoftkey().map((tab, i) => {
      const etiqueta = etiquetaSoftkey(tab);
      const info = etiqueta ? buscarSoftkey(menu, etiqueta) : null;
      return { indice: i, etiqueta, activa: tab.classList.contains('active-red'), texto: info ? info.texto : '', sec: info ? info.sec : '' };
    });
    const sub = est.subdesplegable;
    return {
      encendido: est.encendido !== false,
      modo, nombreModo: tx.MODOS[modo].nombre, textoModo: tx.MODOS[modo].texto, secModo: tx.MODOS[modo].sec,
      menu, tituloMenu: est.menuActivo || menu,
      textoMenu: infoMenu ? infoMenu.texto : '', secMenu: infoMenu ? infoMenu.sec : '',
      softkeys,
      desplegable: sub ? { titulo: sub.titulo || '', opciones: (sub.opciones || []).slice() } : null,
      campo: !!(api && api.campoAbierto && api.campoAbierto())
    };
  }

  // Busca en los textos de la ayuda: menus, softkeys y teclas
  function buscar(texto) {
    const q = String(texto || '').trim().toLowerCase();
    if (q.length < 2) return [];
    const tx = T();
    const res = [];
    const mira = (nombre, info, tipo) => {
      if ((`${nombre} ${info.texto}`).toLowerCase().indexOf(q) >= 0) res.push({ nombre, tipo, texto: info.texto, sec: info.sec });
    };
    Object.keys(tx.SOFTKEYS).forEach((k) => mira(k.split('|').pop(), tx.SOFTKEYS[k], 'Softkey'));
    Object.keys(tx.TECLAS).forEach((k) => mira(tx.TECLAS[k].nombre, tx.TECLAS[k], 'Tecla'));
    Object.keys(tx.MODOS).forEach((k) => mira(tx.MODOS[k].nombre, tx.MODOS[k], 'Modo'));
    // Sin repetir la misma explicacion
    const vistos = {};
    return res.filter((r) => { const c = `${r.nombre}|${r.texto}`; if (vistos[c]) return false; vistos[c] = true; return true; }).slice(0, 25);
  }

  // ---------- Práctica ----------
  const ID_TECLA = {
    MODE: 'btn-mode', MEAS: 'btn-meas', FREQ: 'btn-freq', SPAN: 'btn-span', AMPT: 'btn-ampt', BW: 'btn-bw',
    SWEEP: 'btn-sweep', TRACE: 'btn-trace', LINES: 'btn-lines', MKR: 'btn-mkr', MARKER: 'btn-marker', SETUP: 'btn-setup', USER: 'btn-user'
  };
  const ID_UNIDAD = { GHZ: 'btn-unit-ghz', MHZ: 'btn-unit-mhz', KHZ: 'btn-unit-khz', HZ: 'btn-unit-hz' };
  const normal = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9%]/g, '');

  function practica() {
    const gen = G();
    if (!gen) return null;
    const info = gen.infoEscenario();
    let pasos = [];
    try { pasos = gen.guia(); } catch (err) { pasos = []; }
    const hechos = pasos.filter((p) => p.hecho).length;
    const siguiente = pasos.find((p) => !p.hecho) || null;
    return { info, pasos, hechos, siguiente, completo: pasos.length > 0 && !siguiente };
  }

  // Qué hay que pulsar para el siguiente paso: la softkey si su menú ya está en pantalla,
  // la tecla de unidad si el campo ya está abierto, y si no, la tecla del frontal
  function teclasPaso(paso, ctx) {
    if (!ctx.encendido) return ['btn-power'];
    if (!paso) return [];
    const partes = String(paso.como).split('›').map((s) => s.trim()).filter(Boolean);
    if (!partes.length) return [];
    if (ctx.desplegable) return [];
    // Softkey del menu actual que aparece en el paso
    for (let k = partes.length - 1; k >= 1; k--) {
      const sk = ctx.softkeys.find((s) => s.etiqueta && normal(s.etiqueta) === normal(partes[k]));
      if (sk) return [`btn-f${sk.indice + 1}`, `softkey:${sk.indice}`];
    }
    if (ctx.campo && /teclea/.test(paso.como)) {
      const u = partes.map((p) => (/^tecla\s+(\S+)/i.exec(p) || [])[1]).find(Boolean);
      if (u) {
        const clave = u.toUpperCase().replace(/[^A-Z]/g, '').replace(/DBM$/, '');
        if (ID_UNIDAD[clave]) return [ID_UNIDAD[clave]];
      }
      if (/ENTER/.test(paso.como)) return ['btn-enter'];
    }
    const id = ID_TECLA[partes[0].split(' ')[0].toUpperCase()];
    return id ? [id] : [];
  }

  function quitarResaltado() {
    resaltadas.forEach((n) => n.classList.remove('ay-resaltada'));
    resaltadas = [];
  }
  function aplicarResaltado(ids) {
    quitarResaltado();
    ids.forEach((id) => {
      const n = id.indexOf('softkey:') === 0 ? pestanasSoftkey()[Number(id.split(':')[1])] : document.getElementById(id);
      if (n) { n.classList.add('ay-resaltada'); resaltadas.push(n); }
    });
  }

  // ---------- Dibujo ----------
  function tarjeta(clase, titulo, texto, sec, extra) {
    return el('section', { class: `ay-tarjeta ${clase || ''}` }, [
      el('h4', { text: titulo }),
      texto ? el('p', { text: texto }) : null,
      extra || null,
      sec ? el('div', { class: 'ay-pie' }, [enlaceManual(sec)]) : null
    ]);
  }

  function pintarAyuda(cuerpo, ctx) {
    const tx = T();
    const caja = el('input', { class: 'ay-buscar', type: 'search', placeholder: 'Buscar una función (p. ej. RBW, Smith, marcador)…', 'aria-label': 'Buscar en la ayuda' });
    caja.value = busqueda;
    caja.addEventListener('input', () => { busqueda = caja.value; firma = ''; actualizar(); const n = panel.querySelector('.ay-buscar'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    cuerpo.appendChild(caja);

    if (busqueda.trim().length >= 2) {
      const res = buscar(busqueda);
      cuerpo.appendChild(el('p', { class: 'ay-nota', text: res.length ? `${res.length} resultado${res.length > 1 ? 's' : ''}` : 'Sin resultados' }));
      res.forEach((r) => cuerpo.appendChild(tarjeta('ay-resultado', `${r.nombre}  ·  ${r.tipo}`, r.texto, r.sec)));
      return;
    }

    if (!ctx.encendido) {
      cuerpo.appendChild(tarjeta('ay-aviso', 'El analizador está apagado', 'Pulsa la tecla POWER (abajo a la izquierda) para encenderlo.', '3.3'));
      return;
    }
    cuerpo.appendChild(tarjeta('ay-modo', `Modo: ${ctx.nombreModo}`, ctx.textoModo, ctx.secModo));
    if (ctx.desplegable) {
      cuerpo.appendChild(tarjeta('ay-ahora', `Desplegable «${ctx.desplegable.titulo}»`, tx.DESPLEGABLE.texto, tx.DESPLEGABLE.sec));
    } else if (ctx.campo) {
      cuerpo.appendChild(tarjeta('ay-ahora', 'Campo de entrada abierto', tx.CAMPO.texto, tx.CAMPO.sec));
    }
    cuerpo.appendChild(tarjeta('ay-menu', `Menú: ${ctx.tituloMenu}`, ctx.textoMenu || 'Menú sin descripción en la ayuda.', ctx.secMenu));

    const lista = el('ol', { class: 'ay-softkeys' });
    ctx.softkeys.forEach((s) => {
      if (!s.etiqueta) return;
      lista.appendChild(el('li', { class: s.activa ? 'activa' : '', 'data-softkey': String(s.indice), 'data-k': `sk${s.indice}` }, [
        el('span', { class: 'ay-fk', text: `F${s.indice + 1}` }),
        el('div', { class: 'ay-sk' }, [
          el('b', { text: s.etiqueta }),
          el('span', { text: s.texto || 'Sin descripción.' }),
          s.sec ? enlaceManual(s.sec) : null
        ])
      ]));
    });
    cuerpo.appendChild(el('h5', { class: 'ay-sub', text: 'Softkeys en pantalla' }));
    cuerpo.appendChild(lista);
    cuerpo.appendChild(el('p', { class: 'ay-nota' }, [
      el('a', { href: urlManual(), target: '_blank', rel: 'noopener', title: `Manual de operación del R&S FSH${DONDE_MANUAL()}`, text: 'Manual completo (PDF)' }),
      ' · ',
      el('a', { href: urlManual(372), target: '_blank', rel: 'noopener', text: 'Índice de menús (cap. 13)' })
    ]));
  }

  // ---------- Itinerario de aprendizaje ----------
  // Nivel que se está mirando; null = el del escenario activo (o el recomendado)
  let nivelVisto = null;
  let ultimoIdPractica = null;

  function elegirEscenario(id) {
    const gen = G();
    if (!gen) return;
    gen.seleccionar(id);
    nivelVisto = null;
    firma = '';
    actualizar();
  }
  function verNivel(i) { nivelVisto = i; firma = ''; actualizar(); }

  function seccionItinerario(gen, p) {
    const I = global.FSH4Itinerario;
    if (!I) return null;
    const niveles = I.niveles();
    const actual = I.nivelDe(p.info.id);
    const recomendado = I.nivelRecomendado();
    const i = nivelVisto !== null ? nivelVisto : (actual !== null ? actual : recomendado);
    const n = niveles[i];
    const nombres = {};
    gen.catalogo().forEach((c) => { nombres[c.id] = c.nombre; });
    const res = I.resumen();

    const lista = el('ol', { class: 'ay-itin-lista' });
    n.escenarios.forEach((id) => {
      const hecho = I.superado(id);
      const r = I.resultado(id);
      const q = I.resultadoPreguntas ? I.resultadoPreguntas(id) : null;
      const esActual = id === p.info.id;
      lista.appendChild(el('li', { 'data-k': `esc-${id}`, class: `${hecho ? `hecho modo-${r.modo}` : ''}${esActual ? ' actual' : ''}`.trim() }, [
        el('button', {
          type: 'button', class: 'ay-itin-esc', 'data-escenario': id, title: esActual ? 'Escenario activo' : 'Practicar este escenario',
          onclick: () => elegirEscenario(id)
        }, [
          el('span', { class: 'ay-check', 'aria-hidden': 'true', text: hecho ? '✓' : esActual ? '▶' : '' }),
          el('span', { class: 'ay-itin-nombre', text: nombres[id] || id }),
          r ? el('span', { class: 'ay-itin-marca', title: 'Mejor resultado', text: textoResultado(r) }) : null,
          q ? el('span', { class: `ay-itin-preg${q.aciertos === q.total ? ' todas' : ''}`, title: 'Preguntas de comprobación acertadas', text: `? ${q.aciertos}/${q.total}` }) : null
        ])
      ]));
    });

    const nav = (dir, texto, titulo) => {
      const destino = i + dir;
      const attrs = { type: 'button', class: 'ay-itin-nav', title: titulo, 'aria-label': titulo, text: texto, onclick: () => verNivel(destino) };
      if (destino < 0 || destino >= niveles.length) attrs.disabled = 'disabled';
      return el('button', attrs);
    };
    const pie = [el('span', { text: `Total: ${res.hechos} de ${res.total} escenarios · ${res.nivelesSuperados} de ${res.niveles} niveles` })];
    if (i !== recomendado) {
      pie.push(el('button', { type: 'button', class: 'ay-enlace', text: `Ir al nivel recomendado (${recomendado + 1})`, onclick: () => verNivel(recomendado) }));
    }
    if (res.hechos > 0) {
      pie.push(el('button', {
        type: 'button', class: 'ay-enlace', text: 'Reiniciar progreso', title: 'Borra los escenarios superados del itinerario',
        onclick: () => { if (global.confirm('¿Borrar el progreso del itinerario de aprendizaje?')) { I.reiniciar(); firma = ''; actualizar(); } }
      }));
    }

    return el('section', { class: `ay-tarjeta ay-itinerario${n.superado ? ' superado' : ''}`, 'data-k': 'itinerario' }, [
      el('div', { class: 'ay-itin-cabecera' }, [
        nav(-1, '‹', 'Nivel anterior'),
        el('div', { class: 'ay-itin-titulo' }, [
          el('span', { class: 'ay-itin-nivel', text: `Itinerario · nivel ${i + 1} de ${niveles.length}${i === recomendado && !n.superado ? ' · recomendado' : ''}` }),
          el('b', { text: n.titulo })
        ]),
        el('span', { class: 'ay-itin-cuenta', text: n.superado ? '✓ Superado' : `${n.hechos}/${n.total}` }),
        nav(1, '›', 'Nivel siguiente')
      ]),
      el('p', { text: n.objetivo }),
      lista,
      el('div', { class: 'ay-itin-pie' }, pie)
    ]);
  }

  function textoModo(modo, pistas, segundos) {
    if (modo === 'examen') return segundos != null ? `en examen (${fmtTiempo(segundos)})` : 'en examen';
    if (modo === 'pistas') return pistas ? `con ${pistas} pista${pistas > 1 ? 's' : ''}` : 'con pistas, sin pedir ninguna';
    return 'en modo guiado';
  }
  function textoResultado(r) {
    if (!r) return '';
    if (r.modo === 'examen') return `examen${r.segundos != null ? ` en ${fmtTiempo(r.segundos)}` : ''}`;
    if (r.modo === 'pistas') return r.pistas ? `${r.pistas} pista${r.pistas > 1 ? 's' : ''}` : 'sin pistas';
    return 'guiado';
  }

  // Cómo ha quedado el escenario activo en el itinerario
  function avisoItinerario() {
    const I = global.FSH4Itinerario;
    if (!I) return null;
    const e = I.estadoActual();
    if (e.nivel === null) return null;
    if (e.ayudado && !e.superado) {
      return tarjeta('ay-aviso', 'No cuenta para el itinerario',
        'El analizador lo ha configurado «Hazlo por mí». Para superar el escenario, pulsa PRESET y repite los pasos con las teclas.', null);
    }
    if (e.superado) {
      const ahora = e.recienSuperado ? `¡Escenario superado ${textoModo(e.modo, e.pistas, e.examen.entrega && e.examen.entrega.segundos)}!` : 'Escenario ya superado.';
      return el('p', { class: 'ay-itin-ok', text: `${ahora} Mejor resultado: ${textoResultado(e.resultado)}. Cuenta para el nivel ${e.nivel + 1} del itinerario.` });
    }
    return null;
  }

  // ---------- Preguntas de comprobación (al terminar un escenario) ----------
  // respuestas: { idEscenario: { índice: { texto, correcta } } } de la vuelta en curso
  const respuestas = {};

  function responder(id, i, valor) {
    const Q = global.FSH4Preguntas;
    const r = Q && Q.corregir(id, i, valor);
    if (!r || !r.valida) return false;
    const resp = respuestas[id] || (respuestas[id] = {});
    if (resp[i]) return true;
    resp[i] = { texto: String(valor), correcta: r.correcta };
    const total = Q.preguntas(id).length;
    const hechas = Object.keys(resp).length;
    if (hechas === total && global.FSH4Itinerario) {
      global.FSH4Itinerario.registrarPreguntas(id, Object.keys(resp).filter((k) => resp[k].correcta).length, total);
    }
    return true;
  }

  function pintarPreguntas(cuerpo, id) {
    const Q = global.FSH4Preguntas;
    const lista = Q ? Q.preguntas(id) : [];
    if (!lista.length) return;
    const resp = respuestas[id] || {};
    const hechas = lista.filter((q) => resp[q.indice]).length;
    const aciertos = lista.filter((q) => resp[q.indice] && resp[q.indice].correcta).length;
    const I = global.FSH4Itinerario;
    const mejor = I && I.resultadoPreguntas ? I.resultadoPreguntas(id) : null;

    cuerpo.appendChild(el('section', { class: 'ay-tarjeta ay-preguntas-cab', 'data-k': 'preg-cab' }, [
      el('h4', { text: 'Comprueba lo que has visto' }),
      el('p', { text: hechas < lista.length
        ? `${lista.length} preguntas cortas sobre este escenario. Mira la pantalla del analizador para responder.`
        : `Has acertado ${aciertos} de ${lista.length}.${aciertos === lista.length ? ' ¡Perfecto!' : ' Lee las explicaciones de las falladas.'}` }),
      mejor ? el('p', { class: 'ay-nota', text: `Mejor resultado guardado: ${mejor.aciertos} de ${mejor.total}.` }) : null
    ]));

    lista.forEach((q) => {
      const r = resp[q.indice];
      const id2 = `preg-${id}-${q.indice}`;
      const hijos = [el('p', { class: 'ay-preg-texto' }, [el('b', { text: `${q.indice + 1}. ` }), q.t])];
      if (q.tipo === 'opciones') {
        const ops = el('div', { class: 'ay-preg-opciones', role: 'group', 'aria-label': `Pregunta ${q.indice + 1}` });
        q.o.forEach((texto, j) => {
          let clase = 'ay-preg-op';
          if (r) {
            if (j === q.c) clase += ' correcta';
            else if (String(j) === r.texto) clase += ' elegida';
          }
          const attrs = { type: 'button', class: clase, 'data-op': String(j), text: texto,
            onclick: () => { if (responder(id, q.indice, j)) { firma = ''; actualizar(); } } };
          if (r) attrs.disabled = 'disabled';
          ops.appendChild(el('button', attrs));
        });
        hijos.push(ops);
      } else {
        const caja = el('input', { class: 'ay-preg-num', type: 'text', inputmode: 'decimal', autocomplete: 'off', id: id2, 'aria-label': `Respuesta a la pregunta ${q.indice + 1}${q.u ? ` (${q.u})` : ''}` });
        const aviso = el('span', { class: 'ay-nota ay-preg-aviso', 'aria-live': 'polite' });
        const enviar = () => {
          if (responder(id, q.indice, caja.value)) { firma = ''; actualizar(); }
          else aviso.textContent = 'Escribe un número (puedes usar coma decimal).';
        };
        caja.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') enviar(); });
        if (r) { caja.value = r.texto; caja.setAttribute('value', r.texto); caja.disabled = true; }
        const fila = [caja, q.u ? el('span', { class: 'ay-preg-unidad', text: q.u }) : null];
        if (!r) fila.push(el('button', { type: 'button', class: 'ay-btn', 'data-ay': 'responder', text: 'Comprobar', onclick: enviar }));
        hijos.push(el('div', { class: 'ay-preg-fila' }, fila), r ? null : aviso);
      }
      if (r) {
        hijos.push(el('div', { class: `ay-preg-resultado ${r.correcta ? 'bien' : 'mal'}` }, [
          el('b', { text: r.correcta ? '✓ Correcto. ' : `✗ No. La respuesta es ${Q.respuestaCorrecta(id, q.indice)}. ` }),
          q.e
        ]));
        if (q.s && T().SECCIONES[q.s]) hijos.push(el('div', { class: 'ay-pie' }, [enlaceManual(q.s)]));
      }
      cuerpo.appendChild(el('section', { class: `ay-tarjeta ay-pregunta${r ? (r.correcta ? ' bien' : ' mal') : ''}`, 'data-k': id2 }, hijos));
    });

    if (hechas === lista.length) {
      cuerpo.appendChild(el('div', { class: 'ay-botones', 'data-k': 'preg-repetir' }, [
        el('button', { type: 'button', class: 'ay-btn', 'data-ay': 'repetir-preguntas', text: 'Repetir preguntas',
          onclick: () => { delete respuestas[id]; firma = ''; actualizar(); } })
      ]));
    }
  }

  function pintarPractica(cuerpo, ctx) {
    const gen = G();
    const p = practica();
    if (!gen || !p) {
      cuerpo.appendChild(el('p', { class: 'ay-nota', text: 'El generador de escenarios no está disponible.' }));
      return;
    }
    // Si el escenario cambia (también desde el generador), el itinerario vuelve a su nivel
    if (p.info.id !== ultimoIdPractica) { nivelVisto = null; ultimoIdPractica = p.info.id; }
    const itin = seccionItinerario(gen, p);
    if (itin) cuerpo.appendChild(itin);
    // Escenario: el mismo que el del generador (cambiarlo aquí lo cambia allí)
    cuerpo.appendChild(el('h5', { class: 'ay-sub', text: 'Todos los escenarios' }));
    const sel = el('select', { class: 'ay-select', 'aria-label': 'Escenario de práctica' });
    const cats = {};
    gen.catalogo().forEach((c) => { (cats[c.categoria] = cats[c.categoria] || []).push(c); });
    Object.keys(cats).forEach((cat) => {
      const g = el('optgroup', { label: cat });
      cats[cat].forEach((c) => {
        // selected como atributo: si el escenario cambia desde el generador, el bloque cambia
        g.appendChild(el('option', c.id === p.info.id ? { value: c.id, text: c.nombre, selected: 'selected' } : { value: c.id, text: c.nombre }));
      });
      sel.appendChild(g);
    });
    sel.addEventListener('change', () => elegirEscenario(sel.value));
    cuerpo.appendChild(sel);
    cuerpo.appendChild(tarjeta('ay-escenario', p.info.nombre, p.info.descripcion, null));

    if (!p.info.haySugerencia || !p.pasos.length) {
      cuerpo.appendChild(tarjeta('ay-ahora', 'Cómo verlo', p.info.comoVerlo || 'Este escenario no tiene pasos guiados: configura el analizador libremente.', null));
      return;
    }
    const I = global.FSH4Itinerario;
    const modoP = I ? I.modo() : 'guiado';
    if (I) cuerpo.appendChild(selectorModo(I, modoP));
    if (!ctx.encendido) cuerpo.appendChild(tarjeta('ay-aviso', 'Primero, enciende el analizador', 'Pulsa la tecla POWER.', '3.3'));
    if (modoP === 'pistas') pintarPistas(cuerpo, p, gen, I);
    else if (modoP === 'examen') pintarExamen(cuerpo, p, ctx, I);
    else pintarGuiado(cuerpo, p, gen);
  }

  // ---------- Modos de práctica: guiado, con pistas y examen ----------
  const DESCRIPCION_MODO = {
    guiado: 'Todos los pasos a la vista y la tecla que toca, resaltada.',
    pistas: 'Solo el objetivo. Si te atascas, pide una pista: primero dice qué ajustar y después con qué teclas.',
    examen: 'Sin ayudas y con cronómetro. Cuando creas que está listo, entrégalo y se corrige paso a paso.'
  };

  function selectorModo(I, m) {
    const botones = [['guiado', 'Guiado'], ['pistas', 'Con pistas'], ['examen', 'Examen']].map(([k, t]) => el('button', {
      type: 'button', class: `ay-modo-btn${k === m ? ' activo' : ''}`, role: 'radio', 'aria-checked': String(k === m), 'data-modo': k, text: t,
      onclick: () => { I.fijarModo(k); firma = ''; actualizar(); }
    }));
    return el('div', { class: 'ay-modos', 'data-k': 'modos' }, [
      el('div', { class: 'ay-modos-botones', role: 'radiogroup', 'aria-label': 'Modo de práctica' }, botones),
      el('p', { class: 'ay-nota', text: DESCRIPCION_MODO[m] })
    ]);
  }

  function fmtTiempo(s) {
    const t = Math.max(0, Math.round(s || 0));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }

  function barraProgreso(p) {
    const pct = Math.round((100 * p.hechos) / p.pasos.length);
    return el('div', { class: 'ay-progreso', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(p.pasos.length), 'aria-valuenow': String(p.hechos) }, [
      el('div', { class: 'ay-barra' }, [el('span', { style: `width:${pct}%` })]),
      el('span', { class: 'ay-cuenta', text: `${p.hechos} de ${p.pasos.length} pasos` })
    ]);
  }

  function botonesEscenario(gen) {
    return el('div', { class: 'ay-botones' }, [
      el('button', { class: 'ay-btn', type: 'button', text: 'Hazlo por mí', title: 'El simulador configura el analizador con todos los pasos (no cuenta para el itinerario)', onclick: () => { gen.aplicarSugerencia(); firma = ''; actualizar(); } }),
      el('button', { class: 'ay-btn', type: 'button', text: 'Reiniciar escenario', title: 'Deshace los cambios hechos en el generador para este escenario', onclick: () => { gen.restaurar(); firma = ''; actualizar(); } })
    ]);
  }

  function finPractica(cuerpo, p) {
    cuerpo.appendChild(tarjeta('ay-ok', '¡Analizador configurado!', p.info.comoVerlo, null));
    const aviso = avisoItinerario();
    if (aviso) cuerpo.appendChild(aviso);
    pintarPreguntas(cuerpo, p.info.id);
  }

  function pintarGuiado(cuerpo, p, gen) {
    cuerpo.appendChild(barraProgreso(p));
    const lista = el('ol', { class: 'ay-pasos' });
    p.pasos.forEach((paso, i) => {
      const ahora = paso === p.siguiente;
      lista.appendChild(el('li', { class: paso.hecho ? 'hecho' : ahora ? 'ahora' : '', 'data-k': `paso${i}` }, [
        el('span', { class: 'ay-check', 'aria-hidden': 'true', text: paso.hecho ? '✓' : ahora ? '▶' : '' }),
        el('div', {}, [el('b', { text: paso.que }), el('span', { class: 'ay-como', text: paso.como }), paso.nota && ahora ? el('span', { class: 'ay-nota', text: paso.nota }) : null])
      ]));
    });
    cuerpo.appendChild(lista);

    if (p.completo) {
      finPractica(cuerpo, p);
    } else if (p.siguiente) {
      const chk = el('input', { type: 'checkbox', 'data-ay': 'resaltar' });
      chk.checked = resaltar;
      chk.addEventListener('change', () => { resaltar = chk.checked; firma = ''; actualizar(); });
      cuerpo.appendChild(el('label', { class: 'ay-check-resaltar' }, [chk, 'Resaltar en el analizador la tecla que toca pulsar']));
    }
    cuerpo.appendChild(botonesEscenario(gen));
  }

  function pintarPistas(cuerpo, p, gen, I) {
    const e = I.estadoActual();
    cuerpo.appendChild(tarjeta('ay-ahora', 'Objetivo',
      `Configura el analizador para observar este escenario: son ${p.pasos.length} ajustes. Los que ya estén bien se marcan solos.`, null));
    cuerpo.appendChild(barraProgreso(p));
    const lista = el('ol', { class: 'ay-pasos' });
    p.pasos.forEach((paso, i) => {
      const nivel = e.reveladas[i] || 0;
      const ahora = paso === p.siguiente;
      let clase = '';
      let contenido;
      if (paso.hecho) {
        clase = 'hecho';
        contenido = [el('b', { text: paso.que })];
      } else if (nivel > 0) {
        clase = ahora ? 'ahora' : '';
        contenido = [el('b', { text: paso.que }), nivel >= 2 ? el('span', { class: 'ay-como', text: paso.como }) : null,
          nivel >= 2 && paso.nota ? el('span', { class: 'ay-nota', text: paso.nota }) : null];
      } else {
        clase = 'oculto';
        contenido = [el('b', { text: `Paso ${i + 1}` }), el('span', { class: 'ay-nota', text: 'Sin desvelar' })];
      }
      lista.appendChild(el('li', { class: clase, 'data-k': `paso${i}` }, [
        el('span', { class: 'ay-check', 'aria-hidden': 'true', text: paso.hecho ? '✓' : clase === 'oculto' ? '?' : ahora ? '▶' : '' }),
        el('div', {}, contenido)
      ]));
    });
    cuerpo.appendChild(lista);

    if (p.completo) {
      finPractica(cuerpo, p);
    } else {
      const i = p.pasos.indexOf(p.siguiente);
      const nivel = e.reveladas[i] || 0;
      const attrs = {
        type: 'button', class: 'ay-btn ay-btn-pista', 'data-ay': 'pista',
        text: nivel === 0 ? 'Pista: qué ajustar' : nivel === 1 ? 'Pista: con qué teclas' : 'Pista: ya está todo a la vista',
        onclick: () => { I.pista(); firma = ''; actualizar(); }
      };
      if (nivel >= 2) attrs.disabled = 'disabled';
      cuerpo.appendChild(el('div', { class: 'ay-pista-fila' }, [
        el('button', attrs),
        el('span', { class: 'ay-cuenta', text: `Pistas usadas: ${e.pistas}` })
      ]));
      if (nivel >= 2) {
        const chk = el('input', { type: 'checkbox', 'data-ay': 'resaltar' });
        chk.checked = resaltar;
        chk.addEventListener('change', () => { resaltar = chk.checked; firma = ''; actualizar(); });
        cuerpo.appendChild(el('label', { class: 'ay-check-resaltar' }, [chk, 'Resaltar en el analizador la tecla que toca pulsar']));
      }
    }
    cuerpo.appendChild(botonesEscenario(gen));
  }

  function pintarExamen(cuerpo, p, ctx, I) {
    const e = I.estadoActual();
    const ex = e.examen;
    if (!ex.empezado) {
      const attrs = {
        type: 'button', class: 'ay-btn principal', 'data-ay': 'empezar-examen', text: 'Empezar examen',
        onclick: () => { I.empezarExamen(); firma = ''; actualizar(); }
      };
      if (!ctx.encendido) attrs.disabled = 'disabled';
      cuerpo.appendChild(tarjeta('ay-ahora', 'Examen',
        'Configura el analizador para analizar este escenario sin ninguna ayuda. Al empezar, el analizador vuelve a los ajustes por defecto (PRESET) y se pone en marcha el cronómetro.',
        null, el('div', { class: 'ay-botones' }, [el('button', attrs)])));
      return;
    }
    if (!ex.entrega) {
      cuerpo.appendChild(el('section', { class: 'ay-tarjeta ay-examen', 'data-k': 'examen-en-curso' }, [
        el('div', { class: 'ay-crono-fila' }, [
          el('span', { text: 'Tiempo' }),
          el('span', { class: 'ay-crono', 'aria-live': 'off' })   // el texto lo pone el ciclo (sin repintar)
        ]),
        el('p', { text: `Ajusta el analizador. Hay ${p.pasos.length} ajustes que corregir; no se indica cuáles llevas bien.` }),
        el('div', { class: 'ay-botones' }, [
          el('button', { class: 'ay-btn principal', type: 'button', 'data-ay': 'entregar', text: 'Entregar', onclick: () => { I.entregarExamen(); firma = ''; actualizar(); } }),
          el('button', { class: 'ay-btn', type: 'button', text: 'Abandonar', onclick: () => { I.reintentar(); firma = ''; actualizar(); } })
        ])
      ]));
      return;
    }
    const r = ex.entrega;
    if (r.aprobado) {
      cuerpo.appendChild(tarjeta('ay-ok', '¡Examen aprobado!', `Todos los ajustes correctos en ${fmtTiempo(r.segundos)}. ${p.info.comoVerlo || ''}`.trim(), null));
    } else if (r.anulado) {
      cuerpo.appendChild(tarjeta('ay-aviso', 'Examen anulado', 'Durante el examen se usó «Configurar analizador» o «Hazlo por mí».', null));
    } else {
      cuerpo.appendChild(tarjeta('ay-aviso', 'Examen no superado', `${r.hechos} de ${r.total} ajustes correctos en ${fmtTiempo(r.segundos)}. Revisa los que faltan y vuelve a intentarlo.`, null));
    }
    const lista = el('ol', { class: 'ay-pasos ay-correccion' });
    r.pasos.forEach((paso, i) => {
      lista.appendChild(el('li', { class: paso.hecho ? 'hecho' : 'fallo', 'data-k': `corr${i}` }, [
        el('span', { class: 'ay-check', 'aria-hidden': 'true', text: paso.hecho ? '✓' : '✗' }),
        el('div', {}, [el('b', { text: paso.que }), paso.hecho ? null : el('span', { class: 'ay-como', text: paso.como })])
      ]));
    });
    cuerpo.appendChild(lista);
    const aviso = r.aprobado ? avisoItinerario() : null;
    if (aviso) cuerpo.appendChild(aviso);
    cuerpo.appendChild(el('div', { class: 'ay-botones' }, [
      el('button', { class: 'ay-btn', type: 'button', 'data-ay': 'repetir-examen', text: 'Repetir examen', onclick: () => { I.reintentar(); firma = ''; actualizar(); } })
    ]));
    if (r.aprobado) pintarPreguntas(cuerpo, p.info.id);
  }

  // ---------- Pintado incremental ----------
  // El panel no se borra y se vuelve a crear: se construye el contenido nuevo aparte y solo se
  // cambian en pantalla los bloques (tarjetas, filas de las listas) que son distintos. Así se
  // conservan el scroll, el foco del buscador y lo que no cambia, sin saltos ni parpadeo; los
  // bloques nuevos entran con un fundido corto (.ay-nuevo).
  const LISTAS = ['ay-softkeys', 'ay-pasos'];   // se comparan fila a fila

  function claveDe(nodo, cuenta) {
    const base = nodo.getAttribute('data-k') || `${nodo.tagName}.${nodo.className.replace(/\s*ay-nuevo\b/, '')}`;
    cuenta[base] = (cuenta[base] || 0) + 1;
    return `${base}#${cuenta[base]}`;
  }

  function marcarNuevo(nodo) {
    nodo.classList.add('ay-nuevo');
    nodo.addEventListener('animationend', () => nodo.classList.remove('ay-nuevo'), { once: true });
  }

  function reconciliar(padre, nuevos) {
    const viejos = {};
    const cuentaV = {};
    Array.from(padre.children).forEach((n) => { viejos[claveDe(n, cuentaV)] = n; });
    const cuentaN = {};
    const quedan = nuevos.map((nuevo) => {
      const clave = claveDe(nuevo, cuentaN);
      const html = nuevo.outerHTML;
      const viejo = viejos[clave];
      if (viejo && viejo.__ayHtml === html) return viejo;
      if (viejo && LISTAS.some((c) => nuevo.classList.contains(c) && viejo.classList.contains(c))) {
        reconciliar(viejo, Array.from(nuevo.children));
        viejo.__ayHtml = html;
        return viejo;
      }
      nuevo.__ayHtml = html;
      marcarNuevo(nuevo);
      return nuevo;
    });
    quedan.forEach((n, i) => { if (padre.children[i] !== n) padre.insertBefore(n, padre.children[i] || null); });
    while (padre.children.length > quedan.length) padre.removeChild(padre.lastElementChild);
  }

  // Esqueleto fijo del panel: cabecera, pestañas, contenido y franja de la tecla bajo el ratón
  function construirEsqueleto() {
    const cuerpo = panel.querySelector('.ay-body');
    cuerpo.appendChild(el('div', { class: 'ay-cabecera' }, [
      el('span', { class: 'ay-titulo', text: 'Ayuda y práctica' }),
      el('span', { class: 'ay-version', title: 'Versión del simulador', text: `v${global.FSH4Util.VERSION}` }),
      el('button', { class: 'ay-cerrar', type: 'button', title: 'Cerrar', 'aria-label': 'Cerrar la ayuda', text: '×', onclick: () => abrir(false) })
    ]));
    const barra = el('div', { class: 'ay-pestanas', role: 'tablist' });
    [['ayuda', 'Ayuda'], ['practica', 'Práctica']].forEach(([clave, texto]) => {
      barra.appendChild(el('button', {
        class: 'ay-pestana', type: 'button', role: 'tab', 'data-ay-pestana': clave, text: texto,
        onclick: () => { pestana = clave; firma = ''; actualizar(); }
      }));
    });
    cuerpo.appendChild(barra);
    cuerpo.appendChild(el('div', { class: 'ay-contenido' }));
    cuerpo.appendChild(el('div', { class: 'ay-raton', 'aria-live': 'polite' }));
    pintarRaton();
  }

  // Franja fija al pie: qué hace la tecla del frontal bajo el ratón (solo cambia su texto)
  function pintarRaton() {
    const franja = panel && panel.querySelector('.ay-raton');
    if (!franja) return;
    const t = teclaRaton && T().TECLAS[teclaRaton];
    const clave = t ? teclaRaton : '';
    if (franja.getAttribute('data-tecla') === clave) return;
    franja.setAttribute('data-tecla', clave);
    franja.classList.toggle('vacia', !t);
    franja.textContent = '';
    if (t) {
      franja.appendChild(el('b', { text: `Tecla ${t.nombre}` }));
      franja.appendChild(el('span', { text: t.texto }));
      if (t.sec) franja.appendChild(enlaceManual(t.sec));
    } else {
      franja.appendChild(el('span', { text: 'Pasa el ratón por una tecla del frontal para ver qué hace.' }));
    }
  }

  let pestanaPintada = null;
  function pintar(ctx) {
    panel.querySelectorAll('.ay-pestana').forEach((b) => {
      const activa = b.getAttribute('data-ay-pestana') === pestana;
      b.classList.toggle('activa', activa);
      b.setAttribute('aria-selected', String(activa));
    });
    const contenido = panel.querySelector('.ay-contenido');
    const nuevo = document.createElement('div');
    if (pestana === 'ayuda') pintarAyuda(nuevo, ctx);
    else pintarPractica(nuevo, ctx);
    if (pestanaPintada !== pestana) {
      contenido.textContent = '';   // otra pestaña: todo nuevo, desde arriba
      contenido.scrollTop = 0;
      pestanaPintada = pestana;
    }
    reconciliar(contenido, Array.from(nuevo.children));
  }

  // ---------- Ciclo ----------
  function abierto() { return !!(panel && panel.classList.contains('abierto')); }

  function actualizar() {
    if (!panel) return;
    if (!abierto()) { quitarResaltado(); return; }
    let ctx;
    try { ctx = contexto(); } catch (err) { return; }
    const p = pestana === 'practica' ? practica() : null;
    const f = JSON.stringify([pestana, busqueda, resaltar, ctx.encendido, ctx.modo, ctx.menu, ctx.tituloMenu,
      ctx.softkeys.map((s) => s.etiqueta + (s.activa ? '*' : '')), ctx.desplegable && ctx.desplegable.titulo, ctx.campo,
      p && p.info.id, p && p.pasos.map((x) => x.hecho), nivelVisto,
      p && global.FSH4Itinerario ? global.FSH4Itinerario.firma() : '', p && respuestas[p.info.id]]);
    if (f !== firma) {
      firma = f;
      pintar(ctx);
    }
    // El resaltado se recalcula siempre (las softkeys cambian al pulsar)
    // Guiado: siempre; con pistas: solo si se han desvelado las teclas del paso; examen: nunca
    const I = global.FSH4Itinerario;
    const modoP = I ? I.modo() : 'guiado';
    let resaltarPaso = pestana === 'practica' && resaltar && p && !p.completo && modoP !== 'examen';
    if (resaltarPaso && modoP === 'pistas') resaltarPaso = (I.estadoActual().reveladas[p.pasos.indexOf(p.siguiente)] || 0) >= 2;
    if (resaltarPaso) aplicarResaltado(teclasPaso(p.siguiente, ctx));
    else quitarResaltado();
    // Cronómetro del examen: solo cambia su texto, sin volver a pintar el panel
    const crono = pestana === 'practica' && modoP === 'examen' && panel.querySelector('.ay-crono');
    if (crono) crono.textContent = fmtTiempo(I.estadoActual().examen.segundos);
  }

  function abrir(v, cual) {
    if (!panel) return;
    if (cual) pestana = cual;
    ajustarAlAnalizador();
    panel.classList.toggle('abierto', v !== false);
    firma = '';
    actualizar();
  }

  // Misma altura y posicion vertical que la carcasa (como el generador). Se usa la medida final
  // de la carcasa (FSH4Carcasa), no la del momento: la carcasa se anima al abrir los paneles.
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

  // Tecla bajo el ratón, con retardo: aparece si el ratón se para 150 ms sobre ella y se quita
  // 400 ms después de salir, para que al cruzar el frontal la franja no parpadee
  const RETARDO_ENTRAR_MS = 150;
  const RETARDO_SALIR_MS = 400;
  let temporizadorRaton = null;
  function ponerTeclaRaton(id, ms) {
    clearTimeout(temporizadorRaton);
    temporizadorRaton = setTimeout(() => { teclaRaton = id; pintarRaton(); }, ms);
  }

  function construir() {
    if (panel || !global.document || !document.body) return;
    panel = el('aside', { class: 'ay-panel', id: 'ay-panel', 'aria-label': 'Ayuda y práctica' });
    panel.appendChild(el('button', {
      class: 'ay-tab', type: 'button', title: 'Ayuda del manual y práctica guiada', text: 'AYUDA · PRÁCTICA',
      onclick: () => abrir(!abierto())
    }));
    panel.appendChild(el('div', { class: 'ay-body' }));
    document.body.appendChild(panel);
    construirEsqueleto();
    // Ayuda de la tecla del frontal bajo el raton
    document.querySelectorAll('.hw-btn').forEach((b) => {
      if (!b.id) return;
      b.addEventListener('mouseenter', () => ponerTeclaRaton(b.id, RETARDO_ENTRAR_MS));
      b.addEventListener('mouseleave', () => ponerTeclaRaton(null, RETARDO_SALIR_MS));
    });
    ajustarAlAnalizador();
    global.addEventListener('resize', ajustarAlAnalizador);
    global.addEventListener('load', ajustarAlAnalizador);
    global.addEventListener('fsh4-carcasa', ajustarAlAnalizador);
    global.setInterval(() => { try { actualizar(); } catch (err) { /* la ayuda nunca debe romper el simulador */ } }, 300);
  }

  if (global.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', construir);
    else construir();
    comprobarManual();
  }

  global.FSH4Ayuda = {
    abrir: (cual) => abrir(true, cual),
    cerrar: () => abrir(false),
    abierto,
    actualizar: () => { firma = ''; actualizar(); },
    contexto,
    practica,
    teclasPaso: (paso) => teclasPaso(paso, contexto()),
    buscar,
    seccion,
    urlManual,
    manualWeb: () => manualWeb,
    usarManualWeb
  };
})(window);
