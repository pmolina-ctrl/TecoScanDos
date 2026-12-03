/* TecoScanDos - PWA offline para relevamiento e inventario de unidades de tela
   Datos guardados en el dispositivo (IndexedDB). No necesita internet salvo para instalar/actualizar. */
'use strict';

const APP_VERSION = '2.1.0';

/* ====================== Almacenamiento (IndexedDB) ====================== */
const DB = (() => {
  let dbp = null;
  function open() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const r = indexedDB.open('tecoscandos', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  async function get(k) {
    const db = await open();
    return new Promise((res, rej) => {
      const q = db.transaction('kv', 'readonly').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  }
  async function set(k, v) {
    const db = await open();
    return new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }
  return { get, set };
})();

/* ====================== Estado ====================== */
const S = {
  config: { usuario: '', nombre: '', nnSeq: 0 },
  stock: null,      // { cargado, archivos:[], generado, items:{UNIDAD:{u,crudo,desc,metros,dep,lote}} }
  docs: [],         // [{id,nombre,creado,actualizado,enviado,cambios,lecturas:[...]}]
  docId: null,
  view: 'home',
  invTab: 'falt'
};

async function saveDocs()   { try { await DB.set('docs', S.docs); } catch (e) { toast('Error guardando: ' + e.message); } }
async function saveConfig() { try { await DB.set('config', S.config); } catch (e) { toast('Error guardando: ' + e.message); } }
async function saveStock()  { try { await DB.set('stock', S.stock); } catch (e) { toast('Error guardando stock: ' + e.message); } }

/* ====================== Utilidades ====================== */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n, l = 2) => String(n).padStart(l, '0');
function fmtDT(ts, secs = true) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}${secs ? ':' + pad(d.getSeconds()) : ''}`;
}
function fmtShort(ts) {
  const d = new Date(ts);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function norm(code) {
  return String(code || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/^\*+|\*+$/g, '').trim().toUpperCase();
}
function fmtNum(n) { return Number(n).toLocaleString('es-AR'); }

let toastT = null;
function toast(msg, ms = 2500) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.add('hidden'), ms);
}

/* ====================== Sonido / vibración (sin internet) ====================== */
let actx = null;
function audioUnlock() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch (e) { /* sin audio */ }
}
function beep(kind) {
  try {
    audioUnlock();
    if (actx) {
      const seq = kind === 'ok' ? [[1250, 0.09]]
        : kind === 'warn' ? [[520, 0.13], [0, 0.06], [520, 0.13]]
        : kind === 'nn' ? [[900, 0.08], [0, 0.04], [1200, 0.08]]
        : [[280, 0.35]];
      let t = actx.currentTime + 0.01;
      for (const [f, d] of seq) {
        if (f) {
          const o = actx.createOscillator(), g = actx.createGain();
          o.type = 'square'; o.frequency.value = f; g.gain.value = 0.12;
          o.connect(g); g.connect(actx.destination);
          o.start(t); o.stop(t + d);
        }
        t += d;
      }
    }
  } catch (e) { /* ignore */ }
  if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 70 : [120, 70, 120]);
}

/* ====================== Modal genérico ====================== */
function modal({ title = '', html = '', buttons = [{ label: 'Aceptar', value: true, cls: 'primary' }], onOpen = null, dismissValue = null }) {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'mback';
    back.innerHTML = `<div class="modal" role="dialog">${title ? `<h3>${esc(title)}</h3>` : ''}<div class="mbody">${html}</div>
      <div class="btns">${buttons.map((b, i) => `<button type="button" class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    const close = (val) => { back.remove(); resolve({ value: val, el: back }); };
    back.addEventListener('click', e => {
      if (e.target === back) { close(dismissValue); return; }
      const dv = e.target.closest('[data-val]');
      if (dv) { back.remove(); resolve({ value: dv.dataset.val, el: back, vals: {} }); return; }
      const b = e.target.closest('button[data-i]');
      if (b) {
        const btn = buttons[+b.dataset.i];
        if (btn.validate && !btn.validate(back)) return;
        const vals = {};
        back.querySelectorAll('[name]').forEach(inp => { vals[inp.name] = inp.type === 'checkbox' ? inp.checked : inp.value; });
        back.remove();
        resolve({ value: btn.value, el: back, vals });
      }
    });
    $('modalRoot').appendChild(back);
    const first = back.querySelector('input,select,textarea');
    if (first && !first.readOnly) setTimeout(() => first.focus(), 60);
    back.querySelectorAll('input').forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); const p = back.querySelector('.btn.primary'); if (p) p.click(); }
    }));
    if (onOpen) onOpen(back);
  });
}
async function confirmBox(title, html, okLabel = 'Aceptar', okCls = 'primary') {
  const r = await modal({ title, html, buttons: [{ label: 'Cancelar', value: false }, { label: okLabel, value: true, cls: okCls }], dismissValue: false });
  return r.value === true;
}

/* ====================== Stock ====================== */
function stockItem(u) { return S.stock && S.stock.items ? S.stock.items[u] || null : null; }
function stockDeps() {
  if (!S.stock) return [];
  const m = {};
  for (const k in S.stock.items) { const d = S.stock.items[k].dep || '(sin depósito)'; m[d] = (m[d] || 0) + 1; }
  return Object.keys(m).sort().map(d => ({ dep: d, total: m[d] }));
}
function stockCount() { return S.stock ? Object.keys(S.stock.items).length : 0; }

/* Decodifica el archivo probando UTF-8 y luego Windows-1252 (Excel/Latin-1) */
function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
  catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}
function splitCSVLine(line, delim) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(s => s.trim());
}
const COL_ALIAS = {
  u:      ['UNIDAD', 'STKENTNROL', 'NRO_UNIDAD', 'ROLLO'],
  crudo:  ['CRUDO', 'STKENTIDRP', 'ARTICULO', 'PRODUCTO'],
  desc:   ['DESCRIPCION', 'DESCRIPCIÓN', 'PRDTXT'],
  metros: ['METROS', 'STKECNTLOT', 'MTS', 'CANTIDAD'],
  dep:    ['DEPOSITO', 'DEPÓSITO', 'STKENTIDRD'],
  lote:   ['LOTE']
};
/* Devuelve {items, meta, rows} o lanza Error con mensaje claro */
function parseStock(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const meta = {};
  let header = null, delim = ';', idx = {}, items = {}, rows = 0, dups = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      line.slice(1).split(/[;,\t]/).forEach(p => { const k = p.indexOf('='); if (k > 0) meta[p.slice(0, k).trim().toUpperCase()] = p.slice(k + 1).trim(); });
      continue;
    }
    if (!header) {
      const cands = [';', '\t', ','];
      delim = cands.reduce((a, b) => (line.split(b).length > line.split(a).length ? b : a), ';');
      const cols = splitCSVLine(line, delim).map(c => c.toUpperCase().replace(/^"|"$/g, ''));
      for (const key in COL_ALIAS) {
        const i = cols.findIndex(c => COL_ALIAS[key].includes(c));
        if (i >= 0) idx[key] = i;
      }
      if (idx.u === undefined) throw new Error('El archivo no tiene una columna UNIDAD (o STKENTNROL). Generalo desde SILaRWeb en la página A851 (Stock para TecoScanDos).');
      header = cols;
      continue;
    }
    const f = splitCSVLine(line, delim);
    const u = norm(f[idx.u]);
    if (!u) continue;
    const g = k => (idx[k] !== undefined ? (f[idx[k]] || '').trim() : '');
    if (items[u]) dups++;
    items[u] = { u, crudo: g('crudo'), desc: g('desc'), metros: g('metros'), dep: g('dep').toUpperCase(), lote: g('lote') };
    rows++;
  }
  if (!header) throw new Error('El archivo está vacío o no tiene encabezado.');
  if (!rows) throw new Error('El archivo no tiene unidades.');
  return { items, meta, rows, dups };
}

async function loadStockFile(file) {
  let parsed;
  try {
    const buf = await file.arrayBuffer();
    parsed = parseStock(decodeText(buf));
  } catch (e) {
    await modal({ title: 'No se pudo cargar el stock', html: `<p>${esc(e.message)}</p>` });
    return;
  }
  const deps = [...new Set(Object.values(parsed.items).map(i => i.dep || '(sin depósito)'))].sort();
  let mode = 'replace';
  if (S.stock && stockCount()) {
    const r = await modal({
      title: 'Ya hay un stock cargado',
      html: `<p>Archivo nuevo: <b>${fmtNum(parsed.rows)}</b> unidades (${esc(deps.join(', '))}).</p>
             <p>¿Reemplazás el stock actual o lo agregás (por ej. otro depósito)?</p>`,
      buttons: [{ label: 'Cancelar', value: null }, { label: 'Agregar', value: 'add' }, { label: 'Reemplazar', value: 'replace', cls: 'primary' }]
    });
    if (!r.value) return;
    mode = r.value;
  }
  const generado = parsed.meta.GENERADO || fmtDT(file.lastModified || Date.now(), false);
  if (mode === 'add') {
    Object.assign(S.stock.items, parsed.items);
    S.stock.archivos.push({ nombre: file.name, generado, deps });
    S.stock.cargado = Date.now();
  } else {
    S.stock = { cargado: Date.now(), archivos: [{ nombre: file.name, generado, deps }], items: parsed.items };
  }
  await saveStock();
  renderAll();
  toast(`Stock cargado: ${fmtNum(parsed.rows)} unidades${parsed.dups ? ` (${parsed.dups} repetidas)` : ''}`, 3500);
}

/* ====================== Documentos / lecturas ====================== */
function curDoc() { return S.docs.find(d => d.id === S.docId) || null; }
function readIndex() {
  const m = new Map();
  for (const d of S.docs) for (const l of d.lecturas) {
    if (!m.has(l.unidad)) m.set(l.unidad, []);
    m.get(l.unidad).push({ doc: d, l });
  }
  return m;
}
function findPrev(u) {
  for (const d of S.docs) for (const l of d.lecturas) if (l.unidad === u) return { doc: d, l };
  return null;
}
function lecStatus(l) {
  if (l.nn && l.unidad.startsWith('NN-')) return 'nn';
  if (!S.stock) return 'neutral';
  return stockItem(l.unidad) ? 'ok' : 'warn';
}
function lecData(l) {
  const si = stockItem(l.unidad);
  return {
    crudo: l.crudo || (si && si.crudo) || '',
    desc: (si && si.desc) || '',
    metros: l.metros || (si && si.metros) || '',
    dep: (si && si.dep) || ''
  };
}
function touchDoc(d) { d.actualizado = Date.now(); if (d.enviado) d.cambios = true; }

async function newDoc() {
  const r = await modal({
    title: 'Nuevo documento',
    html: `<label>Nombre (pila, sector, ubicación…)</label><input type="text" name="nombre" placeholder="Ej: Pila Zimmer" maxlength="60">`,
    buttons: [{ label: 'Cancelar', value: false }, { label: 'Crear', value: true, cls: 'primary',
      validate: el => { const v = el.querySelector('[name=nombre]').value.trim(); if (!v) { toast('Poné un nombre'); return false; } return true; } }],
    dismissValue: false
  });
  if (!r.value) return;
  const d = { id: uid(), nombre: r.vals.nombre.trim(), creado: Date.now(), actualizado: Date.now(), enviado: null, cambios: false, lecturas: [] };
  S.docs.unshift(d);
  await saveDocs();
  openDoc(d.id);
}

let busy = false; // evita procesar lecturas mientras hay un diálogo abierto

/* QR con campos separados por ^ (ej: FLEGUIZAMON8418^TC-6025^BULL BLANCO...^11832^^CR00066301^):
   la unidad es el último campo con formato de unidad (o el que esté en el stock). */
function parseCode(raw) {
  const txt = String(raw || '');
  if (txt.indexOf('^') < 0) return { u: norm(txt), crudo: '' };
  const f = txt.split('^').map(norm).filter(Boolean);
  let u = '';
  for (let i = f.length - 1; i >= 0 && !u; i--) if (stockItem(f[i])) u = f[i];
  for (let i = f.length - 1; i >= 0 && !u; i--) if (/^[A-Z]{2}\d{6,}$/.test(f[i])) u = f[i];
  if (!u) u = f[f.length - 1] || '';
  const crudo = f.find(x => /^[A-Z]{2}-\d+$/.test(x)) || '';
  return { u, crudo };
}

/* Búsqueda parcial en el stock: "66458" -> CR00066458, XX66458, 66458_02 ... */
const MAX_MATCH = 30;
function stockMatches(q) {
  const out = [];
  if (!S.stock || q.length < 3) return out;
  for (const k in S.stock.items) {
    if (k.indexOf(q) >= 0) { out.push(S.stock.items[k]); if (out.length >= MAX_MATCH) break; }
  }
  return out.sort((a, b) => a.u.localeCompare(b.u));
}

async function processCode(raw, origen) {
  const d = curDoc();
  if (!d || busy) return;
  const p = parseCode(raw);
  let u = p.u;
  if (!u) return;
  let obs = '';
  // Carga manual que no coincide exacto: ofrecer las unidades del stock que contienen lo escrito
  if (origen === 'MANUAL' && S.stock && !stockItem(u)) {
    const m = stockMatches(u);
    if (m.length) {
      busy = true;
      const idx = readIndex();
      const r = await modal({
        title: `Coincidencias para "${u}"`,
        html: `<p class="muted">Tocá la unidad correcta:</p>
          <ul class="list pick">${m.map(it => `<li class="ok" data-val="${esc(it.u)}"><div class="main"><div class="u">${esc(it.u)}</div>
            <div class="d">${esc([it.crudo, it.desc, it.dep, it.lote ? 'Lote ' + it.lote : ''].filter(Boolean).join(' · '))}${idx.has(it.u) ? ' · <b>ya registrada</b>' : ''}</div></div>
            <span class="m">${it.metros ? esc(it.metros) + ' m' : ''}</span></li>`).join('')}</ul>
          ${m.length >= MAX_MATCH ? `<p class="muted">Se muestran las primeras ${MAX_MATCH}. Escribí más dígitos para achicar la lista.</p>` : ''}
          <p class="muted">Si no es ninguna, se registra "${esc(u)}" tal cual, marcada <b>A REVISAR</b>.</p>`,
        buttons: [{ label: 'Cancelar', value: null }, { label: `Ninguna: registrar "${u}"`, value: '__raw__', cls: 'warn' }],
        dismissValue: null
      });
      busy = false;
      if (!r.value) return;
      if (r.value === '__raw__') obs = 'A REVISAR';
      else u = r.value;
    }
  }
  const prev = findPrev(u);
  if (prev) {
    busy = true;
    beep('warn');
    const mismo = prev.doc.id === d.id;
    const r = await modal({
      title: 'Unidad ya registrada',
      html: `<p class="info"><b style="font-family:monospace;font-size:1.2em">${esc(u)}</b><br>
             ya está en ${mismo ? '<b>este documento</b>' : `<b>${esc(prev.doc.nombre)}</b>`} (${fmtShort(prev.l.ts)}).</p>
             <p>¿La registrás de nuevo?</p>`,
      buttons: [{ label: 'No', value: false, cls: 'primary' }, { label: 'Sí, registrar', value: true }],
      dismissValue: false
    });
    busy = false;
    if (!r.value) { showFeedback('neutral', u, 'No se registró (ya estaba).'); return; }
  }
  const l = { id: uid(), unidad: u, origen, ts: Date.now(),
    crudo: (!stockItem(u) && p.crudo) ? p.crudo : '', metros: '',
    obs: [obs, prev ? 'REPETIDA' : ''].filter(Boolean).join(' ') };
  d.lecturas.push(l);
  touchDoc(d);
  await saveDocs();
  const st = lecStatus(l);
  beep(st === 'warn' ? 'warn' : 'ok');
  feedbackFor(l);
  renderDoc();
}

function feedbackFor(l) {
  const st = lecStatus(l), x = lecData(l);
  const det = [x.crudo, x.desc, x.metros ? x.metros + ' m' : '', x.dep].filter(Boolean).map(esc).join(' · ');
  let msg;
  if (st === 'ok') msg = `✔ En stock${det ? '<br>' + det : ''}`;
  else if (st === 'warn') msg = `⚠ NO está en el stock cargado${det ? '<br>' + det : ''}<br><small>Tocala en la lista para cargar crudo/metros.</small>`;
  else if (st === 'nn') msg = `NN registrado${det ? '<br>' + det : ''}`;
  else msg = `✔ Registrada${det ? '<br>' + det : ''}`;
  showFeedback(st, l.unidad, msg);
}
function showFeedback(cls, u, html) {
  const f = $('feedback');
  f.className = 'feedback ' + cls;
  f.innerHTML = `<div class="u">${esc(u)}</div><div>${html}</div>`;
  void f.offsetWidth; f.classList.add('flash');
}

async function addNN() {
  const d = curDoc(); if (!d) return;
  if (!S.config.usuario) { await settings(true); if (!S.config.usuario) return; }
  busy = true;
  const next = `NN-${S.config.usuario}-${pad(S.config.nnSeq + 1, 6)}`;
  const r = await modal({
    title: 'Rollo sin etiqueta',
    html: `<p class="info">Se le asigna el número <b style="font-family:monospace">${esc(next)}</b></p>
      <label>Crudo (opcional)</label><input type="text" name="crudo" placeholder="Ej: TB-4004" autocapitalize="characters">
      <label>Metros (opcional)</label><input type="number" name="metros" inputmode="decimal" placeholder="Ej: 1792">
      <label>Observación (opcional)</label><input type="text" name="obs" placeholder="Ej: arriba de la pila, color azul">`,
    buttons: [{ label: 'Cancelar', value: false }, { label: 'Registrar NN', value: true, cls: 'warn' }],
    dismissValue: false
  });
  busy = false;
  if (!r.value) return;
  S.config.nnSeq += 1;
  await saveConfig();
  const l = { id: uid(), unidad: next, nn: next, origen: 'NN', ts: Date.now(),
    crudo: norm(r.vals.crudo), metros: (r.vals.metros || '').trim(), obs: (r.vals.obs || '').trim() };
  d.lecturas.push(l);
  touchDoc(d);
  await saveDocs();
  beep('nn');
  feedbackFor(l);
  renderDoc();
}

async function editLectura(id) {
  const d = curDoc(); if (!d) return;
  const l = d.lecturas.find(x => x.id === id); if (!l) return;
  const si = stockItem(l.unidad);
  busy = true;
  const r = await modal({
    title: 'Lectura',
    html: `${si ? `<p class="info">En stock: <b>${esc(si.dep)}</b> · ${esc(si.crudo)} ${esc(si.desc)} · ${esc(si.metros)} m${si.lote ? ' · Lote ' + esc(si.lote) : ''}</p>` : ''}
      ${l.nn ? `<p class="muted">Registrado como ${esc(l.nn)}. Si ya sabés qué unidad es, cambiá el número.</p>` : ''}
      <label>Unidad</label><input type="text" name="unidad" value="${esc(l.unidad)}" autocapitalize="characters">
      <label>Crudo ${si ? '(vacío = el del stock)' : ''}</label><input type="text" name="crudo" value="${esc(l.crudo)}" autocapitalize="characters" placeholder="${esc(si ? si.crudo : '')}">
      <label>Metros ${si ? '(vacío = los del stock)' : ''}</label><input type="number" inputmode="decimal" name="metros" value="${esc(l.metros)}" placeholder="${esc(si ? si.metros : '')}">
      <label>Observación</label><input type="text" name="obs" value="${esc(l.obs)}">
      <p class="muted">Leída ${fmtDT(l.ts)} · ${esc(l.origen)}</p>`,
    buttons: [{ label: 'Eliminar', value: 'del', cls: 'danger' }, { label: 'Cancelar', value: false }, { label: 'Guardar', value: 'save', cls: 'primary' }],
    dismissValue: false
  });
  busy = false;
  if (r.value === 'del') {
    if (!(await confirmBox('Eliminar lectura', `<p>¿Eliminar <b>${esc(l.unidad)}</b> de este documento?</p>`, 'Eliminar', 'solid-danger'))) return;
    d.lecturas = d.lecturas.filter(x => x.id !== id);
  } else if (r.value === 'save') {
    const nu = norm(r.vals.unidad);
    if (!nu) { toast('La unidad no puede quedar vacía'); return; }
    l.unidad = nu; l.crudo = norm(r.vals.crudo); l.metros = (r.vals.metros || '').trim(); l.obs = (r.vals.obs || '').trim();
  } else return;
  touchDoc(d);
  await saveDocs();
  renderDoc();
}

async function docMenu() {
  const d = curDoc(); if (!d) return;
  const r = await modal({
    title: d.nombre,
    html: `<p class="muted">Creado ${fmtDT(d.creado, false)} · ${d.lecturas.length} lecturas${d.enviado ? ` · enviado ${fmtShort(d.enviado)}` : ''}</p>`,
    buttons: [{ label: 'Renombrar', value: 'ren' }, { label: 'Eliminar documento', value: 'del', cls: 'danger' }, { label: 'Cerrar', value: false }],
    dismissValue: false
  });
  if (r.value === 'ren') {
    const r2 = await modal({ title: 'Renombrar', html: `<input type="text" name="nombre" value="${esc(d.nombre)}" maxlength="60">`,
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Guardar', value: true, cls: 'primary' }], dismissValue: false });
    if (r2.value && r2.vals.nombre.trim()) { d.nombre = r2.vals.nombre.trim(); touchDoc(d); await saveDocs(); renderDoc(); }
  } else if (r.value === 'del') {
    const warn = !d.enviado || d.cambios ? '<p style="color:#c0392b"><b>Este documento no fue enviado (o tiene cambios sin enviar).</b></p>' : '';
    if (await confirmBox('Eliminar documento', `${warn}<p>¿Eliminar <b>${esc(d.nombre)}</b> con sus ${d.lecturas.length} lecturas?</p>`, 'Eliminar', 'solid-danger')) {
      S.docs = S.docs.filter(x => x.id !== d.id);
      await saveDocs();
      go('home');
    }
  }
}

/* ====================== Escáner ====================== */
const Scanner = {
  active: false, stream: null, reader: null, detector: null, timer: null, video: null,
  last: '', lastT: 0,
  async start(video) {
    if (this.active) return;
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('La cámara necesita que la app se abra desde https (GitHub Pages) o instalada. No funciona abriendo el archivo directamente.');
    }
    this.video = video; this.active = true;
    const constraints = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } };
    // 1) Detector nativo (Android/Chrome): más rápido. 2) ZXing (iPhone y resto).
    let fmts = [];
    if ('BarcodeDetector' in window) {
      try {
        const sup = await BarcodeDetector.getSupportedFormats();
        fmts = ['qr_code', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'ean_13'].filter(f => sup.includes(f));
      } catch (e) { fmts = []; }
    }
    try {
      if (fmts.includes('qr_code')) {
        this.detector = new BarcodeDetector({ formats: fmts });
        this.stream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = this.stream;
        await video.play().catch(() => {});
        const tick = async () => {
          if (!this.active) return;
          try {
            if (video.readyState >= 2) {
              const codes = await this.detector.detect(video);
              if (codes && codes.length) this.emit(codes[0].rawValue);
            }
          } catch (e) { /* frame no listo */ }
          this.timer = setTimeout(tick, 120);
        };
        tick();
      } else {
        const hints = new Map();
        const F = ZXing.BarcodeFormat;
        hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [F.QR_CODE, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.CODABAR, F.EAN_13]);
        this.reader = new ZXing.BrowserMultiFormatReader(hints, 200);
        await this.reader.decodeFromConstraints(constraints, video, (res) => { if (res) this.emit(res.getText()); });
        this.stream = video.srcObject;
      }
    } catch (e) {
      this.stop();
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw new Error('No hay permiso para usar la cámara. Habilitalo en los ajustes del navegador/app.');
      if (e && e.name === 'NotFoundError') throw new Error('No se encontró una cámara.');
      throw e;
    }
  },
  emit(text) {
    const t = norm(text), now = Date.now();
    if (!t || busy) return;
    if (t === this.last && now - this.lastT < 3000) return; // mismo código frente a la cámara
    this.last = t; this.lastT = now;
    processCode(t, 'ESCANEO');
  },
  torchTrack() {
    const tr = this.stream && this.stream.getVideoTracks ? this.stream.getVideoTracks()[0] : null;
    if (!tr || !tr.getCapabilities) return null;
    try { return tr.getCapabilities().torch ? tr : null; } catch (e) { return null; }
  },
  stop() {
    this.active = false;
    clearTimeout(this.timer);
    if (this.reader) { try { this.reader.reset(); } catch (e) {} this.reader = null; }
    if (this.stream) { try { this.stream.getTracks().forEach(t => t.stop()); } catch (e) {} }
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }
};
let torchOn = false;
async function toggleCam() {
  if (Scanner.active) { Scanner.stop(); updateCamUI(); return; }
  audioUnlock();
  $('btnCam').disabled = true;
  try {
    await Scanner.start($('video'));
  } catch (e) {
    showFeedback('err', 'Cámara', esc(e.message || e));
  }
  $('btnCam').disabled = false;
  updateCamUI();
}
function updateCamUI() {
  $('btnCam').textContent = Scanner.active ? '⏹ Detener cámara' : '📷 Escanear';
  $('camOff').classList.toggle('hidden', Scanner.active);
  torchOn = false;
  $('btnTorch').classList.remove('on');
  $('btnTorch').classList.toggle('hidden', !(Scanner.active && Scanner.torchTrack()));
}
async function toggleTorch() {
  const tr = Scanner.torchTrack(); if (!tr) return;
  torchOn = !torchOn;
  try { await tr.applyConstraints({ advanced: [{ torch: torchOn }] }); } catch (e) { torchOn = false; }
  $('btnTorch').classList.toggle('on', torchOn);
}

/* ====================== Exportar / compartir ====================== */
function csvField(v) {
  const s = String(v == null ? '' : v);
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function buildExport(docIds, inclFalt) {
  const docs = S.docs.filter(d => docIds.includes(d.id));
  const now = Date.now();
  const stockInfo = S.stock ? S.stock.archivos.map(a => `${a.deps.join('+')} (${a.generado})`).join(' | ') : 'SIN STOCK';
  const out = [];
  out.push('#TECOSCANDOS;VERSION=' + APP_VERSION + ';USUARIO=' + S.config.usuario + ';NOMBRE=' + S.config.nombre.replace(/[;=]/g, ' ') +
    ';GENERADO=' + fmtDT(now) + ';STOCK=' + stockInfo.replace(/[;=]/g, ' '));
  out.push(['TIPO', 'DOCUMENTO', 'FECHA_HORA', 'UNIDAD', 'CRUDO', 'DESCRIPCION', 'METROS', 'DEPOSITO_STOCK', 'ESTADO', 'ORIGEN', 'OBS', 'USUARIO'].join(';'));
  const estadoTxt = { ok: 'EN_STOCK', warn: 'NO_EN_STOCK', nn: 'NN', neutral: 'SIN_STOCK_CARGADO' };
  let n = 0;
  for (const d of docs) {
    for (const l of d.lecturas) {
      const x = lecData(l);
      out.push(['LECTURA', d.nombre, fmtDT(l.ts), l.unidad, x.crudo, x.desc, x.metros, x.dep, estadoTxt[lecStatus(l)], l.origen, l.obs, S.config.usuario].map(csvField).join(';'));
      n++;
    }
  }
  let nf = 0;
  if (inclFalt && S.stock) {
    const idx = readIndex();
    for (const it of Object.values(S.stock.items).sort((a, b) => (a.dep + a.u).localeCompare(b.dep + b.u))) {
      if (idx.has(it.u)) continue;
      out.push(['FALTANTE', '', '', it.u, it.crudo, it.desc, it.metros, it.dep, 'FALTANTE', '', it.lote ? 'LOTE ' + it.lote : '', S.config.usuario].map(csvField).join(';'));
      nf++;
    }
  }
  const d = new Date(now);
  const fname = `TecoScanDos_${S.config.usuario || 'X'}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
  const text = '﻿' + out.join('\r\n') + '\r\n';
  return { fname, text, n, nf, docs };
}
function selectedSendIds() { return [...document.querySelectorAll('#sendList input:checked')].map(i => i.value); }
async function markSent(docs) {
  const t = Date.now();
  docs.forEach(d => { d.enviado = t; d.cambios = false; });
  await saveDocs();
}
async function doExport(share) {
  const ids = selectedSendIds();
  const inclFalt = $('chkFalt').checked;
  if (!ids.length && !inclFalt) { toast('Elegí al menos un documento'); return; }
  const ex = buildExport(ids, inclFalt);
  const blob = new Blob([ex.text], { type: 'text/csv' });
  const resumen = `${ex.docs.length} documento(s), ${ex.n} lecturas${inclFalt ? `, ${ex.nf} faltantes` : ''}`;
  if (share) {
    const file = new File([blob], ex.fname, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'TecoScanDos', text: `TecoScanDos ${S.config.usuario} - ${resumen}` });
        await markSent(ex.docs);
        renderSend();
        toast('Enviado: ' + resumen, 3500);
      } catch (e) {
        if (e && e.name === 'AbortError') return; // el usuario canceló
        await modal({ title: 'No se pudo compartir', html: `<p>${esc(e.message || e)}</p><p>Probá con "Descargar archivo".</p>` });
      }
      return;
    }
    toast('Este navegador no permite compartir archivos: se descarga.', 3500);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = ex.fname;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  const ok = await confirmBox('Archivo descargado', `<p>${esc(ex.fname)}<br>${esc(resumen)}</p><p>¿Marcar estos documentos como enviados?</p>`, 'Marcar enviados');
  if (ok) { await markSent(ex.docs); renderSend(); }
}

/* ====================== Render ====================== */
function renderHeader() {
  $('hdrUser').textContent = S.config.usuario ? S.config.usuario : '';
  $('ver').textContent = 'v' + APP_VERSION;
  const on = navigator.onLine;
  $('netBadge').textContent = on ? 'con señal' : 'sin señal';
}
function renderStockCard() {
  const c = $('stockCard');
  if (!S.stock || !stockCount()) {
    c.innerHTML = `<h3>Stock</h3><p class="muted">Sin stock cargado. Podés relevar igual; para inventariar cargá el archivo que se genera en SILaRWeb (página A851 · Stock para TecoScanDos).</p>
      <button class="btn primary block" data-act="loadStock">Cargar stock</button>`;
    return;
  }
  const idx = readIndex();
  const total = stockCount();
  let enc = 0; for (const u in S.stock.items) if (idx.has(u)) enc++;
  const deps = stockDeps().map(x => `${esc(x.dep)} (${fmtNum(x.total)})`).join(', ');
  const pct = total ? Math.round(enc * 100 / total) : 0;
  c.innerHTML = `<h3>Stock cargado</h3>
    <p><b>${deps}</b></p>
    <p class="muted">Archivo${S.stock.archivos.length > 1 ? 's' : ''}: ${S.stock.archivos.map(a => esc(a.generado)).join(', ')}</p>
    <div class="bar"><div style="width:${pct}%"></div></div>
    <p class="muted">Encontradas ${fmtNum(enc)} de ${fmtNum(total)} (${pct}%)</p>
    <div class="row gap"><button class="btn small grow" data-act="loadStock">Cargar otro</button><button class="btn small danger" data-act="clearStock">Quitar stock</button></div>`;
}
function renderDocList() {
  const el = $('docList');
  if (!S.docs.length) { el.innerHTML = '<div class="empty">Todavía no hay documentos.<br>Creá uno por cada pila o sector que recorras.</div>'; return; }
  el.innerHTML = S.docs.map(d => {
    let ok = 0, warn = 0, nn = 0;
    d.lecturas.forEach(l => { const s = lecStatus(l); if (s === 'ok') ok++; else if (s === 'warn') warn++; else if (s === 'nn') nn++; });
    const sent = d.enviado ? (d.cambios ? '<span class="tag pend">cambios sin enviar</span>' : `<span class="tag sent">enviado ${fmtShort(d.enviado)}</span>`) : '<span class="tag pend">sin enviar</span>';
    return `<div class="doc" data-doc="${d.id}"><div class="grow"><div class="n">${esc(d.nombre)}</div>
      <div>${S.stock ? `<span class="tag ok">${ok} en stock</span>${warn ? `<span class="tag warn">${warn} fuera</span>` : ''}` : ''}${nn ? `<span class="tag nn">${nn} NN</span>` : ''}${sent}</div>
      <div class="muted">${fmtShort(d.actualizado)}</div></div><div class="cnt">${d.lecturas.length}</div></div>`;
  }).join('');
}
function renderDoc() {
  const d = curDoc(); if (!d) return;
  $('docTitle').textContent = d.nombre;
  let ok = 0, warn = 0, nn = 0;
  d.lecturas.forEach(l => { const s = lecStatus(l); if (s === 'ok') ok++; else if (s === 'warn') warn++; else if (s === 'nn') nn++; });
  $('docStats').innerHTML = `<b>${d.lecturas.length}</b> lecturas` + (S.stock ? ` · <span class="tag ok">${ok} en stock</span>${warn ? `<span class="tag warn">${warn} no en stock</span>` : ''}` : ' · <span class="muted">sin stock cargado</span>') + (nn ? `<span class="tag nn">${nn} NN</span>` : '');
  const list = d.lecturas.map((l, i) => ({ l, i })).reverse();
  $('readList').innerHTML = list.length ? list.map(({ l, i }) => {
    const x = lecData(l), st = lecStatus(l);
    return `<li class="${st}" data-lec="${l.id}"><span class="num">${i + 1}</span><div class="main"><div class="u">${esc(l.unidad)}</div>
      <div class="d">${esc([x.crudo, x.desc, x.dep, l.obs].filter(Boolean).join(' · ')) || (st === 'warn' ? 'No está en stock' : '&nbsp;')}</div></div>
      <span class="m">${x.metros ? esc(x.metros) + ' m' : ''}</span></li>`;
  }).join('') : '<div class="empty">Escaneá el QR de la etiqueta o el código de barras de la ficha de lote.</div>';
}
function renderInv() {
  const sum = $('invSummary');
  if (!S.stock || !stockCount()) {
    sum.innerHTML = `<div class="card"><p>No hay stock cargado.</p><p class="muted">Generá el archivo en SILaRWeb, mandalo al celular y cargalo desde Inicio → Cargar stock.</p>
      <button class="btn primary block" data-act="loadStock">Cargar stock</button></div>`;
    $('invTabs').classList.add('hidden'); $('invList').innerHTML = ''; $('invDep').parentElement.classList.add('hidden');
    return;
  }
  $('invTabs').classList.remove('hidden'); $('invDep').parentElement.classList.remove('hidden');
  const idx = readIndex();
  const deps = stockDeps();
  const per = {};
  for (const u in S.stock.items) { const it = S.stock.items[u]; const k = it.dep || '(sin depósito)'; per[k] = per[k] || { t: 0, e: 0 }; per[k].t++; if (idx.has(u)) per[k].e++; }
  const sobr = [...idx.keys()].filter(u => !stockItem(u));
  sum.innerHTML = `<div class="card">${deps.map(x => {
    const p = per[x.dep]; const pct = Math.round(p.e * 100 / p.t);
    return `<div class="dep"><div class="t"><b>${esc(x.dep)}</b><span>${fmtNum(p.e)} / ${fmtNum(p.t)} · ${pct}%</span></div><div class="bar"><div style="width:${pct}%"></div></div></div>`;
  }).join('')}<p class="muted">Lecturas fuera del stock: <b>${sobr.length}</b> · Documentos: ${S.docs.length}</p></div>`;

  const sel = $('invDep'); const cur = sel.value;
  sel.innerHTML = '<option value="">Todos</option>' + deps.map(x => `<option ${x.dep === cur ? 'selected' : ''}>${esc(x.dep)}</option>`).join('');
  document.querySelectorAll('#invTabs button').forEach(b => {
    b.classList.toggle('on', b.dataset.tab === S.invTab);
    const n = b.dataset.tab === 'falt' ? Object.keys(S.stock.items).filter(u => !idx.has(u)).length : b.dataset.tab === 'sob' ? sobr.length : Object.keys(S.stock.items).filter(u => idx.has(u)).length;
    b.textContent = { falt: 'Faltantes', sob: 'No en stock', enc: 'Encontrados' }[b.dataset.tab] + ` (${n})`;
  });
  sel.disabled = S.invTab === 'sob';

  const q = norm($('invFilter').value), dep = sel.value;
  let rows = [];
  if (S.invTab === 'sob') {
    rows = sobr.map(u => { const r = idx.get(u)[0]; const x = lecData(r.l); return { u, cls: lecStatus(r.l), sub: [x.crudo, r.doc.nombre, r.l.obs].filter(Boolean).join(' · '), m: x.metros, crudo: x.crudo }; });
  } else {
    const want = S.invTab === 'enc';
    rows = Object.values(S.stock.items).filter(it => idx.has(it.u) === want && (!dep || it.dep === dep))
      .map(it => ({ u: it.u, cls: want ? 'ok' : '', sub: [it.crudo, it.desc, it.dep, it.lote ? 'Lote ' + it.lote : '', want ? '→ ' + idx.get(it.u)[0].doc.nombre : ''].filter(Boolean).join(' · '), m: it.metros, crudo: it.crudo }));
  }
  if (q) rows = rows.filter(r => r.u.includes(q) || norm(r.crudo).includes(q) || norm(r.sub).includes(q));
  rows.sort((a, b) => (a.crudo + a.u).localeCompare(b.crudo + b.u));
  const MAX = 400;
  $('invList').innerHTML = rows.length ? rows.slice(0, MAX).map(r => `<li class="${r.cls}"><div class="main"><div class="u">${esc(r.u)}</div><div class="d">${esc(r.sub)}</div></div><span class="m">${r.m ? esc(r.m) + ' m' : ''}</span></li>`).join('')
    + (rows.length > MAX ? `<div class="more">… y ${rows.length - MAX} más (usá el buscador)</div>` : '')
    : '<div class="empty">Nada para mostrar.</div>';
}
function renderSend() {
  const el = $('sendList');
  el.innerHTML = S.docs.length ? S.docs.map(d => {
    const pend = !d.enviado || d.cambios;
    return `<li><label class="chk grow" style="margin:0"><input type="checkbox" value="${d.id}" ${pend ? 'checked' : ''}>
      <div class="main"><b>${esc(d.nombre)}</b> <span class="muted">(${d.lecturas.length})</span><br>
      ${pend ? (d.enviado ? '<span class="tag pend">cambios sin enviar</span>' : '<span class="tag pend">sin enviar</span>') : `<span class="tag sent">enviado ${fmtShort(d.enviado)}</span>`}</div></label></li>`;
  }).join('') : '<div class="empty">No hay documentos.</div>';
  $('chkFaltWrap').classList.toggle('hidden', !S.stock);
}
function renderAll() {
  renderHeader();
  if (S.view === 'home') { renderStockCard(); renderDocList(); }
  if (S.view === 'doc') renderDoc();
  if (S.view === 'inv') renderInv();
  if (S.view === 'send') renderSend();
}

/* ====================== Navegación ====================== */
function go(view, push = true) {
  if (S.view === 'doc' && view !== 'doc') { Scanner.stop(); updateCamUI(); }
  S.view = view;
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  $('view-' + view).classList.remove('hidden');
  if (view !== 'doc') $('feedback').classList.add('hidden');
  if (push && view !== 'home') history.pushState({ view }, '');
  window.scrollTo(0, 0);
  renderAll();
}
function openDoc(id) {
  S.docId = id;
  $('feedback').classList.add('hidden');
  $('manualInput').value = '';
  go('doc');
}
window.addEventListener('popstate', () => { if (S.view !== 'home') go('home', false); });

/* ====================== Configuración ====================== */
async function settings(first = false) {
  const r = await modal({
    title: first ? 'Bienvenido a TecoScanDos' : 'Configuración',
    html: `${first ? '<p>Configurá este dispositivo una sola vez.</p>' : ''}
      <label>Código de usuario (2 a 8 letras/números, va en los NN y en el archivo)</label>
      <input type="text" name="usuario" value="${esc(S.config.usuario)}" maxlength="8" placeholder="Ej: PM" autocapitalize="characters">
      <label>Nombre</label><input type="text" name="nombre" value="${esc(S.config.nombre)}" placeholder="Ej: Pablo Molina">
      <p class="muted">Próximo NN: NN-${esc(S.config.usuario || 'XX')}-${pad(S.config.nnSeq + 1, 6)}<br>Versión ${APP_VERSION}</p>`,
    buttons: [...(first ? [] : [{ label: 'Cancelar', value: false }]), { label: 'Guardar', value: true, cls: 'primary',
      validate: el => { const v = norm(el.querySelector('[name=usuario]').value); if (!/^[A-Z0-9]{2,8}$/.test(v)) { toast('Código: 2 a 8 letras o números, sin espacios'); return false; } return true; } }],
    dismissValue: false
  });
  if (!r.value) return;
  const nu = norm(r.vals.usuario);
  S.config.usuario = nu;
  S.config.nombre = (r.vals.nombre || '').trim();
  await saveConfig();
  renderAll();
}

/* ====================== Instalación ====================== */
let deferredPrompt = null;
function isStandalone() { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; }
function renderInstallBanner() {
  const b = $('installBanner');
  if (isStandalone()) { b.classList.add('hidden'); return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (deferredPrompt) {
    b.innerHTML = '<b>Instalá TecoScanDos</b> para usarlo sin internet desde la pantalla de inicio.<br><button class="btn primary small" data-act="install">Instalar</button>';
    b.classList.remove('hidden');
  } else if (ios) {
    b.innerHTML = '<b>Para instalar en iPhone/iPad:</b> abrí esta página en <b>Safari</b>, tocá <b>Compartir</b> (□↑) y elegí <b>"Agregar a pantalla de inicio"</b>.';
    b.classList.remove('hidden');
  } else {
    b.innerHTML = '<b>Para instalar:</b> menú del navegador (⋮) → <b>"Instalar app"</b> o <b>"Agregar a pantalla de inicio"</b>.';
    b.classList.remove('hidden');
  }
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; renderInstallBanner(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; renderInstallBanner(); });

/* ====================== Eventos ====================== */
function bind() {
  document.addEventListener('pointerdown', audioUnlock, { once: true });
  window.addEventListener('online', renderHeader);
  window.addEventListener('offline', renderHeader);

  document.body.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'loadStock') $('fileStock').click();
      if (a === 'clearStock') {
        if (await confirmBox('Quitar stock', '<p>Se quita el stock cargado. Los documentos y lecturas <b>no</b> se borran.</p>', 'Quitar', 'solid-danger')) {
          S.stock = null; await saveStock(); renderAll();
        }
      }
      if (a === 'install' && deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; }
      return;
    }
    if (e.target.closest('[data-back]')) { history.length > 1 && S.view !== 'home' ? history.back() : go('home', false); return; }
    const doc = e.target.closest('[data-doc]'); if (doc) { openDoc(doc.dataset.doc); return; }
    const lec = e.target.closest('[data-lec]'); if (lec) { editLectura(lec.dataset.lec); return; }
  });

  $('fileStock').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) await loadStockFile(f);
  });
  $('btnSettings').onclick = () => settings(false);
  $('btnNewDoc').onclick = newDoc;
  $('btnInv').onclick = () => go('inv');
  $('btnSend').onclick = () => go('send');
  $('btnReset').onclick = async () => {
    const pend = S.docs.filter(d => !d.enviado || d.cambios).length;
    const ok = await confirmBox('Nuevo inventario',
      `${pend ? `<p style="color:#c0392b"><b>Hay ${pend} documento(s) sin enviar.</b></p>` : ''}
       <p>Se borran <b>todos los documentos y lecturas</b> y el <b>stock cargado</b>. La numeración de NN continúa.</p><p>¿Seguro?</p>`,
      'Borrar todo', 'solid-danger');
    if (!ok) return;
    S.docs = []; S.stock = null;
    await saveDocs(); await saveStock();
    renderAll(); toast('Listo para un nuevo inventario');
  };
  $('btnCam').onclick = toggleCam;
  $('btnTorch').onclick = toggleTorch;
  $('btnNN').onclick = addNN;
  $('btnDocMenu').onclick = docMenu;
  $('manualForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('manualInput').value;
    $('manualInput').value = '';
    if (norm(v)) processCode(v, 'MANUAL');
  });
  $('invTabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) { S.invTab = b.dataset.tab; renderInv(); } });
  $('invDep').addEventListener('change', renderInv);
  $('invFilter').addEventListener('input', renderInv);
  $('selAll').onclick = () => document.querySelectorAll('#sendList input').forEach(i => { i.checked = true; });
  $('selNone').onclick = () => document.querySelectorAll('#sendList input').forEach(i => { i.checked = false; });
  $('selPend').onclick = () => document.querySelectorAll('#sendList input').forEach(i => { const d = S.docs.find(x => x.id === i.value); i.checked = !!d && (!d.enviado || d.cambios); });
  $('btnShare').onclick = () => doExport(true);
  $('btnDownload').onclick = () => doExport(false);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && Scanner.active) { Scanner.stop(); updateCamUI(); }
  });
}

/* ====================== Inicio ====================== */
async function init() {
  bind();
  try {
    const [cfg, stock, docs] = await Promise.all([DB.get('config'), DB.get('stock'), DB.get('docs')]);
    if (cfg) S.config = Object.assign(S.config, cfg);
    if (stock) S.stock = stock;
    if (docs) S.docs = docs;
  } catch (e) {
    await modal({ title: 'Error', html: `<p>No se pudo abrir el almacenamiento del dispositivo: ${esc(e.message || e)}</p>` });
  }
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(() => {}); }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  renderInstallBanner();
  go('home', false);
  if (!S.config.usuario) settings(true);
}
init();
