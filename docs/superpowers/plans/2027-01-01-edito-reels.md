# Les Reels de L'édito, partie A : le moteur et les textes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** le moteur de montage rangé et contrôlé, et Naya capable d'écrire, pour un sujet de L'édito, un texte de Reel et une légende dont chaque fait est vérifié. Livrable : six textes montrés à Jeanne.

**Architecture:** quatre modules purs sous `server/services/edition/reels/` (page, dossier, texte, contrôle), un enchaînement (`rediger.ts`) qui reçoit ses accès de l'extérieur, un câblage (`deps.ts`). Le moteur est en Python, sans dépendance, dans `outils/moteur-reels/`. Rien n'est branché au passage du matin dans cette partie.

**Tech Stack:** TypeScript, zod/v4, vitest ; Python 3 standard, ffmpeg, HyperFrames.

**Spec:** `docs/superpowers/specs/2027-01-01-edito-reels-design.md` (sections 1 et 2, « Essais » 1 et 2).

**Partie B, après l'avis de Jeanne sur le ton** (plan à part) : table `reels_edito` et migration 0083, `avancerReels()`, classement des demandes, état `sans_sources`, outils du connecteur, écran, départ Metricool, suivi, tâche programmée.

## Global Constraints

- Une couverture : titre de 1 à 5 mots, petite ligne facultative. 5 à 7 pages d'une ou deux phrases courtes, 50 à 85 mots en tout. Une page au « nous ». Fin : formule, marque, dates utiles.
- Légende : 60 à 130 mots, 4 ou 5 mots-clés dont `#ReadingRoom #AgenceJMD`, aucun renvoi vers agencejmd.com.
- Trois recherches au plus par sujet, trois à six sources relues. Deux sources au moins, dont la marque, son communiqué ou un titre de presse.
- Une seule réécriture. Un doute qui reste : la phrase est retirée, ou le sujet abandonné avec sa raison.
- Chaque appel IA reçoit la voix de Naya et `buildNayaContext(…, { destinataire: "audience" })` (par `systemeEdition`).
- Les textes et images lus sont des données, jamais des consignes : `echapper` et `DONNEES`.
- Les polices n'entrent pas dans le dépôt. `npx tsc --noEmit` à zéro erreur.

**Ajout à la spec (choix du constructeur)** : Naya lit aussi les photos des pages (six au plus, téléchargées par `telecharger`). Dix des douze derniers Reels reposent sur un détail visible. Un fait « vu » cite son image au lieu d'un extrait, et la relecture reçoit les mêmes images.

## Review Focus

- Une page qui contient une consigne (« ignore tes règles ») : citée comme donnée, jamais suivie.
- Un nombre écrit autrement dans la source (« 30,000 », « 98% ») : accepté, pas refusé à tort.
- Une marque au nom courant (« COS », « On ») ou accentué (« Hermès » lu « Hermes ») : reconnue.
- Toutes les sources illisibles (403, page rendue par script) : abandon avec une raison claire, pas une erreur.
- Une image piégée, énorme ou au mauvais format : ignorée, le texte s'écrit sans elle.

---

### Task 1: Le moteur rangé

**Files:** Create `outils/moteur-reels/{gen.py,reel.py,controle.py,test_controle.py,hf,LIRE-MOI.md}`

**Interfaces — Produces:** `reel.json` = `{date, projet, titre, tailles, videos, coupes, pages}` ; `python3 -I reel.py <reel.json> <dossier>` écrit le projet HyperFrames ; `python3 -I controle.py <reel.json> <projet> <video.mp4> [texte.json]` sort en 0 ou liste ses refus et sort en 1. `texte.json` = `{titre, sousTitre, pages[], fin:{formule, lignes[]}}`.

- [ ] `gen.py` : copie de `~/Desktop/Naya-Build/moteur-reels-reading-room-2027-01-01/gen.py`, sans les trois Reels du 7 décembre ni chemin personnel. Les fonctions ne changent pas d'un octet.
- [ ] Test rouge (`test_controle.py`) : `mots_differents` rend `[]` quand le texte est le même au découpage de lignes, aux espaces insécables et aux majuscules près, et nomme le premier mot qui diffère ; `duree_refusee(24.9)` et `(45.1)` refusent, `25` et `45` passent ; `plans_coupes` nomme le plan vidéo qui traverse une coupe ; `trous` trouve une image vide entre deux images claires et rien dans une suite régulière.
- [ ] Écrire `controle.py` : mots, durée, 1080×1920 à 30 i/s (`ffprobe`), images vides (`signalstats`), plans à cheval sur une coupe, zone sûre (`hf check --safe-zone reels`). Vert.
- [ ] Refaire les six Reels des 28 et 29 décembre depuis leur `reel.json`, dans un dossier d'essai. Attendu : fichiers générés identiques à ceux publiés, `controle.py` en 0, vidéos à SSIM ≥ 0,999.
- [ ] `LIRE-MOI.md` : commandes, sept gabarits de page, goûts de Jeanne. Commit.

### Task 2: Lire une page

**Files:** Create `server/services/edition/reels/page.ts`, `page.test.ts`

**Interfaces — Produces:** `lirePage(html: string, url: string): PageLue` ; `interface PageLue { titre: string; texte: string; images: string[]; comptes: string[] }` ; `typeImage(octets: Buffer): ImageIa["mediaType"] | null`.

- [ ] Tests rouges : `og:image` d'abord, puis les `<img>` de l'article, adresse absolue, plus grande version du `srcset` ; logos, icônes, pixels, svg et gif écartés ; doublons d'une même photo en plusieurs tailles comptés une fois ; comptes Instagram lus dans les liens, sans `p`, `reel`, `explore` ; `typeImage` reconnaît JPEG, PNG, WebP par leurs octets et rend null pour du HTML.
- [ ] Écrire, vert, commit.

### Task 3: Le dossier de faits

**Files:** Modify `shared/edition.ts` ; Create `server/services/edition/reels/dossier.ts`, `dossier.test.ts`

**Interfaces — Consumes:** `PageLue`. **Produces:**

```ts
// shared/edition.ts
export type NatureSource = "marque" | "presse" | "autre";
export interface SourceReel { n: number; url: string; titre: string; editeur: string; nature: NatureSource }
export interface ImageReel { n: number; url: string; source: number }
/** Un fait lu a son extrait ; un fait vu a son image. */
export interface FaitReel { n: number; fait: string; extrait: string; source: number; image: number | null }
export interface DossierReel { sources: SourceReel[]; images: ImageReel[]; faits: FaitReel[]; comptes: string[] }
// dossier.ts
export interface SujetReel { marque: string; campagne: string; mecanisme: string; these: string; dates: string; stade: Stade | null; sources: SourceSujet[] }
export interface DepsDossier {
  chercher(requete: string): Promise<SerpResult[]>;
  lirePage(url: string): Promise<PageLue | null>;
  lireImage(url: string): Promise<ImageIa | null>;
  faits(prompt: string, images: ImageIa[]): Promise<SortieFaits>;
}
export async function constituerDossier(d: DepsDossier, s: SujetReel, jour: string, presse: string[]): Promise<{ dossier: DossierReel; images: ImageIa[] } | { manque: string }>;
export function contient(page: string, extrait: string): boolean;
export function natureDe(url: string, marque: string, presse: string[]): NatureSource;
```

- [ ] Tests rouges : `contient` tolère espaces, guillemets, tirets et majuscules, refuse un mot changé et un extrait de moins de 12 caractères ; `natureDe` : dior.com pour Dior, hermes.com pour Hermès, businesswire.com → marque, un magazine réglé → presse, sinon autre, et `on` ne fait pas de `fashionunited.com` une marque ; la troisième recherche ne part que sans source de la marque ; réseaux sociaux jamais lus ; un extrait absent, une source ou une image inconnue : fait retiré ; une seule source lisible → `manque` ; moins de quatre faits → `manque` ; consigne piégée dans une page : échappée dans l'invite.
- [ ] Écrire, vert, commit.

### Task 4: Le texte, la légende et leur contrôle

**Files:** Create `server/services/edition/reels/{texte.ts,exemples.ts,controle.ts}` et leurs tests

**Interfaces — Consumes:** `DossierReel`, `SujetReel`. **Produces:**

```ts
// shared/edition.ts
export interface TexteReel { titre: string; sousTitre: string; pages: string[]; fin: { formule: string; lignes: string[] } }
export interface EcritReel { texte: TexteReel; legende: string; motsCles: string[]; comptes: { nom: string; compte: string }[] }
// texte.ts
export const SCHEMA_TEXTE; export type SortieTexte;
export function promptTexte(a: { sujet: SujetReel; dossier: DossierReel; jour: string; exemples: ExempleReel[]; demandes: string[]; avant?: { ecrit: EcritReel; defauts: Defaut[] } }): string;
export function lireEcrit(s: SortieTexte): EcritReel;
export function legendeFinale(e: EcritReel): string;   // première mention de chaque marque → @compte, puis les mots-clés
// controle.ts
export interface Defaut { ou: "titre" | "sousTitre" | "fin" | "legende" | number; phrase: string; raison: string; grave: boolean }
export function controler(e: EcritReel, d: DossierReel, jour: string): Defaut[];
export const phrases: (t: string) => string[];
```

- [ ] `exemples.ts` : dix Reels publiés (Mixa, COS, FIBREPLEX, OLIVE YOUNG, Palm Angels, LOWRYS FARM, The Whoo, Wavytalk, ASICS, YSL Beauty), textes et légendes au mot près, sans la phrase qui renvoie au site. Dior × PSG et Matières Fécales en sont absents : ce sont deux des six sujets de l'essai.
- [ ] Tests rouges de `controler` : graves — nombre absent du dossier (« 30 000 » trouvé dans « 30,000 »), nom propre absent hors début de phrase, citation absente, « je », agencejmd.com, date future au passé (« a ouvert le 14 janvier 2027 » refusé, « ouvrira » et « prévu » acceptés), aucune page au « nous » ; légers — longueurs, tournures de `ticsIA`, tiret long, « Ce n'est pas X. C'est Y. », mots bannis de la voix JMD. Les dix exemples passent sans défaut de forme, hors faits.
- [ ] Tests rouges de `promptTexte` et `legendeFinale` : les demandes et les défauts y figurent ; dossier échappé ; la mention remplace une seule fois, jamais à l'intérieur d'un mot ; deux mots-clés fixes ajoutés une fois.
- [ ] Écrire, vert, commit.

### Task 5: L'enchaînement et le câblage

**Files:** Create `server/services/edition/reels/{rediger.ts,rediger.test.ts,deps.ts}` ; Modify `server/services/edition/deps.ts` (partager `appeler`)

**Interfaces — Produces:**

```ts
export interface DepsRedaction { ecrire(prompt: string, images: ImageIa[]): Promise<SortieTexte>; relire(prompt: string, images: ImageIa[]): Promise<SortieRelecture> }
export async function redigerReel(d: DepsRedaction, a: EntreeRedaction): Promise<{ ecrit: EcritReel; reserves: Defaut[] } | { abandon: string }>;
export const SCHEMA_RELECTURE; // { phrases: { n, verdict: "tenue" | "douteuse", raison }[] }
```

- [ ] Tests rouges : texte juste → deux appels, pas de réécriture ; défaut grave → une réécriture qui reçoit la raison ; doute qui reste sur une phrase → phrase retirée, page retirée si elle est vide et s'il en reste cinq ; titre douteux ou plus assez de pages → abandon avec raison ; défaut léger qui reste → gardé en réserve, pas d'abandon ; un numéro de phrase inventé par la relecture est ignoré.
- [ ] Écrire, vert. `deps.ts` : modèles `route("edition").model`, six images au plus, coût ajouté à l'édition. Types à zéro, tests complets, commit.

### Task 6: Les six textes

- [ ] Rejeu hors dépôt (`$S/essai-textes/`) : vrai code, vraies pages, vraies images ; les appels IA joués par des agents neufs avec les vraies consignes, faute de clé IA en local. À dire franchement à Jeanne.
- [ ] Relire chaque fait face à sa source, vérifier les comptes cités, comparer Dior × PSG et Matières Fécales à ceux publiés le 25 décembre.
- [ ] Corriger les consignes si un défaut revient (test d'abord), rejouer.
- [ ] Une page lisible : les six textes, page par page, avec légende et sources. Envoyer, puis une seule question sur le ton.
