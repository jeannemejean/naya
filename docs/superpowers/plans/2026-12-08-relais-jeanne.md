# Chantier B — Jeanne relaie les posts de l'Agence : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** chaque matin, Naya choisit au plus 2 posts de l'Agence par semaine qui méritent un relais. Elle pose à Jeanne une question précise, à laquelle Jeanne répond au micro. Naya écrit alors son repartage LinkedIn (son avis au-dessus du post de l'Agence) et 2 ou 3 textes de story. Jeanne valide, et Naya publie à sa meilleure heure.

**Architecture :**
- Une table `relais` suit chaque relais, de la proposition à la publication.
- Un travail du matin (`relaisDuMatin`) choisit les posts, crée les relais et leurs tâches, et archive les relais périmés. Il s'appelle depuis l'auto-planner, juste après le plan à rebours.
- La tâche ouvre une page `/relais/:id`, avec micro, réponse, relecture et validation.
- À la validation, Naya crée un post `content` dans le projet personnel avec `reshareParent` (URN du post LinkedIn de l'Agence). Le publieur existant ajoute alors `reshareContext.parent`, conformément à la documentation de l'API Posts de LinkedIn : *Reshare a post*, `reshareContext.parent`, scope `w_member_social`.
- Naya crée aussi une tâche « finir sur téléphone » avec les textes de story.

**Tech Stack :** Express, Drizzle/Neon, React Query, Tailwind, vitest, i18next (fr/en), lucide-react, MediaRecorder (navigateur), Whisper (route existante).

**Spec :** `docs/superpowers/specs/2026-12-08-relais-jeanne-design.md`

## Global Constraints

- Au plus **2 relais par semaine ISO** et par projet personnel. Une semaine sans relais est normale. Le choix se fait **au fil de l'eau**, sans attendre un meilleur post.
- **Rien n'est publié sans validation de Jeanne.** Le post n'est créé qu'à la validation, avec `autoPost: true` et l'heure fixée à ce moment-là.
- **Le relais garde les mots de Jeanne** : Naya coupe, ordonne et resserre, mais ne réécrit pas en style marque.
  - La voix est celle du **projet personnel**, avec `destinataire: "audience"` et son `projectId`.
  - Interdits : le ton corporate, le jargon marketing, les formules creuses, le tiret long.
- **La question est unique et précise sur ce post.** Jamais « Qu'en penses-tu ? ».
- **Un relais LinkedIn exige** un post LinkedIn de l'Agence publié par Naya, avec un `platformPostId` qui commence par `urn:li:`. Sinon, le relais se fait seulement en stories, si une version Instagram existe. Sans l'une ni l'autre, il n'y a pas de relais.
- **Les stories passent par le compte Instagram personnel**, avec 2 ou 3 textes de 120 caractères au plus.
- **Le relais est archivé sans bruit 5 jours ouvrés après la publication** du post de l'Agence s'il n'est pas validé. « Pas d'avis cette fois » le clôt, et ce post n'est jamais reproposé.
- **Activation :** interrupteur `RELAIS_USERS` (ids séparés par des virgules). Le mécanisme est général : un projet personnel lié par `projectLinks` à un projet d'entreprise. Rien n'est propre à l'Agence JMD.
- **Règles habituelles :** migration additive, i18n fr ET en, captures ordinateur et téléphone, pas de déploiement pendant un travail de fond, jamais de test de publication via la file globale de prod.

## Review Focus

1. **Un enregistrement du navigateur en `audio/webm`** doit être transcrit. La route actuelle nomme tout fichier `recording.m4a`, et Whisper se fie à l'extension. Il faut prendre l'extension du type MIME. Testé dans la tâche 6.
2. **Jeanne valide un vendredi soir, après sa fin de journée** : la publication se fait au meilleur créneau du prochain jour ouvré, jamais un week-end ni dans le passé. Testé dans la tâche 5.
3. **Le matin tourne deux fois le même jour** : pas de doublon de relais ni de tâche (unicité sur le post source). Testé dans la tâche 4.
4. **Un post de l'Agence supprimé ou repassé en brouillon** entre le choix et la validation : la validation refuse proprement (409 `source_absente`) et ne publie rien. Testé dans la tâche 5.
5. **Le micro est refusé par le navigateur, ou l'appareil n'en a pas** : la page reste utilisable en tapant la réponse, avec un message clair. Vérifié en captures dans la tâche 7.

---

### Task 1 : stockage — table `relais` et `content.reshare_parent`

**Files :**
- Modify: `shared/schema.ts`.
  - Nouvelle table `relais` : `id serial` ; `userId varchar` (FK users, cascade) ; `projectId integer` (projet personnel) ; `sourceContentId integer` (post LinkedIn de l'Agence, ou à défaut sa version Instagram) ; `sourceInstagramId integer null` ; `semaine date` (lundi ISO) ; `score integer` ; `question text` ; `reponse text null` ; `texteLinkedin text null` ; `textesStories jsonb null` (`string[]`) ; `statut text` par défaut `"propose"` (`propose|ecrit|valide|sans_avis|archive`) ; `tacheId integer null` ; `contentId integer null` ; `tacheStoriesId integer null` ; `createdAt`, `updatedAt`.
  - Index unique sur `(userId, sourceContentId)`.
  - Table `content` : ajouter `reshareParent: text("reshare_parent")`.
- Create: `migrations/0070_*.sql`, via `npx drizzle-kit generate`. Elle ne doit contenir que `CREATE TABLE`, `CREATE UNIQUE INDEX` et `ADD COLUMN`.
- Create: `server/services/relais/interrupteur.ts` : `relaisActifPour(userId: string, env = process.env): boolean`, sur le modèle de `fil/interrupteur.ts`.
- Test: `server/services/relais/interrupteur.test.ts` : liste vide → faux ; `"a, b"` contient `b` → vrai.

- [ ] Step 1 : écrire le test. Step 2 : il doit échouer. Step 3 : implémenter, générer la migration et la relire. Step 4 : relancer les tests et `npx tsc --noEmit` ; Expected : PASS, 0 erreur. Step 5 : commit `feat(relais): table relais et reshare_parent`.

### Task 2 : le publieur sait repartager

**Files :**
- Modify: `server/services/social-publishers.ts`. Dans `publishLinkedIn` (l. 347), si `input.options?.reshareParent` est une chaîne qui commence par `urn:li:`, ajouter `body.reshareContext = { parent }` et ne joindre aucun média (`content` absent).
- Modify: `shared/options-post.ts` (`OptionsPub` côté serveur suffit) : `reshareParent?: string | null` dans `OptionsPub` (`social-publishers.ts:42`), sans l'exposer à l'édition par l'utilisatrice.
- Modify: `server/services/social-publisher.ts`, à l'endroit où `PubInput.options` est construit depuis la ligne `content` : passer `reshareParent: item.reshareParent ?? null`.
- Test: `server/services/social-publishers.test.ts` (ou le fichier de test existant du publieur LinkedIn), avec `fetch` simulé :
  - `"un repartage envoie reshareContext.parent et aucun média"`.
  - `"sans reshareParent, le corps est inchangé"`.
  - `"un reshareParent qui n'est pas une URN est ignoré"`.

- [ ] Steps 1-5 TDD. Commit `feat(relais): publier un repartage LinkedIn`.

### Task 3 : le choix (PUR)

**Files :**
- Create: `server/services/relais/choisir.ts`
- Test: `server/services/relais/choisir.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export const RELAIS_PAR_SEMAINE = 2; export const SEUIL = 6; export const ARCHIVE_JOURS_OUVRES = 5;
  export type Candidat = { contentId: number; instagramId: number | null; linkedinUrn: string | null; publieLe: string;
    forme: string | null; scoreIa: number; raison: string | null; procheVague: boolean; interactionsIg: number | null; medianeIg: number | null };
  export function scoreFinal(c: Candidat): number; // scoreIa (0-10) + 1 si forme "regard" + 1 si procheVague + 1 si interactionsIg ≥ medianeIg (sinon rien), plafonné à 10
  export function choisirRelais(candidats: Candidat[], dejaCetteSemaine: number): Candidat[]; // score ≥ SEUIL, relayable (linkedinUrn ou instagramId), trié par score puis date, au plus RELAIS_PAR_SEMAINE − déjà
  export function aArchiver(publieLe: string, aujourdhui: string, ouvre: (iso: string) => boolean): boolean; // > 5 jours ouvrés après publieLe
  export function jourDeLaQuestion(publieLe: string, ouvre: (iso: string) => boolean): string; // 2e jour ouvré après la publication (lundi → mercredi)
  ```

- [ ] **Step 1 : tests.**
  - `"un regard proche d'une vague passe devant"`.
  - `"le chiffre Instagram absent ne pénalise pas"`.
  - `"sous le seuil : rien, une semaine vide est normale"`.
  - `"déjà 1 cette semaine : 1 seul de plus"`.
  - `"ni URN LinkedIn ni Instagram : écarté"`.
  - `"lundi → question mercredi ; vendredi → mardi"`.
  - `"archive après 5 jours ouvrés, pas avant"`.
- [ ] Steps 2-5 TDD. Commit `feat(relais): choisir les posts à relayer`.

### Task 4 : l'IA (question, relais) et le travail du matin

**Files :**
- Create: `server/services/relais/ia.ts`
  - `promptEvaluation(post: { texte: string; forme: string | null; reseau: string }, contexteJeanne: string): string`. Il demande en JSON `{ "score": 0-10, "raison": "…", "question": "…" }`, où le score mesure combien l'avis personnel de Jeanne peut faire circuler ce post (prise de position, tension, vécu). La question doit être unique, précise sur ce post, à répondre à l'oral en 30 secondes, et jamais « qu'en penses-tu ».
  - `promptRelais(post: { texte: string }, question: string, reponse: string): string`. Il demande en JSON `{ "linkedin": "…", "stories": ["…", "…"] }`. Le texte LinkedIn garde les mots de la réponse (couper, ordonner, resserrer), à la première personne, au plus 1 300 caractères, sans tiret long, sans jargon ni ton corporate, et ne résume pas le post de l'Agence, qui s'affiche dessous. Les stories : 2 ou 3 phrases de 120 caractères au plus, tirées de la réponse.
  - `lireEvaluation(texte: string): { score: number; raison: string | null; question: string } | null` et `lireRelais(texte: string): { linkedin: string; stories: string[] } | null`. Ces deux fonctions sont pures : elles bornent le score à [0, 10], refusent une question vide, découpent les stories à 120 caractères, en gardent au plus 3, et retirent le tiret long.
- Create: `server/services/relais/matin.ts`, avec `relaisDuMatin(userId: string, maintenant: Date, deps = depsRelais): Promise<{ crees: number; archives: number }>`.
  1. Lire les paires (projet personnel, projet d'entreprise) via `projectLinks`. Le projet personnel est celui dont `projects.type` correspond à `/personal|perso/i` ou dont `projectKind` vaut `"personal"` **et** qui est lié à un autre projet du même compte ; l'autre est l'entreprise. *Ruling : la règle exacte se fixe pendant l'exécution, à partir des données de Jeanne en lecture seule.*
  2. Lire les candidats : les posts `content` du projet d'entreprise, `publishedAt` dans les 3 derniers jours ouvrés, sans relais existant. Le LinkedIn et l'Instagram d'un même post sont appariés par `sourceId`, `crossPostGroupId` ou le même `sourceId` de campagne. Pour chacun, évaluer par l'IA (`callClaudeWithContext`, `projectId` = projet personnel). `procheVague` vaut vrai si une vague de la couche (chantier A) tombe dans les 10 jours. Les chiffres Instagram viennent de `statsDuProjet` (Metricool) si disponibles.
  3. Appliquer `choisirRelais` avec le nombre de relais déjà créés cette semaine pour ce projet personnel.
  4. Pour chaque relais retenu : insérer la ligne `relais`, puis créer la tâche via `creerTache` :
     - titre « Ton avis sur le post de l'Agence : « {début du post, 50 car.} » » ;
     - date `jourDeLaQuestion`, durée 10 min, `pourquoi` = raison ;
     - `taskEnergyType` réflexion, `actionData: { lien: "/relais/<id>", relaisId }`, `projectId` = projet personnel.
  5. Archiver les relais `propose` ou `ecrit` dont `aArchiver` est vrai : statut `archive` et tâche marquée faite, sans notification.
- Modify: `server/services/auto-planner.ts`, après le bloc « 1 octies » (l. 750) : `if (relaisActifPour(userId)) await import("./relais/matin").then(m => m.relaisDuMatin(userId, new Date())).catch(log)`.
- Test: `server/services/relais/ia.test.ts`, `server/services/relais/matin.test.ts` (deps simulées).
  - `"promptEvaluation interdit qu'en penses-tu et demande une question précise"`.
  - `"promptRelais exige de garder les mots et interdit le corporate"`.
  - `"lireRelais découpe les stories à 120 et en garde 3"`.
  - `"lireEvaluation : JSON cassé → null"`.
  - `"matin : deux passages le même jour ne créent pas de doublon"`.
  - `"matin : un post sans relais possible (ni URN ni Instagram) n'est pas évalué"`.
  - `"matin : archive un relais périmé et coche sa tâche"`.
  - `"matin : interrupteur éteint → rien"`.
- [ ] Steps TDD. Commit `feat(relais): choisir et proposer les relais chaque matin`.

### Task 5 : les routes du relais

**Files :**
- Create: `server/routes-relais.ts`, enregistré là où sont enregistrées les autres `routes-*.ts`. Toutes les routes passent par `isAuthenticated`, puis `relaisActifPour`, sinon 404.
  - `GET /api/relais/:id` renvoie `{ id, statut, question, reponse, texteLinkedin, textesStories, source: { texte, media, reseau, publieLe }, aLinkedin: boolean, aStories: boolean }`. Le relais doit appartenir à l'utilisatrice, sinon 404.
  - `POST /api/relais/:id/reponse { texte }` (1 à 4 000 caractères) : appelle l'IA avec `promptRelais`, puis enregistre `reponse`, `texteLinkedin`, `textesStories` et `statut "ecrit"`. Elle refuse avec 409 si le statut est `valide`, `sans_avis` ou `archive`.
  - `POST /api/relais/:id/sans-avis` : statut `sans_avis`, tâche cochée.
  - `POST /api/relais/:id/valider { texteLinkedin }` :
    - relit le post source. S'il est absent, sans URN, ou que son `postStatus` ≠ `posted`, elle refuse avec 409 `source_absente` ;
    - si `aLinkedin`, crée la ligne `content` : projet personnel, `platform "linkedin"`, `postFormat "text"`, `body` = texte validé, `reshareParent` = URN, `autoPost: true`, `status "scheduled"`, `contentStatus "ready"`, `raison` (chantier A) = « Relais de l'Agence : {raison} ». Son `scheduledFor` vient de `meilleurCreneau` ;
    - si `aStories`, crée une tâche « Stories : repartager le post de l'Agence » avec `finirSurTelephone` et les textes de story à coller (format `lireContenuTelephone`), datée du même jour que la publication ;
    - coche la tâche de question, passe le statut à `valide` et renvoie `{ publieLe }`.
- Create: `server/services/relais/creneau.ts`, avec `meilleurCreneau(maintenant: Date, prefs: { workDays: string | null; workDayStart: string | null; workDayEnd: string | null }, matrice: Matrice): Date`. Le résultat est le premier créneau ≥ maintenant + 15 min, choisi parmi `heuresDuJour(matrice, jour, { debut, fin })` (`@shared/meilleures-heures`), un jour ouvré, aujourd'hui sinon les jours suivants, à l'heure de Paris.
- Test: `server/routes-relais.test.ts` (même style que `routes-fil.test.ts`) et `server/services/relais/creneau.test.ts`.
  - `"valider crée un post linkedin avec reshareParent et autoPost, à la meilleure heure"`.
  - `"valider sans URN LinkedIn : seulement la tâche stories"`.
  - `"valider : source supprimée → 409 source_absente, rien de créé"`.
  - `"sans-avis puis reponse → 409"`.
  - `"vendredi 19 h → mardi ou lundi au meilleur créneau, jamais le week-end"` (creneau).
  - `"relais d'une autre utilisatrice → 404"`.
- [ ] Steps TDD. Commit `feat(relais): répondre, écrire, valider un relais`.

### Task 6 : la transcription accepte le navigateur

**Files :**
- Modify: `server/routes.ts:3485`. Le nom du fichier passé à Whisper prend l'extension du type MIME : `audio/webm` → `.webm`, `audio/ogg` → `.ogg`, `audio/mp4` ou `audio/m4a` → `.m4a`, `audio/mpeg` → `.mp3`, `audio/wav` → `.wav`, sinon `.m4a`. Extraire une fonction pure `nomAudio(mime: string | undefined): string` dans `server/services/transcription/nom-audio.ts`.
- Test: `nom-audio.test.ts` : `"audio/webm;codecs=opus" → recording.webm`, `undefined → recording.m4a`.
- [ ] Steps TDD. Commit `fix(transcription): l'extension suit le format envoyé`.

### Task 7 : la page du relais et le micro

**Files :**
- Create: `client/src/components/MicroDictee.tsx`. Il prend `{ onTexte(t: string): void; desactive?: boolean }`.
  - Un bouton rond avec l'icône `Mic` (lucide) et l'aria-label `t("relais.micro.parler")`.
  - Clic → `getUserMedia({ audio: true })` puis `MediaRecorder`. Pendant l'enregistrement, l'icône `Square` et la mention « J'écoute… ». Un second clic arrête l'enregistrement et envoie le blob en `FormData` (champ `audio`) à `/api/transcribe`, puis appelle `onTexte`.
  - En cas de refus ou d'absence de micro, le message `relais.micro.refuse` s'affiche.
- Create: `client/src/components/micro-logique.ts` (PUR) : `formatEnregistrement(supporte: (t: string) => boolean): string | null`, qui choisit dans l'ordre `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, sinon null. Ajouter aussi la fonction `ajouterDictee(actuel: string, dicte: string): string` (ajoute à la suite avec une espace).
- Create: `client/src/pages/relais/RelaisPage.tsx`, routée sur `/relais/:id` dans `client/src/App.tsx`, en lazy comme les autres.
  1. **Le post de l'Agence** en carte (texte, premier média).
  2. **La question** en gros.
  3. **Une zone de réponse** (textarea) avec `MicroDictee` : la dictée s'ajoute au texte, et le texte reste modifiable. Boutons « Écrire mon relais » et « Pas d'avis cette fois ».
  4. **Une fois écrit**, le relais LinkedIn est éditable, avec la mention « Publié en repartage du post de l'Agence ». Les textes de story s'affichent en liste. Bouton « Valider et publier à ma meilleure heure », puis message de confirmation avec la date.
  5. **Selon le statut** : `valide`, `sans_avis` ou `archive` donnent une page en lecture seule avec un message.
  6. **Mise en page** : adaptée au téléphone, avec un gutter de 16 px.
- Modify: `client/src/locales/fr.ts` et `en.ts`, clés `relais.*` : `titre`, `postAgence`, `question`, `repondre`, `ecrire`, `sansAvis`, `relaisLinkedin`, `repartage`, `stories`, `valider`, `publieLe`, `fini`, `sansAvisFait`, `archive`, `erreur`, `micro.parler`, `micro.arreter`, `micro.ecoute`, `micro.refuse`, `micro.transcription`.
- Test: `client/src/components/micro-logique.test.ts`, avec les assertions sur les formats et sur `ajouterDictee`.
- [ ] Steps TDD (logique), puis implémenter les composants et lancer `npx tsc --noEmit`.
- [ ] **Captures en maquette** (`.maquette-relais/`, port 5199) :
  - la page aux 3 états (question, écrit, validé) ;
  - un affichage avec le message de micro refusé (`getUserMedia` simulé en échec) ;
  - en format ordinateur et en format téléphone (390 px).

  Vérifier qu'il n'y a pas de débord. Déplacer ensuite la maquette vers le scratchpad.
- [ ] Lancer la suite complète, qui doit passer. Commit `feat(relais): page du relais avec micro`.

### Fin : mise en ligne (avec le « oui » de Jeanne)

- [ ] Revue finale par un relecteur neuf (opus), avec la Review Focus.
- [ ] Essayer la migration 0070 sur une branche Neon, puis la supprimer avec l'accord de Jeanne. Appliquer ensuite en prod via `migrate-prod.ts`, après la vérification calme.
- [ ] Vérifier en lecture seule en prod :
  - l'existence et le lien (`projectLinks`) du projet personnel de Jeanne et de l'Agence ;
  - qu'un compte LinkedIn personnel est relié à son projet personnel ;
  - que les posts LinkedIn de l'Agence publiés par Naya ont bien une URN.

  S'il manque quelque chose, le dire à Jeanne avant d'activer.
- [ ] Ajouter `RELAIS_USERS` = l'id de Jeanne dans les variables Railway, seulement avec son accord explicite, car c'est un réglage de prod. Puis merger avec `--ff-only` et pousser, vérifier SUCCESS, « serving on port 8080 » et un 401 sur www.
