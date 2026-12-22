# Les stories suivent ce qui a vraiment été publié — design

22 déc. 2026. Validé en conversation avec Jeanne (« Oui, lance tout »).

## Pourquoi

Naya prépare les stories à l'avance, et certaines s'appuient sur la veille (« captures de deux
réponses d'hier »). Jeanne publie ses stories depuis son téléphone, souvent autres que prévu. Le
22 déc., Naya lui réclamait les réponses d'une question jamais posée. Metricool garde pourtant ses
stories : texte, image, heure.

## Ce que ça fait

Le matin, avant la journée (6 h, heure de Paris ; nouvel essai à 8 h), pour chaque projet relié à
une marque Metricool (METRICOOL_SUIVI_USERS) :

1. **Lire** les stories publiées des deux derniers jours : `GET /v2/analytics/stories/instagram`.
2. **Comparer** aux stories prévues ces jours-là, y compris celles que la reprise de minuit a
   retirées du calendrier (journal `reprises_taches`) et celles de la corbeille.
3. **Adapter** les stories d'aujourd'hui et de demain : une story qui s'appuie sur quelque chose qui
   n'a pas eu lieu, ou qui répète ce qui vient d'être publié, est réécrite (titre et texte ; jamais
   le jour ni l'heure). Le reste ne bouge pas. Dans le doute, on garde.
4. **Dire** : un message, une ligne par story dans le bloc des changements de l'accueil, « Annuler »
   24 h. La tâche « Valider le post » de la story prend son nouveau titre.

## Ce qui n'est jamais touché

- Une story validée, programmée, envoyée à Metricool, en validation client ou écrite hors de Naya :
  Naya prévient, sans rien changer.
- Une story modifiée pendant que Naya réfléchissait.
- Lecture Metricool refusée : rien n'est écrit. Lecture vide : on ne peut pas distinguer « rien
  publié » de « pas encore relevé », donc Naya prévient au lieu de réécrire.
- Rien n'est envoyé ni publié.

## Approches

- **Relire et décider chaque matin, sans rien stocker (retenue).** Pas de migration ; une seule
  demande à l'IA par projet et par jour.
- Enregistrer chaque story publiée comme un contenu « hors de Naya ». Plus visible, mais des cartes
  en double avec les stories prévues, et une fusion à inventer.
- Décider à chaque tour (8 h, 13 h, 19 h). Une story garde sa journée : avant minuit, on ne sait pas
  si elle sortira.

## Limites dites à Jeanne

Sur une vidéo, Naya voit le texte écrit et l'image de couverture, pas ce qui est dit.

## Choix faits ici

- Interrupteur : celui du suivi Metricool, déjà allumé pour elle.
- L'IA voit au plus 10 images, téléchargées par le serveur depuis les hôtes de Metricool ou
  d'Instagram seulement ; une image illisible est ignorée.
- Le bloc « Claude a changé » de l'accueil montre aussi ces changements ; son titre devient « Ce qui
  a changé » quand il y en a de Naya.
