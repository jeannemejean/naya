# Chantier D : un article par semaine, tiré d'un Reel (Substack + LinkedIn)

Date : 8 décembre 2026. Brainstorm avec Jeanne. Ce chantier suit les chantiers A (le cerveau), B (les relais) et C (l'engagement), tous en ligne.

## Pourquoi

Jeanne publie surtout des Reels face caméra. Ce sont des essais sur le secteur, dont les scripts sont écrits dans Claude avec une structure d'analyse des vidéos virales. Ce regard peut aller plus loin à l'écrit.

Les articles visent les **directrices communication et marketing des marques lifestyle, mode et beauté**. Jeanne veut qu'en fermant l'article, la lectrice :
- se dise qu'elle est face à quelqu'un qui connaît mieux le secteur qu'elle ;
- trouve que ce regard lui plaît ;
- pense que Jeanne peut apporter de vraies solutions à ses problèmes ;
- et donc ait envie de travailler avec l'Agence.

## Ce que Jeanne veut (décidé par elle)

1. **La signature suit le profil.** Un article sur le profil de Jeanne est signé Jeanne ; un article de l'Agence est signé Agence. **Substack, c'est surtout Jeanne.**
2. **L'article part d'un Reel de Jeanne et va plus loin.** Ce n'est pas le script mis à l'écrit.
3. **Le rythme est d'un article par semaine.**
4. **Le même article est repris en article LinkedIn**, sur le profil de Jeanne.
5. **Le script du Reel est donné à Naya par Jeanne.** Elle le colle dans Naya, car « de toute façon, mes tournages doivent passer et être prévus par Naya ». Elle a écarté l'option où Naya transcrit elle-même la vidéo.
6. **L'article paraît quelques jours après le Reel**, quand on voit s'il a marché.
7. **Naya n'écrit plus de scripts de Reel pour Jeanne** (Jeanne, réponse au relecteur : « toujours ceux de Claude, arrête les scripts de Naya »).
   - Seul le script que Jeanne colle sert à l'article.
   - Pour un Reel, Naya ne prérédige plus le « SCRIPT : » (`preRediger`, `atelier/quotidien.ts`). La légende reste rédigée comme aujourd'hui.
   - Les anciens scripts de Naya rangés dans `consigne` ne sont pas recopiés dans le champ Script.
8. **Anti-objectif de Jeanne : les structures d'IA.** Jeanne ne veut ni les énumérations en trois points, ni les « ce n'est pas…, c'est… ».

## Ce qui a été vérifié (8 déc.)

- **Pas de publication automatique.** Substack n'a pas d'API officielle de publication. Les outils non officiels se connectent avec le mot de passe et vont contre ses conditions d'utilisation : exclus. LinkedIn ne permet pas de publier un vrai article long sur un profil (seulement des posts). **Naya prépare donc l'article prêt à coller, et Jeanne le publie à la main.**
- **Le script d'un Reel n'a pas de place à lui.** Un Reel est une ligne `content` (`platform` « instagram », `postFormat` « reel »).
  - Le script écrit par Naya est ajouté à la fin de `content.consigne` (`atelier/redaction.ts` `ANNEXES`, `atelier/deps.ts:74`).
  - Il n'y a ni colonne script ni transcription.
- **Les chiffres des Reels** viennent de Metricool (`/v2/analytics/reels/instagram` → `StatPostMc` : légende, url, vues, interactions, enregistrements, partages). Il n'y a ni fichier vidéo ni texte parlé.
- **Un déclencheur existant** (`fil/plan-evenements.ts` `reelRemarquable`) pose une tâche « Prolonger le réel … : article Substack ou réel dérivé ». Il filtre `reseau === "instagram_reels"`, alors que le client Metricool écrit `"instagram"` pour les deux points d'entrée : il ne se déclenche probablement jamais.
- **Substack** n'existe que comme libellé de réseau dans l'atelier (`CarteBoard` `RESEAUX`).

## Comment ça marche

1. **Le script sur la carte du Reel.** Chaque Reel de Jeanne est une carte de l'atelier de son projet perso, avec ses tâches « Tourner » et « Monter ». La carte a désormais un champ **Script**.
   - Jeanne y colle son script venu de Claude. C'est la seule source du champ : Naya n'y écrit jamais.
2. **Le choix du Reel de la semaine.** Une fois par semaine, Naya regarde les Reels de Jeanne :
   - publiés il y a au moins 3 jours et au plus 14 jours ;
   - qui ont un script collé par Jeanne ;
   - qui n'ont pas encore servi à un article.

   Elle retient celui qui a le mieux marché, d'après les enregistrements et les partages Metricool, ramenés aux vues. Sans chiffre disponible, elle prend le plus récent. S'il n'y en a aucun, il n'y a pas d'article cette semaine-là, et rien n'est signalé comme un échec.
3. **L'écriture.** Naya écrit l'article dans la voix du projet perso de Jeanne : son brandDna et ses règles « Naya t'écoute ». Il est en français.
   - Il part de l'idée du Reel et va plus loin : plus d'exemples de marques nommés, la référence développée, ce que ça change concrètement pour une directrice communication ou marketing, une solution réelle.
   - Il est écrit pour la lectrice ci-dessus.
   - Il comporte un titre, un sous-titre et le corps. Le texte est mis en forme pour Substack (intertitres, paragraphes courts) et se colle tel quel dans LinkedIn.
4. **La relecture anti-IA.** Avant que Jeanne ne voie l'article, Naya vérifie qu'il ne contient aucun tic d'IA :
   - des énumérations en trois points (« X, Y et Z » en cascade, listes de trois) ;
   - des « ce n'est pas…, c'est… » et leurs variantes ;
   - des questions rhétoriques en série, des chutes en formule, du jargon de magazine.

   Un article qui en contient est réécrit une fois avec les raisons. S'il en reste, il est marqué « à revoir » et Jeanne voit les passages en cause.
5. **La validation.** L'article apparaît dans l'atelier de Jeanne (carte Substack, avec sa déclinaison LinkedIn). Jeanne le relit, le retouche et le valide, comme les autres posts.
6. **La publication à la main.** Une fois l'article validé, une tâche courte « Publier ton article » est placée dans sa journée. Elle ouvre une page où l'article est prêt à copier, en un bouton pour Substack et un pour LinkedIn. Jeanne coche quand c'est publié. Si la tâche glisse, elle est rattrapée comme les autres.

## Objectifs

- Un article par semaine, sans que Jeanne ait à y penser, à partir d'un Reel qui a marché.
- L'article sonne comme Jeanne, sans tic d'IA.
- Publier prend deux copier-coller.

## Hors périmètre

- **Publier automatiquement sur Substack ou en article LinkedIn**, faute de voie officielle.
- **Transcrire les vidéos.**
- **Les articles signés par l'Agence.** Ce chantier porte sur Substack, qui est surtout Jeanne. Le mécanisme n'interdit pas l'Agence plus tard.
- **La newsletter e-mail SendGrid existante** (`email-marketing.ts`).
- **Écrire les scripts de Reels dans Naya** selon la structure virale de Claude. Jeanne continue d'écrire dans Claude et colle le script.

## Anti-objectifs (raté même si ça marche)

- Un article avec des énumérations en trois points, des « ce n'est pas…, c'est… » ou une voix d'IA reconnaissable.
- Le script du Reel simplement remis à l'écrit, sans aller plus loin.
- Un article générique qu'on pourrait signer à la place de n'importe qui, sans exemples de marques précis.
- Un article commercial, ou de la prospection déguisée : les garde-fous du chantier A s'appliquent (une marque citée l'est pour la complimenter).
- Quoi que ce soit publié sans la validation de Jeanne.

## Contraintes

- **Migrations additives.** Le script devient une colonne de `content`.
- **i18n fr/en** pour l'interface.
- **Un interrupteur par utilisatrice**, `ARTICLES_USERS`, comme pour les autres lancements.
- **Captures d'écran avant livraison**, et pas de déploiement pendant un travail de fond.
- **La voix passe par `callClaudeWithContext`** avec `destinataire: "audience"` et le `projectId` du projet perso.
- **Le budget de production.** Jeanne a déjà tranché (spec `2026-12-04-campagnes-budget-design.md`, point 7) : « réel + Substack = une seule source », et le Substack ne prend pas de place. L'article est donc une **déclinaison du Reel** (`sourceId` → le Reel), et la reprise LinkedIn est aussi une déclinaison (`sourceId` → l'article). Aucune place du budget n'est prise, et `estSource()` n'a pas à changer.

## Laissé au constructeur

- Comment relier un Reel de Naya à sa ligne de chiffres Metricool : `platformPostId`, l'url, ou la date et la légende.
- La forme exacte des lignes `content` de l'article : `platform` « substack », un format « article » (déclinaison du Reel), et la reprise LinkedIn en déclinaison de l'article.
- Le détecteur de tics : un premier passage par règles, puis une relecture IA.
- Le jour de la semaine où l'article est écrit.

## Mes choix (Claude), à vérifier par Jeanne

- **Le Reel retenu est celui qui a le mieux marché**, d'après les enregistrements et les partages rapportés aux vues, et non d'après les vues seules. Ce sont les signes qu'un contenu a de la valeur pour la cible.
- **La fenêtre de choix va de 3 à 14 jours après la publication.**
- **Longueur : entre 1 200 et 2 000 mots environ.**
- **L'ancien déclencheur « Prolonger le réel … »** (`reelRemarquable`) est retiré pour Jeanne quand l'interrupteur est actif, pour éviter de faire doublon avec l'article de la semaine. Son filtre cassé n'est pas réparé.
- **Le titre est proposé par Naya, avec deux variantes** au choix.
- **Pas d'image de couverture générée.** Jeanne ajoute sa propre image sur Substack.
- **Un Reel publié hors de Naya n'est pas proposé**, faute de script. Le flux repose sur le fait que les tournages passent par Naya.
- **Un article à la fois.** Tant que l'article précédent n'est ni validé ni publié, Naya n'en écrit pas de nouveau. La tâche de relecture est rattrapée comme les autres. Un article resté plus de 14 jours sans validation est archivé sans bruit, et le Reel suivant peut alors servir.
