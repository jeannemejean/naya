# Le cerveau — lot 1 : le contenu porte la prospection, chaque post dit pourquoi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** le plan de contenu d'un projet lit ses campagnes de prospection actives et la forme de contenu de son objectif (regard / coulisses). Chaque pièce porte une raison, une langue et une forme jusqu'au post. La raison s'affiche sur la carte de l'atelier.

**Architecture :**
- Trois champs facultatifs voyagent de la pièce du plan (`PiecePlan`) jusqu'au post (`content`) : `raison`, `langue` et `forme`. Ils passent par les déclinaisons et par le placement.
- `generateCampaignContent` charge lui-même une section « prospection » (comme `rythmeDuPlan`). La création et le « Repenser » en profitent donc sans changer leurs routes.
- La rédaction écrit dans la langue de la pièce. L'atelier montre la raison derrière un petit point.

**Tech Stack :** Express, Drizzle/Neon, React Query, Tailwind, vitest, i18next (fr/en), lucide-react.

**Spec :** `docs/superpowers/specs/2026-12-08-contenu-prospection-design.md`

**Découpage :** la spec est livrée en deux lots.
- **Lot 1 (ce plan)** : le contenu porte la prospection, la raison, la langue et la forme.
- **Lot 2 (plan à écrire une fois le lot 1 en ligne)** :
  - l'objectif propose la couche prospection : campagnes, dates des vagues, tâche « Lancer la vague », préparation à J-7 ;
  - les nouvelles pistes ;
  - l'affichage et la validation dans la frise ;
  - le réglage des formes dans la frise.

## Global Constraints

- Aucune règle codée en dur pour l'Agence JMD.
  - Les formes viennent du levier de la méthode (`formes`).
  - Les langues permises viennent des campagnes de prospection actives du projet.
- Les posts de Jeanne restent en français. Un projet sans campagne de prospection en anglais n'a jamais `langue: "en"`.
- **La langue se choisit par post, pas par réseau.** Une déclinaison garde la `langue`, la `raison` et la `forme` de sa source.
- **Les garde-fous du prompt (spec, point 6) :**
  - jamais de post purement commercial ;
  - jamais « voix française » comme argument ;
  - une marque prospectée est nommée seulement pour la complimenter, avec la touche de la marque (ce qu'on y voit, comment on l'aurait prolongée) ;
  - jamais de critique.
- **La raison :** une phrase, 160 caractères au plus, qui dit en quoi la pièce sert l'objectif. Elle nomme la campagne ou la vague quand il y en a une.
- **Une pièce sans raison n'a pas de point dans l'atelier.**
- **Sans campagne de prospection active ni plan validé,** le prompt et le plan restent identiques à aujourd'hui (rien d'ajouté).
- **Ne jamais toucher aux posts publiés, programmés ou déjà écrits.** Ce lot ne modifie que ce qui sera généré.
- **Migration additive uniquement**, appliquée en prod via Neon avant le déploiement (checklist de déploiement).
- **Pas de déploiement pendant un travail de fond** (vérification « calme »).
- **Ne jamais tester une fonction tournée vers l'extérieur via la file globale de prod.**
- **i18n :** clés fr ET en pour tout texte d'interface.

## Review Focus

1. **Une réponse IA avec `langue: "en"` pour un projet sans campagne anglaise** (le cas de Jeanne) doit retomber à « pas de langue ». Le post est alors écrit en français. Ce cas est testé dans la tâche 1.
2. **Une raison de 400 caractères, ou contenant des retours à la ligne,** doit être ramenée à une ligne de 160 caractères au plus, sans couper un mot si possible. Ce cas est testé dans la tâche 1.
3. **Une campagne de prospection en pause, terminée, ou rattachée à un autre projet** ne doit jamais apparaître dans la section du prompt. Ce cas est testé dans la tâche 3.
4. **Sur téléphone, il n'y a pas de survol :** toucher le point doit ouvrir la raison, sans ouvrir le post. Ce cas est testé dans la tâche 6.
5. **Les anciens plans de contenu sans les nouveaux champs** doivent continuer à s'écrire, se placer et s'afficher sans erreur. Il n'y a alors pas de point et pas de langue. Ce cas est testé dans les tâches 1 et 2.

---

### Task 1 : les champs de la pièce, et leur normalisation

**Files :**
- Modify: `server/services/campagne/budget/pieces.ts` (`PiecePlan` l. 9-14, `declinaisons` l. 88-101)
- Test: `server/services/campagne/budget/pieces.test.ts`

**Interfaces :**
- Produces :
  - `PiecePlan` gagne `raison?: string; langue?: "fr" | "en"; forme?: string`.
  - `export const RAISON_MAX = 160`
  - `export function normaliserPiece(p: unknown, opts: { langues: Set<string>; formes: string[] }): PiecePlan | null`
    - Elle renvoie null si un champ obligatoire manque.
    - La `raison` est réduite à une ligne, puis coupée à `RAISON_MAX` au dernier espace, avec « … » si elle a été coupée.
    - La `langue` est gardée seulement si elle figure dans `opts.langues`. La `forme` est gardée seulement si elle figure dans `opts.formes`.
  - `declinaisons()` recopie `raison`, `langue` et `forme` sur chaque déclinaison.

- [ ] **Step 1 : écrire les tests qui échouent.**
  ```ts
  const base = { phase: 1, week: "Week 1", platform: "linkedin", format: "carousel", angle: "A", pillar: "P", goal: "trust", copyDirections: "C" };
  it("garde une langue permise", () => expect(normaliserPiece({ ...base, langue: "en" }, { langues: new Set(["en"]), formes: [] })?.langue).toBe("en"));
  it("retire une langue non permise (projet sans campagne anglaise)", () => expect(normaliserPiece({ ...base, langue: "en" }, { langues: new Set(), formes: [] })?.langue).toBeUndefined());
  it("ramène la raison à une ligne de 160 caractères au plus", () => {
    const r = normaliserPiece({ ...base, raison: "mot ".repeat(100) + "\nfin" }, { langues: new Set(), formes: [] })!.raison!;
    expect(r.length).toBeLessThanOrEqual(160); expect(r).not.toContain("\n"); expect(r.endsWith("…")).toBe(true);
  });
  it("retire une forme inconnue", () => expect(normaliserPiece({ ...base, forme: "pub" }, { langues: new Set(), formes: ["regard", "coulisses"] })?.forme).toBeUndefined());
  it("accepte une ancienne pièce sans les nouveaux champs", () => expect(normaliserPiece(base, { langues: new Set(), formes: [] })).toEqual(base));
  it("refuse une pièce sans angle", () => expect(normaliserPiece({ ...base, angle: "" }, { langues: new Set(), formes: [] })).toBeNull());
  it("une déclinaison garde raison, langue et forme", () => {
    const [d] = declinaisons({ ...base, raison: "R", langue: "en", forme: "regard" }, ["instagram"]);
    expect(d).toMatchObject({ raison: "R", langue: "en", forme: "regard", platform: "instagram" });
  });
  ```
- [ ] **Step 2 :** lancer `npx vitest run server/services/campagne/budget/pieces.test.ts`. Expected : FAIL, car `normaliserPiece` n'est pas exportée.
- [ ] **Step 3 :** implémenter dans `pieces.ts` le type, `RAISON_MAX`, `normaliserPiece` et la recopie dans `declinaisons`. Les champs absents ne sont pas ajoutés comme `undefined` : `toEqual(base)` doit passer.
- [ ] **Step 4 :** relancer les tests du fichier. Expected : PASS (anciens et nouveaux).
- [ ] **Step 5 :** commit `feat(cerveau): raison, langue et forme sur la pièce du plan`.

### Task 2 : stockage — le post garde raison, langue et forme ; la campagne de prospection a un marché et une langue

**Files :**
- Modify: `shared/schema.ts`
  - table `content` (vers la l. 627) : `raison: text("raison")`, `langue: text("langue")` et `forme: text("forme")` ;
  - table `prospectionCampaigns` (l. 1104) : `marche: text("marche")` pour le code pays ISO à 2 lettres, et `langue: text("langue")` pour « fr » ou « en ».
- Create: `migrations/0068_*.sql`, généré par `npx drizzle-kit generate`. Il ne doit contenir que des `ADD COLUMN`.
- Modify: `server/services/campagne/placement.ts`, ligne du post (l. 527-547) : recopier `raison`, `langue` et `forme` de la pièce quand elles existent. Ajouter ces trois champs facultatifs au type de `contentPlan` (l. 436-443).
- Test: `server/services/campagne/placement.test.ts`

**Interfaces :**
- Consumes : `PiecePlan` (Task 1).
- Produces : les colonnes `content.raison`, `content.langue`, `content.forme`, `prospection_campaigns.marche` et `prospection_campaigns.langue`.

- [ ] **Step 1 : tests.**
  - `"placerPostsCampagne recopie raison, langue et forme sur le post"` : une pièce `{ …, raison: "R", langue: "en", forme: "coulisses" }` donne une ligne `createContent` qui contient ces trois valeurs.
  - `"une pièce sans ces champs donne un post sans ces champs"` : la ligne n'a pas de clé `raison`.
- [ ] **Step 2 :** `npx vitest run server/services/campagne/placement.test.ts`. Expected : FAIL sur le premier test.
- [ ] **Step 3 :** modifier le schéma et le placement, puis lancer `npx drizzle-kit generate`. Relire le SQL : il ne doit contenir aucun DROP ni aucun ALTER TYPE.
- [ ] **Step 4 :** relancer les tests, puis `npx tsc --noEmit`. Expected : PASS, 0 erreur.
- [ ] **Step 5 :** commit `feat(cerveau): colonnes raison/langue/forme et marché de prospection`.

### Task 3 : la section « prospection » du prompt

**Files :**
- Create: `server/services/cerveau/prospection-contenu.ts` (PUR)
- Create: `server/services/cerveau/prospection-contenu-deps.ts` (lecture en base)
- Test: `server/services/cerveau/prospection-contenu.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export type CampagneProspectionContenu = {
    nom: string; cible: string | null; offre: string | null; brief: string | null; angle: string | null;
    marche: string | null; langue: "fr" | "en" | null;
    dernieresVagues: string[]; // dates ISO des vagues (prospection_salves.createdAt), plus récente d'abord, 3 au plus
  };
  export function languesPermises(campagnes: CampagneProspectionContenu[]): Set<string>; // les `langue` non nulles différentes de "fr"
  export function sectionProspection(campagnes: CampagneProspectionContenu[], formes: string[], aujourdhui: string): string | null; // null si aucune campagne ET aucune forme
  // deps
  export async function campagnesProspectionDuProjet(userId: string, projectId: number | null): Promise<CampagneProspectionContenu[]>;
  // seulement status = "active", userId ET projectId égaux ; projectId null → []
  export async function campagnesProspectionLiees(userId: string, projectId: number | null): Promise<CampagneProspectionContenu[]>;
  // campagnes actives des projets qui NOURRISSENT ce projet (projectLinks, sens « nourrit » vers lui) : le cas de Jeanne, nourrie par l'Agence
  export function sectionThemeLie(campagnes: CampagneProspectionContenu[]): string | null;
  // « THEME OF THE LINKED BRAND'S PROSPECTION (subject matter only) » + nom/cible/angle par campagne + « Write in this brand's own language; never pitch. » ; null si vide
  ```
- Les campagnes liées ne comptent JAMAIS dans `languesPermises` (les posts de Jeanne restent en français).
- La section (en anglais, comme le reste du prompt) contient, dans cet ordre :
  1. **Le titre** `PROSPECTION IN PROGRESS (what this content must support)`.
  2. **Une ligne par campagne** : nom, cible, offre, angle, marché et langue, puis « last waves: … » ou « no wave sent yet ».
  3. **Si des formes sont données** : `Every week, the original pieces alternate these forms: regard (the brand's point of view), coulisses (the work shown: specs, how a campaign is built). Put the form in "forme".` Le libellé entre parenthèses vient d'une table `{ regard, coulisses }`. Une forme inconnue est affichée seule.
  4. **Les règles :**
     - carry the theme of the campaign whose next wave is closest, before and during the wave ;
     - never a purely commercial post, never pitch publicly ;
     - never argue with "a French voice/point of view" ;
     - a targeted brand may be named only to compliment it, adding the brand's own touch (what we see in it, how we would extend it), never criticised ;
     - "langue": "en" only for pieces serving a campaign whose language is en (whole post in English), otherwise omit ;
     - "raison": one sentence (max 160 characters) saying how this piece serves the goal, naming the campaign or wave when there is one; never generic like "builds awareness".

- [ ] **Step 1 : tests (purs).**
  - `"aucune campagne et aucune forme : null"`
  - `"une campagne UK en anglais : la section la nomme, avec son marché GB et sa langue en"` : `toContain("GB")` et `toContain("en")`.
  - `"languesPermises ne garde que les langues autres que fr"` : `[{langue:"en"},{langue:"fr"},{langue:null}]` donne `Set(["en"])`.
  - `"les formes regard/coulisses sont décrites"` : `toContain("regard (the brand's point of view)")`.
  - `"sans vague : no wave sent yet"`.
  - `"sectionThemeLie : sujets seulement, dans la langue de la marque"` → `toContain("subject matter only")` et `toContain("own language")` ; `[]` → null.
  - `"la règle de compliment est présente"` : `toContain("only to compliment")`.
- [ ] **Step 2 : test de la lecture en base.** Le test `"campagnesProspectionDuProjet ignore pause, terminée et autre projet"` suit le style des `*-deps.test.ts` existants, avec une base de test ou des `db` simulés comme dans `ecrire-semaine-deps.test.ts`. Il vérifie que seules les campagnes `active` du même `projectId` reviennent.
- [ ] **Step 3 :** lancer `npx vitest run server/services/cerveau`. Expected : FAIL (module absent).
- [ ] **Step 4 :** implémenter les deux fichiers. La lecture se fait en deux requêtes, les campagnes puis leurs `prospection_salves`, triées par `createdAt desc`, 3 au plus par campagne.
- [ ] **Step 5 :** relancer les tests. Expected : PASS.
- [ ] **Step 6 :** commit `feat(cerveau): section prospection du plan de contenu`.

### Task 4 : les formes viennent de la méthode du plan validé

**Files :**
- Modify: `server/services/methodes/types.ts`. Dans `schemaLevier`, ajouter `formes: z.array(z.string().min(1)).optional()`.
- Modify: `server/services/methodes/bibliotheque/premier-client-agence-creative.ts`. Le levier `contenu-agence` reçoit `formes: ["regard", "coulisses"]`.
  - Ajouter `nonSource: true` au levier seulement si `valider.ts` l'exige pour un champ non sourcé. Sinon, laisser les sources telles quelles (le levier garde `s10`).
  - Incrémenter la `version` de la méthode.
- Modify: `server/services/cerveau/prospection-contenu.ts` : ajouter `export function formesDuPlan(methode: Methode | null): string[]`. La fonction renvoie les `formes` du premier levier `module === "campagnes"` qui en a, et `[]` sinon.
- Modify: `server/services/cerveau/prospection-contenu-deps.ts` : ajouter `export async function formesDuProjet(userId: string, projectId: number | null): Promise<string[]>`.
  - Elle lit le plan `statut = "valide"` le plus récent dont l'objectif (`project_goals.projectId`) est ce projet.
  - Elle passe ce plan à `methodeDuPlan` (`server/services/methodes/preparer.ts:43`), puis à `formesDuPlan`.
- Test: `server/services/cerveau/prospection-contenu.test.ts`, `server/services/methodes/bibliotheque/bibliotheque.test.ts`

**Interfaces :**
- Consumes : `methodeDuPlan`, `Methode`.
- Produces : `formesDuPlan` et `formesDuProjet`.

- [ ] **Step 1 : tests.**
  - `"formesDuPlan lit le levier campagnes"` : renvoie `["regard","coulisses"]` pour la méthode de la bibliothèque.
  - `"sans méthode : []"`.
  - `"la bibliothèque reste valide"` : le test existant de `bibliotheque.test.ts` doit toujours passer après l'ajout.
- [ ] **Step 2 :** `npx vitest run server/services/cerveau server/services/methodes`. Expected : FAIL sur `formesDuPlan`.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer les tests. Expected : PASS. Vérifier aussi que les tests du plan à rebours (`server/services/fil/plan*.test.ts`) passent : le plan id 1 de prod référence `methodeVersion` 1, et `methodeDuPlan` cherche la méthode par id, pas par version.
- [ ] **Step 5 :** commit `feat(cerveau): formes de contenu portées par la méthode`.

### Task 5 : le plan de contenu les utilise, la rédaction écrit dans la bonne langue

**Files :**
- Modify: `server/services/openai.ts`, dans `generateCampaignContent` (l. 1417-1462).
  - Charger, en `try/catch` comme `rythmeDuPlan` : `campagnesProspectionDuProjet(request.userId, request.projectId ?? null)` et `formesDuProjet(...)`. En cas d'erreur, utiliser `[]`.
  - Insérer `sectionProspection(...)` juste après la section du rythme, puis `sectionThemeLie(await campagnesProspectionLiees(...))` (même try/catch). `languesPermises` ne reçoit que les campagnes du projet lui-même.
  - Dans l'exemple JSON, ajouter `"raison": "…", "langue": "en (only if allowed, else omit)", "forme": "regard|coulisses (only if forms are listed, else omit)"`.
  - Remplacer le cast final par `.map((p) => normaliserPiece(p, { langues: languesPermises(campagnes), formes })).filter(Boolean)`.
- Modify: `server/services/atelier/redaction.ts`, prompt l. 70-100.
  - Si `post.raison` existe, ajouter la ligne `Pourquoi ce post : ${post.raison}` après « Objectif ».
  - Si `post.langue === "en"`, la règle « Écris dans la langue de l'idée prévue. » devient « Écris entièrement en anglais (le post sert une campagne en anglais). ».
  - Ajouter `raison` et `langue` au type `PostARediger` et à sa lecture dans `server/services/atelier/deps.ts`.
- Test: `server/services/atelier/redaction.test.ts`, plus un test du parseur du plan.

**Interfaces :**
- Consumes : `normaliserPiece` (T1), `sectionProspection`, `languesPermises`, `campagnesProspectionDuProjet` (T3), `formesDuProjet` (T4).

- [ ] **Step 1 : tests.**
  - `"le prompt de rédaction donne la raison"` : avec `raison: "Vague UK"`, le prompt contient `Pourquoi ce post : Vague UK`.
  - `"un post en anglais est écrit en anglais"` : avec `langue: "en"`, le prompt contient `entièrement en anglais`.
  - `"un post sans langue garde la règle actuelle"` : le prompt contient `langue de l'idée prévue`.
  - Extraire la conversion de la réponse en `export function lirePlanContenu(texte: string, opts): PiecePlan[]` dans `openai.ts`, puis tester `"lirePlanContenu normalise et écarte les pièces invalides"`.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer `npx vitest run server/services/atelier server/services/campagne`, puis `npx tsc --noEmit`. Expected : PASS, 0 erreur.
- [ ] **Step 5 :** commit `feat(cerveau): le plan de contenu porte la prospection ; rédaction dans la langue du post`.

### Task 6 : le petit point de la raison dans l'atelier

**Files :**
- Modify: `server/routes-atelier.ts`, `vuePost` (l. 52-70) : ajouter `raison: p.raison ?? null`.
- Modify: `client/src/pages/atelier/api.ts`, `PostAtelier` : ajouter `raison: string | null`.
- Modify: `shared/atelier-board.ts`, `PostBoard` : ajouter `raison?: string | null`.
- Modify: `client/src/pages/atelier/v2/AtelierV2.tsx`, `versBoard` : ajouter `raison: p.raison`.
- Create: `client/src/pages/atelier/v2/PointRaison.tsx`.
  - Bouton rond de 18 px avec l'icône `Info` de lucide (14 px), aria-label `t("atelier.raison.voir")`.
  - Le survol (`onMouseEnter`/`onMouseLeave`) et un toucher ou clic (`onClick` avec `e.stopPropagation()`, pour ne pas ouvrir le post) affichent une bulle `role="tooltip"` qui contient la raison.
  - Un second toucher, ou un toucher ailleurs, la ferme.
  - Couleurs : les tokens du thème Dusk, pas le bordeaux `#833945`.
- Modify: `client/src/pages/atelier/v2/CarteBoard.tsx`. Afficher `<PointRaison raison={p.raison} />` en haut à droite de la carte, seulement si `p.raison` existe.
- Modify: `client/src/locales/fr.ts` et `en.ts`.
  - `atelier.raison.voir` : « Pourquoi ce post » / « Why this post ».
  - `atelier.raison.titre` : « Pourquoi » / « Why ».
- Test: `client/src/pages/atelier/v2/PointRaison.test.tsx`, avec @testing-library comme les autres tests de composants du dossier (sinon, tester une fonction pure `etatBulle(action, ouvert)`).

**Interfaces :**
- Consumes : la colonne `content.raison` (T2).

- [ ] **Step 1 : tests.**
  - `"pas de raison : rien n'est rendu"`.
  - `"un clic ouvre la bulle sans propager"` : le `onClick` du parent n'est pas appelé, et le texte de la raison est visible.
  - `"un second clic referme"`.
- [ ] **Step 2 :** `npx vitest run client/src/pages/atelier/v2`. Expected : FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer les tests, puis `npx tsc --noEmit`. Expected : PASS.
- [ ] **Step 5 : captures en maquette.** Utiliser la maquette habituelle (`.maquette-raison/serveur.ts` sur le port 5199, `capture.py`), avec un post qui a une raison et un autre sans. Faire une capture ordinateur au survol, et une capture téléphone (390 px) après un toucher. Vérifier dans les deux captures que la bulle est lisible et ne déborde pas. Ensuite, déplacer la maquette vers le scratchpad.
- [ ] **Step 6 :** commit `feat(cerveau): la raison du post au survol dans l'atelier`.

### Task 7 : marché et langue de la campagne de prospection, modifiables

**Files :**
- Modify: la route de mise à jour d'une campagne de prospection (`PATCH`, trouver avec `grep -n "prospection/campaigns/:id" server/routes*.ts`). Accepter `marche` (2 lettres, en majuscules, ou null) et `langue` (« fr », « en » ou null) via `insertProspectionCampaignSchema`, qui les inclut déjà après la tâche 2.
- Modify: à la création par l'ICP (`server/services/prospection.ts`, vers la l. 506), quand `searchCountry` et `searchLanguage` sont trouvés et que la campagne n'a pas encore de valeur, les recopier dans `marche` et `langue`.
- Modify: le formulaire d'édition d'une campagne de prospection (trouver le composant avec `grep -rn "messageAngle" client/src --include=*.tsx`). Ajouter deux champs :
  - « Marché (pays) » : un texte de 2 lettres ;
  - « Langue des posts liés » : un select Français / Anglais.
  - Clés i18n : `prospection.campagne.marche` et `prospection.campagne.langue`, en fr et en.
- Test: un test de la normalisation `export function normaliserMarche(v: unknown): string | null` et `normaliserLangue(v: unknown): "fr" | "en" | null`, dans `server/services/cerveau/prospection-contenu.ts`.

- [ ] **Step 1 : tests.**
  - `"gb devient GB"`.
  - `"France n'est pas un code : null"`.
  - `"EN devient en"`.
  - `"de devient null"` : seules fr et en sont prises en charge dans ce lot.
- [ ] **Step 2 :** lancer les tests. Expected : FAIL.
- [ ] **Step 3 :** implémenter (normalisation, route, recopie depuis l'ICP, formulaire).
- [ ] **Step 4 :** lancer la suite complète, `npx vitest run > $W/suite.txt; tail -5 $W/suite.txt`, puis `npx tsc --noEmit`. Expected : tout passe et `tsc` ne signale aucune erreur.
- [ ] **Step 5 :** faire une capture en maquette du formulaire, puis commit `feat(cerveau): marché et langue d'une campagne de prospection`.

### Fin du lot : mise en ligne (avec le « oui » de Jeanne)

- [ ] Revue finale de toute la branche par un relecteur neuf (méthode `executing-plans`).
- [ ] **Avant le déploiement :**
  - appliquer `migrations/0068_*.sql` en prod via Neon : uniquement des ADD COLUMN, pas de confirmation destructive nécessaire ;
  - renseigner `marche = 'GB'` et `langue = 'en'` sur la campagne de prospection anglaise de Jeanne, si elle existe et seulement avec son accord ;
  - lancer la vérification calme, qui doit afficher `{"t":"0","c":"0","p":"0"}`.
- [ ] **Déploiement :** merge `--ff-only` dans main, push, puis attendre que Railway affiche SUCCESS sur le bon commit et « serving on port 8080 » dans les logs.
- [ ] **Vérification réelle :** proposer à Jeanne un « Repenser » de la campagne de l'Agence, puis vérifier avec elle les raisons et les langues dans l'atelier.
