# Suivre un salon, de la prospection aux posts d'après

Demandé par Jeanne le 28 déc. 2026. Proposition et maquette montrées dans la conversation, accord : « Oui, construis-le ».

## Pourquoi

La prospection a annoncé sa venue à Who's Next (sam. 16 janv. 2027) à des dizaines de marques. Le planning et les
posts ne le savaient pas : dates fausses, tâche en double, posts d'après vides et sans lien. Naya doit suivre seule
un événement décidé dans la prospection, avant, pendant et après.

## Ce que ça fait

1. **Repérer.** Une campagne de prospection active écrit qu'elle sera présente à un salon : Naya ouvre une fiche et
   prépare toute la suite. Deux campagnes sur le même salon : une seule fiche. Elle valide une fois, ligne par ligne si
   elle veut.
2. **Avant.** Un post d'annonce sur chaque compte. Un post déjà prévu est repris, jamais recréé.
3. **Le jour même.** La journée est bloquée dans le Planning, même un samedi. Sur téléphone : cocher les marques
   rencontrées, dicter une note, ajouter une photo ou une marque.
4. **Après.** Les messages aux marques rencontrées sont prêts à relire le premier jour travaillé. Les posts d'après
   s'écrivent avec ses notes. Sans notes, Naya les demande et n'invente rien.
5. **Changement ou annulation.** Planning et posts suivent. Les messages pas encore partis qui annoncent l'ancien jour
   sont retenus. Naya liste les marques déjà prévenues.

Un voyage de prospection suit le même chemin.

## Ce que ça ne fait jamais

- Envoyer un message, publier ou valider un post, cocher une tâche.
- Créer quelque chose avant son accord, supprimer ce qu'elle a écrit.
- Inventer une rencontre, une phrase entendue ou une date absente du texte de la campagne.
- Ajouter un onglet au menu ou un bouton « générer ».

## Approches envisagées

| Approche | Pour | Contre |
|---|---|---|
| **Une fiche par salon, reliée aux campagnes et aux comptes (retenue)** | une seule vérité pour le planning, les posts et les messages | deux tables de plus |
| Noter le salon dans chaque campagne | aucune table | en double dès que deux campagnes parlent du même salon, ce qui est son cas |
| S'appuyer sur l'agenda Google | rien à lire dans les textes | les salons n'y sont pas |

## Comment

**Tables** (migration additive) : `salons`, `salon_rencontres`. Colonnes : `content.salon_id`, `content.salon_role`
(`annonce`, `jour`, `apres`), `prospection_campaigns.salons_lus` (empreinte du texte déjà lu).

**Lecture.** Passage du matin, seulement si le texte de la campagne a changé. L'IA rend nom, lieu, dates, jours de
présence et la phrase qui le prouve. Le code refuse une phrase absente du texte, une date impossible ou passée. Jour
de présence inconnu : la fiche le demande.

**Suite.** Un appel IA par compte : il reconnaît, parmi les posts et tâches existants, ceux qui parlent du salon, et
propose titre et idée pour ce qui manque. Le code choisit les dates et vérifie les rôles.

**Jour bloqué.** Le mécanisme des vacances (journée fermée, tâches déplacées puis rendues), avec une note qui porte la
fiche. Il ne s'affiche pas comme des vacances. Si une tâche de visite existe déjà ce jour-là, elle suffit : rien n'est
bloqué.

**Messages retenus.** Juste avant un envoi, un message ne part pas s'il nomme un salon annulé, s'il nomme un salon en
donnant l'ancien jour, ou si c'est un premier contact qui annonce un salon déjà passé. Corriger le texte suffit à lever
la retenue.

**Marque rencontrée.** La cocher met ses relances automatiques en pause ; la décocher les rend.

**Écrans.** Une page `/salons/:id` dont le contenu suit le moment (à valider, avant, jour même, après). On y arrive par
une ligne d'Aujourd'hui, par le Planning, par la campagne et par la tâche du lundi.

**Interrupteur** `SALONS_USERS`, par utilisatrice. Éteint : aucun appel, aucune lecture, aucun affichage.

## Mes choix, à corriger si besoin

- Une annonce et un post d'après par compte ; un post d'après en anglais en plus si une des campagnes est en anglais.
- Comptes : le projet de la campagne, les projets liés, et tout projet dont un post nomme déjà le salon.
- Semaine déjà pleine (autant de posts que d'habitude sur ce réseau) : l'annonce prend la place d'un sujet pas encore
  écrit, qui recule d'une semaine, et la fiche le dit.
- Une marque rencontrée n'est pas nommée dans un post, sauf si sa note générale la nomme.
- Sans note sur une marque, Naya ne prépare pas de message : elle demande une phrase.
- Pas d'ajout de salon à la main dans cette version : tout part de la prospection.
