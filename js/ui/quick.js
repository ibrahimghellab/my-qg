// Ajout rapide : chaque module dit ici ce qu'il fait d'une phrase ou d'un champ d'ajout.
import { localParse as parse } from '../domain/phrase.js';
import { today } from '../data/local.js';

export const pad = n => String(n).padStart(2, '0');
/** Analyse sur l'appareil : date, heure et titre nettoyé. */
export const localParse = (text, td = today()) => { const d = new Date(); return parse(text, td, `${pad(d.getHours())}:${pad(d.getMinutes())}`); };

/** Ce que chaque module fait d'une phrase comprise : { type: r => … } (r : title, date, time, rule, text…). */
export const quicks = {};
export const quick = o => Object.assign(quicks, o);

/** Champs d'ajout rapide dans la page : <form data-quick="task">. fn(texte, formulaire). */
export const quickForms = {};
export const quickForm = (id, fn) => { quickForms[id] = fn; };
