# Naya envoie ses posts validés à Metricool — design

*21 déc. 2026. Branche `feat/metricool-envoi`, partie de 6760b5f0.*

Jeanne programme déjà ses posts dans Metricool à la main ou par Claude. Naya ne fait que les
lire (`metricool/client.ts`, suivi trois fois par jour). Ce chantier inverse le sens : un post
validé dans l'atelier part dans Metricool, Naya vérifie qu'il y est arrivé entier, et le dit
sur la carte.

## Ce qui a été vérifié avant d'écrire

- **API REST** (Swagger public `https://app.metricool.com/api/swagger.json`, lu le 21 déc.) :
  - `POST /v2/scheduler/posts?userId&blogId` crée, avec un corps `ScheduledPost`. La réponse
    contient le post avec ses champs `id` et `uuid`.
  - `GET /v2/scheduler/posts?start&end&timezone` relit les posts. C'est la route que le suivi
    utilise déjà avec le jeton de Jeanne.
  - `PUT /v2/scheduler/posts/{id}` remplace le post entier. **L'`id` change, l'`uuid` reste**
    (doc du connecteur Metricool).
  - `DELETE /v2/scheduler/posts/{id}` supprime.
  - En-tête `X-Mc-Auth`, jeton lu dans `connexions_metricool` (chiffré, via `lireConnexionMetricool`).
- **Musique** : l'API REST attend dans `instagramData.audioConfiguration.audioId` l'id numérique
  de l'audio Instagram. C'est l'id de l'adresse `instagram.com/reels/audio/<id>`. Seul le
  connecteur sait résoudre un titre. Le 21 déc., la discussion « METRICOOL » a programmé trois
  Reels d'essai avec ces ids numériques, et Metricool a bien rendu `audioType: music`. Le 16
  déc., la recherche par titre n'avait pas trouvé « Flower In A Hurricane ».
- **Source du top Instagram** : la discussion « METRICOOL » lit
  `https://instagram-trending.snaplytics.io/`. C'est une page publique en HTML rendu côté
  serveur, lisible sans navigateur. Elle donne 50 entrées : rang, id Instagram de l'audio,
  titre, artiste et une marque « E » pour les morceaux explicites. Elle est mise à jour une
  fois par jour, vers 5 h à Paris.
- **Fichiers** : les médias de Naya sont sur Cloudflare R2, à une adresse publique permanente
  (`R2_PUBLIC_BASE_URL`), sans expiration. Metricool copie lui-même les fichiers externes vers
  `static.metricool.com`. Les vidéos réduites à environ 6 Mo dans la discussion « METRICOOL »
  répondaient à une limite d'envoi sur Google Drive, pas de Metricool : Naya n'a rien à
  compresser.
- **Colonnes existantes** :
  - `content.metricool_ref` (`<id>:<réseau>`, unique par utilisatrice) : c'est déjà la clé du
    suivi.
  - `content.provider_container_id` sert au worker OAuth, et seulement pour les posts
    `processing` d'Instagram ou TikTok. Un post envoyé par Metricool n'y passe jamais.
  - `content.post_status`, `content.last_error`, `content.auto_post`.

## 1. Interrupteur et chemin unique

- **Interrupteur.** `METRICOOL_ENVOI_USERS` liste des ids séparés par des virgules, relue à
  chaque appel, comme `METRICOOL_SUIVI_USERS`. Si la variable est vide, rien ne change.
- **Jamais sans le suivi** (décidé pendant le code). Une utilisatrice de `METRICOOL_ENVOI_USERS`
  absente de `METRICOOL_SUIVI_USERS` n'est pas allumée : c'est le suivi qui marque un post
  envoyé « publié », ou en erreur. Sans lui, la carte dirait « programmé » pour toujours.
- **Projet « par Metricool ».** Un projet passe par Metricool quand son utilisatrice est dans
  l'interrupteur et qu'il est relié à au moins une marque (`connexions_metricool.marques[].projectId`).
- **Ses posts ne passent jamais par le worker OAuth.**
  - Un garde SQL `sqlParMetricool` s'ajoute à `getDueScheduledContent` et à
    `claimContentForPosting`.
  - **Pas de garde dans `rattraperOublies`** (décidé pendant le code). Un post envoyé par Naya
    a toujours `auto_post = false` : il n'entre jamais dans ses « oubliés ». Un post d'un projet
    routé, programmé (`auto_post = true`) avant l'allumage, qui a raté son créneau, doit au
    contraire y être dit en échec plutôt qu'oublié en silence.
  - « Publier maintenant » est refusé avec le message « Ce projet publie par Metricool :
    valide le post, il y partira. » (409 `par_metricool`), et la même garde SQL est dans sa
    réclamation. La programmation par le calendrier (`POST /api/content/:id/programmation`)
    est refusée de même.
  - Un post envoyé garde toujours `auto_post = false`.
- **Un projet sans marque** garde exactement le comportement d'aujourd'hui.
- **Mode brouillon, pour le premier vrai envoi.** Si l'utilisatrice est dans
  `METRICOOL_ENVOI_BROUILLON_USERS`, le post part avec `draft: true` : Metricool ne le publie
  pas. La carte dit alors « Brouillon dans Metricool ». Le mode est gardé dans
  `envoi_metricool.brouillon` et n'entre pas dans l'empreinte : un post parti en brouillon le
  reste à chaque mise à jour, et ne devient jamais publiable sans un geste dans Metricool.
- **Choix de la marque.** Si le projet a une seule marque, c'est elle. S'il en a plusieurs,
  Naya prend celle dont le profil (`/admin/simpleProfiles`) a le réseau du post. Si aucune
  marque ne l'a, ou si plusieurs l'ont, la validation est refusée avec un message clair.

## 2. Valider, c'est envoyer

`validerPost` garde toutes ses vérifications actuelles (texte, date, visuel, vidéo, format).
Ensuite, pour un projet par Metricool :

1. **Restent sur le chemin actuel**, c'est-à-dire la tâche « Publier » à faire à la main :
   - un article (Substack) : Metricool ne publie pas d'article ;
   - un post « À finir sur le téléphone » : c'est elle qui l'a demandé.
2. **Refusés à la validation**, avec un message qui dit quoi faire (voir le tableau des formats) :
   - un réseau que la marque n'a pas ;
   - un texte Bluesky de plus de 300 signes ;
   - un Short YouTube sans titre ;
   - une date à moins de 5 minutes (la date passée était déjà refusée).
3. **Envoi.**
   - Avant l'envoi : `auto_post = false`, `post_status = 'uploading'`, `last_error = null`.
     Le statut « uploading » sert de verrou : la validation, la dévalidation et le
     glisser-déposer refusent déjà un post dans cet état.
   - Puis l'appel `POST /v2/scheduler/posts`, avec `autoPublish: true` et `draft: false`.
4. **Confirmation.** Naya relit `GET /v2/scheduler/posts` sur la journée du post, à plus ou
   moins un jour, et retrouve le post par son `id`. Elle vérifie :
   - la date, à la minute ;
   - le réseau, dans `providers` ;
   - le nombre de fichiers, égal au nombre envoyé, et aucune adresse vide (« Metricool a gardé
    un fichier sans adresse. ») ;
   - le type Instagram (POST, REEL, TRIAL_REEL ou STORY) ;
   - la musique, si un morceau était choisi.
5. **Si tout est là.**
   - `metricool_ref = '<id>:<réseau>'`, `provider_container_id = 'mc:<uuid>'`,
     `post_status = 'pending'`.
   - La carte affiche « Programmé dans Metricool ».
6. **S'il manque quelque chose, ou si l'appel échoue.**
   - `post_status = 'failed'`, et `last_error` dit en clair ce qui manque. Par exemple :
     « La vidéo n'est pas arrivée dans Metricool. », « Metricool a refusé la musique. »,
     « Metricool a refusé le post : <raison> ».
   - Une tâche du jour est créée, comme pour `signalerEchec`, avec la source
     `metricool_envoi` et une seule alerte ouverte par post.
   - Si le post est arrivé à moitié, `metricool_ref` est quand même posé, pour qu'il puisse
     être corrigé ou retiré.
   - La carte propose « Renvoyer ».
7. **Le suivi** (section 5) fait ensuite passer le post en « publié ».
8. **Réparé** (« Renvoyer », ou une mise à jour confirmée) : la tâche ouverte du post se ferme
   seule.

### Validation client (lot 8) — ajouté pendant le code

Un post « à valider » ou « refusé » d'une marque dont la validation client est active ne part
jamais seul : c'est la règle du lot 8 (`sqlBloqueParValidation`). L'envoi à Metricool la
respecte, sinon `autoPublish` le publierait sans l'accord du client.

- **Validé dans Naya, pas par le client** (Jeanne passe l'avertissement « Continuer quand
  même ») : rien ne part. Le post est validé, `envoi_metricool.attendClient = true`, et la
  carte dit « Validé : il partira dans Metricool dès que le client l'aura validé. »
- **Le client valide** : le passage de 2 minutes l'envoie, comme une validation normale.
- **Trop tard** (moins de 5 minutes avant l'heure, client toujours muet) : échec « Le client ne
  l'a pas validé à temps : il n'est pas parti dans Metricool. », et une tâche. Jamais envoyé
  après l'heure.
- **Déjà dans Metricool, puis renvoyé au client** (modifié dans Naya, ou « Envoyer en
  validation ») : retiré de Metricool jusqu'à son accord, puis renvoyé. Si le retrait échoue,
  la tâche « Retire ce post de Metricool à la main » est créée.
- Dévalidé ou mis à la corbeille pendant l'attente : il n'attend plus rien.

Le bouton « Valider les N posts prêts » appelle la même route post par post : rien à changer
de son côté.

### Formats

| Naya (`post_format` × réseau) | Metricool |
|---|---|
| Instagram : `feed_image`, `carousel` | `instagramData.type = POST` (1 à 10 médias) |
| Instagram : `reel`, `feed_video` | `REEL`, ou `TRIAL_REEL` si « Reel d'essai » (`shareTrialAutomatically: false`) |
| Instagram : `story` | `STORY`, sans texte |
| Facebook : `feed_*`, `carousel`, `text` | `facebookData.type = POST` |
| Facebook : `reel` / `story` | `REEL` / `STORY` |
| LinkedIn (perso ou organisation) | `linkedinData { type: post, publishImagesAsPDF: linkedin_document, documentTitle: titre }` |
| TikTok : vidéo ou images | `tiktokData { privacyOption: PUBLIC_TO_EVERYONE }` |
| YouTube : `short` / vidéo | `youtubeData { type: short ou video, title, privacy: public, madeForKids: false }` |
| Bluesky, Threads | texte et médias, `blueskyData` / `threadsData` vides |
| `article`, « À finir sur le téléphone » | chemin actuel (tâche « Publier ») |

Avec chaque post partent aussi :

- **Premier commentaire** : `firstCommentText`.
- **Texte alternatif** : `mediaAltText`, une entrée par image.
- **Collaborateurs** : `instagramData.collaborators`.
- **Comptes identifiés** : `instagramData.carouselTags` sur la **première image** (clé `"0"`,
  position 0 dans le carrousel), ou sur le Reel (clé `"0"`, sans position). Rien sur une vidéo
  de carrousel, que Metricool refuse. (Décidé pendant le code : la carte ne demande pas sur
  quelle image identifier ; la première suffit au premier usage.)
- **Couverture d'une vidéo** : `videoCoverMilliseconds`, ou `videoThumbnailUrl` si la
  couverture est une image jpg ou png.
- **Nom de l'audio d'origine** : `audioName`.

**Reel d'essai : choix par défaut proposé.**

- Par défaut, un Reel est un Reel classique, montré aux abonnés.
- Sur la carte d'un Reel Instagram, un interrupteur « Reel d'essai » le montre d'abord aux
  seuls non-abonnés. Le partage aux abonnés reste désactivé : c'est Jeanne qui le décide dans
  Instagram.
- La règle de lecture `estReelEssaiNews` reste celle du suivi : elle ne sert qu'aux Reels
  d'essai « Reading Room » programmés hors de Naya.

## 3. Musique d'un Reel

- **Le top.** Le serveur lit le top du jour (page ci-dessus) une fois par jour, au premier
  besoin. Il le garde en mémoire, et le parseur est PUR et testé.
- **Si la page change ou ne répond pas**, le top est vide. La carte dit alors « Le top
  Instagram du jour est illisible : choisis un morceau ou laisse le son du Reel », et le
  Reel part sans musique ajoutée.
- **Proposition.** Naya propose le morceau le mieux classé que le projet n'a pas utilisé
  dans ses Reels depuis 30 jours.
- **Sur la carte.**
  - La carte affiche par exemple « Musique : silly cat — Carpe, sakuracloud (n° 3 du top
    Instagram du jour) ».
  - « Changer » ouvre la liste des 50 morceaux, filtrable, avec l'option « Sans musique ».
  - Le choix est enregistré aussitôt.
- **À la validation**, si rien n'a été choisi, la proposition du jour est enregistrée puis
  envoyée.
- **Envoi** : `audioConfiguration { audioId, audioType: "music", title, displayArtist }`.
- **Confirmation.** Si l'`audioId` relu n'est pas celui envoyé, c'est un échec avec le message
  « Metricool n'a pas gardé la musique ». Cela peut arriver si Metricool refuse un morceau, par
  exemple sur un compte non relié à une page Facebook.

## 4. Changements après l'envoi

Ces règles ne s'appliquent qu'aux posts créés par Naya. Un post envoyé par Naya se reconnaît à
deux choses : il a un `metricool_ref` et son `origine` n'est pas `metricool`.

- **Dévalidé, mis à la corbeille ou supprimé dans Naya : retiré de Metricool.**
  - Naya appelle `DELETE`, puis relit Metricool pour confirmer que le post n'y est plus.
  - Une fois le retrait confirmé, `metricool_ref` et `provider_container_id` sont vidés.
  - Si le retrait échoue, une tâche est créée : « Retire ce post de Metricool à la main : il
    partirait quand même. »
  - Une suppression définitive (`storage.deleteContent`) d'un post encore dans Metricool
    devient une mise à la corbeille. Le retrait suit, et jamais un post orphelin ne part en
    silence.
- **Modifié dans Naya alors qu'il est validé : mis à jour dans Metricool.**
  - Cela arrive par exemple quand le post est glissé dans le calendrier ou modifié par
    `PATCH /api/content/:id`.
  - Naya appelle `PUT` avec le post entier, enregistre le nouvel `id`, puis relit pour
    confirmer, comme à l'envoi.
- **Comment Naya repère un changement.**
  - **Tout de suite** : dans `devaliderPost`, la route de corbeille et `PATCH /api/content/:id`.
  - **En filet** : un passage toutes les 2 minutes (`metricool/envoi/rattrapage.ts`) relit en
    base les posts envoyés et non publiés. Il traite ce qu'un autre chemin a pu changer :
    - un post dévalidé ou à la corbeille est retiré de Metricool ;
    - un post dont l'**empreinte** a changé est mis à jour. L'empreinte est un hachage de ce
      qui part : texte, date, réseau, format, ids des médias, musique, essai, options.
    - un post resté en `uploading` depuis plus de 15 minutes passe en échec, avec le message
      « Envoi interrompu : vérifie dans Metricool qu'il n'y est pas en double. ». Il n'est
      jamais renvoyé seul.
    - un post validé qui attendait le client est envoyé dès que le client l'a validé
      (voir « Validation client », section 2).

## 5. Le suivi

- **Lignes externes.** `lignesExternes` ne lit plus que les lignes d'origine `metricool`. Un
  post envoyé par Naya n'est donc jamais mis à la corbeille, restauré ou « revenu » par le
  suivi.
- **Posts lus dans Metricool.** Avant de planifier, le suivi écarte les posts dont la
  référence ou l'`uuid` appartient à un post envoyé par Naya. Il n'y a donc jamais d'import
  en double.
- **Changement d'id.** Si l'`uuid` est connu mais que l'`id` a changé (le post a été modifié
  dans Metricool), Naya enregistre le nouvel `id`.
- **Sur un post envoyé par Naya, le suivi ne touche que le statut.**
  - `PUBLISHED` → « publié » (`publishedAt`, `status`, `contentStatus`).
  - `ERROR` → échec, avec le message « Metricool n'a pas pu publier : <détail> » et une tâche.
- **Disparu de Metricool.** Un post envoyé par Naya, à venir et dans la fenêtre lue, qui n'est
  plus dans Metricool (ni par son id ni par son uuid) passe en échec avec le message « Il n'est
  plus dans Metricool. », et une tâche est créée. Il ne va jamais à la corbeille. Au-delà de 3
  disparitions en un seul tour, le suivi suspend ces échecs, comme il suspend la corbeille.
- **Rapprochement.** Les candidats excluent les posts déjà envoyés par Naya : un post écrit
  hors de Naya ne « remplace » jamais un post qui est déjà dans Metricool.

## 6. Premier allumage

- **Liste à montrer d'abord.** `GET /api/metricool/envoi/allumage` est en lecture seule et
  marche même avec l'interrupteur éteint (`actif: false` dans la réponse, et l'encadré ne
  montre alors pas de bouton). Il liste ce qui partirait :
  - les posts des projets reliés à une marque ;
  - validés, non publiés, hors corbeille ;
  - prévus dans plus de 10 minutes ;
  - ni article ni « À finir sur le téléphone » ;
  - sans `metricool_ref`.
- **Posts exclus, avec leur raison.** La liste montre aussi les posts écartés :
  - les posts passés ;
  - les posts près desquels se trouve une ligne Metricool du même projet et du même réseau,
    à 48 h près, encore non tranchée (`rapprochement` vide, `en_jugement` ou `a_confirmer`).
    Ils sont probablement déjà programmés à la main. Les posts déjà remplacés sont à la
    corbeille et n'y figurent pas.
  - les posts qu'un refus ou un manque empêche de partir (réseau absent de la marque, vidéo
    manquante…), avec le même message qu'à la validation.
- **Envoi.** `POST /api/metricool/envoi/allumage { ids }` envoie seulement les ids montrés, et
  seulement si l'interrupteur est allumé. Il rend le nombre envoyé et chaque échec.
- **Après l'allumage, la même liste sert.** Un post validé par un autre chemin que l'atelier
  (autoliste, agent) n'est jamais envoyé seul : sa carte dit « Validé, pas encore dans
  Metricool » et il attend dans cette liste.
- **Dans les réglages Metricool**, un encadré affiche « N posts validés partiraient dans
  Metricool », la liste, et le bouton « Les envoyer ».

## 7. Stockage — décidé : une colonne `envoi_metricool` (migration `0077`)

- L'id Metricool : `metricool_ref` (`<id>:<réseau>`), la clé du suivi, unique par utilisatrice.
- L'uuid Metricool : `provider_container_id`, préfixé `mc:`. Le worker OAuth ne lit cette colonne
  que pour les posts `processing` d'Instagram ou TikTok, et un post envoyé par Metricool ne passe
  jamais par cet état.
- L'état : `post_status` (`uploading` pendant l'envoi, `pending` une fois programmé, `failed`,
  `posted`) et `last_error` (le message). `auto_post` reste toujours à `false`.
- Les choix du post et la trace de l'envoi : la nouvelle colonne `content.envoi_metricool`, en
  jsonb nullable. Elle contient la musique, l'essai, les identifications, la marque (`blogId`),
  l'empreinte et la date d'envoi. Type `EnvoiMetricool` dans `shared/envoi-metricool.ts`.
  - On a écarté `video_meta`, qui est réécrit quand une nouvelle vidéo arrive : la musique,
    l'essai et l'empreinte s'y seraient effacés sans bruit.
- Aucune copie de post n'hérite de `envoi_metricool`, de `metricool_ref` ni d'un
  `provider_container_id` qui commence par `mc:`. C'est le rôle de `sansEnvoiMetricool`, et un
  test le prouve.
- **Mise en ligne : la migration `0077` est appliquée en production AVANT le code** (voir
  `MIGRATIONS.md` §27), après une sauvegarde Neon.

## Essais

- **Tests vitest** avec un `fetch` simulé, sans aucun appel réel à Metricool ni à snaplytics.
  Ils couvrent :
  - le corps envoyé, format par format ;
  - la confirmation : réussie, puis avec chaque manque ;
  - le retrait et la mise à jour (changement d'id) ;
  - le suivi : pas de doublon, pas de corbeille, changement d'id par uuid, publication,
    disparition ;
  - le garde du worker ;
  - le parseur du top et le choix du morceau ;
  - la liste d'allumage.
- **Essai local** : PGlite, `NAYA_SANS_TACHES_DE_FOND=1`, et un faux serveur Metricool local
  (adresse de l'API surchargée par `METRICOOL_API_URL`, utilisée seulement si elle pointe vers
  `127.0.0.1`). Quatre captures sont prévues :
  - une carte « Programmé dans Metricool » ;
  - une carte en échec avec son message ;
  - la tâche créée ;
  - le choix de musique d'un Reel.

  Faites le 21 déc. 2026, avec en plus la carte « attend le client » et la liste d'allumage
  (allumé et éteint). Le passage de 2 minutes et un tour du suivi ont tourné sur PGlite avec
  leur vrai SQL : envoi après validation du client, retrait puis renvoi d'un post renvoyé au
  client, « publié » et « erreur » relus dans Metricool.

## À surveiller au premier vrai envoi

Il se fait sur un seul post, d'abord en brouillon Metricool, avec Jeanne. Points à regarder :

- que l'`id` et l'`uuid` sont bien rendus par le `POST` ;
- que Metricool a bien copié les fichiers R2 (taille identique) ;
- que la musique est rendue avec `audioType: music` ;
- que le post n'est pas importé en double au tour de suivi suivant (8 h, 13 h ou 19 h) ;
- qu'une dévalidation retire bien le post de Metricool ;
- sur une marque à validation client : qu'un post « à valider » n'arrive pas dans Metricool
  avant l'accord du client.
