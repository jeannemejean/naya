# Campagnes, lot 1 : budget de production, déclinaisons, écriture hebdomadaire — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pour une utilisatrice du drapeau, Naya ne crée plus les posts d'une campagne d'avance : chaque semaine, elle choisit dans le fil de ses campagnes au plus N contenus sources par projet (le budget), les décline sur les autres réseaux de la campagne, et ne crée de tâches de production que pour les sources.

**Architecture:** Deux colonnes (migration 0062) : `projects.budget_production` (`{ habituel, max }`) et `content.source_id` (une déclinaison pointe vers sa source). Des fonctions PURES (`server/services/campagne/budget/`) comptent les sources d'une semaine, choisissent les pièces du plan selon la priorité et fabriquent les déclinaisons ; `ecrireSemaine` les matérialise en réutilisant `placerPostsCampagne` (étendu : `declineDe`, plancher de jour). L'auto-planner l'appelle chaque matin à partir du jeudi pour la semaine suivante ; le lancement d'une campagne n'écrit que sa première semaine. Une proposition à valider (`basculer_campagnes`) retire, de façon annulable, les posts en trop déjà prévus.

**Tech Stack:** Express, Drizzle/Neon (migration 0062), React Query, vitest, i18n `fr.ts`/`en.ts`.

**Spec:** `docs/superpowers/specs/2026-12-04-campagnes-budget-design.md` (objectifs 1 à 4 et 8 ; précisions 1, 2, 3, 5, 6, 7, 8).

**Lots suivants (plans séparés, après celui-ci) :** lot 2 écriture hebdomadaire par l'IA avec lecture de la réception ; lot 3 essais (« j'essaierais bien… ») ; lot 4 réels déposés, transcription vidéo, Substack. Ce lot laisse leurs points d'entrée : priorité `essai` dans `choisirPieces`, canal quelconque dans les déclinaisons.

## Global Constraints

- Drapeau `CAMPAGNES_BUDGET_USERS` (liste d'ids, comme `PLAN_REBOURS_USERS`) ; hors drapeau, AUCUN changement de comportement (lancement, régénération, Repenser, présence).
- Le budget est un maximum, jamais une cible ; sans `budget_production` sur le projet, l'ancien comportement continue même sous drapeau.
- Valeurs de Jeanne (données, pas des défauts) : « Jeanne — Personal branding » `{ habituel: 2, max: 2 }`, « Agence JMD » `{ habituel: 1, max: 2 }`.
- Ne comptent pas comme sources : les déclinaisons (`sourceId` non nul), les posts `instagram-dm` (prospection), les posts publiés hors Naya.
- Posts de campagne toujours `autoPost: false` ; ne jamais tester une publication via la file globale de la prod.
- i18n via `t()`, clés fr ET en, garde anti-texte en dur ; tenir à 390 px.
- Push sur main = déploiement, seulement avec le « oui » de Jeanne, jamais pendant un travail de fond ; migration appliquée en prod avant le push, avec son accord.

## Review Focus

1. **Deux campagnes du même projet la même semaine** : la somme de leurs sources ne dépasse jamais le budget ; la campagne qui sert l'objectif prioritaire passe d'abord. → test Task 2.
2. **Exécution répétée** (l'auto-planner tourne chaque matin, le lancement peut suivre) : aucune pièce matérialisée deux fois, aucun dépassement. → test Task 5.
3. **Semaine déjà partiellement remplie** (posts manuels, présence, compositeur) : ils comptent dans le budget. → test Task 5.
4. **Semaine courante au lancement** : aucun post placé un jour déjà passé. → test Task 4.
5. **Bascule** : un post avec média ou une étape de production faite n'est jamais retiré ; chaque retrait est annulable dans « Ce que j'ai repris ». → test Task 7.

---

### Task 1: Migration, schéma, drapeau

**Files:** Create `migrations/0062_*.sql` (via `npx drizzle-kit generate`), modify `shared/schema.ts` (`projects`, `content`), `server/services/fil/interrupteur.ts` (+ test).

**Produces:**
```ts
// shared/schema.ts
projects.budgetProduction: jsonb("budget_production").$type<{ habituel: number; max: number } | null>()
content.sourceId: integer("source_id")  // déclinaison → id de la source ; FK content.id ON DELETE SET NULL
// interrupteur.ts
export function budgetProductionActifPour(userId: string, env?: NodeJS.ProcessEnv): boolean // filActifPour && CAMPAGNES_BUDGET_USERS
```
- [ ] Step 1: test `budgetProductionActifPour` : listée + fil actif → true ; non listée → false ; fil inactif → false.
- [ ] Step 2: run → FAIL. Step 3: implémenter, générer la migration (vérifier qu'elle ne contient QUE ces deux colonnes et la FK). Step 4: `npx vitest run server/services/fil/interrupteur` → PASS ; `npx tsc --noEmit` → 0.
- [ ] Step 5: commit `feat(campagnes): budget de production et lien source des déclinaisons (schéma)`.

### Task 2: Budget de la semaine (pur)

**Files:** Create `server/services/campagne/budget/budget.ts`, `budget.test.ts`.

**Produces:**
```ts
export type Budget = { habituel: number; max: number };
export function budgetValide(v: unknown): v is Budget            // entiers, 0 ≤ habituel ≤ max ≤ 7
export function lundiDe(jour: string): string                      // "YYYY-MM-DD" → lundi de sa semaine
export function estSource(p: { sourceId?: number | null; platform?: string | null }): boolean
export function sourcesDeLaSemaine(posts: { scheduledFor: Date | string | null; sourceId?: number | null; platform?: string | null }[], lundi: string): number // jour de Paris
export function plafondDeLaSemaine(b: Budget, o: { enLancement: boolean; essaiEnCours: boolean }): number // max si l'un des deux, sinon habituel
export type Priorite = "essai" | "prioritaire" | "campagne" | "presence";
export interface Demande { cle: string; priorite: Priorite; ordre: number }
export function choisirPieces<D extends Demande>(demandes: D[], places: number): D[] // ordre essai > prioritaire > campagne > presence, puis `ordre` croissant ; places ≤ 0 → []
```
- [ ] Step 1: tests :
  - `estSource` : `sourceId: 5` → false ; `platform: "instagram-dm"` → false ; sinon true.
  - `sourcesDeLaSemaine` : un post le dimanche 13 déc. à 23 h 30 Paris (22 h 30 UTC) compte pour le lundi 7 déc. ; une déclinaison ne compte pas.
  - `plafondDeLaSemaine({habituel:1,max:2}, {enLancement:false, essaiEnCours:false})` → 1 ; avec `enLancement:true` → 2.
  - `choisirPieces` : 2 campagnes (3 pièces « campagne », 2 « prioritaire ») et 1 « presence », 2 places → les 2 « prioritaire » ; 0 place → `[]`.
  - `budgetValide({habituel:3,max:2})` → false.
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: `npx vitest run server/services/campagne/budget` → PASS.
- [ ] Step 5: commit `feat(campagnes): budget de production d'une semaine (pur)`.

### Task 3: Pièces de la semaine et déclinaisons (pur)

**Files:** Create `server/services/campagne/budget/pieces.ts`, test.

**Consumes:** `Demande`, `Priorite` (Task 2).

**Produces:**
```ts
export type PiecePlan = { phase: number; week: string; platform: string; format: string; angle: string; pillar: string; goal: string; copyDirections: string; materialisee?: string /* lundi où elle a été écrite */ };
export interface PieceCandidate extends Demande { campaignId: number; index: number; piece: PiecePlan }
export function semaineDeCampagne(debutCampagne: string, lundi: string): number   // 1 pour la semaine du début ; ≤ 0 avant
export function numeroSemainePiece(p: PiecePlan): number                          // même lecture que placement.ts:441-447 (Week N / Month N)
export function candidatesDeLaSemaine(c: { id: number; startDate: string; contentPlan: PiecePlan[] }, lundi: string, priorite: Priorite): PieceCandidate[]
  // pièces de CETTE semaine de campagne, non matérialisées, hors instagram-dm ; cle = `${campaignId}|${index}` ; ordre = index
export function canauxDeCampagne(c: { channels?: unknown; contentPlan: PiecePlan[] }): string[] // plateformes de channels[].platform, sinon celles du plan ; sans doublon, sans instagram-dm
export function declinaisons(source: PiecePlan, canaux: string[], maxParSource?: number /* défaut 2 */): PiecePlan[]
  // une par autre canal (ordre de `canaux`), même angle/pillar/goal/week, format adapté au canal,
  // copyDirections = « Reprendre « <angle> » pour <canal> : même sujet, même matière, sans nouveau visuel. » + consigne d'origine
export const piecesInstagramDm: (c: { contentPlan: PiecePlan[] }, semaine: number) => PieceCandidate[] // hors budget, passent telles quelles
```
- [ ] Step 1: tests : campagne débutant le jeudi 3 déc. → lundi 7 déc. = semaine 2 ; une pièce `materialisee` n'est plus candidate ; `instagram-dm` exclue des candidates mais rendue par `piecesInstagramDm` ; `declinaisons(source instagram, ["instagram","linkedin","TikTok"])` → 2 pièces (linkedin, TikTok), jamais le canal de la source ; `maxParSource: 1` → 1.
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: run → PASS.
- [ ] Step 5: commit `feat(campagnes): pièces de la semaine et déclinaisons (pur)`.

### Task 4: Placement : déclinaisons, plancher, étapes légères

**Files:** Modify `server/services/campagne/placement.ts` (`placerPostsCampagne`), `server/services/campagne/production.ts` (`PostAProduire`, `etapesProductionPourPost`), tests existants `placement*.test.ts`, `production.test.ts`.

**Produces:**
- `placerPostsCampagne` accepte, par pièce, `declineDe?: number` (index, dans le plan passé, de la source, placée avant elle) → la ligne créée reçoit `sourceId` = id de la source créée ; et l'option `apartirDe?: string` : aucun post un jour `< apartirDe` (les jours passés de la semaine sont retirés de `workDaysInWeek` ; s'il n'en reste aucun, la pièce n'est pas créée). Rend aussi `ids: number[]` (dans l'ordre du plan).
- `PostAProduire.sourceId?: number | null` ; une déclinaison n'a que deux étapes : `{ cle: "Relire", joursAvant: 1, duree: 10, energie: "light" … }` puis « Publier ».

- [ ] Step 1: tests : plan `[S (instagram), D (linkedin, declineDe:0)]` → D créé avec `sourceId` = id de S ; `apartirDe: "2026-12-09"` sur la semaine du 7 → aucun post le 7 ni le 8 ; `etapesProductionPourPost({ sourceId: 3, autoPost:false })` → `["Relire", "Publier"]` ; sans `sourceId`, étapes inchangées (test existant vert).
- [ ] Step 2: run → FAIL. Step 3: implémenter (aucun changement quand `declineDe`/`apartirDe` sont absents). Step 4: `npx vitest run server/services/campagne` → PASS.
- [ ] Step 5: commit `feat(campagnes): placement des déclinaisons et plancher de jour`.

### Task 5: Écrire la semaine

**Files:** Create `server/services/campagne/budget/ecrire-semaine.ts`, `ecrire-semaine-deps.ts`, test. Modify `server/services/auto-planner.ts` (après « 2 ter », garde `budgetProductionActifPour`, `.catch` journalisé).

**Consumes:** Tasks 2, 3, 4.

**Produces:**
```ts
export interface DepsSemaine {
  projetsAvecBudget(userId: string): Promise<{ id: number; budget: Budget }[]>;
  campagnesActives(userId: string, projectId: number): Promise<{ id: number; projectId: number; startDate: string; endDate: string | null; channels: unknown; contentPlan: PiecePlan[]; phases: unknown }[]>; // status active
  postsDeLaSemaine(userId: string, projectId: number, lundi: string): Promise<{ scheduledFor: Date | string | null; sourceId: number | null; platform: string | null }[]>;
  objectifPrioritaire(userId: string, projectId: number): Promise<{ campaignIds: number[] }>; // campagnes liées au goal du plan validé (plans_objectif) ou à activeBusinessPriority ; vide sinon
  placer(userId: string, campaign: { id: number; projectId: number }, plan: (PiecePlan & { declineDe?: number })[], lundi: string, apartirDe: string): Promise<{ ids: number[] }>; // = placerPostsCampagne(debut: lundi, plafondParSemaine: null)
  marquerMaterialisees(campaignId: number, index: number[], lundi: string): Promise<void>; // contentPlan[i].materialisee = lundi
}
export async function ecrireSemaine(userId: string, lundi: string, aujourdhui: string, deps: DepsSemaine): Promise<{ sources: number; declinaisons: number }>
export function lundiAEcrire(aujourdhui: string): string | null // jeudi..dimanche → lundi suivant ; sinon null
```
Comportement, par projet avec budget : `places = plafondDeLaSemaine(budget, { enLancement: une campagne en semaine 1 ou 2, essaiEnCours: false }) − sourcesDeLaSemaine(...)` ; candidates de toutes les campagnes (priorité `prioritaire` si la campagne est dans `objectifPrioritaire`, sinon `campagne`) → `choisirPieces` ; pour chaque source choisie : source + `declinaisons(..., canauxDeCampagne(c))` avec `declineDe` ; + `piecesInstagramDm` de la semaine ; `placer` par campagne ; `marquerMaterialisees` pour les sources ET les dm placées.

- [ ] Step 1: tests (deps mockés) :
  - budget agence `{1,2}`, deux campagnes, aucune en lancement, semaine vide → 1 source (celle de la campagne prioritaire) + ses déclinaisons.
  - même chose, deuxième appel → 0 source (pièce matérialisée + budget atteint).
  - semaine contenant déjà 1 post manuel non décliné → 0 source.
  - campagne en semaine 1 → plafond 2.
  - projet sans budget → `projetsAvecBudget` ne le rend pas → aucun appel à `placer`.
  - `lundiAEcrire("2026-12-10")` (jeudi) → `"2026-12-14"` ; mardi → null.
- [ ] Step 2: run → FAIL. Step 3: implémenter + deps réels (`storage`, `db`) + branchement auto-planner : `const l = lundiAEcrire(aujourdhui); if (l) ecrireSemaine(userId, l, aujourdhui, deps)`.
- [ ] Step 4: `npx vitest run server/services/campagne server/services/auto-planner` → PASS.
- [ ] Step 5: commit `feat(campagnes): Naya écrit la semaine suivante dans le budget`.

### Task 6: Lancement, régénération, Repenser, présence sous drapeau

**Files:** Modify `server/routes.ts` (`/launch` ~10826, `/regenerate-content` ~10880), `server/services/campagne/repenser.ts:399`, `server/services/fil/presence.ts` (`proposerSeul`), `presence-deps.ts`, tests de ces modules.

- Sous drapeau ET projet avec budget : au lieu de `placerPostsCampagne` sur tout le plan → `ecrireSemaine(userId, lundiDe(max(début, aujourd'hui)), aujourdhui, depsSemaine)` (la semaine courante, plancher = demain) ; si `lundiAEcrire(aujourdhui)` est non nul, la semaine suivante aussi. La réponse garde ses champs (`contentCreated` = sources + déclinaisons).
- Présence sous drapeau ET budget : nouveau dep `placesSemaine(userId, projectId, aujourdhui): Promise<number | null>` (null = pas de budget) ; `0` → aucun post ; sinon `nombre = min(nombre, places)`.

- [ ] Step 1: tests : route `/launch` sous drapeau avec budget appelle `ecrireSemaine` et jamais `placerPostsCampagne` ; hors drapeau, inchangé ; Repenser idem ; présence avec `placesSemaine → 0` ne crée rien, avec `1` crée au plus 1 post.
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: `npx vitest run server` (fichiers touchés) → PASS.
- [ ] Step 5: commit `feat(campagnes): lancement et présence dans le budget`.

### Task 7: Bascule des campagnes en cours (proposition annulable)

**Files:** Create `server/services/campagne/budget/basculer.ts`, test. Modify le registre des outils de l'agent, `OUTILS_FIL_PROPOSITIONS` (`server/services/fil/etapes.ts`), `client/src/pages/aujourdhui/PropositionEtapes.tsx` (carte `CarteBascule`), `fil-logique.ts` (+ test), `fr.ts`/`en.ts`.

**Produces:** `OUTIL_BASCULER_CAMPAGNES` (modèle `OUTIL_CORRIGER_PROFIL`), nom `"basculer_campagnes"`, args `{ postIds: number[] }`, durée de vie 7 jours ; `proposerBascule(userId, maintenant, deps): Promise<{ proposee: boolean }>` appelé une fois (auto-planner, sous drapeau, si aucune proposition `basculer_campagnes` n'existe pour l'utilisatrice).
- Retirables : posts de campagne de projets avec budget, `scheduledFor > maintenant`, non publiés, `sourceId` nul, sans `mediaUrl`/`mediaIds`, sans tâche de production faite.
- `executer` : pour chaque post, le geste de la reprise (`scheduledFor: null`, tâches non faites archivées) journalisé `post_retire` avec raison « Au-delà de ton budget de production : son sujet reste dans le fil de la campagne. » (annulable par le chemin existant `reprise/index.ts:607`) ; puis remet `materialisee` à vide sur la pièce du plan dont `angle` = titre du post, pour qu'elle redevienne un sujet ; puis `ecrireSemaine` pour la semaine courante et la suivante.
- Carte : « J'ai {{n}} posts prévus d'ici le {{date}} : plus que ce que tu peux produire. Je les retire et je garde leurs sujets dans le fil de tes campagnes ? » ; boutons « Oui, allège » / « Non merci ».

- [ ] Step 1: tests : un post avec média ou une étape faite n'est pas proposé ; `executer` écrit un journal `post_retire` par post et dé-matérialise la bonne pièce ; aucune proposition si une existe déjà ; texte de la carte ; fr/en mêmes clés ; jsx-guard.
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: `npx vitest run server/services/campagne server/services/fil client` → PASS ; captures desktop + cadre 390 px.
- [ ] Step 5: commit `feat(campagnes): proposition d'alléger les posts déjà prévus`.

### Task 8: Régler son budget

**Files:** Modify `server/routes.ts` (`PUT /api/projects/:id/budget-production`, corps `{ habituel, max } | null`, validé par `budgetValide`, 400 sinon, 404 hors utilisatrice), page campagnes (`client/src/pages/campaigns.tsx` : ligne « {{n}} contenus à produire par semaine » éditable par projet, visible seulement sous drapeau — exposer `budgetProductionActif` dans la réponse existante des préférences ou du profil), `fr.ts`/`en.ts`, tests de route.

- [ ] Step 1: tests de route : valeur valide écrite ; `{habituel:3,max:2}` → 400 ; projet d'une autre utilisatrice → 404 ; `null` efface.
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: tests + `npx tsc --noEmit` → 0 ; captures.
- [ ] Step 5: commit `feat(campagnes): régler son budget de production`.

### Task 9: Essai sur une copie des vraies données, suite, mise en ligne

- [ ] Copie Neon de la prod (branche jetable, à supprimer avec l'accord de Jeanne) ; migration 0062 dessus ; budgets de Jeanne écrits sur la copie ; `ecrireSemaine` pour le 7 et le 14 déc. et `proposerBascule` exécutés sur la copie. Attendu : semaine du 14 déc. ≤ 2 sources Jeanne + ≤ 1 source agence (2 si une campagne est en semaine 1-2), déclinaisons liées, aucun post avec média retiré.
- [ ] Suite complète `npx vitest run` + `npx tsc --noEmit` → verts. Revue finale du lot.
- [ ] Demander à Jeanne : migration 0062 en prod, budgets (2/2 et 1/2), `CAMPAGNES_BUDGET_USERS` sur Railway, puis push. Après mise en ligne, la carte de bascule apparaît le lendemain matin.
