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
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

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

let _cache = null;
function bancos() {
  if (_cache) return _cache;
  const m = new Map();
  for (const b of (window.BANCOS || [])) m.set(String(b.id), { ...b, origen: 'incluido' });
  for (const b of LS.get(K.imp, [])) {
    const prev = m.get(String(b.id));
    if (prev) {
      const qs = new Map(prev.preguntas.map(q => [String(q.id), q]));
      b.preguntas.forEach(q => qs.set(String(q.id), q));
      m.set(String(b.id), { ...prev, ...b, preguntas: [...qs.values()], origen: 'combinado' });
    } else m.set(String(b.id), { ...b, origen: 'importado' });
  }
  return (_cache = [...m.values()].map(normalizar));
}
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
  const [, vista = '', id, extra] = location.hash.slice(1).split('/');
  const vistas = { '': renderInicio, banco: renderBanco, examen: renderExamen, resultado: renderResultado, stats: renderStats, importar: renderImportar };
  (vistas[vista] || renderInicio)(id ? decodeURIComponent(id) : undefined, extra);
  document.querySelectorAll('.topbar nav a').forEach(a => {
    const h = a.getAttribute('href');
    a.classList.toggle('activo', h === '#/importar' ? vista === 'importar' : vista !== 'importar');
  });
}

function noEncontrado() {
  $app.innerHTML = `<section class="panel vacio"><h2>No encontré esa página</h2><p><a href="#/">Volver a mis certificaciones</a></p></section>`;
}

/* ---------- Inicio ---------- */

function renderInicio() {
  const hist = LS.get(K.hist, []);
  const ex = LS.get(K.exam, null);
  const exB = ex && getBanco(ex.bancoId);
  $app.innerHTML = `
    <section class="hero">
      <h1>Mis certificaciones</h1>
      <p>Practica pregunta por pregunta o simula el examen real. Tu progreso se guarda en este navegador.</p>
    </section>
    ${exB ? `<div class="aviso">Tienes un simulacro sin terminar de <strong>${esc(exB.nombre)}</strong>. <a href="#/examen/${enc(exB.id)}">Continuar →</a></div>` : ''}
    <div class="grid">
      ${bancos().map(b => {
        const s = stats(b);
        const ult = hist.filter(h => h.bancoId === b.id).pop();
        return `<a class="cert-card" href="#/banco/${enc(b.id)}">
          <div class="cert-top"><span class="prov prov-${slug(b.proveedor)}">${esc(b.proveedor || '—')}</span><span class="codigo">${esc(b.codigo)}</span></div>
          <h3>${esc(b.nombre)}</h3>
          <div class="barra"><span style="width:${s.total ? (s.rev / s.total) * 100 : 0}%"></span></div>
          <div class="cert-meta"><span>${s.rev}/${s.total} revisadas</span><span>${s.rev ? s.pct + '% acierto' : ''}</span></div>
          ${ult ? `<div class="cert-meta"><span>Último simulacro</span><span class="${ult.aprobado ? 'c-ok' : 'c-bad'}">${ult.pct}%</span></div>` : ''}
        </a>`;
      }).join('')}
      <a class="cert-card nuevo" href="#/importar"><span class="plus">+</span><h3>Agregar certificación</h3><p class="sub">Importa un banco en JSON</p></a>
    </div>`;
}

/* ---------- Cabecera de un banco ---------- */

function subTexto(b) {
  const s = stats(b);
  return `${s.total} preguntas · ${s.rev} revisadas · ${s.ok} correctas${s.rev ? ` · ${s.pct}% de acierto` : ''}${s.marc ? ` · ${s.marc} marcadas` : ''}`;
}
function cabecera(b, tab) {
  return `
    <nav class="migas"><a href="#/">Certificaciones</a> › ${esc(b.proveedor)} · ${esc(b.codigo)}</nav>
    <div class="cab"><h1>${esc(b.nombre)}</h1><p class="sub" id="cab-sub">${subTexto(b)}</p></div>
    <div class="tabs">
      ${[['banco', 'Banco de preguntas'], ['examen', 'Simulacro de examen'], ['stats', 'Estadísticas']]
        .map(([k, l]) => `<a href="#/${k}/${enc(b.id)}" class="${tab === k ? 'activo' : ''}">${l}</a>`).join('')}
    </div>`;
}

/* ---------- Banco de preguntas ---------- */

const FILTROS_DEF = { dominio: 'todos', dificultad: 'todas', estado: 'todas', orden: 'secuencial', porPagina: 10, busqueda: '' };
let UI = { bancoId: null, f: null, pagina: 1, orden: null, sel: {}, rev: {} };

function renderBanco(id) {
  const b = getBanco(id);
  if (!b) return noEncontrado();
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
    const tasa = q => { const r = p[q.id]; return r?.intentos ? r.aciertos / r.intentos : 2; };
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
  return `<div class="pag">
    <button class="btn sec" data-action="pag" data-p="${p - 1}" ${p <= 1 ? 'disabled' : ''}>Anterior</button>
    ${nums.map(x => x === '…' ? '<span class="dots">…</span>' : `<button class="pg ${x === p ? 'activo' : ''}" data-action="pag" data-p="${x}">${x}</button>`).join('')}
    <button class="btn sec" data-action="pag" data-p="${p + 1}" ${p >= n ? 'disabled' : ''}>Siguiente</button>
  </div>`;
}

function dibujarBanco(b) {
  const f = UI.f;
  const lista = filtrar(b, f);
  const pp = +f.porPagina || lista.length || 1;
  const paginas = Math.max(1, Math.ceil(lista.length / pp));
  UI.pagina = Math.min(Math.max(1, UI.pagina), paginas);
  const ini = (UI.pagina - 1) * pp;
  const vis = lista.slice(ini, ini + pp);
  const num = new Map(b.preguntas.map((q, i) => [q.id, i + 1]));
  const sel = (name, opts) => `<select data-f="${name}">${opts.map(([v, l]) =>
    `<option value="${esc(v)}"${String(f[name]) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

  $app.innerHTML = cabecera(b, 'banco') + `
    <section class="panel filtros">
      <label>Dominio ${sel('dominio', [['todos', 'Todos'], ...b.dominios.map(d => [d, d])])}</label>
      <label>Dificultad ${sel('dificultad', [['todas', 'Todas'], ...Object.entries(DIF)])}</label>
      <label>Estado ${sel('estado', [['todas', 'Todas'], ['pendientes', 'Sin responder'], ['correctas', 'Correctas'], ['incorrectas', 'Incorrectas'], ['marcadas', 'Marcadas ★']])}</label>
      <label>Orden ${sel('orden', [['secuencial', 'Secuencial'], ['aleatorio', 'Aleatorio'], ['debiles', 'Más falladas primero']])}</label>
      <label>Por página ${sel('porPagina', [[5, 5], [10, 10], [20, 20], [50, 50], [0, 'Todas']])}</label>
      <label class="buscar">Buscar <input type="search" data-f="busqueda" value="${esc(f.busqueda)}" placeholder="Palabra clave…"></label>
      <div class="filtros-acc">
        <span class="sub">Puedes limpiar una pregunta o todo tu progreso para repasar desde cero.</span>
        <span class="grow"></span>
        ${f.orden === 'aleatorio' ? '<button class="btn sec" data-action="barajar">↻ Barajar</button>' : ''}
        <button class="btn sec" data-action="limpiar-filtros">Quitar filtros</button>
        <button class="btn sec peligro" data-action="limpiar-todo">Borrar progreso</button>
      </div>
    </section>
    <p class="resumen">${lista.length ? `${ini + 1}–${ini + vis.length} de ${lista.length} preguntas` : 'Ninguna pregunta coincide con los filtros.'}</p>
    ${paginacion(UI.pagina, paginas)}
    <div class="lista">${vis.map(q => tarjeta(b, q, num.get(q.id))).join('')}</div>
    ${vis.length > 2 ? paginacion(UI.pagina, paginas) : ''}`;
}

function opcionesHtml(q, sel, rev, action) {
  return q.opciones.map((o, i) => {
    let c = 'opt';
    if (sel.includes(i)) c += ' sel';
    if (rev) { if (q.correctas.includes(i)) c += ' ok'; else if (sel.includes(i)) c += ' bad'; }
    return `<button class="${c}" data-action="${action}" data-i="${i}" ${rev ? 'disabled' : ''}>
      <span class="letra">${LETRAS[i]}</span><span class="otxt">${txt(o)}</span>
      ${rev && q.correctas.includes(i) ? '<span class="marca">✓</span>' : rev && sel.includes(i) ? '<span class="marca">✗</span>' : ''}
    </button>`;
  }).join('');
}

function feedbackHtml(q, sel) {
  const ok = sel.length && igual(sel, q.correctas);
  const cls = !sel.length ? 'f-neutro' : ok ? 'f-ok' : 'f-bad';
  const titulo = !sel.length ? 'Respuesta' : ok ? '¡Correcto!' : 'Incorrecto';
  return `<div class="feedback ${cls}">
    <strong>${titulo}</strong> — respuesta correcta: ${q.correctas.map(i => LETRAS[i]).join(', ')}.
    ${q.explicacion ? `<p>${txt(q.explicacion)}</p>` : ''}
  </div>`;
}

function tarjeta(b, q, num) {
  const r = progreso(b.id)[q.id] || {};
  const sel = UI.sel[q.id] || [];
  const rev = !!UI.rev[q.id];
  const multi = q.correctas.length > 1;
  const badge = r.estado
    ? `<span class="tag ${r.estado === 'correcta' ? 't-ok' : 't-bad'}">${r.estado === 'correcta' ? '✓ Correcta' : '✗ Incorrecta'}${r.intentos > 1 ? ` · ${r.aciertos || 0}/${r.intentos}` : ''}</span>`
    : '';
  return `<article class="card" data-q="${esc(q.id)}">
    <header class="card-head">
      <span class="num">Pregunta #${num}</span>
      <button class="estrella ${r.marcada ? 'on' : ''}" data-action="marcar" title="Marcar para repasar">${r.marcada ? '★' : '☆'}</button>
    </header>
    <div class="tags"><span class="tag t-dom">${esc(q.dominio)}</span><span class="tag t-${q.dificultad}">${DIF[q.dificultad]}</span>${multi ? '<span class="tag t-multi">Múltiple</span>' : ''}${badge}</div>
    <p class="enunciado">${txt(q.pregunta)}</p>
    ${multi ? `<p class="hint">Selecciona ${q.correctas.length} respuestas.</p>` : ''}
    <div class="opts">${opcionesHtml(q, sel, rev, 'opt')}</div>
    ${rev ? feedbackHtml(q, sel) : ''}
    <div class="card-acc">
      ${rev ? '<button class="btn sec" data-action="reintentar">Intentar de nuevo</button>'
            : `<button class="btn" data-action="revelar">${sel.length ? 'Comprobar' : 'Revelar respuesta'}</button>`}
      ${r.estado || r.marcada ? '<button class="btn link" data-action="limpiar-q">Limpiar esta pregunta</button>' : ''}
    </div>
  </article>`;
}

function redibujarCard(qid) {
  const b = getBanco(UI.bancoId);
  const i = b.preguntas.findIndex(x => x.id === qid);
  const el = $app.querySelector(`.card[data-q="${CSS.escape(qid)}"]`);
  if (el && i >= 0) el.outerHTML = tarjeta(b, b.preguntas[i], i + 1);
  const sub = $('#cab-sub');
  if (sub) sub.textContent = subTexto(b);
}

function guardarFiltros() {
  const fs = LS.get(K.filtros, {});
  const { busqueda, ...resto } = UI.f;
  fs[UI.bancoId] = resto;
  LS.set(K.filtros, fs);
}

/* ---------- Simulacro de examen ---------- */

function renderExamen(id) {
  const b = getBanco(id);
  if (!b) return noEncontrado();
  const ex = LS.get(K.exam, null);
  if (ex && ex.bancoId === id) {
    ex.ids = ex.ids.filter(qid => b.preguntas.some(q => q.id === qid));
    if (ex.ids.length) return dibujarExamen(b, ex);
    LS.del(K.exam);
  }
  const otro = ex && ex.bancoId !== id ? getBanco(ex.bancoId) : null;
  const hist = LS.get(K.hist, []).filter(h => h.bancoId === id).reverse();
  const n = Math.min(b.examen.preguntas, b.preguntas.length);
  const min = Math.max(1, Math.round((b.examen.minutos * n) / b.examen.preguntas));

  $app.innerHTML = cabecera(b, 'examen') + `
    ${otro ? `<div class="aviso">Tienes un simulacro sin terminar de <a href="#/examen/${enc(ex.bancoId)}">${esc(otro.nombre)}</a>. Si empiezas uno nuevo, ese se descarta.</div>` : ''}
    <section class="panel">
      <h2>Configura tu simulacro</h2>
      <p class="sub">Examen real ${esc(b.codigo)}: ${b.examen.preguntas} preguntas · ${b.examen.minutos} min · aprobado con ${b.examen.aprobado}%.
      Las respuestas se corrigen al final, como en el examen.</p>
      <div class="form-grid">
        <label>Número de preguntas <input type="number" id="ex-n" min="1" max="${b.preguntas.length}" value="${n}"></label>
        <label>Minutos (0 = sin límite) <input type="number" id="ex-min" min="0" value="${min}"></label>
        <label>Tomar preguntas de
          <select id="ex-fuente">
            <option value="todas">Todo el banco</option>
            <option value="pendientes">Solo sin responder</option>
            <option value="falladas">Solo falladas</option>
            <option value="marcadas">Solo marcadas</option>
          </select>
        </label>
      </div>
      <fieldset class="doms"><legend>Dominios</legend>
        ${b.dominios.map(d => `<label class="chk"><input type="checkbox" class="ex-dom" value="${esc(d)}" checked> ${esc(d)} <small>(${b.preguntas.filter(q => q.dominio === d).length})</small></label>`).join('')}
      </fieldset>
      <button class="btn grande" data-action="ex-empezar">Empezar simulacro</button>
    </section>
    ${hist.length ? `<section class="panel"><h2>Historial</h2>${tablaHist(hist)}</section>` : ''}`;
}

function tablaHist(hist) {
  return `<table class="tabla"><thead><tr><th>Fecha</th><th>Preguntas</th><th>Resultado</th><th>Tiempo</th><th></th></tr></thead><tbody>
    ${hist.map(h => `<tr>
      <td>${new Date(h.ts).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}</td>
      <td>${h.total}</td>
      <td><span class="${h.aprobado ? 'c-ok' : 'c-bad'}"><strong>${h.pct}%</strong> ${h.aprobado ? 'Aprobado' : 'No aprobado'}</span></td>
      <td>${fmtTiempo(h.seg)}</td>
      <td><a href="#/resultado/${enc(h.bancoId)}/${h.ts}">Ver revisión</a></td>
    </tr>`).join('')}
  </tbody></table>`;
}

function dibujarExamen(b, ex) {
  const qid = ex.ids[ex.actual];
  const q = b.preguntas.find(x => x.id === qid);
  const sel = ex.resp[qid] || [];
  const multi = q.correctas.length > 1;
  const respondidas = ex.ids.filter(id => (ex.resp[id] || []).length).length;
  const marcada = ex.marcadas.includes(qid);

  $app.innerHTML = `
    <div class="ex-barra">
      <div><strong>${esc(b.codigo || b.nombre)}</strong> · Pregunta ${ex.actual + 1} de ${ex.ids.length} · ${respondidas} respondidas</div>
      <div class="ex-der">
        ${ex.minutos ? '<span id="timer" class="timer">--:--</span>' : ''}
        <button class="btn" data-action="ex-terminar">Terminar y calificar</button>
      </div>
    </div>
    <div class="progreso-ex"><span style="width:${(respondidas / ex.ids.length) * 100}%"></span></div>
    <article class="card examen">
      <header class="card-head">
        <span class="num">Pregunta ${ex.actual + 1}</span>
        <button class="btn sec chico ${marcada ? 'on' : ''}" data-action="ex-marcar">${marcada ? '⚑ Marcada para revisar' : '⚐ Marcar para revisar'}</button>
      </header>
      <div class="tags"><span class="tag t-dom">${esc(q.dominio)}</span>${multi ? '<span class="tag t-multi">Múltiple</span>' : ''}</div>
      <p class="enunciado">${txt(q.pregunta)}</p>
      ${multi ? `<p class="hint">Selecciona ${q.correctas.length} respuestas.</p>` : ''}
      <div class="opts">${opcionesHtml(q, sel, false, 'ex-opt')}</div>
      <div class="card-acc entre">
        <button class="btn sec" data-action="ex-nav" data-d="-1" ${ex.actual === 0 ? 'disabled' : ''}>← Anterior</button>
        <span class="atajos">Teclado: 1–${q.opciones.length} o A–${LETRAS[q.opciones.length - 1]} para responder · ← → para moverte</span>
        <button class="btn" data-action="ex-nav" data-d="1" ${ex.actual === ex.ids.length - 1 ? 'disabled' : ''}>Siguiente →</button>
      </div>
    </article>
    <section class="panel">
      <h3>Mapa del examen</h3>
      <div class="mapa">${ex.ids.map((id, i) => `<button class="celda ${i === ex.actual ? 'actual' : ''} ${(ex.resp[id] || []).length ? 'resp' : ''} ${ex.marcadas.includes(id) ? 'marc' : ''}" data-action="ex-ir" data-i="${i}">${i + 1}</button>`).join('')}</div>
      <p class="leyenda"><span class="celda resp"></span> respondida <span class="celda marc"></span> marcada <span class="celda actual"></span> actual</p>
      <button class="btn link peligro" data-action="ex-abandonar">Abandonar simulacro sin guardar</button>
    </section>`;
  if (ex.minutos) iniciarTimer(ex);
}

function iniciarTimer(ex) {
  const fin = ex.inicio + ex.minutos * 60000;
  const tick = () => {
    const r = (fin - Date.now()) / 1000;
    const el = document.getElementById('timer');
    if (el) { el.textContent = '⏱ ' + fmtTiempo(r); el.classList.toggle('poco', r < 300); }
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
      <div class="barra"><span class="${p >= 70 ? '' : p >= 50 ? 'media' : 'baja'}" style="width:${p}%"></span></div>
      <span class="val">${r.total ? p + '%' : '—'} <small>(${r.ok}/${r.total})</small></span>
      ${r.extra || ''}
    </div>`;
  }).join('')}</div>`;
}

function renderResultado(id, ts) {
  const b = getBanco(id);
  const h = LS.get(K.hist, []).find(x => x.bancoId === id && String(x.ts) === ts);
  if (!b || !h) return noEncontrado();
  const soloMal = !!UI.resSoloMal;
  const items = h.detalle.map((x, i) => ({ ...x, n: i + 1, q: b.preguntas.find(q => q.id === x.id) }))
    .filter(x => x.q && (!soloMal || !x.bien));

  $app.innerHTML = cabecera(b, 'examen') + `
    <section class="panel resultado ${h.aprobado ? 'r-ok' : 'r-bad'}">
      <div class="score">
        <div class="pct">${h.pct}%</div>
        <div>
          <h2>${h.aprobado ? '¡Aprobado! 🎉' : 'No aprobado — ¡a seguir practicando!'}</h2>
          <p>${h.ok} de ${h.total} correctas · mínimo ${b.examen.aprobado}% · tiempo ${fmtTiempo(h.seg)}${h.auto ? ' · se acabó el tiempo' : ''}</p>
          <p class="sub">${new Date(h.ts).toLocaleString('es')}</p>
        </div>
      </div>
      <h3>Por dominio</h3>
      ${barras(Object.entries(h.porDom).map(([d, v]) => ({ d, ok: v.ok, total: v.total })))}
      <div class="card-acc"><a class="btn" href="#/examen/${enc(id)}">Nuevo simulacro</a><a class="btn sec" href="#/stats/${enc(id)}">Ver estadísticas</a></div>
    </section>
    <div class="res-filtro">
      <h2>Revisión</h2>
      <label class="chk"><input type="checkbox" data-action="res-filtro" ${soloMal ? 'checked' : ''}> Solo incorrectas y sin responder</label>
    </div>
    <div class="lista">${items.length ? items.map(x => `
      <article class="card">
        <header class="card-head"><span class="num">Pregunta ${x.n}</span>
          <span class="tag ${x.bien ? 't-ok' : 't-bad'}">${x.bien ? '✓ Correcta' : x.r.length ? '✗ Incorrecta' : '— Sin responder'}</span></header>
        <div class="tags"><span class="tag t-dom">${esc(x.q.dominio)}</span><span class="tag t-${x.q.dificultad}">${DIF[x.q.dificultad]}</span></div>
        <p class="enunciado">${txt(x.q.pregunta)}</p>
        <div class="opts">${opcionesHtml(x.q, x.r, true, '')}</div>
        ${feedbackHtml(x.q, x.r)}
      </article>`).join('') : '<p class="sub">¡Nada que revisar aquí!</p>'}</div>`;
}

/* ---------- Estadísticas ---------- */

function renderStats(id) {
  const b = getBanco(id);
  if (!b) return noEncontrado();
  const hist = LS.get(K.hist, []).filter(h => h.bancoId === id);
  const s = stats(b);
  const btnPract = (estado, dom, label) =>
    `<button class="btn link" data-action="practicar" data-id="${esc(id)}" data-estado="${estado}" data-dom="${esc(dom || 'todos')}">${label}</button>`;
  const filas = (grupos, campo, etiqueta) => grupos.map(g => {
    const st = stats(b, q => q[campo] === g);
    return { d: etiqueta(g), ok: st.ok, total: st.rev, cobertura: st.total ? Math.round((st.rev / st.total) * 100) : 0, st, g };
  });
  const dom = filas(b.dominios, 'dominio', x => x);
  const dif = filas(Object.keys(DIF), 'dificultad', x => DIF[x]).filter(r => r.st.total);

  $app.innerHTML = cabecera(b, 'stats') + `
    <div class="kpis">
      <div class="kpi"><span class="kv">${s.rev}<small>/${s.total}</small></span><span class="kl">Revisadas</span></div>
      <div class="kpi"><span class="kv">${s.rev ? s.pct + '%' : '—'}</span><span class="kl">Acierto en práctica</span></div>
      <div class="kpi"><span class="kv">${s.rev - s.ok}</span><span class="kl">Falladas (último intento)</span></div>
      <div class="kpi"><span class="kv">${hist.length ? Math.max(...hist.map(h => h.pct)) + '%' : '—'}</span><span class="kl">Mejor simulacro</span></div>
    </div>
    <section class="panel">
      <h2>Acierto por dominio</h2>
      <p class="sub">Porcentaje de acierto sobre las preguntas que ya respondiste en cada dominio.</p>
      ${barras(dom.map(r => ({ ...r, extra: `<span class="cob">${r.cobertura}% visto</span>${r.st.rev - r.st.ok ? btnPract('incorrectas', r.g, 'Repasar falladas') : ''}` })))}
    </section>
    <section class="panel">
      <h2>Por dificultad</h2>
      ${barras(dif.map(r => ({ ...r, extra: `<span class="cob">${r.cobertura}% visto</span>` })))}
    </section>
    <section class="panel">
      <h2>Repaso rápido</h2>
      <div class="card-acc">
        ${btnPract('incorrectas', '', `Practicar las ${s.rev - s.ok} falladas`)}
        ${btnPract('pendientes', '', `Ver las ${s.total - s.rev} sin responder`)}
        ${btnPract('marcadas', '', `Repasar las ${s.marc} marcadas`)}
      </div>
    </section>
    ${hist.length ? `<section class="panel"><h2>Evolución de simulacros</h2>
      <div class="evol">${hist.slice(-20).map(h => `<a href="#/resultado/${enc(id)}/${h.ts}" class="col ${h.aprobado ? 'ok' : 'bad'}" title="${h.pct}% — ${new Date(h.ts).toLocaleDateString('es')}"><span style="height:${Math.max(4, h.pct)}%"></span><small>${h.pct}</small></a>`).join('')}
        <div class="linea" style="bottom:${b.examen.aprobado}%"><span>${b.examen.aprobado}%</span></div></div>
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
  if (!Array.isArray(b.preguntas) || !b.preguntas.length) e.push('"preguntas" debe ser una lista con al menos una pregunta.');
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
    <nav class="migas"><a href="#/">Certificaciones</a> › Importar y respaldo</nav>
    <div class="cab"><h1>Agregar certificaciones</h1></div>
    <section class="panel">
      <h2>Importar banco de preguntas (JSON)</h2>
      <p class="sub">Sube un archivo <code>.json</code> o pega el contenido. Si el <code>id</code> coincide con un banco que ya existe, las preguntas se <strong>agregan</strong> a ese banco (las que tengan el mismo <code>id</code> de pregunta se reemplazan). También puedes pegar una lista de bancos.</p>
      <input type="file" id="imp-file" accept=".json,application/json">
      <textarea id="imp-txt" rows="9" spellcheck="false" placeholder='{"id": "...", "nombre": "...", "preguntas": [ ... ]}'></textarea>
      <div class="card-acc"><button class="btn" data-action="importar">Importar</button><button class="btn sec" data-action="plantilla">Descargar plantilla</button></div>
      <div id="imp-msg"></div>
    </section>
    <section class="panel">
      <h2>Bancos importados</h2>
      ${imp.length ? `<ul class="lista-imp">${imp.map(b => `<li>
        <div><strong>${esc(b.nombre)}</strong><br><span class="sub">${esc(b.id)} · ${b.preguntas.length} preguntas</span></div>
        <div><button class="btn sec chico" data-action="exportar-banco" data-id="${esc(b.id)}">Descargar</button>
        <button class="btn link peligro" data-action="eliminar-banco" data-id="${esc(b.id)}">Eliminar</button></div>
      </li>`).join('')}</ul>` : '<p class="sub">Todavía no importaste ninguno.</p>'}
    </section>
    <section class="panel">
      <h2>Respaldo</h2>
      <p class="sub">Tu progreso, historial y bancos importados viven en el almacenamiento de este navegador. Descarga un respaldo para no perderlos o para pasarlos a otra computadora.</p>
      <div class="card-acc"><button class="btn" data-action="respaldo">Descargar respaldo</button>
      <label class="btn sec">Restaurar respaldo<input type="file" id="rest-file" accept=".json,application/json" hidden></label></div>
    </section>
    <section class="panel">
      <h2>Formato del JSON</h2>
      <pre><code>${esc(JSON.stringify(PLANTILLA, null, 2))}</code></pre>
      <ul class="notas">
        <li><code>correctas</code>: índices de las opciones correctas, empezando en 0. Con más de uno, la pregunta es de selección múltiple.</li>
        <li><code>dificultad</code>: <code>facil</code>, <code>intermedio</code> o <code>dificil</code>.</li>
        <li><code>examen</code> (opcional): preguntas, minutos y porcentaje para aprobar del examen real. Se usa en el simulacro.</li>
      </ul>
      <h3>Tip: genera preguntas con una IA</h3>
      <p class="sub">Pega este prompt (cambiando lo que está entre corchetes) y luego importa el JSON que te devuelva. Revisa las respuestas: una IA también se equivoca.</p>
      <pre class="prompt">${esc(PROMPT)}</pre>
      <button class="btn sec" data-action="copiar-prompt">Copiar prompt</button>
    </section>`;
}

function mensaje(html, tipo) {
  const el = $('#imp-msg');
  if (el) el.innerHTML = `<div class="feedback ${tipo === 'ok' ? 'f-ok' : 'f-bad'}">${html}</div>`;
}

function importarTexto(texto) {
  let data;
  try { data = JSON.parse(texto); } catch (e) { return mensaje(`El texto no es JSON válido: ${esc(e.message)}`); }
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
  _cache = null;
  renderImportar();
  mensaje(`Listo: ${lista.map(b => `<a href="#/banco/${enc(b.id)}">${esc(b.nombre)}</a> (${b.preguntas.length} preguntas)`).join(', ')}.`, 'ok');
}

/* ---------- Eventos ---------- */

const acciones = {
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
  },
  reintentar(el, qid) { delete UI.rev[qid]; delete UI.sel[qid]; redibujarCard(qid); },
  marcar(el, qid) { toggleMarca(UI.bancoId, qid); redibujarCard(qid); },
  'limpiar-q'(el, qid) { limpiarPregunta(UI.bancoId, qid); delete UI.rev[qid]; delete UI.sel[qid]; redibujarCard(qid); },
  pag(el) {
    UI.pagina = +el.dataset.p;
    dibujarBanco(getBanco(UI.bancoId));
    $('.filtros')?.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  barajar() { UI.orden = null; UI.pagina = 1; dibujarBanco(getBanco(UI.bancoId)); },
  'limpiar-filtros'() { UI.f = { ...FILTROS_DEF }; UI.pagina = 1; guardarFiltros(); dibujarBanco(getBanco(UI.bancoId)); },
  'limpiar-todo'() {
    const b = getBanco(UI.bancoId);
    if (!confirm(`¿Borrar todo tu progreso (respuestas y marcas) de ${b.nombre}? El historial de simulacros se mantiene.`)) return;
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
    if (!pool.length) return alert('No hay preguntas que cumplan esos criterios.');
    LS.set(K.exam, { bancoId: b.id, ids: barajar(pool).slice(0, n).map(q => q.id), resp: {}, marcadas: [], actual: 0, inicio: Date.now(), minutos });
    router();
    window.scrollTo(0, 0);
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
  'ex-terminar'() {
    const ex = LS.get(K.exam, null);
    const faltan = ex.ids.filter(id => !(ex.resp[id] || []).length).length;
    const marc = ex.marcadas.length;
    const avisos = [faltan && `${faltan} sin responder`, marc && `${marc} marcadas para revisar`].filter(Boolean).join(' y ');
    if (!confirm(avisos ? `Tienes ${avisos}. ¿Terminar y calificar de todas formas?` : '¿Terminar y calificar el simulacro?')) return;
    terminarExamen(false);
  },
  'ex-abandonar'() {
    if (!confirm('¿Abandonar el simulacro? No se guardará nada.')) return;
    LS.del(K.exam); router();
  },

  // Resultado
  'res-filtro'(el) { UI.resSoloMal = el.checked; const [, , id, ts] = location.hash.slice(1).split('/'); renderResultado(decodeURIComponent(id), ts); },

  // Importar
  importar() { importarTexto($('#imp-txt').value); },
  plantilla() { descargar('plantilla-banco.json', PLANTILLA); },
  'exportar-banco'(el) { const b = LS.get(K.imp, []).find(x => x.id === el.dataset.id); if (b) descargar(`${b.id}.json`, b); },
  'eliminar-banco'(el) {
    const id = el.dataset.id;
    if (!confirm('¿Eliminar este banco importado? Tu progreso en sus preguntas se conserva por si lo vuelves a importar.')) return;
    LS.set(K.imp, LS.get(K.imp, []).filter(x => x.id !== id)); _cache = null; renderImportar();
  },
  respaldo() {
    descargar(`cloud-quiz-respaldo-${new Date().toISOString().slice(0, 10)}.json`, {
      app: 'certprep', version: 1, fecha: new Date().toISOString(),
      progreso: LS.get(K.prog, {}), historial: LS.get(K.hist, []), bancos: LS.get(K.imp, []), filtros: LS.get(K.filtros, {}),
    });
  },
  async 'copiar-prompt'(el) {
    try { await navigator.clipboard.writeText(PROMPT); el.textContent = '¡Copiado!'; }
    catch { el.textContent = 'No se pudo copiar: selecciónalo a mano'; }
    setTimeout(() => (el.textContent = 'Copiar prompt'), 2000);
  },
};

function moverExamen(fn) {
  const ex = LS.get(K.exam, null);
  ex.actual = Math.min(ex.ids.length - 1, Math.max(0, fn(ex)));
  LS.set(K.exam, ex); dibujarExamen(getBanco(ex.bancoId), ex);
}

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const card = el.closest('.card[data-q]');
  acciones[el.dataset.action]?.(el, card?.dataset.q, e);
});

let busq = null;
$app.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.f !== 'busqueda') return;
  clearTimeout(busq);
  busq = setTimeout(() => {
    UI.f.busqueda = el.value; UI.pagina = 1;
    dibujarBanco(getBanco(UI.bancoId));
    const nuevo = $app.querySelector('[data-f="busqueda"]');
    nuevo.focus(); nuevo.setSelectionRange(nuevo.value.length, nuevo.value.length);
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
    el.files[0].text().then(t => { $('#imp-txt').value = t; importarTexto(t); });
  } else if (el.id === 'rest-file' && el.files[0]) {
    el.files[0].text().then(t => {
      let d; try { d = JSON.parse(t); } catch { return alert('El archivo no es un JSON válido.'); }
      if (d.app !== 'certprep') return alert('Ese archivo no parece un respaldo de Cloud Quiz.');
      if (!confirm('Esto reemplazará tu progreso, historial y bancos importados actuales. ¿Continuar?')) return;
      LS.set(K.prog, d.progreso || {}); LS.set(K.hist, d.historial || []); LS.set(K.imp, d.bancos || []); LS.set(K.filtros, d.filtros || {});
      _cache = null; UI.bancoId = null;
      alert('Respaldo restaurado.'); location.hash = '#/';
    });
  }
});

// Atajos de teclado en el simulacro
document.addEventListener('keydown', e => {
  if (!location.hash.startsWith('#/examen/') || !LS.get(K.exam, null)) return;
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

function aplicarTema(t) { document.documentElement.dataset.tema = t; LS.set(K.tema, t); }
aplicarTema(LS.get(K.tema, matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'));
$('#tema').addEventListener('click', () => aplicarTema(document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro'));

window.addEventListener('hashchange', () => { router(); window.scrollTo(0, 0); });
router();
