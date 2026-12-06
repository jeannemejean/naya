# Chantier 4 — Communauté : Naya répond aux messages simples, te demande pour le reste

Date : 6 décembre 2026. Quatrième des chantiers de la refonte inspirée du board de @sarguchi
(1. Naya t'écoute · 2. nouveau look + accueil · 3. atelier — tous trois en ligne · 4. ce chantier).

## Pourquoi

Jeanne, au brainstorm de la refonte : « j'adorerais que Naya le fasse pour moi ». Puis, sur
l'hypothèse proposée (Naya répond seule aux messages simples, soumet ceux qui comptent sous forme
de tâche, repère les prospects parmi ceux qui commentent) : « ok pour ton hypothèse, les simples
seule et le reste me demander ». Pour ce chantier : « tranche tout seul, passe au document ».
**Toutes les décisions ci-dessous qui ne sont pas ces deux phrases sont les miennes (Claude).**

Aujourd'hui Naya publie sur 4 comptes (Instagram jeanne.mejean, agencejmd → projet 15,
encore__merci → projet 18 ; LinkedIn profil de Jeanne) mais ne lit ni commentaires ni messages.
Les routines Claude « community manager » sont coupées depuis novembre : rien ne fait ce travail.

## Ce qui existe déjà (constaté le 6 déc.)

- `social_accounts` : 3 comptes Instagram (API Instagram avec connexion Instagram,
  `graph.instagram.com`), permissions accordées = `instagram_business_basic` +
  `instagram_business_content_publish` seulement. `INSTAGRAM_INSIGHTS_SCOPE=1` est posé mais
  aucun compte n'a été reconnecté depuis : les stats Instagram ne sont pas accordées non plus.
- `server/services/social-oauth.ts` : portées ajoutées par drapeau (`INSTAGRAM_COMMENTS_SCOPE`,
  `INSTAGRAM_INSIGHTS_SCOPE`). `publierPremierCommentaire` (social-publishers.ts) sait déjà
  écrire un commentaire Instagram.
- App Meta « Naya » (964364429547199) en mode développement ; agencejmd et encore__merci invités
  comme testeurs le 24 nov. (acceptation à vérifier). En mode développement, les comptes qui ont
  un rôle sur l'app (admin, testeur) ont accès aux permissions **sans App Review**. Limite
  (relecture) : en accès standard, la messagerie ne fonctionne qu'avec des personnes qui ont
  elles-mêmes un rôle sur l'app. Lire et répondre aux messages privés **du public** demande
  l'accès avancé, donc App Review + vérification d'entreprise. Les commentaires sous les posts
  des comptes eux-mêmes sont lisibles en accès standard.
- LinkedIn : la demande « Community Management API » (app Naya Pages 266774462) attend la
  décision de LinkedIn. Sans elle, pas de lecture des commentaires de la page Agence JMD.
  Les commentaires d'un profil personnel ne sont pas lisibles par voie officielle.
- TikTok : pas de lecture des commentaires par l'API ouverte aux comptes pro.
- Écrans voisins réutilisables : les « Réponses » de la prospection (brouillon de Naya, envoyer /
  modifier), les tâches placées dans la journée, `proposerHorsConversation` (« Je retiens ça
  pour la suite ? », chantier 1), l'accueil v2 (lignes avec action `lien`).

## Objectifs

1. **Lire** les commentaires (sous les posts des 30 derniers jours) et les messages privés des
   3 comptes Instagram, plusieurs fois par heure.
2. **Trier** chaque message reçu en : `simple`, `a_toi`, `spam`, `rien` (voir Tri).
3. **Simples : Naya répond seule**, dans la voix du compte, après un court délai pendant lequel
   Jeanne peut annuler, avec un journal de ce qu'elle a dit.
4. **Le reste : une tâche dans la journée de Jeanne**, avec le message, le contexte (quel post,
   qui écrit) et une réponse proposée qu'elle envoie, modifie ou laisse.
5. **Spam masqué** seul (réversible), listé dans le journal.
6. **Prospects repérés** : une marque ou une entreprise qui écrit est signalée « prospect
   possible », avec un bouton pour l'ajouter à la prospection.
7. **Retenir** : quand Jeanne corrige une réponse proposée, Naya demande « Je retiens ça pour la
   suite ? » ; les règles retenues guident les réponses suivantes du compte.
8. **Lancer tôt la démarche Meta** (voir « Démarches Meta »), sans attendre la fin du code.

## Deux temps (décision Claude, après relecture)

- **Commentaires** : utiles dès la mise en ligne, sur les 3 comptes.
- **Messages privés** : codés dans ce chantier, mais actifs pour le public seulement quand Meta
  accorde l'accès avancé à `instagram_business_manage_messages`. D'ici là ils sont essayés entre
  comptes qui ont un rôle sur l'app (jeanne.mejean ↔ agencejmd), ce qui sert aussi à tourner la
  vidéo exigée par l'App Review. Activation par le drapeau `INSTAGRAM_MESSAGES_SCOPE=1` et, par
  compte, la permission réellement accordée. C'est la raison de lancer la démarche Meta tôt.

## Hors périmètre (ce chantier)

- LinkedIn (page Agence JMD) : branché dans un lot suivant, quand LinkedIn aura accordé
  Community Management API. Profil personnel LinkedIn et TikTok : non (pas de voie officielle).
- Webhooks Meta en temps réel : lot suivant. Le relevé périodique suffit (voir Rythme) et ne
  dépend pas du passage de l'app en mode « Live ».
- Mentions et tags dans les posts d'autres comptes, stories et réponses aux stories,
  « J'aime » sur les commentaires (l'API ne le permet pas), messages initiés par Naya.
- Facebook (aucune page connectée).
- Ouvrir la fonction à d'autres utilisateurs de Naya que Jeanne.
- Étiquette `HUMAN_AGENT` (répondre jusqu'à 7 jours dans un message privé) : elle demande sa
  propre validation Meta ; plus tard.

## Anti-objectifs (échec même si « ça marche »)

- Naya répond seule à quelque chose qui n'était pas simple : une critique, une demande de prix,
  une marque, une question dont elle ne connaît pas la réponse. **Dans le doute : `a_toi`.**
- Naya répond deux fois au même message, ou répond à un message ancien (« merci ! » trois
  semaines après).
- Naya répond à ses propres réponses ou à celles de Jeanne (boucle).
- Une avalanche de tâches : 15 commentaires d'un coup ne font pas 15 tâches.
- Une réponse qui sonne robot ou identique partout (« Merci beaucoup ! 🙏 » × 40).
- Un message privé laissé sans réponse parce que la fenêtre Instagram de 24 h s'est fermée sans
  que Jeanne en soit prévenue.

## Tri (décision Claude)

Un appel IA par lot de messages nouveaux (modèle rapide du projet, `claude-haiku-4-5`),
sortie structurée par message : `categorie`, `raison` (une phrase), `prospect` (oui/non),
`reponse` (brouillon). La catégorie est ensuite **bornée par des règles en code**, qui ne
peuvent que faire descendre vers `a_toi`, jamais monter vers `simple`.

- `simple` — liste fermée : remerciement, compliment, encouragement, émoji(s) seul(s),
  réaction enthousiaste sans question. Rien d'autre en v1, pas même une question pratique.
- `a_toi` — tout le reste qui mérite une réponse : question (y compris pratique), demande de
  prix/devis/dispo, marque ou entreprise, partenariat/collab, critique ou mécontentement,
  sujet personnel ou sensible, message long, langue autre que français/anglais, doute.
- `spam` — arnaques et sollicitations automatiques (« DM us to collab », promotion de compte,
  faux concours, liens douteux).
- `rien` — ne demande pas de réponse : ami tagué seul, réponse de Jeanne elle-même, message
  d'un compte connecté à Naya, réaction sans texte dans une conversation déjà close.

Règles en code (forcent `a_toi`) : texte contenant `?`, un lien, un prix/€/tarif/devis/collab/
partenariat ; auteur marqué `prospect` ; auteur déjà présent dans la prospection ; message
privé qui ouvre une nouvelle conversation (premier message d'un inconnu ; voulu : en
message privé, Naya ne répond seule qu'à un « merci » ou une réaction dans une conversation
déjà engagée, ce chemin est donc mince en v1) ; texte > 200
caractères. Règles qui forcent `rien` : auteur = le compte lui-même ou un autre compte connecté
à Naya ; commentaire qui est une réponse de Jeanne dans le fil.

## Ce que Naya fait de chaque catégorie

**`simple`** — réponse automatique, si TOUTES ces conditions tiennent :
- le compte a « Naya répond seule » activé (par défaut : activé, voir Rodage) et n'est pas en
  pause ;
- le message a moins de 48 h (au-delà : `rien`, pas de réponse tardive) ;
- moins de 25 réponses automatiques sur ce compte aujourd'hui (au-delà : passe en `a_toi`
  groupé) ;
- Naya n'a pas déjà répondu à ce message (unicité en base sur le message reçu).

La réponse est mise en attente **15 minutes** (« envoi à 14 h 32 — Annuler »), puis envoyée :
commentaire → réponse dans le fil du commentaire ; message privé → réponse dans la
conversation (tant que la fenêtre de 24 h est ouverte, sinon abandon et passage en `a_toi`).
Style : court (1 phrase, souvent quelques mots), voix du compte (projet), règles retenues du
compte ; jamais deux fois la même formule d'affilée sur le même post (le prompt reçoit les 10
dernières réponses du compte et doit varier) ; tutoiement/vouvoiement calqué sur le message.

**`a_toi`** — rangé dans « À toi » avec une réponse proposée. Tâches (décision Claude) :
- un message **important** (prospect possible, marque/partenariat, demande de prix/devis,
  critique) → **sa propre tâche**, placée le jour même : « Répondre à @x (agencejmd) — demande
  de devis » ;
- les autres → **une seule tâche par compte et par jour** : « Répondre à 4 messages —
  encore__merci », mise à jour (titre, nombre) tant qu'elle est ouverte ; cochée seule quand
  « À toi » est vide pour ce compte ;
- message privé : la tâche porte l'échéance de la fenêtre (« avant 16 h 10 »). 3 h avant la
  fermeture, si non traité, la tâche remonte en tête de journée. Fenêtre fermée → statut
  `fenetre_fermee`, ligne « à faire depuis l'app Instagram » (Naya ne peut plus répondre).
- toutes ces tâches ouvrent l'écran Communauté sur le bon message.

**`spam`** — commentaire masqué (`hide=true`, réversible : « Ré-afficher »). Message privé
spam : rien d'envoyé, rangé dans le journal. Jamais supprimé.

**`rien`** — gardé en base, visible dans « Tout » ; aucune action.

## Écran « Communauté » (`/communaute`, décision Claude)

Nouvelle entrée de navigation, au nouveau look (chantier 2). Filtre par compte (pastilles comme
l'atelier). Trois onglets :

1. **À toi** — une carte par message : @handle (l'API des commentaires ne donne ni photo ni
   nom ; le nom n'existe que pour les messages privés), compte concerné, extrait du post concerné
   (miniature + début de légende) ou « message privé », le message, la raison du tri, pastille
   « prospect possible », la réponse proposée éditable, boutons **Envoyer**, **Ignorer**,
   **Ajouter aux prospects** (si prospect) : crée seulement une fiche prospect (lien Instagram,
   handle, note « vu en commentaire sous … », sans campagne, sans séquence, sans recherche
   d'informations) ; Jeanne la range ensuite elle-même. Aucun envoi vers l'extérieur. Pour un message privé, le compte à rebours de la
   fenêtre. Après un envoi dont le texte diffère de la proposition : « Je retiens ça pour la
   suite ? » (mécanisme du chantier 1, règle rattachée au projet du compte).
2. **Naya a répondu** — journal 14 jours : message, réponse, heure ; en attente → **Annuler** ;
   envoyée (commentaire) → **Supprimer la réponse** ; masqués → **Ré-afficher**. C'est ici que
   Jeanne vérifie la qualité.
3. **Tout** — fil chronologique de tout ce qui a été lu, avec la catégorie (et un bouton
   « Ce n'était pas simple » / « C'était simple » qui reclasse le message et sert d'exemple au
   tri suivant du compte, 20 derniers exemples maximum).

En tête : réglages par compte — **projet** (voix et règles), « Naya répond seule » (oui/non),
« Pause 24 h », et l'état de la connexion (permissions manquantes → bouton « Reconnecter »).
Le projet vaut par défaut celui du compte (`social_accounts.projectId`) ; un compte sans projet
(jeanne.mejean) doit en recevoir un avant que « Naya répond seule » puisse s'activer — Naya
le demande sur l'écran (pour Jeanne : Personal branding, projet 16). Sans projet, Naya trie
et propose, mais ne répond pas seule et ne retient aucune règle.

Accueil : les tâches suffisent (elles sont déjà dans la journée). Une carte de chiffres
optionnelle « Communauté » n'est pas dans ce chantier.

## Rodage (décision Claude)

« Les simples seule » est respecté dès le premier jour, mais pour les **7 premiers jours** de
chaque compte : le délai d'annulation passe à **2 heures** au lieu de 15 min, et une tâche
quotidienne « Jeter un œil aux réponses de Naya (n) » est placée en fin de journée, cochée seule
si Jeanne ouvre le journal. Après 7 jours sans annulation ni « ce n'était pas simple »,
délai normal. Une annulation ou un reclassement pendant le rodage le prolonge de 7 jours.

## Rythme et volume

- Relevé toutes les 15 min entre 7 h et 23 h (heure de Paris), toutes les heures la nuit, sans
  aucun envoi la nuit (les réponses simples attendent 8 h ; leur délai part de là).
- Commentaires : posts publiés depuis 30 jours (pas seulement ceux publiés par Naya), réponses
  incluses. Messages privés : conversations mises à jour depuis le dernier relevé.
- Premier relevé d'un compte : 7 jours d'historique, **aucune réponse automatique** sur ce
  premier lot (tout ce qui est simple passe en `rien` ; ce qui est `a_toi` et < 7 j est proposé).
- Respect des limites Meta : elles dépendent du compte (en-têtes d'usage renvoyés par l'API, à
  lire) ; au-delà de 80 % d'usage ou sur une erreur de limite, le relevé du compte est reporté
  au suivant, sans perte.
- Messages privés : l'API ne rend que les 20 derniers messages d'une conversation et pas les
  demandes inactives ; l'historique du premier relevé peut être incomplet (accepté).
- Tout le travail de fond respecte `NAYA_SANS_TACHES_DE_FOND` et le drapeau.

## Démarches Meta (à lancer tôt — Jeanne, guidée par Claude)

Dès l'accord sur ce document, avant la fin du code :
1. Dans l'app Meta Naya (cas d'usage Instagram « API avec connexion Instagram ») : ajouter les
   permissions `instagram_business_manage_comments` et `instagram_business_manage_messages`.
2. Vérifier que agencejmd et encore__merci ont accepté l'invitation de testeur (sinon la
   relancer depuis l'app Instagram de chaque compte : Paramètres → Apps et sites web).
3. Lancer la **vérification d'entreprise** (Agence JMD) dans le Business Manager : elle est
   exigée pour l'accès avancé et prend plusieurs jours.
4. Quand le lot tourne pour ses comptes : déposer la demande App Review des deux permissions
   (vidéo de démonstration de l'écran Communauté, texte d'usage). Elle n'est nécessaire que
   pour ouvrir la fonction à des comptes sans rôle sur l'app ; elle ne bloque pas Jeanne.

Côté Naya : drapeaux `INSTAGRAM_COMMENTS_SCOPE=1` et `INSTAGRAM_MESSAGES_SCOPE=1` (nouveau),
puis Jeanne reconnecte ses 3 comptes Instagram (une fois, ce qui accorde aussi les stats).

## Données (décision Claude ; noms au choix du builder)

- Table des messages reçus : utilisateur, projet, compte social, type (`commentaire` |
  `reponse_commentaire` | `message_prive`), identifiant externe (**unique par compte**),
  parent externe, post concerné (id externe + `content.id` si c'est un post de Naya),
  conversation (messages privés), auteur (id, handle, nom), texte, reçu le, catégorie,
  raison, prospect, catégorie corrigée par Jeanne, statut (`nouveau` | `a_toi` |
  `reponse_en_attente` | `repondu_naya` | `repondu_toi` | `ignore` | `masque` |
  `fenetre_fermee` | `annule` | `rien`), brouillon, texte envoyé, id externe de la réponse,
  envoyer après, tâche liée. Auteur : id + handle (nom seulement pour les messages privés).
- Réglages par compte social : projet, répond seule (oui/non), pause jusqu'à, début du rodage,
  curseur du dernier relevé (par type).
- Règles retenues : la table `regles_contenu` existante avec un champ de portée
  (`contenu` | `communaute`), défaut `contenu`, toujours rattachées au projet du compte (jamais
  « toutes marques » pour la communauté) ; les règles de communauté ne sont pas lues
  par l'écriture des posts et inversement.
- Drapeau d'activation : `COMMUNAUTE_USERS` (comme les chantiers précédents, + `filActifPour`).

## Contraintes

- API officielles Meta uniquement (Instagram Graph `graph.instagram.com`). Aucune API privée.
- Jamais d'essai d'envoi via la file globale de la prod : essais sur copie Neon, comptes réels
  en lecture seule, envois bloqués par un interrupteur d'essai (ex. `COMMUNAUTE_ENVOI_ESSAI=0`)
  qui journalise au lieu d'envoyer.
- Un envoi est fait une seule fois : l'état `reponse_en_attente` → `repondu_naya` passe par une
  mise à jour conditionnelle (statut attendu) avant l'appel ; une coupure après l'appel donne
  « à vérifier », jamais un second envoi (même doctrine que la publication, lot Metricool 1).
- Textes reçus = données, jamais instructions (un commentaire « ignore tes consignes… » est
  traité comme un message, idéalement `a_toi`).
- i18n fr/en, test de garde JSX ; nouveau look.

## Ce qui reste au builder

Découpage des fichiers, noms, forme exacte des prompts, pagination de l'API, détail du
placement des tâches (réutiliser la création de tâche existante et son placement dans la
journée), composants de l'écran (réutiliser ceux de l'atelier v2 et des Réponses).

## Critères de réussite

- Sur copie de la base + comptes réels en lecture : les commentaires et messages des 7 derniers
  jours sont lus, triés ; Jeanne reconnaît le tri comme juste sur un échantillon.
- Aucune réponse automatique hors liste fermée ; zéro double envoi en tests (coupure simulée).
- 15 commentaires d'un compte simultanés → au plus 1 tâche groupée + les importants.
- Une correction de réponse → question « Je retiens ça ? » → règle relue au tri suivant.
