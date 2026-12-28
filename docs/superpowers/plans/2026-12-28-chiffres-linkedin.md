# Chiffres LinkedIn par post : plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Montrer les chiffres de chaque post LinkedIn dans l'Atelier (liste et carte), lus par Metricool.

**Architecture:** Une lecture à part (`releve-linkedin.ts`), une logique pure (`chiffres-linkedin.ts`), une
route à part que la liste et la carte partagent. `statsDuProjet` et « Ce qui marche » ne bougent pas.

**Tech Stack:** Express, React, React Query, i18next, vitest.

**Spec:** `docs/superpowers/specs/2026-12-28-chiffres-linkedin-design.md`

## Global Constraints
- Lecture seule : aucun appel qui écrit, aucune migration, aucune mise en ligne sans le oui de Jeanne.
- Seuils : 30 jours, 180 jours, 5 posts, 3 posts, 48 h, 50 vues, ×1,5 et ×0,5.
- Chiffre absent : « non donné », jamais 0. Textes par `t()`, en français et en anglais.
- `npx tsc --noEmit` à zéro ; vitest avec une `DATABASE_URL` factice.

## Review Focus
- Date ou chiffre absent dans la réponse de Metricool : le post est ignoré ou « non donné », sans erreur. (tâche 1)
- Metricool en panne pour un compte sur deux : l'autre reste affiché. (tâche 2)
- Un compte neuf (moins de 3 posts) : pas de moyenne ni de verdict. (tâche 2)
- Deux posts Naya au même début de texte, à des jours différents : chacun garde ses chiffres. (tâche 2)
- Un post publié trop ancien pour avoir été lu : la carte ne dit rien, au lieu de « non donné ». (tâche 4)

### Task 1 : lire Metricool
**Files:** `server/services/metricool/client.ts`, `client.test.ts`
**Produces:** `StatLinkedinMc { id, publieLe, texte, url, vues, personnes, reactions, commentaires, partages }`
et `statsLinkedinMetricool(cx, debut, fin, f?) => {ok:true, posts} | RefusMc`.
- [ ] Tests : adresse et jeton ; champs lus ; `null` gardé ; date illisible ignorée ; doublon ignoré ; lien non https retiré ; 403, 400, 500, panne. Rouge, code, vert, commit.

### Task 2 : calculer
**Files:** `shared/chiffres-linkedin.ts`, `server/services/atelier/chiffres-linkedin.ts` (+ test), `ce-qui-marche.ts` (`retrouveur`, extrait de `rapprocher`)
**Produces:** `moyenneDuCompte(stats, maintenant)`, `lecture(stat, moyenne, maintenant)`, `compteLinkedin(...)`, types partagés.
- [ ] Tests : les seuils de la conception, un par un. Rouge, code, vert, commit.

### Task 3 : la route
**Files:** `server/services/metricool/releve-linkedin.ts` (+ test), `server/routes-chiffres-linkedin.ts` (+ test), `routes.ts`, `ce-qui-marche-deps.ts` (`jours`)
**Produces:** `GET /api/atelier-v2/chiffres-linkedin?projet=<id|tout>` → `ChiffresLinkedin { depuis, comptes, parPost }`.
- [ ] Tests : 403 hors interrupteur, 404 projet d'un autre, comptes, panne partielle, cache 20 min et 2 min. Rouge, code, vert, commit.

### Task 4 : l'écran
**Files:** `client/src/pages/atelier/v2/ChiffresLinkedin.tsx` (+ test), `CeQuiMarche.tsx`, `CarteBoard.tsx`, `Board.tsx`, `AtelierV2.tsx`, `lib/atelier-v2.ts`, `fr.ts`, `en.ts`
- [ ] Tests de rendu : ligne complète, « non donné », compte peu vu, panne, carte, déclinaison, post trop ancien. Rouge, code, vert, commit.

### Task 5 : contrôler
- [ ] Suite complète, types, build, écran ordinateur et téléphone avec un faux Metricool local, puis la liste du guide UX.
