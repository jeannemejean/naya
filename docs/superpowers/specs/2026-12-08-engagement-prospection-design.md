# Chantier C : l'engagement nourrit la prospection

Date : 8 décembre 2026. Brainstorm avec Jeanne. Ce chantier suit le chantier A, « le cerveau » (`2026-12-08-contenu-prospection-design.md`), et le chantier B, « relais » (`2026-12-08-relais-jeanne-design.md`), tous deux en ligne.

## Pourquoi

Des personnes réagissent déjà aux posts de l'Agence et à ceux de Jeanne. Certaines correspondent exactement au type de marque que l'Agence veut signer (objectif « Signer 3 nouveaux clients » d'ici le 4 mars 2027). Aujourd'hui, elles passent inaperçues.

Ce que veut Jeanne : identifier si la personne entre dans la cible et, si oui, l'ajouter à une campagne de prospection.

## Ce que Jeanne veut (décidé par elle)

1. **Les réactions qui comptent** : un like, un commentaire, un nouvel abonné, sur tous les comptes. Ces comptes sont le LinkedIn personnel de Jeanne, la page LinkedIn de l'Agence et l'Instagram de l'Agence. Les vues de profil ne comptent pas.
2. **Naya juge si la personne entre dans la cible.** Si ce n'est pas le cas, il ne se passe rien.
3. **Sur Instagram, Naya cherche qui est derrière le compte** (la fondatrice ou le fondateur, un contact) avant de juger et de proposer.
4. **Personne ne part en campagne sans l'accord de Jeanne.**
   - Naya range les personnes retenues dans une liste d'attente.
   - À peu près une fois par semaine, Jeanne passe cette liste en revue et valide ou écarte chaque personne.
   - Seules les personnes validées entrent dans une campagne de prospection.
5. **Le message dépend du post qui a déclenché la réaction.**
   - Si la personne a réagi à un post « regard » de l'Agence ou de Jeanne, le message peut parler du post.
   - Si c'est une news ou un post lifestyle de Jeanne, le message n'en parle pas. La personne entre alors comme n'importe quel prospect « à froid ».
6. **La revue est un atelier** (Jeanne, 8 déc., réponse au relecteur) :
   - Naya écrit les messages de chaque personne **avant** la revue.
   - Jeanne les voit dans la revue et peut les modifier.
   - Une petite case devant chaque personne permet de sélectionner celles qui partent.
   - Valider la sélection vaut accord pour la personne et pour ses messages. Rien d'autre n'est demandé ensuite.
   - Le sens de `validatedAt` reste donc le même qu'aujourd'hui : les messages ont été vus.
7. Jeanne a relu le résumé de ces points (avec les suppositions ci-dessous) et a répondu : « c'est bon, rien ne manque ».

## Ce que Naya peut voir (vérifié le 8 déc., documentation Unipile et code de Naya)

| | Likes | Commentaires | Nouveaux abonnés |
|---|---|---|---|
| LinkedIn de Jeanne (Unipile, déjà branché) | oui : `GET /api/v1/posts/{social_id}/reactions` (nom, titre, profil, degré de relation) | oui : liste des commentaires d'un post | oui : `GET /api/v1/users/followers` (ses propres abonnés), comparé d'un jour à l'autre |
| Page LinkedIn de l'Agence | probablement : ces réactions sont lues par le compte de Jeanne, comme celles de n'importe quel post public. **À vérifier tôt dans le plan.** | oui : déjà relevés par l'Inbox Metricool (`messagesCommunaute`) ; Unipile peut aussi les lire | non : aucun moyen fiable trouvé. **Hors périmètre** tant qu'un moyen officiel n'existe pas. |
| Instagram de l'Agence | non : aucune voie officielle | oui : Inbox Metricool, pseudo seulement | non : aucune voie officielle |

- **Les URN des posts LinkedIn de l'Agence** se lisent déjà dans Metricool (`server/services/relais/metricool.ts`, chantier B).
- **Les posts de Jeanne** peuvent être listés par Unipile, y compris ceux publiés hors de Naya.
- Il faudra passer de l'URN au `social_id` qu'attend Unipile, ce qui est à vérifier.

## Comment ça marche

1. **Le relevé.**
   - Une fois par jour, Naya lit les réactions récentes sur les posts des trois comptes.
   - Elle lit aussi les nouveaux abonnés du LinkedIn de Jeanne.
   - Pour les commentaires Instagram et ceux de la page LinkedIn, elle reprend ce que la Communauté relève déjà.
2. **L'identification.**
   - Sur LinkedIn, la personne est connue directement : nom, titre, profil.
   - Sur Instagram, Naya cherche qui est derrière le pseudo : la bio, le site, puis la fondatrice ou le fondateur et son profil LinkedIn.
     - Elle utilise les outils existants : `scrapeInstagramProfile`, `scrapeAsMarkdown`, la recherche Google et `resolveFounderName`.
     - Si Naya ne trouve personne de fiable, la personne n'est pas proposée.
3. **Le jugement.**
   - Naya qualifie la personne contre la cible de chaque campagne de prospection active du projet entreprise, ici l'Agence JMD.
   - Elle utilise le mécanisme existant `qualifierProspect` et le brand DNA.
   - Elle retient la campagne dont la cible correspond le mieux.
4. **La liste d'attente.**
   - La personne est créée comme prospect non validé dans cette campagne.
   - Elle garde son origine : quel compte, quelle réaction, quel post, et la forme du post (regard, coulisses, news, lifestyle…).
   - Rien n'est envoyé.
5. **La revue hebdomadaire.**
   - Une fois par semaine, s'il y a au moins une personne en attente, Naya place dans la journée de Jeanne une tâche courte du type « Les personnes qui ont réagi cette semaine ».
   - La tâche ouvre la liste. Pour chaque personne, on voit :
     - qui elle est (nom, titre, marque) ;
     - à quoi elle a réagi ;
     - pourquoi Naya pense qu'elle est dans la cible ;
     - la campagne proposée.
   - Pour chaque personne, on voit aussi les messages déjà écrits, modifiables sur place, comme dans l'atelier.
   - Jeanne coche les personnes qui partent, peut changer la campagne, puis valide la sélection.
   - Une personne non cochée au moment de la validation est écartée.
6. **L'entrée en campagne.**
   - Une personne validée est marquée validée (`validatedAt`).
   - Elle part avec la prochaine vague de la campagne, par les mécanismes d'envoi existants.
7. **Le message.**
   - Si la réaction porte sur un post « regard » (ou « coulisses », voir mes choix), l'idée du post devient le déclencheur du brief du prospect (`prospectBrief.declencheur`, source `post`).
   - Sinon, le brief se construit comme pour un prospect ordinaire, sans mention du post.

## Objectifs

- Toute personne de la cible qui réagit sur l'un des comptes arrive dans la liste de la semaine, sans que Jeanne la cherche.
- La revue prend quelques minutes par semaine.
- Une personne validée part en campagne sans autre geste de Jeanne.

## Hors périmètre

- **Les nouveaux abonnés de la page LinkedIn de l'Agence, et les likes et abonnés Instagram** : il n'existe pas de voie officielle.
- **Les vues de profil.**
- **Envoyer quoi que ce soit sans validation**, et toute nouvelle mécanique d'envoi. On réutilise les vagues et les séquences existantes.
- **Le chantier D** (Substack et articles LinkedIn).

## Anti-objectifs (raté même si ça marche)

- Un message qui dit « j'ai vu que vous aviez liké… », ou qui parle d'une news ou d'un post lifestyle de Jeanne.
- Une personne contactée sans que Jeanne l'ait validée.
- Une liste remplie de personnes hors cible : des concurrents, d'autres agences, des étudiants, les relations personnelles de Jeanne. Mieux vaut une liste courte et juste.
- Recontacter une cliente, une personne déjà en campagne ou déjà contactée, ou une personne qui a demandé à ne plus être contactée.
- Des lectures LinkedIn assez nombreuses pour mettre en danger le compte de Jeanne.
- Une règle codée en dur pour l'Agence JMD. Le mécanisme est général : les comptes du projet personnel et du projet entreprise liés (`projectLinks`) nourrissent les campagnes du projet entreprise.

## Contraintes (état du code au 8 déc.)

- **Les prospects** sont des lignes `leads`, avec `prospectionCampaignId`, `validatedAt`, `qualificationVerdict/Raison/Confiance`, `prospectBrief` et `notes`. Il n'y a pas de colonne d'origine.
  - L'inscription passe par `storage.enrollLead` et les vagues (`prospection-salves.ts`, `enrolerEnMasse`). Un prospect non validé n'est jamais inscrit.
- **La cible d'une campagne** n'est pas stockée comme un ICP. Elle tient dans `targetSector`, `buyingSignals`, `campaignBrief`, `marche`, `langue`, `audience` (froid | relations), etc. L'ICP détaillé est généré à la volée (`generateLeadCriteria`).
- **Les doublons et exclusions existent :**
  - `leadIdentityKeys` ;
  - `prospectsBloques` / `estProspectBloque` ;
  - les états définitifs de `leadSequenceState` ;
  - `isLeadUnsubscribed`.
  - **Aucune vérification contre la table `clients`.** Elle est à ajouter pour ce flux.
- **Unipile** : aucun appel aux posts, réactions, commentaires ou abonnés aujourd'hui.
  - Le compte se résout par `identitePourCampagne` / `userPreferences.linkedinUnipileAccountId`.
  - Les garde-fous d'envoi (`prospection-linkedin-guard.ts`) comptent les envois, pas les lectures. Ces lectures doivent avoir leur propre budget prudent.
  - Une erreur de restriction (`isLinkedInRestrictionSignal`) arrête le relevé et suit la gestion existante (`persisterRestrictionLinkedIn`).
- **La Communauté** stocke déjà les commentaires Metricool (`messagesCommunaute`). Pour les commentaires, `auteurHandle = auteurId = owner`, sans nom.
  - La route existante `POST /api/communaute/messages/:id/prospect` crée un prospect sans campagne. Ce chantier ne doit pas faire de doublon avec elle.
- **Le message** est rédigé par l'IA à partir de `prospectBrief`. Un brief sans déclencheur ne produit pas de message (`BriefIncompletError`).
- Les règles habituelles s'appliquent :
  - un interrupteur par utilisatrice (comme `RELAIS_USERS`) ;
  - des migrations additives ;
  - i18n fr/en ;
  - des captures d'écran avant livraison ;
  - pas de déploiement pendant un travail de fond ;
  - **jamais de test d'une fonction tournée vers l'extérieur via la file globale de prod.**

## Laissé au constructeur

- Comment marquer l'origine d'un prospect : une colonne, des `tags`, ou un champ dans `prospectBrief`.
- Où vit la liste d'attente : une page dédiée ouverte par la tâche, ou un filtre dans la page de la campagne.
- Comment passer d'une URN LinkedIn au `social_id` Unipile.
- Comment se fait la recherche « qui est derrière » un compte Instagram, avec les outils existants.
- La fenêtre de posts relus chaque jour, et le budget de lectures Unipile.

## Mes choix (Claude), à vérifier par Jeanne

- **Un post « coulisses » de l'Agence compte comme un « regard »** : le message peut en parler.
  - Une news ou un post lifestyle de Jeanne : pas de mention.
  - Un post sans forme connue : pas de mention.
  - Le message parle de l'idée du post, jamais du geste (« vous avez aimé »).
- **La campagne proposée** est celle, parmi les campagnes de prospection actives du projet entreprise, dont la cible correspond le mieux. S'il n'y en a aucune active, rien n'est proposé.
- **N'apparaissent pas dans la liste :**
  - une personne déjà prospect (dans n'importe quelle campagne), déjà contactée, cliente ou bloquée ;
  - un compte d'entreprise sur LinkedIn ;
  - une personne déjà écartée par Jeanne. Une personne écartée n'est jamais reproposée.
- **Les relations directes de Jeanne** (1er degré) ne vont que dans une campagne dont l'audience est « relations ». Une campagne « froid » ne les reçoit pas, comme le veut la règle d'audience existante.
- **Le relevé tourne une fois par jour.**
  - Il couvre les posts publiés depuis 14 jours.
  - Au premier passage, il ne remonte pas plus loin.
- **La revue hebdomadaire** est une tâche ordinaire, rattrapée comme les autres si elle glisse. S'il n'y a personne en attente, il n'y a pas de tâche.
- **Une personne restée 3 semaines dans la liste sans réponse** est retirée sans bruit.
- **Le coût est tenu en deux temps.**
  1. Un premier tri peu coûteux (nom, titre, marque → dedans ou dehors) écarte d'emblée la plupart des réactions.
  2. Seules les personnes qui passent ce tri reçoivent l'enrichissement et l'audit complets, et un seul audit par personne, contre la campagne pressentie par le premier tri.
  - Ces lectures comptent dans le quota d'enrichissement du forfait (`assertEnrichmentAccess`, `logProspectionUsage`).
  - Il y a un plafond de 20 audits complets par semaine. Au-delà, on garde les personnes les mieux classées par le premier tri.
- **Le post comme raison d'écrire.**
  - Un déclencheur trouvé du côté du prospect (son actualité, son post, son site) reste prioritaire.
  - L'idée de notre post (« regard » ou « coulisses ») est ajoutée comme angle. Elle devient le déclencheur seulement quand rien de mieux n'existe, avec une nouvelle source distincte (par exemple `notre_post`), pour ne jamais confondre avec le post du prospect.
  - Le message parle alors de l'idée du post, jamais du geste.
- **Les personnes déjà prospects via la Communauté** (bouton existant) comptent comme « déjà prospect ». Elles ne sont pas reproposées, et le bouton de la Communauté ne change pas.
- **« Écartée par Jeanne »** est un refus propre à ce flux. Il ne passe pas par `prospectsBloques` : la personne reste importable ou ajoutable à la main ailleurs.
  - Une personne retirée après 3 semaines sans réponse n'est pas considérée comme écartée : une nouvelle réaction peut la ramener dans la liste.
