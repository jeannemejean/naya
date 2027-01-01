# L'édito : les trois Reels du matin, partie B (montage, écran, départ) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Du sujet du matin au Reel d'essai dans Metricool : Naya écrit, Claude monte, Jeanne valide, Naya envoie.

**Architecture:** Une table `reels_edito`, une ligne par sujet, et des règles pures (`etats.ts`, `horaires.ts`) séparées de la base. Un passage de cinq minutes écrit les textes ; deux outils du connecteur donnent et reçoivent le montage ; un adaptateur présente le Reel au service d'envoi Metricool existant. L'écran lit une seule vue (`ReelVue`) posée sur chaque sujet.

**Tech Stack:** Express, Drizzle, zod/v4, vitest, React, TanStack Query, i18n fr/en.

**Spec:** `docs/superpowers/specs/2027-01-01-edito-reels-design.md` (approuvée). Partie A faite : `2027-01-01-edito-reels.md`. Jeanne a validé le ton des textes le 1er janvier 2027.

## Global Constraints

- Rien ne part sans sa validation. Seule Jeanne coche une tâche ; Naya en range (`archived_at`). Rien n'est supprimé.
- Interrupteur `EDITO_REELS_USERS`, en plus de `EDITION_USERS` ; vide : L'édito reste exactement comme aujourd'hui.
- `EDITO_REELS_ENVOI` : `brouillon` par défaut ; seule la valeur `direct` fait partir seul. Le mode du reste d'Instagram ne change pas.
- Tout appel IA passe par `appelEdition` (voix de Naya, `buildNayaContext(…, { destinataire: "audience" })`, coût compté).
- Passage : toutes les 5 min, 6 h 15 à 20 h, jours réglés, jamais vacances ni salons (`enVacances`). Textes jusqu'à 11 h.
- Heures de départ : 17/19/21 h le jour même à 30 min au moins ; 12/17/19/21 h ensuite ; aucune autre publication à moins de 45 min.
- Réservation 60 min. Trois essais. Plafond `plafond_eur` de l'édition. Migration `0083` générée, relue, **jamais appliquée en production ici**.
- Textes fr et en, sans accord de genre, 16 px (min 12), cibles ≥ 44 px, contraste ≥ 4,5, clavier, `prefers-reduced-motion`.
- Le montage ne suppose pas l'endroit (Mac ou serveurs de Claude) : aucun texte d'écran ne dit « ouvre ton Mac ».
- Commits par chemins explicites. Types à zéro erreur. Rien poussé.

## Décisions ajoutées à la spec (annoncées à Jeanne)

- **Un seul portrait** : l'appel qui relève les faits compte aussi les photos vraiment différentes ; moins de 2, le sujet cède sa place. Si Claude n'en trouve pas trois bonnes, il abandonne ; avant 11 h, le remplaçant monte.
- **Comptes Instagram** : ceux que Naya cite de mémoire (`vu: false`) s'affichent « à vérifier » jusqu'à la réponse de Claude ; un compte introuvable redevient un nom dans la légende.
- **Montage jamais commencé** : encart à 8 h, et une tâche du jour à 9 h 30, rangée dès que Claude s'y met.
- Après un changement de texte, `version_texte` augmente : un rendu de l'ancienne version est refusé.

## Review Focus

1. Jeanne corrige une page pendant que Claude monte : le rendu de l'ancienne version est refusé, la réservation tombe. (tâche 3)
2. Elle valide trois Reels en trois secondes : trois heures et trois musiques différentes, aucun refus. (tâche 5)
3. Elle annule un départ à 17 h 01 : Metricool est relu, le Reel passe « en ligne », jamais deux publications. (tâche 5)
4. Elle écarte un sujet dont le texte est prêt, puis annule : le texte revient sans nouvel appel IA ; un remplaçant déjà réservé reste. (tâche 4)
5. Le serveur redémarre au milieu d'un texte ou d'un envoi : rien n'est payé deux fois, un envoi interrompu se dit et ne repart pas seul. (tâches 2 et 5)

---

### Task 1: La table, les états et les heures

**Files:** Modify `shared/schema.ts`, `shared/edition.ts`, `server/services/edition/interrupteur.ts` ; Create `migrations/0083_*.sql` (drizzle), `server/services/edition/reels/etats.ts`, `server/services/edition/reels/horaires.ts` ; Tests voisins.

**Interfaces (Produces):**
- `reelsEdito` (`ReelEdito`) : `id, userId, projectId, sujetId` (unique), `jour, etat, essais, raison, texte, versionTexte, legende, comptes, demandes, reserveJusqua, mediaId, dureeS, images, videoLe, prevuLe, envoiMetricool, metricoolRef, providerContainerId, postStatus, lastError, reluLe, publieLe, createdAt, updatedAt`.
- `EtatReel`, `AffichageReel`, `DemandeReel { le, texte, genre: "texte"|"video"|"les_deux"|null, faite }`, `ImageRendue { url, page }`, `ReelVue`, `SujetVue.reel: ReelVue | null`, `EtatSujet` + `sans_sources`.
- `reelsActifsPour(userId, env?)`, `envoiReels(env?): "brouillon"|"direct"`.
- `affichage(r, maintenant, brouillon): AffichageReel`, `vueReel(r, media, ctx): ReelVue`, `ouvrable(r, maintenant): boolean` (à monter, réservation comprise), `perime(videoLe, jour): boolean` (deux jours de travail), `ordreReels(a, b)`.
- `premiereHeure(maintenant, occupees: Date[]): Date`, `heureLibre(quand, occupees)`, `prochainPassage(maintenant, jours): Date` (7 h 15, 9 h 15, 11 h 15), `aRelire(prevu, relu, maintenant): boolean` (10 min, 1 h, 6 h, 24 h, 48 h).

- [ ] Tests : à 16 h 31 la première heure est 19 h ; à 16 h 29, 17 h ; un post à 18 h 50 pousse 19 h vers 21 h ; à 20 h 45, demain 12 h ; changement d'heure d'été. `perime` : vidéo du vendredi encore là le lundi et le mardi, sortie le mercredi. `affichage` : chaque ligne du tableau de la spec, dont « raté » et « parti ». Réservation dépassée : de nouveau `ouvrable`. Interrupteur : sans `EDITION_USERS`, jamais actif ; `EDITO_REELS_ENVOI=n'importe` → brouillon.
- [ ] `npx drizzle-kit generate`, relire le SQL : un `CREATE TABLE`, ses clés, ses index, rien d'autre.
- [ ] `VERIF` puis commit « L'édito : la table et les états des Reels ».

### Task 2: Naya écrit les textes seule

**Files:** Create `reels/stockage.ts`, `reels/passage.ts`, `reels/demande.ts` ; Modify `reels/dossier.ts` (photos différentes), `reels/rediger.ts` et `reels/texte.ts` (reprise), `reels/deps.ts`, `server/index.ts`, `edition/ecran.ts` (ne montre jamais `sans_sources`).

**Interfaces:**
- Consumes : tâche 1 ; `constituerDossier`, `redigerReel`, `depsReel`.
- Produces : `avancerReels(d: DepsReels, userId, maintenant): Promise<number>` ; `DepsReels` (base, IA, horloge, `seul`) ; `redigerReel(d, { …, reprise?: { ecrit, demande } })` ; `classerDemande(appeler, demande, texte): Promise<"texte"|"video"|"les_deux">` ; `ceder(sujets, id, raison)` dans `ecran.ts` (le sujet devient `sans_sources`, le premier remplaçant monte).

- [ ] Tests (base en mémoire, IA fausse) : une étape par passage et par sujet (dossier, puis texte) ; redémarrage entre les deux : le dossier n'est pas refait ; sujet sans sources → `sans_sources`, remplaçant écrit au passage suivant ; trois erreurs → `arrete` avec sa raison ; plafond atteint → le moins bien classé s'arrête, les autres gardent leur texte ; 11 h 01 : plus de nouveau texte, mais une demande passe à 15 h ; vacances, samedi, interrupteur vide : zéro lecture payante ; demande « vidéo » : aucun texte réécrit, `version_texte` augmente ; demande « texte » : seule la demande change le texte ; légende seule changée : pas de nouveau montage ; reprise refusée par la relecture : l'ancien texte reste, la raison s'affiche.
- [ ] `VERIF` puis commit « L'édito : Naya écrit les textes des Reels chaque matin ».

### Task 3: Le montage par Claude

**Files:** Create `reels/montage.ts` ; Modify `server/services/connecteur/tout.ts` (`lireJeton` exporté, sans changer `confirmerFichier`), `server/routes-connecteur.ts` (deux outils, enregistrés seulement si `reelsActifsPour`), `server/routes.ts` (suppression d'un média : 409 si un Reel l'utilise).

**Interfaces (Produces):** `aMonter(d, userId, { reserver }, maintenant): Promise<string>` (JSON : `reels[]`, `consigne`), `rendre(d, userId, { reelId, version, jeton?, dureeS?, images?, comptes?, abandon? }, maintenant): Promise<string>`.

- [ ] Tests : deux passages en même temps ne reçoivent pas le même Reel ; réservation dépassée rendue ; sujet écarté : ni donné ni accepté ; version périmée refusée avec la consigne de relire ; même vidéo rendue deux fois : un seul média ; jeton d'une autre, expiré, d'un PDF, fichier absent : rien n'est écrit ; compte introuvable : `@compte` redevient le nom dans la légende ; abandon avant 11 h : le remplaçant monte ; la réponse ne contient aucun outil de validation ; sans interrupteur, les deux outils n'existent pas dans la liste.
- [ ] `VERIF` puis commit « L'édito : ouvrir le montage des Reels à Claude ».

### Task 4: Ses gestes et la vue

**Files:** Create `reels/gestes.ts`, `server/routes-edition-reels.ts` ; Modify `edition/ecran.ts` (`ecarter(…, { remplacer })`, `reprendre(…, gardes)`), `server/routes-edition.ts` (vue enrichie, Reels des jours d'avant, sujets cédés).

**Interfaces (Produces):** `PATCH /api/edition/reels/:id` (`{ texte? , legende?, depart?, musique?, identifications? }`), `POST …/:id/demander|valider|annuler`, `GET …/musiques` ; `EditionVue` + `reels: boolean`, `avant: SujetVue[]`, `cedes: { nom, raison }[]`, `encart: "pas_commence" | null`, `prochainPassage`, `envoi: "brouillon"|"direct"`.

- [ ] Tests (routes, comme `routes-edition.test.ts`) : 404 interrupteur vide ou Reel d'une autre ; corriger une page après le montage garde l'ancienne vidéo visible et redemande un montage ; légende corrigée sans montage ; texte vide, neuf pages ou 400 signes : 400 ; demande vide : 400 ; écarter avant 11 h remplace, après 11 h non ; annuler un écart garde le remplaçant réservé ; Reels d'hier en premier ; encart à 8 h 00, pas à 7 h 59, pas si l'un est réservé.
- [ ] `VERIF` puis commit « L'édito : corriger, demander, écarter un Reel ».

### Task 5: Le départ

**Files:** Create `reels/envoi.ts` (pur : `postDuReel`, `patchReel`, `valider`, `annuler`, `rattraper`), `reels/envoi-deps.ts` ; Modify `metricool/envoi/service.ts` (`retirerPostPublie(…, refus?)`), `metricool/envoi/deps.ts` (`musiquesRecentes` lit aussi les Reels), `metricool/suivi/planificateur.ts` et `suivi/deps.ts` (`reelsEdito` optionnel), `metricool/releve.ts`.

**Interfaces (Produces):** `postDuReel(r, media)` → ligne lue par `service.ts` (`platform: "instagram"`, `postFormat: "trial_reel"`, `couvertureOffsetMs: 500`) ; `validerReel(d, userId, id)`, `annulerReel(d, userId, id)`, `passageReels(d, userId)` toutes les 2 min.

- [ ] Tests avec `faux-metricool.ts` : charge `TRIAL_REEL`, `shareTrialAutomatically: false`, couverture 500, marques identifiées, `draft: true` par défaut ; trois validations simultanées : trois heures, trois musiques ; refus de Metricool : « raté », tâche du jour, Valider de nouveau repart ; annuler avant : retiré, « à regarder », sujet `a_relire` ; annuler après publication : « en ligne », aucun DELETE ; légende corrigée après validation : un PUT ; envoi interrompu depuis 15 min : dit, pas renvoyé ; relecture à 10 min puis 1 h : publié, en erreur, encore en attente ; brouillon jamais publié : aucune alerte ; suivi général : ni carte ni double compte, même sans `#ReadingRoom`.
- [ ] `VERIF` puis commit « L'édito : envoyer un Reel validé à Metricool ».

### Task 6: La tâche du jour et les alertes

**Files:** Create `reels/taches.ts`, `reels/taches-deps.ts` ; Modify `server/services/reprise/tri.ts` (sources `edito_reels`, `edito_reels_alerte` : `ignorer`).

- [ ] Tests : une seule « Regarder les Reels du matin » par jour, 10 min, lien `/edito` ; rangée quand tout est validé ou écarté, ou le lendemain, jamais cochée ; si Jeanne l'a cochée, aucune autre ce jour-là ; alerte à 9 h 30 si rien n'est commencé, rangée à la première réservation ; la reprise l'ignore.
- [ ] `VERIF` puis commit « L'édito : la tâche du matin et ses alertes ».

### Task 7: L'écran

**Files:** Create `client/src/pages/edito/CarteReel.tsx`, `ReelARegarder.tsx`, `TexteReel.tsx` ; Modify `CarteSujet.tsx`, `EditoPage.tsx`, `lib/edition.ts`, `locales/fr.ts`, `locales/en.ts`.

- [ ] Tests de rendu : chaque `AffichageReel` dit sa phrase, en français et en anglais ; un seul bouton principal par carte ; « à vérifier » sur un compte cité de mémoire ; encart ; sans `reels`, la page est identique à aujourd'hui (essais existants inchangés). Rafraîchissement 30 s tant qu'un Reel avance.
- [ ] Relire `guide-ux-naya.md` et la maquette `1-le-matin-sur-ordinateur.png` avant de dessiner.
- [ ] `VERIF` puis commit « L'édito : regarder et valider les Reels ».

### Task 8: La consigne du matin et l'ensemble

**Files:** Create `outils/moteur-reels/CONSIGNE-DU-MATIN.md` ; Modify `outils/moteur-reels/LIRE-MOI.md`.

- [ ] Consigne écrite, **aucune tâche programmée créée**.
- [ ] Banc local (PGlite, faux Metricool, aucune IA) : du sujet au brouillon, avec un vrai fichier vidéo ; captures ordinateur et téléphone, clair et sombre.
- [ ] Suite complète, types, build client et serveur ; relecture par un agent neuf ; corrections avec un essai rouge d'abord.
