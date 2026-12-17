// PDF interne « Fiche de visite » : client, projet, finitions, photos, plan de dessus, plans de face.
import { OUTFIT_400, OUTFIT_600 } from './pdffonts.js';
import { topToDataURL, elevToDataURL, elevInfo, planWarnings, ITEM_TYPES, nSegs, segLen, contourOf, fmtMm } from './plan.js';

const PW = 210, PH = 297, M = 16, CW = PW - 2 * M;
const ESP = [38, 29, 24], BRZ = [156, 122, 84], BRN = [139, 94, 52], TINT = [251, 241, 222], MUT = [122, 106, 94];

export function visitFileName(v) {
  const clean = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  return `${v.visitDate || new Date().toISOString().slice(0, 10)} ${clean(v.client.name) || 'SANS NOM'} - FICHE VISITE.pdf`;
}

const imgSize = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({ w: 4, h: 3 }); i.src = src; });
async function logoData() {
  try {
    const r = await fetch('icons/logo.png'); const b = await r.blob();
    return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); });
  } catch (_) { return null; }
}
const fmtDate = (d) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : d || '');

export async function buildVisitPdf(v) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('Outfit-400.ttf', OUTFIT_400); doc.addFont('Outfit-400.ttf', 'Outfit', 'normal');
  doc.addFileToVFS('Outfit-600.ttf', OUTFIT_600); doc.addFont('Outfit-600.ttf', 'Outfit', 'bold');
  const font = (bold, size, color = ESP) => { doc.setFont('Outfit', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); };
  let y = 0;
  const type = v.type === 'Autre' ? v.typeOther || 'Autre' : v.type;

  // en-tête
  doc.setFillColor(...ESP); doc.rect(0, 0, PW, 36, 'F');
  const logo = await logoData();
  if (logo) { try { doc.addImage(logo, 'PNG', M, 7, 22, 22); } catch (_) { /* logo optionnel */ } }
  font(false, 8.5, BRZ); doc.text('BARRENA ESTUDIO-TALLER', M + 28, 14, { charSpace: 0.8 });
  font(true, 20, [245, 233, 222]); doc.text('Fiche de visite', M + 28, 24);
  font(false, 10, [245, 233, 222]); doc.text(fmtDate(v.visitDate), PW - M, 24, { align: 'right' });
  y = 48;
  font(true, 18); doc.text(v.client.name || 'Client sans nom', M, y);
  doc.setFillColor(...BRN); const stw = doc.getTextWidth(v.status) + 8; font(true, 9, [255, 255, 255]);
  doc.roundedRect(PW - M - stw, y - 6, stw, 8, 4, 4, 'F'); doc.text(v.status, PW - M - stw / 2, y - 0.6, { align: 'center' });
  y += 10;

  const head = (title, raw) => { need(18); y += 4; font(true, 9.5, BRN); doc.text(raw ? title : title.toUpperCase(), M, y, { charSpace: raw ? 0.4 : 1 }); doc.setDrawColor(...BRZ); doc.setLineWidth(0.3); doc.line(M, y + 2, PW - M, y + 2); y += 8; };
  const need = (h) => { if (y + h > PH - 18) { doc.addPage(); y = 20; } };
  const kv = (k, val) => {
    if (val == null || String(val).trim() === '') return;
    const lines = doc.splitTextToSize(String(val), CW - 44);
    need(lines.length * 5 + 2);
    font(false, 8.5, MUT); doc.text(k, M, y);
    font(false, 10.5); doc.text(lines, M + 44, y);
    y += lines.length * 5 + 1.5;
  };

  head('Client');
  kv('Téléphone', v.client.phone); kv('E-mail', v.client.email); kv('Adresse', v.client.address); kv('NIE / DNI', v.client.nie);
  kv('Connu par', v.client.source === 'Autre' ? v.client.sourceNote || 'Autre' : v.client.source); kv('Premier contact', fmtDate(v.firstContact));

  head('Chantier et projet');
  kv('Adresse du chantier', v.siteSame ? v.client.address : v.siteAddress); kv('Type de projet', type); kv('Description', v.desc);

  head('Budget et délais');
  kv('Budget visé', v.noBudget ? 'Non communiqué' : v.budget ? `${v.budget} €` : ''); kv('Livraison souhaitée', fmtDate(v.deadline)); kv('Contraintes', v.deadlineNote);

  if (v.materials.length || v.finishes.length || v.options.length || v.finishNote) {
    head('Finitions et matériaux');
    kv('Matériaux', v.materials.join(', ')); kv('Finition', v.finishes.join(', ')); kv('Options', v.options.join(', ')); kv('Précisions', v.finishNote);
  }
  if (Object.values(v.access).some(Boolean) || Object.values(v.tech).some(Boolean)) {
    head('Accès et technique');
    kv('Étage', v.access.floor); kv('Ascenseur', v.access.lift); kv('Stationnement', v.access.parking); kv('Accès', v.access.notes);
    kv('Hauteur sous plafond', v.tech.ceilingH ? `${v.tech.ceilingH} mm` : ''); kv('Murs d\'équerre', v.tech.square); kv('Technique', v.tech.notes);
  }
  head('Suivi');
  kv('Statut', v.status); kv('Prochaine relance', fmtDate(v.followUp)); kv('Raison de la perte', v.status === 'Perdu' ? v.lostReason : ''); kv('Notes internes', v.notes);

  // photos
  if (v.photos.length) {
    doc.addPage(); y = 20;
    head(`Photos (${v.photos.length})`);
    const colW = (CW - 6) / 2;
    for (let i = 0; i < v.photos.length; i += 2) {
      const pair = v.photos.slice(i, i + 2);
      const dims = await Promise.all(pair.map((p) => imgSize(p.data)));
      const hs = dims.map((d) => Math.min(72, (colW * d.h) / d.w));
      const caps = pair.map((p) => doc.splitTextToSize([p.zone, p.comment].filter(Boolean).join(' : ') || ' ', colW));
      const rowH = Math.max(...hs) + Math.max(...caps.map((c) => c.length)) * 4.6 + 6;
      need(rowH);
      pair.forEach((p, k) => {
        const x = M + k * (colW + 6);
        doc.addImage(p.data, 'JPEG', x, y, colW, hs[k], undefined, 'FAST');
        font(false, 9); doc.text(caps[k], x, y + hs[k] + 4.5);
      });
      y += rowH;
    }
  }

  // plan de dessus
  const plan = v.plan;
  if (plan && plan.contours.length) {
    doc.addPage(); y = 20;
    head('Plan de la pièce · vue de dessus');
    const img = topToDataURL(plan, 1500, 1000);
    doc.addImage(img, 'PNG', M, y, CW, (CW * 1000) / 1500, undefined, 'FAST'); y += (CW * 1000) / 1500 + 4;
    font(false, 8.5, MUT); doc.text('Plan schématique : les cotes écrites (en mm) font foi. Les cotes précédées de ~ ne sont pas mesurées.', M, y); y += 6;
    planWarnings(plan).forEach((w) => { need(6); font(true, 9.5, [163, 58, 43]); doc.text('! ' + w, M, y); y += 5.2; });
    if (plan.items.length) {
      head('Éléments');
      plan.items.forEach((it) => {
        const c = contourOf(plan, it.c); if (!c) return;
        const t = ITEM_TYPES[it.type] || ITEM_TYPES.door;
        need(6); font(false, 10); doc.text(`${t.label} · mur ${it.s + 1} (${fmtMm(segLen(c, it.s))} mm) · à ${fmtMm(it.d)} mm du début · ${it.w} x ${it.h} mm${it.sill ? ` · bas à ${it.sill} mm du sol` : ''}`, M, y); y += 5.2;
      });
    }
  }
  // plans de face
  for (let k = 0; plan && k < plan.elevs.length; k++) {
    const e = plan.elevs[k], info = elevInfo(plan, e);
    if (!info) continue;
    if (k % 2 === 0 || y > 150) { doc.addPage(); y = 20; }
    head(`FACE ${k + 1} · développé ${fmtMm(info.W)} mm · projeté ${fmtMm(info.proj)} mm · H ${fmtMm(e.H)} mm`, true);
    const img = elevToDataURL(plan, e, 1500, 900);
    const h = (CW * 900) / 1500;
    need(h + 10);
    doc.addImage(img, 'PNG', M, y, CW, h, undefined, 'FAST'); y += h + 5;
    info.notes.forEach((n) => { need(6); font(true, 9.5, BRN); doc.text(n.txt, M, y); y += 5; });
    if (info.unmeasured) { need(6); font(true, 9.5, [163, 58, 43]); doc.text(`! ${info.unmeasured} mur(s) de cette face sans cote mesurée`, M, y); y += 5; }
    e.els.filter((el) => el.k === 'rect').forEach((el) => { need(6); font(false, 10); doc.text(`${el.name || 'Rectangle'} : ${fmtMm(el.w)} x ${fmtMm(el.h)} mm (à ${fmtMm(el.x)} du bord gauche, bas à ${fmtMm(el.y)} du sol)`, M, y); y += 5; });
    e.els.filter((el) => el.k === 'text').forEach((el) => { need(6); font(false, 10); doc.text('Note : ' + el.txt, M, y); y += 5; });
    y += 4;
  }

  // pieds de page
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BRZ); doc.setLineWidth(0.2); doc.line(M, PH - 12, PW - M, PH - 12);
    font(false, 8, MUT);
    doc.text(`Barrena Estudio-Taller · ${v.client.name || ''} · document interne`, M, PH - 7.5);
    doc.text(`${i} / ${n}`, PW - M, PH - 7.5, { align: 'right' });
  }
  return doc.output('blob');
}
