// Santé : lecture d'un code-barres.
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { haptic, toast } from '../../ui/dom.js';
import { closeSheet, openSheet } from '../../ui/sheet.js';
import { mealEditor } from './meals.js';

/* ---------- code-barres : lecture (ZXing, local) + Open Food Facts ---------- */
let zx = null;
const loadZX = () => zx ??= import('../../../vendor/zxing/reader/index.js').then(m => {
  m.prepareZXingModule({ overrides: { locateFile: (p, prefix) => p.endsWith('.wasm') ? new URL('vendor/zxing/zxing_reader.wasm', location.href).href : prefix + p } });
  return m;
});
const RETAIL = { formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E'], tryHarder: true, maxNumberOfSymbols: 1 };
const validCode = s => /^\d{8,14}$/.test(s);

async function lookup(code) {
  const pick = p => {
    const n = p.nutriments || {};
    const kcal = n['energy-kcal_100g'] ?? (n.energy_100g != null ? n.energy_100g / 4.184 : null);
    return { name: [p.product_name_fr || p.product_name, p.brands?.split(',')[0]].filter(Boolean).join(' · ') || `Produit ${code}`,
      kcal100: kcal, p100: n.proteins_100g, c100: n.carbohydrates_100g, f100: n.fat_100g, fi100: n.fiber_100g,
      serving: +p.serving_quantity || null, servingLabel: p.serving_size || '', pack: +p.product_quantity || null };
  };
  const fields = 'product_name,product_name_fr,brands,nutriments,serving_size,serving_quantity,product_quantity';
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${fields}`);
    if (r.ok || r.status === 404) { const j = await r.json(); return j.product ? pick(j.product) : null; }
    throw new Error('off ' + r.status);
  } catch (e) {
    if (!S.supa || !S.session) throw new Error('Open Food Facts ne répond pas. Réessaie plus tard.');
    const { data, error } = await S.supa.functions.invoke('food', { body: { barcode: code } });
    if (error) throw new Error('Open Food Facts ne répond pas. Réessaie plus tard.');
    return data.product ? pick(data.product) : null;
  }
}

async function onCode(code) {
  closeSheet();
  toast('Recherche du produit…');
  let p;
  try { p = await lookup(code); } catch (e) { toast(e.message); return; }
  if (!p || p.kcal100 == null) {
    toast(p ? 'Calories absentes pour ce produit : saisis-les.' : 'Produit inconnu d’Open Food Facts : saisis-le à la main.');
    mealEditor({ result: { title: p?.name || '', items: [{ name: p?.name || '', grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 }] }, source: 'code-barres' });
    return;
  }
  const g = p.serving || 100, k = g / 100, r0 = x => Math.round((+x || 0) * k);
  const note = `${Math.round(p.kcal100)} kcal pour 100 g${p.serving ? ` · portion conseillée : ${p.servingLabel || p.serving + ' g'}` : ''}${p.pack ? ` · paquet : ${p.pack} g` : ''}. Mets les grammes que tu as mangés.`;
  mealEditor({ result: { title: p.name, note, items: [{ name: p.name, grams: g, kcal: r0(p.kcal100), protein: r0(p.p100), carbs: r0(p.c100), fat: r0(p.f100), ...(p.fi100 != null ? { fiber: r0(p.fi100) } : {}) }] }, source: 'code-barres' });
}

function openScanner() {
  let stream = null, stop = false, busy = false;
  const sheet = openSheet(`<h2>Scanner un code-barres</h2>
    <div class="scan-box"><video playsinline muted autoplay></video><span class="scan-line"></span></div>
    <p class="muted scan-msg">Vise le code-barres du paquet, bien à plat et éclairé.</p>
    <form class="quick-in scan-manual"><input inputmode="numeric" pattern="[0-9]*" placeholder="Ou tape les chiffres sous le code" aria-label="Chiffres du code-barres"><button class="btn sm">OK</button></form>
    <label class="link scan-file">Ou prendre une photo du code<input type="file" accept="image/*" hidden></label>
    <div class="sheet-foot"><span class="spacer"></span><button class="btn ghost" data-s="close">Fermer</button></div>`,
    { onClose: () => { stop = true; stream?.getTracks().forEach(t => t.stop()); } });
  const video = sheet.querySelector('video'), msg = sheet.querySelector('.scan-msg');
  const found = code => { if (stop) return; stop = true; haptic(); stream?.getTracks().forEach(t => t.stop()); onCode(code); };
  sheet.querySelector('[data-s=close]').addEventListener('click', closeSheet);
  sheet.querySelector('.scan-manual').addEventListener('submit', e => {
    e.preventDefault(); const v = e.target.querySelector('input').value.replace(/\D/g, '');
    if (validCode(v)) found(v); else toast('Un code-barres fait 8 à 13 chiffres.');
  });
  sheet.querySelector('.scan-file input').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    msg.textContent = 'Lecture de la photo…';
    try { const m = await loadZX(); const r = (await m.readBarcodesFromImageFile(f, RETAIL)).find(x => x.isValid); if (r) found(r.text); else msg.textContent = 'Aucun code-barres lisible sur la photo. Réessaie de plus près.'; }
    catch (err) { msg.textContent = 'Lecture impossible : ' + err.message; }
  });
  (async () => {
    const native = 'BarcodeDetector' in window ? await BarcodeDetector.getSupportedFormats?.().then(f => f.includes('ean_13') ? new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }) : null).catch(() => null) : null;
    const m = native ? null : loadZX();
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (err) { sheet.querySelector('.scan-box').hidden = true; msg.textContent = 'Caméra inaccessible : autorise-la dans les réglages, ou tape les chiffres / prends une photo du code.'; return; }
    if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
    video.srcObject = stream; await video.play().catch(() => {});
    const zxm = m && await m;
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (stop) return;
      if (!busy && video.readyState >= 2 && video.videoWidth) {
        busy = true;
        try {
          if (native) { const r = await native.detect(video); if (r[0]?.rawValue) return found(r[0].rawValue); }
          else {
            const vw = video.videoWidth, vh = video.videoHeight, w = Math.round(vw * 0.9), h = Math.round(vh * 0.5);
            c.width = w; c.height = h; ctx.drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, w, h);
            const r = (await zxm.readBarcodesFromImageData(ctx.getImageData(0, 0, w, h), RETAIL)).find(x => x.isValid);
            if (r) return found(r.text);
          }
        } catch (e) { console.warn(e); }
        busy = false;
      }
      setTimeout(tick, 120);
    };
    tick();
  })();
}

register({
  'h-scan': () => openScanner(),
}, { noUndo: true });
