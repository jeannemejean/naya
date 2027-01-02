# Migrations — état réel et procédure

> **Corrigé le 1er septembre 2026 après interrogation directe de la base de production.**
> La première version de ce fichier affirmait que la production n'avait pas de table de suivi Drizzle.
> **C'était faux** : elle en a une, avec les migrations `0000` → `0003` enregistrées. L'affirmation
> venait du dépôt (aucun runner) et du rapport de session, jamais d'une requête sur la base.
> Ce qui suit décrit l'état constaté, pas l'état supposé.

---

## 1. L'état réel de la production (constaté)

- `drizzle.__drizzle_migrations` **existe** et contenait quatre lignes : `0000`, `0001`, `0002`, `0003`
  — hash conformes à ceux des fichiers du dépôt. Une migration a donc bien tourné, à une époque.
- **`0004` et `0005` n'étaient pas enregistrés**, alors que **tous leurs objets existent en prod** :
  `lead_step_messages`, `recurring_rituals`, `daily_rhythm_feedback`, `outreach_step_sends`, et les
  colonnes `campaign_sequence_steps.intention` / `.condition`, `leads.linkedin_connected_at`,
  `prospection_campaigns.message_instructions`, `tasks.ritual_id`, `user_preferences.buffer_min` /
  `.buffer_adjusted_at` / `.message_instructions`. Appliqués à la main ou par `db:push`, sans trace.
- **`0006` (lot 3A) et `0007` (lot 3B) ne sont pas appliqués** : ni `content_reception`, ni
  `competitors`, ni `competitor_reception`, ni `content.intent`, ni
  `projects.attribution_window_days`, ni `brand_conversions`, ni `conversion_attributions`.
- Côté dépôt, inchangé : aucun runner de migration. `package.json` n'a longtemps eu que `db:push`,
  et rien n'appelle le migrator au démarrage.

### Le danger qui existait vraiment

Avec la table arrêtée à `0003`, un `drizzle-kit migrate` aurait appliqué `0004`, **puis `0005`** — le
fichier qui porte l'avertissement « ne doit jamais être rejoué en production ». Ses objets existant
déjà, il aurait échoué en cours de route, après avoir possiblement validé `0004`. État à moitié
migré, et le réflexe suivant est `db:push`, qui génère seul des `DROP` et des `ALTER`. C'est là que
des données meurent.

## 2. La baseline — **faite le 1er septembre 2026**

Deux lignes ont été insérées dans `drizzle.__drizzle_migrations`, dans une transaction, après
vérification que chaque objet correspondant existait bien en base :

| tag | created_at |
|---|---|
| `0004_familiar_triton` | 1784537635779 |
| `0005_baseline_ddl_applique_a_la_main` | 1788123194293 |

La table compte désormais six lignes, `0000` → `0005`. **`drizzle-kit migrate` sur la production
appliquera donc `0006` puis `0007`** — c'est le comportement voulu.

### La branche dev-local, baselinée aussi

`dev-local` (`ep-jolly-sky-…`) n'avait **aucune** table de suivi alors que tous les objets jusqu'à
`0007` y étaient — même piège, un cran plus bas. Les sept lignes `0000` → `0007` y ont été insérées
après vérification que `content_reception`, `competitors`, `brand_conversions` et
`conversion_attributions` existent bien.

> Honnêteté de méthode : ces lignes ont été insérées **avant** de vérifier `0007`, et la
> vérification n'est venue qu'après. Elle est passée, mais l'ordre était mauvais — exactement
> l'erreur décrite au §7. Vérifier d'abord, écrire ensuite.

Pour annuler cette baseline si besoin : `DELETE FROM drizzle.__drizzle_migrations WHERE created_at IN (1784537635779, 1788123194293);`

## 3. Production — migrée le 1er septembre 2026

> Les deux endpoints Neon, vérifiés : `.env.prod.bak` → `ep-damp-water-anuyb0k6` = branche
> **production** ; `.env` → `ep-jolly-sky-an1x7ddn` = branche **dev-local**. Deux bases distinctes.

- [x] Point de restauration Neon : branche `avant-0006-0007`, créée depuis `production`, vérifiée
      conforme avant migration (54 tables, 3 utilisateurs, 4 projets, 58 tâches, suivi à `0005`).
- [x] `0006` et `0007` appliqués via le migrator `drizzle-orm` avec l'URL de production passée
      explicitement — pas par `drizzle-kit`, pour écarter tout risque que le `.env` local
      (dev-local) soit ramassé à la place.
- [x] Vérifié après coup : `content_reception`, `competitors`, `competitor_reception`,
      `brand_conversions`, `conversion_attributions`, `content.intent`,
      `projects.attribution_window_days` (défaut 30) — tous présents. 59 tables, données
      inchangées (3 utilisateurs, 4 projets, 58 tâches).
- [x] Table de suivi : 8 lignes, `0000` → `0007`.

## 3bis. Production — migrée à nouveau le 16 septembre 2026 (`0008` → `0011`)

> Endpoint vérifié avant exécution : `ep-damp-water-anuyb0k6` = branche `br-floral-wave-ane2h3l1`
> = **production**. Vérification faite par l'API Neon (`list_branch_computes`), pas de mémoire.

- [x] Point de restauration Neon : branche **`br-young-union-anrr8hds`**, forkée de `production`,
      **vérifiée conforme avant migration** (59 tables, 3 utilisateurs, 4 projets, 58 tâches,
      suivi à 8 lignes / `0007`). ⚠️ Le nom personnalisé n'a pas été accepté par l'outil MCP :
      la branche porte son identifiant comme nom. C'est le point de retour.
      ⚠️ La rétention d'historique du projet est de **6 heures** — au-delà, seule cette branche
      permet un retour arrière.
- [x] SQL des quatre migrations **relu avant application** : purement additif — 2 `CREATE TABLE`
      (`task_prompts`, `linkedin_send_attempts`), 5 `ADD COLUMN`, 1 index, 4 clés étrangères.
      **Aucun `DROP`, `TRUNCATE`, `DELETE` ni changement de type.** Le seul point d'attention,
      `ADD COLUMN ... NOT NULL DEFAULT 0` sur `lead_sequence_state` (0010), est instantané sous
      PostgreSQL 11+ et la table était vide.
- [x] Appliquées via le migrator `drizzle-orm` (node-postgres, 0.39.1) sous `railway run`, avec un
      **garde-fou refusant de s'exécuter** si l'endpoint n'est pas celui de la production.
- [x] Suivi : **8 → 12 lignes**, dernier `when` = `1789138934486` (`0011_sad_prodigy`).
- [x] Vérifié après coup : `task_prompts`, `linkedin_send_attempts`, les 3 colonnes de `0009`,
      `lead_sequence_state.linkedin_consecutive_failures`, `leads.outreach_unreachable_reason` —
      tous présents. **61 tables**, données **inchangées** (3 utilisateurs, 4 projets, 58 tâches,
      120 leads). Service `/api/health` OK.
- Le code déployé en production est encore l'ancien : ces migrations étant **additives**, il n'en
  est pas affecté. L'ordre voulu est bien migration d'abord, déploiement ensuite.

### Ce qui reste

- [ ] Pousser `main` une fois les merges faits — Railway déploie sur push, et le code de 3A/3B lit
      désormais des objets qui existent.
- [ ] Régler `projects.attribution_window_days` par marque en production (arbitrage n°2 de
      `NOTE-DECISION-ATTRIBUTION.md` §0 : 60 j pour l'Agence JMD, 14 j pour les marques B2C). Les
      quatre projets sont au défaut de 30 j. Non urgent : la fenêtre ne compte qu'à partir de la
      première conversion déclarée.
- [ ] Supprimer les branches `avant-0006-0007` et `br-young-union-anrr8hds` quand le déploiement est stable depuis quelques jours.

## 3ter. Production — migrée le 16 septembre 2026 (`0012` → `0013`)

> Endpoint vérifié avant exécution : `ep-damp-water-anuyb0k6` = branche `br-floral-wave-ane2h3l1`
> = **production**. Vérification faite par l'API Neon (`list_branch_computes`), pas de mémoire.

- [x] Point de restauration Neon : branche **`br-proud-cloud-anu0vcp9`**, forkée de `production`,
      **vérifiée conforme avant migration** (61 tables, 3 utilisateurs, 4 projets, 58 tâches,
      120 prospects, suivi à 12 lignes / `0011`). Le nom personnalisé n'est toujours pas accepté
      par l'outil MCP — la branche porte son identifiant comme nom.
      ⚠️ Rétention d'historique : **6 heures**. Au-delà, seule cette branche permet un retour.
- [x] SQL relu avant application, **deux `ADD COLUMN` et rien d'autre** :
      `content.deduced_fields text[]` (0012) et `content.source_task_id integer` (0013).
      Toutes deux **nullables, sans valeur par défaut** — donc pas de réécriture de table.
      La table `content` était par ailleurs **vide** en production.
- [x] Garde du script **testée à blanc** : lancée sur l'endpoint de développement
      (`ep-jolly-sky-an1x7ddn`), elle refuse et sort en code 1. Le refus a été constaté, pas supposé.
- [x] Appliquées via le migrator `drizzle-orm` sous `railway run`.
- [x] Résultat vérifié : suivi **12 → 14**, les deux colonnes présentes,
      **données inchangées** (61 tables, 3 utilisateurs, 4 projets, 58 tâches, 120 prospects).

### Pourquoi ces colonnes

`deduced_fields` porte les **noms** des champs que Naya a devinés en routant une tâche vers le
calendrier de contenu — pas un booléen. Trois états distincts : `null` = question sans objet,
`[]` = routage effectué sans rien deviner, `[...]` = ces champs sont des suppositions.

`source_task_id` relie le contenu à la tâche qui l'a produit. Sans lui, deux clics sur
« Enregistrer » créeraient deux brouillons identiques.


## 3quater. Production — migrée le 17 septembre 2026 (`0014`)

> Endpoint vérifié avant exécution : `ep-damp-water-anuyb0k6` = **production**.

- [x] Point de restauration Neon : **`br-royal-lab-an95lmgp`**, vérifiée conforme avant
      migration (61 tables, 3 utilisateurs, 4 projets, 58 tâches, 120 prospects dont 43 à
      `messages_ready`, suivi à 14 lignes).
- [x] SQL relu : un seul `ADD COLUMN` nullable, `leads.validated_at timestamp`.
- [x] Garde du script **testée à blanc** : refus constaté sur l'endpoint de développement.
- [x] Résultat : suivi **14 → 15**, colonne présente, **données inchangées**
      (120 prospects, 43 à `messages_ready`, **120 à `validated_at IS NULL`**).

### Pourquoi un instant et non un booléen

`validated_at` porte l'accord explicite de l'utilisatrice pour contacter un prospect.
`null` ne veut pas dire « refusé » mais « personne n'a encore regardé » — 120 prospects sont
exactement dans cet état, dont 41 pour lesquels Naya a déjà rédigé un message.

Savoir qu'une validation a eu lieu sans savoir **quand** serait inexploitable le jour où un
message part et qu'il faut comprendre pourquoi.


## 3quinquies. Production — migrée le 18 septembre 2026 (`0015`)

> Endpoint vérifié avant exécution : `ep-damp-water-anuyb0k6` = **production**.

- [x] Point de restauration : **`br-plain-pine-anmbsfnu`**, vérifiée conforme avant migration
      (61 tables, 3 utilisateurs, 58 tâches, 120 prospects dont 40 liés à la campagne,
      suivi à 15).
- [x] SQL relu : quatre `ADD COLUMN` nullables sur `leads` — `qualification_verdict`,
      `qualification_raison`, `qualification_confiance`, `qualified_at`.
- [x] Garde du script **testée à blanc** : refus constaté sur l'endpoint de développement.
- [x] Résultat : suivi **15 → 16**, quatre colonnes présentes, **données inchangées**
      (120 prospects, 40 liés, **120 à `qualification_verdict IS NULL`**).

### Pourquoi ces colonnes, et pourquoi avant le déploiement

Naya juge désormais chaque prospect après l'audit. Le pipeline écrit dans ces colonnes **dès
le prochain enrichissement** : déployer le code avant la migration ferait échouer
l'enrichissement sur des colonnes absentes.

`qualification_verdict` à `null` veut dire **jamais qualifié**, pas « écarté ». Les 120
prospects y sont. La `raison` n'est jamais vide quand un verdict existe : c'est ce qui rend
un tri automatique contestable.


## 3sexies. Production — migrée le 2 octobre 2026 (`0016` → `0017`)

> Endpoint vérifié **par l'API Neon avant exécution**, pas de mémoire :
> `list_branch_computes` sur `br-floral-wave-ane2h3l1` (= branche `production`) rend
> `ep-damp-water-anuyb0k6`. Le projet actif est `Nayanew` (`dawn-waterfall-68860472`).

- [x] Point de restauration : branche **`avant-0016-0017`** (`br-silent-grass-ansfaqp9`),
      forkée de `production` au LSN `0/15330688`. Le nom personnalisé **a été accepté**
      cette fois — contrairement à ce que notent les sections précédentes.
      **Vérifiée conforme avant migration** : 61 tables, 3 utilisateurs, 4 projets,
      105 tâches, 120 prospects, 2 campagnes, 0 contenu, suivi à 16 lignes, dernier
      `when` = `1789719402887`. Chiffres identiques à la production au même instant.
      ⚠️ Créée sans compute d'abord : une branche sans endpoint **ne peut pas être
      interrogée** (`endpoint not found`), donc pas vérifiée. Un endpoint lui a été
      ajouté (`ep-shy-haze-anh3nx6d`, 0.25–1 CU, suspension à 300 s) pour la vérifier.
      Une sauvegarde non vérifiée n'est pas une sauvegarde.
      ⚠️ Rétention d'historique du projet : **6 heures**. Au-delà, cette branche est le
      seul retour arrière.
- [x] SQL relu intégralement avant application — **les 61 lignes des deux fichiers**,
      instruction par instruction. Purement additif : 3 `CREATE TABLE` (`reading_cards`,
      `reading_queries`, `project_links`), 3 `ADD COLUMN`, 5 `CREATE INDEX`, 8
      `ADD CONSTRAINT`. **Aucun `DROP`, `TRUNCATE`, `DELETE`, changement de type,
      `RENAME` ni `SET NOT NULL` sur une colonne existante.**
      Seul point d'attention : `campaigns.articulation_independante boolean NOT NULL
      DEFAULT false` — avec une valeur par défaut, l'ajout est une opération de
      métadonnées sous PostgreSQL 11+, sans réécriture de table.
- [x] Appliquées par **`scripts/migrate-prod.ts`** (migrator `drizzle-orm/node-postgres`),
      avec l'URL passée explicitement dans `MIGRATION_DATABASE_URL` et une garde refusant
      de s'exécuter si l'URL ne désigne pas `ep-damp-water-anuyb0k6`.
- [x] Garde **testée à blanc, deux refus constatés** : URL absente, et URL de la branche
      de sauvegarde. Les deux sortent en code 1 sans rien appliquer.
      ⚠️ Un premier essai à blanc a « refusé » avec le code 1 pour une **autre raison** —
      `import { Pool } from "pg"` échoue sous ESM, `pg` étant CommonJS. Compter ce refus
      comme une preuve aurait laissé la garde non testée. Corrigé en `import pg from "pg"`,
      puis les deux refus ont été re-constatés pour de bon.
- [x] **La garde a servi avant même d'avoir servi** : lancée avec l'URL de `.env`, elle a
      refusé — révélant que `.env` → `ep-jolly-sky-an1x7ddn` (**dev**, comme documenté au
      §3), et que l'alerte « `.env` pointe sur la production » soulevée en session était
      **fausse**. Elle venait d'un `grep -o … | head -1` qui avait ramassé le premier
      endpoint mentionné n'importe où dans le fichier, pas celui de `DATABASE_URL`.
      L'URL de production vient de `.env.prod.bak`.
- [x] Résultat vérifié après coup : **61 → 64 tables**, les 3 nouvelles tables présentes,
      les 2 colonnes de `campaigns` et `saved_articles.project_id` présentes, **5 index
      sur 5** créés, suivi **16 → 18** (dernier `when` = `1790784430197`, celui de
      `0017_cuddly_master_chief`). **Données inchangées** : 3 utilisateurs, 4 projets,
      105 tâches, 120 prospects, 2 campagnes.

### Pourquoi ces objets

`reading_cards` et `reading_queries` portent la revue du matin. L'index unique
`reading_card_seen_idx (user_id, url_hash)` **est** la garantie « jamais re-proposé » :
les lignes ne sont jamais supprimées, seulement re-statuées.

`project_links` porte les liens entre marques, et **l'absence de ligne y est une
interdiction, pas un vide** : sans lien déclaré, Naya traite deux marques comme
indépendantes et ne les rapproche jamais, pas même pour les comparer.

`campaigns.articule_avec_campaign_id` et `.articulation_independante` sont nécessaires
**toutes les deux** : sans le booléen, « pas encore décidé » et « décidé que non » sont
tous deux un identifiant nul, et Naya reposerait la question sur une campagne voulue
isolée.

### Ce qui reste

- [ ] Pousser `main` — Railway déploie sur push. La migration est faite, donc l'ordre
      voulu (migration d'abord, déploiement ensuite) est respecté.
- [ ] Supprimer la branche `avant-0016-0017` et son endpoint quand le déploiement est
      stable depuis quelques jours.
- [ ] La branche `dev-local` (`br-divine-base-anmsv1nj`) est **archivée** depuis le
      2 octobre 2026 07:36. Son endpoint `ep-jolly-sky-an1x7ddn` est celui du `.env` :
      à réactiver avant de relancer un serveur de développement.


## 3septies. Production — migrée le 6 octobre 2026 (`0018`)

Livrables de tâche, étape 1 (spec `docs/superpowers/specs/2026-10-06-naya-livrables-design.md`).

- [x] État lu avant toute écriture : suivi **18 lignes**, dernier `created_at` =
      `1790784430197` (`0017`), donc `0018_adorable_drax` (`when` `1791280221076`) seule en
      attente ; 64 tables ; `livrables` absente ; `media_library.project_id` absente.
- [x] Sauvegarde : branche `sauvegarde-avant-livrables-2026-10-06`
      (`br-billowing-sky-and313zl`, parent `production` `br-floral-wave-ane2h3l1`, 12:19 UTC).
      **Vérifiée** via un endpoint ajouté pour l'occasion (`ep-bitter-snow-anid97h4`) :
      mêmes 18 lignes de suivi, 3 utilisateurs, 4 projets, 35 tâches, 0 média.
- [x] SQL relu intégralement : 1 `CREATE TABLE "livrables"`, 1 `ADD COLUMN`
      (`media_library.project_id integer`, nullable), 5 `ADD CONSTRAINT` (tâche, projet,
      média en `ON DELETE SET NULL` ; utilisateur en `NO ACTION`). **Aucun `DROP`,
      `TRUNCATE`, `DELETE`, changement de type ni `SET NOT NULL` sur l'existant.**
- [x] Garde de `scripts/migrate-prod.ts` re-testée à blanc : refus avec l'URL de la
      sauvegarde, refus sans URL (code 1 les deux fois). Puis appliquée avec l'URL de
      `.env.prod.bak`.
- [x] Résultat vérifié : suivi **18 → 19** (dernier `created_at` = `1791280221076`),
      **64 → 65 tables**, `livrables` à 16 colonnes, `media_library.project_id` présent,
      les 5 contraintes présentes. **Données inchangées** : 3 utilisateurs, 4 projets,
      35 tâches, 0 média.

### Ce qui reste

- [ ] Pousser `main` — la migration est faite avant le déploiement, l'ordre est respecté.
      Le code déjà en ligne ignore la nouvelle colonne et la nouvelle table (purement additif).
- [ ] Supprimer la branche `sauvegarde-avant-livrables-2026-10-06` et son endpoint
      `ep-bitter-snow-anid97h4` quand le déploiement est stable.


## 3octies. Production — migrée le 6 octobre 2026 (`0019`)

Événements Google Agenda marqués « faits » dans Naya (commit `ea6b002`).

- [x] État lu avant : suivi **19 lignes** (dernier `1791280221076`, `0018`), donc
      `0019_true_shard` (`when` `1791297687653`) seule en attente ; 65 tables ;
      `evenements_agenda_faits` absente.
- [x] Sauvegarde `sauvegarde-avant-agenda-faits-2026-10-06` (`br-restless-shape-ancslkpl`,
      endpoint `ep-billowing-poetry-anf1rebr`, 15:02 UTC), **vérifiée** identique à la prod :
      19 lignes de suivi, 65 tables, 3 utilisateurs, 4 projets, 35 tâches, 3 livrables, 3 médias.
- [x] SQL relu : 1 `CREATE TABLE`, 1 `ADD CONSTRAINT` (FK utilisateur), 1 `CREATE UNIQUE INDEX`
      (`user_id`, `event_id`). Aucune opération sur une table existante.
- [x] Garde re-testée à blanc (refus sur l'URL de la sauvegarde), puis appliquée.
- [x] Résultat : suivi **19 → 20**, **65 → 66 tables**, colonnes `id, user_id, event_id, date,
      fait_at`, index unique et FK présents. **Données inchangées.**

### Ce qui reste

- [ ] Supprimer `sauvegarde-avant-agenda-faits-2026-10-06` (et `sauvegarde-avant-livrables-2026-10-06`)
      avec leurs endpoints quand le déploiement est stable.


## 3nonies. Production — migrée le 15 octobre 2026 (`0030` → `0031`) — atelier de contenu et profils de veille

> Endpoint vérifié avant exécution : `ep-damp-water-anuyb0k6` = branche `br-floral-wave-ane2h3l1`
> = **production**. Vérification faite par l'API Neon (`list_branch_computes`), pas de mémoire.

- [x] État lu avant toute écriture : suivi **30 lignes**, dernier `created_at` = `1791910722494`
      (`0029`). ⚠️ `0030` (atelier, `content.consigne`) n'avait **pas** été appliquée : elle est
      donc partie avec `0031`. Les sections `0020` → `0029` n'ont pas été écrites ici ; seul l'état
      de la table de suivi fait foi.
- [x] Point de restauration Neon : branche **`sauvegarde-avant-profils-veille-2026-10-15`**
      (`br-flat-recipe-anbmp91v`), forkée de `production`, **vérifiée identique** avant migration :
      30 lignes de suivi, 78 tables, 3 utilisateurs, 4 projets, 236 tâches, 40 contenus.
      ⚠️ Rétention d'historique : **6 heures**. Au-delà, seule cette branche permet un retour.
- [x] SQL relu, purement additif :
      - `0030` : `ALTER TABLE "content" ADD COLUMN "consigne" text` (nullable).
      - `0031` (`0031_gray_thunderball.sql`) : **9 `CREATE TABLE`** (`profils_veille`,
        `profil_comptes`, `profil_passages`, `profil_posts`, `profil_analyses`, `profil_tendances`,
        `profil_rattachements`, `tendances_projet`, `profil_etiquettes`), leurs contraintes et index,
        et **2 `ADD COLUMN` nullables** sur `content` (`tendance_id`, `tendance_projet_id`).
      Aucun `DROP`, `TRUNCATE`, `DELETE`, changement de type ni `SET NOT NULL` sur l'existant.
- [x] Garde de `scripts/migrate-prod.ts` **testée à blanc** (URL dev-local → refus, code 1), puis
      appliquée avec l'URL de production passée explicitement (`MIGRATION_DATABASE_URL`).
- [x] Résultat vérifié : suivi **30 → 32** (dernier `created_at` = `1791989755724`, `0031`),
      **78 → 87 tables** (les 9 tables des profils), colonnes `consigne`, `tendance_id`,
      `tendance_projet_id` présentes, **données inchangées** (3 utilisateurs, 4 projets,
      236 tâches, 40 contenus).
- [x] Ordre respecté : migration d'abord, `main` poussé ensuite (atelier + profils de veille).

### Ce qui reste

- [ ] `profil_comptes.suggere_par` est en `ON DELETE NO ACTION` : à passer en `SET NULL` dans une
      prochaine migration (sinon une utilisatrice ayant suggéré un compte ne peut être supprimée).
- [ ] Supprimer `sauvegarde-avant-profils-veille-2026-10-15` quand le déploiement est stable.
- [ ] Le robot des profils ne tourne que si `PROFILS_VEILLE_ROBOT=on` (Railway) ; la diffusion à
      toutes que si `PROFILS_VEILLE_POUR_TOUS=true`, après le banc d'évaluation.

## 3decies. Production — migrée le 20 octobre 2026 (`0032`) — refonte « cocon »

> Endpoint vérifié avant exécution : `ep-damp-water-anuyb0k6` = branche `br-floral-wave-ane2h3l1`
> = **production** (hôte lu dans `.env.prod.bak`, seul l'hôte affiché).

- [x] État lu avant toute écriture : suivi **32 lignes**, dernier `created_at` = `1791989755724`
      (`0031`) ; colonne `user_preferences.apparence` absente.
- [x] Point de restauration Neon : branche **`sauvegarde-avant-refonte-cocon-2026-10-20`**
      (`br-billowing-wildflower-an4nmizv`), forkée de `production` juste avant la migration.
- [x] SQL relu, purement additif (`0032_parallel_jazinda.sql`) : un seul
      `ALTER TABLE "user_preferences" ADD COLUMN "apparence" jsonb DEFAULT '{"saison":"auto","decor":true}'::jsonb NOT NULL`.
- [x] Appliquée avec `scripts/migrate-prod.ts` (`MIGRATION_DATABASE_URL` explicite, garde d'endpoint).
- [x] Résultat vérifié : suivi **32 → 33**, colonne présente (non nulle, défaut appliqué aux
      2 lignes existantes, 0 valeur nulle).
- [x] Ordre respecté : migration d'abord, `main` poussé ensuite (le code lit `apparence`).

### Ce qui reste

- [ ] `profil_comptes.suggere_par` → `SET NULL` : désormais en `0033`.
- [ ] Supprimer `sauvegarde-avant-refonte-cocon-2026-10-20` quand le déploiement est stable.


## 3undecies. Production — migrée le 26 octobre 2026 (`0033`) — reprise des tâches non faites

- [x] État lu avant toute écriture : suivi **33 lignes**, dernier `created_at` = `1792141827467`
      (`0032`) ; table `reprises_taches` absente.
- [x] Point de restauration Neon : branche **`sauvegarde-avant-reprise-2026-10-26`**
      (`br-soft-rain-anrkskif`), forkée de `production` juste avant la migration.
- [x] SQL relu, purement additif (`0033_slow_maggott.sql`) : `CREATE TABLE reprises_taches`,
      deux clés étrangères (`users`, `tasks`, `ON DELETE cascade`), un index `(user_id, lot)`.
      Répété avant sur trois branches d'essai forkées de la production.
- [x] Garde du script vérifiée à blanc (refus sur un autre endpoint), puis appliquée avec
      `scripts/migrate-prod.ts` (lancée par Jeanne).
- [x] Résultat vérifié : suivi **33 → 34**, table présente (11 colonnes, 2 index).
- [x] Ordre respecté : migration d'abord, `main` poussé ensuite.

### Ce qui reste

- [ ] Supprimer `sauvegarde-avant-reprise-2026-10-26` quand le déploiement est stable.


## 3duodecies. Production — migrée le 26 octobre 2026 (`0034`) — reprise des posts jamais partis

- [x] État lu avant : suivi **34 lignes** ; `reprises_taches.task_id` NOT NULL, 0 ligne.
- [x] Point de restauration : branche **`sauvegarde-avant-reprise-posts-2026-10-26`**
      (`br-rough-wind-an86sjim`).
- [x] SQL relu (`0034_absurd_mephisto.sql`) : `task_id` devient nullable, ajout de
      `content_id` (clé étrangère `content`, `ON DELETE cascade`). Répété avant sur deux
      branches d'essai.
- [x] Appliquée avec `scripts/migrate-prod.ts` (lancée par Jeanne). Vérifié : suivi
      **34 → 35**, `task_id` nullable, `content_id` présente.
- [x] Ordre respecté : migration d'abord, `main` poussé ensuite.

### Ce qui reste

- [ ] Supprimer `sauvegarde-avant-reprise-posts-2026-10-26` quand le déploiement est stable.


## 4. Comment le migrator décide (drizzle-orm 0.39.1, vérifié dans `node_modules`)

1. crée `drizzle.__drizzle_migrations` (`id`, `hash`, `created_at bigint`) si absente ;
2. lit **la dernière ligne** par `created_at desc` ;
3. applique **toute entrée du journal dont le `when` est strictement supérieur** à ce `created_at`.

Les `hash` ne servent qu'à tracer, jamais à décider quoi appliquer.

### Régénérer les valeurs si le journal change

```bash
node -e "
const fs=require('fs'),c=require('crypto');
const j=JSON.parse(fs.readFileSync('migrations/meta/_journal.json'));
for(const e of j.entries){
  const q=fs.readFileSync('migrations/'+e.tag+'.sql').toString();
  console.log(e.tag, c.createHash('sha256').update(q).digest('hex'), e.when);
}"
```

## 5. Le dépôt — état des règles

- [x] `"db:migrate": "drizzle-kit migrate"` ajouté à `package.json` (commit `d48aadb`).
- [x] `db:push` renommé `db:push:dev`. Le nom nu invitait à l'employer partout ; c'est le seul geste
      du dépôt capable de détruire des données. Les invocations de `README.md`,
      `BRIEF-PHASE-1-MODEL-PROVIDER.md` et `META_COMPLIANCE.md` ont été corrigées ; les archives de
      `.local/tasks/` et `docs/superpowers/` ont été laissées telles quelles, volontairement — elles
      décrivent ce qui était vrai à leur date.
- [x] `.github/workflows/ci.yml` : typecheck, tests, et la garde « un seul producteur de poids
      d'attribution ». ⚠️ Cette garde ne fonctionne qu'en **bash** — sous `zsh`, `--include=*.ts`
      est avalé, la liste ressort vide et la garde passe pour la mauvaise raison. Le runner GitHub
      est en bash ; en local, la lancer avec `bash -c`.

Deux règles permanentes, qui ne se cochent jamais :

- **Aucun migrator au démarrage du serveur.** Il n'y en a pas dans `server/`, et c'est volontaire —
  ne pas « corriger » cette absence. Une migration qui échoue au boot met Railway en boucle de
  redémarrage via le healthcheck `/api/health`. La migration est une étape manuelle, avant le
  déploiement, avec la sortie sous les yeux.
- **Une sauvegarde Neon avant chaque `migrate` sur la production**, et une vérification des objets
  après.

## 6. Le cas `0005`

`0005_baseline_ddl_applique_a_la_main.sql` porte l'avertissement « ne doit jamais être rejoué ». Avec
la baseline du §2, cette règle **s'applique toute seule** : le migrator démarre après `0005`.

Sur une base **neuve**, la table de suivi est absente et `0000` → `0006` s'appliquent dans l'ordre —
ce qui est correct, et c'est pour ça que `0005` doit rester dans le journal.

## 7. La leçon

Ce fichier a affirmé pendant deux jours un état de la production que personne n'avait vérifié. Le
dépôt disait « pas de runner », le rapport d'agent disait « pas de table de suivi », et les deux
ensemble ont produit une conclusion fausse sur un système que ni l'un ni l'autre n'avait interrogé.
**Avant d'écrire une procédure sur une base, interroger la base.**

## 8. Chantier 2 — à appliquer en prod à la main

Fichier : `migrations/0035_wooden_thunderbolt_ross.sql` (appliqué sur dev-local `ep-jolly-sky`, **pas** en prod).
Uniquement des `ADD COLUMN`, `CREATE TABLE`, clés étrangères et un `CREATE UNIQUE INDEX` — aucun `DROP`, aucun `ALTER TYPE`.

- Tables : `inbox_conversations` (index unique `(lead_id, channel)`), `inbox_messages` (`provider_message_id` unique).
- `user_preferences` et `connexions_projet` : `email_unipile_account_id`, `email_account_connected_at`, `comptes_deconnectes`.
- `prospection_campaigns.audience` (`text NOT NULL DEFAULT 'froid'`).
- `leads` : `linkedin_provider_id`, `relation_verifiee_at`, `exclusion_raison`.
- `outreach_messages` : `provider_message_id`, `provider_thread_id`.
- `lead_sequence_state.delay_anchor_at`.

### Production — migrée le 2 novembre 2026 (`0035`)

- [x] État lu avant : suivi **35 lignes**, tables `inbox_*` absentes.
- [x] Point de restauration : branche **`sauvegarde-avant-reponses-2026-11-02`** (`br-wandering-rain-an3941t5`).
- [x] Répétée sur la branche d'essai `essai-0035-2026-11-02` (`br-long-tree-anean5sq`) forkée de la production :
      suivi 35 → 36, 2 tables, 10 colonnes, campagne existante en `audience = 'froid'`.
- [x] Garde du script vérifiée à blanc (refus sur un autre endpoint), puis appliquée avec
      `scripts/migrate-prod.ts` (lancée par Jeanne).
- [x] Résultat vérifié : suivi **35 → 36**, 2 tables, 10 colonnes présentes.
- [x] Ordre respecté : migration d'abord, `main` poussé ensuite.

### Ce qui reste

- [x] `essai-0035-2026-11-02` supprimée le 2 novembre 2026.
- [ ] Supprimer `sauvegarde-avant-reponses-2026-11-02` quand le déploiement est stable.

## 9. Agent omniscient — `0036` à appliquer en prod à la main

Fichier : `migrations/0036_small_the_stranger.sql` (appliqué sur dev-local `ep-jolly-sky`, **pas** en prod).
Uniquement des `CREATE`, aucun `DROP`, aucun `ALTER` sur l'existant.

- **Extension** : `CREATE EXTENSION IF NOT EXISTS unaccent;` (en tête du fichier, ajoutée à la main — drizzle ne la génère pas). Vérifier que Neon prod l'autorise : `select unaccent('Redéfinition')` doit rendre `Redefinition`.
- Tables : `recherche_embeddings` (`embedding vector(1536)`, index unique `(source, source_id)`, index hnsw `vector_cosine_ops`, index `(user_id)`), `agent_actions`, `agent_propositions`.
- Clés étrangères `user_id` → `users.id` en `ON DELETE cascade` sur les trois tables.
- À faire comme les précédentes : point de restauration Neon, répétition sur branche d'essai, garde `scripts/migrate-prod.ts`, migration **avant** de pousser `main`.

### Production — migrée le 5 novembre 2026 (`0036`)

- [x] État lu avant : suivi **36 lignes**, aucune table de l'agent, `unaccent` disponible mais non installée, `vector` présente.
- [x] Point de restauration : branche **`sauvegarde-avant-agent-2026-11-05`** (`br-sparkling-thunder-an1ly9xh`).
- [x] Répétée sur la branche d'essai `essai-0036-2026-11-05` (`br-lucky-bar-anexjems`) forkée de la production,
      avec le migrator drizzle : suivi 36 → 37, 3 tables, 4 index sur `recherche_embeddings`,
      `unaccent('Redéfinition')` = `Redefinition`, données intactes (3 utilisateurs, 316 tâches).
- [x] Garde du script vérifiée à blanc (refus sur l'endpoint d'essai), puis appliquée avec
      `scripts/migrate-prod.ts` (lancée par Jeanne).
- [x] Résultat vérifié en prod : suivi **36 → 37**, 3 tables, 4 index, `unaccent` opérationnelle, 3 utilisateurs / 316 tâches.
- [ ] Pousser `main` (migration d'abord : fait).

### Ce qui reste

- [x] `essai-0036-2026-11-05` supprimée le 5 novembre 2026.
- [ ] Supprimer `sauvegarde-avant-agent-2026-11-05` quand le déploiement est stable.

## 10. Suppression des prospects — `0037` à appliquer en prod à la main

Fichier : `migrations/0037_tan_spencer_smythe.sql` (régénéré le 6 novembre 2026 après revue ; l'ancien
`0037_perpetual_vargas.sql`, jamais appliqué en prod, est retiré). Appliqué sur dev-local `ep-jolly-sky`
(suivi 37 → 38), **pas** en prod. Purement additif : 3 `CREATE TABLE`, 3 clés étrangères, 5 index.
Aucun `DROP`, aucun `ALTER` sur une table existante.

- **`prospects_bloques`** (« ne plus contacter ») : `id serial`, `user_id varchar NOT NULL`,
  `email_normalise text`, `linkedin_id text`, `raison text NOT NULL DEFAULT 'desinscription'`,
  `created_at timestamp NOT NULL DEFAULT now()`. Une ligne PAR CLÉ (email, ou identifiant LinkedIn).
  - FK `prospects_bloques_user_id_users_id_fk` → `users.id` `ON DELETE cascade`.
  - Index uniques `prospects_bloques_user_email_uq (user_id, email_normalise)`,
    `prospects_bloques_user_linkedin_uq (user_id, linkedin_id)`.
- **`prospects_supprimes`** (pierres tombales, 90 jours, ne bloquent rien) : `id serial`,
  `user_id varchar NOT NULL`, `lead_id_supprime integer NOT NULL` (sans FK : la fiche n'existe plus),
  `email_normalise text`, `linkedin_public_id text`, `linkedin_provider_id text`,
  `expire_a timestamp NOT NULL`, `created_at timestamp NOT NULL DEFAULT now()`.
  - FK `prospects_supprimes_user_id_users_id_fk` → `users.id` `ON DELETE cascade`.
  - Index unique `prospects_supprimes_lead_uq (lead_id_supprime)`, index `prospects_supprimes_expire_idx (expire_a)`.
- **`envois_plafond`** (instants d'envoi des prospects supprimés, 7 jours, pour le plafond et
  l'espacement) : `id serial`, `user_id varchar NOT NULL`, `canal text NOT NULL`, `sent_at timestamp NOT NULL`.
  - FK `envois_plafond_user_id_users_id_fk` → `users.id` `ON DELETE cascade`.
  - Index `envois_plafond_user_canal_sent_idx (user_id, canal, sent_at)`.
- **Correction faite sur dev-local** (l'ancien `0037` y était appliqué) : table `prospects_bloques`
  vérifiée vide, puis dans une transaction `DROP TABLE prospects_bloques` + suppression de la ligne de
  suivi `created_at = 1793954523131` (exactement 1 ligne), puis `npm run db:migrate` → suivi 37 → 38,
  3 tables, 3 FK, 5 index + 3 clés primaires vérifiés. Rien à faire de tel en prod (jamais appliqué).
- **Ordre impératif** : migration AVANT de pousser `main`. Le code déployé lit ces tables (désinscription,
  envoi, plafond d'emails, création et import de prospects) : sans elles, l'envoi s'arrête par prudence,
  le plafond d'emails ne se lit plus (le worker n'envoie pas), la création de prospect renvoie 500.
- À faire comme les précédentes : point de restauration Neon, répétition sur branche d'essai,
  garde `scripts/migrate-prod.ts`, résultat vérifié (suivi 37 → 38, 3 tables, 3 FK, 5 index).

### Production — migrée le 6 novembre 2026 (`0037`)

- [x] État lu avant : suivi **37 lignes**, aucune des 3 tables, 34 prospects.
- [x] Point de restauration : branche **`sauvegarde-avant-suppression-2026-11-06`** (`br-lucky-firefly-anfrzhxo`).
- [x] Répétée sur la branche d'essai `essai-0037-2026-11-06` (`br-dark-lake-anlxm5ni`) forkée de la production,
      avec le migrator drizzle : suivi 37 → 38, 3 tables, 8 index (3 clés primaires + 5), données intactes.
- [x] Appliquée avec `scripts/migrate-prod.ts` (lancée par Jeanne).
- [x] Résultat vérifié en prod : suivi **37 → 38**, 3 tables, 8 index, 34 prospects.
- [ ] Pousser `main` (migration d'abord : fait).

### Ce qui reste

- [x] `essai-0037-2026-11-06` supprimée le 6 novembre 2026.
- [ ] Supprimer `sauvegarde-avant-suppression-2026-11-06` quand le déploiement est stable.

## 11. Salves — `0038` à appliquer en prod à la main

Fichier : `migrations/0038_curvy_spitfire.sql`, appliqué sur dev-local `ep-jolly-sky` et en production le
6 novembre 2026. Une table neuve et une colonne vide : aucun `DROP`, aucune donnée réécrite.

- Table : `prospection_salves` (`user_id` et `campaign_id` en `ON DELETE cascade`, index sur `campaign_id`).
- Colonne : `lead_sequence_state.salve_id`, nullable, clé étrangère en `ON DELETE set null`.
- **Ordre impératif : migration AVANT de pousser `main`.** Le code lit toutes les colonnes de
  `lead_sequence_state` : déployé sans `salve_id`, il casserait toutes les séquences.
- Répétée le 6 novembre 2026 sur une branche forkée de **dev-local** (`essai-salves-0038-dev`, suivi 38 → 39),
  avec les vraies requêtes de `storage.ts`. Pas encore sur une copie de la production.
- ⚠️ **`npm run db:migrate` peut ne rien faire et réussir quand même.** Constaté le 6 novembre 2026 : iCloud avait
  déchargé `node_modules/drizzle-kit/bin.cjs`, qui se lit comme vide ; la commande sort sans message, code 0, suivi
  inchangé. D'où `scripts/migrate-essai.ts` ci-dessous. Toujours lire le suivi, jamais le code de sortie.
- Garde de `scripts/migrate-prod.ts` vérifiée à blanc le 6 novembre 2026 : refus sur un autre endpoint et sans URL.

### Déroulé, dans cet ordre

1. Fusionner `claude/salves-compagnon-755de2` dans `main` **sans pousser** : le script applique les fichiers
   de `migrations/` du dossier d'où il est lancé, `0038` doit y être.
2. Dans la console Neon, créer depuis `production` la sauvegarde `sauvegarde-avant-salves-2026-11-06`, puis la
   branche d'essai `essai-0038-2026-11-06`.
3. Sur la branche d'essai, depuis le dossier de `main` :
   `MIGRATION_DATABASE_URL='<URL de la branche d'essai>' npx tsx scripts/migrate-essai.ts`. Le script affiche
   `Suivi : 38 → 39` et refuse la production. Vérifier aussi que les données n'ont pas bougé.
4. Lire en production, avant d'appliquer, les deux comptages ci-dessous : ils disent ce que le déploiement va changer.
5. Appliquer : `MIGRATION_DATABASE_URL='<URL de production>' npx tsx scripts/migrate-prod.ts`, sortie sous les yeux.
6. Vérifier le suivi 38 → 39, la table, la colonne, et que le nombre de prospects n'a pas bougé.
7. Pousser `main` : c'est lui qui déploie, avec tous les commits en attente depuis `cb3e066`.

### Les deux comptages (lecture seule)

Séquences que le robot mettra en pause à leur prochain envoi, faute de validation :

```sql
select l.stage, count(*) from lead_sequence_state s join leads l on l.id = s.lead_id
where s.status in ('active', 'awaiting_linkedin') and l.validated_at is null
group by l.stage;
```

Prospects déjà contactés qui resteront affichés « Messages prêts » (pas de rattrapage automatique) :

```sql
select count(*) from lead_sequence_state s join leads l on l.id = s.lead_id
where s.last_step_sent_at is not null and l.stage = 'messages_ready';
```

### Vérification après application

```sql
select (select count(*) from drizzle.__drizzle_migrations) as suivi,
       to_regclass('public.prospection_salves') as table_salves,
       (select count(*) from information_schema.columns
        where table_name = 'lead_sequence_state' and column_name = 'salve_id') as colonne_salve,
       (select count(*) from leads) as prospects;
```

### Production — migrée le 6 novembre 2026 (`0038`)

Accord de Jeanne donné le soir même, chaque geste validé par elle dans la session.

- [x] État lu avant : suivi **38 lignes**, 34 prospects, 3 utilisateurs, 2 séquences, 2 campagnes, 2 messages, ni table ni colonne.
- [x] Point de restauration : branche **`sauvegarde-avant-salves-2026-11-06`** (`br-soft-smoke-antipfg1`).
- [x] Répétée sur la branche d'essai `essai-0038-2026-11-06` (`br-empty-wildflower-anv67i1y`) forkée de la production,
      avec `scripts/migrate-essai.ts` : suivi 38 → 39, table, colonne, 3 FK, index, données identiques.
- [x] Comptages lus avant d'appliquer : 0 séquence sans validation, 0 prospect contacté resté à `messages_ready`.
- [x] Appliquée avec `scripts/migrate-prod.ts` depuis `main` (`40f9baf`).
- [x] Résultat vérifié en prod : suivi **38 → 39**, table, colonne nullable, 3 FK, index, 34 prospects, 3 utilisateurs,
      2 séquences, aucune rattachée à une salve.
- [ ] Pousser `main` (migration d'abord : fait).

### Ce qui reste

- [ ] Supprimer `essai-0038-2026-11-06` et `essai-salves-0038-dev`.
- [ ] Supprimer `sauvegarde-avant-salves-2026-11-06` quand le déploiement est stable.

## 12. Appels d'offres — `0039` à appliquer en prod à la main

Fichier : `migrations/0039_amusing_madame_web.sql` (branche `feat/appels-offres`). Une table neuve, rien
d'autre : aucun `ALTER` sur une table existante, aucun `DROP`, aucune donnée réécrite.

- Table : `appels_offres` (`user_id` → `users.id` en `ON DELETE cascade`, `project_id` → `projects.id`
  en `ON DELETE set null`, nullable).
- Index unique `appels_offres_user_source_uniq (user_id, source, source_id)` : clé d'upsert de l'import
  Notion et du futur collecteur quotidien. Index `appels_offres_user_date_limite_idx (user_id, date_limite)`.
- Appliquée sur dev-local `ep-jolly-sky` le 10 novembre 2026 avec `scripts/migrate-essai.ts` (suivi 39 → 40).
- **Ordre impératif : migration AVANT de pousser `main`.** La page et les routes `/api/appels-offres`
  lisent la table : sans elle, la page renvoie une erreur (le reste de l'app n'est pas touché).
- À faire comme les précédentes : point de restauration Neon, répétition sur branche d'essai forkée de la
  production (`scripts/migrate-essai.ts`), puis `scripts/migrate-prod.ts`, sortie sous les yeux.

### Vérification après application

```sql
select (select count(*) from drizzle.__drizzle_migrations) as suivi,
       to_regclass('public.appels_offres') as table_ao,
       (select count(*) from pg_indexes where tablename = 'appels_offres') as index_ao; -- 3 (clé primaire + 2)
```

### Import des appels d'offres Notion en production (après la migration, décision de Jeanne)

Les 85 lignes exportées sont hors dépôt, dans
`/Users/jeannemejean/Desktop/Naya-Build/donnees-import/appels-offres-notion.json` (jamais versionné). Essai à
blanc d'abord, puis écriture ; l'id utilisatrice et l'id du projet « Agence JMD » de production sont à relire avant :

```bash
IMPORT_FICHIER=/Users/jeannemejean/Desktop/Naya-Build/donnees-import/appels-offres-notion.json \
IMPORT_DATABASE_URL='<URL de production>' IMPORT_USER_ID='<id de Jeanne en prod>' IMPORT_PROJECT_ID='<id du projet>' \
  npx tsx scripts/import-appels-offres.ts
IMPORT_FICHIER=/Users/jeannemejean/Desktop/Naya-Build/donnees-import/appels-offres-notion.json \
IMPORT_DATABASE_URL='<URL de production>' IMPORT_USER_ID='<id de Jeanne en prod>' IMPORT_PROJECT_ID='<id du projet>' \
IMPORT_CONFIRMER_PRODUCTION=oui npx tsx scripts/import-appels-offres.ts --appliquer
```

L'écriture passe par `upsertDepuisVeille` (`server/services/appels-offres-store.ts`) : relancé, l'import
rafraîchit les champs de veille sans jamais réécrire statut ni notes.

### Production

- [x] Point de restauration `sauvegarde-avant-appels-offres-2026-11-10` (`br-misty-butterfly-anabqrwd`) ; répétition sur
      `essai-0039-2026-11-10` (`br-broad-surf-an3zeidw`) : suivi 39 → 40, import 85 créées, 8 premiers jets ; puis
      `migrate-prod.ts` lancé par Jeanne le 10 novembre 2026, suivi **39 → 40**, table + 3 index vérifiés.
- [x] Import Notion en production le 10 novembre 2026 (lancé par Jeanne) : 85 écrites, projet 15 « Agence JMD »,
      8 « premier jet prêt », 35 à venir.
- [x] `essai-0039-2026-11-10` supprimée le 10 novembre 2026.
- [ ] Pousser `main` (migration d'abord).

## 13. Fil conducteur — `0040` à appliquer en prod à la main

Fichier : `migrations/0040_massive_chimera.sql` (branche `feat/fil-conducteur`). Quatre `ADD COLUMN` nullables,
une clé étrangère, un index : aucun `DROP`, aucune donnée réécrite.

- `project_milestones.goal_id` (integer, FK `project_goals.id` en `ON DELETE set null`, index `project_milestones_goal_idx`),
  `project_milestones.pourquoi` (text), `tasks.pourquoi` (text), `user_preferences.fil_conducteur_depuis` (timestamp).
- Appliquée sur dev-local `ep-jolly-sky` ; pas encore en production.
- **Ordre impératif : migration AVANT de pousser `main`** (le schéma Drizzle sélectionne ces colonnes).
- Procédure habituelle : point de restauration Neon, répétition sur branche d'essai, puis `scripts/migrate-prod.ts`.

### Vérification après application

```sql
select table_name, column_name from information_schema.columns
 where (table_name, column_name) in (('project_milestones','goal_id'),('project_milestones','pourquoi'),
       ('tasks','pourquoi'),('user_preferences','fil_conducteur_depuis'));  -- 4 lignes
```

## 14. Fil conducteur — `0041` à appliquer en prod à la main

Fichier : `migrations/0041_ambiguous_earthquake.sql` (branche `feat/fil-conducteur`). Un seul `ADD COLUMN` nullable :
aucun `DROP`, aucune donnée réécrite.

- `content.origine` (text) : le circuit qui a créé le post ; `presence` = proposé par Naya pour la cadence
  minimale de présence (`server/services/fil/presence.ts`), null pour tous les autres.
- Appliquée sur dev-local `ep-jolly-sky` ; pas encore en production.
- **Ordre impératif : migration AVANT de pousser `main`** (le schéma Drizzle sélectionne cette colonne
  dans toutes les lectures de `content`).
- Procédure habituelle : point de restauration Neon, répétition sur branche d'essai, puis `scripts/migrate-prod.ts`.

### Vérification après application

```sql
select table_name, column_name from information_schema.columns
 where (table_name, column_name) in (('content','origine'));  -- 1 ligne
```

## 15. Fil conducteur — `0042` à appliquer en prod à la main

Fichier : `migrations/0042_whole_vivisector.sql` (branche `feat/fil-conducteur`). Trois `CREATE TABLE`, deux clés
étrangères (`user_id` → `users.id` en `ON DELETE cascade`), deux index uniques : aucun `DROP`, aucune table
existante touchée.

- `mails_en_attente` : les fils Gmail devenus une tâche « Répondre à … » (`server/services/fil/mails-attente.ts`) ;
  index unique `mails_en_attente_user_thread_uq (user_id, thread_id)`, la clé de non-doublon.
- `etat_taches_fond` : dernier passage de chaque tâche de fond (clé primaire `nom`).
- `indicateurs_releves` : relevé quotidien des indicateurs du matin ; index unique
  `indicateurs_releves_user_cle_jour_uq (user_id, cle, releve_le)`.
- Appliquée sur dev-local `ep-jolly-sky` ; pas encore en production.
- **Ordre impératif : migration AVANT de pousser `main`** (le planificateur du matin lit et écrit `mails_en_attente`).
  De plus, dès le déploiement, TOUTES les tâches de fond (planificateur, veille AO, envoi de prospection, revue du
  matin, indexeur) écrivent `etat_taches_fond` à chaque passage, pour tout le monde et sans interrupteur : sans la
  table, chaque passage journalise une erreur d'écriture (avalée, la tâche continue). Donc `0042` avant le push.
- Procédure habituelle : point de restauration Neon, répétition sur branche d'essai, puis `scripts/migrate-prod.ts`.

### Vérification après application

```sql
select table_name from information_schema.tables
 where table_name in ('mails_en_attente','etat_taches_fond','indicateurs_releves');  -- 3 lignes
select indexname from pg_indexes
 where indexname in ('mails_en_attente_user_thread_uq','indicateurs_releves_user_cle_jour_uq');  -- 2 lignes
```

## 16. Vie perso — `0043` à appliquer en prod à la main

Fichier : `migrations/0043_vengeful_devos.sql` (branche `feat/vie-perso`). Cinq `CREATE TABLE` (`vie_perso_profil`,
`vie_perso_membres`, `vie_perso_recettes`, `vie_perso_plans`, `vie_perso_activites`), clés étrangères `user_id` →
`users.id` en `ON DELETE cascade`, un index unique `vie_perso_plans_user_semaine_uq`. Aucun `DROP`, aucune table
existante touchée. Migration AVANT le push de `main` (les routes `/api/vie-perso/*` lisent ces tables).

```sql
select table_name from information_schema.tables where table_name like 'vie_perso_%';  -- 5 lignes
```

## 17. Premier commentaire et couverture — `0044` à appliquer en prod à la main

Fichier : `migrations/0044_puzzling_maximus.sql` (branche `feat/commentaire-couverture`). Quatre `ADD COLUMN`
nullables sur `content` (`premier_commentaire`, `premier_commentaire_at`, `couverture_url`, `couverture_offset_ms`).
Aucun `DROP`, aucune donnée touchée. Migration AVANT le push (le worker et les routes lisent ces colonnes).

```sql
select column_name from information_schema.columns where table_name='content' and column_name in
 ('premier_commentaire','premier_commentaire_at','couverture_url','couverture_offset_ms');  -- 4 lignes
```

## 18. Options de post (alt, collaborateurs, Reel, PDF LinkedIn) — `0045` à appliquer en prod à la main

Fichier : `migrations/0045_fluffy_sasquatch.sql` (branche `feat/reseaux-par-projet`). Cinq `ADD COLUMN`
nullables sur `content` (`texte_alternatif`, `collaborateurs` jsonb, `reel_dans_le_fil`, `nom_audio`,
`linkedin_document`). Aucun `DROP`, aucune donnée touchée. Migration AVANT le push (le worker et les routes
lisent ces colonnes).

```sql
select column_name from information_schema.columns where table_name='content' and column_name in
 ('texte_alternatif','collaborateurs','reel_dans_le_fil','nom_audio','linkedin_document');  -- 5 lignes
```

## 19. Gestion des posts (notes, historique, corbeille) — `0046` à appliquer en prod à la main

Fichier : `migrations/0046_powerful_wither.sql` (branche `feat/reseaux-par-projet`). Un `ADD COLUMN` nullable
sur `content` (`supprime_le`, la corbeille) et deux tables nouvelles, `notes_post` et `historique_post`
(clés étrangères en cascade vers `users` et `content`, un index sur `content_id` chacune). Aucun `DROP`,
aucune donnée touchée. Migration AVANT le push : le worker de publication, le calendrier, l'atelier et la
présence filtrent sur `supprime_le` (sans la colonne, ces lectures échouent). L'historique s'écrit au mieux :
sans sa table, les gestes passent quand même.

```sql
select column_name from information_schema.columns where table_name='content' and column_name='supprime_le';  -- 1 ligne
select table_name from information_schema.tables where table_name in ('notes_post','historique_post');       -- 2 lignes
```

## 20. Bibliothèque (textes enregistrés, posts modèles) — `0047` à appliquer en prod à la main

Fichier : `migrations/0047_loose_hellfire_club.sql` (branche `feat/reseaux-par-projet`). Deux tables
nouvelles, `textes_enregistres` et `modeles_post` (clé étrangère en cascade vers `users`, `set null` vers
`projects`, un index sur `user_id` chacune). Aucun `ALTER` de table existante, aucun `DROP`, aucune donnée
touchée. Sans la migration, seules les routes `/api/bibliotheque/*` et « Enregistrer comme modèle »
échouent (500) ; le calendrier, l'atelier, le composeur et l'aperçu Instagram (lot 4, sans table) marchent.

```sql
select table_name from information_schema.tables where table_name in ('textes_enregistres','modeles_post');  -- 2 lignes
```

## 21. Liens courts et SmartLinks — `0048` à appliquer en prod à la main

Fichier : `migrations/0048_massive_grey_gargoyle.sql` (branche `feat/reseaux-par-projet`). Trois tables
nouvelles : `liens_courts` (code unique de 7 caractères, URL cible, UTM, compteur de clics ; cascade vers
`users`, `set null` vers `projects`), `clics_liens` (clics par jour de Paris, index unique `lien_id, jour`,
cascade vers `liens_courts`) et `smartlinks` (slug unique, boutons et liens des tuiles en jsonb ; cascade
vers `users` et `projects`). Aucun `ALTER` de table existante, aucun `DROP`, aucune donnée touchée. Aucune
donnée personnelle des visiteurs (ni IP, ni user-agent). Sans la migration, seules `/l/<code>`, `/b/<slug>`,
`/api/liens` et `/api/smartlinks` échouent (404 ou 500) ; le reste de Naya marche.

Adresse des liens : `OAUTH_BASE_URL` (sinon `APP_URL`) — doit valoir `https://www.hellonaya.app` en prod
pour que les liens courts copiés dans les légendes portent le bon domaine.

```sql
select table_name from information_schema.tables where table_name in ('liens_courts','clics_liens','smartlinks');  -- 3 lignes
```

## 22. Autolistes — `0049` à appliquer en prod à la main

Fichier : `migrations/0049_hard_stingray.sql` (branche `feat/reseaux-par-projet`). Deux tables
nouvelles : `autolistes` (nom, marque, créneaux et comptes en jsonb, boucle, activation, fuseau,
problèmes du dernier passage ; cascade vers `users`, `set null` vers `projects`) et `autoliste_posts`
(file ordonnée, modèle de post en jsonb, compteur de publications ; cascade vers `autolistes`). Sur
`content`, trois colonnes nouvelles **nullables** (`autoliste_id`, `autoliste_post_id`,
`autoliste_creneau`, clés étrangères `set null`) et un index unique
`content_autoliste_creneau_idx (autoliste_id, autoliste_creneau, social_account_id)` : toutes les
lignes existantes ont `autoliste_id` null, donc aucun conflit possible (les null sont distincts).
Aucun `DROP`, aucune donnée touchée.

Sans la migration : la lecture du calendrier échoue (le `select` de `content` nomme les nouvelles
colonnes) — **appliquer `0049` avant de déployer le code**. Le passage des autolistes (chaque heure,
dans `demarrerTachesDeFond`) ne fait rien tant qu'aucune liste n'existe.

```sql
select table_name from information_schema.tables where table_name in ('autolistes','autoliste_posts');  -- 2 lignes
select column_name from information_schema.columns where table_name = 'content' and column_name like 'autoliste%';  -- 3 lignes
select indexname from pg_indexes where indexname = 'content_autoliste_creneau_idx';  -- 1 ligne
```

## 23. « Finir sur le téléphone » — `0050` à appliquer en prod à la main

Fichier : `migrations/0050_abnormal_vapor.sql` (branche `feat/reseaux-par-projet`). Une seule colonne
nouvelle sur `content` : `finir_sur_telephone boolean DEFAULT false` (nullable). Aucun `DROP`, aucune
donnée touchée ; les lignes existantes valent `false` (ou null, lu comme `false`).

Sans la migration : la lecture des posts échoue (le `select` de `content` nomme la nouvelle colonne)
et le claim du worker aussi — **appliquer `0050` avant de déployer le code**. Les meilleures heures
(lot 7) n'ont besoin d'aucune migration (lecture de `content_reception`).

```sql
select column_name, data_type, column_default from information_schema.columns
 where table_name = 'content' and column_name = 'finir_sur_telephone';  -- 1 ligne, boolean, false
```

## 24. Validation client — `0051` à appliquer en prod à la main

Fichier : `migrations/0051_long_edwin_jarvis.sql` (branche `feat/reseaux-par-projet`). Additive :
trois tables nouvelles (`validation_projet` — réglages par marque, index unique sur `project_id` ;
`validations_post` — décisions et commentaires des relecteurs, `content_id` en cascade ;
`portails_validation` — liens privés `/v/<token>`, index unique sur `token`) et deux colonnes
**nullables** sur `content` (`validation_statut`, `validation_demandee_at`). Aucun `DROP`, aucune
donnée touchée : toutes les lignes existantes valent null (hors validation).

Sans la migration : la lecture des posts échoue (le `select` de `content` nomme les nouvelles
colonnes), et le worker de publication aussi (lecture des posts dus, claim et rattrapage
interrogent `validation_projet`) — **appliquer `0051` avant de déployer le code**. Tant
qu'aucune marque n'active la validation, rien ne change pour la publication.

```sql
select table_name from information_schema.tables
 where table_name in ('validation_projet','validations_post','portails_validation');  -- 3 lignes
select column_name from information_schema.columns
 where table_name = 'content' and column_name like 'validation%';  -- 2 lignes
select indexname from pg_indexes
 where indexname in ('validation_projet_project_idx','portails_validation_token_idx');  -- 2 lignes
```

## 25. Groupes de marques — `0052` à appliquer en prod à la main

Fichier : `migrations/0052_sturdy_hellfire_club.sql` (branche `feat/reseaux-par-projet`). Additive :
deux tables nouvelles — `groupes_marques` (id, user_id en cascade, nom ≤ 80, couleur, dates ;
index `groupes_marques_user_idx`) et `groupe_marques_projets` (groupe_id et project_id en
cascade ; index unique `groupe_marques_projets_paire_idx` sur la paire, index sur project_id).
Aucune colonne ajoutée ailleurs, aucun `DROP`, aucune donnée touchée.

Sans la migration : seules les routes nouvelles échouent (`/api/groupes-marques`, et `groupeId`
sur `/api/content`, `/api/meilleures-heures`, `/api/content/cross-post`) ; le calendrier d'une
marque seule, le composeur et le worker ne lisent pas ces tables. Appliquer `0052` avant de
déployer quand même (l'écran charge la liste des groupes).

```sql
select table_name from information_schema.tables
 where table_name in ('groupes_marques','groupe_marques_projets');  -- 2 lignes
select indexname from pg_indexes
 where indexname in ('groupes_marques_user_idx','groupe_marques_projets_paire_idx','groupe_marques_projets_project_idx');  -- 3 lignes
```

## 26. Premier commentaire Instagram — variable `INSTAGRAM_COMMENTS_SCOPE` (aucune migration)

Le premier commentaire automatique sur Instagram exige la portée
`instagram_business_manage_comments`. Elle n'est demandée à la connexion Instagram **que si**
`INSTAGRAM_COMMENTS_SCOPE=1` (une portée que l'app Meta n'a pas casserait toute connexion
Instagram : vérifier d'abord dans la console Meta que l'app l'a). Sans la variable, le worker
n'appelle jamais l'API des commentaires Instagram : après la publication, une tâche « Poster le
premier commentaire » porte le texte à coller, et le post est marqué traité
(`premier_commentaire_at`). Après avoir mis la variable, chaque compte Instagram doit être
reconnecté pour que son jeton porte la portée ; d'ici là, l'échec de l'appel crée la même tâche.

## 27. Envoi des posts à Metricool — `0077` appliquée en prod le 21 déc. 2026

Fichier : `migrations/0077_even_doctor_doom.sql` (branche `feat/metricool-envoi`). Un seul `ADD COLUMN`
nullable sur `content` (`envoi_metricool` jsonb, sans valeur par défaut, sans réécriture de la table).
Aucun `DROP`, aucune donnée touchée. Migration AVANT le push : la validation de l'atelier, le
rattrapage de l'envoi et le worker de publication lisent la colonne (sans elle, ces lectures échouent).

```sql
ALTER TABLE "content" ADD COLUMN "envoi_metricool" jsonb;
```

Vérification après application :

```sql
select column_name, data_type, is_nullable from information_schema.columns
 where table_name = 'content' and column_name = 'envoi_metricool';  -- 1 ligne : jsonb, YES
```

## 28. Options de chaque réseau — `0078` appliquée en prod le 21 déc. 2026, après `0077`

Fichier : `migrations/0078_legal_mentallo.sql` (branche `feat/metricool-envoi`, spec § 8). Un seul
`ADD COLUMN` nullable sur `content` (`options_reseau` jsonb, sans valeur par défaut, sans réécriture
de la table). Aucun `DROP`, aucune donnée touchée. Migration AVANT le push, comme `0077` : l'atelier,
la validation et l'envoi lisent la colonne.

```sql
ALTER TABLE "content" ADD COLUMN "options_reseau" jsonb;
```

Vérification après application :

```sql
select column_name, data_type, is_nullable from information_schema.columns
 where table_name = 'content' and column_name = 'options_reseau';  -- 1 ligne : jsonb, YES
```

## 29. L'édito — `0079` APPLIQUÉE en prod le 23 déc. 2026

Appliquée à la main à 10 h 57 (80 migrations, 139 tables, colonnes conformes), répétée avant sur la branche d'essai.
Sauvegarde Neon : `sauvegarde-avant-0079-2026-12-23`. Historique importé (224 sujets, 105 campagnes suivies), puis
`EDITION_USERS` posé.

Fichier : `migrations/0079_naive_mongoose.sql` (branche `feat/edito`). Trois tables neuves, vides :
`editions` (une par projet et par jour), `editions_reglages` (une par projet), `sujets_edition` (les
sujets proposés, et l'historique importé). Clés étrangères vers `users` et `projects`, suppression en
cascade ; un index unique empêche deux éditions le même jour. Aucun `DROP`, aucun `ALTER` sur une table
existante, aucune donnée touchée. Rien ne lit ces tables tant que `EDITION_USERS` est vide : migration et
push peuvent se faire dans l'ordre voulu, mais la migration passe AVANT `EDITION_USERS`.

Ordre d'allumage : sauvegarde Neon, `0079`, push, import de l'historique
(`scripts/edition/importer-memoire.ts`, à blanc d'abord, puis `--ecrire`), puis `EDITION_USERS`.

Vérification après application :

```sql
select table_name, count(*) from information_schema.columns
 where table_name in ('editions', 'editions_reglages', 'sujets_edition') group by 1 order by 1;
-- editions 12, editions_reglages 11, sujets_edition 26
```

Retour arrière, sans effet sur le reste de Naya (`EDITION_USERS` retiré avant) :
`DROP TABLE sujets_edition, editions, editions_reglages;` L'historique importé se refait depuis son fichier.

## 30. Stratégies — `0080` APPLIQUÉE en prod le 27 déc. 2026

Appliquée à la main à 23 h 04 par `scripts/migrate-prod.ts` (81 migrations, 140 tables), répétée avant sur la
branche d'essai `essai-0080-2026-12-27`, avec la reprise du plan existant (aucune tâche modifiée).
Sauvegarde Neon : `sauvegarde-avant-0080-2026-12-27`.

Fichier : `migrations/0080_concerned_squadron_supreme.sql` (branche `feat/projets-strategie`). Une table neuve,
vide : `strategies` (deux index uniques partiels : une seule stratégie en cours et un seul brouillon par projet).
Trois colonnes ajoutées : `plans_objectif.retirees` (jsonb, `[]`), `projects.appels_offres` (booléen, faux),
`projects.pause` (jsonb, nullable). Aucun `DROP`. Un seul `UPDATE`, ajouté à la main, qui n'écrit que
`projects.appels_offres` : vrai sur le projet qui porte le plus d'appels d'offres du compte (le 15).
Migration AVANT le push : la lecture des projets et des plans nomme les nouvelles colonnes.

Vérification après application :

```sql
select count(*) from information_schema.columns where table_name = 'strategies';  -- 33
select id, appels_offres, pause from projects order by id;  -- vrai sur le 15 seulement, pause vide
```

Les écrans ne changent que pour les comptes de `STRATEGIES_USERS` (avec `PLAN_REBOURS_USERS` et
`FIL_CONDUCTEUR_USERS`). Retour arrière : vider `STRATEGIES_USERS`, les anciens écrans reviennent ; la table et
les colonnes peuvent rester.

## 31. Suivi des salons — `0081` APPLIQUÉE en prod le 28 déc. 2026

Appliquée à la main à 21 h 01 par `scripts/migrate-prod.ts` (82 migrations, 142 tables), répétée avant sur la
branche d'essai `essai-0081-2026-12-28`, avec les gestes d'un salon joués sur un compte inventé (verrou compris).
Sauvegarde Neon : `sauvegarde-avant-0081-2026-12-28` (comptages identiques à la production avant migration).

Fichier : `migrations/0081_unique_tenebrous.sql` (branche `feat/suivi-salon`). Deux tables neuves, vides : `salons`
et `salon_rencontres`. Trois colonnes nullables : `content.salon_id`, `content.salon_role`,
`prospection_campaigns.salons_lus`. Aucun `DROP`, aucun `UPDATE`. Migration AVANT le push : la lecture des
contenus nomme les nouvelles colonnes, et la suppression d'un prospect écrit dans `salon_rencontres`.

Vérification après application :

```sql
select table_name, count(*) from information_schema.columns
 where table_name in ('salons', 'salon_rencontres') group by 1 order by 1;  -- salon_rencontres 13, salons 18
```

Les écrans ne changent que pour les comptes de `SALONS_USERS` (avec `FIL_CONDUCTEUR_USERS`). Retour arrière : vider
`SALONS_USERS` ; les tables et les colonnes peuvent rester.

## 32. Le week-end décidé le vendredi — `0082` APPLIQUÉE en prod le 1er janv. 2027

Appliquée à la main à 19 h 42 par `scripts/migrate-prod.ts` (83 migrations, 143 tables), répétée avant le même jour
sur une base Neon jetable, supprimée ensuite. Sauvegarde Neon : `sauvegarde-avant-0082-2027-01-01` (comptages
identiques à la production avant migration).

Fichier : `migrations/0082_last_tyger_tiger.sql` (branche `feat/week-end`). Une table neuve, vide : `weekends`. Deux
colonnes de `projects` : `se_fait_le_weekend` (`boolean NOT NULL DEFAULT false`) et `weekend_memoire` (jsonb nullable).
Aucun `DROP`, aucun `UPDATE`. Migration AVANT le push : toute lecture des projets nomme les nouvelles colonnes.

La carte ne s'affiche que pour les comptes de `WEEKENDS_USERS` (avec `VIE_PERSO_USERS`). Retour arrière : vider
`WEEKENDS_USERS` ; la table et les colonnes peuvent rester.

## 33. Les Reels de L'édito — `0083` APPLIQUÉE en prod le 2 janv. 2027

Appliquée à la main à 8 h 20 par `scripts/migrate-prod.ts` (84 migrations, 144 tables), répétée avant sur la branche
d'essai `essai-0083-2027-01-02`. Sauvegarde Neon : `sauvegarde-avant-0083-2027-01-02` (comptages identiques à la
production avant migration).

Fichier : `migrations/0083_huge_thunderbird.sql` (branche `feat/edito-reels`). Une table neuve, vide : `reels_edito`
(29 colonnes, 4 clés étrangères, 3 index). Aucun `DROP`, aucun `UPDATE`, rien de modifié ailleurs. Migration AVANT le
push : le suivi Metricool, le choix des musiques et la suppression d'un média lisent cette table.

Les Reels ne s'affichent que pour les comptes de `EDITO_REELS_USERS` (avec `EDITION_USERS`). Ils arrivent en brouillon
dans Metricool tant que `EDITO_REELS_ENVOI` ne vaut pas `direct`. Retour arrière : vider `EDITO_REELS_USERS` ; la
table peut rester.
