# Projets et Stratégie : une stratégie à la fois, posée, suivie, conclue — design

27 déc. 2026. Premier chantier de la refonte du parcours. Maquettes validées par Jeanne le 27 décembre
(`/Users/jeannemejean/Desktop/Naya-Build/guide-ux-naya/maquettes-projets-strategie.html`, à ouvrir à côté
de ce document : elle fait foi pour la mise en page et le ton). Rien n'est construit avant son accord.

## Pourquoi

Jeanne ouvre Projets et n'apprend rien de l'avancement. Fondations la renvoie à Projets. Appels d'offres
est au milieu de tous les projets. Stratégie est un rapport à côté du travail, sans début ni fin.

Ses mots : la stratégie sert « en début de setup d'objectif ou en début de salve » et « place toutes les
tâches ». Ensuite, « une page de lecture ». « Elle peut être modifiée, mais on ne peut pas en balancer 15 d'un
coup. » Il faut « un visuel chiffré de sa mise en place et de sa réussite ou de son échec ».

## Ce que ça fait

1. **Projets** devient un tableau : une ligne par projet, ce qui en est fait, ce que ça donne, et quoi faire
   maintenant. Les projets qui ont besoin de Jeanne passent en premier.
2. **Une stratégie par projet, une à la fois** : posée en trois étapes, puis lue, modifiée avec une trace,
   conclue par un verdict. La suivante ne s'ouvre qu'après.
3. **Le menu suit** : les projets y sont ; Stratégie, Fondations et Appels d'offres vivent dans chaque projet.

### Hors de ce document

- Aujourd'hui, le point du vendredi et la fin du Bilan (chantier 2). Bilan quitte le menu ; sa page reste
  ouverte par le lien d'Aujourd'hui jusque-là.
- L'app mobile Expo (elle ne lit ni objectifs ni stratégies). Le site, lui, marche sur téléphone.
- Changer une stratégie depuis Claude (plus tard, avec l'étape 3 de « Claude modifie tout »).
- De nouvelles méthodes documentées : il n'en existe qu'une (premier client d'agence). Ailleurs, Naya rédige
  et l'écran le dit.
- Changer le placement des tâches quotidiennes d'un objectif sans stratégie.

### Ce serait raté si

Naya posait ou fermait une stratégie seule ; un chiffre était inventé ou venait d'un texte d'IA ; « en
retard » s'affichait à cause d'un calcul faux ; poser demandait plus de cinq minutes ; une tâche déplacée à
la main bougeait ; le plan déjà en cours de l'Agence JMD changeait sans elle.

## Mots

Un nom par chose, à l'écran. Le code garde ses noms.

| À l'écran | Dans le code |
|---|---|
| Stratégie | nouvelle table `strategies` (+ son objectif et son plan) |
| Étape | `project_milestones`, une par phase de la frise |
| Tâche | étapes de méthode et répétitions de leviers, dans `tasks` (`actionData.planId`, `cle`) |
| Façon d'y arriver | sous-ensemble de leviers allumés |
| Point d'arrêt | date + seuil fixés à la pose |
| Mise en place / Résultat | tâches faites / mesure choisie. Jamais fusionnés |

Interdits à l'écran : jalon, phase, plan à rebours, levier, moteur, pipeline, KPI, provisoire.

## Contraintes

- Aucune tâche pour une étape `locked` : les tâches des étapes futures sont montrées avec leur semaine,
  créées seulement à l'ouverture de l'étape. Seules les deux prochaines semaines ont une heure.
- Seule Jeanne coche une tâche. Aucune stratégie ne se pose ni ne se conclut seule.
- Tout appel IA reçoit `buildNayaContext()` et la voix de Naya.
- Tout ce qui place des tâches demande `enVacances`.
- Annuler plutôt que confirmer. Rien n'est supprimé : une tâche retirée est archivée.
- Textes en français et en anglais (`client/src/locales`), sans accord de genre pour la personne.
- Contraste ≥ 4,5 ; texte 16 px, jamais sous 12 ; cibles ≥ 24 px, 44 px sur téléphone ; clavier complet.
- `npx tsc --noEmit` à zéro erreur. Migration additive, relue à la main, sauvegarde Neon avant.
- Interrupteur `STRATEGIES_USERS`, qui suppose le fil et le plan à rebours actifs. Vide : aucun écran ne change.
  Trois défauts sont corrigés pour tous : la pause d'un projet, l'objectif en attente, la tâche découpée.
- Aucun message ne part, aucune campagne ne se crée ni ne repart sans un geste explicite de Jeanne.

## Approches

**Où vit une stratégie**
- **Une table `strategies`, reliée à l'objectif et au plan existants (retenue).** Tout ce qui lit déjà les
  objectifs et les plans (tâches du jour, reprise, équipe, Claude) continue sans changement. « Une seule à la
  fois » est garanti par la base.
- Étendre `project_goals`. Moins de tables, mais un objectif a plusieurs stratégies dans sa vie : l'historique
  et les verdicts n'auraient pas de place, et quinze lecteurs seraient touchés.
- Aucune donnée nouvelle, un écran calculé. Rapide, mais sans point d'arrêt, verdict, leçon ni comparaison
  au départ : exactement ce que Jeanne demande.

**À quoi comparer la mise en place**
- **Une photo du plan à la pose (retenue).** La reprise déplace chaque nuit les tâches non faites : comparées à
  leur date actuelle, elles ne seraient jamais en retard.
- Les dates actuelles. Faux pour cette raison.

**Mise en ligne**
- **Derrière l'interrupteur, d'un seul coup (retenue).** Retirer un id ramène les écrans d'avant.
- Lot par lot en ligne : des menus à moitié refaits pendant des jours.

## Écrans

### Menu
Aujourd'hui, Projets (dessous, un lien par projet actif), Créer, Veille, Chiffres. En bas : « Demander à
Naya », « Rechercher ». Un point avec le texte « Quelque chose t'attend » marque un projet qui a besoin d'elle.
« Demander à Naya » ouvre le compagnon actuel ; le bouton flottant « N » disparaît.
Téléphone : les cinq entrées avec leurs mots en bas, « Demander à Naya » en haut de page. Au-delà de sept
projets, les suivants sont sous « Voir tous les projets ».

### Projets
Phrase d'en-tête (« Vendredi 22 janvier : 2 projets ont besoin de toi. » / « Tout avance. »), bouton
« Nouveau projet », puis les lignes. Quatre colonnes : projet et but, Résultat, Mise en place, Et maintenant
(état, une phrase, un geste). Téléphone : une carte par projet, même ordre.

Projets en pause : repliés en bas (« 2 projets en pause »), avec « Reprendre ».
Le menu « … » d'une ligne garde les gestes d'aujourd'hui : modifier le projet, en faire le principal, mettre
en pause, supprimer. Le filtre clients / perso reste s'il existe au moins un projet client. « Groupes de
marques » est un lien discret sous la liste.
« Nouveau projet » demande le nom et « Pour toi ou pour un client ? » ; le reste est replié sous « Plus de
détails ». La création ouvre l'onglet Stratégie du projet.

### Page d'un projet
Onglets : **Stratégie** (par défaut), Fondations, Réseaux (ou Client pour un projet client), Veille, Mesure,
et Appels d'offres si le projet est concerné. « Vue d'ensemble » disparaît, son contenu est rangé :

| Bloc | Nouvelle place |
|---|---|
| Contexte et note « où tu en es », « Demander un point à Naya » | Fondations |
| Preuves, liens entre marques, clients du projet | Fondations |
| Conversions, « Comment ça se passe » | Mesure |
| Livrables | Stratégie, sous les étapes, replié |
| Ancienne liste d'étapes | Stratégie, repliée, tant qu'aucune stratégie n'est posée |
| Recommandations IA, résumé chiffré | retirés de la page |

**Appels d'offres** : une option du projet, « Ce projet répond à des appels d'offres » (Fondations, en bas).
Elle s'allume seule quand un appel d'offres est relié au projet. Au départ : le projet qui porte le plus d'appels
d'offres, sinon le projet principal, pour les seuls comptes qui en ont. La liste reste celle du compte.

### Poser
S'ouvre dans l'onglet Stratégie quand aucune stratégie n'est en cours. Trois étapes, réponses gardées à
chaque changement, reprise où on s'était arrêté.

1. **Ton but.** Repris d'un objectif du projet (choix s'il y en a plusieurs). La mesure : une de celles que Naya
   sait relever pour ce projet, ou « Autre chose » (nom de l'unité, chiffre de départ). Combien, pour quand. Le
   rythme nécessaire (« il en faut environ 38 par semaine »), comparé au rythme actuel seulement s'il est connu.
2. **Ta façon d'y arriver.** Trois propositions, une conseillée, une seule choisie, ou « J'ai une autre
   idée ». Temps par semaine (3, 5, 8 h ou un autre nombre) face au temps libre réel.
3. **Ton plan.** Toutes les tâches par étape avec leur jour (deux premières semaines) ou leur semaine,
   « Retirer » sur chacune, le point d'arrêt, ce qui attend pendant ce temps. « Poser cette stratégie », puis
   « N tâches placées dans ton planning. Annuler ».

Les propositions se préparent dès « Continuer » ; aucun bouton « générer ». L'attente est dite, et
« J'ai une autre idée » reste utilisable pendant ce temps.

Sous le formulaire, repliées : « Les étapes déjà en place » (la liste actuelle, avec « C'est fait » sur
chacune), pour les objectifs qui en ont sans stratégie. Elles bloquent leurs tâches : il faut pouvoir les valider.

### Suivre
Même adresse. Titre, façon, date de pose, « Modifier », « Conclure » ; l'état en une phrase avec son geste ;
Mise en place et Résultat côte à côte ; les étapes, tâches cochables ; ce qui attend ; ce qui a changé
depuis le départ ; les stratégies passées, repliées.

- **Mise en place** : x sur y, « 20 étaient prévues à ce jour », courbe Fait / Prévu par semaine, avec sa table
  lisible au lecteur d'écran. Dessous, en petit : « Et 6 autres tâches faites pour ce but » (voir Calculs).
- **Résultat** : x sur cible, puis pour un but de clients les étapes d'avant (marques contactées 45 sur 75,
  réponses, rendez-vous), et le point d'arrêt.
- **Les étapes** : l'étape en cours porte « Passer à la suite ».
- **Ce qui attend** : les autres objectifs du projet. Ajouter une idée, renommer, terminer, ranger. C'est là que
  vit désormais la gestion des objectifs.

### Modifier, conclure, la suite
Conformes à la maquette. Modifier montre l'effet avant d'appliquer (« 11 décalées, 3 ajoutées, aucune
retirée ») et demande la raison (facultative). Conclure montre les deux chiffres, propose un verdict que
Jeanne change, une phrase à retenir, le sort des tâches restantes et celui des campagnes de prospection
reliées. Puis « Et maintenant ? » : continuer sur la même lancée, essayer autre chose (bouton principal après
un échec), faire une pause.

## Données

Une migration, additive.

**`strategies`** : `id`, `user_id`, `project_id` (cascade), `goal_id` et `plan_id` (null si supprimés),
`statut` (`brouillon` | `en_cours` | `conclue`), `but`, `mesure` (clé), `unite`, `depart`, `cible`,
`echeance`, `echeance_initiale`, `facon` jsonb `{titre, complement, source: methode|naya|toi, noeuds}`,
`heures_semaine`, `arret_date`, `arret_mesure`, `arret_seuil`, `arret_initial` (date),
`attente` jsonb (objectifs mis en attente), `reference` jsonb (photo du plan :
`{noeud, cle, titre, etape, jour, retiree?}[]`), `rattrapage` jsonb (`{le, jusquau, cles}`), `releves` jsonb
(`{jour, valeur}[]`, mesure « Autre chose »), `changements` jsonb (`{le, genre, avant, apres, raison}[]`),
`annulation` jsonb (dernier geste, état d'avant, expiration), `brouillon` jsonb, `posee_le`, `conclue_le`,
`verdict` (`reussie` | `partie` | `echouee` | `arretee`), `lecon`, `bilan` jsonb (chiffres figés),
`created_at`, `updated_at`.
Index uniques partiels sur `project_id` : une seule `en_cours`, un seul `brouillon`.

**`projects`** : `appels_offres` boolean (faux), `pause` jsonb (`{depuis, taches: id[], campagnes: id[]}`).
**`plans_objectif`** : `retirees` jsonb (clés d'étapes de méthode retirées ; un levier retiré passe par les
réglages existants).

## Calculs

Tous sont des fonctions pures, testées, dans `shared/strategie/` (ou `server/services/strategie/` quand ils
lisent la frise d'un plan). Aucun ne lit un texte d'IA.

### Photo du plan
À la pose : chaque tâche de méthode reçoit un jour, réparti régulièrement dans son étape ; chaque levier sans
outil dédié, ses répétitions jusqu'à la fin. Elle ne change que par un geste de Jeanne :
- **Retirer** marque la tâche ; elle sort de tous les comptes.
- **Valider la campagne** de prospection ajoute ses tâches (relire, lancer une vague), notées dans « Ce qui a
  changé ».
- **Modifier** ne réécrit que l'avenir : ce qui était prévu avant ce jour garde son jour. Le retard ne s'efface
  pas. Ce qui n'est ni fait ni créé et dont le jour est passé reçoit un nouveau jour.

Au placement, les tâches de méthode non critiques prennent leur jour de photo au lieu de tomber toutes le
premier jour. Une étape ouverte en avance avance ses jours d'autant : une bonne réponse sert tout de suite.

### Mise en place
- **Faites** : tâches de la photo cochées, une par clé ; pour un levier qui se répète, le nombre de fois
  cochées, sans dépasser le nombre prévu (ses dates bougent si une étape s'ouvre plus tôt). Une tâche découpée compte quand toutes ses parties le
  sont ; une tâche fusionnée, quand celle qui l'absorbe l'est.
- **Total** : les tâches de la photo non retirées. Ce que la reprise a abandonné y reste. Il ne monte jamais
  parce qu'une tâche a été cochée.
- **Prévues à ce jour** : celles dont le jour est passé. Les répétitions tombant en vacances sortent du compte ;
  les tâches de méthode glissent de la durée des vacances.
- **À côté du plan** : les tâches quotidiennes créées pour ce but, et celles nées d'une autre tâche (une relance
  après une proposition). Elles ne changent pas x sur y, et sont comptées sur leur ligne.
- Messages et posts partis par un outil : comptés dans Résultat, jamais ici.

### Résultat
| Mesure | Chiffre | Affiché |
|---|---|---|
| Clients signés | prospects signés du projet, rangés compris ; ceux sans projet vont au projet principal | aujourd'hui moins le départ, jamais sous zéro |
| Rendez-vous | agenda, prospects du projet, depuis la pose | total depuis la pose |
| Réponses de prospects | messages reçus, projet, depuis la pose | total depuis la pose |
| Abonnés d'un compte | relevé quotidien existant | valeur du jour |
| Autre chose | chiffre donné par Jeanne | dernière valeur et sa date |

« 45 sur 75 » : 45 messages réellement partis ; 75 = la cadence du plan (15 par semaine) fois les semaines
écoulées depuis l'ouverture de l'étape où elle commence.
Une source en panne s'affiche « Chiffre indisponible depuis le 20 janvier », jamais zéro. « Autre chose » se
demande à partir du vendredi : un champ sur la page, et l'état « Ton chiffre de la semaine » dans Projets.

### Point d'arrêt
Une date, une mesure, un seuil. La mesure est un signe qui vient avant le résultat : rendez-vous pour un but de
clients, sinon la mesure du but. Proposé à mi-chemin, jamais avant quatre semaines ; Jeanne change les trois.

### État, dans cet ordre
1. **En vacances.**
2. **Stratégie à poser**, ou « à finir » s'il y a un brouillon.
3. **À compléter** : ni mesure ni cible.
4. **But atteint** : cible atteinte.
5. **À conclure** : date passée, ou étapes toutes faites.
6. **Point d'arrêt atteint** : date passée, seuil non atteint.
7. **Ton chiffre de la semaine.**
8. **Rattrapage en cours** : tâches replacées dont le dernier jour n'est pas passé. S'affiche « Trop tôt pour
   savoir », n'a pas besoin d'elle.
9. **À surveiller** : au moins 2 tâches de retard et au plus 85 % du prévu à ce jour.
10. **N jours sans nouvelles** : depuis 10 jours hors vacances, ni tâche cochée, ni message parti, ni post publié.
11. **Trop tôt pour savoir** : moins de 14 jours depuis la pose.
12. **En bonne voie.**

Les états 2 à 7, 9 et 10 « ont besoin de toi ». Un résultat lent avant le point d'arrêt n'alerte pas : le
chiffre se montre, sans jugement.

### Verdict proposé
Cible atteinte : réussie. Moins de la moitié **du prévu à ce jour** fait : arrêtée avant la fin. Au moins un
tiers du chemin entre départ et cible : réussie en partie. Sinon : échouée. Mesure inconnue : aucun proposé.

### Temps
45 min par tâche du plan (durée actuelle). Pour les leviers à outil, une estimation écrite dans le code et
annoncée « environ » : 4 min par message, 45 min par post. Si le plan dépasse les heures choisies, les cadences
non critiques baissent, jamais sous une par période. Si ça ne suffit pas : « Ce plan demande environ 6 h ».
Temps libre : capacité d'une semaine (calcul existant) moins ce que les autres projets ont vraiment occupé, en
médiane des quatre semaines **passées** : les semaines à venir sont encore presque vides.

## Règles

**Façons.** Un appel IA prépare trois façons, avec les leçons des stratégies passées. La méthode documentée en
fournit une, la première quand le but est de signer des clients : « Écrire à des marques », avec toutes ses étapes
et ses leviers de prospection (messages, engagement, propositions, relances, suivi). Ses autres leviers restent
éteints. Le plan des autres façons est rédigé par `preparerPlan`, étapes comprises, à qui l'on passe la façon et
les heures. Les leviers personnels que l'IA ajoute aujourd'hui à un plan ne le sont plus ici.

**Poser.** L'objectif choisi reçoit but, cible et date (créé s'il n'existe pas). Les autres objectifs actifs du
projet, cochés dans « Ce qui attend », passent en `paused`. Les étapes encore ouvertes de l'objectif choisi
passent `skipped`, ce que l'étape 3 annonce (« Elle remplace les 3 étapes déjà là ») ; leurs tâches restent dans
le projet. Le brouillon passe `en_cours` par une mise à jour conditionnelle : un double clic ne pose qu'une fois.
Puis étapes, plan et placement par le code existant (`executerPlan`). Si le placement échoue, la stratégie reste
posée et l'écran dit que les tâches arriveront le lendemain matin.

**Prospection.** Une façon par messages a besoin d'une campagne. Une fois la stratégie posée, Naya prépare sa
proposition par le mécanisme existant (`proposer_couche`) ; elle attend sur la page, avec l'écran actuel. Rien
n'est créé ni envoyé sans la validation de Jeanne.

**Étapes.** Une étape se ferme quand Jeanne a coché toutes ses tâches, ou par « Passer à la suite ». Une réponse
positive d'un prospect fait avancer comme aujourd'hui, journalisée et annulable. Naya ne coche jamais une tâche.

**Annuler** (pose, modification, retrait, conclusion) : 24 h, tant qu'aucune tâche concernée n'est cochée. La pose
annulée redevient un brouillon ; ses tâches sont archivées, ses étapes passent `skipped`, les étapes et
objectifs d'avant reprennent leur état.

**Replacer.** Les tâches en retard : celles du plan encore ouvertes dont le jour prévu est passé, et celles que la
reprise a abandonnées. Naya les met dans les cinq prochains jours travaillés où il y a de la place, sans
toucher à ce qui a été placé à la main, et dit ce qui déborde. Si elles y sont déjà, pas de bouton : « Les 4
tâches en retard sont replacées d'ici jeudi. » S'annule comme une reprise.

**Décaler la suite.** Quand le retard vient surtout d'une étape qui n'a pas pu s'ouvrir, « Replacer » ne sert à
rien. Le geste devient « Décaler la suite » : Modifier, prérempli avec la date que Naya propose (celle que la
reprise suggère déjà, sinon la date de fin plus le retard de l'étape).

**Reprise de la nuit.** Une tâche découpée ou fusionnée garde aujourd'hui son objectif mais perd son plan et son
étape. Les parties portent « partie 2 sur 3 de telle clé » ; la clé n'est faite que si toutes le sont. Celle qui
absorbe reçoit les clés absorbées.

**Propositions automatiques.** Naya ne propose plus seule un plan à la fin d'une chaîne ni à la création d'un
objectif : l'écran dit « À conclure » ou « Stratégie à poser ». Une ancienne proposition de plan encore ouverte
est retirée à la mise en route et n'est plus validable : un seul chemin mène à une stratégie.

**Conclure.** Bilan figé, plan arrêté, étapes restantes `skipped`. Réussie ou en partie : objectif `completed`.
Échouée ou arrêtée : `paused`, hors de « Ce qui attend ». Tâches restantes archivées, ou détachées et gardées.
Campagnes de prospection reliées : « Les mettre en pause » (coché) ou « Les laisser continuer ». Sans ce choix,
de vrais messages partiraient après la fin. Les objectifs en attente sont rappelés, jamais relancés seuls.

**Pause d'un projet.** Aujourd'hui, Naya y crée encore des tâches et ses campagnes envoient toujours. En pause :
rien n'est généré ni placé (jour, fenêtre du plan, place d'un objectif) ; les tâches ouvertes créées par Naya sont
archivées et retenues, celles écrites par Jeanne restent ; ses campagnes de prospection actives s'arrêtent. Le
geste le dit avant : « 6 tâches rangées, 2 campagnes arrêtées. Tes 3 posts programmés partiront quand même. »
« Reprendre » restaure et replace les tâches ; les campagnes ne repartent que si Jeanne le coche.

**Objectif en attente.** Mettre un objectif en `paused` n'arrête pas son plan aujourd'hui : il reçoit encore des
tâches chaque matin. Le placement ne suit plus que les plans d'objectifs actifs de projets actifs.

**Contexte de l'IA.** `buildNayaContext` reçoit la stratégie en cours (but, façon, deux chiffres, point d'arrêt)
et les trois dernières leçons. Pas dans les textes adressés à des tiers.

**Claude et l'ancienne API.** Cible, date et statut d'un objectif porté par une stratégie en cours ne se
changent plus par là (refus expliqué) : sinon la page et l'objectif se contrediraient.

## Au premier jour

- **Plan de l'Agence JMD.** À la première ouverture, un plan validé devient une stratégie en cours, tel quel :
  mêmes tâches, mêmes dates, mêmes leviers. Seulement si le projet n'a jamais eu de stratégie : après une
  conclusion, rien ne se pose tout seul. Sa photo se calcule depuis le plan enregistré. Il manquera la mesure
  et le point d'arrêt : état « À compléter », avec une question directe (« Naya voit N clients signés. Combien
  depuis le 14 décembre ? »), aucune valeur supposée. Si un projet a plusieurs plans validés, le plus récent est
  repris, les autres continuent et la page propose de les mettre en attente.
- **Les autres objectifs** : « Stratégie à poser », but prérempli. Leurs tâches quotidiennes continuent.
- **Anciennes adresses** : `/strategy`, `/fondations`, `/mesure` ouvrent l'onglet du projet affiché, sinon
  Projets ; `/appels-offres` (et `?ao=12`) l'onglet du projet concerné, sinon Projets. `?onglet=ensemble` ouvre
  Stratégie. `/veille` reste la page Veille du menu.
- **Ancienne page Stratégie** : « Ce que Naya retient de toi » et les règles « si… alors » vont dans Réglages,
  sans changement. Le rapport hebdomadaire n'est plus affiché ; ses données restent.

## Erreurs

- Propositions ou plan indisponibles : les réponses restent, « Réessayer », et sa propre façon toujours possible.
- Date trop courte pour le plan : « Il faut au moins jusqu'au 14 mars », avec « Prendre cette date » ou garder.
- Deux onglets ouverts : le second reçoit l'état à jour et le dit, sans écraser.
- Un chiffre indisponible ne bloque ni la page ni les autres projets.
- Une campagne qui refuse de s'arrêter : la conclusion ou la pause le dit et laisse réessayer, jamais en silence.

## Essais

- Fonctions pures : chaque état à ses bornes, photo, découpage, fusion, retrait, vacances, verdict, temps.
- Service, dépendances factices : pose double, placement en échec, annulation, reprise d'un plan, pause, étape en
  retard, étape en avance, conclusion avec campagnes.
- Base locale PGlite, IA factice : le parcours entier sur le compte d'essai à quatre projets. Aucun envoi réel.
- Écrans réels à 1440 et 390 px, en français et en anglais : contraste, tailles, clavier, liste du guide UX.
- Avant la mise en ligne : migration essayée sur une branche Neon, comptages avant et après.

## Décisions prises par moi, à vérifier en lisant

1. **Conclure ou mettre en pause arrête la prospection reliée**, par défaut et en le disant. Reprendre ne la
   relance pas seule.
2. « Mettre en pause » range les tâches créées par Naya, pas celles de Jeanne.
3. Avant la pose, les tâches ont un jour mais pas d'heure (la maquette montrait des heures) : l'heure dépend de la
   place réelle au moment de poser.
4. Comme Naya reprend chaque nuit ce qui n'est pas fait, « Replacer » sera souvent remplacé par une phrase.
5. Les tâches quotidiennes hors plan continuent, comptées sur leur propre ligne.
6. Messages et posts ne comptent pas dans « x tâches sur y ».
7. Seuils : 14 jours pour « trop tôt », 2 tâches et 85 % pour « à surveiller », 10 jours sans nouvelles, un tiers
   du chemin pour « en partie ». 4 min par message et 45 min par post sont mes estimations.
8. « Comment ça se passe » va dans Mesure, les livrables sous les étapes.

## Relecture

Relu le 27 décembre par un regard neuf, code à l'appui. Corrigé depuis : la mesure du point d'arrêt, les
campagnes qui auraient continué d'envoyer, les étapes ouvertes de l'objectif choisi, le retard d'une étape
bloquée, le verdict comparé au prévu à ce jour, le temps libre surestimé, le total qui montait en cochant, les
objectifs en attente qui recevaient des tâches.
