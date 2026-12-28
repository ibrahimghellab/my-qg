// Ramadan : données enregistrées.
import { DEFAULT, dayNo, isOn, toMakeUp } from '../../domain/ramadan.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';

export const ramadan = () => ({ ...DEFAULT, ...(S.get('ramadan') || {}) });
export const saveRamadan = patch => S.save({ ...ramadan(), ...patch });
export const ramadanOn = (d = today()) => isOn(ramadan(), d);
export const setLog = patch => { const r = ramadan(), td = today(); return saveRamadan({ log: { ...r.log, [td]: { ...(r.log[td] || {}), ...patch } } }); };
/** Visible deux mois avant, pendant, et après tant qu'il reste des jours à rattraper. */
export const visible = () => { const r = ramadan(), n = dayNo(r, today()); return n > -60 && n <= r.length + 7 || toMakeUp(r) > 0; };
