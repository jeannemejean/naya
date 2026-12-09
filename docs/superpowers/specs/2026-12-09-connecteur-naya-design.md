# Connecteur Naya pour Claude et ChatGPT — conception (9 déc. 2026)

## Pourquoi
Jeanne écrit ses Reels (dont les Reels de news) dans Claude, Claude Code, ChatGPT ou Codex. Naya
n'en voit rien : le script final est collé à la main sur la carte du Reel (chantier D), le déroulé
(demande, corrections, refus) est perdu, et rien de ce qu'elle corrige ne devient une règle.

Vérifié le 9 déc. : les liens de partage ne sont pas lisibles par un serveur (claude.ai : défi
anti-robot 403 ; chatgpt.com : page vide chargée ensuite par un accès interne non documenté).
Décision de Jeanne : « n'importe quel moyen », réservé à elle.

## Ce qui est construit
Naya devient un **connecteur MCP** (protocole officiel, accepté par Claude, Claude Code, ChatGPT en
mode développeur et Codex). C'est l'IA de la discussion qui parle à Naya, avec l'accord de Jeanne.

1. **Adresse** : `https://www.hellonaya.app/mcp` (transport HTTP « streamable », sans état).
2. **Accès** : OAuth 2.1 avec enregistrement dynamique des clients et PKCE S256 (ce qu'exigent
   Claude et ChatGPT). L'autorisation se fait sur une page Naya « Autoriser <client> à accéder à ton
   Naya ? », avec la session Naya déjà ouverte dans le navigateur. Jetons d'accès 1 h, de
   renouvellement 90 jours (tournants), codes 5 min ; seuls leurs hachés SHA-256 sont gardés.
3. **Réservé** : interrupteur `CONNECTEUR_USERS`. Hors liste, la page d'autorisation refuse, et un
   jeton déjà donné cesse de marcher dès que l'id quitte la liste.
4. **Outils** :
   - `naya_contexte` (lecture) : règles « Naya t'écoute » du projet perso et de toutes les marques,
     corrections récentes rangées, Reels à tourner sans script, derniers scripts validés ; avec
     `reelId`, la carte complète. Sert de point de départ d'un script (remplace le « prompt de
     départ »).
   - `naya_reels` (lecture) : Reels du projet perso, 30 jours avant et après aujourd'hui.
   - `naya_ranger_reel` : range la version finale validée sur un Reel existant, ou crée la carte
     (jour + titre) ; garde le déroulé (source, demande, corrections, refus, résumé). Un script déjà
     présent et différent n'est remplacé qu'avec `remplacer: true` (l'IA doit demander à Jeanne).
   - `naya_proposer_regles` : propose jusqu'à 5 règles tirées des corrections. Elles arrivent en
     attente dans « Ce que Naya a retenu » (proposition `retenir_regle` existante) : rien n'est
     appliqué sans le « oui » de Jeanne dans Naya.
5. **Dans Naya** : Réglages → carte « Claude et ChatGPT » (adresse à copier, marche à suivre,
   applications connectées, Déconnecter). Atelier : sous le Script d'un Reel, le déroulé rangé.

## Base (migration 0075, additive)
`connecteur_clients` (clients enregistrés), `connecteur_jetons` (codes, accès, renouvellement :
haché, type, client, utilisatrice, expiration, révocation, PKCE), `echanges_reel` (déroulé rangé).

## Hors champ
- Lire les liens de partage ou les historiques web de Claude/ChatGPT (aucune voie officielle).
- Les anciens fils Claude Code et Codex du Mac : reprise ponctuelle plus tard, liste montrée à
  Jeanne avant toute écriture.
- Écrire des scripts dans Naya (chantier D : jamais).

## Mes choix (Claude)
- Une seule marque visée : le projet perso (comme le chantier D) ; le premier si plusieurs.
- Une carte créée par le connecteur est un Reel Instagram du projet perso, au jour donné, 10 h
  Paris, à l'état idée, jamais programmé (`autoPost` faux).
- Pas de portée (scopes) fine : un jeton ouvre les quatre outils, rien d'autre de Naya.
- Enregistrement dynamique limité (20 par heure et par adresse) ; adresses de retour https, ou
  http seulement vers localhost / 127.0.0.1 (Claude Code, Codex).

## Élargi le 9 déc. (soir) : tout passer à Naya
Demande de Jeanne : « il faut absolument pouvoir ajouter tout ce que je veux à Naya et qu'elle soit
capable de le ranger » (ex. : envoyer les vidéos de campagne finies, mettre une tâche dans la semaine).
- `naya_demander` : la demande passe par l'assistant de Naya (`tourCompanion`, même chemin que le
  chat de l'app : mêmes outils, gestes simples faits et annulables 24 h, gestes lourds en
  propositions à valider, « oui » transmis = validation). Les échanges apparaissent dans le chat Naya.
- Fichiers : `naya_lien_depot` (page `/deposer?tache|projet&note`, elle dépose elle-même) ;
  `naya_envoyer_fichier` + `naya_confirmer_fichier` pour Claude Code / Codex (URL présignée R2 1 h,
  jeton HMAC signé, vérification de présence, pas de doublon). Rangés en livrables (tâche ou projet,
  médiathèque pour images et vidéos). Limites : vidéos 200 Mo, autres 25 Mo.
- Mes choix : pas de migration (jeton signé sans état) ; projet d'un dépôt = tâche, sinon projet
  choisi, sinon marque active.
