// Choisir un document à faire lire : photo, fichier du téléphone ou fichier Moodle du cours.
import { fileLink, moodle } from '../../data/moodle.js';
import * as S from '../../data/store.js';
import { register } from '../../ui/actions.js';
import { esc, icon, toast } from '../../ui/dom.js';
import { READABLE, readDoc } from '../../ui/files.js';
import { refresh } from '../../ui/hooks.js';

let src = null, reading = '', turn = 0; // src = { name, file } ou { name, text }
export const source = () => src;
export const clearSource = () => { src = null; reading = ''; turn++; };

/** Bloc « document » : ce qui est choisi, ou les façons de choisir. */
export function sourcePicker(courseId, { files = true } = {}) {
  if (reading) return `<p class="k-cap src-on">J’ouvre « ${esc(reading)} »…</p>`;
  if (src) return `<div class="src-on">${icon('file', 20)}<b>${esc(src.name)}</b><button class="iconbtn sm" data-action="src-clear" aria-label="Retirer ce document">${icon('x', 16)}</button></div>`;
  const list = files && moodle() ? (S.get(courseId)?.mdlFiles || []).filter(f => READABLE.test(f.name)) : [];
  return `<div class="src">${list.length ? `<select data-change="src-moodle" aria-label="Fichier Moodle du cours"><option value="">Un fichier Moodle du cours (${list.length})</option>${list.map(f => `<option value="${esc(f.url)}">${esc(f.name)}</option>`).join('')}</select>` : ''}
    <label class="btn ghost sm">${icon('upload', 16)}Un PDF ou une photo<input type="file" accept="image/*,.pdf,.docx,.pptx,.txt,.md" data-change="src-file" hidden></label></div>`;
}
async function open(name, get) {
  const me = ++turn; reading = name; refresh();
  try { const doc = await readDoc(await get(), name); if (me === turn) src = { name, ...doc }; }
  catch (e) { if (me === turn) toast(e.message); }
  finally { if (me === turn) { reading = ''; refresh(); } }
}
register({
  'src-clear': () => clearSource(),
  'src-file': el => { const f = el.files[0]; if (f) open(f.name || 'Photo', async () => f); return false; },
  'src-moodle': el => {
    const url = el.value, name = el.selectedOptions[0]?.textContent; if (!url) return false;
    open(name, async () => {
      let r; try { r = await fetch(fileLink(url)); } catch { throw new Error('Moodle ne répond pas. Vérifie ta connexion.'); }
      if (!r.ok || /json|html/.test(r.headers.get('content-type') || '')) throw new Error('Moodle refuse ce fichier. Reconnecte-toi dans Comptes école.');
      return r.blob();
    });
    return false;
  },
}, { noUndo: true });
