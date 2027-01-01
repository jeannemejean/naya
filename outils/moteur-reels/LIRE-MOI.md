# Le moteur des Reels de L'édito

Un Reel = un fichier `reel.json` + ses images. La copie de travail, avec les polices et le logo, est dans
`~/Desktop/Naya-Build/moteur-reels/`. Ici, seulement le code : la licence d'Engravers Gothic interdit de la
mettre dans un dépôt ou sur un serveur.

    python3 -I reel.py --coupes film.mp4                        # champ « coupes » d'une vidéo
    python3 -I reel.py reel.json <dossier> --rendre             # <dossier>/<projet>.mp4, environ 25 secondes
    python3 -I controle.py reel.json <dossier>/<projet> <dossier>/<projet>.mp4 texte.json
    python3 -m unittest discover -s outils/moteur-reels

La consigne de la tâche du matin est dans `CONSIGNE-DU-MATIN.md`.

`controle.py` doit dire `OK`. Sinon on corrige et on refait : une vidéo refusée n'est jamais rendue à Naya.

## reel.json

`date` (bandeau, « 29.12.26 »), `projet` (nom du dossier), `titre`, `tailles` (nom → largeur, hauteur, hauteur
utile), `videos` (les noms qui sont des films), `coupes` (film → secondes des coupes, de 0 à sa durée), `pages`.

Une page = `[identifiant, gabarit, réglages]`. Ses `shots` sont `{src, fx, fy, zoom, ms}` : `fx`/`fy` de 0 à 1
visent un point de l'image, `ms` est le départ dans le film en secondes. Ses `cuts` sont les secondes où l'image
change, au dixième près. Ses `sents` sont les phrases, chacune en lignes coupées à la main.

| Gabarit | Ce que c'est |
|---|---|
| `cover` | la couverture : photo plein cadre, bloc bleu, titre en Engravers |
| `band` | bandeau bleu avec le texte, photo dessous. Première page et page au « nous » |
| `window` | une fenêtre s'ouvre sur un détail. `enter: "iris"`, `text_top` pour le texte au-dessus, `win` pour sa place |
| `wide` | une photo large et basse, texte dessous |
| `type` | page de texte en grand. `accent` : le dernier mot sur fond blanc ; `exit: "drop"` ; `strip_place: "box"` |
| `strips` | photo plein cadre, texte en bandes |
| `end` | la carte de fin : `l1` la formule, `lines` les lignes, `dur` 4,5 à 5 secondes |

L'avant-dernière page finit avec `wipe: true` : une page bleue monte et laisse la place à la carte de fin.

## Ce que Jeanne aime

- L'effet magazine : on tourne des pages, on ne regarde pas un diaporama.
- Images et films immobiles dans leur cadre. Aucun zoom, aucun tremblement. Le mouvement vient des coupes.
- Une coupe toutes les 1 à 1,5 seconde, et l'image qui change sur le mot qu'elle montre.
- Le temps de lire : 238 mots par minute après l'apparition (réglé dans `reel.py`, ne pas y toucher).
- Des cadrages serrés sur le détail dont parle la phrase. Jamais deux fois le même cadrage dans un Reel.
- Titres en Engravers Gothic, textes en Helvetica Neue, bleu #0200F8, blanc. Rien d'autre.
- Aucun texte incrusté d'un magazine ou d'un autre compte. Pas de son : la musique est ajoutée au départ.

## Le texte

Il vient de Naya et ne change pas d'un mot. Seules les coupures de ligne sont au choix. S'il ne tient pas ou
semble faux, on rend le Reel avec la raison, on ne le corrige pas.
