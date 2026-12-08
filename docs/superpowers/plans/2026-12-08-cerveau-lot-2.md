# Le cerveau — lot 2 : l'objectif propose la prospection et ses vagues

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** à partir du plan validé d'un objectif, Naya propose une « couche prospection ». Cette couche contient :
- les campagnes de prospection : celles qui existent, à rattacher, et les nouvelles ;
- les dates de leurs vagues ;
- de nouvelles pistes.

Jeanne valide cette couche sous la frise. Ensuite, les tâches « Préparer / Valider les messages / Lancer la vague » se placent d'elles-mêmes, et le plan de contenu connaît les vagues à venir.

**Architecture :**
- **Un nouvel outil à valider, `proposer_couche`**, construit avec `outilAValider` comme `proposer_plan` (`server/services/fil/plan.ts:37`). Il est séparé de `proposer_plan`, car celui-ci refuse un objectif qui a déjà des étapes ouvertes (`chaine_en_cours`). Le plan validé n'est donc jamais revalidé.
- **La couche validée est stockée dans `plans_objectif.couche`** (jsonb, migration 0069).
- **Ses tâches sont posées par la fenêtre de placement existante** (`placerFenetre`, `server/services/fil/plan-placement.ts:183`), avec des clés d'occurrence propres.
- **La préparation à J-7 réutilise la routine de sourcing existante** (`routineSourcingPour`, `server/services/routines/ordonnanceur.ts:80`). Une campagne créée par la couche reçoit sa routine en pause, et la routine est activée 7 jours avant la vague. Aucun nouveau circuit de dépense n'est créé.
- **Lancer une vague reste un clic de Jeanne** (`routes-salves.ts:39`).

**Tech Stack :** Express, Drizzle/Neon, React Query, Tailwind, vitest, i18next (fr/en), lucide-react.

**Spec :** `docs/superpowers/specs/2026-12-08-contenu-prospection-design.md`. Le lot 1 est en ligne (def877f) : `server/services/cerveau/*`.

## Global Constraints

- **Rien n'est créé tant que Jeanne n'a pas validé** : ni campagne, ni routine, ni tâche.
- **Une vague ne part jamais seule.** Le jour J, une tâche « Lancer la vague … » est placée le matin (nature prospection). L'envoi passe par le clic existant.
- **La préparation se fait environ 7 jours avant** (`PREPARATION_JOURS = 7`). La routine de sourcing de la campagne est activée à J-7, puis la tâche « Valider les messages de la vague … » est placée à J-2 (`VALIDATION_JOURS = 2`).
- **Aucune nouvelle dépense hors des gardes existantes.** La préparation passe par la routine de sourcing, qui applique `gardeDepense` et les limites de plan.
- **Ce qui existe est respecté :**
  - les campagnes de prospection existantes sont proposées en rattachement, jamais recréées ;
  - aucun post publié, programmé ou écrit n'est touché.
- **Une nouvelle piste porte l'étiquette « piste de Naya » et une phrase de raison.**
  - Elle n'a jamais de vague.
  - Elle crée seulement une tâche « Recherche : … » (nature réflexion).
  - Elle ne peut devenir une campagne qu'à une proposition suivante, une fois cette tâche cochée.
- **Les dates de vague** tombent entre `aujourdhui + 7` et l'échéance du plan, sur un jour travaillé. Au plus une vague par campagne et par semaine.
- **Aucune règle propre à l'Agence JMD.** Le volume d'une vague vient de la cadence du levier prospection du plan (`cadence.min` à `cadence.max` contacts par semaine), ou de 15 contacts par défaut s'il n'y en a pas.
- **i18n fr ET en.** Captures ordinateur et téléphone avant de livrer.
- **Migration additive.** Pas de déploiement pendant un travail de fond. Ne jamais tester l'envoi via la file globale de prod.

## Review Focus

1. **Une vague dont la date tombe un jour non travaillé** (`creerTache` refuse avec une 400) est décalée au jour travaillé suivant, sans perte de la tâche. Ce cas est testé dans la tâche 2.
2. **Une campagne existante supprimée ou mise en pause entre la proposition et la validation** : sa ligne est ignorée à l'exécution, et le reste passe. Ce cas est testé dans la tâche 5.
3. **Une deuxième proposition alors qu'une première attend** répond `deja_en_attente`. Une nouvelle couche validée remplace l'ancienne sans recréer les tâches déjà posées (clés identiques). Ce cas est testé dans les tâches 5 et 6.
4. **Une réponse IA qui invente un id de campagne, une date passée, une date après l'échéance ou plus d'une vague par semaine** voit ces éléments retirés par la normalisation, jamais acceptés. Ce cas est testé dans la tâche 1.
5. **Sur téléphone, la couche proposée** (liste de campagnes, vagues, étiquette de piste) reste lisible à 390 px, sans débord. Ce cas est vérifié en captures dans la tâche 8.

---

### Task 1 : la forme d'une couche, et sa normalisation

**Files :**
- Create: `server/services/cerveau/couche.ts` (PUR)
- Test: `server/services/cerveau/couche.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export const PREPARATION_JOURS = 7; export const VALIDATION_JOURS = 2; export const VOLUME_DEFAUT = 15;
  export type VaguePrevue = { date: string; nombre: number };          // date ISO (jour travaillé), nombre de contacts
  export type CampagneCouche = {
    cle: string;                              // stable : "c<id>" pour une existante, sinon slug du nom
    origine: "existante" | "nouvelle" | "piste";
    prospectionCampaignId: number | null;     // existante : son id ; nouvelle : rempli à l'exécution ; piste : null
    nom: string; cible: string | null; offre: string | null; angle: string | null;
    marche: string | null; langue: "fr" | "en" | null;
    raison: string;                           // une phrase, ≤ RAISON_MAX (lot 1)
    vagues: VaguePrevue[];                    // toujours [] pour une piste
  };
  export type Couche = { proposeeLe: string; campagnes: CampagneCouche[] };
  export function normaliserCouche(brut: unknown, ctx: {
    aujourdhui: string; echeance: string; joursTravailles: (iso: string) => boolean;
    campagnesExistantes: { id: number; nom: string }[]; volume: { min: number; max: number } | null;
  }): Couche;
  ```
- **Règles de normalisation :**
  - Une campagne `existante` dont l'id ne figure pas dans `campagnesExistantes` est retirée.
  - Le `nombre` de contacts est ramené dans `[volume.min, volume.max]`, ou fixé à `VOLUME_DEFAUT` s'il n'y a pas de volume.
  - Une date hors de `[aujourdhui + PREPARATION_JOURS, echeance]` est retirée.
  - Une date tombant un jour non travaillé est avancée au jour travaillé suivant. Si elle dépasse alors l'échéance, elle est retirée.
  - Au plus une vague par semaine ISO et par campagne : la première est gardée.
  - Les vagues d'une `piste` sont vidées.
  - La raison est normalisée comme au lot 1 (une ligne, au plus `RAISON_MAX` caractères). Une campagne sans raison est retirée.
  - `marche` et `langue` passent par `normaliserMarche` et `normaliserLangue` (lot 1).
  - Les doublons de `cle` sont retirés : la première est gardée.

- [ ] **Step 1 : tests.** Chaque test donne une entrée brute et vérifie la sortie.
  - `"une existante inconnue est retirée"`.
  - `"une date passée ou à moins de 7 jours est retirée"` : avec `aujourdhui` = 2026-12-08, une vague le 2026-12-10 est retirée et une le 2026-12-15 est gardée.
  - `"une date après l'échéance est retirée"`.
  - `"un samedi devient le lundi suivant"`.
  - `"deux vagues la même semaine : la première seulement"`.
  - `"une piste n'a jamais de vague"`.
  - `"le nombre suit la cadence du levier (15-20), 15 par défaut"`.
  - `"sans raison : campagne retirée"`.
  - `"langue DE devient null, marché gb devient GB"`.
- [ ] **Step 2 :** `npx vitest run server/services/cerveau/couche.test.ts`. Expected : FAIL (module absent).
- [ ] **Step 3 :** implémenter. Réutiliser `normaliserMarche`, `normaliserLangue` (`prospection-contenu.ts`) et la coupe de la raison. Pour cela, exporter `raisonCourte` depuis `server/services/campagne/budget/pieces.ts`.
- [ ] **Step 4 :** relancer les tests. Expected : PASS.
- [ ] **Step 5 :** commit `feat(cerveau): forme et normalisation de la couche prospection`.

### Task 2 : les tâches d'une couche

**Files :**
- Modify: `server/services/cerveau/couche.ts`
- Test: `server/services/cerveau/couche.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export type TacheCouche = {
    cle: string;               // `couche|${campagne.cle}|${vague.date}|preparer|valider|lancer` ; recherche : `couche|${campagne.cle}|recherche`
    genre: "activer_routine" | "valider" | "lancer" | "recherche";
    date: string;              // jour travaillé
    titre: string; pourquoi: string;
    nature: "prospection" | "reflexion";
    critique: boolean;         // vrai pour « lancer »
    campagneCle: string;
  };
  export function tachesDeLaCouche(couche: Couche, ctx: { aujourdhui: string; joursTravailles: (iso: string) => boolean; jusqua: string }): TacheCouche[];
  ```
- **Pour chaque vague :**
  - `activer_routine` à J-`PREPARATION_JOURS`. Ce n'est pas une tâche pour Jeanne : c'est une action de Naya, voir la tâche 6.
  - `valider` à J-`VALIDATION_JOURS`, avec le titre « Valider les messages de la vague « {nom} » ».
  - `lancer` à J, avec le titre « Lancer la vague « {nom} » ({nombre} contacts) ». Elle est critique.
- **Pour une piste :** une tâche `recherche` au premier jour travaillé après `aujourdhui`, avec le titre « Recherche : {nom} » et le pourquoi « Piste de Naya : {raison} ».
- **Dates :** une date non travaillée recule au jour travaillé précédent pour `valider` et `activer_routine` (ces deux étapes doivent tomber avant la vague). Seules les tâches dont la date est ≤ `jusqua` (la fenêtre de 14 jours) sont rendues.
- **Le pourquoi** de `valider` et de `lancer` reprend la raison de la campagne.

- [ ] **Step 1 : tests.**
  - `"une vague donne activer à J-7, valider à J-2, lancer à J"` : avec une vague le 2026-12-21 (lundi), on attend activer le 2026-12-14, valider le 2026-12-19 reculé au vendredi 2026-12-18, et lancer le 2026-12-21.
  - `"lancer est critique et de nature prospection"`.
  - `"une piste donne une seule tâche de recherche, nature réflexion, pourquoi « Piste de Naya : … »"`.
  - `"hors fenêtre : rien"`.
  - `"les clés sont stables d'un appel à l'autre"`.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer les tests. Expected : PASS.
- [ ] **Step 5 :** commit `feat(cerveau): tâches de la couche (préparer, valider, lancer, recherche)`.

### Task 3 : stockage de la couche

**Files :**
- Modify: `shared/schema.ts`, table `plansObjectif` (l. 1498) : `couche: jsonb("couche").$type<Couche | null>()`. Importer le type depuis `server/services/cerveau/couche.ts` est interdit dans `shared`. Utiliser plutôt `jsonb("couche")` et typer à la lecture.
- Create: `migrations/0069_*.sql`, via `npx drizzle-kit generate`. Il ne doit contenir qu'un seul `ADD COLUMN`.
- Modify: `server/services/fil/plan-deps.ts` (`depsPlan`) : ajouter `ecrireCouche(userId: string, planId: number, couche: Couche): Promise<void>` et `planValideDuGoal(userId: string, goalId: number): Promise<PlanObjectif | null>`.
- Test: un test de `ecrireCouche` en base simulée, au style de `prospection-contenu-deps.test.ts` : la requête filtre sur `userId` et `id`.

- [ ] **Step 1 :** écrire le test. **Step 2 :** le lancer, il doit échouer. **Step 3 :** implémenter, générer la migration et vérifier que le SQL ne contient qu'un ADD COLUMN. **Step 4 :** relancer les tests, puis `npx tsc --noEmit`. Expected : PASS, 0 erreur. **Step 5 :** commit `feat(cerveau): couche validée dans plans_objectif`.

### Task 4 : Naya prépare la couche (IA)

**Files :**
- Create: `server/services/cerveau/preparer-couche.ts`
- Test: `server/services/cerveau/preparer-couche.test.ts`

**Interfaces :**
- Consumes : `normaliserCouche` (T1), `friseDuPlan` et `planPrepareDe` (`methodes/preparer.ts:48`, `fil/plan-placement.ts:173`), `campagnesProspectionDuProjet` (lot 1).
- Produces :
  ```ts
  export type ContexteCouche = {
    objectif: string; echeance: string; aujourdhui: string;
    phases: { numero: number; debut: string; fin: string; etapes: string[] }[];
    levierProspection: { nom: string; cadence: { min: number; max: number } | null } | null;
    campagnes: { id: number; nom: string; cible: string | null; offre: string | null; angle: string | null; marche: string | null; langue: string | null }[];
    dossiers: string[];                 // titres des dossiers de savoir du projet
    pistesExplorees: string[];          // titres des tâches « Recherche : … » cochées
    coucheActuelle: Couche | null;
  };
  export function promptCouche(c: ContexteCouche): string;   // PUR
  export async function preparerCouche(userId: string, goalId: number, maintenant: Date, deps?: DepsCouche): Promise<Couche | { erreur: "sans_plan" | "ia" }>;
  ```
- **Le prompt (en anglais, comme les autres)** demande un JSON `{ "campagnes": [ … ] }` au format `CampagneCouche`, sans `prospectionCampaignId` pour les nouvelles. Il demande aussi :
  - de rattacher d'abord les campagnes existantes ;
  - de répartir les vagues sur les phases du plan, avant l'échéance ;
  - de mettre la conversation au moment où la cible prépare sa saison, quand un dossier le dit ;
  - de proposer au plus 2 nouvelles pistes, avec `origine: "piste"`, sans vague, et une raison qui dit pourquoi elles servent l'objectif ;
  - qu'une piste déjà explorée (`pistesExplorees`) puisse devenir une `nouvelle` campagne avec des vagues ;
  - qu'une raison ne soit jamais générique ;
  - de ne jamais mettre « French voice » comme angle.
- **Les deps :**
  - l'appel IA via `callClaudeWithContext`, `destinataire: "naya"` ;
  - les titres de dossiers via `GET` sur `memory_entries` avec `fil = "savoir"` du projet, titre = partie avant « — », dédupliqué ;
  - les tâches « Recherche : » cochées du `goalId`.

- [ ] **Step 1 : tests.**
  - `"promptCouche nomme l'échéance, les phases, les campagnes existantes avec leur id, les dossiers"`.
  - `"promptCouche limite les pistes à 2 et interdit French voice"`.
  - `"preparerCouche sans plan validé : sans_plan"`.
  - `"preparerCouche normalise la réponse (id inventé retiré)"` : les deps sont simulées, et l'IA rend un JSON avec un id 999.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL. **Step 3 :** implémenter. **Step 4 :** relancer les tests. Expected : PASS. **Step 5 :** commit `feat(cerveau): Naya prépare la couche prospection`.

### Task 5 : l'outil à valider `proposer_couche`

**Files :**
- Create: `server/services/cerveau/outil-couche.ts`
- Modify: `server/services/agent/registre.ts` (l. 57 et l. 65) : enregistrer l'outil et l'ajouter à `HORS_CONVERSATION`.
- Modify: `server/services/fil/etapes.ts:31`, dans `OUTILS_FIL_PROPOSITIONS`.
- Modify: `server/services/accueil/lignes.ts:29`, pour le libellé du matin : « Naya propose la prospection de ton objectif ».
- Modify: `server/routes-fil.ts`.
  - Ajouter `POST /api/fil/objectifs/:id/proposer-couche`. Elle appelle `preparerCouche` puis `proposerHorsConversation(userId, "proposer_couche", { objectifId, planId, couche }, maintenant)`. Elle répond `deja_en_attente` si une proposition `proposer_couche` attend déjà pour cet objectif.
  - Dans `GET /api/fil/propositions` (l. 61), joindre `couche` aux propositions `proposer_couche`.
- Test: `server/services/cerveau/outil-couche.test.ts`

**Interfaces :**
- Consumes : `Couche` (T1), `ecrireCouche` et `planValideDuGoal` (T3), `storage.createProspectionCampaign`, `storage.ensureRoutine(routineSourcingPour(c, now, false))`.
- Produces : `OUTIL_COUCHE`, construit avec `outilAValider<ArgsCouche>` et `selectionnable: true` (une ligne par campagne de la couche). On a `type ArgsCouche = { objectifId: number; planId: number; couche: Couche }`.
- **`apercu`** :
  - Refus `plan_absent` si le plan n'est plus valide.
  - Les changements comptent une ligne par campagne. Le libellé est `« {nom} » · {existante → "rattachée" | nouvelle → "nouvelle campagne" | piste → "piste de Naya"}`. Le `apres` contient les dates des vagues (« 15 févr. (15), 1 mars (15) »), ou « recherche d'abord » pour une piste, suivi de la raison.
  - L'empreinte est `{ table: "plans_objectif", id: planId, champs: { statut: "valide" } }`.
- **`executer(ctx, args, lignesRetenues?)`** :
  - Ne garde que les lignes retenues.
  - **Existante :** relit la campagne. Si elle est absente ou n'est pas `active`, la ligne est ignorée et comptée en échec. Sinon, ses `marche` et `langue` ne sont remplis que s'ils sont vides.
  - **Nouvelle :** `createProspectionCampaign({ userId, projectId: projet de l'objectif, name: nom, status: "active", targetSector: cible, offer: offre, messageAngle: angle, marche, langue, campaignBrief: raison })`, puis `ensureRoutine(routineSourcingPour(campagne, now, false))`, routine EN PAUSE. L'id est écrit dans `prospectionCampaignId`.
  - **Piste :** rien n'est créé côté prospection.
  - Écrit ensuite la couche résultante avec `ecrireCouche`, qui remplace la précédente. Les campagnes d'une ancienne couche absentes de la nouvelle restent intactes en base.
  - Appelle enfin `placerFenetre(userId, planId, now)` (T6).
  - Rend un `BilanExecution`.

- [ ] **Step 1 : tests**, avec des deps simulées.
  - `"apercu : une ligne par campagne, piste étiquetée « piste de Naya »"`.
  - `"apercu : plan remplacé → plan_absent"`.
  - `"executer : une nouvelle campagne est créée avec sa routine en pause"` : `ensureRoutine` est appelée avec `actif: false`.
  - `"executer : une existante mise en pause entre-temps est ignorée, le reste passe"`.
  - `"executer : seules les lignes retenues"`.
  - `"executer : une piste ne crée aucune campagne"`.
  - `"proposer-couche : une proposition en attente → deja_en_attente"`.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL. **Step 3 :** implémenter. **Step 4 :** relancer les tests, puis `npx tsc --noEmit`. Expected : PASS. **Step 5 :** commit `feat(cerveau): proposer et valider la couche prospection`.

### Task 6 : placement des tâches et activation de la routine à J-7

**Files :**
- Modify: `server/services/fil/plan-placement.ts`.
  - Dans `placerFenetre` (l. 183), après les leviers, lire `plan.couche`. Calculer `tachesDeLaCouche(couche, { aujourdhui, joursTravailles, jusqua: aujourdhui + FENETRE_JOURS })`. Pour chaque tâche dont la `cle` n'est pas dans `tachesPlacees` :
    - **`valider`, `lancer` et `recherche`** deviennent une tâche, avec les mêmes champs que les tâches du plan (`source: "plan_rebours"`, `goalId`, `pourquoi`, `critique`, `taskEnergyType = ENERGIE_DE_NATURE[nature]`, `actionData { planId, cle, cerveau: { genre, prospectionCampaignId } }`).
    - **`lancer`** reçoit aussi `actionData.echeanceDure = date`.
    - **`activer_routine`** ne crée pas de tâche. Si la campagne a un `prospectionCampaignId`, il faut appeler `storage.ensureRoutine(routineSourcingPour(c, now, true))` en ne réactivant qu'une routine en pause, sans en créer une seconde. Vérifier comment `ensureRoutine` traite `actif` sur une routine existante. S'il ne met pas `actif` à jour, ajouter `storage.activerRoutine(cibleCle)`. Ensuite, enregistrer la clé dans `plans_objectif.evenements` pour ne pas réactiver après une mise en pause par Jeanne.
- Modify: `server/services/fil/plan-placement-deps.ts`, avec les deps correspondantes.
- Test: `server/services/fil/plan-placement.test.ts`

- [ ] **Step 1 : tests.**
  - `"une couche avec une vague dans 10 jours : valider et lancer posées, avec leurs clés"`.
  - `"un second placement ne recrée rien"` : mêmes clés.
  - `"activer_routine à J-7 réactive la routine une seule fois"` : un second passage, après une mise en pause par Jeanne, ne la réactive pas, puisque la clé est dans `evenements`.
  - `"lancer porte echeanceDure"`.
  - `"une couche nulle ne change rien au placement actuel"`.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL. **Step 3 :** implémenter. **Step 4 :** lancer `npx vitest run server/services/fil server/services/cerveau`. Expected : PASS. **Step 5 :** commit `feat(cerveau): tâches de vague placées, routine activée à J-7`.

### Task 7 : le plan de contenu connaît les vagues à venir

**Files :**
- Modify: `server/services/cerveau/prospection-contenu.ts`.
  - `CampagneProspectionContenu` gagne `prochainesVagues: string[]` (dates ISO à venir, 3 au plus).
  - `ligneCampagne` ajoute « next waves: … ».
  - La règle devient « Carry the theme of the campaign whose next wave is closest; if none is planned, the most recent one. ». C'est le minor différé du lot 1.
- Modify: `server/services/cerveau/prospection-contenu-deps.ts`. `campagnesProspectionDuProjet` lit la couche du plan valide le plus récent des objectifs du projet, et associe les vagues par `prospectionCampaignId`.
- Test: `prospection-contenu.test.ts`, `prospection-contenu-deps.test.ts`

- [ ] **Step 1 : tests.**
  - `"la section nomme les prochaines vagues"`.
  - `"sans vague prévue : la règle retombe sur la plus récente"`.
  - `"les vagues de la couche sont associées à la bonne campagne"`.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL. **Step 3 :** implémenter. **Step 4 :** relancer les tests. Expected : PASS. **Step 5 :** commit `feat(cerveau): le contenu connaît les vagues prévues`.

### Task 8 : l'écran — proposer, voir, valider

**Files :**
- Create: `client/src/pages/aujourdhui/CoucheProspection.tsx`. Il prend `{ couche: Couche; mode: "proposition" | "lecture"; lignes?: Set<number>; onBasculer?(i: number): void }`.
  - Une carte par campagne : nom, étiquette (« rattachée », « nouvelle » ou « piste de Naya » sur fond lilas `#EBDFEA`/`#5B3D5E`), cible, marché et langue, puis les vagues en pastilles de dates (« 15 févr. · 15 contacts »), et la raison en italique.
  - Pour une piste : « Recherche d'abord ».
  - En mode proposition, une case par carte (sélection de lignes).
- Modify: `client/src/pages/aujourdhui/PropositionEtapes.tsx`. Une `CarteCouche` pour `outil === "proposer_couche"`, qui montre `CoucheProspection` et les boutons « Valider » (lignes retenues) et « Refaire » (rappelle `proposer-couche`).
- Modify: `client/src/pages/project/MilestoneRoadmap.tsx` (`PlanOuEtapes`, l. 21).
  - Sous la frise en lecture, afficher `CoucheProspection` en mode lecture si `plan.couche` existe.
  - Ajouter un bouton « Proposer la prospection » (ou « Repenser la prospection » si une couche existe), qui appelle `POST /api/fil/objectifs/:id/proposer-couche` puis affiche « Proposition envoyée : elle t'attend sur l'accueil ».
  - `GET /api/fil/objectifs/:id/plan` (`routes-fil.ts:188`) renvoie déjà `plan` : vérifier que `couche` y figure.
- Modify: `client/src/locales/fr.ts` et `en.ts`, avec les clés `cerveauCouche.*` : `rattachee`, `nouvelle`, `piste`, `rechercheDabord`, `contacts`, `proposer`, `repenser`, `envoyee`, `valider`, `refaire`, `titre` (« Prospection de l'objectif » / « Goal prospecting »).
- Test: `client/src/pages/aujourdhui/couche-logique.ts` (PUR) et son test : `etiquette(origine)`, `vaguesLisibles(vagues, langue)` (format court des dates en fr et en), `lignesParDefaut(couche)` (toutes cochées).

- [ ] **Step 1 :** écrire les tests de `couche-logique.ts`. **Step 2 :** les lancer, ils doivent échouer. **Step 3 :** implémenter la logique et les composants. **Step 4 :** relancer les tests, puis `npx tsc --noEmit`. Expected : PASS.
- [ ] **Step 5 : captures en maquette** (`.maquette-couche/`, port 5199).
  - La proposition sur l'accueil, avec une campagne rattachée, une nouvelle UK (`GB`/`en`, 2 vagues) et une piste.
  - La lecture sous la frise du projet.
  - En format ordinateur et en format téléphone (390 px).
  - Vérifier : pas de débord, étiquette de piste visible, cases cochables. Déplacer ensuite la maquette vers le scratchpad.
- [ ] **Step 6 :** lancer la suite complète, `npx vitest run > $W/suite.txt; tail -5 $W/suite.txt`. Expected : tout passe. Commit `feat(cerveau): proposer et voir la couche prospection`.

### Fin du lot : mise en ligne (avec le « oui » de Jeanne)

- [ ] Revue finale de la branche par un relecteur neuf (opus), avec la Review Focus ci-dessus.
- [ ] Essai de la migration 0069 sur une branche Neon. La supprimer ensuite, seulement avec l'accord de Jeanne.
- [ ] Appliquer la migration en prod via `scripts/migrate-prod.ts`, après la vérification calme.
- [ ] Merger avec `--ff-only` et pousser. Attendre SUCCESS sur le bon commit, puis vérifier « serving on port 8080 » et un 401 sur www.
- [ ] Proposer à Jeanne de cliquer « Proposer la prospection » sur l'objectif « Signer 3 nouveaux clients ». Je ne le fais pas à sa place : la proposition est à elle.
