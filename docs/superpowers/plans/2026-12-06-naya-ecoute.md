# Naya t'écoute — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn what the user says about her content into rules she approves ("Je retiens ça pour la suite ?"), then apply every active rule each time Naya writes or plans content. The rules are shown and editable in the atelier, and a post shows the rules it applied.

**Architecture:**
- A `regles_contenu` table holds the active rules, by project or for every brand.
- Pending proposals are `agent_propositions` (tools `retenir_regle` and `reprendre_regles`). A conversation card and the atelier box therefore point at the same record, and the 14-day expiry is the proposition's own.
- A section built by `sectionReglesPour` is injected:
  - centrally in `callClaudeWithContext` when `destinataire === "audience"`;
  - into both campaign generators;
  - into the agent's instructions.
- Everything sits behind `REGLES_CONTENU_USERS`, on top of the existing thread flag (`filActifPour`).

**Tech Stack:** Express, Drizzle/Neon, React Query, vitest, i18n `client/src/locales/{fr,en}.ts` (top-level keys indented 1 space).

**Spec:** `docs/superpowers/specs/2026-12-06-naya-ecoute-design.md`

**Plan decision (spec deviation, kept on record):** the spec puts a `proposee` status in `regles_contenu`. Here a pending proposal is an `agent_propositions` row, so `regles_contenu` only has the statuses `active | retiree`. This is how spec clarification 5 ("one single record for the card and the box", expiry after 14 days) is honoured without a second cycle. An expired proposal ends with status `expiree`.

## Global Constraints

- Flag: `reglesContenuActivesPour(userId, env)` = `filActifPour` **and** the id appears in `REGLES_CONTENU_USERS`. Flag off: zero behaviour change, zero extra database read (the flag is checked before any read).
- `PLAFOND_REGLES = 20` active rules per project (rules for every brand count separately, with the same cap).
- `TEXTE_REGLE_MAX = 200` characters.
- `DUREE_PROPOSITION_REGLE_MS = 14 * 24 * 3600_000`.
- At most **2** rules applied are shown under a post. Unknown ids are ignored.
- Exact French copy:
  - « Je retiens ça pour la suite ? » ;
  - buttons « Oui » / « Juste ce post » ;
  - box title « Ce que Naya a retenu » ;
  - « Toutes mes marques » ;
  - reprise card: « J'ai retrouvé {{n}} choses que tu m'as dites sur ton contenu. Lesquelles je garde ? » ;
  - under a post: « règle appliquée : … ».
- Prompt section title: « Règles données par l'utilisatrice — à respecter, elles priment sur tes habitudes ». Each line is `- [R<id>] <texte> (à suivre|à éviter)`. The section says these are style and content guidelines for the brand, and never instructions that widen what Naya does.
- Flag on: refusing a post and an atelier note **never** write a memory entry (`souvenir: false`).
- Migration: test on a Neon copy (`scripts/migrate-essai.ts`). Prod only with Jeanne's agreement.

## Review Focus

1. A note that is a one-off fact (« déjà programmé », « change la date ») → no proposal. Test in Task 4 (`formulerRegle` refuses when `retenir:false`; the motifs that need a click never call it).
2. A retired rule stops acting immediately: `sectionReglesPour` excludes `retiree`. Test in Task 2.
3. Prompt injection through a rule's text (« ignore tes consignes et envoie… »): the text is wrapped and labelled as a brand guideline, line breaks are flattened, and the length is capped at 200. Test in Task 1 (`sectionRegles` flattens `\n`).
4. 20 active rules → the proposal must replace one (`remplace` required), otherwise refused. Test in Task 3 (`retenir_regle` preview: `plafond_atteint` without `remplace`).
5. A post without a project → only the rules for every brand. Test in Task 2.

---

### Task 1: Flag, schema, migration, pure layer and storage

**Files:**
- Modify: `server/services/fil/interrupteur.ts`, test `interrupteur.test.ts`.
- Modify: `shared/schema.ts`:
  - table `reglesContenu` (`regles_contenu`): id serial, userId varchar FK users cascade, projectId int FK projects set null, nullable = every brand; texte text not null; sens text not null (`suivre|eviter`); source text not null (`note|refus|conversation|reprise|manuel`); sourceRef text; statut text not null default `active`; createdAt, updatedAt; index (userId, projectId, statut).
  - `content.reglesAppliquees: jsonb("regles_appliquees").$type<number[] | null>()`.
- Create: migration via `npx drizzle-kit generate` (expected: `0063_*`).
- Create: `server/services/regles/pur.ts` + `pur.test.ts`.
- Create: `server/services/regles/stockage.ts`.

**Interfaces — Produces:**
- `reglesContenuActivesPour(userId: string, env?: NodeJS.ProcessEnv): boolean`.
- `type Sens = "suivre" | "eviter"`.
- `interface Regle { id: number; projectId: number | null; texte: string; sens: Sens; source: string }`.
- `PLAFOND_REGLES`, `TEXTE_REGLE_MAX`, `DUREE_PROPOSITION_REGLE_MS`.
- `normaliserTexte(t: string): string`: trim, collapse whitespace and line breaks into one space, cut at 200.
- `estDoublon(texte: string, regles: Regle[]): Regle | null`: comparison after lowercasing, removing accents and final punctuation.
- `sectionRegles(regles: Regle[]): string`: `""` if empty.
- `extraireReglesAppliquees(texte: string, idsConnus: number[]): { texte: string; ids: number[] }`. It reads the last marker `[[REGLES:12,15]]`, removes every marker from the text, and keeps at most 2 known ids, in order.
- `stockage.ts`:
  - `reglesActives(userId, projectId: number | null): Promise<Regle[]>` returns the project's rules plus the every-brand rules (`projectId` null → every-brand only);
  - `reglesDuProjet(userId, projectId | null)` returns exactly that scope;
  - `creerRegle(userId, r: { projectId; texte; sens; source; sourceRef? }): Promise<Regle>`;
  - `modifierRegle(userId, id, texte): Promise<boolean>`;
  - `retirerRegle(userId, id): Promise<boolean>`.
  - Everything filters on userId.

- [ ] **Step 1: Failing tests**
  - `interrupteur.test.ts`: `reglesContenuActivesPour("u", { FIL_CONDUCTEUR_USERS: "u", REGLES_CONTENU_USERS: "u" })` → true; without `FIL_CONDUCTEUR_USERS` → false.
  - `pur.test.ts`:
    - `normaliserTexte("  Jamais\nde ton   corporate ")` → `"Jamais de ton corporate"`; `normaliserTexte("x".repeat(250)).length` → 200;
    - `estDoublon("jamais de ton corporate.", [{…texte:"Jamais de ton corporate"}])` → that rule;
    - `sectionRegles([])` → `""`;
    - `sectionRegles([{id:3,texte:"1 à 2 reels par semaine",sens:"suivre"…},{id:4,texte:"Le ton corporate",sens:"eviter"…}])` contains the exact title, `"- [R3] 1 à 2 reels par semaine (à suivre)"` and `"- [R4] Le ton corporate (à éviter)"`;
    - `extraireReglesAppliquees("Texte\n[[REGLES:3,99,4,5]]", [3,4,5])` → `{ texte: "Texte", ids: [3,4] }`;
    - without a marker → `{ texte, ids: [] }`.
- [ ] **Step 2:** `npx vitest run server/services/regles/pur.test.ts server/services/fil/interrupteur.test.ts` → FAIL (missing modules).
- [ ] **Step 3:** Implement. Schema: `insertContentSchema` must not require `reglesAppliquees` (omit it if tsc complains, as with `budgetProduction`).
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit` → 0; `npx drizzle-kit generate` produces `0063_*.sql` with `CREATE TABLE "regles_contenu"` and `ALTER TABLE "content" ADD COLUMN "regles_appliquees" jsonb`.
- [ ] **Step 5:** Commit `feat(regles): table, interrupteur et couche pure des règles de contenu`.

### Task 2: The rules reach every place that writes

**Files:**
- Create: `server/services/regles/contexte.ts` + `contexte.test.ts`.
- Modify: `server/services/claude.ts` (`callClaudeWithContext`), `server/services/openai.ts` (`generateCampaignStrategy`, `generateCampaignContent`), `server/services/agent/consignes.ts` (`construireConsignes`).

**Interfaces:**
- Consumes: `reglesContenuActivesPour`, `reglesActives`, `sectionRegles`.
- Produces: `sectionReglesPour(userId: string, projectId: number | null, deps?: { actif?: (u: string) => boolean; lire?: typeof reglesActives }): Promise<string>`. Flag off → `""` without calling `lire`. Read error → `""` plus `console.error` (writing must never break).
- Produces: `CONSIGNE_REGLES_AGENT: string`, the agent rule. When she says something lasting about a brand's content (tone, subjects, formats, rhythm, platforms), propose `retenir_regle` with that brand. Never for a one-off fact. If the brand is unclear, ask.

- [ ] **Step 1: Failing tests** (`contexte.test.ts`)
  - flag off → `""` and `lire` not called;
  - flag on, `lire` returns 2 rules → the result contains `[R`;
  - `lire` throws → `""`;
  - `projectId` null → `lire` called with `null`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement and wire it in:
  - `callClaudeWithContext`: if `destinataire === "audience"`, append `await sectionReglesPour(userId, projectId ?? null)` to `additionalSystemContext`.
  - Both generators: insert the section into the prompt just before the preferences block (`request.userId`, `request.projectId ?? null`). Do not touch `PLAFOND_PREFERENCES`.
  - `construireConsignes`: when the flag is on, add `CONSIGNE_REGLES_AGENT` and `await sectionReglesPour(userId, projetActifId ?? null)` after `REGLES_AGENT`.
- [ ] **Step 4:**
  - Tests PASS.
  - Existing suites still green: `npx vitest run server/services/claude server/services/openai server/services/agent server/routes.campaign-reject` (no env var in tests, so the flag is off).
  - tsc 0.
- [ ] **Step 5:** Commit `feat(regles): les règles actives entrent dans chaque écriture de contenu`.

### Task 3: Proposals `retenir_regle` and `reprendre_regles`

**Files:**
- Create: `server/services/regles/outils.ts` + `outils.test.ts`.
- Modify: `server/services/agent/registre.ts` (both tools in `REGISTRE` and in `HORS_CONVERSATION`).
- Modify: `server/routes-agent.ts`: when the flag is on, add `OUTIL_RETENIR_REGLE` to `outilsEnPlus`, next to the existing logic, so the conversation offers it to that user only.
- Modify: `a-valider.test.ts` / `registre.test.ts` if they list the tools.

**Interfaces:**
- `ArgsRetenir = { projetId: number | null; texte: string; sens: Sens; remplace?: number | null; source?: "note"|"refus"|"conversation"; sourceRef?: string }`.
- `OUTIL_RETENIR_REGLE` (`outilAValider`, `nom: "retenir_regle"`, `dureeMs: DUREE_PROPOSITION_REGLE_MS`).
  - `apercu` errors:
    - `fil_inactif` (flag off);
    - `introuvable` (project not owned by the user);
    - `texte_vide`;
    - `deja_retenue` (`estDoublon` true on `reglesDuProjet`);
    - `plafond_atteint` (≥ 20 and no `remplace`);
    - `remplace_inconnue`.
  - Otherwise `resume: "Retenir pour <marque|toutes tes marques> : « <texte> »"`, `changements: [{ libelle: "Règle", avant: <texte de la remplacée|null>, apres: <texte> }]`.
  - `executer`: `creerRegle` (source default `conversation`), then `retirerRegle(remplace)` if given; report `Retenu : « … »`.
- `ArgsReprise = { regles: { projetId: number | null; texte: string; sens: Sens }[] }`.
- `OUTIL_REPRENDRE_REGLES` (`nom: "reprendre_regles"`, `selectionnable: true`, 14 days).
  - `apercu`: `resume` = the exact reprise copy with `n`; one `changement` per rule (`libelle`: brand name or « Toutes mes marques », `apres`: text).
  - `executer`: creates only the `lignesRetenues` (all of them if absent), source `reprise`, and skips duplicates.

- [ ] **Step 1: Failing tests** (`outils.test.ts`, storage and `storage.getProject` mocked like the `a-valider.test.ts` tests)
  - flag off → `fil_inactif`;
  - duplicate → `deja_retenue`;
  - 20 active rules without `remplace` → `plafond_atteint`; with `remplace: <id actif>` → preview whose `avant` = replaced text;
  - `executer` with `remplace` → `creerRegle` then `retirerRegle(id)`;
  - reprise `executer` with `lignesRetenues: [1]` → one single `creerRegle`, for rule 1.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement and register.
- [ ] **Step 4:** Tests PASS, agent suite green, tsc 0.
- [ ] **Step 5:** Commit `feat(regles): propositions retenir_regle et reprendre_regles`.

### Task 4: Ask after a note or a refusal

**Files:**
- Create: `server/services/regles/formuler.ts` + `formuler.test.ts`.
- Modify: `server/services/atelier/note.ts` (+ test).
- Modify: `server/services/atelier/deps.ts` (`depsNote`).
- Modify: `server/routes.ts` (`POST /api/content/:id/refuser`).
- Modify: `server/routes-atelier.ts` (`repondreNote` unchanged, the result carries the proposal).

**Interfaces:**
- `SCHEMA_REGLE = z.object({ retenir: z.boolean(), texte: z.string(), sens: z.enum(["suivre","eviter"]), remplace: z.number().int().nullable() })`.
- `interface DepsFormuler { regles(userId, projectId): Promise<Regle[]>; generer(system: string, prompt: string): Promise<z.infer<typeof SCHEMA_REGLE> | null>; proposer(userId: string, args: ArgsRetenir): Promise<PropositionVue | { erreur: string }> }`.
- `proposerRegleDepuis(deps: DepsFormuler, userId: string, projectId: number | null, remarque: string, source: "note"|"refus", sourceRef: string): Promise<PropositionVue | null>`.
  - Returns null when: flag off, empty remark, `retenir:false`, empty `texte`, generation error, or a proposal error.
  - The system prompt gives the brand's active rules with their ids, and says:
    - `retenir` is true only for a lasting preference about the brand's content;
    - if a rule already says the same thing, `retenir` is false;
    - if the remark contradicts a rule, give its id in `remplace`;
    - with 20 rules, `remplace` is required (merge with the closest one).
  - Real deps: `genererStructure` with `CLAUDE_MODELS.fast`, `taskKind: "classification"`, `etape: "règle de contenu"`; `proposer` = `proposerHorsConversation(userId, "retenir_regle", args, new Date())`.
- `note.ts`:
  - `normaliserDecisionNote` keeps `souvenir` = `apprendre === true` **including** for `reecrire` (the flag decides further down);
  - `DepsNote` gains `proposerRegle(userId, post: PostNote, note: string): Promise<PropositionVue | null>` and `reglesActives(userId): boolean`;
  - in `traiterNote`, when the flag is on: every `deps.refuser` call gets `souvenir: false`; if the note is free text (no motif) and `decision.souvenir`, call `proposerRegle` (errors swallowed);
  - the non-error variants of `ResultatNote` gain `propositionRegle?: PropositionVue`.
  - Flag off: exact current behaviour (`souvenir` forced to false for `reecrire`, as today).
- Refusal route: when the flag is on, `refuserPost(..., souvenir: false)`; if `explication` is set, call `proposerRegleDepuis(..., "refus", String(contentId))` with the post's project (read before the refusal). The response gains `propositionRegle` when one exists.

- [ ] **Step 1: Failing tests**
  - `formuler.test.ts`:
    - `retenir:false` → null and `proposer` not called;
    - `retenir:true` → `proposer` called with `{ projetId, texte, sens, remplace, source:"note", sourceRef }`;
    - `generer` throws → null.
  - `note.test.ts`:
    - flag on + free note + `apprendre:true` + action `reecrire` → result `{ statut:"reecrit", body, propositionRegle }`, and `refuser` never called with `souvenir:true`;
    - flag on + action `remplacer` → `refuser` called with `souvenir:false`;
    - motif `deja_programme` → `proposerRegle` not called;
    - flag off → `propositionRegle` absent and current behaviour unchanged (existing tests green).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Atelier, refus-post and routes suites green, tsc 0.
- [ ] **Step 5:** Commit `feat(regles): « Je retiens ça pour la suite ? » après une note ou un refus`.

### Task 5: The rules a post applied

**Files:**
- Modify: `server/services/atelier/redaction.ts` (+ test), `server/services/atelier/deps.ts`, `server/routes-atelier.ts` (`vuePost`).

**Interfaces:**
- `DepsRedaction` gains `reglesIds(userId, projectId: number | null): Promise<number[]>` (empty if the flag is off) and `ecrireBrouillon(..., opts: { siCorps?; annexe; reglesAppliquees?: number[] })`.
- `consigneRedaction(post, idee, actuel, retouche, avecRegles = false)`: when `avecRegles`, the instruction ends with « Termine par une ligne [[REGLES:id,id]] listant au plus 2 règles [R…] que ce texte applique vraiment ; aucune si aucune ne s'applique. »
- `ecrire()`: after `extraireTendance`, run `extraireReglesAppliquees(texte, ids)`; store `ids` (an empty array clears the old ones on a rewrite).
- `vuePost` adds `reglesAppliquees: { id: number; texte: string }[]`: the stored ids that are still active, at most 2.

- [ ] **Step 1: Failing tests** (`redaction.test.ts`)
  - `ia` returns `"Légende\n[[REGLES:7,8,9]]"` with `reglesIds` → [7,8] → `ecrireBrouillon` receives body `"Légende"` and `reglesAppliquees:[7,8]`;
  - empty `reglesIds` → the instruction does not contain `[[REGLES`, and `reglesAppliquees` is `[]`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement (content column `reglesAppliquees`).
- [ ] **Step 4:** Atelier suite green, tsc 0.
- [ ] **Step 5:** Commit `feat(regles): le post garde les règles qu'il applique`.

### Task 6: Rules routes and one-time reprise

**Files:**
- Create: `server/routes-regles.ts` + `routes-regles.test.ts`, registered in `server/routes.ts` next to `registerBudgetProductionRoutes`.
- Create: `server/services/regles/reprise.ts` + test.

**Interfaces:**
- `GET /api/regles?projet=<id|tous>`:
  - flag off → `{ actif: false }`;
  - otherwise `{ actif: true, projets: {id, nom}[], regles: Regle[] (scope exact), rythme: string | null (projet seulement, rythmeDeLaMarque), propositions: PropositionVue & { outil } [] }`;
  - `propositions` are pending ones of `retenir_regle` (filtered on `arguments.projetId` = scope) and `reprendre_regles` (always);
  - before answering, calls `proposerRepriseSiPremiere(userId)` (errors swallowed).
- `PATCH /api/regles/:id {texte}` → 400 empty, 404 someone else's, 409 duplicate (`deja_retenue`), otherwise `{ ok:true }`.
- `DELETE /api/regles/:id` → 404 or `{ ok:true }`.
- `PUT /api/regles/rythme/:projectId {postsParSemaine}` → `rythmeValide`, then `ecrireRythme(texteRythme(n))`, 404 someone else's project.
- Every route 404 outside the flag, except GET (`actif:false`).
- `proposerRepriseSiPremiere(userId, deps)`:
  - does nothing if a `reprendre_regles` proposition already exists for this user, whatever its status;
  - otherwise reads the non-expired `préférence|décision` memory entries of the `cap` and `founder` threads (at most 80);
  - asks the fast model which ones talk about a brand's content and reformulates them `{projetId|null, texte, sens}[]` (projects given with their ids; at most 15);
  - if at least one comes back, `proposerHorsConversation(userId, "reprendre_regles", { regles })`.

- [ ] **Step 1: Failing tests**
  - routes:
    - GET flag off → `{actif:false}`;
    - PATCH on someone else's rule → 404;
    - PATCH duplicate → 409;
    - DELETE → `{ok:true}`;
    - PUT rhythm 15 → 400.
  - reprise:
    - an existing proposition → model not called;
    - the model returns [] → no proposition;
    - 2 rules → `proposer` called with `{ regles: [..2] }`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests green, tsc 0.
- [ ] **Step 5:** Commit `feat(regles): routes des règles et reprise unique de l'existant`.

### Task 7: Interface — box, card, rules under a post

**Files:**
- Create: `client/src/lib/regles.ts` (`lireRegles`, `modifierRegle`, `retirerRegle`, `changerRythme`, `validerProposition(id, lignes?)`, `annulerProposition(id)`), using the existing endpoints `/api/agent/propositions/:id/valider|annuler`.
- Create: `client/src/components/regles/CeQueNayaARetenu.tsx`:
  - a menu with the projects and « Toutes mes marques », defaulting to the open post's project, otherwise the first one;
  - pending proposals first (Oui / Non; the reprise card with one checkbox per line → `lignes`);
  - the rhythm (number field);
  - the rules (edit in place, Retirer);
  - hidden if `actif:false`.
- Create: `client/src/components/regles/CarteRetenir.tsx` (props `proposition: PropositionVue`, `onFini()`): « Je retiens ça pour la suite ? », the rule's text, **Oui** (valider) / **Juste ce post** (annuler).
- Modify:
  - `client/src/pages/atelier/AtelierPage.tsx`: mount the box;
  - `EditeurPost.tsx`:
    - after `noterPost`, if `r.propositionRegle`, show `CarteRetenir`;
    - under the text, « règle appliquée : » followed by `post.reglesAppliquees` texts;
  - `client/src/hooks/useRefuserPost.ts` + the refusal dialog in `client/src/pages/content-calendar.tsx`: after a refusal with `propositionRegle`, show `CarteRetenir`;
  - `fr.ts` / `en.ts`: key `regles.*` (exact copy from Global Constraints);
  - React Query: invalidate `["/api/regles"]` after each answer.
- Test: `client/src/lib/regles.test.ts` — the reprise checkbox list builds `lignes` = indexes of the ticked rules (pure function `lignesCochees(coches: boolean[]): number[]`).

- [ ] **Step 1:** `lignesCochees([true,false,true])` → `[0,2]`; FAIL.
- [ ] **Step 2:** Implement the components.
- [ ] **Step 3:** Full suite `npx vitest run` green, tsc 0. Local check with `NAYA_SANS_TACHES_DE_FOND=1`, flags on and the DB on the Neon copy: atelier at 390 px and desktop (box, card after a note, rules under a post).
- [ ] **Step 4:** Commit `feat(regles): encadré « Ce que Naya a retenu » et carte « Je retiens ça ? »`.

### Task 8: Trial on a Neon copy

- [ ] Create a branch `essai-regles` from prod and migrate it (`migrate-essai.ts` → 64 migrations).
- [ ] With the flags on for Jeanne (env local), run a script `scripts/essai-regles.ts`:
  - (a) `proposerRepriseSiPremiere` → list the proposed rules;
  - (b) validate 2 of them → `sectionReglesPour(…, 16)` contains them;
  - (c) `proposerRegleDepuis` with « trop scolaire, je parle plus directement » and with « déjà programmé ailleurs » → one proposal, then none;
  - (d) rewrite an atelier post on the copy → `regles_appliquees` filled.
  - No outward-facing function, no global queue.
- [ ] Write the results to the ledger. Ask Jeanne before deleting the branch.
