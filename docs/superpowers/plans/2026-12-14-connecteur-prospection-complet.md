# Connecteur : gestion complète de la prospection — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Claude, via le connecteur MCP, fait tout ce que l'écran Prospection et la boîte Réponses font, avec un accord en deux temps pour les envois et suppressions.

**Architecture:** Un pont appelle en interne les routes HTTP existantes au nom de l'utilisatrice du jeton (JWT mobile). Un module pur traduit les arguments des outils en appels du pont et les réponses en texte français. Un module de confirmation signe/vérifie les codes d'accord.

**Tech Stack:** Express, @modelcontextprotocol/sdk (McpServer.registerTool + zod), vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-connecteur-prospection-complet-design.md`

## Global Constraints

- Aucune logique métier copiée : toute écriture passe par une route existante via le pont.
- Liste blanche de chemins dans le pont ; tout autre chemin refusé sans appel réseau.
- Code d'accord : HMAC-SHA256(secret, userId|action|JSON trié des arguments|expire), valable 10 min, usage unique.
- Actions à accord : `envoyer_reponse`, `valider`, `inscrire`, `inscrire_plusieurs`, `salve`, `supprimer_prospects`, `supprimer_campagne`.
- Textes renvoyés à Claude en français ; tsc à 0 ; garde-fou JSX non concerné (serveur seulement).
- Tests : jamais d'envoi réel ; intégration sur branche Neon jetable avec `NAYA_SANS_TACHES_DE_FOND=1`.

## Review Focus

- Arguments modifiés entre aperçu et confirmation (texte d'une réponse retouché) → code refusé, nouvel aperçu. Test : Task 2 « code refusé si le texte change ».
- Code rejoué une seconde fois → refusé. Test : Task 2 « usage unique ».
- Route qui renvoie 409 `messages_a_revoir` à la validation → message clair avec les étapes et l'option `forcer`. Test : Task 4.
- Plus de 5 prospects à inscrire → orienter vers une salve (409 `lancement_par_salve`). Test : Task 4.
- Session expirée côté pont (401) → le pont rejoue une fois sans cookie avec un JWT neuf. Test : Task 1.

---

### Task 1: Le pont

**Files:** Create `server/services/connecteur/pont.ts`, `server/services/connecteur/pont.test.ts`

**Interfaces — Produces:**
- `type Appeler = (userId: string, methode: "GET"|"POST"|"PUT"|"PATCH"|"DELETE", chemin: string, corps?: unknown) => Promise<{ statut: number; corps: any }>`
- `creerPont(o: { fetch?: typeof fetch; base?: string; jeton?: (userId: string) => string }): Appeler`
- `cheminAutorise(methode, chemin): boolean`
- `pont: Appeler` (instance par défaut : base `http://127.0.0.1:${process.env.PORT || "3000"}`, jeton = `generateJWT`)

- [ ] Tests : `cheminAutorise("PATCH","/api/leads/12")` vrai ; `("GET","/api/admin/x")` faux ; `("DELETE","/api/leads/12/../../admin")` faux. Appel refusé → `{statut:403}` sans fetch. Envoie `Authorization: Bearer <jeton>` et `content-type: application/json` ; garde `set-cookie` (`connect.sid=…`) et le renvoie au second appel du même userId, pas d'un autre. 401 avec cookie → un seul nouvel essai sans cookie. Corps non JSON → `corps: texte brut`.
- [ ] Implémenter. Liste blanche par regex sur `/api/leads…`, `/api/reponses…`, `/api/prospection/campaigns/:id(/enroll|/salves|/routine|/routine/run)?`, `/api/prospection/salves/:id/arreter`; refuser `..` et `//`.
- [ ] `npx vitest run server/services/connecteur/pont.test.ts` PASS ; commit.

### Task 2: L'accord en deux temps

**Files:** Create `server/services/connecteur/confirmation.ts`, `.test.ts`

**Interfaces — Produces:**
- `codeAccord(secret: string, userId: string, action: string, args: unknown, maintenant: Date): string` (format `<expireMs>.<hmac hex 32>`)
- `verifierAccord(secret, userId, action, args, code, maintenant): "ok" | "invalide" | "expire" | "deja_utilise"` (marque le code utilisé si ok)
- `DUREE_ACCORD_MS = 10 * 60_000`

- [ ] Tests : ok ; « code refusé si le texte change » (args différents → invalide) ; autre userId → invalide ; après 10 min → expire ; « usage unique » (2e vérif → deja_utilise) ; ordre des clés indifférent.
- [ ] Implémenter (JSON trié récursif, `timingSafeEqual`, Map des codes utilisés purgée à l'expiration). PASS ; commit.

### Task 3: Lecture et modification des prospects

**Files:** Create `server/services/connecteur/prospection-gestion.ts`, `.test.ts`

**Interfaces — Produces (toutes `Promise<{ ok: boolean; message: string }>`, deps `{ appeler: Appeler; secret: () => string; maintenant: () => Date }` = `DepsGestion`):**
- `lireProspects(d, userId, a: { campagneId?: number; etape?: string; recherche?: string; prospectId?: number; limite?: number })`
- `modifierProspect(d, userId, a: { prospectId: number; nom?, entreprise?, poste?, secteur?, email?, linkedin?, notes?, etape?: string; brief?: Record<string, unknown>; campagneId?: number; archiver?: boolean })`
- `supprimerProspects(d, userId, a: { prospectIds: number[]; confirmation?: string })`
- `messageSequence(d, userId, a: { prospectId: number; etapeId: number; action: "reecrire" | "ecarter"; objet?: string; texte?: string; raison?: string; precision?: string })`

- [ ] Tests (faux `appeler` qui enregistre les appels) : liste filtrée par campagne et recherche (nom/entreprise, insensible casse/accents), limite 50 par défaut ; détail = fiche + messages (`/step-messages`) + séquence (`/sequence-state`) + fil (conversation trouvée dans `GET /api/reponses` par leadId puis `GET /api/reponses/:id`). Modifier → `PATCH /api/leads/:id` avec les colonnes (`name, company, role, sector, email, linkedinUrl, notes, stage`), brief → `PATCH …/brief`, campagne → `POST /api/leads/bulk-move {ids,campaignId}`, archiver → `bulk-archive`. Supprimer sans code → aucun appel d'écriture, message avec noms + code ; avec code valide → `POST /api/leads/bulk-delete` ; > 100 ids refusé. Réécrire → `PUT …/step-messages/:etapeId {subject, body}` ; écarter → `POST …/ecarter {raison, texte}`. Statut 404 → « introuvable ».
- [ ] Implémenter ; fonction `traduire(statut, corps)` commune pour les refus. PASS ; commit.

### Task 4: Séquence, discussions, envoi, campagne

**Files:** Modify `prospection-gestion.ts` + test

**Interfaces — Produces:**
- `sequenceProspect(d, userId, a: { action: "valider"|"devalider"|"inscrire"|"retirer"|"invitation_acceptee"; prospectId?: number; prospectIds?: number[]; campagneId?: number; forcer?: boolean; confirmation?: string })`
- `discussion(d, userId, a: { conversationId: number; action: "proposer"|"traitee"|"pas_une_reponse"|"relance_valider"|"relance_refuser"|"relance_texte"|"relance_date"|"relance_proposer"; messageId?: number; texte?: string; date?: string })`
- `envoyerReponse(d, userId, a: { conversationId: number; texte: string; confirmation?: string })`
- `campagneAction(d, userId, a: { campagneId: number; action: "supprimer"|"salve"|"salves"|"arreter_salve"|"routine"|"routine_maintenant"; nombre?: number; parJour?: number; prospectIds?: number[]; salveId?: number; actif?: boolean; confirmation?: string })`

- [ ] Tests : valider sans code → aperçu des messages du prospect (via `/step-messages`) + code ; avec code → `POST /validate {forcer}` ; 409 `messages_a_revoir` → étapes listées + « rappelle avec forcer: true ». Inscrire un → `/api/leads/:id/enroll` ; plusieurs → `/api/prospection/campaigns/:id/enroll {leadIds}` ; 409 `lancement_par_salve` → orienter vers `salve`. Envoyer sans code → aperçu (destinataire, canal, texte) ; avec code et même texte → `POST /api/reponses/:id/envoyer {texte}` ; texte changé → refus. Discussion : chaque action → sa route (`relance_*` avec `messageId`). Campagne : supprimer et salve à accord ; `routine` → `PATCH …/routine {actif}`.
- [ ] Implémenter. PASS ; commit.

### Task 5: Enregistrement des outils et consignes

**Files:** Modify `server/routes-connecteur.ts` (DepsConnecteur += `gestion: DepsGestion`, 8 `registerTool`), `server/routes-connecteur.test.ts` (liste de 20 outils), `server/services/connecteur/prospection.ts` (en-tête + `DEROULE`), `server/services/agent/consignes.ts` si elle cite « tu ne valides ni n'envoies ».

- [ ] Outils : `naya_prospects`, `naya_modifier_prospect`, `naya_supprimer_prospects`, `naya_message_sequence`, `naya_sequence_prospect`, `naya_discussion`, `naya_envoyer_reponse`, `naya_campagne_action`. Annotations : lecture `readOnlyHint`, suppressions `destructiveHint: true`, envoi `openWorldHint: true`. Descriptions des outils à accord : « Sans confirmation, rien n'est fait : montre-lui l'aperçu tel quel et attends son oui explicite à ce texte, puis rappelle avec le même contenu et confirmation. »
- [ ] DEROULE et instructions serveur : remplacer « toi, tu ne valides ni n'envoies rien » par la règle de l'accord.
- [ ] Test de routes : 20 noms triés. `npx vitest run server/routes-connecteur.test.ts server/services/connecteur` PASS ; `npx tsc --noEmit` 0 ; commit.

### Task 6: Vérification

- [ ] Suite complète `DATABASE_URL=postgresql://ci:ci@127.0.0.1:5432/x npx vitest run` verte.
- [ ] Intégration : branche Neon jetable, `npm run build`, serveur local (`NODE_ENV=production PORT=5055 NAYA_SANS_TACHES_DE_FOND=1`, connexions Unipile/SendGrid désactivées : `PROSPECTION_SENDING_ENABLED` absent), script `scripts/tmp/essai-gestion.ts` qui appelle les fonctions avec le pont réel sur un prospect test : lire, modifier, réécrire un message, valider (aperçu puis code), dévalider, supprimer. Vérifier en SQL. Supprimer la branche seulement sur accord de Jeanne.
