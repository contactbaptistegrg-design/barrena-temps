// Plans : modèle + rendu (vue de dessus et élévations). Aucune dépendance DOM, sauf les canvas passés en paramètre.
// Unités : millimètres. Repère de la vue de dessus : x vers la droite, y vers le bas. Élévation : x depuis la gauche, y depuis le sol (vers le haut).

export const C = { ink: '#261D18', brown: '#8B5E34', bronze: '#9C7A54', tint: '#FBF1DE', line: '#DCC9B8', muted: '#7A6A5E', err: '#A33A2B', white: '#fff', grid: '#F1E7DD' };

export const ITEM_TYPES = {
  door: { label: 'Porte', letter: 'P', w: 800, h: 2040, sill: 0, color: '#3F6E8C' },
  window: { label: 'Fenêtre', letter: 'F', w: 1200, h: 1200, sill: 900, color: '#4E8A6B' },
  outlet: { label: 'Prise / interrupteur', letter: 'E', w: 80, h: 80, sill: 300, color: '#B8860B' },
  water: { label: 'Eau (arrivée / évacuation)', letter: 'O', w: 100, h: 100, sill: 500, color: '#2E7DB5' },
  rad: { label: 'Radiateur', letter: 'R', w: 800, h: 600, sill: 150, color: '#B5533C' },
  duct: { label: 'Gaine / conduit', letter: 'G', w: 200, h: 2500, sill: 0, color: '#6B6B6B' },
};

let _n = 0;
export const nid = (p = 'i') => p + Date.now().toString(36) + (_n++).toString(36);
export const newPlan = () => ({ contours: [], items: [], elevs: [] });

const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
export const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const normDeg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
export const fmtMm = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

// ---------- géométrie des contours ----------
export const nSegs = (c) => (c.closed ? c.pts.length : c.pts.length - 1);
export const segPts = (c, i) => [c.pts[i], c.pts[(i + 1) % c.pts.length]];
export const geomLen = (c, i) => { const [a, b] = segPts(c, i); return dist(a, b); };
export const typedLen = (c, i) => c.lens[i] != null;
export const segLen = (c, i) => (c.lens[i] != null ? c.lens[i] : Math.round(geomLen(c, i) / 10) * 10);
export const dirDeg = (c, i) => { const [a, b] = segPts(c, i); return deg(Math.atan2(b.y - a.y, b.x - a.x)); };
export const contourOf = (plan, id) => plan.contours.find((c) => c.id === id);

export function vertexAngle(c, k) {
  const n = c.pts.length, p = c.pts[k], a = c.pts[(k - 1 + n) % n], b = c.pts[(k + 1) % n];
  const v1 = { x: a.x - p.x, y: a.y - p.y }, v2 = { x: b.x - p.x, y: b.y - p.y };
  const d = (v1.x * v2.x + v1.y * v2.y) / ((Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)) || 1);
  return deg(Math.acos(Math.max(-1, Math.min(1, d))));
}
export const angleEditable = (c, k) => k >= 1 && k <= c.pts.length - 2;

// Fixe la longueur d'un mur : le reste de la chaîne est décalé tel quel (les autres cotes et angles ne bougent pas).
export function setLen(c, i, L) {
  if (i < c.pts.length - 1) {
    const [a, b] = segPts(c, i);
    const g = dist(a, b) || 1;
    const dx = ((b.x - a.x) / g) * (L - g), dy = ((b.y - a.y) / g) * (L - g);
    for (let k = i + 1; k < c.pts.length; k++) { c.pts[k].x += dx; c.pts[k].y += dy; }
  }
  c.lens[i] = L;
}

// Fixe l'angle intérieur en un sommet : le reste de la chaîne pivote autour du sommet.
export function setVertexAngle(c, k, theta) {
  if (!angleEditable(c, k)) return false;
  const cur = normDeg(dirDeg(c, k) - dirDeg(c, k - 1));
  const sign = cur >= 0 ? 1 : -1;
  const r = rad(sign * (180 - theta) - cur);
  const p = c.pts[k], cs = Math.cos(r), sn = Math.sin(r);
  for (let j = k + 1; j < c.pts.length; j++) {
    const dx = c.pts[j].x - p.x, dy = c.pts[j].y - p.y;
    c.pts[j] = { x: p.x + cs * dx - sn * dy, y: p.y + sn * dx + cs * dy };
  }
  return true;
}

export function closureGap(c) {
  if (!c.closed || c.pts.length < 3) return null;
  const i = c.pts.length - 1;
  return c.lens[i] != null ? Math.round(Math.abs(geomLen(c, i) - c.lens[i])) : null;
}

// Inverse le sens d'un contour ouvert (pour prolonger par son début) en gardant les éléments au bon endroit.
export function reverseContour(plan, c) {
  const ns = nSegs(c);
  plan.items.forEach((it) => {
    if (it.c !== c.id || it.s >= ns) return;
    it.d = Math.max(0, segLen(c, it.s) - it.d - it.w);
    it.s = ns - 1 - it.s;
  });
  plan.elevs = plan.elevs.filter((e) => e.c !== c.id);
  c.pts.reverse();
  c.lens.reverse();
}

// Supprime un mur : coupe la chaîne en deux, ou ouvre un contour fermé. Les éléments et faces liés sont adaptés.
export function delSeg(plan, c, i) {
  const n = c.pts.length;
  plan.elevs = plan.elevs.filter((e) => e.c !== c.id);
  const mine = plan.items.filter((it) => it.c === c.id);
  plan.items = plan.items.filter((it) => it.c !== c.id);
  const keep = [];
  if (c.closed) {
    // le contour s'ouvre : il recommence juste après le mur supprimé
    const order = []; for (let k = 1; k < n; k++) order.push((i + k) % n);
    const oldLens = c.lens.slice();
    c.pts = [...order.map((j) => c.pts[j]), c.pts[i]];
    c.lens = order.map((j) => oldLens[j]);
    c.closed = false;
    mine.forEach((it) => { if (it.s !== i) keep.push({ ...it, s: (it.s - (i + 1) + n) % n }); });
    plan.items.push(...keep);
    return;
  }
  const A = { id: c.id, pts: c.pts.slice(0, i + 1), lens: c.lens.slice(0, i), closed: false };
  const B = { id: nid('c'), pts: c.pts.slice(i + 1), lens: c.lens.slice(i + 1), closed: false };
  const idx = plan.contours.indexOf(c);
  const add = [];
  if (A.pts.length >= 2) add.push(A);
  if (B.pts.length >= 2) add.push(B);
  plan.contours.splice(idx, 1, ...add);
  mine.forEach((it) => {
    if (it.s < i && A.pts.length >= 2) plan.items.push({ ...it });
    else if (it.s > i && B.pts.length >= 2) plan.items.push({ ...it, c: B.id, s: it.s - (i + 1) });
  });
}

// Position d'un élément sur le plan (coordonnées monde) et direction du mur
export function itemPos(plan, it) {
  const c = contourOf(plan, it.c);
  if (!c || it.s >= nSegs(c)) return null;
  const [a, b] = segPts(c, it.s);
  const L = segLen(c, it.s) || 1;
  const t = Math.max(0, Math.min(1, (it.d + it.w / 2) / L));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x), c, t };
}

// ---------- élévations ----------
export function elevInfo(plan, e) {
  const c = contourOf(plan, e.c);
  if (!c) return null;
  const ns = nSegs(c);
  if (!ns) return null;
  const n = Math.max(1, Math.min(e.n || 1, c.closed ? ns : ns - e.from));
  const idx = [];
  for (let k = 0; k < n; k++) idx.push((e.from + k) % ns);
  let x = 0;
  const segs = idx.map((i) => { const len = segLen(c, i); const s = { i, x0: x, x1: x + len, len, typed: c.lens[i] != null }; x += len; return s; });
  const p0 = segPts(c, idx[0])[0], pe = segPts(c, idx[idx.length - 1])[1];
  let ux, uy;
  const g = dist(p0, pe);
  if (g < 1) { const [a, b] = segPts(c, idx[0]); const gg = dist(a, b) || 1; ux = (b.x - a.x) / gg; uy = (b.y - a.y) / gg; } else { ux = (pe.x - p0.x) / g; uy = (pe.y - p0.y) / g; }
  let proj = 0, prevDepth = 0;
  const notes = [];
  segs.forEach((s, k) => {
    const [a, b] = segPts(c, s.i);
    const gl = dist(a, b) || 1;
    proj += s.len * (((b.x - a.x) * ux + (b.y - a.y) * uy) / gl);
    if (k < segs.length - 1) {
      const depth = (b.x - p0.x) * -uy + (b.y - p0.y) * ux;
      const dd = depth - prevDepth;
      if (Math.abs(dd) >= 10) notes.push({ x: s.x1, d: Math.round(Math.abs(dd) / 5) * 5, txt: `Décroché de ${Math.round(Math.abs(dd) / 5) * 5} mm à ${fmtMm(s.x1)} mm` });
      prevDepth = depth;
    }
  });
  const items = plan.items.filter((it) => it.c === c.id && idx.includes(it.s)).map((it) => ({ it, x: segs[idx.indexOf(it.s)].x0 + it.d }));
  return { c, idx, segs, W: x, proj: Math.round(proj), notes, items, unmeasured: segs.filter((s) => !s.typed).length };
}

// ---------- vues ----------
export const toScreen = (v, p) => ({ x: p.x * v.s + v.ox, y: p.y * v.s + v.oy });
export const toWorld = (v, p) => ({ x: (p.x - v.ox) / v.s, y: (p.y - v.oy) / v.s });

export function fitTop(plan, W, H, pad = 56) {
  const pts = plan.contours.flatMap((c) => c.pts);
  if (!pts.length) return { s: 0.1, ox: W / 2, oy: H / 2 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  pts.forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
  const bw = Math.max(x1 - x0, 800), bh = Math.max(y1 - y0, 800);
  const s = Math.max(0.01, Math.min(0.6, (W - 2 * pad) / bw, (H - 2 * pad) / bh));
  return { s, ox: W / 2 - ((x0 + x1) / 2) * s, oy: H / 2 - ((y0 + y1) / 2) * s };
}

export function fitElev(info, e, W, H, pad = 58) {
  const s = Math.max(0.01, Math.min((W - 2 * pad) / Math.max(info.W, 500), (H - 2 * pad) / Math.max(e.H, 500)));
  return { s, ox: (W - info.W * s) / 2, oy: (H + e.H * s) / 2 };
}
// Élévation : (x mm, y mm vers le haut) → écran
export const eToScreen = (v, p) => ({ x: v.ox + p.x * v.s, y: v.oy - p.y * v.s });
export const eToWorld = (v, p) => ({ x: (p.x - v.ox) / v.s, y: (v.oy - p.y) / v.s });

// ---------- dessin ----------
function label(ctx, text, x, y, { color = C.ink, size = 12, bold = false, italic = false, align = 'center' } = {}) {
  ctx.font = `${italic ? 'italic ' : ''}${bold ? '600' : '400'} ${size}px Outfit, system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,.92)';
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function path(ctx, P, closed) {
  ctx.beginPath();
  P.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (closed) ctx.closePath();
}

export function drawTop(ctx, plan, view, o = {}) {
  const { W, H, k = 1, sel = null, preview = null } = o;
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  if (o.grid) {
    const step = 1000 * view.s;
    if (step >= 20) {
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = ((view.ox % step) + step) % step; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = ((view.oy % step) + step) % step; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      label(ctx, 'maille : 1 m', 8, H - 10, { size: 11, color: C.muted, align: 'left' });
    }
  }
  for (const c of plan.contours) {
    const P = c.pts.map((p) => toScreen(view, p));
    if (c.closed && P.length > 2) { path(ctx, P, true); ctx.fillStyle = C.tint; ctx.fill(); }
  }
  for (const c of plan.contours) {
    const P = c.pts.map((p) => toScreen(view, p));
    path(ctx, P, c.closed);
    ctx.lineWidth = 5 * k; ctx.strokeStyle = C.ink; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
  }
  if (sel && sel.kind === 'seg') {
    const c = contourOf(plan, sel.c);
    if (c && sel.i < nSegs(c)) { const [a, b] = segPts(c, sel.i).map((p) => toScreen(view, p)); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = 7 * k; ctx.strokeStyle = C.bronze; ctx.stroke(); }
  }
  // éléments (portes, fenêtres…)
  for (const it of plan.items) {
    const pos = itemPos(plan, it);
    if (!pos) continue;
    const t = ITEM_TYPES[it.type] || ITEM_TYPES.door;
    const c = toScreen(view, pos);
    const half = Math.max(5 * k, (it.w * view.s) / 2);
    const dx = Math.cos(pos.ang) * half, dy = Math.sin(pos.ang) * half;
    ctx.beginPath(); ctx.moveTo(c.x - dx, c.y - dy); ctx.lineTo(c.x + dx, c.y + dy);
    ctx.lineWidth = 9 * k; ctx.strokeStyle = t.color; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(c.x, c.y, 7.5 * k, 0, Math.PI * 2); ctx.fillStyle = t.color; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `600 ${9 * k}px Outfit, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.letter, c.x, c.y + 0.5);
  }
  // cotes
  for (const c of plan.contours) {
    const P = c.pts.map((p) => toScreen(view, p));
    const cx = P.reduce((s, p) => s + p.x, 0) / P.length, cy = P.reduce((s, p) => s + p.y, 0) / P.length;
    for (let i = 0; i < nSegs(c); i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      let nx = (b.y - a.y) / L, ny = -(b.x - a.x) / L;
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      const typed = c.lens[i] != null;
      const txt = (typed ? '' : '~') + fmtMm(segLen(c, i));
      const side = Math.abs(nx) > 0.7;
      label(ctx, txt, mx + nx * (side ? 11 : 17) * k, my + ny * (side ? 11 : 17) * k, { size: 12.5 * k, bold: typed, italic: !typed, color: typed ? C.ink : C.muted, align: side ? (nx > 0 ? 'left' : 'right') : 'center' });
    }
    const gap = closureGap(c);
    if (gap != null && gap > 10) label(ctx, `écart de fermeture : ${gap} mm`, cx, cy, { size: 12 * k, color: C.err, bold: true });
    // angles
    for (let j = 0; j < c.pts.length; j++) {
      if (!c.closed && (j === 0 || j === c.pts.length - 1)) continue;
      const a = vertexAngle(c, j);
      if (Math.abs(a - 180) < 1) continue;
      const p = P[j], pa = P[(j - 1 + P.length) % P.length], pb = P[(j + 1) % P.length];
      let bx = (pa.x - p.x) / (Math.hypot(pa.x - p.x, pa.y - p.y) || 1) + (pb.x - p.x) / (Math.hypot(pb.x - p.x, pb.y - p.y) || 1);
      let by = (pa.y - p.y) / (Math.hypot(pa.x - p.x, pa.y - p.y) || 1) + (pb.y - p.y) / (Math.hypot(pb.x - p.x, pb.y - p.y) || 1);
      const bl = Math.hypot(bx, by) || 1;
      label(ctx, `${Math.round(a * 2) / 2}°`, p.x + (bx / bl) * 24 * k, p.y + (by / bl) * 24 * k, { size: 11.5 * k, color: C.bronze, bold: true });
    }
    P.forEach((p, j) => {
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5 * k, 0, Math.PI * 2); ctx.fillStyle = C.ink; ctx.fill();
      if (sel && sel.kind === 'vertex' && sel.c === c.id && sel.i === j) { ctx.beginPath(); ctx.arc(p.x, p.y, 10 * k, 0, Math.PI * 2); ctx.strokeStyle = C.bronze; ctx.lineWidth = 3; ctx.stroke(); }
    });
  }
  if (preview) {
    ctx.beginPath(); ctx.moveTo(preview.a.x, preview.a.y); ctx.lineTo(preview.b.x, preview.b.y);
    ctx.setLineDash([8, 6]); ctx.lineWidth = 3; ctx.strokeStyle = C.bronze; ctx.stroke(); ctx.setLineDash([]);
  }
  if (!plan.contours.length && !o.noHint) label(ctx, 'Trace un mur au doigt', W / 2, H / 2, { size: 16, color: C.muted });
  ctx.restore();
}

export function drawElev(ctx, plan, e, view, o = {}) {
  const { W, H, k = 1, sel = null, preview = null } = o;
  const info = elevInfo(plan, e);
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  if (!info) { label(ctx, 'Mur introuvable', W / 2, H / 2, { size: 16, color: C.err }); ctx.restore(); return; }
  const tl = eToScreen(view, { x: 0, y: e.H }), br = eToScreen(view, { x: info.W, y: 0 });
  ctx.fillStyle = C.tint; ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  ctx.lineWidth = 3 * k; ctx.strokeStyle = C.ink; ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  ctx.beginPath(); ctx.moveTo(tl.x - 14 * k, br.y); ctx.lineTo(br.x + 14 * k, br.y); ctx.lineWidth = 5 * k; ctx.stroke();
  // jonctions des murs (décrochés)
  info.segs.slice(0, -1).forEach((s) => {
    const a = eToScreen(view, { x: s.x1, y: 0 }), b = eToScreen(view, { x: s.x1, y: e.H });
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.setLineDash([7, 5]); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = C.bronze; ctx.stroke(); ctx.setLineDash([]);
  });
  info.notes.forEach((n) => { const p = eToScreen(view, { x: n.x, y: e.H }); label(ctx, `↔ ${n.d} mm`, p.x, p.y + 14 * k, { size: 11 * k, color: C.bronze, bold: true }); });
  // éléments du plan
  for (const { it, x } of info.items) {
    const t = ITEM_TYPES[it.type] || ITEM_TYPES.door;
    const isPt = it.type === 'outlet' || it.type === 'water';
    const a = eToScreen(view, { x, y: it.sill }), b = eToScreen(view, { x: x + it.w, y: it.sill + it.h });
    ctx.fillStyle = t.color + '33'; ctx.strokeStyle = t.color; ctx.lineWidth = 2.2 * k;
    if (isPt) { const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, r = Math.max(7 * k, Math.abs(b.x - a.x) / 2); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); label(ctx, t.letter, cx, cy, { size: 10 * k, bold: true, color: t.color }); label(ctx, `h ${it.sill}`, cx + r + 4 * k, cy, { size: 10 * k, color: t.color, align: 'left' }); }
    else {
      ctx.fillRect(a.x, b.y, b.x - a.x, a.y - b.y); ctx.strokeRect(a.x, b.y, b.x - a.x, a.y - b.y);
      label(ctx, `${t.label}`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 7 * k, { size: 10.5 * k, color: t.color, bold: true });
      label(ctx, `${it.w} × ${it.h}${it.sill ? `  (allège ${it.sill})` : ''}`, (a.x + b.x) / 2, (a.y + b.y) / 2 + 8 * k, { size: 10 * k, color: t.color });
    }
    if (sel && sel.kind === 'item' && sel.id === it.id) { ctx.strokeStyle = C.bronze; ctx.lineWidth = 3 * k; ctx.strokeRect(a.x - 4, b.y - 4, b.x - a.x + 8, a.y - b.y + 8); }
  }
  // dessins libres
  for (const el of e.els) {
    const selected = sel && sel.kind === 'el' && sel.id === el.id;
    ctx.strokeStyle = selected ? C.bronze : C.brown; ctx.lineWidth = (selected ? 4 : 2.6) * k; ctx.lineCap = 'round';
    if (el.k === 'line') {
      const a = eToScreen(view, { x: el.x1, y: el.y1 }), b = eToScreen(view, { x: el.x2, y: el.y2 });
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const len = Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1));
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      let nx = (b.y - a.y) / L, ny = -(b.x - a.x) / L; if (ny > 0) { nx = -nx; ny = -ny; }
      label(ctx, el.txt || fmtMm(len), (a.x + b.x) / 2 + nx * 11 * k, (a.y + b.y) / 2 + ny * 11 * k, { size: 11.5 * k, bold: true, color: C.brown });
    } else if (el.k === 'rect') {
      const a = eToScreen(view, { x: el.x, y: el.y }), b = eToScreen(view, { x: el.x + el.w, y: el.y + el.h });
      ctx.fillStyle = 'rgba(156,122,84,.12)'; ctx.fillRect(a.x, b.y, b.x - a.x, a.y - b.y); ctx.strokeRect(a.x, b.y, b.x - a.x, a.y - b.y);
      label(ctx, fmtMm(el.w), (a.x + b.x) / 2, b.y - 9 * k, { size: 11 * k, bold: true, color: C.brown });
      label(ctx, fmtMm(el.h), b.x + 4 * k, (a.y + b.y) / 2, { size: 11 * k, bold: true, color: C.brown, align: 'left' });
      if (el.name) label(ctx, el.name, (a.x + b.x) / 2, (a.y + b.y) / 2, { size: 11 * k, color: C.ink });
    } else if (el.k === 'text') {
      const p = eToScreen(view, { x: el.x, y: el.y });
      label(ctx, el.txt, p.x, p.y, { size: 13 * k, color: C.ink, bold: true });
    }
  }
  // cotes générales
  const topY = tl.y - 20 * k;
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1.4 * k;
  ctx.beginPath(); ctx.moveTo(tl.x, topY); ctx.lineTo(br.x, topY); ctx.moveTo(tl.x, topY - 5 * k); ctx.lineTo(tl.x, topY + 5 * k); ctx.moveTo(br.x, topY - 5 * k); ctx.lineTo(br.x, topY + 5 * k); ctx.stroke();
  label(ctx, `${fmtMm(info.W)}${info.unmeasured ? ' (mesure incomplète)' : ''}`, (tl.x + br.x) / 2, topY - 11 * k, { size: 13 * k, bold: true });
  info.segs.forEach((s) => { if (info.segs.length > 1) label(ctx, fmtMm(s.len), eToScreen(view, { x: (s.x0 + s.x1) / 2, y: 0 }).x, br.y + 16 * k, { size: 11 * k, color: s.typed ? C.ink : C.muted, italic: !s.typed }); });
  const lx = tl.x - 20 * k;
  ctx.beginPath(); ctx.moveTo(lx, tl.y); ctx.lineTo(lx, br.y); ctx.moveTo(lx - 5 * k, tl.y); ctx.lineTo(lx + 5 * k, tl.y); ctx.moveTo(lx - 5 * k, br.y); ctx.lineTo(lx + 5 * k, br.y); ctx.stroke();
  ctx.save(); ctx.translate(lx - 10 * k, (tl.y + br.y) / 2); ctx.rotate(-Math.PI / 2); label(ctx, `H ${fmtMm(e.H)}`, 0, 0, { size: 13 * k, bold: true }); ctx.restore();
  if (preview) { ctx.setLineDash([8, 6]); ctx.lineWidth = 2.5; ctx.strokeStyle = C.bronze; if (preview.rect) ctx.strokeRect(preview.rect.x, preview.rect.y, preview.rect.w, preview.rect.h); else { ctx.beginPath(); ctx.moveTo(preview.a.x, preview.a.y); ctx.lineTo(preview.b.x, preview.b.y); ctx.stroke(); } ctx.setLineDash([]); }
  ctx.restore();
}

// Images pour le PDF
export function topToDataURL(plan, W = 1500, H = 1000) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  drawTop(cv.getContext('2d'), plan, fitTop(plan, W, H, 120), { W, H, k: 2.1, noHint: true });
  return cv.toDataURL('image/png');
}
export function elevToDataURL(plan, e, W = 1500, H = 900) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const info = elevInfo(plan, e);
  if (!info) return null;
  drawElev(cv.getContext('2d'), plan, e, fitElev(info, e, W, H, 130), { W, H, k: 2.1 });
  return cv.toDataURL('image/png');
}

// Points d'attention du plan (mesures manquantes, écarts de fermeture)
export function planWarnings(plan) {
  const out = [];
  plan.contours.forEach((c, ci) => {
    const miss = []; for (let i = 0; i < nSegs(c); i++) if (c.lens[i] == null) miss.push(i + 1);
    if (miss.length) out.push(`Pièce ${ci + 1} : mur${miss.length > 1 ? 's' : ''} ${miss.join(', ')} sans cote mesurée`);
    const g = closureGap(c); if (g != null && g > 10) out.push(`Pièce ${ci + 1} : écart de fermeture de ${g} mm`);
  });
  return out;
}
