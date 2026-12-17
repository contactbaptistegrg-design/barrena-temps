// Éditeurs de plans plein écran : vue de dessus (traits redressés, cotes, angles) et plans de face.
import {
  C, ITEM_TYPES, nid, dist, normDeg, nSegs, segPts, segLen, dirDeg, contourOf, vertexAngle, angleEditable,
  setLen, setVertexAngle, reverseContour, delSeg, itemPos, elevInfo, fitTop, fitElev,
  toScreen, toWorld, eToScreen, eToWorld, drawTop, drawElev,
} from './plan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
const r5 = (n) => Math.round(n / 5) * 5;
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };

// ---------- petite fenêtre de saisie ----------
function sheet(host, { title, info, fields = [], actions = [] }) {
  return new Promise((resolve) => {
    const m = document.createElement('div');
    m.className = 'ed-sheet';
    m.innerHTML = `<div class="ed-sheet-in" role="dialog">
      <h3>${esc(title)}</h3>${info ? `<p class="muted small">${esc(info)}</p>` : ''}
      ${fields.map((f) => `<label class="field">${esc(f.label)}${f.type === 'select'
        ? `<select data-f="${f.id}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        : `<input data-f="${f.id}" type="${f.type === 'number' ? 'text' : 'text'}" ${f.type === 'number' ? 'inputmode="decimal"' : ''} autocomplete="off" value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}">`}</label>`).join('')}
      <div class="ed-actions">${actions.map((a) => `<button class="btn ${a.kind === 'primary' ? '' : a.kind === 'danger' ? 'danger' : 'ghost'} sm" data-a="${a.id}">${esc(a.label)}</button>`).join('')}</div></div>`;
    host.appendChild(m);
    const read = () => {
      const vals = {};
      m.querySelectorAll('[data-f]').forEach((el) => {
        const f = fields.find((x) => x.id === el.dataset.f);
        vals[f.id] = f.type === 'number' ? num(el.value) : el.value;
      });
      return vals;
    };
    const done = (act) => { const vals = read(); m.remove(); resolve({ act, vals }); };
    m.addEventListener('click', (e) => {
      if (e.target === m) return done(null);
      const a = e.target.closest('[data-a]');
      if (a) done(a.dataset.a);
    });
    m.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const p = actions.find((a) => a.kind === 'primary'); if (p) done(p.id); } });
    const first = m.querySelector('input'); if (first) setTimeout(() => { first.focus(); first.select(); }, 30);
  });
}

// ---------- scène : canvas, zoom/déplacement à deux doigts, traits ----------
function createStage(title) {
  const el = document.createElement('div');
  el.className = 'ed';
  el.innerHTML = `<div class="ed-top"><button class="btn ghost sm" data-x="undo">↶ Annuler</button><b class="ed-title">${esc(title)}</b><button class="btn sm" data-x="done">Terminé</button></div>
    <div class="ed-tools"></div><div class="ed-stage"><canvas></canvas></div><div class="ed-quick" hidden></div>`;
  document.body.appendChild(el);
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  const st = { el, cv, ctx, W: 300, H: 300, view: { s: 0.1, ox: 150, oy: 150 }, tools: el.querySelector('.ed-tools'), quick: el.querySelector('.ed-quick'), manual: false, refit: null, redraw() {}, onStroke() {}, onTap() {}, onPreview: null, onClose() {} };
  st.resize = () => {
    const r = cv.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    st.W = Math.max(200, Math.floor(r.width)); st.H = Math.max(200, Math.floor(r.height));
    cv.width = st.W * dpr; cv.height = st.H * dpr; cv.style.width = st.W + 'px'; cv.style.height = st.H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!st.manual && st.refit) st.refit();
    st.redraw();
  };
  const ro = new ResizeObserver(() => st.resize());
  ro.observe(cv.parentElement);
  st.close = () => { ro.disconnect(); el.remove(); st.onClose(); };

  const ptrs = new Map();
  let stroke = null, pinch = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    ptrs.set(e.pointerId, pos(e));
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v: { ...st.view } };
      stroke = null; st.onPreview && st.onPreview(null); st.redraw();
    } else if (ptrs.size === 1) stroke = { pts: [pos(e)] };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, pos(e));
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.max(0.004, Math.min(2, pinch.v.s * (d / pinch.d)));
      const f = s / pinch.v.s;
      st.view = { s, ox: c.x - (pinch.c.x - pinch.v.ox) * f, oy: c.y - (pinch.c.y - pinch.v.oy) * f };
      st.manual = true;
      st.redraw();
    } else if (stroke) {
      stroke.pts.push(pos(e));
      st.onPreview && st.onPreview(stroke.pts[0], pos(e));
    }
  });
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = pos(e);
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) pinch = null; return; }
    if (!stroke) return;
    const s = stroke; stroke = null;
    st.onPreview && st.onPreview(null);
    const a = s.pts[0];
    if (e.type === 'pointercancel') { st.redraw(); return; }
    if (Math.hypot(p.x - a.x, p.y - a.y) < 12) st.onTap(p);
    else st.onStroke(a, p, s.pts);
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = pos(e), f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const s = Math.max(0.004, Math.min(2, st.view.s * f));
    const k = s / st.view.s;
    st.view = { s, ox: p.x - (p.x - st.view.ox) * k, oy: p.y - (p.y - st.view.oy) * k };
    st.manual = true;
    st.redraw();
  }, { passive: false });

  st.askQuick = ({ label, fields, ok }) => {
    st.quick.hidden = false;
    st.quick.innerHTML = `<span>${esc(label)}</span>${fields.map((f) => `<input data-q="${f.id}" inputmode="decimal" autocomplete="off" placeholder="${esc(f.placeholder || '')}" value="${esc(f.value ?? '')}">`).join('')}<button class="btn sm" data-q-ok>OK</button><button class="btn ghost sm" data-q-no>Passer</button>`;
    const apply = () => {
      const vals = {};
      st.quick.querySelectorAll('[data-q]').forEach((i) => { vals[i.dataset.q] = num(i.value); });
      st.quick.hidden = true; st.quick.innerHTML = '';
      ok(vals);
    };
    st.quick.querySelector('[data-q-ok]').onclick = apply;
    st.quick.querySelector('[data-q-no]').onclick = () => { st.quick.hidden = true; st.quick.innerHTML = ''; };
    st.quick.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') apply(); }));
    const f = st.quick.querySelector('input'); if (f) setTimeout(() => f.focus(), 30);
  };
  st.hideQuick = () => { st.quick.hidden = true; st.quick.innerHTML = ''; };
  return st;
}

function undoStack(plan, onChange, st) {
  const stack = [];
  return {
    push() { stack.push(JSON.stringify(plan)); if (stack.length > 40) stack.shift(); },
    pop(after) {
      if (!stack.length) return;
      const s = JSON.parse(stack.pop());
      plan.contours = s.contours; plan.items = s.items; plan.elevs = s.elevs;
      st.hideQuick(); after && after(); onChange(); st.redraw();
    },
  };
}

const distSeg = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

// =============== VUE DE DESSUS ===============
export function openTopEditor({ plan, ceilingH = 2500, onChange = () => {} }) {
  const st = createStage('Pièce · vue de dessus');
  let mode = 'abs', sel = null, last = null, preview = null;
  const U = undoStack(plan, onChange, st);
  const chip = (id, label, on) => `<button class="ed-chip ${on ? 'on' : ''}" data-m="${id}">${label}</button>`;
  const tools = () => {
    st.tools.innerHTML = `<span class="ed-lab">Angle</span>${chip('abs', 'Libre', mode === 'abs')}${[90, 135, 120, 60, 180].map((a) => chip(a, a + '°', mode === a)).join('')}${chip('man', typeof mode === 'number' && ![90, 135, 120, 60, 180].includes(mode) ? mode + '°' : 'Manuel', typeof mode === 'number' && ![90, 135, 120, 60, 180].includes(mode))}<span class="ed-sp"></span><button class="ed-chip" data-m="fit">Ajuster</button><button class="ed-chip" data-m="zin">＋</button><button class="ed-chip" data-m="zout">－</button>`;
  };
  tools();
  const redraw = () => drawTop(st.ctx, plan, st.view, { W: st.W, H: st.H, sel, preview, grid: true });
  st.redraw = redraw;
  st.refit = () => { st.view = fitTop(plan, st.W, st.H); };
  const fit = () => { st.manual = false; st.refit(); redraw(); };
  st.resize();
  if (plan.contours.length) fit();
  const zoom = (f) => { st.manual = true; const c = { x: st.W / 2, y: st.H / 2 }; const s = Math.max(0.004, Math.min(2, st.view.s * f)); const k = s / st.view.s; st.view = { s, ox: c.x - (c.x - st.view.ox) * k, oy: c.y - (c.y - st.view.oy) * k }; redraw(); };

  st.tools.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const m = b.dataset.m;
    if (m === 'fit') return fit();
    if (m === 'zin') return zoom(1.3);
    if (m === 'zout') return zoom(1 / 1.3);
    if (m === 'abs') mode = 'abs';
    else if (m === 'man') {
      const r = await sheet(st.el, { title: 'Angle manuel', info: 'Angle intérieur entre le mur précédent et le suivant (de 10 à 180°).', fields: [{ id: 'a', label: 'Angle (°)', type: 'number', value: typeof mode === 'number' ? mode : '' }], actions: [{ id: 'ok', label: 'Utiliser', kind: 'primary' }, { id: 'no', label: 'Annuler', kind: 'ghost' }] });
      if (r.act === 'ok' && r.vals.a >= 10 && r.vals.a <= 180) mode = Math.round(r.vals.a * 2) / 2;
    } else mode = Number(m);
    tools();
  });
  st.el.querySelector('[data-x=undo]').onclick = () => U.pop(() => { last = null; sel = null; });
  st.el.querySelector('[data-x=done]').onclick = () => { st.close(); };

  st.onPreview = (a, b) => { preview = a ? { a, b } : null; redraw(); };

  const endpoint = (sp) => {
    let best = null, bd = 22;
    for (const c of plan.contours) {
      if (c.closed) continue;
      for (const idx of [0, c.pts.length - 1]) {
        const p = toScreen(st.view, c.pts[idx]); const d = Math.hypot(p.x - sp.x, p.y - sp.y);
        if (d < bd) { bd = d; best = { c, idx }; }
      }
    }
    return best;
  };

  st.onStroke = (a, b) => {
    U.push();
    const sn = endpoint(a);
    let c = null, start;
    if (sn) { c = sn.c; if (sn.idx === 0) reverseContour(plan, c); start = c.pts[c.pts.length - 1]; } else start = toWorld(st.view, a);
    // fermeture : la fin du trait retombe sur le premier point
    if (c && c.pts.length >= 3) {
      const p0 = toScreen(st.view, c.pts[0]);
      if (Math.hypot(p0.x - b.x, p0.y - b.y) < 26) { c.closed = true; c.lens.push(null); last = { c, i: c.lens.length - 1 }; st.redraw(); afterDraw(); onChange(); return; }
    }
    const B = toWorld(st.view, b);
    const raw = deg(Math.atan2(B.y - start.y, B.x - start.x));
    const n = c ? c.pts.length : 0;
    const prev = c && n >= 2 ? deg(Math.atan2(c.pts[n - 1].y - c.pts[n - 2].y, c.pts[n - 1].x - c.pts[n - 2].x)) : null;
    let cand = [];
    if (mode !== 'abs' && prev != null) { const t = 180 - mode; cand = t === 0 ? [prev] : [prev + t, prev - t]; }
    else { for (let k = -180; k <= 180; k += 45) cand.push(k); if (prev != null) cand.push(prev, prev + 90, prev - 90); }
    const ang = cand.reduce((best, v) => (Math.abs(normDeg(raw - v)) < Math.abs(normDeg(raw - best)) ? v : best), cand[0]);
    const mm = Math.hypot(B.x - start.x, B.y - start.y);
    const L = Math.max(100, Math.round(mm / 10) * 10);
    const end = { x: start.x + L * Math.cos(rad(ang)), y: start.y + L * Math.sin(rad(ang)) };
    if (!c) { c = { id: nid('c'), pts: [{ x: start.x, y: start.y }], lens: [], closed: false }; plan.contours.push(c); }
    c.pts.push(end); c.lens.push(null);
    last = { c, i: c.lens.length - 1 };
    const sp = toScreen(st.view, end);
    if (sp.x < 30 || sp.y < 30 || sp.x > st.W - 30 || sp.y > st.H - 30) { st.manual = false; st.refit(); }
    redraw(); afterDraw(); onChange();
  };

  function afterDraw() {
    if (!last) return;
    const { c, i } = last;
    st.askQuick({
      label: `Mur ${i + 1} · cote réelle (mm)`, fields: [{ id: 'L', placeholder: 'ex. 3450' }],
      ok: (v) => { if (v.L > 0) { U.push(); setLen(c, i, Math.round(v.L)); fit(); onChange(); } },
    });
  }

  function hit(p) {
    let best = null, bd = 16;
    for (const it of plan.items) { const ps = itemPos(plan, it); if (!ps) continue; const s = toScreen(st.view, ps); const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < 14 && d < bd) { bd = d; best = { kind: 'item', it }; } }
    if (best) return best;
    bd = 14;
    for (const c of plan.contours) c.pts.forEach((q, j) => { const s = toScreen(st.view, q); const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; best = { kind: 'vertex', c, i: j }; } });
    if (best) return best;
    bd = 16;
    for (const c of plan.contours) for (let i = 0; i < nSegs(c); i++) { const [a, b] = segPts(c, i).map((q) => toScreen(st.view, q)); const d = distSeg(p, a, b); if (d < bd) { bd = d; best = { kind: 'seg', c, i }; } }
    return best;
  }

  st.onTap = async (p) => {
    const h = hit(p);
    st.hideQuick();
    if (!h) { sel = null; return redraw(); }
    if (h.kind === 'seg') {
      sel = { kind: 'seg', c: h.c.id, i: h.i }; redraw();
      const c = h.c, i = h.i;
      const r = await sheet(st.el, {
        title: `Mur ${i + 1}`, info: 'La cote réelle (mm) déplace le reste de la pièce sans toucher aux autres cotes.',
        fields: [{ id: 'L', label: 'Cote réelle (mm)', type: 'number', value: c.lens[i] ?? '', placeholder: `~${segLen(c, i)}` }],
        actions: [{ id: 'ok', label: 'Enregistrer la cote', kind: 'primary' }, { id: 'item', label: '+ Porte, fenêtre, prise…', kind: 'ghost' }, { id: 'face', label: 'Dessiner de face ▸', kind: 'ghost' }, { id: 'del', label: 'Supprimer ce mur', kind: 'danger' }, { id: 'no', label: 'Fermer', kind: 'ghost' }],
      });
      if (r.act === 'ok' && r.vals.L > 0) { U.push(); setLen(c, i, Math.round(r.vals.L)); fit(); onChange(); }
      else if (r.act === 'del') { U.push(); delSeg(plan, c, i); fit(); onChange(); }
      else if (r.act === 'item') await addItem(c, i);
      else if (r.act === 'face') {
        let e = plan.elevs.find((x) => x.c === c.id && x.from === i && x.n === 1);
        if (!e) { U.push(); e = { id: nid('e'), c: c.id, from: i, n: 1, H: ceilingH || 2500, els: [] }; plan.elevs.push(e); onChange(); }
        openElevEditor({ plan, elevId: e.id, onChange });
      }
      sel = null; redraw(); return;
    }
    if (h.kind === 'vertex') {
      sel = { kind: 'vertex', c: h.c.id, i: h.i }; redraw();
      const c = h.c, k = h.i, ed = angleEditable(c, k);
      const r = await sheet(st.el, {
        title: `Angle : ${Math.round(vertexAngle(c, k) * 2) / 2}°`, info: ed ? 'Les murs suivants pivotent autour de ce point.' : 'Cet angle découle des murs voisins (début ou fin de la chaîne).',
        fields: ed ? [{ id: 'a', label: 'Nouvel angle (°)', type: 'number', value: Math.round(vertexAngle(c, k) * 2) / 2 }] : [],
        actions: [...(ed ? [{ id: 'ok', label: 'Appliquer', kind: 'primary' }] : []), { id: 'no', label: 'Fermer', kind: 'ghost' }],
      });
      if (r.act === 'ok' && r.vals.a >= 10 && r.vals.a <= 180) { U.push(); setVertexAngle(c, k, r.vals.a); fit(); onChange(); }
      sel = null; redraw(); return;
    }
    if (h.kind === 'item') {
      const it = h.it, t = ITEM_TYPES[it.type];
      const r = await sheet(st.el, {
        title: t.label, info: 'Distance mesurée depuis le début du mur (point de départ du trait).',
        fields: [{ id: 'd', label: 'Distance depuis le début du mur (mm)', type: 'number', value: it.d }, { id: 'w', label: 'Largeur (mm)', type: 'number', value: it.w }, { id: 'h', label: 'Hauteur (mm)', type: 'number', value: it.h }, { id: 'sill', label: 'Hauteur du bas depuis le sol / allège (mm)', type: 'number', value: it.sill }],
        actions: [{ id: 'ok', label: 'Enregistrer', kind: 'primary' }, { id: 'del', label: 'Supprimer', kind: 'danger' }, { id: 'no', label: 'Fermer', kind: 'ghost' }],
      });
      if (r.act === 'ok') { U.push(); Object.assign(it, { d: Math.max(0, r.vals.d ?? it.d), w: r.vals.w > 0 ? r.vals.w : it.w, h: r.vals.h > 0 ? r.vals.h : it.h, sill: r.vals.sill ?? it.sill }); onChange(); }
      else if (r.act === 'del') { U.push(); plan.items = plan.items.filter((x) => x !== it); onChange(); }
      redraw();
    }
  };

  async function addItem(c, i) {
    const r = await sheet(st.el, {
      title: 'Ajouter un élément', info: 'Les dimensions par défaut se modifient ensuite en touchant l\'élément.',
      fields: [{ id: 'type', label: 'Type', type: 'select', value: 'door', options: Object.entries(ITEM_TYPES).map(([k, t]) => [k, t.label]) }, { id: 'd', label: 'Distance depuis le début du mur (mm)', type: 'number', placeholder: 'milieu du mur' }, { id: 'w', label: 'Largeur (mm)', type: 'number', placeholder: 'par défaut' }],
      actions: [{ id: 'ok', label: 'Ajouter', kind: 'primary' }, { id: 'no', label: 'Annuler', kind: 'ghost' }],
    });
    if (r.act !== 'ok') return;
    const t = ITEM_TYPES[r.vals.type] || ITEM_TYPES.door;
    const w = r.vals.w > 0 ? r.vals.w : t.w;
    const L = segLen(c, i);
    U.push();
    plan.items.push({ id: nid('it'), type: r.vals.type, c: c.id, s: i, d: r.vals.d != null ? Math.max(0, r.vals.d) : Math.max(0, Math.round((L - w) / 2)), w, h: t.h, sill: t.sill });
    onChange(); redraw();
  }
  return st;
}

// =============== PLAN DE FACE ===============
export function openElevEditor({ plan, elevId, onChange = () => {} }) {
  let e = plan.elevs.find((x) => x.id === elevId);
  if (!e) return null;
  const st = createStage('Plan de face');
  const U = undoStack(plan, onChange, st);
  let tool = 'line', sel = null, preview = null;
  const info = () => elevInfo(plan, e);
  const tools = () => {
    const i = info();
    st.tools.innerHTML = `${[['line', 'Trait'], ['rect', 'Rectangle'], ['text', 'Texte']].map(([k, l]) => `<button class="ed-chip ${tool === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}<span class="ed-sp"></span><button class="ed-chip" data-t="nm">− mur</button><button class="ed-chip" data-t="np">+ mur</button><button class="ed-chip" data-t="H">H ${e.H} ✎</button><button class="ed-chip" data-t="fit">Ajuster</button>
      <div class="ed-info">${i ? `Développé ${i.W} mm · projeté ${i.proj} mm · ${i.segs.length} mur${i.segs.length > 1 ? 's' : ''}${i.notes.length ? ' · ' + i.notes.map((n) => n.txt).join(' · ') : ''}` : ''}</div>`;
  };
  const redraw = () => drawElev(st.ctx, plan, e, st.view, { W: st.W, H: st.H, sel, preview });
  st.redraw = redraw;
  st.refit = () => { const i = info(); if (i) st.view = fitElev(i, e, st.W, st.H); };
  const fit = () => { st.manual = false; st.refit(); tools(); redraw(); };
  st.resize(); fit();

  const magnets = () => {
    const i = info(), m = [];
    if (!i) return m;
    [0, i.W].forEach((x) => [0, e.H].forEach((y) => m.push({ x, y })));
    i.segs.forEach((s) => { m.push({ x: s.x1, y: 0 }, { x: s.x1, y: e.H }); });
    i.items.forEach(({ it, x }) => { m.push({ x, y: it.sill }, { x: x + it.w, y: it.sill }, { x, y: it.sill + it.h }, { x: x + it.w, y: it.sill + it.h }); });
    e.els.forEach((el) => {
      if (el.k === 'line') m.push({ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 });
      if (el.k === 'rect') m.push({ x: el.x, y: el.y }, { x: el.x + el.w, y: el.y }, { x: el.x, y: el.y + el.h }, { x: el.x + el.w, y: el.y + el.h });
    });
    return m;
  };
  const snapPt = (sp) => {
    const w = eToWorld(st.view, sp);
    let best = null, bd = 14;
    for (const m of magnets()) { const s = eToScreen(st.view, m); const d = Math.hypot(s.x - sp.x, s.y - sp.y); if (d < bd) { bd = d; best = m; } }
    return best ? { x: best.x, y: best.y, magnet: true } : { x: r5(w.x), y: r5(w.y) };
  };
  const nearCoord = (axis, v, sp) => { // aimante une coordonnée sur un point voisin
    let best = v, bd = 14 / st.view.s;
    for (const m of magnets()) { const d = Math.abs(m[axis] - v); if (d < bd) { bd = d; best = m[axis]; } }
    return best;
  };

  st.tools.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-t]'); if (!b) return;
    const t = b.dataset.t;
    if (['line', 'rect', 'text'].includes(t)) { tool = t; st.hideQuick(); tools(); return; }
    if (t === 'fit') return fit();
    if (t === 'nm' || t === 'np') {
      const c = contourOf(plan, e.c), ns = nSegs(c);
      const max = c.closed ? ns : ns - e.from;
      const n = Math.max(1, Math.min(max, (e.n || 1) + (t === 'np' ? 1 : -1)));
      if (n !== e.n) { U.push(); e.n = n; onChange(); fit(); }
      return;
    }
    if (t === 'H') {
      const r = await sheet(st.el, { title: 'Hauteur sous plafond', fields: [{ id: 'H', label: 'Hauteur (mm)', type: 'number', value: e.H }], actions: [{ id: 'ok', label: 'Enregistrer', kind: 'primary' }, { id: 'no', label: 'Annuler', kind: 'ghost' }] });
      if (r.act === 'ok' && r.vals.H >= 500) { U.push(); e.H = Math.round(r.vals.H); onChange(); fit(); }
    }
  });
  st.el.querySelector('[data-x=undo]').onclick = () => U.pop(() => { sel = null; e = plan.elevs.find((x) => x.id === elevId); if (!e) { st.close(); return; } fit(); });
  st.el.querySelector('[data-x=done]').onclick = () => st.close();
  st.onPreview = (a, b) => {
    if (!a) preview = null; else if (tool === 'rect') preview = { rect: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) } }; else preview = { a, b };
    redraw();
  };

  st.onStroke = (a, b) => {
    if (tool === 'text') return;
    U.push();
    if (tool === 'rect') {
      const A = snapPt(a), B = snapPt(b);
      const x = Math.min(A.x, B.x), y = Math.min(A.y, B.y), w = Math.abs(B.x - A.x), h = Math.abs(B.y - A.y);
      if (w < 20 || h < 20) return;
      const el = { id: nid('el'), k: 'rect', x, y, w, h, name: '' };
      e.els.push(el); onChange(); redraw();
      st.askQuick({ label: 'Rectangle · largeur / hauteur (mm)', fields: [{ id: 'w', value: w }, { id: 'h', value: h }], ok: (v) => { U.push(); if (v.w > 0) el.w = Math.round(v.w); if (v.h > 0) el.h = Math.round(v.h); onChange(); redraw(); } });
      return;
    }
    const A = snapPt(a);
    const Bw = eToWorld(st.view, b);
    let ang = Math.round(deg(Math.atan2(Bw.y - A.y, Bw.x - A.x)) / 45) * 45;
    const len = Math.hypot(Bw.x - A.x, Bw.y - A.y);
    let B;
    if (ang % 90 === 0) {
      const horiz = ang === 0 || Math.abs(ang) === 180;
      B = horiz ? { x: nearCoord('x', r5(Bw.x), b), y: A.y } : { x: A.x, y: nearCoord('y', r5(Bw.y), b) };
    } else B = { x: A.x + r5(len) * Math.cos(rad(ang)) / 1, y: A.y + r5(len) * Math.sin(rad(ang)) };
    if (Math.hypot(B.x - A.x, B.y - A.y) < 20) return;
    const el = { id: nid('el'), k: 'line', x1: A.x, y1: A.y, x2: Math.round(B.x), y2: Math.round(B.y) };
    e.els.push(el); onChange(); redraw();
    st.askQuick({ label: 'Trait · cote réelle (mm)', fields: [{ id: 'L', value: Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1)) }], ok: (v) => {
      if (!(v.L > 0)) return;
      U.push();
      const cur = Math.hypot(el.x2 - el.x1, el.y2 - el.y1) || 1;
      el.x2 = Math.round(el.x1 + ((el.x2 - el.x1) / cur) * v.L); el.y2 = Math.round(el.y1 + ((el.y2 - el.y1) / cur) * v.L); onChange(); redraw();
    } });
  };

  const hit = (p) => {
    const i = info();
    for (const el of [...e.els].reverse()) {
      if (el.k === 'line') { const a = eToScreen(st.view, { x: el.x1, y: el.y1 }), b = eToScreen(st.view, { x: el.x2, y: el.y2 }); if (distSeg(p, a, b) < 14) return { kind: 'el', el }; }
      if (el.k === 'rect') { const a = eToScreen(st.view, { x: el.x, y: el.y }), b = eToScreen(st.view, { x: el.x + el.w, y: el.y + el.h }); if (p.x >= a.x - 8 && p.x <= b.x + 8 && p.y >= b.y - 8 && p.y <= a.y + 8) return { kind: 'el', el }; }
      if (el.k === 'text') { const s = eToScreen(st.view, el); if (Math.abs(s.x - p.x) < 50 && Math.abs(s.y - p.y) < 16) return { kind: 'el', el }; }
    }
    if (i) for (const { it, x } of i.items) { const a = eToScreen(st.view, { x, y: it.sill }), b = eToScreen(st.view, { x: x + it.w, y: it.sill + it.h }); if (p.x >= a.x - 10 && p.x <= b.x + 10 && p.y >= b.y - 10 && p.y <= a.y + 10) return { kind: 'item', it }; }
    return null;
  };

  st.onTap = async (p) => {
    st.hideQuick();
    if (tool === 'text' && !hit(p)) {
      const r = await sheet(st.el, { title: 'Texte', fields: [{ id: 't', label: 'Texte à poser', value: '' }], actions: [{ id: 'ok', label: 'Poser', kind: 'primary' }, { id: 'no', label: 'Annuler', kind: 'ghost' }] });
      if (r.act === 'ok' && r.vals.t.trim()) { U.push(); const w = snapPt(p); e.els.push({ id: nid('el'), k: 'text', x: w.x, y: w.y, txt: r.vals.t.trim() }); onChange(); redraw(); }
      return;
    }
    const h = hit(p);
    if (!h) { sel = null; return redraw(); }
    if (h.kind === 'item') {
      sel = { kind: 'item', id: h.it.id }; redraw();
      const it = h.it, t = ITEM_TYPES[it.type];
      const r = await sheet(st.el, { title: t.label, info: 'Cet élément vient du plan de dessus.', fields: [{ id: 'd', label: 'Distance depuis le début du mur (mm)', type: 'number', value: it.d }, { id: 'w', label: 'Largeur (mm)', type: 'number', value: it.w }, { id: 'h', label: 'Hauteur (mm)', type: 'number', value: it.h }, { id: 'sill', label: 'Hauteur du bas depuis le sol (mm)', type: 'number', value: it.sill }], actions: [{ id: 'ok', label: 'Enregistrer', kind: 'primary' }, { id: 'del', label: 'Supprimer', kind: 'danger' }, { id: 'no', label: 'Fermer', kind: 'ghost' }] });
      if (r.act === 'ok') { U.push(); Object.assign(it, { d: Math.max(0, r.vals.d ?? it.d), w: r.vals.w > 0 ? r.vals.w : it.w, h: r.vals.h > 0 ? r.vals.h : it.h, sill: r.vals.sill ?? it.sill }); onChange(); }
      else if (r.act === 'del') { U.push(); plan.items = plan.items.filter((x) => x !== it); onChange(); }
      sel = null; redraw(); return;
    }
    const el = h.el;
    sel = { kind: 'el', id: el.id }; redraw();
    let fields, apply;
    if (el.k === 'line') {
      fields = [{ id: 'L', label: 'Longueur réelle (mm)', type: 'number', value: Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1)) }, { id: 'txt', label: 'Texte de cote (option)', value: el.txt || '' }];
      apply = (v) => { if (v.L > 0) { const cur = Math.hypot(el.x2 - el.x1, el.y2 - el.y1) || 1; el.x2 = Math.round(el.x1 + ((el.x2 - el.x1) / cur) * v.L); el.y2 = Math.round(el.y1 + ((el.y2 - el.y1) / cur) * v.L); } el.txt = (v.txt || '').trim(); };
    } else if (el.k === 'rect') {
      fields = [{ id: 'w', label: 'Largeur (mm)', type: 'number', value: el.w }, { id: 'h', label: 'Hauteur (mm)', type: 'number', value: el.h }, { id: 'x', label: 'Position depuis la gauche (mm)', type: 'number', value: el.x }, { id: 'y', label: 'Hauteur du bas depuis le sol (mm)', type: 'number', value: el.y }, { id: 'name', label: 'Nom (ex. caisson haut)', value: el.name || '' }];
      apply = (v) => { if (v.w > 0) el.w = Math.round(v.w); if (v.h > 0) el.h = Math.round(v.h); if (v.x != null) el.x = Math.round(v.x); if (v.y != null) el.y = Math.round(v.y); el.name = (v.name || '').trim(); };
    } else {
      fields = [{ id: 't', label: 'Texte', value: el.txt }];
      apply = (v) => { if ((v.t || '').trim()) el.txt = v.t.trim(); };
    }
    const r = await sheet(st.el, { title: el.k === 'line' ? 'Trait' : el.k === 'rect' ? 'Rectangle' : 'Texte', fields, actions: [{ id: 'ok', label: 'Enregistrer', kind: 'primary' }, { id: 'del', label: 'Supprimer', kind: 'danger' }, { id: 'no', label: 'Fermer', kind: 'ghost' }] });
    if (r.act === 'ok') { U.push(); apply(r.vals); onChange(); }
    else if (r.act === 'del') { U.push(); e.els = e.els.filter((x) => x !== el); onChange(); }
    sel = null; redraw();
  };
  return st;
}
