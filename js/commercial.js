// Module Commercial : visites clients (fiche, photos, plans), suivi des devis, envoi au Drive.
import { CONFIG } from './config.js';
import * as DB from './db.js';
import { newPlan, nSegs, elevInfo, topToDataURL, planWarnings, fmtMm } from './plan.js';
import { openTopEditor, openElevEditor } from './planui.js';
import { buildVisitPdf, visitFileName } from './visitpdf.js';
import { ymd } from './time.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export const COM_TABS = [
  ['visits', 'Visites', '<path d="M4 20V8l8-5 8 5v12H4zM9 20v-6h6v6"/>'],
  ['followups', 'Relances', '<path d="M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z"/>'],
  ['commore', 'Plus', '<path d="M5 12h.01M12 12h.01M19 12h.01"/>'],
];

let api = null;       // fourni par app.js : toast, queue, render, goHome, sync, ref, createProject
let idx = null;       // index des visites
let cur = null;       // visite ouverte
let saveTimer = null;

const list = (k) => (api.ref().lists?.[k]?.length ? api.ref().lists[k] : CONFIG.COM[k]);
const blank = () => ({
  id: uid(), created: Date.now(), updated: Date.now(), status: 'Visite faite', lostReason: '', followUp: '',
  client: { name: '', phone: '', email: '', address: '', nie: '', source: '', sourceNote: '' },
  siteSame: true, siteAddress: '', firstContact: ymd(new Date()), visitDate: ymd(new Date()),
  type: '', typeOther: '', desc: '', budget: '', noBudget: false, deadline: '', deadlineNote: '',
  materials: [], finishes: [], options: [], finishNote: '',
  access: { floor: '', lift: '', parking: '', notes: '' }, tech: { ceilingH: '', square: '', notes: '' },
  notes: '', photos: [], plan: newPlan(),
});

async function loadIdx() { if (!idx) idx = await DB.kvGet('visitIdx', []); return idx; }
const entry = (v) => ({ id: v.id, name: v.client.name, type: typeLabel(v), status: v.status, visitDate: v.visitDate, followUp: v.followUp, updated: v.updated });
const typeLabel = (v) => (v.type === 'Autre' ? v.typeOther || 'Autre' : v.type);
async function saveVisit(v) {
  v.updated = Date.now();
  await DB.kvSet('visit:' + v.id, v);
  await loadIdx();
  const e = entry(v), i = idx.findIndex((x) => x.id === v.id);
  if (i >= 0) idx[i] = e; else idx.unshift(e);
  await DB.kvSet('visitIdx', idx);
}
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => cur && saveVisit(cur), 350); };
async function flushSave() { clearTimeout(saveTimer); if (cur) await saveVisit(cur); }

// ---------- envoi (file d'attente) ----------
export function prospectRow(v) {
  const acc = [v.access.floor && `Étage : ${v.access.floor}`, v.access.lift && `Ascenseur : ${v.access.lift}`, v.access.parking && `Stationnement : ${v.access.parking}`, v.access.notes].filter(Boolean).join(', ');
  const tech = [v.tech.ceilingH && `HSP ${v.tech.ceilingH} mm`, v.tech.square && `Murs d'équerre : ${v.tech.square}`, v.tech.notes].filter(Boolean).join(', ');
  return {
    id: v.id, status: v.status, name: v.client.name.trim(), phone: v.client.phone, email: v.client.email, address: v.client.address,
    siteAddress: v.siteSame ? v.client.address : v.siteAddress, nie: v.client.nie, type: typeLabel(v), desc: v.desc,
    budget: v.noBudget ? 'Non communiqué' : v.budget, deadline: [v.deadline, v.deadlineNote].filter(Boolean).join(' · '),
    firstContact: v.firstContact, visitDate: v.visitDate, followUp: v.followUp,
    source: v.client.source === 'Autre' && v.client.sourceNote ? v.client.sourceNote : v.client.source,
    finishes: [...v.materials, ...v.finishes, ...v.options].join(', ') + (v.finishNote ? ' — ' + v.finishNote : ''),
    notes: [v.notes, acc && 'Accès : ' + acc, tech && 'Technique : ' + tech].filter(Boolean).join(' | '),
    lost: v.status === 'Perdu' ? v.lostReason : '',
  };
}
async function queueProspect(v) {
  if (!v.client.name.trim()) return false;
  for (const o of await DB.qAll()) if (o.type === 'prospect' && o.row.id === v.id) await DB.qDel(o.id);
  await DB.qAdd({ type: 'prospect', row: prospectRow(v) });
  await api.queued();
  return true;
}
async function queuePdf(v) {
  const pdf = await buildVisitPdf(v);
  for (const o of await DB.qAll()) if (o.type === 'visitpdf' && o.vid === v.id) await DB.qDel(o.id);
  await DB.qAdd({ type: 'visitpdf', vid: v.id, client: v.client.name.trim(), filename: visitFileName(v), pdf });
  await api.queued();
  return pdf;
}

// ---------- photos ----------
async function compress(file, max = 1280, q = 0.72) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Photo illisible')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}

// ---------- chemin « a.b.c » ----------
const getP = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const setP = (o, p, val) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((x, k) => x[k], o)[last] = val; };

// ================= VUES =================
export function viewCom(tab, v, a) {
  api = a;
  v.oninput = v.onchange = v.onclick = null;
  if (tab === 'visits') return cur ? viewVisit(v) : viewList(v);
  if (tab === 'followups') return viewFollow(v);
  return viewMore(v);
}

async function viewList(v) {
  await loadIdx();
  const q = (v.__q || '').toLowerCase();
  const filt = v.__st || '';
  const rows = idx.filter((e) => (!q || (e.name + ' ' + e.type).toLowerCase().includes(q)) && (!filt || e.status === filt)).sort((a, b) => b.updated - a.updated);
  v.innerHTML = `
    <h2>Visites clients</h2>
    <button class="btn big" data-c="new" style="margin-top:4px">+ Nouvelle visite</button>
    <input class="search" id="vq" type="search" placeholder="Chercher un client…" value="${esc(v.__q || '')}" style="margin-top:14px">
    <div class="chips" style="margin:10px 0">${['', ...CONFIG.COM.STATUSES].map((s) => `<button class="chip ${filt === s ? 'on' : ''}" data-c="filter" data-v="${esc(s)}">${s || 'Tous'}</button>`).join('')}</div>
    ${rows.length ? `<ul class="list vlist">${rows.map((e) => `<li data-c="open" data-v="${e.id}"><b>${esc(e.name || 'Sans nom')}</b> <span class="badge2 st-${esc(e.status.replace(/\W/g, ''))}">${esc(e.status)}</span><br><small>${esc(e.type || 'Projet à préciser')} · visite ${esc(e.visitDate || '')}${e.followUp ? ' · relance ' + esc(e.followUp) : ''}</small></li>`).join('')}</ul>` : '<p class="muted">Aucune visite pour l\'instant.</p>'}`;
  v.querySelector('#vq').addEventListener('input', (e) => { v.__q = e.target.value; const pos = e.target.selectionStart; viewList(v).then(() => { const i = v.querySelector('#vq'); i.focus(); i.setSelectionRange(pos, pos); }); });
  v.onclick = async (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    if (b.dataset.c === 'new') { cur = blank(); await saveVisit(cur); api.render(); }
    if (b.dataset.c === 'filter') { v.__st = b.dataset.v; viewList(v); }
    if (b.dataset.c === 'open') { cur = await DB.kvGet('visit:' + b.dataset.v); if (cur) { cur.plan = cur.plan || newPlan(); api.render(); } }
  };
}

async function viewFollow(v) {
  await loadIdx();
  const today = ymd(new Date());
  const rows = idx.filter((e) => e.status === 'Devis envoyé' || e.status === 'Relance').sort((a, b) => (a.followUp || '9999').localeCompare(b.followUp || '9999'));
  v.innerHTML = `<h2>À relancer</h2>
    ${rows.length ? `<ul class="list vlist">${rows.map((e) => `<li><div data-c="open" data-v="${e.id}"><b>${esc(e.name)}</b> <span class="badge2 st-${esc(e.status.replace(/\W/g, ''))}">${esc(e.status)}</span><br><small class="${e.followUp && e.followUp <= today ? 'err' : ''}">${e.followUp ? (e.followUp <= today ? 'à relancer depuis le ' : 'relance le ') + esc(e.followUp) : 'pas de date de relance'} · ${esc(e.type || '')}</small></div>
      <div class="row" style="margin:8px 0 0"><button class="btn ghost sm" data-c="plus7" data-v="${e.id}">Relancé · +7 jours</button><button class="btn ghost sm" data-c="won" data-v="${e.id}">Gagné</button></div></li>`).join('')}</ul>` : '<p class="muted">Rien à relancer. Les visites passées en « Devis envoyé » ou « Relance » apparaissent ici.</p>'}`;
  v.onclick = async (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const id = b.dataset.v;
    if (b.dataset.c === 'open') { cur = await DB.kvGet('visit:' + id); if (cur) { api.setTab('visits'); } return; }
    const vis = await DB.kvGet('visit:' + id); if (!vis) return;
    if (b.dataset.c === 'plus7') { const d = new Date(); d.setDate(d.getDate() + 7); vis.followUp = ymd(d); vis.status = 'Relance'; }
    if (b.dataset.c === 'won') { vis.status = 'Gagné'; vis.followUp = ''; api.toast('Gagné ! Ouvre la fiche pour créer le projet dans le suivi d\'heures.', 5000); }
    await saveVisit(vis); await queueProspect(vis); api.maybeSync(); viewFollow(v);
  };
}

function viewMore(v) {
  v.innerHTML = `<h2>Commercial</h2>
    <button class="btn big" data-c="home" style="margin-top:4px">⌂ Retour à l'accueil</button>
    <button class="btn ghost big" data-c="sync" style="margin-top:10px">Synchroniser maintenant</button>
    <p class="muted small" style="margin-top:14px">Les fiches sont gardées chiffrées sur ce téléphone. « Envoyer au Drive » dépose le PDF dans <b>Barrena - Clients</b> et met à jour l'onglet <b>Prospects</b> du tableau de bord.</p>
    <p class="muted small">Version ${CONFIG.VERSION}</p>`;
  v.onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; if (b.dataset.c === 'home') api.goHome(); if (b.dataset.c === 'sync') api.sync(); };
}

// ---------- fiche visite ----------
const input = (p, label, o = {}) => `<label class="field">${label}<input data-p="${p}" type="${o.type || 'text'}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off" value="${esc(getP(cur, p))}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}></label>`;
const area = (p, label, ph = '') => `<label class="field">${label}<textarea data-p="${p}" rows="3" placeholder="${esc(ph)}">${esc(getP(cur, p))}</textarea></label>`;
const select = (p, label, opts, o = {}) => `<label class="field">${label}<select data-p="${p}"><option value="">${o.empty || 'Choisir…'}</option>${opts.map((x) => `<option ${getP(cur, p) === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
const chips = (key, label, opts) => `<div class="field">${label}<div class="chips" style="margin-top:6px">${opts.map((o) => `<button type="button" class="chip ${cur[key].includes(o) ? 'on' : ''}" data-c="chip" data-k="${key}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div></div>`;

function planSummary() {
  const p = cur.plan, nw = p.contours.reduce((s, c) => s + nSegs(c), 0);
  const warns = planWarnings(p);
  return `<div class="plansum">
    ${p.contours.length ? `<img class="planprev" alt="Aperçu du plan" src="${topToDataURL(p, 720, 480)}">` : '<p class="muted">Pas encore de plan.</p>'}
    <div class="row"><button class="btn sm" data-c="plantop">${p.contours.length ? 'Modifier le plan de dessus' : 'Dessiner le plan de dessus'}</button></div>
    ${p.elevs.length ? `<h3 style="margin-top:6px">Plans de face</h3><ul class="list">${p.elevs.map((e, i) => { const inf = elevInfo(p, e); return `<li><div class="between"><span><b>Face ${i + 1}</b> · ${inf ? fmtMm(inf.W) + ' mm' : 'mur supprimé'} · H ${fmtMm(e.H)}</span><span><button class="btn ghost sm" data-c="elev" data-v="${e.id}">Ouvrir</button> <button class="btn ghost sm" data-c="delelev" data-v="${e.id}">×</button></span></div></li>`; }).join('')}</ul>` : (nw ? '<p class="muted small">Pour un plan de face : touche un mur sur le plan de dessus, puis « Dessiner de face ».</p>' : '')}
    ${warns.length ? `<ul class="warn">${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
  </div>`;
}

function viewVisit(v) {
  const c = cur;
  const scrollY = window.scrollY;
  v.innerHTML = `
    <button class="link left" data-c="back">‹ Retour aux visites</button>
    <h2>${esc(c.client.name || 'Nouvelle visite')}</h2>
    <label class="field">Statut<select data-p="status">${CONFIG.COM.STATUSES.map((s) => `<option ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>

    <h3>Client</h3>
    ${input('client.name', 'Nom du client')}
    ${input('client.phone', 'Téléphone', { type: 'tel', mode: 'tel' })}
    ${input('client.email', 'E-mail', { type: 'email' })}
    ${input('client.address', 'Adresse du client')}
    ${input('client.nie', 'NIE / DNI')}
    ${select('client.source', 'Comment nous a-t-il connus ?', list('SOURCES'))}
    ${c.client.source === 'Autre' ? input('client.sourceNote', 'Précision') : ''}
    ${input('firstContact', 'Date du premier contact', { type: 'date' })}

    <h3>Chantier et projet</h3>
    <label class="check"><input type="checkbox" data-p="siteSame" ${c.siteSame ? 'checked' : ''}> Chantier à l'adresse du client</label>
    ${c.siteSame ? '' : input('siteAddress', 'Adresse du chantier')}
    ${input('visitDate', 'Date de la visite', { type: 'date' })}
    <div class="field">Type de projet<div class="chips" style="margin-top:6px">${[...list('TYPES'), 'Autre'].map((t) => `<button type="button" class="chip ${c.type === t ? 'on' : ''}" data-c="type" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    ${c.type === 'Autre' ? input('typeOther', 'Quel type de projet ?') : ''}
    ${area('desc', 'Description / envies du client')}

    <h3>Budget et délais</h3>
    ${c.noBudget ? '' : input('budget', 'Budget visé par le client (€)', { mode: 'decimal' })}
    <label class="check"><input type="checkbox" data-p="noBudget" ${c.noBudget ? 'checked' : ''}> Pas de budget annoncé</label>
    ${input('deadline', 'Date souhaitée de livraison', { type: 'date' })}
    ${input('deadlineNote', 'Contraintes de délai (ex. avant l\'été, déménagement…)')}

    <h3>Finitions et matériaux</h3>
    ${chips('materials', 'Matériaux', list('MATERIALS'))}
    ${chips('finishes', 'Finition', list('FINISHES'))}
    ${chips('options', 'Options', list('OPTIONS'))}
    ${area('finishNote', 'Précisions (teinte, référence, échantillon…)')}

    <h3>Accès et technique</h3>
    <div class="two-col">${input('access.floor', 'Étage')}${select('access.lift', 'Ascenseur', ['Oui', 'Non', 'Petit'], { empty: '?' })}</div>
    ${input('access.parking', 'Stationnement / livraison')}
    ${area('access.notes', 'Contraintes d\'accès (horaires, escalier, copropriété…)')}
    <div class="two-col">${input('tech.ceilingH', 'Hauteur sous plafond (mm)', { mode: 'numeric' })}${select('tech.square', 'Murs d\'équerre ?', ['Oui', 'Non', 'À vérifier'], { empty: '?' })}</div>
    ${area('tech.notes', 'Eau, électricité, radiateurs, poutres, plinthes…')}

    <h3>Photos (${c.photos.length})</h3>
    <div class="row"><button class="btn sm" data-c="cam">📷 Prendre une photo</button><button class="btn ghost sm" data-c="gal">Galerie</button></div>
    <input type="file" id="ph-cam" accept="image/*" capture="environment" hidden><input type="file" id="ph-gal" accept="image/*" multiple hidden>
    ${c.photos.map((p, i) => `<div class="photocard"><img src="${p.data}" alt="Photo ${i + 1}" data-c="zoom" data-v="${i}"><div><select data-p="photos.${i}.zone"><option value="">Zone…</option>${list('ZONES').map((z) => `<option ${p.zone === z ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select><textarea data-p="photos.${i}.comment" rows="2" placeholder="Commentaire…">${esc(p.comment)}</textarea></div><button class="x" data-c="delphoto" data-v="${i}" aria-label="Supprimer">×</button></div>`).join('')}

    <h3>Plans</h3>
    ${planSummary()}

    <h3>Suivi du devis</h3>
    ${input('followUp', 'Date de la prochaine relance', { type: 'date' })}
    ${c.status === 'Perdu' ? input('lostReason', 'Raison de la perte') : ''}
    ${area('notes', 'Notes internes')}
    ${c.status === 'Gagné' ? '<button class="btn ghost" data-c="mkproj" style="width:100%">Créer le projet dans le suivi d\'heures</button>' : ''}

    <button class="btn big" data-c="send">Envoyer au Drive (PDF + fiche)</button>
    <button class="btn ghost big" data-c="dl" style="margin-top:10px">Télécharger le PDF sur le téléphone</button>
    <button class="link" data-c="delete" style="margin-top:14px">Supprimer cette visite</button>`;
  window.scrollTo(0, scrollY);

  const rerender = () => { scheduleSave(); viewVisit(v); };
  v.oninput = (e) => {
    const el = e.target.closest('[data-p]'); if (!el || el.type === 'checkbox' || el.tagName === 'SELECT') return;
    setP(cur, el.dataset.p, el.value); scheduleSave();
  };
  v.onchange = (e) => {
    const el = e.target.closest('[data-p]');
    if (el) {
      const val = el.type === 'checkbox' ? el.checked : el.value;
      setP(cur, el.dataset.p, val);
      const p = el.dataset.p;
      if (p === 'status') { if (val === 'Devis envoyé' && !cur.followUp) { const d = new Date(); d.setDate(d.getDate() + 7); cur.followUp = ymd(d); } return rerender(); }
      if (p === 'siteSame' || p === 'noBudget' || p === 'client.source') return rerender();
      return scheduleSave();
    }
    if (e.target.id === 'ph-cam' || e.target.id === 'ph-gal') addPhotos(e.target.files).then(rerender);
  };
  v.onclick = async (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const act = b.dataset.c, val = b.dataset.v;
    if (act === 'back') return closeVisit();
    if (act === 'chip') { const k = b.dataset.k, a = cur[k], i = a.indexOf(val); if (i >= 0) a.splice(i, 1); else a.push(val); return rerender(); }
    if (act === 'type') { cur.type = cur.type === val ? '' : val; return rerender(); }
    if (act === 'cam') return v.querySelector('#ph-cam').click();
    if (act === 'gal') return v.querySelector('#ph-gal').click();
    if (act === 'delphoto') { cur.photos.splice(+val, 1); return rerender(); }
    if (act === 'zoom') return zoomPhoto(cur.photos[+val]);
    if (act === 'plantop') return openTopEditor({ plan: cur.plan, ceilingH: parseInt(cur.tech.ceilingH, 10) || 2500, onChange: scheduleSave }).onClose = () => { flushSave().then(() => viewVisit(v)); };
    if (act === 'elev') return (openElevEditor({ plan: cur.plan, elevId: val, onChange: scheduleSave }) || {}).onClose = () => { flushSave().then(() => viewVisit(v)); };
    if (act === 'delelev') { cur.plan.elevs = cur.plan.elevs.filter((x) => x.id !== val); return rerender(); }
    if (act === 'mkproj') return api.createProject(cur.client.name.trim(), cur.client.name.trim());
    if (act === 'delete') { if (!confirm('Supprimer cette visite (photos et plans compris) de ce téléphone ? Le Drive n\'est pas modifié.')) return; await DB.kvDel('visit:' + cur.id); idx = (await loadIdx()).filter((x) => x.id !== cur.id); await DB.kvSet('visitIdx', idx); cur = null; return api.render(); }
    if (act === 'send') {
      if (!cur.client.name.trim()) return api.toast('Renseigne le nom du client');
      b.disabled = true; b.textContent = 'Préparation du PDF…';
      try { await flushSave(); await queueProspect(cur); await queuePdf(cur); api.toast('Fiche et PDF en file d\'envoi', 3500); api.maybeSync(); } catch (err) { api.toast('PDF impossible : ' + err.message, 6000); }
      b.disabled = false; b.textContent = 'Envoyer au Drive (PDF + fiche)';
    }
    if (act === 'dl') {
      try {
        const pdf = await buildVisitPdf(cur);
        const a = document.createElement('a'); a.href = URL.createObjectURL(pdf); a.download = visitFileName(cur); document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      } catch (err) { api.toast('PDF impossible : ' + err.message, 6000); }
    }
  };
}

async function addPhotos(files) {
  for (const f of files || []) {
    try { cur.photos.push({ id: uid(), zone: '', comment: '', data: await compress(f) }); } catch (e) { api.toast(e.message); }
  }
}

function zoomPhoto(p) {
  const m = document.createElement('div');
  m.className = 'modal'; m.innerHTML = `<div class="sheet"><img src="${p.data}" style="width:100%;border-radius:12px" alt="Photo"><p class="muted">${esc(p.zone)} ${esc(p.comment)}</p><button class="btn big" data-x="c">Fermer</button></div>`;
  m.onclick = (e) => { if (e.target === m || e.target.dataset.x) m.remove(); };
  document.body.appendChild(m);
}

async function closeVisit() {
  if (!cur) return;
  const c = cur;
  const empty = !c.client.name.trim() && !c.photos.length && !c.plan.contours.length && !c.desc.trim();
  clearTimeout(saveTimer);
  if (empty) { await DB.kvDel('visit:' + c.id); idx = (await loadIdx()).filter((x) => x.id !== c.id); await DB.kvSet('visitIdx', idx); }
  else { await saveVisit(c); if (await queueProspect(c)) api.maybeSync(); }
  cur = null;
  api.render();
}

export function resetCom() { cur = null; idx = null; }
export async function comStats() { await loadIdx(); const today = ymd(new Date()); return { total: idx.length, due: idx.filter((e) => (e.status === 'Devis envoyé' || e.status === 'Relance') && e.followUp && e.followUp <= today).length }; }

export const __cur = () => cur; // pour les tests
