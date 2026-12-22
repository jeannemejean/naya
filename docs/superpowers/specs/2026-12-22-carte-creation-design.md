# Nouvelle carte de création et légende écrite par Naya (22 déc. 2026)

Demande de Jeanne : la carte est « vieillotte », on ne sait pas dans quel ordre remplir, il n'y a qu'un
endroit pour les photos alors que c'est un Reel d'essai ; et Naya doit écrire la légende. Maquette
montrée puis approuvée le 22 déc. (« Oui, lance tout »).

**But** : remplir une carte de haut en bas sans réfléchir. **Hors sujet** : une seule carte pour
Instagram et TikTok, l'allumage de Metricool, l'écran de liste.

## Approches
1. **Refaire l'habillage, garder la logique (choisie)** : `EditeurPost` garde ses appels et ses règles ;
   les blocs deviennent des composants dans `client/src/pages/atelier/carte/`. Aucun risque sur la validation.
2. Repartir d'un composant neuf : plus propre, mais tout ce qui protège l'envoi serait à réécrire.
3. Ne changer que l'ordre des blocs : rapide, mais tout resterait affiché en même temps.

## La carte
- Deux colonnes (création à gauche, aperçu téléphone à droite), une seule sur mobile. En haut : réseau,
  projet, titre ; « … » porte Note à Naya et Supprimer.
- **1 Le format** : boutons avec icône et une ligne d'explication.
- **2 Le visuel** : la zone n'accepte que ce que le format prend (vidéo seule, images numérotées, une photo…).
- **3 La légende** : retouches et « dis à Naya » dessous, compteur. Sur une story : « le texte à poser », facultatif.
- **Options** repliées en lignes, seulement celles du format, avec leur valeur visible sans ouvrir.
- **En bas, toujours visible** : ce qui manque, la date, le bouton. Il dit « Programmer » seulement si le
  post partira seul ; sinon « Valider », avec ce qui se passera.

## La légende
- Vidéo avec un script et sans légende : écrite à l'ouverture d'après le script (même verrou, même
  garde de dépense que les posts de campagne). Un texte d'elle, même effacé, n'est jamais réécrit tout seul.
- Script collé ensuite : elle s'écrit quand on quitte le champ.

## Réglé en passant
Reel d'essai : il a son script, et jamais de collaborateur (écran et envoi). Une story se valide sans texte.
« L'idée : » vide n'apparaît plus. Un article se valide sans image.
