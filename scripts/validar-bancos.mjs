// Revisa los bancos de site/bancos/*.js: ids unicos, opciones y respuestas validas.
// Uso: node scripts/validar-bancos.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const dir = new URL('../site/bancos/', import.meta.url).pathname;
const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const ctx = { window: {} };
vm.createContext(ctx);
const errores = [];
const DIF = ['facil', 'intermedio', 'dificil'];

for (const archivo of readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
  if (!html.includes(`src="bancos/${archivo}`)) errores.push(`${archivo}: no esta incluido en site/index.html`);
  vm.runInContext(readFileSync(join(dir, archivo), 'utf8'), ctx, { filename: archivo });
}

const bancos = ctx.window.BANCOS || [];
if (!bancos.length) errores.push('No se encontro ningun banco');
const idsBanco = new Set();
for (const b of bancos) {
  const n = b.id || '(sin id)';
  if (!b.id || !b.nombre) errores.push(`${n}: falta id o nombre`);
  if (idsBanco.has(b.id)) errores.push(`${n}: id de banco repetido`);
  idsBanco.add(b.id);
  const ids = new Set();
  (b.preguntas || []).forEach((q, i) => {
    const p = `${n} / ${q.id || `pregunta ${i + 1}`}`;
    if (!q.id) errores.push(`${p}: falta id`);
    else if (ids.has(q.id)) errores.push(`${p}: id repetido`);
    ids.add(q.id);
    if (!q.pregunta) errores.push(`${p}: falta el texto`);
    if (!Array.isArray(q.opciones) || q.opciones.length < 2) errores.push(`${p}: necesita al menos 2 opciones`);
    if (new Set(q.opciones).size !== q.opciones?.length) errores.push(`${p}: opciones repetidas`);
    const c = q.correctas;
    if (!Array.isArray(c) || !c.length || new Set(c).size !== c.length
        || c.some(x => !Number.isInteger(x) || x < 0 || x >= (q.opciones?.length || 0)))
      errores.push(`${p}: "correctas" invalido`);
    if (q.dificultad && !DIF.includes(q.dificultad)) errores.push(`${p}: dificultad "${q.dificultad}" desconocida`);
    if (b.dominios && q.dominio && !b.dominios.includes(q.dominio)) errores.push(`${p}: dominio "${q.dominio}" no esta en "dominios"`);
    if (!q.explicacion) errores.push(`${p}: falta la explicacion`);
  });
  console.log(`${n}: ${(b.preguntas || []).length} preguntas`);
}

if (errores.length) {
  for (const e of errores) console.error(`::error::${e}`);
  process.exit(1);
}
console.log('Bancos OK');
