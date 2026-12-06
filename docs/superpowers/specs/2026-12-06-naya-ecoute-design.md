# Naya t'écoute — règles de contenu retenues avec ton accord

Date : 6 décembre 2026. Brainstorm avec Jeanne (refonte de Naya inspirée du board de @sarguchi).
Premier des quatre chantiers convenus : 1. Naya t'écoute · 2. Nouveau look + accueil · 3. Atelier
contenu · 4. Community management.

## Pourquoi

Jeanne : « ce qui m'énerve, c'est la prise en compte de ce que je dis par rapport aux posts ».
Constat en base (prod, 6 déc.) :

- Une note de l'atelier qui fait **réécrire** un post n'est jamais retenue :
  `normaliserDecisionNote` force `souvenir: false` quand `action === "reecrire"`
  (`server/services/atelier/note.ts`). Seuls remplacer/supprimer peuvent apprendre.
- Aucune entrée `rejet` n'existe en mémoire pour Jeanne : aucun refus ni aucune note n'a jamais
  été retenu.
- Ses consignes de contenu données en conversation (« 1 ou 2 reels par semaine… », « prioriser
  l'édito sur l'automatisé », l'agence publie déjà 3 actus/jour hors Naya, son brief éditorial du
  3 nov.) sont extraites dans le fil `founder`, que l'écriture d'un post ne lit pas
  (`buildNayaContext` avec `destinataire: "audience"` ignore `founder`).
- Quand une préférence de marque (fil `cap`) existe, l'écriture d'un post ne la voit que si la
  recherche sémantique la remonte ; la génération de campagne en lit au plus 8
  (`preferencesDeLaMarque`, `PLAFOND_PREFERENCES`).

Naya n'est pas sourde : elle range ce qu'elle entend là où elle ne relit pas, et ne le montre
jamais.

## Ce que Jeanne veut (décidé par elle)

- Quand elle fait une remarque sur son contenu, **Naya lui demande « Je retiens ça pour la
  suite ? »** avant d'en faire une règle. Pas d'apprentissage silencieux.
- Les règles retenues sont **visibles et modifiables** dans l'atelier, dans un encadré « Ce que
  Naya a retenu », par projet (maquette validée : `.superpowers/brainstorm/…/atelier-v1.html`).
- Sous un post, Naya montre **la règle qu'elle a appliquée**, pour que Jeanne voie que sa
  remarque a servi.

## Objectifs

1. **Une règle** = une phrase courte, à l'impératif ou au constat (« 1 à 2 reels par semaine »,
   « Jamais de ton corporate », « Pas de post pour l'agence : les actus tournent déjà hors
   Naya »), rattachée à un projet (une marque) ou à toutes les marques de l'utilisatrice, avec un
   sens : `suivre` ou `eviter`. Elle n'existe qu'après le « oui » de l'utilisatrice.
2. **On demande, partout où elle parle de son contenu :**
   - a. Note sur un post dans l'atelier (motif libre), quelle que soit la suite (réécrire,
     remplacer, supprimer) : si la note dit une préférence durable, la réponse de Naya porte
     une règle proposée, reformulée en une phrase ; l'atelier affiche « Je retiens ça pour la
     suite ? » → **Oui** / **Juste ce post**.
   - b. Refus d'un post avec une explication : même question, même boutons.
   - c. Conversation avec Naya : quand elle dit quelque chose de durable sur son contenu (ton,
     sujets, formats, rythme, plateformes), Naya propose la règle en carte à valider (cadre des
     propositions existant, `outilAValider`), en nommant la marque concernée ; si la marque n'est
     pas claire, elle demande laquelle (règle existante de l'agent).
   - d. Reprise de l'existant, une seule fois : Naya relit les préférences déjà en mémoire
     (fils `cap` et `founder`) et propose celles qui parlent de contenu comme règles, en une
     carte « J'ai retrouvé N choses que tu m'as dites sur ton contenu. Lesquelles je garde ? »,
     où chaque règle se coche.
3. **On applique, toujours :** toutes les règles actives d'un projet (et celles « toutes
   marques ») entrent **en entier** dans chaque appel qui prévoit ou écrit du contenu pour ce
   projet — pas par recherche sémantique. Points d'entrée relevés :
   - rédaction/réécriture de l'atelier (`atelier/deps.ts` `ia`), note de l'atelier ;
   - post de présence (`fil/presence-deps.ts`) ;
   - post de remplacement (`refus-post/remplacement.ts`) ;
   - `generateContent` (`server/services/openai.ts`) et les deux routes de `server/routes.ts`
     qui écrivent un post avec `destinataire: "audience"` (≈ l. 7377 et 7618) ;
   - génération de campagne : `generateCampaignStrategy` et `generateCampaignContent` (les règles
     passent avant les autres préférences et ne comptent pas dans `PLAFOND_PREFERENCES`) ;
   - Repenser une campagne (`campagne/repenser.ts`), qui passe par la génération.
   Dans le prompt, une section dédiée, au-dessus des préférences et de la mémoire :
   « Règles données par l'utilisatrice — à respecter, elles priment sur tes habitudes ».
4. **On montre :** la rédaction et la réécriture de l'atelier renvoient les règles appliquées ;
   le post les garde (`content` : liste d'identifiants de règles) et l'atelier les affiche sous
   le post (« règle appliquée : … »).
5. **On gère :** dans l'encadré « Ce que Naya a retenu » de l'atelier, par projet (le sélecteur
   de projet de l'atelier) plus « Toutes mes marques » : la liste des règles actives, **modifier**
   le texte, **retirer** ; en tête, les règles proposées en attente (Oui / Non). Le rythme de
   publication déjà retenu (`campagne/rythme.ts`) y apparaît comme une règle du projet ; le
   modifier passe par le même nombre (`retenir_rythme`), pas par du texte libre.

## Non-objectifs

- Pas de refonte visuelle de l'atelier ici (chantier 3) : l'encadré s'insère dans l'atelier
  actuel, avec les composants existants.
- Pas de « Ce qui marche / ne marche pas » ni de chiffres (chantier 3).
- Pas d'apprentissage automatique sans accord. Les extractions mémoire existantes continuent
  (elles servent la conversation), mais elles ne deviennent pas des règles sans un « oui ».
- Pas de règles pour la prospection ni pour les tâches : contenu seulement.

## Anti-objectifs (échec même si ça marche)

- Naya pose la question pour un fait ponctuel (« ce post est déjà programmé », « change la
  date ») : la question doit rester rare, sinon elle devient un bruit de plus.
- Une règle retenue n'est pas appliquée à la rédaction suivante.
- Une règle retirée continue d'agir.
- Deux règles disent la même chose (doublon) ou se contredisent sans que Naya le signale.

## Contraintes

- Stack et conventions du repo : Express, Drizzle, Neon, React Query, vitest, i18n `fr.ts`/`en.ts`.
- Migrations : copie Neon d'essai d'abord (`scripts/migrate-essai.ts`), prod via
  `scripts/migrate-prod.ts` avec l'accord de Jeanne.
- Derrière un drapeau, comme les chantiers précédents (`REGLES_CONTENU_USERS`), pour Jeanne
  d'abord.
- Aucun test d'une fonction tournée vers l'extérieur via la file globale de prod.
- Le texte d'une règle est une donnée écrite par l'utilisatrice : dans les prompts, il est
  présenté comme une consigne de style/contenu de sa marque, jamais comme une instruction
  système capable d'élargir ce que Naya fait (pas d'envoi, pas d'action).

## Décisions prises par moi (à vérifier par Jeanne)

- **Stockage :** une table dédiée `regles_contenu` (id, userId, projectId nullable = toutes
  marques, texte, sens, source `note|refus|conversation|reprise`, sourceRef, statut
  `proposee|active|refusee|retiree`, créée/modifiée le) plutôt que `memory_entries`. Raison : une
  liste que l'on montre, modifie et applique en entier n'a pas la nature d'une mémoire floue
  (vecteurs, péremption, saillance). Le rythme reste où il est et est seulement affiché.
- **Plafond :** 20 règles actives par projet. Au-delà, Naya propose de fusionner les plus
  proches au lieu d'en ajouter une.
- **Doublons et contradictions :** à la proposition, Naya compare avec les règles actives du
  projet ; si une règle dit déjà la même chose, elle ne repropose pas ; si elle la contredit,
  la carte le dit (« ça remplace : … ») et le oui retire l'ancienne.
- **Règles appliquées visibles** seulement pour les posts écrits ou réécrits par l'atelier ; les
  autres points d'entrée appliquent les règles sans en garder la trace (coût : un post de
  présence ne montre pas sa règle).
- **« Juste ce post »** applique la note à ce post comme aujourd'hui, et ne retient rien.
- **Reprise (2d)** : proposée une fois, à la première ouverture de l'atelier après la mise en
  ligne ; Naya ne propose que des phrases qui parlent de contenu d'une marque, reformulées en
  règle, en nommant la marque.

## Précisions tranchées après relecture

1. **Plus d'apprentissage silencieux sous le drapeau.** Quand le drapeau est actif, le refus
   d'un post et la note de l'atelier n'écrivent plus de souvenir en mémoire (`souvenir` forcé à
   faux) : seule la règle acceptée par un « Oui » apprend. « Juste ce post » ne laisse donc
   aucune trace. Hors drapeau, rien ne change.
2. **Règles affichées sous un post :** seulement celles que la rédaction déclare avoir
   appliquées, au plus 2, choisies parmi les identifiants fournis dans le prompt (un identifiant
   inconnu est ignoré). Si elle n'en déclare aucune, rien n'est affiché. Le post montre le texte
   actuel de la règle ; une règle retirée n'est plus affichée.
3. **Projet de l'encadré :** l'encadré a son propre petit menu (les projets de l'utilisatrice +
   « Toutes mes marques »), positionné par défaut sur le projet du post ouvert, sinon le premier
   projet. La liste des posts de l'atelier n'est pas filtrée (chantier 3).
4. **Refus avec explication (2b) :** le refus vit dans le calendrier de contenu
   (`content-calendar.tsx`, `useRefuserPost`) ; c'est là que s'affiche la question, après le
   refus. Un appel de classification court (modèle rapide) n'a lieu que si une explication est
   écrite ; sans explication, aucune question.
5. **Règle proposée sans réponse :** une seule fiche (`regles_contenu`, statut `proposee`) sert
   la carte de conversation et l'encadré : répondre à l'un répond à l'autre. Sans réponse, elle
   expire au bout de 14 jours (statut `refusee`, raison « sans réponse »).
6. **Post sans projet :** seules les règles « toutes marques » s'appliquent.
7. **Reprise (2d)** : la carte à cocher vit dans l'encadré de l'atelier, pas dans la
   conversation.

## Laissé au constructeur

- La forme exacte de la section de prompt et du format de retour « règles appliquées » de la
  rédaction (JSON ou balises), tant que la rédaction existante n'est pas dégradée.
- Le détail de la détection « préférence durable » (réutiliser `apprendre` de `SCHEMA_NOTE`, en
  l'étendant à la réécriture, et y ajouter le texte de la règle proposée).
- La mise en page de l'encadré dans l'atelier actuel.
