# Suivi des salons — plan de construction

> **Pour l'exécutant :** superpowers:executing-plans, tâche par tâche, test d'abord.

**But :** Naya suit seule un salon annoncé dans la prospection : planning, posts, rencontres, messages d'après.

**Architecture :** règles pures dans `shared/salons.ts` et `server/services/salons/*.ts`, base et IA dans
`server/services/salons/deps.ts`, routes dans `server/routes-salons.ts`, une page `client/src/pages/salon/`.
Le jour bloqué réutilise `server/services/vacances`.

**Pile :** Express, Drizzle, zod/v4, React, TanStack Query, vitest.

**Conception :** `docs/superpowers/specs/2026-12-28-suivi-des-salons-design.md`

## Contraintes générales

- `npx tsc --noEmit` à zéro erreur. Aucun appel IA hors `SALONS_USERS`.
- Rien ne part, ne se publie ni ne se coche. Rien n'est supprimé : corbeille ou archive.
- Voix de Naya et `buildNayaContext` dans chaque appel IA. Textes d'écran en fr et en, sans accord de genre.
- Migration additive, générée par `npx drizzle-kit generate`, relue à la main, jamais appliquée en production ici.

## Points à surveiller en relecture

- Deux campagnes, même salon, noms écrits différemment (« Who's Next », « WHO’S NEXT Paris ») : une seule fiche.
- Validation cliquée deux fois, ou reprise après une panne au milieu : aucun post ni tâche en double.
- Salon déjà commencé ou passé quand il est repéré : pas d'annonce au passé.
- Post d'annonce déjà validé quand elle annule : il ne part pas.
- Prospect supprimé après avoir été coché : la rencontre et sa note restent.

## Tâche 1 — Fiche, dates et migration

**Fichiers :** `shared/salons.ts`, `shared/salons.test.ts`, `shared/schema.ts`, `migrations/0081_*.sql`,
`server/services/fil/interrupteur.ts` (`salonsActifsPour`).

**Produit :** `GenreSalon`, `StatutSalon`, `RoleSalon`, `LigneSuite` (`post` | `jour` | `messages`), `Suite`,
`ChangementSalon`, `MomentSalon`, `momentDe(s, aujourdhui)`, `dernierJour(s)`, `nommeLeSalon(texte, nom)`,
`memeSalon(a, b)`, `phraseJours(jours, langue)`.

- [ ] Tests : `momentDe` rend `a_dater` sans jour, `a_valider`, `avant` la veille, `jour` le jour même, `apres` le
  lendemain, `annule` ; `nommeLeSalon("On sera à WHO’S NEXT", "Who's Next")` vrai, `"who is next"` faux ;
  `phraseJours(["2027-01-16"], "fr")` = « samedi 16 janvier » ; deux jours, plage, anglais.
- [ ] Écrire, puis schéma, `drizzle-kit generate`, relecture du SQL : seulement `CREATE TABLE`, `ADD COLUMN`, index, clés.
- [ ] Commit.

## Tâche 2 — Lire un salon dans une campagne

**Fichiers :** `server/services/salons/lecture.ts`, `lecture.test.ts`.

**Produit :** `promptLecture(t, aujourdhui)`, `SCHEMA_LECTURE`, `retenirLus(brut, texte, aujourdhui): SalonLu[]`,
`rapprocher(fiches, lus): Operation[]` (`creer` | `relier` | `signaler`), `empreinteTexte(t)`.

- [ ] Tests : phrase absente du texte refusée ; date passée, impossible ou jour hors dates refusés ; sans jour : gardé,
  jours vides ; même salon dans deux campagnes : une création et un lien ; fiche suivie et jour différent :
  `signaler` ; fiche écartée ou annulée : rien.
- [ ] Commit.

## Tâche 3 — Construire la suite

**Fichiers :** `server/services/salons/suite.ts`, `suite.test.ts`, `preparer.ts`, `preparer.test.ts`.

**Produit :** `construireSuite(o): Suite`, `promptCompte(o)`, `SCHEMA_COMPTE`, `preparerSuite(d, userId, salon, maintenant)`.

- [ ] Tests : cas Who's Next complet (sept posts repris, deux annonces, un post anglais, une tâche de messages reprise) ;
  rôle rendu par l'IA contredit par la date : ignoré ; id inconnu : ignoré ; semaine pleine : remplace un sujet non
  écrit, jamais un post validé ; salon demain : annonce aujourd'hui ou aucune ; visite existante : pas de jour bloqué.
- [ ] Commit.

## Tâche 4 — Valider, changer de jour, annuler

**Fichiers :** `server/services/salons/appliquer.ts`, `changer.ts` et tests ; `shared/vacances.ts`,
`server/services/vacances/index.ts` (note qui porte la fiche).

**Produit :** `validerSuite(d, userId, salon, gardees)`, `changerJours(d, userId, salon, jours)`,
`annuler(d, userId, salon)`, `salonDuJour(jour)`.

- [ ] Tests : ligne décochée non créée ; relance après panne sans doublon ; jour bloqué absent de `/api/vacances` ;
  changement : posts décalés, post validé dévalidé, tâche replacée, ancien jour rendu ; annulation : posts créés à la
  corbeille, posts repris déliés et déprogrammés, tâche archivée.
- [ ] Commit.

## Tâche 5 — Retenir les messages

**Fichiers :** `server/services/salons/retenue.ts`, `retenue.test.ts`, `server/services/prospection-sender.ts`.

**Produit :** `raisonSalon(texte, salons, { premierContact, aujourdhui }): string | null`.

- [ ] Tests : salon annulé et nommé : retenu ; ancien jour (« samedi 16 », « 16 janvier », « January 16 ») : retenu ;
  nouveau jour : part ; salon passé et premier contact : retenu ; relance après le salon : part ; autre salon : part.
- [ ] Test du robot : message retenu, séquence en pause, raison visible, rien envoyé. Lecture ratée : rien ne part.
- [ ] Commit.

## Tâche 6 — Rencontres, messages et posts d'après

**Fichiers :** `server/services/salons/rencontres.ts`, `apres.ts` et tests ; `server/services/suites/brouillon.ts`
(type `rencontre`) ; `server/services/atelier/redaction.ts` (`matiere`).

**Produit :** `noterRencontre(d, userId, salonId, demande)`, `preparerMessages(d, userId, salon)`,
`matiereDuSalon(post, salon, rencontres)`.

- [ ] Tests : cocher met la séquence en pause, décocher la rend ; sans note : aucun message ; avec note : un brouillon,
  jamais réécrit s'il a été modifié ; post d'après sans note : `attend_notes`, aucun appel IA ; avec note : les notes
  sont dans la demande, sans nom de marque.
- [ ] Commit.

## Tâche 7 — Routes, passage du matin, accueil

**Fichiers :** `server/services/salons/deps.ts`, `passage.ts`, `server/routes-salons.ts` et tests ; `server/routes.ts`,
`server/services/auto-planner.ts`, `server/services/accueil/lignes.ts`, `server/services/naya-context.ts`.

**Produit :** `GET /api/salons`, `GET /api/salons/:id`, `POST …/valider`, `…/jours`, `…/annuler`, `…/ecarter`,
`…/rencontres`, `PATCH …/rencontres/:id`, `PATCH …/notes`, `POST …/preparer`, `…/rencontres/:id/envoyee`.

- [ ] Tests : interrupteur éteint : 404 et aucune lecture ; salon d'une autre personne : 404 ; ligne d'accueil selon le moment.
- [ ] Commit.

## Tâche 8 — Écrans

**Fichiers :** `client/src/pages/salon/*`, `client/src/lib/salons.ts`, `client/src/App.tsx`, `planning.tsx`,
`time-grid.tsx`, `ReglageDuJour.tsx`, `CampaignWorkspace.tsx`, atelier, `client/src/locales/fr.ts`, `en.ts`.

- [ ] Tests de rendu : une action principale par moment ; lignes décochables ; rencontre cochée au clavier.
- [ ] Liste de `guide-ux-naya.md` partie 3 cochée sur captures, ordinateur et téléphone.
- [ ] Commit.

## Tâche 9 — Vérifier

- [ ] Suites complètes, `npm run build`, `npx tsc --noEmit`, essai sur la copie locale, relecture par un agent neuf, corrections.
