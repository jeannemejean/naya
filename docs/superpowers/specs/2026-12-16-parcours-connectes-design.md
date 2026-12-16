# Parcours connectés — un seul moteur, quatre écrans

**Demande de Jeanne (16 déc. 2026).** « Je vois que ma semaine, il n'y a pas de post à créer et je n'ai
pas de visibilité sur ce qui se passe, sur ce qui va sortir, ce qui est déjà sorti. » Plus largement :
des points de contact reliés entre eux, un projet dont on voit le déroulé, et Naya qui pense à ce à
quoi on n'aurait pas pensé. Le « comment » m'est délégué : les choix ci-dessous sont les miens.

## Constat

Naya sait déjà presque tout, module par module. Trois défauts reviennent partout :
1. **Le vide ne s'explique pas.** « Rien ici », « Rien de prévu » : ni la cause, ni la suite, ni le geste.
2. **Les maillons ne se voient pas entre eux.** Un post sort, un prospect réagit, un message attend :
   trois écrans, aucun lien.
3. **Ce qui est raté est perdu.** Un sujet non placé sa semaine ne revient jamais ; la réaction d'un
   prospect connu est jetée ; une règle « quand X, alors Y » n'est relue que sur un clic.

## Approches envisagées

- **Un écran « Parcours » de plus.** Rejeté : un onglet à aller voir, c'est de la friction.
- **Un éditeur de workflows (cases et flèches).** Rejeté : il demande à Jeanne de construire ce que
  Naya doit imaginer seule.
- **Retenu : un moteur commun, montré là où Jeanne est déjà.** Il lit les points de contact (posts,
  messages, réactions, réponses, étapes), calcule ce qui est fait, prévu, à elle, bloqué, et en tire
  au plus trois alertes, chacune avec sa raison et son geste.

## Le moteur (`shared/parcours.ts`, pur ; `server/services/parcours/`)

`PointParcours` : jour, heure, genre (`post`, `message`, `reaction`, `reponse`, `etape`), état
(`fait`, `prevu`, `a_toi`), titre, réseau, nombre, projet, campagne, lien.

- `GET /api/parcours?du=&au=[&projet=][&campagne=]` → points, suite (les 3 prochains posts après `au`),
  raisons des semaines vides, alertes. Lecture seule, aucun appel IA, aucune migration.
- Utilisatrices du fil conducteur seulement ; sinon `{ actif: false }` et rien ne change à l'écran.

### Pourquoi la semaine est vide (`raisonDuVide`)
Dans l'ordre, la première vraie : semaine passée · aucune campagne · campagne en brouillon · en pause ·
terminée · pas encore commencée · pas de budget · budget à zéro · des sujets attendent (Naya les écrit
au prochain passage) · plus aucun sujet dans le plan. Chaque cause a une phrase et un lien qui la règle.

### Ce que Naya voit venir (`alertes`)
Règles calculées, jamais d'IA, trois au plus à l'écran, la plus urgente d'abord :
réponse à traiter · réaction d'un prospect connu (c'est le moment d'écrire) · post qui sort sous
3 jours et pas prêt · messages qui attendent son accord · validés sans envoi ouvert · messages qui
partent une semaine sans post en face · campagne qui finit sans suite · semaine à venir sans sujet ·
séquence finie sans réponse · échéance dépassée par son créneau · journée trop pleine.

## Les écrans

1. **Atelier** : « Ta semaine en un coup d'œil » au-dessus du board : sept jours, ce qui est sorti, ce
   qui va sortir, ce qui reste à faire ; « Ensuite » ; et si c'est vide, pourquoi et quoi faire.
2. **Campagne** : le parcours de la cible en quatre temps (elle te découvre, elle réagit, tu lui écris,
   elle répond), les chiffres réels, et la règle qui relie chaque temps au suivant.
3. **Projet** : « Comment ça se passe », semaine par semaine, deux derrière et six devant.
4. **Semaine** : sous chaque jour, ce qui sort et ce qui part ; en haut, les risques de la semaine.

## Ce que Naya fait seule en plus

- **Sujets rattrapés** : un sujet non placé reste candidat deux semaines, après ceux de la semaine.
- **Semaine vide rattrapée** : du lundi au mercredi, si un projet a un budget, une campagne active et
  aucun post, Naya écrit la semaine en cours. Toujours des brouillons, toujours dans le budget.
- **Budget réglé** : la semaine s'écrit tout de suite.
- **Plan de campagne** : chaque pièce dit à quel temps du parcours elle sert et ce qui la suit.
- **Règles « quand X, alors Y »** : relues quand une tâche est cochée et chaque matin.
- **Réaction d'un prospect connu** : gardée, visible sur sa fiche, remontée en alerte.
- **Message écrit à la main** : il met la séquence en attente (moins d'envois, jamais plus).

## Limites

- **Aucun envoi ni aucune publication nouvelle.** Rien ne part sans l'accord de Jeanne.
- Un post mis à la corbeille ne revient pas : c'est un refus.
- Jalon `locked` : il apparaît « à venir », jamais de tâche.
- Une campagne terminée n'est pas close d'office : Naya le propose.
- Une lecture en panne retire son morceau, jamais l'écran entier.
- Pas de pourcentage de réussite inventé, pas de promesse de résultat.
