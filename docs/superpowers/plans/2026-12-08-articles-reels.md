# Article de la semaine (chantier D) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Once a week, Naya picks one of Jeanne's published Reels: the one that worked, with a script she pasted. Naya writes from it a longer article in Jeanne's voice, with no AI tics, and puts it in her atelier for review. Once validated, it gives her a "Publier" task that opens a page with the article ready to copy into Substack and LinkedIn.

**Architecture:**
- **New column:** `content.script`, which Jeanne fills through a dedicated route and editor field.
- **New module** `server/services/articles/`:
  - pure choice of the Reel;
  - prompt and reader;
  - rule-based AI-tic detector;
  - weekly job `articleDeLaSemaine` launched from the auto-planner.
- **The article** is ONE `content` row: `platform` "substack", `postFormat` "article", `sourceId` = the Reel, so it is a déclinaison and takes no budget slot. The LinkedIn reprise is the same text, copied from the same publish page.
- **Publication:** the existing atelier validation turns it into a manual "Publier —" task, because there is no account for substack. That task links to `/article/:id`.

**Tech Stack:** Express, Drizzle/Neon, vitest (node env, logic in .ts), React Query, Tailwind, i18next fr/en.

**Spec:** `docs/superpowers/specs/2026-12-08-articles-reels-design.md`

## Global Constraints

- **Feature flag:** `ARTICLES_USERS` (comma-separated ids). When it is off, nothing changes for the user: Naya keeps writing Reel scripts, and the old "Prolonger le réel" task stays.
- **Migrations:** additive only (0072).
- **i18n:** fr/en, under `articles.*`.
- **No automatic publication anywhere.** An article row is never `autoPost`, never scheduled to a network, and never published without a manual "Publier" task.
- **No AI tics.** No three-item enumerations. No "ce n'est pas…, c'est…" or "pas X mais Y" constructions. No series of rhetorical questions. No formula endings ("En somme", "Au final", "En définitive").
- **Voice and language:** `callClaudeWithContext({ destinataire: "audience", projectId: <projet perso> })`. Articles are in French. No hardcoded language string in prompts (the language-guard test).
- **Target reader:** "directrices communication et marketing des marques lifestyle, mode et beauté".
- **Constants:**
  - Reel window `FENETRE_MIN_JOURS = 3`, `FENETRE_MAX_JOURS = 14`;
  - `ARCHIVE_JOURS = 14`;
  - length 1 200 to 2 000 words: `MOTS_MIN = 1200`, `MOTS_MAX = 2000`;
  - 2 title variants.
- **Only a script pasted by Jeanne** makes a Reel eligible. Naya never writes `content.script`.

## Review Focus

1. **A Reel whose Metricool row cannot be matched** (published outside Naya, or no `platformPostId`) is still eligible: it is ranked after measured Reels, by date. Tested in Task 4 (`sans chiffres : le plus récent, après les Reels mesurés`).
2. **An article written while last week's article is still a draft** must never happen. Tested in Task 6 (`un article en cours : rien de neuf`).
3. **The same Reel used twice** must never happen. Tested in Task 4 (`un Reel déjà décliné en article n'est plus candidat`).
4. **An article that would post itself to LinkedIn or anywhere** must never happen. Tested in Task 7 (`un article validé n'est jamais programmé, une tâche Publier est créée`).
5. **Pasting a script on a Reel that is already validated or published** must work, because Jeanne pastes after shooting. Tested in Task 2 (`le script se colle même sur un Reel publié`).

---

### Task 1: Schema and flag

**Files:**
- Modify: `shared/schema.ts`. Add `script: text("script")` to `content`, after `consigne`.
- Create: `migrations/0072_*.sql` with `npx drizzle-kit generate`.
- Create: `server/services/articles/interrupteur.ts` and its `.test.ts`.

**Interfaces:**
- Produces:
  - `content.script` (text, nullable);
  - `articlesActifPour(userId: string, env?: NodeJS.ProcessEnv): boolean`, with the same shape as `engagementActifPour`, reading `ARTICLES_USERS`.

- [ ] **Step 1: Write the failing tests:** `« ARTICLES_USERS absent : inactif »` and `« liste avec espaces »`.
- [ ] **Step 2: Run** `npx vitest run server/services/articles/interrupteur.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement the flag and the column, then generate the migration.** It must contain a single `ALTER TABLE "content" ADD COLUMN "script" text`.
- [ ] **Step 4: Run the test and `npx tsc --noEmit -p .`.** Expected: PASS, no errors.
- [ ] **Step 5: Commit:** `feat(articles): colonne script et interrupteur`.

### Task 2: Pasting the script on a Reel

**Files:**
- Create: `server/services/articles/script.ts` (pure rules and the save function with deps) and `script.test.ts`.
- Modify: `server/routes-atelier.ts`. Add `PUT /api/atelier/posts/:id/script`.
- Modify: `client/src/pages/atelier/EditeurPost.tsx`. For video formats only, show a « Script » textarea that saves on blur through that route.
- Modify: `client/src/locales/{fr,en}.ts` (`articles.script.*`).

**Interfaces:**
- Produces:
  - `FORMATS_A_SCRIPT = ["reel", "short", "feed_video"]`;
  - `peutAvoirScript(postFormat: string | null): boolean`;
  - `SCRIPT_MAX = 20000`;
  - `enregistrerScript(userId, id, texte, deps: { lirePost; majScript }): Promise<{ ok: true } | { erreur: "introuvable" | "format" | "trop_long" }>`. An empty text stores `null`.
  - The route allows **any** state: draft, validated or published. It writes only `script` and `updatedAt`. It never touches `contentStatus` and never resets a validation.

- [ ] **Step 1: Write the failing tests:**
  - `« seuls les formats vidéo ont un script »`;
  - `« le script se colle même sur un Reel publié »`: a post with `publishedAt` set and `contentStatus` "published" gives `ok`, and `majScript` is called with the text;
  - `« texte vide → script effacé »`;
  - `« trop long → refusé »`;
  - `« post d'une autre utilisatrice → introuvable »`.
- [ ] **Step 2: Run** `npx vitest run server/services/articles/script.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the service, the route** (400 `format` and `trop_long`, 404 `introuvable`) **and the editor field** (label `articles.script.titre`, help text `articles.script.aide`: « Colle ici le script que tu as tourné. Naya s'en sert pour l'article de la semaine. »).
- [ ] **Step 4: Run the tests, `npx tsc --noEmit -p .` and `npx vitest run client/src/locales`.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(articles): le script du Reel, collé sur sa carte`.

### Task 3: Naya stops writing Reel scripts for flagged users

**Files:**
- Modify: `server/services/atelier/redaction.ts`. `consigneRedaction` gets a 6th parameter, `sansScript = false`. When it is true and the annexe is `SCRIPT`, ask for the caption only, with no LÉGENDE/SCRIPT split. `redigerPost` and the redo path pass `articlesActifPour(userId)`.
- Test: `server/services/atelier/redaction.test.ts`, with tests added.

- [ ] **Step 1: Write the failing tests:**
  - `« sans script : un réel ne demande que la légende »`: the prompt has no `SCRIPT :` and no `LÉGENDE :`;
  - `« un carrousel garde ses slides même sans script »`;
  - `« par défaut le réel demande toujours son script »`.
- [ ] **Step 2: Run** `npx vitest run server/services/atelier/redaction.test.ts`. Expected: the 2 new behaviour tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run server/services/atelier`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(articles): plus de script de Reel écrit par Naya (interrupteur)`.

### Task 4: Choosing the Reel of the week (pure)

**Files:**
- Create: `server/services/articles/choisir.ts` and `choisir.test.ts`.

**Interfaces:**
- Consumes: `StatPostMc` from `server/services/metricool/client.ts`.
- Produces:
  - `type ReelCandidat = { id: number; publieLe: string; script: string | null; platformPostId: string | null; legende: string; dejaDecline: boolean }`
  - `apparier(reel: ReelCandidat, stats: StatPostMc[]): StatPostMc | null`. It matches on the url containing `platformPostId` first. Otherwise it matches on the same Paris day plus a legend that starts with the same 40 normalized characters.
  - `scoreReel(s: StatPostMc): number | null`: `(enregistrements + partages) / vues`. It returns null when `vues` is falsy or both counts are null.
  - `choisirReel(reels: ReelCandidat[], stats: StatPostMc[], maintenant: Date): ReelCandidat | null`:
    - eligible means the age is between 3 and 14 days inclusive, the script is non-empty after trim, and `!dejaDecline`;
    - measured Reels come first, highest score first;
    - unmeasured Reels follow, most recent first.
  - `aArchiver(creeLe: string, maintenant: Date): boolean`: more than 14 days.

- [ ] **Step 1: Write the failing tests:**
  - `« trop récent (2 jours) ou trop vieux (15 jours) : pas candidat »`;
  - `« sans script : pas candidat »`, including a script of spaces only;
  - `« un Reel déjà décliné en article n'est plus candidat »`;
  - `« le mieux noté l'emporte (enregistrements + partages par vue) »`;
  - `« sans chiffres : le plus récent, après les Reels mesurés »`;
  - `« appariement par identifiant puis par jour et légende »`;
  - `« un brouillon de plus de 14 jours est à archiver »`.
- [ ] **Step 2: Run** `npx vitest run server/services/articles/choisir.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(articles): choix du Reel de la semaine`.

### Task 5: Writing the article and hunting AI tics

**Files:**
- Create: `server/services/articles/ia.ts` (prompts and readers) and `tics.ts` (pure detector), each with its `.test.ts`.

**Interfaces:**
- Produces:
  - `promptArticle(a: { script: string; legende: string; raison?: string | null }): string`. It must:
    - name the target reader;
    - ask to go further than the Reel: named brand examples, the reference developed, what changes concretely for the reader, a real solution;
    - forbid the tics listed in Global Constraints, spelled out with examples;
    - keep the chantier A guardrail: a brand is cited only to compliment it, with no pitch;
    - fix the length at 1 200–2 000 words and use Markdown subheadings;
    - ask for strict JSON `{"titres":["…","…"],"sousTitre":"…","corps":"…markdown…"}`.
  - `lireArticle(brut: string): { titres: [string, string]; sousTitre: string; corps: string } | null`. It returns null when the body is shorter than 300 words or there are not exactly 2 titles after trimming.
  - `type Tic = { code: "triade" | "pas_mais" | "ce_nest_pas" | "questions" | "formule"; extrait: string }`
  - `ticsIA(texte: string): Tic[]`. Rules:
    - `ce_nest_pas`: /\b(ce n['’]est pas|ce n['’]était pas)\b[^.!?]{0,120}[,;:—–-]\s*(c['’]est|c['’]était)\b/i;
    - `pas_mais`: /\bpas (seulement |uniquement |juste )?[^.!?]{1,60},? mais\b/i;
    - `triade`: a Markdown list of exactly 3 items, or a sentence matching /\b(\w+), (\w+) et (\w+)\b/ where all three words are adjectives or nouns of 4 or more letters, and this happens at least twice in the text;
    - `questions`: 2 consecutive sentences ending with "?";
    - `formule`: a paragraph starting with /^(En somme|Au final|En définitive|En conclusion|Finalement)\b/.
  - `promptReecriture(corps: string, tics: Tic[]): string`: rewrite only the listed passages, keep everything else word for word, same JSON format.

- [ ] **Step 1: Write the failing tests:**
  - `« "ce n'est pas une tendance, c'est un symptôme" est repéré »`;
  - `« "pas seulement X, mais Y" est repéré »`;
  - `« une liste de trois puces est repérée, une liste de quatre non »`;
  - `« une seule énumération X, Y et Z dans un texte n'est pas une triade-tic »`, but two are;
  - `« deux questions de suite sont repérées »`;
  - `« "En somme," en début de paragraphe est repéré »`;
  - `« un texte propre ne renvoie rien »`, using a 3-paragraph sample with none of the patterns;
  - `« lireArticle : deux titres, sous-titre, corps ; trop court → null »`;
  - `« le prompt nomme la lectrice et interdit les tics »`;
  - `« aucun prompt n'impose une langue »`.
- [ ] **Step 2: Run** `npx vitest run server/services/articles/ia.test.ts server/services/articles/tics.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and `npx vitest run server/services/garde-langue.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(articles): écriture de l'article et chasse aux tics d'IA`.

### Task 6: The weekly job

**Files:**
- Create: `server/services/articles/semaine.ts` (logic with the `DepsArticles` interface), `semaine-deps.ts` (db and AI wiring) and `semaine.test.ts`.
- Modify: `server/services/auto-planner.ts`. Add a block "1 undecies" after the engagement block, gated by the flag. Await it: one AI call or two.
- Modify: `server/services/fil/plan-evenements.ts`. `reelQuiMarche` returns early when `articlesActifPour(userId)` is true.

**Interfaces:**
- Consumes: Tasks 4 and 5.
- Produces: `articleDeLaSemaine(userId: string, maintenant: Date, deps: DepsArticles): Promise<{ statut: "inactif" | "en_cours" | "deja_cette_semaine" | "aucun_reel" | "ia" | "ecrit"; contentId?: number }>`.
- **`DepsArticles`:**
  - `actif`;
  - `projetsPerso(userId): Promise<number[]>` (projects whose type matches /personal|perso/i);
  - `articlesOuverts(userId): Promise<{ id: number; creeLe: string }[]>` (substack articles neither validated nor published);
  - `articleCetteSemaine(userId, lundi): Promise<boolean>`;
  - `reels(userId, projectId): Promise<ReelCandidat[]>` (Instagram reels of the last 14 days; `dejaDecline` = a substack article already has `sourceId` = this reel);
  - `stats(userId, projectId, maintenant): Promise<StatPostMc[]>` (`reelsDuProjet`, `[]` on null);
  - `ecrire(userId, projectId, prompt): Promise<string>`;
  - `creerArticle(row): Promise<{ id: number }>`;
  - `archiver(userId, id): Promise<void>`;
  - `aujourdhui(maintenant)`.
- **Order:**
  1. Return `inactif` if the flag is off.
  2. Archive open drafts where `aArchiver` holds. If an open draft remains, return `en_cours`.
  3. Return `deja_cette_semaine` if an article already exists this ISO week.
  4. For the first personal project that has a chosen Reel, call `promptArticle`, then `lireArticle`. Then run `ticsIA`: if there are tics, rewrite once and run `ticsIA` again.
  5. Create the row:
     - `platform: "substack"`, `postFormat: "article"`, `contentType: "article"`;
     - `title: titres[0]`, `body: corps`;
     - `consigne`: subtitle, then the second title as « Autre titre : … »;
     - `sourceId: reel.id`, `projectId`;
     - `scheduledFor`: next working day at 09:00 Paris;
     - `contentStatus: "draft"`, `autoPost: false`;
     - `raison`: « Prolonge le Reel « <légende 60> » ».
     - If tics remain, append them to `consigne` as « À revoir : <code> — « extrait » » lines.
- When the AI output is unreadable, return `ia` and create nothing.

- [ ] **Step 1: Write the failing tests:**
  - `« inactif »`;
  - `« un article en cours : rien de neuf »`;
  - `« un brouillon de plus de 14 jours est archivé puis la semaine continue »`;
  - `« déjà un article cette semaine »`;
  - `« aucun Reel avec script : rien, sans erreur »`;
  - `« écrit : ligne substack, déclinaison du Reel, jamais autoPost »`;
  - `« des tics : une réécriture, puis les restes notés à revoir »`;
  - `« réponse illisible : rien n'est créé »`.
- [ ] **Step 2: Run** `npx vitest run server/services/articles/semaine.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the logic, the deps, the auto-planner block, and the `reelQuiMarche` guard.** The guard gets a test in `plan-evenements.test.ts`: `« article actif : plus de tâche Prolonger le réel »`.
- [ ] **Step 4: Run** `npx vitest run server/services/articles server/services/fil server/services/auto-planner*.test.ts` and `npx tsc --noEmit -p .`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(articles): l'article de la semaine, écrit et posé dans l'atelier`.

### Task 7: Validation, publish task and publish page

**Files:**
- Modify: `shared/finir-telephone.ts`. `raisonsTelephone` returns `"article"` for `postFormat === "article"`, so it is never scheduled even with an account.
- Modify: `server/services/atelier/validation.ts`. For an article, the "Publier —" task gets `actionData.lien = "/article/<id>"`.
- Modify: `server/services/atelier/validation.ts` `FORMATS_POST`. Add "article".
- Modify: `client/src/pages/atelier/v2/CarteBoard.tsx` labels and `atelierV2.formats.article`.
- Create: `server/routes-articles.ts` with `GET /api/articles/:id`, which returns `{ id, titre, autreTitre, sousTitre, corps, publie }`, gated by the flag and scoped to the user. Register it in `routes.ts`.
- Create: `client/src/pages/articles/ArticlePage.tsx` and `article-logique.ts` (pure).
  - `texteSubstack(a)` returns the Markdown with title, subtitle and body.
  - `texteLinkedin(a)` returns plain text: Markdown removed, subheadings kept as their own lines, title as the first line.
  - Two « Copier pour Substack » / « Copier pour LinkedIn » buttons copy to the clipboard and show a confirmation.
  - The page reads the existing task; its checkbox, handled by `publicationManuelle`, marks the post published.
- Route `/article/:id` in `App.tsx`; i18n `articles.page.*`.

- [ ] **Step 1: Write the failing tests:**
  - in `validation.test.ts`: `« un article validé n'est jamais programmé, une tâche Publier est créée »`, with an existing LinkedIn account, `autoPost` stays false and `actionData.lien` = `/article/7`;
  - in `finir-telephone.test.ts`: `« un article se publie toujours à la main »`;
  - in `article-logique.test.ts`: `« texte LinkedIn sans Markdown, intertitres gardés »` and `« texte Substack avec titre et sous-titre »`;
  - in `routes-articles.test.ts`: `« flag éteint : 404 »` and `« article d'une autre utilisatrice : 404 »`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run server/services/atelier shared client/src/pages/articles client/src/locales server/routes-articles.test.ts` and `npx tsc --noEmit -p .`. Expected: PASS.
- [ ] **Step 5: Take screenshots with the mock** (the `.maquette-x` pattern) of `/article/1` at 1280 and 390, and of the atelier editor of a Reel showing the Script field. Check that nothing overflows and there are no page errors.
- [ ] **Step 6: Commit:** `feat(articles): validation, tâche Publier et page prête à coller`.

### Task 8: Full suite

- [ ] **Step 1: Run** `npx vitest run > <workspace>/suite.txt 2>&1; tail -5 <workspace>/suite.txt` and `npx tsc --noEmit -p .`. Expected: everything green.
