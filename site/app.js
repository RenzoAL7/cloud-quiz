'use strict';

/* =========================================================
   Cloud Quiz — banco de preguntas personal
   Todo se guarda en localStorage (este navegador).
   ========================================================= */

const K = {
  prog: 'certprep:progreso',
  imp: 'certprep:bancos',
  hist: 'certprep:historial',
  exam: 'certprep:examen',
  tema: 'certprep:tema',
  filtros: 'certprep:filtros',
  edi: 'certprep:edicion',
  dev: 'certprep:dev',
};

const LS = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem(k); },
};

const $app = document.getElementById('app');
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const txt = s => esc(s).replace(/\n/g, '<br>');
const enc = encodeURIComponent;
const LETRAS = 'ABCDEFGHIJKL';
const DIF = { facil: 'Fácil', intermedio: 'Intermedio', dificil: 'Difícil' };

const barajar = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const igual = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const fmtTiempo = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
};

/* ---------- Bancos ---------- */

function normalizar(b) {
  const preguntas = (b.preguntas || []).map((q, i) => ({
    id: String(q.id ?? `q${i + 1}`),
    dominio: q.dominio || 'General',
    dificultad: DIF[q.dificultad] ? q.dificultad : 'intermedio',
    pregunta: q.pregunta,
    opciones: q.opciones,
    correctas: Array.isArray(q.correctas) ? q.correctas : [q.correcta],
    explicacion: q.explicacion || '',
  }));
  const dominios = [...new Set([...(b.dominios || []), ...preguntas.map(q => q.dominio)])];
  return {
    ...b, id: String(b.id), proveedor: b.proveedor || '', codigo: b.codigo || '',
    examen: { preguntas: 65, minutos: 90, aprobado: 70, ...(b.examen || {}) },
    dominios, preguntas,
  };
}

// Lo que oculta o quita el modo desarrollador: { bancos: {id: estado}, preguntas: {id: {qid: estado}} },
// con estado 'oculto' o 'quitado'. Lo que se agrega o edita va con los bancos importados.
const edicion = () => ({ bancos: {}, preguntas: {}, ...LS.get(K.edi, {}) });
function ponerEstado(bid, qid, estado) {
  const e = edicion();
  const m = qid === null ? e.bancos : (e.preguntas[bid] ??= {});
  const k = qid === null ? bid : qid;
  if (estado) m[k] = estado; else delete m[k];
  LS.set(K.edi, e);
  _cache = null;
}

// Todos los bancos, con `estado` en los bancos y preguntas ocultos o quitados.
let _cache = null;
function todosLosBancos() {
  if (_cache) return _cache;
  const m = new Map();
  for (const b of (window.BANCOS || [])) m.set(String(b.id), b);
  for (const b of LS.get(K.imp, [])) {
    const prev = m.get(String(b.id));
    if (prev) {
      const qs = new Map(prev.preguntas.map(q => [String(q.id), q]));
      b.preguntas.forEach(q => qs.set(String(q.id), q));
      m.set(String(b.id), { ...prev, ...b, preguntas: [...qs.values()] });
    } else m.set(String(b.id), b);
  }
  const e = edicion();
  return (_cache = [...m.values()].map(normalizar).map(b => ({
    ...b, estado: e.bancos[b.id],
    preguntas: b.preguntas.map(q => ({ ...q, estado: e.preguntas[b.id]?.[q.id] })),
  })));
}
// Los que se ven para practicar.
const bancos = () => todosLosBancos().filter(b => !b.estado).map(b => ({ ...b, preguntas: b.preguntas.filter(q => !q.estado) }));
const getBanco = id => bancos().find(b => b.id === id);

/* ---------- Progreso ---------- */

const progreso = id => LS.get(K.prog, {})[id] || {};

function guardarResultado(bid, qid, ok) {
  const p = LS.get(K.prog, {});
  p[bid] ??= {};
  const r = (p[bid][qid] ??= { intentos: 0, aciertos: 0 });
  r.intentos = (r.intentos || 0) + 1;
  if (ok) r.aciertos = (r.aciertos || 0) + 1;
  r.estado = ok ? 'correcta' : 'incorrecta';
  r.ts = Date.now();
  LS.set(K.prog, p);
}
function toggleMarca(bid, qid) {
  const p = LS.get(K.prog, {});
  p[bid] ??= {};
  const r = (p[bid][qid] ??= {});
  r.marcada = !r.marcada;
  LS.set(K.prog, p);
}
function limpiarPregunta(bid, qid) {
  const p = LS.get(K.prog, {});
  if (p[bid]) delete p[bid][qid];
  LS.set(K.prog, p);
}
function stats(b, filtro = () => true) {
  const p = progreso(b.id);
  let total = 0, rev = 0, ok = 0, marc = 0;
  for (const q of b.preguntas) {
    if (!filtro(q)) continue;
    total++;
    const r = p[q.id];
    if (r?.marcada) marc++;
    if (r?.estado) { rev++; if (r.estado === 'correcta') ok++; }
  }
  return { total, rev, ok, marc, pct: rev ? Math.round((ok / rev) * 100) : 0 };
}

/* ---------- Router ---------- */

let timer = null;
function rutaId() { return decodeURIComponent(location.hash.slice(1).split('/')[2] || ''); }

function router() {
  clearInterval(timer); timer = null;
  document.body.classList.remove('en-examen');
  if ($('#dialogo').open) $('#dialogo').close();
  const [, vista = '', id, extra] = location.hash.slice(1).split('/');
  const vistas = { '': renderInicio, banco: renderBanco, examen: renderExamen, resultado: renderResultado, stats: renderStats, importar: renderImportar,
    dev: renderDev, 'dev-examen': renderDevExamen, 'dev-pregunta': renderDevPregunta };
  (vistas[vista] || renderInicio)(id ? decodeURIComponent(id) : undefined, extra);
  $('.nav-dev').hidden = !esDev();
  document.querySelectorAll('.topbar nav a').forEach(a => {
    const seccion = vista === 'importar' ? '#/importar' : vista.startsWith('dev') ? '#/dev' : '#/';
    a.classList.toggle('activo', a.getAttribute('href') === seccion);
  });
}

function noEncontrado() {
  $app.innerHTML = `<section class="panel vacio"><h2>No encontré esa página</h2><p><a href="#/">Volver a mis certificaciones</a></p></section>`;
}

/* ---------- Piezas comunes ---------- */

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Vuelve a dibujar sin perder el foco del teclado: busca despues el mismo control por sus data-*.
function conFoco(raiz, dibujar) {
  const a = document.activeElement;
  const r = raiz();
  const firma = r && r.contains(a) && (a.dataset.action || a.dataset.f) ? JSON.stringify({ ...a.dataset }) : null;
  const cursor = firma && a.type === 'search' ? a.selectionStart : null;
  dibujar();
  if (!firma) return;
  const nuevo = [...raiz().querySelectorAll('[data-action], [data-f]')].find(x => JSON.stringify({ ...x.dataset }) === firma);
  nuevo?.focus({ preventScroll: true });
  if (nuevo && cursor !== null) nuevo.setSelectionRange(cursor, cursor);
}

// Pregunta con el dialogo de la pagina. Sin `no`, es solo un aviso.
function preguntar(texto, { si = 'Aceptar', no = 'Cancelar', peligro = false } = {}) {
  const d = $('#dialogo'), bSi = $('#dialogo-si'), bNo = $('#dialogo-no');
  $('#dialogo-txt').textContent = texto;
  bSi.textContent = si; bNo.textContent = no || ''; bNo.hidden = !no;
  bSi.classList.toggle('peligro', peligro);
  return new Promise(res => {
    bSi.onclick = () => { d.close(); res(true); };
    bNo.onclick = () => { d.close(); res(false); };
    d.onclose = () => { if (!d.open) res(false); }; // con Escape o al cambiar de página
    d.showModal();
  });
}
const avisar = texto => preguntar(texto, { si: 'Entendido', no: '' });

// Hoja de respuestas: una casilla por pregunta. Con bancos muy grandes, una barra proporcional.
function hoja(estados) {
  const n = { correcta: 0, incorrecta: 0 };
  estados.forEach(e => { if (e) n[e]++; });
  const resto = estados.length - n.correcta - n.incorrecta;
  const texto = `${n.correcta} correctas, ${n.incorrecta} incorrectas y ${resto} sin responder`;
  if (estados.length > 150) {
    return `<div class="hoja-barra" role="img" aria-label="${texto}">
      <i class="correcta" style="flex-grow:${n.correcta}"></i><i class="incorrecta" style="flex-grow:${n.incorrecta}"></i><i style="flex-grow:${resto}"></i></div>`;
  }
  return `<div class="hoja" role="img" aria-label="${texto}">${estados.map(e => `<i class="${e || ''}"></i>`).join('')}</div>`;
}
const estadosDe = b => { const p = progreso(b.id); return b.preguntas.map(q => p[q.id]?.estado); };

/* ---------- Inicio ---------- */

const enlaceAgregar = b => esDev()
  ? `<a class="btn sec" href="#/dev-pregunta/${enc(b.id)}">Agregar pregunta</a>`
  : '<a class="btn sec" href="#/importar">Importar preguntas</a>';
const adminHtml = b => esDev() ? `<a class="admin" href="#/dev/${enc(b.id)}">Administrar</a>` : '';

function sinPreguntas(b) {
  $app.innerHTML = `
    <div class="cab"><a class="volver" href="#/">← Certificaciones</a>
      <h1>${b.codigo ? `${esc(b.codigo)} <span>${esc(b.nombre)}</span>` : esc(b.nombre)}</h1></div>
    <section class="panel vacio"><h2>Aún sin preguntas</h2>
      <p class="sub">Cuando tenga preguntas podrás practicar y hacer simulacros.</p>
      <div class="acciones centro">${enlaceAgregar(b)}${adminHtml(b)}</div></section>`;
}

function renderInicio() {
  const hist = LS.get(K.hist, []);
  const ex = LS.get(K.exam, null);
  const exB = ex && getBanco(ex.bancoId);
  $app.innerHTML = `
    <div class="cab"><h1>Mis certificaciones</h1>
      <p class="sub">Cada casilla es una pregunta: verde si la acertaste, roja si la fallaste.</p></div>
    ${exB ? `<div class="aviso"><span>Tienes un simulacro de <strong>${esc(exB.codigo || exB.nombre)}</strong> sin terminar.</span><a class="btn chico" href="#/examen/${enc(exB.id)}">Continuar</a></div>` : ''}
    <div class="certs">
      ${bancos().map(b => {
        const s = stats(b);
        const n = b.preguntas.length;
        const ult = hist.filter(h => h.bancoId === b.id).pop();
        return `<article class="cert">
          <header><h2><a href="#/banco/${enc(b.id)}">${esc(b.codigo || b.nombre)}</a></h2><span class="sub">${esc(b.proveedor)}</span></header>
          <p class="cert-nombre">${esc(b.nombre)}</p>
          ${!n ? `<p class="cert-vacia">Aún sin preguntas</p>
          <div class="acciones">${enlaceAgregar(b)}${adminHtml(b)}</div>` : `${hoja(estadosDe(b))}
          <dl class="datos">
            <div><dt>Respondidas</dt><dd>${s.rev}<small> de ${s.total}</small></dd></div>
            <div><dt>Acierto</dt><dd>${s.rev ? s.pct + '%' : '–'}</dd></div>
            <div><dt>Último simulacro</dt><dd class="${ult ? (ult.aprobado ? 'c-ok' : 'c-bad') : ''}">${ult ? ult.pct + '%' : '–'}</dd></div>
          </dl>
          <div class="acciones"><a class="btn" href="#/banco/${enc(b.id)}">${s.rev ? 'Continuar' : 'Practicar'}</a><a class="btn sec" href="#/examen/${enc(b.id)}">Simulacro</a>${adminHtml(b)}</div>`}
        </article>`;
      }).join('')}
      <a class="cert-nueva" href="#/importar"><strong>Agregar certificación</strong><span class="sub">Importa un banco de preguntas en JSON</span></a>
    </div>`;
}

/* ---------- Cabecera de un banco ---------- */

function subTexto(b) {
  const s = stats(b);
  return s.rev ? `${s.rev} de ${s.total} respondidas, ${s.pct}% de acierto` : plural(s.total, 'pregunta', 'preguntas');
}
function cabecera(b, tab) {
  return `
    <div class="cab">
      <a class="volver" href="#/">← Certificaciones</a>
      <h1>${b.codigo ? `${esc(b.codigo)} <span>${esc(b.nombre)}</span>` : esc(b.nombre)}</h1>
      <p class="sub" id="cab-sub">${subTexto(b)}</p>
    </div>
    <nav class="tabs" aria-label="Secciones de ${esc(b.codigo || b.nombre)}">
      ${[['banco', 'Preguntas'], ['examen', 'Simulacro'], ['stats', 'Estadísticas']]
        .map(([k, l]) => `<a href="#/${k}/${enc(b.id)}" ${tab === k ? 'class="activo" aria-current="page"' : ''}>${l}</a>`).join('')}
    </nav>`;
}

/* ---------- Banco de preguntas ---------- */

const FILTROS_DEF = { dominio: 'todos', dificultad: 'todas', estado: 'todas', orden: 'secuencial', porPagina: 10, busqueda: '' };
const ESTADOS = [['todas', 'Todas'], ['pendientes', 'Sin responder'], ['incorrectas', 'Falladas'], ['correctas', 'Correctas'], ['marcadas', 'Marcadas']];
let UI = { bancoId: null, f: null, pagina: 1, orden: null, sel: {}, rev: {} };

function renderBanco(id) {
  const b = getBanco(id);
  if (!b) return noEncontrado();
  if (!b.preguntas.length) return sinPreguntas(b);
  if (UI.bancoId !== id) {
    UI = { bancoId: id, f: { ...FILTROS_DEF, ...(LS.get(K.filtros, {})[id] || {}) }, pagina: 1, orden: null, sel: {}, rev: {} };
  }
  dibujarBanco(b);
}

function filtrar(b, f) {
  const p = progreso(b.id);
  const t = f.busqueda.trim().toLowerCase();
  const l = b.preguntas.filter(q => {
    const r = p[q.id] || {};
    if (f.dominio !== 'todos' && q.dominio !== f.dominio) return false;
    if (f.dificultad !== 'todas' && q.dificultad !== f.dificultad) return false;
    if (f.estado === 'pendientes' && r.estado) return false;
    if (f.estado === 'correctas' && r.estado !== 'correcta') return false;
    if (f.estado === 'incorrectas' && r.estado !== 'incorrecta') return false;
    if (f.estado === 'marcadas' && !r.marcada) return false;
    if (t && !(q.pregunta + ' ' + q.opciones.join(' ') + ' ' + q.explicacion).toLowerCase().includes(t)) return false;
    return true;
  });
  if (f.orden === 'aleatorio') {
    if (!UI.orden) UI.orden = new Map(barajar(b.preguntas.map(q => q.id)).map((id, i) => [id, i]));
    l.sort((a, c) => UI.orden.get(a.id) - UI.orden.get(c.id));
  } else if (f.orden === 'debiles') {
    const tasa = q => { const r = p[q.id]; return r?.intentos ? (r.aciertos || 0) / r.intentos : 2; };
    l.sort((a, c) => tasa(a) - tasa(c));
  }
  return l;
}

function paginacion(p, n) {
  if (n <= 1) return '';
  const nums = [];
  for (let i = 1; i <= n; i++) {
    if (i === 1 || i === n || Math.abs(i - p) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  return `<nav class="pag" aria-label="Páginas">
    <button class="btn sec" data-action="pag" data-p="${p - 1}" ${p <= 1 ? 'disabled' : ''}>Anterior</button>
    <span class="pag-nums">${nums.map(x => x === '…' ? '<span class="dots">…</span>' : `<button class="pg ${x === p ? 'activo' : ''}" data-action="pag" data-p="${x}" aria-label="Página ${x}" ${x === p ? 'aria-current="page"' : ''}>${x}</button>`).join('')}</span>
    <button class="btn sec" data-action="pag" data-p="${p + 1}" ${p >= n ? 'disabled' : ''}>Siguiente</button>
  </nav>`;
}

function chipsHtml(b) {
  return ESTADOS.map(([v, l]) => `<button class="chip ${UI.f.estado === v ? 'activo' : ''}" data-action="estado" data-v="${v}" aria-pressed="${UI.f.estado === v}">${l} <span>${filtrar(b, { ...UI.f, estado: v, orden: 'secuencial' }).length}</span></button>`).join('');
}
function mapaHtml(b) {
  const p = progreso(b.id);
  return b.preguntas.map((q, i) => {
    const r = p[q.id] || {};
    return `<button class="celda ${r.estado || ''} ${r.marcada ? 'marc' : ''} ${UI.visibles.has(q.id) ? 'visible' : ''}" data-action="ir" data-id="${esc(q.id)}" aria-label="Pregunta ${i + 1}, ${r.estado || 'sin responder'}${r.marcada ? ', marcada' : ''}">${i + 1}</button>`;
  }).join('');
}

function dibujarBanco(b) {
  const f = UI.f;
  const lista = filtrar(b, f);
  const pp = +f.porPagina || lista.length || 1;
  const paginas = Math.max(1, Math.ceil(lista.length / pp));
  UI.pagina = Math.min(Math.max(1, UI.pagina), paginas);
  const ini = (UI.pagina - 1) * pp;
  const vis = lista.slice(ini, ini + pp);
  UI.visibles = new Set(vis.map(q => q.id));
  const num = new Map(b.preguntas.map((q, i) => [q.id, i + 1]));
  const activos = ['dominio', 'dificultad'].filter(k => f[k] !== FILTROS_DEF[k]).length;
  const hayFiltros = activos || f.estado !== 'todas' || f.busqueda;
  const sel = (name, label, opts) => `<label>${label}<select data-f="${name}">${opts.map(([v, l]) =>
    `<option value="${esc(v)}"${String(f[name]) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

  conFoco(() => $app, () => {
    $app.innerHTML = cabecera(b, 'banco') + `
    <div class="chips" id="chips" role="group" aria-label="Filtrar por estado">${chipsHtml(b)}</div>
    <div class="dos-col">
      <aside class="lateral">
        <div class="buscar">
          <input type="search" data-f="busqueda" value="${esc(f.busqueda)}" placeholder="Buscar en las preguntas" aria-label="Buscar en las preguntas">
          <button class="btn sec solo-angosto" data-action="menu" aria-expanded="${!!UI.menu}" aria-controls="mas-filtros">Filtros${activos ? ` (${activos})` : ''}</button>
        </div>
        <div id="mas-filtros" class="mas-filtros ${UI.menu ? 'abierto' : ''}">
          <div class="campos">
            ${sel('dominio', 'Dominio', [['todos', 'Todos'], ...b.dominios.map(d => [d, d])])}
            ${sel('dificultad', 'Dificultad', [['todas', 'Todas'], ...Object.entries(DIF)])}
            ${sel('orden', 'Orden', [['secuencial', 'Secuencial'], ['aleatorio', 'Aleatorio'], ['debiles', 'Más falladas primero']])}
            ${sel('porPagina', 'Por página', [[5, 5], [10, 10], [20, 20], [50, 50], [0, 'Todas']])}
          </div>
          ${f.orden === 'aleatorio' ? '<button class="btn sec chico" data-action="barajar">Barajar de nuevo</button>' : ''}
          <h2 class="rotulo">Ir a una pregunta</h2>
          <div class="mapa" id="mapa">${mapaHtml(b)}</div>
          <button class="btn link peligro" data-action="limpiar-todo">Borrar mi progreso</button>
        </div>
      </aside>
      <section id="resultados" aria-label="Preguntas" tabindex="-1">
        <p class="resumen">${lista.length ? `${ini + 1}–${ini + vis.length} de ${plural(lista.length, 'pregunta', 'preguntas')}` : ''}
          ${lista.length && hayFiltros ? '<button class="btn link" data-action="limpiar-filtros">Quitar filtros</button>' : ''}</p>
        ${lista.length ? vis.map(q => tarjeta(b, q, num.get(q.id))).join('') : `
          <div class="panel vacio"><h2>Ninguna pregunta coincide</h2><p class="sub">Prueba con otra búsqueda o quita los filtros.</p>
          <button class="btn" data-action="limpiar-filtros">Quitar filtros</button></div>`}
        ${paginacion(UI.pagina, paginas)}
      </section>
    </div>`;
  });
}

function opcionesHtml(q, sel, rev, action) {
  const multi = q.correctas.length > 1;
  return `<div class="opts ${multi ? 'multi' : ''}">${q.opciones.map((o, i) => {
    const elegida = sel.includes(i), buena = q.correctas.includes(i);
    let c = 'opt';
    if (elegida) c += ' sel';
    if (rev) c += buena ? ' ok' : elegida ? ' bad' : ' apagada';
    const nota = !rev ? '' : buena ? (elegida ? 'Tu respuesta, correcta' : 'Correcta') : elegida ? 'Tu respuesta' : '';
    return `<button class="${c}" data-action="${action}" data-i="${i}" aria-pressed="${elegida}" ${rev ? 'disabled' : ''}>
      <span class="letra">${LETRAS[i]}</span><span class="otxt">${txt(o)}${nota ? `<span class="nota">${nota}</span>` : ''}</span>
    </button>`;
  }).join('')}</div>`;
}

function feedbackHtml(q, sel) {
  const ok = sel.length && igual(sel, q.correctas);
  const cls = !sel.length ? 'f-neutro' : ok ? 'f-ok' : 'f-bad';
  const letras = q.correctas.map(i => LETRAS[i]).join(' y ');
  const es = q.correctas.length > 1 ? `Las correctas son ${letras}` : `La correcta es la ${letras}`;
  return `<div class="feedback ${cls}" tabindex="-1">
    <strong>${!sel.length ? es : ok ? 'Correcto' : `Incorrecto. ${es}`}</strong>
    ${q.explicacion ? `<p>${txt(q.explicacion)}</p>` : ''}
  </div>`;
}

const metaHtml = (q, n) => `<p class="meta"><strong>Pregunta ${n}</strong><span>${esc(q.dominio)}</span><span>${DIF[q.dificultad]}</span></p>`;
const pistaHtml = q => q.correctas.length > 1 ? `<p class="hint">Elige ${q.correctas.length} respuestas</p>` : '';

function tarjeta(b, q, num) {
  const r = progreso(b.id)[q.id] || {};
  const sel = UI.sel[q.id] || [];
  const rev = !!UI.rev[q.id];
  const badge = r.estado
    ? `<span class="${r.estado === 'correcta' ? 'c-ok' : 'c-bad'}">${r.estado === 'correcta' ? 'Acertada' : 'Fallada'}${r.intentos > 1 ? ` (${r.aciertos || 0} de ${r.intentos})` : ''}</span>`
    : '';
  return `<article class="card" data-q="${esc(q.id)}" tabindex="-1">
    <header class="card-head">${metaHtml(q, num)}
      <div class="card-der">${badge}<button class="estrella ${r.marcada ? 'on' : ''}" data-action="marcar" aria-pressed="${!!r.marcada}" aria-label="Marcar para repasar" title="Marcar para repasar">${r.marcada ? '★' : '☆'}</button></div>
    </header>
    <p class="enunciado">${txt(q.pregunta)}</p>
    ${pistaHtml(q)}
    ${opcionesHtml(q, sel, rev, 'opt')}
    ${rev ? feedbackHtml(q, sel) : ''}
    <div class="acciones">
      ${rev ? '<button class="btn sec" data-action="reintentar">Intentar de nuevo</button>'
            : sel.length ? '<button class="btn" data-action="revelar">Comprobar</button>'
            : '<button class="btn sec" data-action="revelar">Ver respuesta</button>'}
      ${r.estado ? '<button class="btn link" data-action="limpiar-q">Olvidar mi respuesta</button>' : ''}
      ${esDev() ? `<span class="dev-acc"><a href="#/dev-pregunta/${enc(b.id)}/${enc(q.id)}">Editar</a>
        <button class="btn link" data-action="dev-alternar">Ocultar</button>
        <button class="btn link peligro" data-action="dev-quitar">Quitar</button></span>` : ''}
    </div>
  </article>`;
}

function redibujarCard(qid) {
  const b = getBanco(UI.bancoId);
  const i = b.preguntas.findIndex(x => x.id === qid);
  const buscar = () => $app.querySelector(`.card[data-q="${CSS.escape(qid)}"]`);
  if (!buscar() || i < 0) return;
  conFoco(buscar, () => { buscar().outerHTML = tarjeta(b, b.preguntas[i], i + 1); });
  $('#cab-sub').textContent = subTexto(b);
  $('#chips').innerHTML = chipsHtml(b);
  $('#mapa').innerHTML = mapaHtml(b);
}

function guardarFiltros() {
  const fs = LS.get(K.filtros, {});
  const { busqueda, ...resto } = UI.f;
  fs[UI.bancoId] = resto;
  LS.set(K.filtros, fs);
}

/* ---------- Simulacro de examen ---------- */

const minutosPara = (b, n) => Math.max(1, Math.round((b.examen.minutos * n) / b.examen.preguntas));

function renderExamen(id) {
  const b = getBanco(id);
  if (!b) return noEncontrado();
  if (!b.preguntas.length) return sinPreguntas(b);
  const ex = LS.get(K.exam, null);
  if (ex && ex.bancoId === id) {
    ex.ids = ex.ids.filter(qid => b.preguntas.some(q => q.id === qid));
    ex.actual = Math.min(ex.actual, Math.max(0, ex.ids.length - 1));
    if (ex.ids.length) return dibujarExamen(b, ex);
    LS.del(K.exam);
  }
  const otro = ex && ex.bancoId !== id ? getBanco(ex.bancoId) : null;
  const hist = LS.get(K.hist, []).filter(h => h.bancoId === id).reverse();
  const n = Math.min(b.examen.preguntas, b.preguntas.length);
  const atajos = [...new Set([10, 20, 30].filter(x => x < n).slice(0, 2).concat(n))];

  $app.innerHTML = cabecera(b, 'examen') + `
    ${otro ? `<div class="aviso"><span>Tienes un simulacro de <strong>${esc(otro.codigo || otro.nombre)}</strong> sin terminar. Si empiezas otro, ese se descarta.</span><a class="btn chico" href="#/examen/${enc(ex.bancoId)}">Continuar</a></div>` : ''}
    <section class="panel">
      <h2>Nuevo simulacro</h2>
      <p class="sub">El examen real tiene ${b.examen.preguntas} preguntas, dura ${b.examen.minutos} minutos y se aprueba con ${b.examen.aprobado}%. Verás las respuestas al terminar.</p>
      <div class="chips" role="group" aria-label="Duración">
        ${atajos.map(x => `<button class="chip ${x === n ? 'activo' : ''}" data-action="ex-atajo" data-n="${x}" aria-pressed="${x === n}">${plural(x, 'pregunta', 'preguntas')} <span>${minutosPara(b, x)} min</span></button>`).join('')}
      </div>
      <div class="campos en-fila">
        <label>Preguntas<input type="number" id="ex-n" min="1" max="${b.preguntas.length}" value="${n}" inputmode="numeric"></label>
        <label>Minutos (0: sin límite)<input type="number" id="ex-min" min="0" value="${minutosPara(b, n)}" inputmode="numeric"></label>
        <label>Tomarlas de
          <select id="ex-fuente">
            <option value="todas">Todo el banco</option>
            <option value="pendientes">Sin responder</option>
            <option value="falladas">Falladas</option>
            <option value="marcadas">Marcadas</option>
          </select>
        </label>
      </div>
      <fieldset class="doms"><legend>Dominios</legend>
        ${b.dominios.map(d => `<label class="chk"><input type="checkbox" class="ex-dom" value="${esc(d)}" checked><span>${esc(d)}</span><small>${b.preguntas.filter(q => q.dominio === d).length}</small></label>`).join('')}
      </fieldset>
      <button class="btn grande" data-action="ex-empezar">Empezar simulacro</button>
    </section>
    ${hist.length ? `<section class="panel"><h2>Simulacros anteriores</h2>${tablaHist(hist)}</section>` : ''}`;
}

function tablaHist(hist) {
  return `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Fecha</th><th>Resultado</th><th>Aciertos</th><th>Tiempo</th><th><span class="oculto">Revisión</span></th></tr></thead><tbody>
    ${hist.map(h => `<tr>
      <td>${new Date(h.ts).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}</td>
      <td class="${h.aprobado ? 'c-ok' : 'c-bad'}">${h.pct}% ${h.aprobado ? 'Aprobado' : 'No aprobado'}</td>
      <td>${h.ok} de ${h.total}</td>
      <td>${fmtTiempo(h.seg)}</td>
      <td><a href="#/resultado/${enc(h.bancoId)}/${h.ts}">Revisar</a></td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

function dibujarExamen(b, ex) {
  document.body.classList.add('en-examen');
  const qid = ex.ids[ex.actual];
  const q = b.preguntas.find(x => x.id === qid);
  const sel = ex.resp[qid] || [];
  const respondidas = ex.ids.filter(id => (ex.resp[id] || []).length).length;
  const marcada = ex.marcadas.includes(qid);

  conFoco(() => $app, () => {
    $app.innerHTML = `
    <div class="ex-barra"><div class="ex-barra-in">
      <a href="#/" title="Se guarda y el reloj sigue corriendo">Salir</a>
      <p><strong>${esc(b.codigo || b.nombre)}</strong><span>${respondidas} de ${ex.ids.length} respondidas</span></p>
      ${ex.minutos ? '<span id="timer" class="timer" role="timer">--:--</span>' : ''}
      <button class="btn" data-action="ex-terminar">Terminar</button>
    </div></div>
    <div class="dos-col examen">
      <article class="card">
        <header class="card-head"><p class="meta"><strong>Pregunta ${ex.actual + 1} de ${ex.ids.length}</strong><span>${esc(q.dominio)}</span></p>
          <button class="btn sec chico ${marcada ? 'on' : ''}" data-action="ex-marcar" aria-pressed="${marcada}">${marcada ? 'Marcada' : 'Marcar'}</button>
        </header>
        <p class="enunciado">${txt(q.pregunta)}</p>
        ${pistaHtml(q)}
        ${opcionesHtml(q, sel, false, 'ex-opt')}
        <div class="acciones entre">
          <button class="btn sec" data-action="ex-nav" data-d="-1" ${ex.actual === 0 ? 'disabled' : ''}>Anterior</button>
          <button class="btn" data-action="ex-nav" data-d="1" ${ex.actual === ex.ids.length - 1 ? 'disabled' : ''}>Siguiente</button>
        </div>
      </article>
      <aside class="lateral">
        <h2 class="rotulo">Hoja de respuestas</h2>
        <div class="mapa">${ex.ids.map((id, i) => {
          const r = (ex.resp[id] || []).length, m = ex.marcadas.includes(id);
          return `<button class="celda ${i === ex.actual ? 'actual' : ''} ${r ? 'resp' : ''} ${m ? 'marc' : ''}" data-action="ex-ir" data-i="${i}" aria-label="Pregunta ${i + 1}${r ? ', respondida' : ''}${m ? ', marcada' : ''}" ${i === ex.actual ? 'aria-current="true"' : ''}>${i + 1}</button>`;
        }).join('')}</div>
        <p class="leyenda"><span><i class="celda resp"></i>Respondida</span><span><i class="celda marc"></i>Marcada</span></p>
        <p class="sub atajos">Con el teclado: <kbd>A</kbd> a <kbd>${LETRAS[q.opciones.length - 1]}</kbd> para responder, <kbd>←</kbd> <kbd>→</kbd> para moverte.</p>
        <button class="btn link peligro" data-action="ex-abandonar">Abandonar simulacro</button>
      </aside>
    </div>`;
  });
  if (ex.minutos) iniciarTimer(ex);
}

function iniciarTimer(ex) {
  const fin = ex.inicio + ex.minutos * 60000;
  const tick = () => {
    const r = (fin - Date.now()) / 1000;
    const el = document.getElementById('timer');
    if (el) { el.textContent = fmtTiempo(r); el.classList.toggle('poco', r < 300); }
    if (r <= 0) { clearInterval(timer); timer = null; terminarExamen(true); }
  };
  clearInterval(timer);
  timer = setInterval(tick, 1000);
  tick();
}

function terminarExamen(auto) {
  const ex = LS.get(K.exam, null);
  if (!ex) return;
  const b = getBanco(ex.bancoId);
  ex.ids = ex.ids.filter(id => b.preguntas.some(q => q.id === id));
  const porDom = {};
  let ok = 0;
  const detalle = ex.ids.map(id => {
    const q = b.preguntas.find(x => x.id === id);
    const r = ex.resp[id] || [];
    const bien = r.length > 0 && igual(r, q.correctas);
    if (bien) ok++;
    const d = (porDom[q.dominio] ??= { ok: 0, total: 0 });
    d.total++; if (bien) d.ok++;
    if (r.length) guardarResultado(b.id, id, bien);
    return { id, r, bien };
  });
  const pct = Math.round((ok / ex.ids.length) * 100);
  const h = {
    ts: Date.now(), bancoId: b.id, total: ex.ids.length, ok, pct,
    aprobado: pct >= b.examen.aprobado, seg: Math.round((Date.now() - ex.inicio) / 1000),
    porDom, detalle, auto: !!auto,
  };
  const hist = LS.get(K.hist, []);
  hist.push(h);
  LS.set(K.hist, hist.slice(-100));
  LS.del(K.exam);
  location.hash = `#/resultado/${enc(b.id)}/${h.ts}`;
}

/* ---------- Resultado ---------- */

function barras(rows) {
  return `<div class="barras">${rows.map(r => {
    const p = r.total ? Math.round((r.ok / r.total) * 100) : 0;
    return `<div class="fila">
      <span class="lbl">${esc(r.d)}</span>
      <span class="val">${r.total ? p + '%' : '–'} <small>${r.ok} de ${r.total}</small></span>
      <div class="barra"><span class="${r.corte && p < r.corte ? 'baja' : ''}" style="width:${p}%"></span></div>
      ${r.extra ? `<div class="extra">${r.extra}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function renderResultado(id, ts) {
  const b = getBanco(id);
  const h = LS.get(K.hist, []).find(x => x.bancoId === id && String(x.ts) === ts);
  if (!b || !h) return noEncontrado();
  const soloMal = !!UI.resSoloMal;
  const todas = h.detalle.map((x, i) => ({ ...x, n: i + 1, q: b.preguntas.find(q => q.id === x.id) }));
  const items = todas.filter(x => x.q && (!soloMal || !x.bien));
  const clase = x => x.bien ? 'correcta' : x.r.length ? 'incorrecta' : '';

  conFoco(() => $app, () => {
    $app.innerHTML = cabecera(b, 'examen') + `
    <section class="panel resultado">
      <div class="score">
        <p class="pct ${h.aprobado ? 'c-ok' : 'c-bad'}">${h.pct}%</p>
        <div><h2>${h.aprobado ? 'Aprobado' : 'No aprobado'}</h2>
          <p>${h.ok} de ${h.total} correctas en ${fmtTiempo(h.seg)}. Se aprueba con ${b.examen.aprobado}%.${h.auto ? ' Se acabó el tiempo.' : ''}</p>
          <p class="sub">${new Date(h.ts).toLocaleString('es', { dateStyle: 'long', timeStyle: 'short' })}</p></div>
      </div>
      <h3>Por dominio</h3>
      ${barras(Object.entries(h.porDom).map(([d, v]) => ({ d, ok: v.ok, total: v.total, corte: b.examen.aprobado })))}
      <h3>Hoja de respuestas</h3>
      <div class="mapa">${todas.map(x => `<button class="celda ${clase(x)}" data-action="res-ir" data-n="${x.n}" aria-label="Pregunta ${x.n}, ${clase(x) || 'sin responder'}">${x.n}</button>`).join('')}</div>
      <div class="acciones"><a class="btn" href="#/examen/${enc(id)}">Nuevo simulacro</a><a class="btn sec" href="#/stats/${enc(id)}">Ver estadísticas</a></div>
    </section>
    <div class="res-filtro">
      <h2>Revisión</h2>
      <label class="chk"><input type="checkbox" data-action="res-filtro" ${soloMal ? 'checked' : ''}><span>Solo incorrectas y sin responder</span></label>
    </div>
    <div class="angosto">${items.length ? items.map(x => `
      <article class="card" id="rev-${x.n}" tabindex="-1">
        <header class="card-head">${metaHtml(x.q, x.n)}
          <span class="${x.bien ? 'c-ok' : 'c-bad'}">${x.bien ? 'Correcta' : x.r.length ? 'Incorrecta' : 'Sin responder'}</span></header>
        <p class="enunciado">${txt(x.q.pregunta)}</p>
        ${opcionesHtml(x.q, x.r, true, '')}
        ${feedbackHtml(x.q, x.r)}
      </article>`).join('') : '<p class="sub">Acertaste todas.</p>'}</div>`;
  });
}

/* ---------- Estadísticas ---------- */

function renderStats(id) {
  const b = getBanco(id);
  if (!b) return noEncontrado();
  if (!b.preguntas.length) return sinPreguntas(b);
  const hist = LS.get(K.hist, []).filter(h => h.bancoId === id);
  const s = stats(b);
  const falladas = s.rev - s.ok;
  const btnPract = (estado, dom, label) =>
    `<button class="btn ${dom ? 'link' : 'sec'}" data-action="practicar" data-id="${esc(id)}" data-estado="${estado}" data-dom="${esc(dom || 'todos')}">${label}</button>`;
  const filas = (grupos, campo, etiqueta) => grupos.map(g => {
    const st = stats(b, q => q[campo] === g);
    return { d: etiqueta(g), ok: st.ok, total: st.rev, st, g, corte: b.examen.aprobado };
  }).filter(r => r.st.total);
  const visto = r => `<span>Respondiste ${r.st.rev} de ${r.st.total}</span>`;

  $app.innerHTML = cabecera(b, 'stats') + `
    <section class="panel">
      <dl class="datos grandes">
        <div><dt>Respondidas</dt><dd>${s.rev}<small> de ${s.total}</small></dd></div>
        <div><dt>Acierto</dt><dd>${s.rev ? s.pct + '%' : '–'}</dd></div>
        <div><dt>Falladas</dt><dd>${falladas}</dd></div>
        <div><dt>Mejor simulacro</dt><dd>${hist.length ? Math.max(...hist.map(h => h.pct)) + '%' : '–'}</dd></div>
      </dl>
      ${hoja(estadosDe(b))}
      <div class="acciones">
        ${falladas ? btnPract('incorrectas', '', `Repasar falladas (${falladas})`) : ''}
        ${s.total - s.rev ? btnPract('pendientes', '', `Ver sin responder (${s.total - s.rev})`) : ''}
        ${s.marc ? btnPract('marcadas', '', `Repasar marcadas (${s.marc})`) : ''}
      </div>
    </section>
    <section class="panel">
      <h2>Acierto por dominio</h2>
      <p class="sub">En rojo, los dominios por debajo del ${b.examen.aprobado}% que pide el examen.</p>
      ${barras(filas(b.dominios, 'dominio', x => x).map(r => ({ ...r, extra: visto(r) + (r.st.rev - r.st.ok ? btnPract('incorrectas', r.g, 'Repasar falladas') : '') })))}
    </section>
    <section class="panel">
      <h2>Acierto por dificultad</h2>
      ${barras(filas(Object.keys(DIF), 'dificultad', x => DIF[x]).map(r => ({ ...r, extra: visto(r) })))}
    </section>
    ${hist.length ? `<section class="panel"><h2>Simulacros</h2>
      <div class="evol" style="--corte:${b.examen.aprobado}">
        ${hist.slice(-20).map(h => `<a href="#/resultado/${enc(id)}/${h.ts}" class="col ${h.aprobado ? 'ok' : 'bad'}" aria-label="${h.pct}%, ${new Date(h.ts).toLocaleDateString('es')}"><span style="height:${Math.max(2, h.pct)}%"></span><small>${h.pct}%</small></a>`).join('')}
        <div class="linea"><span>Aprobado ${b.examen.aprobado}%</span></div></div>
      ${tablaHist([...hist].reverse())}</section>` : ''}`;
}

/* ---------- Importar / respaldo ---------- */

const PLANTILLA = {
  id: 'mi-certificacion',
  nombre: 'Nombre completo de la certificación',
  codigo: 'XXX-000',
  proveedor: 'Proveedor',
  examen: { preguntas: 65, minutos: 90, aprobado: 70 },
  dominios: ['Dominio 1', 'Dominio 2'],
  preguntas: [
    {
      id: 'p1',
      dominio: 'Dominio 1',
      dificultad: 'facil',
      pregunta: '¿Texto de la pregunta?',
      opciones: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
      correctas: [1],
      explicacion: 'Por qué B es la correcta y las demás no.',
    },
    {
      id: 'p2',
      dominio: 'Dominio 2',
      dificultad: 'intermedio',
      pregunta: '¿Cuáles DOS…? (selección múltiple)',
      opciones: ['Opción A', 'Opción B', 'Opción C', 'Opción D', 'Opción E'],
      correctas: [0, 3],
      explicacion: 'Explicación.',
    },
  ],
};

const PROMPT = `Genera 30 preguntas de práctica ORIGINALES para la certificación [NOMBRE Y CÓDIGO], en español, con el estilo y la dificultad del examen real.
Distribúyelas según los dominios oficiales del examen y su peso. Incluye algunas de selección múltiple (2 respuestas correctas).
Devuelve SOLO un JSON válido con este formato:
{"id":"[id-corto]","nombre":"...","codigo":"...","proveedor":"...","examen":{"preguntas":N,"minutos":N,"aprobado":N},
 "dominios":["..."],
 "preguntas":[{"id":"p1","dominio":"...","dificultad":"facil|intermedio|dificil","pregunta":"...","opciones":["...","...","...","..."],"correctas":[0],"explicacion":"por qué es correcta y por qué las otras no"}]}
"correctas" son índices que empiezan en 0.`;

function validarBanco(b) {
  const e = [];
  if (!b || typeof b !== 'object' || Array.isArray(b)) return ['El banco debe ser un objeto JSON.'];
  if (!b.id) e.push('Falta "id".');
  if (!b.nombre) e.push('Falta "nombre".');
  if (!Array.isArray(b.preguntas)) e.push('"preguntas" debe ser una lista.');
  else b.preguntas.forEach((q, i) => {
    const n = `Pregunta ${i + 1}`;
    if (!q || typeof q !== 'object') return e.push(`${n}: no es un objeto.`);
    if (!q.pregunta) e.push(`${n}: falta "pregunta".`);
    if (!Array.isArray(q.opciones) || q.opciones.length < 2) e.push(`${n}: necesita al menos 2 "opciones".`);
    const c = Array.isArray(q.correctas) ? q.correctas : q.correcta !== undefined ? [q.correcta] : [];
    if (!c.length || c.some(x => !Number.isInteger(x) || x < 0 || x >= (q.opciones?.length || 0)))
      e.push(`${n}: "correctas" debe tener índices válidos (empiezan en 0).`);
  });
  return e.slice(0, 12);
}

function prepararImport(b) {
  const sello = Date.now().toString(36);
  return {
    ...b, id: String(b.id),
    preguntas: b.preguntas.map((q, i) => ({
      ...q,
      id: String(q.id ?? `imp-${sello}-${i + 1}`),
      correctas: Array.isArray(q.correctas) ? q.correctas : [q.correcta],
    })),
  };
}

function descargar(nombre, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function renderImportar() {
  const imp = LS.get(K.imp, []);
  $app.innerHTML = `
    <div class="cab"><a class="volver" href="#/">← Certificaciones</a><h1>Importar y respaldo</h1></div>
    <div class="angosto">
    <section class="panel">
      <h2>Importar preguntas</h2>
      <p class="sub">Elige un archivo JSON o pega su contenido. Si el banco ya existe, las preguntas se suman; las que tengan el mismo <code>id</code> se reemplazan.</p>
      <div class="acciones"><label class="btn">Elegir archivo<input type="file" id="imp-file" accept=".json,application/json"></label><button class="btn sec" data-action="plantilla">Descargar plantilla</button></div>
      <label>O pega el JSON aquí<textarea id="imp-txt" rows="6" spellcheck="false" placeholder='{"id": "...", "nombre": "...", "preguntas": [ ... ]}'></textarea></label>
      <button class="btn sec" data-action="importar">Importar texto</button>
      <div id="imp-msg" role="status"></div>
      <details><summary>Ver el formato</summary>
        <pre tabindex="0"><code>${esc(JSON.stringify(PLANTILLA, null, 2))}</code></pre>
        <ul class="notas">
          <li><code>correctas</code>: posiciones de las opciones correctas, empezando en 0. Con más de una, la pregunta es de selección múltiple.</li>
          <li><code>dificultad</code>: <code>facil</code>, <code>intermedio</code> o <code>dificil</code>.</li>
          <li><code>examen</code> (opcional): preguntas, minutos y porcentaje para aprobar del examen real.</li>
        </ul>
      </details>
      <details><summary>Generar preguntas con una IA</summary>
        <p class="sub">Cambia lo que está entre corchetes e importa el JSON que te devuelva. Revisa las respuestas: una IA también se equivoca.</p>
        <pre class="prompt" tabindex="0">${esc(PROMPT)}</pre>
        <button class="btn sec" data-action="copiar-prompt">Copiar prompt</button>
      </details>
    </section>
    ${imp.length ? `<section class="panel"><h2>Bancos importados o editados</h2>
      <ul class="lista-imp">${imp.map(b => `<li>
        <div><strong>${esc(b.nombre)}</strong><span class="sub">${plural(b.preguntas.length, 'pregunta', 'preguntas')}</span></div>
        <div class="acciones"><button class="btn sec chico" data-action="exportar-banco" data-id="${esc(b.id)}">Descargar</button>
        <button class="btn link peligro" data-action="eliminar-banco" data-id="${esc(b.id)}">Eliminar</button></div>
      </li>`).join('')}</ul></section>` : ''}
    <section class="panel">
      <h2>Respaldo</h2>
      <p class="sub">Tu progreso, tus simulacros y los bancos importados se guardan solo en este navegador. Descarga un respaldo para no perderlos o para llevarlos a otro equipo.</p>
      <div class="acciones"><button class="btn sec" data-action="respaldo">Descargar respaldo</button>
      <label class="btn sec">Restaurar respaldo<input type="file" id="rest-file" accept=".json,application/json"></label></div>
    </section>
    </div>`;
}

function mensaje(html, tipo) {
  const el = $('#imp-msg');
  if (el) el.innerHTML = `<div class="feedback ${tipo === 'ok' ? 'f-ok' : 'f-bad'}">${html}</div>`;
}

function importarTexto(texto) {
  let data;
  try { data = JSON.parse(texto); } catch { return mensaje('El texto no es JSON válido. Revisa que esté completo, con sus llaves, comas y comillas.'); }
  const lista = Array.isArray(data) ? data : [data];
  const errores = lista.flatMap((b, i) => validarBanco(b).map(m => (lista.length > 1 ? `Banco ${i + 1}: ` : '') + m));
  if (errores.length) return mensaje(`<strong>No se importó nada.</strong><ul>${errores.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`);
  const imp = LS.get(K.imp, []);
  for (const raw of lista) {
    const b = prepararImport(raw);
    const i = imp.findIndex(x => x.id === b.id);
    if (i >= 0) {
      const qs = new Map(imp[i].preguntas.map(q => [q.id, q]));
      b.preguntas.forEach(q => qs.set(q.id, q));
      imp[i] = { ...imp[i], ...b, preguntas: [...qs.values()] };
    } else imp.push(b);
  }
  try { LS.set(K.imp, imp); } catch { return mensaje('No hay espacio suficiente en el navegador para guardar este banco.'); }
  // Importar de nuevo algo oculto o quitado lo vuelve a mostrar.
  const e = edicion();
  for (const b of lista) {
    delete e.bancos[String(b.id)];
    b.preguntas.forEach(q => { if (e.preguntas[String(b.id)]) delete e.preguntas[String(b.id)][String(q.id)]; });
  }
  LS.set(K.edi, e);
  _cache = null;
  renderImportar();
  mensaje(`Listo: ${lista.map(b => `<a href="#/banco/${enc(b.id)}">${esc(b.nombre)}</a> (${plural(b.preguntas.length, 'pregunta', 'preguntas')})`).join(', ')}.`, 'ok');
}

/* ---------- Modo desarrollador ----------
   Se entra por #/dev, que no está enlazado en la página. No es un control de acceso: todo lo que
   se edita queda en el navegador de quien lo edita y no cambia la página para nadie más. */

const DEV = { busca: '', anterior: '', irA: null };
const esDev = () => LS.get(K.dev, false) === true;
const enDev = id => todosLosBancos().find(b => b.id === id && b.estado !== 'quitado');
const vivas = b => b.preguntas.filter(q => q.estado !== 'quitado');
const incluido = (bid, qid) => {
  const b = (window.BANCOS || []).find(x => String(x.id) === bid);
  return !!b && (qid === undefined || b.preguntas.some(q => String(q.id) === qid));
};

// Cambia la copia del banco guardada en este navegador; la crea si solo existe el incluido.
function editarBanco(b, cambio) {
  const imp = LS.get(K.imp, []);
  let x = imp.find(i => i.id === b.id);
  if (!x) imp.push(x = { id: b.id, nombre: b.nombre, preguntas: [] });
  cambio(x);
  // Un banco incluido al que ya no le queda ningún cambio no necesita copia.
  if (incluido(b.id) && !x.preguntas.length && Object.keys(x).length === 3) imp.splice(imp.indexOf(x), 1);
  try { LS.set(K.imp, imp); } catch { avisar('No hay espacio suficiente en el navegador para guardar este cambio.'); return false; }
  _cache = null;
  return true;
}

function cuenta(b) {
  const v = vivas(b), o = v.filter(q => q.estado).length;
  return (v.length ? plural(v.length, 'pregunta', 'preguntas') : 'Sin preguntas') + (o ? `, ${plural(o, 'oculta', 'ocultas')}` : '');
}

function renderDev(id) {
  if (!esDev()) {
    $app.innerHTML = `<section class="panel vacio"><h2>Modo desarrollador</h2>
      <p class="sub">Agrega, edita, oculta o quita preguntas y exámenes. Los cambios se guardan solo en este navegador.</p>
      <button class="btn" data-action="dev-activar">Activar</button></section>`;
    return;
  }
  if (id) return renderDevBanco(id);
  const todos = todosLosBancos();
  const lista = todos.filter(b => b.estado !== 'quitado'), quitados = todos.filter(b => b.estado === 'quitado');
  conFoco(() => $app, () => {
    $app.innerHTML = `
    <div class="cab"><h1>Modo desarrollador</h1>
      <p class="sub">Los cambios se guardan solo en este navegador. Para llevarlos a otro, usa el respaldo en <a href="#/importar">Importar y respaldo</a>.</p></div>
    <div class="acciones arriba"><a class="btn" href="#/dev-examen">Agregar examen</a><button class="btn sec" data-action="dev-salir">Salir del modo desarrollador</button></div>
    <section class="panel"><h2>Exámenes</h2>
      <ul class="lista-imp">${lista.map(b => `<li class="${b.estado ? 'oculta' : ''}">
        <div><a href="#/dev/${enc(b.id)}"><strong>${esc(b.codigo || b.nombre)}</strong></a>${b.estado ? ' <span class="etq">Oculto</span>' : ''}
          <span class="sub">${b.codigo ? `${esc(b.nombre)}. ` : ''}${cuenta(b)}</span></div>
        <div class="acciones"><a class="btn sec chico" href="#/dev/${enc(b.id)}">Administrar</a>
          <button class="btn link" data-action="dev-alternar-banco" data-id="${esc(b.id)}">${b.estado ? 'Mostrar' : 'Ocultar'}</button>
          <button class="btn link peligro" data-action="dev-quitar-banco" data-id="${esc(b.id)}">Quitar</button></div>
      </li>`).join('')}</ul></section>
    ${quitados.length ? `<section class="panel"><h2>Exámenes quitados</h2>
      <ul class="lista-imp">${quitados.map(b => `<li><div><strong>${esc(b.codigo || b.nombre)}</strong><span class="sub">${esc(b.nombre)}</span></div>
        <button class="btn sec chico" data-action="dev-restaurar-banco" data-id="${esc(b.id)}">Restaurar</button></li>`).join('')}</ul></section>` : ''}`;
  });
}

function renderDevBanco(id) {
  const b = enDev(id);
  if (!b) return noEncontrado();
  const v = vivas(b), quitadas = b.preguntas.length - v.length;
  conFoco(() => $app, () => {
    $app.innerHTML = `
    <div class="cab"><a class="volver" href="#/dev">← Modo desarrollador</a>
      <h1>${b.codigo ? `${esc(b.codigo)} <span>${esc(b.nombre)}</span>` : esc(b.nombre)}</h1>
      <p class="sub">${cuenta(b)}${b.estado ? '. Este examen está oculto.' : ''}</p></div>
    <div class="acciones arriba">
      <a class="btn" href="#/dev-pregunta/${enc(id)}">Agregar pregunta</a>
      <a class="btn sec" href="#/dev-examen/${enc(id)}">Editar datos del examen</a>
      <button class="btn sec" data-action="dev-descargar" data-id="${esc(id)}">Descargar JSON</button>
      <button class="btn link" data-action="dev-alternar-banco" data-id="${esc(id)}">${b.estado ? 'Mostrar examen' : 'Ocultar examen'}</button>
      <button class="btn link peligro" data-action="dev-quitar-banco" data-id="${esc(id)}">Quitar examen</button>
    </div>
    <section class="panel"><h2>Preguntas</h2>
      ${v.length ? `<input type="search" data-f="dev-busca" value="${esc(DEV.busca)}" placeholder="Buscar en las preguntas" aria-label="Buscar en las preguntas">
      <p class="sub" id="dev-nada" hidden>Ninguna pregunta coincide.</p>
      <ul class="lista-imp filas">${v.map((q, i) => `<li data-q="${esc(q.id)}" class="${q.estado ? 'oculta' : ''}">
        <div><p class="fila-txt"><strong>${i + 1}.</strong> ${esc(q.pregunta)}</p>
          <span class="sub">${esc(q.dominio)}${q.estado ? ' <span class="etq">Oculta</span>' : ''}</span></div>
        <div class="acciones"><a class="btn sec chico" href="#/dev-pregunta/${enc(id)}/${enc(q.id)}">Editar</a>
          <button class="btn link" data-action="dev-alternar" data-id="${esc(q.id)}">${q.estado ? 'Mostrar' : 'Ocultar'}</button>
          <button class="btn link peligro" data-action="dev-quitar" data-id="${esc(q.id)}">Quitar</button></div>
      </li>`).join('')}</ul>` : '<p class="sub">Agrega la primera aquí, o varias a la vez desde <a href="#/importar">Importar</a>.</p>'}
      ${quitadas ? `<div class="acciones"><button class="btn sec chico" data-action="dev-restaurar">Restaurar ${plural(quitadas, 'pregunta quitada', 'preguntas quitadas')}</button></div>` : ''}
    </section>`;
  });
  filtrarFilas();
}

function filtrarFilas() {
  const t = DEV.busca.trim().toLowerCase();
  const filas = [...$app.querySelectorAll('.filas li')];
  filas.forEach(f => { f.hidden = !!t && !f.querySelector('.fila-txt').textContent.toLowerCase().includes(t); });
  if ($('#dev-nada')) $('#dev-nada').hidden = filas.some(f => !f.hidden);
}

function renderDevExamen(id) {
  if (!esDev()) return renderDev();
  const b = id ? enDev(id) : { nombre: '', codigo: '', proveedor: '', examen: { preguntas: 65, minutos: 90, aprobado: 70 }, dominios: [] };
  if (!b) return noEncontrado();
  const volver = id ? `#/dev/${enc(id)}` : '#/dev';
  $app.innerHTML = `
    <div class="cab"><a class="volver" href="${volver}">← Volver</a><h1>${id ? `Editar ${esc(b.codigo || b.nombre)}` : 'Agregar examen'}</h1></div>
    <section class="panel angosto form">
      <label>Nombre<input type="text" id="de-nombre" value="${esc(b.nombre)}" autocomplete="off"></label>
      <div class="campos en-fila">
        <label>Código<input type="text" id="de-codigo" value="${esc(b.codigo)}" placeholder="SAA-C03" autocomplete="off"></label>
        <label>Proveedor<input type="text" id="de-prov" value="${esc(b.proveedor)}" placeholder="AWS" autocomplete="off"></label>
      </div>
      <div class="campos en-fila">
        <label>Preguntas<input type="number" id="de-n" min="1" value="${+b.examen.preguntas}"></label>
        <label>Minutos<input type="number" id="de-min" min="1" value="${+b.examen.minutos}"></label>
        <label>% para aprobar<input type="number" id="de-apr" min="1" max="100" value="${+b.examen.aprobado}"></label>
      </div>
      <label>Dominios, uno por línea<textarea id="de-dom" class="prosa" rows="5">${esc(b.dominios.join('\n'))}</textarea></label>
      ${id ? '<p class="sub">Un dominio que todavía tiene preguntas sigue apareciendo aunque lo borres de aquí.</p>' : ''}
      <div id="imp-msg" role="alert"></div>
      <div class="acciones"><button class="btn" data-action="dev-guardar-examen">Guardar</button><a class="btn sec" href="${volver}">Cancelar</a></div>
    </section>`;
}

const filaOpcion = (texto, ok) => `<div class="op-fila">
  <label class="chk" title="Marcar como correcta"><input type="checkbox" class="op-ok" ${ok ? 'checked' : ''}><span class="op-letra"></span></label>
  <textarea class="op-txt prosa" rows="1">${esc(texto)}</textarea>
  <button class="btn link peligro" data-action="dev-op-quitar">Quitar</button></div>`;

function letrasOpciones() {
  const filas = [...$app.querySelectorAll('.op-fila')];
  filas.forEach((f, i) => {
    f.querySelector('.op-letra').textContent = LETRAS[i];
    f.querySelector('.op-ok').setAttribute('aria-label', `La opción ${LETRAS[i]} es correcta`);
    f.querySelector('.op-txt').setAttribute('aria-label', `Texto de la opción ${LETRAS[i]}`);
    f.querySelector('button').disabled = filas.length <= 2;
  });
  $('[data-action="dev-op-mas"]').disabled = filas.length >= LETRAS.length;
}

function renderDevPregunta(id, qidEnc) {
  if (!esDev()) return renderDev();
  const b = enDev(id), qid = qidEnc && decodeURIComponent(qidEnc);
  const q = qid ? b && vivas(b).find(x => x.id === qid)
    : { pregunta: '', dominio: DEV.dominio || '', dificultad: 'intermedio', opciones: ['', '', '', ''], correctas: [], explicacion: '' };
  if (!b || !q) return noEncontrado();
  DEV.volver = /^#\/(banco|dev)\//.test(DEV.anterior) ? DEV.anterior : `#/dev/${enc(id)}`;
  $app.innerHTML = `
    <div class="cab"><a class="volver" href="${esc(DEV.volver)}">← Volver</a><h1>${qid ? 'Editar pregunta' : 'Agregar pregunta'} <span>${esc(b.codigo || b.nombre)}</span></h1></div>
    <section class="panel angosto form">
      <label>Pregunta<textarea id="dp-txt" class="prosa" rows="4">${esc(q.pregunta)}</textarea></label>
      <fieldset class="doms"><legend>Opciones. Marca la correcta, o varias si es de selección múltiple.</legend>
        <div id="dp-ops">${q.opciones.map((o, i) => filaOpcion(o, q.correctas.includes(i))).join('')}</div>
        <button class="btn sec chico" data-action="dev-op-mas">Agregar opción</button>
      </fieldset>
      <label>Explicación<textarea id="dp-exp" class="prosa" rows="5">${esc(q.explicacion)}</textarea></label>
      <div class="campos en-fila">
        <label>Dominio<input type="text" id="dp-dom" list="dp-doms" value="${esc(q.dominio)}" placeholder="General" autocomplete="off"></label>
        <datalist id="dp-doms">${b.dominios.map(d => `<option value="${esc(d)}"></option>`).join('')}</datalist>
        <label>Dificultad<select id="dp-dif">${Object.entries(DIF).map(([k, l]) => `<option value="${k}" ${k === q.dificultad ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div id="imp-msg" role="alert"></div>
      <div class="acciones"><button class="btn" data-action="dev-guardar">Guardar</button>
        ${qid ? '' : '<button class="btn sec" data-action="dev-guardar" data-otra="1">Guardar y agregar otra</button>'}
        <a class="btn sec" href="${esc(DEV.volver)}">Cancelar</a></div>
    </section>`;
  letrasOpciones();
}

const errorForm = t => { mensaje(esc(t)); $('#imp-msg').scrollIntoView({ block: 'nearest' }); };

const accionesDev = {
  'dev-activar'() { LS.set(K.dev, true); router(); },
  'dev-salir'() { LS.del(K.dev); location.hash = '#/'; },

  // Exámenes
  'dev-alternar-banco'(el) {
    const id = el.dataset.id;
    ponerEstado(id, null, enDev(id).estado ? null : 'oculto'); router();
  },
  async 'dev-quitar-banco'(el) {
    const id = el.dataset.id, b = enDev(id), propio = !incluido(id), n = vivas(b).length;
    const que = `${b.codigo || b.nombre}${n ? ` y sus ${plural(n, 'pregunta', 'preguntas')}` : ''}`;
    if (!await preguntar(propio ? `¿Quitar ${que}? Se borra de este navegador y no se puede deshacer.`
      : `¿Quitar ${que}? Podrás restaurarlo desde el modo desarrollador.`, { si: 'Quitar', peligro: true })) return;
    if (propio) {
      LS.set(K.imp, LS.get(K.imp, []).filter(x => x.id !== id));
      const e = edicion(); delete e.bancos[id]; delete e.preguntas[id]; LS.set(K.edi, e); _cache = null;
    } else ponerEstado(id, null, 'quitado');
    if (location.hash === '#/dev') router(); else location.hash = '#/dev';
  },
  'dev-restaurar-banco'(el) { ponerEstado(el.dataset.id, null, null); router(); },
  'dev-descargar'(el) {
    const { estado, ...b } = enDev(el.dataset.id);
    descargar(`${b.id}.json`, { ...b, preguntas: vivas(b).map(({ estado, ...q }) => q) });
  },
  'dev-guardar-examen'() {
    const id = location.hash.split('/')[2] && rutaId();
    const v = s => $(s).value.trim(), num = s => parseInt($(s).value, 10);
    const nombre = v('#de-nombre'), codigo = v('#de-codigo');
    const examen = { preguntas: num('#de-n'), minutos: num('#de-min'), aprobado: num('#de-apr') };
    if (!nombre) return errorForm('Escribe el nombre del examen.');
    if (!(examen.preguntas > 0 && examen.minutos > 0 && examen.aprobado > 0 && examen.aprobado <= 100))
      return errorForm('Preguntas y minutos deben ser mayores que 0, y el porcentaje, entre 1 y 100.');
    const datos = { nombre, codigo, proveedor: v('#de-prov'), examen, dominios: [...new Set(v('#de-dom').split('\n').map(x => x.trim()).filter(Boolean))] };
    let nuevo = id;
    if (!id) {
      const base = `${datos.proveedor} ${codigo || nombre}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'examen';
      nuevo = base;
      for (let i = 2; todosLosBancos().some(b => b.id === nuevo); i++) nuevo = `${base}-${i}`;
    }
    if (editarBanco({ id: nuevo, nombre }, x => Object.assign(x, datos))) location.hash = `#/dev/${enc(nuevo)}`;
  },

  // Preguntas
  'dev-alternar'(el, qid) {
    const id = rutaId();
    ponerEstado(id, qid, enDev(id).preguntas.find(q => q.id === qid).estado ? null : 'oculto'); router();
  },
  async 'dev-quitar'(el, qid) {
    const id = rutaId(), b = enDev(id), deBase = incluido(id, qid);
    if (!await preguntar(deBase ? '¿Quitar esta pregunta? Podrás restaurarla desde el modo desarrollador.'
      : '¿Quitar esta pregunta? Se borra de este navegador y no se puede deshacer.', { si: 'Quitar', peligro: true })) return;
    if (LS.get(K.imp, []).some(x => x.id === id) && !editarBanco(b, x => { x.preguntas = x.preguntas.filter(q => q.id !== qid); })) return;
    ponerEstado(id, qid, deBase ? 'quitado' : null);
    router();
  },
  'dev-restaurar'() {
    const id = rutaId(), e = edicion();
    for (const [k, v] of Object.entries(e.preguntas[id] || {})) if (v === 'quitado') delete e.preguntas[id][k];
    LS.set(K.edi, e); _cache = null; router();
  },
  'dev-op-mas'() {
    $('#dp-ops').insertAdjacentHTML('beforeend', filaOpcion('', false)); letrasOpciones();
    $('#dp-ops').lastElementChild.querySelector('.op-txt').focus();
  },
  'dev-op-quitar'(el) { el.closest('.op-fila').remove(); letrasOpciones(); },
  'dev-guardar'(el) {
    const [, , , qidEnc] = location.hash.split('/');
    const id = rutaId(), b = enDev(id);
    const ops = [...$app.querySelectorAll('.op-fila')].map(f => ({ t: f.querySelector('.op-txt').value.trim(), ok: f.querySelector('.op-ok').checked }));
    if (ops.some(o => o.ok && !o.t)) return errorForm('Marcaste como correcta una opción vacía.');
    const llenas = ops.filter(o => o.t);
    const pregunta = $('#dp-txt').value.trim();
    if (!pregunta) return errorForm('Escribe la pregunta.');
    if (llenas.length < 2) return errorForm('Escribe al menos 2 opciones.');
    if (new Set(llenas.map(o => o.t)).size < llenas.length) return errorForm('Hay opciones repetidas.');
    const correctas = llenas.flatMap((o, i) => o.ok ? [i] : []);
    if (!correctas.length) return errorForm('Marca la opción correcta.');
    const qid = qidEnc ? decodeURIComponent(qidEnc) : `dev-${Date.now().toString(36)}`;
    const q = { id: qid, dominio: $('#dp-dom').value.trim() || 'General', dificultad: $('#dp-dif').value, pregunta, opciones: llenas.map(o => o.t), correctas, explicacion: $('#dp-exp').value.trim() };
    if (!editarBanco(b, x => {
      const i = x.preguntas.findIndex(p => p.id === qid);
      if (i >= 0) x.preguntas[i] = q; else x.preguntas.push(q);
    })) return;
    DEV.dominio = q.dominio;
    if (UI.bancoId === id) { delete UI.sel[qid]; delete UI.rev[qid]; }
    if (el.dataset.otra) {
      router(); window.scrollTo(0, 0);
      mensaje('Pregunta guardada.', 'ok');
      return $('#dp-txt').focus({ preventScroll: true });
    }
    DEV.irA = qid;
    location.hash = DEV.volver;
  },
};

/* ---------- Eventos ---------- */

const acciones = {
  ...accionesDev,

  // Banco
  opt(el, qid) {
    const b = getBanco(UI.bancoId);
    const q = b.preguntas.find(x => x.id === qid);
    const i = +el.dataset.i;
    let s = UI.sel[qid] || [];
    if (q.correctas.length > 1) s = s.includes(i) ? s.filter(x => x !== i) : [...s, i];
    else s = [i];
    UI.sel[qid] = s;
    redibujarCard(qid);
  },
  revelar(el, qid) {
    const q = getBanco(UI.bancoId).preguntas.find(x => x.id === qid);
    const s = UI.sel[qid] || [];
    if (s.length) guardarResultado(UI.bancoId, qid, igual(s, q.correctas));
    UI.rev[qid] = true;
    redibujarCard(qid);
    $app.querySelector(`.card[data-q="${CSS.escape(qid)}"] .feedback`)?.focus({ preventScroll: true });
  },
  reintentar(el, qid) { delete UI.rev[qid]; delete UI.sel[qid]; redibujarCard(qid); },
  marcar(el, qid) { toggleMarca(UI.bancoId, qid); redibujarCard(qid); },
  'limpiar-q'(el, qid) { limpiarPregunta(UI.bancoId, qid); delete UI.rev[qid]; delete UI.sel[qid]; redibujarCard(qid); },
  pag(el) {
    UI.pagina = +el.dataset.p;
    dibujarBanco(getBanco(UI.bancoId));
    $('#resultados').scrollIntoView({ block: 'start' }); $('#resultados').focus({ preventScroll: true });
  },
  estado(el) { UI.f.estado = el.dataset.v; UI.pagina = 1; guardarFiltros(); dibujarBanco(getBanco(UI.bancoId)); },
  menu() { UI.menu = !UI.menu; dibujarBanco(getBanco(UI.bancoId)); },
  // Salta a una pregunta; si los filtros la esconden, los quita.
  ir(el) {
    const b = getBanco(UI.bancoId), id = el.dataset.id;
    let l = filtrar(b, UI.f), i = l.findIndex(q => q.id === id);
    if (i < 0) {
      UI.f = { ...FILTROS_DEF, orden: UI.f.orden, porPagina: UI.f.porPagina };
      guardarFiltros();
      l = filtrar(b, UI.f); i = l.findIndex(q => q.id === id);
    }
    UI.pagina = Math.floor(i / (+UI.f.porPagina || l.length)) + 1;
    UI.menu = false;
    dibujarBanco(b);
    const card = $app.querySelector(`.card[data-q="${CSS.escape(id)}"]`);
    card.scrollIntoView({ block: 'start' }); card.focus({ preventScroll: true });
  },
  barajar() { UI.orden = null; UI.pagina = 1; dibujarBanco(getBanco(UI.bancoId)); },
  'limpiar-filtros'() { UI.f = { ...FILTROS_DEF, orden: UI.f.orden, porPagina: UI.f.porPagina }; UI.pagina = 1; guardarFiltros(); dibujarBanco(getBanco(UI.bancoId)); },
  async 'limpiar-todo'() {
    const b = getBanco(UI.bancoId);
    if (!await preguntar(`¿Borrar tus respuestas y marcas de ${b.codigo || b.nombre}? Los simulacros anteriores se mantienen.`, { si: 'Borrar progreso', peligro: true })) return;
    const p = LS.get(K.prog, {}); delete p[b.id]; LS.set(K.prog, p);
    UI.sel = {}; UI.rev = {};
    dibujarBanco(b);
  },
  practicar(el) {
    const id = el.dataset.id;
    const fs = LS.get(K.filtros, {});
    fs[id] = { ...FILTROS_DEF, ...(fs[id] || {}), estado: el.dataset.estado, dominio: el.dataset.dom || 'todos' };
    LS.set(K.filtros, fs);
    UI.bancoId = null;
    location.hash = `#/banco/${enc(id)}`;
  },

  // Examen
  'ex-empezar'() {
    const b = getBanco(rutaId());
    const n = Math.max(1, parseInt($('#ex-n').value, 10) || 1);
    const minutos = Math.max(0, parseInt($('#ex-min').value, 10) || 0);
    const fuente = $('#ex-fuente').value;
    const doms = [...document.querySelectorAll('.ex-dom:checked')].map(x => x.value);
    const p = progreso(b.id);
    const pool = b.preguntas.filter(q => doms.includes(q.dominio)).filter(q => {
      const r = p[q.id] || {};
      return fuente === 'pendientes' ? !r.estado : fuente === 'falladas' ? r.estado === 'incorrecta' : fuente === 'marcadas' ? r.marcada : true;
    });
    if (!pool.length) return avisar('No hay preguntas con esos criterios. Elige más dominios o toma preguntas de todo el banco.');
    LS.set(K.exam, { bancoId: b.id, ids: barajar(pool).slice(0, n).map(q => q.id), resp: {}, marcadas: [], actual: 0, inicio: Date.now(), minutos });
    router();
    window.scrollTo(0, 0);
  },
  'ex-atajo'(el) {
    const n = +el.dataset.n;
    $('#ex-n').value = n; $('#ex-min').value = minutosPara(getBanco(rutaId()), n);
    marcarAtajo();
  },
  'ex-opt'(el) {
    const ex = LS.get(K.exam, null); const b = getBanco(ex.bancoId);
    const qid = ex.ids[ex.actual]; const q = b.preguntas.find(x => x.id === qid);
    const i = +el.dataset.i; const s = ex.resp[qid] || [];
    ex.resp[qid] = q.correctas.length > 1 ? (s.includes(i) ? s.filter(x => x !== i) : [...s, i]) : (s[0] === i ? [] : [i]);
    LS.set(K.exam, ex); dibujarExamen(b, ex);
  },
  'ex-nav'(el) { moverExamen(ex => ex.actual + +el.dataset.d); },
  'ex-ir'(el) { moverExamen(() => +el.dataset.i); },
  'ex-marcar'() {
    const ex = LS.get(K.exam, null); const qid = ex.ids[ex.actual];
    ex.marcadas = ex.marcadas.includes(qid) ? ex.marcadas.filter(x => x !== qid) : [...ex.marcadas, qid];
    LS.set(K.exam, ex); dibujarExamen(getBanco(ex.bancoId), ex);
  },
  async 'ex-terminar'() {
    const ex = LS.get(K.exam, null);
    const faltan = ex.ids.filter(id => !(ex.resp[id] || []).length).length;
    const marc = ex.marcadas.length;
    const avisos = [faltan && `${faltan} sin responder`, marc && `${plural(marc, 'marcada', 'marcadas')} para revisar`].filter(Boolean).join(' y ');
    if (!await preguntar(avisos ? `Tienes ${avisos}. ¿Terminar de todas formas?` : '¿Terminar y ver tu resultado?', { si: 'Terminar', no: 'Seguir' })) return;
    terminarExamen(false);
  },
  async 'ex-abandonar'() {
    if (!await preguntar('¿Abandonar el simulacro? Se pierden las respuestas de este intento.', { si: 'Abandonar', no: 'Seguir', peligro: true })) return;
    LS.del(K.exam); router();
  },

  // Resultado
  'res-filtro'(el) { UI.resSoloMal = el.checked; const [, , id, ts] = location.hash.slice(1).split('/'); renderResultado(decodeURIComponent(id), ts); },

  'res-ir'(el) {
    const ir = () => document.getElementById(`rev-${el.dataset.n}`);
    if (!ir()) { UI.resSoloMal = false; const [, , id, ts] = location.hash.slice(1).split('/'); renderResultado(decodeURIComponent(id), ts); }
    ir()?.scrollIntoView({ block: 'start' }); ir()?.focus({ preventScroll: true });
  },

  // Importar
  importar() { importarTexto($('#imp-txt').value); },
  plantilla() { descargar('plantilla-banco.json', PLANTILLA); },
  'exportar-banco'(el) { const b = LS.get(K.imp, []).find(x => x.id === el.dataset.id); if (b) descargar(`${b.id}.json`, b); },
  async 'eliminar-banco'(el) {
    const id = el.dataset.id;
    if (!await preguntar('¿Eliminar lo importado o editado en este banco? Tu progreso se conserva por si lo vuelves a importar.', { si: 'Eliminar', peligro: true })) return;
    LS.set(K.imp, LS.get(K.imp, []).filter(x => x.id !== id)); _cache = null; renderImportar();
  },
  respaldo() {
    descargar(`cloud-quiz-respaldo-${new Date().toISOString().slice(0, 10)}.json`, {
      app: 'certprep', version: 1, fecha: new Date().toISOString(),
      progreso: LS.get(K.prog, {}), historial: LS.get(K.hist, []), bancos: LS.get(K.imp, []), filtros: LS.get(K.filtros, {}), edicion: edicion(),
    });
  },
  async 'copiar-prompt'(el) {
    try { await navigator.clipboard.writeText(PROMPT); el.textContent = '¡Copiado!'; }
    catch { el.textContent = 'No se pudo copiar: selecciónalo a mano'; }
    setTimeout(() => (el.textContent = 'Copiar prompt'), 2000);
  },
};

function marcarAtajo() {
  document.querySelectorAll('[data-action="ex-atajo"]').forEach(x => {
    const si = x.dataset.n === $('#ex-n').value;
    x.classList.toggle('activo', si); x.setAttribute('aria-pressed', si);
  });
}

function moverExamen(fn) {
  const ex = LS.get(K.exam, null);
  ex.actual = Math.min(ex.ids.length - 1, Math.max(0, fn(ex)));
  LS.set(K.exam, ex); dibujarExamen(getBanco(ex.bancoId), ex);
  window.scrollTo(0, 0);
}

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const card = el.closest('[data-q]');
  acciones[el.dataset.action]?.(el, card?.dataset.q, e);
});

let busq = null;
$app.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'ex-n') marcarAtajo();
  if (el.dataset.f === 'dev-busca') { DEV.busca = el.value; filtrarFilas(); }
  if (el.dataset.f !== 'busqueda') return;
  clearTimeout(busq);
  busq = setTimeout(() => {
    UI.f.busqueda = el.value; UI.pagina = 1;
    if (el.isConnected) dibujarBanco(getBanco(UI.bancoId));
  }, 250);
});

$app.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('select[data-f]')) {
    const k = el.dataset.f;
    UI.f[k] = k === 'porPagina' ? +el.value : el.value;
    if (k === 'orden') UI.orden = null;
    UI.pagina = 1;
    guardarFiltros();
    dibujarBanco(getBanco(UI.bancoId));
  } else if (el.id === 'imp-file' && el.files[0]) {
    el.files[0].text().then(t => { el.value = ''; importarTexto(t); });
  } else if (el.id === 'rest-file' && el.files[0]) {
    el.files[0].text().then(async t => {
      el.value = '';
      let d; try { d = JSON.parse(t); } catch { return avisar('El archivo no es un JSON válido.'); }
      if (d.app !== 'certprep') return avisar('Ese archivo no es un respaldo de Cloud Quiz.');
      if (!await preguntar('El respaldo reemplaza tu progreso, tus simulacros y tus bancos importados actuales. ¿Restaurarlo?', { si: 'Restaurar', peligro: true })) return;
      LS.set(K.prog, d.progreso || {}); LS.set(K.hist, d.historial || []); LS.set(K.imp, d.bancos || []); LS.set(K.filtros, d.filtros || {}); LS.set(K.edi, d.edicion || {});
      _cache = null; UI.bancoId = null;
      location.hash = '#/';
    });
  }
});

// Atajos de teclado en el simulacro
document.addEventListener('keydown', e => {
  if (!location.hash.startsWith('#/examen/') || !LS.get(K.exam, null) || $('#dialogo').open) return;
  if (e.target.matches?.('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toUpperCase();
  let i = -1;
  if (/^[1-9]$/.test(k)) i = +k - 1;
  else if (/^[A-L]$/.test(k)) i = LETRAS.indexOf(k);
  if (i >= 0) { $app.querySelector(`[data-action="ex-opt"][data-i="${i}"]`)?.click(); e.preventDefault(); }
  if (e.key === 'ArrowRight') $app.querySelector('[data-action="ex-nav"][data-d="1"]')?.click();
  if (e.key === 'ArrowLeft') $app.querySelector('[data-action="ex-nav"][data-d="-1"]')?.click();
});

/* ---------- Tema ---------- */

function aplicarTema(t) { document.documentElement.dataset.tema = t; }
aplicarTema(LS.get(K.tema, matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'));
$('#tema').addEventListener('click', () => {
  const t = document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
  aplicarTema(t); LS.set(K.tema, t);
});

window.addEventListener('hashchange', e => {
  DEV.anterior = new URL(e.oldURL).hash;
  router();
  window.scrollTo(0, 0);
  if (DEV.irA) { $app.querySelector(`[data-q="${CSS.escape(DEV.irA)}"]`)?.scrollIntoView({ block: 'center' }); DEV.irA = null; }
});
router();
