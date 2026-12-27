# Projets et Stratégie Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Projets devient un tableau lisible, et chaque projet porte une stratégie à la fois, posée en trois étapes, suivie en deux chiffres, conclue par un verdict.

**Architecture:** Une table `strategies` relie l'objectif et le plan existants, sans changer leurs lecteurs. Les chiffres et les états sont des fonctions pures (`shared/strategie/`, `server/services/strategie/`) ; les services reçoivent leurs dépendances en paramètre, comme `fil/plan-placement.ts`. Les nouveaux écrans remplacent les anciens derrière `STRATEGIES_USERS`.

**Tech Stack:** Express, Drizzle, PostgreSQL (Neon), React, wouter, TanStack Query, i18next, Tailwind, Vitest, Zod. Aucune dépendance nouvelle.

**Spec:** `docs/superpowers/specs/2026-12-27-projets-et-strategie-design.md`. Maquette : `/Users/jeannemejean/Desktop/Naya-Build/guide-ux-naya/maquettes-projets-strategie.html` (mise en page et textes). Guide : `/Users/jeannemejean/Desktop/Naya-Build/guide-ux-naya/guide-ux-naya.md` (liste à cocher).

## Global Constraints

- Jamais de tâche pour une étape `locked`. Seule Jeanne coche une tâche. Aucune stratégie ne se pose ni ne se conclut seule.
- Aucun message ne part, aucune campagne ne se crée ni ne repart sans un geste explicite de Jeanne. Aucun essai contre la base de production ni contre un vrai service d'envoi.
- Tout appel IA passe par `callClaudeWithContext` (contexte complet et voix). Aucun chiffre affiché ne vient d'un texte d'IA.
- Rien n'est supprimé : une tâche retirée est archivée, une étape abandonnée passe `skipped`.
- Mots interdits à l'écran : jalon, phase, plan à rebours, levier, moteur, pipeline, KPI, provisoire.
- Textes dans `client/src/locales/fr.ts` ET `en.ts`, sans accord de genre pour la personne. Couleurs et polices du thème, jamais de couleur nouvelle.
- Contraste ≥ 4,5 ; texte 16 px, minimum 12 ; cibles ≥ 24 px, 44 px sur téléphone ; tout au clavier ; `prefers-reduced-motion` respecté.
- `npx tsc --noEmit` à zéro erreur. `drizzle-kit push` interdit. Migration additive, relue ligne par ligne.
- Interrupteur `STRATEGIES_USERS` (avec fil et plan à rebours). Vide : aucun écran ne change.
- Commits par chemins explicites, jamais `git add -A` ; ne jamais ajouter `attached_assets/Capture_d’écran_2026-03-…png` ; message terminé par `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

**Commandes** (depuis `~/Developer/naya-stories-et-carte`), notées TEST et TYPES plus bas :
- TEST : `DATABASE_URL=postgresql://x:x@127.0.0.1:1/x npx vitest run <fichiers> < /dev/null`
- TYPES : `npx tsc --noEmit --incremental --tsBuildInfoFile /private/tmp/claude-501/s/911028049446/scratchpad/tsc-stories.json`

Chaque tâche suit le même cycle : écrire les tests donnés, les voir échouer, écrire le code, les voir passer, TYPES à zéro, commit.

## Review Focus

1. **Double clic ou deux onglets sur « Poser »** : une seule stratégie, une seule série de tâches, et le second écran montre la stratégie posée au lieu d'une erreur. (Tâche 11)
2. **Compte presque vide** (aucun objectif, aucun prospect, aucun réseau relié) : Projets et Poser s'ouvrent, sans « NaN », sans division par zéro, avec « Autre chose » comme seule mesure. (Tâches 5 et 6)
3. **Chiffre qui recule** (abonnés sous le départ, cible sous la valeur actuelle) : barre à zéro, jamais négative ; une cible déjà atteinte est refusée à la pose avec une phrase. (Tâches 2 et 11)
4. **Tâche déplacée à la main**, puis « Replacer », « Modifier » ou « Reprendre » : elle garde son jour. (Tâches 9 et 13)
5. **Source en panne au moment de conclure** (agenda, Instagram) : le bilan dit « indisponible », jamais zéro, et aucun verdict n'est proposé. (Tâche 14)

## Fichiers

| Fichier | Rôle |
|---|---|
| `shared/schema.ts`, `migrations/0080_*.sql` | table et colonnes |
| `shared/strategie/{types,mise-en-place,etat,verdict,rythme}.ts` | types communs et calculs purs |
| `server/services/strategie/{photo,temps}.ts` | calculs purs qui lisent une frise |
| `server/services/strategie/depot.ts` | seul fichier qui lit et écrit `strategies` |
| `server/services/strategie/mesures.ts`, `mesures-deps.ts` | chiffres du résultat |
| `server/services/strategie/{adopter,vue,tableau}.ts` | reprise du plan existant, lecture d'une stratégie, tableau des projets |
| `server/services/strategie/{facons,poser,suivre,modifier,conclure,annuler}.ts` | gestes, un par fichier |
| `server/services/projets/pause.ts` | pause et reprise d'un projet |
| `server/routes-strategies.ts` | routes, sans logique |
| `client/src/lib/strategies.ts` | interrupteur, clés de requêtes, hooks |
| `client/src/pages/projets/` | nouvelle page Projets |
| `client/src/pages/project/strategie/` | onglet Stratégie : poser, suivre, conclure |
| `client/src/components/reglages/{MemoireBusiness,ReglesSiAlors}.tsx` | blocs déplacés de `pages/strategy.tsx` |

---

## Lot A : les fondations

### Task 1: Table, colonnes, types, interrupteur

**Files:** Modify `shared/schema.ts`, `server/services/fil/interrupteur.ts`, `server/services/fil/interrupteur.test.ts`, `server/services/account-reset-plan.ts`. Create `shared/strategie/types.ts`, `migrations/0080_*.sql` (généré).

**Interfaces — Produces:**
```ts
// shared/strategie/types.ts
export type JourISO = string; // AAAA-MM-JJ
export type Mesure = "clients" | "rendez_vous" | "reponses" | `abonnes:${number}` | "main";
export type ItemPhoto = { noeud: string; cle: string; titre: string; etape: number; jour: JourISO; retiree?: true; ajoutee?: true };
export type Facon = { titre: string; complement: string; detail?: string; source: "methode" | "naya" | "toi"; noeuds: string[] | null };
export type Verdict = "reussie" | "partie" | "echouee" | "arretee";
export type StatutStrategie = "brouillon" | "en_cours" | "conclue";
export type Rattrapage = { le: JourISO; jusquau: JourISO; cles: string[] };
export type Changement = { le: JourISO; genre: "date" | "heures" | "arret" | "retiree" | "campagne" | "etape"; avant: string | null; apres: string | null; raison?: string };
export type Bilan = { faites: number; prevues: number; total: number; valeur: number | null; cible: number | null; unite: string; indisponible?: string };
export type Brouillon = { etape: 1 | 2 | 3; goalId: number | null; but: string; mesure: Mesure | null; unite: string; depart: number | null; cible: number | null;
  echeance: JourISO | null; facons: Facon[]; choix: number | "toi" | null; heures: number | null; plan: unknown | null; retirees: string[];
  arret: { date: JourISO; mesure: Mesure; seuil: number } | null; attente: number[] };
// shared/schema.ts : export const strategies ; export type Strategie = typeof strategies.$inferSelect
// interrupteur.ts : strategiesActivesPour(userId, env?) => planReboursActifPour && liste STRATEGIES_USERS
```

- [ ] **Step 1: Tests.** `interrupteur.test.ts` : `strategiesActivesPour("u", {FIL_CONDUCTEUR_USERS:"u", PLAN_REBOURS_USERS:"u", STRATEGIES_USERS:"u"})` vrai ; faux si l'une des trois manque.
- [ ] **Step 2: Schéma.** Colonnes de la spec (« Données »). `depart`, `cible`, `arret_seuil` en `numeric` lus en nombre par le dépôt ; `heures_semaine` en `integer` ; dates en `date`, `posee_le` compris. `goal_id` et `plan_id` `onDelete: "set null"`, `project_id` et `user_id` `cascade`. Index : `uniqueIndex("strategies_une_en_cours").on(projectId).where(sql\`statut = 'en_cours'\`)`, même chose pour `brouillon`, et `(user_id, statut)`. `projects.appelsOffres` boolean défaut faux, `projects.pause` jsonb ; `plansObjectif.retirees` jsonb défaut `[]`.
- [ ] **Step 3: Migration.** `npx drizzle-kit generate`, puis relire le SQL : uniquement `CREATE TABLE`, `ADD COLUMN`, `CREATE INDEX`, `ADD CONSTRAINT`. Ajouter à la main, commenté, le premier remplissage :
```sql
UPDATE projects p SET appels_offres = true WHERE p.id IN (
  SELECT COALESCE(
    (SELECT a.project_id FROM appels_offres a WHERE a.user_id = u.user_id AND a.project_id IS NOT NULL GROUP BY a.project_id ORDER BY count(*) DESC, a.project_id LIMIT 1),
    (SELECT q.id FROM projects q WHERE q.user_id = u.user_id AND q.is_primary = true ORDER BY q.id LIMIT 1))
  FROM (SELECT DISTINCT user_id FROM appels_offres) u);
```
- [ ] **Step 4: Réinitialisation de compte.** Ajouter `strategies` au plan de `account-reset-plan.ts` avant objectifs et plans ; son test existant doit rester vert.
- [ ] **Step 5: Appliquer sur la base locale PGlite** (`ux/base.mjs`), vérifier que deux `en_cours` sur un projet sont refusées par la base. TYPES, commit « Stratégies : table, colonnes et interrupteur ».

### Task 2: Calculs communs

**Files:** Create `shared/strategie/{mise-en-place,etat,verdict,rythme}.ts` et leurs `.test.ts`.

**Interfaces — Produces:**
```ts
export type TacheDuPlan = { cle: string; noeud: string; faite: boolean; faiteLe: JourISO | null; retiree: boolean };
export type MiseEnPlace = { faites: number; total: number; prevues: number; retard: number; bloquees: number; aCote: number; semaines: { lundi: JourISO; faites: number; prevues: number }[] };
export function miseEnPlace(o: { photo: ItemPhoto[]; taches: TacheDuPlan[]; aCote: number; aujourdhui: JourISO; vacances: ReadonlySet<JourISO>; etapeOuverte: number }): MiseEnPlace;
export type CodeEtat = "vacances" | "a_poser" | "a_finir" | "a_completer" | "but_atteint" | "a_conclure" | "arret_atteint" | "chiffre_attendu" | "rattrapage" | "a_surveiller" | "sans_nouvelles" | "trop_tot" | "en_bonne_voie";
export type Geste = "poser" | "finir" | "completer" | "conclure" | "donner_chiffre" | "replacer" | "decaler" | "ouvrir";
export type Etat = { code: CodeEtat; besoin: boolean; geste: Geste | null; jours?: number };
export type EntreeEtat = { aujourdhui: JourISO; vacancesJusquau: JourISO | null; brouillon: boolean; strategie: null | { mesure: Mesure | null; cible: number | null; valeur: number | null; echeance: JourISO; poseeLe: JourISO; etapesFinies: boolean; arret: { date: JourISO; seuil: number; valeur: number | null } | null; chiffreAttendu: boolean; rattrapage: Rattrapage | null; mep: MiseEnPlace }; joursSansNouvelles: number | null };
export function etatStrategie(e: EntreeEtat): Etat;
export function verdictPropose(o: { depart: number; cible: number | null; valeur: number | null; faites: number; prevues: number }): Verdict | null;
export function rythmeNecessaire(o: { valeur: number; cible: number; aujourdhui: JourISO; echeance: JourISO }): number | null; // par semaine
export function arretPropose(poseeLe: JourISO, echeance: JourISO): JourISO;
export function partDeBarre(depart: number, valeur: number | null, cible: number | null): number; // 0 à 1
export function chiffreAttendu(releves: { jour: JourISO }[], aujourdhui: JourISO): boolean; // dès le vendredi, rien depuis le lundi
```

- [ ] **Step 1: Tests mise en place.** Photo de 34 items dont 20 avant le 2027-01-22, 16 faits : `{faites: 16, total: 34, prevues: 20, retard: 4}`. Une clé retirée : total 33. Trois répétitions prévues d'un levier, quatre cochées sous d'autres dates : 3 faites. Deux répétitions prévues pendant des vacances : ni total ni prévues. Une tâche de méthode prévue le 2ᵉ jour de 7 jours de vacances : prévue 7 jours plus tard. Étape 2 non ouverte, 3 items passés : `bloquees: 3`. Aucun item : tout à 0, `semaines: []`. `semaines` cumule, du lundi de la première date à celui d'aujourd'hui.
- [ ] **Step 2: Tests état.** Un test par état à sa borne : 16/20 → `a_surveiller` et `replacer` ; 17/19 → `en_bonne_voie` (89 %) ; 1/2 → pas `a_surveiller` ; retard 5 dont `bloquees` 4 → `decaler` ; rattrapage `jusquau` aujourd'hui → `rattrapage`, `besoin: false` ; hier → `a_surveiller` ; arrêt aujourd'hui, valeur 2, seuil 3 → `arret_atteint` ; valeur d'arrêt `null` → pas `arret_atteint` ; cible atteinte avant date passée → `but_atteint` ; pose il y a 13 jours → `trop_tot`, 14 → `en_bonne_voie` ; 9 jours sans nouvelles → non, 10 → oui ; brouillon → `a_finir`.
- [ ] **Step 3: Tests verdict, rythme, barre.** 18 faites sur 18 prévues, 0 client sur 3 → `echouee` ; 8 sur 18 → `arretee` ; 1 client sur 3 → `partie` ; 3 sur 3 → `reussie` ; valeur `null` → `null` ; `prevues: 0` et cible non atteinte → `arretee`. `rythmeNecessaire` 1240 → 2000 en 20 semaines = 38 ; échéance passée → `null`. `arretPropose("2027-01-25","2027-06-07")` = `"2027-04-01"` ; échéance à 5 semaines → pose + 28 jours ; à 3 semaines → échéance. `partDeBarre(1240, 1200, 2000)` = 0 ; `(5, 5, 5)` = 1 ; cible `null` = 0.
- [ ] **Step 4: Écrire les quatre modules, dans l'ordre d'états de la spec.** TEST `shared/strategie`, TYPES, commit « Stratégies : mise en place, état, verdict, rythme ».

### Task 3: Photo du plan, temps, placement

**Files:** Create `server/services/strategie/{photo,temps}.ts` + tests. Modify `server/services/fil/plan-placement.ts`, `plan-placement-deps.ts`, `server/services/methodes/{frise,types}.ts`, `server/services/methodes/bibliotheque/premier-client-agence-creative.ts`, leurs tests.

**Interfaces — Produces:**
```ts
export function photoDuPlan(frise: Frise): ItemPhoto[]; // étapes réparties : debut + floor(i * jours / n) ; leviers : occurrences() sur [phaseDebut.debut, fin de frise]
export function refairePhoto(o: { ancienne: ItemPhoto[]; frise: Frise; faites: ReadonlySet<string>; creees: ReadonlySet<string>; aujourdhui: JourISO }): { photo: ItemPhoto[]; decalees: number; ajoutees: number; retirees: number };
export function joursDePlacement(photo: ItemPhoto[], etape: number, debutPrevu: JourISO, ouverteLe: JourISO): Map<string, JourISO>;
export const MINUTES_TACHE = 45, MINUTES_PAR_UNITE = { prospection: 4, campagnes: 45, envois: 3 };
export function minutesParSemaine(frise: Frise): number;
export function reglagesPourTemps(a: MethodeAdaptee, frise: Frise, heures: number): { reglages: Reglage[]; minutes: number; depasse: boolean };
export function tempsLibre(semaines: { capacite: number; occupe: number }[]): number | null; // heures, médiane, null si vide
// methodes/frise.ts : retirerEtapes(a: MethodeAdaptee, cles: string[]): MethodeAdaptee
// methodes/types.ts : methode.facons?: { id, titre, complement, detail, noeuds: string[] }[]
```

- [ ] **Step 1: Tests photo** sur la frise de `plan-placement.test.ts` : les 3 tâches de l'étape 1 ont 3 jours distincts dans l'étape ; aucune entrée pour `prospection-froid` ni `contenu-agence` ; clés identiques à celles de `tachesDeLaFenetre`. `refairePhoto` : un item passé garde son jour ; un item non fait, non créé et passé est redaté ≥ aujourd'hui ; `decalees` ne compte que des jours différents. `joursDePlacement` : étape prévue le 2027-02-08, ouverte le 2027-01-25 → tous ses jours avancent de 14 ; ouverte en retard → jamais avant aujourd'hui.
- [ ] **Step 2: Tests temps.** Une frise à 3 leviers hebdomadaires et 1 tâche par semaine = 180 min ; à 2 h, les cadences non critiques baissent sans passer sous 1 et `depasse` est vrai. `tempsLibre([])` = `null`.
- [ ] **Step 3: Test méthode.** La façon « Écrire à des marques » liste ses 8 étapes et `prospection-froid, engagement-marques, propositions-ciblees, relances, suivi-contacts-chauds`, tous existants ; `valider.ts` refuse un nœud inconnu.
- [ ] **Step 4: Tests placement.** Plan avec stratégie : une tâche de méthode non critique est créée à son jour de photo, une critique aujourd'hui ; une clé de `retirees` n'est jamais créée ; plan **sans** stratégie : tous les tests actuels passent sans modification.
- [ ] **Step 5: Écrire.** `DepsPlacementPlan` gagne `joursDuPlan?(userId, planId): Promise<Map<string, JourISO> | null>` (absent ou `null` : comportement actuel). `planPrepareDe` porte `retirees`, `friseDuPlan` les applique. TEST `server/services/{fil,methodes,strategie}`, commit « Stratégies : photo du plan et temps par semaine ».

### Task 4: Trois défauts corrigés pour tous

**Files:** Modify `server/services/reprise/index.ts` (~553, fusion), `server/services/fil/plan-placement-deps.ts` (`plansValides`, `tachesPlacees`), `server/services/auto-planner.ts` (295-300, 586), `server/services/projets/ecrire-projet.ts`. Create `server/services/projets/pause.ts`, `pause-deps.ts`, tests.

**Interfaces — Produces:**
```ts
// actionData d'une partie : { planId, noeud, partieDe: { cle, rang, sur } } ; de la tâche qui absorbe : { ..., clesAbsorbees: string[] }
export function regrouperTachesDuPlan(l: LigneTache[], planId: number): Map<string, TachePlacee>; // PURE : parties et clés absorbées comprises
export interface DepsPause { projet; tachesOuvertesDeNaya; archiver; restaurer; campagnesActives; arreterCampagne; relancerCampagne; postsProgrammes; ecrire; replacer }
export function apercuPause(userId, projectId, deps?): Promise<{ taches: number; campagnes: { id: number; nom: string }[]; posts: number } | Refus>;
export function mettreEnPause(userId, projectId, maintenant, deps?): Promise<{ ok: true; taches: number; campagnes: number; echecs: string[] } | Refus>;
export function reprendreProjet(userId, projectId, o: { campagnes: boolean }, maintenant, deps?): Promise<{ ok: true; taches: number; campagnes: number; echecs: string[] } | Refus>;
```

- [ ] **Step 1: Tests découpage et fusion.** Tâche du plan découpée en 3 : les trois créées gardent `milestoneId`, `goalId` et `partieDe {cle, rang: 1..3, sur: 3}`. `regrouperTachesDuPlan` : 2 parties cochées sur 3 → clé non faite ; 3 sur 3 → faite ; une partie archivée ne compte pas ; la tâche absorbante cochée → clés absorbées faites. Une tâche hors plan découpée : inchangée.
- [ ] **Step 2: Test étape.** `etapesPlacees` avec une seule partie cochée ne ferme pas l'étape.
- [ ] **Step 3: Tests pause.** Projet avec 6 tâches de Naya ouvertes, 2 écrites à la main, 1 cochée, 2 campagnes actives, 1 déjà en pause : 6 archivées, 2 campagnes arrêtées, `pause` retient ces ids exacts. Reprendre sans la case : 6 restaurées, 0 campagne. Avec : les 2, jamais la troisième. Une campagne qui refuse : listée dans `echecs`, les autres arrêtées, un nouvel essai la reprend. Deux pauses de suite : la première liste n'est pas écrasée.
- [ ] **Step 4: Tests génération.** `projectsToProcess` exclut un projet `paused`, y compris dans le repli `projects[0]` ; tous en pause → aucune tâche. `plansValides` ignore un plan dont l'objectif n'est pas `active` ou dont le projet est `paused`.
- [ ] **Step 5: Écrire.** Un passage de `projectStatus` à `paused` ou `active` par l'ancienne route ou par Claude passe par `pause.ts` (campagnes jamais relancées par ce chemin). TEST `server/services/{reprise,fil,projets,gestes}` et `server/services/auto-planner*.test.ts`, commit « Pause d'un projet, objectif en attente, tâche découpée : le plan reste juste ».

### Task 5: Les chiffres du résultat

**Files:** Create `server/services/strategie/{mesures,mesures-deps}.ts` + test.

**Interfaces — Produces:**
```ts
export type Lecture = { valeur: number | null; le: JourISO | null; indisponible: string | null };
export type MesureProposee = { mesure: Mesure; unite: string; valeur: number | null; parSemaine: number | null; conseillee: boolean };
export interface SourcesMesures { signes; rendezVous; reponses; messagesPartis; postsPublies; abonnes; comptes; aDesProspects }
export function mesuresPossibles(userId: string, projectId: number, maintenant: Date, s?: SourcesMesures): Promise<MesureProposee[]>; // « main » toujours en dernier
export function lireMesure(st: Pick<Strategie, "userId"|"projectId"|"mesure"|"depart"|"poseeLe"|"releves">, maintenant: Date, s?: SourcesMesures): Promise<Lecture>;
export function etapesAvant(st: Strategie, frise: Frise, maintenant: Date, s?): Promise<{ cle: "messages" | "reponses" | "rendez_vous" | "posts"; valeur: number | null; attendu: number | null }[]>;
```

- [ ] **Step 1: Tests.** Clients : 4 signés, départ 3 → 1 ; départ 5 → 0. Prospect signé rangé compté ; prospect sans projet compté seulement pour le projet principal. Agenda en panne → `valeur: null`, `indisponible` rempli. Abonnés : dernier relevé disponible, avec sa date. `parSemaine` `null` avec moins de 7 jours d'écart. Messages : 45 partis, levier ouvert depuis 5 semaines à 15 par semaine → `{valeur: 45, attendu: 75}`. Compte vide → `[{mesure: "main"}]`.
- [ ] **Step 2: Écrire**, en réutilisant `indicateurs-deps.ts` (agenda, comptes, relevés) sans changer ses fonctions. TEST, commit « Stratégies : les chiffres du résultat ».

---

## Lot B : lire

### Task 6: Dépôt, reprise du plan existant, vue et tableau

**Files:** Create `server/services/strategie/{depot,adopter,vue,tableau}.ts` + tests, `server/routes-strategies.ts` + `.test.ts`. Modify `server/routes.ts` (enregistrement).

**Interfaces — Produces:**
```ts
// depot.ts
enCours(userId, projectId); brouillon(userId, projectId); conclues(userId, projectId); duCompte(userId); lire(userId, id);
passerEnCours(id, userId, champs): Promise<Strategie | null>; // UPDATE … WHERE statut = 'brouillon' RETURNING ; null si déjà passée
maj(id, userId, champs): Promise<Strategie | null>;
// adopter.ts
adopterPlans(userId, maintenant, deps?): Promise<number>; // idempotent, seulement un projet sans aucune ligne `strategies`
// vue.ts
export type VueStrategie = { statut: "aucune" | "brouillon" | "en_cours"; etat: Etat; phrase: { cle: string; valeurs: Record<string, string | number> };
  strategie: null | { id; but; facon; unite; mesure; cible; depart; echeance; echeanceInitiale; heuresSemaine; poseeLe; arret; changements; annulable: string | null };
  miseEnPlace: MiseEnPlace | null; resultat: (Lecture & { part: number }) | null; avant: …; etapes: { id; numero; titre; du; au; statut; faites; total; taches: { id: number | null; titre; quand: { jour?; heure?; semaine? }; faite: boolean; cle }[] }[];
  attente: { id; titre; depuis }[]; autresPlans: { id; titre }[]; aCompleter: { signesVus: number | null } | null; passees: { id; but; du; au; verdict; bilan; lecon }[]; brouillon: Brouillon | null };
vueStrategie(userId, projectId, maintenant, deps?): Promise<VueStrategie | null>;
// tableau.ts
tableauProjets(userId, maintenant, deps?): Promise<{ aujourdhui: JourISO; besoins: number; projets: LigneProjet[]; enPause: { id; nom; depuis }[] }>;
```
Routes, toutes sous `isAuthenticated` puis 404 hors interrupteur : `GET /api/strategies/actif` (toujours 200, `{actif}`), `GET /api/strategies/tableau`, `GET /api/projects/:id/strategie`.

- [ ] **Step 1: Tests adoption.** Plan validé seul → une `en_cours`, dates et photo du plan, mesure et arrêt nuls, aucune tâche créée ou déplacée. Second appel → 0. Projet ayant une `conclue` → rien. Deux plans → le plus récent, l'autre dans `autresPlans`. Deux appels simultanés : l'index refuse le second, sans erreur montrée.
- [ ] **Step 2: Tests vue et tableau.** Étape `locked` : ses tâches ont une `semaine` et `id: null`. `aCote` compte les tâches faites de l'objectif hors photo depuis la pose. Un projet dont la lecture échoue apparaît avec « indisponible », les autres sont intacts. Tri : besoin d'elle d'abord, puis projet principal, puis nom. Compte sans objectif : ligne « Stratégie à poser », aucun `NaN` dans le JSON.
- [ ] **Step 3: Test routes.** Hors interrupteur 404 ; projet d'un autre compte 404.
- [ ] **Step 4: Écrire, TEST, commit** « Stratégies : tableau des projets et lecture ».

### Task 7: Page Projets et menu

**Files:** Create `client/src/lib/strategies.ts`, `client/src/pages/projets/{index,LigneProjet,MenuProjet,NouveauProjet,DialoguePause}.tsx`, `client/src/pages/projets/textes.ts` + `textes.test.ts`, `client/src/components/navigation/ProjetsDuMenu.tsx`. Modify `App.tsx`, `lib/espaces.ts` (+ test), `lib/accueil.ts` (+ test), `components/navigation/{BarreLaterale,PiluleNavigation,OngletsEspace}.tsx`, `components/NayaCompanion.tsx`, `locales/{fr,en}.ts`. Create route `POST /api/projects/:id/pause`, `GET …/pause/apercu`, `POST …/reprendre` dans `routes-strategies.ts`.

**Interfaces:** Consumes Task 4 et Task 6. Produces `useStrategiesActif(): boolean` (même forme que `useAccueilV2Actif`, clé mémoire `naya_strategies`), `useTableau()`, `phraseEtat(t, etat, valeurs): string`, `phraseTete(t, langue, tableau): string`, `<Jauge valeur part repere? libelle />`.

- [ ] **Step 1: Tests.** `entreesBarre(ESPACES, true, true)` = aujourdhui, projets, creer, veille, chiffres (sans bilan) ; `(ESPACES, true, false)` inchangé. `ongletsVisibles` de Projets avec l'option : aucun onglet. `phraseTete` : 2 besoins, 1 besoin, 0. `phraseEtat` : une phrase française et anglaise pour chaque `CodeEtat`, sans mot interdit (test qui parcourt les deux langues avec la liste des Global Constraints).
- [ ] **Step 2: Écrire la page** d'après la maquette (vue `projets`) : lignes en grille ≥ 768 px, cartes en dessous ; chaque geste est un lien vers l'onglet Stratégie du projet (la tâche 9 branche « Replacer » directement sur la ligne) ; menu « … » (modifier, projet principal, pause, supprimer) réutilisant les mutations de `pages/projects.tsx` ; « 2 projets en pause » replié ; filtre clients / perso s'il y a un projet client ; lien « Groupes de marques » ouvrant `GestionGroupesMarques`. `NouveauProjet` : nom, pour qui, « Plus de détails » replié ; à la création, ouvrir `/projects/:id`.
- [ ] **Step 3: Menu.** Sept projets au plus, actifs seulement, pastille avec texte pour lecteur d'écran ; « Demander à Naya » émet `naya:open-companion` ; le bouton flottant disparaît sous interrupteur, le panneau reste. Téléphone : libellés sous les cinq icônes, « Demander à Naya » en haut.
- [ ] **Step 4: TEST client, TYPES, commit** « Projets : un tableau qui dit où en est chaque projet ».

### Task 8: Page d'un projet, options, anciennes adresses, Réglages

**Files:** Modify `pages/project/onglets.ts` (+ test), `pages/project/{ProjectPage,RedirectionOnglet}.tsx`, `App.tsx`, `pages/settings.tsx`, `pages/strategy.tsx`, `pages/appels-offres.tsx`, `server/services/project-fields.ts`, `server/services/appels-offres-store.ts`, `quick-actions.tsx:17`, `analytics.tsx:459`. Create `components/reglages/{MemoireBusiness,ReglesSiAlors}.tsx`, `pages/project/OptionAppelsOffres.tsx`.

**Interfaces — Produces:** `ongletDe(recherche, { estClient, strategies, appelsOffres })`, `ongletsDuProjet(o): Onglet[]`, `Onglet` gagne `"strategie" | "appels-offres"` ; `cibleAppelsOffres(projets, ao: string | null): string`.

- [ ] **Step 1: Tests.** Avec l'option : `?onglet=ensemble`, inconnu ou absent → `strategie` ; ordre strategie, fondations, reseaux|client, veille, mesure, appels-offres si concerné ; `appels-offres` non concerné → `strategie`. Sans l'option : tests actuels inchangés. `/appels-offres?ao=12` → `/projects/15?onglet=appels-offres&ao=12`, sans projet concerné → `/projects`. `validateProjectPatchFields({appelsOffres: "oui"})` refusé. Relier un appel d'offres à un projet allume son option.
- [ ] **Step 2: Déplacer les blocs** selon le tableau de la spec. `ClientsTab` sort de `projects.tsx` vers `pages/project/ClientsDuProjet.tsx`, réutilisé par les deux pages. `pages/strategy.tsx` importe les deux blocs extraits : ancienne page identique hors interrupteur.
- [ ] **Step 3: TEST client et `server/services`, TYPES, commit** « Page projet : Stratégie d'abord, appels d'offres seulement où il faut ».

### Task 9: Suivre une stratégie

**Files:** Create `server/services/strategie/suivre.ts` + test, `client/src/pages/project/strategie/{OngletStrategie,Suivre,Etapes,CourbeFaitPrevu,Jauge,CeQuiAttend,Completer,EtapesEnPlace}.tsx`, `courbe.ts` + test. Modify `routes-strategies.ts`, `locales`.

**Interfaces — Produces:**
```ts
replacer(userId, id, maintenant, deps?): Promise<{ replacees: number; debordent: number; jusquau: JourISO; lot: string } | Refus>; // journal reprises_taches action "rattrapage_strategie", annulable
retirer(userId, id, cle, maintenant, deps?); passerALaSuite(userId, id, maintenant, deps?); // confirmMilestone, journalisé
donnerChiffre(userId, id, valeur, maintenant, deps?); completer(userId, id, { mesure, unite, depart, cible, arret }, deps?);
mettreEnAttente(userId, goalId); ajouterIdee(userId, projectId, titre); // objectif `paused`
```
Routes : `POST /api/strategies/:id/{replacer,retirer,suite,chiffre,completer}`, `POST /api/projects/:id/idees`, `PATCH /api/projects/:id/idees/:goalId`.

- [ ] **Step 1: Tests service.** 2 tâches ouvertes en retard et 2 abandonnées par la reprise, place pour 3 : 3 replacées dans les 5 jours travaillés, 1 déborde sur le premier jour libre suivant, `rattrapage.jusquau` = dernier jour. Une tâche avec `jourChoisi` à venir n'est pas touchée. En vacances : refus expliqué. Annuler ce lot (`annulerReprise`, à étendre à cette action) remet les jours d'avant et vide `rattrapage`. `retirer` un levier l'éteint et archive ses tâches ouvertes ; une tâche de méthode va dans `retirees` ; aucune ne revient au passage du matin ; l'état d'avant est écrit dans `annulation` (lu par la tâche 11). `passerALaSuite` ouvre la suivante et place sa fenêtre ; sur la dernière, état « À conclure » sans nouvelle proposition. `donnerChiffre` deux fois le même jour garde la dernière valeur.
- [ ] **Step 2: Test courbe.** Points et table à partir de `semaines` ; une seule semaine donne deux points lisibles, zéro ne dessine rien.
- [ ] **Step 3: Écran** d'après la vue `suivre` et ses trois cas. Cocher une tâche utilise la route de tâche existante, et la page se rafraîchit. La courbe a sa table masquée visuellement. L'encart de campagne réutilise `CoucheProspection`. `EtapesEnPlace` enveloppe `MilestoneRoadmap` pour les objectifs sans stratégie. « Replacer » agit aussi depuis `LigneProjet`, avec « Annuler ». `LivrablesPanel`, replié, sous les étapes.
- [ ] **Step 4: TEST, TYPES, commit** « Suivre une stratégie : ce qui est fait, ce que ça donne ».

---

## Lot C : poser

### Task 10: Façons et plan

**Files:** Create `server/services/strategie/facons.ts` + test. Modify `server/services/methodes/preparer.ts` (+ test), `routes-strategies.ts`.

**Interfaces — Produces:**
```ts
proposerFacons(userId, b: Brouillon, projectId, deps?): Promise<Facon[] | { erreur: "indisponible" }>; // 3, méthode en tête si famille premier_client
preparerPlanDeFacon(userId, b: Brouillon, projectId, maintenant, deps?): Promise<{ plan: PlanPrepare; photo: ItemPhoto[]; minutes: number; depasse: boolean; tropCourte: JourISO | null; remplace: number } | { erreur }>;
// preparer.ts : preparerPlan(o, maintenant, { facon?: Facon; heures?: number; sansAjouts?: boolean })
```
Routes : `POST /api/projects/:id/strategie/brouillon` (crée ou rend l'existant), `PATCH /api/strategies/:id/brouillon`, `POST /api/strategies/:id/{facons,plan}` ; les deux dernières refusent si `isAiBlocked`.

- [ ] **Step 1: Tests.** Famille clients : la première façon vient de la méthode, deux de l'IA. L'IA rend deux façons, ou du texte illisible : un nouvel essai, puis `indisponible` si rien. Les leçons des stratégies conclues sont dans la consigne. Façon de la méthode : seuls ses nœuds sont allumés, `ajouts: []`. Façon `toi` ou `naya` : jamais la méthode de la bibliothèque. Date trop courte → `tropCourte` = `frise.echeanceMinimale`. Refaire `facons` sans changement du but ne rappelle pas l'IA.
- [ ] **Step 2: Écrire, TEST, commit** « Stratégies : trois façons d'y arriver et leur plan ».

### Task 11: Poser et annuler

**Files:** Create `server/services/strategie/{poser,annuler}.ts` + tests. Modify `server/services/fil/plan.ts` (`executerPlan` rend aussi `{ planId, creees }`), `server/services/cerveau/outil-couche.ts`, `routes-strategies.ts`.

**Interfaces — Produces:**
```ts
poser(userId, id, maintenant, deps?): Promise<{ ok: true; taches: number; placementReporte: boolean } | { ok: false; code: "deja_posee" | "incomplet" | "cible_atteinte" | "date_passee" }>;
annuler(userId, id, maintenant, deps?): Promise<{ ok: true; geste: "pose" | "modification" | "retrait" | "conclusion" } | { ok: false; code: "expiree" | "entamee" | "rien" }>;
```
`strategies.annulation` = `{ geste, le, jusqua, avant }`, `avant` portant les états exacts à remettre (objectifs, étapes, tâches, plan, campagnes).

- [ ] **Step 1: Tests poser.** Deux appels simultanés : un `ok`, un `deja_posee`, une seule chaîne. Objectif existant mis à jour ; absent, créé. Trois étapes ouvertes de l'objectif → `skipped`, leurs tâches ouvertes gardées sans `milestoneId`. Objectifs cochés → `paused`. Seule la première étape a des tâches. `placer` qui lève → stratégie posée, `placementReporte: true`. Création des étapes qui lève → tout revient au brouillon. Cible 1200 pour une valeur 1240 → `cible_atteinte`. Façon par messages → `proposerCouchePour` appelé une fois, aucune campagne créée. Campagne validée ensuite (`executerCouche`) → ses tâches entrent dans la photo avec `ajoutee: true` et une ligne dans `changements` ; validée deux fois, aucune entrée en double ; sans stratégie, rien.
- [ ] **Step 2: Tests annuler.** Pose annulée : tâches archivées, étapes `skipped`, plan `remplace`, étapes et objectifs d'avant exactement comme avant, brouillon retrouvé. Une tâche cochée → `entamee`. Après 24 h → `expiree`. Reposer ensuite marche.
- [ ] **Step 3: Écrire, TEST `server/services/{strategie,fil}`, commit** « Poser une stratégie, et l'annuler ».

### Task 12: Écrans « Poser »

**Files:** Create `client/src/pages/project/strategie/{Poser,PoserBut,PoserFacon,PoserPlan,ResumePose}.tsx`, `poser-logique.ts` + test. Modify `OngletStrategie.tsx`, `locales`.

- [ ] **Step 1: Tests logique.** `phraseResume(brouillon)` aux trois étapes, en français et en anglais ; `peutContinuer` : but vide, cible 0, date passée, « Autre chose » sans unité → non, avec la clé du message ; changer de mesure vide cible et seuil ; `corpsPatch` n'envoie que ce qui a changé.
- [ ] **Step 2: Écrans** d'après les vues `poser1` à `poser3`. Enregistrement automatique 600 ms après la dernière frappe et à la sortie. Façons demandées dès « Continuer » ; attente dite par une région `aria-live`, « J'ai une autre idée » active pendant ce temps ; « Réessayer » en cas d'échec. Étape 3 : jours sans heure, « Retirer » avec annulation, « Elle remplace les 3 étapes déjà là » si `remplace > 0`, arrêt prérempli par `arretPropose`. Après la pose : message avec « Annuler », puis la page Suivre. Le focus va au titre à chaque étape.
- [ ] **Step 3: TEST, TYPES, commit** « Poser une stratégie en trois étapes ».

---

## Lot D : faire vivre et conclure

### Task 13: Modifier

**Files:** Create `server/services/strategie/modifier.ts` + test, `client/src/pages/project/strategie/DialogueModifier.tsx`. Modify `routes-strategies.ts`, `locales`.

**Interfaces — Produces:**
```ts
type Modification = { echeance?: JourISO; heures?: number; arret?: { date: JourISO; seuil: number }; raison?: string };
apercuModification(userId, id, m, maintenant, deps?): Promise<{ decalees: number; ajoutees: number; retirees: number; arret: { avant: JourISO; apres: JourISO } | null; tropCourte: JourISO | null } | Refus>;
modifier(userId, id, m, maintenant, deps?): Promise<{ ok: true } & Apercu | Refus>;
dateProposee(st: Strategie, plan: PlanObjectif, mep: MiseEnPlace, aujourdhui: JourISO): JourISO; // echeanceSuggeree, sinon échéance + retard de l'étape
```

- [ ] **Step 1: Tests.** Aperçu et application donnent les mêmes nombres. Le passé de la photo est identique avant et après. `echeanceInitiale` ne change jamais. L'arrêt se décale de la même durée que la fin, sauf s'il est donné. Tâche avec `jourChoisi` : jour gardé. « Continuer deux semaines » = `modifier({ arret })`, l'ancienne date dans `changements`. Objectif `dueDate`, étapes `targetDate` et `echeanceSuggeree: null` suivent. Annulation : état exact d'avant.
- [ ] **Step 2: Écrire** service, routes `POST /api/strategies/:id/modifier/apercu` et `/modifier`, dialogue de la maquette, « Décaler la suite » qui l'ouvre prérempli. TEST, commit « Modifier une stratégie, avec une trace ».

### Task 14: Conclure et la suite

**Files:** Create `server/services/strategie/conclure.ts` + test, `client/src/pages/project/strategie/{Conclure,Suite,StrategiesPassees}.tsx`. Modify `routes-strategies.ts`, `annuler.ts`, `locales`.

**Interfaces — Produces:**
```ts
preparerConclusion(userId, id, maintenant, deps?): Promise<{ bilan: Bilan; verdict: Verdict | null; lecon: string; tachesRestantes: number; campagnes: { id: number; nom: string }[] } | Refus>;
conclure(userId, id, o: { verdict: Verdict; lecon: string; taches: "retirer" | "garder"; campagnes: "pause" | "laisser" }, maintenant, deps?): Promise<{ ok: true; echecs: string[] } | Refus>;
phraseLecon(langue, bilan, avant, semaines): string; // PURE : chiffres seulement, "" si rien à dire
```

- [ ] **Step 1: Tests.** 2 clients, 80 messages, 12 semaines → « 80 messages envoyés pour 2 clients, en 12 semaines. ». Source en panne → `bilan.indisponible`, verdict `null`, leçon sans ce chiffre. Garder : tâches ouvertes sans `milestoneId`, plan arrêté. Retirer : archivées. Campagnes en pause : seulement celles du plan. Une qui refuse → `echecs`, conclusion quand même. Réussie → objectif `completed` ; échouée → `paused` et absente de « Ce qui attend ». Aucun `proposerPlanPour`. Annulation : tâches, étapes et objectif d'avant, campagnes relancées seulement si cette conclusion les avait arrêtées.
- [ ] **Step 2: Écrans** des vues `conclure` et `suite` ; « Essayer autre chose » est le bouton principal après `echouee`. « Continuer » ouvre un brouillon avec la même façon ; « Faire une pause » ouvre `DialoguePause`.
- [ ] **Step 3: TEST, TYPES, commit** « Conclure une stratégie et garder ce qu'elle apprend ».

### Task 15: Un seul chemin, et ce que l'IA sait

**Files:** Modify `server/services/{naya-context,milestone-engine}.ts`, `server/services/fil/{plan,etapes}.ts`, `server/routes.ts` (~2087 et PATCH des objectifs), `server/services/gestes/{deps,catalogue}.ts`, `server/services/accueil/lignes.ts`, leurs tests. Create `server/services/strategie/contexte.ts` + test.

- [ ] **Step 1: Tests.** `blocStrategie(vue, lecons)` : but, façon, « 16 tâches faites sur 20 prévues à ce jour », résultat, arrêt, trois leçons au plus ; `null` sans stratégie ; absent des textes à un tiers ou au public. Sous interrupteur : créer un objectif ou finir une chaîne n'appelle pas `proposerEtapesPour` ; l'aperçu de `proposer_plan` et `proposer_etapes` rend `passe_par_strategie` ; les propositions de plan ouvertes sont annulées à l'adoption et n'apparaissent plus sur l'accueil. Hors interrupteur : comportement actuel. Changer `targetValue`, `dueDate` ou `status` d'un objectif porté par une stratégie en cours : 409 `strategie_en_cours` par la route, refus expliqué pour Claude ; titre et description restent libres.
- [ ] **Step 2: Écrire, TEST `server`, commit** « Un seul chemin vers une stratégie ».

---

## Lot E : vérifier et livrer

### Task 16: Le parcours entier

- [ ] **Step 1:** Suites complètes en deux lots parallèles (`server` ; `shared client mobile`), TYPES, `npm run build`. Attendu : tout vert, zéro erreur.
- [ ] **Step 2:** Copie locale (PGlite, port 5498 ; serveur 3177, `NAYA_SANS_TACHES_DE_FOND=1`, IA factice). Semer un plan validé, un retard, une étape bloquée, un projet en pause, un compte vide. Parcours : Projets → poser → cocher → replacer → décaler → modifier → conclure → reposer → pause → reprendre. Vérifier en base chaque nombre affiché.
- [ ] **Step 3:** Captures à 1440 et 390 px, en français et en anglais ; contraste, tailles, cibles, clavier, focus ; liste à cocher du guide.
- [ ] **Step 4:** Interrupteur vide : Projets, page projet, Stratégie et menu identiques à `origin/main` (captures avant / après).
- [ ] **Step 5:** Relecture par un sous-agent neuf sur toute la branche. Corriger, tests d'abord.
- [ ] **Step 6:** Envoyer les captures à Jeanne.

### Task 17: Mise en ligne (seulement sur le oui de Jeanne)

- [ ] **Step 1:** Relire `MIGRATIONS.md`. Branche Neon de sauvegarde, vérifiée. `scripts/migrate-essai.ts` sur une branche d'essai, comptages avant et après (`projects`, `project_goals`, `plans_objectif`, `tasks` inchangés ; `appels_offres` vrai sur les seuls projets attendus).
- [ ] **Step 2:** `scripts/migrate-prod.ts`, sortie sous les yeux, puis consigner dans `MIGRATIONS.md`.
- [ ] **Step 3:** Aucun travail long en cours, `origin/main` ancêtre de HEAD, push, déploiement, journaux, site en 200. L'interrupteur est encore vide : rien ne change.
- [ ] **Step 4:** Avec son accord, `STRATEGIES_USERS`. Contrôler avec elle : plan de l'Agence JMD repris sans tâche déplacée, quatre lignes dans Projets.
- [ ] **Step 5:** Le lendemain matin : passage de 7 h, aucune tâche en double, aucune campagne arrêtée ou relancée sans elle. Mettre la mémoire à jour.
