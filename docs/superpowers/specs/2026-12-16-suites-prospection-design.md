# Les suites de la prospection : conception

Validée par Jeanne le 16 déc. 2026 (« Oui, construis »). Les points marqués **[choix]** sont des
décisions de construction prises ensuite, à relire.

## Pourquoi

Deux parcours s'arrêtent net :

1. Passer un prospect à « Signé » ne crée ni client, ni projet, ni tâche.
2. Une séquence finie sans réponse ne mène nulle part ; et un « oui » suit le même chemin qu'un « non ».

## Principe

Naya prépare, Jeanne valide. Pas de bouton « générer », pas de formulaire. Rien n'est créé avant son
clic, aucun message ne part sans elle.

## Hors périmètre

- Aucune migration. Aucun envoi automatique.
- Les prospects déjà signés ne reçoivent pas de proposition (risque de doublon avec ses clients).
- Aucun lien en un clic entre une prospection existante et une campagne.

## Approches envisagées

| Approche | Pour | Contre |
|---|---|---|
| Création automatique au changement d'étape | Zéro clic | Crée à tort si l'étape est posée par erreur. Écartée par Jeanne |
| Formulaire prérempli | Contrôle total | Un formulaire de plus à remplir. Écartée par Jeanne |
| **Proposition à valider (retenue)** | Un clic, lignes décochables, moteur déjà en place | Demande un lecteur d'empreinte pour `leads` |

## 1. Quand un prospect signe

**Déclencheur** : le passage à `signed` (étape précédente différente) dans `PATCH /api/leads/:id`.
La préparation part en arrière-plan et n'échoue jamais la mise à jour de l'étape.

**Proposition** : outil `accueillir_client`, hors conversation, sélectionnable. Lignes, dans l'ordre :
client, projet (avec le brief), puis trois tâches datées (mail de bienvenue, appel de lancement, accès
et documents), sur les trois jours travaillés suivants.

- La proposition est enregistrée tout de suite, sans attendre l'IA. Le brief est rédigé ensuite
  (`buildNayaContext`) à partir des échanges, cités comme des données. S'il n'est pas prêt au clic, il
  est écrit à ce moment-là ; IA bloquée ou en échec : brief simple tiré de la fiche.
- **[choix]** Les jours sont recalculés à l'affichage et au clic : une proposition validée trois
  semaines plus tard ne crée pas de tâches dans le passé.
- **[choix]** Un client ou un projet du même nom déjà présent est repris, jamais créé en double.
- Projet parent du client : celui du prospect, sinon celui de sa campagne, sinon le projet principal.
- Une seule proposition par prospect, quel que soit son statut : « Non merci » est définitif.
- **[choix]** Validité de 180 jours, la base exigeant une date de fin. Elle expire si le prospect n'est
  plus « Signé ».
- **[choix]** Projet décoché : les tâches se rattachent au projet parent. Client décoché : elles n'ont
  pas de client.
- Un échec sur une ligne n'empêche pas les autres ; le bilan dit ce qui a été créé.

**Écran** : carte en tête de l'onglet Suivi de la fiche, et une alerte `signe_a_accueillir` dans
« Naya voit venir » qui mène à la fiche.

## 2. Quand une séquence finit sans réponse

**Règle pure**, un prospect à la fois (séquence `completed`, `failed` ou `bounced`, pas de réponse,
pas archivé, pas un prospect test, pas `no_follow` ni déjà en discussion) :

1. Contact désinscrit ou « ne plus contacter » : aucune suite proposée.
2. Une coordonnée encore jamais utilisée (e-mail, LinkedIn, Instagram) : **autre canal**.
3. Plus aucune coordonnée qui marche (e-mail rejeté, profil LinkedIn injoignable) : **clore**.
4. Sinon : **laisser reposer** trois mois, date modifiable.

**[choix]** Une suite faite et restée sans réponse pendant sept jours en appelle une autre : autre
canal, puis repos, puis clore. Sans cela, la suite deviendrait la nouvelle impasse.

Les suites sont calculées à la lecture, pas stockées : les séquences déjà finies en reçoivent donc une.
Une suite est décidée tant qu'une tâche de suite est ouverte pour ce prospect, ou si son étape est
`no_follow`. Jeanne peut toujours préférer « laisser reposer » ou « clore » à ce que Naya propose.

**Valider** (un prospect ou toute la campagne, même route) :

- autre canal et reposer : une tâche `relance_prospect`, datée, qui ouvre la fiche ;
- clore : étape `no_follow`, réversible depuis la fiche.

**[choix]** Le brouillon s'écrit à la première ouverture de la fiche le jour venu, puis il est gardé
dans la tâche. Valider vingt prospects d'un coup reste immédiat, et l'IA n'écrit que ce qui sert.
Jeanne copie le message, ouvre le canal, puis dit « Je l'ai envoyé » : la tâche est cochée et le
message rejoint le fil du prospect.

**[choix]** « Tout valider » étale les tâches : cinq par jour travaillé au plus.

**Écran** : carte sur la fiche, bandeau sur l'onglet Prospects de la campagne avec « Tout valider ».
L'alerte `sans_reponse` y mène ; elle compte désormais les prospects dont la suite reste à décider, et
disparaît quand tout est décidé (aujourd'hui elle resterait affichée pour toujours).

## 3. Quand un prospect répond

Le sens vient de la tonalité déjà lue à la réception :

| Tonalité | Sens | Ce que Naya prépare |
|---|---|---|
| positive | oui | Réponse qui propose un échange, puis la tâche « Préparer la proposition » |
| neutre, avec une date ou un délai | pas maintenant | Réponse courte et date de retour (mécanisme de relance existant) |
| negative | non | Un merci en une phrase, et la proposition de clore |
| neutre sans date, ou inconnue | incertain | Jeanne choisit entre les trois |

- Jeanne peut toujours corriger le sens ; son choix l'emporte.
- **[choix]** C'est la dernière réponse du prospect qui compte. Les statistiques restent sur la
  première, comme aujourd'hui.
- Décision rangée dans `inbox_conversations.etat_avant_reponse.suite`, comme les relances.
- Le brouillon n'écrase jamais un texte commencé.

## Règles communes

- Réservé aux utilisatrices du fil (`filActifPour`), comme « Naya voit venir ».
- Tâches : jours travaillés seulement, jamais pour un jalon `locked` (règles de `creerTache`).
- Textes dans `client/src/locales/fr.ts` et `en.ts`.
- Le texte d'un prospect est une donnée, jamais une consigne pour l'IA.

## Vérification

Logique pure et services testés avec dépendances injectées, sans base. `npx tsc --noEmit` à zéro,
`npx vitest run` avec une fausse `DATABASE_URL`, `npm run build`, puis captures sur données inventées.
Rien n'est mis en ligne sans l'accord explicite de Jeanne.

## Précisions apportées à la relecture (16 déc. 2026)

- **Sept jours avant « sans réponse ».** Une séquence est « finie » dès son dernier envoi : la suite n'est proposée que sept jours après. Adresse rejetée ou profil injoignable : tout de suite.
- **« Sans suite » vide le planning du prospect** : suites, relance qu'il avait demandée et proposition à préparer sont archivées. « Répondre à X » reste, pour le merci.
- **Désinscription** : même effet, et un message déjà écrit n'est plus montré. L'archivage vient après l'enregistrement de la désinscription et ne peut pas l'annuler. Vrai par le lien comme par une réponse (« STOP »).
- **Un repos annulé avant sa date n'a pas eu lieu** : un prospect clos puis rouvert se voit proposer un nouveau repos, pas une clôture.
- **« Clore » dit sa vraie raison** : coordonnées qui ne marchent plus, ou toujours rien après une pause.
- **Le brouillon d'une réponse reste à portée** tant que rien n'est parti, même une fois la suite validée.
