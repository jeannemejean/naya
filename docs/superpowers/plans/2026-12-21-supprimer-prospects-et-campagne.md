# Supprimer un prospect depuis Réponses, et une campagne de prospection — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** « Supprimer ce prospect » dans une conversation de Réponses, et « Supprimer la campagne » (prospects archivés, ou supprimés si la case est cochée).

**Architecture:** côté serveur, la route de suppression de campagne sort de `routes.ts` vers un module à dépendances injectées qui réutilise `storage.deleteLeads` (une transaction par prospect) puis `storage.deleteProspectionCampaign`. Côté client, la conversation réutilise `SupprimerProspectsDialog` ; une nouvelle boîte `SupprimerCampagneDialog` porte la case.

**Tech Stack:** Express, Drizzle (Postgres Neon), React + react-query + react-i18next, vitest (base simulée, rendu statique).

**Spec:** `docs/superpowers/specs/2026-12-21-supprimer-prospects-et-campagne-design.md`

## Global Constraints

- Sans migration ; jamais `drizzle-kit push` ; aucun appel IA.
- Textes d'interface dans `client/src/locales/fr.ts` ET `en.ts` (tutoiement en français).
- `npx tsc --noEmit` à zéro ; `DATABASE_URL='postgresql://x:x@127.0.0.1:1/x' npx vitest run` ; `npm run build`.
- Commits par chemins, jamais `git add -A`.

## Review Focus

1. Campagne dont un prospect a un envoi en cours, case cochée → 409, la campagne et ce prospect restent ; les autres prospects sont partis (une transaction chacun) — test route.
2. Campagne d'une autre utilisatrice → 404, rien n'est supprimé — test route.
3. Prospects archivés et prospects test de la campagne : supprimés aussi quand la case est cochée — test storage (requête des ids sans filtre `archived_at`).
4. Campagne supprimée alors qu'une tâche « Valider les messages préparés… » est ouverte → tâche rangée (archivée), pas supprimée — test storage.
5. Conversation dont le prospect vient d'être supprimé → la vue se ferme, pas d'écran d'erreur — `onDone` appelle `onFermee` (relu à la main, composant non rendu en test).

---

### Task 1: Stockage — ids des prospects d'une campagne, tâche de validation rangée

**Files:**
- Modify: `server/storage.ts` (interface `IStorage` + `DatabaseStorage`)
- Test: `server/storage.suppression.test.ts`

**Interfaces:**
- Produces: `getLeadIdsOfProspectionCampaign(campaignId: number, userId: string): Promise<number[]>` — tous les prospects rattachés, archivés et prospects test compris.
- Produces: `deleteProspectionCampaign` archive en plus (`archivedAt = now`) les tâches `taskType = 'prospection_validation'`, `completed = false`, `archivedAt IS NULL`, de l'utilisatrice, dont `actionData->>'prospectionCampaignId'` vaut l'id.

- [ ] Test `getLeadIdsOfProspectionCampaign` : SQL rendu filtre `prospection_campaign_id = $1 and user_id = $2`, sans `archived_at` ; rend `[151, 153, 154]` pour des lignes `{id}`.
- [ ] Test `deleteProspectionCampaign` : le journal contient `update:tasks` ; le `where` rendu contient `prospection_validation`, `completed`, `archived_at` et l'id de campagne en paramètre.
- [ ] Lancer : `npx vitest run server/storage.suppression.test.ts` → FAIL.
- [ ] Implémenter, relancer → PASS. Commit.

### Task 2: Route — `DELETE /api/prospection/campaigns/:id`

**Files:**
- Create: `server/routes-suppression-campagne.ts`
- Modify: `server/routes.ts` (retirer l'ancienne route, enregistrer la nouvelle près de `registerSuppressionLeadsRoutes`)
- Test: `server/routes-suppression-campagne.test.ts`

**Interfaces:**
- Consumes: Task 1 ; `deleteLeads`, `getProspectionCampaign`, `deleteProspectionCampaign` (existants).
- Produces: `registerSuppressionCampagneRoutes(app: Express, deps?: DepsSuppressionCampagne)` ; `DepsSuppressionCampagne = Pick<IStorage, "getProspectionCampaign" | "getLeadIdsOfProspectionCampaign" | "deleteLeads" | "deleteProspectionCampaign">`.
- Réponses : 200 `{ ok: true, prospects: "archives" }` ; 200 `{ ok: true, prospects: "supprimes", supprimes: n, bloques: n }` ; 409 `{ message: "prospects_restants", supprimes: n, refuses: [...] }` ; 400 `invalid_id` ; 404 `not_found` ; 500 `delete_failed`.

- [ ] Tests : archiver par défaut (aucun `deleteLeads`) ; `?prospects=supprimer` → `deleteLeads([151,153,154], "u1")` puis suppression de la campagne ; un refus → 409 et campagne gardée ; campagne d'une autre → 404 ; id invalide → 400 ; exception → 500 sans détail ; sans prospects + `supprimer` → campagne supprimée sans appeler `deleteLeads`.
- [ ] FAIL, implémenter, PASS. Commit.

### Task 3: Réponses — « Supprimer ce prospect »

**Files:**
- Modify: `client/src/pages/outreach/ConversationView.tsx`, `client/src/locales/fr.ts`, `client/src/locales/en.ts`
- Test: `client/src/pages/outreach/ConversationView.suppression.test.tsx`

**Interfaces:**
- Produces: `export function BoutonSupprimerProspect({ onClick }: { onClick: () => void })` dans `ConversationView.tsx` ; libellé `outreach.suppression.boutonFiche` (« Supprimer ce prospect » existant).
- En-tête : bouton à droite ; `SupprimerProspectsDialog ids={[lead.id]}` ; `onDone` → `onFermee()` si l'id est supprimé.

- [ ] Test (rendu statique) : le bouton affiche « Supprimer ce prospect », porte la classe `text-destructive` et `type="button"`.
- [ ] FAIL, implémenter, PASS. Commit.

### Task 4: Campagne — « Supprimer la campagne »

**Files:**
- Create: `client/src/pages/outreach/dialogs/SupprimerCampagneDialog.tsx`
- Modify: `client/src/pages/outreach/dialogs/suppression-messages.ts` (+ test), `client/src/pages/outreach/useOutreach.ts`, `client/src/pages/outreach/CampaignWorkspace.tsx`, `client/src/locales/fr.ts`, `client/src/locales/en.ts`
- Test: `client/src/pages/outreach/dialogs/suppression-messages.test.ts`

**Interfaces:**
- Produces: `urlSuppressionCampagne(id: number, supprimerProspects: boolean): string` → `/api/prospection/campaigns/7` ou `/api/prospection/campaigns/7?prospects=supprimer`.
- Produces: `messageSuppressionCampagne(r: ResultatSuppressionCampagne | { erreur: "prospects_restants"; refuses: {raison: string}[] } | { erreur: "echec" }): MessageSuppression` — succès archivés / succès supprimés (count) / refus envoi en cours (count) / échec.
- Produces: `useDeleteProspectionCampaign()` ; invalide `/api/leads`, `/api/prospection`, `/api/reponses`, `/api/tasks`.
- Clés `outreach.suppressionCampagne.*` (fr/en) : `bouton`, `titre`, `description`, `case`, `archives`, `confirmer`, `annuler`, `enCours`, `succesArchives`, `succesSupprimes`, `restants`, `erreur`.

- [ ] Tests purs : `urlSuppressionCampagne` (deux cas) ; `messageSuppressionCampagne` (quatre cas).
- [ ] FAIL, implémenter, PASS. Bouton dans l'en-tête (`variant="ghost"`, `text-destructive`, icône `Trash2`), compte = prospects dont `prospectionCampaignId === id` (archivés et test compris), retour à `/outreach` après succès. Commit.

### Task 5: Vérifications

- [ ] `npx tsc --noEmit` → 0 erreur.
- [ ] `DATABASE_URL='postgresql://x:x@127.0.0.1:1/x' npx vitest run` → tout vert.
- [ ] `npm run build` → OK.
