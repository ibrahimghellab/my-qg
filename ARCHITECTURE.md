# Comment le code est rangé

L'appli est en JavaScript sans framework. Le code vit dans `js/`, en cinq couches. Chacune ne lit que celles qui sont au-dessus d'elle.

| Couche | Rôle | Exemples |
| --- | --- | --- |
| `js/domain/` | Calculs purs : ni écran, ni stockage, ni réseau, ni horloge. Le jour et les données arrivent en paramètres. | `finance.js`, `schedule.js`, `wird.js`, `gym.js` |
| `js/data/` | Stockage sur le téléphone, synchro Supabase, services extérieurs | `store.js`, `moodle.js`, `push.js` |
| `js/ui/` | Briques d'affichage et registres communs à tous les modules | `kit.js`, `sheet.js`, `router.js`, `kinds.js` |
| `js/features/<module>/` | Un dossier par module | `budget/`, `wird/`, `gym/` |
| `js/app.js`, `js/app/` | Démarrage, navigation, gestes, notifications | `app/modules.js` : la liste des modules |

## Dans un module

| Fichier | Contenu | Lisible par les autres modules |
| --- | --- | --- |
| `model.js` | Lit les données et calcule. Jamais de HTML. | oui |
| `blocks.js` | Petits morceaux d'écran réutilisables | oui |
| `view.js` et autres écrans | Écrans, fiches, actions | non |
| `forms.js` | Fiches « nouveau / modifier », ajout par une phrase | non |
| `home.js` | Ce que le module montre à l'accueil : objet de la table, alertes | non |
| `index.js` | La liste des fichiers du module à charger | non (seulement `app/modules.js`) |

Un petit module peut tenir dans un seul `view.js` (voir `papers/`).

## Les registres

Un module se branche en s'enregistrant. Aucun autre fichier ne change.

| Appel | Effet | Fichier |
| --- | --- | --- |
| `route(id, {…})` | un écran `#id` | `ui/router.js` |
| `module(id, {…})` | sa tuile dans Modules | `ui/router.js` |
| `register({ 'nom': fn }, { noUndo })` | l'action de `data-action="nom"` ou `data-change="nom"` ; « Annuler » est automatique, sauf `noUndo` | `ui/actions.js` |
| `kind(type, titres, {…})` | la fiche d'un type d'élément | `ui/kinds.js` |
| `object(id, {…})` | un objet sur la table de l'accueil | `ui/objects.js` |
| `alertSource(ordre, fn)` | des alertes dans la cloche | `ui/alerts.js` |
| `quick({ type: fn })`, `quickForm(id, fn)` | l'ajout par une phrase, un champ d'ajout rapide | `ui/quick.js` |
| `topic('poids', { d, re, answer })` | une question comprise par « Demande à ton QG » | `ui/ask.js` |
| `on('ready', fn)` | un moment de la vie de l'appli : `start`, `ready`, `visible`, `leave`, `recovery` | `ui/hooks.js` |

## Ajouter un module

Exemple avec un module Lecture.

1. Créer `js/features/reading/view.js` :

   ```js
   // Lecture : livres en cours.
   import { plural } from '../../domain/format.js';
   import * as S from '../../data/store.js';
   import { kind } from '../../ui/kinds.js';
   import { list, row } from '../../ui/kit.js';
   import { module, route } from '../../ui/router.js';

   kind('book', ['Nouveau livre', 'Modifier le livre'], { label: 'livre', fields: () => [{ k: 'title', label: 'Titre', required: true, full: true }] });
   const render = () => list(S.all('book').map(b => row({ title: b.title, action: 'edit', data: { id: b.id } })));
   route('lecture', { title: 'Lecture', render, add: () => ({ kind: 'book', label: 'Nouveau livre' }) });
   module('lecture', { group: 'Organisation', ic: 'book', title: 'Lecture', order: 60, sub: () => plural(S.all('book').length, 'livre') });
   ```

2. Créer `js/features/reading/index.js` : `import './view.js';`
3. Ajouter une ligne dans `js/app/modules.js`.

Les calculs un peu longs vont dans `js/domain/reading.js`, avec un test dans `scripts/domain.test.mjs`.

## Travailler et mettre en ligne

```sh
npm install          # une fois : installe esbuild
npm run dev          # http://localhost:8080, sert js/ directement
npm test             # règles de rangement, calculs, notifications, mise en ligne
npm run release 2.8.0
```

`release` change le numéro de version, recopie les calculs partagés avec Supabase, réunit `js/` dans `dist/app.js`, puis lance les tests. Le téléphone ne télécharge que `dist/app.js` : il faut donc l'envoyer dans le même commit. Un test échoue s'il ne correspond plus à `js/`.

`scripts/check-architecture.mjs` refuse : une couche qui lit celle d'en dessous, un module qui lit l'intérieur d'un autre, une boucle entre fichiers, du HTML dans un `model.js`, l'horloge ou le stockage dans `domain/`, un import inutile ou inexistant.
