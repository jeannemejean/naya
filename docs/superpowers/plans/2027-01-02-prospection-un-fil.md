# La prospection en un seul fil : plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (en ligne, un relecteur neuf à la fin).

**Goal:** chaque prospect est à une seule étape (Naya prépare, À toi, En route, Terminé), et « Programmer l'envoi » remplace valider puis lancer une salve.

**Architecture:** une fonction pure `etapeDuFil` côté serveur, servie par `GET /api/prospection/fil` ; les gestes dans `services/prospection/programmer.ts`, `trier.ts` et `rajouter.ts` ; les écrans lisent l'étape sans la recalculer. Le robot d'envoi ne change pas.

**Tech Stack:** Express, Drizzle, React, TanStack Query, react-i18next, Vitest.

**Spec:** `docs/superpowers/specs/2027-01-02-prospection-un-fil-design.md`

## Global Constraints

- Aucune migration ; `npx tsc --noEmit` à zéro erreur ; Vitest avec une `DATABASE_URL` factice.
- Rien ne part sans geste ; un message validé ou `edited` n'est jamais réécrit.
- Textes dans `fr.ts` et `en.ts`, tutoiement, aucun genre supposé ; couleurs par variables CSS.
- Commits par chemins, jamais `git add -A`.

## Review Focus

- Double clic sur « Programmer l'envoi » : une seule entrée en séquence, une seule date.
- Annuler alors que le robot vient d'envoyer : rien n'est effacé, l'écran le dit.
- Adresse désinscrite : ni programmée, ni rajoutée, avec une phrase claire.
- Campagne en pause ou sans séquence : « Programmer » explique pourquoi, la validation n'est pas enregistrée à moitié.
- Recherche d'adresse en panne ou fermée : personne ne reste coincé dans « Naya prépare ».

### Task 1 : étape d'un prospect
**Files:** Create `shared/fil-prospection.ts` (types), `server/services/prospection/etapes.ts`, test voisin.
**Produces:** `etapeDuFil(p: ProspectDuFil): { etape, motif } | null` ; `compterFil(personnes)`.
- [ ] Tests : une assertion par motif, dans l'ordre de priorité ; personne jamais jointe → `termine/jamais_joint` ; lue sans adresse cherchée → `prepare/recherche_email` ; recherche fermée → `a_toi/relire`.
- [ ] Code, tests verts, commit.

### Task 2 : marque et recherche d'adresse pendant la préparation
**Files:** Modify `email-finder.ts`, `preparation-auto.ts` ; tests voisins.
**Produces:** `marquePourRecherche(lead)`, `nomPourRecherche(nom)`, `rechercherAdresses(userId, leads, maintenant)`.
- [ ] Tests : la société LinkedIn l'emporte sur un titre de poste ; « Freelance » n'est pas une marque ; rien à chercher → « introuvable » noté ; panne → trois essais puis « introuvable ».
- [ ] Code, tests verts, commit.

### Task 3 : créneaux et programmation
**Files:** Create `creneaux.ts`, `programmer.ts` ; Modify `storage.ts`, `routes.ts` (validation partagée) ; tests.
**Produces:** `creneauxLibres(e): Date[]` ; `programmer(userId, campagne, ids, {forcer}, deps)` ; `deprogrammer(userId, ids, deps)` ; `rythmeDe(salves)`.
- [ ] Tests : 5 par jour en comptant les envois déjà prévus ; week-end sauté ; refus sans validation à moitié ; double appel ; annulation refusée si déjà parti.
- [ ] Code, tests verts, commit.

### Task 4 : tri et retour d'une personne
**Files:** Create `trier.ts`, `rajouter.ts` ; Modify `brief.ts`, `storage.ts` ; tests.
**Produces:** `propositionDeTri(lead)`, `validerTri(userId, campagne, {garder, ecarter}, deps)`, `rajouter(userId, leadId, {raison?, email?}, deps)`.
- [ ] Tests : retenu → garder, écarté → écarter, doute → selon la confiance ; raison facultative ; invitation déjà partie gardée ; désinscrit refusé.
- [ ] Code, tests verts, commit.

### Task 5 : durées et absences
**Files:** Create `durees.ts` ; Modify `qualite.ts`, `sequence-message.ts`, `preparation-auto.ts`, `reponses/tri.ts`, `reponses/ingestion.ts` ; tests.
**Produces:** `corrigerDurees(texte, {ecritLe, salons, langue})`, `dureeRelative(texte)`, `classerMessage(m, now, dernierEnvoi?)`.
- [ ] Tests : les cinq phrases réelles du 2 janvier ; aucune correction si la durée ne tombe pas sur le salon ; message édité intact ; absence reconnue à 4 secondes, pas à 3 heures.
- [ ] Code, tests verts, commit.

### Task 6 : routes du fil et phrases de la fiche
**Files:** Create `server/routes-prospection-fil.ts` ; Modify `suivi.ts`, `lectures-prospects.ts`, `routes.ts` ; tests.
**Produces:** `GET /api/prospection/fil`, `GET …/campaigns/:id/relire`, `POST …/programmer`, `…/deprogrammer`, `…/tri`, `…/rythme`, `POST /api/leads/:id/rajouter`.
- [ ] Tests de routes : 404 sur la campagne d'un autre compte, corps invalides, réponses.
- [ ] Code, tests verts, commit.

### Task 7 : écrans
**Files:** Create `client/src/pages/outreach/fil/*` ; Modify `OutreachHome`, `CampaignsGrid`, `CampaignCard`, `CampaignWorkspace`, `LeadDetail`, `useOutreach`, `fr.ts`, `en.ts` ; retirer `AToiDeJouer`, `SalvesPanel`, `BandeauSuites` de l'écran.
- [ ] Tests des fonctions d'affichage ; liens existants ; fr/en alignés ; couleurs et contrastes.
- [ ] Contrôle dans le navigateur avec des données fictives, ordinateur et petit écran.

### Task 8 : clôture
- [ ] `npx tsc --noEmit`, Vitest complet, `npm run build`, relecture par un agent neuf, une passe de corrections.
