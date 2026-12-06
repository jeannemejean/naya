# Atelier v2 (board, ce qui marche, envies) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer, sous l'interrupteur `ATELIER_V2_USERS`, l'atelier liste+éditeur par un board de production par étape, avec quatre chiffres expliqués, « Ce qui marche » calculé depuis Metricool, « Ce que Naya a retenu » et « Tes envies » (essais de 3 semaines dans le budget).

**Architecture:** Le board est calculé côté client par une fonction pure partagée (`shared/atelier-board.ts`) à partir de la réponse enrichie de `GET /api/atelier/:semaine`. « Ce qui marche » est un calcul pur serveur (`server/services/atelier/ce-qui-marche.ts`) sur les stats par post Metricool rapprochées des posts de Naya. Les essais vivent dans une table `essais` ; `ecrireSemaine` les reçoit comme candidats de priorité `essai`.

**Tech Stack:** Express, Drizzle (Neon), React + React Query, wouter, Tailwind, vitest, i18next.

**Spec:** `docs/superpowers/specs/2026-12-06-atelier-board-design.md`

## Global Constraints

- Interrupteur `ATELIER_V2_USERS` (liste d'ids, + fil actif) ; hors liste, l'atelier actuel inchangé. Essais seulement si `budgetProductionActifPour` aussi.
- Toute lecture/écriture porte le `userId` ; Metricool lu, jamais écrit.
- Jamais de test d'une fonction tournée vers l'extérieur par la file globale de la base de prod.
- Textes d'interface dans `client/src/locales/{fr,en}.ts` (garde JSX `jsx-guard.test.ts`).
- Cibles tactiles ≥ 44 px, focus visible, couleurs `--v2-*`.
- Une seule migration (0065).
- « Ce qui marche » : aucun appel à l'IA ; ≥ 3 posts par groupe ; ✓ si ≥ 1,5 × la moyenne du projet, ✕ si ≤ 0,5 × ; au plus 2 ✓ et 2 ✕ ; engagement = interactions / portée.
- Essai : 3 semaines, 1 contenu/semaine, priorité `essai`, plafond `max` la semaine d'un essai en cours, jamais au-delà ; pas de déclinaison.
- Rien ne se lance, ne se retient, ne se garde ni ne s'arrête sans un clic de l'utilisatrice.

## Review Focus

1. Projet sans Metricool, ou Metricool illisible : le bloc « Ce qui marche » le dit ; jamais de 0 ni de constat (test Task 4).
2. Agence (budget {1,2}) avec un essai et une campagne la même semaine : exactement 2 sources, l'essai d'abord (test Task 6).
3. Reel validé (« Tout valider ») dont « Tourner » est ouverte : colonne « À tourner » avec la pastille « texte validé » (test Task 2).
4. Déclinaison dont la source est dans une autre semaine : carte à part, pas perdue (test Task 2).
5. Envie dite un vendredi : l'essai commence le lundi qui suit la semaine déjà écrite ; projet LinkedIn seul : la carte prévient « bilan sans chiffres » (tests Task 5).

---

### Task 1: Schéma, migration 0065, interrupteur, posts d'essai rédigés par Naya

**Files:**
- Modify: `shared/schema.ts` (table `essais`, `content.essaiId`, `userPreferences.constatsMasques`)
- Create: `migrations/0065_*.sql` (via `npx drizzle-kit generate`)
- Modify: `server/services/fil/interrupteur.ts`, `shared/atelier.ts`, `server/services/apparence.ts`
- Test: `server/services/fil/interrupteur.test.ts`, `shared/atelier.test.ts`, `server/services/apparence.test.ts`

**Interfaces:**
- Produces: table `essais` { id serial, userId text notNull, projectId int notNull FK projects cascade, envie text notNull, titre text notNull, format text notNull, reseau text notNull, pilier text null, consigne text notNull, statut text notNull default 'propose' (`propose|en_cours|bilan|garde|arrete|annule`), lundiDebut date null, semaines int notNull default 3, reprendDe int null, bilan jsonb null, createdAt, updatedAt } ; types `Essai`, `InsertEssai`.
- Produces: `content.essaiId` int null FK essais set null ; `userPreferences.constatsMasques` jsonb null (`Record<string, string>` clé → date ISO de fin de masquage).
- Produces: `atelierV2ActifPour(userId, env?) : boolean` (env `ATELIER_V2_USERS` + `filActifPour`).
- Produces: `doitRedigerAutomatiquement(p)` vrai aussi si `p.essaiId != null` ; `etatPost(p)` traite `essaiId != null` comme `campaignId != null` (post à rédiger tant que la consigne est vide).

- [ ] **Step 1: Tests qui échouent**
  - `atelierV2ActifPour` : vrai pour un id listé dont le fil est actif ; faux sinon (même forme que les tests d'`accueilV2ActifPour`).
  - `doitRedigerAutomatiquement({ campaignId: null, tendanceProjetId: null, essaiId: 4 })` → `true`.
  - `etatPost({ campaignId: null, essaiId: 4, body: "Décrypter la campagne Noël de Jacquemus", consigne: null })` → `"a_rediger"`.
  - apparence : `constatsMasques` invalide (pas un objet de chaînes) est retiré ; `{ "format:reel:eviter": "2027-01-05" }` est gardé.
- [ ] **Step 2:** `npx vitest run server/services/fil/interrupteur.test.ts shared/atelier.test.ts server/services/apparence.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter ; ajouter `essaiId` aux types d'entrée d'`etatPost`/`doitRedigerAutomatiquement` (et à la lecture `PostARediger` de `redaction.ts` si elle sélectionne les colonnes) ; `npx drizzle-kit generate` → `0065_*.sql` (relire : 1 CREATE TABLE, 2 ADD COLUMN, rien de supprimé).
- [ ] **Step 4:** mêmes tests → PASS ; `npx tsc --noEmit` → 0 erreur.
- [ ] **Step 5:** Commit `feat(atelier): essais, posts d'essai rédigés par Naya, interrupteur ATELIER_V2_USERS`.

### Task 2: Le board, calcul pur partagé

**Files:**
- Create: `shared/atelier-board.ts`, `shared/atelier-board.test.ts`

**Interfaces:**
- Consumes: `EtatPost` (`shared/atelier.ts`).
- Produces:
```ts
export type ColonneBoard = "a_ecrire" | "a_tourner" | "au_montage" | "pret";
export type TacheVideo = { id: number; completed: boolean } | null;
export interface PostBoard {
  id: number; titre: string; platform: string; postFormat: string | null; scheduledFor: string;
  projectId: number | null; etat: EtatPost; manques: string[]; sourceId: number | null; essaiId: number | null;
  tourner: TacheVideo; monter: TacheVideo; regle: string | null; enRedaction?: boolean;
}
export interface CarteBoard { post: PostBoard; declinaisons: PostBoard[]; pastille: "naya_redige" | "a_relire" | "pret_a_valider" | "texte_a_relire" | "texte_valide" | null }
export interface Board { colonnes: Record<ColonneBoard, CarteBoard[]>; publies: CarteBoard[] }
export function colonneDuPost(p: PostBoard): ColonneBoard | "publie";
export function boardDeLaSemaine(posts: PostBoard[], projet: number | "tout"): Board;
export function ordreDuBoard(b: Board): number[]; // ids dans l'ordre d'affichage (j/k)
export interface ChiffresBoard { aTourner: number; aValider: number; aValiderAvant: string | null } // jour YYYY-MM-DD du plus proche
export function chiffresDuBoard(posts: PostBoard[], projet: number | "tout"): ChiffresBoard;
```
- Règles : `publie` → `publies` ; `tourner` ouverte → `a_tourner` ; sinon `monter` ouverte (et `tourner` faite ou absente) → `au_montage` ; sinon `valide` → `pret` ; sinon `a_ecrire`. Déclinaison (`sourceId` dont la source est dans la liste) imbriquée sous sa source, quelle que soit sa propre colonne ; sinon carte à part. Tri par `scheduledFor` dans chaque colonne. Pastille : `a_ecrire` → `naya_redige` si `enRedaction`, `pret_a_valider` si brouillon sans manque, `a_relire` sinon ; colonnes vidéo → `texte_valide` si `valide`, `texte_a_relire` sinon ; `pret` → null. `aValider` = brouillons sans manque (toutes colonnes) ; `aValiderAvant` = le plus proche `scheduledFor` de ceux-là.

- [ ] **Step 1: Tests qui échouent** (`shared/atelier-board.test.ts`)
  - `reel validé avec Tourner ouverte → a_tourner, pastille texte_valide` (Review Focus 3).
  - `Tourner faite, Monter ouverte → au_montage`.
  - `carrousel brouillon sans manque → a_ecrire, pastille pret_a_valider`.
  - `déclinaison LinkedIn imbriquée sous sa source Instagram` ; `déclinaison dont la source est hors semaine → carte à part` (Review Focus 4).
  - `publié → publies, pas dans les colonnes`.
  - `filtre projet 15 → seuls les posts du projet 15`.
  - `chiffresDuBoard` : 2 brouillons sans manque (mar., jeu.) + 1 avec manque → `{ aValider: 2, aValiderAvant: "<mardi>" }`, `aTourner` = nombre de cartes `a_tourner`.
  - `ordreDuBoard` : colonnes dans l'ordre a_ecrire, a_tourner, au_montage, pret ; déclinaisons juste après leur source.
- [ ] **Step 2:** `npx vitest run shared/atelier-board.test.ts` → FAIL (module absent).
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(atelier): board de production calculé (étapes depuis les tâches Tourner/Monter)`.

### Task 3: La semaine enrichie et les chiffres serveur

**Files:**
- Modify: `server/routes-atelier.ts` (`vuePost`, `GET /api/atelier/:semaine`, nouvelle `GET /api/atelier-v2/actif`)
- Create: `server/services/atelier/chiffres.ts` (+ test)
- Modify: `client/src/pages/atelier/api.ts` (types)
- Test: `server/routes-atelier.test.ts`, `server/services/atelier/chiffres.test.ts`

**Interfaces:**
- Consumes: `atelierV2ActifPour` (Task 1), `PostBoard` (Task 2), `budgetProductionActifPour`, `budgetValide`, `sourcesDeLaSemaine`, `plafondDeLaSemaine` (`campagne/budget/budget.ts`).
- Produces: chaque `PostAtelier` gagne `sourceId: number | null`, `essaiId: number | null`, `tourner: TacheVideo`, `monter: TacheVideo` (tâches non archivées du même `contentId` dont le titre commence par `Tourner — ` / `Monter — `, une seule lecture groupée par semaine). `DonneesAtelier` gagne `v2?: { budget: { sources: number; plafond: number } | null; publiesParProjet: { projectId: number | null; n: number }[]; projets: { id: number; nom: string; budget: boolean }[] }` (seulement si `atelierV2ActifPour`).
- Produces: `budgetDeLaSemaine(projets: { id: number; budget: unknown; essaiEnCours: boolean }[], posts: { projectId: number | null; scheduledFor: Date | string | null; sourceId: number | null; platform: string | null }[], lundi: string, projet: number | "tout"): { sources: number; plafond: number } | null` (pur ; null si aucun projet filtré n'a de budget valide ; plafond via `plafondDeLaSemaine` avec `essaiEnCours`).
- Produces: `GET /api/atelier-v2/actif` → `{ actif: boolean }` (aucune lecture en base).

- [ ] **Step 1: Tests qui échouent**
  - `budgetDeLaSemaine` : projet 15 {1,2} sans essai, 1 source → `{ sources: 1, plafond: 1 }` ; avec `essaiEnCours: true` → plafond 2 ; « tout » avec 16 {2,2} + 15 {1,2} → plafond 3 ; aucun budget → `null`.
  - route : un post vidéo avec tâche « Tourner — X » ouverte du même `contentId` → `tourner: { id, completed: false }` ; tâche d'un autre utilisateur jamais lue (le stockage est appelé avec le `userId`) ; `v2` absent hors interrupteur.
  - `GET /api/atelier-v2/actif` → `{ actif: false }` hors liste, `{ actif: true }` dans la liste.
- [ ] **Step 2:** `npx vitest run server/routes-atelier.test.ts server/services/atelier/chiffres.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter ; `publiesParProjet` = posts `publishedAt` ≥ 1er du mois (Paris), groupés par projet ; le client somme selon le filtre. `budget` est calculé pour « tout » ; le client rappelle la route avec `?projet=` quand le filtre change (la clé de requête inclut le projet).
- [ ] **Step 4:** → PASS ; tsc 0.
- [ ] **Step 5:** Commit `feat(atelier): semaine enrichie (étapes vidéo, sources, budget, publiés du mois)`.

### Task 4: « Ce qui marche », calcul pur

**Files:**
- Create: `server/services/atelier/ce-qui-marche.ts`, `server/services/atelier/ce-qui-marche.test.ts`

**Interfaces:**
- Consumes: `StatPostMc` (`metricool/client.ts`).
- Produces:
```ts
export type PostNaya = { id: number; platform: string; postFormat: string | null; pillar: string | null; essaiId: number | null; scheduledFor: string; body: string };
export type Mesure = { reseau: string; format: string; pilier: string | null; essaiId: number | null; engagement: number; publieLe: string };
export function normaliserDebut(texte: string): string; // 40 premiers caractères, minuscules, sans accents, emoji ni espaces multiples
export function rapprocher(stats: StatPostMc[], posts: PostNaya[]): Mesure[]; // même jour Paris + réseau + normaliserDebut ; sinon format = "reel" (instagram_reels) / "post" ; ignore portée null ou 0, interactions null
export type GroupeConstat = { dimension: "format" | "pilier" | "reseau" | "essai"; valeur: string };
export type Constat = { cle: string; sens: "suivre" | "eviter"; groupe: GroupeConstat; n: number; engagement: number; moyenne: number; comparaison: { libelle: string; engagement: number } | null };
export function constats(mesures: Mesure[], masques: Record<string, string>, aujourdhui: string): Constat[];
export type EtatCeQuiMarche = { statut: "ok"; mesures: number; constats: Constat[] } | { statut: "pas_assez"; mesures: number } | { statut: "illisible" } | { statut: "non_connecte" };
export function etatCeQuiMarche(stats: StatPostMc[] | "illisible" | "non_connecte", posts: PostNaya[], masques: Record<string, string>, aujourdhui: string): EtatCeQuiMarche;
```
- `cle` = `${dimension}:${valeur}:${sens}` ; masqué si `masques[cle] > aujourdhui`. `comparaison` : pour un ✓/✕ de format, le format le plus mesuré parmi les autres (≥ 3 posts), sinon null. `pas_assez` dès qu'il n'y a aucun constat, avec le nombre de mesures.

- [ ] **Step 1: Tests qui échouent**
  - `3 reels à 6 %, 3 carrousels à 2 %, 3 images à 2 % → ✓ format reel (n 3, engagement 0,06, moyenne ≈ 0,0333, comparaison { libelle: "carousel", engagement: 0,02 })` ; aucun ✕ (2 % = 0,6 × la moyenne, au-dessus de 0,5).
  - `groupe de 2 posts très au-dessus → aucun constat` (seuil 3).
  - `au plus 2 ✓ et 2 ✕, plus grands écarts d'abord`.
  - `constat masqué jusqu'au 2027-01-05 → absent le 2026-12-20, présent le 2027-01-06`.
  - `rapprocher` : même jour + « Décrypter la campagne… » avec accents/emoji différents → format du post Naya (`carousel`) ; jour différent → format Metricool.
  - `etatCeQuiMarche("illisible", …) → { statut: "illisible" }` ; `"non_connecte"` idem ; stats vides → `pas_assez` avec `mesures: 0` (Review Focus 1).
- [ ] **Step 2:** `npx vitest run server/services/atelier/ce-qui-marche.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(atelier): ce qui marche, constats chiffrés sans IA`.

### Task 5: Essais, logique pure, stockage, formulation, routes

**Files:**
- Create: `server/services/essais/pur.ts` (+ test), `server/services/essais/stockage.ts`, `server/services/essais/formuler.ts` (+ test), `server/routes-essais.ts` (+ test)
- Modify: `server/routes.ts` (enregistrer après `registerAccueilRoutes`)

**Interfaces:**
- Consumes: table `essais` (Task 1), `lundiAEcrire`, `lundiDe`, `Mesure` (Task 4), `proposerHorsConversation` (`agent/propositions.ts`).
- Produces (pur) :
```ts
export function lundiDeDebut(aujourdhui: string): string; // lundiAEcrire(aujourdhui) ? lundi + 7 de celui-ci : lundi suivant
export function essaiActifSemaine(e: { statut: string; lundiDebut: string | null; semaines: number }, lundi: string): boolean;
export function bilanDu(e: { lundiDebut: string; semaines: number }, posts: { publishedAt: string | null; scheduledFor: string }[], aujourdhui: string): boolean; // 3 publiés depuis ≥ 7 j, ou fin prévue + 7 j dépassée
export type BilanEssai = { publies: number; prevus: number; engagement: number | null; moyenne: number | null; verdict: "mieux" | "pareil" | "moins" | "sans_chiffres" };
export function bilanEssai(mesuresEssai: Mesure[], mesuresProjet: Mesure[], publies: number, prevus: number): BilanEssai; // mieux ≥ 1,2×, moins ≤ 0,8×
export function reseauDeLEssai(comptes: string[], propose: string | null): { reseau: string; mesurable: boolean } | null; // instagram > tiktok > proposé > premier
```
- Produces (formulation) : `proposerEssai(userId: string, projectId: number, envie: string, deps?: DepsEssai): Promise<{ essai: Essai; mesurable: boolean } | { erreur: "projet" | "budget_inactif" | "ia" }>` — un appel IA (schéma zod `{ titre ≤ 80, format ∈ carrousel|reel|image|texte, pilier: string|null (parmi les piliers du projet), consigne ≤ 600, reseau: string|null }`), insère `statut: 'propose'`.
- Produces (routes, `isAuthenticated`, 404 si pas à l'utilisatrice, 403 si interrupteur ou budget inactif) :
  - `GET /api/essais?projet=` → `Essai[]` (non annulés, récents d'abord)
  - `POST /api/essais` `{ projectId, envie }` → `{ essai, mesurable }`
  - `PATCH /api/essais/:id` `{ titre?, consigne?, reseau? }` (seulement `propose`)
  - `POST /api/essais/:id/lancer` → `statut en_cours`, `lundiDebut = lundiDeDebut(aujourd'hui Paris)`
  - `POST /api/essais/:id/annuler` (seulement `propose`)
  - `POST /api/essais/:id/bilan` `{ choix: "garder" | "adapter" | "arreter", consigne? }` (seulement `bilan`) : garder → `statut garde` + `proposerHorsConversation(userId, "retenir_regle", { projetId, texte: "Continuer : " + titre, sens: "suivre" }, now)` renvoyée ; adapter → `statut arrete` + nouvel essai `en_cours`, `reprendDe`, consigne fournie (obligatoire), `lundiDebut = lundiDeDebut` ; arrêter → `statut arrete`.

- [ ] **Step 1: Tests qui échouent**
  - `lundiDeDebut("2026-12-11")` (vendredi) → `"2026-12-21"` ; `lundiDeDebut("2026-12-08")` (mardi) → `"2026-12-14"` (Review Focus 5).
  - `essaiActifSemaine` : en_cours depuis 2026-12-14, 3 semaines → vrai pour 14, 21, 28 déc., faux pour 4 janv. et 7 déc. ; `propose` → faux.
  - `bilanDu` : 3 publiés, le dernier il y a 6 j → faux ; 7 j → vrai ; 2 publiés et fin prévue + 7 j dépassée → vrai.
  - `bilanEssai` : essai 5 %, projet 3 % → `mieux` ; aucune mesure d'essai → `sans_chiffres`.
  - `reseauDeLEssai(["linkedin"], null)` → `{ reseau: "linkedin", mesurable: false }` (Review Focus 5) ; `(["linkedin","instagram"], "linkedin")` → instagram, mesurable.
  - `proposerEssai` avec IA simulée : pilier hors liste → `pilier: null` ; budget inactif → `{ erreur: "budget_inactif" }` sans appel IA.
  - routes : essai d'un autre utilisateur → 404 ; `PATCH` sur `en_cours` → 409 ; `bilan` « adapter » sans consigne → 400 ; « garder » appelle `proposerHorsConversation` avec `sens: "suivre"`.
- [ ] **Step 2:** `npx vitest run server/services/essais server/routes-essais.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter (deps injectables comme `routes-accueil`).
- [ ] **Step 4:** → PASS ; tsc 0.
- [ ] **Step 5:** Commit `feat(essais): envies en essais de 3 semaines, formulées par Naya, lancées avec accord`.

### Task 6: Les essais prennent leur place dans l'écriture de la semaine ; bilans

**Files:**
- Modify: `server/services/campagne/budget/ecrire-semaine.ts`, `ecrire-semaine-deps.ts`, `ecrire-semaine.test.ts`
- Create: `server/services/essais/bilans.ts` (+ test)
- Modify: l'appelant quotidien de `ecrireSemainesCourantes` (le passage du matin) pour appeler aussi `passerBilansEssais`

**Interfaces:**
- Consumes: `essaiActifSemaine`, `bilanDu`, `bilanEssai` (Task 5), `etatCeQuiMarche`/`rapprocher` (Task 4).
- Produces: `DepsSemaine` gagne `essaisDeLaSemaine(userId, projectId, lundi): Promise<{ id: number; titre: string; consigne: string; format: string; reseau: string; pilier: string | null }[]>` (en cours, actifs ce lundi, sans post déjà placé ce lundi) et `placerEssai(userId, projectId, essai, lundi, apartirDe): Promise<number | null>` (crée un post `essaiId`, `campaignId` null, `body` = consigne, `title` = titre, `platform` = réseau, `postFormat` du format, au premier jour libre ≥ `apartirDe` de la semaine à l'heure du projet comme `placerPostsCampagne` ; null si aucun jour).
- Produces: `placesRestantes(budget, campagnes, posts, lundi, essaiEnCours = false)` (nouveau paramètre ; l'appelant passe `essais.length > 0`).
- Produces: `passerBilansEssais(userId: string, aujourdhui: string, deps?: DepsBilans): Promise<number>` → passe en `bilan` (avec `bilan` jsonb) les essais `en_cours` dont `bilanDu` est vrai ; renvoie le nombre.
- Règle d'ordre : dans `ecrireSemaineSeule`, un projet sans campagne mais avec un essai n'est plus sauté ; les essais sont placés avant `choisirPieces` et consomment `places` (une place par essai) ; les campagnes prennent le reste.

- [ ] **Step 1: Tests qui échouent**
  - `agence {1,2}, 1 essai + 1 campagne avec 2 pièces → 1 post d'essai + 1 source de campagne (2 au total)` (Review Focus 2).
  - `projet sans campagne active avec un essai → le post d'essai est placé`.
  - `essai déjà placé ce lundi → pas de second post`.
  - `projet {2,2} sans essai → plafond habituel inchangé (régression)`.
  - `passerBilansEssais` : essai dont les 3 posts sont publiés depuis 8 j → statut `bilan`, `bilan.verdict` rempli ; Metricool illisible → `verdict: "sans_chiffres"`, jamais d'erreur.
- [ ] **Step 2:** `npx vitest run server/services/campagne/budget server/services/essais/bilans.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** → PASS ; suite complète `npx vitest run > .superpowers/sdd/atelier-board/suite.txt 2>&1; tail -5` → tout vert.
- [ ] **Step 5:** Commit `feat(essais): une place par semaine dans le budget, bilan à la fin`.

### Task 7: Routes « Ce qui marche », retenir/masquer, ligne d'accueil du bilan

**Files:**
- Create: `server/services/atelier/ce-qui-marche-deps.ts`, `server/routes-ce-qui-marche.ts` (+ test)
- Modify: `server/services/metricool/releve.ts` (export `statsDuProjet`), `server/services/accueil/lignes.ts` (+ test), `shared/accueil.ts`, `client/src/pages/aujourdhui/v2/AccueilV2.tsx` (ou là où `onLigne` est traité), `server/routes.ts`

**Interfaces:**
- Consumes: `etatCeQuiMarche` (Task 4), `proposerHorsConversation`, `statsPostsMetricool`.
- Produces: `statsDuProjet(userId, projectId, depuis: Date, maintenant: Date, deps?): Promise<StatPostMc[] | "illisible" | "non_connecte">` (marques Metricool reliées au projet ; instagram, instagram_reels, tiktok ; cache 20 min par userId+projectId).
- Produces: `GET /api/atelier/ce-qui-marche?projet=<id|tout>` → `{ blocs: { projectId: number; nom: string; etat: EtatCeQuiMarche; linkedin: boolean }[] }` (un bloc par projet filtré ayant des posts sur 30 jours ou une connexion ; `linkedin` vrai si le projet publie sur LinkedIn).
- Produces: `POST /api/atelier/constats/retenir` `{ projetId, cle }` → recalcule le constat côté serveur (jamais le texte du client), puis `proposerHorsConversation(userId, "retenir_regle", { projetId, texte, sens }, now)` → `PropositionVue` ; 404 si le constat n'existe plus.
- Produces: `POST /api/atelier/constats/masquer` `{ cle }` → `constatsMasques[cle] = aujourd'hui + 30 j`.
- Produces: `ActionLigne` gagne `{ kind: "lien"; href: string }` ; `EntreeLignes.essaisEnBilan: { id: number; titre: string }[]` → ligne `Répondre à Naya : bilan de ton essai « titre »`, `href: "/atelier#envies"`, genre question, 2 min.
- Texte d'un constat retenu (gabarit) : ✓ format → « Faire plus de {format} : ils font {x} % d'engagement contre {moyenne} % en moyenne. » ; ✕ → « Faire moins de {format} : … ». Même gabarit pour pilier / réseau.

- [ ] **Step 1: Tests qui échouent**
  - lignes : `essaisEnBilan: [{ id: 3, titre: "Carrousels décryptage" }]` → une ligne `{ cle: "essai-3", titre: "Répondre à Naya : bilan de ton essai « Carrousels décryptage »", action: { kind: "lien", href: "/atelier#envies" } }`.
  - route retenir : `cle` inconnue → 404 sans appel à `proposerHorsConversation` ; `cle` valide → appel avec `sens` du constat.
  - route ce-qui-marche : connexion absente → bloc `etat.statut === "non_connecte"` ; projet d'un autre utilisateur → 404.
- [ ] **Step 2:** `npx vitest run server/routes-ce-qui-marche.test.ts server/services/accueil/lignes.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter ; client accueil : une ligne `lien` navigue vers `href`.
- [ ] **Step 4:** → PASS ; tsc 0.
- [ ] **Step 5:** Commit `feat(atelier): routes ce qui marche, retenir avec accord, bilan d'essai à l'accueil`.

### Task 8: L'écran atelier v2

**Files:**
- Create: `client/src/pages/atelier/v2/{AtelierV2.tsx, Tuiles.tsx, Board.tsx, CarteBoard.tsx, CeQuiMarche.tsx, TesEnvies.tsx, phrase.ts, phrase.test.ts}`, `client/src/lib/atelier-v2.ts`
- Modify: `client/src/pages/atelier/AtelierPage.tsx` (v2 si `useAtelierV2Actif`), `client/src/locales/{fr,en}.ts` (`atelierV2.*`), `client/src/pages/aujourdhui/v2/CartesChiffres.tsx` ou le catalogue (cartes famille « réseaux » : lien « comprendre » vers `/atelier#ce-qui-marche`)

**Interfaces:**
- Consumes: `boardDeLaSemaine`, `chiffresDuBoard`, `ordreDuBoard` (Task 2), `DonneesAtelier.v2` (Task 3), routes essais (Task 5) et ce-qui-marche (Task 7), `EditeurPost`, `CeQueNayaARetenu`, `CarteRetenir`, `POST /api/tasks/:id/toggle`.
- Produces: `useAtelierV2Actif(): boolean | undefined` (`GET /api/atelier-v2/actif`, staleTime 5 min) ; `phraseSemaine(lundi: string, sources: number | null, publications: number, langue: "fr" | "en"): string` → « Semaine du 14 décembre · 3 contenus à produire, 4 publications en tout. ».
- Comportements fixés : filtre en pastilles (projets ayant des posts + « Tout », défaut Tout, `?projet=` dans l'URL) ; 4 tuiles (budget masquée si `v2.budget` null) avec bouton « ? » ouvrant l'explication (Popover) ; board 4 colonnes ≥ 1024 px, sections repliables < 768 px (vides fermées) ; clic carte → `Sheet` côté droit (plein écran au téléphone) contenant `EditeurPost` inchangé ; boutons « Tourné » / « Monté » → toggle de la tâche puis invalidation de la semaine ; « Tout valider » repris tel quel ; rédaction auto (3 en parallèle) reprise d'`AtelierPage` (extraire le hook `useRedactionAuto(posts)` dans `client/src/pages/atelier/useRedactionAuto.ts` et l'utiliser dans les deux écrans) ; j/k suivent `ordreDuBoard` ; colonne droite 320 px : `CeQuiMarche` (id `ce-qui-marche`, « Comprendre tes chiffres » repliable), `CeQueNayaARetenu` (projet = filtre, Tout → null), `TesEnvies` (id `envies`) ; un ancrage `#…` fait défiler jusqu'au bloc.
- `TesEnvies` : champ « J'essaierais bien… » + sélecteur de projet (projets `budget: true`) → `POST /api/essais` → carte (titre, réseau modifiable, consigne modifiable, phrase budget « Ces semaines-là, ton budget passe à ton maximum (N) au lieu de ton habituel (M). », alerte « bilan sans chiffres » si non mesurable) → Lancer / Annuler ; liste en cours (« essai en cours (2 sur 3) ») ; bilan : chiffres + Garder / Adapter (champ consigne) / Arrêter ; « Garder » affiche la `CarteRetenir` renvoyée.

- [ ] **Step 1: Tests qui échouent** : `phrase.test.ts` — `phraseSemaine("2026-12-14", 3, 4, "fr")` → `"Semaine du 14 décembre · 3 contenus à produire, 4 publications en tout."` ; `sources` null → `"Semaine du 14 décembre · 4 publications."` ; 1 contenu → singulier.
- [ ] **Step 2:** `npx vitest run client/src/pages/atelier/v2/phrase.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter les composants et l'i18n.
- [ ] **Step 4:** `npx vitest run client/src/pages/atelier client/src/locales` → PASS (garde JSX comprise) ; tsc 0.
- [ ] **Step 5:** Commit `feat(atelier): écran v2, board, chiffres expliqués, ce qui marche, tes envies`.

### Task 9: Vérification visuelle et essai sur copie

**Files:** aucun fichier produit hors scratchpad (serveur de maquette supprimé après).

- [ ] **Step 1:** Serveur de maquette (client Vite réel + JSON fixes, motif du chantier 2) : semaine avec 1 reel à tourner validé, 1 au montage, 1 carrousel prêt à valider + déclinaison, 1 programmé, 2 publiés ; ce-qui-marche avec 1 ✓ / 1 ✕ et un bloc `non_connecte` ; envies avec 1 proposé, 1 en cours, 1 en bilan. Captures 1440, 820 et 390 px (iframe pour 390). Attendu : 4 colonnes au bureau, colonne droite sous le board en tablette, sections au téléphone, aucun débordement horizontal, panneau d'édition ouvert lisible.
- [ ] **Step 2:** Copie Neon `essai-atelier` de la prod ; scripts dans le dépôt (refus si l'URL ne contient pas l'endpoint de la copie) ; `DATABASE_URL=<copie>`, `ATELIER_V2_USERS`, `CAMPAGNES_BUDGET_USERS`, `NAYA_SANS_TACHES_DE_FOND=1`. Vérifier : `GET /api/atelier/<lundi>` de Jeanne (colonnes cohérentes avec ses tâches Tourner/Monter), `GET /api/atelier/ce-qui-marche?projet=tout` (aucun 0 trompeur, constats crédibles), un essai proposé → lancé → `ecrireSemaine` sur la semaine suivante (agence : 2 sources au plus), puis suppression des lignes de test sur la copie.
- [ ] **Step 3:** Consigner les résultats dans le ledger ; corriger tout défaut par TDD (test rouge d'abord).
