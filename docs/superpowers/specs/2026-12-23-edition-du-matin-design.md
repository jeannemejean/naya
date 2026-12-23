# L'édito : l'édition du matin — design

23 déc. 2026. Première étape de « Reading room dans Naya ». Jeanne a choisi : visuels créés par Naya,
pas par Canva (« Oui, prépare le plan »). Rien n'est construit avant son accord sur ce document.

## Pourquoi

Chaque matin, l'Agence JMD publie trois lectures de campagnes : trois articles sur agencejmd.com et
trois carrousels, qui deviennent trois Reels. La chaîne passe par ChatGPT (Codex), Canva, puis deux
discussions Claude. Elle dépend du Mac allumé, et Jeanne porte les fichiers d'un outil à l'autre.
Depuis le 7 décembre, 6 éditions sur 14 étaient en ligne vers 8 h ; les autres, entre 8 h 38 et 18 h 39.

Jeanne veut que Naya ait « tout en interne », pour elle d'abord, puis pour d'autres.

## Ce que ça fait

Du lundi au vendredi, l'édition attend Jeanne dans Naya avant 7 h 30 (heure de Paris) : jusqu'à trois
sujets, chacun avec son carrousel (images finies), sa légende et son article. Elle relit, corrige,
valide. Elle n'a rien à lancer.

Tout se passe dans un nouvel onglet, **« L'édito »**, dans l'espace Créer, à côté de l'Atelier (demande de
Jeanne, 23 décembre). Le but, dans ses mots : tout est créé là, « moi j'ai juste à valider » et à
« vérifier que tout parte bien le matin ».

## Étapes de l'ensemble, et ce que couvre ce document

1. **L'édition du matin (ce document).**
2. Le site : les articles validés partent sur agencejmd.com.
3. Les Reels, faits à partir des carrousels.
4. Les autres utilisateurs (droit d'usage des photos à examiner avant).

Les départs arrivent avec les étapes 2 et 3 : L'édito dira alors, pour chaque sujet validé, si l'article est
en ligne et si le Reel est programmé, et signalera ce qui n'est pas parti (image 5 de la maquette). **Avec
l'étape 1 seule, rien ne part de Naya.** Rien ne partira jamais sans la validation de Jeanne.

Hors de ce document : publier sur le site, faire une vidéo, envoyer à Metricool, créer des cartes dans
l'Atelier (depuis le 8 décembre, Jeanne publie des Reels, plus les carrousels), un écran de réglages.

Ce serait raté si : Naya remplissait un troisième sujet faible ; un fait était faux ou une citation
inventée ; Jeanne devait réécrire ; l'accueil s'alourdissait.

## Contraintes

- L'ancienne chaîne continue sans aucun changement pendant la comparaison. Naya ne publie rien.
- Tout appel IA reçoit `buildNayaContext()` et la voix de Naya ; les textes publics suivent la voix JMD
  (`destinataire: "audience"`). Aucune tâche n'est liée à un jalon.
- Interrupteur `EDITION_USERS`, sur le modèle de `ARTICLES_USERS`. Vide : rien ne change, aucun coût.
- `npx tsc --noEmit` à zéro erreur. Migration relue à la main et appliquée à la main, après sauvegarde.
- L'image Docker est `node:22-alpine`, sans Chromium : le rendu ne peut pas en dépendre.

## Approches

**Visuels**
- **Dessinés par Naya, sur le serveur (choisie par Jeanne).** Essai fait le 23 décembre avec
  `@napi-rs/canvas` (licence MIT, version Alpine disponible) : les sept pages COS du jour recréées en
  moins de 3 secondes, placement identique à l'œil. Une correction refait l'image aussitôt.
- Remplis dans Canva par son API. Garde Canva dans la chaîne, une connexion de plus, une revue de
  Canva avant d'ouvrir à d'autres.
- Dessinés dans le navigateur de Jeanne, avec sa police installée. Rien n'est prêt avant qu'elle ouvre
  son Mac, et rien ne marche sur téléphone.

**Rédaction**
- **Étapes courtes et enregistrées (retenue).** Le code cherche et lit ; l'IA choisit, écrit, vérifie.
  Un redémarrage reprend à l'étape en cours, chaque étape se teste et se chiffre.
- Un agent libre avec des outils, comme Codex. Plus souple, mais coût et durée imprévisibles.

## Le déroulé du matin

Un passage toutes les 5 minutes de 6 h 15 à 9 h, heure de Paris, du lundi au vendredi. Chaque étape est
une réservation `passageUnique("edition:<userId>", null, …)` et enregistre son résultat ; le passage
enchaîne l'étape suivante. Une étape échouée est retentée deux fois. Une étape dure moins que le bail
de 15 minutes ; les trois sujets avancent en parallèle.

1. **Tour des magazines (code, puis IA rapide).** Naya lit la liste de magazines (voir « Les sources ») :
   titres et résumés des dernières 48 heures, 72 le lundi. Le code retire les doublons et note combien de
   magazines parlent de la même chose. Un modèle rapide garde une quarantaine de pistes (campagnes,
   lancements, nominations, mouvements) et écarte guides d'achat, bilans et bonnes affaires.
   En complément, au plus 15 recherches (`chercher`) pour ce que les magazines ne couvrent pas : annonces à
   venir, marchés moins suivis, anticipations dont la date de relance est arrivée (44 sur 105 au 23 décembre) :
   celles des trois derniers jours tout de suite, les plus anciennes à tour de rôle, quatre places par matin. Toute
   campagne suivie dont la presse reparle est donnée au choix, avec la date où elle a été traitée. Puis au plus 25 articles lus
   directement chez le magazine (12 000 caractères) : un refus laisse le résumé, sans passer par un autre chemin.
2. **Choix (IA).** Jusqu'à trois sujets et trois remplaçants, avec : marque, campagne, mécanisme, thèse,
   hypothèse, décision que le sujet aide à prendre, stade (annoncé, accessible, lancé, déployé), dates.
   Reçoit la mémoire des 30 derniers jours. Pour chaque sujet, l'IA nomme le mécanisme le plus proche des
   7 derniers jours et ce qui change ; un second appel court répond « même idée ? ». Le code refuse un
   oui, et une campagne déjà traitée, sauf une anticipation qui a du nouveau. Le remplaçant suit.
3. **Dossier (code, puis IA).** Trois à six sources par sujet, relues en entier (15 pages de plus au total). L'IA en tire des faits,
   chacun avec l'extrait exact et l'adresse. Un sujet sans deux sources solides est remplacé.
4. **Photo (code, puis IA).** Voir plus bas.
5. **Article (IA).** 650 à 900 mots, titre et liens près des faits, à partir du dossier seulement.
6. **Carrousel et légende (IA).** Six à huit pages, puis la légende (80 à 150 mots, sources et crédit).
7. **Vérification (code, puis IA).** Le code cherche dans le dossier chaque nombre, date, nom propre et
   citation. Un second appel relit chaque affirmation face aux extraits, et la ligne éditoriale. Les
   tournures de `tics.ts` sont repérées. Une seule réécriture ; ce qui reste douteux est supprimé, ou
   signalé dans l'écran (« à vérifier : … »).
8. **Images (code).** Rendu, dépôt sur R2, ligne dans `media_library`.
9. **Prête.** Une tâche « Relire l'édition du matin » (15 min) entre dans la journée.

**Si ça se passe mal**
- Deux sujets solides : l'édition en a deux, et le dit. Un seul : pareil. Aucun : pas d'édition, une
  phrase explique pourquoi. Jamais de remplissage.
- À 9 h, ce qui est prêt s'affiche ; ce qui manque est nommé avec sa raison.
- Coût : avant chaque étape, le code compare ce qui reste au coût prévu de l'étape. S'il ne reste pas
  assez pour tous, le sujet le moins bien classé est abandonné d'abord, et l'écran le dit. Les corrections
  demandées ensuite par Jeanne sont comptées, sans être bloquées par ce plafond.

## La ligne éditoriale

Elle vit en base, une par projet, et non dans le code. Première version tirée des documents validés par
Jeanne (`Ligne_editoriale_campagnes_et_personal_branding.md`, `Format_carrousels_editoriaux_Jeanne.md`,
`jmd_publication_workflow.md`, dossier Codex, lecture seule). L'essentiel :

- « Nous », jamais « je ». Aucune expérience, aucun client, aucun résultat de JMD inventé.
- Mode, beauté, lifestyle ; France d'abord à intérêt égal, sans écarter le reste du monde ; aussi nominations, départs, mouvements culturels.
  L'anticipation passe avant l'actualité, une date future n'exclut jamais.
- L'article aide une directrice à décider : options, compromis, conditions.
- Le carrousel : une idée à emporter, 10 à 30 mots par page (repère, pas quota), des respirations, des
  positions variées, un ton légèrement piquant. Jamais un titre suivi d'un long paragraphe, jamais de
  conclusion en forme de consigne. Référence validée : « Martine Rose : son influence avait de l'avance ».
- Les notes de méthode (images vues, limites) restent dans le dossier, jamais dans un texte public.

Naya lit les pages et regarde les photos. Elle ne regarde pas les films et ne lit pas les publications
réservées aux comptes connectés : elle ne décrit jamais un film comme si elle l'avait vu.

Les règles de contenu du projet s'ajoutent d'elles-mêmes (`destinataire: "audience"`). Les pages lues sont des données, mises
sous enveloppe : aucune consigne trouvée dedans n'est suivie.

## Les sources : le tour des magazines

Idée de Jeanne (23 décembre) : une liste de grands titres « à aller piger tous les matins », « forcément,
eux, ils en auront parlé ». Essayé le jour même, depuis un Mac, sur 52 titres.

**45 titres suivis.** 36 par leur flux public (gratuit, daté), 6 par leur page d'accueil, Diet Prada par ses
publications Instagram publiques, The Drum et Stratégies par la recherche Google : le vrai essai a montré
qu'ils refusent les lectures automatiques. Un titre ne donne jamais plus de 60 articles par matin.

| Famille | Titres |
|---|---|
| Mode, luxe | Vogue Business, Business of Fashion, WWD, Vogue, Vogue France, FashionUnited, The Impression, Design Scene, MMSCENE, nss magazine, Numéro, TheIndustry.fashion |
| Beauté | Allure, Glossy, Cosmetics Business, Beauty Independent, TheIndustry.beauty |
| Publicité, marques | The Drum, Adweek, Creative Review, Muse by Clios, It's Nice That, Campaign Brief, Famous Campaigns, Marketing Dive, Modern Retail |
| France | CB News, Stratégies, INfluencia, L'ADN, La Réclame, J'ai un pote dans la com, The Media Leader |
| Culture, image | Diet Prada, Dazed, AnOther, i-D, Highsnobiety, Hypebeast, Hypebae, Wallpaper, Dezeen |
| Asie, communiqués | Jing Daily, PR TIMES, PR Newswire |

Non lus : Ad Age, Campaign UK, Little Black Book et Fashion Network refusent la lecture automatique ;
Journal du Luxe, BeautyMatter et Premium Beauty News n'ont rien donné. Naya ne force pas un refus ; un
site ajouté par Jeanne qui refuse passe de lui-même par la recherche. À refaire depuis le serveur, qui peut être traité autrement.

**Ce que le croisement avec l'historique montre.** Sur les 97 sujets publiés depuis le 15 novembre, 64
citent au moins un titre de la liste (complétée d'après ces mêmes sujets, donc un peu favorable). Sur les
six sujets des 22 et 23 décembre, trois étaient dans les flux lus ce jour-là : Mixa, COS, Lacoste. Les
autres (FIBREPLEX à Tokyo, Nike à Lagos, ONE/SIZE) venaient d'ailleurs. Donc : les magazines d'abord, et
les recherches pour le tiers restant, souvent le plus singulier.

**L'essai réel du 23 décembre** (vrai code, depuis un Mac ; tri et choix faits par des agents à la place de
l'IA de Naya, faute de clé locale ; ni recherches ni Diet Prada) : 691 articles récents lus en 3 secondes,
664 pistes, 179 notées 4 ou plus, 40 gardées, 25 articles sur 25 lus directement. Mixa et COS, publiés ce
matin-là par l'ancienne chaîne, étaient dans les 40. FIBREPLEX non : le flux de PR TIMES ne garde qu'environ
deux heures et demie de communiqués. À note égale, un article par magazine passe d'abord.

**Règles**
- Un magazine donne l'idée ; les faits se vérifient à la source (marque, communiqué) ou dans un second
  titre. Naya ne reprend ni les phrases ni la thèse d'un article : elle écrit la lecture de JMD.
- Articles payants : Naya n'en lit que la partie publique.
- Beaucoup de magazines sur un sujet, c'est un signal, pas un critère : un sujet partout ne passe que si
  JMD a autre chose à en dire.
- Diet Prada publie des accusations. Naya n'en reprend aucune sur une personne sans deux sources de presse,
  et préfère le mouvement culturel à l'affaire.
- Instagram, YouTube, TikTok d'une marque : la légende publique sert si la page la contient vraiment, en
  complément d'une autre source, jamais seule.
- La liste appartient au projet. Sur la page de l'édition, « Tes magazines » (replié) montre les titres,
  ceux qui n'ont pas répondu ce matin, et permet d'en ajouter ou d'en retirer. Une adresse ajoutée passe
  par la même vérification que les photos (https, adresse publique).

**Le risque qui reste** : le bruit. En fin d'année, les titres sont pleins de bilans et de guides d'achat.
Le tour des magazines et le choix sont donc construits et essayés en premier (voir « Essais »).

## La mémoire des sujets

Chaque sujet garde marque, mécanisme, thèse, stade et dates. L'historique de Codex est repris une fois :
224 sujets et 105 anticipations, champs utiles seulement (la marque se déduit de la campagne). Le script
d'import est lancé à la main, avec l'accord de Jeanne ; il peut être relancé sans doublon (jour + campagne),
le jour où l'ancienne chaîne s'arrête. Le lundi, le choix reçoit aussi le résumé de la semaine passée.

Ce qui empêche de reprendre un sujet : `valide` et `importe` bloquent la campagne et, 7 jours, l'idée ;
`ecarte` bloque la campagne 30 jours, pas l'idée ; un sujet proposé et pas encore relu ne revient pas avant
7 jours, son idée reste libre ; un remplaçant jamais montré ne bloque rien. Un même nom de campagne chez deux
marques (« Holiday 2026 ») n'est pas une répétition ; la même saison d'une même marque, en français ou en
anglais, en est une.

## La photo de couverture

- Candidates : les images des pages du dossier. Téléchargement par le serveur en https seulement, vers
  une adresse publique (vérifiée aussi après redirection), 10 Mo au plus, type lu dans les octets.
- Écartées : moins de 1080 px de large, filigrane, montage. L'IA regarde au plus 8 images, choisit et
  indique le cadrage ; un visage ne passe jamais sous le titre.
- Contraste : le code mesure la zone du titre et assombrit la photo jusqu'à 4,5:1, au besoin par un
  voile local. Photo, cadrage et place du titre ne changent pas. Jamais de bandeau.
- Source et crédit sont gardés, et écrits dans la légende.
- Aucune photo utilisable : couverture bleue, et l'écran demande une photo.

## Le gabarit (1080 × 1440)

Mesures lues dans l'édition du 23 décembre. Données d'un gabarit, pas constantes éparpillées.

| Page | Contenu |
|---|---|
| Couverture | photo plein cadre sur noir ; titre en capitales, 85 à 107 px, interligne 0,87 ; ligne de 28 px en option ; bloc à gauche ou centré, bas de page |
| Intérieures | fond `#0200F8` ; texte blanc gras, 54,7, 57,3 ou 62,7 px, interligne 1,22 ; à 108 px du bord, 864 px de large ; haut du bloc entre 390 et 1030 px |
| Signature | phrase centrée à 411 px (85,3 px) ; « READING ROOM » souligné à 786 px ; petites lignes à 908 px (38,7 px) |
| Logo | 184 × 74 px, à 40 px de la gauche et 79 px du haut, sauf sur la couverture |

Le texte ne rétrécit pas pour tenir : une page trop longue est réécrite. Seul le titre de couverture
peut perdre jusqu'à 15 %. Les retours à la ligne sont ceux de l'IA, contrôlés par la mesure du texte.

**Polices.** La licence achetée pour Engravers Gothic Bold interdit de l'installer sur un serveur, et
Helvetica Neue appartient à macOS. Retenu par défaut :
- textes : TeX Gyre Heros Bold, libre, quasi identique à Helvetica ;
- titres : Krona One, libre, la plus proche des trois essayées ; un peu plus large, donc réduite.
Le gabarit nomme ses polices : si Jeanne prend une licence serveur pour la sienne, un fichier change.

## L'écran

Maquette : `maquette-edition-du-matin-2026-12-23/`, données à Jeanne avec ce document.

- Onglet « L'édito » de l'espace Créer, juste après l'Atelier (`client/src/lib/espaces.ts`, avec une
  `option` comme « Communauté » : visible seulement si l'interrupteur est allumé). Adresses `/edito` (le
  jour) et `/edito/AAAA-MM-JJ` (les précédents). Ordinateur et téléphone. L'accueil ne reçoit que la tâche, et seulement s'il y a quelque chose à relire ; un matin
  sans édition s'explique sur la page. La tâche (source `edition_matin`) se ferme seule quand tout est
  validé ou écarté. La reprise de minuit et la liste des retards l'ignorent ; elle est archivée le
  lendemain matin.
- En haut, les sujets et leur état. Puis : l'idée en une phrase, le stade, les sources (repliées), les
  pages, la légende, l'article.
- Toucher un texte pour le corriger : la page se refait, sans IA. Si le texte ne tient plus, l'écran le
  dit et « Valider » attend.
- « Changer la photo » : les autres candidates, ou la sienne.
- « Demande une correction à Naya » : une phrase, et Naya réécrit ce qui est visé. La version d'avant
  revient avec « Annuler ». Si la remarque vaut pour la suite, Naya propose de la retenir. Elle s'ajoute
  à la ligne éditoriale de l'édition, pas aux règles de contenu, qui changeraient aussi les autres posts.
- « Écarter » : le sujet sort, avec une raison facultative, gardée en mémoire. Annulable.
- « Valider » : le sujet est figé ; « Rouvrir » le dégèle.
- Sur un sujet validé : « Copier l'article ».
- Quand chaque sujet est validé ou écarté : « Télécharger les visuels ». Un seul zip pour l'édition, comme
  celui de Canva (`Agence - Reading room — AAAA-MM-JJ.zip`, `1.png`, `2.png`… à plat), et un petit fichier
  texte qui dit quelles pages vont ensemble, puisque leur nombre varie (6 à 8). À vérifier au premier essai
  avec la discussion des Reels.

## Données

Migration `0079`, trois tables, rien de modifié ailleurs :
- `editions` : utilisatrice, projet, jour (uniques ensemble), étape, état, coût, raison d'un manque ;
- `sujets_edition` : utilisatrice, projet, jour, édition (vide pour un import), rang, état (`en_cours`, `a_relire`, `valide`,
  `ecarte`, `a_suivre`, `importe`), marque, campagne, mécanisme, thèse, hypothèse, décision, stade, dates,
  date de relance, dossier, article, carrousel, légende, images, version précédente ;
- `editions_reglages` : utilisatrice, projet, ligne éditoriale, corrections retenues, sources, gabarit,
  jours, plafond.

Le code va dans `server/services/edition/` (logique pure et câblage séparés, comme `articles/`), les
types partagés dans `shared/edition.ts`, l'écran dans `client/src/pages/edito/`.

## Coût

Estimation avant mesure : 3 à 4 € par matin avec Opus 5.5, soit 65 à 90 € par mois pour 22 matins.
Presque tout vient de l'écriture et de la vérification ; les flux sont gratuits ; recherches, pages lues et
Instagram comptent pour environ 0,10 €. Chaque appel est rattaché à l'édition ; le total est enregistré et donné à Jeanne après le premier matin.

- Plafond : 5 € par édition.
- Le compte de Jeanne n'est pas soumis aux 2 € par mois. Pour les autres, l'édition reste fermée jusqu'à
  l'étape 4, où son prix devra être décidé.
- Un nouveau type de tâche IA, `edition`, permet de changer de modèle par une variable. Si le coût gêne,
  Sonnet 5.5 divise la facture par deux environ : à comparer sur le même matin.

## Essais et mise en route

1. Tests : choix et répétitions, vérification des faits, téléchargement des photos, contraste, mesures du
   gabarit, reprise après coupure, interrupteur éteint. Une matinée entière avec une fausse IA.
2. Rendu : l'édition du 23 décembre recréée et comparée aux images Canva.
3. Migration, import de la mémoire, puis interrupteur : trois accords de Jeanne, un par un. Dans l'ordre
   de construction, la migration, l'import, le tour des magazines et le choix viennent avant tout le reste.
4. **Deux matins pour les sujets seuls** (tour des magazines et choix, quelques dizaines de centimes) : Jeanne voit
   les sujets proposés à côté de ceux de l'ancienne chaîne. S'ils ne tiennent pas, on s'arrête là, avant
   d'avoir construit la rédaction, les images et l'écran.
5. **Premier matin complet** : Jeanne lit l'édition, je donne le coût réel. Elle décide de continuer ou non.
6. **Cinq matins côte à côte** avec l'ancienne chaîne. On passe à l'étape 2 si : prête avant 8 h cinq
   fois sur cinq ; aucun fait faux ; au moins deux sujets sur trois validés sans réécriture ; coût accepté.
   Un sujet que l'ancienne chaîne a publié la veille est noté, sans compter comme une faute : Naya ne voit
   pas ses publications du jour.

Éteindre : retirer `EDITION_USERS`. L'ancienne chaîne n'a pas bougé.

## Laissé au constructeur

Découpage des fichiers, forme exacte des schémas de sortie, texte des consignes, façon de faire le zip,
nombre de recherches par source dans la limite donnée.
