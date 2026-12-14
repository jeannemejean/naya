# Connecteur : Claude gère toute la prospection (design)

Validé par Jeanne le 14 déc. 2026.

## Pourquoi

Jeanne pilote ses campagnes depuis Claude (claude.ai) et veut qu'il puisse « faire absolument
tout » ce qu'elle fait dans l'écran Prospection : supprimer et modifier des prospects, retoucher
leurs messages, agir dans leurs discussions, et envoyer. Aujourd'hui le connecteur sait seulement
lire, créer et modifier une campagne, et ajouter des prospects.

## Décisions de Jeanne

- Claude peut envoyer (choix A), **avec son accord à chaque envoi**.
- Même règle d'accord pour les suppressions.
- Approche : Claude « appuie sur les mêmes boutons » que l'écran.

## Buts / non-buts / anti-buts

- But : parité avec l'écran Prospection et la boîte Réponses, sans nouvelle logique métier.
- Non-but : la recherche de prospects, l'enrichissement payant (Bright Data, Icypeas), les règles
  apprises, les réglages d'expéditeur et de connexions (Gmail, LinkedIn).
- Anti-buts : un message qui part sans que Jeanne ait dit oui à ce texte-là ; un comportement qui
  diffère de l'écran (séquence non arrêtée, compteur de validation faux) ; un outil du connecteur
  qui touche un autre compte que celui du jeton.

## Approches considérées

1. **Pont vers les routes existantes (retenue).** Chaque outil appelle, dans le même serveur, la
   route HTTP que l'écran appelle, au nom de l'utilisatrice du jeton. Parité garantie, aucune
   logique copiée, les corrections futures de l'écran valent aussi pour Claude.
2. Extraire la logique des routes dans des services communs : plus propre, mais retouche des
   routes sensibles (PATCH prospect, « pas une réponse ») avec risque de régression.
3. Réécrire la logique dans le connecteur : divergence certaine. Écartée.

## Conception

### Le pont (`server/services/connecteur/pont.ts`)

- `appelerNaya(userId, methode, chemin, corps?)` → `{ statut, corps }`, par `fetch` sur
  `http://127.0.0.1:${PORT || 3000}` (même lecture que `server/index.ts`) avec `Authorization: Bearer <generateJWT(userId)>` (le chemin
  mobile d'`isAuthenticated`, déjà en production).
- Le cookie de session renvoyé est gardé en mémoire par utilisatrice et renvoyé ensuite, pour ne
  pas créer une session en base à chaque appel.
- Seuls les chemins d'une liste blanche (routes prospects, séquences, réponses, campagnes,
  salves, routine) sont acceptés ; tout autre chemin est refusé avant l'appel.
- `fetch` injectable pour les tests.

### L'accord en deux temps (`server/services/connecteur/confirmation.ts`)

- Une action sensible appelée sans `confirmation` n'exécute rien : elle renvoie l'aperçu exact
  (destinataire, canal, texte, ou liste de ce qui sera supprimé) et un code.
- Code = HMAC(secret du connecteur, userId + action + arguments normalisés + expiration),
  valable 10 minutes, à usage unique (codes utilisés gardés en mémoire jusqu'à expiration).
- Rappel avec `confirmation` : le code est revérifié contre les arguments reçus ; un texte modifié
  entre-temps invalide le code (nouvel aperçu à montrer).
- La description de chaque outil impose de montrer l'aperçu et d'attendre son « oui » explicite
  avant de rappeler avec le code.
- Actions concernées : envoyer une réponse ; valider un prospect (un prospect retenu en séquence
  repart à la validation) ; inscrire en séquence (un prospect ou plusieurs) ; ouvrir une salve ; au-delà de 5 prospects (`ENROLEMENT_DIRECT_MAX`), l'inscription passe par une salve, comme à l'écran ;
  supprimer des prospects ; supprimer une campagne ; et, après la revue finale, tout ce qui change ce qui partira ou relance des envois : réécrire le message d'un prospect validé, changer l'e-mail ou le LinkedIn d'un prospect validé, « invitation acceptée », « pas une vraie réponse ». L'accord de validation signe aussi les textes montrés : un message réécrit entre l'aperçu et le oui invalide le code.

### Les outils (`server/services/connecteur/prospection-gestion.ts` + enregistrement dans
`routes-connecteur.ts`)

| Outil | Routes appelées |
|---|---|
| `naya_prospects` (lecture) | liste : `GET /api/leads` filtrée (campagne, étape, recherche texte) ; détail : la fiche tirée de `GET /api/leads`, puis `GET /api/leads/:id/step-messages`, `/sequence-state`, conversation via `GET /api/reponses` + `GET /api/reponses/:id` |
| `naya_modifier_prospect` | `PATCH /api/leads/:id` (fiche, étape), `PATCH /api/leads/:id/brief`, `POST /api/leads/bulk-move`, `POST /api/leads/bulk-archive` |
| `naya_supprimer_prospects` (accord) | `POST /api/leads/bulk-delete` (≤ 100) |
| `naya_message_sequence` | `PUT /api/leads/:id/step-messages/:stepId`, `POST …/ecarter` |
| `naya_sequence_prospect` | `POST /api/leads/:id/validate` (accord), `/unvalidate`, `/enroll` (accord), `/unenroll`, `/invitation-acceptee` ; plusieurs : `POST /api/prospection/campaigns/:id/enroll` (accord) |
| `naya_discussion` | `POST /api/reponses/:id/proposition`, `/traitee`, `/pas-une-reponse`, `/relances/:mid/{valider,refuser,texte,date,proposition}` |
| `naya_envoyer_reponse` (accord) | `POST /api/reponses/:id/envoyer` |
| `naya_campagne_action` | `DELETE /api/prospection/campaigns/:id` (accord), `POST …/salves` (accord), `GET …/salves`, `POST /api/prospection/salves/:id/arreter`, `PATCH …/routine`, `POST …/routine/run` |

- Chaque refus de route (409, 404, 400…) est traduit en une phrase française claire pour Claude
  (ex. `messages_a_revoir` → la liste des messages à revoir et l'option `forcer`).
- Lire une discussion la marque lue, comme à l'écran.
- Les instructions du serveur et le texte `DEROULE` de `prospection.ts` sont mis à jour : la phrase
  « elle valide chaque prospect et lance l'envoi dans Naya » devient la règle de l'accord.
- Les descriptions renvoient vers `naya_prospects` pour obtenir les identifiants.

### Tests

- Unitaires : pont (liste blanche, jeton, cookie, erreurs), confirmation (code valide, expiré,
  réutilisé, arguments modifiés), chaque outil avec un faux `appeler` (bonnes routes, bons corps,
  aperçu sans exécution, traduction des refus).
- Routes connecteur : la liste des outils attendue.
- Intégration locale sur une branche Neon jetable, serveur local avec
  `NAYA_SANS_TACHES_DE_FOND=1` ; les envois sont simulés (aucune connexion Unipile/SendGrid
  réelle) : jamais d'envoi réel vers un prospect pendant les essais.

## Laissé au constructeur

- Format exact des aperçus et des listes renvoyées à Claude (court, lisible, avec les ids).
- Limites de taille des listes (pagination simple par `limite`/`depuis`).
