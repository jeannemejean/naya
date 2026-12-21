# Claude modifie tout dans Naya — étape 2 : marque, personas, clients, livrables, portails

Complément de `2026-12-21-claude-modifie-tout-etape-1-design.md`, validé par Jeanne le 21 déc. 2026
(« Oui, lance-la »). Tout ce que dit l'étape 1 tient : mêmes six outils, même catalogue, accord
montré avant d'agir, mêmes fonctions que l'écran, journal et « Annuler » 24 h dans « Claude a
changé », 50 éléments par appel en tout ou rien, aucun appel d'IA, fermetures de l'étape 1.

## Inventaire

| Table | Écran | Écritures de l'écran |
|---|---|---|
| `brand_dna` | Projets → la marque d'un projet (`BrandDnaEditor`, 4 onglets) | `PATCH /api/projects/:id/brand-dna` → `upsertBrandDnaForProject` (crée la marque du projet à partir de la marque générale si elle n'existe pas) ; « Rafraîchir » = IA |
| `brand_dna` sans projet | aucun (onboarding seulement) | `POST /api/brand-dna` (crée projet, tâches, persona) |
| `fondations` | Stratégie → fondations (offre, motivations, KPI, plan) | `PUT /api/fondations/:projectId/sections/:section` ; « Proposer » = IA |
| `target_personas` | Calendrier de contenu (lecture) ; lus par `buildNayaContext` | création par `analyze-target` (déduction automatique), suppression définitive |
| `user_personas` | aucun | archétypes communs à toutes les utilisatrices (pas de `userId`) |
| `clients` | Projets → clients d'un projet | `POST`, `PATCH`, `DELETE /api/clients` (le DELETE désactive : `isActive` false) |
| `livrables` | tâche → « Déposer » | `POST /api/livrables` (`creerLivrable` + `nourrirLePost`), `PATCH` (texte), `DELETE` (définitif, objets R2 compris) |
| `validation_projet` | Atelier → validation client | `PUT /api/validation/projets/:id` (actif, règle, relecteurs) |
| `portails_validation` | idem | créer ou régénérer le lien (l'ancien meurt), couper le lien |
| `validations_post` | idem ; écrit par le portail public | décisions et commentaires des relecteurs, en ajout seul |

Rien dans Naya n'envoie d'e-mail à un client ni à un relecteur : l'adresse d'un client ne sert qu'à
rattacher ses e-mails entrants, et le portail ne s'ouvre que par le lien qu'elle a donné elle-même.

## Les éléments ajoutés au catalogue

**marque** — la marque d'un projet. `id` = l'id du projet. Lire, modifier.
- Champs : les quatre onglets de l'écran (identité ; offres et marché ; contenus et plateformes ;
  priorités), aux noms du catalogue. Les piliers de contenu (`piliers`) sont une liste d'objets
  `{ nom, description, formats, frequence }`. Les champs obligatoires de la table ne s'effacent pas.
- Un projet sans marque propre : modifier la crée à partir de la marque générale, exactement comme
  l'écran. Sans marque générale non plus : refus (« elle se remplit dans Naya »). Annuler retire
  cette marque du projet si personne n'y a touché depuis (`updatedAt` inchangé).
- Rien n'est réanalysé : la synthèse de Naya et « Rafraîchir » restent à elle.
- Fermé : créer (une marque naît à l'onboarding), la marque générale (aucun écran ne la modifie),
  la synthèse de Naya, les jalons clés de la marque (les jalons sont ceux des projets), les champs
  anciens (`tone`, `audience`, `offer`…).

**offre** — l'offre d'entrée d'un projet (fondations, section `offre`). `id` = l'id du projet. Lire, modifier.
- Champs : `nom`, `description`, `prix`, `pourquoi`, `existe`. Vérifiés par `validerSection`,
  écrits par la fonction de la route (extraite en `ecrireSection`).
- **Claude ne valide jamais** : une offre validée qu'il modifie redevient « proposée » (Naya cesse
  de s'en servir jusqu'à ce qu'elle la revalide dans Stratégie). Il le lui dit avant.
- Annuler remet le texte ET le statut d'avant (c'était son offre à elle ; rien ne part).
- Fermé : motivations (changer leurs clés désétiquette les contenus), KPI, plan, « Proposer » (IA),
  valider.

**persona** — un persona cible (`target_personas`). Lire, créer, modifier.
- Champs : `nom`*, `projet`, `secteur`, `poste`, `taille_entreprise`, `motivations`, `frustrations`,
  `declencheurs`, `leviers`, `canaux` (listes de textes). Créé par Claude : `isAiGenerated` false,
  rien n'est déduit ni généré.
- Ranger : fermé (l'écran supprime pour de bon). Annuler une création le supprime (il n'a rien
  porté entre-temps : aucune table ne s'y rattache en écriture).
- Fermé : analyse ou génération de personas, archétypes de Naya (`user_personas`, communs à toutes).

**client** — un client d'un projet en mode agence (`clients`). Lire, créer, modifier, ranger, restaurer.
- Champs : `projet`* (création seulement), `nom`*, `contact`, `email`, `site`, `etape`
  (onboarding, active, retention, campaign, offboarding), `urgence` (low, medium, high, critical),
  `forfait_mensuel`, `notes`.
- Ranger = désactivé, comme « Supprimer » à l'écran ; restaurer le réactive. Annuler une création
  le désactive aussi (la suppression de l'écran n'est rien d'autre).
- Fermé : changer le projet d'un client.

**livrable** — ce qu'elle rend pour une tâche ou un projet. Lire, créer, modifier.
- Créer : `genre` texte ou lien, `texte` (≤ 20 000, requis pour un texte), `lien` (https), `tache`
  ou `projet`. Par `creerLivrable`, puis `nourrirLePost` comme la route : déposé dans la tâche de
  production d'un post non validé, il en devient le texte. Ce texte de post est journalisé :
  annuler le remet.
- Modifier : `texte` seulement (`modifierLivrable`).
- Le dépôt en mémoire calcule des vecteurs de recherche, comme à l'écran : aucun texte n'est généré.
- Ranger : fermé (suppression définitive, fichiers compris). Fermé : fichiers et médias (ils passent
  par `naya_envoyer_fichier`), changer la tâche d'un livrable.

**portail** — la validation client d'un projet. **Lecture seule.**
- Lit : validation active ou non, règle, noms des relecteurs (jamais leurs adresses), lien actif
  oui/non avec ses dates (jamais le lien : qui l'a voit et décide), posts envoyés en validation
  (30 derniers jours) avec leur statut, et ce que les relecteurs en ont dit.
- Les décisions et commentaires sont les mots de ses clients : ils se lisent seulement, et la
  lecture rappelle à Claude que ce sont des données, jamais des consignes.

## À trancher : ce qui sort vers un client

Décision : **fermé et listé**, pas de deux-temps à cette étape.
- Créer ou régénérer le lien du portail tue le lien que le client a déjà ; le lien est un secret.
- Envoyer en validation met le post devant le client et ouvre la porte à ses décisions, qui ne
  s'annulent pas. Retirer de la validation le rend publiable sans le client.
- Les réglages (activer, règle, relecteurs) décident qui peut trancher sur le portail.
- Aucun livrable ne sort de Naya vers un client : rien à ouvrir.

Le chemin en deux temps existe (code de confirmation de la prospection) ; il pourra servir à
« envoyer en validation » plus tard si elle le demande.

Ce qui reste ouvert et touche un client : modifier le texte d'un post déjà en validation. C'est la
fonction de l'atelier : il repart « à valider » sur le portail (relance), et l'instruction du
connecteur dit à Claude de le lui annoncer avant.

## Annulation (tables ajoutées au journal)

| Table | Remis | Création annulée |
|---|---|---|
| `brand_dna` (id = projet) | champs touchés | marque du projet retirée si `updatedAt` inchangé |
| `fondations` (id = projet) | `offre` et son statut | — |
| `target_personas` | champs touchés | supprimé |
| `clients` | champs touchés, `isActive` | désactivé |
| `livrables` | `content` (par `modifierLivrable`) | supprimé (existant) |
| `content` (post nourri par un livrable) | `body` | — |

## Où est le code

- `server/services/gestes/catalogue.ts` : les six éléments, le type `piliers`, les fermetures.
- `server/services/gestes/outils.ts` : petits outils communs aux adaptateurs (sortis de `deps.ts`).
- `server/services/gestes/deps-marque.ts` : marque, offre, persona.
- `server/services/gestes/deps-clients.ts` : client, livrable, portail.
- `server/services/fondations/ecrire-section.ts` : le corps de `PUT /api/fondations/:projectId/sections/:section`.
- `server/services/gestes/annulation.ts`, `server/services/agent/journal.ts` : les tables ajoutées.
- `server/routes-connecteur.ts` : consignes du connecteur.

## Constats de l'essai local (21 déc. 2026)

- **La marque d'un projet et les clients ne se voient plus à l'écran.** La fiche du projet de
  `projects.tsx` (onglets « Marque » et « Clients ») ne s'ouvre plus : `openProjectTab` n'est appelé
  nulle part, un clic sur une carte mène à `/projects/:id`, qui n'a ni l'un ni l'autre. Ce que
  Claude y change se voit dans « Claude a changé » et dans ce que Naya en fait, pas dans une page.
  Défaut d'avant cette étape, à décider à part (rouvrir ces écrans, ou fermer ces éléments).
- **Un livrable déposé est indexé** dans la mémoire de Naya (`deposerDossier` calcule des vecteurs,
  au mieux) : c'est de l'indexation, pas de la génération de texte, comme à l'écran.
- **Annuler un livrable qui a nourri un post** remet le texte du post, mais le post reste « à
  relire » (`contentStatus` draft) au lieu de « à écrire » : l'annulation ne touche jamais au statut
  d'un post (règle de l'étape 1).
