# Chantier 2 — Nouveau look et accueil « ta journée seule »

Date : 6 décembre 2026. Brainstorm avec Jeanne à partir du board de @sarguchi (vidéo TikTok,
Claude + Notion) ; maquettes validées dans le compagnon visuel (`accueil-v2.html`, `accueil-v3.html`,
`.superpowers/brainstorm/10759-1796547986/content/`). Deuxième des quatre chantiers
(1. Naya t'écoute — en ligne · 2. ce chantier · 3. atelier contenu · 4. community management).

## Pourquoi

Jeanne : « il y a trop d'informations qui ne servent à rien et pas assez de choses vraiment utiles
[…] le display ne fait pas très moderne ». Le board de la vidéo montre peu de choses, chacune avec
une raison et une action.

## Ce que Jeanne a décidé

- Le matin, elle veut trois choses : **les tâches à faire aujourd'hui, la prospection en cours, les
  posts qui sortent aujourd'hui ou qui demandent de l'attention.**
- **Une seule liste : sa journée, heure par heure.** Tout ce qu'elle doit faire y est une tâche avec
  un créneau. Aucun encadré à part (« pourquoi ils sont écrits en haut alors qu'ils ne sont pas dans
  mon calendrier ? »).
- **Les urgences sont des tâches placées en tête de journée**, en rose, avec « Urgent » (un prospect
  qui a répondu, un post qui sort aujourd'hui sans être validé).
- **Chaque ligne a sa raison** (petite ligne grise) **et son bouton d'action** (Répondre, Valider,
  Relancer).
- **Ce que Naya publie seule** reste visible, grisé, « pour info » (maquette v2, « parfait »).
- **Trois cartes de chiffres en haut, choisies par elle** dans un catalogue (réseaux de sa plateforme
  favorite, son fonctionnement, prospection et agence). Chaque carte montre une évolution, **sans
  commentaire** (les « ce qui marche » vont dans l'atelier, chantier 3).
- **Les questions de Naya** (valider des étapes proposées, alléger la journée, « quand travailles-tu
  le mieux ? », bascule des campagnes, règles proposées…) **sont de petites tâches dans sa journée.**
- **Style de la vidéo** : fond crème, navigation vert foncé, cartes rose / sauge / sable, titres à
  empattements.

## Objectifs

1. **Accueil = trois zones, dans cet ordre** : le bonjour et une phrase de résumé (« Mardi 8 décembre :
   6 tâches, 3 h 25. Deux choses urgentes sont placées en premier. ») ; les trois cartes de chiffres ;
   la journée. La capture rapide reste accessible. Rien d'autre.
2. **La journée** (liste unique) contient, triés par heure : les tâches du jour (y compris les « tâches
   clés » du fil, marquées mais sans doublon), les rendez-vous de l'agenda, les lignes de questions de
   Naya, et les publications automatiques du jour en grisé. Les tâches restées non faites des jours
   d'avant gardent leur ligne calme actuelle en bas.
3. **Urgent** : une tâche porte une marque « urgente » et est placée au premier créneau libre de la
   journée dans deux cas : une réponse de prospect reçue (tâches « Répondre à … » existantes,
   `reponses/ingestion.ts`) ; un post prévu aujourd'hui (ou avant midi demain) qui n'est pas validé —
   une tâche « Valider le post « … » » de 5 min est créée le matin (aujourd'hui seulement un rappel,
   `atelier/quotidien.ts` `rappelVeille`). Une panne d'une tâche de fond qui demande un geste
   (publication échouée…) devient aussi une tâche urgente.
4. **Questions de Naya = lignes de la journée** : chaque proposition en attente qui s'adresse à elle
   (outils du fil : étapes, plan, rattachement, journée allégée, bascule ; règles de contenu ; la
   question « quand travailles-tu le mieux ? ») apparaît comme une ligne « Répondre à Naya : … »,
   2 min, en tête des tâches non urgentes ; un clic ouvre la carte existante dans le panneau latéral.
   La ligne disparaît quand la proposition est traitée ou expire.
5. **Raison + action sur chaque ligne** : une ligne grise courte (projet ou campagne, pourquoi, durée)
   et, quand un geste direct existe, un bouton : Répondre (ouvre la conversation du prospect), Valider
   (ouvre le post dans l'atelier), Relancer, Répondre à Naya (ouvre la carte).
6. **Trois cartes de chiffres choisies** : par défaut « Abonnés ou interactions de la plateforme
   favorite », « Tâches faites cette semaine », « Prospects intéressés ce mois ». Un clic sur une carte
   ouvre le catalogue ; le choix est gardé par utilisatrice. Une plateforme favorite se choisit dans ce
   même panneau. Catalogue, chacun **seulement si Naya a la donnée** (sinon absent du catalogue) :
   - Réseaux (plateforme favorite, via la connexion Metricool existante,
     `services/metricool/releve.ts`) : posts publiés / prévus, interactions moyennes par post, portée
     moyenne, meilleur post de la période ; abonnés gagnés si l'API **documentée** de Metricool le
     fournit.
   - Fonctionnement : tâches faites cette semaine / prévues (et la semaine d'avant), tâches reprises
     par Naya cette semaine, budget contenu utilisé (sources de la semaine / plafond, chantier
     campagnes).
   - Prospection et agence : prospects intéressés ce mois, taux de réponse sur 30 jours, relances en
     attente, rendez-vous obtenus.
   Chaque carte : le chiffre, son libellé, une évolution (« +38 en 7 jours », « mieux que la semaine
   dernière »). Aucun texte d'analyse.
7. **Ce qui quitte l'accueil** (rien n'est supprimé du produit) :
   - la photo de saison (HeroSaison) et la pilule « prochaine étape » ;
   - les cartes « tâches clés » (fondues dans la journée) ;
   - les signaux du matin sans geste (chantiers à l'arrêt, objectifs oubliés, ligne d'indicateurs)
     → une page **Bilan** ;
   - les signaux avec geste (liste à trancher du vendredi, « ce qui attend une suite ») → lignes de
     tâches ;
   - « tâches sans objectif » → retiré de l'accueil ;
   - « Ce que j'ai repris » → une seule ligne discrète « Naya a repris N tâches · voir » (dépliable,
     annulation intacte) ;
   - la colonne « En un coup d'œil » (Capsules) → remplacée par les cartes de chiffres.
8. **Nouveau look** (jetons globaux, toutes les pages en héritent) : fond crème ; navigation de bureau
   en barre latérale pleine hauteur **vert foncé avec icônes et libellés** (la barre du bas mobile reste,
   aux nouvelles couleurs) ; trois teintes de cartes rose `#F6D5DD`, sauge `#DFE6C9`, sable `#ECE3CF`
   et un vert foncé `#24382C` ; titres de page et chiffres des cartes à empattements (la police serif
   déjà chargée, Lora), texte courant inchangé. Les autres pages ne sont pas redessinées ici (chantier 3
   pour l'atelier).

## Non-objectifs

- Pas de refonte des autres pages (atelier : chantier 3).
- Pas de nouvelle source de données réseau hors Metricool documenté ; pas d'API privée.
- Pas de dark mode.
- Pas d'analyse ni de conseil sur l'accueil.

## Anti-objectifs (échec même si ça marche)

- Un élément visible deux fois (une tâche en carte et en ligne, une question en carte et en ligne).
- Une urgence qui n'est pas dans la journée, ou une ligne de journée sans raison.
- Une carte de chiffres qui affiche un chiffre inventé, vide ou « 0 » faute de données.
- Une régression de contraste (cf. le piège `.text-white` de `index.css`), un débordement à 390 px.
- Un geste du matin perdu : tout ce qu'on pouvait faire depuis l'accueil (cocher, ouvrir, répondre
  à une proposition, annuler une reprise, capturer) reste faisable.

## Contraintes

- Stack et conventions du repo ; i18n fr/en ; tests vitest ; vérification en captures 390 / 1024 /
  1440 avant livraison (serveur de maquette sans base ni worker).
- Derrière un drapeau `ACCUEIL_V2_USERS` (sur le fil actif), pour Jeanne d'abord ; hors drapeau,
  l'accueil actuel reste intact.
- Les tâches créées (valider un post, panne) passent par le chemin d'écriture des tâches existant
  (`taches/ecrire-tache`) et ne se dupliquent pas d'un passage à l'autre.
- Rien ne part vers l'extérieur ; Metricool est lu, jamais écrit.

## Décisions prises par moi (à vérifier par Jeanne)

- Les questions de Naya sont des **lignes calculées** à partir des propositions en attente, pas des
  tâches en base : elles ne peuvent pas survivre à leur proposition ni la dupliquer.
- Les lignes de questions sont rangées après les urgences et avant les tâches à heure.
- « Urgent » se limite aux trois cas de l'objectif 3 ; une tâche ne devient pas urgente parce qu'elle
  est en retard (Naya la reprend, comme aujourd'hui).
- Le choix des cartes et la plateforme favorite sont des préférences d'utilisatrice
  (`user_preferences`), pas par projet.
- La police : Lora (déjà chargée) pour les titres et les chiffres ; pas de nouvelle police.
- La page Bilan reprend les blocs retirés tels quels ; sa refonte n'est pas dans ce chantier.

## Précisions tranchées après relecture

1. **Le look est derrière le même drapeau.** Les nouveaux jetons sont portés par une classe
   (`theme-v2`) posée sur la racine quand le drapeau est actif ; la barre latérale a sa variante v2
   sous ce drapeau. Hors drapeau, rien ne change (look, barre, accueil). La généralisation à tous
   viendra après l'essai de Jeanne.
2. **« Urgent » est en base** : une colonne booléenne sur les tâches. À la création d'une tâche
   urgente (réponse de prospect, post à valider, publication échouée), le serveur la place au
   premier créneau libre de la journée avec le re-tassage existant. L'écran trie aussi les urgentes
   en tête. Ces comportements serveur sont, eux aussi, réservés aux utilisatrices sous drapeau. Pour
   elles, la tâche « Valider le post » du matin **remplace** le rappel du soir (`rappelVeille`) :
   pas de doublon.
3. **Plateforme favorite = une marque Metricool reliée + un réseau**, choisis dans le panneau des
   cartes parmi les marques Metricool reliées à un projet (`connexions_metricool.marques`). Par
   défaut : la première marque reliée et son premier réseau mesuré. Sans connexion Metricool, les
   cartes « Réseaux » ne sont pas proposées.
4. **Pannes qui deviennent une tâche urgente : seulement une publication échouée**
   (`postStatus = failed`), une tâche par post, « Republier ou corriger « … » », 5 min, qui ouvre
   le post. Les autres pannes restent où elles sont aujourd'hui (Réglages, Bilan).
5. **Signaux avec geste = lignes calculées**, comme les questions de Naya (jamais en base) :
   « Trancher la liste du vendredi » (5 min, le vendredi) et « Décider de ce qui attend une suite
   (N) » (5 min, le lundi). Elles comptent dans la phrase de résumé (nombre de tâches et durée),
   comme les lignes de questions (2 min chacune).
6. **« Relancer » est un lien, jamais un envoi** : il ouvre la fiche du prospect dans la
   prospection, sur les tâches de prospection (séquence, relance). Rien ne part depuis l'accueil.
7. **Bilan** : une entrée de la barre latérale, juste après l'accueil.

## Laissé au constructeur

- Le découpage des composants, la façon de calculer chaque chiffre à partir des données existantes
  et la mise en cache.
- Le placement exact d'une tâche urgente dans un créneau déjà occupé (réutiliser le re-tassage).
- Le détail des jetons Tailwind/CSS, tant que les teintes ci-dessus et le contraste sont respectés.
