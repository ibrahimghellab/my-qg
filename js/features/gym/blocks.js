// Salle : petite courbe.
/** Mini courbe décorative (la valeur exacte est écrite à côté). */
export function spark(runs) {
  const pts = runs.filter(r => r.w != null).slice(0, 12).reverse(); if (pts.length < 2) return '';
  const ws = pts.map(r => r.w), lo = Math.min(...ws), hi = Math.max(...ws), W = 64, H = 22, k = hi > lo ? (H - 6) / (hi - lo) : 0;
  const xy = pts.map((r, i) => [3 + i * (W - 6) / (pts.length - 1), hi > lo ? H - 3 - (r.w - lo) * k : H / 2]);
  return `<svg class="gym-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/><circle cx="${xy[xy.length - 1][0].toFixed(1)}" cy="${xy[xy.length - 1][1].toFixed(1)}" r="2.5"/></svg>`;
}
