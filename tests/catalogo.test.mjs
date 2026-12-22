// Contrato de los datos del catálogo: forma, coherencia y nada que no deba publicarse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const D = new URL('../web/data/catalogo/', import.meta.url);
const leer = (f) => JSON.parse(readFileSync(new URL(f, D), 'utf8'));

test('cada ruta con datos existe en rutas.json y al revés', () => {
  const rutas = leer('rutas.json').rutas;
  const aves = leer('rutas-aves.json').rutas;
  const ids = new Set(rutas.map((r) => r.id));
  for (const a of aves) assert.ok(ids.has(a.id), a.id);
  assert.ok(rutas.length >= 200);
});

test('las tasas tienen 13 valores y las publicadas respetan el mínimo de días', () => {
  const aves = leer('rutas-aves.json').rutas;
  for (const a of aves) {
    assert.equal(a.porMes.length, 12);
    for (const t of Object.values(a.tasas)) {
      assert.equal(t.length, 13);
      t.forEach((v, m) => { if (v != null) assert.ok(v >= 0 && v <= 100); if (m < 12 && v != null) assert.ok(a.porMes[m] >= 10); });
    }
    if (a.fiabilidad === 'suficiente') assert.ok(a.dias >= 20 && a.riqueza20);
    else assert.equal(a.riqueza20, null);
  }
});

test('no se publican registros ni observadores', () => {
  for (const f of ['rutas-aves.json', 'especies.json']) {
    const txt = readFileSync(new URL(f, D), 'utf8');
    for (const prohibido of ['recordedBy', 'observador', 'eventdate', '"lat"', '"lon"']) assert.ok(!txt.includes(prohibido), `${f}: ${prohibido}`);
  }
});

test('los nombres de ruta no traen caracteres rotos', () => {
  for (const r of leer('rutas.json').rutas) assert.ok(!r.nombre.includes('�') && !r.nombre.includes('�'), r.nombre);
});

test('toda foto trae autor y licencia abierta', { skip: !existsSync(new URL('fotos.json', D)) }, () => {
  const abiertas = new Set(['cc0', 'cc-by', 'cc-by-sa', 'cc-by-nc', 'cc-by-nc-sa', 'cc-by-nd', 'cc-by-nc-nd']);
  for (const [id, f] of Object.entries(leer('fotos.json'))) {
    if (f.foto) { assert.ok(abiertas.has(f.licencia), id); assert.ok(f.autor, id); }
  }
});

test('la validación declara los criterios y pasan los dos principales', () => {
  const v = leer('validacion.json');
  assert.equal(v.criterios.ndcgSobreAzarMin, 1.2);
  assert.ok(v.ordenRutas.pasa && v.especieAnual.pasa);
});

test('toda foto de ruta trae autor, licencia abierta y página de origen', { skip: !existsSync(new URL('rutas-fotos.json', D)) }, () => {
  for (const [id, f] of Object.entries(leer('rutas-fotos.json'))) {
    if (!f.foto) continue;
    assert.match(f.licencia, /^(cc[- ]by|cc0|public domain|pd)/i, id);
    assert.ok(f.autor && f.pagina.startsWith('https://commons.wikimedia.org/'), id);
  }
});
