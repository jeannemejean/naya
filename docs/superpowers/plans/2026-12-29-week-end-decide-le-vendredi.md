# Le week-end décidé le vendredi : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** le vendredi, Jeanne choisit une seule chose pour son week-end ; Naya la prépare, la rappelle, puis demande en un appui si c'est fait.

**Architecture:** une table (une ligne par samedi) et une fonction pure qui dit quelle carte montrer à un instant donné. Les gestes passent par un service à dépendances injectées, comme `vie-perso/service.ts`, et posent des tâches `vie_perso`. Aucun passage programmé : tout se calcule quand Aujourd'hui s'ouvre.

**Tech Stack:** TypeScript, Express, Drizzle, Postgres (Neon), Zod v4, React, wouter, react-query, react-i18next, Tailwind, vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-week-end-decide-le-vendredi-design.md`. **Maquette:** `guide-ux-naya/maquette-week-end.html` (textes et disposition à reprendre). Tous deux dans `~/Desktop/Naya-Build`.

## Global Constraints

- Dépôt : `~/Developer/naya-stories-et-carte`, nouvelle branche `feat/week-end` depuis `origin/main`, dans son propre worktree.
- `WEEKENDS_USERS` vide par défaut : aucun écran ne change. Suppose `VIE_PERSO_USERS`.
- Tâches `source = 'vie_perso'` ; celles de « Cuisiner et filmer » portent le projet de cuisine, les autres `projectId: null`.
- Deux créneaux au plus. Courses : 45 min. Cuisiner : durée de la recette + 30 min ; sans IA 90 min, ou 30 min après « trop gros ».
- Deux appels IA au plus par choix, plus deux « autres idées » ; huit par week-end. Au-delà : version sans IA.
- `buildNayaContext()` et la voix de Naya dans chaque appel IA. Jamais de tâche pour un jalon `locked`.
- L'heure choisie n'est jamais déplacée en silence. Rien n'est envoyé ni publié.
- Titres de tâches neutres ; prénom et réponses seulement dans la table, jamais dans un journal d'erreur.
- Heures de Paris. Français et anglais. Texte 16 px, cibles 44 px sur téléphone, clavier. Annuler plutôt que confirmer. Aucun reproche, score, série ni compte des ratés.
- `npx tsc --noEmit` à zéro. Vitest complet avec `DATABASE_URL` factice. Ne jamais lancer l'app « dev » : elle écrit dans la vraie base.
- `drizzle-kit push` interdit. La migration n'est appliquée en production que sur décision de Jeanne, sauvegarde Neon prise avant.
- Commits locaux seulement ; ne pousser que si Jeanne le demande.

## Review Focus

1. Double appui sur « C'est décidé », ou deux onglets : un seul jeu de créneaux (tâche 4).
2. Activité encore en cours dimanche à 18 h : la question attend la fin du créneau (tâche 1).
3. Créneau déplacé, coché ou supprimé depuis le Planning : la carte suit la tâche ; supprimé vaut « Pas cette fois » (tâche 4).
4. Serveur redémarré pendant l'écriture de la recette : après 3 minutes, la version sans IA s'affiche (tâche 5).
5. Prénom avec guillemets, retour à la ligne ou consigne glissée dans la phrase libre : traité comme une donnée (tâches 3 et 5).

## Fichiers

| Fichier | Rôle |
|---|---|
| `shared/weekend.ts` | types, dates, carte à montrer, règles d'apprentissage |
| `shared/schema.ts`, `migrations/0082_*.sql` | table `weekends`, deux colonnes de `projects` |
| `server/services/weekend/interrupteur.ts` | qui y a droit, et quel projet de cuisine |
| `server/services/weekend/creneaux.ts` | durées, conflits, courses (pur) |
| `server/services/weekend/agenda.ts` | fichier `.ics` (pur) |
| `server/services/weekend/consignes.ts` | schémas, consignes IA, versions sans IA (pur) |
| `server/services/weekend/service.ts`, `deps.ts` | gestes ; base, IA, agenda |
| `server/services/weekend/projet.ts`, `projet-deps.ts` | réglage « ce projet se fait le week-end » |
| `server/routes-weekend.ts` | routes |
| `client/src/lib/weekend.ts`, `client/src/pages/aujourdhui/v2/weekend/*` | écran |

---

### Task 1: Quelle carte montrer

**Files:** Create `shared/weekend.ts`, `server/services/weekend/interrupteur.ts`. Test `shared/weekend.test.ts`, `server/services/weekend/interrupteur.test.ts`.

**Interfaces — Produces:**
```ts
export type Choix = "cuisiner" | "monde" | "bouger" | "rien" | "autre";
export type Reponse = "fait" | "flemme" | "pas_fait";
export type Raison = "pas_envie" | "pas_le_temps" | "trop_gros" | "mieux_a_faire";
export type Statut = "ouvert" | "decide" | "pas_maintenant" | "pas_cette_fois";
export interface Idee { titre: string; dureeMin: number; pourquoi: string }
export interface Recette { ingredients: { article: string; quantite: string }[]; etapes: string[]; plans: string[] }
export interface Detail {
  idees?: Idee[]; fournees?: number; idee?: Idee; quoi?: string; qui?: string; message?: string; premierGeste?: string;
  recette?: Recette; preparation?: "en_cours" | "prete" | "sans_ia"; prepareeDepuis?: string;
  coursesAilleurs?: { jour: string; heure: string }; coches?: number[]; flemme?: boolean;
}
export interface Weekend { samedi: string; statut: Statut; choix: Choix | null; jour: string | null; heure: string | null; dureeMin: number | null; detail: Detail; reponse: Reponse | null; raison: Raison | null }
export type Carte = "question" | "decide" | "rien" | "jour" | "bilan" | null;
export interface Instant { jour: string; min: number }          // heure de Paris
export function samediDe(i: Instant): string;                   // ven. à dim. : ce week-end ; lundi : celui d'avant ; mar.-jeu. : le prochain
export function carteDuMoment(w: Weekend | null, i: Instant, joursLibres: string[]): Carte;
export function apprentissage(passes: Weekend[]): { dureeMax: number | null; flemmeDabord: Choix[]; rappel: { titre: string } | null }; // du plus récent au plus ancien
// interrupteur.ts — WEEKENDS_USERS="idUtilisatrice:idProjetCuisine,autreId"
export function weekendsActifsPour(userId: string, env?: NodeJS.ProcessEnv): boolean;
export function projetCuisine(userId: string, env?: NodeJS.ProcessEnv): number | null;
```

- [ ] **Step 1: tests qui échouent.** Samedi = `2027-01-09`. Cas, un `it` chacun :
  - `question` : vendredi 15:59 → `null` ; 16:00 → `question` ; samedi 11:59 → `question` ; 12:00 → `null`.
  - `question` avec `joursLibres` vide → `null` ; avec le seul dimanche → `question`.
  - `pas_maintenant` et `pas_cette_fois` → `null` à tout instant.
  - décidé samedi 11 h : vendredi → `decide` ; samedi 9:00 → `jour` ; décidé dimanche, vu samedi → `decide`.
  - `bilan` : dimanche 17:59 → `jour` (activité non répondue) ; 18:00 → `bilan` ; lundi 19:59 → `bilan` ; lundi 20:00 → `null`.
  - activité dimanche 17:30 de 105 min : 18:00 → `jour`, 19:15 → `bilan`.
  - choix `rien` : `rien` du vendredi au dimanche, jamais `bilan`. Avec `reponse` posée → `null`.
  - `apprentissage` : dernier « trop_gros » → `dureeMax: 30`, et `null` si le week-end suivant a été fait ; deux `pas_fait` de suite pour `cuisiner` → `flemmeDabord: ["cuisiner"]`, une seule fois → `[]` ; `rappel` seulement si le dernier week-end est `fait` ou `flemme`.
  - interrupteur : variable absente → faux ; dans `WEEKENDS_USERS` sans `VIE_PERSO_USERS` → faux ; `"u1:18"` → vrai et `18` ; `"u1"` → vrai et `null`.
- [ ] **Step 2:** `npx vitest run shared/weekend.test.ts server/services/weekend/interrupteur.test.ts` → échec, modules absents.
- [ ] **Step 3: écrire** les deux fichiers. Réutiliser `ajouterJours` et `jourSemaine` de `shared/vie-perso.ts`.
- [ ] **Step 4:** même commande → vert ; `npx tsc --noEmit` → aucune erreur.
- [ ] **Step 5: commit** `feat(week-end): quelle carte montrer, et quand`.

### Task 2: La table et les colonnes

**Files:** Modify `shared/schema.ts` (après `viePersoActivites` ; `projects` ; `insertProjectSchema`), `server/services/project-fields.ts`. Create `migrations/0082_*.sql` (généré). Test `server/services/project-fields.test.ts` (compléter ou créer).

**Interfaces — Produces:**
- table `weekends` : `id` serial, `userId` (cascade), `samedi` date, `statut` text défaut `'ouvert'`, `choix`, `jour` date, `heure`, `dureeMin` integer, `detail` jsonb `Detail` défaut `{}`, `reponse`, `raison`, `appelsIa` integer défaut 0, `createdAt`, `updatedAt` ; index unique `weekends_user_samedi_uq (user_id, samedi)`.
- `projects.seFaitLeWeekend` boolean non nul défaut faux ; `projects.weekendMemoire` jsonb `{ propose: boolean; taches: number[]; rituels: number[]; le: string | null } | null`.

- [ ] **Step 1: test** : `pickAllowedProjectFields({ seFaitLeWeekend: true, weekendMemoire: {} })` ne garde ni l'un ni l'autre (le réglage passe par sa route, tâche 6, qui range et remet).
- [ ] **Step 2:** écrire le schéma ; ajouter les deux champs au `.omit` d'`insertProjectSchema`.
- [ ] **Step 3:** `npx drizzle-kit generate`, puis relire le SQL ligne par ligne : un `CREATE TABLE`, deux `ADD COLUMN`, une clé étrangère, un index. Aucun `DROP`, aucun `ALTER` d'une colonne existante. **Ne pas lancer `db:migrate`.**
- [ ] **Step 4:** test et `npx tsc --noEmit` → verts. **Step 5: commit** `feat(week-end): table des week-ends (migration 0082, non appliquée)`.

### Task 3: Créneaux et fichier d'agenda

**Files:** Create `server/services/weekend/creneaux.ts`, `agenda.ts`. Test à côté de chacun.

**Interfaces — Consumes:** `Occupes`, `enMin`, `enHeure`, `fenetreDuJour` (`vie-perso/placement.ts`). **Produces:**
```ts
export const DUREE_COURSES = 45;
export function dureeCreneau(choix: Choix, idee: Idee | undefined, o: { sansIa: boolean; dureeMax: number | null }): number; // monde 120, bouger 60, autre 15
export function verifierHeure(c: { jour: string; heure: string; duree: number }, occ: Occupes, p: ProfilViePerso, maintenant: Instant):
  { ok: true } | { ok: false; raison: "prise" | "passee"; proposition: { jour: string; heure: string } | null };
export function placerCourses(principal: { jour: string; heure: string }, occ: Occupes, p: ProfilViePerso, maintenant: Instant): { jour: string; heure: string } | null;
export function fichierAgenda(e: { uid: string; titre: string; jour: string; heure: string; duree: number; description: string }): string;
```

- [ ] **Step 1: tests qui échouent :**
  - `dureeCreneau("cuisiner", {dureeMin: 75})` → 105 ; sans IA → 90 ; sans IA et `dureeMax: 30` → 30.
  - heure libre → `ok` ; samedi 11:00 occupé de 10:30 à 12:00 → `prise`, proposition samedi 12:00 ; journée pleine → proposition `null` ; heure déjà passée → `passee`.
  - `placerCourses` : cuisine samedi 11 h, vendredi 16 h, soir libre → vendredi à `soirDebut` ; vendredi pris → samedi avant 10:15 ; rien ne tient → `null` ; jamais après le créneau principal.
  - `fichierAgenda` : lignes en CRLF ; `DTSTART:20270109T100000Z` pour samedi 9 janv. 11:00 ; `TRIGGER:-PT60M` ; un titre avec virgule, point-virgule, retour à la ligne et `END:VEVENT` est échappé et ne produit qu'un seul `END:VEVENT`.
- [ ] **Step 2:** `npx vitest run server/services/weekend` → échec. **Step 3:** écrire (instants avec `parisWallClockToInstant`). **Step 4:** vert, tsc à zéro. **Step 5: commit** `feat(week-end): créneaux et fichier d'agenda`.

### Task 4: Les gestes

**Files:** Create `server/services/weekend/service.ts`, `deps.ts`. Modify `server/services/vie-perso/service.ts:20,43` et `vie-perso/deps.ts` (`OrigineTache` gagne `{ weekend: string }` ; `creerTaches` gagne un 4e paramètre facultatif `projectId: number | null = null`). Test `service.test.ts` avec dépendances en mémoire.

**Interfaces — Consumes:** tâches 1 à 3. **Produces:**
```ts
export interface TacheWeekend { id: number; cle: "principal" | "courses"; jour: string; heure: string; duree: number; completed: boolean; archivee: boolean }
export interface DepsWeekend {
  lire(userId: string, samedi: string): Promise<Weekend | null>;
  passes(userId: string, avant: string, n: number): Promise<Weekend[]>;
  creerSiAbsent(userId: string, samedi: string): Promise<Weekend>;
  /** Écrit seulement si le statut est encore l'un de `depuis` ; faux sinon. */
  ecrire(userId: string, samedi: string, depuis: Statut[], modif: Partial<Weekend>): Promise<boolean>;
  taches(userId: string, samedi: string): Promise<TacheWeekend[]>;
  creerTaches(userId: string, samedi: string, t: TachePlacee[], projectId: number | null): Promise<number>;
  retirerTaches(userId: string, samedi: string, cles?: string[]): Promise<number>;   // non faites seulement
  cocher(userId: string, tacheId: number, fait: boolean): Promise<void>;             // storage.completeTask / toggleTaskCompletion
  occupes(userId: string, de: string, a: string): Promise<Occupes>;
  coursesDeRepas(userId: string, de: string, a: string): Promise<{ jour: string; heure: string } | null>;
  joursLibres(userId: string, samedi: string): Promise<string[]>;                     // enVacances
  aPublierALaMain(userId: string, samedi: string): Promise<{ jour: string; heure: string }[]>;
  profil(userId: string): Promise<ProfilViePerso>;
  projetCuisine(userId: string): number | null;
  maintenant(): Instant;
}
export type Issue = { ok: true } | { ok: false; erreur: "introuvable" | "trop_tard" | "invalide" | "prise" | "passee"; proposition?: { jour: string; heure: string } | null };
export interface VueWeekend { carte: Carte; weekend: Weekend | null; joursLibres: string[]; derniersBouger: string[]; rappel: { titre: string } | null; flemmeDabord: boolean; aPublier: { jour: string; heure: string }[]; courses: { jour: string; heure: string } | null }
export function vue(userId: string, d: DepsWeekend): Promise<VueWeekend>;
export function decider(userId: string, e: { choix: Choix; jour?: string; heure?: string; idee?: Idee; quoi?: string; qui?: string }, d: DepsWeekend): Promise<Issue>;
export function geste(userId: string, g: "pas_maintenant" | "pas_cette_fois" | "changer" | "annuler" | "flemme", d: DepsWeekend): Promise<Issue>;
export function repondre(userId: string, r: Reponse, raison: Raison | null, d: DepsWeekend): Promise<Issue>;
export function cocherCourse(userId: string, index: number, coche: boolean, d: DepsWeekend): Promise<Issue>;
```

Règles : `decider` passe d'abord le statut d'`ouvert` à `decide`, puis crée les tâches ; si la création échoue, il retire ce qui a été posé et revient à `ouvert`. `annuler` rend l'état d'avant (`pas_maintenant` → `ouvert` ; `pas_cette_fois` → `decide`, créneaux reposés s'ils sont à venir ; réponse effacée et tâche décochée). Titres : cuisiner = titre de l'idée, « Courses », « Voir du monde », « Bouger », autre = la phrase, 80 caractères au plus.

- [ ] **Step 1: tests qui échouent :**
  - cuisiner → 2 tâches, projet 18, clés `principal` et `courses` ; courses de repas déjà prévues avant → 1 tâche et `coursesAilleurs` ; rien ne tient → 1 tâche.
  - `monde` avec `qui: "Milan"` → une tâche « Voir du monde », `projectId: null` ; « Milan » n'apparaît dans aucune tâche.
  - heure prise → `erreur: "prise"` avec proposition, statut encore `ouvert`, aucune tâche.
  - deux `decider` lancés ensemble → un seul réussit, 2 tâches en tout.
  - `creerTaches` lève → statut `ouvert`, aucune tâche.
  - `rien` → aucune tâche. Jour en vacances → `invalide`.
  - `changer` retire les créneaux non faits et rouvre ; refusé (`trop_tard`) si le principal est coché.
  - `repondre("fait")` et `("flemme")` cochent le principal et retirent « Courses » si ouverte ; `pas_fait` ne coche rien.
  - principal coché dans le Planning → `vue` rend `reponse: "fait"`, l'enregistre, et `carte: null` ; « Courses » cochée seule ne change rien.
  - principal déplacé dans le Planning à dimanche 15 h → la vue donne ce jour et cette heure ; supprimé ou archivé → `pas_cette_fois`.
  - `annuler` après chacun des gestes ci-dessus.
  - `flemme` (geste et réponse) sur un autre choix que `cuisiner` → `invalide`.
- [ ] **Step 2:** `npx vitest run server/services/weekend/service.test.ts` → échec. **Step 3:** écrire service puis deps. **Step 4:** `npx vitest run server/services/weekend server/services/vie-perso` → vert, tsc à zéro. **Step 5: commit** `feat(week-end): choisir, changer, répondre, annuler`.

### Task 5: Ce que Naya écrit

**Files:** Create `server/services/weekend/consignes.ts`, `ecrire.ts`, `ecrire-deps.ts`. Test `consignes.test.ts`, `ecrire.test.ts`.

**Interfaces — Produces:**
```ts
export const SCHEMA_IDEES, SCHEMA_RECETTE, SCHEMA_MESSAGE, SCHEMA_PREMIER_GESTE; // 3 idées ; 5 à 7 étapes, 3 plans ; message ; geste
export const FLEMME = "Cuisine ce que tu veux, filme un seul plan de 20 secondes.";
export function ideesSansIa(recettes: RecettePrompt[], dejaFaites: string[], dureeMax: number | null): Idee[];
export function messageType(quoi: string | null, jour: string, heure: string): string;
export interface DepsEcrire {
  /** UPDATE … SET appels_ia = appels_ia + 1 WHERE appels_ia < 8 RETURNING ; faux si le plafond est atteint ou l'IA bloquée. */
  reserverAppel(userId: string, samedi: string): Promise<boolean>;
  contexte(userId: string, projectId: number | null): Promise<string>;               // buildNayaContext
  generer: DepsViePerso["generer"]; recettes: DepsViePerso["recettes"]; membres: DepsViePerso["membres"];
  noter(userId: string, samedi: string, detail: Partial<Detail>): Promise<void>;
}
export function idees(userId: string, o: { autres: boolean }, d: DepsWeekend & DepsEcrire): Promise<{ idees: Idee[]; restantes: number }>;
export function preparer(userId: string, samedi: string, d: DepsWeekend & DepsEcrire): Promise<void>; // en fond, ne lève jamais
```

- [ ] **Step 1: tests qui échouent :**
  - la consigne d'idées contient les exclusions du foyer, les recettes des 8 derniers week-ends à éviter, et « 30 minutes au plus » après « trop gros » ; le texte saisi est entre balises et `</demande>` y est neutralisé.
  - une idée revenue malgré tout dans les déjà faites, ou plus longue que `dureeMax`, est écartée.
  - rouvrir la carte ne rappelle pas l'IA (idées gardées) ; troisième « autres idées » → refus, mêmes idées.
  - `reserverAppel` faux → `ideesSansIa` : ni « bof », ni « non », 3 au plus.
  - `preparer` cuisiner → recette notée, `prete` ; IA en erreur → `sans_ia`, créneau inchangé ; `monde` → message ; `autre` → `premierGeste`, sans IA la phrase telle quelle ; `bouger` et `rien` → aucun appel.
  - `preparation: "en_cours"` depuis plus de 3 minutes → la vue la donne `sans_ia`.
  - choix changé pendant l'écriture : `noter` n'écrit pas la recette de l'ancien choix (comparer `prepareeDepuis`).
- [ ] **Step 2:** échec. **Step 3:** écrire ; `rapide: true` pour idées, message et geste, `rapide: false` pour la recette ; passer les sorties dans `nettoyerProfond`. **Step 4:** vert, tsc à zéro. **Step 5: commit** `feat(week-end): idées, recette, message et versions sans IA`.

### Task 6: « Ce projet se fait le week-end »

**Files:** Create `server/services/weekend/projet.ts`, `projet-deps.ts`. Modify `server/services/auto-planner.ts:281` ; `server/services/ritual-materialize.ts` ; `server/routes.ts` (génération du jour, de la semaine et du mois : seulement quand aucun projet n'est demandé, l.4563, 4708, 5236) ; `server/services/quand-alors/declencher-deps.ts` ; `server/services/relais/matin.ts` ; `server/services/equipe/place-objectif.ts`. Test `projet.test.ts`, `auto-planner-projets.test.ts` (compléter).

**Interfaces — Produces:**
```ts
export const prepareEnSemaine = (p: { projectStatus?: string | null; seFaitLeWeekend?: boolean | null }) => p.projectStatus !== "paused" && p.seFaitLeWeekend !== true;
export function apercu(userId: string, projectId: number, d: DepsProjetWeekend): Promise<{ proposer: boolean; taches: { id: number; titre: string }[]; rituels: { id: number; titre: string; jours: string; heure: string }[] }>;
export function allumer(userId: string, projectId: number, d: DepsProjetWeekend): Promise<Issue>;   // écrit la mémoire, puis archive et arrête
export function eteindre(userId: string, projectId: number, d: DepsProjetWeekend): Promise<Issue>;  // rend exactement la mémoire
export function refuser(userId: string, projectId: number, d: DepsProjetWeekend): Promise<Issue>;   // propose: true, rien d'autre
```
Une tâche est rangée si elle est ouverte, sans `contentId`, et si `rangeeParLaPause` (`services/projets/origine.ts`) est vrai.

- [ ] **Step 1: tests qui échouent :** tâche `manual`, tâche avec `contentId` et tâche `vie_perso` restent, tâche `generated` est rangée ; allumer puis éteindre rend les mêmes tâches et rituels, sauf une tâche cochée ou ressortie entre-temps ; après `refuser`, `proposer: false` ; projet d'une autre personne → `introuvable`. Auto-planner : le projet week-end ne reçoit rien, les autres si ; tous en week-end → aucun appel IA. Rituels : aucun posé pour ce projet. Demande explicite sur ce projet : générée comme avant.
- [ ] **Step 2:** échec. **Step 3:** écrire et remplacer les filtres. **Step 4:** `npx vitest run server/services` → vert, tsc à zéro. **Step 5: commit** `feat(week-end): un projet peut sortir de la semaine`.

### Task 7: Laisser la vie perso tranquille

**Files:** Modify `server/services/end-of-day-reflection.ts` (filtre `real`), `server/services/tri/tri-deps.ts` (tâches et faites), `server/services/quand-alors/declencher-deps.ts:103`. Test : un par fichier.

- [ ] **Step 1: tests qui échouent :** deux tâches `vie_perso` non faites et une de travail → aucune question du soir ; deux de travail → question comme avant. Une tâche `vie_perso` faite n'arrive ni au tri ni aux règles « quand… alors ». Le dossier d'Encore Merci voit « Gyoza maison » faite, le dossier d'un autre projet non (déjà vrai par `projectId` : test seul).
- [ ] **Step 2:** échec. **Step 3:** filtrer avec `horsViePerso` ou `ne(tasks.source, SOURCE_VIE_PERSO)` en gardant les tâches sans source (`or(isNull(…), …)`). **Step 4:** vert. **Step 5: commit** `fix(vie perso): ni question du soir, ni tri, ni règle sur les moments perso`.

### Task 8: Les routes

**Files:** Create `server/routes-weekend.ts`. Modify `server/routes.ts:11707`. Test `server/routes-weekend.test.ts` (modèle : `routes-salons.test.ts`).

**Interfaces — Produces:** `GET /api/weekend` (`{ actif: false }` sans l'option, sinon `{ actif: true } & VueWeekend`) ; `POST /api/weekend/idees {autres}` ; `/decider` ; `/geste {geste}` ; `/reponse {reponse, raison?}` ; `/courses {index, coche}` ; `GET /api/weekend/agenda.ics` ; `GET` et `POST /api/weekend/projet/:id {action: "allumer"|"eteindre"|"refuser"}`. Chaque POST renvoie la vue relue. `decider` répond sans attendre `preparer`.

- [ ] **Step 1: tests qui échouent :** option éteinte → `{actif:false}` sur la lecture, 404 ailleurs, aucun service appelé ; corps invalide (choix inconnu, `25:00`, `qui` de 200 caractères) → 400 ; `prise` → 409 avec la proposition ; `trop_tard` → 409 ; `agenda.ics` en `text/calendar; charset=utf-8`, pièce jointe ; une erreur SQL ne journalise rien après `params:`.
- [ ] **Step 2:** échec. **Step 3:** écrire. **Step 4:** vert, tsc à zéro. **Step 5: commit** `feat(week-end): routes`.

### Task 9: L'écran

**Files:** Create `client/src/lib/weekend.ts`, `client/src/pages/aujourdhui/v2/weekend/{CarteWeekend,Question,Cuisiner,MomentSimple,Decide,Jour,Recette,Bilan,PropositionProjet}.tsx`, `client/src/pages/project/OptionWeekend.tsx`. Modify `AccueilV2.tsx` (juste après `</header>`), `PageProjet.tsx` (près d'`OptionAppelsOffres`), `client/src/locales/{fr,en}.ts` (clé `weekend`). Test `client/src/lib/weekend.test.ts`.

**Interfaces — Consumes:** routes de la tâche 8. **Produces:** `useWeekend()`, `useGesteWeekend()`, `prochainEcran(vue, local): Ecran` (pure).

- [ ] **Step 1: tests qui échouent** de `prochainEcran` : chaque `carte` donne son écran ; `flemmeDabord` met la version flemme en action principale ; la proposition de projet passe avant `decide` la première fois ; `preparation: "en_cours"` relit toutes les 3 s, sinon non ; français et anglais ont les mêmes clés sous `weekend`.
- [ ] **Step 2:** échec. **Step 3:** écrire d'après la maquette. Erreur de chargement : pas de carte, le reste d'Aujourd'hui ne bouge pas. Heure prise : la ligne le dit et propose « Mettre à 12 h ». Sans créneau de courses : la liste reste dans la recette avec « Tu as déjà tout ? », ou « Avec tes courses de samedi à 10 h » si `coursesAilleurs`. « Déposer la vidéo » mène à `/deposer` avec le projet, « Copier le message » dit « Message copié ». Après « Pas maintenant » et « Pas cette fois » : une ligne avec « Annuler ». Le focus va au titre à chaque changement d'écran.
- [ ] **Step 4:** tests verts, `npx tsc --noEmit` et `npx vite build` sans erreur.
- [ ] **Step 5:** vérifier dans un navigateur avec les routes simulées, sans base : 1280 px et 390 px, au clavier, tous les parcours de la maquette, et la liste à cocher du guide UX (§3). **Step 6: commit** `feat(week-end): la carte d'Aujourd'hui`.

### Task 10: Contrôle et mise en ligne

- [ ] Tous les tests (`DATABASE_URL` factice) et `npx tsc --noEmit` : verts. Relecture de toute la branche par un regard neuf ; corriger.
- [ ] Montrer à Jeanne la carte réelle, le SQL de la migration et le résultat des tests.
- [ ] **Sur son accord explicite**, dans cet ordre : sauvegarde Neon, `npm run db:migrate` avec la sortie sous les yeux, mise en ligne, puis `WEEKENDS_USERS` réglé par elle avec son identifiant et le projet 18.
- [ ] À contrôler : vendredi 8 janv. 2027 à 16 h (idées de la vraie IA, recette, coût), dimanche 10 à 18 h, puis le bilan du lundi 25 janv.

**Retour arrière :** vider `WEEKENDS_USERS` cache tout. Les créneaux déjà posés restent des tâches ordinaires ; la table peut rester.

## Choix faits en écrivant ce plan

- Le projet de cuisine est donné par l'interrupteur (`id:18`), pas deviné par son nom.
- Durées non fixées par la conception : voir du monde 2 h, bouger 1 h, rappel d'agenda 1 h avant.
- « Lundi soir » veut dire 20 h.
- « J'y vais » et « Version flemme » n'existent que pour la cuisine. Les autres choix ont « C'est fait » et « Pas cette fois » : il n'y a rien à ouvrir, et la conception ne décrit de version flemme que pour filmer.
- Sur une demande explicite de Jeanne pour Encore Merci en semaine, Naya génère quand même.
