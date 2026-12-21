# Supprimer un prospect depuis Réponses, et supprimer une campagne de prospection

Accord de Jeanne le 21 déc. 2026 (« Oui, construis »), sur la proposition faite à partir de sa capture.

## Pourquoi

Jeanne : « Il faut aussi que je puisse supprimer des prospects au besoin, parce que ça, par exemple,
c'était une campagne Test, je veux que ce soit supprimé et je peux pas la supprimer. »

Sa boîte « Réponses » doit ne montrer que de vraies conversations. Le prospect « test » (prospect du
mode « Envoyer un test », campagne « Test ») y attend depuis le 6 nov. Aujourd'hui :
- la suppression d'un prospect n'existe qu'en bas de sa fiche ; rien n'y mène depuis Réponses ;
- une campagne de prospection ne se supprime pas à l'écran (seulement « Mettre en pause ») ; la route
  serveur existe mais archive les prospects, et leurs conversations restent dans Réponses.

## Objectifs

1. Réponses : « Supprimer ce prospect » sur la conversation ouverte (À traiter et Traitées).
2. Campagne : « Supprimer la campagne », avec le choix de supprimer aussi ses prospects.

## Hors objectifs

- Supprimer « test » ou la campagne « Test » sur la vraie base : Jeanne le fera avec les boutons.
- Masquer dans Réponses les conversations des prospects archivés (comportement actuel gardé).
- Accélérer la suppression (un prospect à la fois, une transaction chacun : inchangé).

## Anti-objectifs

- Effacer l'historique d'une vraie campagne sur un clic de trop : la case est décochée par défaut.
- Supprimer quelque chose à moitié : une campagne n'est supprimée que si tous ses prospects ont pu partir.

## Contraintes

Sans migration. Textes dans `fr.ts` et `en.ts`. Aucun appel IA. Zéro erreur TypeScript.

## Approches considérées

- **Retenue** — réutiliser la suppression existante d'un prospect (même boîte de confirmation que la
  fiche) dans la conversation ; pour la campagne, une seule requête serveur qui supprime d'abord chaque
  prospect (une transaction chacun), puis la campagne. Le serveur garantit le « tout ou rien » côté
  campagne, testable sans base.
- Le client supprime les prospects par lots puis la campagne : deux gestes réseau, et la garantie
  dépend du client (prospects que la liste du client ne connaît pas archivés en silence). Écartée.
- Supprimer la campagne en archivant toujours les prospects (route actuelle) : « test » resterait dans
  « À traiter ». Écartée comme seul comportement, gardée comme choix par défaut.

## Conception

### Réponses (ConversationView)
En haut à droite de la conversation : « Supprimer ce prospect » (discret, rouge, icône corbeille), loin
d'« Envoyer ». Ouvre `SupprimerProspectsDialog` avec l'id du prospect. Après suppression : la
conversation se ferme, liste et compteur se rafraîchissent (déjà invalidés par `useDeleteLeads`).

### Campagne (CampaignWorkspace)
À côté de « Mettre en pause » et « Envoyer un test » : « Supprimer la campagne ». Boîte de confirmation :
- titre « Supprimer la campagne « {nom} » ? » ;
- « Sa séquence et les messages préparés pour elle partent. Ce qui est déjà parti ne revient pas. » ;
- case (décochée) « Supprimer aussi ses {n} prospects et leurs réponses — sans retour. » ;
- décochée : « Ses prospects sont archivés : rien n'est effacé. » (pas de case si n = 0).
Après suppression : retour à la liste des campagnes, message de confirmation.

### Serveur
`DELETE /api/prospection/campaigns/:id?prospects=supprimer` (sinon : archiver, comportement actuel),
déplacé dans `server/routes-suppression-campagne.ts` (dépendances injectées) :
- id invalide → 400 ; campagne pas à elle → 404 ;
- `supprimer` : tous les prospects rattachés (archivés et prospects test compris) passent par
  `deleteLeads` ; un refus (envoi en cours, erreur) → 409, la campagne est gardée, rien d'autre ne
  bouge pour les prospects refusés ; sinon la campagne est supprimée ;
- dans les deux cas, `deleteProspectionCampaign` range (archive) la tâche ouverte
  « Valider les messages préparés… » de cette campagne, qui sinon resterait au planning.

## Laissé au constructeur

Emplacement exact des boutons dans les en-têtes, libellés anglais, messages d'erreur.
