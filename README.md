# Mon QG

Mon organiseur perso, installable sur iPhone : tâches, rappels quotidiens, cours, notes et examens, fiches de révision, minuteur Focus, habitudes et routines, bilan de la semaine, papiers et échéances, abonnements, budget et listes.

- **Hors connexion** : les données vivent d'abord sur le téléphone.
- **Synchronisation** entre téléphone et ordinateur grâce à un compte (Supabase, gratuit).
- **Vraies notifications**, même appli fermée : rappels, tâches avec une heure, cours (15 min avant), examens (J-7 et la veille), échéances, prélèvements, habitudes, routines, résumé du matin et bilan du dimanche.

Sans configuration, l'appli fonctionne déjà, mais seulement sur l'appareil, sans compte ni notifications appli fermée.

---

## Mise en ligne automatique (CI/CD)

À chaque envoi, GitHub vérifie le code (tests, fichiers à jour, types des fonctions, essai dans un navigateur). Sur `main`, il met ensuite en ligne, seulement si tout passe. Deux réglages à faire une fois :

1. **Fonctions Supabase** : sur supabase.com, *Account > Access Tokens*, crée un jeton. Sur GitHub, *Settings > Secrets and variables > Actions > New repository secret*, nom `SUPABASE_ACCESS_TOKEN`. Ne le colle nulle part ailleurs.
2. **Site** : *Settings > Pages > Source* : choisis **GitHub Actions**. Puis *Settings > Secrets and variables > Actions > Variables*, crée `PAGES_VIA_ACTIONS` avec la valeur `true`.

Tant que ces réglages manquent, rien ne casse : les fonctions se déploient à la main comme ci-dessous, et le site depuis la branche `main`. `supabase/schema.sql` et `cron.sql` restent à exécuter à la main quand ils changent.

## Mise en route (environ 20 minutes, une seule fois)

### 1. Mettre l'appli en ligne avec GitHub Pages

1. Sur GitHub, ouvre le dépôt, puis **Settings > Pages**.
2. Dans **Source**, choisis **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis **Save**.
3. Une à deux minutes plus tard, l'adresse s'affiche, par exemple `https://ton-pseudo.github.io/mon-qg/`.

### 2. Créer le projet Supabase

1. Crée un compte sur [supabase.com](https://supabase.com), puis **New project** (région : Europe, Paris ou Francfort). Note le mot de passe de la base.
2. **SQL Editor > New query** : colle le contenu de [`supabase/schema.sql`](supabase/schema.sql), puis **Run**.
3. **Authentication > URL Configuration** : dans *Site URL*, mets l'adresse GitHub Pages de l'étape 1.
4. Facultatif, pour aller plus vite : **Authentication > Providers > Email**, désactive *Confirm email* (sinon il faut cliquer le lien reçu par e-mail avant la première connexion).
5. **Project Settings > API** : copie le **Project URL** et la clé **anon public**, puis colle-les dans [`js/data/config.js`](js/data/config.js) (`SUPABASE_URL` et `SUPABASE_ANON_KEY`). Ces deux valeurs sont publiques par conception : la sécurité vient des règles de la base, qui ne laissent chacun voir que ses propres données.

### 3. Déployer la fonction qui envoie les notifications

1. **Edge Functions > Deploy a new function > Via Editor**, nom : `send-notifications`.
2. Crée deux fichiers dans l'éditeur, `index.ts` et `schedule.js`, et colle le contenu des fichiers du même nom du dossier [`supabase/functions/send-notifications/`](supabase/functions/send-notifications/). Puis **Deploy**.
3. Dans les réglages de la fonction, **désactive « Enforce JWT verification »** (la fonction vérifie elle-même qui l'appelle).
4. **Edge Functions > Secrets** : ajoute
   - `VAPID_PUBLIC_KEY` : la valeur de `VAPID_PUBLIC_KEY` dans `js/data/config.js`
   - `VAPID_PRIVATE_KEY` : la clé privée qui va avec (fournie à part, **ne jamais la mettre dans le dépôt**)
   - `VAPID_SUBJECT` : `mailto:` suivi de ton adresse e-mail
   - `CRON_SECRET` : une longue chaîne au hasard de ton choix

   Pour générer une nouvelle paire de clés : `npx web-push generate-vapid-keys`. Pense alors à remplacer aussi la clé publique dans `js/data/config.js`.

Recommence pour une deuxième fonction, `ical-proxy`, avec le fichier [`supabase/functions/ical-proxy/index.ts`](supabase/functions/ical-proxy/index.ts) (JWT verification désactivée aussi). Elle permet de s'abonner à des calendriers existants (Google, iCloud, Outlook, emploi du temps) depuis l'onglet Calendrier.

### Surveillance des offres Complétude (facultatif)

La fonction [`completude-watch`](supabase/functions/completude-watch/index.ts) se connecte à l'espace intervenant Complétude (avec l'accord du titulaire du compte), relève « Mes offres de cours » toutes les 5 minutes de 8 h à 20 h et envoie une notification pour chaque nouvelle offre. Secrets nécessaires : `COMPLETUDE_LOGIN`, `COMPLETUDE_PASSWORD` (saisis par l'utilisateur dans Supabase, jamais dans le code) et `QG_OWNER_ID` (identifiant du compte Mon QG). La planification est dans `supabase/cron.sql`. Les offres contiennent des informations sur des familles : elles restent privées dans le compte.

### Connexion bancaire (facultatif)

La fonction [`bank`](supabase/functions/bank/index.ts) lit tes comptes en lecture seule via Enable Banking (mode « restreint », gratuit pour tes propres comptes) : soldes et opérations, importées dans le Budget 2 fois par jour avec une catégorie automatique, virements entre tes comptes exclus des totaux. Secrets : `EB_APP_ID` (nom du fichier .pem), `EB_PRIVATE_KEY` (contenu du .pem), `QG_OWNER_ID`. URL de redirection à déclarer chez Enable Banking : `https://VOTRE-PROJET.supabase.co/functions/v1/bank`.

### Calories en photo (facultatif)

La fonction [`food`](supabase/functions/food/index.ts) estime les calories d'un plat à partir d'une photo ou d'une description, avec l'API Gemini (offre gratuite). Crée une clé sur aistudio.google.com puis ajoute-la dans les secrets Supabase sous le nom `GEMINI_API_KEY` (et `QG_OWNER_ID`). `GEMINI_MODEL` permet d'imposer un modèle précis. Les photos ne sont pas stockées ; sur l'offre gratuite, Google peut les utiliser pour améliorer ses modèles.

### Assistant (facultatif)

La fonction [`assistant`](supabase/functions/assistant/index.ts) utilise la même clé Gemini pour découper un rendu, tirer des fiches et un examen blanc d'un cours, lire le calendrier du Ramadan, comprendre une question et préparer le plan d'un rapport. Elle ne stocke rien et ne répond qu'au propriétaire du compte. Même remarque que pour les photos : n'envoie rien de confidentiel.

La fonction [`widget`](supabase/functions/widget/index.ts) (JWT verification désactivée) donne au widget de l'iPhone un court résumé : prochain rendez-vous, budget du jour, calories, wird, évaluation. Elle demande un code secret créé dans l'appli (**Réglages > Widget**), et ce code ne donne accès à rien d'autre. Colle tous les fichiers du dossier.

### 4. Lancer la vérification chaque minute

**SQL Editor > New query** : colle [`supabase/cron.sql`](supabase/cron.sql), remplace `VOTRE-PROJET` et `VOTRE-SECRET` (la même valeur que `CRON_SECRET`), puis **Run**.

### 5. Installer l'appli sur l'iPhone

1. Ouvre l'adresse GitHub Pages dans **Safari**.
2. Touche **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvre **Mon QG** depuis l'icône, puis va dans **Plus > Réglages** : crée ton compte, connecte-toi, touche **Activer** dans *Notifications*, puis **Tester**.

Sur iPhone, les notifications web ne fonctionnent qu'une fois l'appli ajoutée à l'écran d'accueil (iOS 16.4 ou plus récent).

---

## Organisation du code

Tout est expliqué dans [ARCHITECTURE.md](ARCHITECTURE.md) : les couches, les registres, comment ajouter un module, comment mettre une version en ligne.

| Dossier | Contenu |
| --- | --- |
| `index.html`, `css/`, `fonts/`, `icons/` | L'interface |
| `js/` | Le code, rangé par couches et par module |
| `dist/app.js` | Le code réuni en un seul fichier par `npm run release`, celui que l'appli charge |
| `sw.js`, `manifest.webmanifest` | Mode hors connexion, installation, réception des notifications |
| `supabase/` | Schéma de la base, fonctions, planification |
| `scripts/` | Serveur de travail, tests, mise en ligne |

Après un changement dans `js/` (la configuration comprise), lance `npm run release` avec un nouveau numéro de version.
