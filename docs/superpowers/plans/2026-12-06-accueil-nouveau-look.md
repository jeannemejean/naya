# Nouveau look et accueil « ta journée seule » — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Behind a flag, replace the home page with three zones (greeting + summary sentence, three chosen number cards, the day as the only list), make urgent items real tasks placed first, and apply the new look (dark-green labelled sidebar, cream/pink/sage/sand cards, serif titles).

**Architecture:**
- Server side, a new `server/services/accueil/` module holds:
  - `urgences.ts`: a morning pass, idempotent, that creates the « Valider le post » and « Republier ou corriger » tasks;
  - `lignes.ts`: the computed lines for Naya's questions and actions, built from pending proposals and from the morning thread (`MatinFil`);
  - `cartes.ts`: the catalogue of figures and their calculators, each returning `null` when Naya has no data.
- A route `GET /api/accueil` serves all of that.
- Tasks keep coming from `/api/tasks/range`, with a new `urgent` column.
- Client side:
  - an `AccueilV2` page replaces the current tree when `actif` is true;
  - the `theme-v2` class is set on `<html>`;
  - `sidebar.tsx` switches to a v2 labelled bar.

**Tech Stack:** Express, Drizzle/Neon, React Query, Tailwind, vitest, i18n `client/src/locales/{fr,en}.ts` (top-level keys indented 1 space).

**Spec:** `docs/superpowers/specs/2026-12-06-accueil-nouveau-look-design.md`

## Global Constraints

- **Flag.** `accueilV2ActifPour(userId, env)` = `filActifPour` **and** the id is listed in `ACCUEIL_V2_USERS`. With the flag off, the current home page, look, sidebar and all server behaviour stay identical.
- **Colours.** Pink `#F6D5DD`, sage `#DFE6C9`, sand `#ECE3CF`, dark green `#24382C`, cream background (existing `--background`).
- **Titles.** Page titles and card figures use Lora (`font-accueil`). Body text is unchanged. No new font.
- **Durations.** Naya question lines: 2 min. « Trancher la liste du vendredi » / « Décider de ce qui attend une suite (N) »: 5 min. « Valider le post « … » »: 5 min. « Republier ou corriger « … » »: 5 min.
- **What counts as urgent:** only a prospect reply (`source = "reponse_prospect"`), a post due today or tomorrow before 12:00 (Paris) that is not validated, or a failed publication (`postStatus = "failed"`). A task that is merely late is never urgent.
- **No sending.** Nothing leaves Naya from the home page. « Relancer » is a link to the prospect. Metricool is read, never written.
- **Number cards.** A card never shows an invented figure, nor a 0 that only means missing data: when there is no data the calculator returns `null` and the card is absent from the catalogue.
- **Default cards:** `["abonnes_gagnes" (otherwise "reseau_interactions"), "taches_semaine", "prospects_interesses"]`.
- **Visual check** at 390 / 1024 / 1440 px on a mock server (no database, no worker) before delivery.

## Review Focus

1. Every item appears **once only**:
   - a key task (`tachesCles`) is not a card, it is a marked line of the day;
   - a pending proposal is a line, not also a card at the top.
   Test in Task 7 (`journeeV2` contains each task id once).
2. The morning pass, run twice the same day, creates **no** second « Valider le post » task for the same post, and creates nothing for a post that has meanwhile been validated or published. Test in Task 2.
3. The Metricool card with no connection, or with the reading refused → card absent from the catalogue, never 0. Test in Task 4.
4. The summary sentence counts the computed lines (2 or 5 min) as well as the tasks, and excludes calendar events and Naya's automatic publications. Test in Task 7 (`resumeJournee`).
5. With the flag off, `GET /api/accueil` → `{ actif: false }` without reading the database, and the ingestion of a reply does not set `urgent`. Test in Tasks 2 and 5.

---

### Task 1: Flag, migration, preferences

**Files:**
- Modify: `server/services/fil/interrupteur.ts` (+ test).
- Modify: `shared/schema.ts`:
  - `tasks.urgent: boolean("urgent").notNull().default(false)`;
  - `userPreferences.accueil: jsonb("accueil").$type<ChoixAccueil | null>()`.
- Generate the migration (`npx drizzle-kit generate` → `0064_*`).
- Create: `shared/accueil.ts` (+ test).
- Modify: `server/services/apparence.ts` (`assainirPatchPreferences`) (+ test).

**Interfaces — Produces:**
- `accueilV2ActifPour(userId: string, env?: NodeJS.ProcessEnv): boolean`.
- `shared/accueil.ts`:
  - `type CleCarte = "abonnes_gagnes" | "reseau_interactions" | "reseau_portee" | "reseau_publies" | "reseau_meilleur_post" | "taches_semaine" | "reprises_semaine" | "budget_contenu" | "prospects_interesses" | "taux_reponse" | "relances_attente" | "rendez_vous"`;
  - `CLES_CARTES: CleCarte[]`;
  - `type ChoixAccueil = { cartes: CleCarte[]; favori: { projectId: number; reseau: string } | null }`;
  - `CARTES_PAR_DEFAUT: CleCarte[] = ["abonnes_gagnes", "taches_semaine", "prospects_interesses"]`;
  - `choixAccueilValide(v: unknown): v is ChoixAccueil` (exactly 3 distinct known keys; `favori` null or `{projectId: positive integer, reseau: non-empty string}`).
- `assainirPatchPreferences` refuses an invalid `accueil` (same pattern as `profilJournee`).

- [ ] **Step 1: Failing tests**
  - `reglesContenu`-style test of the flag (fil + list → true, one missing → false);
  - `choixAccueilValide`:
    - `{cartes:["taches_semaine","rendez_vous","taux_reponse"],favori:null}` → true;
    - 2 cards → false;
    - duplicate → false;
    - unknown key → false;
    - `favori:{projectId:0,reseau:"instagram"}` → false;
  - `assainirPatchPreferences({accueil:{cartes:["x"]}})` → refused, using the same mechanism as an invalid `profilJournee`.
- [ ] **Step 2:** `npx vitest run server/services/fil/interrupteur.test.ts shared/accueil.test.ts server/services/apparence.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Omit `urgent` from `insertTaskSchema` only if tsc requires it (it has a default).
- [ ] **Step 4:**
  - Tests PASS;
  - `npx tsc --noEmit` → 0;
  - the migration contains `ADD COLUMN "urgent" boolean DEFAULT false NOT NULL` and `ADD COLUMN "accueil" jsonb`.
- [ ] **Step 5:** Commit `feat(accueil): interrupteur, colonne urgent et choix de l'accueil`.

### Task 2: Urgent items become tasks

**Files:**
- Create: `server/services/accueil/urgences.ts` + `urgences.test.ts`.
- Modify:
  - `server/services/reponses/ingestion.ts` (+ test): `urgent: true` under the flag;
  - `server/services/atelier/deps.ts` (`passageAtelierMatin`): under the flag, `passerUrgences` **instead of** `rappelVeille`;
  - `server/services/auto-planner.ts` if the flag has to be read there.

**Interfaces:**
- `interface DepsUrgences`:
  - `actif(userId): boolean`;
  - `postsEntre(userId, debut: Date, fin: Date): Promise<PostUrgence[]>`;
  - `tachesOuvertesDesPosts(userId, contentIds: number[]): Promise<{ contentId: number; source: string | null }[]>`;
  - `creerTache(userId, t: NouvelleTacheUrgente): Promise<void>`.
- `type PostUrgence = { id; title; scheduledFor; publishedAt; postStatus; contentStatus; autoPost; supprimeLe; projectId; campaignId }`.
- `type NouvelleTacheUrgente = { title; scheduledDate: string; estimatedDuration: 5; urgent: true; type: "content"; category: "planning"; source: "accueil_urgence"; contentId; projectId; campaignId; actionData: { lien: string } }`.
- `passerUrgences(userId: string, maintenant: Date, deps: DepsUrgences): Promise<{ aValider: number; echecs: number }>`:
  - Post to validate:
    - Paris day today, or tomorrow before 12:00;
    - `etatPost` is `a_rediger` or `brouillon`;
    - no open `accueil_urgence` task for this post;
    - creates « Valider le post « <titre> » » with `lien` `/atelier?semaine=<lundi>&post=<id>`.
  - Failed publication:
    - `postStatus === "failed"`, not published, `scheduledFor` within the last 7 days;
    - creates « Republier ou corriger « <titre> » », same link.
  - Real deps:
    - `creerTache` goes through `creerTache` in `taches/ecrire-tache.ts` with `scheduledDate` today and no time, so it lands in the first free slot;
    - then `storage.fixOverlappingTasks(userId, today)`.
  - Titles are cut at 60 characters.

- [ ] **Step 1: Failing tests** (`urgences.test.ts`)
  - a draft post for today → 1 task with the exact title, `urgent:true`, `estimatedDuration:5`, `source:"accueil_urgence"`;
  - second pass with an open task → 0;
  - validated post (`contentStatus:"ready"`) or published post → 0;
  - draft post for tomorrow at 09:00 Paris → 1; tomorrow at 15:00 → 0;
  - failed post 2 days ago → « Republier ou corriger » ; failed post 10 days ago → 0;
  - flag off → 0, `postsEntre` not called.
- [ ] **Step 2:** In `reponses/ingestion` test: flag on → the created task carries `urgent: true`; flag off → no `urgent` key (strict equality of the existing fields).
- [ ] **Step 3:** In atelier deps test, or a `passageAtelierMatin` test: flag on → `rappelVeille` is not called and `passerUrgences` is called.
- [ ] **Step 4:** FAIL.
- [ ] **Step 5:** Implement. The ingestion gets `accueilV2ActifPour` through its deps (`DepsIngestion.urgentPour?(userId): boolean`).
- [ ] **Step 6:** Suites `server/services/accueil server/services/reponses server/services/atelier` green, tsc 0.
- [ ] **Step 7:** Commit `feat(accueil): réponses, posts à valider et publications échouées deviennent des tâches urgentes`.

### Task 3: Naya question lines and action lines

**Files:** Create `server/services/accueil/lignes.ts` + `lignes.test.ts`.

**Interfaces:**
- `shared/accueil.ts` gets:
  - `type LigneNaya = { cle: string; genre: "question" | "geste"; titre: string; raison: string; duree: 2 | 5; action: ActionLigne }`;
  - `type ActionLigne = { kind: "proposition"; id: number; outil: string } | { kind: "profil" } | { kind: "cloture" } | { kind: "reconciliation" }`.
- `lignesNaya(e: { propositions: { id; outil; changements; objectif?: { titre } | null }[]; allegementId: number | null; demanderProfil: boolean; cloture: unknown[] | null; reconciliation: unknown[] | null }): LigneNaya[]`. PURE.
  - Exact titles:
    - `proposer_etapes` / `proposer_plan` → « Répondre à Naya : les étapes de « <objectif> » »;
    - `rattacher_chaine` → « Répondre à Naya : rattacher une chaîne »;
    - `corriger_profil` → « Répondre à Naya : ton profil »;
    - `basculer_campagnes` → « Répondre à Naya : alléger tes campagnes »;
    - `retenir_regle` → « Répondre à Naya : retenir « <apres> » »;
    - `reprendre_regles` → « Répondre à Naya : ce que tu m'as déjà dit »;
    - allègement → « Répondre à Naya : alléger ta journée ? »;
    - profile → « Répondre à Naya : quand travailles-tu le mieux ? »;
    - Friday closing list → « Trancher la liste du vendredi » (5);
    - reconciliation → « Décider de ce qui attend une suite (N) » (5).
  - The others last 2 min.
  - Order: questions first, then actions.
  - Unknown tools are ignored.
- `chargerLignesNaya(userId: string, maintenant: Date): Promise<LigneNaya[]>`. Real deps:
  - `depot.propositionsEnAttente(userId, [...OUTILS_FIL_PROPOSITIONS, "retenir_regle", "reprendre_regles"], maintenant)`;
  - `construireMatin` (allègement, Friday closing list, reconciliation);
  - `doitDemanderProfil(prefs)` (a server-side helper, or the shared logic moved to `shared/` if it is client-only).
  - Each source is read separately: one failure removes its own lines only.

- [ ] **Step 1: Failing tests:**
  - exact title and duration for each kind;
  - an unknown tool is ignored;
  - `cloture: []` → no line;
  - `reconciliation` of length 3 → « Décider de ce qui attend une suite (3) »;
  - questions come before actions;
  - `cle` values are unique and stable (`proposition-<id>`, `profil`, `cloture`, `reconciliation`, `allegement-<id>`).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** PASS, tsc 0.
- [ ] **Step 5:** Commit `feat(accueil): les questions de Naya deviennent des lignes de la journée`.

### Task 4: The number cards

**Files:** Create `server/services/accueil/cartes.ts` + `cartes.test.ts`, `cartes-deps.ts`.

**Interfaces:**
- `shared/accueil.ts` gets:
  - `type Carte = { cle: CleCarte; famille: "reseaux" | "fonctionnement" | "prospection"; libelle: string; valeur: string; evolution: string | null; teinte: "rose" | "sauge" | "sable" }`;
  - `type EntreeCatalogue = { cle: CleCarte; famille; libelle }`.
- `interface SourcesCartes`. Every source returns `null` when it has no data:
  - `releve(projectId): Promise<Releve | null>` (`releveDuProjet`);
  - `abonnes(userId, reseau): Promise<{ actuel: number; ilYa7j: number | null } | null>` (`indicateurs_releves` key `audience_abonnes_*` of the matching Naya account);
  - `tachesSemaine(lundi): Promise<{ faites; prevues; faitesAvant: number | null; prevuesAvant: number | null }>`;
  - `reprisesSemaine(lundi): Promise<number>`;
  - `budget(lundi): Promise<{ sources: number; plafond: number } | null>` (`null` outside the budget flag or with no budget);
  - `prospects(debutMois): Promise<{ interesses: number; interessesAvant: number | null } | null>` (`STADES_ENGAGES`);
  - `tauxReponse30j(): Promise<{ taux: number; envoyes: number } | null>`;
  - `relancesEnAttente(): Promise<number | null>`;
  - `rendezVous(): Promise<number | null>` (indicator `prospection_rdv_4s`).
- `calculerCarte(cle: CleCarte, s: Resolu): Carte | null` (PURE, on already-read sources). `Resolu` holds the values read, for the favourite network only.
- `cartesAccueil(userId, choix: ChoixAccueil | null, maintenant, deps): Promise<{ cartes: Carte[]; catalogue: EntreeCatalogue[]; favoris: { projectId: number; nom: string; reseaux: string[] }[]; choix: ChoixAccueil }>`:
  - returns the 3 chosen cards that exist (in the chosen order), plus the catalogue of keys whose value is not `null`;
  - lists `favoris` from `lireConnexionMetricool().marques` that are linked to a project;
  - the default favourite is the first linked brand and its first measured network.
- Exact values and evolutions:
  - `taches_semaine`: valeur « 14 / 19 », évolution « 74 % · semaine dernière 61 % » (evolution null without a previous week);
  - `abonnes_gagnes`: valeur « +38 », évolution « 2 431 abonnés » ;
  - `reseau_interactions`: valeur average rounded, libellé « Interactions par post · Instagram », évolution « sur 28 jours » ;
  - `prospects_interesses`: « 3 », évolution « +1 vs mois dernier » or null;
  - `budget_contenu`: « 2 / 3 » ;
  - `taux_reponse`: « 18 % », évolution « sur 34 envois » ;
  - numbers formatted in `fr-FR`.
- Colours: `reseaux` → rose, `fonctionnement` → sauge, `prospection` → sable.

- [ ] **Step 1: Failing tests:**
  - each key with its exact values;
  - `releve` null → `reseau_*` absent from the catalogue and `cartes`;
  - `abonnes` with `ilYa7j` null → card null (no evolution invented);
  - `budget` null → absent;
  - `choix` null → the defaults, and when `abonnes_gagnes` is absent it is replaced by `reseau_interactions`, then by the first available key;
  - a source that throws → that card is absent, the others stay.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement. The real deps reuse the queries named above (`indicateurs-deps.ts`, `releve.ts`, `budget/*`, `reprises_taches`).
- [ ] **Step 4:** PASS, tsc 0.
- [ ] **Step 5:** Commit `feat(accueil): cartes de chiffres choisies, jamais inventées`.

### Task 5: The `/api/accueil` route

**Files:**
- Create: `server/routes-accueil.ts` + `routes-accueil.test.ts`, registered in `server/routes.ts` next to `registerReglesRoutes`.
- Modify: `/api/tasks/range` so the `urgent` field is returned (it is a column, so check the select).

**Interfaces:**
- `GET /api/accueil`:
  - flag off → `{ actif: false }` without any read;
  - otherwise `{ actif: true, cartes, catalogue, favoris, choix, lignes: LigneNaya[], publications: { id; titre; heure: "HH:MM"; reseau }[], repris: number }`:
    - `publications` = today's posts (Paris) that are validated with `autoPost` and not published (the greyed-out lines);
    - `repris` = count of `getReprisesNonVues(userId, now - 36 h)`.
  - Before answering, `void passerUrgences(...)` (fire-and-forget, errors logged) so a failure during the day turns into a task on the next load.
- The card choice is written through the existing `PATCH /api/preferences { accueil }` (Task 1).

- [ ] **Step 1: Failing tests** (pattern from `routes-regles.test.ts`, everything mocked):
  - flag off → `{actif:false}` and no source is called;
  - flag on → the 7 keys;
  - `publications` keeps only the validated, unpublished automatic posts;
  - GET answers even when `passerUrgences` never resolves;
  - the error of one block (cards) → 200 with `cartes: []`, the rest present.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** PASS, routes suite green, tsc 0.
- [ ] **Step 5:** Commit `feat(accueil): route de l'accueil`.

### Task 6: Theme v2 and the labelled sidebar

**Files:**
- Create: `client/src/lib/accueil.ts` (`useAccueil()` → React Query on `/api/accueil`, key `["/api/accueil"]`; `useAccueilV2Actif(): boolean`).
- Create: `client/src/components/navigation/BarreLaterale.tsx`.
- Modify:
  - `client/src/components/sidebar.tsx`: v2 → `BarreLaterale` on md and up, `PiluleNavigation` below md with the v2 colours;
  - `client/src/index.css`: `html.theme-v2 { … }` tokens;
  - `tailwind.config.ts` (colours `v2.rose|sauge|sable|vert`);
  - the class is set by an effect in `App.tsx` when `useAccueilV2Actif()`.

**Interfaces:**
- CSS:
  - `html.theme-v2` defines `--v2-rose: #F6D5DD; --v2-sauge: #DFE6C9; --v2-sable: #ECE3CF; --v2-vert: #24382C`;
  - `--primary` is redefined to the dark green and `--primary-foreground` stays cream;
  - `--sidebar-*` aligned.
  - The `.text-white` trap is never reintroduced.
  - `appliquerSaison` inline styles (`--fond`, `--touche-*`) are not overridden: the v2 home page no longer uses `HeroSaison`.
- `BarreLaterale`:
  - full height, `bg-[var(--v2-vert)]`, width 200 px;
  - the `ESPACES` items plus « Bilan » (`/bilan`, right after Today), with icon and label;
  - active item on a pink background with green text;
  - Search and avatar at the bottom;
  - `aria-current` on the active item.

- [ ] **Step 1: Failing test:** `client/src/lib/accueil.test.ts`. A pure `entreesBarre(espaces, v2: boolean)` returns the items with « Bilan » inserted in 2nd position only when `v2` is true.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement. i18n `navigation.bilan` « Bilan » / « Review ».
- [ ] **Step 4:** PASS, tsc 0.
- [ ] **Step 5:** Commit `feat(accueil): nouveau look et barre latérale avec libellés`.

### Task 7: The v2 home page

**Files:**
- Create in `client/src/pages/aujourdhui/v2/`:
  - `AccueilV2.tsx`;
  - `journee.ts` + `journee.test.ts` (pure);
  - `CartesChiffres.tsx`;
  - `JourneeV2.tsx`;
  - `PanneauLigne.tsx`.
- Modify: `client/src/pages/aujourdhui/index.tsx`, which renders `AccueilV2` when `useAccueil().data?.actif`. The current tree is unchanged otherwise.

**Interfaces:**
- `type ElementJournee = { cle: string; genre: "tache" | "agenda" | "ligne" | "publication"; heure: string | null; titre: string; raison: string; duree: number | null; urgent: boolean; cle_tache?: boolean; tache?: TacheJour; ligne?: LigneNaya; action: "repondre" | "valider" | "relancer" | "naya" | null }`.
- `journeeV2(taches: TacheJour[], lignes: LigneNaya[], publications, tachesCles: number[]): ElementJournee[]`. PURE.
  - Order:
    - urgent tasks (by time);
    - Naya lines;
    - then everything else by time, with untimed items at the end.
  - Each task id appears once.
  - `cle_tache` marks the key tasks.
  - `action`:
    - `source "reponse_prospect"` → `repondre`;
    - `source "accueil_urgence"` → `valider`;
    - `source "relance_prospect"` or `type "outreach"` with `leadId` → `relancer`;
    - a line → `naya`.
  - `raison` = `pourquoi` if present; otherwise the project name · duration; for a calendar event, « Google Agenda ».
- `resumeJournee(elements, date: string): string`. Example: « Mardi 8 décembre : 6 tâches, 3 h 25. Deux choses urgentes sont placées en premier. »
  - It counts tasks and lines that are not done, and sums their durations.
  - Calendar events and publications are excluded.
  - Sentence variants: 0 urgent → no second sentence; 1 → « Une chose urgente est placée en premier. ».
- `AccueilV2`:
  - « Bonjour Jeanne » (Lora) + `resumeJournee`;
  - `CartesChiffres` (3 cards; a click opens the catalogue in a `Sheet` with the 3 families, the favourite brand/network, and `PATCH /api/preferences {accueil}` on save);
  - `JourneeV2`;
  - the `QuickCapture` pill;
  - a line « Naya a repris N tâches · voir » that unfolds `CarteReprise`;
  - the overdue tasks keep the calm line from `FilDuJour`.
- `JourneeV2` row:
  - checkbox (tasks), time, title, grey reason, button;
  - urgent → pink background and an « Urgent » label;
  - publication → `opacity-60`, label « auto », no checkbox.
- `PanneauLigne` opens the existing card for each `action.kind`:
  - `PropositionEtapes` / the bascule card / `CarteRetenir` / the reprise card for a proposal;
  - `QuestionProfilJournee` for the profile;
  - the closing-list and reconciliation blocks of `SignauxMatin` for the actions.
  - It closes itself and invalidates `["/api/accueil"]` once answered.
- Buttons:
  - `repondre` / `valider` use the existing `ouvrir` (useActionsTaches);
  - `relancer` opens `/outreach?lead=<leadId>`;
  - `naya` opens `PanneauLigne`.
- i18n `accueilV2.*` (fr/en). Exact copy as above.

- [ ] **Step 1: Failing tests** (`journee.test.ts`):
  - order: urgent → lines → by time → untimed;
  - a key task appears once with `cle_tache`;
  - a calendar event gets the reason « Google Agenda » and no button;
  - `action` for each `source`;
  - `resumeJournee` with 4 tasks (30+60+60+45 min), 2 lines (2+5 min), 1 calendar event and 1 publication → « Mardi 8 décembre : 6 tâches, 3 h 22. Deux choses urgentes sont placées en premier. » (with 2 urgent among the tasks);
  - 1 urgent → « Une chose urgente… »;
  - 0 → a single sentence.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement the pure functions, then the components.
- [ ] **Step 4:** Full suite `npx vitest run` green, tsc 0.
- [ ] **Step 5:** Commit `feat(accueil): l'accueil « ta journée seule »`.

### Task 8: The Bilan page

**Files:**
- Create: `client/src/pages/bilan.tsx`. It contains the morning signals with no action (`SignauxMatin` without the closing list and reconciliation, the chantiers à l'arrêt, objectifs oubliés, pannes, indicateurs) and the `Capsules`.
- Modify: `client/src/App.tsx` (route `/bilan`).
- Modify: `SignauxMatin.tsx`, adding an optional prop `sans?: ("cloture" | "reconciliation")[]`.

- [ ] **Step 1:** Test of the pure part, if one is extracted. Otherwise, a ruling in the ledger: the page reuses existing components with no new logic, and the check is visual.
- [ ] **Step 2:** Implement; tsc 0; full suite green.
- [ ] **Step 3:** Commit `feat(accueil): page Bilan pour ce qui quitte l'accueil`.

### Task 9: Visual check and trial

- [ ] Mock server under `.superpowers/maquette-accueil/` (reuse the pattern of `maquette-regles`: the real Vite client, fixed responses for `/api/accueil`, `/api/tasks/range`, `/api/preferences`, `/api/reprises`, `/api/fil/*`, `/api/meilleures-heures`). Captures:
  - 1440 and 1024 directly;
  - 390 inside an `<iframe>` of 390 px, because headless Chrome crops at about 500 px.
- [ ] Check:
  - no overflow;
  - contrast on the dark green (white text);
  - urgent lines in pink;
  - the catalogue panel;
  - the line panel.
- [ ] Neon copy `essai-accueil` from prod, migrated. `passerUrgences` and `cartesAccueil` on Jeanne (script refused outside the copy). Write to the ledger:
  - the tasks created;
  - a second pass that creates 0;
  - the cards and catalogue actually available.
- [ ] Ask Jeanne before deleting the copy.
