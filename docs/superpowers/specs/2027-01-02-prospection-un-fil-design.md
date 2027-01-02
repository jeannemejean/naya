# La prospection en un seul fil

2 janvier 2027. Maquette approuvée par Jeanne le jour même (« Ça m'a l'air parfait »), avec deux changements, intégrés ici. Cadre d'écran : `guide-ux-naya.md`. Maquette : `guide-ux-naya/maquette-prospection.html` (locale : elle porte de vrais noms).

## Pourquoi

Jeanne : « C'est trop d'étapes différentes ou de choses qui se ressemblent. Il faut qu'il y ait un fil conducteur. » Aujourd'hui une même personne se retrouve dans « à valider », « prêts », « salve », « suite », « retenu », « en préparation », avec plusieurs mises en garde sur sa fiche. 74 personnes sont dites « en préparation » alors que Naya a fini et attend une décision que personne ne demande. Une personne jamais jointe est dite « n'a pas répondu ».

## Ce que ça doit donner

Une personne est à une seule étape, avec les mêmes mots sur l'accueil, la campagne et sa fiche :

| Étape | Ce que ça veut dire | Qui agit |
|---|---|---|
| **Naya prépare** | profil à lire, adresse e-mail à chercher, messages à écrire | Naya |
| **À toi** | une réponse, des messages à relire, des personnes à trier | Jeanne |
| **En route** | programmé, envoyé, en attente, en conversation | personne |
| **Terminé** | écarté, arrêté, jamais joint, sans réponse, signé | personne |

### Les deux changements demandés par Jeanne

1. **L'adresse e-mail se cherche pendant la préparation.** Une personne n'arrive dans « À toi » qu'une fois la recherche finie. Sa ligne dit « LinkedIn · » puis son adresse, ou « adresse e-mail introuvable ». Jamais « pas encore d'adresse ».
2. **« Rajouter » dans « Terminé »** : un encart demande pourquoi, sans obligation. Sa réponse devient la raison d'écrire ; vide, Naya part de la campagne.

### Relire et programmer : un seul geste

- Une personne à la fois : pourquoi lui écrire, les messages qui partiront vraiment avec leur date, « Modifier ».
- « Programmer l'envoi » vaut validation ET départ. Rien ne part sans ce clic ou sans « Tout programmer », qui montre noms, canal et dates avant de confirmer.
- Le rythme (5 personnes par jour par défaut) se choisit une fois, dans « Réglages ». Le mot « salve » disparaît de l'écran.
- Annuler : tant que rien n'est parti, la personne revient dans « À toi ».

### Trier

Personnes lues par Naya sans raison précise d'écrire, ou qu'elle hésite à garder. Elle propose garder ou écarter ; Jeanne change ce qui ne va pas et valide tout en une fois. Gardée : Naya écrit à partir de la campagne, sans rien affirmer de non vérifié. Écartée : « Terminé ».

### La fiche

Une phrase vraie, une action au plus, le fil des messages, puis « Mieux connaître cette personne » replié (pourquoi, langue, profil, coordonnées, notes, analyse, suppression).

### Les durées fausses

« Dans trois semaines » écrit le 26 décembre est faux le jour de l'envoi. Un nouveau message doit donner la date, jamais une durée. Un message déjà écrit, pas encore validé, est corrigé quand la durée tombe sur un salon connu ; Jeanne le voit et peut « Remettre ». Un message validé ou écrit à la main n'est jamais touché.

### Les absences

Un message arrivé moins de deux minutes après le nôtre ET qui parle d'absence est une réponse automatique : la personne reste « En route » et Naya reprend après son retour.

## Hors du projet

Téléphone et connecteur (leurs routes restent telles quelles), contenu des séquences, recherche de prospects, suites automatiques « autre canal » et « dans trois mois ».

## À ne surtout pas faire

Envoyer sans un geste de Jeanne. Toucher à un message déjà programmé. Ajouter un cinquième état. Dire d'une personne jamais jointe qu'elle n'a pas répondu.

## Contraintes

- Aucune migration. Aucun envoi réel en test. Jamais le serveur local sur la vraie base.
- La barrière « décision humaine » (`peutEtreContacte`, robot d'envoi) ne bouge pas.
- Textes en `fr.ts` et `en.ts` ; couleurs par variables (le compte de Jeanne a l'aquarelle, les autres l'ancien style).
- Liens existants à garder : `?onglet=prospects&filtre=a_valider`, `?ids=`, `/outreach?lead=`, `?onglet=reponses&conversation=`.
- La recherche d'adresse coûte environ 0,02 $ par adresse trouvée sur le compte Icypeas de Jeanne : une seule recherche par personne, et seulement pour les personnes lues.

## Approches

1. **Retoucher les mots et les panneaux** : rapide, mais les états resteraient calculés à plusieurs endroits et se contrediraient encore.
2. **Une fonction d'étape côté serveur, des écrans qui la lisent, le moteur d'envoi inchangé** : retenue. C'est la maquette approuvée. Les salves restent dessous, comme mécanique d'étalement.
3. **Refaire le modèle (table d'étapes)** : plus net, mais demande une migration et une reprise des données en production.

## Décisions laissées au constructeur, prises ici

- **Rythme sans migration** : `prospection_salves.par_jour` de la dernière ligne de la campagne, 5 à défaut. Changer le rythme ajoute une ligne.
- **Validé au téléphone, pas programmé** : reste dans « À toi », à relire, avec la mention « déjà validé, il reste à programmer ».
- **Recherche impossible** (ni nom complet ni marque) : notée « introuvable », pour ne bloquer personne. Panne du service : trois essais, puis la personne passe quand même. Recherche fermée pour ce compte : l'étape n'attend rien.
- **Rajouter quelqu'un de déjà contacté** : une invitation déjà partie n'est pas renvoyée ; les autres messages sont réécrits. Une personne désinscrite ne se rajoute pas.
- **Jamais joint** : « Ajouter son adresse e-mail » la ramène dans « À toi » avec ses messages déjà écrits.
