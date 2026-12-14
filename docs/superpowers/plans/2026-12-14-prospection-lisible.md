# Prospection lisible — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La fiche prospect s'ouvre sur un Suivi (où on en est + fil des messages), la campagne affiche « À toi de jouer » et une liste filtrée par état, le Pipeline disparaît.

**Architecture:** Deux fonctions pures côté serveur (`construireSuivi`, `etatProspect` / `construireAFaire`) nourries par deux routes de lecture (`GET /api/leads/:id/suivi`, `GET /api/prospection/a-faire`). Les écrans ne font qu'afficher et appeler les routes d'action existantes. Le connecteur Claude lit les mêmes routes.

**Tech Stack:** Express + Drizzle (Neon), React + react-query + i18next, vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-prospection-lisible-design.md`

## Global Constraints

- Aucune règle d'envoi, de validation ou de salve ne change ; les écrans appellent les routes d'action existantes.
- Pas de migration de base.
- Textes d'interface dans `client/src/locales/fr.ts` ET `en.ts` ; `locales.test.ts`, `keys-exist.test.ts`, `jsx-guard.test.ts` verts ; aucun texte en dur nouveau dans le JSX.
- Tokens naya-* existants, aucune couleur en dur.
- Le texte affiché pour une étape envoyée est celui qui est parti (`outreach_messages.body`), jamais le brouillon.
- Un prospect test (`estLeadTest`) : son fil s'affiche ; il ne compte ni dans `a-faire` ni dans les comptes des filtres.
- `npx tsc --noEmit` → 0 erreur ; `DATABASE_URL=postgresql://ci:ci@127.0.0.1:5432/x npx vitest run` → tout vert.
- Trois mises en ligne, chacune confirmée par Jeanne : après Task 3, après Task 6, après Task 8.

## Review Focus

1. Prospect inscrit sur une campagne dont la séquence a des branches (`if_invite_accepted` / `if_invite_not_accepted`) : le passé ne montre que le chemin suivi, l'avenir la branche « si acceptée » tant que rien n'est tranché — test `branches` (Task 1).
2. Prospect qui a répondu puis dont la séquence a repris (`etatAvantReponse`) : l'état ne doit pas rester « a répondu » si la conversation est `traitee` et la séquence `active` — test `reprise après réponse` (Task 4).
3. Étape `claimed` sans `sentAt` (envoi interrompu) : « envoi en cours », jamais « envoyé » ni absente — test `claimed` (Task 1).
4. Prospect sans campagne ou campagne d'une autre utilisatrice : 404 sur `/suivi`, exclu de `a-faire` — tests Task 2 et Task 5.
5. Invitation sans note : `sansNote: true` dans le fil, pas un texte vide trompeur ni un ancien `message1` — test `invitation sans note` (Task 1).

---

## Temps 1 — la fiche prospect

### Task 1: `construireSuivi` (pur)

**Files:**
- Create: `server/services/prospection/suivi.ts`
- Test: `server/services/prospection/suivi.test.ts`

**Interfaces:**
- Consumes: `roleDeTouche(steps, index)` (`server/services/sequence-message.ts`), `stepOrderFromMessageType(messageType)` (`server/services/sequence-engine.ts`), `raisonDeRetenue(lead)` (`server/services/prospection-validation.ts`).
- Produces:

```ts
export type CodeEtatSuivi = "hors_sequence" | "a_valider" | "retenu" | "pret" | "invitation_envoyee"
  | "en_cours" | "a_repondu" | "termine" | "ecarte";
export type ActionSuivi =
  | { type: "valider" }
  | { type: "linkedin_a_envoyer"; outreachMessageId: number }
  | { type: "repondre"; conversationId: number }
  | { type: "invitation_acceptee" };
export interface ElementFil {
  type: "envoye" | "envoi_en_cours" | "recu" | "sortant" | "a_venir";
  canal: "linkedin" | "email";
  date: string | null;          // ISO
  dateEstimee: boolean;
  stepId: number | null; stepOrder: number | null; role: string | null;
  texte: string; sujet: string | null;
  sansNote: boolean;
  accepteeLe: string | null;    // sur l'invitation envoyée
  conditionAVenir: "si_acceptee" | "si_non_acceptee" | null;
  edite: boolean; qualite: "ok" | "a_revoir" | null;
  action: ActionSuivi | null;
}
export interface Suivi { etat: { code: CodeEtatSuivi; phrase: string }; fil: ElementFil[]; action: ActionSuivi | null }
export interface EntreeSuivi {
  lead: { id: number; stage: string | null; validatedAt: Date | null; linkedinConnectedAt: Date | null; archivedAt: Date | null; enrichedProfile?: any };
  steps: { id: number; stepOrder: number; channel: string; delayDays: number; condition: string; role: string | null }[];
  etat: { status: string; currentStep: number; nextRunAt: Date | null; lastStepSentAt: Date | null; repliedAt: Date | null } | null;
  envois: { stepOrder: number; channel: string; status: string; sentAt: Date | null }[];          // outreach_step_sends
  messages: { id: number; messageType: string; subject: string | null; body: string; sentAt: Date | null }[]; // outreach_messages
  aVenir: { stepId: number; subject: string | null; body: string | null; edited: boolean; qualite: "ok" | "a_revoir" | null }[]; // règle de GET step-messages
  conversations: { id: number; channel: string; statut: string; messages: { sens: string; nature: string; subject: string | null; body: string; sentAt: Date }[] }[];
  maintenant: Date;
}
export function construireSuivi(e: EntreeSuivi): Suivi;
```

Phrases (copie exacte, dates au format « 12 déc. » en français, `Intl` fr-FR, fuseau Europe/Paris) :
- `hors_sequence` : « Pas encore en séquence »
- `a_valider` : « Pas encore contacté · messages à valider »
- `retenu` : la raison de `raisonDeRetenue`
- `pret` : « Validé · partira avec la prochaine salve »
- `invitation_envoyee` : « Invitation envoyée le {date}, en attente d'acceptation »
- `en_cours` : « {dernier envoi} le {date} · {prochaine étape} prévue le {date} » (ex. « Message envoyé le 12 déc. · relance prévue le 17 déc. ») ; sans prochaine étape : « {dernier envoi} le {date} »
- `a_repondu` : « A répondu le {date} · séquence arrêtée »
- `termine` : « Séquence terminée le {date} sans réponse »
- `ecarte` : « Écarté · rien ne part »

- [ ] **Step 1: Write the failing tests** in `suivi.test.ts`, one `describe` per behaviour, with a fixture of 4 steps (1 linkedin invitation always, 2 linkedin premier_message if_invite_accepted delay 1, 3 linkedin relance if_invite_accepted delay 5, 4 email email_ouverture if_invite_not_accepted delay 7):
  - `a valider` : stage `messages_ready`, validatedAt null, état null → `etat.code === "a_valider"`, `action.type === "valider"`, fil = invitation + premier message `a_venir`.
  - `invitation sans note` : aVenir step 1 body `""` → élément `{ type: "a_venir", sansNote: true, texte: "" }`.
  - `envoyé, texte parti` : envoi step 1 `sent` 10 déc. + message `step_1` body « Hello » et aVenir step 1 body « Brouillon » → élément `envoye` texte « Hello », date 10 déc.
  - `claimed` : envoi step 2 `claimed` sentAt null → élément `envoi_en_cours`.
  - `acceptée` : linkedinConnectedAt 11 déc. → invitation `accepteeLe` = 11 déc. ; étape 4 (`if_invite_not_accepted`) absente du fil.
  - `branches` : invitation envoyée, non acceptée → étape 2 `a_venir` avec `conditionAVenir: "si_acceptee"` ; étape 4 `conditionAVenir: "si_non_acceptee"` ; phrase « Invitation envoyée le 10 déc., en attente d'acceptation ».
  - `dates à venir` : état active, currentStep 2, nextRunAt 17 déc. → étape 3 date 17 déc. `dateEstimee: true` ; étape suivante = 17 déc. + delayDays.
  - `réponse` : conversation linkedin `a_traiter` avec message entrant 13 déc. → élément `recu` à sa date, `action.type === "repondre"`, code `a_repondu`, phrase « A répondu le 13 déc. · séquence arrêtée ».
  - `linkedin à la main` : message `step_2` sentAt null (brouillon) + état `awaiting_linkedin` → élément `a_venir` étape 2 avec `action: { type: "linkedin_a_envoyer", outreachMessageId }`.
  - `ordre` : le fil est trié par date, éléments sans date (à venir non datés) à la fin, dans l'ordre des étapes.
  - `invitation sans retour` : invitation envoyée, linkedinConnectedAt null, aucune autre action → `action.type === "invitation_acceptee"` (bouton « Elle a accepté » posé sur l'invitation).
  - `écarté` : stage `no_follow` → code `ecarte`, aucune action.

- [ ] **Step 2: Run** `DATABASE_URL=postgresql://ci:ci@127.0.0.1:5432/x npx vitest run server/services/prospection/suivi.test.ts` — Expected: FAIL (module absent).
- [ ] **Step 3: Implement `construireSuivi`.** Passé = étapes dont un envoi existe (jointure envoi ↔ message par `stepOrderFromMessageType(messageType) === stepOrder`). Avenir = étapes après `currentStep` ; une étape à condition d'invitation est gardée seulement si compatible avec `linkedinConnectedAt` (acceptée → seulement `if_invite_accepted`/always ; refus impossible à savoir → les deux avec `conditionAVenir`). Conditions `if_opened`/`if_not_opened`/`if_clicked` : gardées avec `conditionAVenir: null`.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(prospection): construireSuivi, le fil d'un prospect`.

### Task 2: route `GET /api/leads/:id/suivi`

**Files:**
- Create: `server/routes-prospection-suivi.ts` (`export function registerSuiviRoutes(app: Express)`)
- Modify: `server/routes-prospection-apprentissage.ts` — extraire en export `contexteLead` et `messagesEtapesAffichables(c): Promise<StepMessageDTO[]>` (la boucle actuelle de `GET step-messages`, inchangée), la route les réutilise.
- Modify: `server/routes.ts` — appeler `registerSuiviRoutes(app)` à côté de `registerApprentissageRoutes(app)` (l. ~11587).
- Test: `server/routes-prospection-suivi.test.ts` (même harnais que `routes-prospection-apprentissage.test.ts` : `storage` mocké, serveur sur port libre).

**Interfaces:**
- Consumes: `construireSuivi` (Task 1) ; storage : `getLead`, `getProspectionCampaign`, `getSequenceSteps`, `getLeadSequenceState`, `getOutreachMessages(userId, leadId)`, `getInboxConversation(leadId, channel)` pour `linkedin` et `email`, `getInboxMessages(conversationId)`, et les envois `outreach_step_sends` du prospect (ajouter `getStepSendsForLead(leadId: number): Promise<OutreachStepSend[]>` au storage s'il n'existe pas, interface + implémentation Drizzle).
- Produces: `GET /api/leads/:id/suivi` → `Suivi` (200) | 404 `{ message: "not_found" }`. Un prospect sans campagne rend 200 avec `etat.code = "hors_sequence"` et un fil vide (pas 404 : sa fiche s'ouvre aussi).

- [ ] **Step 1: Failing tests**: 404 pour un prospect d'une autre utilisatrice ; 200 avec `etat.code` et `fil` pour un prospect de campagne ; prospect sans campagne → `hors_sequence` ; `GET step-messages` rend toujours la même chose qu'avant (test existant vert).
- [ ] **Step 2: Run** `npx vitest run server/routes-prospection-suivi.test.ts server/routes-prospection-apprentissage.test.ts` — Expected: FAIL sur les nouveaux.
- [ ] **Step 3: Implement** route + extraction.
- [ ] **Step 4: Run** — Expected: PASS. `npx tsc --noEmit` → 0.
- [ ] **Step 5: Commit** `feat(prospection): GET /api/leads/:id/suivi`.

### Task 3: la fiche s'ouvre sur Suivi

**Files:**
- Create: `client/src/pages/outreach/SuiviProspect.tsx`, `client/src/pages/outreach/suivi-affichage.ts` (+ `.test.ts`)
- Modify: `client/src/pages/outreach/LeadDetail.tsx` (onglets `suivi` | `profil` | `audit`, défaut `suivi` ; l'onglet `sequence` disparaît), `client/src/pages/outreach/useOutreach.ts` (`useSuivi(leadId)` sur `[`/api/leads/${leadId}/suivi`]` ; toute mutation existante qui invalide `/api/leads` ou `step-messages` invalide aussi la clé suivi), `client/src/locales/fr.ts`, `en.ts`.
- Delete si plus utilisé : la section Séquence de `LeadDetail` ; `MessagesProspect.tsx` reste (son `BriefPanel` et `MessageCarte` sont réutilisés).

**Interfaces:**
- Consumes: `Suivi`, `ElementFil`, `ActionSuivi` (Task 1, types recopiés dans `client/src/pages/outreach/types.ts`) ; hooks existants `useValidateLeads`, `useUpdateLead` (écarter = `stage: 'no_follow'`), `useLinkedInTaskAction(campaignId)` (envoyé / passer), `useInvitationAcceptee`, `useEditStepMessage`, `useEcarterStepMessage` ; lien Réponses via `lienReponses({ conversation })` (`reponses-logique.ts`).
- Produces: `export function libelleElement(e: ElementFil, t: TFunction): string` dans `suivi-affichage.ts` (« Invitation · envoyée le 10 déc. · acceptée le 11 », « Relance · prévue le 17 déc. (annulée s'il répond) », « Si elle accepte : message · +1 jour »).

Suivi = en haut `etat.phrase` dans un encadré, puis le fil (pastille verte envoyé, mauve prochain, grise à venir, réponses du prospect sur fond salvia), chaque élément `a_venir` rédigé est modifiable / écartable via `MessageCarte`, l'action de l'élément est un bouton sur l'élément ; sous le fil, `BriefPanel` replié « Pourquoi ce prospect ».

- [ ] **Step 1: Failing tests** `suivi-affichage.test.ts` : `libelleElement` pour envoyé+acceptée, à venir estimé, `si_acceptee`, invitation sans note (« Invitation sans note »), reçu.
- [ ] **Step 2: Run** `npx vitest run client/src/pages/outreach/suivi-affichage.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `suivi-affichage.ts`, `SuiviProspect.tsx`, onglets de `LeadDetail`, clés fr/en.
- [ ] **Step 4: Run** the test + `npx vitest run client/src/locales` + `npx tsc --noEmit` — Expected: PASS, 0.
- [ ] **Step 5: Vérifier dans l'app** (skill `run`, serveur local `NAYA_SANS_TACHES_DE_FOND=1` sur une branche Neon de test) : ouvrir un prospect envoyé, un à valider, un avec réponse ; capture de chaque Suivi.
- [ ] **Step 6: Commit** `feat(prospection): la fiche prospect s'ouvre sur son suivi`. **Mise en ligne 1, avec l'accord de Jeanne.**

## Temps 2 — la page campagne

### Task 4: `etatProspect` et `construireAFaire` (purs)

**Files:**
- Create: `server/services/prospection/a-faire.ts`, `a-faire.test.ts`

**Interfaces:**
- Consumes: `estValide` (`prospection-validation.ts`), `raisonDeRetenue`, `estLeadTest` (`prospection-mode-test.ts`).
- Produces:

```ts
export type EtatListe = "a_valider" | "prets" | "en_cours" | "ont_repondu" | "termines" | "ecartes" | "autres";
export function etatProspect(p: {
  stage: string | null; validatedAt: Date | null; archivedAt: Date | null;
  sequence: string | null;            // lead_sequence_state.status, null si jamais inscrit
  conversationATraiter: boolean;
}): EtatListe;
export type TypeAFaire = "a_valider" | "linkedin_a_envoyer" | "reponses_a_traiter" | "retenus_sans_validation" | "prets_pour_salve";
export interface LigneAFaire { type: TypeAFaire; campagneId: number; campagneNom: string; nombre: number; prospectIds: number[] }
export interface AFaire {
  lignes: LigneAFaire[];                                   // nombre > 0 seulement, dans l'ordre des types ci-dessus
  comptes: Record<number, Record<EtatListe, number>>;      // par campagne, hors prospects test
  etats: Record<number, EtatListe>;                        // par prospect (test compris, pour filtrer la liste)
  salvesEnCours: { campagneId: number; salveId: number; parJour: number; finPrevue: string | null }[];
  sansCampagne: number;                                    // prospects non archivés sans campagne
}
export function construireAFaire(e: {
  campagnes: { id: number; nom: string; active: boolean }[];
  prospects: { id: number; campagneId: number | null; stage: string | null; validatedAt: Date | null; archivedAt: Date | null; test: boolean; sequence: string | null; conversationATraiter: boolean; enrichedProfile?: any }[];
  linkedinAEnvoyer: { leadId: number; campagneId: number; bloquant: boolean }[];
  salves: { id: number; campagneId: number; statut: string; parJour: number; finPrevue: Date | null }[];
}): AFaire;
```

Règles `etatProspect`, dans cet ordre : archivé → `autres` ; `stage === "no_follow"` ou `sequence ∈ {excluded_audience}` → `ecartes` ; `conversationATraiter` ou `sequence === "stopped_replied"` → `ont_repondu` ; `sequence ∈ {completed, bounced, failed, unsubscribed}` → `termines` ; `sequence ∈ {active, awaiting_linkedin, paused}` → `en_cours` ; `stage === "messages_ready"` et non validé → `a_valider` ; validé et `sequence === null` → `prets` ; sinon `autres`.
`prets_pour_salve` ne compte que les campagnes `active`. `retenus_sans_validation` = non validé et `raisonDeRetenue` non nul. `linkedin_a_envoyer` = lignes `bloquant`.

- [ ] **Step 1: Failing tests** : chaque règle de `etatProspect` ; `reprise après réponse` (conversation `traitee`, séquence `active` → `en_cours`) ; prospect test absent des `lignes` et `comptes` mais présent dans `etats` ; campagne en pause → pas de ligne `prets_pour_salve` ; lignes à 0 absentes ; `sansCampagne`.
- [ ] **Step 2: Run** `npx vitest run server/services/prospection/a-faire.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(prospection): états de prospect et « À toi de jouer »`.

### Task 5: route `GET /api/prospection/a-faire`

**Files:**
- Modify: `server/routes-prospection-suivi.ts` (même module que Task 2), `server/storage.ts` si un chargement groupé manque (`getLinkedInDraftsForCampaign` existe ; ajouter `getInboxConversationsATraiter(userId): Promise<{ leadId: number }[]>` si besoin).
- Test: `server/routes-prospection-suivi.test.ts`

**Interfaces:**
- Consumes: `construireAFaire` (Task 4) ; storage : `getProspectionCampaigns(userId)`, `getLeads(userId)`, `getEnrollmentsByCampaign(campaignId)`, `getLinkedInDraftsForCampaign(campaignId, userId)` (+ `bloquant` calculé comme la route `linkedin-tasks`), salves via la même lecture que `GET /api/prospection/campaigns/:id/salves`.
- Produces: `GET /api/prospection/a-faire[?campagneId=N]` → `AFaire` ; avec `campagneId` d'une autre utilisatrice → 404.

- [ ] **Step 1: Failing tests** : sans paramètre, lignes de deux campagnes ; avec `campagneId`, seulement celle-ci ; campagne d'une autre → 404.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** + tsc — Expected: PASS, 0.
- [ ] **Step 5: Commit** `feat(prospection): GET /api/prospection/a-faire`.

### Task 6: bandeau « À toi de jouer », onglet Prospects filtré, plus d'Aperçu

**Files:**
- Create: `client/src/pages/outreach/AToiDeJouer.tsx` (`{ campagneId?: number }`), `client/src/pages/outreach/filtres-prospects.ts` (+ `.test.ts`)
- Modify: `CampaignWorkspace.tsx` (bandeau sous l'en-tête ; onglets `prospects` (défaut) | `sequence` | `results` ; `?onglet=preview` → `prospects`), `ProspectsTab.tsx` (pastilles de filtre + `?filtre=` ; retirer `ValidationPanel`, `SalvesPanel`, `LinkedInAEnvoyer`, `BoutonLancerEnSalve` ; ajouter « Valider la sélection » à la barre groupée via `useValidateLeads`), `useOutreach.ts` (`useAFaire(campagneId?)` ; invalidée par toutes les mutations prospection existantes), `server/services/prospection-verification.ts` (`lienValidation` → `/outreach/campaigns/${id}?onglet=prospects&filtre=a_valider`, test mis à jour), locales fr/en.
- Delete: `PreviewTab.tsx`, `ValidationPanel.tsx`, `LinkedInAEnvoyer.tsx` et leurs imports ; `SalvesPanel.tsx` est réduit à son formulaire de salve (`FormulaireSalve`) et à la ligne « salve en cours » avec Arrêter, utilisés par le bandeau.

**Interfaces:**
- Consumes: `AFaire`, `EtatListe` (Task 4, types recopiés côté client), formulaire de salve existant (confirmé avant envoi).
- Produces: `export function filtrerProspects<T extends { id: number }>(prospects: T[], etats: Record<number, EtatListe>, filtre: EtatListe | "tous"): T[]` et `export const FILTRES: (EtatListe | "tous")[] = ["tous", "a_valider", "prets", "en_cours", "ont_repondu", "termines", "ecartes"]`.

Bouton de chaque ligne : `a_valider` / `retenus_sans_validation` / `linkedin_a_envoyer` → filtre la liste (`linkedin_a_envoyer` filtre par `prospectIds`) ; `reponses_a_traiter` → 1 prospect : ouvre sa fiche (Suivi) ; plusieurs : `lienReponses({ campagne })` ; `prets_pour_salve` → ouvre le formulaire de salve (seul bouton de salve de l'écran).

- [ ] **Step 1: Failing tests** `filtres-prospects.test.ts` : `tous`, un état, prospect absent de `etats` visible seulement dans `tous` ; `prospection-verification.test.ts` attend le nouveau lien.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** tests ciblés + locales + tsc — Expected: PASS, 0.
- [ ] **Step 5: Vérifier dans l'app** : la campagne s'ouvre sur Prospects, le bandeau compte comme les pastilles, « Relire » filtre, « Lancer » ouvre le formulaire et rien ne part sans confirmation ; captures.
- [ ] **Step 6: Commit** `feat(prospection): « À toi de jouer » et liste filtrée, l'Aperçu disparaît`. **Mise en ligne 2, avec l'accord de Jeanne.**

## Temps 3 — l'entrée, sans Pipeline

### Task 7: entrée Campagnes + Réponses, prospects sans campagne

**Files:**
- Modify: `OutreachHome.tsx` (onglets `campaigns` | `reponses` ; `?onglet=pipeline` → `campaigns` ; `AToiDeJouer` sans `campagneId` en haut des Campagnes ; ligne « N prospects sans campagne »), `CampaignCard.tsx` (pastille du total des `lignes` de la campagne), `ProspectsTab.tsx` (accepte `campaignId: number | null` ; `null` = prospects non archivés sans campagne, action groupée « Déplacer vers une campagne » via `bulk-move`), locales fr/en.
- Delete: `PipelineBoard.tsx` et ce qui n'est plus importé nulle part ensuite (`LeadCard.tsx`, parties de `stages.ts`) — vérifier par `grep` avant de supprimer.

**Interfaces:**
- Consumes: `useAFaire()` (Task 6), `AFaire.sansCampagne`.

- [ ] **Step 1: Failing test** : `client/src/lib/lien-tache` — `ongletDepuisRecherche("?onglet=pipeline", ["campaigns", "reponses"], "campaigns") === "campaigns"` (ajouter au test existant de `lien-tache` si absent).
- [ ] **Step 2: Run** — Expected: FAIL ou PASS ; s'il passe déjà, le noter et continuer (le comportement est porté par la liste d'onglets).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** suite complète + tsc — Expected: vert, 0.
- [ ] **Step 5: Vérifier dans l'app** : plus de Pipeline, bandeau global, pastilles sur les cartes, liste des sans-campagne et déplacement.
- [ ] **Step 6: Commit** `feat(prospection): entrée sans Pipeline, À toi de jouer global`.

### Task 8: le connecteur lit le suivi et les actions

**Files:**
- Modify: `server/services/connecteur/pont.ts` (liste blanche : `GET /api/leads/:id/suivi`, `GET /api/prospection/a-faire`), `server/services/connecteur/prospection-gestion.ts` (`lireProspects` : avec `prospectId`, ajoute « Où on en est : {etat.phrase} » et le fil — envoyés datés, reçus, à venir — avant les messages ; avec `campagneId` seul, ajoute en tête les lignes « À toi de jouer » de la campagne et les comptes par état).
- Test: `pont.test.ts`, `prospection-gestion.test.ts`.

**Interfaces:**
- Consumes: routes des Tasks 2 et 5 via `appeler`.

- [ ] **Step 1: Failing tests** : `cheminAutorise("GET", "/api/leads/3/suivi")` et `("GET", "/api/prospection/a-faire?campagneId=9")` vrais ; `lireProspects` détail contient la phrase d'état et « envoyé le » ; vue campagne contient « À toi de jouer ».
- [ ] **Step 2: Run** `npx vitest run server/services/connecteur` — Expected: FAIL.
- [ ] **Step 3: Implement.** Lectures seules : aucun accord en deux temps.
- [ ] **Step 4: Run** suite complète + tsc — Expected: vert, 0.
- [ ] **Step 5: Commit** `feat(connecteur): Claude lit le suivi d'un prospect et ce qui attend Jeanne`. **Mise en ligne 3, avec l'accord de Jeanne.**
