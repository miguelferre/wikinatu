// Catálogo de Galicia: aves y rutas de la Xunta. Lee ficheros fijos de data/catalogo/. Sin servidor.
import { cargarDem, pintarRelieve, zoomPara, cajaLamina } from './terrain.js';
import { separarMar, grabarMar, grabarGrano } from './grabado.js';
import { grabarCurvas } from './grabado-curvas.js';
import { pinturaLamina } from './temas.js';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const GALICIA = { swlng: -9.36, swlat: 41.78, nelng: -6.7, nelat: 43.82 };
const CLASES = ['#fbc65c', '#f6ad1f', '#ec7a22', '#d9431c', '#8e1f0b'];
const SIN_DATO = 'rgba(247,236,210,.75)';
const $ = (s) => document.querySelector(s);
const fmt = new Intl.NumberFormat('es-ES');
const TIPOS = { naturais: 'Natural', senda_faros: 'Senda de los faros', p_bics: 'Bien de interés cultural', pat_xenerico: 'Patrimonio', panoramicos: 'Panorámico' };

const S = { modo: 'riqueza', mes: 12, sp: null, sel: null };
let D, dem, trazos = [], geo = { w: 0, h: 0 };

const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
const km = (n) => String(n).replace('.', ',');
const tipoTxt = (t) => TIPOS[t] || t || '';

async function cargarDatos() {
  const base = 'data/catalogo/';
  const [rutas, aves, especies, val] = await Promise.all([get(base + 'rutas.json'), get(base + 'rutas-aves.json'), get(base + 'especies.json'), get(base + 'validacion.json')]);
  let fotos = {};
  try { fotos = await get(base + 'fotos.json'); } catch { /* sin nombres comunes: salen los científicos */ }
  let fotosRutas = {};
  try { fotosRutas = await get(base + 'rutas-fotos.json'); } catch { /* sin fotos de ruta */ }
  const porId = new Map(aves.rutas.map((r) => [r.id, r]));
  const sp = new Map(especies.map((e) => [e.id, e]));
  return { rutas: rutas.rutas, fuenteRutas: rutas.fuente, aves: porId, sp, fotos, val, fotosRutas };
}

const nombreSp = (id) => D.fotos[id]?.es || D.sp.get(id)?.cientifico || id;
const cientifico = (id) => D.sp.get(id)?.cientifico || id;

// Valor de una ruta en el estado actual: { v, texto, anual }
function valor(r) {
  const a = D.aves.get(r.id);
  if (!a) return null;
  if (S.modo === 'riqueza') return a.riqueza20 ? { v: a.riqueza20.media, texto: `${a.riqueza20.media.toFixed(0)} especies`, extra: `±${a.riqueza20.sd.toFixed(0)} en 20 visitas` } : null;
  const e = D.sp.get(S.sp);
  const t = a.tasas[S.sp];
  if (!e || !t) return null;
  let usar = null, anual = false;
  if (S.mes < 12 && e.validaMes[S.mes] && t[S.mes] != null) usar = t[S.mes];
  else if (e.validaAnual && t[12] != null) { usar = t[12]; anual = true; }
  if (usar == null) return null;
  return { v: usar, texto: `${usar} % de las visitas`, extra: anual && S.mes < 12 ? 'dato de todo el año' : MESES_L[S.mes] || 'todo el año', anual };
}

function clases(valores) {
  const v = valores.filter((x) => x != null).sort((a, b) => a - b);
  if (!v.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map((q) => v[Math.min(v.length - 1, Math.floor(q * v.length))]);
}
const claseDe = (x, cortes) => cortes.filter((c) => x > c).length;

function pintarRutas() {
  const cv = $('.cat-rutas'); const ctx = cv.getContext('2d');
  const dpr = cv.width / geo.w;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, geo.w, geo.h);
  const vals = trazos.map((t) => valor(t.r));
  const cortes = clases(vals.map((x) => x?.v));
  S.cortes = cortes;
  const orden = trazos.map((t, i) => i).sort((a, b) => (vals[a]?.v ?? -1) - (vals[b]?.v ?? -1));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const trazar = (t) => { for (const l of t.px) { ctx.beginPath(); l.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); } };
  for (const i of orden) {
    const t = trazos[i]; const v = vals[i]; const esSel = t.r.id === S.sel;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#14262b'; ctx.lineWidth = v ? 5 : 3.2; ctx.globalAlpha = v ? 1 : .55; trazar(t);
    ctx.strokeStyle = v ? CLASES[claseDe(v.v, cortes)] : SIN_DATO; ctx.lineWidth = v ? 2.8 : 1.6;
    if (!v) ctx.setLineDash([4, 4]);
    trazar(t); ctx.globalAlpha = 1;
    if (esSel) { ctx.setLineDash([]); ctx.strokeStyle = '#f7ecd2'; ctx.lineWidth = 7; trazar(t); ctx.strokeStyle = '#14262b'; ctx.lineWidth = 3.4; trazar(t); }
  }
  leyenda(cortes, vals);
  return vals;
}

function leyenda(cortes, vals) {
  const el = $('#leyenda');
  if (!cortes.length) { el.innerHTML = '<b>Sin datos para esta elección</b>'; return; }
  const u = S.modo === 'riqueza' ? 'especies en 20 visitas' : '% de las visitas';
  const lim = [Math.min(...vals.filter(Boolean).map((x) => x.v)), ...cortes, Math.max(...vals.filter(Boolean).map((x) => x.v))];
  el.innerHTML = `<b>${u}</b>` + CLASES.map((c, i) => `<span><i style="background:${c}"></i>${Math.round(lim[i])}–${Math.round(lim[i + 1])}</span>`).join('') + '<span><i style="background:transparent;border-style:dashed"></i>pocos datos</span>';
}

function lista(vals) {
  const ol = $('#lista'); const tit = $('#panel-titulo'); const aviso = $('#aviso');
  aviso.textContent = '';
  let filas = trazos.map((t, i) => ({ r: t.r, v: vals[i] })).filter((x) => x.v);
  if (S.modo === 'riqueza') {
    tit.textContent = 'Las diez con más especies';
    aviso.textContent = 'Todas con el mismo esfuerzo: 20 visitas. Solo rutas con 20 días de datos o más.';
  } else {
    const e = D.sp.get(S.sp);
    if (!e) { tit.textContent = 'Elige una especie'; ol.innerHTML = ''; aviso.textContent = 'Escribe un nombre en el cuadro de arriba. Solo salen las especies cuyo orden de rutas pasó la prueba.'; return; }
    tit.textContent = `Mejores rutas para ${nombreSp(S.sp)}`;
    const anual = filas.filter((x) => x.v.anual).length;
    if (S.mes < 12 && anual) aviso.textContent = `El orden por mes de ${MESES_L[S.mes]} no pasó la prueba para esta especie: el mapa usa el dato de todo el año.`;
    else if (!filas.length) aviso.textContent = 'Ninguna ruta tiene bastantes visitas con esta especie.';
  }
  filas.sort((a, b) => b.v.v - a.v.v);
  ol.innerHTML = filas.slice(0, 10).map((x) => `<li><button type="button" data-id="${x.r.id}" ${x.r.id === S.sel ? 'aria-current="true"' : ''}>${miniRuta(x.r.id)}<span>${esc(x.r.nombre)}<small>${tipoTxt(x.r.tipo)} · ${km(x.r.km)}\u00a0km · ${x.v.extra.replaceAll(' ', '\u00a0')}</small></span><b>${x.v.texto.split(' ')[0]}${S.modo === 'riqueza' ? '' : ' %'}</b></button></li>`).join('');
}

const miniRuta = (id) => { const f = D.fotosRutas[id]; return f?.foto ? `<img class="mini" src="${esc(f.foto)}" alt="" loading="lazy" width="52" height="52">` : '<i class="mini"></i>'; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function especieCarta() {
  const el = $('#especie'); const f = D.fotos[S.sp];
  if (S.modo !== 'especie' || !S.sp) { el.hidden = true; return; }
  el.hidden = false;
  const img = f?.foto ? `<img src="${esc(f.foto.replace('/medium.', '/large.'))}" onerror="this.src='${esc(f.foto)}'" alt="${esc(nombreSp(S.sp))}" width="400" height="300">` : '<div class="sinfoto grande"></div>';
  el.innerHTML = `${img}<figcaption><b>${esc(nombreSp(S.sp))}</b><em>${esc(cientifico(S.sp))}</em>${f?.foto ? `<small>Foto: ${esc(f.autor || '')} (${esc((f.licencia || '').toUpperCase())}), iNaturalist</small>` : '<small>Sin foto con licencia abierta</small>'}</figcaption>`;
}

function ficha() {
  const el = $('#ficha');
  const t = trazos.find((x) => x.r.id === S.sel);
  if (!t) { el.hidden = true; return; }
  const a = D.aves.get(t.r.id);
  el.hidden = false;
  const maxD = Math.max(1, ...a.porMes);
  const barras = a.porMes.map((n, m) => `<i data-m="${MESES[m][0]}" title="${MESES_L[m]}: ${n} días" style="height:${Math.max(2, (n / maxD) * 100)}%" class="${m === S.mes ? 'sel' : ''}"></i>`).join('');
  const filas = Object.entries(a.tasas)
    .filter(([id]) => D.sp.get(id)?.validaAnual)
    .map(([id, tt]) => [id, S.mes < 12 && tt[S.mes] != null ? tt[S.mes] : tt[12]])
    .filter(([, v]) => v != null).sort((x, y) => y[1] - x[1]).slice(0, 10);
  const li = filas.map(([id, v]) => {
    const f = D.fotos[id];
    const img = f?.foto ? `<img src="${esc(f.foto)}" alt="" loading="lazy" width="64" height="64">` : '<span class="sinfoto"></span>';
    return `<li>${img}<span>${esc(nombreSp(id))}<em>${esc(cientifico(id))}</em></span><b>${v} %</b></li>`;
  }).join('');
  const cred = filas.map(([id]) => D.fotos[id]).filter((f) => f?.foto).map((f) => `${f.autor || ''} (${(f.licencia || '').toUpperCase()})`).slice(0, 10);
  const fu = a.fuentes; const tot = fu.eBird + fu.iNaturalist + fu.otras || 1;
  const fr = D.fotosRutas[t.r.id];
  const fotoRuta = fr?.foto ? `<figure class="cat-fotoruta"><img src="${esc(fr.foto)}" alt="${esc(fr.titulo)}" width="640" height="420"><figcaption>${esc(fr.titulo)}. Foto: ${esc(fr.autor)} (${esc(fr.licencia)}), <a href="${esc(fr.pagina)}" rel="noopener">Wikimedia Commons</a>. A menos de 1 km de la ruta.</figcaption></figure>` : '';
  el.innerHTML = `<button type="button" class="cat-volver">← Volver a la lista</button>${fotoRuta}<h3>${esc(t.r.nombre)}</h3>
    <p class="meta">${tipoTxt(t.r.tipo)} · ${km(t.r.km)} km · Xunta</p>
    <div class="cat-cifras">
      <div><b>${a.riqueza20 ? Math.round(a.riqueza20.media) : '–'}</b><span>especies en 20 visitas${a.riqueza20 ? ` (±${Math.round(a.riqueza20.sd)})` : ''}</span></div>
      <div><b>${fmt.format(a.dias)}</b><span>días con registros</span></div>
      <div><b>${a.especies}</b><span>especies vistas en total</span></div>
    </div>
    ${a.fiabilidad === 'insuficiente' ? '<p class="cat-aviso">Pocos datos: menos de 20 días. No se compara con las demás en riqueza.</p>' : ''}
    <h4>Días con registros por mes</h4>
    <div class="cat-barras" aria-hidden="true">${barras}</div>
    <h4>${S.mes < 12 ? `Más probables en ${MESES_L[S.mes]}` : 'Más probables, todo el año'}</h4>
    ${li ? `<ul class="cat-esp">${li}</ul>` : '<p>Sin bastantes visitas para dar tasas.</p>'}
    <p class="cat-credito">Datos: eBird ${Math.round(100 * fu.eBird / tot)} %, iNaturalist ${Math.round(100 * fu.iNaturalist / tot)} %. Margen de 500 m. ${cred.length ? 'Fotos: ' + esc(cred.join('; ')) : ''}</p>`;
}

function refrescar() {
  const vals = pintarRutas();
  lista(vals);
  especieCarta();
  ficha();
  // Con una ruta elegida, la ficha ocupa el panel; la lista vuelve al cerrarla.
  $('.cat-panel').classList.toggle('con-ficha', !!S.sel);
  const meses = $('.cat-meses'), busca = $('.cat-buscar');
  busca.hidden = S.modo !== 'especie'; meses.hidden = S.modo !== 'especie' && !S.sel;
  document.querySelectorAll('.cat-modo button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.modo === S.modo)));
  meses.querySelectorAll('button').forEach((b) => {
    const m = Number(b.dataset.m);
    b.setAttribute('aria-pressed', String(m === S.mes));
    const e = D.sp.get(S.sp);
    b.classList.toggle('sin', S.modo === 'especie' && !!e && m < 12 && !e.validaMes[m]);
  });
}

function seleccionar(id, desdeMapa) {
  S.sel = S.sel === id && desdeMapa ? null : id;
  refrescar();
  if (!S.sel) return;
  const panel = $('.cat-panel');
  panel.scrollTop = 0;
  // Si el panel no está a la vista (móvil o página desplazada), se lleva a la pantalla.
  const top = panel.getBoundingClientRect().top;
  if (top < 0 || top > innerHeight * 0.4) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function distSeg(px, py, [x1, y1], [x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1; const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function ruta_en(x, y) {
  let mejor = null, d0 = 16;
  for (const t of trazos) for (const l of t.px) for (let i = 1; i < l.length; i++) {
    const d = distSeg(x, y, l[i - 1], l[i]); if (d < d0) { d0 = d; mejor = t.r.id; }
  }
  return mejor;
}

async function relieve() {
  const mapa = $('#mapa'); const rel = $('.cat-relieve'); const cv = $('.cat-rutas');
  const w = mapa.clientWidth, h = mapa.clientHeight;
  geo = { w, h };
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const caja = cajaLamina(GALICIA, w / h, 0.01);
  dem = await cargarDem(caja, w * dpr);
  const tema = pinturaLamina();
  const escala = Math.max(1, Math.min(4, (w * dpr) / dem.ancho));
  await new Promise((r) => setTimeout(r, 30));
  const { dem: seco, hayMar } = separarMar(dem);
  const rango = pintarRelieve(rel, seco, { rampa: tema.rampa, claro: true, curvas: false, escala });
  const unidad = rel.width / w;
  if (hayMar) grabarMar(rel, dem, { mar: tema.mar, escala, unidad });
  grabarCurvas(rel, seco, { curvas: tema.curvas, escala, unidad, intervalo: rango.intervalo, cota: false });
  grabarGrano(rel, { claro: true });
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const sx = w / dem.ancho, sy = h / dem.alto;
  trazos = D.rutas.map((r) => ({ r, px: r.lineas.map((l) => l.map(([lon, lat]) => { const [x, y] = dem.aPixel(lat, lon); return [x * sx, y * sy]; })) }));
  $('#carga').hidden = true;
}

function prueba() {
  const v = D.val; const m = v.especieAnual;
  const sMes = v.especieMes.reduce((a, x) => ({ p: a.p + x.pasan, e: a.e + x.especies }), { p: 0, e: 0 });
  $('#prueba').innerHTML = `
    <div><b>${v.ordenRutas.spearman.toLocaleString('es-ES')}</b>Orden de rutas por riqueza, ${v.ordenRutas.rutas} rutas: el orden de 2017-23 predice el de 2024-25. Mínimo exigido: 0,5.</div>
    <div><b>${m.pasan} de ${m.especies}</b>Especies cuyo orden de rutas predice 2024-25 mejor que el azar (mínimo 1,2 veces). La tasa gana al simple esfuerzo en ${m.frenteAEsfuerzo.ganaLaTasa} de ${m.frenteAEsfuerzo.de}.</div>
    <div><b>${sMes.p} de ${sMes.e}</b>Pares especie y mes que pasan la misma prueba. Los que no pasan usan el dato de todo el año y llevan aviso.</div>`;
}

async function iniciar() {
  D = await cargarDatos();
  prueba();
  // Mes
  const meses = $('.cat-meses');
  meses.innerHTML = MESES.map((m, i) => `<button type="button" data-m="${i}" aria-pressed="false">${m}</button>`).join('') + '<button type="button" data-m="12" aria-pressed="true">Año</button>';
  meses.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.mes = Number(b.dataset.m); refrescar(); });
  // Especies publicables: pasan la prueba anual
  const dl = $('#sp-lista');
  const pub = [...D.sp.values()].filter((e) => e.validaAnual).sort((a, b) => nombreSp(a.id).localeCompare(nombreSp(b.id), 'es'));
  dl.innerHTML = pub.map((e) => `<option value="${esc(nombreSp(e.id))}">${esc(e.cientifico)}</option>`).join('');
  const buscar = $('#sp-buscar');
  buscar.addEventListener('input', () => {
    const q = buscar.value.trim().toLowerCase();
    const e = pub.find((x) => nombreSp(x.id).toLowerCase() === q || x.cientifico.toLowerCase() === q);
    if (e) { S.sp = e.id; refrescar(); }
  });
  document.querySelector('.cat-modo').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    S.modo = b.dataset.modo; refrescar();
    if (S.modo === 'especie' && !S.sp) { S.sp = pub.find((x) => x.id === 'erithacus_rubecula')?.id || pub[0].id; buscar.value = nombreSp(S.sp); refrescar(); }
  });
  $('#ficha').addEventListener('click', (e) => { if (e.target.closest('.cat-volver')) { S.sel = null; refrescar(); $('.cat-panel').scrollTop = 0; } });
  $('#lista').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) seleccionar(b.dataset.id, false); });
  const cv = $('.cat-rutas');
  cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(); const id = ruta_en(e.clientX - r.left, e.clientY - r.top); if (id) seleccionar(id, true); else { S.sel = null; refrescar(); } });
  cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); cv.style.cursor = ruta_en(e.clientX - r.left, e.clientY - r.top) ? 'pointer' : 'default'; });
  try { await relieve(); } catch (err) { $('#carga').textContent = 'No se pudo cargar el relieve. Las rutas siguen en la lista.'; console.error(err); trazos = D.rutas.map((r) => ({ r, px: [] })); }
  refrescar();
}

iniciar().catch((e) => { console.error(e); const c = $('#carga'); if (c) c.textContent = 'No se pudieron cargar los datos del catálogo.'; });
