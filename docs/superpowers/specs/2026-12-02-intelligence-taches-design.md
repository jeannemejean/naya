# Intelligence des tâches : design

Date : 2 déc. 2026. Demandé par Jeanne. Repo : naya-cadence.

## Intention

Aujourd'hui, Naya génère des tâches à partir d'un objectif (goal-tasks.ts), mais :
- sans savoir **comment des gens ont réellement atteint ce type d'objectif** ;
- sans **ordre** : quelles tâches doivent exister avant d'autres, lesquelles en déclenchent d'autres ;
- sans **importance** : rien ne distingue une tâche critique d'une tâche secondaire ;
- et elle les place sans tenir compte du **moment de la journée** ni de l'équilibre entre les leviers.

Le cas qui a tout déclenché : le tournage des réels de Jeanne n'a pas été fait. Or il bloquait tout le contenu de la semaine. Naya a pourtant placé le montage des réels comme si de rien n'était.

Ce que veut Jeanne : de l'objectif, Naya déduit les tâches nécessaires, en s'appuyant sur une base de méthodes tirées de gens qui ont réussi. Elle comprend que A déclenche B, repère les tâches critiques et les protège, et place le tout de la façon la plus intelligente dans le calendrier.

**Portée.** Dès le départ, tous les objectifs, de tous les projets de Jeanne et de tous les futurs utilisateurs. Rien n'est codé en dur pour l'agence : tout est dérivé du contexte de chaque utilisateur (règle existante : Naya 100 % sur-mesure).

## Les 5 chantiers, dans cet ordre (validé)

1. Bibliothèque de méthodes.
2. Plan à rebours depuis l'objectif, avec les tâches critiques.
3. Leviers qui se déclenchent entre eux.
4. Placement intelligent.
5. Apprentissage.

---

## 1. Bibliothèque de méthodes

Une base de connaissances de **méthodes** : comment des gens ont atteint un type d'objectif. Elle est classée par **familles d'objectifs** (par ex. « premier client », « lancer une newsletter », « 1 000 abonnés », « lancer un produit »).

### La fiche type (validée)
Chaque méthode suit les mêmes rubriques :
1. **Objectif et famille.**
2. **Point de départ** : réseau, preuves déjà réalisées, temps par semaine, budget. C'est ce qui permet d'écarter les leviers qui ne vont pas à une personne (par ex. « réseau existant » pour Jeanne, qui n'en a pas).
3. **Leviers**, chacun avec une cadence chiffrée.
4. **Étapes dans l'ordre**, avec leur durée habituelle.
5. **Dépendances** : ce qui doit exister avant quoi, et ce qui déclenche quoi.
6. **Tâches critiques.**
7. **Ce qui a débloqué la situation** / **ce qui a échoué.**
8. **Délai observé** jusqu'au résultat.
9. **Sources.**

### Alimentation
- **Au départ** : collecte de récits sourcés (interviews, podcasts, articles), puis tri par l'utilisatrice ou par l'équipe, puis synthèse en une méthode. Fait pour la première méthode (voir annexe). Une méthode cite toujours ses sources, et toute valeur non sourcée y est marquée comme telle.
- **Plus tard** : les parcours réels des utilisateurs de Naya qui atteignent un objectif viennent l'enrichir, anonymisés (voir chantier 5).

### Méthodes emboîtées
Une étape peut être elle-même un objectif qui a sa propre méthode. Exemple : « lancer le Substack » est un levier de « premier client », et aussi un objectif avec sa méthode (angle et nom, 2 ou 3 articles d'avance avant l'annonce, puis un rythme régulier).

### Première méthode validée
« Premier client pour une agence créative (mode) ». Elle est détaillée en annexe.

---

## 2. Plan à rebours

### Construction
1. L'utilisatrice fixe l'objectif et son échéance. On s'appuie sur `project_goals`, qui a déjà `dueDate`.
2. Naya choisit la méthode de la bibliothèque qui correspond.
3. Elle l'adapte au point de départ de l'utilisatrice : elle écarte des leviers, en ajoute (pour Jeanne, les réels et le Substack sont sa prise de parole) et ajuste les cadences.
4. Elle construit le plan **à rebours**, de l'échéance jusqu'à aujourd'hui, en phases. Chaque phase contient ses étapes, ses leviers avec leur cadence, et ses dépendances.
5. Elle repère les **tâches critiques**. Définition validée : beaucoup d'autres tâches en dépendent, **et** elles n'ont pas de marge. Naya les trouve en suivant la chaîne des dépendances.
6. Une étape qui est un sous-objectif reçoit son propre petit plan, emboîté dans le grand.

### Affichage (choix A, validé sur maquettes)
- **Vue principale : une frise à rebours.** Les phases s'enchaînent d'aujourd'hui à l'objectif, et les tâches critiques sont en rouge.
- *Choix de Claude, non contredit par Jeanne :* cliquer sur une phase ou une étape l'ouvre et montre les leviers avec leurs cadences, réglables (allumer, éteindre, changer le rythme). Jeanne a aussi regardé le « tableau des leviers » sur les maquettes : il vit donc à l'intérieur de la frise, au lieu d'être une vue concurrente.
- **Validation :** « Valider le plan » d'un coup, ou « Modifier une étape ». Naya ne place les tâches dans le calendrier **qu'après** cette validation.

### Quand la réalité s'écarte du plan (validé : « qu'elle rattrape seule et me prévienne »)
Même règle que la reprise des tâches non faites : jamais de report à l'aveugle, Naya agit seule, tout est annulable.
- **Tâche critique ratée** : elle revient en tête du jour ouvré suivant, et tout ce qui en dépend se décale derrière elle. C'est le mécanisme déjà en place pour les créneaux `indispensable` et `apresRitualId`, généralisé aux tâches.
- **Retard de cadence** (par ex. 8 contacts au lieu de 15) : il est réparti sur les 2 ou 3 semaines suivantes. Jamais tout d'un coup, et jamais après la fin de journée.
- **Avance** (un prospect répond plus tôt) : la frise avance, et la phase suivante commence plus tôt.
- **Information** : une ligne pour dire ce qui a été rattrapé, avec un bouton Annuler.
- *Choix de Claude :* si le retard ne rentre plus sans surcharger les semaines, Naya propose (sans l'imposer) de repousser l'échéance.

---

## 3. Leviers qui se déclenchent

Les déclencheurs font partie de la méthode, à la rubrique « dépendances ». Exemples validés pour Jeanne :
- **un envoi** (prospection ou proposition) **déclenche ses relances**. *Délais proposés par Claude, non sourcés :* J+5 puis J+12 ;
- **l'engagement** (2 ou 3 likes ou commentaires sur les posts de la marque) **précède** la proposition ciblée de quelques jours ;
- **le tournage des réels précède** le montage et tout le contenu de la semaine, d'où son statut critique ;
- **un réel qui marche** nourrit un article Substack plus approfondi, et le Substack nourrit les réels suivants ;
- **une réponse positive** fait passer le contact en suivi des contacts chauds.

Deux natures de liens, à garder distinctes :
- **« doit exister avant »** : un ordre, qui repose sur `task_dependencies`. Le contrôle des cycles existe déjà dans `dependances.ts`, et le tri topologique dans `dependency-sort.ts` ;
- **« déclenche »** : l'achèvement d'une tâche crée une tâche future, avec un délai.

---

## 4. Placement intelligent

- **Profil de journée par utilisateur**, qui associe des types de travail à des moments. Pour Jeanne : prospection le matin, création l'après-midi, rien après sa fin de journée. Il est demandé une fois au départ. Points d'appui existants : `userOperatingProfiles.energyRhythm`, `tasks.taskEnergyType`.
- **Il s'apprend ensuite** à partir des heures réelles où les tâches sont cochées, et de celles qui glissent toujours. Quand l'écart se répète (par ex. le montage placé à 9 h est toujours fait à 15 h), Naya propose de corriger le profil.
- **Le critique d'abord** : les tâches critiques sont placées en premier, sur leur meilleur moment, et jamais poussées pour faire de la place.
- **Regroupement** : les tâches de même nature forment un bloc, par exemple les 15 contacts en un seul bloc le matin. Points d'appui existants, aujourd'hui ignorés par le placement : `workflowGroup`, `setupCost`.
- **Équilibre des leviers** : aucun levier actif ne disparaît plusieurs jours de suite.
- Les règles déjà en place s'appliquent toujours : pas de tâche après la fin de journée, pas de chevauchement, les créneaux réguliers d'abord.

---

## 5. Apprentissage

Trois niveaux (validés) :
1. **La façon de travailler de l'utilisateur** : durées réelles (la calibration des durées existe déjà) et heures réelles (alimentent le profil de journée).
2. **Ce qui marche pour l'utilisateur** : réponses des prospects par accroche (`ce-qui-marche.ts` existe), chiffres des réels et des posts via Metricool (`releve.ts`), abonnés Substack. Ils ajustent les cadences et les sujets proposés, toujours comme une tendance, avec des seuils minimaux de données comme dans `ce-qui-marche`.
3. **Ce qui marche pour tous** : quand un utilisateur atteint un objectif, son parcours réel (leviers, cadences tenues, délais) enrichit la méthode correspondante, de façon anonymisée.

---

## Objectifs (succès)
- À partir d'un objectif et d'une échéance, l'utilisatrice voit une frise crédible, sourcée, adaptée à son point de départ, et la valide en quelques minutes.
- Une tâche critique ratée ne passe plus jamais inaperçue : elle revient, et ce qui en dépend attend derrière elle.
- Les journées respectent le profil de chacun : par exemple, le matin de Jeanne sert à prospecter.
- Les cadences et les sujets évoluent avec ses vrais résultats.

## Hors périmètre
- Le réseau existant comme levier pour Jeanne (elle n'en a pas). Il reste dans la bibliothèque pour les autres.
- Agir à la place de l'utilisatrice (envoyer, relancer) : Naya place et rappelle, elle n'envoie pas.

## Anti-objectifs (raté même si ça marche)
- Une méthode unique plaquée sur tout le monde, avec des seuils codés en dur.
- Des chiffres ou des étapes inventés présentés comme sourcés.
- Un plan placé dans le calendrier sans validation.
- Un rattrapage qui surcharge une journée ou dépasse la fin de journée.
- Des tâches qui bougent sans trace ni moyen d'annuler.
- Le montage placé alors que le tournage n'a pas eu lieu.

## Contraintes
- Textes via i18n (`t()`), garde anti-texte en dur (`client/src/locales/jsx-guard.test.ts`).
- Migrations Drizzle numérotées, répétées sur une branche Neon, appliquées en prod avant le push du code.
- Push sur main = déploiement : seulement avec le « oui » de Jeanne, et jamais pendant un travail de fond.
- Jamais de test qui agit vers l'extérieur via la file de prod.
- Activation d'abord pour Jeanne, via une liste d'utilisateurs (comme FIL_CONDUCTEUR_USERS), puis ouverte à tous.

## Laissé au builder
- Le stockage de la bibliothèque (tables dédiées ou fichiers versionnés) et son format.
- La façon de choisir une méthode pour un objectif et la mise en correspondance des familles.
- Le calcul exact de « critique » (nombre de dépendants, marge).
- La forme de la notification de rattrapage.
- Le découpage en lots livrables. *Suggestion de Claude :* (a) bibliothèque et première méthode ; (b) plan à rebours et frise ; (c) déclencheurs et rattrapage ; (d) placement ; (e) apprentissage.

---

## Annexe : méthode « Premier client, agence créative (mode) » (validée)

**Point de départ de Jeanne :**
- pas de réseau ;
- pas invitée aux événements ;
- des projets spec ;
- prise de parole : des réels (dont un qui marche bien) et un Substack à lancer.

**Fondations (critiques : tout en dépend, semaines 1 et 2) :**
- une liste de 30 marques cibles ;
- une offre d'entrée à faible risque (essai, mission courte, paiement après livraison) [11, 12, 18, 21] ;
- une vitrine de 2 ou 3 preuves, projets spec compris [20, 22].

**Leviers en continu :**

| Levier | Cadence | Dépend de | Déclenche |
|---|---|---|---|
| Prospection à froid | 15 à 20 contacts par semaine [21] | liste, offre | relances, contacts chauds |
| Engagement autour d'une marque | 2 ou 3 likes ou commentaires, quelques jours avant | liste | proposition ciblée |
| Proposition ciblée | 1 ou 2 par semaine [15] | vitrine, engagement | relances |
| Relances | J+5 puis J+12 *(non sourcé)* | un envoi | contact chaud, ou abandon |
| Contenu de l'agence | 3 à 5 posts par semaine [10] | **tournage des réels (critique)** | visibilité |
| Réels | 1 par semaine | tournage | sujets, Substack |
| Substack (sous-objectif) | 1 article toutes les 2 semaines *(non sourcé)* | lancement | crédibilité, preuve à joindre |
| Contenu pour les créatifs, qui peuvent apporter des affaires | 1 par semaine, plus des échanges | aucune | recommandations [16, 17] |
| Presse et magazines | 1 ou 2 pitchs par mois | vitrine | crédibilité |
| AO et plateformes | une veille par semaine [7] | vitrine | réponses aux AO |
| Événements ouverts (ateliers, salons pros) | 1 par mois [19] | aucune | contacts |
| Suivi des contacts chauds | une fois par semaine | une réponse positive | le premier client |

**Délais observés :**
- avec le contenu seul, environ 6 mois avant les premiers contacts [6] ;
- avec une prospection chiffrée, quelques semaines [3, 13, 21] ;
- d'où le choix de les mener ensemble.

**Sources retenues** (n° 23, 26 et 28 écartés par Jeanne) :
1 Dynamo Neocom (lejournaldesentreprises.com) · 2 Loup Agency (Ausha, Business de Meufs #41) · 3 Collectif Domino (Ausha, La Méthode Rendez-vous) · 4 My Marketing Xperience (Ausha, CEO Recto Verso) · 5 Germinal et 6 1min30 (siecledigital.fr, 28 mai 2020) · 7 Roxane Fayol (Ausha, Shaperoom) · 8 Esekai (welcometothejungle.com) · 9 Divertère (Ausha, Hémicycle #52) · 10 Solancia (Ausha, Business de Meufs #61) · 11 Good Chance Creative, 12 Ignore No More, 13 Vital Traffic Labs, 14 Simply Media, 16 Crafted Studios, 17 Up And Social (starterstory.com) · 15 Burnt Toast Design (sage.com) · 18 Vesess (vesess.com) · 19 Rhoam (enterprisenation.com) · 20 Hey Reilly × Fendi (maworldgroup.com) · 21 Olivia Bossert × Joules (adorama.com) · 22 Ignasi Monreal × Gucci (thenationalnews.com) · 24 The Digital Fairy (screenshot-media.com) · 25 Métier Creative × Ouai (intothegloss.com) · 27 School House (beautymatter.com).

---

## Décisions prises par Claude (après relecture par un builder)

Les décisions produit sont déléguées à Claude. Chacune est à vérifier par Jeanne.

1. **Fil conducteur.**
   - La frise est une vue sur `project_milestones` (fil conducteur, spec du 2026-11-10) : chaque phase est un jalon, et une étape critique est marquée sur le jalon et sur ses tâches.
   - On ne crée pas de concept parallèle. « Valider le plan » remplace la proposition d'étapes actuelle du fil, qui reste la seule validation pour un objectif.

2. **Leviers et modules existants.**
   - Un levier qui a déjà sa machinerie est **piloté** par le plan : on règle sa cadence et on l'allume ou l'éteint. Il ne génère pas de tâches en double. Les modules concernés :
     - séquences et prospection LinkedIn (cadence, relances) ;
     - campagnes et rythme de publication (`plafondDeLaMarque`, présence) ;
     - créneaux réguliers (tournage `indispensable`, montage `apresRitualId`) ;
     - module AO.
   - Seuls les leviers sans machinerie créent des tâches : engagement, propositions ciblées, presse, Substack, événements, contenu pour les créatifs.
   - « Naya n'envoie pas » vaut pour ce que crée cette fonctionnalité. Les envois que la prospection fait déjà avec la validation de l'utilisatrice ne changent pas.

3. **Objectif sans méthode dans la bibliothèque.**
   - Naya assemble une **méthode provisoire** à partir de la famille la plus proche et de connaissances générales. Toutes les valeurs y sont marquées « non sourcé », et la frise l'affiche clairement.
   - Elle propose en parallèle de lancer une collecte de récits que l'utilisatrice ou l'équipe trie.
   - On ne revient pas à `goal-tasks.ts` en silence.

4. **Données existantes à l'activation.**
   - Rien n'est re-planifié automatiquement. Le plan se crée objectif par objectif, à la demande ou sur proposition de Naya.
   - Les tâches ouvertes qui correspondent à une étape y sont rattachées, les autres restent telles quelles.
   - Les créneaux réguliers existants sont rattachés au levier correspondant, sans être recréés.
   - Tout est annulable.

5. **Qui place.**
   - On **étend le chef d'orchestre** (`server/services/orchestre`) : la criticité devient un rang ou une contrainte de plus. On n'ajoute pas un placeur supplémentaire.
   - La reprise ne peut ni archiver ni fusionner une tâche critique. Elle peut seulement la remettre au jour suivant, ou la reformuler en gardant son statut critique.

6. **Déclencheurs d'événements.** Ils font partie du chantier 3. Les signaux retenus :
   - une réponse classée positive (`ce-qui-marche`), qui fait passer le contact en suivi des contacts chauds et avance la frise ;
   - un réel qui fait au moins 2 fois la médiane de vues des réels de l'utilisatrice sur 90 jours, d'après le relevé Metricool, qui propose un article Substack ou un réel dérivé ;
   - sans relevé disponible, pas de déclencheur, et on n'invente rien.

7. **Bibliothèque.**
   - Elle est **partagée par tous**. L'adaptation à chaque utilisateur est stockée avec son plan, pas comme une copie de la méthode.
   - Lot (a) : les méthodes sont des fichiers versionnés dans le repo, montées avec Jeanne en conversation (collecte, tri, synthèse, comme pour la première). Un écran d'administration viendra plus tard.

8. **Apprentissage collectif.** Un parcours anonymisé produit une **proposition** de mise à jour de la méthode, avec sa provenance (« observé », par opposition à « sourcé »). Un humain la valide. La méthode n'est jamais modifiée directement.

9. **Échéance.** Si `dueDate` est vide, Naya propose une échéance tirée du délai observé dans la méthode, et l'utilisatrice la confirme.

10. **Fenêtre de placement.** À la validation, seules les 2 prochaines semaines sont placées dans le calendrier. Le reste vit sur la frise et se place au fil de l'eau.
