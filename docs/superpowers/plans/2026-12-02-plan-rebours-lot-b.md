# Plan à rebours et frise (lot b) : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** quand un objectif a besoin d'étapes, Naya propose un plan à rebours tiré de la bibliothèque, affiché en frise. Une fois validé, ce plan crée les étapes (une par phase) et place dans le calendrier les tâches des 2 prochaines semaines, puis les suivantes au fil de l'eau.

**Architecture :**
- **Partie pure, dans `server/services/methodes/` :** la frise (échéance, phases datées, criticité, leviers par phase, réglages).
- **Préparation avec l'IA :** méthode provisoire si aucune méthode n'existe, point de départ et ajouts propres à l'utilisateur, déduits de son contexte.
- **Nouvelle proposition du fil, `proposer_plan`.** Elle remplace `proposer_etapes` pour les utilisateurs de `PLAN_REBOURS_USERS`, depuis un point unique : `proposerEtapesPour`. Elle réutilise la mécanique de validation et d'annulation des propositions.
- **Placement :** par `creerTache`, avec une échéance dure (`actionData.echeanceDure`) sur les tâches critiques. Le chef d'orchestre les traite alors déjà en priorité.
- **Le reste ne change pas** pour les autres utilisateurs.

**Tech Stack :** TypeScript, Express, Drizzle/Neon, zod, React + React Query, vitest, i18n.

**Spec :** `docs/superpowers/specs/2026-12-02-intelligence-taches-design.md` : §2, décisions 1 à 4, 9 et 10.

## Contraintes globales
- La frise est une vue sur `project_milestones` (décision 1) : **une phase = une étape** (`project_milestones`) liée à l'objectif. On ne crée pas de chaîne parallèle.
- Rien n'est placé avant validation. À la validation, seules les **2 prochaines semaines** (14 jours) sont placées (décision 10).
- Un levier qui a déjà sa machinerie (`module` : `prospection`, `envois`, `campagnes`, `rituels`, `ao`) ne crée **aucune** tâche. La frise affiche par quoi il est piloté (décision 2).
- Méthode provisoire : toutes ses valeurs sont `nonSource`, `sources: []` et `dureeNonSourcee`. La frise l'affiche comme telle. Si elle n'a pas pu être construite, c'est une erreur visible, jamais un repli silencieux vers `goal-tasks.ts` (décision 3).
- Ajouts propres à l'utilisateur (réels, Substack, tournage…) : ils viennent de **son** contexte, par l'IA. Ils sont toujours `nonSource` et contrôlés par `controlerAjouts` (lot a). Rien n'est codé en dur pour Jeanne.
- Échéance : `project_goals.dueDate` s'il existe. Sinon, celle que propose la méthode, que l'utilisatrice confirme en validant (décision 9).
- Pas de tâche hors des jours travaillés ni après la fin de journée : passer par `creerTache`, qui le garantit déjà.
- Activation par la variable d'environnement `PLAN_REBOURS_USERS` (même forme que `FIL_CONDUCTEUR_USERS`), et seulement si le fil est actif.
- Migration 0059 : répétée sur une branche Neon, puis appliquée en prod **avant** le push. Ajouter `PLAN_REBOURS_USERS` sur Railway demande le « oui » de Jeanne au moment du déploiement.
- Textes de l'interface via `t()`, en `fr.ts` et `en.ts`. La garde `jsx-guard.test.ts` doit rester verte.

## Points à surveiller en relecture
1. Échéance passée, ou trop proche pour la méthode : `tropCourte: true`, phases à leur durée minimale, `echeanceMinimale` proposée. Jamais de durée négative. → test dans la tâche 2.
2. Une deuxième exécution du placement le même jour ne doit créer **aucun** doublon. → test dans la tâche 5.
3. Une occurrence qui tombe un jour non travaillé passe au jour travaillé suivant dans la fenêtre. Sinon, elle est reportée à la fenêtre suivante, sans être perdue. → test dans la tâche 5.
4. Un objectif qui a déjà une étape ouverte : la proposition est refusée (`chaine_en_cours`), comme pour `proposer_etapes`. → test dans la tâche 4.
5. Des ajouts de l'IA incohérents (boucle, id inconnu) : ils sont écartés et listés dans la frise, sans faire échouer la proposition. → test dans la tâche 3.

---

### Tâche 1 : schéma, migration 0059, `module` des leviers, interrupteur

**Fichiers :**
- Modifier : `shared/schema.ts`
- Créer : `migrations/0059_*.sql`, avec son journal et son snapshot, via `npx drizzle-kit generate`
- Modifier : `server/services/methodes/types.ts`
- Modifier : `server/services/methodes/bibliotheque/premier-client-agence-creative.ts`
- Modifier : `server/services/fil/interrupteur.ts`
- Tests : `server/services/fil/interrupteur.test.ts`, `server/services/methodes/bibliotheque/bibliotheque.test.ts`

**Interfaces produites :**
- Table `plans_objectif` (`plansObjectif`), avec les colonnes :
  - `id serial`
  - `userId varchar` notNull
  - `goalId integer` notNull, FK `project_goals` en cascade
  - `methodeId text` notNull, `methodeVersion integer` notNull
  - `provisoire boolean` notNull, défaut false
  - `methode jsonb` : la méthode provisoire, sinon null
  - `pointDeDepart jsonb` notNull, défaut `{}`
  - `ajouts jsonb` notNull, défaut `[]`
  - `reglages jsonb` notNull, défaut `[]`
  - `echeance date` notNull
  - `aujourdhui date` notNull : le jour de construction, ancre des dates de la frise
  - `jalons jsonb` notNull, défaut `[]` : `{ phase: number; milestoneId: number }[]`
  - `placeJusqua date`, nullable
  - `statut text` notNull, défaut `'valide'` : valide | remplace
  - `createdAt`
  - index sur (`userId`, `goalId`)
- `project_milestones.critique boolean notNull default false`
- `tasks.critique boolean notNull default false`
- Dans `types.ts` :
  - `MODULES = ["prospection", "envois", "campagnes", "rituels", "ao"] as const` ;
  - `Levier.module?: Module`.
- Dans la méthode, le champ `module` :
  - `prospection-froid` → `prospection` ;
  - `relances` → `envois` ;
  - `contenu-agence` → `campagnes` ;
  - `ao-plateformes` → `ao`.
- `planReboursActifPour(userId: string, env = process.env): boolean` vaut vrai si `filActifPour(userId, env)` est vrai **et** que `userId` figure dans `PLAN_REBOURS_USERS`.

**Étapes :**
- [ ] **Tests qui échouent.**
  - `planReboursActifPour` : faux sans la variable ; faux si l'utilisateur est dans `PLAN_REBOURS_USERS` mais pas dans `FIL_CONDUCTEUR_USERS` ; vrai s'il est dans les deux.
  - Bibliothèque : `prospection-froid.module === "prospection"`, `relances.module === "envois"`, `contenu-agence.module === "campagnes"`, `ao-plateformes.module === "ao"`.
- [ ] **Lancer** `npx vitest run server/services/fil/interrupteur.test.ts server/services/methodes`. Attendu : FAIL.
- [ ] **Implémenter** le schéma, les types, la méthode et l'interrupteur, puis lancer `npx drizzle-kit generate`. Attendu : `migrations/0059_*.sql` contient `CREATE TABLE "plans_objectif"` et les deux `ADD COLUMN "critique"`, sans aucune autre instruction. Retirer à la main tout ce qui serait étranger à ce lot.
- [ ] **Lancer** les mêmes tests, puis `npx tsc --noEmit -p .`. Attendu : PASS, aucune nouvelle erreur.
- [ ] **Commit :** `feat(plan): table plans_objectif, critique sur étapes et tâches, module des leviers`.

---

### Tâche 2 : la frise, logique pure

**Fichiers :**
- Créer : `server/services/methodes/frise.ts`
- Test : `server/services/methodes/frise.test.ts`

**Interfaces :**
- Consomme : `MethodeAdaptee` (lot a, `adapter.ts`), `Etape`, `Levier`.
- Produit :
  - `type Reglage = { id: string; actif: boolean; cadenceMin?: number }`
  - `appliquerReglages(a: MethodeAdaptee, r: Reglage[]): MethodeAdaptee`. Un levier inactif est retiré, les liens qui pointent vers lui sont retirés, et un avertissement est émis. `cadenceMin` remplace `cadence.min`, et monte `cadence.max` si besoin. Les ids inconnus sont ignorés.
  - `echeanceProposee(a: MethodeAdaptee, aujourdhui: string): string`, qui vaut `aujourdhui` + 7 × (somme, sur les phases, du max de `dureeSemaines.max` des étapes de la phase) jours. Les dates sont en `YYYY-MM-DD`.
  - `type EtapeFrise = Etape & { critique: boolean; dependants: number }`. `dependants` compte les nœuds (étapes et leviers) qui en dépendent transitivement par `dependDe`. **Critique** = `critique` de la méthode **ou** `dependants >= 3`.
  - `type LevierFrise = Levier & { phaseDebut: number }`. `phaseDebut` vaut 1 + la phase maximale des étapes dont il dépend, en suivant aussi les leviers dont il dépend. Il vaut 1 sans dépendance.
  - `type PhaseFrise = { numero: number; debut: string; fin: string; semaines: number; etapes: EtapeFrise[]; leviers: LevierFrise[]; critique: boolean }`. `leviers` contient ceux dont `phaseDebut <= numero`.
  - `type Frise = { aujourdhui: string; echeance: string; serree: boolean; tropCourte: boolean; echeanceMinimale: string; phases: PhaseFrise[]; avertissements: string[]; ecartes: { id: string; raison: string }[] }`
  - `construireFrise(a: MethodeAdaptee, echeance: string, aujourdhui: string): Frise`

**Algorithme des semaines, que les tests ne déterminent pas tout seuls :**
- Pour chaque phase, `min_i` et `max_i` sont le max des `dureeSemaines.min` et des `dureeSemaines.max` de ses étapes.
- `W` est le nombre de semaines entières de `aujourdhui` à `echeance`, soit `floor(jours / 7)`.
- Trois cas :
  - Si `W >= Σmax` : on répartit `W` au prorata des `max_i`, par la méthode du plus fort reste.
  - Si `Σmin <= W < Σmax` : `serree = true`, et chaque phase reçoit `min_i` + une part de `W − Σmin` au prorata de `max_i − min_i`.
  - Si `W < Σmin` : `tropCourte = true`, et chaque phase reçoit `min_i`.
- Dans tous les cas, `echeanceMinimale` vaut `aujourdhui` + 7 × `Σmin`.
- Les phases se suivent à partir de `aujourdhui`, et `fin = debut + 7·semaines − 1 jour`.
- Une phase de 0 semaine dure un jour (`debut = fin`).
- Sauf si `tropCourte`, la dernière phase finit exactement le jour de l'échéance : le reste de la division est donné à la dernière phase.

**Étapes :**
- [ ] **Tests qui échouent.** Ils portent sur la méthode `premier-client-agence-creative` adaptée avec `{ reseau: false }` :

```ts
it("phase 1 critique, fondations critiques", ...)              // phases[0].critique === true ; ses 3 étapes critique
it("dates continues, dernière phase finit à l'échéance", ...)  // phases[i+1].debut = fin+1 ; dernière.fin === echeance
it("assez de temps (26 sem.) : ni serrée ni trop courte", ...)
it("échéance serrée (6 sem.) : serree, chaque phase ≥ son min", ...)
it("échéance passée : tropCourte, durées min, echeanceMinimale > aujourdhui, aucune semaine négative", ...)
it("echeanceProposee : aujourdhui + 7 × Σmax", ...)            // valeur exacte calculée pour la méthode
it("levier qui dépend de vitrine-preuves (phase 1) commence en phase 2", ...) // presse.phaseDebut === 2
it("étape avec 3 dépendants transitifs devient critique même si la méthode ne le dit pas", ...) // sur une méthode de test
it("réglage : levier éteint retiré avec avertissement ; cadenceMin appliquée", ...)
it("ecartes et avertissements de l'adaptation sont reportés dans la frise", ...)
```

- [ ] **Lancer** `npx vitest run server/services/methodes/frise.test.ts`. Attendu : FAIL.
- [ ] **Implémenter** `frise.ts`.
- [ ] **Lancer** la même commande. Attendu : PASS.
- [ ] **Commit :** `feat(plan): frise à rebours (dates, criticité, leviers par phase, réglages)`.

---

### Tâche 3 : préparer un plan (méthode, point de départ, ajouts, échéance)

**Fichiers :**
- Créer : `server/services/methodes/preparer.ts`
- Test : `server/services/methodes/preparer.test.ts`
- Modifier : `server/services/methodes/types.ts`, pour exporter `schemaLevier`

**Interfaces :**
- Consomme :
  - `choisirMethode`, `DepsChoix` (lot a) ;
  - `adapterAuPointDeDepart` (lot a) ;
  - `validerMethode` ;
  - `appliquerReglages`, `construireFrise`, `echeanceProposee` (tâche 2).
- Produit :
  - `type ObjectifAPlanifier = { userId: string; projectId: number; objectifId: number; titre: string; description: string | null; dueDate: Date | null }`
  - `type PlanPrepare = { methodeId: string; methodeVersion: number; provisoire: boolean; methode: Methode | null; pointDeDepart: PointDeDepart; ajouts: Levier[]; reglages: Reglage[]; echeance: string; echeanceProposee: boolean; aujourdhui: string }`. Il est sérialisable, et ce sont les arguments de la proposition. `methode` n'est rempli que si la méthode est provisoire.
  - `type DepsPreparer = DepsChoix & { demanderJSON: (a: { userId: string; projectId: number; consigne: string }) => Promise<string>; ritualsActifs: (userId: string) => Promise<{ titre: string; indispensable: boolean }[]> }`
  - `preparerPlan(o: ObjectifAPlanifier, maintenant: Date, deps: DepsPreparer): Promise<PlanPrepare | { erreur: "methode_indisponible" | "ia_indisponible" }>`
  - `methodeDuPlan(p: Pick<PlanPrepare, "methodeId" | "methode">): Methode | null` : la méthode de la bibliothèque, ou la méthode provisoire.
  - `friseDuPlan(p: PlanPrepare): Frise` : méthode, puis adaptation avec point de départ et ajouts, puis réglages, puis `construireFrise`. C'est une fonction pure.
  - `depsPreparer: DepsPreparer`, les dépendances réelles :
    - `demanderJSON` appelle `callClaudeWithContext` (modèle `smart`, `max_tokens` 3000, `temperature` 0.3), qui apporte le contexte de l'utilisatrice : mémoire, profil, projet ;
    - `ritualsActifs` lit `recurring_rituals` actifs.

**Comportement :**
1. `choisirMethode`. Résultat `null` (famille inconnue) : on passe quand même par une méthode provisoire, avec `famille` laissée à la décision de l'IA parmi `FAMILLES`. Résultat `methode: null` : méthode provisoire de cette famille.
2. **Méthode provisoire.** L'IA renvoie du JSON conforme à `schemaMethode`. On impose ensuite `id = "provisoire-" + famille`, `version = 1`, `sources = []`, et sur chaque valeur `sources: []`, `nonSource: true`, `dureeNonSourcee: true`. Les `declenche` sont marqués `nonSource: true`. Puis `validerMethode`. Deux essais, sinon `{ erreur: "methode_indisponible" }`.
3. **Point de départ et ajouts**, en un seul appel `demanderJSON`. La consigne contient :
   - la liste des leviers de la méthode (id, nom, `requiert`) ;
   - les `CONDITIONS` ;
   - les créneaux réguliers actifs (`ritualsActifs`) ;
   - une demande formulée ainsi : « les leviers propres à cette personne que son contexte montre (formats de prise de parole, créneaux réguliers comme un tournage) ; un levier qui en bloque d'autres est `critique` ; un créneau régulier existant porte `module: "rituels"` ; relie-les par `dependDe` aux ids existants ; n'invente pas de condition que le contexte ne montre pas ».

   La sortie est lue par zod : `{ pointDeDepart: Partial<Record<Condition, boolean>>, ajouts: Levier[] }`. Les ajouts sont forcés à `nonSource: true, sources: []`. Si le JSON est illisible ou l'IA indisponible, on prend `pointDeDepart = {}` et `ajouts = []` : le plan reste possible sans adaptation.
4. **Échéance :** la date `dueDate` en jour de Paris, si elle existe. Sinon `echeanceProposee` et `echeanceProposee: true`.

**Étapes :**
- [ ] **Tests qui échouent.** Les dépendances sont injectées et simulées :
  - Une méthode trouvée : `provisoire: false`, `methode: null`, `methodeId: "premier-client-agence-creative"`.
  - Sans `dueDate` : `echeanceProposee: true` et `echeance === echeanceProposee(...)`.
  - `dueDate` fixée au `2027-03-31T10:00:00Z` donne `"2027-03-31"`.
  - Une famille sans méthode, avec une IA qui renvoie une méthode portant des sources inventées : `provisoire: true`, et **toutes** les valeurs `nonSource` avec `sources: []`.
  - Une méthode provisoire illisible deux fois : `{ erreur: "methode_indisponible" }`.
  - Des ajouts qui contiennent une boucle et un id inconnu : `friseDuPlan(p).ecartes` contient ces ids, et la frise est construite quand même.
  - Un JSON de point de départ illisible : `pointDeDepart: {}`, `ajouts: []`, et le plan est rendu malgré tout.
  - Des ajouts marqués sourcés par l'IA ressortent `nonSource: true, sources: []`.
  - La consigne contient les titres des créneaux réguliers actifs.
- [ ] **Lancer** `npx vitest run server/services/methodes/preparer.test.ts`. Attendu : FAIL.
- [ ] **Implémenter** `preparer.ts`, en réutilisant `jsonDe` de `server/services/fil/json-ia.ts` pour extraire le JSON.
- [ ] **Lancer** la même commande. Attendu : PASS.
- [ ] **Commit :** `feat(plan): préparation d'un plan (méthode provisoire, point de départ, ajouts, échéance)`.

---

### Tâche 4 : la proposition `proposer_plan` et sa validation

**Fichiers :**
- Créer : `server/services/fil/plan.ts`
- Test : `server/services/fil/plan.test.ts`
- Modifier :
  - `server/services/fil/etapes.ts` : dans `proposerEtapesPour`, renvoyer vers `proposerPlanPour` si `planReboursActifPour`, et ajouter `"proposer_plan"` à `OUTILS_FIL_PROPOSITIONS` ;
  - `server/services/agent/registre.ts` : `OUTIL_PLAN` dans le registre et dans `HORS_CONVERSATION`.

**Interfaces :**
- Consomme :
  - `PlanPrepare`, `preparerPlan`, `friseDuPlan`, `depsPreparer` (tâche 3) ;
  - `createMilestoneChain` (`milestone-engine.ts:115`) ;
  - `outilAValider`, `proposerHorsConversation`, `ETAPE_CLOSE` (`agent/propositions.ts`) ;
  - `objectifDe` (`fil/etapes.ts:72`) ;
  - `placerFenetre` (tâche 5), importé dynamiquement pour éviter un cycle.
- Produit :
  - `OUTIL_PLAN: OutilPropose`, nommé `"proposer_plan"`, de durée `DUREE_PROPOSITION_FIL_MS`, avec les arguments `{ objectifId: number; plan: PlanPrepare }`.
  - `proposerPlanPour(userId: string, objectifId: number, maintenant: Date, opts?: { ignorer?: number }): Promise<PropositionVue | { erreur: string }>`. Son comportement reprend celui de `proposerEtapesPour` : `deja_en_attente` si une proposition `proposer_etapes` ou `proposer_plan` attend pour cet objectif, et `ia_indisponible` si le budget est épuisé.
  - `executerPlan(ctx, args): Promise<BilanExecution>`, exporté pour les tests.

**`apercu` :**
- Refus dans ces cas : `fil_inactif` (`planReboursActifPour` faux), `introuvable`, `objectif_inactif`, `chaine_en_cours` (étape ouverte).
- Il calcule `friseDuPlan(args.plan)` et produit ces changements :
  - une ligne par phase, au format `Phase {n} · du {debut} au {fin}` → les titres des étapes séparés par « · », suivis de « ● critique » si la phase est critique ;
  - une ligne `Échéance` → la date, suivie de « (proposée) » si elle est proposée ;
  - une ligne par levier écarté → sa raison ;
  - une ligne `Méthode` → « provisoire, non sourcée » si c'est le cas.
- Résumé : `Plan à rebours pour « {titre} » jusqu'au {echeance}`.
- L'empreinte est identique à celle de `proposer_etapes`.

**`executer` :**
1. Calculer `friseDuPlan`.
2. Appeler `createMilestoneChain` avec une phase par étape de la chaîne :
   - `title` : titres des étapes de la phase joints par « · », coupés à 200 caractères ;
   - `pourquoi` : « Tout le reste en dépend. » si la phase est critique, sinon « Prépare : {titre de la 1ʳᵉ étape de la phase suivante} », et « C'est l'objectif. » pour la dernière phase ;
   - `etat` : `a_venir` ;
   - options : `goalId`, `ordreDepart`.
3. Mettre à jour chaque étape créée : `targetDate = phase.fin`, `critique = phase.critique`.
4. Passer en `statut 'remplace'` les plans de cet objectif encore `valide`, puis insérer un `plans_objectif` avec `jalons` (ordre de la chaîne = ordre des phases) et `placeJusqua = null`.
5. Appeler `placerFenetre(userId, planId, ctx.maintenant)`.
6. Bilan : une réussite par phase, plus « {n} tâches placées sur les 2 prochaines semaines ».

**Étapes :**
- [ ] **Tests qui échouent.** On simule `storage`/`db` à la manière de `etapes.test.ts` :
  - L'`apercu` refuse `chaine_en_cours` quand une étape est `active`.
  - L'`apercu` refuse `fil_inactif` quand l'utilisateur n'est pas dans `PLAN_REBOURS_USERS`.
  - L'`apercu` produit une ligne par phase, et la phase 1 porte « ● critique ».
  - `executerPlan` appelle `createMilestoneChain` avec autant d'entrées que de phases et `goalId`, puis met à jour `targetDate` et `critique`, insère le plan et appelle `placerFenetre`.
  - `proposerEtapesPour` renvoie vers `proposerPlanPour` quand `planReboursActifPour` est vrai, et ne change pas sinon (les tests existants de `etapes.test.ts` restent verts).
  - `deja_en_attente` quand une proposition `proposer_plan` existe pour l'objectif.
- [ ] **Lancer** `npx vitest run server/services/fil`. Attendu : FAIL sur les nouveaux tests.
- [ ] **Implémenter.**
- [ ] **Lancer** `npx vitest run server/services/fil server/services/agent`. Attendu : PASS.
- [ ] **Commit :** `feat(plan): proposition proposer_plan, validation en étapes datées`.

---

### Tâche 5 : placer la fenêtre de 2 semaines

**Fichiers :**
- Créer : `server/services/fil/plan-placement.ts`, avec ses dépendances réelles dans `plan-placement-deps.ts`
- Test : `server/services/fil/plan-placement.test.ts`
- Modifier : `server/services/auto-planner.ts`, juste après l'appel `synchroniserJalonsAO`, sous `planReboursActifPour`

**Interfaces :**
- Consomme : `friseDuPlan` (tâche 3), la ligne `plans_objectif`, `creerTache` (`taches/ecrire-tache.ts:34`).
- Produit :
  - `FENETRE_JOURS = 14`.
  - `occurrences(l: LevierFrise, phases: PhaseFrise[], de: string, a: string): string[]`, fonction pure. Elle rend les dates d'occurrence du levier dans `[de, a]`. La période vaut 1, 7, 14 ou 30 jours selon `par`, avec n = `cadence.min` occurrences par période. Les occurrences sont espacées de `période / n` jours à partir du `debut` de sa `phaseDebut`, puis arrondies au jour (`Math.floor`). Rien pour un levier sans cadence ni pour un levier avec `module`.
  - `tachesDeLaFenetre(frise: Frise, jalons: {phase:number; milestoneId:number}[], phaseActive: number, de: string, a: string): TachePrevue[]`, fonction pure, avec `TachePrevue = { titre: string; date: string; milestoneId: number; critique: boolean; echeanceDure: string | null; noeud: string }`. Elle contient :
    - les étapes de la **phase active** dont la date tombe dans la fenêtre : une tâche chacune, datée au premier jour de la fenêtre qui est dans la phase. Si l'étape est critique, `critique` est vrai et `echeanceDure` vaut la fin de la phase ;
    - les occurrences des leviers actifs : ceux sans `module`, avec `phaseDebut <= phaseActive`, rattachés à l'étape active ;
    - le titre d'un levier : « {nom} » quand n = 1, sinon « {nom} ({k}/{n}) ».
  - `placerFenetre(userId: string, planId: number, maintenant: Date, deps = depsPlacementPlan): Promise<{ creees: number }>`. Elle ne fait rien si le plan n'est pas `valide`. Sinon :
    - `de` = max(aujourd'hui, `placeJusqua` + 1 jour) et `a` = aujourd'hui + 13 jours ;
    - on ne place rien si `de > a` ;
    - `phaseActive` est la phase de l'étape `active` de l'objectif, et s'il n'y en a pas, on ne place rien ;
    - chaque `TachePrevue` passe par `creerTache` avec `{ title, projectId, goalId, milestoneId, scheduledDate, estimatedDuration: 45, source: "plan_rebours", critique, pourquoi, actionData: { planId, noeud, ...(echeanceDure ? { echeanceDure } : {}) } }` ;
    - un refus « jour non travaillé » fait réessayer le jour travaillé suivant tant qu'il reste dans `[de, a]`. Sinon, on n'avance pas `placeJusqua` au-delà de la veille de cette date ;
    - à la fin, `placeJusqua` passe à la plus grande date entièrement traitée.
  - `placerFenetresActives(userId: string, maintenant: Date): Promise<void>` : tous les plans `valide` de l'utilisateur. Un échec est journalisé et n'arrête rien.

**Étapes :**
- [ ] **Tests qui échouent :**
  - Les occurrences de `propositions-ciblees` (min 1, par semaine) sur 14 jours donnent 2 dates espacées de 7 jours.
  - Un levier avec `module` n'a aucune occurrence. Un levier sans cadence non plus.
  - La fenêtre en phase 1 donne 3 tâches d'étape critiques, avec `echeanceDure` = fin de la phase 1 et aucune tâche de levier de phase 2 (`presse`).
  - `placerFenetre` exécuté deux fois le même jour : le second appel crée 0 tâche (point 2).
  - Une occurrence un samedi, refusée par `creerTache`, est placée le lundi. Un refus en fin de fenêtre laisse `placeJusqua` à la veille (point 3).
  - Un plan `remplace` : rien n'est placé.
- [ ] **Lancer** `npx vitest run server/services/fil/plan-placement.test.ts`. Attendu : FAIL.
- [ ] **Implémenter**, puis brancher l'auto-planner.
- [ ] **Lancer** `npx vitest run server/services/fil server/services/auto-planner*.test.ts`. Attendu : PASS.
- [ ] **Commit :** `feat(plan): placement glissant des 2 prochaines semaines`.

---

### Tâche 6 : les routes

**Fichiers :**
- Modifier : `server/routes-fil.ts`
- Test : `server/routes-fil.test.ts` (ou le fichier de test des routes du fil existant)

**Interfaces :**
- `GET /api/fil/propositions` : chaque entrée `proposer_plan` porte en plus `frise: Frise`, calculée par `friseDuPlan(arguments.plan)`.
- `POST /api/fil/propositions/:id/ajuster-plan`, avec le corps `{ echeance?: string; reglages?: Reglage[] }` :
  - sans IA : on recopie les `arguments.plan` de la proposition, on y applique l'échéance (et on met `echeanceProposee: false`) ainsi que les réglages, on appelle `proposerHorsConversation(userId, "proposer_plan", …)`, puis on annule l'ancienne proposition ;
  - 400 si l'échéance n'est pas une date `YYYY-MM-DD` ;
  - 404 si la proposition n'est pas un `proposer_plan` de cet utilisateur.
- `GET /api/fil/objectifs/:id/plan` → `{ plan, frise, jalons }` pour le plan `valide`, ou 404. `jalons` contient l'état de chaque étape (`status`).
- Le « Refaire » (`POST /api/fil/objectifs/:id/proposer-etapes`) passe automatiquement par `proposerPlanPour` grâce au renvoi de la tâche 4.

**Étapes :**
- [ ] **Tests qui échouent** pour ces trois routes : forme des réponses, 400, 404, et annulation de l'ancienne proposition par `ajuster-plan`.
- [ ] **Lancer** les tests. Attendu : FAIL.
- [ ] **Implémenter.**
- [ ] **Lancer** les tests. Attendu : PASS.
- [ ] **Commit :** `feat(plan): routes de la frise (lecture, ajustement)`.

---

### Tâche 7 : la frise dans l'interface

**Fichiers :**
- Créer : `client/src/pages/aujourdhui/FrisePlan.tsx`
- Créer : `client/src/pages/aujourdhui/frise-logique.ts`, avec son test `frise-logique.test.ts`
- Modifier : `client/src/pages/aujourdhui/PropositionEtapes.tsx`, où `CartePropositionEtapes` affiche `FrisePlan` quand `outil === "proposer_plan"`
- Modifier : `client/src/pages/project/MilestoneRoadmap.tsx`. Si `GET /api/fil/objectifs/:id/plan` répond, la frise en lecture remplace la liste verticale des étapes de cet objectif.
- Modifier : `client/src/locales/fr.ts`, `client/src/locales/en.ts`, sous les clés `plan.*`

**Interfaces :**
- `FrisePlan({ frise, mode: "proposition" | "lecture", propositionId?, onValider?, jalons? })` :
  - **Phases horizontales**, défilantes sur mobile, sans débordement de page. Chaque phase porte ses dates et ses étapes.
  - **Couleur critique** : une phase critique et une étape critique ont la bordure et la pastille « Critique » en rouge, avec le jeton de couleur existant du thème pour l'erreur.
  - **Leviers** : cliquer sur une phase l'ouvre et montre ses leviers. Chacun a son nom, sa cadence (« 1 à 2 par semaine »), la mention « Piloté par {module} » s'il a un module, et « non sourcé » si c'est le cas.
  - **Avertissements** : bandeau « serrée », « trop courte » (avec la date minimale), « méthode provisoire », « échéance proposée ». Liste des leviers écartés et de leurs raisons.
  - **En mode `proposition`** :
    - chaque levier a un interrupteur actif/inactif et un sélecteur de cadence de `min` à `max+2` ;
    - un champ date pour l'échéance ;
    - « Valider le plan » appelle la route de validation existante ;
    - « Appliquer mes modifications » appelle `ajuster-plan` ;
    - « Refaire » appelle la route existante.
  - **En mode `lecture`** : un marqueur « aujourd'hui », et l'état de chaque étape (faite, en cours, à venir) d'après `jalons`.
- `frise-logique.ts` (pur) :
  - `libelleCadence(c, t)` ;
  - `reglagesDepuis(etatLocal): Reglage[]`, qui ne contient que ce qui a changé ;
  - `phaseDuJour(frise, jour): number | null`.

**Étapes :**
- [ ] **Tests qui échouent** sur `frise-logique.ts` : `libelleCadence` donne « 1 à 2 par semaine » et « 1 par mois » ; `reglagesDepuis` est vide sans changement ; `phaseDuJour` donne la bonne phase, et `null` après l'échéance.
- [ ] **Lancer** `npx vitest run client/src/pages/aujourdhui/frise-logique.test.ts`. Attendu : FAIL.
- [ ] **Implémenter** la logique, puis les composants.
- [ ] **Lancer** `npx vitest run client/src/pages/aujourdhui client/src/locales && npx tsc --noEmit -p .`. Attendu : PASS. Les gardes `jsx-guard` et `keys-exist` restent vertes.
- [ ] **Vérifier visuellement.** Ouvrir l'app en local avec `NAYA_SANS_TACHES_DE_FOND=1`, puis :
  - capturer la frise en proposition, à 390 px et sur ordinateur ;
  - vérifier que la phase 1 est rouge, que les leviers s'ouvrent et que la page ne déborde pas horizontalement.
- [ ] **Commit :** `feat(plan): frise à rebours dans l'interface`.

---

### Tâche 8 : vérification d'ensemble et mise en production (avec le « oui » de Jeanne)

- [ ] **Lancer** `npx vitest run` et `npx tsc --noEmit -p .`. Attendu : toute la suite verte, aucune nouvelle erreur de type.
- [ ] **Préparer la migration :**
  - créer une branche Neon à partir de la prod ;
  - y appliquer `0059` ;
  - vérifier `\d plans_objectif` et les deux colonnes `critique` ;
  - supprimer la branche **après accord de Jeanne**.
- [ ] **Avec le « oui » de Jeanne**, et seulement si aucun travail de fond n'est en cours :
  - appliquer `0059` en prod et l'inscrire dans `drizzle.__drizzle_migrations` (hash sha256 du fichier, `created_at` = `when` du journal) ;
  - ajouter `PLAN_REBOURS_USERS` sur Railway ;
  - pousser sur main ;
  - suivre `railway status --json` jusqu'à SUCCESS.
- [ ] **Vérifier en réel :**
  - demander le plan de l'objectif « premier client mode » de Jeanne (bouton Refaire ou route `proposer-etapes`) ;
  - vérifier que la frise apparaît, sans rien valider à sa place.
