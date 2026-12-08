# Chantier B : Jeanne relaie les posts de l'Agence

Date : 8 décembre 2026. Brainstorm avec Jeanne. C'est la suite du chantier A, « le cerveau » (`2026-12-08-contenu-prospection-design.md`, lots 1 et 2 en ligne).

## Pourquoi

Jeanne est la porte d'entrée humaine des prospects. Un prospect qui a vu un post de l'Agence clique sur son profil et la trouve. Les messages de prospection partent d'ailleurs de son LinkedIn.

Relayer un post de l'Agence avec son avis, c'est intéressant **quand elle a un angle à elle** sur ce post à ce moment-là (ses mots). Aujourd'hui, ça arrive trop peu, parce qu'**elle manque de temps et qu'elle oublie souvent**.

## Ce que Jeanne veut (décidé par elle)

1. **Naya juge elle-même quels posts de l'Agence méritent un relais.** Ce sont ceux où l'avis de Jeanne a des chances de faire circuler le post.
   - Jusqu'à **deux relais par semaine, quand les deux posts s'y prêtent**.
2. **Naya lui pose une question courte sur le post, et Jeanne y répond à l'oral, sur son ordinateur.** Naya écrit le relais à partir de sa réponse. Jeanne a préféré cette formule à un brouillon tout fait qu'elle corrigerait.
3. **Les stories Instagram.** Jeanne repartage le post de l'Agence avec son avis en texte par-dessus.
4. **Anti-objectif de Jeanne : que ça sonne corporate et pas comme elle.**
5. **Une fois son relais LinkedIn relu et validé, Naya le publie elle-même sur son LinkedIn, à sa meilleure heure.**
6. **Sur LinkedIn, le relais est un repartage du post de l'Agence, avec l'avis de Jeanne au-dessus.** Le post de l'Agence apparaît sous son texte, comme avec « Republier avec vos idées ». Ce n'est pas un post séparé avec un lien.

## Comment ça marche

1. **Le choix.** Quand un post de l'Agence est publié, Naya le note avec les critères ci-dessous et garde au plus 2 posts par semaine ISO.
2. **Le moment.** Naya place un créneau court dans la journée de Jeanne, « Ton avis sur le post de l'Agence », 1 ou 2 jours ouvrés après la publication. Pour un post du lundi, ce sera le mercredi. Le créneau est une tâche ordinaire, rattrapée comme les autres si elle glisse.
3. **La question.** La tâche ouvre une carte qui montre :
   - le post de l'Agence, avec son texte et son visuel ;
   - **une seule question**, précise sur ce post ;
   - un **bouton micro**.

   Jeanne parle, s'arrête, et le texte transcrit apparaît. Elle peut aussi taper, ou dire « pas d'avis cette fois ». Dans ce cas la tâche se ferme sans relais, et ce n'est pas un échec.
4. **L'écriture.** À partir de la réponse transcrite, Naya produit deux choses :
   - **un relais LinkedIn** :
     - il garde les mots de Jeanne autant que possible : Naya coupe, ordonne et resserre, mais ne réécrit pas en style « marque » ;
     - il suit la voix du projet personnel de Jeanne (son brandDna et ses règles « Naya t'écoute ») ;
     - il est publié comme repartage du post LinkedIn de l'Agence : le texte de Jeanne est au-dessus, le post de l'Agence en dessous ;
   - **2 ou 3 textes de story très courts**, tirés de la même réponse.
5. **La validation.** Jeanne relit le relais LinkedIn dans la carte. Elle peut le retoucher, puis elle le valide.
6. **La publication.** Naya le publie sur le **LinkedIn personnel de Jeanne**, par le circuit de publication existant, à sa meilleure heure, le jour même ou le prochain jour ouvré.
7. **Les stories.** Une tâche « finir sur téléphone » (circuit existant) lui donne les textes de story. Elle repartage le post de l'Agence en story et colle ces textes par-dessus. Repartager un post en story ne passe par aucun outil officiel, d'où ce geste à la main.

## Critères de choix (mon choix, Claude, que Jeanne n'a pas contredit)

Un post de l'Agence passe devant quand :
- il prend position plutôt qu'il informe : un « regard » d'abord, ou un « coulisses » surprenant ;
- l'avis de Jeanne peut y apporter une tension, une nuance ou son vécu, et pas une simple approbation ;
- il démarre bien. Ce critère se lit sur les chiffres Metricool de sa version Instagram dans les 48 heures, car Metricool ne donne pas les chiffres LinkedIn ;
- il porte le thème d'une vague de prospection en cours ou proche (chantier A).

## Objectifs

- Jeanne relaie jusqu'à 2 posts de l'Agence par semaine, sans y penser, en quelques minutes par relais.
- Chaque relais sonne comme elle.
- Les stories sont prêtes à coller.

## Hors périmètre

- **Relayer les posts d'autres personnes que l'Agence.**
- **Publier des stories automatiquement.** C'est impossible par les voies officielles pour un repartage.
- **Le chantier C** (l'engagement qui nourrit la prospection) et **le chantier D** (Substack et les articles LinkedIn).
- **Le micro dans l'appli téléphone pour ce flux.** L'appli a déjà son propre micro ailleurs.

## Anti-objectifs (raté même si ça marche)

- Un relais qui sonne corporate, ou qui réécrit Jeanne dans une voix qui n'est pas la sienne.
- Une question générique (« Qu'en penses-tu ? ») au lieu d'une question précise sur ce post.
- Plus de 2 relais par semaine, ou un relais sur un post où elle n'a rien à dire.
- Un post publié sur son LinkedIn sans qu'elle ait validé le texte.
- Un relais qui fait de la prospection publique (les garde-fous du chantier A s'appliquent).

## Constraints (state of the code, as of December 8)

- **Transcription.** `POST /api/transcribe` (`server/routes.ts:3474`, Whisper, `language: 'fr'`) exists and is used by the mobile app. **The web client has no microphone.** It needs one (MediaRecorder sending to this route).
- **Publishing to Jeanne's personal LinkedIn** goes straight through the LinkedIn API (`publishLinkedIn`, `urn:li:person`, `social-publisher.ts`), for posts with `autoPost`. Metricool is read-only.
- **The reshare with commentary** goes through the official LinkedIn Posts API: a post with `commentary` plus `reshareContext.parent` (the URN of the Agence post), using the `w_member_social` scope. Check this in LinkedIn's documentation while writing the plan. It needs the URN of the Agence's LinkedIn post (`platformPostId`), so **only an Agence post that Naya published on LinkedIn can be relayed on LinkedIn**. If an Agence post exists only on Instagram, it gets the stories relay only.
- **"Finish on phone"** already exists (`finirSurTelephone`, `FinirSurTelephone.tsx`, `lireContenuTelephone`).
- **Metricool post stats** cover Instagram and TikTok only (`statsPostsMetricool`). There are no LinkedIn stats.
- **Agency posts published by Naya** get `publishedAt` and `postStatus 'posted'`. Posts published outside Naya are only known through Metricool, and nothing is written to `content` for them.
- **Writing in a project's voice** goes through `callClaudeWithContext` with `destinataire: "audience"` and the project's `projectId` (brandDna plus rules).
- **The production budget** of Jeanne's project counts its posts. A relay is a native post on her LinkedIn.
- The usual rules apply: no deploy during background work, migrations are additive, i18n fr/en, and screenshots before delivery.

## Left to the builder

- How to store a relay. Possibly a `content` row for Jeanne's project with a link to the Agency post (a new field, or reusing `sourceId`), plus the question and the raw answer.
- How the question is generated: the AI reads the Agency post and Jeanne's recent context.
- How the score is computed and when it runs (morning, or after publication).
- Where the card opens: a task workspace, or a "Répondre à Naya" line.

## Mes choix (Claude), à vérifier par Jeanne

- **Les posts candidats** : seulement ceux publiés par Naya pour le projet Agence JMD. Le relais LinkedIn demande la version LinkedIn du post, et les stories sa version Instagram. Depuis le chantier A, les deux versions existent normalement. Un post publié hors de Naya n'est pas relayé, faute de trace fiable.
- **Si Jeanne ne fait pas la tâche**, celle-ci glisse comme les autres. Au bout de 5 jours ouvrés après la publication, le relais n'a plus de sens : la tâche est archivée sans bruit.
- **Le relais compte comme un contenu natif** dans le budget de production du projet personnel de Jeanne. S'il n'y a plus de place cette semaine-là, il passe quand même. On le signale, mais on ne le bloque pas.
- **La raison du chantier A** est reprise sur le relais (petit point dans l'atelier), par exemple « Relais du regard de l'Agence sur la saison UK ».
- **Après « pas d'avis cette fois »**, Naya ne repropose pas ce post.
- **Le choix se fait au fil de l'eau, sans comparaison.** Chaque matin, un post de l'Agence publié depuis au moins 1 jour ouvré est noté. Il est retenu s'il passe un seuil et que la semaine n'a pas déjà 2 relais. Une semaine sans relais est normale. Naya n'attend pas un meilleur post qui viendrait plus tard, parce que le relais perdrait son moment.
- **Le chiffre Instagram n'est qu'un bonus.** Faute de données (post de moins de 48 h, ou pas de version Instagram), le post est jugé sur les autres critères.
- **Pour toute utilisatrice, mais activé d'abord pour Jeanne.** Le mécanisme est général : un projet personnel lié par `projectLinks` à un projet d'entreprise relaie les posts de ce dernier. Il est derrière un interrupteur `RELAIS_USERS`, comme les autres lancements, et rien n'y est propre à l'Agence JMD.
- **Les stories passent par le compte Instagram personnel de Jeanne**, celui de son projet personnel. Les textes de story sont dans sa voix.
- **La carte de relais est une page web adaptée au téléphone.** Jeanne peut relire et valider depuis son téléphone. Seul le micro est pensé pour l'ordinateur, mais le navigateur du téléphone peut aussi s'en servir. Aucun travail n'est prévu dans l'appli mobile.
