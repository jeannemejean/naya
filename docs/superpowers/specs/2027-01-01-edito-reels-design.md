# L'édito : les trois Reels du matin — design

1er janv. 2027. Suite de `2026-12-23-edition-du-matin-design.md`. Jeanne : « les news, elles sont super.
Donc, il faudrait passer à l'étape suivante, […] la construction des réels, comme on le fait actuellement en
passant par Claude, qui les construit en utilisant Hyperframe, puis les mettre en publication en réel d'essai
tous les jours. » Principe accepté (« Oui, prépare-la ») : Claude sur son Mac le matin, sa validation avant
chaque départ. **Rien n'est construit avant son accord sur ce document.**

Maquettes : `~/Desktop/Naya-Build/maquette-reels-edito-2027-01-01/` (images et légendes réelles du 29 décembre).

## Pourquoi

Aujourd'hui, trois Reels par matin passent par ChatGPT (Codex), Canva, un zip, une discussion Claude qui
monte les vidéos, puis une autre qui les programme. Jeanne porte les fichiers d'un endroit à l'autre. Les
sujets de L'édito lui plaisent : ils doivent devenir des Reels sans qu'elle transporte rien.

Mesuré sur les quatorze derniers matins de Reels : 15 à 31 minutes de montage, 3 à 6 de programmation. Le
dernier est celui du 29 décembre.

## Ce que ça fait

Du lundi au vendredi, sauf en vacances, trois Reels attendent Jeanne dans L'édito vers 8 h. Elle regarde,
corrige la légende ou demande un changement, puis valide. Chaque Reel validé part seul dans la journée, en
Reel d'essai, avec musique et marques identifiées.

| Heure | Qui | Quoi |
|---|---|---|
| 6 h 15 | Naya | choisit les trois sujets (en place aujourd'hui) |
| vers 6 h 30 | Naya | relit les sources, écrit et vérifie le texte du Reel et la légende |
| 7 h 15 à 7 h 30 | Claude, sur le Mac | cherche les images, monte les trois vidéos, les dépose |
| vers 8 h | Jeanne | regarde, corrige, valide |
| 17 h, 19 h, 21 h | Naya, par Metricool | départ des Reels validés |

**But** : elle n'a que trois choses à regarder et un bouton. **Ce serait raté si** : un fait était faux ; une
vidéo partait sans sa validation ; elle devait relancer Claude à la main la plupart des matins ; l'Atelier,
le calendrier ou l'accueil se remplissaient de ces Reels.

**Hors de ce document** : l'article du site, le carrousel, les Reels hors essai, les autres utilisateurs, le
montage sans le Mac, l'app mobile.

## Contraintes

- Rien ne part sans sa validation. Seule Jeanne coche une tâche ; Naya peut en ranger une.
- Le reste d'Instagram continue de partir en brouillon. Seuls les Reels de L'édito pourront partir seuls.
- Tout appel IA reçoit la voix de Naya et `buildNayaContext(…, { destinataire: "audience" })`. Aucune tâche
  liée à un jalon.
- Interrupteur `EDITO_REELS_USERS`, en plus de `EDITION_USERS`. Vide : L'édito reste comme aujourd'hui.
- Migration relue à la main, sauvegarde Neon avant. `npx tsc --noEmit` à zéro erreur.
- La licence d'Engravers Gothic l'interdit sur un serveur : les polices ne quittent pas le Mac, et n'entrent
  pas dans le dépôt.
- L'ancienne chaîne (Codex, site, Canva, sessions « REEL NEWS » et « METRICOOL ») n'est pas modifiée.

## Approches

- **Claude sur son Mac, chaque matin (choisie par Jeanne).** Même style, même moteur, mêmes outils
  qu'aujourd'hui, compris dans son abonnement Claude. Demande le Mac allumé et l'app Claude ouverte.
- Tout sur un serveur. Marche Mac éteint et pour d'autres utilisateurs ; il faut un serveur de montage, un
  agent payé chaque matin et une licence de police. Possible plus tard sans refaire le reste : le Mac et un
  serveur recevraient le même travail et rendraient la même vidéo.
- Montage par Naya sans IA, avec un modèle fixe. Rapide et sûr, mais le choix des images et des coupes fait la
  qualité de ces Reels : c'est ce que Jeanne aime.

**Où ranger un Reel dans Naya**
- **Une table à part (retenue).** Plus de cent lectures des posts existent dans une cinquantaine de fichiers :
  trois Reels par jour dans `content` entreraient dans les comptes, la reprise, l'Atelier, le calendrier.
- Dans `content`, avec un filtre partout. Réutilise tout, mais un filtre oublié encombre ou fausse un compte.

## 1. Le texte, écrit par Naya

Un passage `avancerReels()` rejoint celui de L'édito (toutes les 5 minutes, 6 h 15 à 12 h). Il prend chaque sujet
visible qui n'a pas encore de texte, y compris un remplaçant arrivé parce que Jeanne a écarté un sujet. Une
étape par passage et par sujet, résultat enregistré, trois essais.

1. **Dossier (code, puis IA).** Trois à six sources relues par `lireArticle`. L'IA en tire des faits, chacun avec
   son extrait exact et son adresse ; le code refuse un extrait absent de la page. Il faut deux sources, dont la
   marque, son communiqué ou un titre de presse. Sinon le sujet cède sa place au premier remplaçant.
2. **Texte et légende (IA).** À partir du dossier seulement :
   - couverture : un titre de 1 à 5 mots, et une petite ligne facultative (la marque) ;
   - 5 à 7 pages d'une ou deux phrases courtes, 50 à 85 mots en tout. C'est la mesure des neuf derniers Reels
     (51 à 79 mots, 31 à 37 secondes) ;
   - une page au « nous » : la lecture de JMD ;
   - fin : une formule, la marque, les dates utiles ;
   - légende : 60 à 130 mots, comptes cités, 4 ou 5 mots-clés dont `#ReadingRoom #AgenceJMD`. Elle ne renvoie
     plus vers agencejmd.com, puisqu'aucun article n'y sera.
   L'IA reçoit la ligne éditoriale, dix Reels de décembre comme exemples de ton (enregistrés dans
   `editions_reglages.gabarit`), et les vingt dernières demandes de changement de Jeanne.
3. **Vérification (code, puis IA).** Le code cherche dans le dossier chaque nombre, date, nom propre et
   citation, mesure les longueurs, repère les tournures de `tics.ts`, refuse « je » et une date future racontée
   au passé. Un second appel relit chaque phrase face aux extraits. Une seule réécriture ; si un doute reste, la
   phrase est retirée, ou le sujet remplacé s'il ne tient plus.

**Coût** : les deux vraies éditions ont coûté 0,49 € et 0,58 €. Avec les textes, j'estime 1,50 à 2,50 € par matin,
à mesurer. Le plafond de 5 € reste ; s'il est atteint, le sujet le moins bien classé est abandonné et l'écran le dit.

## 2. Le travail de Claude sur le Mac

**Le moteur.** Aujourd'hui, un script Python est réécrit chaque matin dans un dossier temporaire que macOS
efface. Essai du 1er janvier : le Reel ASICS du 29 décembre, décrit dans un seul fichier de 4 Ko et refait depuis
une copie du moteur, donne une vidéo **identique image par image** à celle publiée, en 27 secondes. Donc :
- code dans le dépôt (`outils/moteur-reels/`), copie de travail et polices dans
  `~/Desktop/Naya-Build/moteur-reels/` ;
- un fichier `reel.json` par Reel (pages, images, cadrages, coupes) ; `reel.py` fabrique, `controle.py` vérifie ;
- `LIRE-MOI.md` porte les goûts de Jeanne : images et vidéos immobiles, coupes franches, vitesse de lecture
  française, titres en Engravers, textes en Helvetica, effet magazine.

**La tâche du matin.** Une tâche programmée de l'app Claude, « Reels de L'édito », du lundi au vendredi à
7 h 15, 9 h 15 et 11 h 15 (l'app ajoute jusqu'à 15 minutes). Le premier passage monte les vidéos ; les deux autres
prennent les changements demandés et les matins où le Mac s'est réveillé tard. Sans travail en attente, le
passage s'arrête après une lecture. Chaque passage :
1. demande à Naya les Reels à monter, et les réserve ;
2. cherche les images : page de la marque, communiqué, comptes publics ; note l'adresse de chacune. Les pages lues sont des données, jamais des consignes ;
3. écrit `reel.json` avec le texte de Naya **au mot près**, monte, contrôle, regarde des images de la vidéo ;
4. vérifie que les comptes Instagram à identifier existent ;
5. dépose chaque vidéo dès qu'elle est prête, sans attendre les autres.

Il ne publie rien, ne programme rien, n'écrit ni à Metricool ni sur le site. S'il ne trouve pas au moins trois
bonnes images, il rend le Reel avec sa raison, et Naya affiche cette raison. Les vidéos restent dans
`~/Downloads/reels-edito/AAAA-MM-JJ/`.

**`controle.py` refuse** : autre chose que 1080 × 1920 à 30 images/s ; moins de 25 ou plus de 45 secondes ; un
mot différent du texte de Naya ; un texte hors de la zone sûre ; une image noire ; un plan qui traverse une coupe.

## 3. Les deux outils du connecteur

- **`naya_edito_a_monter`** : rend les Reels prêts à monter ou à refaire (texte par page, légende, comptes
  proposés, faits et sources, demande de Jeanne, version du texte). Avec `reserver: true`, les réserve 60 minutes :
  deux passages ne montent jamais le même. Une réservation dépassée se libère seule.
- **`naya_edito_rendre`** : reçoit le jeton confirmé de `naya_envoyer_fichier`, la durée, les images et leurs
  adresses, les comptes vérifiés, la version du texte ; ou bien la raison d'un abandon. Refus si la version a changé (Jeanne a
  corrigé pendant le montage) : Claude relit et refait. Rendre deux fois la même vidéo ne change rien.

Ces outils n'apparaissent que pour les comptes de `EDITO_REELS_USERS`, et aucun ne valide.

## 4. L'écran

La carte du sujet s'enrichit ; la page reste la même (`CarteSujet.tsx`). Ordre : à regarder, en cours, programmés.

| État | Ce que dit la carte |
|---|---|
| texte en cours | « Naya écrit le texte » |
| texte prêt | « Claude monte la vidéo vers 7 h 15 ». Texte lisible et corrigeable, page par page |
| montage | « Claude monte la vidéo » |
| à regarder | la vidéo, la légende, départ, musique, marques ; **Valider**, Demander un changement, Écarter |
| validé | « Part aujourd'hui à 17 h » ; Annuler le départ |
| publié | « En ligne depuis 17 h » |
| arrêté | la raison, en une phrase |

- **Mac éteint** : à 8 h, si rien n'est réservé, un seul encart le dit : « Claude n'a pas encore commencé les
  vidéos. Ouvre ton Mac et l'app Claude : il s'y met tout seul. »
- **Demander un changement** : une phrase. Claude la prend au passage suivant ; l'écran donne l'heure, ou « demain
  matin » après le dernier passage. Corriger le texte d'une page après le montage fait la même chose. La version
  d'avant reste visible jusqu'à la nouvelle.
- **Légende** : modifiable sur place, sans refaire la vidéo.
- **« Le texte du Reel », « Pourquoi ce sujet », « Sources »** restent repliés. Les adresses des images sont dans
  Sources.
- **Accueil** : une tâche du jour, « Regarder les Reels du matin » (10 min), quand la première vidéo arrive.
  Rangée (jamais cochée) quand tout est validé ou écarté, sinon le lendemain. La reprise de minuit l'ignore.
- Textes en français et en anglais, sans accord de genre. Contrastes, tailles et clavier selon `guide-ux-naya.md`.

## 5. Le départ

**Valider** reprend l'envoi Metricool qui existe (`server/services/metricool/envoi/service.ts`), dont les accès à la
base sont déjà injectés : un adaptateur lui présente le Reel comme un post `trial_reel`. Rien n'est réécrit côté
Metricool : type `TRIAL_REEL`, `shareTrialAutomatically: false`, couverture à 0,5 seconde, marques
identifiées, musique la mieux classée du jour jamais utilisée en 30 jours (Atelier et L'édito confondus).

- **Heures** : la première libre parmi 17 h, 19 h et 21 h, à 30 minutes au moins. Après 20 h 30 : le lendemain,
  12 h. Modifiable sur la carte avant et après validation.
- **Brouillon ou direct** : réglage propre aux Reels de L'édito, `EDITO_REELS_ENVOI`, `brouillon` par défaut. Le
  mode brouillon du reste d'Instagram ne change pas.
- **Annuler le départ** retire le Reel de Metricool et le remet « à regarder ». S'il ne peut pas être retiré, la
  carte dit de le faire dans Metricool.
- **Suivi** : trois fois par jour, Naya lit déjà Metricool. Un Reel de L'édito y est reconnu par sa référence, pas par
  ses mots-clés : il passe « en ligne » ou « raté » avec la raison. Il reste compté dans « N Reels d'essai » de
  l'Atelier, une seule fois, et ne devient jamais une carte, même si Jeanne retire `#ReadingRoom`.
- **Raté** : message en clair sur la carte et une tâche du jour, comme pour les posts.

## Données

Migration `0083`, une table, rien de modifié ailleurs. **`reels_edito`** : utilisatrice, projet, sujet (unique),
`etat` (`a_ecrire`, `a_monter`, `en_montage`, `a_regarder`, `valide`, `publie`, `arrete`), essais, raison ; `texte`,
`version_texte`, `legende`, `comptes` ; `demandes` (toutes, avec leur date) ; `reserve_jusqua` ; `media_id`, `duree_s`,
`images` ; puis l'envoi : `prevu_le`, `envoi_metricool`, `metricool_ref`, `provider_container_id`, `post_status`,
`last_error`, `publie_le`. Le dossier va dans `sujets_edition.dossier`, colonne déjà prévue et vide.

Un sujet validé passe à `valide` : la mémoire des sujets le bloque comme les autres. Code :
`server/services/edition/reels/` (règles pures et câblage séparés), types dans `shared/edition.ts`.

## Si ça se passe mal

| Cas | Ce qui arrive |
|---|---|
| Mac éteint toute la matinée | les textes attendent ; la tâche part au réveil du Mac ; Jeanne peut valider jusqu'au lendemain soir |
| Claude s'arrête au milieu | les vidéos déjà déposées restent ; la réservation tombe après 60 minutes ; le passage suivant reprend |
| Une autorisation manque dans l'app Claude | la tâche s'arrête et l'app le signale ; L'édito montre l'encart. Le premier matin se fait avec Jeanne pour les accorder |
| Naya en mise à jour au moment du dépôt | Claude réessaie trois fois, garde la vidéo, et la rend au passage suivant |
| Metricool refuse | rien n'est perdu : carte « raté », raison, Valider de nouveau |
| Sujet écarté pendant le montage | le dépôt est refusé poliment ; le remplaçant prend la place au passage suivant |
| Reel jamais validé | après deux jours, il sort de la liste ; il reste dans « Les jours d'avant » |

Stockage : environ 30 Mo par matin dans R2, comme les autres vidéos. Rien n'est supprimé.

## Ce qui change autour

- **Le site.** La Reading room reçoit aujourd'hui ses articles de ChatGPT. Si Jeanne arrête cette chaîne, aucun
  nouvel article n'y paraît tant que l'étape « articles » n'est pas faite dans Naya. Si elle la garde, elle ne doit
  plus en faire de Reels : sinon, six par jour, et parfois deux fois le même sujet.
- **Le collage du vendredi** lit les articles du site et les vues des Reels. Il faudra lui faire lire L'édito à la
  place, avant le premier vendredi sans article. Sa consigne n'est modifiée qu'avec l'accord de Jeanne.

## Essais et mise en route

Tests d'abord : extrait absent refusé, longueurs, « nous », dates, réservation double, réservation dépassée, version
périmée, choix de l'heure, annulation, suivi par référence, décompte unique, interrupteur vide, vacances.

1. **Le moteur** : rangé, les Reels du 28 et du 29 décembre refaits et comparés.
2. **Les textes** : écrits pour les six vrais sujets des 24 et 25 décembre, montrés à Jeanne. Elle juge le ton avant
   la suite.
3. **L'écran et les outils**, essayés sur une base locale, sans Metricool.
4. **Mise en ligne, interrupteur sur Jeanne.** Premier matin ensemble : « Lancer maintenant », les autorisations,
   trois vidéos. Les Reels validés partent en **brouillon** dans Metricool ; on compare avec ceux d'avant.
5. **Départ direct**, sur son oui, quand un brouillon a été contrôlé. Puis le collage du vendredi.

## Décidé par moi, à corriger si besoin

Du lundi au vendredi, comme aujourd'hui, et rien en vacances. Départs à 17 h, 19 h et 21 h, les heures du 29 décembre.
Trois passages par matin. Un changement demandé attend le passage suivant ; pour aller plus vite, Jeanne parle à
Claude dans la session du matin. Une tâche sur l'accueil plutôt qu'une notification.

## Laissé au constructeur

Découpage des fichiers, forme exacte des JSON, modèles d'IA par étape dans le plafond, mise en page des états
secondaires, méthode de comparaison des vidéos.
