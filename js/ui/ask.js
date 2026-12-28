// Questions : chaque module déclare ce qu'il sait répondre. Une réponse vient toujours des données, jamais de l'IA.
//   topic('poids', { d: 'poids, évolution', re: /poids|pese/, ex: 'Je pèse combien ?', answer({ text, what, range }) })
// answer renvoie { big, sub, rows: [[a, b]], href, go } ou { none: 'pourquoi je ne sais pas' }, ou null si la question n'est pas comprise.
export const TOPICS = [];
export const topic = (id, def) => { TOPICS.push({ id, period: 'month', ...def }); };
