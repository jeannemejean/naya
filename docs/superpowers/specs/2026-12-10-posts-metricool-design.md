# Posts programmés hors de Naya (Metricool) — design

10 déc. 2026. Validé en conversation avec Jeanne (approche A).

## Pourquoi

Jeanne développe parfois des idées hors de Naya (Claude, ChatGPT…), en fait des posts et les
programme directement dans Metricool, pour l'Agence JMD ou pour son compte perso (Jeanne). Ces
posts comptent parmi ce qui va réellement sortir. Souvent, ils **remplacent** un post que Naya
avait prévu et qui lui plaisait moins.

Elle veut deux choses :
1. **Une semaine juste** : Naya voit ces posts, les place dans sa semaine, et quand l'un d'eux
   remplace un post qu'elle avait prévu, elle retire le sien et met celui de Jeanne à sa place.
2. **Que Naya apprenne** la direction prise : ce que Jeanne a préféré à son post.

Elle publie aussi **3 Reels d'essai de news par jour** sur l'Agence (Instagram « Trial reels »,
hashtag **#ReadingRoom**) : ils ne comptent PAS parmi les posts réellement réalisés. Un Reel d'essai
SANS #ReadingRoom est un vrai post et compte. Sur LinkedIn, à partir de maintenant, un seul post
News par semaine (résumé des actualités) : c'est un vrai post, il compte. (Jusqu'au 7 déc., 3 news
LinkedIn par jour sortaient ; Jeanne arrête.)

## Objectifs

- Naya lit les posts Metricool des marques reliées à un projet, trois fois par jour (8 h, 13 h,
  19 h, heure de Paris), sans qu'on le lui demande.
- Chaque post lu devient une ligne `content` marquée « écrit hors de Naya », visible dans la
  semaine (atelier v2), dans le compte des campagnes et pour l'assistant.
- Remplacement : quand un post externe prend la place d'un post Naya (même projet, même réseau,
  ±2 jours, même sujet), Naya met son post à la corbeille (restaurable 30 jours) et le dit à Jeanne.
  En cas de doute, elle demande au lieu d'agir.
- Apprentissage : pour chaque remplacement, Naya compare les deux textes et propose au plus une
  règle de contenu, qui ne s'applique qu'avec l'accord de Jeanne.
- Reels d'essai de news = `instagramData.type === "TRIAL_REEL"` ET texte contenant `#ReadingRoom`
  (insensible à la casse). Dans la suite, « Reel d'essai » désigne toujours ce cas. Ils sont visibles discrètement, jamais comptés,
  jamais rapprochés, jamais source d'apprentissage — et retirés de TOUTES les lectures Metricool
  existantes (relevé, cartes de l'accueil, présence), pour toutes les utilisatrices.

## Non-objectifs

- Écrire dans Metricool (programmer, modifier, supprimer) depuis Naya.
- Modifier un post externe dans Naya : il est en lecture seule (on le modifie dans Metricool).
- Reprendre l'historique : on lit de J-1 à J+14 ; le passé plus ancien n'est pas importé.

## Anti-objectifs (échec même si « ça marche »)

- **Double publication** : Naya ne publie JAMAIS un post externe, par aucun chemin (worker,
  « Publier maintenant », rattrapage).
- Naya supprime un post qu'elle-même voulait garder sans qu'on puisse le récupérer.
- Apprentissage silencieux : aucune règle sans le « oui » de Jeanne.
- Les Reels d'essai gonflent le compte de posts, déclenchent un remplacement ou une règle.
- Naya cesse d'écrire des posts parce qu'elle croit le rythme couvert par les Reels d'essai.

## Contraintes

- API Metricool déjà utilisée : `GET /v2/scheduler/posts` (server/services/metricool/client.ts).
  Une réponse = des posts, chacun avec `id`, `text`, `publicationDate`, `providers[]`
  (`network`, `status` PENDING/PUBLISHED/ERROR…), `media[]`, `instagramData.type`
  (POST, REEL, TRIAL_REEL…), `linkedinData`. Vérifié le 10 déc. sur l'Agence JMD.
- Naya publie elle-même en direct (Graph Instagram/Facebook, API LinkedIn), pas via Metricool :
  tout ce qui est dans Metricool est donc externe. Exception connue : aucune.
- Interrupteur par utilisatrice, comme les autres chantiers : `METRICOOL_SUIVI_USERS`.
- Migration en prod : procédure de CLAUDE.md / MIGRATIONS.md (relue à la main, essai sur copie
  Neon, sauvegarde avant).
- Pas de déploiement pendant un travail de fond (checklist de déploiement).

## Approches considérées

- **A. Lignes `content` marquées (choisie par Jeanne).** Les posts externes vivent dans la même
  table que ceux de Naya : la semaine, l'atelier, le budget des campagnes et l'assistant les voient
  sans travail par écran. Prix : verrouiller la publication (un garde-fou testé).
- B. Table séparée. Aucun risque de publication, mais chaque écran et chaque compte doit fusionner
  deux listes ; un oubli = une semaine fausse. Écartée.
- C. Lecture en direct à l'affichage, sans stockage. Impossible d'archiver, de prévenir ou
  d'apprendre. Écartée.

## Le design

### 1. Lecture Metricool

- `client.ts` : une nouvelle lecture (ou `postsMetricool` élargie) qui garde, par post et par
  réseau : l'id Metricool, le réseau, le statut, la date, le texte, la première image/vidéo,
  le type Instagram (`TRIAL_REEL` ou non) et le format (carrousel, Reel, image, texte).
- Fenêtre : de J-1 à J+14.
- Les Reels d'essai de news (TRIAL_REEL + #ReadingRoom) sont filtrés dès la lecture (`client.ts`), pour tous les usages : le relevé,
  les cartes de l'accueil et la présence cessent de les compter. On garde seulement leur nombre
  par projet et par jour (voir 8). *Choix de Claude : ils sont aujourd'hui comptés partout comme
  des posts, ce qui est déjà l'erreur que Jeanne décrit.*

### 2. Stockage (migration 0076)

- `content.metricool_ref` text, nullable : « `<id Metricool>:<réseau>` ». Index unique
  (user_id, metricool_ref) où non nul.
- `content.origine` : nouvelle valeur `metricool`. Les Reels d'essai ne sont PAS stockés dans
  `content` (une trentaine d'endroits lisent cette table : chacun aurait dû les exclure).
  *Choix de Claude.* Leur nombre par projet et par jour vit dans une petite table
  `reels_essai_jour` (user_id, project_id, jour, nombre), réécrite à chaque tour.
- `content.remplace_content_id` integer nullable (FK content) : le post Naya remplacé.
- `content.rapprochement` text nullable : `fait` | `a_confirmer` | `aucun` (le rapprochement
  n'est tenté qu'une fois par post externe).
- Un post Metricool publié sur plusieurs réseaux = une ligne source (premier réseau) + des
  déclinaisons (`sourceId`) pour les autres, comme les posts de Naya : il compte UNE fois.
  Deux posts Metricool distincts comptent deux fois. *Choix de Claude, par cohérence avec Naya.*
- Ligne créée avec `autoPost=false`, `postStatus` `pending` (ou `posted` si PUBLISHED, avec
  `publishedAt`), `projectId` de la marque reliée, `platform` du réseau, `postFormat` déduit,
  `scheduledFor`, `campaignId` null.

### 3. Synchronisation (planificateur)

- `server/services/metricool/suivi/planificateur.ts`, sur le modèle de communaute/planificateur :
  tic horaire, tour seulement à 8 h, 13 h, 19 h (Paris), verrou `tourEnCours`, cœur PUR testé
  avec des deps.
- Pour chaque utilisatrice active (`METRICOOL_SUIVI_USERS`) et chaque marque reliée à un projet :
  - post nouveau → insertion ;
  - post connu → mise à jour (texte, date, statut, média) ;
  - post futur disparu de Metricool → la ligne externe passe à la corbeille ; s'il avait remplacé
    un post Naya encore à la corbeille et encore à venir, ce post est restauré (`restaurerContenu`)
    et Jeanne est prévenue (« Ton post de mercredi a disparu de Metricool : j'ai remis le mien. »).
    *Choix de Claude : sinon la semaine perd un post.* Un post déplacé (date ou réseau) garde son
    remplacement ; le rapprochement n'est pas refait ;
  - post en erreur côté Metricool → statut `failed` affiché, rien d'autre.
- Une lecture refusée ou illisible ne change rien en base (jamais de suppression sur une panne).

### 4. Verrou de publication

`origine like 'metricool%'` exclu dans : `getDueScheduledContent`, `claimContentForPosting`,
`publierMaintenant` (refus explicite), et toute route qui force `autoPost=true`. Tests dédiés.
Côté client, une carte externe n'a ni bouton Publier ni édition ; un lien « Ouvrir dans Metricool ».

### 5. Rapprochement (remplacement)

Pour chaque post externe nouveau, non-essai :
- Candidats : posts Naya du même projet et du même réseau (chaque marque Metricool est reliée à
  son propre projet : jeanne__md → 16, Agence JMD → 15, Encore Merci → 18 ; vérifié le 10 déc.).
  Si le post Naya a un compte (`socialAccountId`) d'un autre type que le post Metricool (page
  LinkedIn d'entreprise contre profil perso), il n'est pas candidat. *Choix de Claude.* Posts Naya `supprimeLe` null, non publiés, pas en
  cours de publication, `scheduledFor` à ±2 jours.
- 0 candidat → `rapprochement = aucun` (le post s'ajoute simplement à la semaine).
- ≥ 1 candidat → un appel IA (Haiku) juge le sujet : rend le candidat remplacé, ou aucun, avec
  une confiance.
  - Un candidat clair → `mettreALaCorbeille` du post Naya (archive aussi ses tâches non faites),
    `remplace_content_id` posé, `rapprochement = fait`, message à Jeanne via
    `companion_pending_messages` (« J'ai remplacé “…” (mardi) par ton post de mercredi. »,
    lien vers la carte ; « Restaurer » depuis la corbeille).
  - Doute (plusieurs candidats plausibles, confiance faible) → `rapprochement = a_confirmer`.
    La carte externe affiche « Remplace un de mes posts ? » avec les candidats et « Aucun » ;
    un message companion le signale. Le choix applique le même geste que le cas clair.
- Les posts Naya d'une même famille (déclinaisons via `sourceId`) : seul le post du même réseau
  est remplacé.

### 6. Apprentissage

Après chaque remplacement (clair ou confirmé), si `reglesContenuActivesPour(user)` : un appel IA
(Sonnet) compare le post Naya et celui de Jeanne et propose au plus UNE règle générale (ton,
angle, structure, longueur…), ou rien si la différence n'est que le sujet. Proposition via
`proposerHorsConversation(userId, "retenir_regle", { projetId, texte, sens, source: "metricool",
sourceRef: metricool_ref })`. Ajouter `metricool` à l'énumération `source` de l'outil
retenir_regle. La proposition apparaît d'elle-même dans les lignes de l'accueil.

### 7. Comptes et rythme

- Budget de la semaine (`estSource`, campagne/budget/budget.ts) : un post externe non-essai compte
  comme un contenu de la semaine ; un Reel d'essai jamais.
- Rythme de la marque (campagne/rythme.ts) et présence (fil/presence-deps.ts) : même règle.
- Double compte : pour une utilisatrice avec l'interrupteur, la présence (`postsExternes` dans
  fil/presence-deps.ts) et toute lecture en direct qui ajoute les posts Metricool à ceux de
  `content` cessent de les ajouter (ils y sont déjà). Sans interrupteur, rien ne change.
- Conséquence voulue : quand Jeanne programme hors de Naya, Naya écrit moins pour cette semaine.

### 8. Affichage

- Atelier v2 (`PostBoard`, CarteBoard) : pastille « écrit hors de Naya » (modèle : la puce
  « Essai »), carte en lecture seule.
- Reels d'essai : une seule ligne discrète par jour, « 3 Reels d'essai », lue dans
  `reels_essai_jour` ; pas de carte, pas de détail.
- Assistant : `consulter_metricool` et le contexte de session distinguent posts externes et
  Reels d'essai ; la consigne contenu/campagnes (REGLES_AGENT) dit que les Reels d'essai ne
  comptent pas.

### 9. Mémoire à corriger (geste ponctuel, hors code)

Le souvenir « Compte JMD (agence) : automatisation existante génère 3 posts/jour d'actualités
secteur + flashs news — c'est le socle suffisant, ne pas surcharger par-dessus » est faux.
Nouveau texte à valider par Jeanne avant écriture : « Agence JMD : 3 Reels d'essai de news par
jour sur Instagram (#ReadingRoom) ; ils ne comptent pas dans les posts réellement publiés et ne
remplacent pas le rythme de contenu. Sur LinkedIn, un post News par semaine qui résume
l'actualité, et qui compte comme un vrai post. » Le souvenir « Publie 3 news/jour sur Instagram et LinkedIn » est corrigé
de même.

## Mise en route

1. Migration 0076 (essai sur copie Neon, puis prod, avant le push).
2. Push avec `METRICOOL_SUIVI_USERS` vide : rien ne bouge.
3. Avec l'accord de Jeanne, interrupteur posé pour elle ; premier tour lancé à la main et
   relu (posts importés, remplacements, messages) avant de laisser tourner.
Retour arrière : vider l'interrupteur ; les posts remplacés se restaurent depuis la corbeille.

## Laissé au constructeur

Noms de fichiers et de fonctions ; forme exacte du prompt du juge et de la règle ; seuil de
confiance ; déduction du `postFormat` depuis Metricool ; libellés i18n (fr + en).
