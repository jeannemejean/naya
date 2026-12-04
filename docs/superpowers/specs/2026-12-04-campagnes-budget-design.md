# Campagnes : un budget de production, des déclinaisons, des envies (design)

Date : 4 déc. 2026. Brainstorming avec Jeanne ; les décisions produit sont déléguées à Claude.
Ce qui vient de Jeanne est marqué **(Jeanne)** ; ce que Claude a tranché est marqué **(choix de Claude)**.

## Intention

Naya prévoit trop de posts. La semaine du 7 déc. 2026 : 13 publications en 5 jours ouvrés, sur
4 réseaux plus un DM, venant de deux campagnes qui ne se connaissent pas, chacune écrite séparément.
Jeanne : « je peux pas faire un poste par jour, ça va pas ». Et Naya ne sait pas qu'un même travail
peut servir plusieurs fois (le spec parfum existe deux fois, en deux contenus sans lien).

Le but : Naya part de ce que la personne peut **produire**, pas d'un calendrier à remplir. Un petit
nombre de contenus nouveaux par semaine, chacun décliné sur les réseaux ; des campagnes qui ont un fil
conducteur mais s'écrivent semaine après semaine en tenant compte de ce qui a marché ; et une façon
simple de dire « j'essaierais bien ce genre de contenu ».

## Ce qui existe (à reprendre, pas à refaire)

- Génération en 3 temps (`server/services/openai.ts` : `generateCampaignStrategy` :1333,
  `generateCampaignContent` :1401 qui demande « 10-16 pièces au total », `generateCampaignTasks`).
- `placerPostsCampagne` (`server/services/campagne/placement.ts:420-544`) crée d'avance TOUTES les
  lignes `content` de la campagne, puis leurs tâches de production à rebours (`campagne/production.ts`).
  Appelé par `/launch`, `/regenerate-content`, Repenser.
- Seul plafond : le « rythme de la marque » (préférence mémoire, `campagne/rythme.ts`), appliqué
  **par campagne** ; aucun plafond sans rythme ; aucune coordination entre campagnes ; le circuit de
  présence (`fil/presence.ts`) et les autolistes ajoutent encore par-dessus.
- Médias : R2 en PUT présigné (`/api/media/upload-url`, image/* et video/*), colonnes `content.mediaUrl`,
  `videoMeta`, `postFormat` ; `media_library`, `livrables`.
- Transcription : `/api/transcribe` (Whisper, audio, multer 10 Mo). Rien pour la vidéo.
- `content.crossPostGroupId` regroupe les lignes d'un même post multi-réseaux (compositeur).
- Réception : `content_reception` (manuel/CSV), Metricool lu en direct (`metricool/releve.ts`).
- Publication : Instagram, LinkedIn, Facebook, TikTok (`social-publishers.ts`) ; pas Pinterest ;
  les posts de campagne sont `autoPost:false`.
- Fondations (`fondations`) : motivations d'achat de l'agence (proposées le 3 déc., à valider par Jeanne).

## Objectifs

1. **Budget de production par projet et par semaine.** Jeanne : 3 ou 4 contenus nouveaux au maximum
   par semaine, **2 pour Jeanne (personal branding), 1 ou 2 pour l'agence (Jeanne)**. Tous les
   circuits qui créent des posts (campagnes, présence, autolistes, envies) puisent dans ce budget ;
   rien ne s'ajoute par-dessus.
2. **Contenu source et déclinaisons.** Un contenu nouveau (la « source ») donne plusieurs
   publications sur d'autres réseaux ou à d'autres dates. Jeanne accepte environ 8 à 10 publications
   par semaine **tant qu'elle ne produit que 3 ou 4 choses (Jeanne)**. Une déclinaison ne crée pas de
   tâche de production, seulement « relire » (choix de Claude).
3. **Campagnes : fil conducteur + écriture hebdomadaire (Jeanne : « un entre-deux »).** Au lancement,
   Naya fixe l'idée centrale, les étapes, les messages clés par étape et la suite des sujets dans les
   grandes lignes. Les contenus concrets s'écrivent chaque semaine pour la semaine suivante, dans le
   budget, après lecture de la réception des contenus précédents (Jeanne : « s'inspirer de l'analyse
   des contenus pour apporter un meilleur jugement »). Plus de lignes `content` créées d'avance pour
   toute la campagne.
4. **Les campagnes se partagent le budget.** Deux campagnes du même projet ne s'additionnent pas ;
   quand la demande dépasse le budget, Naya choisit ce qui sert l'objectif prioritaire du projet
   (aujourd'hui : signer 3 clients d'ici mars 2027 pour l'agence) (choix de Claude).
5. **Envies.** L'utilisatrice dit « j'essaierais bien ce genre de contenu » ; Naya l'enregistre comme
   un **essai** rattaché à un pilier et à l'objectif, lui réserve une place dans le budget pendant
   3 à 4 semaines, puis propose garder / adapter / arrêter d'après la réception (Jeanne pour l'idée ;
   durée et bilan : choix de Claude). Exemple de Jeanne : des carrousels où elle décrypte une campagne.
6. **Réels déposés = déjà produits (Jeanne).** Jeanne dépose ses réels montés dans Naya. Un réel
   déposé ne consomme pas le budget de la semaine où il est publié ; Naya le place selon le fil de la
   campagne, **extrait le texte de la vidéo (Jeanne)** et s'en sert pour les déclinaisons et le
   Substack. Il sera publié automatiquement quand les connexions le permettront ; d'ici là Naya
   prépare tout et rappelle.
7. **Substack, nouveau canal (Jeanne), une fois par semaine (Jeanne), pour Jeanne.** Le Substack de
   la semaine traite **le même sujet qu'un des réels où elle commente quelque chose (Jeanne)** : réel
   + Substack = un seul contenu source. Pas d'API officielle : Naya rédige le texte, Jeanne le colle
   et publie (tâche « Publier sur Substack »).
8. **Les posts déjà prévus en trop** ne sont pas supprimés d'un coup : à la mise en service, Naya
   propose (proposition validable, mécanisme `agentPropositions`) d'en garder certains comme sujets
   de la suite et d'archiver le reste (choix de Claude).

## Non-objectifs (pour ce chantier)

- **Pas de banque de contenus (Jeanne : « ça m'intéresse pas »).** Pas de réserve de posts générés
  d'avance dans laquelle Naya puiserait.
- Nourrir Naya de rapports de bonnes pratiques en communication (piste « recherche apprise ») : un
  chantier à part, plus tard ; ce design doit seulement laisser la place de l'injecter dans l'étape
  « fil conducteur » et l'écriture hebdomadaire.
- Publication Pinterest et Substack automatiques ; Instagram insights (permission manquante).
- Les règles de la matrice JMD par tâche (consigne avec motivation, preuve, objection, offre ;
  preuves réelles, analyses identifiées, chiffres documentés) : proposées le 3 déc., mises en pause
  par Jeanne au profit de ce chantier. Les contenus sources de l'agence portent déjà leur motivation
  (`content.angle`) ; la consigne détaillée viendra ensuite.
- Le suivi par mission (honoraires, coûts, temps, satisfaction) et le rythme de pilotage.

## Anti-objectifs (échec même si « ça marche »)

- Une semaine où la personne doit produire plus que son budget, quelle que soit la source des posts.
- Une envie qui fait grossir la semaine au lieu de prendre une place.
- Des chiffres universels : le budget, la répartition et les canaux sont **propres à chaque
  utilisatrice** (mémoire « Naya 100 % sur-mesure ») ; les valeurs de Jeanne ne sont pas des défauts.
- Juger un contenu sur les vues seules : la réception utile suit l'arbre de KPI de la personne
  (conversations, demandes, rendez-vous d'abord ; vues, enregistrements et partages pour comprendre).
- Casser le fil d'une campagne pour courir après un chiffre.

## Contraintes

- i18n (`fr.ts`/`en.ts`), garde anti-texte en dur ; tenir à 390 px.
- Push sur main = déploiement, seulement avec le « oui » de Jeanne ; jamais de test d'une fonction
  qui publie via la file globale de la prod ; pas d'API privée non documentée (donc pas de Substack
  automatique).
- Migration Drizzle numérotée si besoin (dernière en prod : 0061).
- Les campagnes en cours de Jeanne (« Saisons, regards, désirs », « Rendre mon regard visible ») doivent
  passer au nouveau modèle sans perdre leur fil.

## Précisions tranchées après relecture (choix de Claude)

1. **Unité du budget = un contenu à produire** : un réel à tourner, un carrousel à concevoir, un texte
   de fond (Substack) à écrire. Ne comptent pas : les déclinaisons, les messages de prospection
   (module prospection), les republications automatiques (autolistes : aucune en base pour Jeanne au
   4 déc. ; les « 3 posts par jour automatisés » de l'agence se font hors de Naya). Les 8 à 10
   publications ne sont pas un plafond appliqué : c'est la conséquence des déclinaisons.
2. **Le budget est un maximum**, jamais un objectif à remplir : une semaine peut rester sous le budget
   s'il n'y a rien de juste à faire. Limites par projet (Jeanne 2, agence 2 ; Jeanne a dit « 1 ou 2 »
   pour l'agence : Naya vise 1 et monte à 2 seulement pour une campagne en phase de lancement ou un
   essai), soit 4 au total au maximum.
3. **L'écriture hebdomadaire crée directement des brouillons** (`status:'draft'`, `autoPost:false`),
   comme aujourd'hui, sans étape de validation : Jeanne les voit et les modifie comme les autres posts.
   Les tâches de production de la semaine sont créées en même temps.
4. **Réel déposé** : il a consommé sa place la semaine où il a été tourné ; sa publication ne coûte
   rien. Le Substack tiré de sa transcription est rédigé par Naya et ne prend pas de place (réel +
   Substack = une source, comme l'a dit Jeanne). Ses déclinaisons ne comptent pas.
5. **Priorité entre circuits quand la demande dépasse le budget** : d'abord un essai en cours (sa
   place est réservée), puis la campagne qui sert l'objectif prioritaire du projet (le plan validé
   `plans_objectif` s'il existe, sinon `activeBusinessPriority`), puis les autres campagnes, puis le
   circuit de présence.
6. **Bascule des campagnes en cours** : ne sont concernés que les posts futurs non publiés dont aucune
   tâche de production n'est faite et qui n'ont pas de média ; les autres restent. Leurs tâches de
   production non faites partent avec eux (archivées, pas supprimées). Le fil existant
   (`phases`, `messagingFramework`) est gardé et sert de fil conducteur.
7. **Déploiement par utilisatrice derrière un drapeau** (comme `FIL_CONDUCTEUR_USERS`) ; Jeanne
   d'abord. Sans budget réglé, l'ancien comportement continue jusqu'à ce que la question soit posée.
8. **Une déclinaison réutilise le média ou le texte de la source** (même vidéo, extrait, citation,
   texte seul). Si elle demande un nouveau visuel, c'est une nouvelle source et elle compte dans le
   budget.

## Laissé au constructeur

- Où stocker le budget (colonne projet ou préférences) et comment l'utilisatrice le règle (la question
  peut être posée une fois, comme le profil de journée) ; ce qui remplace la préférence « rythme ».
- Le lien source → déclinaisons (nouvelle colonne parent ou extension de `crossPostGroupId`).
- Quand l'écriture hebdomadaire tourne (jour, heure) et sur quel horizon exact (semaine suivante).
- La transcription vidéo (extraction audio côté serveur depuis R2, limite des 10 Mo de multer).
- Le format de l'essai (table ou JSON) et l'écran où l'on dit une envie (fil d'accueil, page
  campagnes, conversation avec l'agent).
- Comment le fil conducteur est stocké (les colonnes jsonb `phases`/`messagingFramework` existent).
