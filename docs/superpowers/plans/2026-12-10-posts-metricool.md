# Posts programmés hors de Naya (Metricool) — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** trois fois par jour, Naya range dans `content` les posts que Jeanne programme dans Metricool, remplace ses propres posts qu'ils remplacent, en tire une règle (avec accord), et ne compte jamais les Reels d'essai de news.

**Architecture :** une lecture Metricool enrichie (pure + client), un cœur de synchronisation PUR qui décide insertions / mises à jour / corbeille / restaurations, un rapprochement (candidats purs + juge IA), un planificateur horaire sous interrupteur `METRICOOL_SUIVI_USERS`. Les posts externes sont des lignes `content` (`origine = 'metricool'`) verrouillées contre toute publication ; les Reels d'essai de news ne sont qu'un compte par jour (`reels_essai_jour`).

**Tech Stack :** TypeScript, Express, Drizzle (Postgres Neon), React + react-i18next, Vitest.

**Spec :** `docs/superpowers/specs/2026-12-10-posts-metricool-design.md` (à lire avant chaque tâche).

## Global Constraints

- Reel d'essai de news = `instagramData.type === "TRIAL_REEL"` ET texte contenant `#readingroom` (insensible à la casse). Un TRIAL_REEL sans #ReadingRoom est un post normal.
- Posts externes : `origine = 'metricool'`, `autoPost = false`, jamais publiés par Naya (worker, claim, « Publier maintenant »).
- Fenêtre lue : de J-1 à J+14. Tours à 8 h, 13 h, 19 h (heure de Paris, `heureParis` de communaute/pur.ts).
- Rapprochement : même projet, même réseau, ±2 jours (48 h de part et d'autre de `scheduledFor`), une seule fois par post externe.
- Corbeille et restauration UNIQUEMENT via `storage.mettreALaCorbeille` / `storage.restaurerContenu` (jamais de suppression dure).
- Une lecture Metricool refusée ou illisible ne modifie rien en base.
- Règles : `proposerHorsConversation(userId, "retenir_regle", …, source "metricool")`, seulement si `reglesContenuActivesPour(userId)`.
- Interrupteur `METRICOOL_SUIVI_USERS` (liste séparée par virgules, relue à chaque appel, modèle `relais/interrupteur.ts`). Vide = rien ne bouge.
- `npx tsc --noEmit` à zéro erreur ; textes de l'interface en fr ET en (client/src/locales/fr.ts, en.ts), pas de texte en dur dans le JSX (garde jsx-guard).
- Migration : `npx drizzle-kit generate`, relue à la main ; JAMAIS `drizzle-kit push`.
- Lancer les tests hors iCloud ou avec `DATABASE_URL=postgresql://ci:ci@127.0.0.1:5432/x npx vitest run <fichiers>`.

## Review Focus

1. Metricool en panne au moment d'un tour → aucun post externe ne part à la corbeille, aucun post Naya restauré (test Task 4).
2. Post Naya en cours de publication (`postStatus` posting/processing/uploading) ou déjà publié → jamais candidat au remplacement (test Task 5).
3. Jeanne restaure à la main le post Naya remplacé → le tour suivant ne le remet pas à la corbeille (rapprochement déjà `fait`) (test Task 4).
4. Deux tours concurrents (redémarrage, tic en double) → pas de doublon de post externe (index unique + verrou) (test Task 7).
5. Heure murale Metricool (« 2026-12-10T11:00:00 » + Europe/Paris) → `scheduledFor` juste en UTC (réutiliser `instantMc`) (test Task 1).

---

### Task 1 : Lecture Metricool enrichie et filtre des Reels d'essai de news

**Files :**
- Modify : `server/services/metricool/client.ts`
- Test : `server/services/metricool/client.test.ts`

**Interfaces :**
- Produces :
  - `export interface PostPlanifieMc { id: string; reseau: string; statut: "PENDING" | "PUBLISHED" | "ERROR" | string; prevuLe: string /* ISO */; texte: string; media: string | null; format: "reel" | "carousel" | "feed_image" | "feed_video" | "text"; essaiNews: boolean; typeLinkedin: "organisation" | "personne" | null }`
  - `export function estReelEssaiNews(p: any): boolean`
  - `export function lirePostsPlanifies(corps: unknown): PostPlanifieMc[]` (PURE, une entrée par post ET par réseau)
  - `export async function postsPlanifiesMetricool(cx: ConnexionMc, debut: Date, fin: Date, f?: typeof fetch): Promise<{ ok: true; posts: PostPlanifieMc[] } | RefusMc>`
  - `postsMetricool` (existant) exclut désormais les Reels d'essai de news.

- [ ] **Step 1 : tests qui échouent** — `describe("lirePostsPlanifies")` avec un corps calqué sur la réponse réelle du 10 déc. (spec, Contraintes) :
  - un post LinkedIn + Instagram → 2 entrées même `id`, `reseau` "linkedin" puis "instagram" ;
  - `publicationDate {dateTime:"2026-12-10T11:00:00", timezone:"Europe/Paris"}` → `prevuLe === "2026-12-10T10:00:00.000Z"` ;
  - TRIAL_REEL + "#ReadingRoom" → `essaiNews: true` ; TRIAL_REEL sans le hashtag → `essaiNews: false`, `format: "reel"` ;
  - `media` = première URL ou null ; 7 images + `linkedinData.publishImagesAsPDF` → `format: "carousel"` ;
  - `providers[].status` recopié dans `statut`.
  - `postsMetricool` ne rend plus un TRIAL_REEL #ReadingRoom.
- [ ] **Step 2 :** `DATABASE_URL=… npx vitest run server/services/metricool/client.test.ts` → FAIL.
- [ ] **Step 3 :** implémenter. `typeLinkedin` : `"organisation"` si la marque a un `linkedinData` en `urn:li:organization`, sinon `"personne"` ; à défaut d'info dans le post, null (la Task 5 le complète depuis la marque). Réutiliser `instantMc` et la requête existante de `postsMetricool` (factoriser l'appel HTTP).
- [ ] **Step 4 :** relancer → PASS, puis `server/services/metricool` et `server/services/fil` entiers → PASS.
- [ ] **Step 5 :** commit `feat(metricool): lecture des posts planifiés (id, statut, format) ; Reels d'essai de news exclus partout`.

### Task 2 : Migration 0076

**Files :**
- Modify : `shared/schema.ts` (table `content` vers :623 ; nouvelle table)
- Create : `migrations/0076_*.sql` (généré), `migrations/meta/*` (généré)

**Interfaces :**
- Produces : colonnes `content.metricoolRef: text | null`, `content.remplaceContentId: integer | null` (FK content.id, on delete set null), `content.rapprochement: text | null` (`fait` | `a_confirmer` | `aucun`) ; index unique partiel `content_user_metricool_ref_idx` sur (user_id, metricool_ref) where metricool_ref is not null ; table `reels_essai_jour` (id serial, user_id varchar not null, project_id integer not null, jour date not null, nombre integer not null, maj_le timestamp default now()), index unique (user_id, project_id, jour). Types exportés `ReelsEssaiJour`, `InsertReelsEssaiJour`.

- [ ] **Step 1 :** modifier `shared/schema.ts`.
- [ ] **Step 2 :** `npx drizzle-kit generate` puis relire le SQL ligne à ligne : uniquement 3 `ADD COLUMN`, 1 `CREATE TABLE`, 2 index, 1 FK. Aucun `DROP`, aucun autre `ALTER`.
- [ ] **Step 3 :** `npx tsc --noEmit` → 0 erreur.
- [ ] **Step 4 :** commit `feat(schema): 0076 — posts Metricool dans content, reels_essai_jour`.

(Application en prod : hors plan, étape manuelle « Mise en route » de la spec.)

### Task 3 : Verrou de publication

**Files :**
- Modify : `server/storage.ts` (`getDueScheduledContent` :1888, `claimContentForPosting` :1929), `server/services/social-publisher.ts` (`publierMaintenant` :232), `server/routes.ts` (PATCH content : refuser toute modification d'un post `origine = 'metricool'` hors `supprimeLe`)
- Test : `server/services/social-publisher.test.ts`, test de route existant le plus proche du PATCH content

**Interfaces :**
- Produces : `export const estExterne = (p: { origine?: string | null }) => p.origine === "metricool"` dans `shared/posts-externes.ts` (créer) ; `publierMaintenant` rend `{ ok: false, erreur: "post_externe" }` pour un tel post.

- [ ] **Step 1 : tests qui échouent** — « un post origine metricool n'est jamais choisi par le worker » (deps : un post dû, `autoPost` forcé à true, `origine: "metricool"` → non publié) ; « Publier maintenant refuse un post externe : post_externe, aucune écriture » ; « PATCH d'un post externe → 409 post_externe ».
- [ ] **Step 2 :** lancer → FAIL.
- [ ] **Step 3 :** ajouter `sql\`coalesce(${content.origine}, '') <> 'metricool'\`` aux deux requêtes ; garde `estExterne` en tête de `publierMaintenant` et du PATCH.
- [ ] **Step 4 :** relancer + `server/services/social-publisher*.test.ts` → PASS.
- [ ] **Step 5 :** commit `feat(publication): un post écrit hors de Naya n'est jamais publié par Naya`.

### Task 4 : Cœur de synchronisation (PUR)

**Files :**
- Create : `server/services/metricool/suivi/synchro.ts`, `server/services/metricool/suivi/synchro.test.ts`

**Interfaces :**
- Consumes : `PostPlanifieMc` (Task 1).
- Produces :
  ```ts
  export interface LigneExterne { id: number; metricoolRef: string; texte: string; scheduledFor: string; postStatus: string; sourceId: number | null; remplaceContentId: number | null; rapprochement: string | null; supprimeLe: string | null }
  export interface PlanSynchro {
    inserer: Array<{ ref: string; post: PostPlanifieMc; sourceRef: string | null /* ref de la ligne source si déclinaison */ }>;
    mettreAJour: Array<{ id: number; post: PostPlanifieMc }>;
    corbeille: number[];        // lignes externes disparues de Metricool (futures)
    restaurer: number[];        // posts Naya à restaurer (remplacés par une ligne mise à la corbeille)
    essais: Array<{ jour: string /* AAAA-MM-JJ Paris */; nombre: number }>;
  }
  export function planifierSynchro(existantes: LigneExterne[], lus: PostPlanifieMc[], maintenant: Date, naya: Map<number, { supprimeLe: string | null; scheduledFor: string }>): PlanSynchro
  ```
  `ref` = `${id}:${reseau}`. Pour un même `id` multi-réseau : la première entrée (ordre de `providers`) est la source, les autres ont `sourceRef` = ref de la source.

- [ ] **Step 1 : tests qui échouent** :
  - nouveau post → `inserer` ; post connu au texte/date/statut changé → `mettreAJour` ; inchangé → rien ;
  - post multi-réseau → 1 source + 1 déclinaison (`sourceRef` posé) ;
  - ligne externe future absente des lus → `corbeille` ; passée (`scheduledFor < maintenant`) → rien ;
  - ligne mise à la corbeille avec `remplaceContentId` dont le post Naya est encore à la corbeille et à venir → `restaurer` ; post Naya déjà restauré (supprimeLe null) → rien ;
  - essais news : 3 le 10 déc., 2 le 11 → `essais` = [{2026-12-10,3},{2026-12-11,2}] ; ils ne sont jamais dans `inserer` ;
  - (Review Focus 3) ligne `rapprochement: "fait"` inchangée → aucune action sur son post Naya.
- [ ] **Step 2 :** lancer → FAIL. **Step 3 :** implémenter. **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(metricool): plan de synchronisation des posts externes`.

### Task 5 : Rapprochement (candidats + juge + geste)

**Files :**
- Create : `server/services/metricool/suivi/rapprochement.ts`, `server/services/metricool/suivi/rapprochement.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export interface PostNaya { id: number; projectId: number | null; platform: string; scheduledFor: string; postStatus: string | null; publishedAt: string | null; supprimeLe: string | null; origine: string | null; texte: string; compteType: "organisation" | "personne" | null }
  export function candidats(externe: { projectId: number; reseau: string; prevuLe: string; typeLinkedin: "organisation" | "personne" | null }, posts: PostNaya[]): PostNaya[]
  export type Verdict = { remplace: number } | { aConfirmer: number[] } | { aucun: true };
  export async function juger(externe: { texte: string }, cands: PostNaya[], ia: (prompt: string) => Promise<string>): Promise<Verdict>
  export interface DepsRemplacement { corbeille(id: number, userId: string): Promise<boolean>; poser(idExterne: number, patch: { remplaceContentId?: number | null; rapprochement: string }): Promise<void>; message(userId: string, texte: string, lien: string): Promise<void> }
  export async function appliquer(userId: string, externe: { id: number; jourLibelle: string }, naya: PostNaya, deps: DepsRemplacement): Promise<boolean>
  ```
- [ ] **Step 1 : tests qui échouent** :
  - `candidats` : garde même projet + même réseau + |Δ| ≤ 48 h ; exclut publiés, `postStatus` posting/processing/uploading (Review Focus 2), à la corbeille, `origine = 'metricool'` ; LinkedIn organisation ≠ personne → exclu ;
  - `juger` : 0 candidat → `{aucun}` sans appel IA ; réponse IA `{"remplace": 12, "confiance": 0.9}` → `{remplace:12}` ; confiance < 0.7 ou plusieurs ids → `{aConfirmer:[…]}` ; réponse illisible → `{aConfirmer: ids}` (jamais de corbeille sur une réponse cassée) ;
  - `appliquer` : corbeille OK → `poser(…, {remplaceContentId, rapprochement:"fait"})` + message « J'ai remplacé “<titre>” (<jour>) par ton post de <jour>. » ; corbeille refusée → `{rapprochement:"a_confirmer"}`, pas de message de remplacement.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter ; l'IA est injectée (le câblage réel utilisera `callClaude` avec le modèle Haiku de `server/services/ai/router.ts`) ; le prompt demande un JSON `{remplace: id|null, confiance: 0..1}` sur le SUJET. **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(metricool): rapprochement d'un post externe avec le post Naya qu'il remplace`.

### Task 6 : Règle proposée après un remplacement

**Files :**
- Modify : `server/services/regles/outils.ts` (`SourceRegle` :11 et l'enum du schéma :45 → ajouter `"metricool"`)
- Create : `server/services/metricool/suivi/apprendre.ts`, `apprendre.test.ts`

**Interfaces :**
- Produces : `export async function proposerRegleDuRemplacement(userId: string, projetId: number, naya: { texte: string }, jeanne: { texte: string; ref: string }, deps: { actif(u: string): boolean; ia(prompt: string): Promise<string>; proposer: typeof proposerHorsConversation }): Promise<"proposee" | "rien" | "inactif">`
- [ ] **Step 1 : tests qui échouent** : flag éteint → `inactif`, aucun appel ; IA rend `{"regle": null}` → `rien` ; IA rend `{"regle":"…","sens":"suivre"}` → `proposer` appelé une fois avec `source: "metricool", sourceRef: ref` ; l'outil retenir_regle accepte `source: "metricool"` (validerArgs).
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter (Sonnet ; une règle générale ou rien si seul le sujet diffère). **Step 4 :** PASS + `server/services/regles` entier.
- [ ] **Step 5 :** commit `feat(regles): Naya propose une règle quand un post Metricool remplace le sien`.

### Task 7 : Planificateur, interrupteur, câblage base

**Files :**
- Create : `server/services/metricool/suivi/interrupteur.ts`, `server/services/metricool/suivi/planificateur.ts`, `server/services/metricool/suivi/deps.ts`, `planificateur.test.ts`
- Modify : `server/index.ts` (`demarrerTachesDeFond`, :233-290)

**Interfaces :**
- Consumes : Tasks 1, 4, 5, 6 ; `storage.mettreALaCorbeille`, `storage.restaurerContenu`, `storage.createPendingMessage` (storage.ts:5408).
- Produces : `suiviMetricoolActifPour(userId: string): boolean` ; `doitTourner(maintenant: Date, dernier: Date | null): boolean` (vrai si heure Paris ∈ {8,13,19} et pas déjà tourné cette heure-là) ; `tourSuiviMetricool(deps: DepsSuivi, maintenant?: Date): Promise<void>` ; `scheduleSuiviMetricool(): void` (setInterval 60 min + premier passage à 120 s, verrou `tourEnCours`) ; `lancerTourPour(userId: string): Promise<RapportTour>` (pour le premier tour manuel de la mise en route).
- [ ] **Step 1 : tests qui échouent** : `doitTourner` (7 h 59 non, 8 h 05 oui, 8 h 40 déjà tourné non, 13 h oui) ; tour : utilisatrice hors interrupteur ignorée ; lecture refusée → aucune écriture (Review Focus 1) ; lecture OK → insertions avec `origine "metricool"`, `autoPost false`, `projectId` de la marque, `postStatus` `posted`+`publishedAt` si PUBLISHED, `failed` si ERROR (rien d'autre) ; `reels_essai_jour` réécrit ; rapprochement tenté seulement pour les insérés non-essai ; deux tours simultanés → le second sort (verrou) et un conflit d'index unique est ignoré sans planter (Review Focus 4).
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter ; deps réelles dans `deps.ts` (Drizzle, `connexions_metricool`, upsert `onConflictDoNothing` sur l'index unique). **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(metricool): suivi des posts programmés trois fois par jour`.

### Task 8 : Comptes sans double compte

**Files :**
- Modify : `server/services/fil/presence-deps.ts` (`postsExternes` :44), `server/services/campagne/rythme.ts` si une lecture Metricool en direct s'y ajoute à `content`
- Test : `server/services/fil/presence.test.ts`, `server/services/campagne/budget/budget.test.ts`

**Interfaces :**
- Consumes : `suiviMetricoolActifPour` (Task 7).
- [ ] **Step 1 : tests qui échouent** : `sourcesDeLaSemaine` compte une ligne externe source (sourceId null) et pas sa déclinaison ; présence : interrupteur allumé → `postsExternes` rend `[]` (les posts sont déjà dans `content`) ; éteint → inchangé.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter (`estSource` n'a pas à changer si les déclinaisons portent `sourceId`). **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(rythme): les posts écrits hors de Naya comptent une fois`.

### Task 9 : Atelier — carte « écrit hors de Naya », choix du remplacement, ligne des Reels d'essai

**Files :**
- Modify : `shared/atelier-board.ts` (`PostBoard` :10), `server/routes-atelier.ts` (GET /api/atelier/:semaine, :115+), `client/src/pages/atelier/v2/CarteBoard.tsx`, `client/src/pages/atelier/v2/Board.tsx`, `client/src/locales/fr.ts`, `client/src/locales/en.ts`
- Create : route `POST /api/atelier/externe/:id/remplace` (dans `server/routes-atelier.ts`), tests de route
- Test : tests existants de `shared/atelier-board` et de routes-atelier

**Interfaces :**
- Produces : `PostBoard.externe?: boolean`, `PostBoard.aConfirmer?: Array<{ id: number; titre: string; jour: string }>` ; réponse semaine + `essaisParJour: Record<string, number>` ; `POST /api/atelier/externe/:id/remplace` body `{ contentId: number | null }` → applique `appliquer` (Task 5) ou pose `rapprochement: "aucun"` ; 404 si le post n'est pas à elle.
- [ ] **Step 1 : tests qui échouent** : la semaine marque `externe: true` ; un `a_confirmer` porte ses candidats ; `essaisParJour` lu dans `reels_essai_jour` ; la route refuse un post d'une autre utilisatrice (404) et un `contentId` hors candidats (400).
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. Carte externe : puce « écrit hors de Naya » (modèle : puce « Essai », CarteBoard.tsx:36-39), pas d'édition, pas de bouton Publier, lien « Ouvrir dans Metricool » ; bloc « Remplace un de mes posts ? » + candidats + « Aucun » quand `aConfirmer` ; sous chaque jour avec essais : « {{count}} Reels d'essai » (pluriel i18n).
- [ ] **Step 4 :** PASS + `client/src/locales/jsx-guard.test.ts` PASS ; captures web de la semaine (une carte externe, un choix à confirmer, la ligne des essais) relues avant de livrer.
- [ ] **Step 5 :** commit `feat(atelier): posts écrits hors de Naya dans la semaine`.

### Task 10 : L'assistant sait ce qui est externe

**Files :**
- Modify : `server/services/agent/outils/lecture.ts` (`consulter_metricool` :414), `server/services/agent/consignes.ts` (REGLES_AGENT, ligne « Contenu et campagnes »)
- Test : `server/services/agent/consignes.test.ts`, test de `lecture.ts`

- [ ] **Step 1 : tests qui échouent** : la consigne contient « Reels d'essai de news (#ReadingRoom) ne comptent pas » ; `consulter_metricool` rend, pour un projet suivi, la liste des posts externes de la semaine (titre, jour, réseau, remplacé ou non) et le nombre de Reels d'essai à part.
- [ ] **Step 2 :** FAIL. **Step 3 :** implémenter. **Step 4 :** PASS, puis suite complète `DATABASE_URL=… npx vitest run` → tout vert, `npx tsc --noEmit` → 0.
- [ ] **Step 5 :** commit `feat(agent): Naya distingue les posts écrits hors de Naya et les Reels d'essai`.
