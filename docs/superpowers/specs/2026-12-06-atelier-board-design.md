# Atelier v2 : le board de production, ce qui marche, tes envies (design)

Chantier 3 de la refonte (après 1. Naya t'écoute, 2. Nouveau look + accueil, tous deux en ligne le
6 déc. 2026). Maquette validée par Jeanne (« parfait ») :
`.superpowers/brainstorm/10759-1796547986/content/atelier-v1.html`. Jeanne a délégué tous les choix
de ce document (« tranche tout seul ») : sauf mention « (Jeanne) », chaque choix est celui de Claude.

## Intention

Inspiration : le board d'une créatrice vue en vidéo (Jeanne : « beaucoup plus de choses
intelligentes », « plus souple et efficace et user friendly », « plus moderne », « trop
d'informations qui servent à rien »). L'atelier actuel est une liste des posts de la semaine et un
éditeur : il ne montre ni où en est la production (tourné ? monté ?), ni ce qui marche, ni ce que
Jeanne aimerait essayer.

L'atelier v2 répond à trois questions, sur un seul écran :
1. **Où en est ma production cette semaine ?** Un board par étape.
2. **Qu'est-ce qui marche, et pourquoi ces chiffres ?** Des constats chiffrés, honnêtes, peu nombreux
   (Jeanne : les explications des chiffres de l'accueil vont dans l'atelier).
3. **Qu'est-ce que je voudrais essayer ?** Les envies, qui prennent une place dans le budget au lieu
   d'en ajouter (spec campagnes 2026-12-04, objectif 5 : ce chantier en livre le lot 3).

Et il garde ce qui marche déjà : Naya rédige à l'ouverture, on corrige, on ajoute les visuels, on
valide ; « Ce que Naya a retenu » (chantier 1) reste dans la colonne de droite.

## Ce qui existe (à reprendre, pas à refaire)

- `client/src/pages/atelier/` : `AtelierPage` (semaine dans l'URL, rédaction auto par 3, raccourcis
  j/k, « Tout valider »), `ListePosts`, `EditeurPost` (texte, médias, options, valider, note,
  remplacer, supprimer), `api.ts` (`DonneesAtelier`, `PostAtelier` avec `etat` et `manques`).
- `shared/atelier.ts` : `EtatPost` = `a_rediger | brouillon | valide | publie`.
- Tâches de production par post vidéo, titrées « Tourner — … » et « Monter — … »
  (`server/services/campagne/production.ts`, `HORS_ATELIER`) : ce sont les seules étapes qui
  restent hors de l'atelier.
- `content.sourceId` (source → déclinaisons), `content.postFormat`, `content.pillar`,
  `projects.budgetProduction`, `server/services/campagne/budget/*` (`placesRestantes`,
  `plafondDeLaSemaine` avec `essaiEnCours`, `choisirPieces` avec la priorité `essai` déjà prévue,
  `ecrireSemaine`).
- Metricool : `releveDuProjet` (cache) et `statsPostsMetricool` (stats par post : Instagram posts,
  Instagram réels, TikTok ; portée, interactions, enregistrements, partages, texte, date, url).
  LinkedIn n'a pas de stats par post.
- Règles (chantier 1) : `regles_contenu`, `CeQueNayaARetenu`, `CarteRetenir`, propositions
  `retenir_regle` validables (`agent_propositions`, `proposerHorsConversation`).
- Accueil v2 (chantier 2) : les propositions en attente de certains outils deviennent des lignes
  « Répondre à Naya : … » (`server/services/accueil/lignes.ts`, liste d'outils).
- Thème v2 (`html.theme-v2`, tokens `--v2-*`), `BarreLaterale`.

## Objectifs

1. **En-tête.** Titre, semaine (flèches, comme aujourd'hui), phrase de la semaine
   (« Semaine du 14 décembre · 3 contenus à produire, 4 publications en tout. »), filtre de projet
   en pastilles : chaque projet qui a des posts cette semaine, plus « Tout » (par défaut : Tout).
2. **Quatre chiffres** en tuiles, chacun avec son explication en une phrase (bouton « ? » ou
   survol/focus) :
   - **Contenus à produire** : sources de la semaine / plafond du budget (« 2 / 3 », « ton budget »).
     Masqué si le budget n'est pas actif pour l'utilisatrice ou si aucun projet filtré n'a de budget.
   - **Prêts à tourner** : posts dans la colonne « À tourner ».
   - **À valider** : brouillons sans manque, avec le jour du plus proche (« avant jeudi »).
   - **Publiés ce mois** : posts publiés depuis le 1er du mois (Paris), projets filtrés.
3. **Le board « Ta production par étape »**, quatre colonnes, pour la semaine et le filtre :
   - **À écrire** : `a_rediger` et `brouillon` qui n'attendent ni tournage ni montage. La carte dit
     « Naya rédige… », « à relire » ou « prêt à valider » (aucun manque).
   - **À tourner** : post vidéo dont la tâche « Tourner — … » existe et n'est pas faite.
   - **Au montage** : « Tourner » faite, « Monter — … » existe et n'est pas faite. La carte invite à
     déposer la vidéo montée (ouvre l'éditeur à la zone des médias). L'extraction du texte de la
     vidéo est hors de ce chantier (lot 4 des campagnes).
   - **Prêt / programmé** : `valide`. Les `publie` de la semaine sont repliés en bas de cette
     colonne (« 3 publiés · voir »), grisés.
   - Carte : format + réseau (« Reel · Instagram »), titre, jour (et heure si validé), la règle
     appliquée la plus récente le cas échéant (« règle appliquée : … »), et ses déclinaisons
     imbriquées dessous (« ↳ décliné sur LinkedIn mer. 16 »). Une déclinaison dont la source n'est
     pas dans la semaine est une carte à part.
   - Clic sur une carte : l'`EditeurPost` actuel s'ouvre dans un panneau latéral (toutes ses
     fonctions, inchangées). j/k et Alt+↑/↓ passent d'un post à l'autre dans l'ordre du board.
   - Cartes « À tourner » et « Au montage » : un bouton « Tourné » / « Monté » coche la tâche
     correspondante (même chemin que cocher la tâche ailleurs) ; la carte change de colonne.
     Pas de glisser-déposer : l'étape suit les vraies tâches, et un bouton marche au doigt et au
     clavier.
   - « Tout valider » reste (en-tête du board), avec sa confirmation.
4. **« Ce qui marche » (30 jours)**, colonne de droite, par projet (avec « Tout » : un bloc par
   projet qui a des stats). Constats **calculés, pas inventés** (aucun appel à l'IA) :
   - Données : stats par post Metricool des 30 derniers jours, rapprochées des posts de Naya (même
     jour Paris, même réseau, début de texte normalisé) pour connaître le format, le pilier et
     l'essai. Un post non rapproché compte avec le type que donne Metricool (réel / post).
   - Mesure : taux d'engagement = interactions / portée, moyenne par groupe.
   - Groupes comparés : format (réel, carrousel, image, texte), pilier, réseau, essai.
   - Un constat n'apparaît que si le groupe a **au moins 3 posts**, et qu'il fait au moins 1,5 fois
     mieux (✓) ou moitié moins bien (✕) que la moyenne du projet sur la même période.
   - Au plus 2 ✓ et 2 ✕, les plus grands écarts d'abord. Chaque constat donne ses nombres :
     « Les reels où tu commentes un sujet — 4 reels, 4,8 % d'engagement en moyenne, contre 2,1 %
     pour tes carrousels. » (gabarits fixes, en français et en anglais).
   - Sous chaque constat : « Je retiens ça pour la suite ? » (Jeanne : demander plutôt qu'apprendre
     en silence). Oui → crée une proposition `retenir_regle` déjà remplie (✓ → sens `suivre`,
     ✕ → sens `eviter`, texte du constat reformulé en consigne), validée par le chemin existant.
     « Pas maintenant » → le constat est masqué 30 jours.
   - Rien d'assez sûr : une ligne « Pas encore assez de posts mesurés pour en tirer quelque chose »
     et ce qui manque (« 2 posts mesurés sur 30 jours »). LinkedIn : « LinkedIn ne donne pas de
     chiffres par post. » Metricool non connecté ou illisible : le bloc le dit, sans 0 trompeur.
   - **Comprendre tes chiffres** : sous les constats, repliable, les définitions des chiffres de
     l'accueil (abonnés, posts publiés, engagement, meilleur post) et d'où ils viennent. Les cartes
     de la famille « réseaux » de l'accueil v2 mènent ici (`/atelier#ce-qui-marche`).
5. **« Ce que Naya a retenu »** : le composant actuel, dans la colonne de droite, projet = filtre
   (Tout → « Toutes mes marques »). La carte « Je retiens ça pour la suite ? » d'une note reste
   affichée en haut.
6. **« Tes envies »** (lot 3 des campagnes) :
   - Un champ « J'essaierais bien… » + le projet (le filtre ; avec « Tout », une liste de projets
     ayant un budget). Envoyer → Naya (un appel à l'IA) reformule en **essai** : titre court, format,
     pilier (parmi ceux du projet), consigne de rédaction, durée 3 semaines, 1 contenu par semaine.
     Elle choisit aussi le **réseau** parmi les comptes du projet, Instagram ou TikTok d'abord
     (les seuls mesurables) ; si le projet n'a que LinkedIn, la carte prévient que le bilan se fera
     sans chiffres. Elle montre une carte : « Essai : carrousels de décryptage de campagne ·
     Instagram · 3 semaines, 1 par semaine. Ces semaines-là, ton budget passe à ton maximum (2) au
     lieu de ton habituel (1). Lancer ? » → Lancer / Modifier / Annuler. L'essai proposé est une
     ligne `essais` au statut `propose` (pas une `agent_propositions`).
   - Lancé : l'essai prend **une place par semaine dans le budget** du projet, avec la priorité
     `essai` (avant les campagnes), à partir de la première semaine pas encore écrite. La semaine
     d'un essai en cours a pour plafond `max` au lieu de `habituel` (`plafondDeLaSemaine`, déjà
     écrit). Un essai sans campagne active dans le projet est quand même placé.
   - Le contenu de l'essai est un post « à rédiger » ordinaire, sur le réseau de l'essai, **sans
     déclinaison** (un seul post mesuré), placé au premier jour libre de la semaine comme une pièce
     de campagne ; il porte la consigne et l'identifiant de l'essai ; Naya le rédige à l'ouverture
     de l'atelier comme les autres.
   - La boîte liste les essais en cours (« essai en cours (2 sur 3) ») et terminés.
   - **Bilan** à la fin de la 3e semaine publiée : Naya compare l'engagement des posts de l'essai à la
     moyenne du projet (même calcul que « Ce qui marche »), puis propose **garder** (une règle
     `suivre` proposée, par le chemin `retenir_regle`), **adapter** (relancer 3 semaines
     avec une consigne modifiée par Jeanne) ou **arrêter**. Le bilan est stocké sur la ligne de
     l'essai (statut `bilan`, constat chiffré en jsonb) et se règle **dans la boîte « Tes envies »**
     (trois boutons ; « adapter » ouvre la consigne à modifier et crée un nouvel essai qui reprend
     le précédent, `reprendDe`). À l'accueil v2, une ligne « Répondre à Naya : bilan de ton essai
     « … » » mène seulement à `/atelier#envies` (même principe que les lignes de règles du
     chantier 2), sans réponse sur place.
   - Rien ne se lance, ne se garde ni ne s'arrête sans son accord.
7. **Mise en page.** Bureau (≥ 1024 px) : board à gauche (4 colonnes), colonne de droite 320 px
   (Ce qui marche, Ce que Naya a retenu, Tes envies). Tablette : colonne de droite sous le board.
   Téléphone (390 px) : tuiles 2×2, colonnes du board empilées en sections repliables (seules les
   non vides ouvertes), puis la colonne de droite ; le panneau d'édition plein écran.
8. **Interrupteur** `ATELIER_V2_USERS` (liste d'identifiants, comme `ACCUEIL_V2_USERS`) ; hors
   liste, l'atelier actuel est servi tel quel. Les essais n'existent que pour qui a aussi le budget
   actif (`budgetProductionActifPour`).

## Non-objectifs

- Réels déposés, transcription vidéo, Substack (lot 4 des campagnes).
- Écriture hebdomadaire des campagnes par l'IA tenant compte de la réception (lot 2).
- Community management (chantier 4).
- Stats LinkedIn par post ; stats autres que Metricool.
- Glisser-déposer entre colonnes ; colonnes personnalisables.
- Un essai « gardé » ne crée pas de place permanente dans le budget : garder = proposer une règle.
- Pas de refonte de l'`EditeurPost` lui-même.

## Anti-objectifs (échec même si « ça marche »)

- Un constat faux ou bâti sur 1 ou 2 posts (Jeanne n'a plus confiance).
- Un 0 affiché parce que Naya n'a pas pu lire Metricool.
- Une envie qui fait dépasser le maximum du budget du projet (`max`), ou qui s'ajoute sans
  que la carte de lancement l'ait dit.
- Naya qui retient, lance ou arrête quelque chose sans demander.
- Plus d'informations à l'écran qu'aujourd'hui sans gain : chaque bloc doit répondre à une des trois
  questions de l'intention.
- Perdre une fonction de l'atelier actuel (rédaction auto, raccourcis, tout valider, notes, règles).

## Contraintes

- Toute lecture et écriture porte le `userId` ; Metricool est lu, jamais écrit.
- Jamais de test d'une fonction tournée vers l'extérieur par la file globale de la base de prod.
- Textes de l'interface dans `client/src/locales/{fr,en}.ts` (garde JSX en place).
- Cibles tactiles ≥ 44 px ; contour de focus visible ; couleurs par variables `--v2-*`.
- Une migration au plus (table des essais, lien post → essai, masquage des constats si stocké en
  base), appliquée en prod avec l'accord de Jeanne.
- Le calcul « Ce qui marche » est pur et testé ; l'IA ne sert qu'à reformuler une envie.

## Précisions tranchées (choix de Claude)

1. Les étapes viennent des vraies tâches « Tourner »/« Monter » : aucune colonne d'étape stockée.
2. Seuils des constats : 3 posts minimum, ×1,5 ou ×0,5 ; au plus 2 + 2.
3. Rapprochement Metricool ↔ Naya : même jour Paris + réseau + 40 premiers caractères normalisés
   (minuscules, sans accents ni espaces multiples, sans emoji) ; sinon type Metricool seul.
4. Essai : 3 semaines, 1 contenu par semaine, priorité `essai`, commence à la première semaine non
   écrite (une envie dite un vendredi commence le lundi d'après la semaine déjà écrite).
5. Bilan d'essai : dès que ses 3 posts sont publiés depuis au moins 7 jours, ou 7 jours après la fin
   prévue si certains n'ont pas été publiés (le bilan dit lesquels).
6. « Pas maintenant » sur un constat : masqué 30 jours, par clé de constat (groupe + sens).
7. Filtre par défaut « Tout » ; le choix n'est pas mémorisé (l'URL peut le porter : `?projet=`).

8. **Essai et budget** : la semaine d'un essai en cours a pour plafond `max` (spec du 4 déc. :
   « 2 pour un essai ») ; l'essai prend la première place (priorité `essai`). Rien ne dépasse `max`.
9. **Colonne d'un post vidéo** : la tâche gagne sur l'état du texte. « Tourner » ouverte → « À
   tourner », même si le texte est validé ; « Monter » ouverte → « Au montage ». La carte montre
   alors l'état du texte en pastille (« texte à relire », « texte validé »). La tuile « À valider »
   compte les brouillons sans manque, quelle que soit leur colonne.
10. **Réseau d'un essai** : choisi par Naya parmi les comptes du projet, mesurables d'abord ;
    modifiable sur la carte avant de lancer. Pas de déclinaison.
11. **Essais hors `agent_propositions`** : une table `essais` (statut `propose | en_cours | bilan |
    garde | arrete`, `reprendDe`, bilan jsonb) porte la proposition, la vie et le bilan ; « garder »
    passe ensuite par une proposition `retenir_regle` ordinaire.

## Laissé au constructeur

- La forme de la route (une route `GET /api/atelier/v2?semaine=&projet=` ou des routes séparées
  pour board, chiffres, ce qui marche, envies) ; le cache des stats par post.
- Comment `ecrireSemaine` reçoit les essais (candidats supplémentaires) et comment placer une pièce
  sans campagne (`placer` prend aujourd'hui une campagne).
- Le stockage du masquage des constats (table, préférences jsonb).
- Le gabarit exact de chaque constat et de chaque explication de chiffre.
