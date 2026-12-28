// Santé : ajout d'un repas, d'un poids ou d'un sport par une phrase.
import { today } from '../../data/local.js';
import { quick, quicks } from '../../ui/quick.js';
import { describeMeal } from './meals.js';
import { saveWeight } from './weight.js';
import { openWorkout } from './workouts.js';

quick({
  meal: r => describeMeal(r.mealText || r.text),
  weight: r => r.kg ? saveWeight(r.kg) : quicks.task({ title: r.title, date: today() }),
  workout: r => openWorkout(null, { sport: r.sport, minutes: r.minutes || 60, intensity: r.intensity, date: r.date || today() }),
});
