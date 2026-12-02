# Déclencheurs et rattrapage (lot c) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le plan à rebours validé réagit à la réalité : une tâche critique ratée revient en tête du jour ouvré suivant et ce qui en dépend passe derrière elle ; un retard de cadence est étalé sur 2 à 3 semaines (ou, s'il ne tient pas, Naya propose de repousser l'échéance) ; un levier fait déclenche ses suites ; une réponse positive fait avancer la frise ; un réel qui marche propose un prolongement. Chaque rattrapage laisse une ligne annulable dans la carte « Ce que j'ai repris ».

**Architecture:** Trois points d'entrée existants, étendus. (1) Le placement glissant (`fil/plan-placement.ts`) pose aussi les liens « doit exister avant » (`task_dependencies`) et crée les tâches déclenchées par les tâches du plan cochées. (2) Un nouveau module `fil/plan-evenements.ts`, appelé par `placerFenetresActives` avant chaque placement, lit les signaux (réponse positive, réel) et avance la frise. (3) La reprise du matin et du soir (`reprise/index.ts`) sort les tâches du plan du jugement de l'IA : remise en tête pour les critiques, étalement pour les cadences, décalage des dépendantes. Tout passe par le journal `reprises_taches` déjà affiché et annulable.

**Tech Stack:** Express, Drizzle (Neon), React + React Query, vitest, i18n `fr.ts` / `en.ts`.

**Spec:** `docs/superpowers/specs/2026-12-02-intelligence-taches-design.md` (§2 « Quand la réalité s'écarte du plan », §3, décisions 2, 5, 6). Plan du lot (b) : `docs/superpowers/plans/2026-12-02-plan-rebours-lot-b.md`.

## Global Constraints

- Textes de l'interface via i18n (`t()`), dans `fr.ts` ET `en.ts` ; gardes `client/src/locales/jsx-guard.test.ts` et `keys-exist` vertes. Les `raison` du journal sont des textes serveur en français, comme les lignes existantes.
- « Jamais de report à l'aveugle, Naya agit seule, tout est annulable. »
- Rattrapage : « Jamais tout d'un coup, et jamais après la fin de journée. »
- Décision 5 : la reprise ne peut ni archiver ni fusionner une tâche critique ; seulement la remettre au jour suivant (ou la reformuler en gardant `critique`).
- Décision 2 : un levier avec `module` ne crée aucune tâche. Ce lot ne pilote pas la cadence des modules (voir Ruling R3).
- Décision 6 : réponse classée positive (`outreach_messages.reponse_tonalite = 'positive'`) ; réel ≥ 2 × la médiane des vues des réels sur 90 jours, d'après Metricool ; sans relevé, pas de déclencheur, on n'invente rien.
- Hors périmètre : agir à la place de l'utilisatrice (envoyer, relancer). Naya place et rappelle.
- Migration Drizzle `0060`, répétée sur une branche Neon, appliquée en prod AVANT le push. Push sur main = déploiement, seulement avec le « oui » de Jeanne.
- Rien de ce qui est nouveau côté plan ne tourne hors `planReboursActifPour(userId)`, sauf la reprise, qui ne touche que des tâches `source = 'plan_rebours'` (elles n'existent que pour les comptes activés).

## Rulings pris en écrivant ce plan (à relire par Jeanne)

- **R1. Moment des signaux.** Réponses positives, réels et tâches cochées sont lus au passage du matin (hook « 1 octies »), pas à l'instant. Un déclencheur a toujours au moins un jour de délai, et la frise avancée le lendemain matin suffit. *Coût si faux :* un jour de latence.
- **R2. Mémoire des signaux.** Chaque signal traité est noté sur le plan (`plans_objectif.evenements`, liste de clés). Une avance annulée ne revient donc pas le lendemain.
- **R3. Cadence des modules.** L'exemple de la spec (« 8 contacts au lieu de 15 ») est la prospection, qui a sa propre machinerie de volume. Ce lot étale le retard des leviers SANS module. Le pilotage des modules par le plan (décision 2) reste à faire, au lot (d). *Coût si faux :* le retard de prospection n'est pas étalé par le plan.
- **R4. « En tête du jour ouvré suivant ».** Cela veut dire : le jour imposé (`jourExact` = premier jour ouvré de la reprise), au premier créneau libre. Réordonner toute la journée autour de la tâche critique relève de l'orchestre, au lot (d).
- **R5. Remise d'une tâche critique : information, pas annulation.** Une tâche critique ratée qu'on remettrait à sa date passée n'a pas de sens, et on ne peut pas l'archiver (décision 5). La ligne s'affiche donc sans bouton. Toutes les autres lignes de ce lot sont annulables.
- **R6. Capacité de rattrapage d'un levier.** Au plus `max(1, round(cadence par semaine))` occurrences rattrapées par semaine, sur 3 semaines au plus. Autrement dit, jamais plus que le double du rythme normal. Le surplus est archivé (annulable), et Naya propose de repousser l'échéance d'autant de semaines.
- **R7. Avance sur réponse positive.** Elle cible la phase de l'étape que vise un levier à module (`prospection` ou `envois`) par un `declenche` sans délai : dans la méthode, `prospection-froid → contacts-chauds`. Naya confirme les étapes intermédiaires une à une. Elle s'arrête devant une phase qui a encore une tâche critique ouverte, car on ne saute pas une fondation. Annuler remet les statuts et les conditions des étapes à leur état d'avant.
- **R8. Réel.** Seuls les `instagram_reels` comptent, avec au moins 5 réels mesurés sur 90 jours et une médiane non nulle. Le réel doit être publié dans les 7 derniers jours. Une seule tâche par passage, sur le premier plan valide du projet relié à la marque Metricool.
- **R9. Déclenchement d'un levier fait.** Une tâche du plan cochée, issue d'un levier, crée une tâche pour chaque `declenche` dont la cible est un levier et qui a des `delaisJours`, même si la cible a un module. La machinerie de ce module n'a pas vu cet envoi manuel. Une cible qui est une étape ne crée rien : c'est le rôle des signaux et des étapes. Une date passée est ramenée à aujourd'hui.
- **R10. Correctif du lot (b).** Le placement prenait l'étape `status = 'active'`. Or une étape débloquée après confirmation passe à `unlocked`, et le plan s'arrêtait donc après la phase 1. L'étape en cours devient la première étape de l'objectif, par `order`, au statut `active` ou `unlocked`.

## Review Focus

1. Une tâche critique ratée deux matins de suite : elle revient chaque fois en tête du premier jour ouvré, sans doublon, et n'est jamais confiée à l'IA. Test en Tâche 4.
2. Une réponse positive arrivée AVANT la validation du plan, ou un signal déjà noté puis annulé : aucune avance. Tests en Tâche 6.
3. Un relevé Metricool avec moins de 5 réels, une médiane nulle ou une lecture refusée : aucun déclencheur. Test en Tâche 7.
4. Une tâche déclenchée dont la date tombe dans le passé, ou un jour non travaillé : posée aujourd'hui, ou au jour ouvré suivant par le mécanisme existant de `placerFenetre`. Test en Tâche 3.
5. Un retard qui dépasse la capacité : rien n'est posé au-delà de 3 semaines, ni après la fin de journée, et le plan porte une échéance suggérée. Test en Tâche 5.

---

### Task 1: L'étape en cours, et la migration 0060

**Files:**
- Modify: `server/services/fil/plan-placement.ts` (ajouter `etapeEnCours`)
- Modify: `server/services/fil/plan-placement-deps.ts` (`etapeActive` lit toutes les étapes de l'objectif et appelle `etapeEnCours`)
- Modify: `shared/schema.ts` (`plansObjectif` : `evenements`, `echeanceSuggeree`)
- Create: `migrations/0060_*.sql` (via `npx drizzle-kit generate`), avec le journal et le snapshot
- Test: `server/services/fil/plan-placement.test.ts`

**Interfaces:**
- Produces: `etapeEnCours(etapes: { id: number; status: string; order: number | null }[]): { id: number } | undefined` (PURE).
- Produces: les colonnes `plansObjectif.evenements: jsonb('evenements').$type<string[]>().notNull().default([])` et `plansObjectif.echeanceSuggeree: date('echeance_suggeree', { mode: 'string' })` (nullable).

- [ ] **Step 1: Write the failing test** (`describe("etapeEnCours")`)

```ts
it("la première étape active ou débloquée, par ordre", () => {
  expect(etapeEnCours([{ id: 1, status: "completed", order: 0 }, { id: 3, status: "locked", order: 2 }, { id: 2, status: "unlocked", order: 1 }])).toEqual({ id: 2 });
  expect(etapeEnCours([{ id: 1, status: "active", order: 0 }])).toEqual({ id: 1 });
  expect(etapeEnCours([{ id: 1, status: "completed", order: 0 }, { id: 2, status: "skipped", order: 1 }])).toBeUndefined();
});
```

- [ ] **Step 2: Run it** : `npx vitest run server/services/fil/plan-placement.test.ts`. Expected: FAIL, `etapeEnCours` is not exported.
- [ ] **Step 3: Implement** `etapeEnCours`. Then `etapeActive` selects `{ id, status, order }` of every `project_milestones` row with this `userId` and `goalId`, and returns `etapeEnCours(rows)`. Add both columns to `plansObjectif`, then run `npx drizzle-kit generate`. Expected: a single file `migrations/0060_*.sql` holding exactly two `ALTER TABLE "plans_objectif" ADD COLUMN`.
- [ ] **Step 4: Run** `npx vitest run server/services/fil/ && npx tsc --noEmit -p .`. Expected: PASS, with no type errors.
- [ ] **Step 5: Commit** `fix(plan): étape en cours = active ou débloquée ; colonnes evenements et echeance_suggeree (0060)`

---

### Task 2: Les liens « doit exister avant » entre tâches du plan

**Files:**
- Modify: `server/services/fil/plan-placement.ts`
- Modify: `server/services/fil/plan-placement-deps.ts`
- Test: `server/services/fil/plan-placement.test.ts`

**Interfaces:**
- Consumes: `tachesDeLaFenetre`, `TachePrevue` (lot b), `ajouterDependance(userId, taskId, dependsOnTaskId)` from `server/services/dependances.ts`.
- Produces: `liensDeLaFenetre(frise: Frise, phaseActive: number, prevues: { cle: string; noeud: string; date: string }[]): { cle: string; dependDeCle: string }[]` (PURE).
- Produces (deps): `DepsPlacementPlan.clesPlacees` is replaced by `tachesPlacees(userId, planId): Promise<Map<string, { id: number; completed: boolean; completedAt: string | null; titre: string; noeud: string }>>`. `completedAt` is the Paris day the task was ticked. Also adds `lier(userId, taskId, dependsOnTaskId): Promise<boolean>` (= `ajouterDependance`).

Rule for `liensDeLaFenetre`: for each planned task `t` with node `n` and each `d` in `n.dependDe`:
- if `d` is a step of the active phase → link to `${d}|etape`;
- if `d` is a lever → link to the latest occurrence `${d}|<date>` with a date ≤ `t.date`, taken from the given `prevues`. These include the already-placed tasks, which the caller merges in.

Nothing else is linked: completed earlier phases, and levers with a `module`, which have no tasks.

- [ ] **Step 1: Write the failing tests.** Use the library method, starting point `{ reseau: false }`, with additions `tournage` (weekly) and `montage` (weekly, `dependDe: ["tournage"]`).
  - `"phase 3 : rendez-vous dépend de contacts-chauds, premier-devis de rendez-vous"` → contains `{ cle: "rendez-vous|etape", dependDeCle: "contacts-chauds|etape" }` and `{ cle: "premier-devis|etape", dependDeCle: "rendez-vous|etape" }`.
  - `"chaque montage dépend du dernier tournage à sa date ou avant"` → with tournage on `2026-12-07` and `2026-12-14` and montage on `2026-12-08` and `2026-12-15`: `montage|2026-12-15 → tournage|2026-12-14` and `montage|2026-12-08 → tournage|2026-12-07`.
  - `"aucun lien vers une phase passée ni vers un levier sans tâche"` → in phase 2, `rythme-prospection|etape` has no link at all.
  - `placerFenetre` (fake deps): `lier` is called with the ids returned by `creer` for each pair, including when the prerequisite was already placed (taken from `tachesPlacees`).
- [ ] **Step 2: Run** `npx vitest run server/services/fil/plan-placement.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `placerFenetre`, call `liensDeLaFenetre` on the union of (window tasks) and (already-placed tasks as `{ cle, noeud, date }`). After creation, call `deps.lier` for each pair whose two ids are known. Errors from `lier` are swallowed (`ajouterDependance` never throws).
- [ ] **Step 4: Run** the same command, then `npx vitest run server/services/fil/`. Expected: PASS, with the existing lot (b) tests adapted from `clesPlacees` to `tachesPlacees`.
- [ ] **Step 5: Commit** `feat(plan): les tâches du plan portent leurs liens « doit exister avant »`

---

### Task 3: Un levier fait déclenche ses suites

**Files:**
- Modify: `server/services/fil/plan-placement.ts`
- Test: `server/services/fil/plan-placement.test.ts`

**Interfaces:**
- Consumes: `tachesPlacees` (Task 2), `LevierFrise.declenche: { cible: string; delaisJours?: number[] }[]`.
- Produces: `declenchementsAFaire(frise: Frise, faites: { id: number; noeud: string; titre: string; completedAt: string }[], aujourdhui: string): TachePrevue[]` (PURE).
  - Key: `dec|<id source>|<cible>|<délai>`.
  - Date: `max(completedAt + délai, aujourdhui)`.
  - Title: `` `${cible.nom} : suite de « ${titre source} »` ``.
  - `pourquoi`: `` `Déclenché par « ${titre source} » (J+${délai}).` ``
  - `critique`: the target's own critique flag. `echeanceDure`: null. `deplacable`: true. `noeud`: the target id.

`placerFenetre` adds these tasks, minus keys already placed, to the active milestone. It does so BEFORE the window check `de > a`, so a full window does not block triggers.

- [ ] **Step 1: Write the failing tests**
  - `"engagement fait le 7 → proposition ciblée le 10"`: an engagement task completed `2026-12-07`, today `2026-12-08` → one task `{ cle: "dec|11|propositions-ciblees|3", date: "2026-12-10", noeud: "propositions-ciblees" }`.
  - `"proposition faite → relances J+5 et J+12, même si les relances ont un module"` → 2 tasks, dated `+5` and `+12`.
  - `"date passée → aujourd'hui"`: completed `2026-11-20`, today `2026-12-08` → the J+3 task is dated `2026-12-08`.
  - `"cible étape ou sans délai → rien"`: `relances → suivi-contacts-chauds` has no delays → `[]`.
  - `placerFenetre`: a key that is already placed is not created again. On a non-working day, the task moves to the next day (same mechanism as `deplacable`).
- [ ] **Step 2: Run** `npx vitest run server/services/fil/plan-placement.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `declenchementsAFaire` and wire it in. Ticked tasks are those in `tachesPlacees` with `completed && completedAt`, whose `noeud` is a lever of the frise.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plan): un levier fait crée ses suites (délais de la méthode)`

---

### Task 4: Reprise : la tâche critique revient en tête, ce qui en dépend passe derrière

**Files:**
- Create: `server/services/reprise/plan.ts` (PURE)
- Modify: `server/services/reprise/index.ts` (the sort loop and the placement elements)
- Modify: `server/services/reprise/deps.ts` (`aretesDependances`)
- Modify: `server/services/reprise/index.ts` `vueReprises` (`critique_remise` cannot be undone)
- Test: `server/services/reprise/plan.test.ts`, `server/services/reprise/index.test.ts`

**Interfaces:**
- Produces: `genrePlan(t: { source?: string | null; critique?: boolean | null; actionData?: unknown }): "critique" | { cadence: { planId: number; noeud: string } } | null`. It returns:
  - `critique` if `t.critique`;
  - `cadence` if `source === "plan_rebours"` and `actionData.cle` matches `^[^|]+\|\d{4}-\d{2}-\d{2}$` (a lever occurrence);
  - `null` otherwise. Plan steps, triggered tasks and tasks outside the plan go to the AI, as before.
- Produces: `dependantsAPousser(aretes: { taskId: number; dependsOnTaskId: number }[], prerequis: Map<number, string /* cle de l'élément */>, aVenir: { id: number; scheduledDate: string | null; completed?: boolean | null; archivedAt?: unknown }[], jourMax: Map<number, string>): { id: number; apres: string }[]`. It walks dependants transitively. It only keeps open tasks whose date is ≤ the `jourMax` of their prerequisite. Each one gets `apres` = the key of its direct prerequisite, which may itself be a dependant (`t:<id>`).
- Produces (deps): `DepsReprise.aretesDependances?(userId: string): Promise<{ taskId: number; dependsOnTaskId: number }[]>`. It returns the edges of `task_dependencies` between non-completed tasks of this account.
- New journal actions:
  - `critique_remise`: raison `"Critique : le reste du plan en dépend. Je la remets en tête du {jour}."`;
  - `decaler`: raison `"Elle dépend de « {titre} » : elle passe après."`.

- [ ] **Step 1: Write the failing tests**
  - `plan.test.ts`: `genrePlan` covers the 3 cases. `dependantsAPousser` covers a chain A→B→C (C pushed with `apres: "t:B"`), a dependant dated after the `jourMax` (not pushed), and a completed dependant (not pushed).
  - `index.test.ts`, `"une tâche critique en retard revient au premier jour ouvré, jamais confiée à l'IA"`: a late `critique` task gives `decider` called WITHOUT it, `updateTask` with `scheduledDate = jours[0]`, and a journal line `critique_remise`.
  - `"deux matins de suite : même remise, aucune tâche créée"`: run twice, with zero `createTask` calls.
  - `"sa dépendante prévue avant passe après elle"`: the dependant ends up the same day or later, with the line `decaler`.
  - `vueReprises`: `critique_remise` → `annulable: false`; `decaler` → `annulable: true`.
- [ ] **Step 2: Run** `npx vitest run server/services/reprise/`. Expected: FAIL.
- [ ] **Step 3: Implement.** In the sort loop, before `libres.push(t)`:
  - `critique` → element `{ cle: "t:<id>", priorite: 1, jourExact: jours[0] }`, written as `critique_remise`, with no added carry-over count;
  - `cadence` → collected for Task 5. Until then, treat it as `libre`.

  Before placing, add the elements from `dependantsAPousser`: `{ cle: "t:<id>", priorite: 2, jourMin: max(its date, cible), apres }`. They are written as `decaler`. The tasks already sorted in this pass are not counted twice.
- [ ] **Step 4: Run** `npx vitest run server/services/reprise/`. Expected: PASS, and the existing tests are unchanged.
- [ ] **Step 5: Commit** `feat(reprise): tâche critique ratée remise en tête, ses dépendantes derrière elle`

---

### Task 5: Reprise : le retard de cadence étalé, sinon l'échéance proposée

**Files:**
- Modify: `server/services/reprise/plan.ts`, `server/services/reprise/index.ts`, `server/services/reprise/deps.ts`
- Modify: `server/services/fil/plan-placement.ts` (`cadencesDuPlan`)
- Modify: `client/src/pages/aujourdhui/CarteReprise.tsx`, `client/src/locales/fr.ts`, `client/src/locales/en.ts`
- Test: `server/services/reprise/plan.test.ts`, `server/services/reprise/index.test.ts`, `server/services/fil/plan-placement.test.ts`

**Interfaces:**
- Produces: `cadencesDuPlan(frise: Frise): Map<string, { parSemaine: number; nom: string }>` (PURE, in `plan-placement.ts`). It covers levers without a module that have a cadence: `min × 7 / PERIODE[par]`.
- Produces: `etalerRetard(n: number, parSemaine: number, jours: string[] /* jours ouvrés dès cible */, cible: string): { fenetres: { jourMin: string; jourMax: string }[]; surplus: number }` (PURE).
  - Capacity: `max(1, round(parSemaine))` per calendar week, over 3 weeks from `cible`.
  - The `n − surplus` occurrences are spread evenly: occurrence `i` goes to week `floor(i × S / placées)`, where S = 2 if `placées ≤ 2`, otherwise 3.
  - Each window is that calendar week (`jourMin` = its first working day ≥ `cible`, `jourMax` = its last working day).
- Produces: `echeanceRepoussee(echeance: string, surplus: number, parSemaine: number): string` (PURE): `echeance + 7 × ceil(surplus / max(1, round(parSemaine)))` days.
- Produces (deps): `DepsReprise.cadencesDesPlans?(userId: string, planIds: number[]): Promise<Map<number, { echeance: string; cadences: Map<string, { parSemaine: number; nom: string }> }>>`. It reads `plans_objectif` and runs `friseDuPlan`.
- Produces (deps): `DepsReprise.suggererEcheance?(planId: number, date: string): Promise<void>`. It writes `echeance_suggeree = greatest(existing, date)`.
- New journal actions:
  - `rattrapage` (raison `"Retard de « {nom} » réparti sur les semaines qui viennent."`). Undoing it archives the task.
  - `retard_hors_delai` (task archived, raison `"Ne tient pas sans surcharger tes semaines : je te propose de repousser l'échéance."`). Undoing it restores the task on the default branch.

- [ ] **Step 1: Write the failing tests**
  - `etalerRetard(7, 2, …)`: capacity 2 per week × 3 = 6, so `surplus: 1` and 6 windows, never more than 2 in the same week.
  - `etalerRetard(2, 1, …)`: 2 windows over 2 different weeks, so never twice in the same week.
  - `echeanceRepoussee("2027-03-01", 3, 2)` → `"2027-03-15"`.
  - `cadencesDuPlan`: `engagement-marques` → `parSemaine: 2`; `contenu-agence` (module) is absent.
  - `index.test.ts`, `"5 occurrences manquées d'un levier : étalées, aucune le même jour, aucune après la fin de journée"`: the `rattrapage` lines carry distinct days, all ≤ `cible + 20`.
  - `"surplus : archivé, ligne retard_hors_delai, suggererEcheance appelé avec la date repoussée"`.
  - `annulerReprise` on `rattrapage` → `updateTask(id, { archivedAt: Date })`.
- [ ] **Step 2: Run** `npx vitest run server/services/reprise/ server/services/fil/plan-placement.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Group the `cadence` occurrences by `(planId, noeud)`, oldest first. The `placées` occurrences become elements with their window and `priorite: 2`; the surplus is archived.
  - If the plan or its cadence cannot be found, the tasks go back to `libre`.
  - Client: labels `accueil.reprise.action.{critique_remise,decaler,rattrapage,retard_hors_delai}` in fr and en. Add `retard_hors_delai` to `archivee()`.
- [ ] **Step 4: Run** `npx vitest run server/services/reprise/ server/services/fil/ client/src/locales/`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(reprise): retard de cadence étalé sur 3 semaines, échéance proposée au-delà`

---

### Task 6: Une réponse positive fait avancer la frise

**Files:**
- Create: `server/services/fil/plan-evenements.ts`, `server/services/fil/plan-evenements-deps.ts`
- Modify: `server/services/fil/plan-placement.ts` (`placerFenetresActives` appelle d'abord `traiterEvenements`)
- Modify: `server/services/reprise/index.ts` (`annulerReprise` : cas `phase_avancee` ; `DepsAnnulation.retablirEtapes?`)
- Modify: `server/routes.ts` or the file that builds `DepsAnnulation` (inject `retablirEtapes`)
- Test: `server/services/fil/plan-evenements.test.ts`, `server/services/reprise/index.test.ts`

**Interfaces:**
- Produces: `phaseVisee(frise: Frise): number | null` (PURE). It returns the smallest phase of a step targeted, through a `declenche` with no `delaisJours`, by a lever whose `module` is `prospection` or `envois`. In the method, that is `contacts-chauds` → 3.
- Produces: `phasesAFranchir(active: number, visee: number, critiquesOuvertes: Set<number>): number[]` (PURE). It returns `[active, …, visee − 1]` and stops before the first phase in `critiquesOuvertes`, including `active` itself.
- Produces: `traiterEvenements(userId: string, planId: number, maintenant: Date, deps: DepsEvenements): Promise<void>`. It never throws.
- Produces (`DepsEvenements`):
  - `lirePlan`;
  - `etapes(userId, goalId): Promise<{ id: number; status: string; order: number | null; completedAt: Date | null; activatedAt: Date | null }[]>`;
  - `critiquesOuvertes(userId, milestoneIds: number[]): Promise<Set<number>>` (milestones that have a `critique` task that is neither done nor archived);
  - `reponsesPositives(userId, projectId, depuis: Date): Promise<{ id: number }[]>` (`outreach_messages` with `project_id`, `reponse_tonalite = 'positive'`, `response_date >= depuis`);
  - `confirmer(milestoneId): Promise<unknown>` (= `confirmMilestone`);
  - `noterEvenements(planId, cles: string[]): Promise<void>` (appends to `evenements`);
  - `journal(lignes: InsertRepriseTache[]): Promise<void>`;
  - `projetDe`; `reels` (Task 7); `creer` (Task 7); `aujourdhui`.
- Produces: `DepsAnnulation.retablirEtapes?(userId: string, etats: { id: number; status: string; completedAt: string | null; activatedAt: string | null }[]): Promise<void>`. It restores each milestone, and resets to unfulfilled (`is_fulfilled = false, fulfilled_at = null`) the conditions of the restored milestones whose `blocked_by_milestone_id` is one of the restored milestones.
- Journal line `phase_avancee`, with `taskId` and `contentId` null:
  - `avant`: `{ title: "<titre de la phase active>", etapes: <états avant> }`;
  - `apres`: `{ title: "<titre de la nouvelle phase>", scheduledDate: aujourdhui }`;
  - raison: `"Un prospect a répondu positivement : la frise avance."`.

The signal key is `rep|<id du message>`. Every unprocessed positive reply is recorded, even when nothing moves. Replies dated before `plan.createdAt` are ignored.

- [ ] **Step 1: Write the failing tests**
  - `phaseVisee`(method frise) → `3`. `phasesAFranchir(2, 3, new Set())` → `[2]`. `phasesAFranchir(1, 3, new Set([1]))` → `[]`. `phasesAFranchir(1, 3, new Set([2]))` → `[1]`.
  - `traiterEvenements`, `"réponse positive en phase 2 → étape 2 confirmée, ligne phase_avancee, clé notée"`.
  - `"réponse antérieure à la validation → rien"`: `reponsesPositives` is called with `depuis = plan.createdAt`.
  - `"clé déjà notée (avance annulée) → rien"`.
  - `"déjà en phase 3 → aucune confirmation, clé notée"`.
  - `annulerReprise(phase_avancee)` → `retablirEtapes` called with `avant.etapes`, then returns `true`. Without `retablirEtapes` → `false`.
- [ ] **Step 2: Run** `npx vitest run server/services/fil/plan-evenements.test.ts server/services/reprise/`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `placerFenetresActives`, run for each plan: `await traiterEvenements(...)` (errors caught and logged as `[fil/plan]`), then `placerFenetre`. Client: label `accueil.reprise.action.phase_avancee` in fr and en.
- [ ] **Step 4: Run** `npx vitest run server/services/fil/ server/services/reprise/ client/src/locales/`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plan): une réponse positive fait avancer la frise (annulable)`

---

### Task 7: Un réel qui marche propose un prolongement

**Files:**
- Modify: `server/services/metricool/releve.ts` (`reelsDuProjet`)
- Modify: `server/services/fil/plan-evenements.ts`, `server/services/fil/plan-evenements-deps.ts`
- Modify: `server/services/reprise/index.ts` (`annulerReprise` : `declenche` archive la tâche créée)
- Modify: `client/src/locales/fr.ts`, `client/src/locales/en.ts`
- Test: `server/services/fil/plan-evenements.test.ts`, `server/services/metricool/releve.test.ts`

**Interfaces:**
- Produces: `reelsDuProjet(userId, projectId, maintenant, deps = depsReleve): Promise<StatPostMc[] | null>`. It returns the `instagram_reels` of the brands linked to the project over 90 days. It returns `null` when there is no connection, no brand, or a reading was refused or failed. It never invents anything.
- Produces: `reelRemarquable(stats: StatPostMc[], maintenant: Date, dejaVus: Set<string>): { cle: string; texte: string; ratio: number } | null` (PURE).
  - It needs ≥ 5 reels with `vues` over 90 days and a median > 0.
  - Candidate reels were published in the last 7 days and have `vues ≥ 2 × médiane`. The best ratio wins.
  - Key: `reel|<url ?? publieLe>`.
- Task created through `deps.creer` in the active milestone: `source: "plan_rebours"`, `actionData: { planId, cle, noeud: "reel" }`, date today, `estimatedDuration: 45`.
  - Title: `` `Prolonger le réel « ${texte.slice(0, 60)} » : article Substack ou réel dérivé` ``.
  - `pourquoi`: `` `Il fait ${ratio.toFixed(1).replace(".", ",")} fois ta médiane de vues.` ``
  - Journal line `declenche`, with `taskId` set. Undoing it archives the task.
  - The event runs only on the first valid plan (smallest `id`) of each project.

- [ ] **Step 1: Write the failing tests**
  - `reelRemarquable`: with 4 reels → `null`; with a median of 0 → `null`; with medians of 1000 and 2300 views published 2 days ago → ratio `2.3`; the same reel already in `dejaVus` → `null`; a reel ≥ 2× published 10 days ago → `null`.
  - `reelsDuProjet`: a refused read → `null`.
  - `traiterEvenements`: when `reels` returns `null`, no task is created; when a reel qualifies, `creer` is called once and the key is recorded.
- [ ] **Step 2: Run** `npx vitest run server/services/fil/plan-evenements.test.ts server/services/metricool/`. Expected: FAIL.
- [ ] **Step 3: Implement**, plus the label `accueil.reprise.action.declenche` in fr and en.
- [ ] **Step 4: Run** the same command plus `client/src/locales/`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plan): un réel à 2× la médiane propose un prolongement`

---

### Task 8: Repousser l'échéance proposée

**Files:**
- Create: `server/services/fil/plan-echeance.ts`
- Modify: `server/routes-fil.ts` (`GET /api/fil/objectifs/:id/plan` renvoie `echeanceSuggeree` ; nouvelle `POST /api/fil/objectifs/:id/plan/echeance`)
- Modify: `client/src/pages/project/MilestoneRoadmap.tsx` (bandeau dans `PlanOuEtapes`), `client/src/locales/fr.ts`, `client/src/locales/en.ts`
- Test: `server/services/fil/plan-echeance.test.ts`

**Interfaces:**
- Produces: `trancherEcheance(userId: string, goalId: number, accepter: boolean, deps: DepsEcheance): Promise<{ ok: true; echeance: string } | { ok: false; erreur: "introuvable" | "rien_a_trancher" }>`.
  - Accepting: `plan.echeance = echeanceSuggeree`, `echeanceSuggeree = null`, `project_goals.dueDate` = that date. Each milestone in `jalons` gets `targetDate = phase.fin` from the recomputed frise, and `critique` is kept.
  - Refusing: `echeanceSuggeree = null` only.
- `DepsEcheance`: `planValide`, `majPlan(planId, champs)`, `majObjectif(goalId, { dueDate: Date })`, `majEtape` (same as `DepsPlan.majEtape`).
- Route: body `{ accepter: boolean }` validated with zod. Errors map to 404 for `introuvable` and 409 for `rien_a_trancher`. It invalidates nothing on the server; the client refetches `/api/fil/objectifs/:id/plan` and the milestones.
- Client banner (`plan.echeance.*`):
  - « Le retard ne tient plus d'ici le {date}. Repousser l'échéance au {suggeree} ? » with two buttons, `plan.echeance.repousser` and `plan.echeance.garder`.
  - Tokens only, no raw colors. Width 390 px with no horizontal scroll.

- [ ] **Step 1: Write the failing tests.**
  - Accepting writes the plan, the goal, and one `majEtape` per milestone, with the last `targetDate` equal to the new deadline.
  - Refusing only clears the suggestion.
  - With no suggestion → `rien_a_trancher`.
- [ ] **Step 2: Run** `npx vitest run server/services/fil/plan-echeance.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the service, the route and the banner.
- [ ] **Step 4: Run** `npx vitest run server/services/fil/ client/src/locales/ && npx tsc --noEmit -p .`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plan): repousser ou garder l'échéance proposée après un retard`

---

### Task 9: Full suite, Neon branch, screenshots

- [ ] Run `npx vitest run > .superpowers/sdd/<plan>/suite.txt 2>&1; tail -5` and `npx tsc --noEmit -p .`. Expected: everything green.
- [ ] Neon branch `essai-0060-lot-c` from prod: apply `0060` and check the two columns with `\d plans_objectif`. Run the auto-planner morning pass locally against that branch with `NAYA_SANS_TACHES_DE_FOND=1`, then check that:
  - no task is duplicated;
  - the `[fil/plan]` log has no errors.
- [ ] Screenshots of the reprise card (new lines) and of the deadline banner, at 390 px and on desktop.
- [ ] Do not push, do not apply 0060 in prod: wait for Jeanne's « oui ».
