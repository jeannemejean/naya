# Campagnes, lot 2 : la semaine s'écrit après lecture de la réception

Date : 9 déc. 2026. Jeanne : « je te laisse faire, ne me pose pas de question ». Toutes les décisions ci-dessous sont des **choix de Claude**, sauf ce qui vient de la spec du 4 déc. (`2026-12-04-campagnes-budget-design.md`, objectif 3 : « s'inspirer de l'analyse des contenus pour apporter un meilleur jugement »).

## Ce qui existe (lot 1, en ligne)

Chaque matin à partir du jeudi, l'auto-planner écrit la semaine suivante (`campagne/budget/ecrire-semaine.ts`) : il prend dans le fil de chaque campagne (`campaigns.content_plan`) les pièces prévues pour cette semaine, dans le budget de production, et les place avec leurs déclinaisons. Les pièces ont été écrites au lancement de la campagne et ne bougent plus.

## Ce que ce lot ajoute

Avant d'écrire la semaine suivante, Naya **relit l'accueil des posts publiés** du projet sur les 4 dernières semaines, puis **retouche les pièces de la semaine** de chaque campagne :
- **garder** la pièce telle quelle ;
- **adapter** son sujet, son format ou sa consigne de rédaction ;
- **avancer** une pièce plus tardive de la même étape du fil, qui prend la place (la pièce remplacée glisse à la semaine de l'autre : rien ne se perd).

Le nombre de pièces, le réseau, l'étape et la langue ne changent pas : le budget et le fil restent ceux du lot 1.

### Ce que Naya lit (par post publié, rapproché par identifiant, sinon par jour et début de texte)
1. **Conversations d'abord** (arbre de KPI) : commentaires et messages reçus sur le post (Communauté), dont ceux marqués « prospect » ou « à toi » ; personnes de la cible qui ont réagi sur LinkedIn (chantier C, statut retenu ou en attente).
2. **Pour comprendre** : enregistrements et partages rapportés aux vues (Metricool, Instagram et TikTok), commentaires.
3. Jamais les vues seules comme raison.

S'il y a moins de 2 posts publiés avec au moins un signal, Naya ne retouche rien et le note (« pas encore assez de recul »). Metricool illisible ou non relié : Naya lit le reste et le dit.

### Garde-fous
- Une lecture par campagne et par semaine (idempotent : `campaigns.lectures` garde le lundi lu).
- Seulement pour la **semaine suivante**, depuis l'auto-planner ; ni le lancement, ni Repenser, ni la semaine en cours n'appellent l'IA.
- Une réponse illisible, une pièce invalide, un format inconnu : la pièce d'origine reste. Une panne de l'IA n'arrête jamais l'écriture de la semaine.
- Ne pas casser le fil pour courir après un chiffre : la consigne de l'IA rappelle l'idée centrale, l'étape et ses messages ; « avancer » est limité à la même étape.
- Chaque pièce retouchée porte une raison d'une phrase (160 caractères) qui cite le signal ; elle devient la raison du post (petit point dans l'atelier).

### Ce que Jeanne voit
- Dans l'atelier, la raison des posts retouchés (point existant).
- Sur la page de la campagne, une section repliable **« Ce que Naya a retenu »** : par semaine, 2 ou 3 phrases et la liste des pièces retouchées.

## Contraintes
- Drapeau `CAMPAGNES_LECTURE_USERS` (en plus de `CAMPAGNES_BUDGET_USERS`).
- Migration additive 0073 : `campaigns.lectures jsonb`.
- Voix via `callClaudeWithContext` avec le `projectId` du projet (une lecture ≈ un appel par campagne et par semaine).
- i18n fr/en, 390 px, captures avant livraison, pas de déploiement pendant un travail de fond.

## Hors périmètre
Les essais (ils ont leur propre bilan), la transcription des Reels déposés, la semaine en cours, la réécriture du plan entier.

## Découpage
1. Schéma + drapeau. 2. Signaux (pur) : rapprochement post ↔ chiffres, lignes de réception, seuil. 3. Consigne IA + lecture de la réponse. 4. Application (pur) : garder / adapter / avancer. 5. Orchestration `relireSemaine` + branchement dans `ecrireSemaine` et l'auto-planner. 6. Page campagne + i18n. 7. Revue finale.
