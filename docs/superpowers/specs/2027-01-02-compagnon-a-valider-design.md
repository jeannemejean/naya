# Le compagnon iPhone refait : allure de l'application et onglet « À valider »

**Demande (2 janv. 2027)** : que le compagnon ressemble à l'application, que son parcours soit retravaillé, et
qu'un onglet réunisse « les choses à valider » : « je les regarde et puis je dis oui c'est bon, non ».
**Maquettes acceptées** (« Oui, construis-le ») : `maquette-compagnon-2027-01-02/` (six écrans).

## Ce qui change
1. **Allure** : mêmes couleurs, mêmes polices (Questrial, Petit Formal Script), mêmes cartes que le web.
2. **Menu** : Aujourd'hui, À valider, Naya, Créer, Projets, avec leurs mots et le nombre qui attend. Le calendrier
   des tâches vit dans Aujourd'hui (Jour | Semaine), celui des posts dans Créer. Le profil s'ouvre par l'initiale.
3. **À valider** : Reels, posts et messages de prospection dans une seule liste, le plus urgent en haut, puis une
   revue en plein écran : « Oui, c'est bon » / « Non ».

## Une seule lecture côté serveur
`GET /api/a-valider` (`shared/a-valider.ts`) rend `aVoir`, `partent`, `refaits`. Elle ne lance aucune IA et
n'écrit rien. Les gestes restent ceux qui existent (`/api/edition/reels/:id/…`, `/api/atelier/posts/:id/…`,
`/api/leads/:id/…`) : leurs gardes valent donc aussi depuis le téléphone.

- **Reels** : `a_regarder` et `rate` ; partent : `envoi`, `programme`, `en_brouillon` ; refaits : `refaire`,
  `reprise_texte`, et `montage` quand elle l'a demandé.
- **Posts** : brouillons à qui il ne manque rien, des 14 prochains jours, hors posts écrits dans Metricool.
- **Prospects** : mêmes règles que la tâche « Valider les messages » (campagne active, `messages_ready`, jamais
  validé, hors engagement, hors test, hors séquence). Dix à la fois, le reste est compté.
- **Ordre** : l'heure de départ, puis ce qui n'en a pas.
- Une partie en panne ne cache pas les autres : elle est nommée dans `pannes`, et l'écran le dit.

## Règles
- Rien ne part sans son geste. Chaque oui s'annule tant que ce n'est pas parti.
- Un prospect validé ne part pas seul : il attend la prochaine salve. L'écran le dit (la maquette disait « part
  dans la journée », ce n'est pas vrai).
- Tant que `EDITO_REELS_ENVOI` n'est pas `direct`, un Reel accepté arrive en brouillon dans Metricool : l'écran le dit.
- Une légende en cours de correction s'enregistre avant la validation ; si l'enregistrement échoue, rien n'est validé.
- Textes de 12 px au moins, cibles de 44 px, contraste 4,5, mouvement réduit respecté, aucun accord de genre.

## Hors de ce lot
Notification quand un Reel est prêt (il faut un service d'envoi), musique choisie dans la liste complète si le
catalogue est vide, vacances dans le téléphone.
