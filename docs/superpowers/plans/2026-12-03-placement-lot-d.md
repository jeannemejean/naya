# Placement intelligent (lot d) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chaque matin, Naya range les journées selon le profil de journée de l'utilisatrice (prospection le matin, création l'après-midi pour Jeanne), place les tâches critiques en premier et ne les pousse jamais, regroupe les tâches de même nature en blocs, et empêche un levier du plan de disparaître plusieurs jours de suite. Tout déplacement visible est tracé dans la reprise, avec Annuler.

**Architecture:** Deux fonctions PURES dans `server/services/orchestre/` : `rangerJournee` (moments, critique d'abord, blocs) et `equilibrerLevier` (répartition des occurrences). Un orchestrateur `rangerLeMatin` les applique aux 7 prochains jours ouvrés dans l'auto-planner du matin, après la génération et avant le re-tassage final, qui reste le filet anti-chevauchement. La criticité entre dans `comparerRang`, donc dans `repackDayParRang`. Le profil vit dans `user_preferences.profil_journee` (migration 0061).

**Tech Stack:** Express, Drizzle/Neon, React Query, vitest, i18n `fr.ts`/`en.ts`.

**Spec:** `docs/superpowers/specs/2026-12-02-intelligence-taches-design.md` (§4 Placement intelligent ; décision 5 « on étend le chef d'orchestre »). L'apprentissage du profil (heures réelles, proposition de correction) est au lot (e).

## Global Constraints

- Textes via i18n (`t()`), garde anti-texte en dur (`client/src/locales/jsx-guard.test.ts`) ; clés fr ET en.
- Migration Drizzle numérotée (0061), répétée sur une branche Neon, appliquée en prod avant le push.
- Push sur main = déploiement : seulement avec le « oui » de Jeanne, jamais pendant un travail de fond.
- Activation : seulement pour `planReboursActifPour(userId)` (FIL_CONDUCTEUR_USERS + PLAN_REBOURS_USERS) — pas de nouvelle variable.
- Règles existantes toujours vraies : pas de tâche après la fin de journée, pas de chevauchement, créneaux réguliers d'abord, jamais dans le passé.
- Une tâche dont l'heure a été choisie par l'utilisatrice n'est jamais replacée par le rangement.
- Anti-objectif : aucune tâche ne bouge de moment (matin ↔ après-midi) ou de jour sans ligne de reprise annulable.

## Review Focus

1. **Aujourd'hui, après le déjeuner** : une tâche « matin » ne revient jamais dans le passé ; elle prend le premier créneau libre après maintenant (repli hors fenêtre). → test Task 3.
2. **Rendez-vous d'agenda et tâches terminées dans la fenêtre** : le rangement ne pose rien dessus. → test Task 3.
3. **Deuxième passage le même jour** : zéro déplacement, zéro ligne de reprise (idempotence). → tests Task 3 et Task 5.
4. **Tâche déplacée à la main, ou rangement annulé** : jamais rebougée le lendemain. → tests Task 2 et Task 5.
5. **Pause déjeuner désactivée** : la frontière matin/après-midi est `lunchBreakStart` (défaut 12:00), sans trou. → test Task 1.

---

### Task 1: Profil de journée (type, nature d'une tâche, stockage)

**Files:**
- Create: `shared/profil-journee.ts`, `shared/profil-journee.test.ts`
- Create: `migrations/0061_*.sql` (via `npx drizzle-kit generate`)
- Modify: `shared/schema.ts` (userPreferences : `profilJournee: jsonb("profil_journee").$type<ProfilJournee>()`, nullable — null = jamais demandé)
- Modify: le fichier qui exporte `assainirPatchPreferences` (accepter `profilJournee` validé par `schemaProfilJournee`, sinon l'ignorer) + son test

**Interfaces — Produces:**
- `NATURES = ["prospection", "creation", "reflexion", "admin"] as const`, `type Nature`
- `type Moment = "matin" | "apres_midi" | "indifferent"`
- `type ProfilJournee = Partial<Record<Nature, Moment>>`, `schemaProfilJournee` (zod, clés inconnues retirées, valeurs hors `Moment` refusées)
- `natureDe(t: { type?: string|null; taskEnergyType?: string|null; source?: string|null }): Nature | null`
- `fenetreDu(moment: Moment, j: { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean }): { debut: number; fin: number }` (minutes)

- [ ] **Step 1: tests qui échouent** (`shared/profil-journee.test.ts`)
  - `natureDe` : `{source:"prospection"}`, `{source:"relance_prospect"}`, `{type:"outreach"}`, `{taskEnergyType:"social"}` → `"prospection"` ; `{taskEnergyType:"creative"}`, `{type:"content", taskEnergyType:"execution"}` → `"creation"` ; `{taskEnergyType:"deep_work"}` → `"reflexion"` ; `{taskEnergyType:"admin"}`, `{taskEnergyType:"logistics"}`, `{type:"admin"}` → `"admin"` ; `{type:"planning"}` → `null`. La règle prospection passe avant les autres (`{type:"outreach", taskEnergyType:"creative"}` → prospection).
  - `fenetreDu` avec 09:00–18:00, déjeuner 12:00–13:00 : matin `{540, 720}`, après-midi `{780, 1080}`, indifférent `{540, 1080}`. Déjeuner désactivé : matin `{540, 720}`, après-midi `{720, 1080}`.
  - `schemaProfilJournee.parse({prospection:"matin", inconnu:"x"})` → `{prospection:"matin"}` ; `{creation:"soir"}` refusé.
  - `assainirPatchPreferences({profilJournee:{prospection:"matin"}})` le garde ; `{profilJournee:{prospection:"nuit"}}` l'écarte.
- [ ] **Step 2:** `npx vitest run shared/profil-journee.test.ts` → FAIL (module absent).
- [ ] **Step 3:** implémenter ; colonne + `npx drizzle-kit generate` (doit produire un seul `ALTER TABLE "user_preferences" ADD COLUMN "profil_journee" jsonb;`).
- [ ] **Step 4:** tests → PASS ; `npx tsc --noEmit` propre.
- [ ] **Step 5:** commit `feat(placement): profil de journée et nature d'une tâche`.

### Task 2: L'heure choisie par l'utilisatrice est épinglée

**Files:** Modify `server/services/taches/ecrire-tache.ts` (`modifierTache`), test `server/services/taches/ecrire-tache.test.ts`.

**Produces:** `actionData.heureChoisie === true` sur une tâche dont l'heure a été fixée par l'utilisatrice (PATCH client ou agent, qui passent tous deux par `modifierTache`). Les replacements internes de Naya (allègement, clôture) n'envoient pas d'heure et n'épinglent rien.

- [ ] **Step 1: tests qui échouent** : un patch `{scheduledTime:"15:00"}` écrit `actionData` = ancien actionData + `heureChoisie: true` ; `{scheduledDate:"2026-12-08"}` seul et `{scheduledTime:null}` n'ajoutent rien ; un actionData existant `{noeud:"x"}` est conservé.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** dans `modifierTache`, si `updates.scheduledTime` est une chaîne `HH:MM` fournie par le patch, fusionner `heureChoisie: true` dans l'`actionData` courant (objet, sinon `{}`), dans le même `updateTask`.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(placement): l'heure choisie à la main est épinglée`.

### Task 3: `rangerJournee` (pur)

**Files:** Create `server/services/orchestre/moments.ts`, `moments.test.ts`.

**Consumes:** Task 1 (`Nature`, `Moment`, `ProfilJournee`, `fenetreDu`).

**Produces:**
```ts
export interface ARanger { id: number; duree: number; nature: Nature | null; critique: boolean; groupe: string | null; rang: number; debutActuel: number | null }
export interface Journee { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean; plancher: number; respiration: number; occupees: { start: number; end: number }[] }
export function rangerJournee(taches: ARanger[], j: Journee, profil: ProfilJournee): Map<number, number> // id → nouveau début ; absente = ne bouge pas
```

Algorithme (à suivre exactement) :
1. Blocs : clé = `groupe ?? (nature ? "nature:" + nature : "seul:" + id)`. Un bloc garde l'ordre de `rang` de ses membres ; le rang d'un bloc = le meilleur rang de ses membres ; la nature d'un bloc = celle de son premier membre.
2. Trois passes, chacune dans l'ordre du rang des blocs : (a) blocs contenant une tâche critique ; (b) blocs dont le moment (`profil[nature] ?? "indifferent"`) n'est pas indifférent ; (c) le reste.
3. Placer un bloc : durée = somme des durées (pas de respiration entre membres, `respiration` après le bloc). Premier trou libre ≥ durée dans `fenetreDu(moment) ∩ [max(plancher, debut), fin]` ; sinon premier trou libre dans `[max(plancher, debut), fin]` ; sinon chaque membre seul (fenêtre, puis journée) ; un membre qui ne tient nulle part n'est pas dans le résultat. Libre = hors `occupees`, hors déjeuner (si `dejeuner`), hors ce qui est déjà posé (+ respiration).
4. Une tâche dont le nouveau début égale `debutActuel` n'est pas dans le résultat.

- [ ] **Step 1: tests qui échouent** (journée 09:00–18:00, déjeuner 12:00–13:00, plancher 540, respiration 0 sauf mention) :
  - profil `{prospection:"matin", creation:"apres_midi"}` ; une création de 60 min à 9:00 et une prospection de 30 min à 15:00 → prospection 540, création 780.
  - trois prospections de 30 min (rangs 0, 2, 4) et une admin indifférente (rang 1) → prospections 540, 570, 600 (un bloc contigu), admin 630.
  - une critique indifférente (rang 5) et une prospection matin (rang 0) occupant toute la matinée possible : la critique passe d'abord, à 540 ; la prospection suit.
  - `occupees` `[{start:540,end:600}]` (rendez-vous) → rien ne commence avant 600 dans la matinée.
  - plancher 870 (14:30) : une prospection « matin » de 30 min → 870 (repli, jamais avant le plancher).
  - une création de 400 min (plus longue que l'après-midi) → posée dans la journée hors fenêtre si elle tient, sinon absente du résultat.
  - respiration 10 : deux blocs de natures différentes sont séparés de 10 min ; deux membres d'un même bloc ne le sont pas.
  - idempotence : réappliquer le résultat (chaque `debutActuel` = nouveau début) → `Map` vide.
- [ ] **Step 2:** `npx vitest run server/services/orchestre/moments.test.ts` → FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(placement): ranger une journée par moments, critique d'abord, en blocs`.

### Task 4: La criticité entre dans le rang ; `equilibrerLevier` (pur)

**Files:** Modify `server/services/orchestre/contrainte.ts` (+ test), `server/storage.ts` (`fixOverlappingTasks` : passer `critique: t.critique` dans les rangs). Create `server/services/orchestre/equilibre.ts`, `equilibre.test.ts`.

**Produces:**
- `Rangeable.critique?: boolean` ; `comparerRang` : une tâche critique passe devant toute tâche non critique, puis l'ordre actuel (échéance, dureté, priorité, ancienneté). Les échéances dures qui tombent avant demain restent admises d'abord par `repackDayParRang` (inchangé).
- `equilibrerLevier(occ: { id: number; date: string }[], jours: string[]): { id: number; date: string }[]` — les déplacements seulement.
  Règle : `n` = nombre d'occurrences, `L` = `jours.length`, `seuil = ceil(L / n) + 1`. Indices = position de la date dans `jours` (une date hors `jours` : on ne touche à rien, retour `[]`). On répartit si un jour porte 2 occurrences alors que `n ≤ L`, ou si l'écart entre deux indices consécutifs, ou l'indice de la première, atteint `seuil`. Répartition : la k-ième (triée par date puis id) va à `jours[floor(k * L / n)]` ; on ne rend que celles qui changent.

- [ ] **Step 1: tests qui échouent**
  - `comparerRang` : une critique sans échéance passe devant une non-critique à échéance souple demain ; entre deux critiques, l'échéance la plus proche d'abord.
  - `repackDayParRang` : journée trop pleine, une critique de priorité 2 sans échéance et une non-critique priorité 1 : c'est la non-critique qui déborde.
  - `equilibrerLevier` sur 7 jours `J0..J6` : `[J0, J0, J1]` (3 occ.) → répartis en `J0, J2, J4` (rend 2 déplacements) ; `[J0, J3, J5]` → `[]` (seuil 4 non atteint) ; `[J4]` seul → `[]` (n=1, seuil 8) ; `[J0, J1, J5, J6]` (n=4, seuil 3, écart 4) → `J0, J1, J3, J5` ; une date hors horizon → `[]`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** run `npx vitest run server/services/orchestre server/services/schedule-repack` → PASS.
- [ ] **Step 5:** commit `feat(placement): la critique garde sa place ; un levier ne disparaît plus`.

### Task 5: `rangerLeMatin` (orchestration, journal, annulation)

**Files:** Create `server/services/orchestre/rangement.ts`, `rangement-deps.ts`, `rangement.test.ts`. Modify `server/services/reprise/index.ts` (annulation, `NON_ANNULABLES` inchangé), `server/services/reprise/deps.ts` si besoin, `server/services/auto-planner.ts`.

**Consumes:** Tasks 1–4.

**Produces:**
- `estRangeable(t, aujourdhui: string, plancherAujourdhui: number): boolean` — vrai si : non terminée, non archivée, `scheduledDate` posée, `schedulingMode !== "fixed"`, `ritualId == null`, `contentId == null`, pas d'échéance d'atelier (`echeanceAtelier`), `source` ∉ {`relance_prospect`, `vie_perso`, `fil_cloture`}, `type !== "milestone"`, pas `actionData.heureChoisie`, et, aujourd'hui, sans heure ou commençant à `plancherAujourdhui` ou après.
- `DepsRangement` : `profil(userId)`, `journee(userId, jour, maintenant)` (horaires, déjeuner, respiration, agenda, plancher), `taches(userId, de, a)`, `joursOuvres(userId, depuis, n)`, `deplacer(id, { scheduledDate?, scheduledTime, scheduledEndTime })`, `journal(lignes)`, `fixOverlappingTasks(userId, depuis)`.
- `rangerLeMatin(userId, maintenant, deps): Promise<{ deplacees: number }>`.

Comportement :
1. Horizon = `joursOuvres(aujourdhui, 7)`.
2. Équilibre : pour chaque `actionData.noeud` des tâches `source === "plan_rebours"` rangeables dont la clé est une occurrence (`cle` = `noeud|YYYY-MM-DD`) et sans `actionData.jourChoisi`, sur l'horizon privé d'aujourd'hui : `equilibrerLevier`. Chaque déplacement → date changée, heure remise à null ; ligne `equilibre`, raison « « {titre} » disparaissait plusieurs jours de suite : je l'ai mise au {jourLong}. ».
3. Moments (seulement si `profil` non null) : pour chaque jour de l'horizon, `rangerJournee` sur les rangeables du jour (rang = `comparerRang` avec `critique`), `occupees` = tout le reste du jour (tâches non rangeables avec heure, terminées, agenda). Ligne `moment` seulement quand la moitié de journée change (début avant/après `dejeunerDebut`) ou quand la tâche n'avait pas d'heure et reçoit un moment préféré ; raison « Passée au matin : c'est ton moment pour {nature}. » / « … à l'après-midi … ».
4. Écritures (`deplacer`), puis `journal` en un lot, puis `fixOverlappingTasks(userId, aujourdhui)`.
5. Annulation (`annulerReprise`) : `moment` → remet `avant.scheduledDate/scheduledTime/scheduledEndTime` et pose `actionData.heureChoisie = true` ; `equilibre` → remet `avant.scheduledDate`, heure null, pose `actionData.jourChoisi = true`. Puis re-tassage comme les autres cas.
6. Auto-planner : nouvelle étape « 2 bis » après la boucle de génération et avant le filet final, sous `planReboursActifPour(userId)`, en `.catch` journalisé (un échec n'arrête rien).

- [ ] **Step 1: tests qui échouent** (deps en mémoire, style `reprise/index.test.ts`) :
  - profil prospection matin : une prospection à 15:00 demain passe le matin ; une ligne `moment` avec `avant`/`apres` ; `fixOverlappingTasks` appelé une fois.
  - une tâche à `heureChoisie`, un rituel, une étape de post, une tâche terminée : jamais déplacés.
  - aujourd'hui avec `maintenant` = 14:00 : une tâche de 10:00 non faite n'est pas rangée (avant le plancher).
  - deuxième appel sur l'état produit par le premier : `deplacees === 0`, aucune ligne.
  - profil null : aucun déplacement de moment ; l'équilibre tourne quand même.
  - équilibre : trois occurrences d'un même levier le même jour → réparties, lignes `equilibre`.
  - `annulerReprise` d'une ligne `moment` remet l'heure et épingle ; un `rangerLeMatin` suivant ne la bouge plus. Idem `equilibre` avec `jourChoisi`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter (deps réelles : préférences via `storage.getUserPreferences`, agenda via `getCalendarBlockedRanges` en best-effort comme `place-today-runner.ts`, journal via l'écriture de lot de la reprise).
- [ ] **Step 4:** `npx vitest run server/services/orchestre server/services/reprise server/services/auto-planner*` → PASS.
- [ ] **Step 5:** commit `feat(placement): rangement du matin, tracé et annulable`.

### Task 6: Nature des leviers du plan

**Files:** Modify `server/services/methodes/types.ts` (`nature?: Nature` optionnel sur `Etape` et `Levier` dans le schéma), la méthode « premier-client-agence-creative » de la bibliothèque, `server/services/fil/plan-placement.ts` (`poser` : `taskEnergyType` déduit de la nature), consigne de la méthode provisoire (`preparer.ts` : champ `"nature"` facultatif parmi les 4).

**Produces:** `ENERGIE_DE_NATURE: Record<Nature, string>` = `{ prospection: "social", creation: "creative", reflexion: "deep_work", admin: "admin" }` (dans `shared/profil-journee.ts`) ; `natureDe` relit ces valeurs.

Natures de la méthode existante : `prospection-froid`, `engagement-marques`, `propositions-ciblees`, `relances`, `suivi-contacts-chauds`, `evenements-ouverts` → prospection ; contenu, réels, Substack, contenu pour les créatifs → creation ; presse, AO → reflexion ; les étapes de fondation (liste, offre, vitrine) → reflexion. Ajustements aux ids réels du fichier.

- [ ] **Step 1: tests qui échouent** : `validerMethode` accepte une méthode avec `nature` et sans ; chaque levier de la méthode existante a une nature ; `placerFenetre` crée la tâche d'un levier prospection avec `taskEnergyType: "social"` et `natureDe` de cette tâche vaut `"prospection"` ; une méthode provisoire avec `nature: "inconnue"` voit le champ retiré (pas d'échec).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** `npx vitest run server/services/methodes server/services/fil` → PASS.
- [ ] **Step 5:** commit `feat(placement): les leviers du plan portent leur nature`.

### Task 7: Écrans (réglages, question unique, journal)

**Files:** Create `client/src/components/ProfilJournee.tsx` (+ test). Modify `client/src/pages/settings.tsx`, `client/src/pages/aujourdhui/index.tsx`, `client/src/pages/aujourdhui/CarteReprise.tsx`, `client/src/locales/fr.ts`, `client/src/locales/en.ts`.

**Consumes:** `GET/PATCH /api/preferences` (`profilJournee`), Task 1 types.

- `ProfilJournee` : 4 lignes (Prospection, Création, Réflexion, Administratif), chacune un choix à trois boutons Matin / Après-midi / Peu importe ; `onChange(profil)`.
- Réglages : une carte « Profil de journée » sous les horaires, enregistrée par `PATCH /api/preferences { profilJournee }`.
- Accueil : si `planReboursActifPour` côté serveur (exposer `placementActif: boolean` dans `GET /api/preferences`) et `profilJournee === null`, une carte « Quand travailles-tu le mieux ? » avec le composant, « Enregistrer » et « Plus tard » (Plus tard enregistre `{}` : tout « Peu importe », modifiable dans Réglages). Elle ne revient plus ensuite.
- CarteReprise : libellés `accueil.reprise.action.moment` et `accueil.reprise.action.equilibre`.
- Clés : `profilJournee.{titre, question, natures.{prospection,creation,reflexion,admin}, moments.{matin,apres_midi,indifferent}, enregistrer, plusTard, aide}`.
- Tenir à 390 px de large.

- [ ] **Step 1: tests qui échouent** : le composant rend 4 lignes × 3 choix et appelle `onChange` avec `{prospection:"matin"}` ; la carte d'accueil s'affiche avec `profilJournee: null, placementActif: true` et pas avec `{}` ; jsx-guard passe ; fr/en ont les mêmes clés.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** `npx vitest run client` → PASS ; `npx tsc --noEmit` propre ; captures desktop + 390 px (Chrome headless, maquette hors repo).
- [ ] **Step 5:** commit `feat(placement): profil de journée dans Réglages et à l'accueil`.

### Task 8: Répétition sur une copie Neon

- [ ] Créer une branche Neon depuis prod, appliquer 0061, lancer `rangerLeMatin` pour Jeanne via un script tsx avec `NAYA_SANS_TACHES_DE_FOND=1` et un profil `{prospection:"matin", creation:"apres_midi"}` posé sur la copie seulement.
- Attendu : aucune tâche après la fin de journée, aucun chevauchement (requête de contrôle), aucune tâche épinglée/rituel/post déplacé, nombre de lignes `moment` cohérent, second passage = 0.
- [ ] Suite complète `npx vitest run` + `npx tsc --noEmit` → verts. Ledger, revue finale, puis demander le « oui » (migration 0061 en prod, push), et la suppression de la copie Neon.
