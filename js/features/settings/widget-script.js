// Le script à coller dans Scriptable (appli gratuite qui affiche des widgets). Il demande le résumé, le garde pour
// quand il n'y a pas de réseau, et le dessine. Paramètre du widget : budget, calories, wird, rendu ou ramadan.
export const widgetScript = ({ url, code, colors }) => `// Mon QG : widget. Ce texte contient ton code secret, ne le partage pas.
const URL_ = ${JSON.stringify(url)}, CODE = ${JSON.stringify(code)};
const COL = ${JSON.stringify(colors)};
const fm = FileManager.local(), FILE = fm.joinPath(fm.documentsDirectory(), "mon-qg-widget.json");
const read = () => { try { return JSON.parse(fm.readString(FILE)); } catch (e) { return null; } };

async function load() {
  const old = fm.fileExists(FILE) ? read() : null;
  try {
    let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    const r = new Request(URL_); r.method = "POST"; r.timeoutInterval = 12;
    r.headers = { "Content-Type": "application/json", "x-widget-code": CODE }; r.body = JSON.stringify({ tz });
    const j = await r.loadJSON();
    if (r.response.statusCode === 401) return { error: "Code refusé. Recopie le script depuis Mon QG." };
    if (!j || !j.tiles) throw new Error("réponse");
    j.at = Date.now(); fm.writeString(FILE, JSON.stringify(j)); return j;
  } catch (e) { return old ? Object.assign(old, { late: true }) : { error: "Pas de réseau" }; }
}
const color = (id, k) => { const c = COL[id] || COL.budget; return Color.dynamic(new Color(c[k]), new Color(c[k + 2])); };
const two = n => String(n).padStart(2, "0");
// Heure (ou jour) des derniers chiffres reçus, quand le réseau manque.
const stamp = d => { const t = new Date(d.at); return t.toDateString() === new Date().toDateString() ? two(t.getHours()) + ":" + two(t.getMinutes()) : two(t.getDate()) + "/" + two(t.getMonth() + 1); };

function text(box, s, font, id, lines, alpha) {
  const t = box.addText(String(s)); t.font = font; t.lineLimit = lines || 1; t.minimumScaleFactor = 0.6;
  if (id) t.textColor = color(id, 1); if (alpha) t.textOpacity = alpha; return t;
}
function bar(box, x, w) {
  if (x.part == null) return;
  box.addSpacer(6);
  const b = box.addStack(); b.size = new Size(w, 6); b.cornerRadius = 3; b.backgroundColor = new Color("#808080", 0.3); b.layoutHorizontally();
  const f = b.addStack(); f.size = new Size(Math.max(1, Math.round(w * Math.min(1, x.part))), 6); f.cornerRadius = 3; f.backgroundColor = color(x.id, 1); if (x.part < 1) b.addSpacer();
}
function small(w, d, x) {
  w.backgroundColor = color(x.id, 0); w.setPadding(14, 14, 14, 14);
  text(w, d.late ? x.t + " (" + stamp(d) + ")" : x.t, Font.mediumSystemFont(13), x.id, 1, 0.8);
  w.addSpacer();
  text(w, x.big, Font.boldRoundedSystemFont(34), x.id);
  text(w, x.sub, Font.systemFont(13), x.id, 2);
  bar(w, x, 110);
}
function medium(w, d, tiles) {
  w.setPadding(10, 10, 10, 10); w.backgroundColor = Color.dynamic(Color.white(), new Color("#14141a"));
  const row = w.addStack(); row.layoutHorizontally(); row.spacing = 8;
  const cell = (box, x, width, height, size) => {
    const c = box.addStack(); c.layoutVertically(); c.size = new Size(width, height); c.cornerRadius = 14; c.backgroundColor = color(x.id, 0); c.setPadding(8, 10, 8, 10);
    const line = (s, font, lines, alpha) => { const h = c.addStack(); h.layoutHorizontally(); text(h, s, font, x.id, lines, alpha); h.addSpacer(); };
    line(x.t, Font.mediumSystemFont(11), 1, 0.8); c.addSpacer(); line(x.big, Font.boldRoundedSystemFont(size), 1); line(x.sub, Font.systemFont(size > 24 ? 12 : 10), size > 24 ? 2 : 1);
  };
  cell(row, tiles[0], 118, 134, 28);
  const col = row.addStack(); col.layoutVertically(); col.spacing = 8;
  for (let i = 1; i < 5 && i < tiles.length; i += 2) {
    const l = col.addStack(); l.layoutHorizontally(); l.spacing = 8; const duo = tiles.slice(i, Math.min(i + 2, 5));
    duo.forEach(x => cell(l, x, duo.length === 1 ? 188 : 90, tiles.length <= 3 ? 134 : 63, 19));
  }
  if (d.late) { w.addSpacer(2); text(w, "Sans réseau, chiffres reçus : " + stamp(d), Font.systemFont(9), null, 1, 0.6); }
}
function lock(w, x, inline) {
  if (inline) { w.addText(x.t + " : " + x.big); return; }
  text(w, x.t, Font.mediumSystemFont(12), null, 1, 0.8); text(w, x.big, Font.boldRoundedSystemFont(22)); text(w, x.sub, Font.systemFont(12));
}

const data = await load(), w = new ListWidget(), kind = config.widgetFamily || "medium";
const want = String(args.widgetParameter || "").trim().toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
if (data.error || !data.tiles.length) { w.addText("Mon QG").font = Font.boldSystemFont(15); w.addSpacer(4); w.addText(data.error || "Rien à afficher").font = Font.systemFont(13); }
else {
  const one = data.tiles.find(x => x.id === want) || data.tiles[0], rest = data.tiles.filter(x => x !== one);
  if (kind === "small") small(w, data, one);
  else if (kind.startsWith("accessory")) lock(w, one, kind === "accessoryInline");
  else medium(w, data, [one, ...rest]);
}
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
Script.setWidget(w);
if (config.runsInApp) await w.presentMedium();
Script.complete();
`;
