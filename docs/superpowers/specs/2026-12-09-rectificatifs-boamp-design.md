# Rectificatifs BOAMP — conception (9 déc. 2026)

## Pourquoi
Un acheteur modifie souvent un avis publié : nouvelle date limite, critères, pièces, ou annulation.
Naya ne le voyait pas. Pire, constaté en prod le 9 déc. : un rectificatif eForms (nature
APPEL_OFFRE, état RECTIFICATIF, nouveau n° idweb) repasse le filtre de la veille, est requalifié
par l'IA (payé) et inséré comme un **nouvel** avis. Résultat : 7 paires en double dans la liste de
Jeanne, et l'avis d'origine garde l'ancienne date limite (l'un affiche « passé » alors que le marché
court encore).

## Ce qui est construit
1. **Reconnaître une modification** d'un avis suivi. Un enregistrement BOAMP est une modification
   d'une ligne Naya si son `annonce_lie` cite le n° de la ligne (ou un n° déjà rattaché à elle),
   ou si son `contractfolderid` (dossier eForms) est celui de la ligne. Sans lien ni dossier commun,
   rien n'est rattaché (deux marchés au même intitulé ne sont pas le même marché).
2. **Types** : rectificatif (nature RECTIFICATIF ou état RECTIFICATIF), annulation (nature
   ANNULATION), attribution (nature ATTRIBUTION : le marché est attribué, plus de réponse possible).
3. **Deux chemins, un seul traitement** :
   - la collecte quotidienne : un avis collecté rattaché à une ligne n'est plus « nouveau » (ni IA,
     ni insertion) ; il devient une modification de cette ligne ;
   - un suivi dédié après la collecte : interroge le BOAMP sur les 7 derniers jours de parution pour
     les avis liés aux lignes encore utiles (date limite non passée depuis plus d'un jour, statut
     ni écarté, ni perdu, ni gagné), par paquets de 40 numéros. Il attrape ce que le filtre de la
     veille ne voit pas (rectificatifs FNSimple, annulations, attributions).
4. **Sur la ligne** (migration 0074) : `avis_lies text[]` (n° déjà vus, rend le traitement
   idempotent), `dossier text` (contractfolderid), `modifications jsonb` (historique : n°, type, date
   de parution, ancienne et nouvelle date limite, résumé ≤ 600 caractères tiré de `infosRectif` ou
   `ChangeDescription`, lien). La date limite prend la nouvelle valeur quand l'avis en donne une
   (même pour une ligne importée de Notion : un rectificatif officiel prime). Statut, notes, score
   et premier jet ne sont jamais touchés.
5. **Prévenir** : une tâche (« L'acheteur a modifié l'avis « … » » / « … a annulé … » / « … a
   attribué … ») seulement si Jeanne travaille dessus (statut premier jet prêt, en rédaction ou
   déposé). Lien vers `/appels-offres?ao=<id>`. Les avis seulement repérés le montrent dans la page
   (badge « Modifié » / « Annulé » / « Attribué », historique dans le détail).
6. **Les 7 doublons existants** : réparés une fois, avec accord de Jeanne (données de prod) : la
   ligne rectificative rattachée par lien ou dossier est fusionnée dans l'originale (date limite,
   historique), puis supprimée si elle n'a ni statut changé, ni premier jet, ni note de Jeanne.

## Hors champ (décisions)
- TED : les avis de modification TED ne sont pas suivis dans ce lot (la veille TED les filtre déjà
  par type d'avis ; pas de doublon constaté).
- Pas d'IA : le résumé est le texte publié par l'acheteur, tronqué.
- Paires sans lien ni dossier commun (2 sur 7) : laissées telles quelles.
