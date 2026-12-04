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
 * estado cada 300 ms y se vuelve a pintar cuando algo cambia.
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
  // Apartado del manual: titulo, pagina impresa y enlace al PDF en su pagina
  function seccion(num) {
    const s = T().SECCIONES[num];
    if (!s) return null;
    return { num, titulo: s[0], paginaPdf: s[1], pagina: s[1] - 2, url: `${encodeURI(T().PDF)}#page=${s[1]}` };
  }
  function enlaceManual(num) {
    const s = seccion(num);
    if (!s) return num ? el('span', { class: 'ay-ref', text: `Manual ${num}` }) : null;
    return el('a', {
      class: 'ay-ref', href: s.url, target: '_blank', rel: 'noopener',
      title: `${s.titulo} (página ${s.pagina} del manual)`, text: `Manual ${s.num} · p. ${s.pagina}`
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

    if (teclaRaton && tx.TECLAS[teclaRaton]) {
      const t = tx.TECLAS[teclaRaton];
      cuerpo.appendChild(tarjeta('ay-tecla', `Tecla ${t.nombre}`, t.texto, t.sec));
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
      lista.appendChild(el('li', { class: s.activa ? 'activa' : '', 'data-softkey': String(s.indice) }, [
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
      'Pasa el ratón por una tecla del frontal para ver qué hace. ',
      el('a', { href: encodeURI(T().PDF), target: '_blank', rel: 'noopener', text: 'Manual completo (PDF)' }),
      ' · ',
      el('a', { href: `${encodeURI(T().PDF)}#page=372`, target: '_blank', rel: 'noopener', text: 'Índice de menús (cap. 13)' })
    ]));
  }

  function pintarPractica(cuerpo, ctx) {
    const gen = G();
    const p = practica();
    if (!gen || !p) {
      cuerpo.appendChild(el('p', { class: 'ay-nota', text: 'El generador de escenarios no está disponible.' }));
      return;
    }
    // Escenario: el mismo que el del generador (cambiarlo aquí lo cambia allí)
    const sel = el('select', { class: 'ay-select', 'aria-label': 'Escenario de práctica' });
    const cats = {};
    gen.catalogo().forEach((c) => { (cats[c.categoria] = cats[c.categoria] || []).push(c); });
    Object.keys(cats).forEach((cat) => {
      const g = el('optgroup', { label: cat });
      cats[cat].forEach((c) => {
        const o = el('option', { value: c.id, text: c.nombre });
        if (c.id === p.info.id) o.selected = true;
        g.appendChild(o);
      });
      sel.appendChild(g);
    });
    sel.addEventListener('change', () => { gen.seleccionar(sel.value); firma = ''; actualizar(); });
    cuerpo.appendChild(sel);
    cuerpo.appendChild(tarjeta('ay-escenario', p.info.nombre, p.info.descripcion, null));

    if (!p.info.haySugerencia || !p.pasos.length) {
      cuerpo.appendChild(tarjeta('ay-ahora', 'Cómo verlo', p.info.comoVerlo || 'Este escenario no tiene pasos guiados: configura el analizador libremente.', null));
      return;
    }
    const pct = Math.round((100 * p.hechos) / p.pasos.length);
    cuerpo.appendChild(el('div', { class: 'ay-progreso', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(p.pasos.length), 'aria-valuenow': String(p.hechos) }, [
      el('div', { class: 'ay-barra' }, [el('span', { style: `width:${pct}%` })]),
      el('span', { class: 'ay-cuenta', text: `${p.hechos} de ${p.pasos.length} pasos` })
    ]));
    if (!ctx.encendido) cuerpo.appendChild(tarjeta('ay-aviso', 'Primero, enciende el analizador', 'Pulsa la tecla POWER.', '3.3'));

    const lista = el('ol', { class: 'ay-pasos' });
    p.pasos.forEach((paso) => {
      const ahora = paso === p.siguiente;
      lista.appendChild(el('li', { class: paso.hecho ? 'hecho' : ahora ? 'ahora' : '' }, [
        el('span', { class: 'ay-check', 'aria-hidden': 'true', text: paso.hecho ? '✓' : ahora ? '▶' : '' }),
        el('div', {}, [el('b', { text: paso.que }), el('span', { class: 'ay-como', text: paso.como }), paso.nota && ahora ? el('span', { class: 'ay-nota', text: paso.nota }) : null])
      ]));
    });
    cuerpo.appendChild(lista);

    if (p.completo) {
      cuerpo.appendChild(tarjeta('ay-ok', '¡Analizador configurado!', p.info.comoVerlo, null));
    } else if (p.siguiente) {
      const chk = el('input', { type: 'checkbox', 'data-ay': 'resaltar' });
      chk.checked = resaltar;
      chk.addEventListener('change', () => { resaltar = chk.checked; firma = ''; actualizar(); });
      cuerpo.appendChild(el('label', { class: 'ay-check-resaltar' }, [chk, 'Resaltar en el analizador la tecla que toca pulsar']));
    }
    cuerpo.appendChild(el('div', { class: 'ay-botones' }, [
      el('button', { class: 'ay-btn', type: 'button', text: 'Hazlo por mí', title: 'El simulador configura el analizador con todos los pasos', onclick: () => { gen.aplicarSugerencia(); firma = ''; actualizar(); } }),
      el('button', { class: 'ay-btn', type: 'button', text: 'Reiniciar escenario', title: 'Deshace los cambios hechos en el generador para este escenario', onclick: () => { gen.restaurar(); firma = ''; actualizar(); } })
    ]));
  }

  function pintar(ctx) {
    const cuerpo = panel.querySelector('.ay-body');
    const scroll = cuerpo.querySelector('.ay-contenido');
    const arriba = scroll ? scroll.scrollTop : 0;
    cuerpo.innerHTML = '';
    cuerpo.appendChild(el('div', { class: 'ay-cabecera' }, [
      el('span', { class: 'ay-titulo', text: 'Ayuda y práctica' }),
      el('span', { class: 'ay-version', title: 'Versión del simulador', text: `v${global.FSH4Util.VERSION}` }),
      el('button', { class: 'ay-cerrar', type: 'button', title: 'Cerrar', 'aria-label': 'Cerrar la ayuda', text: '×', onclick: () => abrir(false) })
    ]));
    const barra = el('div', { class: 'ay-pestanas', role: 'tablist' });
    [['ayuda', 'Ayuda'], ['practica', 'Práctica']].forEach(([clave, texto]) => {
      barra.appendChild(el('button', {
        class: `ay-pestana${clave === pestana ? ' activa' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(clave === pestana), 'data-ay-pestana': clave, text: texto,
        onclick: () => { pestana = clave; firma = ''; actualizar(); }
      }));
    });
    cuerpo.appendChild(barra);
    const contenido = el('div', { class: 'ay-contenido' });
    cuerpo.appendChild(contenido);
    if (pestana === 'ayuda') pintarAyuda(contenido, ctx);
    else pintarPractica(contenido, ctx);
    contenido.scrollTop = arriba;
  }

  // ---------- Ciclo ----------
  function abierto() { return !!(panel && panel.classList.contains('abierto')); }

  function actualizar() {
    if (!panel) return;
    if (!abierto()) { quitarResaltado(); return; }
    let ctx;
    try { ctx = contexto(); } catch (err) { return; }
    const p = pestana === 'practica' ? practica() : null;
    const f = JSON.stringify([pestana, busqueda, teclaRaton, resaltar, ctx.encendido, ctx.modo, ctx.menu, ctx.tituloMenu,
      ctx.softkeys.map((s) => s.etiqueta + (s.activa ? '*' : '')), ctx.desplegable && ctx.desplegable.titulo, ctx.campo,
      p && p.info.id, p && p.pasos.map((x) => x.hecho)]);
    if (f !== firma) {
      firma = f;
      pintar(ctx);
    }
    // El resaltado se recalcula siempre (las softkeys cambian al pulsar)
    if (pestana === 'practica' && resaltar && p && !p.completo) aplicarResaltado(teclasPaso(p.siguiente, ctx));
    else quitarResaltado();
  }

  function abrir(v, cual) {
    if (!panel) return;
    if (cual) pestana = cual;
    ajustarAlAnalizador();
    panel.classList.toggle('abierto', v !== false);
    firma = '';
    actualizar();
  }

  // Misma altura y posicion vertical que la carcasa (como el generador)
  function ajustarAlAnalizador() {
    if (!panel) return;
    const carcasa = document.getElementById('rs-fsh4-chassis');
    if (!carcasa) return;
    const r = carcasa.getBoundingClientRect();
    if (r.height < 100) return;
    panel.style.top = `${Math.max(0, r.top)}px`;
    panel.style.height = `${Math.min(window.innerHeight, r.height)}px`;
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
    // Ayuda de la tecla del frontal bajo el raton
    document.querySelectorAll('.hw-btn').forEach((b) => {
      if (!b.id) return;
      b.addEventListener('mouseenter', () => { teclaRaton = b.id; actualizar(); });
      b.addEventListener('mouseleave', () => { if (teclaRaton === b.id) teclaRaton = null; actualizar(); });
    });
    ajustarAlAnalizador();
    global.addEventListener('resize', ajustarAlAnalizador);
    global.addEventListener('load', ajustarAlAnalizador);
    global.setInterval(() => { try { actualizar(); } catch (err) { /* la ayuda nunca debe romper el simulador */ } }, 300);
  }

  if (global.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', construir);
    else construir();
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
    seccion
  };
})(window);
