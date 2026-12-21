# Claude modifie tout dans Naya — étape 1

*21 déc. 2026. Demande de Jeanne validée ce matin. Rien n'est mis en ligne.*

## Ce que ça change

Par le connecteur, Claude a quatre gestes sur chaque élément de l'étape 1 : **lire, créer, modifier,
ranger** (et restaurer). Les gestes passent par six outils communs à tous les éléments et par un
catalogue que Claude lit avant d'agir. Pas un outil par élément.

| Outil | Ce qu'il fait |
|---|---|
| `naya_catalogue` | Les éléments, leurs champs ouverts, les valeurs possibles, ce qui est fermé. Lecture seule. |
| `naya_lire` | Les éléments d'un type, avec leurs identifiants (filtre par projet, par ids, par mot, rangés). Lecture seule. |
| `naya_creer` | Crée jusqu'à 50 éléments d'un type. Tout ou rien. |
| `naya_modifier` | Modifie jusqu'à 50 éléments d'un type (`{ id, champs }`). Tout ou rien. |
| `naya_ranger` | Range jusqu'à 50 éléments (corbeille ou archive restaurables). Tout ou rien. |
| `naya_restaurer` | Rend ce qui a été rangé. Tout ou rien. |

`naya_demander`, les outils de prospection, `naya_ajouter_contenus` et les outils Reels restent tels quels.

## Garde-fous

- **Accord avant d'agir.** Les instructions du connecteur et la description de chaque outil d'écriture
  disent à Claude de montrer ce qui va changer (élément par élément, avant → après) et d'attendre son
  accord dans la discussion. Ensuite l'action est directe, sans code de confirmation.
- **Mêmes chemins que l'interface.** Chaque geste appelle les fonctions de l'écran : `creerTache` et
  `modifierTache` (placement, jour non travaillé, jalon verrouillé), `creerProjet` et la liste blanche
  de `PATCH /api/projects/:id`, `devaliderPost` et l'enregistrement de l'atelier, la corbeille des
  posts (`mettreALaCorbeille`, `restaurerContenu`), `archiverTache`, le storage pour le reste. Jamais
  de SQL à part.
- **Rien n'est détruit.** Ranger = la corbeille ou l'archive qui existent déjà. Là où Naya n'en a pas,
  ranger reste fermé à l'étape 1 (voir plus bas). Aucune suppression définitive.
- **Visible et annulable.** Chaque appel d'écriture = une ligne du journal `agent_actions`
  (outil `connecteur:creer|modifier|ranger|restaurer`, résumé « Claude a… », état d'avant et d'après
  de chaque ligne). Un bloc **« Claude a changé »** sur l'accueil liste les changements des 7 derniers
  jours, avec « Annuler » pendant 24 h (même annulation que les actions de l'agent, même règle : refusée
  si l'élément a bougé depuis). Annuler une création retire l'élément, sauf si quelque chose y a été
  ajouté depuis (une tâche sous un jalon, un objectif dans un projet, un contenu dans une campagne…) :
  l'annulation est alors refusée, rien n'est supprimé en cascade.
- **Ce qui sort de Naya reste à elle.** Claude ne valide ni ne programme jamais un post. Modifier le
  texte, le titre, la date ou le format d'un post validé ou programmé le dévalide d'abord (« à relire »,
  plus de programmation, tâche « Publier » rangée) : elle le revalide. Un post publié ou en cours de
  publication est en lecture seule. Annuler une modification remet le texte d'avant mais **ne revalide
  jamais** : le post reste à relire.
- **Règles du dépôt.** Aucune tâche sur un jalon `locked` (refus de `creerTache`). Une tâche créée ou
  déplacée passe par le placement habituel (premier créneau libre, re-tassage).
- **Aucun appel IA.** Un objectif créé par Claude ne déclenche pas la proposition d'étapes de l'écran ;
  une campagne créée par Claude reste en brouillon, sans génération ; « Repenser la campagne » n'est pas
  exposé.
- **Volume.** 50 éléments par appel au plus. Tout est vérifié avant la première écriture ; si une
  écriture échoue en route, celles déjà faites sont remises et rien n'est journalisé.

## Inventaire des champs ouverts

Noms des champs tels que Claude les donne (entre parenthèses : la colonne).

### Projet (`projects`)
- **Lire** : id, nom, type, nature, statut, priorité, description, note de statut, client.
- **Créer** : `nom`* , `description`, `type`, `nature` (personal | client), `statut` (active | paused | incubating),
  `priorite` (primary | secondary | background), `categorie` (revenue | passion), `budget_heures_jour`,
  `intention` (monetizationIntent), `client_nom`, `client_contact`, `client_brief`, `icone`, `couleur`.
- **Modifier** : les mêmes sauf `nature`. Passer de perso à client (ou l'inverse) reste à elle : le
  contrôle de l'écran purge des messages de prospection, une annulation ne saurait pas le défaire.
- **Ranger** : fermé (pas de corbeille de projet ; le mettre en pause = modifier `statut`).

### Objectif (`project_goals`)
- **Créer** : `projet`*, `titre`*, `description`, `type` (monthly | quarterly | milestone | revenue | visibility | consistency),
  `mode_reussite` (revenue | visibility | consistency | exploration | learning | wellbeing), `cible`, `actuel`,
  `periode`, `echeance` (AAAA-MM-JJ), `statut` (active | completed | paused).
- **Modifier** : les mêmes sauf `projet`.
- **Ranger** : fermé (le mettre en pause ou le terminer = modifier `statut`).

### Jalon (`project_milestones`)
- **Créer** : `projet`*, `titre`*, `description`, `ordre`, `date_cible`, `objectif` (id d'un objectif du projet),
  `pourquoi`, `critique`. Un jalon créé est `locked`, comme à l'écran.
- **Modifier** : les mêmes sauf `projet`, plus `statut` (locked | unlocked | active | completed).
  `completed` déverrouille les jalons suivants (`checkAndUnlockMilestones`, comme l'écran, sans IA).
- **Ranger** : fermé.

### Tâche (`tasks`)
- **Créer** : `titre`*, `projet`, `jalon` (refusé s'il est verrouillé), `jour`, `heure` (avec un jour),
  `duree` (minutes), `priorite` (1 haute, 2, 3 basse), `description`.
- **Modifier** : `titre`, `description`, `priorite`, `terminee`, `jour`, `heure`, `duree` (liste blanche
  de `modifierTache`).
- **Ranger** : archive (`archivedAt`, comme « Ignorer »). **Restaurer** : sortie de l'archive.

### Liste (`task_lists`) et élément de liste (`task_list_items`)
- **Liste — créer** : `titre`*, `projet`, `elements` (titres, 50 au plus).
- **Élément — créer** : `liste`*, `titre`*. **Modifier** : `titre`, `coche`, `ordre`.
- **Ranger, renommer une liste** : fermés (l'écran ne les a pas).

### Note (`quick_capture_entries`)
- **Créer** : `texte`*, `projet`. **Modifier** : `texte`, `projet`.
- **Ranger** : la note quitte la boîte de réception (`routingStatus = dismissed`, l'état de « Vider les
  notes traitées »), reste trouvable par la recherche. **Restaurer** : elle y revient (`inbox`).

### Contenu de l'atelier (`content`)
- **Créer** : par `naya_ajouter_contenus` et `naya_ajouter_reels` (inchangés).
- **Modifier** : `titre`, `texte`, `jour`, `heure`, `format`, `premier_commentaire`, `campagne` (id d'une
  de ses campagnes, ou null). Validé ou programmé → dévalidé d'abord. Publié, en cours de publication,
  venu de Metricool ou dans la corbeille → refusé. Un texte trop long pour le format est refusé (l'écran
  le coupe en silence, Claude non). L'enregistrement est celui de l'atelier, sorti de la route dans
  `services/atelier/enregistrer.ts` (relance de la validation client et historique du post compris).
- **Ranger** : corbeille de 30 jours (`supprimeLe`), sauf un post publié. **Restaurer** : sortie de la corbeille.

### Campagne de contenu (`campaigns`)
- **Créer** : `nom`*, `objectif`*, `projet`, `message`, `audience`, `debut`, `fin`.
  Toujours en brouillon (`draft`), sans génération. Claude y range ses contenus par le champ `campagne`.
- **Modifier** : les mêmes sauf `projet`.
- **Ranger** : fermé.

## Ce qui reste fermé

- **Partout** : abonnement, comptes connectés (LinkedIn, Instagram, Google…), codes d'accès,
  suppression du compte, données d'une autre utilisatrice, toute suppression définitive.
- **Contenus** : valider, programmer, publier, choisir le compte, les visuels, les options de publication,
  la validation client, faire réécrire par l'IA.
- **Campagnes** : lancer, mettre en pause, reprendre, repenser, régénérer, le statut, la durée, le type,
  les phases et le plan générés.
- **Projets** : nature d'un projet existant, projet principal, fenêtre d'attribution (figée sur chaque conversion), budget de production.
- **Tâches** : changer le projet ou le jalon d'une tâche existante, dépendances, créneaux réguliers.
- **Jalons** : type, conditions, confirmation manuelle (elle propose la suite par l'IA).
- **Ranger** projets, objectifs, jalons, listes et campagnes : Naya n'a pas de corbeille pour eux,
  l'écran les supprime pour de bon. En ajouter une demande une migration et de revoir chaque lecture
  de ces tables (34 pour les projets) : à décider pour un lot suivant.
- **Étape 2** (plus tard) : marque, personas, clients, livrables, portails.
- **Étape 3** (plus tard) : réglages de journée, routines, vie perso, veille, mesures.

## Écran

Accueil (nouvel accueil sous la journée, accueil classique sous le bloc du matin) : un bloc « Claude a
changé », seulement s'il y a eu des changements depuis 7 jours. Une ligne par appel, la plus récente en
haut, avec le jour et l'heure ; « Annuler » pendant 24 h ; « annulé » barré ou « plus annulable » ensuite.
Route `GET /api/agent/actions/connecteur` (`ChangementClaude` dans `shared/agent.ts`).

## Où est le code

- `server/services/gestes/catalogue.ts` : le catalogue (champs, valeurs, fermetures) et sa vérification.
- `server/services/gestes/service.ts` : les cinq gestes, tout ou rien, journal.
- `server/services/gestes/deps.ts` : un adaptateur par élément, qui appelle les fonctions de l'écran.
- `server/services/gestes/annulation.ts` : l'annulation des tables nouvelles pour le journal.
- Partagés avec l'écran, sortis des routes sans changer leur comportement : `modifierProjet`
  (`projets/ecrire-projet.ts`), `controlerTache` (`taches/ecrire-tache.ts`), `enregistrerPost`
  (`atelier/enregistrer.ts`).

## Essai (base PGlite locale, `NAYA_SANS_TACHES_DE_FOND=1`)

Modifier un projet et un objectif ; créer des tâches sous un jalon (refus sur un jalon verrouillé) ;
modifier un post programmé (il revient « à relire ») ; ranger puis restaurer une note ; annuler un
changement depuis l'accueil. Captures d'écran, commit local, rien de poussé.
