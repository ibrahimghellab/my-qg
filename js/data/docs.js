// Texte des fichiers Word et PowerPoint, lu sur le téléphone (ce sont des archives zip de fichiers XML).
const inflate = async bytes => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

/** Fichiers d'une archive dont le nom correspond à `re` : [{ name, text }]. */
async function unzip(blob, re) {
  const buf = await blob.arrayBuffer(), v = new DataView(buf), u = new Uint8Array(buf), dec = new TextDecoder(), out = [];
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Fichier illisible.');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = dec.decode(u.subarray(p + 46, p + 46 + nl));
    if (re.test(name)) {
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u.subarray(s, s + size);
      out.push({ name, text: dec.decode(how ? await inflate(raw) : raw) });
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = xml => xml.replace(/<\/(w|a):p>/g, '\n').replace(/<(w|a):(tab|br)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[\da-f]+|\w+);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(parseInt(k.replace(/^#x?/i, ''), /^#x/i.test(k) ? 16 : 10) || 32) : ENT[k] ?? m).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

/** Texte d'un .docx, ou d'un .pptx avec le numéro de chaque page. */
export async function officeText(blob, name) {
  if (/\.docx$/i.test(name)) return (await unzip(blob, /^word\/document\.xml$/)).map(f => plain(f.text)).join('\n');
  const n = f => +f.name.match(/(\d+)\.xml$/)[1];
  return (await unzip(blob, /^ppt\/slides\/slide\d+\.xml$/)).sort((a, b) => n(a) - n(b)).map(f => `Page ${n(f)} :\n${plain(f.text)}`).join('\n\n');
}
