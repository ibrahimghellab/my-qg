// Études : aiguillage entre les onglets.
import { plural } from '../../domain/format.js';
import { diffDays } from '../../domain/schedule.js';
import { today } from '../../data/local.js';
import * as S from '../../data/store.js';
import { tabs } from '../../ui/kit.js';
import { module, route } from '../../ui/router.js';
import { renderCards } from './cards.js';
import { renderEvals, renderOverview } from './evals.js';
import { mountFocus, renderFocus } from './focus.js';
import { renderGrades } from './grades.js';
import * as D from './model.js';
import { STUDY_TABS } from './model.js';
import { renderTimetable } from './timetable.js';

function renderStudy(sub) {
  if (sub === 'evaluations' || sub === 'examens') return renderEvals();
  if (sub === 'focus') return renderFocus();
  const body = sub === 'notes' ? renderGrades() : sub === 'fiches' ? renderCards() : sub === 'cours' ? renderTimetable() : null;
  return body == null ? renderOverview() : tabs(STUDY_TABS, 'etudes/' + sub) + body;
}

const STUDY_ADD = { cours: ['course', 'Nouveau cours'], notes: ['grade', 'Nouvelle note'], evaluations: ['exam', 'Nouveau DE'], fiches: ['card', 'Nouvelle fiche'] };
route('etudes', { title: 'Études', render: renderStudy, mount: arg => { if (arg === 'focus') mountFocus(); },
  add: arg => STUDY_ADD[arg] ? { kind: STUDY_ADD[arg][0], label: STUDY_ADD[arg][1] } : null });
module('etudes', { group: 'Travail et études', ic: 'cap', title: 'Études', order: 35, value: () => { const x = D.upcoming()[0]; return x ? (diffDays(today(), x.date) ? 'J-' + diffDays(today(), x.date) : 'Auj.') : ''; },
  alert: () => { const x = D.upcoming()[0]; return !!x && diffDays(today(), x.date) <= 3; }, sub: () => {
  const td = today(), x = D.upcoming()[0];
  return x ? `${(D.TYPE_LABEL[x.type] || 'Éval.')} : ${x.title}` : S.all('course').length ? plural(S.all('course').length, 'matière') : 'Cours, notes, fiches'; } });
