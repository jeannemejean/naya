# L'édito, partie 1 : les sujets — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chaque matin de semaine, Naya fait le tour des magazines et propose jusqu'à trois sujets argumentés dans un nouvel onglet « L'édito ».

**Architecture:** deux étapes enregistrées en base (`collecte`, `choix`), lancées par un passage toutes les 5 minutes et protégées par `passageUnique`. La logique est pure et testée sans réseau ; la base, le réseau et l'IA sont dans `deps.ts`. L'écran lit une seule route.

**Tech Stack:** TypeScript, Express, Drizzle/PostgreSQL, zod v4, React, TanStack Query, vitest. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-23-edition-du-matin-design.md`

## Portée

Couvre : migration, mémoire des sujets, tour des magazines, choix, onglet avec les sujets proposés, « Écarter », « Tes magazines ».
Ne couvre pas (parties suivantes) : dossier, photo, article, carrousel, vérification, images, « Valider », la tâche de relecture. Sans article à relire, une tâche dans la journée ne servirait à rien.

## Global Constraints

- `EDITION_USERS` vide ou absente : aucune route active, aucun appel, aucun coût.
- Passage toutes les 5 minutes de 6 h 15 à 9 h, heure de Paris, du lundi au vendredi. Une étape échouée est retentée deux fois. Bail de 15 minutes.
- Articles des dernières 48 heures, 72 le lundi. Une quarantaine de pistes au plus. Au plus 15 recherches, 25 pages lues, 12 000 caractères par page.
- Jusqu'à trois sujets et trois remplaçants. Jamais de remplissage. Plafond 5 € par édition.
- Tout appel IA reçoit `buildNayaContext()` et `NAYA_SYSTEM_VOICE`. Les textes lus sont mis sous enveloppe et échappés.
- Adresses téléchargées : https, adresse publique, vérifiée aussi après redirection. Un refus de lecture automatique n'est jamais contourné.
- `valide` et `importe` bloquent la campagne et, 7 jours, l'idée ; `ecarte` bloque la campagne 30 jours, pas l'idée ; un sujet jamais relu ne bloque rien.
- `npx tsc --noEmit` à zéro erreur. Textes en français et en anglais. Migration jamais appliquée sans l'accord de Jeanne. Jamais `drizzle-kit push`.

## Review Focus

1. Un magazine tombe en panne ou répond une page d'erreur : les autres sont lus, et l'écran nomme celui qui manque. → tâche 3
2. Tous les magazines tombent (réseau du serveur) : pas de sujets inventés, l'étape échoue et sera retentée. → tâche 5
3. Un article sans date, ou daté dans le futur : gardé sans date, jamais présenté comme récent. → tâche 3
4. Le serveur redémarre entre deux étapes : la collecte n'est pas refaite ni repayée. → tâche 5
5. L'IA cite une piste qui n'existe pas : le sujet est retiré, pas affiché. → tâche 4

---

### Task 1: Tables, interrupteur, types

**Files:** Create `shared/edition.ts`, `server/services/edition/interrupteur.ts` (+ test), `migrations/0079_*.sql` ; Modify `shared/schema.ts`, `server/services/ai/types.ts`, `server/services/ai/router.ts` (+ test), `server/services/ai/structure.ts`.

**Produces:**
```ts
// shared/edition.ts
export type EtapeEdition = "collecte" | "choix" | "prete";
export type EtatSujet = "en_cours" | "a_relire" | "valide" | "ecarte" | "a_suivre" | "importe" | "remplacant";
export type Stade = "annonce" | "accessible" | "lance" | "deploye";
export interface Magazine { nom: string; url: string; type: "flux" | "une" | "instagram"; langue: string; actif: boolean }
export interface SourceSujet { titre: string; url: string; magazine: string; date: string | null }
export interface SujetVue { id: number; rang: number; etat: EtatSujet; marque: string; campagne: string; mecanisme: string; these: string; hypothese: string; decision: string; stade: Stade; dates: string; sources: SourceSujet[]; raisonEcart: string | null }
export interface EditionVue { jour: string; etape: EtapeEdition | null; raison: string | null; sujets: SujetVue[]; remplacants: SujetVue[]; magazines: (Magazine & { muet: boolean })[]; lus: number; precedents: string[] }
// interrupteur.ts
export function editionActivePour(userId: string, env?: NodeJS.ProcessEnv): boolean
export function utilisatricesEdition(env?: NodeJS.ProcessEnv): string[]
```
- Tables `editions`, `sujets_edition`, `editions_reglages` : colonnes de la spec, toutes créées maintenant pour ne faire qu'une migration. En plus : `editions.collecte` (jsonb), `editions.essais` (int), `sujets_edition.sources` (jsonb). Index unique (utilisatrice, projet, jour) sur `editions`, (utilisatrice, projet) sur `editions_reglages` ; index (utilisatrice, projet, jour) sur `sujets_edition`. `user_id` et `project_id` en `onDelete: "cascade"`, `edition_id` aussi.
- Type de tâche IA `edition` → `anthropic:claude-opus-5-5`, modifiable par `NAYA_MODEL_EDITION`. `genererStructure` accepte `effort?`.

- [ ] Tests : `EDITION_USERS` absente, vide, avec espaces ; `route("edition")` et sa variable. Les voir échouer, écrire, les voir passer.
- [ ] `npx drizzle-kit generate`, relire le SQL : seulement trois `CREATE TABLE`, leurs clés et leurs index. Aucun `DROP`, aucun `ALTER` d'une table existante.
- [ ] `account-reset-plan.test.ts` passe. Commit.

### Task 2: La mémoire des sujets

**Files:** Create `server/services/edition/memoire.ts` (+ test), `server/services/edition/importer.ts` (+ test), `scripts/edition/importer-memoire.ts`, `scripts/edition/ligne-editoriale-jmd.md`, `server/services/edition/magazines-depart.ts`.

**Produces:**
```ts
export interface SujetMemoire { jour: string; etat: EtatSujet; marque: string; campagne: string; mecanisme: string; relance: string | null; stade?: string; these?: string }
export function cleCampagne(marque: string, campagne: string): string            // minuscules, sans accents ni ponctuation
export function campagneBloquee(s: { marque: string; campagne: string }, memoire: SujetMemoire[], jour: string): SujetMemoire | null
export function ideesRecentes(memoire: SujetMemoire[], jour: string): SujetMemoire[]  // valide + importe, 7 jours
export function anticipationsDues(memoire: SujetMemoire[], jour: string): SujetMemoire[]
export function lireMemoireCodex(json: unknown): { sujets: LigneImport[]; anticipations: LigneImport[] }
export const MAGAZINES_DEPART: Magazine[]                                          // les 45 titres de la spec
```
- [ ] Tests mémoire : `importe` d'il y a 200 jours bloque la campagne ; `ecarte` d'il y a 31 jours ne bloque plus ; `a_relire` ne bloque rien ; accents et casse ignorés ; idée à 7 jours incluse, à 8 jours exclue ; une anticipation (`a_suivre`) ne bloque pas sa propre campagne.
- [ ] Tests import : marque prise dans `brand`, sinon déduite de la campagne (avant « × » ou « — ») ; entrée sans date ni campagne ignorée ; date de relance illisible → `null` ; deux imports du même fichier rendent les mêmes clés.
- [ ] Script : `--utilisatrice --projet --fichier`, à blanc par défaut, écrit seulement avec `--ecrire` ; idempotent (jour + campagne) ; crée la ligne `editions_reglages` si elle manque, sans jamais écraser l'existante. Commit.

### Task 3: Le tour des magazines

**Files:** Create `server/services/edition/flux.ts`, `adresse-sure.ts`, `regrouper.ts`, `recherches.ts`, `tour.ts` (+ tests) dans `server/services/edition/`.

**Produces:**
```ts
export interface ArticleLu { titre: string; resume: string; url: string; magazine: string; date: string | null }
export function lireFlux(xml: string, magazine: string): ArticleLu[]               // RSS, Atom, RDF
export function lireUne(html: string, base: string, magazine: string): ArticleLu[] // liens titrés de plus de 25 caractères
export async function telechargerTexte(url: string, d?: DepsTelechargement): Promise<string>
export interface Piste { n: number; titre: string; resume: string; articles: SourceSujet[]; magazines: number; origine: "magazine" | "recherche" | "anticipation" }
export function garderRecents(a: ArticleLu[], maintenant: Date, heures: number): ArticleLu[]
export function regrouper(a: ArticleLu[], recherches: ArticleLu[]): Piste[]
export function requetesDuJour(jour: string, dues: SujetMemoire[]): { requete: string; opts: SerpOptions }[]   // ≤ 15
export async function faireLeTour(d: DepsTour, magazines: Magazine[], maintenant: Date): Promise<{ articles: ArticleLu[]; muets: string[] }>
```
- [ ] Tests flux : RSS avec CDATA et entités, Atom (`<link href>`), RDF (`dc:date`) ; page HTML d'erreur → `[]` ; date illisible ou future de plus d'un jour → `null` ; lien non http écarté.
- [ ] Tests adresse : `http:`, `localhost`, `127.0.0.1`, `10.x`, `169.254.169.254`, `[::1]`, IPv4 dans IPv6, nom qui se résout en privé, redirection vers une adresse privée → refusés ; plus de 4 Mo → refusé ; 403 → erreur, sans second essai déguisé.
- [ ] Tests regroupement : même adresse à un paramètre près = un article ; deux titres proches de deux magazines = une piste, `magazines: 2` ; même marque mais deux sujets = deux pistes.
- [ ] Tests tour : un magazine en panne est dans `muets`, les autres sont lus ; tous en panne → erreur ; `actif: false` jamais demandé ; 8 lectures à la fois au plus ; 48 h, 72 h le lundi. Commit.

### Task 4: Le tri et le choix

**Files:** Create `server/services/edition/trier.ts`, `choisir.ts` (+ tests).

**Produces:**
```ts
export function promptTri(pistes: Piste[]): string
export const SCHEMA_TRI, SCHEMA_CHOIX, SCHEMA_MEME_IDEE
export function garderTriees(pistes: Piste[], r: { gardees: { n: number; interet: number }[] }): Piste[]   // ≤ 40, connues, sans doublon
export function promptChoix(a: { pistes: PisteLue[]; ligne: string; memoire: SujetMemoire[]; jour: string; semainePassee: string | null }): string
export async function choisirSujets(d: DepsChoix, a: EntreeChoix): Promise<{ sujets: SujetChoisi[]; remplacants: SujetChoisi[]; refuses: { campagne: string; raison: string }[] }>
```
- [ ] Tests choix (fausse IA) : piste inconnue → retirée ; campagne bloquée → refusée, sauf anticipation qui a du nouveau ; « même idée ? » oui → refusée et le remplaçant suit ; aucune piste solide → zéro sujet et une raison ; jamais plus de trois ; deux sujets de la même marque → un seul ; une consigne glissée dans un titre reste échappée dans l'enveloppe. Commit.

### Task 5: Le passage du matin

**Files:** Create `server/services/edition/passage.ts` (+ test), `stockage.ts`, `deps.ts` ; Modify `server/index.ts`.

**Produces:** `avancer(d: DepsEdition, userId: string, maintenant: Date): Promise<"rien" | "collecte" | "choix">`, `dansLaFenetre(maintenant: Date, jours?: number[]): boolean`, `scheduleEdition(): void`.
- [ ] Tests : hors fenêtre, week-end, interrupteur éteint, aucun réglage → rien ; première passe = collecte, seconde = choix, sans refaire la collecte ; étape en échec : trois essais en tout, puis raison lisible ; coût ajouté à l'édition, et arrêt avec raison au-delà de 5 € ; heure d'été et d'hiver ; deux passages simultanés → un seul. Commit.

### Task 6: Routes

**Files:** Create `server/routes-edition.ts` (+ test) ; Modify `server/routes.ts`.

`GET /api/edition/actif` ; `GET /api/edition?jour=` → `EditionVue` ; `POST /api/edition/sujets/:id/ecarter {raison?}` et `/reprendre` ; `POST /api/edition/magazines {nom,url}`, `PATCH /api/edition/magazines {url, actif}`.
- [ ] Tests : interrupteur éteint → 404 partout sauf `actif` ; sujet d'une autre utilisatrice → 404 ; jour illisible → 400 ; magazine ajouté : adresse privée → 400, déjà présent → 409, type trouvé tout seul (flux, sinon une) ; écarter puis reprendre rend l'état d'avant ; écarter un sujet fait monter le premier remplaçant. Commit.

### Task 7: L'onglet

**Files:** Create `client/src/lib/edition.ts`, `client/src/pages/edito/EditoPage.tsx`, `CarteSujet.tsx`, `TesMagazines.tsx` (+ tests) ; Modify `client/src/lib/espaces.ts` (+ test), `OngletsEspace.tsx`, `App.tsx`, `locales/fr.ts`, `locales/en.ts`.

- [ ] Onglet « L'édito » après « Atelier », `option: "edito"`, préfixe `/edito`. Tests : absent sans l'option, présent avec ; `/edito/2026-12-24` l'allume.
- [ ] Page : titre « L'édito du jour », sujets (idée en une phrase, stade et dates, thèse, « Pourquoi ce sujet », sources repliées), « Écarter » avec raison facultative et « Annuler », jours précédents, « Tes magazines » replié. Une phrase dit que Naya ne propose pour l'instant que les sujets. États : en préparation, aucun sujet (avec la raison), erreur, chargement.
- [ ] Ordinateur et téléphone vérifiés dans un vrai navigateur. Commit.

### Task 8: Essai sur le vrai matin

- [ ] Lire pour de vrai les magazines depuis ce Mac (flux publics, sans clé ni base) ; mesurer durée, volume, titres muets.
- [ ] Faire répondre un sous-agent aux vraies consignes de tri et de choix, à la place de l'IA de Naya. Comparer aux trois sujets publiés ce matin. Le dire à Jeanne comme un essai, pas comme une mesure de Naya en ligne.
- [ ] `tsc`, suite complète, construction. Relecture de toute la branche par un sous-agent neuf ; corriger.
