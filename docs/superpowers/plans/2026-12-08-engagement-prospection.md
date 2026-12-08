# Engagement → prospection (chantier C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every day, Naya reads who liked, commented or followed on Jeanne's LinkedIn, the Agence LinkedIn page and the Agence Instagram (comments only). It keeps the people who match an active prospection campaign, prepares their messages, and once a week shows them in a workshop-style review. Only the people Jeanne ticks there leave for the campaign.

**Architecture:** A new `server/services/engagement/` module, built like `relais/` (chantier B).
- **Pure logic** (keys, exclusions, cap, review date, expiry) is separate from **deps** (db, Unipile, Metricool, AI).
- **One daily job**, `engagementDuJour`, runs from the auto-planner.
- **Data:**
  - one row per person seen goes in the new table `engagement_personnes`;
  - known posts and their form go in `engagement_posts`;
  - the follower snapshot goes in `engagement_abonnes`.
- **Retained people:**
  - each becomes an ordinary unvalidated `leads` row in the chosen campaign;
  - it is enriched by the existing `enrichProspects`, which runs the audit, qualification, brief and first touches;
  - the review page validates it with `validatedAt`, so it leaves with the campaign's next wave.

**Tech Stack:** Express, Drizzle/Neon, vitest (node env: JSX untestable, logic in .ts files), React Query, Tailwind, i18next fr/en, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-08-engagement-prospection-design.md`

## Global Constraints

- **Feature flag:** `ENGAGEMENT_USERS` (comma-separated user ids). Empty or absent means nothing runs and the routes return 404.
- **Migrations are additive only.** The next one is number 0071, generated with `npx drizzle-kit generate`.
- **i18n:** all UI text lives in fr and en, under the `engagement.*` keys.
- **Never test an outward-facing function through the prod global queue.**
  - Unipile reads made during development use Jeanne's account read-only, through Task 1's script only.
  - Nothing in this plan sends a message. Sending stays the existing wave mechanism.
- **No message is ever sent without Jeanne's validation.** `validatedAt` is set only by the review route.
- **A message never mentions the gesture** ("vous avez aimé…"). It mentions our post only when the post's form is `regard` or `coulisses`.
- **The Unipile read budget** is `LECTURES_MAX_JOUR = 60` requests per user per day, with `PAUSE_LECTURE_MS = 1500` between requests. A restriction signal (`isLinkedInRestrictionSignal`) stops the run and calls `persisterRestrictionLinkedIn`.
- **The window and caps:**
  - Posts published in the last `FENETRE_JOURS = 14` days.
  - At most `AUDITS_MAX_SEMAINE = 20` full enrichments per ISO week.
  - `EXPIRATION_JOURS = 21` in the waiting list.
- **The first run** snapshots the followers and the reactions already present, and proposes no one (`premierPassage`).
- **Nothing is hardcoded to the Agence JMD.**
  - The pairs come from `projectLinks`: the personal project and the business project it is linked to.
  - The campaigns are the active `prospectionCampaigns` of the business project.

## Review Focus

1. **The same person reacts on two accounts, or twice on one account.** There must be only one row and one lead. This is tested in Task 4 (`cleDePersonne`) and Task 8 (`deux réactions de la même personne : une seule fiche`).
2. **A LinkedIn reaction by a company (`author.type === "COMPANY"`) or by Jeanne herself.** Neither is ever proposed. Tested in Task 4 (`exclusions`).
3. **Unipile restriction or 429 mid-run.** The run stops cleanly, keeps what it already stored, and is not retried the same day. Tested in Task 8 (`une restriction arrête le relevé`).
4. **A lead edited or deleted from the campaign page while it waits for review.** The review page must not crash. A deleted lead disappears from the list, and a lead validated elsewhere is shown as already validated. Tested in Task 9 (`un prospect supprimé ailleurs n'apparaît plus`).
5. **A first-degree relation when the only campaign is `froid`.** Not proposed. Tested in Task 4 (`une relation directe ne va que dans une campagne relations`).

---

### Task 1: Read-only verification of Unipile on Jeanne's account

**Files:**
- Create: `scripts/engagement-verif-unipile.ts` (kept in the repo, run manually)

**Interfaces:**
- Produces: ledger facts that Task 3 uses:
  - the exact JSON shapes;
  - whether a page post URN resolves to a `social_id` and its reactions can be read;
  - the follower pagination.

- [ ] **Step 1: Write the script.** It reads `UNIPILE_DSN` / `UNIPILE_API_KEY` through `unipileDsn()` / `unipileHeaders()` (`server/services/linkedin.ts`). It reads Jeanne's account id from `userPreferences.linkedinUnipileAccountId` for user `qNCa68cbCCGcMAcLWmehk`.
  - It calls, in this order, each once, with 2 s pauses:
    1. `GET /api/v1/users/me?account_id=` → `provider_id`;
    2. `GET /api/v1/users/{provider_id}/posts?account_id=&limit=5`;
    3. for the first post: `GET /api/v1/posts/{social_id}/reactions?account_id=&limit=10`;
    4. `GET /api/v1/posts/{social_id}/comments?account_id=&limit=10`;
    5. `GET /api/v1/users/followers?account_id=&limit=10`;
    6. for one Agence URN from `postsPubliesMetricool` (last 30 days): `GET /api/v1/posts/{urn}?account_id=`, then its reactions.
  - It prints only status codes, top-level keys, one item's key list, the counts and the `paging` keys. It never prints names, ids or secrets.
- [ ] **Step 2: Run it.**
  Run: `cd ~/Desktop/Naya-Build/NayaVision-29 && railway run -- bash -c 'cd ~/Developer/naya-cadence && npx tsx scripts/engagement-verif-unipile.ts'`
  Expected: 200 on calls 1 to 5. For call 6, write down 200 or the error.
- [ ] **Step 3: Write the findings to the ledger** as `Task 1: Ruling: …`.
  - If call 6 fails, the Agence-page reactions are dropped from scope. Agence-page comments still come from Unipile if call 4 works on a page post, and from Metricool otherwise.
  - Commit the script.

### Task 2: Schema, migration 0071, flag

**Files:**
- Modify: `shared/schema.ts` (after the `relais` table)
- Create: `migrations/0071_*.sql` (generated)
- Create: `server/services/engagement/interrupteur.ts`
- Test: `server/services/engagement/interrupteur.test.ts`

**Interfaces:**
- Produces:
  - **`engagementPersonnes`** (`engagement_personnes`):
    - `id serial`, `userId varchar FK users cascade`, `projectId integer FK projects cascade` (business project);
    - `cle text` (unique with userId), `nom text`, `titre text`, `profilUrl text`, `linkedinProviderId text`, `instagramHandle text`;
    - `reseau text` (linkedin | instagram), `compte text` (perso | page | instagram), `reaction text` (like | commentaire | abonne), `postCle text`, `postForme text`, `postIdee text`, `relationDirecte boolean default false`;
    - `statut text default 'vu'` (vu | hors_cible | en_attente | retenu | ecarte | expire | introuvable);
    - `raison text`, `campagneId integer`, `leadId integer`, `enrichiLe timestamp`, `createdAt`, `updatedAt`.
  - **`engagementPosts`** (`engagement_posts`): `id`, `userId`, `cle text` (unique with userId), `compte text`, `socialId text`, `texte text`, `forme text` (regard | coulisses | news | lifestyle | autre), `publieLe timestamp`, `createdAt`.
  - **`engagementAbonnes`** (`engagement_abonnes`): `id`, `userId`, `providerId text` (unique with userId), `createdAt`.
  - **`engagementActifPour(userId: string, env?: NodeJS.ProcessEnv): boolean`**, the same shape as `relaisActifPour`, reading `ENGAGEMENT_USERS`.

- [ ] **Step 1: Write the failing tests.** Test `« ENGAGEMENT_USERS absent : inactif »` expects `engagementActifPour("u", {})` to be `false`. Test `« liste avec espaces »` expects `engagementActifPour("b", { ENGAGEMENT_USERS: "a, b" })` to be `true`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/interrupteur.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement the flag and the three tables, then run `npx drizzle-kit generate`.** Check that the SQL is only CREATE TABLE, FKs and unique indexes.
- [ ] **Step 4: Run the test, then `npx tsc --noEmit`.** Expected: PASS, no errors.
- [ ] **Step 5: Commit:** `feat(engagement): tables, migration 0071 et interrupteur`.

### Task 3: Unipile readers

**Files:**
- Create: `server/services/engagement/unipile.ts`
- Test: `server/services/engagement/unipile.test.ts`

**Interfaces:**
- Consumes: the Task 1 ledger for the exact field names; `unipileDsn`, `unipileHeaders` from `server/services/linkedin.ts`.
- Produces:
  - `type PersonneLi = { providerId: string; nom: string; titre: string | null; profilUrl: string | null; entreprise: boolean; relationDirecte: boolean }`
  - `type PostLi = { socialId: string; texte: string; publieLe: string }`
  - `lireReactions(corps: unknown): { personnes: PersonneLi[]; curseur: string | null }` (PURE)
  - `lireCommentaires(corps: unknown): { personnes: PersonneLi[]; curseur: string | null }` (PURE; the author is under `author` / `author_details`, per the Task 1 findings)
  - `lireAbonnes(corps: unknown): { personnes: PersonneLi[]; curseur: string | null }` (PURE)
  - `lirePosts(corps: unknown): PostLi[]` (PURE)
  - `class LecteurUnipile`, built with `{ accountId, budget: number, pauseMs: number, f?: typeof fetch, dormir?: (ms) => Promise<void> }`, with these methods:
    - `moi(): Promise<string>`
    - `posts(providerId, depuis: Date): Promise<PostLi[]>`
    - `socialIdDe(urn): Promise<string | null>`
    - `reactions(socialId): Promise<PersonneLi[]>`
    - `commentaires(socialId): Promise<PersonneLi[]>`
    - `abonnes(): Promise<PersonneLi[]>`
  - `lectures` (counter); `BudgetEpuise` (Error).
  - A non-2xx answer throws an error carrying `status` and the body, so `isLinkedInRestrictionSignal` can read it.

- [ ] **Step 1: Write the failing tests:**
  - `« réaction : nom, titre, profil, entreprise, 1er degré »`: a fixture with `author.type: "COMPANY"` gives `entreprise: true`, and `network_distance: "FIRST_DEGREE"` gives `relationDirecte: true`.
  - `« curseur de pagination lu »`.
  - `« le budget s'épuise : BudgetEpuise et aucune requête de plus »`: with `budget: 2` and three calls, the mock fetch is called 2 times.
  - `« pause entre deux requêtes »`: `dormir` is called with 1500.
  - `« 429 : l'erreur porte le statut »`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/unipile.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Paginate with `cursor` until the date limit or 3 pages per call. Each page counts against the budget.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(engagement): lecture Unipile des posts, réactions, commentaires et abonnés`.

### Task 4: Pure rules

**Files:**
- Create: `server/services/engagement/regles.ts`
- Test: `server/services/engagement/regles.test.ts`

**Interfaces:**
- Produces:
  - `cleDePersonne(p: { linkedinProviderId?: string | null; instagramHandle?: string | null }): string | null` returns `li:<providerId>` or `ig:<handle lowercased, without @>`.
  - `type Campagne = { id: number; audience: "froid" | "relations" | string | null }`
  - `campagnesPermises(relationDirecte: boolean, campagnes: Campagne[]): Campagne[]`. A direct relation only gets `relations` campaigns. Anyone else only gets campaigns whose audience is not `relations`.
  - `type Exclusion = "entreprise" | "moi" | "deja_prospect" | "bloque" | "cliente" | "ecartee" | "deja_vue"`
  - `exclusion(p, ctx: { monProviderId: string; clesLeads: Set<string>; bloques: (p) => boolean; clientes: Set<string>; dejaVues: Map<string, string> }): Exclusion | null`
    - `clientes` holds normalized client names and contact names.
    - `dejaVues` maps a key to its statut. `expire` and `introuvable` do **not** exclude; any other statut does.
  - `parleDuPost(forme: string | null): boolean`, true only for `regard` and `coulisses`.
  - `aEnrichirCetteSemaine(dejaEnrichis: number, candidats: T[] /* sorted by tri rank */): T[]`, capped by `AUDITS_MAX_SEMAINE - dejaEnrichis`.
  - `jourDeRevue(aujourdhui: string, ouvre: (iso) => boolean): string`: the first working day of the ISO week that is ≥ today.
  - `aExpirer(createdAt: string, aujourdhui: string): boolean`: more than `EXPIRATION_JOURS` days.
  - Constants `FENETRE_JOURS = 14`, `AUDITS_MAX_SEMAINE = 20`, `EXPIRATION_JOURS = 21`, `LECTURES_MAX_JOUR = 60`, `PAUSE_LECTURE_MS = 1500`.

- [ ] **Step 1: Write the failing tests**, one per behaviour:
  - `« une même personne LinkedIn a une seule clé »`;
  - `« handle Instagram : @ retiré, minuscules »`;
  - `« une relation directe ne va que dans une campagne relations »`: `campagnesPermises(true, [{id:1,audience:"froid"}])` returns `[]`;
  - `« exclusions »`: one assertion for each `Exclusion` value;
  - `« une personne expirée peut revenir »`: `dejaVues` = `expire` gives `null`;
  - `« un écart de Jeanne est définitif »`: `ecarte` gives `"ecartee"`;
  - `« seuls regard et coulisses font parler du post »`: `news`, `lifestyle`, `autre` and `null` give `false`;
  - `« plafond de 20 par semaine »`: with 18 already done and 5 candidates, 2 are returned;
  - `« revue le premier jour ouvré de la semaine »`;
  - `« expire au-delà de 21 jours »`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/regles.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(engagement): règles pures (clés, exclusions, plafond, revue, expiration)`.

### Task 5: AI prompts — post form, first triage, "who is behind"

**Files:**
- Create: `server/services/engagement/ia.ts`
- Test: `server/services/engagement/ia.test.ts`

**Interfaces:**
- Produces (prompts PURE, readers PURE):
  - `promptFormes(posts: { cle: string; texte: string }[]): string` and `lireFormes(brut: string): Map<string, Forme>`. `Forme` is `regard | coulisses | news | lifestyle | autre`; an unknown value reads as `autre`.
  - `promptTri(personnes: { cle; nom; titre; entreprise? }[], campagnes: { id; nom; cible: string }[]): string`. `cible` is built from `targetSector`, `buyingSignals`, `campaignBrief`, `marche` and `offer`.
  - `lireTri(brut: string, clesValides: Set<string>, campagnesValides: Set<number>): { cle: string; dedans: boolean; campagneId: number | null; rang: number; raison: string }[]`. It drops unknown keys and campaigns, and a `dedans` person without a valid campaign becomes `dedans: false`.
  - `promptQuiDerriere(handle: string, bio: string, site: string | null): string` and `lireQuiDerriere(brut): { marque: string | null; personne: string | null; role: string | null } | null`.
  - The prompts contain no hardcoded language (the language-guard test). The tri prompt says to keep a person out when in doubt, and names competitors, agencies, students and personal relations as out.
  - The calls go through `callClaudeWithContext({ userId, projectId, model: CLAUDE_MODELS.fast, … })`, as in `prospection-qualify-call.ts`. They live in Task 8's deps, not here.

- [ ] **Step 1: Write the failing tests:**
  - `« forme inconnue → autre »`;
  - `« tri : une campagne inexistante rend la personne hors cible »`;
  - `« tri : une clé inventée est ignorée »`;
  - `« qui est derrière : JSON abîmé → null »`;
  - `« aucun prompt n'impose une langue »`: the prompts contain none of `/in French|en français|in English/i`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/ia.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing `extraireJson` from `prospection-qualify-call.ts`.
- [ ] **Step 4: Run** `npx vitest run server/services/engagement/ia.test.ts server/services/garde-langue.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(engagement): prompts de forme, de tri et d'identification Instagram`.

### Task 6: Who is behind an Instagram comment

**Files:**
- Create: `server/services/engagement/instagram.ts`
- Test: `server/services/engagement/instagram.test.ts`

**Interfaces:**
- Consumes: `lireQuiDerriere` and `promptQuiDerriere` (Task 5).
- Produces: `identifierInstagram(handle: string, deps: DepsIg): Promise<{ nom: string; titre: string | null; marque: string; linkedinUrl: string; providerId: string | null } | null>` with:
  - `DepsIg = { profilIg(url): Promise<{ biography: string; raw: any } | null>; page(url): Promise<string | null>; ia(prompt): Promise<string>; chercher(requete): Promise<SerpResult[]>; usage(type: string): Promise<void> }`.
  - **Order of operations:**
    1. Read the Instagram profile, and the site if `raw.external_url` exists.
    2. Run the AI to find the brand and the founder or contact.
    3. Run the SERP query `site:linkedin.com/in "<personne>" "<marque>"`.
    4. Keep the first result that `extractLinkedInLead` reads and whose name matches the person (normalized, accents removed).
  - Anything missing returns `null`, meaning "introuvable".
  - Each paid call logs through `usage` (`bright_data_instagram`, `bright_data_web_scrape`, `claude_audit`), with the same names as `enrichProspects`.

- [ ] **Step 1: Write the failing tests:**
  - `« compte de marque : fondatrice trouvée sur LinkedIn »`;
  - `« personne introuvable : null, pas de recherche »`: when the AI returns `personne: null`, `chercher` is not called;
  - `« résultat LinkedIn d'un homonyme d'une autre marque : ignoré »`;
  - `« chaque appel payant est compté »`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/instagram.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Its `depsIg` wires `scrapeInstagramProfile`, `scrapeAsMarkdown`, `serpSearchStrict` and `logProspectionUsage`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(engagement): retrouver qui est derrière un commentaire Instagram`.

### Task 7: Our post as an angle in the brief

**Files:**
- Modify: `server/services/prospection/brief.ts` (`FRAICHEUR_JOURS`; `genererBrief` args)
- Modify: `server/services/prospection-pipeline.ts:375` (`enrichProspects` gets an optional 4th parameter)
- Test: `server/services/prospection/brief.notre-post.test.ts`, plus an addition to the existing enrichProspects test file (the one that mocks `genererBrief`)

**Interfaces:**
- Produces:
  - `FRAICHEUR_JOURS.notre_post = 30`.
  - `genererBrief(userId, { …existing, angleNotrePost?: string | null })`. When it is present, the prompt adds a section. It says the person reacted to one of our posts whose idea is X, and that this idea may be used as an angle. It says never to mention the reaction itself, and to prefer a fact on the prospect's side when one exists.
  - `enrichProspects(userId, campaign, prospectIds, options?: { angleNotrePost?: Record<number, string> })`. It passes the idea per lead id. When the brief has no actionable trigger and an idea exists, it applies `appliquerEditionBrief(brief, { declencheur: { fait: idee, source: "notre_post", date: <today ISO> } }, [])` before the existing note fallback.

- [ ] **Step 1: Write the failing tests:**
  - `« notre_post reste frais 30 jours »`: `declencheurFrais({fait:"x", source:"notre_post", date:<J-29>}, J)` is true, and at J-31 it is false.
  - `« l'idée du post n'entre dans le prompt que si elle est fournie »`.
  - `« brief sans déclencheur + idée → déclencheur notre_post »`.
  - `« brief avec un déclencheur du prospect : gardé, l'idée ne le remplace pas »`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run server/services/prospection`, then the enrichProspects test file. Expected: PASS, with existing tests unchanged.
- [ ] **Step 5: Commit:** `feat(prospection): l'idée de notre post comme angle du brief (source notre_post)`.

### Task 8: The daily job

**Files:**
- Create: `server/services/engagement/jour.ts` (logic plus `DepsEngagement` interface), `server/services/engagement/jour-deps.ts` (db and service wiring)
- Modify: `server/services/auto-planner.ts`, after block "1 nonies" (line ~754): add a block "1 decies" with the same lazy import, gated by the flag
- Test: `server/services/engagement/jour.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 7.
- Produces: `engagementDuJour(userId: string, maintenant: Date, deps?: DepsEngagement): Promise<{ vues: number; retenues: number; enrichies: number; expirees: number; revue: boolean }>`.
- **Order of operations, per pair `{ personnel, entreprise }`** (from `projectLinks`, the same query as `relais/matin.ts` `paires`):
  1. **Expiry.** `en_attente` rows older than 21 days become `expire`, and their lead is archived (`archivedAt = now`).
  2. **Posts.**
     - Jeanne's own posts come from `LecteurUnipile.posts(moi, J-14)`.
     - The Agence posts come from `postsPubliesMetricool` (J-14). Their URN resolves through `socialIdDe` if Task 1 allowed it.
     - New posts go into `engagement_posts`, with their form from one `promptFormes` call per run.
  3. **Reactions and comments** come from each LinkedIn post (Unipile). Instagram comments come from `messagesCommunaute` (type `commentaire`, an Instagram account of the business project, `recuLe` ≥ J-14, `auteurHandle` not one of our own handles).
  4. **Followers.** `abonnes()` is compared with `engagement_abonnes`. New ones are recorded with reaction `abonne` and the post form `null`.
  5. **First run.** If `engagement_abonnes` was empty for this user before this run, every person read is stored with statut `vu` and no proposal is made.
  6. **Exclusions** (Task 4). Excluded people are stored with statut `hors_cible` and a `raison`, so they are not re-read every day. `deja_vue` people are skipped without writing.
  7. **Instagram identification** (Task 6) runs for Instagram commenters only, after the exclusions. A `null` result gives `introuvable`.
  8. **One `promptTri` call** covers all remaining people against the active campaigns of `entreprise`, filtered by `campagnesPermises`. `dedans: false` gives `hors_cible`.
  9. **Enrichment.** Within `aEnrichirCetteSemaine`:
     - create the lead in the chosen campaign with `storage.createLead`, using `stage: "identified"` and `validatedAt: null`, the `linkedinUrl` or `instagramUrl`, the name and role, and `tags: ["engagement"]`;
     - call `enrichProspects(userId, campaign, [leadId], { angleNotrePost: parleDuPost(forme) ? { [leadId]: idee } : {} })`;
     - set the statut to `en_attente`, with `leadId` and `campagneId`.
     - People over the cap keep the statut `vu` and are retried another day.
     - `enrichProspects` throwing (quota) stops the enrichments for the day.
  10. **The review task.** If at least one `en_attente` row exists, today is `jourDeRevue(...)`, and no review task is open for this week, create one task:
      - title `engagement.tacheRevue` in fr: « Les personnes qui ont réagi cette semaine » ;
      - 20 minutes, `actionData: { lien: "/engagement/revue" }`;
      - event key `engagement|revue|<lundi>` in `evenements`, the same pattern as the couche in chantier A.
- A `BudgetEpuise` error, or a restriction (`isLinkedInRestrictionSignal`, which then calls `persisterRestrictionLinkedIn`), ends the reading phase. Steps 6 to 10 still run on what was read.

- [ ] **Step 1: Write the failing tests**, all with in-memory deps:
  - `« inactif : rien ne tourne »`;
  - `« premier passage : tout est noté vu, rien n'est proposé »`;
  - `« deux réactions de la même personne : une seule fiche »`;
  - `« une entreprise et moi-même ne sont jamais proposés »`;
  - `« hors cible : noté, pas de prospect créé »`;
  - `« retenue : prospect créé non validé dans la campagne choisie, puis enrichi »`;
  - `« post regard : l'idée part comme angle ; post lifestyle : aucun angle »`;
  - `« au-delà de 20 enrichissements dans la semaine : la personne attend en vu »`;
  - `« une restriction arrête le relevé et le tri tourne sur ce qui a été lu »`;
  - `« Instagram introuvable : noté introuvable, pas de tri »`;
  - `« tâche de revue : une seule par semaine, seulement s'il y a quelqu'un »`;
  - `« expiration à 21 jours : statut expire, prospect archivé »`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/jour.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `jour.ts`, then `jour-deps.ts`, then the auto-planner block.**
- [ ] **Step 4: Run** `npx vitest run server/services/engagement server/services/auto-planner*.test.ts`, then `npx tsc --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Commit:** `feat(engagement): relevé quotidien, tri, prospects préparés et tâche de revue`.

### Task 9: Review routes

**Files:**
- Create: `server/routes-engagement.ts` (`registerEngagementRoutes(app)`, registered in `server/routes.ts` next to `registerRelaisRoutes`)
- Create: `server/services/engagement/revue.ts` (logic with deps)
- Test: `server/services/engagement/revue.test.ts`

**Interfaces:**
- Produces:
  - **`GET /api/engagement/revue`** returns `{ personnes: LigneRevue[]; campagnes: { id: number; nom: string }[] }`.
    - `LigneRevue = { id; nom; titre; profilUrl; reseau; compte; reaction; postExtrait; postForme; raison; campagneId; leadId; messages: { canal: "linkedin" | "email"; stepId: number | null; texte: string; aRevoir: boolean }[]; dejaValide: boolean }`.
    - It covers the `en_attente` rows whose lead still exists and is not archived.
    - Messages come from `leadStepMessages` of the lead's first step per channel, falling back to `leads.linkedinMessage` / `emailMessage`.
  - **`POST /api/engagement/revue/valider`**, with body `{ retenus: number[]; campagnes?: Record<number, number> }` (person ids).
    - **For each retained person:**
      - if the campaign changed, update `leads.prospectionCampaignId` and re-run `enrichProspects` for that lead before validating;
      - accept its `a_revoir` messages (`accepterMessagesARevoir`): Jeanne has seen them in the workshop;
      - set `validatedAt = now`;
      - call `tracerValidation`;
      - set the statut to `retenu`.
    - **Every other `en_attente` person shown** becomes `ecarte`, and their lead is archived.
    - Returns `{ retenus: number; ecartes: number }`.
    - It checks off the week's review task.
  - **Message edits** go through the existing `PATCH /api/leads/:id` (`linkedinMessage` / `emailMessage`), which already calls `tracerEditionMessages`. There is no new route.
  - All routes return 404 when the flag is off.

- [ ] **Step 1: Write the failing tests:**
  - `« la revue liste les personnes en attente avec leurs messages »`;
  - `« un prospect supprimé ailleurs n'apparaît plus »`;
  - `« valider : cochées validées, autres écartées et archivées »`;
  - `« changer de campagne : prospect déplacé et messages refaits avant validation »`;
  - `« un id d'une autre utilisatrice est ignoré »`;
  - `« flag éteint : 404 »`.
- [ ] **Step 2: Run** `npx vitest run server/services/engagement/revue.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the service, then the routes.**
- [ ] **Step 4: Run the tests and `npx tsc --noEmit`.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(engagement): routes de la revue hebdomadaire`.

### Task 10: The review page (workshop)

**Files:**
- Create: `client/src/pages/engagement/RevuePage.tsx`, `client/src/pages/engagement/revue-logique.ts` (selection state, initial ticks, labels)
- Modify: `client/src/App.tsx` (route `/engagement/revue`), `client/src/i18n/locales/fr.json` and `en.json` (keys `engagement.*`)
- Test: `client/src/pages/engagement/revue-logique.test.ts`

**Interfaces:**
- Consumes: Task 9's routes, plus `PATCH /api/leads/:id`.
- Produces:
  - `etatInitial(lignes: LigneRevue[]): Set<number>`: nobody is ticked at first. Jeanne chooses.
  - `libelleOrigine(l, t): string`, for example « A commenté ton post LinkedIn » or « S'est abonnée à ton LinkedIn ».
  - `peutValider(coches: Set<number>, lignes): boolean`: true even with 0 ticked, which means "everyone set aside". The button then reads « Écarter tout le monde ».
- **The page:**
  - A header gives the count, with the Dusk look and existing cards.
  - **One card per person:**
    - a checkbox in front;
    - name, title and profile link;
    - the origin line and the post excerpt;
    - Naya's reason;
    - a campaign selector;
    - the messages in editable textareas that save on blur through PATCH, with the « à revoir » flag shown.
  - A sticky « Valider la sélection (N) » button at the bottom.
  - It works at phone width with no horizontal scroll.

- [ ] **Step 1: Write the failing tests** for `etatInitial`, `libelleOrigine` (each reaction × account) and `peutValider`.
- [ ] **Step 2: Run** `npx vitest run client/src/pages/engagement`. Expected: FAIL.
- [ ] **Step 3: Implement the logic, the page, the route and i18n fr/en.**
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, and the i18n parity test** (`npx vitest run client/src/i18n`). Expected: PASS.
- [ ] **Step 5: Take screenshots** with the mock (`.maquette-x/serveur.ts` pattern). Mock `GET /api/engagement/revue` with 3 people: LinkedIn like, Instagram comment, follower. Capture at 1280 and 390 px wide, and check them before going on.
- [ ] **Step 6: Commit:** `feat(engagement): page de revue en atelier`.

### Task 11: Full suite

- [ ] **Step 1: Run** `npx vitest run > <workspace>/suite.txt 2>&1; tail -5 <workspace>/suite.txt` and `npx tsc --noEmit`. Expected: everything green.
- [ ] **Step 2: Fix any red test with systematic-debugging, then commit.**
