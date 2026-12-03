# Apprentissage, profil de journée (lot e) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Naya apprend à quel moment l'utilisatrice fait vraiment chaque nature de travail (heure réelle où elle coche, le jour prévu) et, quand l'écart avec son profil de journée se répète, elle propose de le corriger, sans jamais l'imposer.

**Architecture:** Une fonction PURE observe les cochages des 60 derniers jours et en tire des propositions (`server/services/apprentissage/moments-reels.ts`). Un nouvel outil à valider, `corriger_profil`, passe par le mécanisme existant des propositions (`outilAValider`, `proposerHorsConversation`, `validerProposition`), affiché parmi les propositions du fil à l'accueil. Le matin, après le rangement, `proposerCorrectionsProfil` crée au plus une proposition par nature, et pas deux fois la même en 60 jours.

**Tech Stack:** Express, Drizzle/Neon, React Query, vitest, i18n `fr.ts`/`en.ts`. Aucune migration.

**Spec:** `docs/superpowers/specs/2026-12-02-intelligence-taches-design.md` (§4 « Il s'apprend ensuite… Naya propose de corriger le profil » ; §5 niveau 1).

**Hors de ce lot (décision de Claude, déléguée) :** §5 niveau 2 (cadences et sujets ajustés par les résultats) et niveau 3 (parcours anonymisés → propositions de méthode). Au 3 déc. 2026 il n'y a pas de quoi les régler : une seule réponse de prospect en base, aucun plan validé, aucun objectif atteint, pas de relevé Substack. Les construire maintenant, c'est fixer des seuils à l'aveugle. Ils viendront quand les premières données existeront. La calibration des durées (§5 niveau 1, durées) existe déjà (`duration-calibration.ts`).

## Global Constraints

- Textes via i18n (`t()`), garde anti-texte en dur (`client/src/locales/jsx-guard.test.ts`) ; clés fr ET en.
- Push sur main = déploiement : seulement avec le « oui » de Jeanne, jamais pendant un travail de fond.
- Activation : `planReboursActifPour(userId)`, et seulement si `profilJournee` n'est pas null (la question a été posée).
- Toujours une tendance avec un seuil minimal de données, jamais une correction automatique : rien ne change sans validation.
- `natureDe` (`shared/profil-journee.ts`) est la seule définition d'une nature.

## Review Focus

1. **Cochage en rattrapage** (une tâche d'hier cochée ce matin) : jamais compté. → test Task 1.
2. **Cochage pendant la pause déjeuner ou hors journée de travail** : compté nulle part. → test Task 1.
3. **Une proposition refusée** : pas reproposée pour la même nature avant 60 jours ; une proposition en attente n'est pas doublée. → test Task 3.
4. **Profil changé entre la proposition et la validation** : la validation applique seulement la nature proposée, sans écraser les autres. → test Task 2.
5. **Étapes de posts** (contentId) : exclues, elles ont leur propre placement. → test Task 1.

---

### Task 1: Moments observés (pur)

**Files:** Create `server/services/apprentissage/moments-reels.ts`, `moments-reels.test.ts`.

**Produces:**
```ts
export const FENETRE_JOURS = 60; export const MIN_COCHAGES = 8; export const PART_MIN = 0.75;
export interface Cochee { scheduledDate: string | null; completedAt: Date | string | null; contentId?: number | null; type?: string | null; taskEnergyType?: string | null; source?: string | null }
export interface Observation { nature: Nature; matin: number; apresMidi: number }
export function observerMoments(taches: Cochee[], j: { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean }): Observation[]
export interface PropositionProfil { nature: Nature; moment: "matin" | "apres_midi"; n: number; total: number }
export function propositionsDeProfil(obs: Observation[], profil: ProfilJournee): PropositionProfil[]
```
Règles : compte une tâche si `contentId == null`, `natureDe` non nulle, cochée le jour prévu (jour de Paris de `completedAt` = `scheduledDate`), à une minute de Paris dans `[debut, fin)` ; matin si `< dejeunerDebut`, après-midi si `≥ dejeunerFin` (ou `≥ dejeunerDebut` sans déjeuner) ; pendant le déjeuner : nulle part. Proposition si `matin + apresMidi ≥ MIN_COCHAGES`, la moitié dominante `≥ PART_MIN` du total, et `profil[nature]` différent de ce moment (« peu importe » compris). `n` = cochages dans la moitié dominante, `total` = matin + après-midi. Ordre : par `total` décroissant.

- [ ] **Step 1: tests qui échouent** (journée 09:00–18:00, déjeuner 12:00–13:00, dates hiver, Paris = UTC+1)
  - 9 créations cochées le jour prévu à 15:00 Paris et 1 à 10:00, profil `{creation:"matin"}` → `[{nature:"creation", moment:"apres_midi", n:9, total:10}]`.
  - les mêmes, profil `{creation:"apres_midi"}` → `[]` ; profil `{}` → la proposition (peu importe compte comme différent).
  - 7 cochages seulement → `[]` ; 6 après-midi / 4 matin (60 %) → `[]`.
  - une tâche cochée le lendemain de sa date → non comptée ; cochée à 12:30 → nulle part ; à 19:00 → nulle part ; avec `contentId` → non comptée ; `type:"planning"` sans énergie → non comptée.
  - sans déjeuner, une coche à 12:30 compte l'après-midi.
- [ ] **Step 2:** `npx vitest run server/services/apprentissage` → FAIL (module absent).
- [ ] **Step 3:** implémenter (`localWallClock("Europe/Paris", …)`, `parisTodayString`).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(apprentissage): moments réels par nature de travail`.

### Task 2: Outil à valider `corriger_profil`

**Files:** Create `server/services/apprentissage/corriger-profil.ts`, test. Modify le registre des outils de l'agent (`server/services/agent/registre.ts`) et `OUTILS_FIL_PROPOSITIONS` (`server/services/fil/etapes.ts`).

**Produces:** `OUTIL_CORRIGER_PROFIL: OutilPropose`, nom `"corriger_profil"`, args `{ nature: Nature; moment: "matin" | "apres_midi"; n: number; total: number }`, durée de vie 7 jours.
- `apercu` : refuse `fil_inactif` hors `planReboursActifPour`, `nature_invalide`, `moment_invalide`, `deja_applique` si `profil[nature] === moment` ; sinon `resume` « Ranger {la nature} {le matin|l'après-midi} : tu la coches à ce moment {n} fois sur {total} », un changement `{ libelle: nature, avant: moment actuel, apres: moment }`, empreinte `[]`.
- `executer` : relit le profil et écrit seulement `profil[nature] = moment` (les autres natures intactes), via `storage.upsertUserPreferences(userId, { profilJournee })` ; bilan « Profil mis à jour : … ».

- [ ] **Step 1: tests qui échouent** (storage mocké) : aperçu correct ; `deja_applique` ; `executer` sur un profil devenu `{prospection:"matin", creation:"matin"}` entre-temps n'écrit que `creation` ; l'outil figure dans le registre et dans `OUTILS_FIL_PROPOSITIONS` ; `validerArgs` refuse `moment:"soir"`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter, sur le modèle de `OUTIL_ALLEGEMENT` (`fil/allegement.ts`).
- [ ] **Step 4:** `npx vitest run server/services/apprentissage server/services/agent server/services/fil` → PASS.
- [ ] **Step 5:** commit `feat(apprentissage): proposition de corriger le profil de journée`.

### Task 3: Proposer le matin

**Files:** Create `server/services/apprentissage/proposer.ts`, `proposer-deps.ts`, test. Modify `server/services/auto-planner.ts` (après l'étape « 2 bis », même garde, `.catch` journalisé).

**Produces:** `proposerCorrectionsProfil(userId, maintenant, deps): Promise<{ proposees: number }>` ; deps : `profil`, `prefs` (comme `DepsRangement.prefs`), `cochees(userId, depuis: Date)` (tâches cochées depuis, non archivées), `dejaProposees(userId, depuis: Date)` → args `{nature}` des propositions `corriger_profil` créées depuis (tout statut), `proposer(userId, args, maintenant)` (= `proposerHorsConversation(userId, "corriger_profil", …)`).
Comportement : profil null → 0 ; sinon `propositionsDeProfil(observerMoments(...))`, en écartant toute nature proposée depuis 60 jours ; une proposition par nature restante.

- [ ] **Step 1: tests qui échouent** : crée une proposition quand le seuil est atteint ; rien si la nature a été proposée il y a 30 jours (refusée ou en attente) ; à nouveau après 61 jours ; profil null → 0, `cochees` jamais appelé ; une erreur de `proposer` n'empêche pas les autres natures.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter + brancher l'auto-planner.
- [ ] **Step 4:** `npx vitest run server/services/apprentissage server/services/auto-planner` → PASS.
- [ ] **Step 5:** commit `feat(apprentissage): Naya propose le matin de corriger le profil`.

### Task 4: Carte d'accueil

**Files:** Modify `client/src/pages/aujourdhui/PropositionEtapes.tsx` (carte `CarteProfil` pour `outil === "corriger_profil"`), `fil-logique.ts` (+ test : texte de la carte), `client/src/locales/fr.ts`, `en.ts`.

- Texte : « Tu fais {la création} plutôt {l'après-midi} : {n} fois sur {total}, ces deux derniers mois. Je la range {l'après-midi} désormais ? » ; boutons « Oui, range-la {l'après-midi} » (valider, `/api/agent/propositions/:id/valider`) et « Non merci » (`/api/agent/propositions/:id/annuler`). Après validation : invalider `/api/preferences` et les propositions.
- Clés : `profilJournee.proposition.{texte, accepter, refuser, erreur}` + `profilJournee.articles.{prospection, creation, reflexion, admin}` (« la prospection », …) + `profilJournee.momentsPhrase.{matin, apres_midi}` (« le matin », « l'après-midi »).
- Tenir à 390 px.

- [ ] **Step 1: tests qui échouent** : `texteCarteProfil(args, t)` rend les bons morceaux ; fr/en mêmes clés ; jsx-guard.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** `npx vitest run client` → PASS ; `npx tsc --noEmit` ; captures desktop + cadre 390 px.
- [ ] **Step 5:** commit `feat(apprentissage): carte « je range la … » à l'accueil`.

### Task 5: Essai sur les vraies données (lecture seule) et suite

- [ ] Script tsx en lecture seule sur la prod : `observerMoments` + `propositionsDeProfil` pour Jeanne avec son profil réel (ou `{prospection:"matin", creation:"apres_midi"}` s'il est encore null) ; aucune écriture. Attendu : les compteurs par nature, et `[]` ou des propositions cohérentes avec les chiffres.
- [ ] Suite complète `npx vitest run` + `npx tsc --noEmit` → verts. Ledger, revue finale, puis demander le « oui » pour pousser (aucune migration).
