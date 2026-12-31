// Devoirs Moodle publiés en double, un par groupe de TD : on ne garde que le tien.
/** true si le titre vise un autre groupe (« … Groupe 2 … » quand tu es dans le 1). Sans groupe réglé, rien n'est masqué. */
export function otherGroup(title, group) {
  const found = [...String(title || '').matchAll(/\b(?:groupe|grp)\s*(\d+)/gi)].map(m => +m[1]);
  return !!+group && found.length > 0 && !found.includes(+group);
}
