// Photos et documents préparés sur le téléphone avant l'envoi.
import { officeText } from '../data/docs.js';

/** Photo → JPEG réduit : { data: 'data:image/jpeg;base64,…', url } (url sert à l'afficher, à libérer ensuite). */
export function shrink(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve({ data: c.toDataURL('image/jpeg', 0.8), url });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}

const MAX = 10e6;
export const READABLE = /\.(pdf|docx|pptx|txt|md|png|jpe?g)$/i;
const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Fichier illisible.')); r.readAsDataURL(blob); });
/** Document → ce que l'assistant sait lire : { file: { mime, data } } pour un PDF ou une photo, { text } pour Word, PowerPoint et le texte. */
export async function readDoc(blob, name = blob.name || '') {
  if (blob.type.startsWith('image/') || /\.(png|jpe?g|heic)$/i.test(name)) { const { data, url } = await shrink(blob, 1800); URL.revokeObjectURL(url); return { file: { mime: 'image/jpeg', data } }; }
  if (blob.type === 'application/pdf' || /\.pdf$/i.test(name)) {
    if (blob.size > MAX) throw new Error('Fichier trop lourd (10 Mo au plus).');
    return { file: { mime: 'application/pdf', data: await dataUrl(blob) } };
  }
  const text = /\.(docx|pptx)$/i.test(name) ? await officeText(blob, name) : /\.(txt|md)$/i.test(name) || blob.type.startsWith('text/') ? await blob.text() : null;
  if (text == null) throw new Error('Je lis les PDF, les photos, Word (.docx) et PowerPoint (.pptx). Enregistre ce fichier en PDF.');
  if (!text.trim()) throw new Error('Il n’y a pas de texte dans ce fichier.');
  return { text: text.slice(0, 115000) };
}
