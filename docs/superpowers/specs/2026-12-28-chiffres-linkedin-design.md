# Les chiffres de chaque post LinkedIn (28 déc. 2026)

Demande de Jeanne : voir dans Naya les chiffres de chaque post LinkedIn, page Agence JMD et profil.
Proposition montrée puis approuvée le 28 déc. (« Oui, construis ») : l'étape 1 seulement.

**But** : lire les vues d'un post LinkedIn sans ouvrir LinkedIn, et savoir si c'est beaucoup pour elle.
**Hors sujet** : l'accès LinkedIn direct (« Naya Pages »), les posts publiés à la main sur le profil,
l'accueil, les bilans d'essai, les conseils de campagne. Aucune migration, aucune écriture.

## Approches
1. **Lire Metricool (choisie)** : déjà connecté, rien à reconnecter. `GET /v2/analytics/posts/linkedin`
   (Swagger public relu le 28 déc.) rend les chiffres par post.
2. LinkedIn direct : couvre aussi les posts publiés à la main, mais demande une seconde application et
   une reconnexion. Gardé pour plus tard, sur son accord.
3. Ajouter LinkedIn à `statsDuProjet` : écarté. Une page à 2 vues et 1 commentaire ferait 50 %
   d'« engagement » et fausserait « Ce qui marche », les bilans d'essai et les campagnes.

## Ce qu'elle voit
- **Atelier, sous « Ce qui marche »** : « Tes posts LinkedIn », un groupe par compte, avec sa moyenne,
  puis les posts des 30 derniers jours, le plus récent d'abord (3 visibles, le reste à déplier).
- **Carte d'un post LinkedIn publié** (déclinaison comprise) : « 268 vues, 202 personnes (ta moyenne : 153 vues) ».

## Les règles
- **Chiffre absent : « non donné », jamais zéro.** Un vrai zéro reste un zéro. Un chiffre que LinkedIn ne
  donne pour aucun post du compte est dit une fois pour le compte (les personnes, sur une page).
- **Moyenne** : les posts des 30 derniers jours s'il y en a au moins 5 de mesurés, sinon ceux des
  180 derniers jours. Moins de 3 : pas de moyenne, « trop tôt pour comparer ». Un post de moins de
  48 h n'y compte pas.
- **Lecture** : « nettement au-dessus » à partir de 1,5 fois la moyenne, « en dessous » jusqu'à la moitié.
  Jamais sur un post de moins de 48 h, ni sous 50 vues. Un compte dont la moyenne est sous 50 vues le
  dit une fois : trop peu pour en tirer une leçon.
- **Panne** : une phrase, pas de liste partielle. Un compte en panne ne cache pas l'autre.
- Tout est calculé par le code, sans IA. Les constats « Je retiens ça pour la suite ? » ne changent pas.
