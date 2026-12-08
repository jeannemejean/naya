# Le cerveau : l'objectif pilote la prospection et le contenu (chantier A)

Date : 8 décembre 2026. Brainstorm avec Jeanne.

Ce chantier est le premier de quatre :
- **A. Le cerveau** : ce document.
- **B.** Jeanne relaie les posts de l'Agence.
- **C.** L'engagement nourrit une prospection « tiède ».
- **D.** Substack et articles LinkedIn.

B, C et D seront brainstormés plus tard, un par un. Ce chantier prolonge la spec `2026-12-02-intelligence-taches-design.md` (bibliothèque de méthodes, plan à rebours, leviers, placement), qui est en ligne.

## Pourquoi

Jeanne, le 8 déc. :

> « l'Agence a un objectif et Naya doit tout déduire en tant qu'action de cet objectif et de sa bonne réalisation. Si je dis qu'il me faut signer 3 clients dans 6 mois, Naya doit placer toute la prospection et le contenu de manière à bien réaliser cet objectif et me donner les tâches à accomplir correspondantes. »

Quand je lui ai reformulé ce chantier, elle a répondu : « oui c'est exactement ça ».

### Ce qui existe déjà

- **L'objectif et son plan à rebours.** L'objectif 7 « Signer 3 nouveaux clients », à échéance le 4 mars 2027, a un plan validé le 3 déc. : `plans_objectif` id 1. Ce plan s'appuie sur la méthode « premier client, agence créative », qui résume 25 récits sourcés (`server/services/methodes`). Il a des phases et des leviers avec leurs cadences, il produit des tâches, rattrape les retards et place les tâches selon le profil de journée.
- **Il ne pilote ni le calendrier de contenu ni la prospection.**
  - Les campagnes marketing (`campaigns`, et leur `content_plan`) sont générées par `generateCampaignContent` (`server/services/openai.ts`, vers la ligne 1420), sans rien savoir de l'objectif ni de la prospection. Sa règle de rythme interdit même les messages de prospection.
  - Les campagnes de prospection (`prospectionCampaigns`, `shared/schema.ts:1104`) et leurs vagues (`prospectionSalves`) sont créées à la main. Une vague démarre d'un clic, sans date prévue.
- **Le seul lien entre les deux** est `prospectionCampaigns.linkedCampaignId` vers `campaigns`.
- **Les déclinaisons** sont produites par `declinaisons()` (`server/services/campagne/budget/pieces.ts:88`), avec au plus 2 par source. Le budget de production est réglé par projet.

## Ce que Jeanne veut (décidé par elle)

1. **L'objectif est le chef d'orchestre.** À partir de l'objectif, de son échéance et de la méthode, Naya déduit :
   - **les campagnes de prospection** à mener (cible, thème, marché) et **quand** envoyer chaque vague. Exemple : la campagne anglaise, avec des conversations en février, quand les marques préparent leur saison (rapport de recherche du 8 déc.) ;
   - **le calendrier de contenu** qui les accompagne ;
   - **les tâches** correspondantes, placées dans ses journées par les mécanismes existants.
   - **De nouvelles pistes aussi** (Jeanne, 8 déc. : « oui, propose aussi de nouvelles pistes »). Naya ne se limite pas aux cibles et dossiers existants : elle peut proposer un marché ou une cible auxquels Jeanne n'a pas pensé.
2. **Le rythme du contenu de l'Agence** : 2 posts natifs par semaine, qui portent le thème de la prospection du moment.
   - L'un est un **regard** : le point de vue de l'Agence.
   - L'autre est un **coulisses** : le travail montré, comme les specs ou la façon de créer une campagne.
   - **Chacun sort sur Instagram ET sur LinkedIn.** Ce n'est pas 1 post Instagram et 1 post LinkedIn.
   - Jeanne : ce qui fait que les gens contactent l'agence, ce sont les posts qui donnent son point de vue et ceux qui montrent son travail.
3. **Le calage dans le temps** : du contenu sur le thème avant chaque vague, puis pendant.
4. **Jeanne est la porte d'entrée humaine.** Les messages de prospection partent de son LinkedIn, sur un ton perso. Son propre plan de contenu tient compte du thème. Le relais lui-même, c'est le chantier B.
5. **La langue suit le marché, pour l'Agence seulement.** Pendant une campagne anglaise, l'Agence mélange des posts en anglais et des posts en français. **Les posts de Jeanne restent en français** (Jeanne, 8 déc.).
   - **La langue se choisit par post, pas par réseau.** Un post en anglais l'est sur Instagram ET sur LinkedIn. Exemple : le regard en anglais, le coulisses en français.
6. **Les garde-fous :**
   - jamais de post purement commercial ;
   - jamais « une voix française » comme argument : on parle de la saison du prospect en Angleterre ;
   - une marque prospectée est citée **seulement pour la complimenter**, avec une touche Agence JMD (ce que nous y voyons, comment nous l'aurions prolongée), sans critique ni pitch déguisé.
7. **Chaque pièce et chaque tâche porte sa raison en une phrase.** La raison dit en quoi la pièce sert l'objectif. Exemple : « Vague UK du 15 févr. : montre comment on construit un concept de saison, ce que ces fondateurs achètent aujourd'hui à la pièce. »
   - **Affichage :** un petit point avec une icône sur la carte du post, dans le calendrier de l'atelier. La raison s'affiche au survol.

## Objectifs (succès)

- **Une frise qui montre tout.** Depuis le plan à rebours d'un objectif, Naya propose les campagnes de prospection (cible, thème, marché, dates des vagues) et le calendrier de contenu qui va avec. Jeanne les voit dans la frise et les valide avec le plan, comme le reste.
- **Le contenu porte la prospection du moment.** Le plan de contenu du projet lit les campagnes de prospection actives et les vagues prévues. Il respecte les points 2 à 6, dans le budget de production.
- **Chaque pièce garde sa raison.** Elle est enregistrée sur la pièce et visible depuis le calendrier.
- **Le test de Jeanne :** devant le plan, elle se dit « j'aurais même pas pensé à le faire comme ça ».

## Hors périmètre

- Le relais automatique par Jeanne (B), l'engagement vers la prospection (C), Substack et les articles (D).
- Envoyer ou publier quoi que ce soit de nouveau : les vagues prévues restent lancées par les mécanismes d'envoi existants.

## Anti-objectifs (échec même si ça marche)

- Un fil de posts commerciaux, ou de prospection publique déguisée.
- Une marque prospectée critiquée ou nommée comme une cible.
- Des raisons génériques (« renforce la notoriété ») qu'on pourrait coller sur n'importe quel post.
- **Une règle codée en dur pour l'Agence JMD.** Le rythme regard/coulisses, la paire de réseaux et le mélange de langues viennent de la méthode et des données du projet. Naya est sur-mesure pour chaque utilisateur.
- Un plan qui empile les campagnes de prospection au-delà de ce que les journées de Jeanne peuvent absorber.

## Contraintes

- **Pas de déploiement pendant un travail de fond** : faire la vérification « calme » avant chaque push.
- **Ne jamais tester une fonction qui agit vers l'extérieur via la file globale de prod.**
- **Migrations Neon additives.**
- **i18n fr/en** pour tout texte d'interface.
- **Le plan validé reste la source de vérité.** Rien n'est créé (campagne, vague, post) tant que Jeanne n'a pas validé, même règle que le plan à rebours.

## Laissé au constructeur

- Où stocker le marché et la langue d'une campagne de prospection : reprendre l'ICP (`searchCountry`, `searchLanguage`) ou ajouter des colonnes. Jeanne doit pouvoir les corriger.
- Comment représenter une vague prévue : date planifiée sur `prospectionSalves` ou sur l'étape du plan.
- Comment rattacher un dossier de recherche (comme le rapport anglais) à une campagne de prospection.
- Le champ de la raison sur la pièce du plan, et son passage jusqu'à `PostAtelier`.
- Comment la paire « une source, deux réseaux » s'articule avec `declinaisons()` et le budget.

## Mes choix (Claude), à vérifier par Jeanne

- **Quand Naya lit la prospection :** à la création et au « Repenser » d'un plan de contenu, puis à chaque écriture de la semaine, pour suivre les campagnes qui démarrent ou s'arrêtent.
- **Quelle campagne marketing porte le thème :** celle déjà liée à la campagne de prospection (`linkedCampaignId`), sinon la campagne active du projet de l'objectif.
- **D'où vient le rythme regard/coulisses :** il entre dans la méthode, au levier « contenu agence », puis dans le plan de l'objectif. Jeanne le règle dans la frise, comme les autres cadences. Il n'est écrit en dur nulle part.
- **Deux campagnes de prospection actives la même semaine :** la priorité va à celle dont la vague est la plus proche. Si les deux vagues tombent la même semaine, chacune prend un des deux posts.
- **Sur téléphone :** toucher le point ouvre la raison.
- **Une pièce sans raison n'a pas de point.** C'est le cas des posts créés à la main et des anciens plans.
- **Longueur de la raison :** environ 160 caractères au plus. Elle nomme la vague ou la campagne quand il y en a une.
- **Une nouvelle piste est signalée comme telle.** Elle porte l'étiquette « piste de Naya » et une phrase qui explique pourquoi elle sert l'objectif. Elle ne devient pas directement une campagne : elle commence par une tâche de recherche (comme le rapport anglais), et la campagne n'est proposée qu'une fois ce dossier lu par Jeanne.
- **Sans objectif validé, le plan de contenu se comporte comme aujourd'hui.**
- **Une vague ne part jamais seule.** À sa date prévue, Naya donne à Jeanne la tâche « Lancer la vague … », placée le matin, avec le rattrapage habituel si elle glisse. L'envoi reste le mécanisme existant : un clic, puis la file.
- **Pas de nouvelle validation du plan déjà validé.** Pour un plan déjà validé, comme le plan id 1, Naya propose seulement la couche « prospection + contenu » par-dessus. Jeanne la valide d'un coup ou la modifie, dans la frise.
- **Ce qui existe déjà est respecté.**
  - Naya propose de rattacher les campagnes déjà créées au lieu d'en recréer.
  - Les posts publiés, programmés ou déjà écrits ne sont jamais déplacés ni réécrits.
  - Seules les pièces futures encore non écrites peuvent changer, et seulement dans la proposition validée.
- **Le compte des posts.** Le regard et le coulisses SONT les 2 contenus natifs hebdomadaires de l'Agence, dans son budget de production. Leur version sur l'autre réseau est leur déclinaison et ne compte pas en plus. Les réels de Jeanne relèvent de son propre projet.
- **Le contenu de Jeanne dans ce chantier.** Son plan reçoit seulement le thème du moment comme matière de sujets. Le relais des posts de l'Agence, c'est B.
- **Une campagne proposée est prête à temps.** À la validation, Naya crée la campagne de prospection avec sa cible, son offre et son angle. Elle prépare la liste de prospects et les messages avec le pipeline existant, environ 7 jours avant la vague, dans les limites d'usage déjà en place. Jeanne n'a plus qu'à relire et lancer.
