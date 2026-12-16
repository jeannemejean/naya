# Les suites de la prospection — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un prospect signé, une séquence finie sans réponse et une réponse reçue ont chacun une suite préparée par Naya, que Jeanne valide.

**Architecture:** Un dossier `server/services/suites/` : des règles pures, des services à dépendances injectées, un fichier de lectures réelles. « Signé » passe par le moteur de propositions (`agent_propositions`) ; les séquences finies sont calculées à la lecture ; la suite d'une réponse vit dans `inbox_conversations.etat_avant_reponse.suite`. Une seule entrée HTTP, `server/routes-suites.ts`, et quatre cartes côté client.

**Tech Stack:** Express, Drizzle, React, TanStack Query, react-i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-suites-prospection-design.md`

## Global Constraints

- Aucune migration. Aucun message envoyé par l'application. Aucun push.
- Rien n'est créé avant le clic de Jeanne.
- Hors `filActifPour(userId)` : 404 sur les routes, aucune carte à l'écran.
- Chaque appel IA passe par `buildNayaContext()` ; les textes du prospect sont encadrés et neutralisés.
- Aucune tâche pour un jalon `locked`, jamais un jour non travaillé (`creerTache`).
- Textes dans `fr.ts` ET `en.ts`. Commits par chemins, jamais `git add -A`.
- `npx tsc --noEmit` à 0 ; `DATABASE_URL='postgresql://x:x@127.0.0.1:1/x' npx vitest run` vert.

## Review Focus

1. Proposition « Signé » validée longtemps après : les tâches tombent dans l'avenir (Task 2, `validée trois semaines plus tard`).
2. Double clic sur « Tout valider » : une seule tâche par prospect (Task 4, `deux validations simultanées`).
3. Prospect désinscrit, ou désinscription illisible : aucune suite, aucun brouillon (Tasks 3 et 4, `désinscrit`).
4. Seconde réponse d'un prospect, « oui » puis « finalement non » : c'est la dernière qui décide (Task 6, `la dernière réponse`).
5. Brouillon qui arrive pendant que Jeanne écrit : son texte reste (Task 7, `n'écrase jamais`).

---

### Task 1: Règles et types communs

**Files:** Create `shared/suites.ts`, `server/services/suites/regles.ts` ; Test `server/services/suites/regles.test.ts`

**Interfaces — Produces:**
```ts
// shared/suites.ts
export type CanalSuite = "email" | "linkedin" | "instagram";
export type SuiteSequence = { type: "autre_canal"; canal: CanalSuite; date: string } | { type: "reposer"; canal: CanalSuite; date: string } | { type: "clore" };
export type SensReponse = "oui" | "pas_maintenant" | "non" | "incertain";
export const SOURCE_TACHE_SUITE = "suite_prospect";
// regles.ts
export interface ProspectFini { email, linkedinUrl, instagramUrl: string | null; stage: string | null; sequence: string | null; archive, test, desinscrit, aRepondu: boolean; canauxUtilises: CanalSuite[]; suites: { type: "autre_canal" | "reposer"; canal: CanalSuite; ouverte: boolean; faiteLe: string | null }[] }
export function choisirSuite(p: ProspectFini, o: { aujourdhui: string; joursTravail: Set<string> }): SuiteSequence | null;
export function joursTravaillesApres(jour: string, n: number, joursTravail: Set<string>): string[];
export function etaler(n: number, depart: string, joursTravail: Set<string>, parJour?: number): string[]; // 5 par défaut
export function sensDeReponse(tonalite: string | null, dateDetectee: boolean): SensReponse;
```

- [ ] Tests : `completed` par LinkedIn avec un e-mail → `autre_canal/email` ; tout utilisé → `reposer` à trois mois, sur un jour travaillé ; `bounced` sans autre coordonnée → `clore` ; `bounced` avec LinkedIn jamais utilisé → `autre_canal/linkedin` ; `failed` avec e-mail déjà utilisé → `reposer` par e-mail ; suite ouverte → `null` ; suite faite il y a 3 jours → `null`, 8 jours → la suivante ; repos déjà fait → `clore` ; désinscrit, archivé, test, répondu, `no_follow`, `in_discussion`, `unsubscribed`, séquence en cours → `null`.
- [ ] Tests : mercredi 16 déc. 2026 → `["2026-12-17","2026-12-18","2026-12-21"]` ; `etaler(7, …)` → 5 puis 2 ; les quatre sens de la spec.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 2: « Signé » côté serveur

**Files:** Create `server/services/suites/brief-client.ts`, `server/services/suites/accueil-client.ts` + tests ; Modify `server/services/agent/propositions.ts` (lecteur `leads`), `depot.ts` (`completerArguments`), `registre.ts`, `server/routes.ts` (`PATCH /api/leads/:id`)

**Interfaces — Produces:**
```ts
export const OUTIL_ACCUEIL: OutilPropose;              // nom "accueillir_client", sélectionnable, 180 jours
export interface ArgsAccueil { leadId: number; parentProjectId: number | null; client: { nom: string; contact: string; email: string | null } | null; projet: { nom: string; brief: string | null }; taches: string[]; lignesRetenues?: number[] }
export function lignesAccueil(a: ArgsAccueil, aujourdhui: string, joursTravail: Set<string>): LigneAccueil[]; // { genre: "client"|"projet"|"tache"; texte: string; jour?: string }
export async function preparerAccueil(userId: string, leadId: number, maintenant: Date): Promise<"proposee" | "deja" | "pas_signe" | "inactif">;
export async function accueilEnAttente(userId: string, leadId: number, maintenant: Date): Promise<VueAccueil | null>;
depot.completerArguments(id, userId, args): Promise<boolean>; // seulement si en_attente
```

- [ ] Tests : les cinq lignes du contrat, dans l'ordre ; proposition créée avant la fin du brief ; IA en panne → brief simple ; second passage à `signed` → `deja`, y compris après « Non merci » ; une proposition seulement `expiree` n'empêche pas d'en refaire une ; tâches décochées non créées ; client décoché → tâches sans client ; projet décoché → tâches sur le projet parent ; client du même nom repris ; échec du client → projet et tâches créés, échec dit ; validée trois semaines plus tard → dates futures.
- [ ] Test de route : passer à `signed` lance la préparation, une préparation qui lève ne change pas la réponse ; rester à `signed` ne relance rien.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 3: Brouillon d'une suite

**Files:** Create `server/services/suites/brouillon.ts` + test

**Interfaces — Produces:** `redigerSuite(userId, leadId, suite: { type: "autre_canal" | "reposer"; canal: CanalSuite }, deps?): Promise<string>` ; `promptSuite(...)` pur.

Même machinerie que `proposition.ts` : identité et signature de la campagne, `voixClient`, contexte « tiers », contrôle `controlerRelance` et une seconde rédaction au plus. Instagram suit les limites LinkedIn.

- [ ] Tests : fil encadré et balises neutralisées ; canal nommé ; projet client → sa signature, jamais celle de Jeanne ; désinscrit → lève sans appel IA ; défaut → une seule réécriture.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 4: Séquences finies côté serveur

**Files:** Create `server/services/suites/sequences.ts`, `sequences-deps.ts`, `server/routes-suites.ts` + tests ; Modify `server/routes.ts` (enregistrement), `server/services/prospection/suivi.ts` (un message `suite` apparaît dans le fil)

**Interfaces — Produces:**
```ts
export interface SuiteAVenir { leadId: number; nom: string; entreprise: string | null; campagneId: number | null; suite: SuiteSequence }
export async function suitesAVenir(userId, filtre: { campagneId?: number; leadId?: number }, deps): Promise<SuiteAVenir[]>;
export async function validerSuites(userId, demandes: { leadId: number; type: SuiteSequence["type"]; date?: string }[], deps): Promise<{ faites: { leadId; type; date? }[]; refus: { leadId; raison }[] }>;
export async function suiteEnvoyee(userId, taskId, texte, deps): Promise<{ ok: boolean; raison? }>;
```
Routes : `GET /api/suites?campagneId=` ; `GET /api/suites/leads/:id` → `{ accueil, suite, tache }` ; `POST /api/suites/valider` ; `POST /api/suites/taches/:id/brouillon` (écrit une fois, rend ensuite le texte gardé) ; `POST /api/suites/taches/:id/envoyee`.

- [ ] Tests : `autre_canal` refusé si ce n'est pas la suite calculée, `reposer` et `clore` toujours permis ; date passée ou non travaillée refusée ; sept validations étalées 5 + 2 ; deux validations simultanées → une tâche ; `clore` passe par la même logique que la route prospect (séquence arrêtée) ; un prospect d'une autre utilisatrice → `introuvable` ; désinscrit → refus ; « Je l'ai envoyé » garde le texte, coche, ajoute un message `suite` ; 404 hors du fil.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 5: Alertes

**Files:** Modify `shared/parcours.ts`, `server/services/parcours/charger.ts`, `charger-deps.ts`, tests, locales

- [ ] Tests : `signe_a_accueillir` juste après `reponse`, lien `/outreach?lead=ID` ; `sans_reponse` compte `aDecider`, dès 1, campagne en pause comprise, et disparaît à 0.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 6: Suite d'une réponse côté serveur

**Files:** Create `server/services/suites/reponse.ts` + test ; Modify `ingestion.ts` (`noterTonalite`), `relance-etat.ts` (clé `suite`), `proposition.ts` (`sens`), `routes-reponses.ts`, `server/storage.ts` (`ecrireSuiteInbox`)

**Interfaces — Produces:**
```ts
export interface SuiteReponse { le: string; tonalite: string | null; choix?: Exclude<SensReponse, "incertain">; statut?: "faite" | "refusee"; taskId?: number }
export interface VueSuiteReponse { sens: SensReponse; choisi: boolean; faite: boolean; messageId: number; dateRetour: string }
export function vueSuiteReponse(conv, messages, o): VueSuiteReponse | null;
```
Routes : `POST /api/reponses/:id/suite` `{ sens }` ou `{ action: "valider" | "refuser" }` ; `POST /api/reponses/:id/proposition` accepte `{ sens }`.

- [ ] Tests : la dernière réponse du prospect décide ; la tonalité des statistiques reste celle de la première ; `oui` validé → une tâche « Préparer la proposition pour … », deux clics → une tâche ; `non` validé → `no_follow` ; le choix de Jeanne l'emporte ; conversation déjà traitée sans suite enregistrée → rien ; une nouvelle réponse remplace l'ancienne suite ; « pas une vraie réponse » l'efface.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 7: Écrans

**Files:** Create `client/src/pages/outreach/suites/{useSuites.ts,suites-logique.ts,CarteAccueil.tsx,CarteSuite.tsx,BandeauSuites.tsx,CarteSuiteReponse.tsx}` + tests ; Modify `SuiviProspect.tsx`, `ProspectsTab.tsx`, `ConversationView.tsx`, `useReponses.ts`, `locales/fr.ts`, `locales/en.ts`

- [ ] Tests (rendu statique et logique pure) : la carte « Signé » montre les cinq lignes cochées, « Valider » et « Non merci » ; tout décocher désactive « Valider » ; le bandeau résume par type ; quatre cartes pour les quatre sens, trois choix si incertain ; un brouillon n'écrase jamais un texte commencé ; aucune carte hors du fil.
- [ ] Échec constaté, écriture, tests verts, commit.

### Task 8: Vérification et captures

- [ ] `npx tsc --noEmit`, `npx vitest run`, `npm run build`.
- [ ] Captures avec le client Vite et une API inventée, sans serveur Naya ni base : fiche « Signé », fiche séquence finie, bandeau de campagne, les quatre réponses, « Naya voit venir ».
- [ ] Relecture indépendante de la branche, corrections, captures montrées à Jeanne. Aucun push.
