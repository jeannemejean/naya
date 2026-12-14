# Prospection lisible : suivi du prospect, « À toi de jouer », plus de doublons

Date : 14 déc. 2026. Demandé par Jeanne (seule utilisatrice de la prospection aujourd'hui).

## Intention

Jeanne se perd dans la prospection : les mêmes choses sont répétées à plusieurs endroits et
l'information est difficile à trouver. Ses deux besoins, dans ses mots :

- « Dès que je clique sur sa carte, je veux voir nettement les messages qui ont été envoyés,
  où on en est avec ce prospect. » Aujourd'hui la fiche s'ouvre sur Profil (statut en liste
  déroulante, entreprise, rôle, e-mail) : on ne voit rien du suivi.
- « Dès que je clique sur une campagne, je veux savoir où on en est, si j'ai besoin de faire
  des actions et quelles sont ces actions. » Il faut que ce soit « beaucoup plus fluide ».

Réussite : en un clic sur un prospect, elle sait ce qui est parti, ce qui a répondu et ce qui
vient ; en un clic sur une campagne, elle sait ce qu'elle a à faire et le fait depuis là.

## Décisions de Jeanne (maquettes validées dans le navigateur)

1. **Fiche prospect : version B.** La fiche s'ouvre sur un onglet **Suivi** ; Profil et Audit
   restent en 2e et 3e onglets.
2. **Page campagne : version B.** Un bandeau **« À toi de jouer »** au-dessus des onglets,
   visible quel que soit l'onglet, absent quand il n'y a rien à faire. La campagne s'ouvre sur
   **Prospects** (liste avec filtres par état).
3. **Le Pipeline est retiré.**
4. **Approche 1** (voir plus bas) : le serveur prépare le suivi et les actions ; les écrans
   affichent.

## Ce qui change, écran par écran

### Fiche prospect (LeadDetail)

Onglets : **Suivi** (par défaut), Profil, Audit. L'onglet « Séquence » actuel disparaît, son
contenu passe dans Suivi.

Suivi, de haut en bas :

- **Où on en est** : une phrase. Exemples : « Pas encore contacté · messages à valider »,
  « Invitation envoyée le 10 déc., en attente d'acceptation », « Invitation acceptée · message
  envoyé le 12 déc. · relance prévue le 17 déc. », « A répondu le 13 déc. · séquence arrêtée »,
  « Séquence terminée le 20 déc. sans réponse ».
- **Le fil**, dans l'ordre du temps :
  - étapes **envoyées** : canal, date d'envoi, texte réellement envoyé ; invitation sans note
    affichée comme telle ; « acceptée le … » quand on le sait ;
  - **messages reçus et envoyés hors séquence** (conversation de la boîte Réponses), à leur
    date, les réponses du prospect en vert ;
  - étapes **à venir** : date prévue pour la prochaine (« prévue le 17 déc., annulée s'il
    répond ») et délai relatif pour les suivantes (« +5 jours ») ; texte modifiable s'il est
    rédigé, « rédigée au moment venu » sinon ; écarter reste possible ;
  - les branches de la séquence (si acceptée / si non acceptée) : seul le chemin réellement
    suivi est montré pour le passé ; pour l'avenir, la branche probable (voir « À trancher par
    le constructeur »).
- **L'action qui l'attend, dans le fil, à l'endroit concerné** : Valider / Écarter sur les
  messages à valider ; « Je l'ai envoyé » / « Passer » sur un brouillon LinkedIn à envoyer à
  la main ; Répondre / Traité sur une réponse ; « Invitation acceptée » quand l'invitation est
  partie sans retour.

Profil : inchangé sur le fond (statut, entreprise, rôle, e-mail, enrichissement, suppression),
le statut n'est plus le premier élément de la fiche.

### Page campagne (CampaignWorkspace)

- **Bandeau « À toi de jouer (N) »** sous l'en-tête, une ligne par type d'action, chacune
  avec son bouton :
  - « N prospects : messages à valider » → Relire (filtre la liste sur À valider) ;
  - « N messages LinkedIn à envoyer à la main » → Ouvrir (filtre la liste sur ces prospects) ;
  - « N réponses à traiter » → Ouvrir (une : ouvre la fiche du prospect sur Suivi ; plusieurs :
    l'onglet Réponses filtré sur la campagne) ;
  - « N séquences retenues faute de validation » → Relire ;
  - « N prospects validés prêts : ouvrir une salve ? » → Lancer (le formulaire de salve
    actuel, confirmé avant tout envoi). C'est le **seul** bouton « Lancer une salve ».
  - Une salve en cours s'affiche en une ligne d'information sous le bandeau (« 3 invitations
    par jour jusqu'au 18 déc. »), avec Arrêter.
- **Onglets : Prospects (par défaut), Séquence, Résultats.** L'onglet **Aperçu disparaît** (le
  Suivi d'un prospect le remplace).
- **Onglet Prospects** : filtres en pastilles avec compte (Tous, À valider, Prêts, En cours,
  Ont répondu, Terminés, Écartés), puis la liste ; sélection multiple et actions groupées
  conservées (valider en lot, inscrire, déplacer, archiver, supprimer). Les 4 panneaux empilés
  aujourd'hui au-dessus de la liste disparaissent : validation (carte « à valider »), salves,
  « À envoyer sur LinkedIn », boutons de salve en double. Leur rôle passe au bandeau, aux
  filtres et à la fiche. La recherche automatique de prospects (SourcingAutoCard) et l'ajout
  manuel / Lead Finder restent, en ligne d'outils discrète au-dessus de la liste.

### Entrée de la prospection (OutreachHome)

- Onglets : **Campagnes, Réponses**. Le **Pipeline est retiré**.
- En haut des Campagnes : **« À toi de jouer »** toutes campagnes confondues (mêmes lignes,
  chacune nommant sa campagne, le bouton mène à la campagne filtrée).
- Chaque carte de campagne montre son nombre d'actions en attente.
- **Prospects sans campagne** (5 aujourd'hui, seul le Pipeline les montrait) : une ligne
  discrète « 5 prospects sans campagne » qui ouvre leur liste, avec « Déplacer vers une
  campagne ». (Choix de Claude : sans cela, retirer le Pipeline les rendrait invisibles.)

## Approches considérées

1. **Le serveur prépare le suivi et les actions (retenue).** Deux lectures nouvelles,
   calculées en un seul endroit, testées, réutilisables par le connecteur Claude.
2. Les écrans assemblent eux-mêmes à partir des routes existantes. Plus rapide, mais le calcul
   des dates prévues et des actions serait dupliqué côté écran ; c'est exactement la cause du
   bug de la carte « à valider » (14 déc., 8e1578be) qui lisait une autre source que la
   séquence. Écartée.
3. Retoucher l'existant sans refonte (réordonner les onglets, replier des panneaux). Ne répond
   pas au besoin « où on en est » : l'information n'existe nulle part assemblée. Écartée.

## Lectures serveur (approche 1)

### `GET /api/leads/:id/suivi`

Assemble, pour un prospect de l'utilisatrice (404 sinon) :

- `etat` : { code, phrase } (la phrase « où on en est », en français, prête à afficher) ;
- `fil` : éléments ordonnés par date, chacun { type: envoye | recu | sortant_hors_sequence |
  a_venir, canal, date (réelle ou prévue), dateEstimee: bool, stepId?, role?, texte, sujet?,
  sansNote?, acceptee?, action? } ;
- `action` : l'action qui attend l'utilisatrice sur ce prospect, ou null.

Sources : `lead_sequence_state` (statut, étape courante, nextRunAt, delayAnchorAt, repliedAt),
`outreach_step_sends` + `outreach_messages` (ce qui est réellement parti, avec sentAt et le
texte envoyé), `lead_step_messages` via la même règle que `GET /api/leads/:id/step-messages`
(textes à venir, qualité), `campaign_sequence_steps` (delayDays, condition, canal),
`inbox_conversations` / `inbox_messages` (réponses et échanges), `leads` (validatedAt, stage,
invitation acceptée).

Règle : **le texte affiché pour une étape envoyée est celui qui est parti**
(`outreach_messages.body`), jamais le brouillon actuel.

### `GET /api/prospection/a-faire?campagneId=`

Sans paramètre : toutes les campagnes. Rend une liste de lignes { type, campagneId,
campagneNom, nombre, prospectIds } pour les types : `a_valider`, `linkedin_a_envoyer`,
`reponses_a_traiter`, `retenus_sans_validation`, `prets_pour_salve`, plus `salveEnCours` en
information. Les règles reprennent celles qui existent déjà côté serveur
(prospection-validation, prospection-linkedin-manuel, réponses `a_traiter`, prospection-salves)
au lieu d'en réécrire de nouvelles ; un prospect test (mode test) ne compte pas.

Les deux lectures sont ajoutées à la liste blanche du pont du connecteur et lues par
`naya_prospects` (détail d'un prospect, vue campagne), pour que Claude dise la même chose que
l'écran.

## Contraintes

- Rien ne part sans validation : la refonte ne touche à aucune règle d'envoi, de validation
  ou de salve ; elle ne fait qu'afficher et appeler les routes existantes.
- Pas de migration de base attendue (tout existe en tables).
- Textes de l'interface en français et en anglais (fr.ts / en.ts), tests de clés de locales
  verts ; pas de texte en dur nouveau.
- Look Dusk actuel, tokens naya-* existants, aucune couleur en dur.
- tsc à 0, suite de tests verte.
- Mise en ligne en trois temps, chacun confirmé par Jeanne : (1) fiche prospect + lecture
  suivi, (2) page campagne + lecture a-faire, (3) entrée sans Pipeline.

## Non-objectifs

- Pas de changement de la séquence elle-même, de l'écriture des messages, des règles d'envoi.
- Pas de refonte de l'onglet Réponses (il reste tel quel ; la fiche montre en plus la
  conversation dans le fil).
- Pas de refonte des onglets Séquence et Résultats de la campagne.
- Pas de version mobile spécifique (l'app mobile n'est pas touchée).

## Anti-objectifs

- Une même information affichée à deux endroits avec deux sources différentes.
- Un bouton qui agit sans l'accord de Jeanne (envoi, salve, validation).
- Un prospect qui devient introuvable après le retrait du Pipeline.

## Précisions (après relecture « constructeur »)

Trouvé dans le code :

- **Invitation acceptée** : la source est `leads.linkedinConnectedAt` (posé par la synchro
  Unipile, `linkedin-sync.ts`, ou par le bouton manuel `POST /api/leads/:id/invitation-acceptee`
  qui écrit le même champ). Il n'existe pas de signal « refusée » : « non acceptée » veut dire
  « pas acceptée quand le délai de l'étape suivante échoit », comme le fait déjà
  `sequence-signals.ts`. Pas de migration.
- **Lien étape ↔ texte envoyé** : `outreach_messages.messageType` vaut `step_N` ou
  `step_N_<action>` (prospection-sender.ts), N = rang de l'étape. Jointure par (leadId, N),
  sans migration. Une ligne `outreach_step_sends` en `claimed` sans `sentAt` s'affiche « envoi
  en cours » ; en `draft` (LinkedIn à la main), c'est une action « à envoyer », pas un envoi.
- **Connecteur** : liste blanche dans `server/services/connecteur/pont.ts` ; lecture par
  `lireProspects` (`prospection-gestion.ts`, outil `naya_prospects`). Lectures seules : aucun
  accord en deux temps.
- **Lien de la tâche du planning** : `prospection-verification.ts` mène déjà à
  `?onglet=prospects` ; on y ajoute `&filtre=a_valider`. Un ancien lien `?onglet=preview`
  retombe sur Prospects.

Choix de Claude (Jeanne peut les corriger) :

- **États de la liste, exclusifs, calculés par une seule fonction serveur** utilisée à la fois
  par `a-faire` et par les filtres de la liste (pas de deuxième calcul côté écran) :
  À valider (messages prêts, non validé) · Prêts (validé, pas encore inscrit) · En cours
  (séquence active, en attente LinkedIn ou en pause) · Ont répondu (`stopped_replied` ou
  conversation ouverte) · Terminés (séquence `completed`, `bounced`, `failed`, `unsubscribed`)
  · Écartés (`no_follow` ou `excluded_audience`). `a-faire` rend aussi le compte par état et
  l'état de chaque prospect de la campagne, que la liste utilise pour filtrer.
- **Étape du prospect (`leads.stage`)** : le concept reste ; on la change à la main dans
  l'onglet Profil (liste déroulante actuelle). Les changements automatiques ne bougent pas.
- **Prospects sans campagne** : même liste que l'onglet Prospects (composant réutilisé), filtrée
  sur « aucune campagne », archivés exclus ; « Déplacer vers une campagne » reprend l'action
  groupée existante (`bulk-move`).
- **Prospects test** : leur fil s'affiche normalement (avec le badge test) ; ils ne comptent
  ni dans `a-faire` ni dans les comptes des filtres.
- **Périmètre de `a-faire` sans paramètre** : toutes les campagnes de l'utilisatrice, projets
  clients compris.
- **Dates à venir** : la prochaine étape prend `nextRunAt` ; les suivantes s'additionnent
  depuis elle avec `delayDays`. Toutes sont marquées « estimée » (créneaux 8 h–18 h et pauses),
  sauf ce qui est déjà parti. Le calcul réutilise les règles du planificateur existant
  (`sequence-signals.ts`, prospection-sender.ts) au lieu d'en écrire de nouvelles.
- **Mise en ligne en trois temps** : dès le temps 1, la fiche s'ouvre sur Suivi partout où elle
  s'ouvre (Prospects, Pipeline tant qu'il existe, Réponses).

## À trancher par le constructeur

- Branche future affichée quand l'invitation n'est ni acceptée ni refusée : montrer la
  branche « si acceptée » avec la mention « si elle accepte », et la branche « non acceptée »
  repliée.
- Liens « Relire » du bandeau : filtre par paramètre d'URL (`?onglet=prospects&filtre=a_valider`)
  pour que la tâche « Valider les messages préparés par Naya » du planning y mène directement.
- Ce que deviennent `PreviewTab`, `PipelineBoard`, `ValidationPanel`, `SalvesPanel`,
  `LinkedInAEnvoyer` : supprimés si plus rien ne les utilise, leur logique utile déplacée.
